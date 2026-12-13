export type HitboxZone = 'head' | 'chest' | 'stomach' | 'arm' | 'leg';

export type WeaponId = 'ak47';

export interface SprayStep {
  /** Độ giật ngẩng lên (độ) tại viên đạn thứ i */
  pitchDeg: number;
  /** Độ giật lệch ngang (độ; âm = kéo sang trái, dương = kéo sang phải) */
  yawDeg: number;
}

export interface WeaponConfig {
  id: WeaponId;
  name: string;
  rpm: number;
  magazineSize: number;
  reloadSeconds: number;
  baseDamage: number;
  /** Tỉ lệ xuyên giáp CS:GO (AK-47 = 77.5% = 0.775) */
  armorPenetration: number;
  /** Hệ số suy giảm sát thương mỗi 500 Hammer Units (AK-47 = 0.98) */
  rangeModifier: number;
  /** Độ tản cơ bản khi đứng yên (độ) */
  baseInaccuracyDeg: number;
  /** Độ tản cộng thêm khi chạy bình thường (làm đạn loé rộng 2 bên kiểu CS:GO/Valorant) */
  runInaccuracyDeg: number;
  /** Độ tản cộng thêm khi đi chậm Shift */
  walkInaccuracyDeg: number;
  /** Hệ số loé ngang (X) so với dọc (Y) khi vừa chạy vừa bắn */
  horizontalMoveBias: number;
  /** Độ tản cộng thêm theo nhịp xả đạn */
  sprayInaccuracyDeg: number;
  /** Hệ số giảm độ giật khi ngồi (Ctrl / C) */
  crouchRecoilMultiplier: number;
  /** Hệ số giảm độ tản khi ngồi */
  crouchSpreadMultiplier: number;
  /** Hệ số giảm độ giật khi nhắm (ADS) */
  adsRecoilMultiplier: number;
  /** Hệ số giảm độ tản khi nhắm (ADS) */
  adsSpreadMultiplier: number;
  /** FOV khi nhắm phóng to (mặc định 68° -> zoom vào 44°) */
  adsFov: number;
  /** Tốc độ hồi tâm khi ngừng bắn (độ/giây) */
  recoverySpeedDeg: number;
  /** Quy luật đường đạn giật cố định (30 viên) kiểu CS:GO */
  sprayPattern: SprayStep[];
}

export const CSGO_HITBOX_MULTIPLIERS: Record<HitboxZone, number> = {
  head: 4.0,
  stomach: 1.25,
  chest: 1.0,
  arm: 1.0,
  leg: 0.75
};

export const HITBOX_LABELS: Record<HitboxZone, string> = {
  head: 'ĐẦU',
  stomach: 'BỤNG',
  chest: 'NGỰC',
  arm: 'TAY',
  leg: 'CHÂN'
};

// Quy đổi mét trong đấu trường sang Hammer Units chuẩn CS:GO (1m ≈ 52.5 units)
const HAMMER_UNITS_PER_METER = 52.5;

/**
 * Pattern giật 30 viên đặc trưng của AK-47 trong CS:GO (hình chữ T / số 7 ngược):
 * - Viên 1–3: Giật thẳng lên nhẹ
 * - Viên 4–9: Leo dọc mạnh lên trên, hơi lệch phải rồi trái
 * - Viên 10–18: Kéo ngang mạnh sang trái rồi quét sang phải
 * - Viên 19–30: Quét ngang qua lại ở vùng đỉnh
 */
