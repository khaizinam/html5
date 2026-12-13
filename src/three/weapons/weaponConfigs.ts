export type HitboxZone = 'head' | 'chest' | 'stomach' | 'arm' | 'leg';

export type WeaponId =
  | 'knife'
  | 'classic'
  | 'glock'
  | 'eagle'
  | 'spectre'
  | 'phantom'
  | 'vandal'
  | 'odin';

export type WeaponSlot = 'primary' | 'sidearm' | 'melee';
export type ShopCategory = 'sidearm' | 'smg' | 'rifle' | 'heavy';
export type ArmorTier = 'none' | 'light' | 'heavy';

export interface SprayStep {
  /** Độ giật ngẩng lên (độ) */
  pitchDeg: number;
  /** Độ giật lệch ngang (độ; âm = trái, dương = phải) */
  yawDeg: number;
}

export interface DamageRangeTier {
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
  automatic: boolean;
  rpm: number;
  magazineSize: number;
  reloadSeconds: number;
  isMelee?: boolean;
  meleeRangeMeters?: number;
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
  { pitchDeg: 0.58, yawDeg: -0.05 },
  { pitchDeg: 0.90, yawDeg: 0.08 },
  { pitchDeg: 1.25, yawDeg: -0.10 },
  { pitchDeg: 1.60, yawDeg: 0.18 },
  { pitchDeg: 1.80, yawDeg: -0.25 },
  { pitchDeg: 1.85, yawDeg: -0.35 },
  { pitchDeg: 1.70, yawDeg: 0.28 },
  { pitchDeg: 1.40, yawDeg: -0.60 },
  { pitchDeg: 1.10, yawDeg: -1.00 },
  { pitchDeg: 0.70, yawDeg: -1.35 },
  { pitchDeg: 0.42, yawDeg: -1.55 },
  { pitchDeg: 0.28, yawDeg: -1.20 },
  { pitchDeg: 0.20, yawDeg: -0.50 },
  { pitchDeg: 0.16, yawDeg: 0.80 },
  { pitchDeg: 0.18, yawDeg: 1.48 },
  { pitchDeg: 0.20, yawDeg: 1.65 },
  { pitchDeg: 0.18, yawDeg: 1.45 },
  { pitchDeg: 0.14, yawDeg: 1.00 },
  { pitchDeg: 0.10, yawDeg: 0.40 },
  { pitchDeg: 0.12, yawDeg: -0.90 },
  { pitchDeg: 0.14, yawDeg: -1.45 },
  { pitchDeg: 0.14, yawDeg: -1.45 },
  { pitchDeg: 0.10, yawDeg: -0.95 },
  { pitchDeg: 0.12, yawDeg: 0.45 },
  { pitchDeg: 0.14, yawDeg: 1.20 }
];

const PHANTOM_PATTERN: SprayStep[] = [
  { pitchDeg: 0.40, yawDeg: 0.02 },
  { pitchDeg: 0.62, yawDeg: -0.04 },
  { pitchDeg: 0.85, yawDeg: 0.06 },
  { pitchDeg: 1.05, yawDeg: -0.10 },
  { pitchDeg: 1.18, yawDeg: -0.15 },
  { pitchDeg: 1.20, yawDeg: 0.18 },
  { pitchDeg: 1.05, yawDeg: -0.35 },
  { pitchDeg: 0.82, yawDeg: -0.68 },
  { pitchDeg: 0.55, yawDeg: -0.92 },
  { pitchDeg: 0.35, yawDeg: -0.98 },
  { pitchDeg: 0.22, yawDeg: -0.70 },
  { pitchDeg: 0.15, yawDeg: 0.35 },
  { pitchDeg: 0.14, yawDeg: 0.92 },
  { pitchDeg: 0.16, yawDeg: 1.08 },
  { pitchDeg: 0.15, yawDeg: 0.95 },
  { pitchDeg: 0.12, yawDeg: 0.55 },
  { pitchDeg: 0.10, yawDeg: -0.50 },
  { pitchDeg: 0.12, yawDeg: -0.95 },
  { pitchDeg: 0.12, yawDeg: -0.92 },
  { pitchDeg: 0.10, yawDeg: 0.25 },
  { pitchDeg: 0.12, yawDeg: 0.88 },
  { pitchDeg: 0.10, yawDeg: 0.90 },
  { pitchDeg: 0.08, yawDeg: 0.35 },
  { pitchDeg: 0.10, yawDeg: -0.60 },
  { pitchDeg: 0.10, yawDeg: -0.85 },
  { pitchDeg: 0.08, yawDeg: -0.45 },
  { pitchDeg: 0.08, yawDeg: 0.40 },
  { pitchDeg: 0.08, yawDeg: 0.78 },
  { pitchDeg: 0.08, yawDeg: 0.40 },
  { pitchDeg: 0.08, yawDeg: -0.45 }
];

