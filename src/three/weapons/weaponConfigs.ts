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
  | 'scout'
  | 'operator';

export type WeaponSlot = 'melee' | 'sidearm' | 'primary' | 'grenade' | 'flash' | 'c4';

export const WEAPON_SLOT_NUMBER: Record<WeaponSlot, number> = {
  melee: 1,
  sidearm: 2,
  primary: 3,
  grenade: 4,
  flash: 5,
  c4: 6
};

export const WEAPON_SLOT_LABELS: Record<WeaponSlot, string> = {
  melee: 'Dao',
  sidearm: 'Súng ngắn',
  primary: 'Súng dài',
  grenade: 'Bom',
  flash: 'Flash',
  c4: 'Bom C4'
};
export type ShopCategory = 'sidearm' | 'smg' | 'rifle' | 'sniper';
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
  stomach?: number;
  arm?: number;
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
  /** Sử dụng tâm nhắm riêng của dòng súng nhắm ở chế độ không bật ống ngắm */
  hasSniperCrosshair?: boolean;
  /** Xuyên giáp 100% (bỏ qua giáp bảo hộ, trừ thẳng vào máu) */
  ignoreArmor?: boolean;
  /** Độ phóng đại khi bật nhắm (súng ngắm = 1.8x, súng khác = 1.25x) */
  zoomMultiplier?: number;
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
  { pitchDeg: 0.45, yawDeg: -0.04 },
  { pitchDeg: 0.68, yawDeg: 0.06 },
  { pitchDeg: 0.92, yawDeg: -0.07 },
  { pitchDeg: 1.12, yawDeg: 0.14 },
  { pitchDeg: 1.24, yawDeg: -0.18 },
  { pitchDeg: 1.22, yawDeg: -0.24 },
  { pitchDeg: 1.06, yawDeg: 0.20 },
  { pitchDeg: 0.88, yawDeg: -0.40 },
  { pitchDeg: 0.68, yawDeg: -0.68 },
  { pitchDeg: 0.44, yawDeg: -0.88 },
  { pitchDeg: 0.28, yawDeg: -0.98 },
  { pitchDeg: 0.18, yawDeg: -0.78 },
  { pitchDeg: 0.12, yawDeg: -0.32 },
  { pitchDeg: 0.10, yawDeg: 0.54 },
  { pitchDeg: 0.10, yawDeg: 0.94 },
  { pitchDeg: 0.12, yawDeg: 1.04 },
  { pitchDeg: 0.10, yawDeg: 0.90 },
  { pitchDeg: 0.08, yawDeg: 0.62 },
  { pitchDeg: 0.06, yawDeg: 0.26 },
  { pitchDeg: 0.08, yawDeg: -0.58 },
  { pitchDeg: 0.08, yawDeg: -0.92 },
  { pitchDeg: 0.08, yawDeg: -0.90 },
  { pitchDeg: 0.06, yawDeg: -0.58 },
  { pitchDeg: 0.08, yawDeg: 0.28 },
  { pitchDeg: 0.08, yawDeg: 0.76 }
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
  if (i < 5) return { pitchDeg: 0.22 + i * 0.05, yawDeg: i % 2 === 0 ? 0.035 : -0.035 };
  if (i < 12) return { pitchDeg: 0.34, yawDeg: -0.28 };
  if (i < 20) return { pitchDeg: 0.17, yawDeg: 0.38 };
  return { pitchDeg: 0.10, yawDeg: Math.sin(i * 0.9) * 0.45 };
});

const ODIN_PATTERN: SprayStep[] = Array.from({ length: 100 }, (_, i) => {
  if (i < 6) return { pitchDeg: 0.28, yawDeg: (i % 2 === 0 ? 1 : -1) * 0.06 };
  if (i < 14) return { pitchDeg: 0.11, yawDeg: Math.sin(i * 0.45) * 0.22 };
  return { pitchDeg: 0.02, yawDeg: Math.sin(i * 0.38) * 0.26 };
});

