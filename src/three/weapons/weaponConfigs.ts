export type HitboxZone = 'head' | 'chest' | 'stomach' | 'arm' | 'leg';

export type WeaponId =
  | 'knife'
  | 'classic'
  | 'glock'
  | 'eagle'
  | 'spectre'
  | 'phantom'
  | 'vandal'
  | 'odin'
  | 'operator';

export type WeaponSlot = 'primary' | 'sidearm' | 'melee';
export type ShopCategory = 'sidearm' | 'smg' | 'rifle' | 'heavy' | 'sniper';
export type ArmorTier = 'none' | 'light' | 'heavy';

export interface SprayStep {
  pitchDeg: number;
  yawDeg: number;
}

export interface DamageRangeTier {
  label: string;
  maxDistMeters: number;
  head: number;
  body: number;
  leg: number;
}

export interface WeaponConfig {
  id: WeaponId;
  name: string;
  subtitle: string;
  slot: WeaponSlot;
  category?: ShopCategory;
  price: number;
  /** Khối lượng súng (kg) ảnh hưởng trực tiếp tới tốc độ di chuyển */
  weightKg: number;
  automatic: boolean;
  rpm: number;
  magazineSize: number;
  /** Tổng số băng đạn khi mua (1 băng lắp sẵn + các băng dự trữ; Odin = 3, súng khác = 4) */
  totalMagazines: number;
  reloadSeconds: number;
  isMelee?: boolean;
  meleeRangeMeters?: number;
  /** Cho phép bật chế độ nhắm (ADS) bằng chuột phải / F hay không */
  canAim: boolean;
  /** Nếu > 0: chuột phải bắn chùm nhiều viên một lúc (như Classic shotgun 4 viên) */
  altFireBurstCount?: number;
  altFireSpreadDeg?: number;
  altFireCooldownSec?: number;
  /** Độ trễ quay nòng khi đè nút bắn trước khi xả đạn (giây, dùng cho Odin) */
  spinUpSeconds?: number;
  /** Thời gian kéo nạp/lên đạn sau mỗi phát bắn (dùng cho Súng nhắm & Lục quay) */
  boltCycleSeconds?: number;
  /** Có tự hủy nhắm sau mỗi phát bắn hay không (true với Súng nhắm OP) */
  unscopeAfterShot?: boolean;
  /** Ẩn tâm ngắm khi chưa bật nhắm (dùng cho súng nhắm) */
  hideHipCrosshair?: boolean;
  /** Có ống ngắm Sniper Scope toàn màn hình khi bật nhắm */
  hasSniperScope?: boolean;
  moveSpeedMultiplier: number;
  baseInaccuracyDeg: number;
  runInaccuracyDeg: number;
  walkInaccuracyDeg: number;
  horizontalMoveBias: number;
  sprayInaccuracyDeg: number;
  crouchRecoilMultiplier: number;
  crouchSpreadMultiplier: number;
  adsRecoilMultiplier: number;
  adsSpreadMultiplier: number;
  adsFov: number;
  recoverySpeedDeg: number;
  damageTiers: DamageRangeTier[];
  sprayPattern: SprayStep[];
}

export const HITBOX_LABELS: Record<HitboxZone, string> = {
  head: 'ĐẦU',
  stomach: 'BỤNG',
  chest: 'NGỰC',
  arm: 'TAY',
  leg: 'CHÂN'
};

