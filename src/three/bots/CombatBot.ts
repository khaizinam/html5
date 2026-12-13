import * as THREE from 'three';
import { createClothMaterial, disposeGroupResources, makeBoxMesh } from '../character/materials';
import { buildWeaponPart, type WeaponBuild } from '../character/parts/weapon';
import type { BoxCollider, LaneId } from '../maps/FrozenMap';
import { calculateValorantDamage, WEAPON_CONFIGS, type HitboxZone, type WeaponId } from '../weapons/weaponConfigs';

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
 * Tự di chuyển theo waypoint, tránh tường AABB, tìm địch trong tầm nhìn và bắn trả.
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

  // AI navigation & tactical combat state
  public assignedLane: LaneId;
  private laneWaypoints: Record<LaneId, { ally: THREE.Vector3[]; enemy: THREE.Vector3[] }>;
  private waypointIndex = 0;
  private waypointDirection: 1 | -1 = 1;
  private waypoint: THREE.Vector3;
  private walkCycle = Math.random() * Math.PI * 2;
  private strafeDir = Math.random() > 0.5 ? 1 : -1;
  private fireCooldown = 0.4 + Math.random() * 0.6;
  private visionCooldown: number;
  private cachedTarget: CombatActorView | null = null;
  private hasLineOfSight = false;
  private lastThreatPos: THREE.Vector3 | null = null;

  // Vũ khí, đạn, núp tường nạp đạn, ngồi ghì tâm & nhịp dừng bắn/né đạn
  private ammoInMag = 12;
  private isReloading = false;
  private reloadTimer = 0;
  private coverSpot: THREE.Vector3 | null = null;
  private combatPhase: 'DODGE' | 'SHOOT_STOP' | 'RETREAT_RELOAD' = 'DODGE';
  private combatPhaseTimer = 0.35 + Math.random() * 0.3;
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
    this.laneWaypoints = laneWaypoints;
    this.visionCooldown = (staggerIndex % 6) * 0.04;
    this.waypoint = this.getLanePath(assignedLane)[0].clone();

    this.group.position.set(x, 0, z);
    this.group.rotation.y = rotY;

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
    this.waypointDirection = 1;
    this.applyCurrentWaypoint();
  }

  private applyCurrentWaypoint(): void {
    const path = this.getLanePath(this.assignedLane);
    const base = path[THREE.MathUtils.clamp(this.waypointIndex, 0, path.length - 1)];
    this.waypoint = base.clone();
    const lateralSpread = this.assignedLane === 'mid' ? 2.4 : 3.0;
    this.waypoint.x += (Math.random() - 0.5) * lateralSpread;
    this.waypoint.z += (Math.random() - 0.5) * 1.8;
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
    this.cachedTarget = null;
    this.hasLineOfSight = false;
    this.lastThreatPos = null;
    this.coverSpot = null;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.combatPhase = 'DODGE';
    this.combatPhaseTimer = 0.25 + Math.random() * 0.35;
    this.burstShotsRemaining = 0;
    this.wantsCrouch = false;
    this.crouchAmount = 0;
    this.underFireTimer = 0;
    this.fireCooldown = 0.4 + Math.random() * 0.5;
    this.setLane(lane ?? this.assignedLane, false);
    this.buyForRound();
    this.ammoInMag = WEAPON_CONFIGS[this.weaponId].magazineSize;
    this.applyCurrentWaypoint();
  }

  private findNearestCoverSpot(
    colliders: BoxCollider[],
    threatPos: THREE.Vector3 | null
  ): THREE.Vector3 | null {
    const myX = this.group.position.x;
    const myZ = this.group.position.z;
    const safeFallBackZ = this.team === 'ally' ? myZ + 12 : myZ - 12;
    const tx = threatPos ? threatPos.x : myX;
    const tz = threatPos ? threatPos.z : safeFallBackZ;

    let bestSpot: THREE.Vector3 | null = null;
    let bestScore = Infinity;

    for (const box of colliders) {
      const w = box.maxX - box.minX;
      const d = box.maxZ - box.minZ;
      // Bỏ qua tường biên quá dài hoặc hàng rào cổng
      if (w > 28 || d > 28 || box.maxY < 1.35) continue;

      const cx = (box.minX + box.maxX) * 0.5;
      const cz = (box.minZ + box.maxZ) * 0.5;
      const distToBox = Math.hypot(cx - myX, cz - myZ);
      if (distToBox > 18) continue;

      // Tính phía khuất tầm nhìn (ngược hướng mối đe dọa)
      let dirX = cx - tx;
      let dirZ = cz - tz;
      const len = Math.hypot(dirX, dirZ) || 1;
      dirX /= len;
      dirZ /= len;

      const standX = THREE.MathUtils.clamp(cx + dirX * (w * 0.5 + 1.05), -32.5, 32.5);
      const standZ = THREE.MathUtils.clamp(cz + dirZ * (d * 0.5 + 1.05), -40.5, 40.5);
      const runDist = Math.hypot(standX - myX, standZ - myZ);
      if (runDist < bestScore) {
        bestScore = runDist;
        bestSpot = new THREE.Vector3(standX, 0, standZ);
      }
    }
    return bestSpot;
  }

  private pickNextWaypoint(): void {
    const path = this.getLanePath(this.assignedLane);
    if (path.length <= 1) {
      this.applyCurrentWaypoint();
      return;
    }
    if (this.waypointIndex >= path.length - 1) {
      this.waypointDirection = -1;
    } else if (this.waypointIndex <= 0) {
      this.waypointDirection = 1;
    }
    this.waypointIndex = THREE.MathUtils.clamp(
      this.waypointIndex + this.waypointDirection,
      0,
      path.length - 1
    );
    this.applyCurrentWaypoint();
  }

  public applyDamage(rawDamage: number, zone: HitboxZone): BotHitResult {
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
    this.underFireTimer = 0.9;

    // Bị bắn trúng -> lập tức đổi hướng né đạn hoặc rút núp tường nếu yếu máu / gần hết đạn
    if (this.hp > 0) {
      if (Math.random() < 0.7) {
        this.strafeDir *= -1;
      }
      if (this.combatPhase === 'SHOOT_STOP' && Math.random() < 0.45) {
        this.combatPhase = 'DODGE';
        this.combatPhaseTimer = 0.35 + Math.random() * 0.25;
      }
      if (this.ammoInMag <= 3 && !this.isReloading) {
        this.isReloading = true;
        this.reloadTimer = WEAPON_CONFIGS[this.weaponId].reloadSeconds;
        this.combatPhase = 'RETREAT_RELOAD';
        this.coverSpot = null;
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
    colliders: BoxCollider[],
    bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
    worldGroup: THREE.Object3D,
    raycaster: THREE.Raycaster,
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

    const weaponCfg = WEAPON_CONFIGS[this.weaponId];

    // Xử lý đếm ngược nạp đạn khi đang núp tường
    if (this.isReloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.isReloading = false;
        this.ammoInMag = weaponCfg.magazineSize;
        this.coverSpot = null;
        this.combatPhase = 'DODGE';
        this.combatPhaseTimer = 0.35 + Math.random() * 0.35;
      }
    }

    // 1. Kiểm tra tầm nhìn tới địch gần nhất (chỉ tìm mục tiêu khi hết BUY_PHASE)
    if (!canShoot) {
      this.cachedTarget = null;
      this.hasLineOfSight = false;
    } else {
      this.visionCooldown -= dt;
      if (this.visionCooldown <= 0) {
        this.visionCooldown = 0.20;
        this.cachedTarget = null;
        this.hasLineOfSight = false;

        let bestDist = this.assignedLane === 'mid' ? 62 : 48;
        const myEye = this.getEyePosition();

        for (const actor of actors) {
          if (!actor.alive || actor.team === this.team) continue;
          const targetPos = new THREE.Vector3(actor.position.x, actor.eyeHeight, actor.position.z);
          const dist = myEye.distanceTo(targetPos);
          if (dist > bestDist) continue;

          const dir = targetPos.clone().sub(myEye).normalize();
          raycaster.set(myEye, dir);
          raycaster.far = dist;
          const wallHits = raycaster.intersectObject(worldGroup, true);
          raycaster.far = Infinity;

          if (wallHits.length === 0) {
            bestDist = dist;
            this.cachedTarget = actor;
            this.hasLineOfSight = true;
            this.lastThreatPos = actor.position.clone();
          }
        }
      }
    }

    // Nếu hết đạn trong băng (hoặc còn <= 2 viên và vừa bị bắn) -> ưu tiên tìm tường núp & nạp đạn!
    if (canShoot && this.ammoInMag <= 0 && !this.isReloading) {
      this.isReloading = true;
      this.reloadTimer = weaponCfg.reloadSeconds;
      this.combatPhase = 'RETREAT_RELOAD';
      this.coverSpot = null;
    }

    // 2. Logic di chuyển chiến thuật (BUY_PHASE / Núp tường nạp đạn / Đấu súng dừng bắn + ngồi ghì tâm + né đạn)
    let moveX = 0;
    let moveZ = 0;
    let botSpeed = 4.6 * weaponCfg.moveSpeedMultiplier;
    let isStoppedToShoot = false;
    this.wantsCrouch = false;

    if (!canShoot) {
      const gateX =
        this.assignedLane === 'left' ? -23.5 : this.assignedLane === 'right' ? 23.5 : 0;
      const gateZ = this.team === 'ally' ? 33.4 : -33.4;
      const dx = gateX - this.group.position.x;
      const dz = gateZ - this.group.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 1.6) {
        moveX = dx / dist;
        moveZ = dz / dist;
        const targetYaw = Math.atan2(moveX, moveZ);
        let diff = targetYaw - this.group.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.group.rotation.y += diff * Math.min(8 * dt, 1);
      } else {
        const readyYaw = this.team === 'ally' ? Math.PI : 0;
        let diff = readyYaw - this.group.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.group.rotation.y += diff * Math.min(8 * dt, 1);
      }
    } else if (this.isReloading || this.combatPhase === 'RETREAT_RELOAD') {
      // Núp sau tường / thùng gần nhất để nạp đạn an toàn
      if (!this.coverSpot) {
        this.coverSpot = this.findNearestCoverSpot(colliders, this.lastThreatPos);
      }
      const fallbackSpot =
        this.coverSpot ??
        new THREE.Vector3(
          this.group.position.x + (Math.random() > 0.5 ? 4 : -4),
          0,
          this.team === 'ally'
            ? Math.min(39, this.group.position.z + 7)
            : Math.max(-39, this.group.position.z - 7)
        );
      if (!this.coverSpot) this.coverSpot = fallbackSpot;

      const dx = this.coverSpot.x - this.group.position.x;
      const dz = this.coverSpot.z - this.group.position.z;
      const dist = Math.hypot(dx, dz);
      botSpeed = 5.4 * weaponCfg.moveSpeedMultiplier;

      if (dist > 0.75) {
        moveX = dx / dist;
        moveZ = dz / dist;
        const targetYaw = Math.atan2(moveX, moveZ);
        let diff = targetYaw - this.group.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.group.rotation.y += diff * Math.min(10 * dt, 1);
      } else {
        // Đã núp sau vật cản: ngồi xuống cho thấp người khi nạp đạn!
        this.wantsCrouch = true;
      }
    } else if (this.hasLineOfSight && this.cachedTarget && this.cachedTarget.alive) {
      const dx = this.cachedTarget.position.x - this.group.position.x;
      const dz = this.cachedTarget.position.z - this.group.position.z;
      const dist = Math.hypot(dx, dz);

      // Xoay mặt (+Z) về hướng kẻ địch
      const targetYaw = Math.atan2(dx, dz);
      let diff = targetYaw - this.group.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.group.rotation.y += diff * Math.min(12 * dt, 1);

      // Chuyển đổi luân phiên: Di chuyển né đạn (DODGE) <-> Dừng lại bắn / ngồi ghì tâm (SHOOT_STOP)
      this.combatPhaseTimer -= dt;
      if (this.combatPhaseTimer <= 0) {
        if (this.combatPhase === 'DODGE') {
          this.combatPhase = 'SHOOT_STOP';
          const isSingleShotWeapon =
            this.weaponId === 'operator' || this.weaponId === 'eagle';
          this.combatPhaseTimer = isSingleShotWeapon
            ? 0.28 + Math.random() * 0.14
            : 0.48 + Math.random() * 0.42;
          this.burstShotsRemaining = isSingleShotWeapon ? 1 : 2 + Math.floor(Math.random() * 4);
        } else {
          this.combatPhase = 'DODGE';
          this.combatPhaseTimer =
            this.underFireTimer > 0 ? 0.45 + Math.random() * 0.3 : 0.34 + Math.random() * 0.28;
          if (Math.random() < 0.72) {
            this.strafeDir *= -1;
          }
        }
      }

      if (this.combatPhase === 'SHOOT_STOP') {
        // Dừng hẳn chân để bắn chính xác như CS/Valorant
        isStoppedToShoot = true;
        moveX = 0;
        moveZ = 0;
        // Ngồi ghì tâm khi bắn súng trường / SMG / Odin ở tầm trung-xa
        if (
          dist > 6.5 &&
          dist < 36 &&
          (this.weaponId === 'vandal' ||
            this.weaponId === 'phantom' ||
            this.weaponId === 'spectre' ||
            this.weaponId === 'odin')
        ) {
          this.wantsCrouch = true;
        }
      } else if (dist > 0.1) {
        // Di chuyển ngang né đạn (counter-strafe / jiggle)
        const rightX = dz / dist;
        const rightZ = -dx / dist;
        moveX = rightX * this.strafeDir;
        moveZ = rightZ * this.strafeDir;
        if (dist > 22) {
          moveX += (dx / dist) * 0.35;
          moveZ += (dz / dist) * 0.35;
        } else if (dist < 6.5) {
          moveX -= (dx / dist) * 0.45;
          moveZ -= (dz / dist) * 0.45;
        }
      }
    } else {
      // Chưa thấy địch -> tiến theo đường đã chia & hồi lại trạng thái sẵn sàng
      this.combatPhase = 'DODGE';
      this.combatPhaseTimer = 0.25;
      const dx = this.waypoint.x - this.group.position.x;
      const dz = this.waypoint.z - this.group.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 1.2) {
        this.pickNextWaypoint();
      } else {
        moveX = dx / dist;
        moveZ = dz / dist;
        const targetYaw = Math.atan2(moveX, moveZ);
        let diff = targetYaw - this.group.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.group.rotation.y += diff * Math.min(8 * dt, 1);
      }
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

    // 3. Áp dụng di chuyển & trượt quanh vật cản AABB
    const moveLen = Math.hypot(moveX, moveZ);
    if (moveLen > 0.05) {
      const nx = (moveX / moveLen) * botSpeed * dt;
      const nz = (moveZ / moveLen) * botSpeed * dt;
      const r = 0.52;

      let nextX = THREE.MathUtils.clamp(this.group.position.x + nx, bounds.minX, bounds.maxX);
      let nextZ = THREE.MathUtils.clamp(this.group.position.z + nz, bounds.minZ, bounds.maxZ);

      for (const box of colliders) {
        if (
          nextX + r > box.minX &&
          nextX - r < box.maxX &&
          nextZ + r > box.minZ &&
          nextZ - r < box.maxZ
        ) {
          // Thử trượt theo X hoặc Z
          const prevX = this.group.position.x;
          const prevZ = this.group.position.z;
          const hitX =
            nextX + r > box.minX &&
            nextX - r < box.maxX &&
            prevZ + r > box.minZ &&
            prevZ - r < box.maxZ;
          if (hitX) nextX = prevX;
          const hitZ =
            nextX + r > box.minX &&
            nextX - r < box.maxX &&
            nextZ + r > box.minZ &&
            nextZ - r < box.maxZ;
          if (hitZ) nextZ = prevZ;
        }
      }

      // Nếu kẹt quá lâu, đổi waypoint
      if (
        Math.abs(nextX - this.group.position.x) < 0.002 &&
        Math.abs(nextZ - this.group.position.z) < 0.002 &&
        !this.hasLineOfSight
      ) {
        this.pickNextWaypoint();
      }

      this.group.position.x = nextX;
      this.group.position.z = nextZ;

      this.walkCycle += dt * 11;
      const swing = Math.sin(this.walkCycle) * 0.55;
      this.leftLegPivot.rotation.x = swing;
      this.rightLegPivot.rotation.x = -swing;
    } else {
      this.leftLegPivot.rotation.x *= 0.85;
      this.rightLegPivot.rotation.x *= 0.85;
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
      } else if (this.burstShotsRemaining <= 0) {
        // Bắn xong loạt đạn -> lập tức di chuyển ngang né đạn tiếp
        this.combatPhase = 'DODGE';
        this.combatPhaseTimer = 0.36 + Math.random() * 0.26;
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
