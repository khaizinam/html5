import * as THREE from 'three';
import { createClothMaterial, disposeGroupResources, makeCylinderMesh } from './materials';
import { buildHairPart, type HairBuild } from './parts/hair';
import { buildHeadPart, type HeadBuild } from './parts/head';
import { buildPantsPart } from './parts/pants';
import { buildShirtPart } from './parts/shirt';
import { buildWeaponPart, type WeaponBuild } from './parts/weapon';
import type { WeaponId } from '../weapons/weaponConfigs';
import {
  DEFAULT_APPEARANCE,
  type CharacterAppearance,
  type PantsBuild,
  type ShirtBuild
} from './types';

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
  /** Tiến trình nạp đạn [0..1] */
  reloadProgress?: number;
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

  private skinMaterials: THREE.MeshStandardMaterial[] = [];
  private baseBodyGroup = new THREE.Group();

  private headBuild: HeadBuild;
  private hairBuild: HairBuild | null = null;
  private shirtBuild: ShirtBuild | null = null;
  private pantsBuild: PantsBuild | null = null;
  private weaponCache = new Map<WeaponId, WeaponBuild>();
  private weaponBuild: WeaponBuild | null = null;
  public readonly weaponMount = new THREE.Group();
  private weaponId: WeaponId;

  private appearance: CharacterAppearance;
  private walkCycle = 0;
  private idleTime = 0;
  private recoilOffset = 0;
  private equipWeapon: boolean;

  constructor(
    initialAppearance: CharacterAppearance = DEFAULT_APPEARANCE,
    options?: { equipWeapon?: boolean; weaponId?: WeaponId }
  ) {
    this.appearance = { ...initialAppearance };
    this.equipWeapon = options?.equipWeapon ?? true;
    this.weaponId = options?.weaponId ?? 'classic';

    // 1. Khung xương phân cấp (nâng chiều cao đứng ~2.7m và thu nhỏ đầu 0.68x)
    this.root.scale.setScalar(1.08);
    this.upperBody.position.set(0, 1.07, 0);
    this.root.add(this.upperBody);

    this.headPivot.position.set(0, 0.92, 0);
    this.headPivot.scale.setScalar(0.58);
    this.upperBody.add(this.headPivot);

    this.leftArmPivot.position.set(-0.52, 0.82, 0);
    this.rightArmPivot.position.set(0.52, 0.82, 0);
    this.leftArmPivot.rotation.order = 'YXZ';
    this.rightArmPivot.rotation.order = 'YXZ';
    this.upperBody.add(this.leftArmPivot, this.rightArmPivot);

    this.leftLegPivot.position.set(-0.20, 1.07, 0);
    this.rightLegPivot.position.set(0.20, 1.07, 0);
    this.leftLegPivot.scale.set(1, 1.24, 1);
    this.rightLegPivot.scale.set(1, 1.24, 1);
    this.root.add(this.leftLegPivot, this.rightLegPivot);

    // 2. Thân / tay / chân da cơ sở (nằm bên trong lớp quần áo)
    this.buildBaseSkinMeshes(this.appearance.skinColor);

    // 3. Đầu
    this.headBuild = buildHeadPart(this.appearance.skinColor);
    this.headPivot.add(this.headBuild.group);

    // 4. Lắp Tóc, Áo, Quần & Vũ khí
    this.applyAppearance(this.appearance);
    if (this.equipWeapon) {
      this.setWeapon(this.weaponId);
      this.rightArmPivot.add(this.weaponMount);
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
    this.weaponMount.rotation.x = -Math.PI / 2;
    this.weaponMount.position.set(-0.08, -0.58, -0.02);
  }

  private buildBaseSkinMeshes(skinColor: string): void {
    const skinMat = createClothMaterial(skinColor, { roughness: 0.58, metalness: 0.02 });
    this.skinMaterials.push(skinMat);

    // Thân, tay, chân dạng khối trụ tròn (dễ đọc silhouette và hitbox ổn định 360°)
    const baseTorso = makeCylinderMesh(0.36, 0.32, 0.86, skinMat, 16);
    baseTorso.scale.set(1.06, 1, 0.68);
    baseTorso.position.y = 0.45;
    this.upperBody.add(baseTorso);
    this.baseBodyGroup.add(baseTorso);

    const baseArmL = makeCylinderMesh(0.12, 0.105, 0.68, skinMat, 12);
    baseArmL.position.y = -0.35;
    this.leftArmPivot.add(baseArmL);

    const baseArmR = makeCylinderMesh(0.12, 0.105, 0.68, skinMat, 12);
    baseArmR.position.y = -0.35;
    this.rightArmPivot.add(baseArmR);

    const baseLegL = makeCylinderMesh(0.145, 0.13, 0.68, skinMat, 12);
    baseLegL.position.y = -0.36;
    this.leftLegPivot.add(baseLegL);

    const baseLegR = makeCylinderMesh(0.145, 0.13, 0.68, skinMat, 12);
    baseLegR.position.y = -0.36;
    this.rightLegPivot.add(baseLegR);
  }

  public applyAppearance(next: CharacterAppearance): void {
    const prev = this.appearance;
    this.appearance = { ...next };

    if (prev.skinColor !== next.skinColor) {
      this.skinMaterials.forEach((m) => m.color.set(next.skinColor));
      this.headBuild.updateSkinColor(next.skinColor);
    }

    if (!this.hairBuild || prev.hairStyle !== next.hairStyle || prev.hairColor !== next.hairColor) {
      this.swapHair(next.hairStyle, next.hairColor);
    }

    if (
      !this.shirtBuild ||
      prev.shirtStyle !== next.shirtStyle ||
      prev.shirtColor !== next.shirtColor ||
      prev.shirtAccentColor !== next.shirtAccentColor
    ) {
      this.swapShirt(next.shirtStyle, next.shirtColor, next.shirtAccentColor);
    }

    if (
      !this.pantsBuild ||
      prev.pantsStyle !== next.pantsStyle ||
      prev.pantsColor !== next.pantsColor ||
      prev.shoeColor !== next.shoeColor
    ) {
      this.swapPants(next.pantsStyle, next.pantsColor, next.shoeColor);
    }
  }

  public swapHair(style: CharacterAppearance['hairStyle'], color: string): void {
    if (this.hairBuild) {
      this.headPivot.remove(this.hairBuild.group);
      this.hairBuild.dispose();
    }
    this.hairBuild = buildHairPart(style, color);
    this.headPivot.add(this.hairBuild.group);
  }

  public swapShirt(
    style: CharacterAppearance['shirtStyle'],
    shirtColor: string,
    accentColor: string
  ): void {
    if (this.shirtBuild) {
      this.upperBody.remove(this.shirtBuild.torsoGroup);
      this.leftArmPivot.remove(this.shirtBuild.leftSleeveGroup);
      this.rightArmPivot.remove(this.shirtBuild.rightSleeveGroup);
      this.shirtBuild.dispose();
    }
    this.shirtBuild = buildShirtPart(style, shirtColor, accentColor);
    this.upperBody.add(this.shirtBuild.torsoGroup);
    this.leftArmPivot.add(this.shirtBuild.leftSleeveGroup);
    this.rightArmPivot.add(this.shirtBuild.rightSleeveGroup);
  }

  public swapPants(
    style: CharacterAppearance['pantsStyle'],
    pantsColor: string,
    shoeColor: string
  ): void {
    if (this.pantsBuild) {
      this.leftLegPivot.remove(this.pantsBuild.leftLegGroup);
      this.rightLegPivot.remove(this.pantsBuild.rightLegGroup);
      this.pantsBuild.dispose();
    }
    this.pantsBuild = buildPantsPart(style, pantsColor, shoeColor);
    this.leftLegPivot.add(this.pantsBuild.leftLegGroup);
    this.rightLegPivot.add(this.pantsBuild.rightLegGroup);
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
      reloadProgress = 0
    } = input;
    const damp = Math.min(14 * dt, 1);
    const hipStandY = 1.07;
    const hipCrouchY = 0.46;
    const targetHipY = isCrouching ? hipCrouchY : hipStandY;
    const targetLegScaleY = isCrouching ? 0.62 : 1.24;
    this.idleTime += dt;
    this.recoilOffset = Math.max(0, this.recoilOffset - dt * 0.95);

    const isMoving = moveSpeedFactor > 0.05;

    if (isAirborne) {
      this.leftLegPivot.rotation.x += (0.38 - this.leftLegPivot.rotation.x) * damp;
      this.rightLegPivot.rotation.x += (-0.28 - this.rightLegPivot.rotation.x) * damp;
      this.leftLegPivot.rotation.z += (0 - this.leftLegPivot.rotation.z) * damp;
      this.rightLegPivot.rotation.z += (0 - this.rightLegPivot.rotation.z) * damp;

      this.upperBody.position.y += (targetHipY - this.upperBody.position.y) * damp;
      this.upperBody.rotation.x += (-0.08 - this.upperBody.rotation.x) * damp;
      this.upperBody.rotation.z += (0 - this.upperBody.rotation.z) * damp;
    } else if (isMoving) {
      const dirSign = forwardInput < -0.15 ? -1 : 1;
      const cycleRate = 9.0 + moveSpeedFactor * 4.5;
      this.walkCycle += dt * cycleRate * dirSign;

      const forwardMag = Math.abs(forwardInput);
      const strafeMag = Math.abs(strafeInput);

      const strideAmp = (0.35 + 0.55 * Math.min(1, forwardMag + strafeMag * 0.4)) * moveSpeedFactor;
      const swing = Math.sin(this.walkCycle) * strideAmp;

      const crabPhase = Math.sin(this.walkCycle * 1.1);
      const crabSpread = strafeMag * 0.24 * moveSpeedFactor;

      const crouchLegBias = isCrouching ? 0.65 : 0;
      this.leftLegPivot.rotation.x += (swing + crouchLegBias - this.leftLegPivot.rotation.x) * damp;
      this.rightLegPivot.rotation.x += (-swing - crouchLegBias - this.rightLegPivot.rotation.x) * damp;

      const targetLegZL = -crabSpread * (0.6 + 0.5 * crabPhase);
      const targetLegZR = crabSpread * (0.6 - 0.5 * crabPhase);
      this.leftLegPivot.rotation.z += (targetLegZL - this.leftLegPivot.rotation.z) * damp;
      this.rightLegPivot.rotation.z += (targetLegZR - this.rightLegPivot.rotation.z) * damp;

      const targetBob = targetHipY + Math.abs(Math.cos(this.walkCycle)) * 0.05 * moveSpeedFactor;
      const targetPitch = -forwardInput * 0.08 * moveSpeedFactor + (isCrouching ? -0.22 : 0);
      const targetRoll = -strafeInput * 0.09 * moveSpeedFactor;

      this.upperBody.position.y += (targetBob - this.upperBody.position.y) * damp;
      this.upperBody.rotation.x += (targetPitch - this.upperBody.rotation.x) * damp;
      this.upperBody.rotation.z += (targetRoll - this.upperBody.rotation.z) * damp;
    } else {
      const breath = Math.sin(this.idleTime * 2.6);

      const crouchLegBias = isCrouching ? 0.72 : 0;
      this.leftLegPivot.rotation.x += (crouchLegBias - this.leftLegPivot.rotation.x) * damp;
      this.rightLegPivot.rotation.x += (-crouchLegBias - this.rightLegPivot.rotation.x) * damp;
      this.leftLegPivot.rotation.z += (0 - this.leftLegPivot.rotation.z) * damp;
      this.rightLegPivot.rotation.z += (0 - this.rightLegPivot.rotation.z) * damp;

      this.upperBody.position.y += (targetHipY + breath * 0.018 - this.upperBody.position.y) * damp;
      this.upperBody.rotation.x += ((isCrouching ? -0.22 : 0) - this.upperBody.rotation.x) * damp;
      this.upperBody.rotation.z += (0 - this.upperBody.rotation.z) * damp;
    }

    this.leftLegPivot.position.y += (targetHipY - this.leftLegPivot.position.y) * damp;
    this.rightLegPivot.position.y += (targetHipY - this.rightLegPivot.position.y) * damp;
    this.leftLegPivot.scale.y += (targetLegScaleY - this.leftLegPivot.scale.y) * damp;
    this.rightLegPivot.scale.y += (targetLegScaleY - this.rightLegPivot.scale.y) * damp;

    if (this.equipWeapon) {
      // Tư thế cầm AK-47 hai tay kiểu TPS shooter: nâng theo aimPitch + giật nhẹ khi bắn + nạp đạn
      const aimOffset = THREE.MathUtils.clamp(-aimPitch * 0.78, -0.55, 0.55);
      const walkBobArm = isMoving ? Math.sin(this.walkCycle * 2) * 0.025 * moveSpeedFactor : Math.sin(this.idleTime * 2.4) * 0.012;
      const recoilKick = this.recoilOffset * 1.1;
      const isReloading = reloadProgress > 0 && reloadProgress < 1;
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

      const targetRightX = Math.PI * 0.48 + aimOffset + walkBobArm + recoilKick + rightReloadX;
      const targetRightY = 0.24 + rightReloadY;
      const targetLeftX = Math.PI * 0.44 + aimOffset + walkBobArm + recoilKick * 0.8 + leftReloadX;
      const targetLeftY = -0.82 + leftReloadY;

      this.rightArmPivot.rotation.x += (targetRightX - this.rightArmPivot.rotation.x) * Math.min(20 * dt, 1);
      this.rightArmPivot.rotation.y += (targetRightY - this.rightArmPivot.rotation.y) * damp;
      this.rightArmPivot.rotation.z += (0.04 + rightReloadZ - this.rightArmPivot.rotation.z) * damp;

      this.leftArmPivot.rotation.x += (targetLeftX - this.leftArmPivot.rotation.x) * Math.min(20 * dt, 1);
      this.leftArmPivot.rotation.y += (targetLeftY - this.leftArmPivot.rotation.y) * damp;
      this.leftArmPivot.rotation.z += (-0.12 - this.leftArmPivot.rotation.z) * damp;

      this.weaponMount.position.y = -0.58 + this.recoilOffset * 0.45;
    } else {
      const breath = Math.sin(this.idleTime * 2.6);
      this.leftArmPivot.rotation.x += (breath * 0.04 - this.leftArmPivot.rotation.x) * damp;
      this.rightArmPivot.rotation.x += (-breath * 0.04 - this.rightArmPivot.rotation.x) * damp;
      this.leftArmPivot.rotation.z += (-0.08 - this.leftArmPivot.rotation.z) * damp;
      this.rightArmPivot.rotation.z += (0.08 - this.rightArmPivot.rotation.z) * damp;
    }

    // Đầu xoay theo hướng camera (nhìn lên/xuống & dẫn hướng nhẹ trước khi thân xoay kịp)
    const targetHeadPitch = THREE.MathUtils.clamp(-aimPitch * 0.6, -0.45, 0.45);
    const targetHeadYaw = THREE.MathUtils.clamp(headYawOffset, -0.65, 0.65);
    this.headPivot.rotation.x += (targetHeadPitch - this.headPivot.rotation.x) * Math.min(18 * dt, 1);
    this.headPivot.rotation.y += (targetHeadYaw - this.headPivot.rotation.y) * Math.min(18 * dt, 1);
  }

  public dispose(): void {
    this.headBuild.dispose();
    this.hairBuild?.dispose();
    this.shirtBuild?.dispose();
    this.pantsBuild?.dispose();
    for (const build of this.weaponCache.values()) {
      build.dispose();
    }
    this.weaponCache.clear();
    this.weaponBuild = null;
    disposeGroupResources(this.root);
    this.skinMaterials = [];
  }
}