const AK_VANDAL_PATTERN: SprayStep[] = [
  { pitchDeg: 0.62, yawDeg: -0.05 },
  { pitchDeg: 0.95, yawDeg: 0.08 },
  { pitchDeg: 1.30, yawDeg: -0.10 },
  { pitchDeg: 1.65, yawDeg: 0.20 },
  { pitchDeg: 1.85, yawDeg: -0.28 },
  { pitchDeg: 1.90, yawDeg: -0.38 },
  { pitchDeg: 1.72, yawDeg: 0.30 },
  { pitchDeg: 1.42, yawDeg: -0.62 },
  { pitchDeg: 1.12, yawDeg: -1.05 },
  { pitchDeg: 0.72, yawDeg: -1.38 },
  { pitchDeg: 0.44, yawDeg: -1.58 },
  { pitchDeg: 0.28, yawDeg: -1.22 },
  { pitchDeg: 0.20, yawDeg: -0.50 },
  { pitchDeg: 0.16, yawDeg: 0.82 },
  { pitchDeg: 0.18, yawDeg: 1.50 },
  { pitchDeg: 0.20, yawDeg: 1.68 },
  { pitchDeg: 0.18, yawDeg: 1.45 },
  { pitchDeg: 0.14, yawDeg: 1.00 },
  { pitchDeg: 0.10, yawDeg: 0.40 },
  { pitchDeg: 0.12, yawDeg: -0.92 },
  { pitchDeg: 0.14, yawDeg: -1.48 },
  { pitchDeg: 0.14, yawDeg: -1.45 },
  { pitchDeg: 0.10, yawDeg: -0.95 },
  { pitchDeg: 0.12, yawDeg: 0.45 },
  { pitchDeg: 0.14, yawDeg: 1.22 }
];

const PHANTOM_PATTERN: SprayStep[] = [
  { pitchDeg: 0.36, yawDeg: 0.02 },
  { pitchDeg: 0.56, yawDeg: -0.04 },
  { pitchDeg: 0.78, yawDeg: 0.05 },
  { pitchDeg: 0.96, yawDeg: -0.09 },
  { pitchDeg: 1.08, yawDeg: -0.14 },
  { pitchDeg: 1.10, yawDeg: 0.16 },
  { pitchDeg: 0.95, yawDeg: -0.32 },
  { pitchDeg: 0.74, yawDeg: -0.62 },
  { pitchDeg: 0.50, yawDeg: -0.84 },
  { pitchDeg: 0.32, yawDeg: -0.90 },
  { pitchDeg: 0.20, yawDeg: -0.64 },
  { pitchDeg: 0.14, yawDeg: 0.32 },
  { pitchDeg: 0.13, yawDeg: 0.84 },
  { pitchDeg: 0.15, yawDeg: 0.98 },
  { pitchDeg: 0.14, yawDeg: 0.86 },
  { pitchDeg: 0.11, yawDeg: 0.50 },
  { pitchDeg: 0.09, yawDeg: -0.45 },
  { pitchDeg: 0.11, yawDeg: -0.86 },
  { pitchDeg: 0.11, yawDeg: -0.82 },
  { pitchDeg: 0.09, yawDeg: 0.22 },
  { pitchDeg: 0.11, yawDeg: 0.80 },
  { pitchDeg: 0.09, yawDeg: 0.82 },
  { pitchDeg: 0.08, yawDeg: 0.32 },
  { pitchDeg: 0.09, yawDeg: -0.55 },
  { pitchDeg: 0.09, yawDeg: -0.78 },
  { pitchDeg: 0.08, yawDeg: -0.40 },
  { pitchDeg: 0.08, yawDeg: 0.36 },
  { pitchDeg: 0.08, yawDeg: 0.70 },
  { pitchDeg: 0.08, yawDeg: 0.36 },
  { pitchDeg: 0.08, yawDeg: -0.40 }
];

const SPECTRE_PATTERN: SprayStep[] = Array.from({ length: 30 }, (_, i) => {
  if (i < 5) return { pitchDeg: 0.32 + i * 0.07, yawDeg: i % 2 === 0 ? 0.05 : -0.05 };
  if (i < 12) return { pitchDeg: 0.50, yawDeg: -0.42 };
  if (i < 20) return { pitchDeg: 0.26, yawDeg: 0.58 };
  return { pitchDeg: 0.15, yawDeg: Math.sin(i * 0.9) * 0.7 };
});

const ODIN_PATTERN: SprayStep[] = Array.from({ length: 100 }, (_, i) => {
  if (i < 8) return { pitchDeg: 0.68, yawDeg: (i % 2 === 0 ? 1 : -1) * 0.14 };
  if (i < 22) return { pitchDeg: 0.40, yawDeg: Math.sin(i * 0.45) * 0.85 };
  return { pitchDeg: 0.15, yawDeg: Math.sin(i * 0.38) * 1.15 };
});

