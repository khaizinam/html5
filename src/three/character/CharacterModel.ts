import * as THREE from 'three';
import { disposeGroupResources } from './materials';
import { buildWeaponPart, type WeaponBuild } from './parts/weapon';
import {
  buildTacticalSoldierParts,
  createSoldierMaterials,
  getWeaponGripPoints,
  solveTwoBoneArmIK,
  updateSoldierMaterialsSkin,
  type SoldierMaterials,
  type SoldierPaletteId,
  type SoldierVariantId
} from './TacticalSoldier';
import type { WeaponId } from '../weapons/weaponConfigs';
import { DEFAULT_APPEARANCE, type CharacterAppearance } from './types';

export interface CharacterAnimationInput {
  dt: number;
  /** -1 = trái (A), +1 = phải (D) */
  strafeInput: number;
  /** -1 = lùi (S), +1 = tiến (W) */
  forwardInput: number;
  /** Độ lớn vận tốc di chuyển [0..1] */
  moveSpeedFactor: number;
  /** Góc ngẩng/cúi của camera (rad) để đầu nhân vật nhìn theo */
  aimPitch: number;
  /** Góc lệch đầu theo camera so với thân (rad) */
  headYawOffset: number;
  /** Tư thế ngồi (Ctrl / C) */
  isCrouching?: boolean;
  /** Đang nhảy trên không (Space) */
  isAirborne?: boolean;
  /** Đang giữ Shift đi bộ nhẹ */
  isWalking?: boolean;
  /** Đang ngắm (ADS / Scope) */
  isAiming?: boolean;
  /** Tiến trình nạp đạn [0..1] */
  reloadProgress?: number;
}

type WeaponHoldClass = 'knife' | 'pistol' | 'smg' | 'rifle' | 'heavy' | 'sniper';

interface WeaponAnchorPose {
  /** Vị trí gốc weaponMount trong không gian upperBody (-Z là trước mặt, +X là phải, +Y là lên). */
  pos: [number, number, number];
  /** Góc xoay Euler YXZ (rad) của weaponMount trong upperBody. */
  rot: [number, number, number];
  torsoYaw: number;
}

function classifyWeapon(id: WeaponId): WeaponHoldClass {
  if (id === 'knife') return 'knife';
  if (id === 'classic' || id === 'glock' || id === 'eagle') return 'pistol';
  if (id === 'spectre') return 'smg';
  if (id === 'odin') return 'heavy';
  if (id === 'scout' || id === 'operator') return 'sniper';
  return 'rifle';
}

function getWeaponAnchorPose(
  weaponId: WeaponId,
  isAiming: boolean,
  isSprinting: boolean
): WeaponAnchorPose {
  const cls = classifyWeapon(weaponId);

  if (cls === 'knife') {
    return isSprinting
      ? { pos: [0.25, 0.56, -0.32], rot: [-0.2, 0.1, 0.25], torsoYaw: 0 }
      : { pos: [0.24, 0.58, -0.40], rot: [0.16, -0.18, 0.32], torsoYaw: -0.22 };
  }

  // Tư thế thực tế (bladed stance): xoay vai phải lùi (-torsoYaw), vai trái tiến tới để tay không cắt qua ngực,
  // đồng thời kê súng sang hõm vai phải, đẩy ra trước giáp và nghiêng nhẹ (rotZ < 0).
  if (cls === 'pistol') {
    if (isAiming) return { pos: [0.11, 0.72, -0.46], rot: [0.0, 0.26, -0.12], torsoYaw: -0.28 };
    if (isSprinting) return { pos: [0.14, 0.58, -0.39], rot: [-0.24, 0.36, -0.18], torsoYaw: -0.24 };
    return { pos: [0.12, 0.64, -0.43], rot: [-0.04, 0.30, -0.14], torsoYaw: -0.28 };
  }

  if (cls === 'smg') {
    if (isAiming) return { pos: [0.17, 0.71, -0.39], rot: [0.0, 0.42, -0.20], torsoYaw: -0.44 };
    if (isSprinting) return { pos: [0.15, 0.56, -0.37], rot: [-0.28, 0.68, -0.26], torsoYaw: -0.36 };
    return { pos: [0.17, 0.62, -0.39], rot: [-0.08, 0.52, -0.22], torsoYaw: -0.42 };
  }

  if (cls === 'heavy') {
    if (isAiming) return { pos: [0.19, 0.58, -0.39], rot: [0.0, 0.38, -0.14], torsoYaw: -0.40 };
    return { pos: [0.20, 0.48, -0.38], rot: [-0.04, 0.46, -0.16], torsoYaw: -0.38 };
  }

  if (cls === 'sniper') {
    if (isAiming) return { pos: [0.17, 0.73, -0.39], rot: [0.0, 0.44, -0.18], torsoYaw: -0.46 };
    if (isSprinting) return { pos: [0.14, 0.56, -0.37], rot: [-0.30, 0.72, -0.28], torsoYaw: -0.38 };
    return { pos: [0.17, 0.62, -0.39], rot: [-0.06, 0.54, -0.22], torsoYaw: -0.44 };
  }

  // rifle (phantom / vandal)
  if (isAiming) return { pos: [0.17, 0.72, -0.39], rot: [0.0, 0.44, -0.22], torsoYaw: -0.46 };
  if (isSprinting) return { pos: [0.14, 0.56, -0.37], rot: [-0.30, 0.70, -0.28], torsoYaw: -0.38 };
  return { pos: [0.17, 0.62, -0.39], rot: [-0.08, 0.54, -0.24], torsoYaw: -0.44 };
}

