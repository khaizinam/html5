import { randomUUID } from 'node:crypto';

export const MAX_ROOM_SLOTS = 10;

const VALID_MODES = new Set(['match', 'gungame', 'awp', 'practice']);
const VALID_BOT_DIFFS = new Set(['medium', 'hard']);

function createEmptyRoom() {
  return {
    exists: false,
    id: null,
    hostId: null,
    phase: 'LOBBY',
    mode: 'match',
    mapId: 'de_frozen',
    slots: Array.from({ length: MAX_ROOM_SLOTS }, () => null)
  };
}

function slotTeamForIndex(index) {
  return index < 5 ? 'ally' : 'enemy';
}

export class SingleRoomManager {
  constructor() {
    this.clients = new Map(); // clientId -> { id, ws, name, appearance }
    this.room = createEmptyRoom();
    this.botCounter = 1;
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

      case 'create_room': {
        if (this.room.exists) {
          this.sendError(client, 'Đã có phòng đang hoạt động trên server (tối đa 1 phòng). Hãy bấm Tham gia phòng!');
          return;
        }
        const cleanName = typeof msg.name === 'string' ? msg.name.trim().slice(0, 20) : '';
        if (cleanName) client.name = cleanName;
        if (msg.appearance && typeof msg.appearance === 'object') {
          client.appearance = msg.appearance;
        }

        const mode = VALID_MODES.has(msg.mode) ? msg.mode : 'match';
        const mapId = typeof msg.mapId === 'string' && msg.mapId.trim() ? msg.mapId.trim() : 'de_frozen';

        this.room = createEmptyRoom();
        this.room.exists = true;
        this.room.id = randomUUID().slice(0, 6).toUpperCase();
        this.room.hostId = client.id;
        this.room.phase = 'LOBBY';
        this.room.mode = mode;
        this.room.mapId = mapId;
        this.botCounter = 1;

        this.room.slots[0] = {
          type: 'human',
          clientId: client.id,
          name: client.name,
          team: slotTeamForIndex(0),
          appearance: client.appearance
        };
        this.broadcastRoomState();
        break;
      }

      case 'join_room': {
        if (!this.room.exists) {
          this.sendError(client, 'Chưa có phòng nào được tạo.');
          return;
        }
        const cleanName = typeof msg.name === 'string' ? msg.name.trim().slice(0, 20) : '';
        if (cleanName) client.name = cleanName;
        if (msg.appearance && typeof msg.appearance === 'object') {
          client.appearance = msg.appearance;
        }

        const existingIdx = this.findHumanSlot(client.id);
        if (existingIdx !== -1) {
          this.broadcastRoomState();
          if (this.room.phase === 'IN_GAME') {
            this.sendTo(client, { type: 'game_started', room: this.getPublicRoomState() });
          }
          return;
        }

        const emptyIdx = this.findBalancedEmptySlot();
        if (emptyIdx === -1) {
          this.sendError(client, 'Phòng đã đầy (tối đa 10 vị trí).');
          return;
        }

        this.room.slots[emptyIdx] = {
          type: 'human',
          clientId: client.id,
          name: client.name,
          team: slotTeamForIndex(emptyIdx),
          appearance: client.appearance
        };
        this.broadcastRoomState();
        if (this.room.phase === 'IN_GAME') {
          this.sendTo(client, { type: 'game_started', room: this.getPublicRoomState() });
        }
        break;
      }

      case 'leave_room':
        this.removeClientFromRoom(client.id);
        break;

      case 'update_room_settings': {
        if (!this.isHost(client.id) || !this.room.exists) return;
        if (VALID_MODES.has(msg.mode)) this.room.mode = msg.mode;
        if (typeof msg.mapId === 'string' && msg.mapId.trim()) this.room.mapId = msg.mapId.trim();
        this.broadcastRoomState();
        break;
      }

      case 'add_bot': {
        if (!this.isHost(client.id) || !this.room.exists) return;
        const idx =
          typeof msg.slotIndex === 'number' &&
          msg.slotIndex >= 0 &&
          msg.slotIndex < MAX_ROOM_SLOTS &&
          this.room.slots[msg.slotIndex] === null
            ? msg.slotIndex
            : this.room.slots.findIndex((s) => s === null);
        if (idx === -1) {
          this.sendError(client, 'Không còn vị trí trống để thêm Bot.');
          return;
        }
        const difficulty = VALID_BOT_DIFFS.has(msg.difficulty) ? msg.difficulty : 'medium';
        const botNum = this.botCounter++;
        this.room.slots[idx] = {
          type: 'bot',
          botId: `bot-${botNum}`,
          name: `Bot ${botNum}`,
          team: slotTeamForIndex(idx),
          difficulty
        };
        this.broadcastRoomState();
        break;
      }

      case 'remove_bot': {
        if (!this.isHost(client.id) || !this.room.exists) return;
        const idx = msg.slotIndex;
        if (
          typeof idx === 'number' &&
          idx >= 0 &&
          idx < MAX_ROOM_SLOTS &&
          this.room.slots[idx]?.type === 'bot'
        ) {
          this.room.slots[idx] = null;
          this.broadcastRoomState();
        }
        break;
      }

      case 'set_bot_difficulty': {
        if (!this.isHost(client.id) || !this.room.exists) return;
        const idx = msg.slotIndex;
        const difficulty = VALID_BOT_DIFFS.has(msg.difficulty) ? msg.difficulty : null;
        if (
          difficulty &&
          typeof idx === 'number' &&
          idx >= 0 &&
          idx < MAX_ROOM_SLOTS &&
          this.room.slots[idx]?.type === 'bot'
        ) {
          this.room.slots[idx].difficulty = difficulty;
          this.broadcastRoomState();
        }
        break;
      }

      case 'swap_slot': {
        if (!this.room.exists || this.room.phase !== 'LOBBY') return;
        const targetIdx = msg.targetIndex;
        if (
          typeof targetIdx !== 'number' ||
          targetIdx < 0 ||
          targetIdx >= MAX_ROOM_SLOTS ||
          this.room.slots[targetIdx] !== null
        ) {
          return;
        }
        const currentIdx = this.findHumanSlot(client.id);
        if (currentIdx === -1) return;
        const slot = this.room.slots[currentIdx];
        this.room.slots[currentIdx] = null;
        slot.team = slotTeamForIndex(targetIdx);
        this.room.slots[targetIdx] = slot;
        this.broadcastRoomState();
        break;
      }

      case 'start_game': {
        if (!this.isHost(client.id) || !this.room.exists) return;
        this.room.phase = 'IN_GAME';
        this.broadcastRoom({
          type: 'game_started',
          room: this.getPublicRoomState()
        });
        this.broadcastRoomState();
        break;
      }

      case 'return_to_lobby': {
        if (!this.isHost(client.id) || !this.room.exists) return;
        this.room.phase = 'LOBBY';
        this.broadcastRoom({
          type: 'returned_to_lobby',
          room: this.getPublicRoomState()
        });
        this.broadcastRoomState();
        break;
      }

      case 'player_state': {
        if (!this.room.exists || this.findHumanSlot(client.id) === -1) return;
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
        if (!this.room.exists || this.findHumanSlot(client.id) === -1) return;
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
        if (!this.room.exists || this.findHumanSlot(client.id) === -1) return;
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
        if (!this.room.exists || this.findHumanSlot(client.id) === -1) return;
        this.broadcastRoom(
          {
            type: 'player_killed',
            killerId: msg.killerId,
            killerName: msg.killerName,
            killerTeam: msg.killerTeam,
            victimId: client.id,
            victimName: client.name,
            victimTeam: msg.victimTeam,
            weaponName: msg.weaponName,
            isHeadshot: Boolean(msg.isHeadshot),
            wallbang: Boolean(msg.wallbang)
          },
          client.id
        );
        break;
      }

      case 'bots_sync': {
        if (!this.isHost(client.id) || !this.room.exists) return;
        this.broadcastRoom(
          {
            type: 'bots_sync',
            bots: msg.bots
          },
          client.id
        );
        break;
      }

      default:
        break;
    }
  }

  isHost(clientId) {
    return this.room.exists && this.room.hostId === clientId;
  }

  findHumanSlot(clientId) {
    return this.room.slots.findIndex((s) => s && s.type === 'human' && s.clientId === clientId);
  }

  findBalancedEmptySlot() {
    let allyCount = 0;
    let enemyCount = 0;
    for (let i = 0; i < MAX_ROOM_SLOTS; i++) {
      if (this.room.slots[i]) {
        if (i < 5) allyCount++;
        else enemyCount++;
      }
    }
    if (enemyCount < allyCount) {
      for (let i = 5; i < MAX_ROOM_SLOTS; i++) {
        if (!this.room.slots[i]) return i;
      }
    }
    for (let i = 0; i < MAX_ROOM_SLOTS; i++) {
      if (!this.room.slots[i]) return i;
    }
    return -1;
  }

  removeClientFromRoom(clientId) {
    if (!this.room.exists) return;
    const idx = this.findHumanSlot(clientId);
    if (idx === -1) return;

    this.room.slots[idx] = null;

    // Tìm người chơi còn lại để chuyển quyền chủ phòng; nếu hết người thì giải phóng phòng
    const nextHuman = this.room.slots.find((s) => s && s.type === 'human');
    if (!nextHuman) {
      this.room = createEmptyRoom();
    } else if (this.room.hostId === clientId) {
      this.room.hostId = nextHuman.clientId;
    }

    this.broadcastRoomState();
  }

  getPublicRoomState() {
    return {
      exists: this.room.exists,
      id: this.room.id,
      hostId: this.room.hostId,
      phase: this.room.phase,
      mode: this.room.mode,
      mapId: this.room.mapId,
      maxSlots: MAX_ROOM_SLOTS,
      slots: this.room.slots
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
