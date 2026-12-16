import type { BotPatrolConfig } from '../targets/DummyTarget';

export type LaneId = 'left' | 'mid' | 'right';
export type MapGameMode = 'practice' | 'match' | 'gungame' | 'awp';

export interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number;
}

export interface MapBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface SpawnPoint {
  x: number;
  z: number;
  rotY: number;
}

export type WorldMaterialId =
  | 'snow_stone'
  | 'snow_cap'
  | 'ice_wall'
  | 'wood_crate'
  | 'crate_amber'
  | 'bunker_concrete'
  | 'slate_wall'
  | 'backstop_dark'
  | 'steel_dark'
  | 'spray_board'
  | 'counter_body'
  | 'counter_trim'
  | 'cover_cyan'
  | 'sandstone'
  | 'desert_wall'
  | 'desert_trim'
  | 'container_red'
  | 'container_blue'
  | 'container_green'
  | 'barrel_metal'
  | 'brick_wall';

export type WorldObjectType =
  | 'box'
  | 'wall'
  | 'crate'
  | 'bunker'
  | 'ice_wall'
  | 'ice_block'
  | 'platform'
  | 'pillar'
  | 'barrel'
  | 'container'
  | 'spray_wall'
  | 'counter'
  | 'sign';

export type TopCapStyle = 'none' | 'snow' | 'trim_orange' | 'sand';
export type WallPattern = 'none' | 'checker' | 'stripe_hazard' | 'stripe_band' | 'grid_tile';
export type SignDirection = 'left' | 'right' | 'both' | 'up';

export interface MapObjectDef {
  type: WorldObjectType;
  x: number;
  /** Base elevation (Y of object bottom). Defaults to 0 (resting on floor). */
  y?: number;
  z: number;
  w: number;
  h: number;
  d: number;
  rotY?: number;
  material?: WorldMaterialId;
  color?: string;
  /** Họa tiết kẻ sọc / ô caro vẽ trực tiếp lên tường để dễ phân biệt khối và chiều sâu. */
  pattern?: WallPattern;
  /** Màu phụ cho họa tiết sọc/caro (tùy chọn). */
  accentColor?: string;
  /** Dành cho type === 'sign': hướng mũi tên chỉ đường tại góc quẹo. */
  signDirection?: SignDirection;
  /** Dành cho type === 'sign': chữ ngắn hiển thị dưới mũi tên (vd: "RẼ TRÁI", "2 CỬA"). */
  signLabel?: string;
  topCap?: TopCapStyle;
  /** Whether this object blocks movement and bot line-of-sight. Defaults to true (false for 'sign'). */
  collider?: boolean;
  castShadow?: boolean;
  receiveShadow?: boolean;
}

export type FloorZoneDef =
  | {
      kind: 'rect';
      minX: number;
      maxX: number;
      minZ: number;
      maxZ: number;
      colors: [string, string];
    }
  | {
      kind: 'lineZ';
      zValues: number[];
      color: string;
    }
  | {
      kind: 'lineX';
      xValues: number[];
      color: string;
    };

export interface MapFloorDef {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Kích thước mỗi ô gạch InstancedMesh (mặc định 1m; map siêu rộng 3x dùng 2m để mượt 60fps) */
  tileSize?: number;
  foundationColor?: string;
  baseColors: [string, string];
  zones?: FloorZoneDef[];
}

export interface MapThemeDef {
  skyColor: string;
  fogColor: string;
  fogNear: number;
  fogFar: number;
  ambientIntensity?: number;
  hemiSkyColor?: string;
  hemiGroundColor?: string;
  hemiIntensity?: number;
  sunColor?: string;
  sunIntensity?: number;
}

export interface BuyBarrierDef {
  team: 'ally' | 'enemy';
  x: number;
  z: number;
  width: number;
  height?: number;
  rotY?: number;
  colliderMinX?: number;
  colliderMaxX?: number;
  colliderMinZ: number;
  colliderMaxZ: number;
}

export interface JumpPadDef {
  x: number;
  z: number;
  radius?: number;
  targetX: number;
  targetZ: number;
  /** Độ cao đỉnh quỹ đạo nhảy tính từ mặt sàn (m), mặc định 11m */
  peakHeight?: number;
  color?: string;
}

export interface MapDefinition {
  version: 1;
  id: string;
  name: string;
  mode: MapGameMode;
  description?: string;
  theme: MapThemeDef;
  bounds: MapBounds;
  floor: MapFloorDef;
  objects: MapObjectDef[];
  buyBarriers?: BuyBarrierDef[];
  jumpPads?: JumpPadDef[];
  playerSpawn?: SpawnPoint;
  allySpawns?: SpawnPoint[];
  enemySpawns?: SpawnPoint[];
  ffaSpawns?: SpawnPoint[];
  laneWaypoints?: Record<LaneId, { ally: [number, number][]; enemy: [number, number][] }>;
  practiceDummies?: BotPatrolConfig[];
  navGridConfig?: {
    cellSize?: number;
    agentRadius?: number;
  };
}

export interface MapManifestEntry {
  id: string;
  name: string;
  mode: MapGameMode;
  file: string;
  tag: string;
  description: string;
  meta: string;
  accentColor: string;
  sizeLabel: string;
}

export interface MapManifest {
  version: 1;
  maps: MapManifestEntry[];
}
