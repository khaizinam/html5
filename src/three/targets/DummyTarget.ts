import * as THREE from 'three';
import {
  createClothMaterial,
  disposeGroupResources,
  makeCylinderMesh,
  makeSphereMesh
} from '../character/materials';
import {
  computeBackwardFallQuaternion,
  CORPSE_LIFETIME_SEC,
  createKnockbackInit,
  setGroupOpacity,
  stepCorpseKnockback,
  type KnockbackInit
} from '../character/CorpsePhysics';
import { buildWeaponPart, type WeaponBuild } from '../character/parts/weapon';
import type { HitboxZone, WeaponId } from '../weapons/weaponConfigs';

export interface DummyHitResult {
  killed: boolean;
  hpRemaining: number;
  maxHp: number;
  armorRemaining: number;
  maxArmor: number;
  hpDamage: number;
  armorDamage: number;
}

export interface BotPatrolConfig {
  x: number;
  y?: number;
  z: number;
  rotY?: number;
  strafeAmplitude?: number;
  strafeSpeed?: number;
  phaseOffset?: number;
  weaponId?: WeaponId;
}

/**
 * Bot tập bắn dạng khối vuông có sẵn Giáp Nặng (100 Máu + 50 Giáp) và cầm Phantom / Vandal (AK).
 * Tự động di chuyển qua lại trái/phải và hồi sinh đầy đủ giáp khi bị hạ.
 */
export class DummyTarget {
  public readonly group = new THREE.Group();
  public readonly weaponId: WeaponId;
  public readonly maxHp = 100;
  public readonly maxArmor = 50;
  public hp = 100;
  public armor = 50;
  public state: 'ALIVE' | 'DOWN' = 'ALIVE';

  private zoneMaterials: Record<HitboxZone, THREE.MeshStandardMaterial>;
  private weaponBuild: WeaponBuild;
  private leftLegPivot = new THREE.Group();
  private rightLegPivot = new THREE.Group();

  private flashTimers: Record<HitboxZone, number> = {
    head: 0,
    chest: 0,
    stomach: 0,
    arm: 0,
    leg: 0
  };
  private respawnTimer = 0;
  private fallProgress = 0;
  private hitTagTimer = 0;
  private deathTimer = 0;
  private deathYaw = 0;
  private deathKnockback: KnockbackInit | null = null;
  private baseRotY = 0;

  private baseX: number;
  private baseY: number;
  private strafeAmplitude: number;
  private strafeSpeed: number;
  private patrolOffset = 0;
  private patrolDir: 1 | -1 = 1;
  private patrolPauseTimer = 0;
  private walkCycle = 0;

