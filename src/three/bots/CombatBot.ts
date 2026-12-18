import * as THREE from 'three';
import type { BotDifficulty } from '../../state/controlSettingsStore';
import { disposeGroupResources } from '../character/materials';
import {
  buildTacticalSoldierParts,
  createSoldierMaterials,
  getWeaponGripPoints,
  pickRandomSoldierVariant,
  solveTwoBoneArmIK,
  type SoldierVariantId
} from '../character/TacticalSoldier';
import {
  computeBackwardFallQuaternion,
  CORPSE_LIFETIME_SEC,
  createKnockbackInit,
  setGroupOpacity,
  stepCorpseKnockback,
  type KnockbackInit
} from '../character/CorpsePhysics';
import { buildWeaponPart, type WeaponBuild } from '../character/parts/weapon';
import type { BoxCollider, LaneId } from '../maps/MapSchema';
import {
  computeSupportY,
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
export type BotTacticalRole = 'mid_duelist' | 'ambush' | 'lurker' | 'patrol';

/** Chiều cao bậc tối đa bot có thể tự bước lên/xuống mượt mà (map bậc chuẩn ~0.4m). */
const BOT_STEP_HEIGHT = 0.48;
/** Độ lệch hiển thị tối đa (m) khi nội suy bước bậc để tránh model trễ quá xa chân vật lý. */
const BOT_MAX_VISUAL_STEP_OFFSET = 0.65;

/** Ngân sách gọi A* findPath tối đa mỗi frame (tránh cả 19 bot tính đường cùng lúc gây giật). */
let framePathfindingBudget = 2;

export function resetBotFramePathBudget(maxPaths = 2): void {
  framePathfindingBudget = maxPaths;
}

export interface CombatActorView {
  id: string;
  team: BotTeam;
  position: THREE.Vector3;
  eyeHeight: number;
  alive: boolean;
  makingFootstepNoise?: boolean;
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
  public ffaMode = false;
  public awpOnlyMode = false;
  public infiniteAmmo = false;
  public invulnTimer = 0;
  public respawnTimer = 0;
  public readyToRespawn = false;
  private shieldGlowApplied = false;
  private ffaNoSightTimer = 0;
  public isMakingFootstepNoise = false;
  public steppedThisTick = false;
  private footstepTimer = 0.08 + Math.random() * 0.22;

  private zoneMaterials: Record<HitboxZone, THREE.MeshLambertMaterial>;
  private weaponBuild: WeaponBuild;
  private upperBodyGroup = new THREE.Group();
  private leftLegPivot = new THREE.Group();
  private rightLegPivot = new THREE.Group();
  private leftKneePivot!: THREE.Group;
  private rightKneePivot!: THREE.Group;
  private leftArmPivot!: THREE.Group;
  private rightArmPivot!: THREE.Group;
  private leftElbowPivot!: THREE.Group;
  private rightElbowPivot!: THREE.Group;
  private detailMeshes: THREE.Object3D[] = [];
  private currentLod = 0;

  private flashTimers: Record<HitboxZone, number> = {
    head: 0,
    chest: 0,
    stomach: 0,
    arm: 0,
    leg: 0
  };
  private fallProgress = 0;
  private deathTimer = 0;
  private corpseHidden = false;
  private deathYaw = 0;
  private deathKnockback: KnockbackInit | null = null;
  /** Hiệu ứng trúng đạn: chậm tốc độ di chuyển (tagging) & lệch tâm (aim punch) vài trăm ms */
  private hitTagTimer = 0;
  private hitAimPunchTimer = 0;

  // AI navigation & pathfinding state
  public assignedLane: LaneId;
  private readonly staggerIndex: number;
  private laneWaypoints: Record<LaneId, { ally: THREE.Vector3[]; enemy: THREE.Vector3[] }>;
  private waypointIndex = 0;
  private navPath: THREE.Vector3[] = [];
  private navPathIndex = 0;
  private repathTimer = 0;
  private combatElapsedSec = 0;
  private huntTargetId: string | null = null;

  // Anti-stuck tracking
  private stuckCheckTimer = 0.45;
  private lastProgressPos = new THREE.Vector3();
  private stuckCount = 0;
  private unstuckImpulseTimer = 0;
  private unstuckDirX = 0;
  private unstuckDirZ = 0;

  // Vision & combat state
  private difficulty: BotDifficulty = 'medium';
  private walkCycle = Math.random() * Math.PI * 2;
  private strafeDir = Math.random() > 0.5 ? 1 : -1;
  private botY = 0;
  /** Phần bù độ cao hiển thị (tách vật lý botY khỏi group.position.y để lên/xuống bậc thang mượt, không giật). */
  private visualStepOffset = 0;
  private verticalVel = 0;
  private isGrounded = true;
  private jumpCooldown = 0;
  private fireCooldown = 0.35 + Math.random() * 0.45;
  private visionCooldown: number;
  private cachedTarget: CombatActorView | null = null;
  private hasLineOfSight = false;
  private lastThreatPos: THREE.Vector3 | null = null;
  private pursueTimer = 0;
  /** Âm thanh nghe được (tiếng bước chân / tiếng súng) để đoán hướng & phục kích */
  private heardSoundPos: THREE.Vector3 | null = null;
  private heardSoundTimer = 0;
  private heardSoundKind: 'footstep' | 'gunshot' | null = null;
  /** Độ trễ phản xạ tự nhiên của người thật khi vừa thấy địch mới */
  private reactionTimer = 0;
  /** Vai trò chiến thuật mỗi round: núp chờ địch / đi nhẹ nghe dấu chân / đẩy đường */
  private tacticalRole: BotTacticalRole = 'patrol';
  private laneSlotIndex = 0;
  private midDuelSpot: THREE.Vector3 | null = null;
  private midDuckSpot: THREE.Vector3 | null = null;
  private midDuckTimer = 0;
  private midPeekTimer = 0;
  private midQuietTimer = 0;
  private midSpotInitialized = false;
  private personalPeekScale = 1.0;
  private personalAggression = 1.0;
  private ambushSpot: THREE.Vector3 | null = null;
  private ambushReady = false;
  private ambushHoldTimer = 0;
  private ambushPeekTimer = 0;
  private cornerPauseTimer = 0;
  private scanPhase = Math.random() * Math.PI * 2;
  private isSlowWalking = false;

  // Vũ khí, đạn, núp tường nạp đạn, ngồi ghì tâm & nhịp dừng bắn/né đạn
  private ammoInMag = 12;
  private reserveAmmo = 36;
  private isReloading = false;
  private reloadTimer = 0;
  private lootTargetPos: THREE.Vector3 | null = null;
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
    staggerIndex: number,
    difficulty: BotDifficulty = 'medium',
    variant?: SoldierVariantId
  ) {
    this.id = id;
    this.name = name;
    this.team = team;
    this.weaponId = 'classic';
    this.assignedLane = assignedLane;
    this.staggerIndex = staggerIndex;
    this.laneWaypoints = laneWaypoints;
    this.difficulty = difficulty;
    this.tacticalRole = this.pickTacticalRole(staggerIndex);
    this.visionCooldown = (staggerIndex % 10) * 0.032;
    this.repathTimer = (staggerIndex % 10) * 0.09;

    this.group.position.set(x, 0, z);
    this.group.rotation.y = rotY;
    this.lastProgressPos.set(x, 0, z);

    const isAlly = team === 'ally';
    const chosenVariant = variant ?? pickRandomSoldierVariant();
    const soldierMats = createSoldierMaterials(isAlly ? 'ally' : 'enemy', '#f1c27d', chosenVariant);
    this.zoneMaterials = soldierMats.zones;

    const parts = buildTacticalSoldierParts(soldierMats, (mesh, zone) => {
      mesh.userData.hitboxZone = zone;
      mesh.userData.combatBot = this;
    });
    this.detailMeshes = parts.detailMeshes;
    this.leftKneePivot = parts.leftKneePivot;
    this.rightKneePivot = parts.rightKneePivot;
    this.leftArmPivot = parts.leftArmGroup;
    this.rightArmPivot = parts.rightArmGroup;
    this.leftElbowPivot = parts.leftElbowPivot;
    this.rightElbowPivot = parts.rightElbowPivot;

    this.leftLegPivot.position.set(-0.12, 1.06, 0);
    this.leftLegPivot.add(parts.leftLegGroup);

    this.rightLegPivot.position.set(0.12, 1.06, 0);
    this.rightLegPivot.add(parts.rightLegGroup);

    parts.torsoGroup.position.set(0, 1.06, 0);
    parts.headGroup.position.set(0, 2.14, 0);
    parts.headGroup.scale.setScalar(0.5);

    // Hai tay giữ súng hướng về phía trước (+Z) bằng IK 2 xương khóa chặt vào báng & băng đạn/ốp lót
    parts.rightArmGroup.position.set(-0.28, 1.90, 0);
    parts.leftArmGroup.position.set(0.28, 1.90, 0);

    this.weaponBuild = buildWeaponPart(this.weaponId);
    this.attachWeaponMesh(this.weaponBuild);
    this.applyBotWeaponArmPose();

    this.upperBodyGroup.add(
      parts.torsoGroup,
      parts.rightArmGroup,
      parts.leftArmGroup,
      this.weaponBuild.group,
      parts.headGroup
    );

    this.group.add(this.leftLegPivot, this.rightLegPivot, this.upperBodyGroup);

    // Khởi tạo Round 1 với đúng $800 giống người chơi
    this.buyForRound({ allowSniper: false, roundNumber: 1, isMatchPoint: false });
    const initCfg = WEAPON_CONFIGS[this.weaponId];
    this.ammoInMag = initCfg.magazineSize;
    this.reserveAmmo = Math.max(0, initCfg.totalMagazines - 1) * initCfg.magazineSize;
  }

  private attachWeaponMesh(build: WeaponBuild): void {
    const isPistol =
      this.weaponId === 'classic' || this.weaponId === 'glock' || this.weaponId === 'eagle';
    const isHeavy = this.weaponId === 'odin';
    const isKnife = this.weaponId === 'knife';
    build.group.scale.setScalar(0.92);
    build.group.rotation.order = 'YXZ';
    if (isKnife) {
      build.group.position.set(-0.24, 1.62, 0.37);
      build.group.rotation.set(0.16, Math.PI + 0.18, -0.3);
    } else if (isPistol) {
      // Kê súng ngắn chếch sang vai phải & đẩy ra trước giáp, nghiêng nhẹ (tay phải nắm báng, tay trái bợ dưới băng đạn)
      build.group.position.set(-0.12, 1.72, 0.43);
      build.group.rotation.set(-0.02, Math.PI - 0.12, -0.14);
    } else if (isHeavy) {
      build.group.position.set(-0.19, 1.54, 0.39);
      build.group.rotation.set(-0.04, Math.PI - 0.22, -0.14);
    } else {
      // SMG / Rifle / Sniper: kê nghiêng về hõm vai phải, tránh xuyên thân
      build.group.position.set(-0.17, 1.68, 0.39);
      build.group.rotation.set(-0.06, Math.PI - 0.26, -0.22);
    }
    build.group.updateMatrix();
    build.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.castShadow = false;
    });
  }

  private applyBotWeaponArmPose(): void {
    const grips = getWeaponGripPoints(this.weaponId);
    const rTarget = grips.right.clone().applyMatrix4(this.weaponBuild.group.matrix);
    // Bot hướng +Z -> -X là bên phải, +X là bên trái
    solveTwoBoneArmIK(
      this.rightArmPivot,
      this.rightElbowPivot,
      this.rightArmPivot.position,
      rTarget,
      new THREE.Vector3(-1.0, -0.45, 0.05),
      false
    );
    if (grips.left) {
      const lTarget = grips.left.clone().applyMatrix4(this.weaponBuild.group.matrix);
      const isPistol =
        this.weaponId === 'classic' || this.weaponId === 'glock' || this.weaponId === 'eagle';
      solveTwoBoneArmIK(
        this.leftArmPivot,
        this.leftElbowPivot,
        this.leftArmPivot.position,
        lTarget,
        isPistol ? new THREE.Vector3(0.68, -0.82, 0.25) : new THREE.Vector3(1.0, -0.55, 0.28),
        false
      );
    } else {
      this.leftArmPivot.rotation.set(-0.38, -0.12, 0.18);
      this.leftElbowPivot.rotation.x = -0.72;
    }
  }

  public setWeapon(id: WeaponId): void {
    if (this.weaponId === id) return;
    this.weaponId = id;
    this.upperBodyGroup.remove(this.weaponBuild.group);
    this.weaponBuild.dispose();
    this.weaponBuild = buildWeaponPart(id);
    this.attachWeaponMesh(this.weaponBuild);
    this.weaponBuild.group.visible = this.currentLod < 2;
    this.upperBodyGroup.add(this.weaponBuild.group);
    this.applyBotWeaponArmPose();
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
   * Kịch bản mua đồ kinh tế chuẩn (KHÔNG random) cho Bot:
   * - Round 1 ($800 - Pistol): chia cố định Glock + giáp nhẹ / Classic + giáp nhẹ / Eagle.
   * - Match Point (1 trong 2 phe chạm 4 điểm): dồn toàn lực mua đồ mạnh nhất có thể (không eco).
   * - Round thường:
   *   + Full Buy (>= $3400): mua Rifle (Vandal/Phantom) + Giáp nặng $1000; tối đa 2 bot sniper mỗi phe mua AWP khi >= $4900.
   *   + Half Buy ($2800–$3399): bot thường mua Phantom + Giáp nhẹ; bot sniper (>= $2900) mua Scout + Giáp nặng.
   *   + Eco (< $2800): giữ lại tối thiểu $1500 (cộng $1900 tiền thua = $3400 Full Buy round sau),
   *     chỉ trích phần dư mua Glock / Giáp nhẹ rồi cầm lục tiết kiệm.
   */
  public buyForRound(options?: {
    allowSniper?: boolean;
    roundNumber?: number;
    isMatchPoint?: boolean;
  }): void {
    if (this.awpOnlyMode) {
      this.primaryWeapon = 'operator';
      this.maxArmor = 50;
      this.armor = 50;
      this.setWeapon('operator');
      const opCfg = WEAPON_CONFIGS.operator;
      this.ammoInMag = opCfg.magazineSize;
      this.reserveAmmo = Math.max(0, opCfg.totalMagazines - 1) * opCfg.magazineSize;
      return;
    }

    const allowSniper = options?.allowSniper ?? false;
    const roundNumber = options?.roundNumber ?? 1;
    const isMatchPoint = options?.isMatchPoint ?? false;

    const LIGHT_ARMOR_COST = 400;
    const HEAVY_ARMOR_COST = 1000;
    const ECO_SAVE_FLOOR = 1500; // $1500 + $1900 (thưởng thua) = $3400 -> đảm bảo Full Buy round sau

    const buyHeavyArmorIfPossible = () => {
      if (this.armor < 50 && this.creds >= HEAVY_ARMOR_COST) {
        this.creds -= HEAVY_ARMOR_COST;
        this.maxArmor = 50;
        this.armor = 50;
      }
    };
    const buyLightArmorIfNeeded = () => {
      if (this.armor < 25 && this.creds >= LIGHT_ARMOR_COST) {
        this.creds -= LIGHT_ARMOR_COST;
        this.maxArmor = 25;
        this.armor = 25;
      }
    };

    // 1. Round 1 ($800 Pistol Round) - kịch bản cố định theo vai trò bot
    if (roundNumber === 1 && !this.primaryWeapon) {
      const role = this.staggerIndex % 6;
      if (role === 0 && this.creds >= WEAPON_CONFIGS.eagle.price) {
        this.creds -= WEAPON_CONFIGS.eagle.price;
        this.sidearmWeapon = 'eagle';
      } else if (role <= 3 && this.creds >= WEAPON_CONFIGS.glock.price + LIGHT_ARMOR_COST) {
        this.creds -= WEAPON_CONFIGS.glock.price;
        this.sidearmWeapon = 'glock';
        buyLightArmorIfNeeded();
      } else {
        // Classic + Giáp nhẹ, để dành $400 cho round 2
        buyLightArmorIfNeeded();
      }
      this.setWeapon(this.sidearmWeapon);
      return;
    }

    // 2. Nếu bot sống sót từ round trước và đã có súng chính -> giữ súng, chỉ nạp thêm giáp
    if (this.primaryWeapon) {
      buyHeavyArmorIfPossible();
      buyLightArmorIfNeeded();
      this.setWeapon(this.primaryWeapon);
      return;
    }

    // 3. Match Point (round quyết định) -> Force Buy toàn lực, không tiết kiệm
    if (isMatchPoint) {
      if (allowSniper && this.creds >= WEAPON_CONFIGS.operator.price + LIGHT_ARMOR_COST) {
        this.creds -= WEAPON_CONFIGS.operator.price;
        this.primaryWeapon = 'operator';
      } else if (this.creds >= WEAPON_CONFIGS.vandal.price + HEAVY_ARMOR_COST) {
        this.creds -= WEAPON_CONFIGS.vandal.price;
        this.primaryWeapon = 'vandal';
      } else if (this.creds >= WEAPON_CONFIGS.phantom.price + LIGHT_ARMOR_COST) {
        this.creds -= WEAPON_CONFIGS.phantom.price;
        this.primaryWeapon = 'phantom';
      } else if (allowSniper && this.creds >= WEAPON_CONFIGS.scout.price + LIGHT_ARMOR_COST) {
        this.creds -= WEAPON_CONFIGS.scout.price;
        this.primaryWeapon = 'scout';
      } else if (this.creds >= WEAPON_CONFIGS.spectre.price + LIGHT_ARMOR_COST) {
        this.creds -= WEAPON_CONFIGS.spectre.price;
        this.primaryWeapon = 'spectre';
      }

      buyHeavyArmorIfPossible();
      buyLightArmorIfNeeded();

      if (!this.primaryWeapon && this.sidearmWeapon === 'classic') {
        if (this.creds >= WEAPON_CONFIGS.eagle.price) {
          this.creds -= WEAPON_CONFIGS.eagle.price;
          this.sidearmWeapon = 'eagle';
        } else if (this.creds >= WEAPON_CONFIGS.glock.price) {
          this.creds -= WEAPON_CONFIGS.glock.price;
          this.sidearmWeapon = 'glock';
        }
      }
      this.setWeapon(this.primaryWeapon ?? this.sidearmWeapon);
      return;
    }

    // 4. Round thường — phân tầng kinh tế rõ ràng: Full Buy / Half Buy / Eco
    if (this.creds >= 3400) {
      // FULL BUY (súng mạnh + giáp mạnh)
      if (allowSniper && this.creds >= WEAPON_CONFIGS.operator.price + LIGHT_ARMOR_COST) {
        this.creds -= WEAPON_CONFIGS.operator.price;
        this.primaryWeapon = 'operator';
      } else if (
        this.staggerIndex % 5 === 4 &&
        this.creds >= WEAPON_CONFIGS.odin.price + HEAVY_ARMOR_COST
      ) {
        this.creds -= WEAPON_CONFIGS.odin.price;
        this.primaryWeapon = 'odin';
      } else if (this.creds >= WEAPON_CONFIGS.vandal.price + HEAVY_ARMOR_COST) {
        // Đủ $3900+: luân phiên cố định Vandal / Phantom kèm Giáp nặng
        const rifle: WeaponId = this.staggerIndex % 2 === 0 ? 'vandal' : 'phantom';
        this.creds -= WEAPON_CONFIGS[rifle].price;
        this.primaryWeapon = rifle;
      } else {
        // $3400–$3899: Phantom ($2400) + Giáp nặng ($1000)
        this.creds -= WEAPON_CONFIGS.phantom.price;
        this.primaryWeapon = 'phantom';
      }
      buyHeavyArmorIfPossible();
      buyLightArmorIfNeeded();
    } else if (this.creds >= 2800) {
      // HALF BUY ($2800–$3399)
      if (allowSniper && this.creds >= WEAPON_CONFIGS.scout.price + HEAVY_ARMOR_COST) {
        // Tối đa 2 bot sniper: mua Scout ($1900) + Giáp nặng ($1000)
        this.creds -= WEAPON_CONFIGS.scout.price;
        this.primaryWeapon = 'scout';
        buyHeavyArmorIfPossible();
      } else {
        // Bot thường: Phantom ($2400) + Giáp nhẹ ($400)
        this.creds -= WEAPON_CONFIGS.phantom.price;
        this.primaryWeapon = 'phantom';
        buyLightArmorIfNeeded();
      }
    } else {
      // ECO ROUND (< $2800): để dành ít nhất $1500 cho round sau Full Buy ($3400+)
      // Chỉ dùng phần dư trên $1500 để mua Glock ($400) và/hoặc Giáp nhẹ ($400)
      let ecoBudget = Math.max(0, this.creds - ECO_SAVE_FLOOR);
      if (this.armor < 25 && ecoBudget >= LIGHT_ARMOR_COST) {
        this.creds -= LIGHT_ARMOR_COST;
        ecoBudget -= LIGHT_ARMOR_COST;
        this.maxArmor = 25;
        this.armor = 25;
      }
      if (this.sidearmWeapon === 'classic' && ecoBudget >= WEAPON_CONFIGS.glock.price) {
        this.creds -= WEAPON_CONFIGS.glock.price;
        this.sidearmWeapon = 'glock';
      }
    }

    this.setWeapon(this.primaryWeapon ?? this.sidearmWeapon);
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
    this.waypointIndex = THREE.MathUtils.clamp(this.waypointIndex, 0, path.length - 1);
  }

  /**
   * Gán đường + vai trò độc lập riêng cho từng bot mỗi round:
   * - 4 bot Mid cầm súng tầm xa: giữ vai trò `mid_duelist` với 4 vị trí núp & đọ súng tách biệt.
   * - Các bot cánh Trái / Phải: tách biệt hành vi giữa `ambush` (núp tường nghe dấu chân),
   *   `lurker` (đi chậm móc cánh) và `patrol` (đẩy cánh kiểm tra góc).
   */
  public assignTacticalAssignment(
    lane: LaneId,
    slotIndex: number,
    jumpToNearest = false
  ): void {
    this.laneSlotIndex = slotIndex;
    this.setLane(lane, jumpToNearest);
    this.personalPeekScale = 0.78 + Math.random() * 0.48;
    this.personalAggression = 0.82 + Math.random() * 0.36;

    this.midDuelSpot = null;
    this.midDuckSpot = null;
    this.midDuckTimer = 0;
    this.midPeekTimer = (1.8 + Math.random() * 1.4) * this.personalPeekScale;
    this.midQuietTimer = 0;
    this.midSpotInitialized = false;
    this.ambushSpot = null;
    this.ambushReady = false;
    this.ambushHoldTimer = 0;
    this.ambushPeekTimer = 0;
    this.cornerPauseTimer = 0;

    if (lane === 'mid') {
      this.tacticalRole = 'mid_duelist';
    } else {
      const flankRoles: BotTacticalRole[] = ['ambush', 'lurker', 'patrol'];
      this.tacticalRole = flankRoles[slotIndex % flankRoles.length];
    }
  }

  public resetForRound(
    x: number,
    z: number,
    rotY: number,
    lane?: LaneId,
    buyOptions?: { allowSniper?: boolean; roundNumber?: number; isMatchPoint?: boolean }
  ): void {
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
    this.deathTimer = 0;
    this.corpseHidden = false;
    this.deathKnockback = null;
    this.hitTagTimer = 0;
    this.hitAimPunchTimer = 0;
    this.group.visible = true;
    this.weaponBuild.group.visible = true;
    setGroupOpacity(this.group, 1);
    this.group.quaternion.identity();
    this.botY = 0;
    this.visualStepOffset = 0;
    this.verticalVel = 0;
    this.isGrounded = true;
    this.jumpCooldown = 0;
    this.group.position.set(x, 0, z);
    this.group.rotation.set(0, rotY, 0);
    this.lastProgressPos.set(x, 0, z);

    this.cachedTarget = null;
    this.hasLineOfSight = false;
    this.lastThreatPos = null;
    this.pursueTimer = 0;
    this.heardSoundPos = null;
    this.heardSoundTimer = 0;
    this.heardSoundKind = null;
    this.reactionTimer = 0;
    this.tacticalRole = this.pickTacticalRole(this.staggerIndex + Math.floor(Math.random() * 3));
    this.midDuelSpot = null;
    this.midDuckSpot = null;
    this.midDuckTimer = 0;
    this.midPeekTimer = 2.0 + Math.random() * 1.2;
    this.midQuietTimer = 0;
    this.midSpotInitialized = false;
    this.ambushSpot = null;
    this.ambushReady = false;
    this.ambushHoldTimer = 0;
    this.ambushPeekTimer = 0;
    this.cornerPauseTimer = 0;
    this.isSlowWalking = false;
    this.isMakingFootstepNoise = false;
    this.steppedThisTick = false;
    this.footstepTimer = 0.08 + Math.random() * 0.2;
    this.huntTargetId = null;
    this.combatElapsedSec = 0;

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
    this.buyForRound(buyOptions);
    const resetCfg = WEAPON_CONFIGS[this.weaponId];
    this.ammoInMag = resetCfg.magazineSize;
    this.reserveAmmo = Math.max(0, resetCfg.totalMagazines - 1) * resetCfg.magazineSize;
    this.lootTargetPos = null;
    this.applyCurrentWaypoint();
  }

  private setNavGoal(goalX: number, goalZ: number, navGrid: NavGrid, urgent = false): void {
    // Giới hạn số lần gọi A* findPath mỗi frame; bot không khẩn cấp chờ 1-2 frame sau rồi tính tiếp
    // nhưng vẫn giữ nguyên đường cũ (hoặc di chuyển thẳng tạm thời) để không bao giờ đứng im.
    if (!urgent && framePathfindingBudget <= 0) {
      this.repathTimer = Math.min(this.repathTimer, 0.05 + (this.staggerIndex % 4) * 0.02);
      if (this.navPath.length === 0) {
        this.navPath = [new THREE.Vector3(goalX, 0, goalZ)];
        this.navPathIndex = 0;
      }
      return;
    }
    if (framePathfindingBudget > 0) {
      framePathfindingBudget -= 1;
    }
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

  public setGunGameWeapon(weaponId: WeaponId, healFull = false): void {
    const cfg = WEAPON_CONFIGS[weaponId];
    if (cfg.slot === 'primary') {
      this.primaryWeapon = weaponId;
      this.sidearmWeapon = 'classic';
    } else if (cfg.slot === 'sidearm') {
      this.primaryWeapon = null;
      this.sidearmWeapon = weaponId;
    }
    if (this.weaponId !== weaponId) {
      this.setWeapon(weaponId);
    }
    this.ammoInMag = cfg.magazineSize;
    this.reserveAmmo = 999;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.fireCooldown = Math.max(this.fireCooldown, 0.4);
    if (healFull) {
      this.hp = this.maxHp;
      this.maxArmor = 50;
      this.armor = 50;
    }
  }

  public healFullForGunGame(): void {
    if (this.state !== 'ALIVE') return;
    this.hp = this.maxHp;
    this.maxArmor = 50;
    this.armor = 50;
  }

  public respawnForGunGame(
    x: number,
    z: number,
    rotY: number,
    weaponId: WeaponId,
    lane: LaneId
  ): void {
    this.ffaMode = true;
    this.infiniteAmmo = true;
    this.state = 'ALIVE';
    this.hp = this.maxHp;
    this.maxArmor = 50;
    this.armor = 50;
    this.invulnTimer = 3.0;
    this.respawnTimer = 0;
    this.readyToRespawn = false;
    this.fallProgress = 0;
    this.deathTimer = 0;
    this.corpseHidden = false;
    this.deathKnockback = null;
    this.hitTagTimer = 0;
    this.hitAimPunchTimer = 0;
    this.group.visible = true;
    this.weaponBuild.group.visible = true;
    setGroupOpacity(this.group, 1);
    this.group.quaternion.identity();
    this.botY = 0;
    this.visualStepOffset = 0;
    this.verticalVel = 0;
    this.isGrounded = true;
    this.jumpCooldown = 0;
    this.group.position.set(x, 0, z);
    this.group.rotation.set(0, rotY, 0);
    this.lastProgressPos.set(x, 0, z);

    this.cachedTarget = null;
    this.hasLineOfSight = false;
    this.lastThreatPos = null;
    this.pursueTimer = 0;
    this.heardSoundPos = null;
    this.heardSoundTimer = 0;
    this.heardSoundKind = null;
    this.reactionTimer = 0;
    this.tacticalRole = this.staggerIndex % 3 === 0 ? 'lurker' : 'patrol';
    this.midDuelSpot = null;
    this.midDuckSpot = null;
    this.midDuckTimer = 0;
    this.midPeekTimer = 0;
    this.midQuietTimer = 0;
    this.midSpotInitialized = false;
    this.ambushSpot = null;
    this.ambushReady = true;
    this.ambushHoldTimer = 0;
    this.ambushPeekTimer = 0;
    this.cornerPauseTimer = 0;
    this.isSlowWalking = false;
    this.isMakingFootstepNoise = false;
    this.steppedThisTick = false;
    this.footstepTimer = 0.08 + Math.random() * 0.2;
    this.huntTargetId = null;
    this.ffaNoSightTimer = 0;

    this.navPath = [];
    this.navPathIndex = 0;
    this.repathTimer = (this.staggerIndex % 6) * 0.05;
    this.stuckCheckTimer = 0.45;
    this.stuckCount = 0;
    this.unstuckImpulseTimer = 0;

    this.coverSpot = null;
    this.coverPathReady = false;
    this.combatPhase = 'DODGE';
    this.combatPhaseTimer = 0.25 + Math.random() * 0.3;
    this.burstShotsRemaining = 0;
    this.wantsCrouch = false;
    this.crouchAmount = 0;
    this.underFireTimer = 0;
    this.lootTargetPos = null;
    this.setLane(lane, true);
    this.setGunGameWeapon(weaponId, true);
    this.fireCooldown = 0.4 + Math.random() * 0.2;
  }

  private isHostileActor(actor: CombatActorView): boolean {
    if (!actor.alive || actor.id === this.id) return false;
    return this.ffaMode || actor.team !== this.team;
  }

  private pickHuntEnemy(actors: CombatActorView[]): CombatActorView | null {
    const aliveEnemies: CombatActorView[] = [];
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      if (this.isHostileActor(a)) {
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
    attackerPos?: THREE.Vector3,
    ignoreArmor = false
  ): BotHitResult {
    if (this.state !== 'ALIVE' || this.invulnTimer > 0) {
      return {
        killed: false,
        hpRemaining: this.hp,
        maxHp: this.maxHp,
        armorRemaining: this.armor,
        maxArmor: this.maxArmor,
        hpDamage: 0,
        armorDamage: 0
      };
    }

    let armorDamage = 0;
    let hpDamage = rawDamage;
    if (!ignoreArmor && this.armor > 0) {
      armorDamage = Math.min(this.armor, Math.round(rawDamage * 0.66));
      this.armor -= armorDamage;
      hpDamage = Math.max(1, rawDamage - armorDamage);
    }

    this.hp = Math.max(0, this.hp - hpDamage);
    this.flashTimers[zone] = 0.12;
    this.underFireTimer = 1.1;
    this.hitTagTimer = 0.28;
    this.hitAimPunchTimer = 0.30;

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
      this.deathTimer = 0;
      this.corpseHidden = false;
      this.deathYaw = this.group.rotation.y;
      const dirX = attackerPos ? this.group.position.x - attackerPos.x : undefined;
      const dirZ = attackerPos ? this.group.position.z - attackerPos.z : undefined;
      this.deathKnockback = createKnockbackInit(dirX, dirZ, this.deathYaw, zone === 'head');
      if (this.ffaMode) {
        this.respawnTimer = 3.0;
        this.readyToRespawn = false;
      }
      // Ẩn súng trên tay xác chết vì súng đã rơi ra đất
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

  private pickTacticalRole(seed: number): BotTacticalRole {
    const mod = ((seed % 3) + 3) % 3;
    if (mod === 0) return 'ambush';
    if (mod === 1) return 'lurker';
    return 'patrol';
  }

  /**
   * Tiếp nhận âm thanh tiếng súng hoặc bước chân chạy gần đó (không cho biết tọa độ tuyệt đối,
   * chỉ ước lượng vùng phát ra âm thanh như người thật nghe tai nghe).
   */
  public setDifficulty(difficulty: BotDifficulty): void {
    this.difficulty = difficulty;
  }

  public hearSound(x: number, z: number, kind: 'footstep' | 'gunshot'): void {
    if (this.state !== 'ALIVE') return;
    const dx = x - this.group.position.x;
    const dz = z - this.group.position.z;
    const dist = Math.hypot(dx, dz);
    const maxHearDist = kind === 'gunshot' ? 68 : 26;
    if (dist > maxHearDist) return;

    if (this.hasLineOfSight && this.cachedTarget) return;

    const jitter = kind === 'gunshot' ? 2.4 : 1.5;
    this.heardSoundPos = new THREE.Vector3(
      x + (Math.random() - 0.5) * jitter * 2,
      0,
      z + (Math.random() - 0.5) * jitter * 2
    );
    this.heardSoundKind = kind;
    this.heardSoundTimer = kind === 'footstep' ? 4.4 : 3.6;

    // Nếu đang núp tường chờ địch và nghe tiếng bước chân tiến tới gần (<= 13.5m) -> ló ra phục kích!
    if (this.ambushHoldTimer > 0 && kind === 'footstep' && dist <= 13.5) {
      this.ambushHoldTimer = 0;
      this.ambushPeekTimer = 2.6;
      this.repathTimer = 0;
    }
  }

  public static getWeaponValueScore(id: WeaponId | null): number {
    switch (id) {
      case 'operator':
        return 98;
      case 'vandal':
        return 94;
      case 'phantom':
        return 90;
      case 'odin':
        return 84;
      case 'scout':
        return 78;
      case 'spectre':
        return 62;
      case 'eagle':
        return 52;
      case 'glock':
        return 32;
      case 'classic':
        return 18;
      default:
        return 0;
    }
  }

  public getTotalAmmo(): number {
    return this.ammoInMag + this.reserveAmmo;
  }

  public isLowOnAmmo(): boolean {
    const cfg = WEAPON_CONFIGS[this.weaponId];
    if (!cfg || cfg.isMelee) return true;
    return this.getTotalAmmo() <= Math.max(8, Math.round(cfg.magazineSize * 0.85));
  }

  public isInActiveFirefight(): boolean {
    return this.hasLineOfSight && this.cachedTarget !== null && this.cachedTarget.alive;
  }

  public setLootTarget(pos: THREE.Vector3 | null): void {
    this.lootTargetPos = pos ? pos.clone() : null;
  }

  /**
   * Đánh giá bot có muốn nhặt khẩu súng rơi dưới đất hay không:
   * 1) Súng rơi ngon hơn súng đang có cùng ô (hoặc chưa có súng dài Ô 3)
   * 2) Súng đang cầm gần hết đạn và súng dưới đất còn nhiều đạn hơn
   */
  public wantsDroppedWeapon(
    weaponId: WeaponId,
    slot: 'sidearm' | 'primary',
    droppedTotalAmmo: number
  ): boolean {
    if (this.ffaMode || this.awpOnlyMode || this.state !== 'ALIVE' || droppedTotalAmmo < 4) return false;
    const droppedScore = CombatBot.getWeaponValueScore(weaponId);

    if (slot === 'primary') {
      const curScore = CombatBot.getWeaponValueScore(this.primaryWeapon);
      if (droppedScore > curScore) return true;
      if (this.isLowOnAmmo() && droppedTotalAmmo > this.getTotalAmmo() + 4) return true;
      return false;
    }

    const curSidearmScore = CombatBot.getWeaponValueScore(this.sidearmWeapon);
    if (!this.primaryWeapon && droppedScore > curSidearmScore) return true;
    if (this.isLowOnAmmo() && droppedTotalAmmo > this.getTotalAmmo() + 4) return true;
    return false;
  }

  /**
   * Bot nhặt khẩu súng rơi dưới đất, trả về khẩu cũ cùng ô (nếu có) để rơi lại xuống đất.
   * Áp dụng độ trễ kéo cò 0.4s sau khi đổi súng giống người chơi.
   */
  public equipLootedWeapon(
    weaponId: WeaponId,
    slot: 'sidearm' | 'primary',
    ammoInMag: number,
    reserveAmmo: number
  ): { weaponId: WeaponId; ammoInMag: number; reserveAmmo: number } | null {
    let oldDrop: { weaponId: WeaponId; ammoInMag: number; reserveAmmo: number } | null = null;
    if (slot === 'primary' && this.primaryWeapon) {
      const oldCfg = WEAPON_CONFIGS[this.primaryWeapon];
      const wasHoldingOld = this.weaponId === this.primaryWeapon;
      oldDrop = {
        weaponId: this.primaryWeapon,
        ammoInMag: wasHoldingOld ? this.ammoInMag : oldCfg.magazineSize,
        reserveAmmo: wasHoldingOld
          ? this.reserveAmmo
          : Math.max(0, oldCfg.totalMagazines - 1) * oldCfg.magazineSize
      };
    } else if (slot === 'sidearm' && this.sidearmWeapon) {
      const oldCfg = WEAPON_CONFIGS[this.sidearmWeapon];
      const wasHoldingOld = this.weaponId === this.sidearmWeapon;
      oldDrop = {
        weaponId: this.sidearmWeapon,
        ammoInMag: wasHoldingOld ? this.ammoInMag : oldCfg.magazineSize,
        reserveAmmo: wasHoldingOld
          ? this.reserveAmmo
          : Math.max(0, oldCfg.totalMagazines - 1) * oldCfg.magazineSize
      };
    }

    if (slot === 'primary') {
      this.primaryWeapon = weaponId;
    } else {
      this.sidearmWeapon = weaponId;
    }

    if (slot === 'primary' || !this.primaryWeapon || this.isLowOnAmmo()) {
      this.setWeapon(weaponId);
      this.ammoInMag = ammoInMag;
      this.reserveAmmo = reserveAmmo;
      this.isReloading = false;
      this.reloadTimer = 0;
      this.fireCooldown = Math.max(this.fireCooldown, 0.4);
    }

    this.lootTargetPos = null;
    return oldDrop;
  }

  public getDropWeaponInfo(): { weaponId: WeaponId; ammoInMag: number; reserveAmmo: number } | null {
    const dropId: WeaponId =
      this.weaponId !== 'knife'
        ? this.weaponId
        : (this.primaryWeapon ?? this.sidearmWeapon);
    const cfg = WEAPON_CONFIGS[dropId];
    if (!cfg || cfg.isMelee) return null;
    const ammoInMag = Math.max(0, Math.min(cfg.magazineSize, this.ammoInMag));
    const reserveAmmo = Math.max(0, this.reserveAmmo);
    return { weaponId: dropId, ammoInMag, reserveAmmo };
  }

  public getEyeHeight(): number {
    return this.group.position.y + (2.16 - 0.44 * this.crouchAmount);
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
    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    }
    const shieldPulseHex =
      this.invulnTimer > 0
        ? Math.sin(this.invulnTimer * 18) > 0
          ? 0x0ea5e9
          : 0x0369a1
        : 0x000000;
    (Object.keys(this.flashTimers) as HitboxZone[]).forEach((zone) => {
      if (this.flashTimers[zone] > 0) {
        this.flashTimers[zone] = Math.max(0, this.flashTimers[zone] - dt);
        this.zoneMaterials[zone].emissive.setHex(
          this.flashTimers[zone] > 0 ? 0xffffff : shieldPulseHex
        );
      } else if (this.invulnTimer > 0 || this.shieldGlowApplied) {
        this.zoneMaterials[zone].emissive.setHex(shieldPulseHex);
      }
    });
    this.shieldGlowApplied = this.invulnTimer > 0;

    this.steppedThisTick = false;
    if (this.state === 'DEAD') {
      this.isMakingFootstepNoise = false;
      this.deathTimer += dt;
      if (this.ffaMode && !this.readyToRespawn) {
        this.respawnTimer = Math.max(0, this.respawnTimer - dt);
        if (this.respawnTimer <= 0) {
          this.readyToRespawn = true;
        }
      }
      this.fallProgress = Math.min(1, this.fallProgress + dt * 6.5);
      if (this.deathKnockback) {
        stepCorpseKnockback(this.group.position, this.deathKnockback, dt, colliders, 0.2);
        computeBackwardFallQuaternion(
          this.deathYaw,
          this.deathKnockback.dirX,
          this.deathKnockback.dirZ,
          this.fallProgress,
          this.group.quaternion
        );
      } else {
        this.group.rotation.x = -(Math.PI / 2) * this.fallProgress;
        this.group.position.y = 0.2 * this.fallProgress;
      }

      if (this.deathTimer >= CORPSE_LIFETIME_SEC) {
        if (!this.corpseHidden) {
          this.corpseHidden = true;
          this.group.visible = false;
        }
      } else if (this.deathTimer >= 0.85) {
        const fadeT = (this.deathTimer - 0.85) / (CORPSE_LIFETIME_SEC - 0.85);
        setGroupOpacity(this.group, 1 - fadeT);
      }
      return null;
    }

    if (this.underFireTimer > 0) {
      this.underFireTimer = Math.max(0, this.underFireTimer - dt);
    }
    if (this.hitTagTimer > 0) {
      this.hitTagTimer = Math.max(0, this.hitTagTimer - dt);
    }
    if (this.hitAimPunchTimer > 0) {
      this.hitAimPunchTimer = Math.max(0, this.hitAimPunchTimer - dt);
    }
    if (this.pursueTimer > 0) {
      this.pursueTimer = Math.max(0, this.pursueTimer - dt);
      if (this.pursueTimer <= 0) {
        this.lastThreatPos = null;
      }
    }
    if (this.heardSoundTimer > 0) {
      this.heardSoundTimer = Math.max(0, this.heardSoundTimer - dt);
      if (this.heardSoundTimer <= 0) {
        this.heardSoundPos = null;
        this.heardSoundKind = null;
      }
    }
    if (this.reactionTimer > 0) {
      this.reactionTimer = Math.max(0, this.reactionTimer - dt);
    }
    if (this.ambushHoldTimer > 0) {
      this.ambushHoldTimer = Math.max(0, this.ambushHoldTimer - dt);
    }
    if (this.ambushPeekTimer > 0) {
      this.ambushPeekTimer = Math.max(0, this.ambushPeekTimer - dt);
    }
    if (this.cornerPauseTimer > 0) {
      this.cornerPauseTimer = Math.max(0, this.cornerPauseTimer - dt);
    }
    if (this.midDuckTimer > 0) {
      this.midDuckTimer = Math.max(0, this.midDuckTimer - dt);
    }
    if (this.midPeekTimer > 0) {
      this.midPeekTimer = Math.max(0, this.midPeekTimer - dt);
    }
    this.scanPhase += dt * (1.25 + (this.staggerIndex % 5) * 0.14);
    if (this.unstuckImpulseTimer > 0) {
      this.unstuckImpulseTimer = Math.max(0, this.unstuckImpulseTimer - dt);
    }
    if (canShoot) {
      this.combatElapsedSec += dt;
    }

    const weaponCfg = WEAPON_CONFIGS[this.weaponId];

    // Xử lý đếm ngược nạp đạn (trừ đúng vào đạn dự trữ; chế độ Tăng Cấp giữ đạn dự trữ vô hạn)
    if (this.isReloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.isReloading = false;
        if (this.infiniteAmmo) {
          this.ammoInMag = weaponCfg.magazineSize;
          this.reserveAmmo = 999;
        } else {
          const needed = Math.max(0, weaponCfg.magazineSize - this.ammoInMag);
          const toLoad = Math.min(needed, this.reserveAmmo);
          this.ammoInMag += toLoad;
          this.reserveAmmo -= toLoad;
        }
        this.coverSpot = null;
        this.coverPathReady = false;
        this.combatPhase = 'DODGE';
        this.combatPhaseTimer = 0.3 + Math.random() * 0.3;
        this.repathTimer = 0;
      }
    }

    if (
      canShoot &&
      !this.infiniteAmmo &&
      !this.awpOnlyMode &&
      this.ammoInMag <= 0 &&
      this.reserveAmmo <= 0 &&
      this.weaponId === this.primaryWeapon
    ) {
      const sideCfg = WEAPON_CONFIGS[this.sidearmWeapon];
      this.setWeapon(this.sidearmWeapon);
      this.ammoInMag = sideCfg.magazineSize;
      this.reserveAmmo = Math.max(0, sideCfg.totalMagazines - 1) * sideCfg.magazineSize;
      this.isReloading = false;
      this.fireCooldown = Math.max(this.fireCooldown, 0.4);
    }

    // 1. Quét tầm nhìn giới hạn góc nhìn FOV (~118° phía trước mặt) + nghe tiếng bước chân chạy gần
    if (!canShoot) {
      this.cachedTarget = null;
      this.hasLineOfSight = false;
    } else {
      this.visionCooldown -= dt;
      if (this.visionCooldown <= 0) {
        // Giãn chu kỳ quét tầm nhìn (~3 Hz, lệch pha theo staggerIndex) để giảm tải CPU LOS khi đấu 10v10
        this.visionCooldown = 0.28 + (this.staggerIndex % 5) * 0.025;
        const prevTargetId = this.cachedTarget?.id ?? null;
        this.cachedTarget = null;
        this.hasLineOfSight = false;

        const maxVision = 145;
        const maxVisionSq = maxVision * maxVision;
        const myEyeY = this.getEyeHeight();
        const myX = this.group.position.x;
        const myZ = this.group.position.z;
        const faceX = Math.sin(this.group.rotation.y);
        const faceZ = Math.cos(this.group.rotation.y);
        const minFovCos = this.difficulty === 'hard' ? 0.45 : 0.52;

        let bestScore = maxVision;

        for (let i = 0; i < actors.length; i++) {
          const actor = actors[i];
          if (!this.isHostileActor(actor)) continue;

          const dx = actor.position.x - myX;
          const dz = actor.position.z - myZ;
          const distSq = dx * dx + dz * dz;
          if (distSq > maxVisionSq) continue;

          const dist = Math.sqrt(distSq);

          // Nghe tiếng bước chân chạy gần (<= 24m) kể cả khi địch ở sau tường/sau lưng
          if (actor.makingFootstepNoise && dist <= 24) {
            this.hearSound(actor.position.x, actor.position.z, 'footstep');
          }

          // Kiểm tra góc nhìn FOV ~118° phía trước mặt (trừ trường hợp áp sát < 2.6m hoặc đang khóa mục tiêu cũ)
          const invDist = dist > 0.01 ? 1 / dist : 1;
          const dot = (dx * faceX + dz * faceZ) * invDist;
          const inFov =
            dot >= minFovCos ||
            dist < 2.6 ||
            (actor.id === prevTargetId && dot >= 0.1);
          if (!inFov) continue;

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
          // Ở xa (> 45m) chỉ cần kiểm tra tia mắt để giảm một nửa số lần gọi hasLineOfSight3D
          const chestVisible =
            eyeVisible ||
            (dist <= 45 &&
              hasLineOfSight3D(
                myX,
                myEyeY,
                myZ,
                actor.position.x,
                Math.max(1.1, actor.eyeHeight - 0.55),
                actor.position.z,
                colliders
              ));

          if (chestVisible) {
            bestScore = score;
            this.cachedTarget = actor;
            this.hasLineOfSight = true;
            if (this.lastThreatPos) {
              this.lastThreatPos.copy(actor.position);
            } else {
              this.lastThreatPos = actor.position.clone();
            }
            this.pursueTimer = 4.5;
          }
        }

        // Độ trễ phản xạ nhẹ nhàng hơn để bot bắn tự nhiên, không xử lý quá gắt
        if (this.cachedTarget && this.cachedTarget.id !== prevTargetId) {
          const wasPreAiming = this.ambushHoldTimer > 0 || this.ambushPeekTimer > 0;
          if (this.difficulty === 'hard') {
            this.reactionTimer = wasPreAiming
              ? 0.16 + Math.random() * 0.1
              : 0.24 + Math.random() * 0.16;
          } else {
            this.reactionTimer = wasPreAiming
              ? 0.26 + Math.random() * 0.14
              : 0.36 + Math.random() * 0.22;
          }
        }
      } else if (this.cachedTarget && !this.cachedTarget.alive) {
        this.cachedTarget = null;
        this.hasLineOfSight = false;
        this.visionCooldown = 0;
      }
    }

    // Hết đạn trong băng & còn đạn dự trữ -> nạp đạn & tìm vật che chắn nếu đang nguy hiểm
    if (canShoot && this.ammoInMag <= 0 && this.reserveAmmo > 0 && !this.isReloading) {
      this.isReloading = true;
      this.reloadTimer = weaponCfg.reloadSeconds;
      this.combatPhase = 'RETREAT_RELOAD';
      this.coverSpot = null;
      this.coverPathReady = false;
    }

    // 2. Logic di chuyển chiến thuật (BUY_PHASE / Núp tường nạp đạn / Đấu súng / Truy tìm địch bằng A*)
    let moveX = 0;
    let moveZ = 0;
    let botSpeed = 6.5 * weaponCfg.moveSpeedMultiplier;
    if (this.hitTagTimer > 0) {
      // Bị trúng đạn -> di chuyển chậm rõ rệt trong ~280ms
      botSpeed *= 0.38;
    }
    let isStoppedToShoot = false;
    let wantsToMove = false;
    this.wantsCrouch = false;
    this.isSlowWalking = false;

    if (!canShoot) {
      // BUY_PHASE: tản ra gọn gàng ngay sau hàng rào cổng theo từng vị trí tách biệt (không dồn cục)
      const firstWp = this.getLanePath(this.assignedLane)[0];
      const slotSpread =
        this.assignedLane === 'mid'
          ? (this.laneSlotIndex - 1.5) * 2.2
          : (this.laneSlotIndex - 1) * 3.0;
      const baseGateX = firstWp ? firstWp.x : 0;
      const gateX = THREE.MathUtils.clamp(baseGateX + slotSpread, bounds.minX + 1.5, bounds.maxX - 1.5);
      const refZ = firstWp ? Math.abs(firstWp.z) + 6.5 : Math.abs(bounds.maxZ) - 8;
      const depthJitter = (this.laneSlotIndex % 2) * 1.6;
      const gateZ =
        this.team === 'ally'
          ? Math.min(bounds.maxZ - 2.5, refZ + depthJitter)
          : Math.max(bounds.minZ + 2.5, -(refZ + depthJitter));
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
            botSpeed = 7.0 * weaponCfg.moveSpeedMultiplier;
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
      this.ffaNoSightTimer = 0;
      const dx = this.cachedTarget.position.x - this.group.position.x;
      const dz = this.cachedTarget.position.z - this.group.position.z;
      const dist = Math.hypot(dx, dz);

      // Xoay mặt (+Z) về hướng kẻ địch (Khó xoay tâm nhạy hơn)
      this.rotateYawToward(Math.atan2(dx, dz), this.difficulty === 'hard' ? 16 : 12.5, dt);

      // Chuyển đổi luân phiên: Di chuyển né đạn (DODGE) <-> Dừng lại bắn / ngồi ghì tâm (SHOOT_STOP)
      this.combatPhaseTimer -= dt;
      if (this.combatPhaseTimer <= 0) {
        if (this.combatPhase === 'DODGE') {
          this.combatPhase = 'SHOOT_STOP';
          const isSingleShotWeapon =
            this.weaponId === 'operator' ||
            this.weaponId === 'scout' ||
            this.weaponId === 'eagle';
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

      if (this.tacticalRole === 'mid_duelist') {
        this.midQuietTimer = 0;
      }

      // Nếu bot Mid vừa trúng đạn hoặc hết nhịp peek -> chủ động thụt về núp tường rồi mới ló ra đọ súng tiếp
      if (
        this.tacticalRole === 'mid_duelist' &&
        this.midDuckTimer <= 0 &&
        (this.underFireTimer > 0.65 || this.midPeekTimer <= 0) &&
        Math.random() < 0.08 * (dt * 60)
      ) {
        const cover = navGrid.findCoverSpot(
          this.group.position.x,
          this.group.position.z,
          this.cachedTarget.position.x,
          this.cachedTarget.position.z,
          1.4,
          11.0
        );
        if (cover) {
          this.midDuckSpot = cover;
          this.midDuckTimer = (1.2 + Math.random() * 1.4) * this.personalPeekScale;
          this.midPeekTimer = (2.0 + Math.random() * 1.5) * this.personalPeekScale;
          this.setNavGoal(cover.x, cover.z, navGrid);
        }
      }

      if (this.midDuckTimer > 0 && this.midDuckSpot) {
        const distDuck = Math.hypot(
          this.midDuckSpot.x - this.group.position.x,
          this.midDuckSpot.z - this.group.position.z
        );
        if (distDuck > 1.0 && this.navPathIndex < this.navPath.length) {
          wantsToMove = true;
          const step = this.advanceNavPath();
          if (!step.arrived) {
            moveX = step.moveX;
            moveZ = step.moveZ;
          }
        } else {
          this.wantsCrouch = true;
        }
      } else if (this.combatPhase === 'SHOOT_STOP') {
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
        const idealMin =
          this.weaponId === 'operator' ? 18 : this.weaponId === 'scout' ? 14 : 7;
        const idealMax =
          this.weaponId === 'operator'
            ? 44
            : this.weaponId === 'scout'
            ? 38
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
      // KHÔNG THẤY ĐỊCH -> Hành vi tự nhiên: Núp tường nghe dấu chân / Đi chậm kiểm tra góc / Tuần tra
      this.combatPhase = 'DODGE';
      this.combatPhaseTimer = 0.25;
      this.repathTimer -= dt;
      if (this.ffaMode) {
        this.ffaNoSightTimer += dt;
      }

      let aliveEnemiesCount = 0;
      for (let i = 0; i < actors.length; i++) {
        if (this.isHostileActor(actors[i])) aliveEnemiesCount++;
      }

      // Chỉ kích hoạt dọn map cuối round (>= 70s & còn <= 3 địch) hoặc FFA lâu không gặp địch (> 8.5s)
      const lateRoundCleanup = this.ffaMode
        ? this.ffaNoSightTimer >= 8.5
        : this.combatElapsedSec >= 70 && aliveEnemiesCount <= 3;
      const enemyForwardDirZ = this.team === 'ally' ? -1 : 1;
      const halfZ = Math.max(30, Math.abs(bounds.maxZ));

      // Ưu tiên chạy tới lượm súng ngon hơn / súng còn đạn khi ở gần và không vướng giao tranh trực tiếp
      if (this.lootTargetPos && !lateRoundCleanup) {
        wantsToMove = true;
        if (this.repathTimer <= 0 || this.navPathIndex >= this.navPath.length) {
          this.repathTimer = 0.8 + (this.staggerIndex % 4) * 0.08;
          this.setNavGoal(this.lootTargetPos.x, this.lootTargetPos.z, navGrid);
        }
        const step = this.advanceNavPath();
        if (!step.arrived) {
          moveX = step.moveX;
          moveZ = step.moveZ;
          this.rotateYawToward(Math.atan2(moveX, moveZ), 10, dt);
        }
      } else if (this.tacticalRole === 'mid_duelist' && !lateRoundCleanup) {
        this.midQuietTimer += dt;
        const teamSign = this.team === 'ally' ? 1 : -1;

        if (!this.midSpotInitialized) {
          this.midSpotInitialized = true;
          const midPath = this.getLanePath('mid');
          // 4 bot Mid chia 4 độ sâu & lệch mép Trái/Phải khác nhau để không đứng chồng nhau
          const slotDepthRatios = [0.22, 0.34, 0.44, 0.56];
          const depthRatio = slotDepthRatios[this.laneSlotIndex % slotDepthRatios.length];
          const baseZ = teamSign * Math.max(8, halfZ * (1 - depthRatio * 1.15));
          const sideSign = this.laneSlotIndex % 2 === 0 ? -1 : 1;
          const baseX = sideSign * (1.2 + (this.laneSlotIndex % 3) * 0.55);
          const candidate =
            midPath.length > 0
              ? navGrid.snapToWalkable(baseX, baseZ)
              : navGrid.snapToWalkable(0, baseZ);
          this.midDuelSpot = new THREE.Vector3(candidate.x, 0, candidate.z);
          this.setNavGoal(this.midDuelSpot.x, this.midDuelSpot.z, navGrid);
        }

        // Nếu Mid yên ắng lâu (> 15-26s tùy tính cách từng bot) -> chủ động xoay cánh móc lốp!
        const rotateThreshold = (16 + (this.laneSlotIndex % 4) * 2.5) / this.personalAggression;
        if (this.midQuietTimer >= rotateThreshold && !this.heardSoundPos && !this.lastThreatPos) {
          const flankChoice: LaneId = this.laneSlotIndex % 2 === 0 ? 'left' : 'right';
          this.assignTacticalAssignment(flankChoice, this.laneSlotIndex, true);
        } else if (this.midDuckTimer > 0 && this.midDuckSpot) {
          // Đang thụt về núp sau tường hồi nhịp rồi mới ló ra đọ súng lại
          const distDuck = Math.hypot(
            this.midDuckSpot.x - this.group.position.x,
            this.midDuckSpot.z - this.group.position.z
          );
          if (distDuck > 1.0 && this.navPathIndex < this.navPath.length) {
            wantsToMove = true;
            const step = this.advanceNavPath();
            if (!step.arrived) {
              moveX = step.moveX;
              moveZ = step.moveZ;
            }
          } else {
            wantsToMove = false;
            this.wantsCrouch = true;
            this.rotateYawToward(this.team === 'ally' ? Math.PI : 0, 7, dt);
          }
        } else if (this.midDuelSpot) {
          const distSpot = Math.hypot(
            this.midDuelSpot.x - this.group.position.x,
            this.midDuelSpot.z - this.group.position.z
          );
          if (distSpot > 1.6) {
            wantsToMove = true;
            if (this.repathTimer <= 0 || this.navPathIndex >= this.navPath.length) {
              this.repathTimer = 0.85 + Math.random() * 0.3;
              this.setNavGoal(this.midDuelSpot.x, this.midDuelSpot.z, navGrid);
            }
            const step = this.advanceNavPath();
            if (!step.arrived) {
              moveX = step.moveX;
              moveZ = step.moveZ;
              this.rotateYawToward(Math.atan2(moveX, moveZ), 9, dt);
            }
          } else {
            // Đã tới vị trí kê Mid: chủ động kê tâm / strafe nhẹ ló mặt rồi lại thụt vào núp
            if (this.midPeekTimer <= 0) {
              const threatZ = this.group.position.z - teamSign * 24;
              const cover = navGrid.findCoverSpot(
                this.group.position.x,
                this.group.position.z,
                0,
                threatZ,
                1.4,
                10.0
              );
              if (cover) {
                this.midDuckSpot = cover;
                this.midDuckTimer = (1.4 + Math.random() * 1.6) * this.personalPeekScale;
                this.setNavGoal(cover.x, cover.z, navGrid);
              }
              this.midPeekTimer = (2.2 + Math.random() * 1.8) * this.personalPeekScale;
            } else {
              wantsToMove = false;
              this.wantsCrouch =
                this.weaponId === 'operator' ||
                this.weaponId === 'scout' ||
                this.weaponId === 'vandal' ||
                this.laneSlotIndex % 2 === 1;
              let watchYaw = this.team === 'ally' ? Math.PI : 0;
              if (this.heardSoundPos) {
                watchYaw = Math.atan2(
                  this.heardSoundPos.x - this.group.position.x,
                  this.heardSoundPos.z - this.group.position.z
                );
              } else {
                watchYaw += Math.sin(this.scanPhase) * 0.24;
              }
              this.rotateYawToward(watchYaw, 8, dt);
            }
          }
        }
      }

      // A. Vai trò AMBUSH (Núp tường chờ nghe dấu chân địch rồi ló ra bắn)
      if (
        this.tacticalRole === 'ambush' &&
        !this.ambushReady &&
        this.combatElapsedSec >= 2.5 &&
        Math.abs(this.group.position.z) <= halfZ * 0.72 &&
        !lateRoundCleanup
      ) {
        const threatGuessZ = this.group.position.z + enemyForwardDirZ * 18;
        const foundCover = navGrid.findCoverSpot(
          this.group.position.x,
          this.group.position.z,
          this.group.position.x,
          threatGuessZ,
          1.6,
          12.0
        );
        this.ambushReady = true;
        if (foundCover) {
          this.ambushSpot = foundCover;
          this.ambushHoldTimer = (6.5 + Math.random() * 6.0) * this.personalPeekScale;
          this.setNavGoal(foundCover.x, foundCover.z, navGrid);
        }
      }

      if ((this.lootTargetPos || this.tacticalRole === 'mid_duelist') && !lateRoundCleanup) {
        // Đã xử lý hoàn toàn ở khối lượm súng / A0 phía trên
      } else if (this.ambushHoldTimer > 0 && this.ambushSpot && !lateRoundCleanup) {
        const distAmbush = Math.hypot(
          this.ambushSpot.x - this.group.position.x,
          this.ambushSpot.z - this.group.position.z
        );
        if (distAmbush > 1.0 && this.navPathIndex < this.navPath.length) {
          wantsToMove = true;
          this.isSlowWalking = distAmbush < 5.5;
          const step = this.advanceNavPath();
          if (!step.arrived) {
            moveX = step.moveX;
            moveZ = step.moveZ;
          }
        } else {
          // Ngồi núp sau tường im lặng chờ tiếng bước chân địch tiến vào tầm phục kích
          wantsToMove = false;
          this.wantsCrouch = true;
          let watchYaw = this.team === 'ally' ? Math.PI : 0;
          if (this.heardSoundPos) {
            watchYaw = Math.atan2(
              this.heardSoundPos.x - this.group.position.x,
              this.heardSoundPos.z - this.group.position.z
            );
          } else {
            watchYaw += Math.sin(this.scanPhase) * 0.42;
          }
          this.rotateYawToward(watchYaw, 6, dt);
        }
      } else if (this.cornerPauseTimer > 0 && !this.heardSoundPos && !this.lastThreatPos) {
        // Dừng nhẹ ở góc kiểm tra địch như người thật
        wantsToMove = false;
        const baseYaw = this.team === 'ally' ? Math.PI : 0;
        this.rotateYawToward(baseYaw + Math.sin(this.scanPhase * 1.4) * 0.65, 5.5, dt);
      } else {
        wantsToMove = true;

        // Ưu tiên 1: Truy đuổi vị trí địch vừa thấy
        if (this.pursueTimer > 0 && this.lastThreatPos) {
          this.isSlowWalking = this.tacticalRole === 'lurker';
          const distThreat = Math.hypot(
            this.lastThreatPos.x - this.group.position.x,
            this.lastThreatPos.z - this.group.position.z
          );
          if (distThreat < 2.2) {
            this.pursueTimer = 0;
            this.lastThreatPos = null;
            this.cornerPauseTimer = 0.9 + Math.random() * 0.7;
            this.repathTimer = 0;
          } else if (this.repathTimer <= 0 || this.navPathIndex >= this.navPath.length) {
            this.repathTimer = 1.25 + Math.random() * 0.35;
            this.setNavGoal(this.lastThreatPos.x, this.lastThreatPos.z, navGrid);
          }
        } else if (this.heardSoundTimer > 0 && this.heardSoundPos) {
          // Ưu tiên 2: Dò theo tiếng bước chân / tiếng súng vừa nghe được
          const distSound = Math.hypot(
            this.heardSoundPos.x - this.group.position.x,
            this.heardSoundPos.z - this.group.position.z
          );
          this.isSlowWalking =
            this.tacticalRole !== 'patrol' ||
            (this.heardSoundKind === 'footstep' && distSound < 15);
          if (distSound < 2.8) {
            this.heardSoundTimer = 0;
            this.heardSoundPos = null;
            this.cornerPauseTimer = 1.1 + Math.random() * 0.9;
            this.repathTimer = 0;
          } else if (this.repathTimer <= 0 || this.navPathIndex >= this.navPath.length) {
            this.repathTimer = 1.3 + Math.random() * 0.35;
            this.setNavGoal(this.heardSoundPos.x, this.heardSoundPos.z, navGrid);
          }
        } else if (lateRoundCleanup) {
          // Ưu tiên 3 (chỉ cuối round): dò tìm nốt địch còn sống
          this.isSlowWalking = this.tacticalRole === 'lurker';
          if (this.repathTimer <= 0 || this.navPathIndex >= this.navPath.length) {
            const huntTarget = this.pickHuntEnemy(actors);
            this.repathTimer = 1.6 + Math.random() * 0.45;
            if (huntTarget) {
              this.setNavGoal(huntTarget.position.x, huntTarget.position.z, navGrid);
            }
          }
        } else {
          // Tuần tra theo đường; lurker đi chậm (không phát tiếng bước chân) nghe động tĩnh
          if (this.tacticalRole === 'lurker' && Math.abs(this.group.position.z) < halfZ * 0.78) {
            this.isSlowWalking = true;
          }
          const lanePath = this.getLanePath(this.assignedLane);
          const targetWp = lanePath[THREE.MathUtils.clamp(this.waypointIndex, 0, lanePath.length - 1)];
          const distWp = Math.hypot(
            targetWp.x - this.group.position.x,
            targetWp.z - this.group.position.z
          );
          if (distWp < 2.4) {
            if (this.waypointIndex < lanePath.length - 1) {
              this.waypointIndex += 1;
              this.applyCurrentWaypoint();
              this.repathTimer = 0;
              if (Math.random() < 0.34 && Math.abs(this.group.position.z) < halfZ * 0.65) {
                this.cornerPauseTimer = 0.9 + Math.random() * 1.1;
              }
            } else {
              // Hết đường không gặp địch -> xoay sang đường khác tuần tra thay vì wallhack
              const nextLanes: LaneId[] =
                this.assignedLane === 'left'
                  ? ['mid', 'right']
                  : this.assignedLane === 'right'
                  ? ['mid', 'left']
                  : ['left', 'right'];
              const nextLane = nextLanes[Math.floor(Math.random() * nextLanes.length)];
              this.setLane(nextLane, false);
              this.waypointIndex = Math.floor(this.getLanePath(nextLane).length / 2);
              this.applyCurrentWaypoint();
              this.ambushReady = false;
              this.repathTimer = 0;
            }
          }
          if (this.repathTimer <= 0 || this.navPathIndex >= this.navPath.length) {
            const nextWp = lanePath[THREE.MathUtils.clamp(this.waypointIndex, 0, lanePath.length - 1)];
            this.repathTimer = 1.45 + Math.random() * 0.4;
            this.setNavGoal(nextWp.x, nextWp.z, navGrid);
          }
        }

        if (this.unstuckImpulseTimer > 0) {
          moveX = this.unstuckDirX;
          moveZ = this.unstuckDirZ;
        } else if (wantsToMove) {
          const step = this.advanceNavPath();
          if (!step.arrived) {
            moveX = step.moveX;
            moveZ = step.moveZ;
          }
        }

        if (Math.hypot(moveX, moveZ) > 0.05) {
          this.rotateYawToward(Math.atan2(moveX, moveZ), 8.5, dt);
        }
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
    let aimPitchTilt = 0;
    if (!this.isReloading && this.hasLineOfSight && this.cachedTarget && this.cachedTarget.alive) {
      const dy = this.cachedTarget.eyeHeight - 0.32 - this.getEyeHeight();
      const horiz = Math.hypot(
        this.cachedTarget.position.x - this.group.position.x,
        this.cachedTarget.position.z - this.group.position.z
      );
      if (horiz > 0.2) {
        aimPitchTilt = THREE.MathUtils.clamp(Math.atan2(dy, horiz), -0.85, 0.85);
      }
    }
    this.weaponBuild.group.rotation.x +=
      (targetReloadTilt + aimPitchTilt - this.weaponBuild.group.rotation.x) * Math.min(10 * dt, 1);

    // 3. Áp dụng di chuyển, leo bậc thang/thùng hàng, nhảy né & trượt mượt quanh vật cản
    this.jumpCooldown = Math.max(0, this.jumpCooldown - dt);
    if (this.isSlowWalking) {
      botSpeed *= 0.54;
    }
    const moveLen = Math.hypot(moveX, moveZ);
    this.isMakingFootstepNoise =
      this.isGrounded && moveLen > 0.05 && !this.isSlowWalking && !this.wantsCrouch;
    if (this.isMakingFootstepNoise) {
      this.footstepTimer -= dt;
      if (this.footstepTimer <= 0) {
        this.steppedThisTick = true;
        this.footstepTimer = 0.3 / Math.max(0.68, weaponCfg.moveSpeedMultiplier);
      }
    } else {
      this.footstepTimer = 0.08;
    }

    if (
      this.isGrounded &&
      !this.wantsCrouch &&
      this.jumpCooldown <= 0 &&
      this.combatPhase === 'DODGE' &&
      this.hasLineOfSight &&
      (this.underFireTimer > 0 ? Math.random() < dt * 2.2 : Math.random() < dt * 0.65)
    ) {
      this.verticalVel = 7.6;
      this.isGrounded = false;
      this.jumpCooldown = 1.6 + Math.random() * 1.4;
    }

    let hitWallThisTick = false;
    if (moveLen > 0.05) {
      const nx = (moveX / moveLen) * botSpeed * dt;
      const nz = (moveZ / moveLen) * botSpeed * dt;
      const resolved = resolveCircleColliders(
        this.group.position.x + nx,
        this.group.position.z + nz,
        0.52,
        colliders,
        bounds,
        this.botY,
        BOT_STEP_HEIGHT
      );

      this.group.position.x = resolved.x;
      this.group.position.z = resolved.z;
      hitWallThisTick = resolved.hitWall;

      this.walkCycle += dt * (this.isSlowWalking ? 7.2 : this.wantsCrouch ? 6.4 : 12.6);
      const sinC = Math.sin(this.walkCycle);
      const cosC = Math.cos(this.walkCycle);
      const swingAmp = this.wantsCrouch ? 0.34 : this.isSlowWalking ? 0.42 : 0.78;
      // Hướng mặt bot là +Z -> rotation.x < 0 đưa đùi về trước, kneePivot.rotation.x > 0 gập gối về sau
      const crouchHipBias = this.crouchAmount * -0.88;
      this.leftLegPivot.rotation.x = crouchHipBias - sinC * swingAmp;
      this.rightLegPivot.rotation.x = crouchHipBias + sinC * swingAmp;

      if (this.currentLod === 0) {
        const kneeAmp = this.isSlowWalking ? 0.65 : 1.08;
        const crouchKneeBias = this.crouchAmount * 1.25;
        this.leftKneePivot.rotation.x = THREE.MathUtils.clamp(
          0.1 + crouchKneeBias + Math.max(0, Math.sin(this.walkCycle - 0.85)) * kneeAmp,
          0.04,
          1.75
        );
        this.rightKneePivot.rotation.x = THREE.MathUtils.clamp(
          0.1 + crouchKneeBias + Math.max(0, Math.sin(this.walkCycle + Math.PI - 0.85)) * kneeAmp,
          0.04,
          1.75
        );
        const bob = Math.abs(cosC) * (this.isSlowWalking ? 0.025 : 0.06);
        this.upperBodyGroup.position.y = -0.44 * this.crouchAmount + bob;
        this.upperBodyGroup.rotation.x = (this.isSlowWalking ? 0.05 : 0.14) + this.crouchAmount * 0.14;
      }
    } else {
      const crouchHipBias = this.crouchAmount * -0.92;
      this.leftLegPivot.rotation.x += (crouchHipBias - this.leftLegPivot.rotation.x) * 0.2;
      this.rightLegPivot.rotation.x += (crouchHipBias - this.rightLegPivot.rotation.x) * 0.2;
      if (this.currentLod === 0) {
        const idleKnee = 0.08 + this.crouchAmount * 1.45;
        this.leftKneePivot.rotation.x += (idleKnee - this.leftKneePivot.rotation.x) * 0.2;
        this.rightKneePivot.rotation.x += (idleKnee - this.rightKneePivot.rotation.x) * 0.2;
        this.upperBodyGroup.position.y = -0.44 * this.crouchAmount;
        this.upperBodyGroup.rotation.x = this.crouchAmount * 0.2;
      }
    }

    if (!this.isGrounded && this.currentLod === 0) {
      // Dáng co gối khi bot nhảy
      this.leftLegPivot.rotation.x = -0.52;
      this.rightLegPivot.rotation.x = 0.28;
      this.leftKneePivot.rotation.x = 0.88;
      this.rightKneePivot.rotation.x = 0.96;
    }
    const crouchHipY = 1.06 - 0.44 * this.crouchAmount;
    this.leftLegPivot.position.y = crouchHipY;
    this.rightLegPivot.position.y = crouchHipY;

    const prevBotY = this.botY;
    const supportY = computeSupportY(
      this.group.position.x,
      this.group.position.z,
      0.44,
      colliders,
      this.botY,
      BOT_STEP_HEIGHT
    );
    let steppedThisTick = false;
    if (this.isGrounded) {
      const deltaY = supportY - prevBotY;
      if (deltaY > 0.001 && deltaY <= BOT_STEP_HEIGHT) {
        // Bước lên bậc: cập nhật botY vật lý ngay để không vướng bậc kế tiếp,
        // đồng thời đẩy độ chênh vào visualStepOffset để model trượt lên mượt mà
        this.botY = supportY;
        this.visualStepOffset = THREE.MathUtils.clamp(
          this.visualStepOffset - deltaY,
          -BOT_MAX_VISUAL_STEP_OFFSET,
          BOT_MAX_VISUAL_STEP_OFFSET
        );
        steppedThisTick = true;
      } else if (deltaY < -0.001 && -deltaY <= BOT_STEP_HEIGHT) {
        // Bước xuống bậc nhỏ: giữ isGrounded = true (không rơi tự do từng bậc gây nảy),
        // bù vào visualStepOffset để model trượt xuống đều như đi trên dốc
        this.botY = supportY;
        this.visualStepOffset = THREE.MathUtils.clamp(
          this.visualStepOffset - deltaY,
          -BOT_MAX_VISUAL_STEP_OFFSET,
          BOT_MAX_VISUAL_STEP_OFFSET
        );
        steppedThisTick = true;
      } else if (deltaY < -BOT_STEP_HEIGHT) {
        // Rơi khỏi gờ cao thật sự -> chuyển sang trạng thái rơi tự do
        this.isGrounded = false;
        this.verticalVel = 0;
      } else {
        this.botY = supportY;
      }
    } else {
      this.botY += this.verticalVel * dt;
      this.verticalVel -= 20.0 * dt;
      if (this.botY <= supportY && this.verticalVel <= 0) {
        this.botY = supportY;
        this.verticalVel = 0;
        this.isGrounded = true;
      }
    }

    // Chỉ tự nhảy khi đụng tường/thùng thật (không nhảy oan lúc đang leo bậc thang)
    if (
      hitWallThisTick &&
      !steppedThisTick &&
      Math.abs(this.visualStepOffset) < 0.04 &&
      this.isGrounded &&
      !this.wantsCrouch &&
      this.jumpCooldown <= 0
    ) {
      this.verticalVel = 7.6;
      this.isGrounded = false;
      this.jumpCooldown = 1.2;
    }

    // Triệt tiêu visualStepOffset về 0 theo hàm mũ độc lập FPS (tỉ lệ theo tốc độ chạy để chân luôn bám bậc)
    if (this.visualStepOffset !== 0) {
      const speedFactor = moveLen > 0.05 ? botSpeed : 2.5;
      const smoothRate = this.isGrounded ? 10 + speedFactor * 1.15 : 14;
      this.visualStepOffset *= Math.exp(-smoothRate * dt);
      if (Math.abs(this.visualStepOffset) < 0.002) {
        this.visualStepOffset = 0;
      }
    }
    this.group.position.y = this.botY + this.visualStepOffset;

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

    // 4. Chỉ bắn khi đã dừng chân (SHOOT_STOP), hết độ trễ phản xạ, không nạp đạn và còn đạn
    this.fireCooldown -= dt;
    if (
      canShoot &&
      !this.isReloading &&
      this.ammoInMag > 0 &&
      isStoppedToShoot &&
      this.reactionTimer <= 0 &&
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
          : this.weaponId === 'scout'
          ? 0.85 + Math.random() * 0.25
          : this.weaponId === 'eagle'
          ? 0.42 + Math.random() * 0.16
          : 60 / weaponCfg.rpm + 0.04;

      if (this.ammoInMag <= 0 && this.reserveAmmo > 0) {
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

      // Độ chuẩn & tỉ lệ Headshot theo độ khó (Trung bình / Khó) — SÁT THƯƠNG 100% THẬT như người chơi!
      const isHard = this.difficulty === 'hard';
      const crouchAccuracyBonus = this.wantsCrouch ? (isHard ? 0.16 : 0.12) : 0;
      const aimPunchPenalty = this.hitAimPunchTimer > 0 ? 0.36 * (this.hitAimPunchTimer / 0.30) : 0;
      const baseAccuracy = isHard ? 0.64 : 0.46;
      const distFalloff = isHard ? 0.0045 : 0.0058;
      const accuracyHitChance = THREE.MathUtils.clamp(
        baseAccuracy - dist * distFalloff + crouchAccuracyBonus - aimPunchPenalty,
        isHard ? 0.12 : 0.06,
        isHard ? 0.88 : 0.72
      );
      const didHit = Math.random() < accuracyHitChance;

      if (didHit) {
        const zoneRoll = Math.random();
        // Tỉ lệ Headshot giảm dần theo khoảng cách (0-15m, 15-30m, 30m+)
        const hsChance =
          dist <= 15
            ? isHard
              ? 0.18
              : 0.11
            : dist <= 30
              ? isHard
                ? 0.10
                : 0.06
              : isHard
                ? 0.04
                : 0.02;
        const chestThreshold = isHard ? 0.86 : 0.84;
        const zone: HitboxZone =
          zoneRoll < hsChance ? 'head' : zoneRoll < chestThreshold ? 'chest' : 'leg';
        const dmg = calculateValorantDamage(weaponCfg, zone, dist);
        // 100% sát thương thật theo đúng cấu hình súng (Vandal/R8/OP headshot có thể 1 viên gục!)
        const fullRawDamage = dmg.rawDamage;

        return {
          start: myEye.clone().add(new THREE.Vector3(0, -0.32, 0)),
          end: targetAim,
          hitTargetId: this.cachedTarget.id,
          hitZone: zone,
          rawDamage: fullRawDamage,
          weaponId: this.weaponId
        };
      }

      // Bắn trượt sang bên (lệch mạnh hơn nếu đang bị giật tâm do trúng đạn)
      const missSpread = this.hitAimPunchTimer > 0 ? 3.8 : 2.1;
      const missEnd = targetAim.clone().add(
        new THREE.Vector3(
          (Math.random() - 0.5) * missSpread,
          (Math.random() - 0.5) * (missSpread * 0.65),
          (Math.random() - 0.5) * missSpread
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

  /**
   * LOD theo khoảng cách bình phương tới camera:
   * - LOD 0 (<= 30m): đầy đủ chi tiết (mắt + súng).
   * - LOD 1 (30m..60m): ẩn 2 mắt nhỏ.
   * - LOD 2 (> 60m): ẩn cả súng nhiều chi tiết, vẫn giữ nguyên hitbox thân/đầu để bắn chuẩn.
   */
  public updateLod(distSq: number): void {
    const nextLod = distSq > 1444 ? 2 : distSq > 1024 ? 1 : 0; // 32m / 38m
    if (nextLod === this.currentLod) return;
    this.currentLod = nextLod;
    const showDetails = nextLod === 0;
    for (let i = 0; i < this.detailMeshes.length; i++) {
      this.detailMeshes[i].visible = showDetails;
    }
    this.weaponBuild.group.visible = nextLod < 2;
  }

  public dispose(): void {
    this.weaponBuild.dispose();
    disposeGroupResources(this.group);
  }
}