/**
 * Model nhân vật 3D dạng khối (Roblox/Minecraft) được lắp từ các module tách rời:
 * - head.ts (khối đầu & mặt)
 * - hair.ts (tóc / mũ)
 * - shirt.ts (áo & tay áo)
 * - pants.ts (quần & giày)
 *
 * Quy ước hướng local: -Z là mặt trước, +Z là sau lưng, -X trái, +X phải.
 */
export class CharacterModel {
  public readonly root = new THREE.Group();
  public readonly upperBody = new THREE.Group();
  public readonly headPivot = new THREE.Group();
  public readonly leftArmPivot = new THREE.Group();
  public readonly rightArmPivot = new THREE.Group();
  public readonly leftLegPivot = new THREE.Group();
  public readonly rightLegPivot = new THREE.Group();
  public readonly leftElbowPivot: THREE.Group;
  public readonly rightElbowPivot: THREE.Group;
  public readonly leftKneePivot: THREE.Group;
  public readonly rightKneePivot: THREE.Group;

  private soldierMats: SoldierMaterials;
  public detailMeshes: THREE.Object3D[] = [];
  private weaponCache = new Map<WeaponId, WeaponBuild>();
  private weaponBuild: WeaponBuild | null = null;
  public readonly weaponMount = new THREE.Group();
  private weaponId: WeaponId;

  private appearance: CharacterAppearance;
  private walkCycle = 0;
  private idleTime = 0;
  private recoilOffset = 0;
  private equipWeapon: boolean;
  private readonly ikRightTarget = new THREE.Vector3();
  private readonly ikLeftTarget = new THREE.Vector3();
  private readonly ikRightPole = new THREE.Vector3(1.0, -0.45, -0.05);
  private readonly ikLeftPoleRifle = new THREE.Vector3(-1.0, -0.55, -0.28);
  private readonly ikLeftPolePistol = new THREE.Vector3(-0.68, -0.82, -0.25);