const SPECTRE_PATTERN: SprayStep[] = Array.from({ length: 30 }, (_, i) => {
  if (i < 5) return { pitchDeg: 0.35 + i * 0.08, yawDeg: i % 2 === 0 ? 0.06 : -0.06 };
  if (i < 12) return { pitchDeg: 0.55, yawDeg: -0.45 };
  if (i < 20) return { pitchDeg: 0.28, yawDeg: 0.62 };
  return { pitchDeg: 0.16, yawDeg: Math.sin(i * 0.9) * 0.75 };
});

const ODIN_PATTERN: SprayStep[] = Array.from({ length: 100 }, (_, i) => {
  if (i < 8) return { pitchDeg: 0.72, yawDeg: (i % 2 === 0 ? 1 : -1) * 0.12 };
  if (i < 20) return { pitchDeg: 0.42, yawDeg: Math.sin(i * 0.45) * 0.85 };
  return { pitchDeg: 0.16, yawDeg: Math.sin(i * 0.38) * 1.15 };
});

export const WEAPON_CONFIGS: Record<WeaponId, WeaponConfig> = {
  knife: {
    id: 'knife',
    name: 'Dao Cận Chiến',
    subtitle: 'Chém cận chiến • Chạy nhanh nhất',
    slot: 'melee',
    price: 0,
    automatic: false,
    rpm: 150,
    magazineSize: 0,
    reloadSeconds: 0,
    isMelee: true,
    meleeRangeMeters: 2.8,
    moveSpeedMultiplier: 1.12,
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
    damageTiers: [{ maxDistMeters: 999, head: 75, body: 50, leg: 50 }],
    sprayPattern: [{ pitchDeg: 0, yawDeg: 0 }]
  },
  classic: {
    id: 'classic',
    name: 'Classic',
    subtitle: 'Súng ngắn mặc định • Tầm gần, dmg nhẹ',
    slot: 'sidearm',
    category: 'sidearm',
    price: 0,
    automatic: false,
    rpm: 380,
    magazineSize: 12,
    reloadSeconds: 1.75,
    moveSpeedMultiplier: 1.04,
    baseInaccuracyDeg: 0.25,
    runInaccuracyDeg: 2.6,
    walkInaccuracyDeg: 0.85,
    horizontalMoveBias: 1.85,
    sprayInaccuracyDeg: 0.9,
    crouchRecoilMultiplier: 0.72,
    crouchSpreadMultiplier: 0.55,
    adsRecoilMultiplier: 0.78,
    adsSpreadMultiplier: 0.65,
    adsFov: 58,
    recoverySpeedDeg: 18,
    damageTiers: [
      { maxDistMeters: 30, head: 78, body: 26, leg: 22 },
      { maxDistMeters: 999, head: 66, body: 22, leg: 18 }
    ],
    sprayPattern: [
      { pitchDeg: 0.75, yawDeg: 0.05 },
      { pitchDeg: 0.95, yawDeg: -0.18 },
      { pitchDeg: 1.05, yawDeg: 0.22 },
      { pitchDeg: 0.9, yawDeg: -0.25 }
    ]
  },
  glock: {
    id: 'glock',
    name: 'Glock-18',
    subtitle: 'Lục băng 20 viên • Bắn nhanh tầm gần',
    slot: 'sidearm',
    category: 'sidearm',
    price: 500,
    automatic: false,
    rpm: 460,
    magazineSize: 20,
    reloadSeconds: 1.85,
    moveSpeedMultiplier: 1.05,
    baseInaccuracyDeg: 0.22,
    runInaccuracyDeg: 2.2,
    walkInaccuracyDeg: 0.75,
    horizontalMoveBias: 1.75,
    sprayInaccuracyDeg: 0.8,
    crouchRecoilMultiplier: 0.7,
    crouchSpreadMultiplier: 0.52,
    adsRecoilMultiplier: 0.75,
    adsSpreadMultiplier: 0.6,
    adsFov: 56,
    recoverySpeedDeg: 20,
    damageTiers: [
      { maxDistMeters: 25, head: 72, body: 24, leg: 20 },
      { maxDistMeters: 999, head: 60, body: 20, leg: 17 }
    ],
    sprayPattern: [
      { pitchDeg: 0.55, yawDeg: 0.04 },
      { pitchDeg: 0.72, yawDeg: -0.12 },
      { pitchDeg: 0.85, yawDeg: 0.16 },
      { pitchDeg: 0.75, yawDeg: -0.18 }
    ]
  },
  eagle: {
    id: 'eagle',
    name: 'Desert Eagle',
    subtitle: 'Sheriff hạng nặng • 1-tap đầu mọi cự ly',
    slot: 'sidearm',
    category: 'sidearm',
    price: 800,
    automatic: false,
    rpm: 240,
    magazineSize: 7,
    reloadSeconds: 2.25,
    moveSpeedMultiplier: 0.98,
    baseInaccuracyDeg: 0.12,
    runInaccuracyDeg: 3.9,
    walkInaccuracyDeg: 1.25,
    horizontalMoveBias: 2.1,
    sprayInaccuracyDeg: 1.4,
    crouchRecoilMultiplier: 0.7,
    crouchSpreadMultiplier: 0.5,
    adsRecoilMultiplier: 0.75,
    adsSpreadMultiplier: 0.6,
    adsFov: 52,
    recoverySpeedDeg: 14,
    damageTiers: [
      { maxDistMeters: 30, head: 159, body: 55, leg: 47 },
      { maxDistMeters: 999, head: 145, body: 50, leg: 42 }
    ],
    sprayPattern: [
      { pitchDeg: 2.1, yawDeg: 0.12 },
      { pitchDeg: 2.4, yawDeg: -0.35 },
      { pitchDeg: 2.5, yawDeg: 0.45 }
    ]
  },
  spectre: {
    id: 'spectre',
    name: 'Spectre',
    subtitle: 'Súng máy nhẹ (SMG) • Bắn cực nhanh',
    slot: 'primary',
    category: 'smg',
    price: 1600,
    automatic: true,
    rpm: 800,
    magazineSize: 30,
    reloadSeconds: 2.1,
    moveSpeedMultiplier: 1.0,
    baseInaccuracyDeg: 0.24,
    runInaccuracyDeg: 2.65,
    walkInaccuracyDeg: 0.95,
    horizontalMoveBias: 1.9,
    sprayInaccuracyDeg: 0.9,
    crouchRecoilMultiplier: 0.68,
    crouchSpreadMultiplier: 0.5,
    adsRecoilMultiplier: 0.74,
    adsSpreadMultiplier: 0.58,
    adsFov: 50,
    recoverySpeedDeg: 18,
    damageTiers: [
      { maxDistMeters: 20, head: 78, body: 26, leg: 22 },
      { maxDistMeters: 999, head: 66, body: 22, leg: 18 }
    ],
    sprayPattern: SPECTRE_PATTERN
  },
  phantom: {
    id: 'phantom',
    name: 'Phantom',
    subtitle: 'Giảm thanh • Giật êm, 156 dmg đầu <15m',
    slot: 'primary',
    category: 'rifle',
    price: 2900,
    automatic: true,
    rpm: 660,
    magazineSize: 30,
    reloadSeconds: 2.3,
    moveSpeedMultiplier: 0.95,
    baseInaccuracyDeg: 0.11,
    runInaccuracyDeg: 4.4,
    walkInaccuracyDeg: 1.4,
    horizontalMoveBias: 2.2,
    sprayInaccuracyDeg: 0.82,
    crouchRecoilMultiplier: 0.65,
    crouchSpreadMultiplier: 0.45,
    adsRecoilMultiplier: 0.7,
    adsSpreadMultiplier: 0.55,
    adsFov: 44,
    recoverySpeedDeg: 17,
    damageTiers: [
      { maxDistMeters: 15, head: 156, body: 39, leg: 33 },
      { maxDistMeters: 30, head: 140, body: 35, leg: 30 },
      { maxDistMeters: 999, head: 124, body: 31, leg: 26 }
    ],
    sprayPattern: PHANTOM_PATTERN
  },
  vandal: {
    id: 'vandal',
    name: 'Vandal (AK)',
    subtitle: '160 dmg đầu mọi cự ly • Giật mạnh kiểu AK',
    slot: 'primary',
    category: 'rifle',
    price: 2900,
    automatic: true,
    rpm: 585,
    magazineSize: 25,
    reloadSeconds: 2.4,
    moveSpeedMultiplier: 0.94,
    baseInaccuracyDeg: 0.10,
    runInaccuracyDeg: 4.9,
    walkInaccuracyDeg: 1.6,
    horizontalMoveBias: 2.35,
    sprayInaccuracyDeg: 1.1,
    crouchRecoilMultiplier: 0.65,
    crouchSpreadMultiplier: 0.45,
    adsRecoilMultiplier: 0.72,
    adsSpreadMultiplier: 0.55,
    adsFov: 44,
    recoverySpeedDeg: 15.5,
    damageTiers: [{ maxDistMeters: 999, head: 160, body: 40, leg: 34 }],
    sprayPattern: AK_VANDAL_PATTERN
  },
  odin: {
    id: 'odin',
    name: 'Odin',
    subtitle: 'Súng máy nặng 100 viên • Cày áp đảo',
    slot: 'primary',
    category: 'heavy',
    price: 3200,
    automatic: true,
    rpm: 820,
    magazineSize: 100,
    reloadSeconds: 3.6,
    moveSpeedMultiplier: 0.84,
    baseInaccuracyDeg: 0.30,
    runInaccuracyDeg: 5.8,
    walkInaccuracyDeg: 2.1,
    horizontalMoveBias: 2.5,
    sprayInaccuracyDeg: 1.15,
    crouchRecoilMultiplier: 0.6,
    crouchSpreadMultiplier: 0.42,
    adsRecoilMultiplier: 0.65,
    adsSpreadMultiplier: 0.48,
    adsFov: 44,
    recoverySpeedDeg: 14,
    damageTiers: [
      { maxDistMeters: 30, head: 95, body: 38, leg: 32 },
      { maxDistMeters: 999, head: 77, body: 31, leg: 26 }
    ],
    sprayPattern: ODIN_PATTERN
  }
};

export const SHOP_WEAPONS: WeaponConfig[] = [
  WEAPON_CONFIGS.classic,
  WEAPON_CONFIGS.glock,
  WEAPON_CONFIGS.eagle,
  WEAPON_CONFIGS.spectre,
  WEAPON_CONFIGS.phantom,
  WEAPON_CONFIGS.vandal,
  WEAPON_CONFIGS.odin
];

export const ARMOR_SHOP_OPTIONS: { tier: Exclude<ArmorTier, 'none'>; name: string; points: number; price: number; desc: string }[] = [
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
): { rawDamage: number; isHeadshot: boolean; zoneType: 'head' | 'body' | 'leg' } {
  const tier =
    weapon.damageTiers.find((t) => distanceMeters <= t.maxDistMeters) ??
    weapon.damageTiers[weapon.damageTiers.length - 1];

  if (zone === 'head') {
    return { rawDamage: tier.head, isHeadshot: true, zoneType: 'head' };
  }
  if (zone === 'leg') {
    return { rawDamage: tier.leg, isHeadshot: false, zoneType: 'leg' };
  }
  return { rawDamage: tier.body, isHeadshot: false, zoneType: 'body' };
}
