import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const MAX_ROOM_SLOTS = 5;
export const GUN_GAME_MAX_LEVEL = 9;
export const GUN_GAME_KILLS_PER_LEVEL = 4;
export const ROUND_END_DURATION_MS = 20_000;
export const RESPAWN_DELAY_MS = 3_000;
export const SPAWN_INVULN_MS = 3_000;
export const SAFE_SPAWN_MIN_DIST = 26;
export const IDLE_SLEEP_TIMEOUT_MS = 5 * 60_000;
// Cấu hình map cho server Online: 'de_construction' | 'de_frozen' (hoặc qua biến môi trường MAP_ID)
export const SERVER_MAP_ID = process.env.MAP_ID || 'de_construction';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MAPS_DIR = path.resolve(__dirname, '..', 'public', 'maps');

function loadMapSpawnConfig(mapId) {
  const fallbackBounds = { minX: -43, maxX: 43, minZ: -47, maxZ: 47 };
  const fallbackSpawns = [
    { x: 0, z: 43, rotY: 0 },
    { x: 0, z: -43, rotY: Math.PI },
    { x: -30, z: 42, rotY: 0 },
    { x: 35, z: -42, rotY: Math.PI },
    { x: 35, z: 42, rotY: 0 }
  ];
  try {
    const filePath = path.join(MAPS_DIR, `${mapId}.map.json`);
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const bounds =
      raw?.bounds &&
      Number.isFinite(raw.bounds.minX) &&
      Number.isFinite(raw.bounds.maxX) &&
      Number.isFinite(raw.bounds.minZ) &&
      Number.isFinite(raw.bounds.maxZ)
        ? raw.bounds
        : fallbackBounds;
    const rawSpawns = Array.isArray(raw?.ffaSpawns) && raw.ffaSpawns.length > 0 ? raw.ffaSpawns : fallbackSpawns;
    const ffaSpawns = rawSpawns
      .filter((s) => s && Number.isFinite(s.x) && Number.isFinite(s.z))
      .map((s) => ({
        x: Number(s.x),
        z: Number(s.z),
        rotY: Number.isFinite(s.rotY) ? Number(s.rotY) : Number(Math.atan2(Number(s.x), Number(s.z)).toFixed(2))
      }));
    console.log(
      `[Socket Server] Da nap map "${mapId}": ${ffaSpawns.length} diem hoi sinh FFA, bounds [${bounds.minX}..${bounds.maxX}, ${bounds.minZ}..${bounds.maxZ}].`
    );
    return { bounds, ffaSpawns: ffaSpawns.length > 0 ? ffaSpawns : fallbackSpawns };
  } catch (err) {
    console.warn(`[Socket Server] Khong doc duoc map "${mapId}", dung cau hinh mac dinh:`, err?.message || err);
    return { bounds: fallbackBounds, ffaSpawns: fallbackSpawns };
  }
}

export class SingleRoomManager {
  constructor() {
    const mapCfg = loadMapSpawnConfig(SERVER_MAP_ID);
    this.mapBounds = mapCfg.bounds;
    this.ffaSpawns = mapCfg.ffaSpawns;
    this.clients = new Map(); // clientId -> { id, ws, name, appearance }
    this.room = this.createFreshRoom();
    this.roundResetTimer = null;
    this.respawnTimers = new Map(); // clientId -> Timeout
    this.isSleeping = false;
    this.idleSleepTimer = null;
    this.scheduleIdleSleepIfNoClients();
  }

  createFreshRoom() {
    return {
      exists: true,
      id: `${SERVER_MAP_ID.replace(/^de_/, '').toUpperCase()}-IO`,
      phase: 'PLAYING', // 'PLAYING' | 'ROUND_END'
      mode: 'gungame',
      mapId: SERVER_MAP_ID,
      gunGameGlobalLevel: 1,
      roundEndsAt: null,
      winnerName: '',
      endReason: '',
      slots: Array.from({ length: MAX_ROOM_SLOTS }, () => null),
      stats: {}, // clientId -> { points, killsAtLevel, kills, deaths, reachedAtMs }
      vitals: {}, // clientId -> { hp, armor, alive, invulnUntil }
      positions: {}, // clientId -> { x, y, z }
      spawns: {} // clientId -> { x, z, rotY }
    };
  }

