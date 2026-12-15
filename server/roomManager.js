import { randomUUID } from 'node:crypto';

export const MAX_ROOM_SLOTS = 5;
export const GUN_GAME_MAX_LEVEL = 9;
export const GUN_GAME_KILLS_PER_LEVEL = 4;
export const ROUND_END_DURATION_MS = 20_000;

export class SingleRoomManager {
  constructor() {
    this.clients = new Map(); // clientId -> { id, ws, name, appearance }
    this.room = this.createFreshRoom();
    this.roundResetTimer = null;
  }

  createFreshRoom() {
    return {
      exists: true,
      id: 'FROZEN-IO',
      phase: 'PLAYING', // 'PLAYING' | 'ROUND_END'
      mode: 'gungame',
      mapId: 'de_frozen',
      gunGameGlobalLevel: 1,
      roundEndsAt: null,
      winnerName: '',
      endReason: '',
      slots: Array.from({ length: MAX_ROOM_SLOTS }, () => null),
      stats: {} // clientId -> { points, killsAtLevel, kills, deaths, reachedAtMs }
    };
  }

  addClient(ws) {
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
          this.sendTo(client, { type: 'game_started', room: this.getPublicRoomState() });
          return;
        }

        const emptyIdx = this.room.slots.findIndex((s) => s === null);
        if (emptyIdx === -1) {
          this.sendError(client, 'Phòng đã đầy (tối đa 5 người chơi).');
          return;
        }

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

        this.broadcastRoomState();
        this.sendTo(client, { type: 'game_started', room: this.getPublicRoomState() });
        break;
      }

      case 'leave_room':
        this.removeClientFromRoom(client.id);
        break;

      case 'player_state': {
        if (this.findHumanSlot(client.id) === -1) return;
        this.broadcastRoom(
          {
            type: 'player_state',
            clientId: client.id,
            state: msg.state
          },
          client.id
        );
        break;
      }

      case 'player_fire': {
        if (this.findHumanSlot(client.id) === -1) return;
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
        const targetClient = this.clients.get(msg.targetId);
        if (!targetClient) return;
        this.sendTo(targetClient, {
          type: 'player_hit',
          attackerId: client.id,
          attackerName: client.name,
          rawDamage: Number(msg.rawDamage) || 0,
          zone: msg.zone,
          weaponId: msg.weaponId,
          isHeadshot: Boolean(msg.isHeadshot),
          wallbang: Boolean(msg.wallbang)
        });
        break;
      }

      case 'player_killed': {
        if (this.findHumanSlot(client.id) === -1) return;
        const victimId = client.id;
        const killerId = typeof msg.killerId === 'string' ? msg.killerId : '';

        if (this.room.stats[victimId]) {
          this.room.stats[victimId].deaths += 1;
        }

        let leveledUp = false;
        let levelUpBanner = '';
        const killerClient = this.clients.get(killerId);
        const killerName = killerClient ? killerClient.name : (msg.killerName || 'Người chơi');

        if (this.room.phase === 'PLAYING' && killerId && killerId !== victimId && this.room.stats[killerId]) {
          const ks = this.room.stats[killerId];
          ks.kills += 1;
          ks.killsAtLevel += 1;

          if (ks.killsAtLevel >= GUN_GAME_KILLS_PER_LEVEL) {
            ks.points += 1;
            ks.reachedAtMs = Date.now();

            if (this.room.gunGameGlobalLevel >= GUN_GAME_MAX_LEVEL) {
              // Hết round -> Show bảng điểm 20s rồi reset game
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
          victimName: client.name,
          victimTeam: 'enemy',
          weaponName: msg.weaponName || 'Súng',
          isHeadshot: Boolean(msg.isHeadshot),
          wallbang: Boolean(msg.wallbang),
          gunGameGlobalLevel: this.room.gunGameGlobalLevel,
          leveledUp,
          levelUpBanner,
          stats: this.room.stats
        });
        this.broadcastRoomState();
        break;
      }

      default:
        break;
    }
  }

  triggerRoundEnd(triggerKillerName, triggerPoints) {
    if (this.room.phase === 'ROUND_END') return;

    // Tìm người điểm cao nhất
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
    this.room.phase = 'PLAYING';
    this.room.gunGameGlobalLevel = 1;
    this.room.roundEndsAt = null;
    this.room.winnerName = '';
    this.room.endReason = '';

    const now = Date.now();
    for (const slot of this.room.slots) {
      if (!slot || slot.type !== 'human') continue;
      this.room.stats[slot.clientId] = {
        points: 0,
        killsAtLevel: 0,
        kills: 0,
        deaths: 0,
        reachedAtMs: now
      };
    }

    this.broadcastRoom({
      type: 'round_reset',
      room: this.getPublicRoomState()
    });
    this.broadcastRoomState();
  }

  findHumanSlot(clientId) {
    return this.room.slots.findIndex((s) => s && s.type === 'human' && s.clientId === clientId);
  }

  removeClientFromRoom(clientId) {
    const idx = this.findHumanSlot(clientId);
    if (idx === -1) return;

    this.room.slots[idx] = null;
    delete this.room.stats[clientId];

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
      stats: this.room.stats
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
