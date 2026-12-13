import * as THREE from 'three';
import { createClothMaterial, disposeGroupResources, makeBoxMesh } from '../character/materials';
import { buildAK47Part, type WeaponBuild } from '../character/parts/weapon';
import type { HitboxZone } from '../weapons/weaponConfigs';

export interface DummyHitResult {
  killed: boolean;
  hpRemaining: number;
  maxHp: number;
}

export interface BotPatrolConfig {
  x: number;
  y?: number;
  z: number;
  rotY?: number;
  strafeAmplitude?: number;
  strafeSpeed?: number;
  phaseOffset?: number;
}

/**
 * Bot tập bắn dạng khối vuông cầm AK-47, di chuyển qua lại trái/phải.
 * Có đủ 5 vùng hitbox chuẩn CS:GO:
 * - head (Đầu nhỏ 0.46 - x4.0)
 * - chest (Ngực - x1.0)
 * - stomach (Bụng - x1.25)
 * - arm (Tay - x1.0)
 * - leg (Chân - x0.75)
 */
export class DummyTarget {
  public readonly group = new THREE.Group();
  public readonly maxHp = 100;
  public hp = 100;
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

  private baseX: number;
  private baseY: number;
  private strafeAmplitude: number;
  private strafeSpeed: number;
  private patrolTime: number;

  constructor(config: BotPatrolConfig) {
    this.baseX = config.x;
    this.baseY = config.y ?? 0;
    this.strafeAmplitude = config.strafeAmplitude ?? 0;
    this.strafeSpeed = config.strafeSpeed ?? 1.4;
    this.patrolTime = config.phaseOffset ?? 0;

    this.group.position.set(config.x, this.baseY, config.z);
    this.group.rotation.y = config.rotY ?? 0;

    this.zoneMaterials = {
      head: createClothMaterial('#fde047', { roughness: 0.45 }),
      chest: createClothMaterial('#ef4444', { roughness: 0.55 }),
      stomach: createClothMaterial('#f97316', { roughness: 0.55 }),
      arm: createClothMaterial('#3b82f6', { roughness: 0.6 }),
      leg: createClothMaterial('#475569', { roughness: 0.65 })
    };

    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });

    // Chân trái & chân phải có pivot để chạy ngang qua lại
    this.leftLegPivot.position.set(-0.21, 1.12, 0);
    const legL = this.createZoneMesh(0.30, 1.12, 0.32, 'leg');
    legL.position.set(0, -0.56, 0);
    this.leftLegPivot.add(legL);

    this.rightLegPivot.position.set(0.21, 1.12, 0);
    const legR = this.createZoneMesh(0.30, 1.12, 0.32, 'leg');
    legR.position.set(0, -0.56, 0);
    this.rightLegPivot.add(legR);

    // Bụng (y: 1.12 -> 1.58) - hệ số 1.25x
    const stomach = this.createZoneMesh(0.78, 0.46, 0.44, 'stomach');
    stomach.position.set(0, 1.35, 0);

    // Ngực (y: 1.58 -> 2.22) - hệ số 1.0x
    const chest = this.createZoneMesh(0.84, 0.64, 0.48, 'chest');
    chest.position.set(0, 1.90, 0);

    // Tay phải & tay trái giương ra phía trước (+Z) cầm AK-47
    const armR = this.createZoneMesh(0.23, 0.23, 0.72, 'arm');
    armR.position.set(-0.46, 1.84, 0.30);

    const armL = this.createZoneMesh(0.23, 0.23, 0.74, 'arm');
    armL.position.set(0.30, 1.82, 0.36);
    armL.rotation.y = -0.52;

    // Súng AK-47 hướng nòng về +Z (phía người chơi)
    this.weaponBuild = buildAK47Part();
    this.weaponBuild.group.scale.setScalar(0.88);
    this.weaponBuild.group.rotation.y = Math.PI;
    this.weaponBuild.group.position.set(-0.24, 1.84, 0.44);

    // Đầu thu nhỏ (0.46 x 0.46 x 0.46, y: 2.24 -> 2.70)
    const head = this.createZoneMesh(0.46, 0.46, 0.46, 'head');
    head.position.set(0, 2.47, 0);

    // Mắt gắn tag hitbox = 'head' để bắn trúng mắt vẫn tính headshot, không rơi vào nhánh decal
    const eyeL = makeBoxMesh(0.07, 0.07, 0.03, eyeMat, false, false);
    eyeL.position.set(-0.10, 2.49, 0.24);
    eyeL.userData.hitboxZone = 'head';
    eyeL.userData.dummyTarget = this;

    const eyeR = makeBoxMesh(0.07, 0.07, 0.03, eyeMat, false, false);
    eyeR.position.set(0.10, 2.49, 0.24);
    eyeR.userData.hitboxZone = 'head';
    eyeR.userData.dummyTarget = this;

    this.group.add(
      this.leftLegPivot,
      this.rightLegPivot,
      stomach,
      chest,
      armR,
      armL,
      this.weaponBuild.group,
      head,
      eyeL,
      eyeR
    );
  }

  private createZoneMesh(w: number, h: number, d: number, zone: HitboxZone): THREE.Mesh {
    const mesh = makeBoxMesh(w, h, d, this.zoneMaterials[zone], true, false);
    mesh.userData.hitboxZone = zone;
    mesh.userData.dummyTarget = this;
    return mesh;
  }

  public applyDamage(zone: HitboxZone, damage: number): DummyHitResult {
    if (this.state !== 'ALIVE') {
      return { killed: false, hpRemaining: 0, maxHp: this.maxHp };
    }

    this.hp = Math.max(0, this.hp - damage);
    this.flashTimers[zone] = 0.14;

    if (this.hp <= 0) {
      this.state = 'DOWN';
      this.respawnTimer = 1.6;
      this.fallProgress = 0;
      return { killed: true, hpRemaining: 0, maxHp: this.maxHp };
    }

    return { killed: false, hpRemaining: this.hp, maxHp: this.maxHp };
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

    if (this.state === 'ALIVE') {
      if (this.strafeAmplitude > 0) {
        this.patrolTime += dt * this.strafeSpeed;
        const offsetX = Math.sin(this.patrolTime) * this.strafeAmplitude;
        const speedNorm = Math.abs(Math.cos(this.patrolTime));
        this.group.position.x = this.baseX + offsetX;

        // Hoạt ảnh bước chân ngang khi bot di chuyển qua lại trái/phải
        const legSwing = Math.sin(this.patrolTime * 5.2) * 0.28 * (0.35 + speedNorm * 0.65);
        this.leftLegPivot.rotation.z = legSwing;
        this.rightLegPivot.rotation.z = -legSwing;
        this.group.position.y = this.baseY + Math.abs(Math.cos(this.patrolTime * 5.2)) * 0.03;
      }
      return;
    }

    // Trạng thái ngã gục & hồi sinh
    this.fallProgress = Math.min(1, this.fallProgress + dt * 6.0);
    this.group.rotation.x = -(Math.PI / 2) * this.fallProgress;
    this.group.position.y = this.baseY + 0.22 * this.fallProgress;

    this.respawnTimer -= dt;
    if (this.respawnTimer <= 0) {
      this.state = 'ALIVE';
      this.hp = this.maxHp;
      this.group.rotation.x = 0;
      this.group.position.y = this.baseY;
    }
  }

  public dispose(): void {
    this.weaponBuild.dispose();
    disposeGroupResources(this.group);
  }
}