  clampToMapBounds(x, z) {
    const cx = Math.max(this.mapBounds.minX, Math.min(this.mapBounds.maxX, Number(x) || 0));
    const cz = Math.max(this.mapBounds.minZ, Math.min(this.mapBounds.maxZ, Number(z) || 0));
    return { x: cx, z: cz };
  }

  pickSafeSpawn(excludeClientId = null, extraBlockedPositions = []) {
    const spawns = this.ffaSpawns;
    if (!spawns || spawns.length === 0) {
      return { x: 0, z: 0, rotY: 0 };
    }

    const occupied = [...extraBlockedPositions];
    for (const slot of this.room.slots) {
      if (!slot || slot.type !== 'human') continue;
      if (excludeClientId && slot.clientId === excludeClientId) continue;
      const v = this.room.vitals[slot.clientId];
      if (v && !v.alive) continue;
      const pos = this.room.positions[slot.clientId];
      if (pos) occupied.push(pos);
    }

    if (occupied.length === 0) {
      const sp = spawns[Math.floor(Math.random() * spawns.length)];
      return { x: sp.x, z: sp.z, rotY: sp.rotY };
    }

    const scored = spawns.map((sp) => {
      let minDist = Infinity;
      for (const pos of occupied) {
        const d = Math.hypot(sp.x - pos.x, sp.z - pos.z);
        if (d < minDist) minDist = d;
      }
      return { sp, minDist };
    });

    const safePool = scored.filter((item) => item.minDist >= SAFE_SPAWN_MIN_DIST);
    let chosen;
    if (safePool.length > 0) {
      chosen = safePool[Math.floor(Math.random() * safePool.length)].sp;
    } else {
      scored.sort((a, b) => b.minDist - a.minDist);
      const topK = scored.slice(0, Math.min(3, scored.length));
      chosen = topK[Math.floor(Math.random() * topK.length)].sp;
    }
    return { x: chosen.x, z: chosen.z, rotY: chosen.rotY };
  }

  cancelIdleSleepTimer() {
    if (this.idleSleepTimer) {
      clearTimeout(this.idleSleepTimer);
      this.idleSleepTimer = null;
    }
  }

  scheduleIdleSleepIfNoClients() {
    if (this.clients.size > 0 || this.isSleeping) return;
    this.cancelIdleSleepTimer();
    this.idleSleepTimer = setTimeout(() => {
      this.idleSleepTimer = null;
      this.enterSleepMode();
    }, IDLE_SLEEP_TIMEOUT_MS);
  }

  enterSleepMode() {
    if (this.clients.size > 0 || this.isSleeping) return;
    this.isSleeping = true;
    if (this.roundResetTimer) {
      clearTimeout(this.roundResetTimer);
      this.roundResetTimer = null;
    }
    for (const cid of this.respawnTimers.keys()) {
      this.clearRespawnTimer(cid);
    }
    this.room = this.createFreshRoom();
    console.log('[Socket Server] Khong co ket noi trong 5 phut -> Server chuyen sang che do ngu (Sleep).');
  }

  wakeUpIfSleeping() {
    if (!this.isSleeping) return;
    this.isSleeping = false;
    if (this.roundResetTimer) {
      clearTimeout(this.roundResetTimer);
      this.roundResetTimer = null;
    }
    for (const cid of this.respawnTimers.keys()) {
      this.clearRespawnTimer(cid);
    }
    this.room = this.createFreshRoom();
    console.log('[Socket Server] Co ket noi socket moi -> Danh thuc server & reset round dau moi.');
  }

  addClient(ws) {
    this.cancelIdleSleepTimer();
    this.wakeUpIfSleeping();

    const id = randomUUID().slice(0, 8);
    const client = {
      id,
      ws,
      name: `Player-${id.slice(0, 4)}`,
      appearance: null
    };
    this.clients.set(id, client);
    this.sendTo(client, {
      type: 'welcome',
      clientId: id,
      room: this.getPublicRoomState()
    });
    return client;
  }

