import * as THREE from 'three';
import { createClothMaterial, disposeGroupResources, makeBoxMesh } from '../character/materials';
import { buildWeaponPart, type WeaponBuild } from '../character/parts/weapon';
import type { BoxCollider, LaneId } from '../maps/FrozenMap';
import {
  hasLineOfSight3D,
  resolveCircleColliders,
  type MapBounds,
  type NavGrid
} from '../maps/NavGrid';
import {
  calculateValorantDamage,
  WEAPON_CONFIGS,
  type HitboxZone,
  type WeaponId
} from '../weapons/weaponConfigs';

export type BotTeam = 'ally' | 'enemy';

export interface CombatActorView {
  id: string;
  team: BotTeam;
  position: THREE.Vector3;
  eyeHeight: number;
  alive: boolean;
}

export interface BotShotEvent {
  start: THREE.Vector3;
  end: THREE.Vector3;
  hitTargetId?: string;
  hitZone?: HitboxZone;
  rawDamage: number;
  weaponId: WeaponId;
}

export interface BotHitResult {
  killed: boolean;
  hpRemaining: number;
  maxHp: number;
  armorRemaining: number;
  maxArmor: number;
  hpDamage: number;
  armorDamage: number;
}

/**
 * Bot chiến đấu 10v10 cho map Frozen (9 Đồng đội Phe Ta + 10 Địch Phe Đỏ).
 * Sử dụng A* NavGrid + tránh tường + chủ động truy tìm địch và đấu súng chiến thuật.
 */
export class CombatBot {
  public readonly id: string;
  public readonly name: string;
  public readonly team: BotTeam;
  public readonly group = new THREE.Group();
  public weaponId: WeaponId;
  public creds = 800;
  public primaryWeapon: WeaponId | null = null;
  public sidearmWeapon: WeaponId = 'classic';

  public readonly maxHp = 100;
  public maxArmor = 0;
  public hp = 100;
  public armor = 0;
  public state: 'ALIVE' | 'DEAD' = 'ALIVE';

  private zoneMaterials: Record<HitboxZone, THREE.MeshStandardMaterial>;
  private weaponBuild: WeaponBuild;
  private upperBodyGroup = new THREE.Group();
  private leftLegPivot = new THREE.Group();
  private rightLegPivot = new THREE.Group();

  private flashTimers: Record<HitboxZone, number> = {
    head: 0,
    chest: 0,
    stomach: 0,
    arm: 0,
    leg: 0
  };
  private fallProgress = 0;

  // AI navigation & pathfinding state
  public assignedLane: LaneId;
  private readonly staggerIndex: number;
  private laneWaypoints: Record<LaneId, { ally: THREE.Vector3[]; enemy: THREE.Vector3[] }>;
  private waypointIndex = 0;
  private waypoint: THREE.Vector3;
  private navPath: THREE.Vector3[] = [];
  private navPathIndex = 0;
  private repathTimer = 0;
  private combatElapsedSec = 0;
  private hasReachedMidline = false;
  private huntTargetId: string | null = null;

  // Anti-stuck tracking
  private stuckCheckTimer = 0.45;
  private lastProgressPos = new THREE.Vector3();
  private stuckCount = 0;
  private unstuckImpulseTimer = 0;
  private unstuckDirX = 0;
  private unstuckDirZ = 0;

  // Vision & combat state
  private walkCycle = Math.random() * Math.PI * 2;
  private strafeDir = Math.random() > 0.5 ? 1 : -1;
  private fireCooldown = 0.35 + Math.random() * 0.45;
  private visionCooldown: number;
  private cachedTarget: CombatActorView | null = null;
  private hasLineOfSight = false;
  private lastThreatPos: THREE.Vector3 | null = null;
  private pursueTimer = 0;

  // Vũ khí, đạn, núp tường nạp đạn, ngồi ghì tâm & nhịp dừng bắn/né đạn
  private ammoInMag = 12;
  private isReloading = false;
  private reloadTimer = 0;
  private coverSpot: THREE.Vector3 | null = null;
  private coverPathReady = false;
  private combatPhase: 'DODGE' | 'SHOOT_STOP' | 'RETREAT_RELOAD' = 'DODGE';
  private combatPhaseTimer = 0.3 + Math.random() * 0.3;
  private burstShotsRemaining = 0;
  private wantsCrouch = false;
  private crouchAmount = 0;
  private underFireTimer = 0;

