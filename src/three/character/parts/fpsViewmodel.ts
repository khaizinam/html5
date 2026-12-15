import * as THREE from 'three';
import type { WeaponId } from '../../weapons/weaponConfigs';
import { createClothMaterial, disposeGroupResources, makeBoxMesh } from '../materials';
import type { CharacterAppearance } from '../types';
import { buildWeaponPart, type WeaponBuild } from './weapon';

interface RifleReloadPose {
  gunX: number;
  gunY: number;
  gunZ: number;
  gunRotX: number;
  gunRotY: number;
  gunRotZ: number;
  oldMagVisible: boolean;
  oldMagX: number;
  oldMagY: number;
  oldMagZ: number;
  oldMagRotX: number;
  oldMagRotZ: number;
  newMagVisible: boolean;
  newMagX: number;
  newMagY: number;
  newMagZ: number;
  newMagRotX: number;
  newMagRotZ: number;
  boltPullZ: number;
  leftHandX: number;
  leftHandY: number;
  leftHandZ: number;
  leftArmRotX: number;
  leftArmRotY: number;
  leftArmRotZ: number;
  /** Các trường riêng cho Súng Lục R8 (eagle): bung ổ, kéo chốt sau, rơi vỏ đạn, lên búa */
  cylinderSwingZ?: number;
  latchPullZ?: number;
  hammerCockX?: number;
  cylinderSpinZ?: number;
  shellsVisible?: boolean;
  shellsDropY?: number;
  shellsDropZ?: number;
  shellsRotX?: number;
}

const LEFT_HAND_REST_X = -0.02;
const LEFT_HAND_REST_Y = -0.02;
const LEFT_HAND_REST_Z = -0.27;
const RIFLE_VIEWMODEL_SCALE = 0.62;

function seg(p: number, start: number, end: number): number {
  return THREE.MathUtils.clamp((p - start) / (end - start), 0, 1);
}

