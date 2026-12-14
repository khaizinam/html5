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
    this.weaponMount.remove(this.weaponBuild.group);
    this.weaponBuild.dispose();

    this.weaponBuild = this.createWeaponMesh(weaponId);
    this.weaponMount.add(this.weaponBuild.group);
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
      curY - bobY + reloadDropY + equipDropY + swingY,
      curZ + this.recoilOffset + reloadKickZ + equipKickZ + swingZ + boltKickZ
    );
    this.group.rotation.y = THREE.MathUtils.lerp(0.05, 0.015, this.adsBlend) + swingRotY + equipRotY;
    this.group.rotation.x =
      this.recoilOffset * (isAiming ? 0.55 : 0.85) +
      reloadTiltX +
      equipRotX +
      swingRotX +
      boltTiltX;
    this.group.rotation.z = reloadTiltZ + equipRotZ + swingRotZ + boltTiltZ;
  }

  public dispose(): void {
    this.weaponBuild.dispose();
    disposeGroupResources(this.rightArmGroup);
    disposeGroupResources(this.leftArmGroup);
  }
}