export const WEAPON_CONFIGS: Record<WeaponId, WeaponConfig> = {
  knife: {
    id: 'knife',
    name: 'Dao Cận Chiến',
    subtitle: 'Siêu nhẹ (0.4kg) • Chạy nhanh nhất',
    slot: 'melee',
    price: 0,
    weightKg: 0.4,
    automatic: false,
    rpm: 150,
    magazineSize: 0,
    totalMagazines: 0,
    reloadSeconds: 0,
    isMelee: true,
    meleeRangeMeters: 2.8,
    canAim: false,
    moveSpeedMultiplier: 1.18,
    baseInaccuracyDeg: 0,
    runInaccuracyDeg: 0,
    walkInaccuracyDeg: 0,
    horizontalMoveBias: 1,
    sprayInaccuracyDeg: 0,
    crouchRecoilMultiplier: 1,
    crouchSpreadMultiplier: 1,
    adsRecoilMultiplier: 1,
    adsSpreadMultiplier: 1,
    adsFov: 68,
    recoverySpeedDeg: 20,
    damageTiers: [{ label: '0-3m', maxDistMeters: 999, head: 75, body: 50, leg: 50 }],
    sprayPattern: [{ pitchDeg: 0, yawDeg: 0 }]
  },
  classic: {
    id: 'classic',
    name: 'Classic',
    subtitle: 'Nhỏ đen • Không nhắm • Chuột phải bắn 4 viên Shotgun',
    slot: 'sidearm',
    category: 'sidearm',
    price: 0,
    weightKg: 0.9,
    automatic: false,
    rpm: 520,
    magazineSize: 12,
    totalMagazines: 4,
    reloadSeconds: 1.75,
    canAim: false,
    altFireBurstCount: 4,
    altFireSpreadDeg: 4.6,
    altFireCooldownSec: 0.48,
    moveSpeedMultiplier: 1.06,
    baseInaccuracyDeg: 0.24,
    runInaccuracyDeg: 2.5,
    walkInaccuracyDeg: 0.8,
    horizontalMoveBias: 1.85,
    sprayInaccuracyDeg: 0.85,
    crouchRecoilMultiplier: 0.72,
    crouchSpreadMultiplier: 0.55,
    adsRecoilMultiplier: 1,
    adsSpreadMultiplier: 1,
    adsFov: 68,
    recoverySpeedDeg: 20,
    damageTiers: [
      { label: '0-7m', maxDistMeters: 7, head: 78, body: 26, leg: 22 },
      { label: '7-12m', maxDistMeters: 12, head: 66, body: 22, leg: 18 },
      { label: '12-17m', maxDistMeters: 17, head: 54, body: 18, leg: 15 },
      { label: '17m+', maxDistMeters: 999, head: 42, body: 14, leg: 12 }
    ],
    sprayPattern: [
      { pitchDeg: 0.65, yawDeg: 0.05 },
      { pitchDeg: 0.85, yawDeg: -0.16 },
      { pitchDeg: 0.95, yawDeg: 0.20 },
      { pitchDeg: 0.85, yawDeg: -0.22 }
    ]
  },
  glock: {
    id: 'glock',
    name: 'Glock-18',
    subtitle: 'Nắm xám thân đen, ổ đạn dài 20 viên • Nhấp cực nhanh',
    slot: 'sidearm',
    category: 'sidearm',
    price: 500,
    weightKg: 0.8,
    automatic: false,
    rpm: 650,
    magazineSize: 20,
    totalMagazines: 4,
    reloadSeconds: 1.8,
    canAim: true,
    moveSpeedMultiplier: 1.07,
    baseInaccuracyDeg: 0.20,
    runInaccuracyDeg: 2.1,
    walkInaccuracyDeg: 0.72,
    horizontalMoveBias: 1.75,
    sprayInaccuracyDeg: 0.75,
    crouchRecoilMultiplier: 0.7,
    crouchSpreadMultiplier: 0.52,
    adsRecoilMultiplier: 0.78,
    adsSpreadMultiplier: 0.62,
    adsFov: 56,
    recoverySpeedDeg: 24,
    damageTiers: [
      { label: '0-7m', maxDistMeters: 7, head: 72, body: 24, leg: 20 },
      { label: '7-12m', maxDistMeters: 12, head: 64, body: 21, leg: 18 },
      { label: '12-17m', maxDistMeters: 17, head: 56, body: 19, leg: 16 },
      { label: '17m+', maxDistMeters: 999, head: 46, body: 15, leg: 13 }
    ],
    sprayPattern: [
      { pitchDeg: 0.45, yawDeg: 0.03 },
      { pitchDeg: 0.62, yawDeg: -0.10 },
      { pitchDeg: 0.72, yawDeg: 0.12 },
      { pitchDeg: 0.65, yawDeg: -0.14 }
    ]
  },
  eagle: {
    id: 'eagle',
    name: 'Lục Quay R8 (6 Viên)',
    subtitle: 'Ổ quay 6 viên siêu mạnh • Bắn xong phải kéo búa nạp',
    slot: 'sidearm',
    category: 'sidearm',
    price: 800,
    weightKg: 1.6,
    automatic: false,
    rpm: 90,
    magazineSize: 6,
    totalMagazines: 4,
    reloadSeconds: 2.35,
    canAim: true,
    boltCycleSeconds: 0.72,
    unscopeAfterShot: false,
    moveSpeedMultiplier: 0.96,
    baseInaccuracyDeg: 0.10,
    runInaccuracyDeg: 4.1,
    walkInaccuracyDeg: 1.3,
    horizontalMoveBias: 2.1,
    sprayInaccuracyDeg: 1.4,
    crouchRecoilMultiplier: 0.7,
    crouchSpreadMultiplier: 0.5,
    adsRecoilMultiplier: 0.75,
    adsSpreadMultiplier: 0.58,
    adsFov: 52,
    recoverySpeedDeg: 14,
    damageTiers: [
      { label: '0-7m', maxDistMeters: 7, head: 168, body: 62, leg: 52 },
      { label: '7-12m', maxDistMeters: 12, head: 160, body: 58, leg: 48 },
      { label: '12-17m', maxDistMeters: 17, head: 154, body: 55, leg: 45 },
      { label: '17-25m', maxDistMeters: 25, head: 148, body: 52, leg: 43 },
      { label: '25m+', maxDistMeters: 999, head: 142, body: 48, leg: 40 }
    ],
    sprayPattern: [
      { pitchDeg: 2.5, yawDeg: 0.14 },
      { pitchDeg: 2.7, yawDeg: -0.35 },
      { pitchDeg: 2.8, yawDeg: 0.42 }
    ]
  },
  spectre: {
    id: 'spectre',
    name: 'Spectre',
    subtitle: 'SMG nhẹ (2.4kg) • Bắn siêu nhanh, dmg nhẹ',
    slot: 'primary',
    category: 'smg',
    price: 1600,
    weightKg: 2.4,
    automatic: true,
    rpm: 860,
    magazineSize: 30,
    totalMagazines: 4,
    reloadSeconds: 2.1,
    canAim: true,
    moveSpeedMultiplier: 0.98,
    baseInaccuracyDeg: 0.22,
    runInaccuracyDeg: 2.55,
    walkInaccuracyDeg: 0.9,
    horizontalMoveBias: 1.85,
    sprayInaccuracyDeg: 0.88,
    crouchRecoilMultiplier: 0.68,
    crouchSpreadMultiplier: 0.5,
    adsRecoilMultiplier: 0.74,
    adsSpreadMultiplier: 0.58,
    adsFov: 50,
    recoverySpeedDeg: 19,
    damageTiers: [
      { label: '0-7m', maxDistMeters: 7, head: 84, body: 28, leg: 24 },
      { label: '7-12m', maxDistMeters: 12, head: 76, body: 25, leg: 21 },
      { label: '12-17m', maxDistMeters: 17, head: 66, body: 22, leg: 18 },
      { label: '17-25m', maxDistMeters: 25, head: 56, body: 19, leg: 16 },
      { label: '25m+', maxDistMeters: 999, head: 48, body: 16, leg: 13 }
    ],
    sprayPattern: SPECTRE_PATTERN
  },
  phantom: {
    id: 'phantom',
    name: 'Phantom',
    subtitle: 'Tầm trung (3.5kg) • Giảm thanh êm tâm, bắn nhanh',
    slot: 'primary',
    category: 'rifle',
    price: 2900,
    weightKg: 3.5,
    automatic: true,
    rpm: 680,
    magazineSize: 25,
    totalMagazines: 4,
    reloadSeconds: 2.3,
    canAim: true,
    moveSpeedMultiplier: 0.90,
    baseInaccuracyDeg: 0.11,
    runInaccuracyDeg: 4.3,
    walkInaccuracyDeg: 1.35,
    horizontalMoveBias: 2.2,
    sprayInaccuracyDeg: 0.78,
    crouchRecoilMultiplier: 0.65,
    crouchSpreadMultiplier: 0.45,
    adsRecoilMultiplier: 0.7,
    adsSpreadMultiplier: 0.55,
    adsFov: 44,
    recoverySpeedDeg: 18,
    damageTiers: [
      { label: '0-7m', maxDistMeters: 7, head: 160, body: 42, leg: 35 },
      { label: '7-12m', maxDistMeters: 12, head: 154, body: 40, leg: 34 },
      { label: '12-17m', maxDistMeters: 17, head: 144, body: 37, leg: 31 },
      { label: '17-25m', maxDistMeters: 25, head: 128, body: 34, leg: 28 },
      { label: '25m+', maxDistMeters: 999, head: 116, body: 31, leg: 26 }
    ],
    sprayPattern: PHANTOM_PATTERN
  },
  vandal: {
    id: 'vandal',
    name: 'Vandal (AK)',
    subtitle: 'Tầm xa (4.1kg) • Dmg xa vẫn to (155+), giật mạnh',
    slot: 'primary',
    category: 'rifle',
    price: 2900,
    weightKg: 4.1,
    automatic: true,
    rpm: 575,
    magazineSize: 25,
    totalMagazines: 4,
    reloadSeconds: 2.4,
    canAim: true,
    moveSpeedMultiplier: 0.87,
    baseInaccuracyDeg: 0.10,
    runInaccuracyDeg: 4.9,
    walkInaccuracyDeg: 1.6,
    horizontalMoveBias: 2.35,
    sprayInaccuracyDeg: 1.15,
    crouchRecoilMultiplier: 0.65,
    crouchSpreadMultiplier: 0.45,
    adsRecoilMultiplier: 0.72,
    adsSpreadMultiplier: 0.55,
    adsFov: 44,
    recoverySpeedDeg: 15,
    damageTiers: [
      { label: '0-7m', maxDistMeters: 7, head: 164, body: 42, leg: 35 },
      { label: '7-12m', maxDistMeters: 12, head: 162, body: 41, leg: 35 },
      { label: '12-17m', maxDistMeters: 17, head: 160, body: 40, leg: 34 },
      { label: '17-25m', maxDistMeters: 25, head: 158, body: 40, leg: 34 },
      { label: '25m+', maxDistMeters: 999, head: 155, body: 39, leg: 33 }
    ],
    sprayPattern: AK_VANDAL_PATTERN
  },
  odin: {
    id: 'odin',
    name: 'Odin (100 Viên)',
    subtitle: 'Siêu nặng (8.5kg) • Súng máy 100 viên áp đảo',
    slot: 'primary',
    category: 'heavy',
    price: 3200,
    weightKg: 8.5,
    automatic: true,
    rpm: 840,
    magazineSize: 100,
    totalMagazines: 3,
    reloadSeconds: 3.6,
    canAim: true,
    spinUpSeconds: 0.2,
    moveSpeedMultiplier: 0.68,
    baseInaccuracyDeg: 0.28,
    runInaccuracyDeg: 5.8,
    walkInaccuracyDeg: 2.1,
    horizontalMoveBias: 2.5,
    sprayInaccuracyDeg: 1.12,
    crouchRecoilMultiplier: 0.6,
    crouchSpreadMultiplier: 0.42,
    adsRecoilMultiplier: 0.65,
    adsSpreadMultiplier: 0.48,
    adsFov: 44,
    recoverySpeedDeg: 14,
    damageTiers: [
      { label: '0-7m', maxDistMeters: 7, head: 104, body: 40, leg: 34 },
      { label: '7-12m', maxDistMeters: 12, head: 96, body: 38, leg: 32 },
      { label: '12-17m', maxDistMeters: 17, head: 88, body: 35, leg: 30 },
      { label: '17-25m', maxDistMeters: 25, head: 78, body: 31, leg: 26 },
      { label: '25m+', maxDistMeters: 999, head: 68, body: 27, leg: 23 }
    ],
    sprayPattern: ODIN_PATTERN
  },
  operator: {
    id: 'operator',
    name: 'Operator (OP)',
    subtitle: 'Nặng (6.8kg) • Quick-scope flick nhanh, bắn xong hủy nhắm',
    slot: 'primary',
    category: 'sniper',
    price: 4700,
    weightKg: 6.8,
    automatic: false,
    rpm: 55,
    magazineSize: 5,
    totalMagazines: 4,
    reloadSeconds: 3.1,
    canAim: true,
    boltCycleSeconds: 1.05,
    unscopeAfterShot: true,
    hideHipCrosshair: true,
    hasSniperScope: true,
    moveSpeedMultiplier: 0.74,
    baseInaccuracyDeg: 8.5,
    runInaccuracyDeg: 9.0,
    walkInaccuracyDeg: 4.5,
    horizontalMoveBias: 2.0,
    sprayInaccuracyDeg: 1.0,
    crouchRecoilMultiplier: 0.75,
    crouchSpreadMultiplier: 0.5,
    adsRecoilMultiplier: 0.85,
    adsSpreadMultiplier: 0.002,
    adsFov: 26,
    recoverySpeedDeg: 14,
    damageTiers: [
      { label: '0-17m', maxDistMeters: 17, head: 255, body: 150, leg: 120 },
      { label: '17-25m', maxDistMeters: 25, head: 255, body: 150, leg: 115 },
      { label: '25m+', maxDistMeters: 999, head: 255, body: 150, leg: 110 }
    ],
    sprayPattern: [{ pitchDeg: 3.0, yawDeg: 0.1 }]
  }
};