function smooth01(t: number): number {
  const c = THREE.MathUtils.clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

function easeOutCubic(t: number): number {
  const c = THREE.MathUtils.clamp(t, 0, 1);
  return 1 - Math.pow(1 - c, 3);
}

function easeInCubic(t: number): number {
  const c = THREE.MathUtils.clamp(t, 0, 1);
  return c * c * c;
}

function createNeutralReloadPose(): RifleReloadPose {
  return {
    gunX: 0,
    gunY: 0,
    gunZ: 0,
    gunRotX: 0,
    gunRotY: 0,
    gunRotZ: 0,
    oldMagVisible: true,
    oldMagX: 0,
    oldMagY: 0,
    oldMagZ: 0,
    oldMagRotX: 0,
    oldMagRotZ: 0,
    newMagVisible: false,
    newMagX: 0,
    newMagY: 0,
    newMagZ: 0,
    newMagRotX: 0,
    newMagRotZ: 0,
    boltPullZ: 0,
    leftHandX: 0,
    leftHandY: 0,
    leftHandZ: 0,
    leftArmRotX: 0,
    leftArmRotY: 0,
    leftArmRotZ: 0
  };
}

/**
 * Hiệu ứng nạp đạn M4A1 (phantom):
 * 1. (0.00 -> 0.11) Nghiêng súng, tay trái đưa từ ốp lót về nắm băng đạn cũ
 * 2. (0.11 -> 0.28) Rút thẳng băng đạn cũ xuống khỏi khe tiếp đạn rồi thả rơi đi
 * 3. (0.28 -> 0.42) Tay trái hạ xuống lấy băng đạn mới (lộ đầu đạn đồng) đưa lên ngay dưới khe
 * 4. (0.42 -> 0.58) Đẩy thẳng băng mới vào khe tiếp đạn + vỗ đáy băng chốt khóa
 * 5. (0.58 -> 0.70) Tay trái vươn ra sau nắm tay kéo khóa nòng chữ T trên đuôi thân súng
 * 6. (0.70 -> 0.87) Kéo mạnh khóa nòng chữ T + bệ khóa nòng trượt lùi ra sau rồi thả bật lên nòng
 * 7. (0.87 -> 1.00) Thu tay trái về ốp lót tay và cân súng lại tư thế sẵn sàng
 */
function computeM4A1ReloadPose(p: number): RifleReloadPose {
  const pose = createNeutralReloadPose();

  // Vị trí tay trái tương đối so với tư thế nghỉ (-0.02, -0.02, -0.27)
  const magGripX = -0.005;
  const magGripY = -0.092;
  const magGripZ = 0.165;

  const pouchX = magGripX - 0.14 * RIFLE_VIEWMODEL_SCALE;
  const pouchY = magGripY - 0.68 * RIFLE_VIEWMODEL_SCALE;
  const pouchZ = magGripZ - 0.08 * RIFLE_VIEWMODEL_SCALE;

  const handleGripX = -0.022;
  const handleGripY = 0.096;
  const handleGripZ = 0.394;

  // --- Pha 1: Nghiêng súng & đưa tay tới băng đạn ---
  if (p < 0.11) {
    const t = smooth01(seg(p, 0, 0.11));
    pose.gunX = -0.02 * t;
    pose.gunY = -0.025 * t;
    pose.gunZ = -0.02 * t;
    pose.gunRotX = 0.17 * t;
    pose.gunRotZ = 0.36 * t;

    pose.leftHandX = THREE.MathUtils.lerp(0, magGripX, t);
    pose.leftHandY = THREE.MathUtils.lerp(0, magGripY, t);
    pose.leftHandZ = THREE.MathUtils.lerp(0, magGripZ, t);
    pose.leftArmRotZ = 0.12 * t;
    return pose;
  }

  // --- Pha 2: Rút băng đạn cũ thẳng xuống và thả rơi ---
  if (p < 0.28) {
    pose.gunX = -0.02;
    pose.gunY = -0.025;
    pose.gunZ = -0.02;
    pose.gunRotX = 0.17;
    pose.gunRotZ = 0.36;

    const pullT = smooth01(seg(p, 0.11, 0.22));
    // Giật nhẹ súng xuống khi bấm lẫy rút băng
    const unseatPulse = Math.sin(seg(p, 0.11, 0.18) * Math.PI);
    pose.gunY -= 0.008 * unseatPulse;
    pose.gunRotX -= 0.03 * unseatPulse;

    if (p < 0.23) {
      pose.oldMagY = -0.35 * pullT;
      pose.oldMagZ = -0.03 * pullT;
      pose.oldMagRotX = 0.14 * pullT;
      pose.oldMagRotZ = -0.08 * pullT;

      pose.leftHandX = magGripX - 0.012 * pullT;
      pose.leftHandY = magGripY + pose.oldMagY * RIFLE_VIEWMODEL_SCALE;
      pose.leftHandZ = magGripZ + pose.oldMagZ * RIFLE_VIEWMODEL_SCALE;
      pose.leftArmRotZ = 0.12 + 0.1 * pullT;
    } else {
      // Thả băng cũ rơi tự do theo trọng lực, tay trái tiếp tục hạ xuống túi lấy băng mới
      const fallT = seg(p, 0.23, 0.40);
      pose.oldMagX = -0.18 * fallT;
      pose.oldMagY = -0.35 - 1.45 * fallT * fallT;
      pose.oldMagZ = -0.03 + 0.12 * fallT;
      pose.oldMagRotX = 0.14 + 0.9 * fallT;
      pose.oldMagRotZ = -0.08 - 0.65 * fallT;

      const dipT = smooth01(seg(p, 0.23, 0.28));
      const releaseY = magGripY - 0.35 * RIFLE_VIEWMODEL_SCALE;
      const releaseZ = magGripZ - 0.03 * RIFLE_VIEWMODEL_SCALE;
      pose.leftHandX = THREE.MathUtils.lerp(magGripX - 0.012, pouchX, dipT);
      pose.leftHandY = THREE.MathUtils.lerp(releaseY, pouchY, dipT);
      pose.leftHandZ = THREE.MathUtils.lerp(releaseZ, pouchZ, dipT);
      pose.leftArmRotZ = THREE.MathUtils.lerp(0.22, 0.32, dipT);
    }
    return pose;
  }

  // --- Pha 3: Cầm băng đạn mới từ dưới lên ngay dưới khe tiếp đạn ---
  if (p < 0.42) {
    pose.gunX = -0.02;
    pose.gunY = -0.025;
    pose.gunZ = -0.02;
    pose.gunRotX = 0.17;
    pose.gunRotZ = 0.36;

    // Băng cũ tiếp tục rơi khuất hẳn khỏi khung hình
    if (p < 0.40) {
      const fallT = seg(p, 0.23, 0.40);
      pose.oldMagX = -0.18 * fallT;
      pose.oldMagY = -0.35 - 1.45 * fallT * fallT;
      pose.oldMagZ = -0.03 + 0.12 * fallT;
      pose.oldMagRotX = 0.14 + 0.9 * fallT;
      pose.oldMagRotZ = -0.08 - 0.65 * fallT;
    } else {
      pose.oldMagVisible = false;
    }

    // Băng mới xuất hiện trong tay trái và được nâng lên căn thẳng khe tiếp đạn
    const bringT = easeOutCubic(seg(p, 0.30, 0.42));
    pose.newMagVisible = p >= 0.30;
    pose.newMagX = THREE.MathUtils.lerp(-0.14, 0, bringT);
    pose.newMagY = THREE.MathUtils.lerp(-0.68, -0.24, bringT);
    pose.newMagZ = THREE.MathUtils.lerp(-0.08, -0.03, bringT);
    pose.newMagRotX = THREE.MathUtils.lerp(0.26, 0.08, bringT);
    pose.newMagRotZ = THREE.MathUtils.lerp(-0.22, -0.04, bringT);

    if (p < 0.30) {
      pose.leftHandX = pouchX;
      pose.leftHandY = pouchY;
      pose.leftHandZ = pouchZ;
      pose.leftArmRotZ = 0.32;
    } else {
      pose.leftHandX = magGripX + pose.newMagX * RIFLE_VIEWMODEL_SCALE;
      pose.leftHandY = magGripY + pose.newMagY * RIFLE_VIEWMODEL_SCALE;
      pose.leftHandZ = magGripZ + pose.newMagZ * RIFLE_VIEWMODEL_SCALE;
      pose.leftArmRotZ = THREE.MathUtils.lerp(0.32, 0.14, bringT);
    }
    return pose;
  }

  // Từ đây trở đi băng cũ đã biến mất hoàn toàn, băng mới đang được lắp
  pose.oldMagVisible = false;
  pose.newMagVisible = true;

  // --- Pha 4: Đẩy băng mới vào khe tiếp đạn & vỗ đáy chốt khóa ---
  if (p < 0.58) {
    const insertT = easeOutCubic(seg(p, 0.42, 0.51));
    pose.newMagY = THREE.MathUtils.lerp(-0.24, 0, insertT);
    pose.newMagZ = THREE.MathUtils.lerp(-0.03, 0, insertT);
    pose.newMagRotX = THREE.MathUtils.lerp(0.08, 0, insertT);
    pose.newMagRotZ = THREE.MathUtils.lerp(-0.04, 0, insertT);

    // Nhịp vỗ đáy băng đạn (0.51 -> 0.58) đẩy thân súng nảy nhẹ lên
    const slapPhase = seg(p, 0.51, 0.58);
    const slapImpact = Math.sin(seg(p, 0.53, 0.58) * Math.PI);

    pose.gunX = -0.02;
    pose.gunY = -0.025 + 0.018 * slapImpact;
    pose.gunZ = -0.02;
    pose.gunRotX = 0.17 + 0.065 * slapImpact;
    pose.gunRotZ = 0.36 - 0.04 * slapImpact;

    if (p < 0.51) {
      pose.leftHandX = magGripX;
      pose.leftHandY = magGripY + pose.newMagY * RIFLE_VIEWMODEL_SCALE;
      pose.leftHandZ = magGripZ + pose.newMagZ * RIFLE_VIEWMODEL_SCALE;
      pose.leftArmRotZ = 0.14;
    } else {
      // Tay hơi hạ xuống lấy đà (0.51 -> 0.54), vỗ mạnh lên đáy băng (0.54 -> 0.56), rồi ổn định (0.56 -> 0.58)
      let slapOffsetY = 0;
      if (p < 0.54) {
        slapOffsetY = -0.052 * smooth01(seg(p, 0.51, 0.54));
      } else if (p < 0.56) {
        slapOffsetY = THREE.MathUtils.lerp(-0.052, 0.014, easeInCubic(seg(p, 0.54, 0.56)));
      } else {
        slapOffsetY = THREE.MathUtils.lerp(0.014, 0, smooth01(seg(p, 0.56, 0.58)));
      }
      pose.leftHandX = magGripX;
      pose.leftHandY = magGripY + slapOffsetY;
      pose.leftHandZ = magGripZ - 0.008 * Math.sin(slapPhase * Math.PI);
      pose.leftArmRotZ = 0.14;
    }
    return pose;
  }

  // Băng mới đã lắp chặt tại (0, 0, 0)
  // --- Pha 5: Tay trái đưa lên vòng ra sau nắm khóa nòng chữ T ---
  if (p < 0.70) {
    const t = smooth01(seg(p, 0.58, 0.70));
    pose.gunX = THREE.MathUtils.lerp(-0.02, -0.035, t);
    pose.gunY = THREE.MathUtils.lerp(-0.025, -0.012, t);
    pose.gunZ = THREE.MathUtils.lerp(-0.02, -0.06, t);
    pose.gunRotX = THREE.MathUtils.lerp(0.17, 0.06, t);
    pose.gunRotY = THREE.MathUtils.lerp(0, 0.04, t);
    pose.gunRotZ = THREE.MathUtils.lerp(0.36, 0.18, t);

    // Quỹ đạo vòng nhẹ sang trái (-X) để tay không cắt xuyên qua thân súng khi đi lên khóa nòng
    const arcOut = Math.sin(t * Math.PI);
    pose.leftHandX = THREE.MathUtils.lerp(magGripX, handleGripX, t) - 0.055 * arcOut;
    pose.leftHandY = THREE.MathUtils.lerp(magGripY, handleGripY, t) + 0.035 * arcOut;
    pose.leftHandZ = THREE.MathUtils.lerp(magGripZ, handleGripZ, t);
    pose.leftArmRotX = THREE.MathUtils.lerp(0, 0.14, t);
    pose.leftArmRotY = THREE.MathUtils.lerp(0, 0.12, t);
    pose.leftArmRotZ = THREE.MathUtils.lerp(0.14, 0.18, t);
    return pose;
  }

  // --- Pha 6: Kéo khóa nòng chữ T ra sau & thả bật lên đạn ---
  if (p < 0.87) {
    let boltPull = 0;
    let recoilSnap = 0;
    if (p < 0.80) {
      // Kéo thẳng khóa nòng + bệ khóa nòng lùi ra sau (+Z)
      boltPull = smooth01(seg(p, 0.70, 0.80)) * 0.175;
    } else if (p < 0.83) {
      // Giữ ngắn ở điểm kéo tối đa để thấy rõ khóa nòng & buồng đạn mở
      boltPull = 0.175;
    } else {
      // Thả tay: khóa nòng lò xo bật đập mạnh về trước!
      const relT = easeInCubic(seg(p, 0.83, 0.87));
      boltPull = 0.175 * (1 - relT);
      recoilSnap = Math.sin(seg(p, 0.84, 0.87) * Math.PI);
    }

    pose.boltPullZ = boltPull;
    const pullRatio = boltPull / 0.175;

    pose.gunX = -0.035;
    pose.gunY = -0.012 - 0.008 * recoilSnap;
    pose.gunZ = -0.06 + 0.022 * pullRatio - 0.024 * recoilSnap;
    pose.gunRotX = 0.06 + 0.055 * pullRatio - 0.06 * recoilSnap;
    pose.gunRotY = 0.04;
    pose.gunRotZ = 0.18 + 0.06 * pullRatio - 0.05 * recoilSnap;

    // Tay trái bám chặt 1:1 theo tay kéo khóa nòng khi kéo, rồi nhả nhẹ ra khi thả bật
    const handReleaseT = seg(p, 0.83, 0.87);
    const handFollowPull = p < 0.83 ? boltPull : 0.175 * (1 - 0.25 * handReleaseT);
    pose.leftHandX = handleGripX - 0.03 * handReleaseT;
    pose.leftHandY = handleGripY + 0.012 * handReleaseT;
    pose.leftHandZ = handleGripZ + handFollowPull * RIFLE_VIEWMODEL_SCALE;
    pose.leftArmRotX = 0.14;
    pose.leftArmRotY = 0.12;
    pose.leftArmRotZ = 0.18;
    return pose;
  }

  // --- Pha 7: Đưa tay trái về ốp lót tay & cân súng sẵn sàng ---
  const retT = smooth01(seg(p, 0.87, 1.0));
  const arcBack = Math.sin(retT * Math.PI);
  pose.gunX = THREE.MathUtils.lerp(-0.035, 0, retT);
  pose.gunY = THREE.MathUtils.lerp(-0.012, 0, retT);
  pose.gunZ = THREE.MathUtils.lerp(-0.06, 0, retT);
  pose.gunRotX = THREE.MathUtils.lerp(0.06, 0, retT);
  pose.gunRotY = THREE.MathUtils.lerp(0.04, 0, retT);
  pose.gunRotZ = THREE.MathUtils.lerp(0.18, 0, retT);

  const startHandZ = handleGripZ + 0.175 * 0.75 * RIFLE_VIEWMODEL_SCALE;
  pose.leftHandX = THREE.MathUtils.lerp(handleGripX - 0.03, 0, retT) - 0.045 * arcBack;
  pose.leftHandY = THREE.MathUtils.lerp(handleGripY + 0.012, 0, retT) - 0.025 * arcBack;
  pose.leftHandZ = THREE.MathUtils.lerp(startHandZ, 0, retT);
  pose.leftArmRotX = THREE.MathUtils.lerp(0.14, 0, retT);
  pose.leftArmRotY = THREE.MathUtils.lerp(0.12, 0, retT);
  pose.leftArmRotZ = THREE.MathUtils.lerp(0.18, 0, retT);
  return pose;
}

const AK_MAG_PIVOT_Y = -0.02;
const AK_MAG_PIVOT_Z = -0.19;

/** Tính độ bù tịnh tiến để băng đạn cong AK-47 xoay đúng quanh mấu cài trước (rock-and-lock) */
function computeAKPivotOffset(rotX: number): { dy: number; dz: number } {
  const c = Math.cos(rotX);
  const s = Math.sin(rotX);
  const rotY = AK_MAG_PIVOT_Y * c - AK_MAG_PIVOT_Z * s;
  const rotZ = AK_MAG_PIVOT_Y * s + AK_MAG_PIVOT_Z * c;
  return {
    dy: AK_MAG_PIVOT_Y - rotY,
    dz: AK_MAG_PIVOT_Z - rotZ
  };
}

/** Tính tọa độ tay trái (offset so với tư thế nghỉ) để bám chặt vào thân băng đạn cong AK-47 */
function computeAKMagHandOffset(
  magX: number,
  magY: number,
  magZ: number,
  magRotX: number
): { x: number; y: number; z: number } {
  const gripLocalY = -0.215;
  const gripLocalZ = -0.168;
  const c = Math.cos(magRotX);
  const s = Math.sin(magRotX);
  const wy = gripLocalY * c - gripLocalZ * s + magY;
  const wz = gripLocalY * s + gripLocalZ * c + magZ;
  const wx = magX - 0.025;
  return {
    x: wx * RIFLE_VIEWMODEL_SCALE - LEFT_HAND_REST_X,
    y: wy * RIFLE_VIEWMODEL_SCALE - LEFT_HAND_REST_Y,
    z: wz * RIFLE_VIEWMODEL_SCALE - LEFT_HAND_REST_Z
  };
}

/**
 * Hiệu ứng nạp đạn AK-47 (vandal):
 * 1. (0.00 -> 0.11) Nghiêng AK, tay trái rời ốp gỗ về nắm băng đạn cong cũ
 * 2. (0.11 -> 0.29) Bẻ băng đạn cong về phía trước để mở lẫy cài, rút ra và thả rơi đi
 * 3. (0.29 -> 0.43) Tay trái hạ xuống lấy băng đạn cong mới (lộ viên đạn đồng vàng) đưa lên nghiêng sẵn
 * 4. (0.43 -> 0.60) Móc mũi băng vào khe tiếp đạn rồi bẻ gập ngược ra sau chốt khóa (rock-and-lock)
 * 5. (0.60 -> 0.72) Nghiêng mạnh thân AK sang trái để lộ rõ khóa nòng bên phải, tay trái vòng lên nắm tay kéo
 * 6. (0.72 -> 0.88) Kéo mạnh bệ khóa nòng thép sáng lùi hết hành trình mở buồng đạn rồi thả đập lên nòng
 * 7. (0.88 -> 1.00) Thu tay trái vòng về ốp gỗ & cân súng lại tư thế sẵn sàng
 */
function computeAK47ReloadPose(p: number): RifleReloadPose {
  const pose = createNeutralReloadPose();

  const seatedHand = computeAKMagHandOffset(0, 0, 0, 0);
  const readyRotX = 0.56;
  const readyPiv = computeAKPivotOffset(readyRotX);
  const pouchHand = computeAKMagHandOffset(-0.16, readyPiv.dy - 0.66, readyPiv.dz - 0.18, 0.75);
  const pouchX = pouchHand.x;
  const pouchY = pouchHand.y;
  const pouchZ = pouchHand.z;

  // Tay kéo khóa nòng móc cong nằm bên phải thân súng AK-47: weapon (0.120, 0.098, -0.190)
  const akHandleGripX = 0.096;
  const akHandleGripY = 0.086;
  const akHandleGripZ = 0.152;

  // --- Pha 1: Nghiêng súng & đưa tay trái về băng đạn cong ---
  if (p < 0.11) {
    const t = smooth01(seg(p, 0, 0.11));
    pose.gunX = -0.02 * t;
    pose.gunY = -0.025 * t;
    pose.gunZ = -0.015 * t;
    pose.gunRotX = 0.18 * t;
    pose.gunRotZ = 0.38 * t;

    pose.leftHandX = THREE.MathUtils.lerp(0, seatedHand.x, t);
    pose.leftHandY = THREE.MathUtils.lerp(0, seatedHand.y, t);
    pose.leftHandZ = THREE.MathUtils.lerp(0, seatedHand.z, t);
    pose.leftArmRotZ = 0.14 * t;
    return pose;
  }

  // --- Pha 2: Bẻ băng cong về phía trước mở lẫy, rút xuống và thả rơi ---
  if (p < 0.29) {
    pose.gunX = -0.02;
    pose.gunY = -0.025;
    pose.gunZ = -0.015;
    pose.gunRotX = 0.18;
    pose.gunRotZ = 0.38;

    const rockOutT = smooth01(seg(p, 0.11, 0.18));
    const pullOutT = smooth01(seg(p, 0.17, 0.24));
    const unlatchPulse = Math.sin(seg(p, 0.11, 0.18) * Math.PI);
    pose.gunRotX -= 0.045 * unlatchPulse;
    pose.gunY -= 0.01 * unlatchPulse;

    const rockAngle = 0.54 * rockOutT;
    const piv = computeAKPivotOffset(rockAngle);

    if (p < 0.24) {
      pose.oldMagX = -0.03 * pullOutT;
      pose.oldMagY = piv.dy - 0.32 * pullOutT;
      pose.oldMagZ = piv.dz - 0.12 * pullOutT;
      pose.oldMagRotX = rockAngle + 0.12 * pullOutT;
      pose.oldMagRotZ = -0.10 * pullOutT;

      const h = computeAKMagHandOffset(pose.oldMagX, pose.oldMagY, pose.oldMagZ, pose.oldMagRotX);
      pose.leftHandX = h.x;
      pose.leftHandY = h.y;
      pose.leftHandZ = h.z;
      pose.leftArmRotX = -0.18 * rockOutT;
      pose.leftArmRotZ = 0.14 + 0.12 * pullOutT;
    } else {
      // Thả băng cũ rơi xoay mạnh ra khỏi khung hình, tay trái hạ xuống lấy băng mới
      const fallT = seg(p, 0.24, 0.41);
      const basePiv = computeAKPivotOffset(0.54);
      const relX = -0.03;
      const relY = basePiv.dy - 0.32;
      const relZ = basePiv.dz - 0.12;

      pose.oldMagX = relX - 0.20 * fallT;
      pose.oldMagY = relY - 1.48 * fallT * fallT;
      pose.oldMagZ = relZ - 0.18 * fallT;
      pose.oldMagRotX = 0.66 + 1.15 * fallT;
      pose.oldMagRotZ = -0.10 - 0.70 * fallT;

      const relHand = computeAKMagHandOffset(relX, relY, relZ, 0.66);
      const dipT = smooth01(seg(p, 0.24, 0.29));
      pose.leftHandX = THREE.MathUtils.lerp(relHand.x, pouchX, dipT);
      pose.leftHandY = THREE.MathUtils.lerp(relHand.y, pouchY, dipT);
      pose.leftHandZ = THREE.MathUtils.lerp(relHand.z, pouchZ, dipT);
      pose.leftArmRotX = THREE.MathUtils.lerp(-0.18, 0, dipT);
      pose.leftArmRotZ = THREE.MathUtils.lerp(0.26, 0.34, dipT);
    }
    return pose;
  }

  // --- Pha 3: Cầm băng đạn cong mới từ dưới lên, nghiêng sẵn mũi băng ---
  if (p < 0.43) {
    pose.gunX = -0.02;
    pose.gunY = -0.025;
    pose.gunZ = -0.015;
    pose.gunRotX = 0.18;
    pose.gunRotZ = 0.38;

    if (p < 0.41) {
      const fallT = seg(p, 0.24, 0.41);
      const basePiv = computeAKPivotOffset(0.54);
      pose.oldMagX = -0.03 - 0.20 * fallT;
      pose.oldMagY = basePiv.dy - 0.32 - 1.48 * fallT * fallT;
      pose.oldMagZ = basePiv.dz - 0.12 - 0.18 * fallT;
      pose.oldMagRotX = 0.66 + 1.15 * fallT;
      pose.oldMagRotZ = -0.10 - 0.70 * fallT;
    } else {
      pose.oldMagVisible = false;
    }

    const bringT = easeOutCubic(seg(p, 0.31, 0.43));
    pose.newMagVisible = p >= 0.31;

    pose.newMagX = THREE.MathUtils.lerp(-0.16, 0, bringT);
    pose.newMagY = THREE.MathUtils.lerp(readyPiv.dy - 0.66, readyPiv.dy - 0.22, bringT);
    pose.newMagZ = THREE.MathUtils.lerp(readyPiv.dz - 0.18, readyPiv.dz - 0.08, bringT);
    pose.newMagRotX = THREE.MathUtils.lerp(0.75, readyRotX, bringT);
    pose.newMagRotZ = THREE.MathUtils.lerp(-0.24, -0.04, bringT);

    if (p < 0.31) {
      pose.leftHandX = pouchX;
      pose.leftHandY = pouchY;
      pose.leftHandZ = pouchZ;
      pose.leftArmRotZ = 0.34;
    } else {
      const h = computeAKMagHandOffset(pose.newMagX, pose.newMagY, pose.newMagZ, pose.newMagRotX);
      pose.leftHandX = h.x;
      pose.leftHandY = h.y;
      pose.leftHandZ = h.z;
      pose.leftArmRotX = THREE.MathUtils.lerp(0, -0.16, bringT);
      pose.leftArmRotZ = THREE.MathUtils.lerp(0.34, 0.16, bringT);
    }
    return pose;
  }

  pose.oldMagVisible = false;
  pose.newMagVisible = true;

  // --- Pha 4: Móc mấu trước vào khe (0.43 -> 0.51) rồi bẻ gập chốt khóa mạnh (0.51 -> 0.60) ---
  if (p < 0.60) {
    const hookT = easeOutCubic(seg(p, 0.43, 0.51));
    const lockT = easeInCubic(seg(p, 0.51, 0.58));
    const lockImpact = Math.sin(seg(p, 0.55, 0.60) * Math.PI);

    const curRotX = THREE.MathUtils.lerp(0.56, 0, lockT);
    const piv = computeAKPivotOffset(curRotX);

    pose.newMagX = 0;
    pose.newMagY = piv.dy - 0.22 * (1 - hookT);
    pose.newMagZ = piv.dz - 0.08 * (1 - hookT);
    pose.newMagRotX = curRotX;
    pose.newMagRotZ = -0.04 * (1 - hookT);

    pose.gunX = -0.02;
    pose.gunY = -0.025 + 0.020 * lockImpact;
    pose.gunZ = -0.015 + 0.008 * lockImpact;
    pose.gunRotX = 0.18 + 0.085 * lockImpact;
    pose.gunRotZ = 0.38 - 0.06 * lockImpact;

    const h = computeAKMagHandOffset(pose.newMagX, pose.newMagY, pose.newMagZ, pose.newMagRotX);
    pose.leftHandX = h.x;
    pose.leftHandY = h.y;
    pose.leftHandZ = h.z;
    pose.leftArmRotX = -0.16 * (1 - lockT);
    pose.leftArmRotZ = THREE.MathUtils.lerp(0.16, 0.10, lockT);
    return pose;
  }

  // Băng mới đã chốt chặt tại (0, 0, 0)
  // --- Pha 5: Nghiêng mạnh AK sang trái lộ khóa nòng bên phải, tay trái vòng qua trên thân súng nắm tay kéo ---
  if (p < 0.72) {
    const t = smooth01(seg(p, 0.60, 0.72));
    const arcOver = Math.sin(t * Math.PI);

    pose.gunX = THREE.MathUtils.lerp(-0.02, -0.032, t);
    pose.gunY = THREE.MathUtils.lerp(-0.025, -0.015, t);
    pose.gunZ = THREE.MathUtils.lerp(-0.015, -0.04, t);
    pose.gunRotX = THREE.MathUtils.lerp(0.18, 0.10, t);
    pose.gunRotY = THREE.MathUtils.lerp(0, 0.06, t);
    // Nghiêng mạnh ngược chiều kim đồng hồ (+0.72 rad) xoay khóa nòng bên phải lên rõ trước tầm mắt!
    pose.gunRotZ = THREE.MathUtils.lerp(0.38, 0.72, t);

    pose.leftHandX = THREE.MathUtils.lerp(seatedHand.x, akHandleGripX, t) - 0.035 * arcOver;
    pose.leftHandY = THREE.MathUtils.lerp(seatedHand.y, akHandleGripY, t) + 0.095 * arcOver;
    pose.leftHandZ = THREE.MathUtils.lerp(seatedHand.z, akHandleGripZ, t);
    pose.leftArmRotX = THREE.MathUtils.lerp(0, 0.10, t);
    pose.leftArmRotY = THREE.MathUtils.lerp(0, -0.22, t);
    pose.leftArmRotZ = THREE.MathUtils.lerp(0.10, -0.36, t);
    return pose;
  }

  // --- Pha 6: Kéo mạnh tay kéo khóa nòng AK-47 lùi ra sau & thả đập khóa nòng ---
  if (p < 0.88) {
    let boltPull = 0;
    let slamSnap = 0;
    if (p < 0.81) {
      boltPull = smooth01(seg(p, 0.72, 0.81)) * 0.19;
    } else if (p < 0.84) {
      // Giữ ở điểm kéo hết hành trình để thấy rõ buồng đạn đen mở rộng và bệ khóa nòng thép sáng
      boltPull = 0.19;
    } else {
      const relT = easeInCubic(seg(p, 0.84, 0.88));
      boltPull = 0.19 * (1 - relT);
      slamSnap = Math.sin(seg(p, 0.85, 0.88) * Math.PI);
    }

    pose.boltPullZ = boltPull;
    const pullRatio = boltPull / 0.19;

    pose.gunX = -0.032;
    pose.gunY = -0.015 - 0.01 * slamSnap;
    pose.gunZ = -0.04 + 0.028 * pullRatio - 0.028 * slamSnap;
    pose.gunRotX = 0.10 + 0.065 * pullRatio - 0.075 * slamSnap;
    pose.gunRotY = 0.06;
    pose.gunRotZ = 0.72 + 0.07 * pullRatio - 0.09 * slamSnap;

    const handRelT = seg(p, 0.84, 0.88);
    const handPullFollow = p < 0.84 ? boltPull : 0.19 * (1 - 0.2 * handRelT);
    pose.leftHandX = akHandleGripX - 0.015 * handRelT;
    pose.leftHandY = akHandleGripY + 0.03 * handRelT;
    pose.leftHandZ = akHandleGripZ + handPullFollow * RIFLE_VIEWMODEL_SCALE;
    pose.leftArmRotX = 0.10;
    pose.leftArmRotY = -0.22;
    pose.leftArmRotZ = -0.36;
    return pose;
  }

  // --- Pha 7: Nhấc tay vòng lại qua thân súng về ốp gỗ & cân AK sẵn sàng ---
  const retT = smooth01(seg(p, 0.88, 1.0));
  const arcBack = Math.sin(retT * Math.PI);
  pose.gunX = THREE.MathUtils.lerp(-0.032, 0, retT);
  pose.gunY = THREE.MathUtils.lerp(-0.015, 0, retT);
  pose.gunZ = THREE.MathUtils.lerp(-0.04, 0, retT);
  pose.gunRotX = THREE.MathUtils.lerp(0.10, 0, retT);
  pose.gunRotY = THREE.MathUtils.lerp(0.06, 0, retT);
  pose.gunRotZ = THREE.MathUtils.lerp(0.72, 0, retT);

  const startHandZ = akHandleGripZ + 0.19 * 0.8 * RIFLE_VIEWMODEL_SCALE;
  pose.leftHandX = THREE.MathUtils.lerp(akHandleGripX - 0.015, 0, retT) - 0.035 * arcBack;
  pose.leftHandY = THREE.MathUtils.lerp(akHandleGripY + 0.03, 0, retT) + 0.075 * arcBack;
  pose.leftHandZ = THREE.MathUtils.lerp(startHandZ, 0, retT);
  pose.leftArmRotX = THREE.MathUtils.lerp(0.10, 0, retT);
  pose.leftArmRotY = THREE.MathUtils.lerp(-0.22, 0, retT);
  pose.leftArmRotZ = THREE.MathUtils.lerp(-0.36, 0, retT);
  return pose;
}

const ODIN_VIEWMODEL_SCALE = 0.56;
const PISTOL_VIEWMODEL_SCALE = 0.72;

/**
 * Hiệu ứng nạp đạn M249 (odin):
 * 1. (0.00 -> 0.12) Nghiêng nhẹ M249 lộ bụng súng, tay trái rời ốp nòng xuống nắm hộp đạn cũ
 * 2. (0.12 -> 0.30) Tháo hộp đạn cũ (kéo tụt xuống rồi thả rơi nặng nề ra khỏi khung hình)
 * 3. (0.30 -> 0.46) Cầm hộp đạn mới (kèm dây đạn đồng sáng) từ dưới đưa lên ngàm nạp
 * 4. (0.46 -> 0.62) Đẩy hộp đạn mới vào ngàm + vỗ mạnh đáy hộp chốt khóa
 * 5. (0.62 -> 0.74) Nghiêng M249 sang trái lộ tay kéo khóa nòng bên phải, tay trái vòng lên nắm chốt
 * 6. (0.74 -> 0.89) Kéo mạnh khóa nòng lùi ra sau mở buồng đạn rồi thả bật lên nòng
 * 7. (0.89 -> 1.00) Thu tay trái về ốp nòng & cân súng sẵn sàng
 */
function computeOdinReloadPose(p: number): RifleReloadPose {
  const pose = createNeutralReloadPose();

  const boxGripX = -0.015;
  const boxGripY = -0.095;
  const boxGripZ = 0.145;

  const pouchX = -0.10;
  const pouchY = -0.46;
  const pouchZ = 0.12;

  const handleGripX = 0.098;
  const handleGripY = 0.062;
  const handleGripZ = 0.175;

  // --- Pha 1: Nghiêng nhẹ súng & đưa tay xuống hộp đạn cũ ---
  if (p < 0.12) {
    const t = smooth01(seg(p, 0, 0.12));
    pose.gunX = -0.025 * t;
    pose.gunY = -0.03 * t;
    pose.gunZ = -0.015 * t;
    pose.gunRotX = 0.14 * t;
    pose.gunRotZ = -0.18 * t;

    pose.leftHandX = THREE.MathUtils.lerp(0, boxGripX, t);
    pose.leftHandY = THREE.MathUtils.lerp(0, boxGripY, t);
    pose.leftHandZ = THREE.MathUtils.lerp(0, boxGripZ, t);
    pose.leftArmRotZ = 0.14 * t;
    return pose;
  }

  // --- Pha 2: Tháo hộp đạn cũ & thả rơi ---
  if (p < 0.30) {
    pose.gunX = -0.025;
    pose.gunY = -0.03;
    pose.gunZ = -0.015;
    pose.gunRotX = 0.14;
    pose.gunRotZ = -0.18;

    const pullT = smooth01(seg(p, 0.12, 0.24));
    const unlatchPulse = Math.sin(seg(p, 0.12, 0.19) * Math.PI);
    pose.gunY -= 0.012 * unlatchPulse;
    pose.gunRotX -= 0.035 * unlatchPulse;

    if (p < 0.24) {
      pose.oldMagX = -0.06 * pullT;
      pose.oldMagY = -0.34 * pullT;
      pose.oldMagZ = 0.02 * pullT;
      pose.oldMagRotZ = 0.16 * pullT;

      pose.leftHandX = boxGripX + pose.oldMagX * ODIN_VIEWMODEL_SCALE;
      pose.leftHandY = boxGripY + pose.oldMagY * ODIN_VIEWMODEL_SCALE;
      pose.leftHandZ = boxGripZ + pose.oldMagZ * ODIN_VIEWMODEL_SCALE;
      pose.leftArmRotZ = 0.14 + 0.12 * pullT;
    } else {
      const fallT = seg(p, 0.24, 0.42);
      pose.oldMagX = -0.06 - 0.22 * fallT;
      pose.oldMagY = -0.34 - 1.48 * fallT * fallT;
      pose.oldMagZ = 0.02 + 0.12 * fallT;
      pose.oldMagRotX = 0.65 * fallT;
      pose.oldMagRotZ = 0.16 + 0.45 * fallT;

      const dipT = smooth01(seg(p, 0.24, 0.30));
      const relX = boxGripX - 0.06 * ODIN_VIEWMODEL_SCALE;
      const relY = boxGripY - 0.34 * ODIN_VIEWMODEL_SCALE;
      const relZ = boxGripZ + 0.02 * ODIN_VIEWMODEL_SCALE;
      pose.leftHandX = THREE.MathUtils.lerp(relX, pouchX, dipT);
      pose.leftHandY = THREE.MathUtils.lerp(relY, pouchY, dipT);
      pose.leftHandZ = THREE.MathUtils.lerp(relZ, pouchZ, dipT);
      pose.leftArmRotZ = THREE.MathUtils.lerp(0.26, 0.34, dipT);
    }
    return pose;
  }

  // --- Pha 3: Cầm hộp đạn mới từ dưới lên ---
  if (p < 0.46) {
    pose.gunX = -0.025;
    pose.gunY = -0.03;
    pose.gunZ = -0.015;
    pose.gunRotX = 0.14;
    pose.gunRotZ = -0.18;

    if (p < 0.42) {
      const fallT = seg(p, 0.24, 0.42);
      pose.oldMagX = -0.06 - 0.22 * fallT;
      pose.oldMagY = -0.34 - 1.48 * fallT * fallT;
      pose.oldMagZ = 0.02 + 0.12 * fallT;
      pose.oldMagRotX = 0.65 * fallT;
      pose.oldMagRotZ = 0.16 + 0.45 * fallT;
    } else {
      pose.oldMagVisible = false;
    }

    const bringT = easeOutCubic(seg(p, 0.32, 0.46));
    pose.newMagVisible = p >= 0.32;
    pose.newMagX = THREE.MathUtils.lerp(-0.16, -0.02, bringT);
    pose.newMagY = THREE.MathUtils.lerp(-0.70, -0.22, bringT);
    pose.newMagZ = THREE.MathUtils.lerp(-0.06, 0, bringT);
    pose.newMagRotZ = THREE.MathUtils.lerp(0.24, 0.06, bringT);

    if (p < 0.32) {
      pose.leftHandX = pouchX;
      pose.leftHandY = pouchY;
      pose.leftHandZ = pouchZ;
      pose.leftArmRotZ = 0.34;
    } else {
      pose.leftHandX = boxGripX + pose.newMagX * ODIN_VIEWMODEL_SCALE;
      pose.leftHandY = boxGripY + pose.newMagY * ODIN_VIEWMODEL_SCALE;
      pose.leftHandZ = boxGripZ + pose.newMagZ * ODIN_VIEWMODEL_SCALE;
      pose.leftArmRotZ = THREE.MathUtils.lerp(0.34, 0.14, bringT);
    }
    return pose;
  }

  pose.oldMagVisible = false;
  pose.newMagVisible = true;

  // --- Pha 4: Lắp hộp đạn mới vào khớp + vỗ đáy chốt khóa ---
  if (p < 0.62) {
    const insertT = easeOutCubic(seg(p, 0.46, 0.55));
    pose.newMagX = THREE.MathUtils.lerp(-0.02, 0, insertT);
    pose.newMagY = THREE.MathUtils.lerp(-0.22, 0, insertT);
    pose.newMagRotZ = THREE.MathUtils.lerp(0.06, 0, insertT);

    const slapPhase = seg(p, 0.55, 0.62);
    const slapImpact = Math.sin(seg(p, 0.57, 0.62) * Math.PI);

    pose.gunX = -0.025;
    pose.gunY = -0.03 + 0.022 * slapImpact;
    pose.gunZ = -0.015;
    pose.gunRotX = 0.14 + 0.06 * slapImpact;
    pose.gunRotZ = -0.18 + 0.04 * slapImpact;

    if (p < 0.55) {
      pose.leftHandX = boxGripX + pose.newMagX * ODIN_VIEWMODEL_SCALE;
      pose.leftHandY = boxGripY + pose.newMagY * ODIN_VIEWMODEL_SCALE;
      pose.leftHandZ = boxGripZ;
      pose.leftArmRotZ = 0.14;
    } else {
      const slapY =
        p < 0.58
          ? -0.05 * smooth01(seg(p, 0.55, 0.58))
          : THREE.MathUtils.lerp(-0.05, 0, easeInCubic(seg(p, 0.58, 0.62)));
      pose.leftHandX = boxGripX;
      pose.leftHandY = boxGripY + slapY;
      pose.leftHandZ = boxGripZ - 0.01 * Math.sin(slapPhase * Math.PI);
      pose.leftArmRotZ = 0.14;
    }
    return pose;
  }

  // --- Pha 5: Nghiêng M249 sang trái lộ tay kéo khóa nòng, tay trái vòng lên nắm chốt ---
  if (p < 0.74) {
    const t = smooth01(seg(p, 0.62, 0.74));
    const arcOver = Math.sin(t * Math.PI);

    pose.gunX = THREE.MathUtils.lerp(-0.025, -0.035, t);
    pose.gunY = THREE.MathUtils.lerp(-0.03, -0.018, t);
    pose.gunZ = THREE.MathUtils.lerp(-0.015, -0.04, t);
    pose.gunRotX = THREE.MathUtils.lerp(0.14, 0.10, t);
    pose.gunRotY = THREE.MathUtils.lerp(0, 0.06, t);
    pose.gunRotZ = THREE.MathUtils.lerp(-0.18, 0.62, t);

    pose.leftHandX = THREE.MathUtils.lerp(boxGripX, handleGripX, t) - 0.03 * arcOver;
    pose.leftHandY = THREE.MathUtils.lerp(boxGripY, handleGripY, t) + 0.11 * arcOver;
    pose.leftHandZ = THREE.MathUtils.lerp(boxGripZ, handleGripZ, t);
    pose.leftArmRotX = THREE.MathUtils.lerp(0, 0.10, t);
    pose.leftArmRotY = THREE.MathUtils.lerp(0, -0.22, t);
    pose.leftArmRotZ = THREE.MathUtils.lerp(0.14, -0.34, t);
    return pose;
  }

  // --- Pha 6: Kéo mạnh tay kéo khóa nòng M249 lùi ra sau & thả bật lên đạn ---
  if (p < 0.89) {
    let boltPull = 0;
    let slamSnap = 0;
    if (p < 0.82) {
      boltPull = smooth01(seg(p, 0.74, 0.82)) * 0.20;
    } else if (p < 0.85) {
      boltPull = 0.20;
    } else {
      const relT = easeInCubic(seg(p, 0.85, 0.89));
      boltPull = 0.20 * (1 - relT);
      slamSnap = Math.sin(seg(p, 0.86, 0.89) * Math.PI);
    }

    pose.boltPullZ = boltPull;
    const pullRatio = boltPull / 0.20;

    pose.gunX = -0.035;
    pose.gunY = -0.018 - 0.012 * slamSnap;
    pose.gunZ = -0.04 + 0.030 * pullRatio - 0.030 * slamSnap;
    pose.gunRotX = 0.10 + 0.07 * pullRatio - 0.08 * slamSnap;
    pose.gunRotY = 0.06;
    pose.gunRotZ = 0.62 + 0.06 * pullRatio - 0.08 * slamSnap;

    const handRelT = seg(p, 0.85, 0.89);
    const handPullFollow = p < 0.85 ? boltPull : 0.20 * (1 - 0.22 * handRelT);
    pose.leftHandX = handleGripX - 0.018 * handRelT;
    pose.leftHandY = handleGripY + 0.03 * handRelT;
    pose.leftHandZ = handleGripZ + handPullFollow * ODIN_VIEWMODEL_SCALE;
    pose.leftArmRotX = 0.10;
    pose.leftArmRotY = -0.22;
    pose.leftArmRotZ = -0.34;
    return pose;
  }

  // --- Pha 7: Thu tay trái về ốp nòng & cân súng ---
  const retT = smooth01(seg(p, 0.89, 1.0));
  const arcBack = Math.sin(retT * Math.PI);
  pose.gunX = THREE.MathUtils.lerp(-0.035, 0, retT);
  pose.gunY = THREE.MathUtils.lerp(-0.018, 0, retT);
  pose.gunZ = THREE.MathUtils.lerp(-0.04, 0, retT);
  pose.gunRotX = THREE.MathUtils.lerp(0.10, 0, retT);
  pose.gunRotY = THREE.MathUtils.lerp(0.06, 0, retT);
  pose.gunRotZ = THREE.MathUtils.lerp(0.62, 0, retT);

  const startHandZ = handleGripZ + 0.20 * 0.78 * ODIN_VIEWMODEL_SCALE;
  pose.leftHandX = THREE.MathUtils.lerp(handleGripX - 0.018, 0, retT) - 0.04 * arcBack;
  pose.leftHandY = THREE.MathUtils.lerp(handleGripY + 0.03, 0, retT) + 0.08 * arcBack;
  pose.leftHandZ = THREE.MathUtils.lerp(startHandZ, 0, retT);
  pose.leftArmRotX = THREE.MathUtils.lerp(0.10, 0, retT);
  pose.leftArmRotY = THREE.MathUtils.lerp(-0.22, 0, retT);
  pose.leftArmRotZ = THREE.MathUtils.lerp(-0.34, 0, retT);
  return pose;
}

/**
 * Hiệu ứng nạp đạn Súng ngắn (Classic & Glock-18):
 * 1. (0.00 -> 0.12) Nghiêng súng ngắn, tay trái từ dưới đưa lên nắm đáy băng đạn cũ
 * 2. (0.12 -> 0.29) Rút băng đạn cũ dọc theo góc tay nắm rồi thả rơi xuống
 * 3. (0.29 -> 0.44) Tay trái cầm băng mới (có viên đạn đồng trên đầu) từ dưới đưa lên
 * 4. (0.44 -> 0.60) Đẩy thẳng băng mới vào tay nắm + vỗ nhẹ đáy chốt khóa
 * 5. (0.60 -> 0.72) Tay trái đưa lên nắm phần sau thanh trượt (slide)
 * 6. (0.72 -> 0.88) Kéo thanh trượt lùi ra sau mở nòng rồi thả bật lên đạn
 * 7. (0.88 -> 1.00) Tay trái hạ xuống khỏi khung hình & cân súng sẵn sàng
 */
function computePistolReloadPose(p: number, isGlock: boolean): RifleReloadPose {
  const pose = createNeutralReloadPose();

  const hiddenHandX = -0.06;
  const hiddenHandY = -0.48;
  const hiddenHandZ = 0.24;

  const magGripX = 0.015;
  const magGripY = isGlock ? -0.17 : -0.105;
  const magGripZ = isGlock ? 0.30 : 0.275;

  const slideGripX = 0.005;
  const slideGripY = 0.075;
  const slideGripZ = 0.255;

  // Hướng rút băng dọc theo tay nắm nghiêng (-0.22 / -0.24 rad)
  const dirY = -0.97;
  const dirZ = 0.24;

  // --- Pha 1: Nghiêng súng & đưa tay trái lên nắm đáy băng cũ ---
  if (p < 0.12) {
    const t = smooth01(seg(p, 0, 0.12));
    pose.gunX = -0.025 * t;
    pose.gunY = -0.015 * t;
    pose.gunZ = 0.02 * t;
    pose.gunRotX = 0.22 * t;
    pose.gunRotY = 0.12 * t;
    pose.gunRotZ = 0.42 * t;

    pose.leftHandX = THREE.MathUtils.lerp(hiddenHandX, magGripX, t);
    pose.leftHandY = THREE.MathUtils.lerp(hiddenHandY, magGripY, t);
    pose.leftHandZ = THREE.MathUtils.lerp(hiddenHandZ, magGripZ, t);
    pose.leftArmRotZ = THREE.MathUtils.lerp(0.28, 0.14, t);
    return pose;
  }

  // --- Pha 2: Rút băng cũ xuống & thả rơi ---
  if (p < 0.29) {
    pose.gunX = -0.025;
    pose.gunY = -0.015;
    pose.gunZ = 0.02;
    pose.gunRotX = 0.22;
    pose.gunRotY = 0.12;
    pose.gunRotZ = 0.42;

    const pullT = smooth01(seg(p, 0.12, 0.23));
    const unseatPulse = Math.sin(seg(p, 0.12, 0.18) * Math.PI);
    pose.gunY -= 0.008 * unseatPulse;

    if (p < 0.23) {
      const dist = 0.36 * pullT;
      pose.oldMagY = dirY * dist;
      pose.oldMagZ = dirZ * dist;
      pose.oldMagRotX = 0.08 * pullT;

      pose.leftHandX = magGripX;
      pose.leftHandY = magGripY + pose.oldMagY * PISTOL_VIEWMODEL_SCALE;
      pose.leftHandZ = magGripZ + pose.oldMagZ * PISTOL_VIEWMODEL_SCALE;
      pose.leftArmRotZ = 0.14 + 0.1 * pullT;
    } else {
      const fallT = seg(p, 0.23, 0.40);
      pose.oldMagX = -0.14 * fallT;
      pose.oldMagY = dirY * 0.36 - 1.45 * fallT * fallT;
      pose.oldMagZ = dirZ * 0.36 + 0.10 * fallT;
      pose.oldMagRotX = 0.08 + 0.85 * fallT;
      pose.oldMagRotZ = -0.55 * fallT;

      const dipT = smooth01(seg(p, 0.23, 0.29));
      const relY = magGripY + dirY * 0.36 * PISTOL_VIEWMODEL_SCALE;
      const relZ = magGripZ + dirZ * 0.36 * PISTOL_VIEWMODEL_SCALE;
      pose.leftHandX = THREE.MathUtils.lerp(magGripX, hiddenHandX, dipT);
      pose.leftHandY = THREE.MathUtils.lerp(relY, hiddenHandY, dipT);
      pose.leftHandZ = THREE.MathUtils.lerp(relZ, hiddenHandZ, dipT);
      pose.leftArmRotZ = THREE.MathUtils.lerp(0.24, 0.32, dipT);
    }
    return pose;
  }

  // --- Pha 3: Cầm băng mới từ dưới lên thẳng trục tay nắm ---
  if (p < 0.44) {
    pose.gunX = -0.025;
    pose.gunY = -0.015;
    pose.gunZ = 0.02;
    pose.gunRotX = 0.22;
    pose.gunRotY = 0.12;
    pose.gunRotZ = 0.42;

    if (p < 0.40) {
      const fallT = seg(p, 0.23, 0.40);
      pose.oldMagX = -0.14 * fallT;
      pose.oldMagY = dirY * 0.36 - 1.45 * fallT * fallT;
      pose.oldMagZ = dirZ * 0.36 + 0.10 * fallT;
      pose.oldMagRotX = 0.08 + 0.85 * fallT;
      pose.oldMagRotZ = -0.55 * fallT;
    } else {
      pose.oldMagVisible = false;
    }

    const bringT = easeOutCubic(seg(p, 0.31, 0.44));
    pose.newMagVisible = p >= 0.31;
    const dist = THREE.MathUtils.lerp(0.62, 0.24, bringT);
    pose.newMagX = THREE.MathUtils.lerp(-0.10, 0, bringT);
    pose.newMagY = dirY * dist;
    pose.newMagZ = dirZ * dist;
    pose.newMagRotZ = THREE.MathUtils.lerp(-0.16, 0, bringT);

    if (p < 0.31) {
      pose.leftHandX = hiddenHandX;
      pose.leftHandY = hiddenHandY;
      pose.leftHandZ = hiddenHandZ;
      pose.leftArmRotZ = 0.32;
    } else {
      pose.leftHandX = magGripX + pose.newMagX * PISTOL_VIEWMODEL_SCALE;
      pose.leftHandY = magGripY + pose.newMagY * PISTOL_VIEWMODEL_SCALE;
      pose.leftHandZ = magGripZ + pose.newMagZ * PISTOL_VIEWMODEL_SCALE;
      pose.leftArmRotZ = THREE.MathUtils.lerp(0.32, 0.14, bringT);
    }
    return pose;
  }

  pose.oldMagVisible = false;
  pose.newMagVisible = true;

  // --- Pha 4: Đẩy băng mới vào tay nắm + vỗ đáy chốt khóa ---
  if (p < 0.60) {
    const insertT = easeOutCubic(seg(p, 0.44, 0.53));
    const dist = THREE.MathUtils.lerp(0.24, 0, insertT);
    pose.newMagY = dirY * dist;
    pose.newMagZ = dirZ * dist;

    const slapImpact = Math.sin(seg(p, 0.55, 0.60) * Math.PI);
    pose.gunX = -0.025;
    pose.gunY = -0.015 + 0.018 * slapImpact;
    pose.gunZ = 0.02;
    pose.gunRotX = 0.22 + 0.06 * slapImpact;
    pose.gunRotY = 0.12;
    pose.gunRotZ = 0.42 - 0.04 * slapImpact;

    if (p < 0.53) {
      pose.leftHandX = magGripX;
      pose.leftHandY = magGripY + pose.newMagY * PISTOL_VIEWMODEL_SCALE;
      pose.leftHandZ = magGripZ + pose.newMagZ * PISTOL_VIEWMODEL_SCALE;
      pose.leftArmRotZ = 0.14;
    } else {
      let slapOffsetY = 0;
      if (p < 0.56) {
        slapOffsetY = -0.045 * smooth01(seg(p, 0.53, 0.56));
      } else {
        slapOffsetY = THREE.MathUtils.lerp(-0.045, 0.012, easeInCubic(seg(p, 0.56, 0.60)));
      }
      pose.leftHandX = magGripX;
      pose.leftHandY = magGripY + slapOffsetY;
      pose.leftHandZ = magGripZ;
      pose.leftArmRotZ = 0.14;
    }
    return pose;
  }

  // --- Pha 5: Tay trái đưa lên nắm phần sau thanh trượt (slide) ---
  if (p < 0.72) {
    const t = smooth01(seg(p, 0.60, 0.72));
    const arcOut = Math.sin(t * Math.PI);

    pose.gunX = THREE.MathUtils.lerp(-0.025, -0.04, t);
    pose.gunY = THREE.MathUtils.lerp(-0.015, 0.005, t);
    pose.gunZ = THREE.MathUtils.lerp(0.02, -0.02, t);
    pose.gunRotX = THREE.MathUtils.lerp(0.22, 0.08, t);
    pose.gunRotY = THREE.MathUtils.lerp(0.12, -0.08, t);
    pose.gunRotZ = THREE.MathUtils.lerp(0.42, 0.26, t);

    pose.leftHandX = THREE.MathUtils.lerp(magGripX, slideGripX, t) - 0.045 * arcOut;
    pose.leftHandY = THREE.MathUtils.lerp(magGripY, slideGripY, t) + 0.025 * arcOut;
    pose.leftHandZ = THREE.MathUtils.lerp(magGripZ, slideGripZ, t);
    pose.leftArmRotX = THREE.MathUtils.lerp(0, 0.14, t);
    pose.leftArmRotZ = THREE.MathUtils.lerp(0.14, 0.18, t);
    return pose;
  }

  // --- Pha 6: Kéo thanh trượt lùi ra sau & thả bật lên đạn ---
  if (p < 0.88) {
    let slidePull = 0;
    let snapRecoil = 0;
    if (p < 0.81) {
      slidePull = smooth01(seg(p, 0.72, 0.81)) * 0.125;
    } else if (p < 0.84) {
      slidePull = 0.125;
    } else {
      const relT = easeInCubic(seg(p, 0.84, 0.88));
      slidePull = 0.125 * (1 - relT);
      snapRecoil = Math.sin(seg(p, 0.85, 0.88) * Math.PI);
    }

    pose.boltPullZ = slidePull;
    const pullRatio = slidePull / 0.125;

    pose.gunX = -0.04;
    pose.gunY = 0.005 - 0.008 * snapRecoil;
    pose.gunZ = -0.02 + 0.025 * pullRatio - 0.026 * snapRecoil;
    pose.gunRotX = 0.08 + 0.055 * pullRatio - 0.065 * snapRecoil;
    pose.gunRotY = -0.08;
    pose.gunRotZ = 0.26 + 0.04 * pullRatio - 0.05 * snapRecoil;

    const relHandT = seg(p, 0.84, 0.88);
    const handPull = p < 0.84 ? slidePull : 0.125 * (1 - 0.25 * relHandT);
    pose.leftHandX = slideGripX - 0.025 * relHandT;
    pose.leftHandY = slideGripY + 0.015 * relHandT;
    pose.leftHandZ = slideGripZ + handPull * PISTOL_VIEWMODEL_SCALE;
    pose.leftArmRotX = 0.14;
    pose.leftArmRotZ = 0.18;
    return pose;
  }

  // --- Pha 7: Tay trái hạ xuống khỏi khung hình & cân súng ---
  const retT = smooth01(seg(p, 0.88, 1.0));
  pose.gunX = THREE.MathUtils.lerp(-0.04, 0, retT);
  pose.gunY = THREE.MathUtils.lerp(0.005, 0, retT);
  pose.gunZ = THREE.MathUtils.lerp(-0.02, 0, retT);
  pose.gunRotX = THREE.MathUtils.lerp(0.08, 0, retT);
  pose.gunRotY = THREE.MathUtils.lerp(-0.08, 0, retT);
  pose.gunRotZ = THREE.MathUtils.lerp(0.26, 0, retT);

  const startHandZ = slideGripZ + 0.125 * 0.75 * PISTOL_VIEWMODEL_SCALE;
  pose.leftHandX = THREE.MathUtils.lerp(slideGripX - 0.025, hiddenHandX, retT);
  pose.leftHandY = THREE.MathUtils.lerp(slideGripY + 0.015, hiddenHandY, retT);
  pose.leftHandZ = THREE.MathUtils.lerp(startHandZ, hiddenHandZ, retT);
  pose.leftArmRotX = THREE.MathUtils.lerp(0.14, 0, retT);
  pose.leftArmRotZ = THREE.MathUtils.lerp(0.18, 0.28, retT);
  return pose;
}

/**
 * Hiệu ứng nạp đạn Súng Lục R8 (eagle / Revolver):
 * 1. (0.00 -> 0.14) Kéo chốt sau mở khóa ổ đạn & bung ổ quay sang trái
 * 2. (0.14 -> 0.34) Ngửa mũi súng lên trời để 6 vỏ đạn cũ rớt hết ra ngoài
 * 3. (0.34 -> 0.62) Hạ mũi súng xuống, cầm vòng đạn mới (speedloader 6 viên) nạp vào ổ quay
 * 4. (0.62 -> 0.76) Chốt lại ổ đạn (đóng sập ổ quay vào khung súng)
 * 5. (0.76 -> 0.90) Kéo chốt / kéo búa đập lên đạn & xoay ổ 1 khấc
 * 6. (0.90 -> 1.00) Thu tay trái xuống & cân súng sẵn sàng
 */
function computeRevolverReloadPose(p: number): RifleReloadPose {
  const pose = createNeutralReloadPose();

  const hiddenHandX = -0.07;
  const hiddenHandY = -0.48;
  const hiddenHandZ = 0.24;

  // Vị trí chốt sau, ổ quay khi bung sang trái, và búa đập
  const latchGripX = -0.02;
  const latchGripY = 0.07;
  const latchGripZ = 0.24;

  const cylOpenGripX = -0.085;
  const cylOpenGripY = 0.04;
  const cylOpenGripZ = 0.18;

  const hammerGripX = 0.01;
  const hammerGripY = 0.115;
  const hammerGripZ = 0.315;

  // --- Bước 1: Kéo chốt sau & bung ổ đạn sang trái ---
  if (p < 0.14) {
    const t = smooth01(seg(p, 0, 0.14));
    const latchT = Math.sin(seg(p, 0.04, 0.12) * Math.PI);
    const openT = smooth01(seg(p, 0.07, 0.14));

    pose.gunX = -0.02 * t;
    pose.gunY = -0.01 * t;
    pose.gunRotX = 0.10 * t;
    pose.gunRotY = 0.08 * t;
    pose.gunRotZ = -0.18 * t;

    pose.latchPullZ = 0.028 * latchT;
    pose.cylinderSwingZ = 0.95 * openT;
    pose.shellsVisible = true;

    pose.leftHandX = THREE.MathUtils.lerp(hiddenHandX, latchGripX, t);
    pose.leftHandY = THREE.MathUtils.lerp(hiddenHandY, latchGripY, t);
    pose.leftHandZ = THREE.MathUtils.lerp(hiddenHandZ, latchGripZ, t) + 0.015 * latchT;
    pose.leftArmRotZ = THREE.MathUtils.lerp(0.28, 0.15, t);
    return pose;
  }

  // --- Bước 2: Ngửa mũi súng lên trời để rớt vỏ đạn ra ---
  if (p < 0.34) {
    const tiltUpT = smooth01(seg(p, 0.14, 0.22));
    const shake = Math.sin(seg(p, 0.21, 0.30) * Math.PI * 2) * 0.05;
    const ejectT = seg(p, 0.19, 0.34);

    pose.gunX = -0.02;
    pose.gunY = -0.01 + 0.055 * tiltUpT + shake * 0.2;
    pose.gunZ = 0.02 * tiltUpT;
    pose.gunRotX = THREE.MathUtils.lerp(0.10, 0.88, tiltUpT) + shake;
    pose.gunRotY = 0.08;
    pose.gunRotZ = THREE.MathUtils.lerp(-0.18, 0.12, tiltUpT);

    pose.cylinderSwingZ = 0.95;
    pose.shellsVisible = ejectT < 0.98;
    pose.shellsDropY = -1.25 * ejectT * ejectT;
    pose.shellsDropZ = 0.58 * ejectT;
    pose.shellsRotX = 0.85 * ejectT;

    // Tay trái vỗ nhẹ trục đẩy rồi hạ xuống lấy vòng đạn mới
    if (p < 0.24) {
      const pushT = Math.sin(seg(p, 0.16, 0.24) * Math.PI);
      pose.leftHandX = cylOpenGripX - 0.02 * pushT;
      pose.leftHandY = cylOpenGripY + 0.04 * pushT;
      pose.leftHandZ = cylOpenGripZ - 0.05 * pushT;
      pose.leftArmRotZ = 0.15;
    } else {
      const dipT = smooth01(seg(p, 0.24, 0.34));
      pose.leftHandX = THREE.MathUtils.lerp(cylOpenGripX, hiddenHandX, dipT);
      pose.leftHandY = THREE.MathUtils.lerp(cylOpenGripY, hiddenHandY, dipT);
      pose.leftHandZ = THREE.MathUtils.lerp(cylOpenGripZ, hiddenHandZ, dipT);
      pose.leftArmRotZ = THREE.MathUtils.lerp(0.15, 0.32, dipT);
    }
    return pose;
  }

  // Vỏ đạn cũ đã rơi hết
  pose.shellsVisible = false;
  pose.cylinderSwingZ = 0.95;

  // --- Bước 3: Hạ mũi súng, đưa vòng đạn mới (speedloader) vào ổ quay ---
  if (p < 0.62) {
    const tiltDownT = smooth01(seg(p, 0.34, 0.44));
    pose.gunX = -0.02;
    pose.gunY = THREE.MathUtils.lerp(0.045, -0.025, tiltDownT);
    pose.gunZ = THREE.MathUtils.lerp(0.02, 0, tiltDownT);
    pose.gunRotX = THREE.MathUtils.lerp(0.88, -0.26, tiltDownT);
    pose.gunRotY = THREE.MathUtils.lerp(0.08, -0.10, tiltDownT);
    pose.gunRotZ = THREE.MathUtils.lerp(0.12, -0.32, tiltDownT);

    pose.newMagVisible = p >= 0.38;
    if (p < 0.38) {
      pose.leftHandX = hiddenHandX;
      pose.leftHandY = hiddenHandY;
      pose.leftHandZ = hiddenHandZ;
      pose.leftArmRotZ = 0.32;
    } else if (p < 0.50) {
      // Đưa vòng đạn mới từ dưới lên thẳng sau ổ quay đang bung
      const bringT = easeOutCubic(seg(p, 0.38, 0.50));
      pose.newMagX = 0.048;
      pose.newMagY = THREE.MathUtils.lerp(-0.55, 0.056, bringT);
      pose.newMagZ = THREE.MathUtils.lerp(0.45, 0.14, bringT);
      pose.newMagRotZ = THREE.MathUtils.lerp(-0.35, 0, bringT);

      pose.leftHandX = THREE.MathUtils.lerp(hiddenHandX, cylOpenGripX, bringT);
      pose.leftHandY = THREE.MathUtils.lerp(hiddenHandY, cylOpenGripY, bringT);
      pose.leftHandZ = THREE.MathUtils.lerp(hiddenHandZ, cylOpenGripZ + 0.12, bringT);
      pose.leftArmRotZ = THREE.MathUtils.lerp(0.32, 0.14, bringT);
    } else if (p < 0.57) {
      // Đẩy vòng đạn mới lọt khít vào 6 lỗ ổ quay
      const pushT = easeOutCubic(seg(p, 0.50, 0.57));
      pose.newMagX = 0.048;
      pose.newMagY = 0.056;
      pose.newMagZ = THREE.MathUtils.lerp(0.14, 0.005, pushT);
      pose.gunZ += 0.015 * Math.sin(pushT * Math.PI);

      pose.leftHandX = cylOpenGripX;
      pose.leftHandY = cylOpenGripY;
      pose.leftHandZ = cylOpenGripZ + THREE.MathUtils.lerp(0.12, 0.04, pushT);
      pose.leftArmRotZ = 0.14;
    } else {
      // Vỏ speedloader rút ra, đạn nằm lại trong ổ
      const pullOutT = seg(p, 0.57, 0.62);
      pose.newMagX = 0.048;
      pose.newMagY = 0.056 - 0.25 * pullOutT;
      pose.newMagZ = 0.005 + 0.35 * pullOutT;
      pose.leftHandX = cylOpenGripX - 0.04 * pullOutT;
      pose.leftHandY = cylOpenGripY - 0.08 * pullOutT;
      pose.leftHandZ = cylOpenGripZ + 0.04 + 0.14 * pullOutT;
      pose.leftArmRotZ = 0.14;
    }
    return pose;
  }

  pose.newMagVisible = false;

  // --- Bước 4: Chốt lại ổ đạn (đóng sập vào khung súng) ---
  if (p < 0.76) {
    const closeT = easeInCubic(seg(p, 0.62, 0.72));
    const snap = Math.sin(seg(p, 0.70, 0.76) * Math.PI);

    pose.cylinderSwingZ = 0.95 * (1 - closeT);
    pose.gunX = THREE.MathUtils.lerp(-0.02, -0.01, closeT);
    pose.gunY = -0.025 + 0.015 * snap;
    pose.gunRotX = THREE.MathUtils.lerp(-0.26, 0.08, closeT) + 0.05 * snap;
    pose.gunRotY = THREE.MathUtils.lerp(-0.10, 0.05, closeT);
    pose.gunRotZ = THREE.MathUtils.lerp(-0.32, 0.12, closeT) + 0.08 * snap;

    pose.leftHandX = THREE.MathUtils.lerp(cylOpenGripX - 0.04, cylOpenGripX + 0.05, closeT);
    pose.leftHandY = THREE.MathUtils.lerp(cylOpenGripY - 0.08, cylOpenGripY + 0.02, closeT);
    pose.leftHandZ = THREE.MathUtils.lerp(cylOpenGripZ + 0.18, cylOpenGripZ + 0.08, closeT);
    pose.leftArmRotZ = THREE.MathUtils.lerp(0.14, 0.05, closeT);
    return pose;
  }

  // --- Bước 5: Kéo chốt (kéo búa đập lên đạn & xoay ổ 1 khấc) ---
  if (p < 0.90) {
    const reachT = smooth01(seg(p, 0.76, 0.81));
    const cockT = smooth01(seg(p, 0.80, 0.86));
    const relT = smooth01(seg(p, 0.86, 0.90));

    pose.gunX = -0.01;
    pose.gunY = -0.01;
    pose.gunRotX = 0.08 + 0.08 * cockT * (1 - relT * 0.4);
    pose.gunRotY = 0.05;
    pose.gunRotZ = 0.12;

    pose.hammerCockX = 0.62 * cockT * (1 - relT * 0.85);
    pose.cylinderSpinZ = (Math.PI / 3) * cockT;

    pose.leftHandX = THREE.MathUtils.lerp(cylOpenGripX + 0.05, hammerGripX, reachT);
    pose.leftHandY = THREE.MathUtils.lerp(cylOpenGripY + 0.02, hammerGripY, reachT) - 0.015 * cockT;
    pose.leftHandZ = THREE.MathUtils.lerp(cylOpenGripZ + 0.08, hammerGripZ, reachT) + 0.03 * cockT;
    pose.leftArmRotX = 0.12 * reachT;
    pose.leftArmRotZ = THREE.MathUtils.lerp(0.05, -0.10, reachT);
    return pose;
  }

  // --- Bước 6: Thu tay trái xuống khỏi khung hình & cân súng sẵn sàng ---
  const retT = smooth01(seg(p, 0.90, 1.0));
  pose.gunX = THREE.MathUtils.lerp(-0.01, 0, retT);
  pose.gunY = THREE.MathUtils.lerp(-0.01, 0, retT);
  pose.gunRotX = THREE.MathUtils.lerp(0.12, 0, retT);
  pose.gunRotY = THREE.MathUtils.lerp(0.05, 0, retT);
  pose.gunRotZ = THREE.MathUtils.lerp(0.12, 0, retT);

  pose.leftHandX = THREE.MathUtils.lerp(hammerGripX, hiddenHandX, retT);
  pose.leftHandY = THREE.MathUtils.lerp(hammerGripY - 0.015, hiddenHandY, retT);
  pose.leftHandZ = THREE.MathUtils.lerp(hammerGripZ + 0.03, hiddenHandZ, retT);
  pose.leftArmRotX = THREE.MathUtils.lerp(0.12, 0, retT);
  pose.leftArmRotZ = THREE.MathUtils.lerp(-0.10, 0.28, retT);
  return pose;
}

export class FPSViewmodel {
  public readonly group = new THREE.Group();
  private weaponMount = new THREE.Group();
  private weaponCache = new Map<WeaponId, WeaponBuild>();
  private weaponBuild: WeaponBuild;
  private weaponId: WeaponId;
  private rightArmGroup = new THREE.Group();
  private leftArmGroup = new THREE.Group();

  private walkTime = 0;
  private recoilOffset = 0;
  private meleeAnimType: 'none' | 'slash_l' | 'slash_r' | 'heavy_stab' = 'none';
  private meleeAnimTimer = 0;
  private meleeAnimDuration = 0.36;
  private meleeSlashComboSide = 0;
  private adsBlend = 0;
  private odinBraceBlend = 0;

  private hipPos = new THREE.Vector3(0.27, -0.24, -0.52);
  private adsPos = new THREE.Vector3(0.11, -0.175, -0.43);

  constructor(appearance: CharacterAppearance, initialWeapon: WeaponId = 'classic') {
    this.weaponId = initialWeapon;
    this.group.position.copy(this.hipPos);
    this.group.rotation.y = 0.05;

    this.weaponBuild = this.createWeaponMesh(initialWeapon);
    this.weaponCache.set(initialWeapon, this.weaponBuild);
    this.weaponMount.add(this.weaponBuild.group);
    this.group.add(this.weaponMount);

    this.rebuildArms(appearance);
    this.group.add(this.rightArmGroup, this.leftArmGroup);
    this.applyWeaponLayout();
  }

  private createWeaponMesh(weaponId: WeaponId): WeaponBuild {
    const build = buildWeaponPart(weaponId);
    const scale =
      weaponId === 'knife'
        ? 0.78
        : weaponId === 'classic' || weaponId === 'glock' || weaponId === 'eagle'
        ? 0.72
        : weaponId === 'odin'
        ? 0.56
        : weaponId === 'operator'
        ? 0.58
        : weaponId === 'scout'
        ? 0.60
        : 0.62;
    build.group.scale.setScalar(scale);
    build.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = false;
        obj.receiveShadow = false;
      }
    });
    return build;
  }

  private applyWeaponLayout(): void {
    const isKnife = this.weaponId === 'knife';
    const isPistol =
      this.weaponId === 'classic' || this.weaponId === 'glock' || this.weaponId === 'eagle';

    if (isKnife) {
      this.hipPos.set(0.26, -0.22, -0.44);
      this.adsPos.set(0.26, -0.22, -0.44);
      this.leftArmGroup.visible = false;
      this.weaponMount.rotation.set(0.25, 0.25, 0.28);
    } else if (isPistol) {
      this.hipPos.set(0.24, -0.22, -0.50);
      this.adsPos.set(0.06, -0.16, -0.45);
      this.leftArmGroup.visible = false;
      this.weaponMount.rotation.set(0, 0, 0);
    } else {
      this.hipPos.set(0.27, -0.24, -0.52);
      this.adsPos.set(0.11, -0.175, -0.43);
      this.leftArmGroup.visible = true;
      this.weaponMount.rotation.set(0, 0, 0);
    }
  }

  public setWeapon(weaponId: WeaponId): void {
    if (this.weaponId === weaponId) return;
    this.weaponId = weaponId;
    this.weaponBuild.group.visible = false;

    let cached = this.weaponCache.get(weaponId);
    if (!cached) {
      cached = this.createWeaponMesh(weaponId);
      this.weaponCache.set(weaponId, cached);
      this.weaponMount.add(cached.group);
    }
    cached.group.visible = true;
    this.weaponBuild = cached;
    this.recoilOffset = 0;
    this.meleeAnimType = 'none';
    this.meleeAnimTimer = 0;
    this.adsBlend = 0;
    this.odinBraceBlend = 0;
    this.applyWeaponLayout();
  }

  public rebuildArms(appearance: CharacterAppearance): void {
    while (this.rightArmGroup.children.length > 0) {
      this.rightArmGroup.remove(this.rightArmGroup.children[0]);
    }
    while (this.leftArmGroup.children.length > 0) {
      this.leftArmGroup.remove(this.leftArmGroup.children[0]);
    }
    disposeGroupResources(this.rightArmGroup);
    disposeGroupResources(this.leftArmGroup);

    const skinMat = createClothMaterial(appearance.skinColor, { roughness: 0.58, metalness: 0.02 });
    const useShirtSleeve = appearance.shirtStyle !== 'tank';
    const sleeveColor = useShirtSleeve ? appearance.shirtColor : appearance.skinColor;
    const sleeveMat = createClothMaterial(sleeveColor, { roughness: 0.68, metalness: 0.05 });

    const rightHand = makeBoxMesh(0.085, 0.095, 0.11, skinMat, false, false);
    rightHand.position.set(0.01, -0.08, 0.06);
    rightHand.rotation.x = -0.25;

    const rightForearm = makeBoxMesh(0.11, 0.11, 0.34, sleeveMat, false, false);
    rightForearm.position.set(0.08, -0.15, 0.25);
    rightForearm.rotation.set(0.28, -0.26, 0);
    this.rightArmGroup.add(rightHand, rightForearm);

    // Đặt tâm xoay của leftArmGroup ngay tại bàn tay trái (-0.02, -0.02, -0.27) để xoay cổ tay/cẳng tay chính xác khi nạp đạn
    const leftHand = makeBoxMesh(0.09, 0.09, 0.11, skinMat, false, false);
    leftHand.position.set(0, 0, 0);

    const leftForearm = makeBoxMesh(0.11, 0.11, 0.42, sleeveMat, false, false);
    leftForearm.position.set(-0.19, -0.10, 0.19);
    leftForearm.rotation.set(0.22, -0.68, 0.15);
    this.leftArmGroup.position.set(LEFT_HAND_REST_X, LEFT_HAND_REST_Y, LEFT_HAND_REST_Z);
    this.leftArmGroup.add(leftHand, leftForearm);
  }

  public triggerRecoil(recoilScale = 1.0): void {
    this.recoilOffset = Math.min(0.11, this.recoilOffset + 0.052 * recoilScale);
  }

  /** Chém liên tục (giữ chuột trái): luân phiên chém chéo phải->trái và trái->phải */
  public triggerMeleeSlash(): void {
    this.meleeSlashComboSide = (this.meleeSlashComboSide + 1) % 2;
    this.meleeAnimType = this.meleeSlashComboSide === 0 ? 'slash_l' : 'slash_r';
    this.meleeAnimDuration = 0.36;
    this.meleeAnimTimer = this.meleeAnimDuration;
  }

  /** Cú vung/đâm mạnh (chuột phải): lấy đà, đâm sâu vào tâm rồi có khoảng dừng lớn thu dao về */
  public triggerMeleeHeavyStab(): void {
    this.meleeAnimType = 'heavy_stab';
    this.meleeAnimDuration = 1.05;
    this.meleeAnimTimer = this.meleeAnimDuration;
  }

  public triggerMeleeSwing(): void {
    this.triggerMeleeSlash();
  }

  public getMuzzleWorldPosition(target: THREE.Vector3): THREE.Vector3 {
    this.group.updateMatrixWorld(true);
    return this.weaponBuild.muzzlePoint.getWorldPosition(target);
  }

  public update(
    dt: number,
    moveSpeedFactor: number,
    isAiming: boolean,
    isCrouching: boolean,
    reloadProgress = 0,
    isAirborne = false,
    boltCycleProgress = 0,
    isOdinBracing = false,
    equipProgress = 1
  ): void {
    this.recoilOffset = Math.max(0, this.recoilOffset - dt * 0.54);
    if (this.meleeAnimTimer > 0) {
      this.meleeAnimTimer = Math.max(0, this.meleeAnimTimer - dt);
      if (this.meleeAnimTimer <= 0) {
        this.meleeAnimType = 'none';
      }
    }

    const isEquipping = equipProgress >= 0 && equipProgress < 1;
    const isReloading = reloadProgress > 0 && reloadProgress < 1;
    const isBoltCycling = boltCycleProgress > 0 && boltCycleProgress < 1;
    const targetAds =
      isAiming && !isEquipping && !isReloading && !isBoltCycling && this.weaponId !== 'knife'
        ? 1
        : 0;
    this.adsBlend += (targetAds - this.adsBlend) * Math.min(16 * dt, 1);

    const targetBrace = isOdinBracing && !isReloading ? 1 : 0;
    this.odinBraceBlend += (targetBrace - this.odinBraceBlend) * Math.min(24 * dt, 1);

    if (moveSpeedFactor > 0.05) {
      this.walkTime += dt * (8.5 + moveSpeedFactor * 3.5);
    } else {
      this.walkTime += dt * 1.8;
    }

    const stabilityScale = (isAiming ? 0.35 : 1.0) * (isCrouching ? 0.72 : 1.0);
    const effectiveMove = isAirborne ? 0 : moveSpeedFactor;
    const bobAmp =
      (effectiveMove > 0.05 ? 0.013 * effectiveMove : 0.0022) * stabilityScale;
    const bobX = Math.cos(this.walkTime * 0.5) * bobAmp;
    const bobY = Math.abs(Math.sin(this.walkTime)) * bobAmp;

    const curX = THREE.MathUtils.lerp(this.hipPos.x, this.adsPos.x, this.adsBlend);
    const curY = THREE.MathUtils.lerp(this.hipPos.y, this.adsPos.y, this.adsBlend);
    const curZ = THREE.MathUtils.lerp(this.hipPos.z, this.adsPos.z, this.adsBlend);

    // Hoạt ảnh rút vũ khí & kéo cò / khóa nòng 0.4s khi đổi súng
    let equipDropY = 0;
    let equipKickZ = 0;
    let equipRotX = 0;
    let equipRotZ = 0;
    let equipRotY = 0;
    if (isEquipping) {
      const p = THREE.MathUtils.clamp(equipProgress, 0, 1);
      if (this.weaponId === 'knife') {
        // Xoay cổ tay rút dao lên gọn gàng
        const rise = 1 - Math.sin(Math.min(1, p / 0.65) * Math.PI * 0.5);
        equipDropY = -0.26 * rise;
        equipRotX = -0.75 * rise;
        equipRotZ = Math.sin(p * Math.PI) * 1.15;
        equipRotY = (1 - p) * 0.65;
      } else {
        // Nâng súng lên (0..0.5) rồi kéo quy-lát/kéo cò (0.5..1.0)
        if (p < 0.52) {
          const t = p / 0.52;
          const rem = 1 - Math.sin(t * Math.PI * 0.5);
          equipDropY = -0.25 * rem;
          equipRotX = -0.45 * rem;
          equipRotZ = 0.25 * rem;
        } else {
          const t = (p - 0.52) / 0.48;
          const cock = Math.sin(t * Math.PI);
          equipKickZ = 0.055 * cock;
          equipRotZ = 0.16 * cock;
          equipRotX = 0.1 * cock;
        }
      }
    }

    // Hoạt ảnh dùng dao mới: chém liên tục 2 chiều (slash_l / slash_r) & đâm mạnh thu dao chậm (heavy_stab)
    let swingX = 0;
    let swingY = 0;
    let swingZ = 0;
    let swingRotX = 0;
    let swingRotY = 0;
    let swingRotZ = 0;
    if (this.meleeAnimTimer > 0 && this.meleeAnimType !== 'none') {
      const p = 1 - this.meleeAnimTimer / this.meleeAnimDuration;
      if (this.meleeAnimType === 'slash_l' || this.meleeAnimType === 'slash_r') {
        const dir = this.meleeAnimType === 'slash_l' ? 1 : -1;
        if (p < 0.18) {
          // Lấy đà ngắn
          const t = p / 0.18;
          swingX = 0.09 * dir * t;
          swingY = 0.06 * t;
          swingZ = 0.06 * t;
          swingRotY = -0.35 * dir * t;
          swingRotZ = -0.38 * dir * t;
        } else if (p < 0.58) {
          // Chém vòng cung sắc qua tâm
          const t = (p - 0.18) / 0.4;
          const arc = Math.sin(t * Math.PI * 0.5);
          swingX = THREE.MathUtils.lerp(0.09 * dir, -0.34 * dir, arc);
          swingY = THREE.MathUtils.lerp(0.06, -0.1, arc);
          swingZ = -0.22 * Math.sin(t * Math.PI);
          swingRotX = -0.82 * Math.sin(t * Math.PI);
          swingRotY = THREE.MathUtils.lerp(-0.35 * dir, 1.15 * dir, arc);
          swingRotZ = THREE.MathUtils.lerp(-0.38 * dir, 0.85 * dir, arc);
        } else {
          // Thu tay về nhịp nhàng
          const t = (p - 0.58) / 0.42;
          const rem = 1 - t;
          swingX = -0.34 * dir * rem;
          swingY = -0.1 * rem;
          swingRotY = 1.15 * dir * rem;
          swingRotZ = 0.85 * dir * rem;
        }
      } else if (this.meleeAnimType === 'heavy_stab') {
        if (p < 0.16) {
          // Pha 1: Kéo tay lấy đà thật sâu + chĩa mũi dao thẳng về trước
          const t = p / 0.16;
          const ease = Math.sin(t * Math.PI * 0.5);
          swingX = 0.12 * ease;
          swingY = 0.11 * ease;
          swingZ = 0.14 * ease;
          swingRotX = 0.42 * ease;
          swingRotY = -0.28 * ease;
          swingRotZ = -0.55 * ease;
        } else if (p < 0.30) {
          // Pha 2: Vung đâm cực mạnh xuyên thẳng vào tâm ngắm
          const t = (p - 0.16) / 0.14;
          const thrust = Math.sin(t * Math.PI * 0.5);
          swingX = THREE.MathUtils.lerp(0.12, -0.24, thrust);
          swingY = THREE.MathUtils.lerp(0.11, -0.04, thrust);
          swingZ = THREE.MathUtils.lerp(0.14, -0.36, thrust);
          swingRotX = THREE.MathUtils.lerp(0.42, -1.05, thrust);
          swingRotY = THREE.MathUtils.lerp(-0.28, 0.55, thrust);
          swingRotZ = THREE.MathUtils.lerp(-0.55, 0.72, thrust);
        } else if (p < 0.52) {
          // Pha 3: Khoảng dừng nặng giữ mũi dao sau cú đâm mạnh
          const t = (p - 0.30) / 0.22;
          swingX = -0.24;
          swingY = -0.04 - 0.03 * t;
          swingZ = -0.36 + 0.04 * t;
          swingRotX = -1.05;
          swingRotY = 0.55;
          swingRotZ = 0.72;
        } else {
          // Pha 4: Thu dao chậm và nặng về vị trí thủ
          const t = (p - 0.52) / 0.48;
          const rem = 1 - t * t * (3 - 2 * t);
          swingX = -0.24 * rem;
          swingY = -0.07 * rem;
          swingZ = -0.32 * rem;
          swingRotX = -1.05 * rem;
          swingRotY = 0.55 * rem;
          swingRotZ = 0.72 * rem;
        }
      }
    }

    const isPistol =
      this.weaponId === 'classic' || this.weaponId === 'glock' || this.weaponId === 'eagle';
    this.leftArmGroup.visible =
      this.weaponId === 'knife' ? false : isPistol ? isReloading : true;

    // Hiệu ứng nạp đạn: M4A1, AK-47, M249 (odin), Súng ngắn (classic, glock) và Súng lục R8 (eagle)
    let reloadOffsetX = 0;
    let reloadDropY = 0;
    let reloadKickZ = 0;
    let reloadTiltX = 0;
    let reloadTiltY = 0;
    let reloadTiltZ = 0;
    let leftArmOffsetX = 0;
    let leftArmOffsetY = 0;
    let leftArmOffsetZ = 0;
    let leftArmRotX = 0;
    let leftArmRotY = 0;
    let leftArmRotZ = 0;

    const hasDetailedReload =
      this.weaponId === 'phantom' ||
      this.weaponId === 'vandal' ||
      this.weaponId === 'odin' ||
      this.weaponId === 'classic' ||
      this.weaponId === 'glock' ||
      this.weaponId === 'eagle';

    if (isReloading && hasDetailedReload) {
      const pose =
        this.weaponId === 'phantom'
          ? computeM4A1ReloadPose(reloadProgress)
          : this.weaponId === 'vandal'
          ? computeAK47ReloadPose(reloadProgress)
          : this.weaponId === 'odin'
          ? computeOdinReloadPose(reloadProgress)
          : this.weaponId === 'eagle'
          ? computeRevolverReloadPose(reloadProgress)
          : computePistolReloadPose(reloadProgress, this.weaponId === 'glock');
      reloadOffsetX = pose.gunX;
      reloadDropY = pose.gunY;
      reloadKickZ = pose.gunZ;
      reloadTiltX = pose.gunRotX;
      reloadTiltY = pose.gunRotY;
      reloadTiltZ = pose.gunRotZ;
      leftArmOffsetX = pose.leftHandX;
      leftArmOffsetY = pose.leftHandY;
      leftArmOffsetZ = pose.leftHandZ;
      leftArmRotX = pose.leftArmRotX;
      leftArmRotY = pose.leftArmRotY;
      leftArmRotZ = pose.leftArmRotZ;

      this.weaponBuild.magGroup.visible = pose.oldMagVisible;
      this.weaponBuild.magGroup.position.set(pose.oldMagX, pose.oldMagY, pose.oldMagZ);
      this.weaponBuild.magGroup.rotation.set(pose.oldMagRotX, 0, pose.oldMagRotZ);

      if (this.weaponBuild.spareMagGroup) {
        this.weaponBuild.spareMagGroup.visible = pose.newMagVisible;
        this.weaponBuild.spareMagGroup.position.set(pose.newMagX, pose.newMagY, pose.newMagZ);
        this.weaponBuild.spareMagGroup.rotation.set(pose.newMagRotX, 0, pose.newMagRotZ);
      }
      if (this.weaponBuild.actionGroup) {
        if (this.weaponId === 'eagle') {
          this.weaponBuild.actionGroup.rotation.z = pose.cylinderSpinZ ?? 0;
        } else {
          this.weaponBuild.actionGroup.position.set(0, 0, pose.boltPullZ);
        }
      }
      if (this.weaponBuild.cylinderPivot) {
        this.weaponBuild.cylinderPivot.rotation.z = pose.cylinderSwingZ ?? 0;
      }
      if (this.weaponBuild.latchGroup) {
        this.weaponBuild.latchGroup.position.set(0, 0, pose.latchPullZ ?? 0);
      }
      if (this.weaponBuild.hammerGroup) {
        this.weaponBuild.hammerGroup.rotation.x = pose.hammerCockX ?? 0;
      }
      if (this.weaponBuild.spentShellsGroup) {
        this.weaponBuild.spentShellsGroup.visible = Boolean(pose.shellsVisible);
        this.weaponBuild.spentShellsGroup.position.set(
          0,
          pose.shellsDropY ?? 0,
          pose.shellsDropZ ?? 0
        );
        this.weaponBuild.spentShellsGroup.rotation.x = pose.shellsRotX ?? 0;
      }
    } else {
      let magDropY = 0;
      let magTiltX = 0;
      if (isReloading) {
        if (reloadProgress < 0.28) {
          const t = reloadProgress / 0.28;
          const ease = Math.sin(t * Math.PI * 0.5);
          reloadTiltZ = 0.44 * ease;
          reloadTiltX = 0.22 * ease;
          reloadDropY = -0.05 * ease;
          magDropY = -0.62 * t;
          magTiltX = 0.35 * t;
          leftArmOffsetY = -0.18 * t;
          leftArmOffsetZ = 0.14 * t;
        } else if (reloadProgress < 0.66) {
          const t = (reloadProgress - 0.28) / 0.38;
          const insertEase = 1 - Math.sin(t * Math.PI * 0.5);
          reloadTiltZ = 0.44;
          reloadTiltX = 0.22;
          reloadDropY = -0.05;
          magDropY = -0.62 * insertEase;
          magTiltX = 0.35 * insertEase;
          leftArmOffsetY = -0.18 * insertEase;
          leftArmOffsetZ = 0.14 * insertEase;
        } else if (reloadProgress < 0.86) {
          const t = (reloadProgress - 0.66) / 0.20;
          const boltPulse = Math.sin(t * Math.PI);
          reloadTiltZ = 0.44 * (1 - t * 0.6) - 0.16 * boltPulse;
          reloadTiltX = 0.22 * (1 - t * 0.5) + 0.14 * boltPulse;
          reloadDropY = -0.05 * (1 - t);
          reloadKickZ = 0.055 * boltPulse;
          leftArmOffsetX = 0.10 * boltPulse;
          leftArmOffsetY = 0.04 * boltPulse;
          leftArmOffsetZ = 0.22 * boltPulse;
        } else {
          const t = (reloadProgress - 0.86) / 0.14;
          const rem = 1 - t;
          reloadTiltZ = 0.18 * rem;
          reloadTiltX = 0.11 * rem;
        }
      }

      this.weaponBuild.magGroup.visible = true;
      this.weaponBuild.magGroup.position.set(0, magDropY, 0);
      this.weaponBuild.magGroup.rotation.set(magTiltX, 0, 0);
      if (this.weaponBuild.spareMagGroup) {
        this.weaponBuild.spareMagGroup.visible = false;
        this.weaponBuild.spareMagGroup.position.set(0, 0, 0);
        this.weaponBuild.spareMagGroup.rotation.set(0, 0, 0);
      }
      if (this.weaponBuild.actionGroup && this.weaponId !== 'eagle') {
        this.weaponBuild.actionGroup.position.set(0, 0, 0);
      }
      if (this.weaponBuild.cylinderPivot) {
        this.weaponBuild.cylinderPivot.rotation.z = 0;
      }
      if (this.weaponBuild.latchGroup) {
        this.weaponBuild.latchGroup.position.set(0, 0, 0);
      }
      if (this.weaponBuild.hammerGroup) {
        this.weaponBuild.hammerGroup.rotation.x = 0;
      }
      if (this.weaponBuild.spentShellsGroup) {
        this.weaponBuild.spentShellsGroup.visible = false;
        this.weaponBuild.spentShellsGroup.position.set(0, 0, 0);
        this.weaponBuild.spentShellsGroup.rotation.x = 0;
      }
    }

    // Lên đạn khóa nòng (OP) hoặc kéo búa xoay ổ đạn (Lục quay 6 viên)
    let boltTiltZ = 0;
    let boltTiltX = 0;
    let boltKickZ = 0;
    if (isBoltCycling) {
      const boltArc = Math.sin(boltCycleProgress * Math.PI);
      if (this.weaponId === 'eagle') {
        boltTiltZ = -0.22 * boltArc;
        boltTiltX = 0.34 * boltArc;
        boltKickZ = 0.03 * boltArc;
        if (this.weaponBuild.actionGroup) {
          this.weaponBuild.actionGroup.rotation.z = boltCycleProgress * (Math.PI / 3);
        }
      } else {
        boltTiltZ = 0.35 * boltArc;
        boltTiltX = 0.22 * boltArc;
        boltKickZ = 0.06 * boltArc;
        if (this.weaponBuild.actionGroup) {
          this.weaponBuild.actionGroup.rotation.z = 0.75 * boltArc;
        }
      }
    } else if (this.weaponBuild.actionGroup && this.weaponId !== 'eagle') {
      this.weaponBuild.actionGroup.rotation.z = 0;
    }

    // Rung nhẹ nòng khi Odin đang giữ tay trái trên thành súng chuẩn bị / xả đạn
    const spinVibration =
      this.weaponId === 'odin' && this.odinBraceBlend > 0.25
        ? Math.sin(this.walkTime * 8) * 0.003 * this.odinBraceBlend
        : 0;

    // Khi bắn Odin: tay trái đưa lên đặt giữ trên thành súng; thả nút thì hạ về vị trí cũ
    const braceX = 0.03 * this.odinBraceBlend;
    const braceY = 0.095 * this.odinBraceBlend;
    const braceZ = 0.04 * this.odinBraceBlend;

    this.leftArmGroup.position.set(
      LEFT_HAND_REST_X + leftArmOffsetX + braceX,
      LEFT_HAND_REST_Y + leftArmOffsetY + braceY,
      LEFT_HAND_REST_Z + leftArmOffsetZ + braceZ
    );
    this.leftArmGroup.rotation.set(
      leftArmRotX - 0.16 * this.odinBraceBlend,
      leftArmRotY,
      leftArmRotZ - 0.22 * this.odinBraceBlend
    );

    this.group.position.set(
      curX + bobX + swingX + spinVibration + reloadOffsetX,
      curY - bobY + reloadDropY + equipDropY + swingY,
      curZ + this.recoilOffset + reloadKickZ + equipKickZ + swingZ + boltKickZ
    );
    this.group.rotation.y =
      THREE.MathUtils.lerp(0.05, 0.015, this.adsBlend) + swingRotY + equipRotY + reloadTiltY;
    this.group.rotation.x =
      this.recoilOffset * (isAiming ? 0.55 : 0.85) +
      reloadTiltX +
      equipRotX +
      swingRotX +
      boltTiltX;
    this.group.rotation.z = reloadTiltZ + equipRotZ + swingRotZ + boltTiltZ;
  }

  public dispose(): void {
    for (const build of this.weaponCache.values()) {
      build.dispose();
    }
    this.weaponCache.clear();
    disposeGroupResources(this.rightArmGroup);
    disposeGroupResources(this.leftArmGroup);
  }
}