  constructor(
    id: string,
    name: string,
    team: BotTeam,
    x: number,
    z: number,
    rotY: number,
    assignedLane: LaneId,
    laneWaypoints: Record<LaneId, { ally: THREE.Vector3[]; enemy: THREE.Vector3[] }>,
    staggerIndex: number
  ) {
    this.id = id;
    this.name = name;
    this.team = team;
    this.weaponId = 'classic';
    this.assignedLane = assignedLane;
    this.staggerIndex = staggerIndex;
    this.laneWaypoints = laneWaypoints;
    this.visionCooldown = (staggerIndex % 6) * 0.03;
    this.repathTimer = (staggerIndex % 8) * 0.06;
    this.waypoint = this.getLanePath(assignedLane)[0].clone();

    this.group.position.set(x, 0, z);
    this.group.rotation.y = rotY;
    this.lastProgressPos.set(x, 0, z);

    const isAlly = team === 'ally';
    this.zoneMaterials = {
      head: createClothMaterial(isAlly ? '#38bdf8' : '#fde047', { roughness: 0.45 }),
      chest: createClothMaterial(isAlly ? '#1d4ed8' : '#dc2626', { roughness: 0.45, metalness: 0.2 }),
      stomach: createClothMaterial(isAlly ? '#0284c7' : '#ea580c', { roughness: 0.55 }),
      arm: createClothMaterial(isAlly ? '#3b82f6' : '#ef4444', { roughness: 0.6 }),
      leg: createClothMaterial(isAlly ? '#1e293b' : '#334155', { roughness: 0.65 })
    };

    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });

    this.leftLegPivot.position.set(-0.21, 1.12, 0);
    const legL = this.createZoneMesh(0.30, 1.12, 0.32, 'leg');
    legL.position.set(0, -0.56, 0);
    this.leftLegPivot.add(legL);

    this.rightLegPivot.position.set(0.21, 1.12, 0);
    const legR = this.createZoneMesh(0.30, 1.12, 0.32, 'leg');
    legR.position.set(0, -0.56, 0);
    this.rightLegPivot.add(legR);

    const stomach = this.createZoneMesh(0.78, 0.46, 0.44, 'stomach');
    stomach.position.set(0, 1.35, 0);

    const chest = this.createZoneMesh(0.86, 0.64, 0.50, 'chest');
    chest.position.set(0, 1.90, 0);

    const armR = this.createZoneMesh(0.23, 0.23, 0.72, 'arm');
    armR.position.set(-0.46, 1.84, 0.30);

    const armL = this.createZoneMesh(0.23, 0.23, 0.74, 'arm');
    armL.position.set(0.30, 1.82, 0.36);
    armL.rotation.y = -0.52;

    this.weaponBuild = buildWeaponPart(this.weaponId);
    this.attachWeaponMesh(this.weaponBuild);

    const head = this.createZoneMesh(0.46, 0.46, 0.46, 'head');
    head.position.set(0, 2.47, 0);

    const eyeL = makeBoxMesh(0.07, 0.07, 0.03, eyeMat, false, false);
    eyeL.position.set(-0.10, 2.49, 0.24);
    eyeL.userData.hitboxZone = 'head';
    eyeL.userData.combatBot = this;

    const eyeR = makeBoxMesh(0.07, 0.07, 0.03, eyeMat, false, false);
    eyeR.position.set(0.10, 2.49, 0.24);
    eyeR.userData.hitboxZone = 'head';
    eyeR.userData.combatBot = this;

    this.upperBodyGroup.add(
      stomach,
      chest,
      armR,
      armL,
      this.weaponBuild.group,
      head,
      eyeL,
      eyeR
    );

    this.group.add(this.leftLegPivot, this.rightLegPivot, this.upperBodyGroup);

    // Khởi tạo Round 1 với đúng $800 giống người chơi
    this.buyForRound();
    this.ammoInMag = WEAPON_CONFIGS[this.weaponId].magazineSize;
  }

  private attachWeaponMesh(build: WeaponBuild): void {
    build.group.scale.setScalar(0.88);
    build.group.rotation.y = Math.PI;
    build.group.position.set(-0.24, 1.84, 0.44);
    build.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.castShadow = false;
    });
  }

  public setWeapon(id: WeaponId): void {
    if (this.weaponId === id) return;
    this.weaponId = id;
    this.upperBodyGroup.remove(this.weaponBuild.group);
    this.weaponBuild.dispose();
    this.weaponBuild = buildWeaponPart(id);
    this.attachWeaponMesh(this.weaponBuild);
    this.upperBodyGroup.add(this.weaponBuild.group);
    this.ammoInMag = WEAPON_CONFIGS[id].magazineSize;
    this.isReloading = false;
    this.reloadTimer = 0;
  }

  public awardCreds(amount: number): void {
    this.creds = Math.max(0, this.creds + amount);
  }

  public resetEconomyForNewMatch(): void {
    this.creds = 800;
    this.primaryWeapon = null;
    this.sidearmWeapon = 'classic';
    this.armor = 0;
    this.maxArmor = 0;
    this.state = 'DEAD';
  }

  /**
   * Bot tự mua trang bị đầu mỗi round dựa trên số tiền thực có ($800 ở Round 1).
   */
  public buyForRound(): void {
    if (!this.primaryWeapon) {
      if (
        this.assignedLane === 'mid' &&
        this.creds >= WEAPON_CONFIGS.operator.price &&
        Math.random() < 0.5
      ) {
        this.creds -= WEAPON_CONFIGS.operator.price;
        this.primaryWeapon = 'operator';
      } else if (
        this.creds >= WEAPON_CONFIGS.odin.price &&
        this.assignedLane !== 'mid' &&
        Math.random() < 0.2
      ) {
        this.creds -= WEAPON_CONFIGS.odin.price;
        this.primaryWeapon = 'odin';
      } else if (this.creds >= WEAPON_CONFIGS.vandal.price) {
        const choice: WeaponId =
          this.assignedLane === 'mid'
            ? 'vandal'
            : Math.random() < 0.5
            ? 'phantom'
            : 'vandal';
        this.creds -= WEAPON_CONFIGS[choice].price;
        this.primaryWeapon = choice;
      } else if (this.creds >= WEAPON_CONFIGS.spectre.price) {
        this.creds -= WEAPON_CONFIGS.spectre.price;
        this.primaryWeapon = 'spectre';
      }
    }

    if (this.creds >= 1000 && this.armor < 50) {
      this.creds -= 1000;
      this.maxArmor = 50;
      this.armor = 50;
    } else if (this.creds >= 400 && this.armor < 25) {
      const roll = Math.random();
      if (this.primaryWeapon || roll < 0.55) {
        this.creds -= 400;
        this.maxArmor = 25;
        this.armor = 25;
      }
    }

    if (!this.primaryWeapon && this.sidearmWeapon === 'classic') {
      if (this.creds >= WEAPON_CONFIGS.eagle.price && Math.random() < 0.45) {
        this.creds -= WEAPON_CONFIGS.eagle.price;
        this.sidearmWeapon = 'eagle';
      } else if (this.creds >= WEAPON_CONFIGS.glock.price && Math.random() < 0.55) {
        this.creds -= WEAPON_CONFIGS.glock.price;
        this.sidearmWeapon = 'glock';
      }
    }

    this.setWeapon(this.primaryWeapon ?? this.sidearmWeapon);
  }

  private createZoneMesh(w: number, h: number, d: number, zone: HitboxZone): THREE.Mesh {
    // Tắt castShadow trên 19 bot để giữ 60fps ổn định
    const mesh = makeBoxMesh(w, h, d, this.zoneMaterials[zone], false, false);
    mesh.userData.hitboxZone = zone;
    mesh.userData.combatBot = this;
    return mesh;
  }

  private getLanePath(lane: LaneId): THREE.Vector3[] {
    return this.team === 'ally' ? this.laneWaypoints[lane].ally : this.laneWaypoints[lane].enemy;
  }

  public setLane(lane: LaneId, jumpToNearest = true): void {
    this.assignedLane = lane;
    const path = this.getLanePath(lane);
    if (jumpToNearest) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < path.length; i++) {
        const d = Math.hypot(
          path[i].x - this.group.position.x,
          path[i].z - this.group.position.z
        );
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      this.waypointIndex = bestIdx;
    } else {
      this.waypointIndex = 0;
    }
    this.navPath = [];
    this.navPathIndex = 0;
    this.repathTimer = 0;
    this.applyCurrentWaypoint();
  }

  private applyCurrentWaypoint(): void {
    const path = this.getLanePath(this.assignedLane);
    const base = path[THREE.MathUtils.clamp(this.waypointIndex, 0, path.length - 1)];
    this.waypoint = base.clone();
  }

  public resetForRound(x: number, z: number, rotY: number, lane?: LaneId): void {
    const survived = this.state === 'ALIVE';
    if (!survived) {
      this.primaryWeapon = null;
      this.sidearmWeapon = 'classic';
      this.armor = 0;
      this.maxArmor = 0;
    }
    this.state = 'ALIVE';
    this.hp = this.maxHp;
    this.fallProgress = 0;
    this.group.position.set(x, 0, z);
    this.group.rotation.set(0, rotY, 0);
    this.lastProgressPos.set(x, 0, z);

    this.cachedTarget = null;
    this.hasLineOfSight = false;
    this.lastThreatPos = null;
    this.pursueTimer = 0;
    this.huntTargetId = null;
    this.combatElapsedSec = 0;
    this.hasReachedMidline = false;

    this.navPath = [];
    this.navPathIndex = 0;
    this.repathTimer = (this.staggerIndex % 8) * 0.05;
    this.stuckCheckTimer = 0.45;
    this.stuckCount = 0;
    this.unstuckImpulseTimer = 0;

    this.coverSpot = null;
    this.coverPathReady = false;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.combatPhase = 'DODGE';
    this.combatPhaseTimer = 0.25 + Math.random() * 0.35;
    this.burstShotsRemaining = 0;
    this.wantsCrouch = false;
    this.crouchAmount = 0;
    this.underFireTimer = 0;
    this.fireCooldown = 0.35 + Math.random() * 0.45;
    this.setLane(lane ?? this.assignedLane, false);
    this.buyForRound();
    this.ammoInMag = WEAPON_CONFIGS[this.weaponId].magazineSize;
    this.applyCurrentWaypoint();
  }

  private setNavGoal(goalX: number, goalZ: number, navGrid: NavGrid): void {
    this.navPath = navGrid.findPath(this.group.position.x, this.group.position.z, goalX, goalZ);
    this.navPathIndex = 0;
  }

  private advanceNavPath(): { moveX: number; moveZ: number; arrived: boolean } {
    while (this.navPathIndex < this.navPath.length) {
      const node = this.navPath[this.navPathIndex];
      const dx = node.x - this.group.position.x;
      const dz = node.z - this.group.position.z;
      const dist = Math.hypot(dx, dz);
      const isLast = this.navPathIndex === this.navPath.length - 1;
      const threshold = isLast ? 0.95 : 1.05;
      if (dist <= threshold) {
        this.navPathIndex += 1;
        continue;
      }
      return { moveX: dx / dist, moveZ: dz / dist, arrived: false };
    }
    return { moveX: 0, moveZ: 0, arrived: true };
  }

  private pickHuntEnemy(actors: CombatActorView[]): CombatActorView | null {
    const aliveEnemies: CombatActorView[] = [];
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      if (a.alive && a.team !== this.team) {
        aliveEnemies.push(a);
      }
    }
    if (aliveEnemies.length === 0) {
      this.huntTargetId = null;
      return null;
    }

    // Giữ mục tiêu truy đuổi hiện tại nếu còn sống & không quá xa địch gần nhất
    const myX = this.group.position.x;
    const myZ = this.group.position.z;
    let nearestEnemy = aliveEnemies[0];
    let nearestDist = Infinity;

    for (const enemy of aliveEnemies) {
      const d = Math.hypot(enemy.position.x - myX, enemy.position.z - myZ);
      if (d < nearestDist) {
        nearestDist = d;
        nearestEnemy = enemy;
      }
    }

    if (this.huntTargetId) {
      const existing = aliveEnemies.find((e) => e.id === this.huntTargetId);
      if (existing) {
        const dExisting = Math.hypot(existing.position.x - myX, existing.position.z - myZ);
        if (dExisting <= nearestDist + 14) {
          return existing;
        }
      }
    }

    // Chọn địch gần nhất hoặc luân phiên top 2-3 địch gần nhất theo staggerIndex để tránh cả đội đi chung 1 hàng
    if (aliveEnemies.length <= 2) {
      this.huntTargetId = nearestEnemy.id;
      return nearestEnemy;
    }

    aliveEnemies.sort((a, b) => {
      const da = Math.hypot(a.position.x - myX, a.position.z - myZ);
      const db = Math.hypot(b.position.x - myX, b.position.z - myZ);
      return da - db;
    });

    const poolSize = Math.min(3, aliveEnemies.length);
    const chosen = aliveEnemies[this.staggerIndex % poolSize];
    this.huntTargetId = chosen.id;
    return chosen;
  }

  private rotateYawToward(targetYaw: number, speed: number, dt: number): void {
    let diff = targetYaw - this.group.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.group.rotation.y += diff * Math.min(speed * dt, 1);
  }

  public applyDamage(
    rawDamage: number,
    zone: HitboxZone,
    attackerPos?: THREE.Vector3
  ): BotHitResult {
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
    if (this.armor > 0) {
      armorDamage = Math.min(this.armor, Math.round(rawDamage * 0.66));
      this.armor -= armorDamage;
      hpDamage = Math.max(1, rawDamage - armorDamage);
    }

    this.hp = Math.max(0, this.hp - hpDamage);
    this.flashTimers[zone] = 0.12;
    this.underFireTimer = 1.1;

    // Bị bắn trúng -> lập tức nhận diện hướng địch, né đạn hoặc rút núp tường nạp đạn
    if (this.hp > 0) {
      if (attackerPos) {
        this.lastThreatPos = attackerPos.clone();
        this.pursueTimer = Math.max(this.pursueTimer, 5.5);
        if (!this.hasLineOfSight) {
          this.visionCooldown = 0;
          this.repathTimer = 0;
        }
      }
      if (Math.random() < 0.7) {
        this.strafeDir *= -1;
      }
      if (this.combatPhase === 'SHOOT_STOP' && Math.random() < 0.45) {
        this.combatPhase = 'DODGE';
        this.combatPhaseTimer = 0.32 + Math.random() * 0.24;
      }
      if (this.ammoInMag <= 3 && !this.isReloading) {
        this.isReloading = true;
        this.reloadTimer = WEAPON_CONFIGS[this.weaponId].reloadSeconds;
        this.combatPhase = 'RETREAT_RELOAD';
        this.coverSpot = null;
        this.coverPathReady = false;
      }
    }

    if (this.hp <= 0) {
      this.state = 'DEAD';
      this.fallProgress = 0;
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

  public getEyeHeight(): number {
    return 2.45 - 0.78 * this.crouchAmount;
  }

  public getEyePosition(): THREE.Vector3 {
    return new THREE.Vector3(this.group.position.x, this.getEyeHeight(), this.group.position.z);
  }

  public getViewForward(): THREE.Vector3 {
    // Local +Z là hướng mặt bot
    const yaw = this.group.rotation.y;
    return new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)).normalize();
  }

  public update(
    dt: number,
    actors: CombatActorView[],
    colliders: readonly BoxCollider[],
    bounds: MapBounds,
    navGrid: NavGrid,
    canShoot = true
  ): BotShotEvent | null {
    (Object.keys(this.flashTimers) as HitboxZone[]).forEach((zone) => {
      if (this.flashTimers[zone] > 0) {
        this.flashTimers[zone] = Math.max(0, this.flashTimers[zone] - dt);
        this.zoneMaterials[zone].emissive.setHex(
          this.flashTimers[zone] > 0 ? 0xffffff : 0x000000
        );
      }
    });

    if (this.state === 'DEAD') {
      this.fallProgress = Math.min(1, this.fallProgress + dt * 6.0);
      this.group.rotation.x = -(Math.PI / 2) * this.fallProgress;
      this.group.position.y = 0.2 * this.fallProgress;
      return null;
    }

    if (this.underFireTimer > 0) {
      this.underFireTimer = Math.max(0, this.underFireTimer - dt);
    }
    if (this.pursueTimer > 0) {
      this.pursueTimer = Math.max(0, this.pursueTimer - dt);
      if (this.pursueTimer <= 0) {
        this.lastThreatPos = null;
      }
    }
    if (this.unstuckImpulseTimer > 0) {
      this.unstuckImpulseTimer = Math.max(0, this.unstuckImpulseTimer - dt);
    }
    if (canShoot) {
      this.combatElapsedSec += dt;
    }

    const weaponCfg = WEAPON_CONFIGS[this.weaponId];

    // Xử lý đếm ngược nạp đạn
    if (this.isReloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.isReloading = false;
        this.ammoInMag = weaponCfg.magazineSize;
        this.coverSpot = null;
        this.coverPathReady = false;
        this.combatPhase = 'DODGE';
        this.combatPhaseTimer = 0.3 + Math.random() * 0.3;
        this.repathTimer = 0;
      }
    }

    // 1. Quét tầm nhìn 3D bằng analytical AABB (không bị chắn bởi barrier tàng hình & cực nhanh)
    if (!canShoot) {
      this.cachedTarget = null;
      this.hasLineOfSight = false;
    } else {
      this.visionCooldown -= dt;
      if (this.visionCooldown <= 0) {
        this.visionCooldown = 0.16;
        const prevTargetId = this.cachedTarget?.id ?? null;
        this.cachedTarget = null;
        this.hasLineOfSight = false;

        const maxVision = this.assignedLane === 'mid' ? 78 : 62;
        const myEyeY = this.getEyeHeight();
        const myX = this.group.position.x;
        const myZ = this.group.position.z;

        let bestScore = maxVision;

        for (let i = 0; i < actors.length; i++) {
          const actor = actors[i];
          if (!actor.alive || actor.team === this.team) continue;

          const dx = actor.position.x - myX;
          const dz = actor.position.z - myZ;
          const dist = Math.hypot(dx, dz);
          if (dist > maxVision) continue;

          const score = actor.id === prevTargetId ? dist - 3.5 : dist;
          if (score >= bestScore) continue;

          const eyeVisible = hasLineOfSight3D(
            myX,
            myEyeY,
            myZ,
            actor.position.x,
            actor.eyeHeight,
            actor.position.z,
            colliders
          );
          const chestVisible =
            eyeVisible ||
            hasLineOfSight3D(
              myX,
              myEyeY,
              myZ,
              actor.position.x,
              Math.max(1.1, actor.eyeHeight - 0.55),
              actor.position.z,
              colliders
            );

          if (chestVisible) {
            bestScore = score;
            this.cachedTarget = actor;
            this.hasLineOfSight = true;
            this.lastThreatPos = actor.position.clone();
            this.pursueTimer = 5.5;
          }
        }
      } else if (this.cachedTarget && !this.cachedTarget.alive) {
        this.cachedTarget = null;
        this.hasLineOfSight = false;
        this.visionCooldown = 0;
      }
    }

    // Hết đạn -> nạp đạn & tìm vật che chắn nếu đang nguy hiểm
    if (canShoot && this.ammoInMag <= 0 && !this.isReloading) {
      this.isReloading = true;
      this.reloadTimer = weaponCfg.reloadSeconds;
      this.combatPhase = 'RETREAT_RELOAD';
      this.coverSpot = null;
      this.coverPathReady = false;
    }

    // 2. Logic di chuyển chiến thuật (BUY_PHASE / Núp tường nạp đạn / Đấu súng / Truy tìm địch bằng A*)
    let moveX = 0;
    let moveZ = 0;
    let botSpeed = 4.9 * weaponCfg.moveSpeedMultiplier;
    let isStoppedToShoot = false;
    let wantsToMove = false;
    this.wantsCrouch = false;

    if (!canShoot) {
      // BUY_PHASE: tản ra gọn gàng sau hàng rào cổng của đường mình đảm nhận
      const laneSlot = ((this.staggerIndex % 3) - 1) * 2.2;
      const baseGateX =
        this.assignedLane === 'left' ? -26.5 : this.assignedLane === 'right' ? 26.5 : 0;
      const gateX = THREE.MathUtils.clamp(baseGateX + laneSlot, bounds.minX + 1, bounds.maxX - 1);
      const gateZ = this.team === 'ally' ? 33.6 : -33.6;
      const dx = gateX - this.group.position.x;
      const dz = gateZ - this.group.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 1.1) {
        wantsToMove = true;
        moveX = dx / dist;
        moveZ = dz / dist;
        this.rotateYawToward(Math.atan2(moveX, moveZ), 8, dt);
      } else {
        const readyYaw = this.team === 'ally' ? Math.PI : 0;
        this.rotateYawToward(readyYaw, 8, dt);
      }
    } else if (this.isReloading || this.combatPhase === 'RETREAT_RELOAD') {
      // Nếu đang trong tầm bắn hoặc vừa bị bắn -> tìm điểm núp hợp lệ bằng NavGrid và chạy theo A*
      const inDanger = this.hasLineOfSight || this.underFireTimer > 0;
      if (inDanger && !this.coverPathReady) {
        const threat =
          this.cachedTarget?.position ??
          this.lastThreatPos ??
          new THREE.Vector3(
            this.group.position.x,
            0,
            this.team === 'ally' ? this.group.position.z - 14 : this.group.position.z + 14
          );
        this.coverSpot = navGrid.findCoverSpot(
          this.group.position.x,
          this.group.position.z,
          threat.x,
          threat.z,
          2.4,
          14
        );
        if (this.coverSpot) {
          this.setNavGoal(this.coverSpot.x, this.coverSpot.z, navGrid);
        } else {
          this.navPath = [];
          this.navPathIndex = 0;
        }
        this.coverPathReady = true;
      }

      if (this.coverSpot) {
        const distCover = Math.hypot(
          this.coverSpot.x - this.group.position.x,
          this.coverSpot.z - this.group.position.z
        );
        if (distCover > 1.05 && this.navPathIndex < this.navPath.length) {
          const step = this.advanceNavPath();
          if (!step.arrived) {
            wantsToMove = true;
            botSpeed = 5.4 * weaponCfg.moveSpeedMultiplier;
            moveX = step.moveX;
            moveZ = step.moveZ;
            this.rotateYawToward(Math.atan2(moveX, moveZ), 10, dt);
          } else {
            this.wantsCrouch = true;
          }
        } else {
          this.wantsCrouch = true;
        }
      } else {
        // An toàn hoặc không có tường gần: ngồi nạp đạn nhanh tại chỗ
        this.wantsCrouch = true;
      }
    } else if (this.hasLineOfSight && this.cachedTarget && this.cachedTarget.alive) {
      const dx = this.cachedTarget.position.x - this.group.position.x;
      const dz = this.cachedTarget.position.z - this.group.position.z;
      const dist = Math.hypot(dx, dz);

      // Xoay mặt (+Z) về hướng kẻ địch
      this.rotateYawToward(Math.atan2(dx, dz), 13, dt);

      // Chuyển đổi luân phiên: Di chuyển né đạn (DODGE) <-> Dừng lại bắn / ngồi ghì tâm (SHOOT_STOP)
      this.combatPhaseTimer -= dt;
      if (this.combatPhaseTimer <= 0) {
        if (this.combatPhase === 'DODGE') {
          this.combatPhase = 'SHOOT_STOP';
          const isSingleShotWeapon =
            this.weaponId === 'operator' || this.weaponId === 'eagle';
          this.combatPhaseTimer = isSingleShotWeapon
            ? 0.26 + Math.random() * 0.14
            : 0.44 + Math.random() * 0.38;
          this.burstShotsRemaining = isSingleShotWeapon ? 1 : 2 + Math.floor(Math.random() * 4);
        } else {
          this.combatPhase = 'DODGE';
          this.combatPhaseTimer =
            this.underFireTimer > 0 ? 0.42 + Math.random() * 0.28 : 0.32 + Math.random() * 0.26;
          if (Math.random() < 0.7) {
            this.strafeDir *= -1;
          }
        }
      }

      if (this.combatPhase === 'SHOOT_STOP') {
        isStoppedToShoot = true;
        moveX = 0;
        moveZ = 0;
        if (
          dist > 6.5 &&
          dist < 38 &&
          (this.weaponId === 'vandal' ||
            this.weaponId === 'phantom' ||
            this.weaponId === 'spectre' ||
            this.weaponId === 'odin')
        ) {
          this.wantsCrouch = true;
        }
      } else if (dist > 0.1) {
        wantsToMove = true;
        const invDist = 1 / dist;
        const fwdX = dx * invDist;
        const fwdZ = dz * invDist;
        const rightX = dz * invDist;
        const rightZ = -dx * invDist;

        // Kiểm tra tường trước khi strafe -> gặp tường thì đổi chiều ngay lập tức!
        const myX = this.group.position.x;
        const myZ = this.group.position.z;
        const probeDist = 1.4;
        const tryRightClear = navGrid.hasClearLine2D(
          myX,
          myZ,
          myX + rightX * this.strafeDir * probeDist,
          myZ + rightZ * this.strafeDir * probeDist,
          0.56
        );
        if (!tryRightClear) {
          this.strafeDir *= -1;
        }

        const nowClear = navGrid.hasClearLine2D(
          myX,
          myZ,
          myX + rightX * this.strafeDir * probeDist,
          myZ + rightZ * this.strafeDir * probeDist,
          0.56
        );

        if (nowClear) {
          moveX = rightX * this.strafeDir;
          moveZ = rightZ * this.strafeDir;
        }

        // Giữ cự ly lý tưởng theo vũ khí
        const idealMin = this.weaponId === 'operator' ? 18 : 7;
        const idealMax =
          this.weaponId === 'operator'
            ? 44
            : this.weaponId === 'spectre' ||
              this.weaponId === 'classic' ||
              this.weaponId === 'glock'
            ? 15
            : 25;

        if (dist > idealMax) {
          moveX += fwdX * 0.55;
          moveZ += fwdZ * 0.55;
        } else if (dist < idealMin) {
          moveX -= fwdX * 0.55;
          moveZ -= fwdZ * 0.55;
        }
      }
    } else {
      // KHÔNG THẤY ĐỊCH -> Dùng A* NavGrid để đẩy đường đầu round, truy đuổi dấu vết hoặc chủ động săn địch!
      this.combatPhase = 'DODGE';
      this.combatPhaseTimer = 0.25;
      wantsToMove = true;

      // Đếm địch còn sống
      let aliveEnemiesCount = 0;
      for (let i = 0; i < actors.length; i++) {
        if (actors[i].alive && actors[i].team !== this.team) aliveEnemiesCount++;
      }

      if (
        !this.hasReachedMidline &&
        (Math.abs(this.group.position.z) <= 13 ||
          this.combatElapsedSec >= 6.5 ||
          aliveEnemiesCount <= 6)
      ) {
        this.hasReachedMidline = true;
        this.repathTimer = 0;
      }

      this.repathTimer -= dt;

      // Ưu tiên 1: Truy đuổi vị trí địch vừa thấy / vừa bắn mình
      if (this.pursueTimer > 0 && this.lastThreatPos) {
        const distThreat = Math.hypot(
          this.lastThreatPos.x - this.group.position.x,
          this.lastThreatPos.z - this.group.position.z
        );
        if (distThreat < 2.2) {
          this.pursueTimer = 0;
          this.lastThreatPos = null;
          this.repathTimer = 0;
        } else if (this.repathTimer <= 0 || this.navPathIndex >= this.navPath.length) {
          this.repathTimer = 0.75 + Math.random() * 0.25;
          this.setNavGoal(this.lastThreatPos.x, this.lastThreatPos.z, navGrid);
        }
      } else if (!this.hasReachedMidline) {
        // Ưu tiên 2: Đẩy lên khu vực giao tranh theo đúng đường đã chia (Trái / Giữa / Phải)
        const lanePath = this.getLanePath(this.assignedLane);
        const targetWp = lanePath[THREE.MathUtils.clamp(this.waypointIndex, 0, lanePath.length - 1)];
        const distWp = Math.hypot(
          targetWp.x - this.group.position.x,
          targetWp.z - this.group.position.z
        );
        if (distWp < 2.2) {
          if (this.waypointIndex < lanePath.length - 1) {
            this.waypointIndex += 1;
            this.applyCurrentWaypoint();
            this.repathTimer = 0;
          } else {
            this.hasReachedMidline = true;
            this.repathTimer = 0;
          }
        }
        if (this.repathTimer <= 0 || this.navPathIndex >= this.navPath.length) {
          const nextWp = lanePath[THREE.MathUtils.clamp(this.waypointIndex, 0, lanePath.length - 1)];
          this.repathTimer = 0.9 + Math.random() * 0.3;
          this.setNavGoal(nextWp.x, nextWp.z, navGrid);
        }
      } else {
        // Ưu tiên 3: Chủ động săn tìm kẻ địch còn sống bằng A* xuyên các hành lang!
        if (this.repathTimer <= 0 || this.navPathIndex >= this.navPath.length) {
          const huntTarget = this.pickHuntEnemy(actors);
          this.repathTimer = 0.85 + Math.random() * 0.4;
          if (huntTarget) {
            this.setNavGoal(huntTarget.position.x, huntTarget.position.z, navGrid);
          } else {
            this.setNavGoal(this.waypoint.x, this.waypoint.z, navGrid);
          }
        }
      }

      if (this.unstuckImpulseTimer > 0) {
        moveX = this.unstuckDirX;
        moveZ = this.unstuckDirZ;
      } else {
        const step = this.advanceNavPath();
        if (!step.arrived) {
          moveX = step.moveX;
          moveZ = step.moveZ;
        }
      }

      if (Math.hypot(moveX, moveZ) > 0.05) {
        this.rotateYawToward(Math.atan2(moveX, moveZ), 9, dt);
      }
    }

    // Lực tách nhẹ giữa các bot khi đang di chuyển để tránh kẹt chụm ở góc cua / cửa hẹp
    if (wantsToMove && Math.hypot(moveX, moveZ) > 0.05) {
      let sepX = 0;
      let sepZ = 0;
      const myX = this.group.position.x;
      const myZ = this.group.position.z;
      for (let i = 0; i < actors.length; i++) {
        const other = actors[i];
        if (!other.alive || other.id === this.id) continue;
        const ox = myX - other.position.x;
        const oz = myZ - other.position.z;
        const dSq = ox * ox + oz * oz;
        if (dSq > 1e-5 && dSq < 1.55 * 1.55) {
          const d = Math.sqrt(dSq);
          const weight = ((1.55 - d) / 1.55) * 0.75;
          sepX += (ox / d) * weight;
          sepZ += (oz / d) * weight;
        }
      }
      moveX += sepX;
      moveZ += sepZ;
    }

    // Hoạt ảnh ngồi ghì tâm & nghiêng súng khi nạp đạn
    const targetCrouch = this.wantsCrouch ? 1 : 0;
    this.crouchAmount += (targetCrouch - this.crouchAmount) * Math.min(12 * dt, 1);
    this.upperBodyGroup.position.y = -0.78 * this.crouchAmount;
    const legScaleY = 1 - 0.38 * this.crouchAmount;
    this.leftLegPivot.scale.y = legScaleY;
    this.rightLegPivot.scale.y = legScaleY;
    this.leftLegPivot.position.y = 1.12 * legScaleY;
    this.rightLegPivot.position.y = 1.12 * legScaleY;

    const targetReloadTilt = this.isReloading ? 0.55 : 0;
    this.weaponBuild.group.rotation.x +=
      (targetReloadTilt - this.weaponBuild.group.rotation.x) * Math.min(10 * dt, 1);

    // 3. Áp dụng di chuyển & trượt mượt quanh vật cản bằng Circle-vs-AABB
    const moveLen = Math.hypot(moveX, moveZ);
    if (moveLen > 0.05) {
      const nx = (moveX / moveLen) * botSpeed * dt;
      const nz = (moveZ / moveLen) * botSpeed * dt;
      const resolved = resolveCircleColliders(
        this.group.position.x + nx,
        this.group.position.z + nz,
        0.52,
        colliders,
        bounds
      );

      this.group.position.x = resolved.x;
      this.group.position.z = resolved.z;

      this.walkCycle += dt * 11;
      const swing = Math.sin(this.walkCycle) * 0.55;
      this.leftLegPivot.rotation.x = swing;
      this.rightLegPivot.rotation.x = -swing;
    } else {
      this.leftLegPivot.rotation.x *= 0.85;
      this.rightLegPivot.rotation.x *= 0.85;
    }

    // Kiểm tra chống kẹt tường (anti-stuck failsafe)
    if (canShoot && wantsToMove && !isStoppedToShoot && !this.wantsCrouch) {
      this.stuckCheckTimer -= dt;
      if (this.stuckCheckTimer <= 0) {
        this.stuckCheckTimer = 0.45;
        const moved = Math.hypot(
          this.group.position.x - this.lastProgressPos.x,
          this.group.position.z - this.lastProgressPos.z
        );
        this.lastProgressPos.copy(this.group.position);

        if (moved < 0.32) {
          this.stuckCount += 1;
          this.strafeDir *= -1;
          // Đẩy nhẹ về ô walkable gần nhất và tính lại đường A* ngay lập tức
          const safe = navGrid.snapToWalkable(this.group.position.x, this.group.position.z);
          const toSafeX = safe.x - this.group.position.x;
          const toSafeZ = safe.z - this.group.position.z;
          const toSafeLen = Math.hypot(toSafeX, toSafeZ);
          if (toSafeLen > 0.15) {
            this.unstuckDirX = toSafeX / toSafeLen;
            this.unstuckDirZ = toSafeZ / toSafeLen;
            this.unstuckImpulseTimer = 0.3;
          } else {
            const angle = Math.random() * Math.PI * 2;
            this.unstuckDirX = Math.cos(angle);
            this.unstuckDirZ = Math.sin(angle);
            this.unstuckImpulseTimer = 0.25;
          }
          if (this.stuckCount >= 2) {
            // Đổi sang mục tiêu săn địch khác hoặc bỏ cover hỏng
            this.coverSpot = null;
            this.coverPathReady = false;
            this.huntTargetId = null;
            this.hasReachedMidline = true;
            this.stuckCount = 0;
          }
          this.navPath = [];
          this.navPathIndex = 0;
          this.repathTimer = 0;
        } else {
          this.stuckCount = 0;
        }
      }
    } else {
      this.stuckCheckTimer = 0.45;
      this.lastProgressPos.copy(this.group.position);
      this.stuckCount = 0;
    }

    // 4. Chỉ bắn khi đã dừng chân (SHOOT_STOP), không nạp đạn và còn đạn
    this.fireCooldown -= dt;
    if (
      canShoot &&
      !this.isReloading &&
      this.ammoInMag > 0 &&
      isStoppedToShoot &&
      this.hasLineOfSight &&
      this.cachedTarget &&
      this.cachedTarget.alive &&
      this.fireCooldown <= 0
    ) {
      this.ammoInMag = Math.max(0, this.ammoInMag - 1);
      this.burstShotsRemaining = Math.max(0, this.burstShotsRemaining - 1);
      this.fireCooldown =
        this.weaponId === 'operator'
          ? 1.35 + Math.random() * 0.35
          : this.weaponId === 'eagle'
          ? 0.85 + Math.random() * 0.25
          : 60 / weaponCfg.rpm + 0.04;

      if (this.ammoInMag <= 0) {
        this.isReloading = true;
        this.reloadTimer = weaponCfg.reloadSeconds;
        this.combatPhase = 'RETREAT_RELOAD';
        this.coverSpot = null;
        this.coverPathReady = false;
      } else if (this.burstShotsRemaining <= 0) {
        // Bắn xong loạt đạn -> lập tức di chuyển ngang né đạn tiếp
        this.combatPhase = 'DODGE';
        this.combatPhaseTimer = 0.34 + Math.random() * 0.26;
        if (Math.random() < 0.7) this.strafeDir *= -1;
      }

      const myEye = this.getEyePosition();
      const targetAim = new THREE.Vector3(
        this.cachedTarget.position.x,
        this.cachedTarget.eyeHeight - 0.32,
        this.cachedTarget.position.z
      );
      const dist = myEye.distanceTo(targetAim);

      // Ngồi ghì tâm + dừng chân tăng độ chuẩn đáng kể
      const crouchAccuracyBonus = this.wantsCrouch ? 0.14 : 0;
      const accuracyHitChance = THREE.MathUtils.clamp(
        0.58 - dist * 0.011 + crouchAccuracyBonus,
        0.2,
        0.84
      );
      const didHit = Math.random() < accuracyHitChance;

      if (didHit) {
        const zoneRoll = Math.random();
        const zone: HitboxZone = zoneRoll < 0.16 ? 'head' : zoneRoll < 0.84 ? 'chest' : 'leg';
        const dmg = calculateValorantDamage(weaponCfg, zone, dist);
        // Cân bằng sát thương cho trận 10v10
        const scaledDmg = Math.max(4, Math.round(dmg.rawDamage * 0.44));

        return {
          start: myEye.clone().add(new THREE.Vector3(0, -0.32, 0)),
          end: targetAim,
          hitTargetId: this.cachedTarget.id,
          hitZone: zone,
          rawDamage: scaledDmg,
          weaponId: this.weaponId
        };
      }

      // Bắn trượt nhẹ sang bên
      const missEnd = targetAim.clone().add(
        new THREE.Vector3(
          (Math.random() - 0.5) * 2.1,
          (Math.random() - 0.5) * 1.2,
          (Math.random() - 0.5) * 2.1
        )
      );
      return {
        start: myEye.clone().add(new THREE.Vector3(0, -0.32, 0)),
        end: missEnd,
        rawDamage: 0,
        weaponId: this.weaponId
      };
    }

    return null;
  }

  public dispose(): void {
    this.weaponBuild.dispose();
    disposeGroupResources(this.group);
  }
}