export const SHOP_WEAPONS: WeaponConfig[] = [
  WEAPON_CONFIGS.classic,
  WEAPON_CONFIGS.glock,
  WEAPON_CONFIGS.eagle,
  WEAPON_CONFIGS.spectre,
  WEAPON_CONFIGS.phantom,
  WEAPON_CONFIGS.vandal,
  WEAPON_CONFIGS.odin,
  WEAPON_CONFIGS.operator
];

export const ARMOR_SHOP_OPTIONS: {
  tier: Exclude<ArmorTier, 'none'>;
  name: string;
  points: number;
  price: number;
  desc: string;
}[] = [
  {
    tier: 'light',
    name: 'Giáp Nhẹ',
    points: 25,
    price: 400,
    desc: 'Hấp thụ 66% sát thương (tối đa +25 giáp)'
  },
  {
    tier: 'heavy',
    name: 'Giáp Nặng',
    points: 50,
    price: 1000,
    desc: 'Hấp thụ 66% sát thương (tối đa +50 giáp)'
  }
];

export function calculateValorantDamage(
  weapon: WeaponConfig,
  zone: HitboxZone,
  distanceMeters: number
): { rawDamage: number; isHeadshot: boolean; zoneType: 'head' | 'body' | 'leg'; rangeLabel: string } {
  const tier =
    weapon.damageTiers.find((t) => distanceMeters <= t.maxDistMeters) ??
    weapon.damageTiers[weapon.damageTiers.length - 1];

  if (zone === 'head') {
    return { rawDamage: tier.head, isHeadshot: true, zoneType: 'head', rangeLabel: tier.label };
  }
  if (zone === 'leg') {
    return { rawDamage: tier.leg, isHeadshot: false, zoneType: 'leg', rangeLabel: tier.label };
  }
  return { rawDamage: tier.body, isHeadshot: false, zoneType: 'body', rangeLabel: tier.label };
}