  constructor(config: BotPatrolConfig) {
    this.baseX = config.x;
    this.baseY = config.y ?? 0;
    this.strafeAmplitude = config.strafeAmplitude ?? 0;
    this.strafeSpeed = config.strafeSpeed ?? 1.4;
    const initPhase = config.phaseOffset ?? 0;
    this.patrolOffset = Math.sin(initPhase) * this.strafeAmplitude;
    this.patrolDir = Math.cos(initPhase) >= 0 ? 1 : -1;
    this.weaponId = config.weaponId ?? 'vandal';

    this.group.position.set(config.x, this.baseY, config.z);
    this.baseRotY = config.rotY ?? 0;
    this.group.rotation.y = this.baseRotY;

    this.zoneMaterials = {
      head: createClothMaterial('#fde047', { roughness: 0.45 }),
      chest: createClothMaterial('#1d4ed8', { roughness: 0.42, metalness: 0.25 }),
      stomach: createClothMaterial('#ea580c', { roughness: 0.55 }),
      arm: createClothMaterial('#3b82f6', { roughness: 0.6 }),
      leg: createClothMaterial('#475569', { roughness: 0.65 })
    };

    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });

    this.leftLegPivot.position.set(-0.21, 1.12, 0);
    const legL = this.createZoneCylinder(0.165, 0.145, 1.12, 'leg', 12);
    legL.position.set(0, -0.56, 0);
    this.leftLegPivot.add(legL);

    this.rightLegPivot.position.set(0.21, 1.12, 0);
    const legR = this.createZoneCylinder(0.165, 0.145, 1.12, 'leg', 12);
    legR.position.set(0, -0.56, 0);
    this.rightLegPivot.add(legR);

    const stomach = this.createZoneCylinder(0.34, 0.31, 0.46, 'stomach', 16);
    stomach.scale.set(1.15, 1, 0.8);
    stomach.position.set(0, 1.35, 0);

    // Áo giáp nặng bọc ngực dạng khối trụ
    const chest = this.createZoneCylinder(0.36, 0.34, 0.64, 'chest', 16);
    chest.scale.set(1.18, 1, 0.8);
    chest.position.set(0, 1.90, 0);

    const armorPlate = this.createZoneCylinder(0.38, 0.36, 0.44, 'chest', 16);
    armorPlate.scale.set(1.16, 1, 0.84);
    armorPlate.position.set(0, 1.92, 0);

    const armR = this.createZoneCylinder(0.125, 0.115, 0.72, 'arm', 12);
    armR.geometry.rotateX(Math.PI / 2);
    armR.position.set(-0.46, 1.84, 0.30);

    const armL = this.createZoneCylinder(0.125, 0.115, 0.74, 'arm', 12);
    armL.geometry.rotateX(Math.PI / 2);
    armL.position.set(0.30, 1.82, 0.36);
    armL.rotation.y = -0.52;

    // Bot cầm Phantom hoặc Vandal (AK) hướng về phía người chơi (+Z)
    this.weaponBuild = buildWeaponPart(config.weaponId ?? 'phantom');
    this.weaponBuild.group.scale.setScalar(0.88);
    this.weaponBuild.group.rotation.y = Math.PI;
    this.weaponBuild.group.position.set(-0.24, 1.84, 0.44);

    // Đầu hình cầu (bán kính 0.24 -> hitbox tròn đều từ mọi góc bắn)
    const head = this.createZoneSphere(0.24, 'head', 16, 12);
    head.position.set(0, 2.45, 0);

    const eyeL = makeSphereMesh(0.036, eyeMat, 8, 6, false, false);
    eyeL.position.set(-0.085, 2.47, 0.22);
    eyeL.userData.hitboxZone = 'head';
    eyeL.userData.dummyTarget = this;

    const eyeR = makeSphereMesh(0.036, eyeMat, 8, 6, false, false);
    eyeR.position.set(0.085, 2.47, 0.22);
    eyeR.userData.hitboxZone = 'head';
    eyeR.userData.dummyTarget = this;

    this.group.add(
      this.leftLegPivot,
      this.rightLegPivot,
      stomach,
      chest,
      armorPlate,
      armR,
      armL,
      this.weaponBuild.group,
      head,
      eyeL,
      eyeR
    );
  }

  private createZoneSphere(
    radius: number,
    zone: HitboxZone,
    widthSegments = 16,
    heightSegments = 12
  ): THREE.Mesh {
    const mesh = makeSphereMesh(radius, this.zoneMaterials[zone], widthSegments, heightSegments, true, false);
    mesh.userData.hitboxZone = zone;
    mesh.userData.dummyTarget = this;
    return mesh;
  }

  private createZoneCylinder(
    radiusTop: number,
    radiusBottom: number,
    height: number,
    zone: HitboxZone,
    radialSegments = 14
  ): THREE.Mesh {
    const mesh = makeCylinderMesh(
      radiusTop,
      radiusBottom,
      height,
      this.zoneMaterials[zone],
      radialSegments,
      true,
      false
    );
    mesh.userData.hitboxZone = zone;
    mesh.userData.dummyTarget = this;
    return mesh;
  }

  /**
   * Hấp thụ sát thương kiểu Valorant: Giáp hấp thụ 66% sát thương cho tới khi vỡ giáp.
   */
  public applyDamage(
    zone: HitboxZone,
    rawDamage: number,
    useArmor = true,
    hitDir?: { x: number; z: number }
  ): DummyHitResult {
    if (this.state !== 'ALIVE') {
      return {
        killed: false,
        hpRemaining: 0,
        maxHp: this.maxHp,
        armorRemaining: 0,
        maxArmor: this.maxArmor,
        hpDamage: 0,
        armorDamage: 0
      };
    }

    let armorDamage = 0;
    let hpDamage = rawDamage;

    if (useArmor && this.armor > 0) {
      const desiredAbsorb = Math.round(rawDamage * 0.66);
      armorDamage = Math.min(this.armor, desiredAbsorb);
      this.armor -= armorDamage;
      hpDamage = Math.max(1, rawDamage - armorDamage);
    }

    this.hp = Math.max(0, this.hp - hpDamage);
    this.flashTimers[zone] = 0.14;
    this.hitTagTimer = 0.26;

    if (this.hp <= 0) {
      this.state = 'DOWN';
      this.respawnTimer = 2.6;
      this.fallProgress = 0;
      this.deathTimer = 0;
      this.deathYaw = this.group.rotation.y;
      this.deathKnockback = createKnockbackInit(hitDir?.x, hitDir?.z, this.deathYaw, zone === 'head');
      this.weaponBuild.group.visible = false;
      return {
        killed: true,
        hpRemaining: 0,
        maxHp: this.maxHp,
        armorRemaining: this.armor,
        maxArmor: this.maxArmor,
        hpDamage,
        armorDamage
      };
    }

    return {
      killed: false,
      hpRemaining: this.hp,
      maxHp: this.maxHp,
      armorRemaining: this.armor,
      maxArmor: this.maxArmor,
      hpDamage,
      armorDamage
    };
  }

  public update(dt: number): void {
    (Object.keys(this.flashTimers) as HitboxZone[]).forEach((zone) => {
      if (this.flashTimers[zone] > 0) {
        this.flashTimers[zone] = Math.max(0, this.flashTimers[zone] - dt);
        this.zoneMaterials[zone].emissive.setHex(
          this.flashTimers[zone] > 0 ? 0xffffff : 0x000000
        );
      }
    });

    if (this.hitTagTimer > 0) {
      this.hitTagTimer = Math.max(0, this.hitTagTimer - dt);
    }

    if (this.state === 'ALIVE') {
      if (this.strafeAmplitude > 0) {
        if (this.patrolPauseTimer > 0) {
          // Dừng lại một nhịp ở đầu mút trước khi quay ngược lại để dễ tập bắn
          this.patrolPauseTimer = Math.max(0, this.patrolPauseTimer - dt);
          this.leftLegPivot.rotation.z *= 0.8;
          this.rightLegPivot.rotation.z *= 0.8;
          this.group.position.y = this.baseY;
        } else {
          const tagSpeedFactor = this.hitTagTimer > 0 ? 0.35 : 1.0;
          const moveSpeed = Math.max(1.6, this.strafeAmplitude * this.strafeSpeed * 0.72);
          this.patrolOffset += this.patrolDir * moveSpeed * tagSpeedFactor * dt;

          if (this.patrolOffset >= this.strafeAmplitude) {
            this.patrolOffset = this.strafeAmplitude;
            this.patrolDir = -1;
            this.patrolPauseTimer = 0.85 + Math.random() * 0.35;
          } else if (this.patrolOffset <= -this.strafeAmplitude) {
            this.patrolOffset = -this.strafeAmplitude;
            this.patrolDir = 1;
            this.patrolPauseTimer = 0.85 + Math.random() * 0.35;
          }

          this.group.position.x = this.baseX + this.patrolOffset;
          this.walkCycle += dt * 7.5 * tagSpeedFactor;
          const legSwing = Math.sin(this.walkCycle) * 0.26;
          this.leftLegPivot.rotation.z = legSwing;
          this.rightLegPivot.rotation.z = -legSwing;
          this.group.position.y = this.baseY + Math.abs(Math.cos(this.walkCycle)) * 0.025;
        }
      }
      return;
    }

    this.deathTimer += dt;
    this.fallProgress = Math.min(1, this.fallProgress + dt * 6.5);
    if (this.deathKnockback) {
      stepCorpseKnockback(this.group.position, this.deathKnockback, dt, [], this.baseY + 0.22);
      computeBackwardFallQuaternion(
        this.deathYaw,
        this.deathKnockback.dirX,
        this.deathKnockback.dirZ,
        this.fallProgress,
        this.group.quaternion
      );
    } else {
      this.group.rotation.x = -(Math.PI / 2) * this.fallProgress;
      this.group.position.y = this.baseY + 0.22 * this.fallProgress;
    }
    this.respawnTimer -= dt;

    // Sau 2 giây kể từ lúc gục (respawnTimer <= 0.6), ẩn xác rồi hồi sinh lại
    if (this.respawnTimer <= 0.6 && this.respawnTimer > 0) {
      this.group.visible = false;
    } else if (this.deathTimer >= 0.85) {
      const fadeT = THREE.MathUtils.clamp(
        (this.deathTimer - 0.85) / (CORPSE_LIFETIME_SEC - 0.85),
        0,
        1
      );
      setGroupOpacity(this.group, 1 - fadeT);
    }

    if (this.respawnTimer <= 0) {
      this.state = 'ALIVE';
      this.hp = this.maxHp;
      this.armor = this.maxArmor;
      this.deathKnockback = null;
      this.group.visible = true;
      this.weaponBuild.group.visible = true;
      setGroupOpacity(this.group, 1);
      this.group.quaternion.identity();
      this.group.rotation.set(0, this.baseRotY, 0);
      this.group.position.set(this.baseX + this.patrolOffset, this.baseY, this.group.position.z);
    }
  }

  public dispose(): void {
    this.weaponBuild.dispose();
    disposeGroupResources(this.group);
  }
}
