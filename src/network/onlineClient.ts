import type { BotDifficulty } from '../state/controlSettingsStore';
import type { CharacterAppearance } from '../three/character/types';
import type { GameMode } from '../three/ArenaEngine';
import type { HitboxZone, WeaponId } from '../three/weapons/weaponConfigs';

export interface HumanRoomSlot {
  type: 'human';
  clientId: string;
  name: string;
  team: 'ally' | 'enemy';
  appearance: CharacterAppearance | null;
}

export interface BotRoomSlot {
  type: 'bot';
  botId: string;
  name: string;
  team: 'ally' | 'enemy';
  difficulty: BotDifficulty;
}

export type RoomSlot = HumanRoomSlot | BotRoomSlot | null;

export interface PublicRoomState {
  exists: boolean;
  id: string | null;
  hostId: string | null;
  phase: 'LOBBY' | 'IN_GAME';
  mode: GameMode;
  mapId: string;
  maxSlots: number;
  slots: RoomSlot[];
}

export interface RemotePlayerSyncState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  isCrouching: boolean;
  weaponId: WeaponId;
  hp: number;
  armor: number;
  alive: boolean;
  team: 'ally' | 'enemy';
}

export interface OnlineSnapshot {
  status: 'disconnected' | 'connecting' | 'connected';
  clientId: string | null;
  error: string | null;
  pingMs: number | null;
  room: PublicRoomState;
}

export type OnlineGameEvent =
  | { type: 'game_started'; room: PublicRoomState }
  | { type: 'returned_to_lobby'; room: PublicRoomState }
  | { type: 'player_state'; clientId: string; state: RemotePlayerSyncState }
  | {
      type: 'player_fire';
      clientId: string;
      weaponId: WeaponId;
      start: [number, number, number];
      end: [number, number, number];
    }
  | {
      type: 'player_hit';
      attackerId: string;
      attackerName: string;
      rawDamage: number;
      zone: HitboxZone;
      weaponId: WeaponId;
      isHeadshot: boolean;
      wallbang: boolean;
    }
  | {
      type: 'player_killed';
      killerId: string;
      killerName: string;
      killerTeam: 'ally' | 'enemy';
      victimId: string;
      victimName: string;
      victimTeam: 'ally' | 'enemy';
      weaponName: string;
      isHeadshot: boolean;
      wallbang: boolean;
    }
  | {
      type: 'bots_sync';
      bots: Array<{
        id: string;
        x: number;
        y: number;
        z: number;
        yaw: number;
        hp: number;
        armor: number;
        alive: boolean;
        weaponId: WeaponId;
      }>;
    };

const EMPTY_ROOM: PublicRoomState = {
  exists: false,
  id: null,
  hostId: null,
  phase: 'LOBBY',
  mode: 'match',
  mapId: 'de_frozen',
  maxSlots: 10,
  slots: Array.from({ length: 10 }, () => null)
};

class OnlineClient {
  private ws: WebSocket | null = null;
  private pingTimer: number | null = null;
  private stateListeners = new Set<(snap: OnlineSnapshot) => void>();
  private gameEventListeners = new Set<(ev: OnlineGameEvent) => void>();

  private snapshot: OnlineSnapshot = {
    status: 'disconnected',
    clientId: null,
    error: null,
    pingMs: null,
    room: EMPTY_ROOM
  };

  public getSnapshot(): OnlineSnapshot {
    return this.snapshot;
  }

  public subscribe(listener: (snap: OnlineSnapshot) => void): () => void {
    this.stateListeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  public subscribeGameEvents(listener: (ev: OnlineGameEvent) => void): () => void {
    this.gameEventListeners.add(listener);
    return () => {
      this.gameEventListeners.delete(listener);
    };
  }

  private emitState(patch: Partial<OnlineSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.stateListeners) {
      listener(this.snapshot);
    }
  }

  private emitGameEvent(ev: OnlineGameEvent): void {
    for (const listener of this.gameEventListeners) {
      listener(ev);
    }
  }

  public connect(url: string): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.disconnect();
    this.emitState({ status: 'connecting', error: null });

    let socket: WebSocket;
    try {
      socket = new WebSocket(url);
    } catch {
      this.emitState({
        status: 'disconnected',
        error: `URL WebSocket không hợp lệ: ${url}`
      });
      return;
    }

