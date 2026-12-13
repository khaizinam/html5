import * as THREE from 'three';
import type { WeaponId } from '../../weapons/weaponConfigs';
import { createClothMaterial, disposeGroupResources, makeBoxMesh } from '../materials';
import type { CharacterAppearance } from '../types';
import { buildWeaponPart, type WeaponBuild } from './weapon';

export class FPSViewmodel {
  public readonly group = new THREE.Group();
  private weaponMount = new THREE.Group();
  private weaponBuild: WeaponBuild;
  private weaponId: WeaponId;
  private rightArmGroup = new THREE.Group();
  private leftArmGroup = new THREE.Group();

  private walkTime = 0;
  private recoilOffset = 0;
  private meleeSwingTimer = 0;
  private adsBlend = 0;
  private odinBraceBlend = 0;

  private hipPos = new THREE.Vector3(0.27, -0.24, -0.52);
  private adsPos = new THREE.Vector3(0.11, -0.175, -0.43);

  constructor(appearance: CharacterAppearance, initialWeapon: WeaponId = 'classic') {
    this.weaponId = initialWeapon;
    this.group.position.copy(this.hipPos);
    this.group.rotation.y = 0.05;

    this.weaponBuild = this.createWeaponMesh(initialWeapon);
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
    this.weaponMount.remove(this.weaponBuild.group);
    this.weaponBuild.dispose();

    this.weaponBuild = this.createWeaponMesh(weaponId);
    this.weaponMount.add(this.weaponBuild.group);
    this.recoilOffset = 0;
    this.meleeSwingTimer = 0;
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

    const leftHand = makeBoxMesh(0.09, 0.09, 0.11, skinMat, false, false);
    leftHand.position.set(-0.02, -0.02, -0.27);

    const leftForearm = makeBoxMesh(0.11, 0.11, 0.42, sleeveMat, false, false);
    leftForearm.position.set(-0.21, -0.12, -0.08);
    leftForearm.rotation.set(0.22, -0.68, 0.15);
    this.leftArmGroup.add(leftHand, leftForearm);
  }

  public triggerRecoil(recoilScale = 1.0): void {
    this.recoilOffset = Math.min(0.11, this.recoilOffset + 0.052 * recoilScale);
  }

  public triggerMeleeSwing(): void {
    this.meleeSwingTimer = 0.26;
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
    isOdinBracing = false
  ): void {
    this.recoilOffset = Math.max(0, this.recoilOffset - dt * 0.54);
    if (this.meleeSwingTimer > 0) {
      this.meleeSwingTimer = Math.max(0, this.meleeSwingTimer - dt);
    }

    const isReloading = reloadProgress > 0 && reloadProgress < 1;
    const isBoltCycling = boltCycleProgress > 0 && boltCycleProgress < 1;
    const targetAds =
      isAiming && !isReloading && !isBoltCycling && this.weaponId !== 'knife' ? 1 : 0;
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

    // Chém dao cận chiến
    let swingX = 0;
    let swingY = 0;
    let swingZ = 0;
    let swingRotX = 0;
    let swingRotY = 0;
    let swingRotZ = 0;
    if (this.meleeSwingTimer > 0) {
      const p = 1 - this.meleeSwingTimer / 0.26;
      const arc = Math.sin(p * Math.PI);
      swingX = -0.24 * arc;
      swingY = -0.08 * arc;
      swingZ = -0.18 * arc;
      swingRotX = -0.75 * arc;
      swingRotY = 0.95 * arc;
      swingRotZ = 0.65 * arc;
    }

    // Hiệu ứng nạp đạn 3 pha
    let reloadTiltZ = 0;
    let reloadTiltX = 0;
    let reloadDropY = 0;
    let reloadKickZ = 0;
    let magDropY = 0;
    let magTiltX = 0;
    let leftArmOffsetX = 0;
    let leftArmOffsetY = 0;
    let leftArmOffsetZ = 0;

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
    const braceY = 0.125 * this.odinBraceBlend;
    const braceZ = 0.04 * this.odinBraceBlend;

    this.weaponBuild.magGroup.position.y = magDropY;
    this.weaponBuild.magGroup.rotation.x = magTiltX;
    this.leftArmGroup.position.set(
      leftArmOffsetX + braceX,
      leftArmOffsetY + braceY,
      leftArmOffsetZ + braceZ
    );
    this.leftArmGroup.rotation.set(
      -0.16 * this.odinBraceBlend,
      0,
      -0.22 * this.odinBraceBlend
    );

    this.group.position.set(
      curX + bobX + swingX + spinVibration,
      curY - bobY + reloadDropY + swingY,
      curZ + this.recoilOffset + reloadKickZ + swingZ + boltKickZ
    );
    this.group.rotation.y = THREE.MathUtils.lerp(0.05, 0.015, this.adsBlend) + swingRotY;
    this.group.rotation.x =
      this.recoilOffset * (isAiming ? 0.55 : 0.85) + reloadTiltX + swingRotX + boltTiltX;
    this.group.rotation.z = reloadTiltZ + swingRotZ + boltTiltZ;
  }

  public dispose(): void {
    this.weaponBuild.dispose();
    disposeGroupResources(this.rightArmGroup);
    disposeGroupResources(this.leftArmGroup);
  }
}