const AK47_SPRAY_PATTERN: SprayStep[] = [
  { pitchDeg: 0.55, yawDeg: -0.05 }, // 1
  { pitchDeg: 0.85, yawDeg: 0.08 },  // 2
  { pitchDeg: 1.20, yawDeg: -0.10 }, // 3
  { pitchDeg: 1.55, yawDeg: 0.18 },  // 4
  { pitchDeg: 1.75, yawDeg: -0.22 }, // 5
  { pitchDeg: 1.85, yawDeg: -0.35 }, // 6
  { pitchDeg: 1.70, yawDeg: 0.25 },  // 7
  { pitchDeg: 1.45, yawDeg: -0.55 }, // 8
  { pitchDeg: 1.15, yawDeg: -0.95 }, // 9
  { pitchDeg: 0.75, yawDeg: -1.35 }, // 10 - bắt đầu kéo mạnh sang trái
  { pitchDeg: 0.45, yawDeg: -1.55 }, // 11
  { pitchDeg: 0.30, yawDeg: -1.25 }, // 12
  { pitchDeg: 0.20, yawDeg: -0.55 }, // 13
  { pitchDeg: 0.15, yawDeg: 0.75 },  // 14 - quét ngược sang phải
  { pitchDeg: 0.18, yawDeg: 1.45 },  // 15
  { pitchDeg: 0.22, yawDeg: 1.65 },  // 16
  { pitchDeg: 0.20, yawDeg: 1.50 },  // 17
  { pitchDeg: 0.15, yawDeg: 1.10 },  // 18
  { pitchDeg: 0.10, yawDeg: 0.45 },  // 19
  { pitchDeg: 0.12, yawDeg: -0.85 }, // 20 - quét lại sang trái
  { pitchDeg: 0.15, yawDeg: -1.40 }, // 21
  { pitchDeg: 0.14, yawDeg: -1.50 }, // 22
  { pitchDeg: 0.10, yawDeg: -1.05 }, // 23
  { pitchDeg: 0.12, yawDeg: -0.35 }, // 24
  { pitchDeg: 0.15, yawDeg: 0.85 },  // 25
  { pitchDeg: 0.14, yawDeg: 1.35 },  // 26
  { pitchDeg: 0.12, yawDeg: 1.25 },  // 27
  { pitchDeg: 0.10, yawDeg: 0.65 },  // 28
  { pitchDeg: 0.12, yawDeg: -0.60 }, // 29
  { pitchDeg: 0.10, yawDeg: -1.10 }  // 30
];

export const WEAPON_CONFIGS: Record<WeaponId, WeaponConfig> = {
  ak47: {
    id: 'ak47',
    name: 'AK-47',
    rpm: 600,
    magazineSize: 30,
    reloadSeconds: 2.2,
    baseDamage: 36,
    armorPenetration: 0.775,
    rangeModifier: 0.98,
    baseInaccuracyDeg: 0.10,
    runInaccuracyDeg: 4.80,
    walkInaccuracyDeg: 1.55,
    horizontalMoveBias: 2.3,
    sprayInaccuracyDeg: 1.05,
    crouchRecoilMultiplier: 0.65,
    crouchSpreadMultiplier: 0.45,
    adsRecoilMultiplier: 0.72,
    adsSpreadMultiplier: 0.55,
    adsFov: 44,
    recoverySpeedDeg: 16.0,
    sprayPattern: AK47_SPRAY_PATTERN
  }
};

export interface DamageCalculationInput {
  weapon: WeaponConfig;
  zone: HitboxZone;
  distanceMeters: number;
  hasArmor: boolean;
}

export interface DamageCalculationResult {
  damage: number;
  multiplier: number;
  falloffFactor: number;
  isHeadshot: boolean;
}

/**
 * Công thức sát thương chuẩn CS:GO:
 * Damage = BaseDamage * (RangeModifier ^ (DistanceInUnits / 500)) * HitboxMultiplier * ArmorFactor
 * (Lưu ý: Trong CS:GO bắn vào chân không bị giảm bởi giáp.)
 */
export function calculateCSGODamage(input: DamageCalculationInput): DamageCalculationResult {
  const { weapon, zone, distanceMeters, hasArmor } = input;
  const distanceUnits = Math.max(0, distanceMeters) * HAMMER_UNITS_PER_METER;
  const falloffFactor = Math.pow(weapon.rangeModifier, distanceUnits / 500);
  const multiplier = CSGO_HITBOX_MULTIPLIERS[zone];

  const armorFactor = hasArmor && zone !== 'leg' ? weapon.armorPenetration : 1.0;
  const rawDamage = weapon.baseDamage * falloffFactor * multiplier * armorFactor;

  return {
    damage: Math.max(1, Math.floor(rawDamage)),
    multiplier,
    falloffFactor,
    isHeadshot: zone === 'head'
  };
}