  removeClient(clientId) {
    this.removeClientFromRoom(clientId);
    this.clients.delete(clientId);
    if (this.clients.size === 0) {
      this.scheduleIdleSleepIfNoClients();
    }
  }

  clearRespawnTimer(clientId) {
    const t = this.respawnTimers.get(clientId);
    if (t) {
      clearTimeout(t);
      this.respawnTimers.delete(clientId);
    }
  }

  handleMessage(client, rawData) {
    let msg;
    try {
      msg = JSON.parse(String(rawData));
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;

    switch (msg.type) {
      case 'ping':
        this.sendTo(client, { type: 'pong', ts: msg.ts ?? Date.now() });
        break;

      case 'set_profile': {
        const cleanName = typeof msg.name === 'string' ? msg.name.trim().slice(0, 20) : '';
        if (cleanName) client.name = cleanName;
        if (msg.appearance && typeof msg.appearance === 'object') {
          client.appearance = msg.appearance;
        }
        const slotIdx = this.findHumanSlot(client.id);
        if (slotIdx !== -1 && this.room.slots[slotIdx]) {
          this.room.slots[slotIdx].name = client.name;
          if (client.appearance) this.room.slots[slotIdx].appearance = client.appearance;
          this.broadcastRoomState();
        }
        break;
      }

      case 'join_room': {
        const cleanName = typeof msg.name === 'string' ? msg.name.trim().slice(0, 20) : '';
        if (cleanName) client.name = cleanName;
        if (msg.appearance && typeof msg.appearance === 'object') {
          client.appearance = msg.appearance;
        }

        const existingIdx = this.findHumanSlot(client.id);
        if (existingIdx !== -1) {
          this.broadcastRoomState();
          this.sendTo(client, {
            type: 'game_started',
            room: this.getPublicRoomState(),
            spawn: this.room.spawns[client.id]
          });
          return;
        }

        const emptyIdx = this.room.slots.findIndex((s) => s === null);
        if (emptyIdx === -1) {
          this.sendError(client, 'Phòng đã đầy (tối đa 5 người chơi).');
          return;
        }

        const assignedSpawn = this.pickSafeSpawn(client.id);
        this.room.slots[emptyIdx] = {
          type: 'human',
          clientId: client.id,
          name: client.name,
          team: 'enemy',
          appearance: client.appearance
        };
        this.room.stats[client.id] = {
          points: 0,
          killsAtLevel: 0,
          kills: 0,
          deaths: 0,
          reachedAtMs: Date.now()
        };
        this.room.vitals[client.id] = {
          hp: 100,
          armor: 50,
          alive: true,
          invulnUntil: Date.now() + SPAWN_INVULN_MS
        };
        this.room.spawns[client.id] = assignedSpawn;
        this.room.positions[client.id] = { x: assignedSpawn.x, y: 0, z: assignedSpawn.z };

        this.broadcastRoomState();
        this.sendTo(client, {
          type: 'game_started',
          room: this.getPublicRoomState(),
          spawn: assignedSpawn
        });
        break;
      }

      case 'leave_room':
        this.removeClientFromRoom(client.id);
        break;

      case 'player_state': {
        if (this.findHumanSlot(client.id) === -1) return;
        const v = this.room.vitals[client.id] ?? { hp: 100, armor: 50, alive: true };
        const s = msg.state && typeof msg.state === 'object' ? msg.state : null;
        if (!s) return;
        const clamped = this.clampToMapBounds(s.x, s.z);
        const py = Number(s.y) || 0;
        this.room.positions[client.id] = { x: clamped.x, y: py, z: clamped.z };
        // Server ghi đè hp/armor/alive chuẩn từ server để tránh client tự hồi sinh hoặc lệch trạng thái
        this.broadcastRoom(
          {
            type: 'player_state',
            clientId: client.id,
            state: {
              x: clamped.x,
              y: py,
              z: clamped.z,
              yaw: Number(s.yaw) || 0,
              pitch: Number(s.pitch) || 0,
              isCrouching: Boolean(s.isCrouching),
              weaponId: s.weaponId || 'classic',
              hp: v.hp,
              armor: v.armor,
              alive: v.alive,
              team: 'enemy'
            }
          },
          client.id
        );
        break;
      }

      case 'player_fire': {
        if (this.findHumanSlot(client.id) === -1) return;
        const v = this.room.vitals[client.id];
        if (v && !v.alive) return;
        this.broadcastRoom(
          {
            type: 'player_fire',
            clientId: client.id,
            weaponId: msg.weaponId,
            start: msg.start,
            end: msg.end
          },
          client.id
        );
        break;
      }

      case 'player_hit': {
        if (this.room.phase !== 'PLAYING' || this.findHumanSlot(client.id) === -1) return;
        const attackerVitals = this.room.vitals[client.id];
        if (!attackerVitals || !attackerVitals.alive) return;

        const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
        const targetClient = this.clients.get(targetId);
        const victimVitals = this.room.vitals[targetId];
        if (!targetClient || !victimVitals || !victimVitals.alive) return;

        const now = Date.now();
        if (now < victimVitals.invulnUntil) {
          // Nạn nhân đang trong 3 giây bất tử sau hồi sinh
          return;
        }

        const noHeadshotInstakill = msg.weaponId === 'spectre' || msg.weaponId === 'odin';
        const isHeadshot = !noHeadshotInstakill && (Boolean(msg.isHeadshot) || msg.zone === 'head');
        const rawDamage = isHeadshot
          ? Math.max(150, Number(msg.rawDamage) || 150)
          : Math.max(1, Math.min(250, Number(msg.rawDamage) || 0));

        let armorDamage = 0;
        let hpDamage = rawDamage;
        if (victimVitals.armor > 0) {
          armorDamage = Math.min(victimVitals.armor, Math.round(rawDamage * 0.66));
          victimVitals.armor -= armorDamage;
          hpDamage = Math.max(1, rawDamage - armorDamage);
        }
        victimVitals.hp = Math.max(0, victimVitals.hp - hpDamage);

        const killed = victimVitals.hp <= 0;
        const hitDirX = Number.isFinite(Number(msg.hitDirX)) ? Number(msg.hitDirX) : undefined;
        const hitDirZ = Number.isFinite(Number(msg.hitDirZ)) ? Number(msg.hitDirZ) : undefined;

        this.sendTo(targetClient, {
          type: 'player_damaged',
          attackerId: client.id,
          attackerName: client.name,
          hp: victimVitals.hp,
          armor: victimVitals.armor,
          hpDamage,
          armorDamage,
          rawDamage,
          weaponId: msg.weaponId,
          isHeadshot,
          wallbang: Boolean(msg.wallbang),
          killed,
          hitDirX,
          hitDirZ
        });

        this.sendTo(client, {
          type: 'hit_confirm',
          targetId,
          zone: msg.zone || 'chest',
          rawDamage,
          hpDamage,
          armorDamage,
          hpRemaining: victimVitals.hp,
          armorRemaining: victimVitals.armor,
          isHeadshot,
          killed,
          hitDirX,
          hitDirZ
        });

        if (killed) {
          this.handleAuthoritativeKill(
            client.id,
            client.name,
            targetId,
            targetClient.name,
            msg.weaponName || msg.weaponId || 'Súng',
            isHeadshot,
            Boolean(msg.wallbang),
            hitDirX,
            hitDirZ
          );
        }
        break;
      }

      default:
        break;
    }
  }

  handleAuthoritativeKill(
    killerId,
    killerName,
    victimId,
    victimName,
    weaponName,
    isHeadshot,
    wallbang,
    hitDirX,
    hitDirZ
  ) {
    const victimVitals = this.room.vitals[victimId];
    if (victimVitals) {
      victimVitals.alive = false;
      victimVitals.hp = 0;
      victimVitals.armor = 0;
    }

    if (this.room.stats[victimId]) {
      this.room.stats[victimId].deaths += 1;
    }

    let leveledUp = false;
    let levelUpBanner = '';

    if (this.room.phase === 'PLAYING' && killerId && killerId !== victimId && this.room.stats[killerId]) {
      const ks = this.room.stats[killerId];
      ks.kills += 1;
      ks.killsAtLevel += 1;

      // Hạ 1 mạng hồi full 100 Máu + 50 Giáp cho người bắn
      if (this.room.vitals[killerId] && this.room.vitals[killerId].alive) {
        this.room.vitals[killerId].hp = 100;
        this.room.vitals[killerId].armor = 50;
      }

      if (ks.killsAtLevel >= GUN_GAME_KILLS_PER_LEVEL) {
        ks.points += 1;
        ks.reachedAtMs = Date.now();

        if (this.room.gunGameGlobalLevel >= GUN_GAME_MAX_LEVEL) {
          this.triggerRoundEnd(killerName, ks.points);
        } else {
          this.room.gunGameGlobalLevel += 1;
          for (const st of Object.values(this.room.stats)) {
            st.killsAtLevel = 0;
          }
          leveledUp = true;
          levelUpBanner = `★ ${killerName} đạt ${GUN_GAME_KILLS_PER_LEVEL} mạng (+1 ĐIỂM) → Cả phòng lên Cấp ${this.room.gunGameGlobalLevel}/${GUN_GAME_MAX_LEVEL}!`;
        }
      }
    }

    this.broadcastRoom({
      type: 'player_killed',
      killerId,
      killerName,
      killerTeam: 'enemy',
      victimId,
      victimName,
      victimTeam: 'enemy',
      weaponName,
      isHeadshot,
      wallbang,
      hitDirX,
      hitDirZ,
      gunGameGlobalLevel: this.room.gunGameGlobalLevel,
      leveledUp,
      levelUpBanner,
      stats: this.room.stats,
      respawnSec: RESPAWN_DELAY_MS / 1000
    });
    this.broadcastRoomState();

    // Hẹn đúng 3 giây sau mới hồi sinh nạn nhân
    this.clearRespawnTimer(victimId);
    if (this.room.phase === 'PLAYING') {
      const timer = setTimeout(() => {
        this.respawnTimers.delete(victimId);
        if (this.findHumanSlot(victimId) === -1 || this.room.phase !== 'PLAYING') return;
        const respawnPoint = this.pickSafeSpawn(victimId);
        this.room.vitals[victimId] = {
          hp: 100,
          armor: 50,
          alive: true,
          invulnUntil: Date.now() + SPAWN_INVULN_MS
        };
        this.room.spawns[victimId] = respawnPoint;
        this.room.positions[victimId] = { x: respawnPoint.x, y: 0, z: respawnPoint.z };
        const victimClient = this.clients.get(victimId);
        if (victimClient) {
          this.sendTo(victimClient, {
            type: 'player_respawn',
            gunGameGlobalLevel: this.room.gunGameGlobalLevel,
            spawn: respawnPoint
          });
        }
      }, RESPAWN_DELAY_MS);
      this.respawnTimers.set(victimId, timer);
    }
  }

  triggerRoundEnd(triggerKillerName, triggerPoints) {
    if (this.room.phase === 'ROUND_END') return;

    for (const cid of this.respawnTimers.keys()) {
      this.clearRespawnTimer(cid);
    }

    let topName = triggerKillerName;
    let topPoints = triggerPoints;
    for (const slot of this.room.slots) {
      if (!slot || slot.type !== 'human') continue;
      const st = this.room.stats[slot.clientId];
      if (st && st.points > topPoints) {
        topPoints = st.points;
        topName = slot.name;
      }
    }

    this.room.phase = 'ROUND_END';
    this.room.roundEndsAt = Date.now() + ROUND_END_DURATION_MS;
    this.room.winnerName = topName;
    this.room.endReason = `Hoàn tất ${GUN_GAME_MAX_LEVEL}/${GUN_GAME_MAX_LEVEL} cấp súng! Hạng 1: ${topName} (${topPoints} điểm). Ván mới sau 20s!`;

    this.broadcastRoom({
      type: 'round_end',
      room: this.getPublicRoomState()
    });
    this.broadcastRoomState();

    if (this.roundResetTimer) clearTimeout(this.roundResetTimer);
    this.roundResetTimer = setTimeout(() => {
      this.resetRound();
    }, ROUND_END_DURATION_MS);
  }

  resetRound() {
    if (this.roundResetTimer) {
      clearTimeout(this.roundResetTimer);
      this.roundResetTimer = null;
    }
    for (const cid of this.respawnTimers.keys()) {
      this.clearRespawnTimer(cid);
    }

    this.room.phase = 'PLAYING';
    this.room.gunGameGlobalLevel = 1;
    this.room.roundEndsAt = null;
    this.room.winnerName = '';
    this.room.endReason = '';

    const now = Date.now();
    this.room.spawns = {};
    this.room.positions = {};
    const assignedPositions = [];
    for (const slot of this.room.slots) {
      if (!slot || slot.type !== 'human') continue;
      const sp = this.pickSafeSpawn(slot.clientId, assignedPositions);
      assignedPositions.push({ x: sp.x, z: sp.z });
      this.room.spawns[slot.clientId] = sp;
      this.room.positions[slot.clientId] = { x: sp.x, y: 0, z: sp.z };
      this.room.stats[slot.clientId] = {
        points: 0,
        killsAtLevel: 0,
        kills: 0,
        deaths: 0,
        reachedAtMs: now
      };
      this.room.vitals[slot.clientId] = {
        hp: 100,
        armor: 50,
        alive: true,
        invulnUntil: now + SPAWN_INVULN_MS
      };
    }

    const publicRoom = this.getPublicRoomState();
    for (const slot of this.room.slots) {
      if (!slot || slot.type !== 'human') continue;
      const client = this.clients.get(slot.clientId);
      if (client) {
        this.sendTo(client, {
          type: 'round_reset',
          room: publicRoom,
          spawn: this.room.spawns[slot.clientId]
        });
      }
    }
    this.broadcastRoomState();
  }

  findHumanSlot(clientId) {
    return this.room.slots.findIndex((s) => s && s.type === 'human' && s.clientId === clientId);
  }

  removeClientFromRoom(clientId) {
    this.clearRespawnTimer(clientId);
    const idx = this.findHumanSlot(clientId);
    if (idx === -1) return;

    this.room.slots[idx] = null;
    delete this.room.stats[clientId];
    delete this.room.vitals[clientId];
    delete this.room.positions[clientId];
    delete this.room.spawns[clientId];

    const anyHuman = this.room.slots.some((s) => s && s.type === 'human');
    if (!anyHuman) {
      if (this.roundResetTimer) {
        clearTimeout(this.roundResetTimer);
        this.roundResetTimer = null;
      }
      this.room = this.createFreshRoom();
    }

    this.broadcastRoomState();
  }

  getPublicRoomState() {
    return {
      exists: this.room.exists,
      id: this.room.id,
      phase: this.room.phase,
      mode: this.room.mode,
      mapId: this.room.mapId,
      maxSlots: MAX_ROOM_SLOTS,
      gunGameGlobalLevel: this.room.gunGameGlobalLevel,
      roundEndsAt: this.room.roundEndsAt,
      winnerName: this.room.winnerName,
      endReason: this.room.endReason,
      slots: this.room.slots,
      stats: this.room.stats,
      spawns: this.room.spawns
    };
  }

  sendTo(client, payload) {
    if (client.ws.readyState === 1) {
      client.ws.send(JSON.stringify(payload));
    }
  }

  sendError(client, message) {
    this.sendTo(client, { type: 'error', message });
  }

  broadcastRoomState() {
    const payload = {
      type: 'room_state',
      room: this.getPublicRoomState()
    };
    for (const client of this.clients.values()) {
      this.sendTo(client, payload);
    }
  }

  broadcastRoom(payload, excludeClientId = null) {
    for (const slot of this.room.slots) {
      if (!slot || slot.type !== 'human') continue;
      if (excludeClientId && slot.clientId === excludeClientId) continue;
      const client = this.clients.get(slot.clientId);
      if (client) this.sendTo(client, payload);
    }
  }
}
