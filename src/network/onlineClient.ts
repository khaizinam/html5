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

export type RoomSlot = HumanRoomSlot | null;

export interface OnlinePlayerStat {
  points: number;
  killsAtLevel: number;
  kills: number;
  deaths: number;
  reachedAtMs: number;
}

export interface OnlineSpawnPoint {
  x: number;
  z: number;
  rotY: number;
}

export interface PublicRoomState {
  exists: boolean;
  id: string | null;
  phase: 'PLAYING' | 'ROUND_END';
  mode: GameMode;
  mapId: string;
  maxSlots: number;
  gunGameGlobalLevel: number;
  roundEndsAt: number | null;
  winnerName: string;
  endReason: string;
  slots: RoomSlot[];
  stats: Record<string, OnlinePlayerStat>;
  spawns?: Record<string, OnlineSpawnPoint>;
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
  | { type: 'game_started'; room: PublicRoomState; spawn?: OnlineSpawnPoint }
  | { type: 'round_end'; room: PublicRoomState }
  | { type: 'round_reset'; room: PublicRoomState; spawn?: OnlineSpawnPoint }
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
      type: 'player_damaged';
      attackerId: string;
      attackerName: string;
      hp: number;
      armor: number;
      hpDamage: number;
      armorDamage: number;
      rawDamage: number;
      weaponId: WeaponId;
      isHeadshot: boolean;
      wallbang: boolean;
      killed: boolean;
      hitDirX?: number;
      hitDirZ?: number;
    }
  | {
      type: 'hit_confirm';
      targetId: string;
      zone: HitboxZone;
      rawDamage: number;
      hpDamage: number;
      armorDamage: number;
      hpRemaining: number;
      armorRemaining: number;
      isHeadshot: boolean;
      killed: boolean;
      hitDirX?: number;
      hitDirZ?: number;
    }
  | {
      type: 'player_respawn';
      gunGameGlobalLevel: number;
      spawn?: OnlineSpawnPoint;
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
      hitDirX?: number;
      hitDirZ?: number;
      gunGameGlobalLevel: number;
      leveledUp: boolean;
      levelUpBanner: string;
      stats: Record<string, OnlinePlayerStat>;
    };

const EMPTY_ROOM: PublicRoomState = {
  exists: false,
  id: null,
  phase: 'PLAYING',
  mode: 'gungame',
  mapId: 'de_construction',
  maxSlots: 5,
  gunGameGlobalLevel: 1,
  roundEndsAt: null,
  winnerName: '',
  endReason: '',
  slots: Array.from({ length: 5 }, () => null),
  stats: {}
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
      } else if (type === 'game_started' || type === 'round_end' || type === 'round_reset') {
        const room = (msg.room as PublicRoomState) ?? this.snapshot.room;
        const spawn = msg.spawn as OnlineSpawnPoint | undefined;
        this.emitState({ room, error: null });
        this.emitGameEvent({ type, room, ...(spawn ? { spawn } : {}) } as OnlineGameEvent);
      } else if (
        type === 'player_state' ||
        type === 'player_fire' ||
        type === 'player_hit' ||
        type === 'player_damaged' ||
        type === 'hit_confirm' ||
        type === 'player_respawn' ||
        type === 'player_killed'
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

  public joinRoom(name: string, appearance: CharacterAppearance): void {
    this.send({ type: 'join_room', name, appearance });
  }

  public leaveRoom(): void {
    this.send({ type: 'leave_room' });
  }
}

export const onlineClient = new OnlineClient();