export const WEAPON_CONFIGS: Record<WeaponId, WeaponConfig> = {
  knife: {
    id: 'knife',
    name: 'Dao Cận Chiến',
    subtitle: 'Giữ Trái: chém liên tục theo vùng (Đầu HS 100) • Phải: đâm mạnh 150 dmg',
    slot: 'melee',
    price: 0,
    weightKg: 0.4,
    automatic: true,
    rpm: 138,
    magazineSize: 0,
    totalMagazines: 0,
    reloadSeconds: 0,
    isMelee: true,
    meleeRangeMeters: 3.1,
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
    damageTiers: [
      { label: '0-3m', maxDistMeters: 999, head: 100, body: 55, stomach: 48, arm: 42, leg: 35 }
    ],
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
    reloadSeconds: 1.2,
    canAim: false,
    altFireBurstCount: 4,
    altFireSpreadDeg: 1.45,
    altFireCooldownSec: 0.22,
    moveSpeedMultiplier: 1.06,
    baseInaccuracyDeg: 0.16,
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
      { label: '7-12m', maxDistMeters: 12, head: 70, body: 24, leg: 20 },
      { label: '12-17m', maxDistMeters: 17, head: 62, body: 21, leg: 18 },
      { label: '17m+', maxDistMeters: 999, head: 54, body: 19, leg: 16 }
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
    price: 400,
    weightKg: 0.8,
    automatic: false,
    rpm: 650,
    magazineSize: 20,
    totalMagazines: 4,
    reloadSeconds: 1.2,
    canAim: true,
    zoomMultiplier: 1.25,
    moveSpeedMultiplier: 1.07,
    baseInaccuracyDeg: 0.14,
    runInaccuracyDeg: 2.1,
    walkInaccuracyDeg: 0.72,
    horizontalMoveBias: 1.75,
    sprayInaccuracyDeg: 0.75,
    crouchRecoilMultiplier: 0.7,
    crouchSpreadMultiplier: 0.52,
    adsRecoilMultiplier: 0.78,
    adsSpreadMultiplier: 0.62,
    adsFov: 54,
    recoverySpeedDeg: 24,
    damageTiers: [
      { label: '0-7m', maxDistMeters: 7, head: 72, body: 24, leg: 20 },
      { label: '7-12m', maxDistMeters: 12, head: 68, body: 23, leg: 19 },
      { label: '12-17m', maxDistMeters: 17, head: 62, body: 21, leg: 18 },
      { label: '17m+', maxDistMeters: 999, head: 56, body: 19, leg: 16 }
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
    name: 'Súng Lục R8',
    subtitle: 'Ổ quay 6 viên siêu mạnh • Xoay ổ nạp nhanh, uy lực cực cao',
    slot: 'sidearm',
    category: 'sidearm',
    price: 750,
    weightKg: 1.6,
    automatic: false,
    rpm: 195,
    magazineSize: 6,
    totalMagazines: 4,
    reloadSeconds: 1.8,
    canAim: true,
    zoomMultiplier: 1.25,
    boltCycleSeconds: 0.32,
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
    adsFov: 54,
    recoverySpeedDeg: 14,
    damageTiers: [
      { label: '0-7m', maxDistMeters: 7, head: 168, body: 62, leg: 52 },
      { label: '7-12m', maxDistMeters: 12, head: 162, body: 60, leg: 50 },
      { label: '12-17m', maxDistMeters: 17, head: 158, body: 58, leg: 48 },
      { label: '17-25m', maxDistMeters: 25, head: 154, body: 56, leg: 46 },
      { label: '25m+', maxDistMeters: 999, head: 150, body: 54, leg: 44 }
    ],
    sprayPattern: [
      { pitchDeg: 2.5, yawDeg: 0.14 },
      { pitchDeg: 2.7, yawDeg: -0.35 },
      { pitchDeg: 2.8, yawDeg: 0.42 }
    ]
  },
  spectre: {
    id: 'spectre',
    name: 'UMP-45',
    subtitle: 'SMG gọn nhẹ (2.4kg) • 30 viên xả nhanh, cơ động cao',
    slot: 'primary',
    category: 'smg',
    price: 1400,
    weightKg: 2.4,
    automatic: true,
    rpm: 860,
    magazineSize: 30,
    totalMagazines: 4,
    reloadSeconds: 1.75,
    canAim: true,
    zoomMultiplier: 1.25,
    moveSpeedMultiplier: 0.98,
    baseInaccuracyDeg: 0.17,
    runInaccuracyDeg: 2.15,
    walkInaccuracyDeg: 0.72,
    horizontalMoveBias: 1.65,
    sprayInaccuracyDeg: 0.66,
    crouchRecoilMultiplier: 0.60,
    crouchSpreadMultiplier: 0.45,
    adsRecoilMultiplier: 0.65,
    adsSpreadMultiplier: 0.50,
    adsFov: 54,
    recoverySpeedDeg: 23,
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
    name: 'M4A1',
    subtitle: 'Súng trường giảm thanh (3.5kg) • 24 viên, sát thương đều mọi cự ly',
    slot: 'primary',
    category: 'rifle',
    price: 2400,
    weightKg: 3.5,
    automatic: true,
    rpm: 680,
    magazineSize: 24,
    totalMagazines: 4,
    reloadSeconds: 1.95,
    canAim: true,
    zoomMultiplier: 1.25,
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
    adsFov: 54,
    recoverySpeedDeg: 18,
    damageTiers: [
      { label: 'Mọi cự ly', maxDistMeters: 999, head: 148, body: 38, leg: 32 }
    ],
    sprayPattern: PHANTOM_PATTERN
  },
  vandal: {
    id: 'vandal',
    name: 'AK-47',
    subtitle: 'Súng trường uy lực (4.1kg) • 25 viên, sát thương đều mọi cự ly',
    slot: 'primary',
    category: 'rifle',
    price: 2900,
    weightKg: 4.1,
    automatic: true,
    rpm: 575,
    magazineSize: 25,
    totalMagazines: 4,
    reloadSeconds: 2.05,
    canAim: true,
    zoomMultiplier: 1.25,
    moveSpeedMultiplier: 0.87,
    baseInaccuracyDeg: 0.10,
    runInaccuracyDeg: 3.9,
    walkInaccuracyDeg: 1.25,
    horizontalMoveBias: 2.05,
    sprayInaccuracyDeg: 0.82,
    crouchRecoilMultiplier: 0.56,
    crouchSpreadMultiplier: 0.44,
    adsRecoilMultiplier: 0.62,
    adsSpreadMultiplier: 0.52,
    adsFov: 54,
    recoverySpeedDeg: 19,
    damageTiers: [
      { label: 'Mọi cự ly', maxDistMeters: 999, head: 160, body: 40, leg: 34 }
    ],
    sprayPattern: AK_VANDAL_PATTERN
  },
  odin: {
    id: 'odin',
    name: 'M249',
    subtitle: 'Súng máy 100 viên (8.5kg) • Hỏa lực áp đảo liên tục',
    slot: 'primary',
    category: 'smg',
    price: 3400,
    weightKg: 8.5,
    automatic: true,
    rpm: 840,
    magazineSize: 100,
    totalMagazines: 3,
    reloadSeconds: 2.8,
    canAim: true,
    zoomMultiplier: 1.25,
    spinUpSeconds: 0.2,
    moveSpeedMultiplier: 0.68,
    baseInaccuracyDeg: 0.18,
    runInaccuracyDeg: 3.4,
    walkInaccuracyDeg: 1.15,
    horizontalMoveBias: 1.7,
    sprayInaccuracyDeg: 0.55,
    crouchRecoilMultiplier: 0.42,
    crouchSpreadMultiplier: 0.38,
    adsRecoilMultiplier: 0.48,
    adsSpreadMultiplier: 0.44,
    adsFov: 54,
    recoverySpeedDeg: 22,
    damageTiers: [
      { label: '0-7m', maxDistMeters: 7, head: 104, body: 40, leg: 34 },
      { label: '7-12m', maxDistMeters: 12, head: 96, body: 38, leg: 32 },
      { label: '12-17m', maxDistMeters: 17, head: 88, body: 35, leg: 30 },
      { label: '17-25m', maxDistMeters: 25, head: 78, body: 31, leg: 26 },
      { label: '25m+', maxDistMeters: 999, head: 68, body: 27, leg: 23 }
    ],
    sprayPattern: ODIN_PATTERN
  },
  scout: {
    id: 'scout',
    name: 'Scout',
    subtitle: 'Súng ngắm nhẹ (3.9kg) • 9 viên, nạp nhanh, Đầu 180 (150 xa nhất) • Zoom 1.8×',
    slot: 'primary',
    category: 'sniper',
    price: 1900,
    weightKg: 3.9,
    automatic: false,
    rpm: 78,
    magazineSize: 9,
    totalMagazines: 5,
    reloadSeconds: 1.75,
    canAim: true,
    zoomMultiplier: 1.8,
    boltCycleSeconds: 0.72,
    unscopeAfterShot: true,
    hideHipCrosshair: false,
    hasSniperScope: true,
    hasSniperCrosshair: true,
    moveSpeedMultiplier: 0.90,
    baseInaccuracyDeg: 0.08,
    runInaccuracyDeg: 2.4,
    walkInaccuracyDeg: 0.65,
    horizontalMoveBias: 1.6,
    sprayInaccuracyDeg: 0.6,
    crouchRecoilMultiplier: 0.72,
    crouchSpreadMultiplier: 0.45,
    adsRecoilMultiplier: 0.8,
    adsSpreadMultiplier: 0.002,
    adsFov: 38,
    recoverySpeedDeg: 18,
    damageTiers: [
      { label: '0-35m', maxDistMeters: 35, head: 180, body: 100, arm: 90, leg: 90 },
      { label: '35m+', maxDistMeters: 999, head: 150, body: 90, arm: 80, leg: 80 }
    ],
    sprayPattern: [{ pitchDeg: 2.1, yawDeg: 0.06 }]
  },
  operator: {
    id: 'operator',
    name: 'AWP',
    subtitle: 'Súng ngắm hạng nặng (6.8kg) • 5 viên, mọi vùng 180 dmg xuyên giáp • Zoom 1.8×',
    slot: 'primary',
    category: 'sniper',
    price: 4500,
    weightKg: 6.8,
    automatic: false,
    rpm: 55,
    magazineSize: 5,
    totalMagazines: 5,
    reloadSeconds: 3.1,
    canAim: true,
    zoomMultiplier: 1.8,
    boltCycleSeconds: 1.05,
    unscopeAfterShot: true,
    hideHipCrosshair: false,
    hasSniperScope: true,
    hasSniperCrosshair: true,
    ignoreArmor: true,
    moveSpeedMultiplier: 0.74,
    baseInaccuracyDeg: 0.08,
    runInaccuracyDeg: 3.2,
    walkInaccuracyDeg: 0.8,
    horizontalMoveBias: 1.75,
    sprayInaccuracyDeg: 0.7,
    crouchRecoilMultiplier: 0.75,
    crouchSpreadMultiplier: 0.5,
    adsRecoilMultiplier: 0.85,
    adsSpreadMultiplier: 0.002,
    adsFov: 38,
    recoverySpeedDeg: 14,
    damageTiers: [
      { label: 'Mọi cự ly (Xuyên giáp)', maxDistMeters: 999, head: 180, body: 180, stomach: 180, arm: 180, leg: 180 }
    ],
    sprayPattern: [{ pitchDeg: 3.0, yawDeg: 0.1 }]
  }
};

export const SHOP_WEAPONS: WeaponConfig[] = [
  WEAPON_CONFIGS.classic,
  WEAPON_CONFIGS.glock,
  WEAPON_CONFIGS.eagle,
  WEAPON_CONFIGS.spectre,
  WEAPON_CONFIGS.odin,
  WEAPON_CONFIGS.phantom,
  WEAPON_CONFIGS.vandal,
  WEAPON_CONFIGS.scout,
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
    if (weapon.id === 'spectre' || weapon.id === 'odin') {
      return { rawDamage: tier.body, isHeadshot: false, zoneType: 'body', rangeLabel: tier.label };
    }
    return { rawDamage: Math.max(tier.head, 150), isHeadshot: true, zoneType: 'head', rangeLabel: tier.label };
  }
  if (zone === 'leg') {
    return { rawDamage: tier.leg, isHeadshot: false, zoneType: 'leg', rangeLabel: tier.label };
  }
  if (zone === 'stomach' && tier.stomach !== undefined) {
    return { rawDamage: tier.stomach, isHeadshot: false, zoneType: 'body', rangeLabel: tier.label };
  }
  if (zone === 'arm' && tier.arm !== undefined) {
    return { rawDamage: tier.arm, isHeadshot: false, zoneType: 'body', rangeLabel: tier.label };
  }
  return { rawDamage: tier.body, isHeadshot: false, zoneType: 'body', rangeLabel: tier.label };
}