    this.ws = socket;

    socket.onopen = () => {
      this.emitState({ status: 'connected', error: null });
      this.send({ type: 'ping', ts: Date.now() });
      this.pingTimer = window.setInterval(() => {
        this.send({ type: 'ping', ts: Date.now() });
      }, 3000);
    };

    socket.onmessage = (event) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(event.data)) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = msg.type;
      if (type === 'welcome') {
        this.emitState({
          clientId: (msg.clientId as string) ?? null,
          room: (msg.room as PublicRoomState) ?? EMPTY_ROOM,
          error: null
        });
      } else if (type === 'pong') {
        const ts = typeof msg.ts === 'number' ? msg.ts : Date.now();
        this.emitState({ pingMs: Math.max(1, Date.now() - ts) });
      } else if (type === 'room_state') {
        this.emitState({ room: (msg.room as PublicRoomState) ?? EMPTY_ROOM, error: null });
      } else if (type === 'error') {
        this.emitState({ error: String(msg.message ?? 'Lỗi kết nối server.') });
      } else if (type === 'game_started' || type === 'returned_to_lobby') {
        const room = (msg.room as PublicRoomState) ?? this.snapshot.room;
        this.emitState({ room, error: null });
        this.emitGameEvent({ type, room } as OnlineGameEvent);
      } else if (
        type === 'player_state' ||
        type === 'player_fire' ||
        type === 'player_hit' ||
        type === 'player_killed' ||
        type === 'bots_sync'
      ) {
        this.emitGameEvent(msg as unknown as OnlineGameEvent);
      }
    };

    socket.onerror = () => {
      this.emitState({
        error: `Không thể kết nối tới ${url}. Hãy chạy "npm run server" ở terminal.`
      });
    };

    socket.onclose = () => {
      if (this.pingTimer !== null) {
        window.clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
      this.ws = null;
      this.emitState({
        status: 'disconnected',
        clientId: null,
        pingMs: null,
        room: EMPTY_ROOM
      });
    };
  }

  public disconnect(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
    this.emitState({
      status: 'disconnected',
      clientId: null,
      pingMs: null,
      room: EMPTY_ROOM
    });
  }

  public send(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public isInRoom(): boolean {
    const cid = this.snapshot.clientId;
    if (!cid || !this.snapshot.room.exists) return false;
    return this.snapshot.room.slots.some((s) => s?.type === 'human' && s.clientId === cid);
  }

  public isHost(): boolean {
    return (
      Boolean(this.snapshot.clientId) &&
      this.snapshot.room.exists &&
      this.snapshot.room.hostId === this.snapshot.clientId
    );
  }

  public getMyTeam(): 'ally' | 'enemy' {
    const cid = this.snapshot.clientId;
    const slot = this.snapshot.room.slots.find((s) => s?.type === 'human' && s.clientId === cid);
    return slot?.type === 'human' ? slot.team : 'ally';
  }

  public createRoom(name: string, mode: GameMode, mapId: string, appearance: CharacterAppearance): void {
    this.send({ type: 'create_room', name, mode, mapId, appearance });
  }

  public joinRoom(name: string, appearance: CharacterAppearance): void {
    this.send({ type: 'join_room', name, appearance });
  }

  public leaveRoom(): void {
    this.send({ type: 'leave_room' });
  }

  public updateRoomSettings(mode: GameMode, mapId: string): void {
    this.send({ type: 'update_room_settings', mode, mapId });
  }

  public addBot(slotIndex: number, difficulty: BotDifficulty): void {
    this.send({ type: 'add_bot', slotIndex, difficulty });
  }

  public removeBot(slotIndex: number): void {
    this.send({ type: 'remove_bot', slotIndex });
  }

  public setBotDifficulty(slotIndex: number, difficulty: BotDifficulty): void {
    this.send({ type: 'set_bot_difficulty', slotIndex, difficulty });
  }

  public swapSlot(targetIndex: number): void {
    this.send({ type: 'swap_slot', targetIndex });
  }

  public startGame(): void {
    this.send({ type: 'start_game' });
  }

  public returnToLobby(): void {
    this.send({ type: 'return_to_lobby' });
  }
}

export const onlineClient = new OnlineClient();