  constructor(
    initialAppearance: CharacterAppearance = DEFAULT_APPEARANCE,
    options?: {
      equipWeapon?: boolean;
      weaponId?: WeaponId;
      palette?: SoldierPaletteId;
      variant?: SoldierVariantId;
    }
  ) {
    this.appearance = { ...initialAppearance };
    this.equipWeapon = options?.equipWeapon ?? true;
    this.weaponId = options?.weaponId ?? 'classic';
    const palette: SoldierPaletteId = options?.palette ?? 'neutral';
    const variant: SoldierVariantId = options?.variant ?? 'seal';

    // 1. Khung xương phân cấp (hướng mặt local -Z)
    this.root.scale.setScalar(1.06);
    this.upperBody.position.set(0, 1.06, 0);
    this.root.add(this.upperBody);

    this.headPivot.position.set(0, 1.08, 0);
    this.headPivot.scale.setScalar(0.5);
    this.upperBody.add(this.headPivot);

    this.leftArmPivot.position.set(-0.28, 0.84, 0);
    this.rightArmPivot.position.set(0.28, 0.84, 0);
    this.leftArmPivot.rotation.order = 'YXZ';
    this.rightArmPivot.rotation.order = 'YXZ';
    this.upperBody.add(this.leftArmPivot, this.rightArmPivot);

    this.leftLegPivot.position.set(-0.12, 1.06, 0);
    this.rightLegPivot.position.set(0.12, 1.06, 0);
    this.root.add(this.leftLegPivot, this.rightLegPivot);

    // 2. Lắp model lính đặc nhiệm Voxel SEAL (xoay Y 180° từ +Z sang -Z)
    this.soldierMats = createSoldierMaterials(palette, this.appearance.skinColor, variant);
    const parts = buildTacticalSoldierParts(this.soldierMats);
    this.detailMeshes = parts.detailMeshes;

    parts.headGroup.rotation.y = Math.PI;
    parts.torsoGroup.rotation.y = Math.PI;
    parts.leftArmGroup.rotation.y = Math.PI;
    parts.rightArmGroup.rotation.y = Math.PI;
    parts.leftLegGroup.rotation.y = Math.PI;
    parts.rightLegGroup.rotation.y = Math.PI;

    this.headPivot.add(parts.headGroup);
    this.upperBody.add(parts.torsoGroup);
    // Do xoay 180°, đảo left/rightArmGroup để phù hiệu vai luôn nằm mặt ngoài
    this.leftArmPivot.add(parts.rightArmGroup);
    this.rightArmPivot.add(parts.leftArmGroup);
    this.leftLegPivot.add(parts.rightLegGroup);
    this.rightLegPivot.add(parts.leftLegGroup);

    this.leftElbowPivot = parts.rightElbowPivot;
    this.rightElbowPivot = parts.leftElbowPivot;
    this.leftKneePivot = parts.rightKneePivot;
    this.rightKneePivot = parts.leftKneePivot;

    // 3. Gắn weaponMount trực tiếp lên upperBody (2 tay sẽ dùng IK 2 xương khóa chặt vào điểm báng & băng đạn/ốp lót)
    this.weaponMount.rotation.order = 'YXZ';
    if (this.equipWeapon) {
      this.setWeapon(this.weaponId);
      this.upperBody.add(this.weaponMount);
    }
  }

  public setWeapon(weaponId: WeaponId): void {
    this.weaponId = weaponId;
    if (!this.equipWeapon) return;
    if (this.weaponBuild) {
      this.weaponBuild.group.visible = false;
    }
    let cached = this.weaponCache.get(weaponId);
    if (!cached) {
      cached = buildWeaponPart(weaponId);
      this.weaponCache.set(weaponId, cached);
      this.weaponMount.add(cached.group);
    }
    cached.group.visible = true;
    this.weaponBuild = cached;
    const initPose = getWeaponAnchorPose(weaponId, false, false);
    this.weaponMount.position.set(initPose.pos[0], initPose.pos[1], initPose.pos[2]);
    this.weaponMount.rotation.set(initPose.rot[0], initPose.rot[1], initPose.rot[2]);
  }

  public applyAppearance(next: CharacterAppearance): void {
    const prev = this.appearance;
    this.appearance = { ...next };

    if (prev.skinColor !== next.skinColor) {
      updateSoldierMaterialsSkin(this.soldierMats, next.skinColor);
    }
  }

  public triggerRecoil(): void {
    this.recoilOffset = Math.min(0.16, this.recoilOffset + 0.09);
  }

  public getMuzzleWorldPosition(target: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    if (this.weaponBuild) {
      return this.weaponBuild.muzzlePoint.getWorldPosition(target);
    }
    return target.copy(this.root.position).add(new THREE.Vector3(0, 1.4, 0));
  }

  /**
   * Cập nhật hoạt ảnh theo kiểu TPS AAA:
   * - Đi tới: bước chân thuận
   * - Đi lùi: bước chân ngược (vẫn nhìn về phía trước, không quay lưng lại camera)
   * - Đi ngang con cua (A/D): chân dạng ngang, thân nghiêng nhẹ theo hướng strafe
   * - Hai tay giữ AK-47 giương về phía tâm ngắm và nâng/hạ theo góc camera
   */
  public updateAnimation(input: CharacterAnimationInput): void {
    const {
      dt,
      strafeInput,
      forwardInput,
      moveSpeedFactor,
      aimPitch,
      headYawOffset,
      isCrouching = false,
      isAirborne = false,
      isWalking = false,
      isAiming = false,
      reloadProgress = 0
    } = input;
    const damp = Math.min(14 * dt, 1);
    const hipStandY = 1.06;
    const hipCrouchY = 0.62;
    this.idleTime += dt;
    this.recoilOffset = Math.max(0, this.recoilOffset - dt * 0.95);

    const isMoving = moveSpeedFactor > 0.05;
    const isSprinting = isMoving && !isWalking && !isCrouching && !isAiming && moveSpeedFactor >= 0.62;
    const isReloading = reloadProgress > 0 && reloadProgress < 1;

    const anchorPose = this.equipWeapon
      ? getWeaponAnchorPose(this.weaponId, isAiming && !isReloading, isSprinting && !isReloading)
      : null;
    const baseTorsoYaw = anchorPose ? anchorPose.torsoYaw : 0;

    let targetHipY = isCrouching ? hipCrouchY : hipStandY;
    let targetTorsoX = isCrouching ? -0.24 : 0;
    let targetTorsoY = baseTorsoYaw;
    let targetTorsoZ = 0;

    let targetLLegX = 0;
    let targetRLegX = 0;
    let targetLLegZ = 0;
    let targetRLegZ = 0;
    let targetLKnee = 0;
    let targetRKnee = 0;

    if (isAirborne) {
      // Nhảy: co gối trước lên cao, duỗi/gập nhẹ chân sau tạo dáng năng động
      targetHipY = hipStandY - 0.04;
      targetLLegX = 0.58;
      targetRLegX = -0.34;
      targetLKnee = 0.92;
      targetRKnee = 1.05;
      targetTorsoX = -0.14;
      targetTorsoZ = 0;
    } else if (isMoving) {
      const dirSign = forwardInput < -0.15 ? -1 : 1;
      const cycleRate = isCrouching
        ? 6.4
        : isWalking
        ? 7.2
        : 8.2 + moveSpeedFactor * 5.0;
      this.walkCycle += dt * cycleRate * dirSign;

      const forwardMag = Math.abs(forwardInput);
      const strafeMag = Math.abs(strafeInput);
      const sinC = Math.sin(this.walkCycle);
      const cosC = Math.cos(this.walkCycle);

      const strideAmp = isCrouching
        ? 0.36
        : isWalking
        ? 0.44
        : (0.48 + 0.46 * Math.min(1, forwardMag + strafeMag * 0.35)) * moveSpeedFactor;

      const lSwing = sinC * strideAmp;
      const rSwing = -sinC * strideAmp;

      const crabSpread = strafeMag * (isCrouching ? 0.16 : 0.24) * moveSpeedFactor;
      targetLLegZ = -crabSpread * (0.55 + 0.45 * sinC);
      targetRLegZ = crabSpread * (0.55 - 0.45 * sinC);

      if (isCrouching) {
        // Đi ngồi: gập gối thật, không nén dẹt scale.y
        targetHipY = hipCrouchY + Math.abs(cosC) * 0.03;
        targetLLegX = 0.92 + lSwing;
        targetRLegX = 0.92 + rSwing;
        targetLKnee = THREE.MathUtils.clamp(1.38 - lSwing * 0.7 + Math.max(0, cosC) * 0.35, 0.9, 1.85);
        targetRKnee = THREE.MathUtils.clamp(1.38 - rSwing * 0.7 + Math.max(0, -cosC) * 0.35, 0.9, 1.85);
        targetTorsoX = -0.26 - forwardInput * 0.05;
        targetTorsoY = baseTorsoYaw - sinC * 0.08;
        targetTorsoZ = -strafeInput * 0.06 - sinC * 0.02;
      } else {
        // Đi bộ / Chạy: gập gối nâng gót mượt khi chân đưa về sau & kéo lên trước
        const kneeAmp = isWalking ? 0.72 : 1.18 * moveSpeedFactor;
        const baseKnee = isWalking ? 0.08 : 0.14;
        targetLLegX = lSwing;
        targetRLegX = rSwing;
        targetLKnee = THREE.MathUtils.clamp(
          baseKnee + Math.max(0, Math.sin(this.walkCycle - 0.85)) * kneeAmp,
          0.04,
          1.55
        );
        targetRKnee = THREE.MathUtils.clamp(
          baseKnee + Math.max(0, Math.sin(this.walkCycle + Math.PI - 0.85)) * kneeAmp,
          0.04,
          1.55
        );

        const bobAmp = isWalking ? 0.032 : 0.082 * moveSpeedFactor;
        const hipDrop = isSprinting ? 0.055 : 0.015;
        targetHipY = hipStandY - hipDrop + Math.abs(cosC) * bobAmp;
        targetTorsoX = -forwardInput * (isWalking ? 0.05 : 0.19) * moveSpeedFactor;
        targetTorsoY = baseTorsoYaw - sinC * (isWalking ? 0.07 : 0.16) * (isAiming ? 0.3 : 1);
        targetTorsoZ = -strafeInput * 0.09 * moveSpeedFactor - sinC * (isWalking ? 0.015 : 0.04);
      }
    } else {
      // Đứng yên / Ngồi yên: nhịp thở tự nhiên & dáng chân chữ V nhẹ
      const breath = Math.sin(this.idleTime * 2.5);
      if (isCrouching) {
        targetHipY = hipCrouchY + breath * 0.012;
        targetLLegX = 1.06;
        targetRLegX = 0.86;
        targetLKnee = 1.62;
        targetRKnee = 1.48;
        targetTorsoX = -0.24;
      } else {
        targetHipY = hipStandY - 0.015 + breath * 0.018;
        targetLLegX = 0.07;
        targetRLegX = -0.05;
        targetLKnee = 0.1;
        targetRKnee = 0.08;
        targetTorsoX = isAiming ? -0.06 : breath * 0.01;
        targetTorsoY = baseTorsoYaw + Math.sin(this.idleTime * 1.1) * (isAiming ? 0.005 : 0.025);
      }
    }

    this.leftLegPivot.rotation.x += (targetLLegX - this.leftLegPivot.rotation.x) * damp;
    this.rightLegPivot.rotation.x += (targetRLegX - this.rightLegPivot.rotation.x) * damp;
    this.leftLegPivot.rotation.z += (targetLLegZ - this.leftLegPivot.rotation.z) * damp;
    this.rightLegPivot.rotation.z += (targetRLegZ - this.rightLegPivot.rotation.z) * damp;
    this.leftKneePivot.rotation.x += (targetLKnee - this.leftKneePivot.rotation.x) * damp;
    this.rightKneePivot.rotation.x += (targetRKnee - this.rightKneePivot.rotation.x) * damp;

    this.upperBody.position.y += (targetHipY - this.upperBody.position.y) * damp;
    this.upperBody.rotation.x += (targetTorsoX - this.upperBody.rotation.x) * damp;
    this.upperBody.rotation.y += (targetTorsoY - this.upperBody.rotation.y) * damp;
    this.upperBody.rotation.z += (targetTorsoZ - this.upperBody.rotation.z) * damp;

    this.leftLegPivot.position.y += (targetHipY - this.leftLegPivot.position.y) * damp;
    this.rightLegPivot.position.y += (targetHipY - this.rightLegPivot.position.y) * damp;
    this.leftLegPivot.scale.y = 1;
    this.rightLegPivot.scale.y = 1;

    if (this.equipWeapon && anchorPose) {
      // Đặt súng trên upperBody theo tư thế (thường/nhắm/chạy/nạp đạn), sau đó dùng IK 2 xương khóa 2 tay vào đúng báng & băng đạn/ốp lót
      const aimOffset = THREE.MathUtils.clamp(-aimPitch * 0.72, -0.5, 0.5);
      const swayMult = isAiming ? 0.2 : 1.0;
      const walkBobY = isMoving
        ? Math.sin(this.walkCycle * 2) * (isSprinting ? 0.028 : 0.012) * moveSpeedFactor * swayMult
        : Math.sin(this.idleTime * 2.5) * 0.008 * swayMult;
      const sprintSwayX =
        isSprinting && this.weaponId !== 'knife' ? Math.sin(this.walkCycle) * 0.035 : 0;
      const knifePumpZ =
        isSprinting && this.weaponId === 'knife' ? -Math.sin(this.walkCycle) * 0.16 : 0;
      const knifePumpY =
        isSprinting && this.weaponId === 'knife' ? Math.sin(this.walkCycle) * 0.08 : 0;
      const recoilKick = this.recoilOffset;
      const isDetailedReload =
        this.weaponId === 'phantom' ||
        this.weaponId === 'vandal' ||
        this.weaponId === 'odin' ||
        this.weaponId === 'classic' ||
        this.weaponId === 'glock' ||
        this.weaponId === 'eagle';
      let rightReloadX = 0;
      let rightReloadY = 0;
      let rightReloadZ = 0;
      let leftReloadX = 0;
      let leftReloadY = 0;

      if (isReloading && isDetailedReload && this.weaponBuild) {
        const p = reloadProgress;
        if (this.weaponId === 'eagle') {
          // TPS Súng Lục R8: mở chốt & bung ổ -> ngửa mũi súng rớt vỏ đạn -> nạp vòng đạn mới -> chốt lại -> kéo búa
          if (p < 0.14) {
            const t = p / 0.14;
            rightReloadX = -0.15 * t;
            rightReloadZ = -0.18 * t;
            leftReloadX = -0.35 * t;
            leftReloadY = 0.35 * t;
            if (this.weaponBuild.cylinderPivot) this.weaponBuild.cylinderPivot.rotation.z = 0.95 * t;
            if (this.weaponBuild.spentShellsGroup) this.weaponBuild.spentShellsGroup.visible = true;
          } else if (p < 0.34) {
            const upT = Math.min(1, (p - 0.14) / 0.08);
            const dropT = THREE.MathUtils.clamp((p - 0.19) / 0.15, 0, 1);
            rightReloadX = 0.65 * upT;
            rightReloadZ = 0.15 * upT;
            leftReloadX = -0.35 * (1 - dropT);
            leftReloadY = 0.35 * (1 - dropT);
            if (this.weaponBuild.cylinderPivot) this.weaponBuild.cylinderPivot.rotation.z = 0.95;
            if (this.weaponBuild.spentShellsGroup) {
              this.weaponBuild.spentShellsGroup.visible = dropT < 0.95;
              this.weaponBuild.spentShellsGroup.position.set(0, -1.1 * dropT * dropT, 0.45 * dropT);
            }
          } else if (p < 0.62) {
            const inT = THREE.MathUtils.clamp((p - 0.38) / 0.19, 0, 1);
            rightReloadX = -0.25;
            rightReloadZ = -0.28;
            leftReloadX = -0.45 * (1 - inT) - 0.25 * inT;
            leftReloadY = 0.38;
            if (this.weaponBuild.cylinderPivot) this.weaponBuild.cylinderPivot.rotation.z = 0.95;
            if (this.weaponBuild.spentShellsGroup) this.weaponBuild.spentShellsGroup.visible = false;
            if (this.weaponBuild.spareMagGroup) {
              this.weaponBuild.spareMagGroup.visible = p >= 0.38 && p < 0.58;
              this.weaponBuild.spareMagGroup.position.set(0.048, 0.056, 0.14 * (1 - inT));
            }
          } else if (p < 0.76) {
            const closeT = THREE.MathUtils.clamp((p - 0.62) / 0.10, 0, 1);
            rightReloadX = -0.25 * (1 - closeT);
            rightReloadZ = -0.28 * (1 - closeT);
            leftReloadX = -0.25;
            leftReloadY = 0.38;
            if (this.weaponBuild.cylinderPivot) this.weaponBuild.cylinderPivot.rotation.z = 0.95 * (1 - closeT);
            if (this.weaponBuild.spareMagGroup) this.weaponBuild.spareMagGroup.visible = false;
          } else {
            const fadeOut = 1 - THREE.MathUtils.clamp((p - 0.90) / 0.10, 0, 1);
            const cockT = THREE.MathUtils.clamp((p - 0.78) / 0.08, 0, 1);
            rightReloadX = 0.12 * fadeOut;
            leftReloadX = -0.22 * fadeOut;
            leftReloadY = 0.42 * fadeOut;
            if (this.weaponBuild.cylinderPivot) this.weaponBuild.cylinderPivot.rotation.z = 0;
            if (this.weaponBuild.hammerGroup) this.weaponBuild.hammerGroup.rotation.x = 0.6 * cockT * fadeOut;
          }
        } else {
          const isAK = this.weaponId === 'vandal';
          if (p < 0.29) {
            // Pha 1: Rút băng cũ / hộp đạn cũ ra và thả rơi
            const t = Math.min(1, p / 0.22);
            rightReloadX = -0.22 * t;
            rightReloadY = 0.24 * t;
            rightReloadZ = 0.22 * t;
            leftReloadX = -0.45 * t;
            leftReloadY = 0.28 * t;
            this.weaponBuild.magGroup.visible = true;
            this.weaponBuild.magGroup.position.set(0, -0.52 * t, isAK ? -0.14 * t : 0);
            this.weaponBuild.magGroup.rotation.set(isAK ? 0.55 * t : 0.18 * t, 0, 0);
            if (this.weaponBuild.spareMagGroup) this.weaponBuild.spareMagGroup.visible = false;
            if (this.weaponBuild.actionGroup) this.weaponBuild.actionGroup.position.set(0, 0, 0);
          } else if (p < 0.62) {
            // Pha 2: Cầm băng mới / hộp đạn mới cắm vào
            const t = Math.min(1, (p - 0.30) / 0.24);
            const rem = 1 - Math.max(0, t);
            rightReloadX = -0.22;
            rightReloadY = 0.24;
            rightReloadZ = 0.22;
            leftReloadX = -0.62 * rem - 0.25 * (1 - rem);
            leftReloadY = 0.32;
            this.weaponBuild.magGroup.visible = false;
            if (this.weaponBuild.spareMagGroup) {
              this.weaponBuild.spareMagGroup.visible = p >= 0.30;
              this.weaponBuild.spareMagGroup.position.set(0, -0.55 * rem, isAK ? -0.14 * rem : 0);
              this.weaponBuild.spareMagGroup.rotation.set(isAK ? 0.55 * rem : 0.12 * rem, 0, 0);
            }
            if (this.weaponBuild.actionGroup) this.weaponBuild.actionGroup.position.set(0, 0, 0);
          } else {
            // Pha 3: Kéo khóa nòng / thanh trượt lên đạn
            const rackT = THREE.MathUtils.clamp((p - 0.72) / 0.12, 0, 1);
            const relT = THREE.MathUtils.clamp((p - 0.84) / 0.06, 0, 1);
            const boltPull = (p < 0.84 ? rackT : 1 - relT) * 0.16;
            const fadeOut = 1 - THREE.MathUtils.clamp((p - 0.89) / 0.11, 0, 1);
            rightReloadX = -0.16 * fadeOut;
            rightReloadY = 0.22 * fadeOut;
            rightReloadZ = (isAK || this.weaponId === 'odin' ? 0.38 : 0.18) * fadeOut;
            leftReloadX = (-0.18 + 0.22 * (boltPull / 0.16)) * fadeOut;
            leftReloadY = 0.44 * fadeOut;
            this.weaponBuild.magGroup.visible = false;
            if (this.weaponBuild.spareMagGroup) {
              this.weaponBuild.spareMagGroup.visible = true;
              this.weaponBuild.spareMagGroup.position.set(0, 0, 0);
              this.weaponBuild.spareMagGroup.rotation.set(0, 0, 0);
            }
            if (this.weaponBuild.actionGroup) {
              this.weaponBuild.actionGroup.position.set(0, 0, boltPull);
            }
          }
        }
      } else {
        const reloadWave = isReloading ? Math.sin(reloadProgress * Math.PI) : 0;
        rightReloadX = -reloadWave * 0.28;
        rightReloadY = reloadWave * 0.28;
        rightReloadZ = reloadWave * 0.2;
        leftReloadX = -reloadWave * 0.55;
        leftReloadY = reloadWave * 0.35;
        if (this.weaponBuild) {
          this.weaponBuild.magGroup.visible = true;
          this.weaponBuild.magGroup.position.set(0, -0.45 * reloadWave, 0);
          this.weaponBuild.magGroup.rotation.set(0, 0, 0);
          if (this.weaponBuild.spareMagGroup) {
            this.weaponBuild.spareMagGroup.visible = false;
            this.weaponBuild.spareMagGroup.position.set(0, 0, 0);
            this.weaponBuild.spareMagGroup.rotation.set(0, 0, 0);
          }
          if (this.weaponBuild.actionGroup && isDetailedReload && this.weaponId !== 'eagle') {
            this.weaponBuild.actionGroup.position.set(0, 0, 0);
          }
          if (this.weaponBuild.cylinderPivot) this.weaponBuild.cylinderPivot.rotation.z = 0;
          if (this.weaponBuild.hammerGroup) this.weaponBuild.hammerGroup.rotation.x = 0;
          if (this.weaponBuild.spentShellsGroup) this.weaponBuild.spentShellsGroup.visible = false;
        }
      }

      const wpnDamp = Math.min(18 * dt, 1);
      const targetPosX = anchorPose.pos[0] + sprintSwayX;
      const targetPosY =
        anchorPose.pos[1] + walkBobY + knifePumpY + recoilKick * 0.04 + rightReloadX * 0.06;
      const targetPosZ = anchorPose.pos[2] + knifePumpZ + recoilKick * 0.12;

      const targetRotX = anchorPose.rot[0] + aimOffset + recoilKick * 0.35 + rightReloadX * 0.65;
      const targetRotY = anchorPose.rot[1] + rightReloadY * 0.65;
      const targetRotZ = anchorPose.rot[2] + rightReloadZ * 0.85;

      this.weaponMount.position.x += (targetPosX - this.weaponMount.position.x) * wpnDamp;
      this.weaponMount.position.y += (targetPosY - this.weaponMount.position.y) * wpnDamp;
      this.weaponMount.position.z += (targetPosZ - this.weaponMount.position.z) * wpnDamp;
      this.weaponMount.rotation.x += (targetRotX - this.weaponMount.rotation.x) * wpnDamp;
      this.weaponMount.rotation.y += (targetRotY - this.weaponMount.rotation.y) * wpnDamp;
      this.weaponMount.rotation.z += (targetRotZ - this.weaponMount.rotation.z) * wpnDamp;
      this.weaponMount.updateMatrix();

      const grips = getWeaponGripPoints(this.weaponId);
      // Tay phải luôn khóa chặt vào tay cầm súng (pistol grip / cán dao)
      this.ikRightTarget.copy(grips.right).applyMatrix4(this.weaponMount.matrix);
      solveTwoBoneArmIK(
        this.rightArmPivot,
        this.rightElbowPivot,
        this.rightArmPivot.position,
        this.ikRightTarget,
        this.ikRightPole,
        true
      );

      if (grips.left) {
        // Tay trái khóa vào dưới đáy băng đạn (súng ngắn) hoặc ốp lót tay (súng dài)
        this.ikLeftTarget.copy(grips.left).applyMatrix4(this.weaponMount.matrix);
        if (isReloading) {
          this.ikLeftTarget.y += leftReloadX * 0.28;
          this.ikLeftTarget.x += leftReloadY * 0.12;
        }
        const isPistol = classifyWeapon(this.weaponId) === 'pistol';
        solveTwoBoneArmIK(
          this.leftArmPivot,
          this.leftElbowPivot,
          this.leftArmPivot.position,
          this.ikLeftTarget,
          isPistol ? this.ikLeftPolePistol : this.ikLeftPoleRifle,
          true
        );
      } else {
        // Cầm dao: tay trái đánh tự do giữ thăng bằng
        const swing = isMoving ? Math.sin(this.walkCycle) * (isWalking ? 0.3 : 0.72) * moveSpeedFactor : 0;
        this.leftArmPivot.rotation.set(0.38 - swing, 0.12, -0.18);
        this.leftElbowPivot.rotation.x = -(isSprinting ? 1.05 : 0.72);
      }
    } else {
      // Không cầm vũ khí: đánh tay tự nhiên theo nhịp đi/chạy hoặc thở nhẹ
      const breath = Math.sin(this.idleTime * 2.5);
      const swing = isMoving ? Math.sin(this.walkCycle) * (isWalking ? 0.36 : 0.78) * moveSpeedFactor : 0;
      const targetLArmX = isAirborne ? 0.55 : -swing + breath * 0.04;
      const targetRArmX = isAirborne ? -0.35 : swing - breath * 0.04;
      const targetLElbow = isAirborne
        ? -0.9
        : isMoving
        ? -(isWalking ? 0.35 : 0.95) - Math.max(0, -swing) * 0.35
        : -0.18;
      const targetRElbow = isAirborne
        ? -0.8
        : isMoving
        ? -(isWalking ? 0.35 : 0.95) - Math.max(0, swing) * 0.35
        : -0.18;

      this.leftArmPivot.rotation.x += (targetLArmX - this.leftArmPivot.rotation.x) * damp;
      this.rightArmPivot.rotation.x += (targetRArmX - this.rightArmPivot.rotation.x) * damp;
      this.leftArmPivot.rotation.y += (0 - this.leftArmPivot.rotation.y) * damp;
      this.rightArmPivot.rotation.y += (0 - this.rightArmPivot.rotation.y) * damp;
      this.leftArmPivot.rotation.z += (-0.08 - this.leftArmPivot.rotation.z) * damp;
      this.rightArmPivot.rotation.z += (0.08 - this.rightArmPivot.rotation.z) * damp;
      this.leftElbowPivot.rotation.x += (targetLElbow - this.leftElbowPivot.rotation.x) * damp;
      this.rightElbowPivot.rotation.x += (targetRElbow - this.rightElbowPivot.rotation.x) * damp;
    }

    // Đầu bù ngược torsoYaw để luôn nhìn thẳng mục tiêu khi thân xoay nghiêng kê súng, nghiêng nhẹ áp má khi nhắm
    const targetHeadPitch = THREE.MathUtils.clamp(-aimPitch * 0.6, -0.45, 0.45);
    const targetHeadYaw = THREE.MathUtils.clamp(headYawOffset - baseTorsoYaw, -0.85, 0.85);
    const targetHeadRoll = isAiming && this.equipWeapon && this.weaponId !== 'knife' ? -0.14 : 0;
    this.headPivot.rotation.x += (targetHeadPitch - this.headPivot.rotation.x) * Math.min(18 * dt, 1);
    this.headPivot.rotation.y += (targetHeadYaw - this.headPivot.rotation.y) * Math.min(18 * dt, 1);
    this.headPivot.rotation.z += (targetHeadRoll - this.headPivot.rotation.z) * Math.min(14 * dt, 1);
  }

  public dispose(): void {
    for (const build of this.weaponCache.values()) {
      build.dispose();
    }
    this.weaponCache.clear();
    this.weaponBuild = null;
    disposeGroupResources(this.root);
    this.detailMeshes = [];
  }
}
