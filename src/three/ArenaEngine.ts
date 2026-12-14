import * as THREE from 'three';
import { SoundFX } from './audio/SoundFX';
import { CombatBot, type CombatActorView } from './bots/CombatBot';
import { CharacterModel } from './character/CharacterModel';
import { disposeGroupResources } from './character/materials';
import { FPSViewmodel } from './character/parts/fpsViewmodel';
import type { CharacterAppearance } from './character/types';
import { buildFrozenMap, type BoxCollider, type LaneId, type SpawnPoint } from './maps/FrozenMap';
import type { NavGrid } from './maps/NavGrid';
import { DummyTarget } from './targets/DummyTarget';
import {
  ARMOR_SHOP_OPTIONS,
  calculateValorantDamage,
  HITBOX_LABELS,
  WEAPON_CONFIGS,
  type ArmorTier,
  type HitboxZone,
  type WeaponConfig,
  type WeaponId,
  type WeaponSlot
} from './weapons/weaponConfigs';

export type CameraViewMode = 'fps' | 'tps';
export type GameMode = 'practice' | 'match';
export type MatchPhase = 'BUY_PHASE' | 'PLAYING' | 'ROUND_END' | 'MATCH_END';

export interface HitFeedback {
  id: number;
  zone: HitboxZone;
  zoneLabel: string;
  rangeLabel: string;
  damage: number;
  hpDamage: number;
  armorDamage: number;
  distanceMeters: number;
  isHeadshot: boolean;
  killed: boolean;
  targetHp: number;
  targetMaxHp: number;
  targetArmor: number;
  targetMaxArmor: number;
}

export interface TelemetrySnapshot {
  mode: GameMode;
  yawDeg: number;
  pitchDeg: number;
  hitsCount: number;
  killsCount: number;
  shotsFired: number;
  weaponId: WeaponId;
  weaponName: string;
  weaponWeightKg: number;
  currentMoveSpeedMs: number;
  activeSlot: WeaponSlot;
  primaryWeapon: WeaponId | null;
  sidearmWeapon: WeaponId;
  meleeWeapon: WeaponId;
  creds: number;
  playerHp: number;
  playerMaxHp: number;
  playerArmor: number;
  playerMaxArmor: number;
  armorTier: ArmorTier;
  playerAlive: boolean;
  damageFlash: boolean;
  spectatingBotName: string | null;
  spectatingBotHp: number;
  spectatingBotArmor: number;
  ammoInMag: number;
  reserveAmmo: number;
  magazineSize: number;
  isMelee: boolean;
  canAim: boolean;
  hideHipCrosshair: boolean;
  hasSniperScope: boolean;
  isBoltCycling: boolean;
  boltCycleProgress: number;
  isReloading: boolean;
  reloadProgress: number;
  crosshairSpreadPx: number;
  isCrouching: boolean;
  isWalking: boolean;
  isAiming: boolean;
  isAirborne: boolean;
  makingFootstepNoise: boolean;
  isMuted: boolean;
  lastHit: HitFeedback | null;
  lastHitTimestamp: number;
  viewMode: CameraViewMode;
  // Thông số trận 10v10 (5 round x 2 phút + 18s chuẩn bị)
  matchPhase: MatchPhase;
  roundNumber: number;
  maxRounds: number;
  buyTimeLeftSec: number;
  roundTimeLeftSec: number;
  canOpenShop: boolean;
  paidThisRoundPrimary: number;
  paidThisRoundSidearm: number;
  paidThisRoundArmor: number;
  allyScore: number;
  enemyScore: number;
  allyAliveCount: number;
  enemyAliveCount: number;
  roundWinner: 'ally' | 'enemy' | 'draw' | null;
  roundEndReason: string;
  roundRewardCreds: number;
}

interface BulletTracer {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
}

interface ImpactSpark {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface BulletDecal {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
}

const RUN_SPEED = 6.2;
const WALK_SPEED_MULTIPLIER = 0.50;
const CROUCH_SPEED_MULTIPLIER = 0.48;
const BACKPEDAL_MULTIPLIER = 0.78;
const STRAFE_MULTIPLIER = 0.88;

const STAND_EYE_HEIGHT = 2.46;
const CROUCH_EYE_HEIGHT = 1.26;
const JUMP_VELOCITY = 7.4;
const GRAVITY = 20.0;
const SHOULDER_OFFSET_RIGHT = 0.78;
const MAX_DECALS = 90;
const DECAL_LIFETIME_SEC = 5.0;
const DECAL_FADE_SEC = 1.6;

const MAX_ROUNDS = 5;
const BUY_DURATION_SEC = 18;
const ROUND_DURATION_SEC = 120;

export class ArenaEngine {
  private container: HTMLElement;
  private mode: GameMode;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private character: CharacterModel;
  private fpsViewmodel: FPSViewmodel;
  private sound = new SoundFX();
  private shadowDisc: THREE.Mesh;
  private worldGroup = new THREE.Group();
  private targetsGroup = new THREE.Group();
  private fxGroup = new THREE.Group();
  private decalGroup = new THREE.Group();

  private clock = new THREE.Clock();
  private rafId: number | null = null;
  private disposed = false;

  // Trang bị mặc định: Classic (Ô 2) + Dao cận chiến (Ô 3), 100 Máu, 0 Giáp
  private primaryWeapon: WeaponId | null = null;
  private sidearmWeapon: WeaponId = 'classic';
  private meleeWeapon: WeaponId = 'knife';
  private activeSlot: WeaponSlot = 'sidearm';
  private weapon: WeaponConfig = WEAPON_CONFIGS.classic;
  private ammoMap: Partial<Record<WeaponId, number>> = {
    classic: WEAPON_CONFIGS.classic.magazineSize
  };
  private reserveMap: Partial<Record<WeaponId, number>> = {
    classic:
      Math.max(0, WEAPON_CONFIGS.classic.totalMagazines - 1) *
      WEAPON_CONFIGS.classic.magazineSize
  };
  private ammoInMag = WEAPON_CONFIGS.classic.magazineSize;
  private reserveAmmo =
    Math.max(0, WEAPON_CONFIGS.classic.totalMagazines - 1) *
    WEAPON_CONFIGS.classic.magazineSize;

  private creds: number;
  private paidThisRoundPrimary = 0;
  private paidThisRoundSidearm = 0;
  private paidThisRoundArmor = 0;
  private playerHp = 100;
  private readonly playerMaxHp = 100;
  private playerArmor = 0;
  private playerMaxArmor = 0;
  private armorTier: ArmorTier = 'none';
  private playerAlive = true;
  private damageFlashTimer = 0;

  private isReloading = false;
  private reloadTimer = 0;
  private reloadBoltSoundPlayed = false;
  private boltCycleTimer = 0;
  private boltSoundPlayed = false;
  private spinUpTimer = 0;
  private spinSoundPlayed = false;
  private shopOpen = false;
  private pauseMenuOpen = false;

  // Góc nhìn & vật lý di chuyển
  private viewMode: CameraViewMode = 'fps';
  private targetYaw = 0;
  private cameraYaw = 0;
  private bodyYaw = 0;
  private targetPitch = 0;
  private cameraPitch = 0;
  private camDistance = 3.9;
  private baseFpsFov = 68;
  private currentFov = 68;
  private currentEyeHeight = STAND_EYE_HEIGHT;

  private isAiming = false;
  private sprayShotIndex = 0;
  private sprayIdleTimer = 0;
  private recoilPitchRad = 0;
  private recoilYawRad = 0;
  private headBobTime = 0;
  private footstepTimer = 0;
  private currentMoveFactor = 0;
  private isWalkingActive = false;
  private isCrouchingActive = false;
  private makingFootstepNoise = false;
  private playerY = 0;
  private verticalVel = 0;
  private isGrounded = true;

  // Input
  private keysPressed = new Set<string>();
  private joystickInput = { x: 0, y: 0 };
  private touchWalkToggled = false;
  private touchCrouchToggled = false;
  private cameraSensitivity = 1.0;
  private isFiring = false;
  private fireCooldown = 0;

  // Map colliders & Entities
  private worldBounds = { minX: -11.2, maxX: 11.2, minZ: 8.5, maxZ: 18.8 };
  private boxColliders: BoxCollider[] = [];
  private barrierColliders: BoxCollider[] = [];
  private practiceDummies: DummyTarget[] = [];
  private combatBots: CombatBot[] = [];
  private allySpawns: SpawnPoint[] = [];
  private enemySpawns: SpawnPoint[] = [];
  private buyBarrierGroup: THREE.Group | null = null;
  private navGrid: NavGrid | null = null;
  private laneWaypoints: Record<LaneId, { ally: THREE.Vector3[]; enemy: THREE.Vector3[] }> | null = null;
  private spectateBotId: string | null = null;

  // Trạng thái trận đấu 5 Round x 2 Phút (+ 18s mua đồ)
  private matchPhase: MatchPhase = 'PLAYING';
  private roundNumber = 1;
  private buyTimeLeftSec = 0;
  private roundTimeLeftSec = ROUND_DURATION_SEC;
  private roundTransitionTimer = 0;
  private allyScore = 0;
  private enemyScore = 0;
  private roundWinner: 'ally' | 'enemy' | 'draw' | null = null;
  private roundEndReason = '';
  private roundRewardCreds = 0;

  // FX & Raycast
  private raycaster = new THREE.Raycaster();
  private tracers: BulletTracer[] = [];
  private sparks: ImpactSpark[] = [];
  private decals: BulletDecal[] = [];

  private muzzleFlashMesh: THREE.Mesh;
  private muzzleFlashTimer = 0;
  private sparkGeo = new THREE.BoxGeometry(0.07, 0.07, 0.07);
  private tracerGeo = new THREE.BoxGeometry(0.024, 0.024, 1);
  private decalGeo = new THREE.PlaneGeometry(0.11, 0.11);

  private shotsFired = 0;
  private hitsCount = 0;
  private killsCount = 0;
  private hitEventSeq = 0;
  private lastHit: HitFeedback | null = null;
  private lastHitTimestamp = 0;

  private onTelemetry?: (snapshot: TelemetrySnapshot) => void;
  private telemetryCooldown = 0;

  constructor(
    container: HTMLElement,
    initialAppearance: CharacterAppearance,
    onTelemetry?: (snapshot: TelemetrySnapshot) => void,
    mode: GameMode = 'practice'
  ) {
    this.container = container;
    this.onTelemetry = onTelemetry;
    this.mode = mode;
    // Chế độ đấu đội khởi đầu $800; chế độ tập luyện khởi đầu $9000
    this.creds = mode === 'match' ? 800 : 9000;

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(mode === 'match' ? 0xe0f2fe : 0xdbeafe);
    this.scene.fog = new THREE.Fog(mode === 'match' ? 0xe0f2fe : 0xdbeafe, 30, 80);

    this.camera = new THREE.PerspectiveCamera(this.baseFpsFov, width / height, 0.06, 130);
    this.scene.add(this.camera);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.setupLights();
    if (mode === 'match') {
      this.matchPhase = 'BUY_PHASE';
      this.buyTimeLeftSec = BUY_DURATION_SEC;
      this.setupFrozenMatchMap();
    } else {
      this.matchPhase = 'PLAYING';
      this.buyTimeLeftSec = 0;
      this.setupPracticeMap();
    }
    this.scene.add(this.fxGroup, this.decalGroup);

    this.muzzleFlashMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.12, 0.16),
      new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.95 })
    );
    this.muzzleFlashMesh.visible = false;
    this.scene.add(this.muzzleFlashMesh);

    this.character = new CharacterModel(initialAppearance, {
      equipWeapon: true,
      weaponId: this.weapon.id
    });
    const startPos =
      mode === 'match' && this.allySpawns[0]
        ? this.allySpawns[0]
        : { x: 0, z: 13.5, rotY: 0 };
    this.character.root.position.set(startPos.x, 0, startPos.z);
    this.scene.add(this.character.root);

    this.fpsViewmodel = new FPSViewmodel(initialAppearance, this.weapon.id);
    this.camera.add(this.fpsViewmodel.group);

    this.shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.55, 24),
      new THREE.MeshBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.28 })
    );
    this.shadowDisc.rotation.x = -Math.PI / 2;
    this.shadowDisc.position.set(startPos.x, 0.015, startPos.z);
    this.scene.add(this.shadowDisc);

    this.applyViewModeVisibility();
    this.bindEvents();
    this.updateCameraTransform(1, 0);
    this.emitTelemetryNow();
    this.startLoop();
  }

  private applyViewModeVisibility(): void {
    if (!this.playerAlive) {
      this.character.root.visible = false;
      this.shadowDisc.visible = false;
      this.fpsViewmodel.group.visible = false;
      return;
    }

    const isFps = this.viewMode === 'fps';
    const isSniperScoped =
      isFps &&
      Boolean(this.weapon.hasSniperScope) &&
      this.isAiming &&
      !this.isReloading &&
      this.boltCycleTimer <= 0;
    this.character.root.visible = !isFps;
    this.shadowDisc.visible = !isFps;
    this.fpsViewmodel.group.visible = isFps && !isSniperScoped;
  }

  private setupLights(): void {
    const ambient = new THREE.AmbientLight(0xffffff, 0.68);
    const hemi = new THREE.HemisphereLight(0xf0f9ff, 0x334155, 0.72);
    hemi.position.set(0, 28, 0);

    const dir = new THREE.DirectionalLight(0xffffff, 1.0);
    dir.position.set(16, 30, 18);
    dir.castShadow = true;
    dir.shadow.mapSize.set(1024, 1024);
    dir.shadow.bias = -0.002;
    dir.shadow.normalBias = 0.05;
    dir.shadow.camera.near = 2;
    dir.shadow.camera.far = 80;
    const d = 30;
    dir.shadow.camera.left = -d;
    dir.shadow.camera.right = d;
    dir.shadow.camera.top = d;
    dir.shadow.camera.bottom = -d;

    this.scene.add(ambient, hemi, dir);
  }

  private setupPracticeMap(): void {
    const rangeWidth = 26;
    const rangeMinZ = -25;
    const rangeMaxZ = 21;
    const rangeDepth = rangeMaxZ - rangeMinZ;

    this.worldBounds = { minX: -11.2, maxX: 11.2, minZ: 8.5, maxZ: 18.8 };

    const foundation = new THREE.Mesh(
      new THREE.BoxGeometry(rangeWidth + 2, 1.2, rangeDepth + 2),
      new THREE.MeshLambertMaterial({ color: 0x1e293b })
    );
    foundation.position.set(0, -0.62, (rangeMinZ + rangeMaxZ) / 2);
    this.worldGroup.add(foundation);

    const tileCount = rangeWidth * rangeDepth;
    const tileGeo = new THREE.BoxGeometry(1, 0.16, 1);
    const tileMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const tiles = new THREE.InstancedMesh(tileGeo, tileMat, tileCount);
    tiles.receiveShadow = true;

    const matrix = new THREE.Matrix4();
    const color = new THREE.Color();
    let idx = 0;

    for (let gx = -13; gx < 13; gx++) {
      for (let gz = rangeMinZ; gz < rangeMaxZ; gz++) {
        const cx = gx + 0.5;
        const cz = gz + 0.5;
        matrix.makeTranslation(cx, -0.08, cz);
        tiles.setMatrixAt(idx, matrix);

        if (gz >= 7) {
          color.setHex((gx + gz) % 2 === 0 ? 0xe2e8f0 : 0xcbd5e1);
        } else if (gz === 2 || gz === -3 || gz === -8 || gz === -15 || gz === -20) {
          color.setHex(0x0284c7);
        } else {
          color.setHex((gx + gz) % 2 === 0 ? 0x334155 : 0x475569);
        }
        tiles.setColorAt(idx, color);
        idx++;
      }
    }
    tiles.instanceMatrix.needsUpdate = true;
    if (tiles.instanceColor) tiles.instanceColor.needsUpdate = true;
    this.worldGroup.add(tiles);

    const counterMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65 });
    const counterTrimMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.5 });

    const counterBody = new THREE.Mesh(new THREE.BoxGeometry(24.4, 0.96, 0.8), counterMat);
    counterBody.position.set(0, 0.48, 7.5);
    counterBody.castShadow = true;

    const counterTop = new THREE.Mesh(new THREE.BoxGeometry(24.6, 0.08, 0.92), counterTrimMat);
    counterTop.position.set(0, 1.00, 7.5);
    counterTop.castShadow = true;
    this.worldGroup.add(counterBody, counterTop);

    const wallMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.78 });
    const backstopMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75 });

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.8, 5.2, rangeDepth), wallMat);
    leftWall.position.set(-12.8, 2.6, (rangeMinZ + rangeMaxZ) / 2);
    leftWall.castShadow = true;

    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.8, 5.2, rangeDepth), wallMat);
    rightWall.position.set(12.8, 2.6, (rangeMinZ + rangeMaxZ) / 2);
    rightWall.castShadow = true;

    const backstopWall = new THREE.Mesh(new THREE.BoxGeometry(rangeWidth, 6.0, 1.0), backstopMat);
    backstopWall.position.set(0, 3.0, rangeMinZ + 0.5);
    backstopWall.castShadow = true;

    const rearWall = new THREE.Mesh(new THREE.BoxGeometry(rangeWidth, 3.8, 0.8), wallMat);
    rearWall.position.set(0, 1.9, rangeMaxZ - 0.4);
    rearWall.castShadow = true;

    this.worldGroup.add(leftWall, rightWall, backstopWall, rearWall);

    const sprayWall = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 4.2, 0.35),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 })
    );
    sprayWall.position.set(-8.6, 2.1, 4.2);
    sprayWall.rotation.y = 0.34;
    sprayWall.castShadow = true;
    this.worldGroup.add(sprayWall);

    const botPlatform = new THREE.Mesh(
      new THREE.BoxGeometry(6.0, 0.85, 2.6),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 })
    );
    botPlatform.position.set(-6.0, 0.425, -11.5);
    botPlatform.castShadow = true;
    this.worldGroup.add(botPlatform);

    const botCover = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 2.8, 1.2),
      new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.55 })
    );
    botCover.position.set(4.5, 1.4, -6.5);
    botCover.castShadow = true;
    this.worldGroup.add(botCover);

    const crateMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.75 });
    const bayCrates: [number, number][] = [
      [7.6, 10.6],
      [-7.8, 13.0]
    ];
    for (const [cx, cz] of bayCrates) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.25, 1.3), crateMat);
      crate.position.set(cx, 0.625, cz);
      crate.castShadow = true;
      this.worldGroup.add(crate);
      this.boxColliders.push({
        minX: cx - 0.65,
        maxX: cx + 0.65,
        minZ: cz - 0.65,
        maxZ: cz + 0.65,
        maxY: 1.25
      });
    }

    this.scene.add(this.worldGroup);

    const botConfigs: {
      x: number;
      y?: number;
      z: number;
      strafeAmplitude: number;
      strafeSpeed: number;
      phaseOffset: number;
      weaponId: WeaponId;
    }[] = [
      { x: 0, z: 2.5, strafeAmplitude: 3.6, strafeSpeed: 1.55, phaseOffset: 0.2, weaponId: 'phantom' },
      { x: 0, z: -2.5, strafeAmplitude: 4.8, strafeSpeed: 1.85, phaseOffset: 1.4, weaponId: 'vandal' },
      { x: 1.5, z: -8.0, strafeAmplitude: 5.0, strafeSpeed: 1.45, phaseOffset: 2.6, weaponId: 'phantom' },
      { x: -6.0, y: 0.85, z: -11.5, strafeAmplitude: 2.1, strafeSpeed: 1.25, phaseOffset: 0.8, weaponId: 'vandal' },
      { x: 0, z: -15.0, strafeAmplitude: 5.5, strafeSpeed: 1.7, phaseOffset: 3.9, weaponId: 'phantom' },
      { x: 0, z: -20.0, strafeAmplitude: 4.5, strafeSpeed: 2.0, phaseOffset: 5.1, weaponId: 'vandal' }
    ];

    for (const cfg of botConfigs) {
      const dummy = new DummyTarget(cfg);
      this.practiceDummies.push(dummy);
      this.targetsGroup.add(dummy.group);
    }

    this.scene.add(this.targetsGroup);
  }

  private getInitialLaneForSpawnIndex(team: 'ally' | 'enemy', index: number): LaneId {
    if (team === 'ally') {
      const allyLanes: LaneId[] = ['left', 'left', 'left', 'mid', 'mid', 'right', 'right', 'right', 'left'];
      return allyLanes[(index - 1) % allyLanes.length];
    }
    const enemyLanes: LaneId[] = ['left', 'left', 'left', 'mid', 'mid', 'mid', 'mid', 'right', 'right', 'right'];
    return enemyLanes[index % enemyLanes.length];
  }

  private setupFrozenMatchMap(): void {
    const frozen = buildFrozenMap();
    this.worldGroup.add(frozen.group);
    this.boxColliders = frozen.colliders;
    this.barrierColliders = frozen.barrierColliders;
    this.worldBounds = frozen.bounds;
    this.allySpawns = frozen.allySpawns;
    this.enemySpawns = frozen.enemySpawns;
    this.buyBarrierGroup = frozen.buyBarrierGroup;
    this.buyBarrierGroup.visible = this.matchPhase === 'BUY_PHASE';
    this.navGrid = frozen.navGrid;
    this.laneWaypoints = frozen.laneWaypoints;
    this.scene.add(this.worldGroup, this.buyBarrierGroup);

    // 9 Bot Đồng đội Phe Ta (Blue Team) -> cùng người chơi = 10 người, khởi đầu đều $800
    for (let i = 1; i < 10; i++) {
      const sp = frozen.allySpawns[i];
      const lane = this.getInitialLaneForSpawnIndex('ally', i);
      const bot = new CombatBot(
        `ally-${i}`,
        `Đồng đội #${i}`,
        'ally',
        sp.x,
        sp.z,
        Math.PI,
        lane,
        frozen.laneWaypoints,
        i
      );
      this.combatBots.push(bot);
      this.targetsGroup.add(bot.group);
    }

    // 10 Bot Phe Địch (Red Team) -> tổng cộng 19 bot trong map, khởi đầu đều $800
    for (let i = 0; i < 10; i++) {
      const sp = frozen.enemySpawns[i];
      const lane = this.getInitialLaneForSpawnIndex('enemy', i);
      const bot = new CombatBot(
        `enemy-${i + 1}`,
        `Địch #${i + 1}`,
        'enemy',
        sp.x,
        sp.z,
        0,
        lane,
        frozen.laneWaypoints,
        i + 10
      );
      this.combatBots.push(bot);
      this.targetsGroup.add(bot.group);
    }

    this.scene.add(this.targetsGroup);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.keysPressed.add(e.code);
    if (this.isUiBlocked()) return;

    if (!this.playerAlive) {
      if (e.code === 'Space' || e.code === 'KeyD' || e.code === 'ArrowRight') {
        e.preventDefault();
        if (!e.repeat) this.cycleSpectateTarget(1);
      } else if (e.code === 'KeyA' || e.code === 'ArrowLeft') {
        e.preventDefault();
        if (!e.repeat) this.cycleSpectateTarget(-1);
      }
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) this.tryJump();
    } else if (e.code === 'Digit1' && !e.repeat) {
      this.equipSlot('primary');
    } else if (e.code === 'Digit2' && !e.repeat) {
      this.equipSlot('sidearm');
    } else if (e.code === 'Digit3' && !e.repeat) {
      this.equipSlot('melee');
    } else if (e.code === 'KeyV' && !e.repeat) {
      this.toggleViewMode();
    } else if (e.code === 'KeyR' && !e.repeat) {
      this.reloadWeapon();
    } else if (e.code === 'KeyF' && !e.repeat) {
      this.toggleAim();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keysPressed.delete(e.code);
  };

  private handleWindowBlur = (): void => {
    this.keysPressed.clear();
    this.joystickInput.x = 0;
    this.joystickInput.y = 0;
    this.isFiring = false;
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = Math.max(this.container.clientWidth, 1);
    const h = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    window.addEventListener('resize', this.handleResize);
  }

  private isUiBlocked(): boolean {
    return this.shopOpen || this.pauseMenuOpen;
  }

  public setShopOpen(open: boolean): void {
    this.shopOpen = open;
    if (open) {
      this.isFiring = false;
      this.isAiming = false;
      this.keysPressed.clear();
      this.joystickInput.x = 0;
      this.joystickInput.y = 0;
      this.applyViewModeVisibility();
    }
  }

  public setPauseMenuOpen(open: boolean): void {
    this.pauseMenuOpen = open;
    if (open) {
      this.isFiring = false;
      this.isAiming = false;
      this.keysPressed.clear();
      this.joystickInput.x = 0;
      this.joystickInput.y = 0;
      this.applyViewModeVisibility();
    }
  }

  public setJoystickInput(x: number, y: number): void {
    this.joystickInput.x = THREE.MathUtils.clamp(x, -1, 1);
    this.joystickInput.y = THREE.MathUtils.clamp(y, -1, 1);
  }

  public setTouchWalk(active: boolean): void {
    this.touchWalkToggled = active;
    if (active) this.touchCrouchToggled = false;
    this.emitTelemetryNow();
  }

  public toggleTouchWalk(): void {
    this.setTouchWalk(!this.touchWalkToggled);
  }

  public setTouchCrouch(active: boolean): void {
    this.touchCrouchToggled = active;
    if (active) this.touchWalkToggled = false;
    this.emitTelemetryNow();
  }

  public toggleTouchCrouch(): void {
    this.setTouchCrouch(!this.touchCrouchToggled);
  }

  public resetTouchInputs(): void {
    this.joystickInput.x = 0;
    this.joystickInput.y = 0;
    this.touchWalkToggled = false;
    this.touchCrouchToggled = false;
    this.isFiring = false;
    this.emitTelemetryNow();
  }

  public setCameraSensitivity(sensitivity: number): void {
    this.cameraSensitivity = THREE.MathUtils.clamp(sensitivity, 0.4, 2.2);
  }

  public equipSlot(slot: WeaponSlot): void {
    if (!this.playerAlive) return;
    let targetWeapon: WeaponId | null = null;
    if (slot === 'primary') targetWeapon = this.primaryWeapon;
    else if (slot === 'sidearm') targetWeapon = this.sidearmWeapon;
    else targetWeapon = this.meleeWeapon;

    if (!targetWeapon) return;
    if (this.activeSlot === slot && this.weapon.id === targetWeapon) return;

    if (!this.weapon.isMelee) {
      this.ammoMap[this.weapon.id] = this.ammoInMag;
      this.reserveMap[this.weapon.id] = this.reserveAmmo;
    }

    this.activeSlot = slot;
    this.weapon = WEAPON_CONFIGS[targetWeapon];
    this.ammoInMag = this.weapon.isMelee
      ? 0
      : (this.ammoMap[targetWeapon] ?? this.weapon.magazineSize);
    this.reserveAmmo = this.weapon.isMelee
      ? 0
      : (this.reserveMap[targetWeapon] ??
          Math.max(0, this.weapon.totalMagazines - 1) * this.weapon.magazineSize);

    this.isReloading = false;
    this.reloadTimer = 0;
    this.boltCycleTimer = 0;
    this.spinUpTimer = 0;
    this.spinSoundPlayed = false;
    this.isFiring = false;
    this.isAiming = false;
    this.sprayShotIndex = 0;
    this.recoilPitchRad = 0;
    this.recoilYawRad = 0;

    this.fpsViewmodel.setWeapon(targetWeapon);
    this.character.setWeapon(targetWeapon);
    this.applyViewModeVisibility();
    this.emitTelemetryNow();
  }

  public canOpenShop(): boolean {
    if (this.mode === 'practice') return true;
    return this.playerAlive && this.matchPhase === 'BUY_PHASE';
  }

  public skipBuyPhase(): void {
    if (this.mode !== 'match' || this.matchPhase !== 'BUY_PHASE') return;
    this.beginCombatPhase();
  }

  private beginCombatPhase(): void {
    if (this.matchPhase !== 'BUY_PHASE') return;
    this.matchPhase = 'PLAYING';
    this.buyTimeLeftSec = 0;
    if (this.buyBarrierGroup) {
      this.buyBarrierGroup.visible = false;
    }
    this.rebalanceBotLanes();
    this.emitTelemetryNow();
  }

  public buyWeapon(weaponId: WeaponId): { ok: boolean; reason?: string } {
    if (!this.canOpenShop()) {
      return { ok: false, reason: 'Hết 18s mua đồ (chờ round sau)' };
    }
    const cfg = WEAPON_CONFIGS[weaponId];
    if (!cfg || cfg.isMelee) return { ok: false, reason: 'Không hợp lệ' };

    const alreadyEquipped =
      (cfg.slot === 'primary' && this.primaryWeapon === weaponId) ||
      (cfg.slot === 'sidearm' && this.sidearmWeapon === weaponId);

    const maxReserve = Math.max(0, cfg.totalMagazines - 1) * cfg.magazineSize;
    const curMag = this.ammoMap[weaponId] ?? cfg.magazineSize;
    const curReserve = this.reserveMap[weaponId] ?? maxReserve;

    if (alreadyEquipped && curMag === cfg.magazineSize && curReserve === maxReserve) {
      this.equipSlot(cfg.slot);
      return { ok: true };
    }

    // Hoàn lại số tiền đã trả cho slot này trong lần mua hiện tại (Valorant-style swap)
    const refundable =
      cfg.slot === 'primary' ? this.paidThisRoundPrimary : this.paidThisRoundSidearm;

    if (this.creds + refundable < cfg.price) {
      return { ok: false, reason: 'Không đủ tiền' };
    }

    this.creds = this.creds + refundable - cfg.price;
    if (cfg.slot === 'primary') {
      this.paidThisRoundPrimary = cfg.price;
      this.primaryWeapon = weaponId;
    } else if (cfg.slot === 'sidearm') {
      this.paidThisRoundSidearm = cfg.price;
      this.sidearmWeapon = weaponId;
    }

    this.ammoMap[weaponId] = cfg.magazineSize;
    this.reserveMap[weaponId] = maxReserve;
    if (this.weapon.id === weaponId) {
      this.ammoInMag = cfg.magazineSize;
      this.reserveAmmo = maxReserve;
    }
    this.sound.playReloadComplete();
    this.equipSlot(cfg.slot);
    this.emitTelemetryNow();
    return { ok: true };
  }

  public refundWeaponSlot(slot: 'primary' | 'sidearm'): { ok: boolean; reason?: string } {
    if (!this.canOpenShop()) {
      return { ok: false, reason: 'Chỉ hoàn tiền được trong 18s chuẩn bị' };
    }
    if (slot === 'primary') {
      if (this.paidThisRoundPrimary <= 0 || !this.primaryWeapon) {
        return { ok: false, reason: 'Không thể hoàn tiền súng từ round trước' };
      }
      this.creds += this.paidThisRoundPrimary;
      this.paidThisRoundPrimary = 0;
      this.primaryWeapon = null;
      if (this.activeSlot === 'primary') {
        this.equipSlot('sidearm');
      }
      this.sound.playReload();
      this.emitTelemetryNow();
      return { ok: true };
    }

    if (this.paidThisRoundSidearm <= 0 || this.sidearmWeapon === 'classic') {
      return { ok: false, reason: 'Không thể hoàn tiền súng ngắn từ round trước' };
    }
    this.creds += this.paidThisRoundSidearm;
    this.paidThisRoundSidearm = 0;
    this.sidearmWeapon = 'classic';
    const classicCfg = WEAPON_CONFIGS.classic;
    this.ammoMap.classic = classicCfg.magazineSize;
    this.reserveMap.classic =
      Math.max(0, classicCfg.totalMagazines - 1) * classicCfg.magazineSize;
    if (this.activeSlot === 'sidearm') {
      this.weapon = classicCfg;
      this.ammoInMag = classicCfg.magazineSize;
      this.reserveAmmo = this.reserveMap.classic;
      this.fpsViewmodel.setWeapon('classic');
      this.character.setWeapon('classic');
      this.applyViewModeVisibility();
    }
    this.sound.playReload();
    this.emitTelemetryNow();
    return { ok: true };
  }

  public buyArmor(tier: Exclude<ArmorTier, 'none'>): { ok: boolean; reason?: string } {
    if (!this.canOpenShop()) {
      return { ok: false, reason: 'Hết 18s mua đồ (chờ round sau)' };
    }
    const opt = ARMOR_SHOP_OPTIONS.find((a) => a.tier === tier);
    if (!opt) return { ok: false };

    if (this.armorTier === tier && this.playerArmor >= opt.points) {
      return { ok: true };
    }

    const refundable = this.paidThisRoundArmor;
    if (this.creds + refundable < opt.price) {
      return { ok: false, reason: 'Không đủ tiền' };
    }

    this.creds = this.creds + refundable - opt.price;
    this.paidThisRoundArmor = opt.price;
    this.armorTier = tier;
    this.playerMaxArmor = opt.points;
    this.playerArmor = opt.points;
    this.sound.playReload();
    this.emitTelemetryNow();
    return { ok: true };
  }

  public refundArmor(): { ok: boolean; reason?: string } {
    if (!this.canOpenShop()) {
      return { ok: false, reason: 'Chỉ hoàn tiền được trong 18s chuẩn bị' };
    }
    if (this.paidThisRoundArmor <= 0) {
      return { ok: false, reason: 'Không thể hoàn tiền giáp từ round trước' };
    }
    this.creds += this.paidThisRoundArmor;
    this.paidThisRoundArmor = 0;
    this.armorTier = 'none';
    this.playerMaxArmor = 0;
    this.playerArmor = 0;
    this.sound.playReload();
    this.emitTelemetryNow();
    return { ok: true };
  }

  public refillCreds(): void {
    if (this.mode !== 'practice') return;
    this.creds = 9000;
    this.emitTelemetryNow();
  }

  public restartMatch(): void {
    if (this.mode !== 'match') return;
    this.roundNumber = 1;
    this.allyScore = 0;
    this.enemyScore = 0;
    this.creds = 800;
    this.paidThisRoundPrimary = 0;
    this.paidThisRoundSidearm = 0;
    this.paidThisRoundArmor = 0;
    this.killsCount = 0;
    this.hitsCount = 0;
    this.shotsFired = 0;
    this.playerAlive = false; // Ép reset về Classic + 0 Giáp
    for (const bot of this.combatBots) {
      bot.resetEconomyForNewMatch();
    }
    this.startNextMatchRound();
  }

  public cycleSpectateTarget(dir: 1 | -1 = 1): void {
    const aliveAllies = this.combatBots.filter((b) => b.team === 'ally' && b.state === 'ALIVE');
    if (aliveAllies.length === 0) {
      this.spectateBotId = null;
      return;
    }
    const idx = aliveAllies.findIndex((b) => b.id === this.spectateBotId);
    const nextIdx =
      idx === -1 ? 0 : (idx + dir + aliveAllies.length) % aliveAllies.length;
    this.spectateBotId = aliveAllies[nextIdx].id;
    this.emitTelemetryNow();
  }

  public setAppearance(appearance: CharacterAppearance): void {
    this.character.applyAppearance(appearance);
    this.fpsViewmodel.rebuildArms(appearance);
  }

  public setViewMode(mode: CameraViewMode): void {
    this.viewMode = mode;
    if (mode === 'tps') {
      this.targetPitch = THREE.MathUtils.clamp(this.targetPitch, -0.38, 0.68);
    }
    this.applyViewModeVisibility();
    this.emitTelemetryNow();
  }

  public toggleViewMode(): void {
    this.setViewMode(this.viewMode === 'fps' ? 'tps' : 'fps');
  }

  public setAiming(active: boolean): void {
    if (!this.playerAlive || !this.weapon.canAim) return;
    if ((this.isReloading || this.boltCycleTimer > 0) && active) return;
    this.isAiming = active;
    this.applyViewModeVisibility();
    this.emitTelemetryNow();
  }

  public toggleAim(): void {
    if (!this.playerAlive || !this.weapon.canAim || this.isReloading || this.boltCycleTimer > 0) {
      return;
    }
    this.isAiming = !this.isAiming;
    this.applyViewModeVisibility();
    this.emitTelemetryNow();
  }

  public triggerSecondaryAction(): void {
    if (!this.playerAlive) {
      this.cycleSpectateTarget(-1);
      return;
    }
    if (this.isUiBlocked() || this.isReloading || this.boltCycleTimer > 0) return;
    if (this.weapon.altFireBurstCount && this.weapon.altFireBurstCount > 0) {
      if (this.matchPhase !== 'PLAYING') return;
      if (this.fireCooldown <= 0) {
        this.fireBurstShot(this.weapon.altFireBurstCount);
      }
      return;
    }
    this.toggleAim();
  }

  public tryJump(): void {
    if (
      !this.playerAlive ||
      !this.isGrounded ||
      (this.matchPhase !== 'PLAYING' && this.matchPhase !== 'BUY_PHASE')
    ) {
      return;
    }
    this.verticalVel = JUMP_VELOCITY;
    this.isGrounded = false;
    this.emitTelemetryNow();
  }

  public toggleMute(): void {
    this.sound.muted = !this.sound.muted;
    this.emitTelemetryNow();
  }

  public clearBulletDecals(): void {
    for (const d of this.decals) {
      this.decalGroup.remove(d.mesh);
      d.mat.dispose();
    }
    this.decals = [];
  }

  public reloadWeapon(): void {
    if (!this.playerAlive || this.weapon.isMelee) return;
    if (
      this.isReloading ||
      this.ammoInMag >= this.weapon.magazineSize ||
      this.reserveAmmo <= 0
    ) {
      return;
    }
    this.isReloading = true;
    this.reloadTimer = this.weapon.reloadSeconds;
    this.reloadBoltSoundPlayed = false;
    this.boltCycleTimer = 0;
    this.spinUpTimer = 0;
    this.spinSoundPlayed = false;
    this.isFiring = false;
    this.isAiming = false;
    this.applyViewModeVisibility();
    this.sound.playReload();
    this.emitTelemetryNow();
  }

  public setFiring(active: boolean): void {
    if (!this.playerAlive) {
      if (active) this.cycleSpectateTarget(1);
      this.isFiring = false;
      return;
    }
    if (this.isUiBlocked() || this.matchPhase !== 'PLAYING') {
      this.isFiring = false;
      return;
    }
    this.isFiring = active;
    if (!active) {
      this.spinSoundPlayed = false;
      return;
    }

    if (this.weapon.spinUpSeconds && this.spinUpTimer < this.weapon.spinUpSeconds) {
      if (!this.spinSoundPlayed) {
        this.spinSoundPlayed = true;
        this.sound.playSpinUpTick();
      }
      return;
    }

    if (!this.isReloading && this.boltCycleTimer <= 0 && this.fireCooldown <= 0) {
      if (!this.weapon.isMelee && this.ammoInMag <= 0 && this.reserveAmmo <= 0) {
        this.sound.playEmptyClick();
        this.fireCooldown = 0.2;
        return;
      }
      this.fireSingleShot();
      this.fireCooldown = 60 / this.weapon.rpm;
    }
  }

  private computeShotSpreadDeg(): {
    horizDeg: number;
    vertDeg: number;
    visualSpreadPx: number;
    recoilScale: number;
  } {
    if (this.weapon.isMelee) {
      return { horizDeg: 0, vertDeg: 0, visualSpreadPx: 3, recoilScale: 0 };
    }

    const isMoving = this.currentMoveFactor > 0.08;
    const isAirborne = !this.isGrounded;
    const sprayRatio = Math.min(1, this.sprayShotIndex / 14);
    const baseSpread = this.weapon.baseInaccuracyDeg + this.weapon.sprayInaccuracyDeg * sprayRatio;

    if (isAirborne) {
      if (this.isAiming) {
        const visualSpreadPx = Math.round(4 + baseSpread * 3.4 + this.sprayShotIndex * 0.45);
        return {
          horizDeg: baseSpread,
          vertDeg: baseSpread,
          visualSpreadPx,
          recoilScale: 1.0
        };
      }

      const jumpPenalty = this.weapon.runInaccuracyDeg;
      const vertDeg = baseSpread + jumpPenalty * 0.45;
      const horizDeg = baseSpread + jumpPenalty * this.weapon.horizontalMoveBias;
      const visualSpreadPx = Math.round(4 + horizDeg * 3.4 + this.sprayShotIndex * 0.45);
      return { horizDeg, vertDeg, visualSpreadPx, recoilScale: 1.0 };
    }

    let movePenalty = 0;
    if (isMoving) {
      const moveBase =
        this.isWalkingActive || this.isCrouchingActive
          ? this.weapon.walkInaccuracyDeg
          : this.weapon.runInaccuracyDeg;
      movePenalty = moveBase * this.currentMoveFactor;
    }

    const stanceSpreadFactor =
      (this.isCrouchingActive ? this.weapon.crouchSpreadMultiplier : 1.0) *
      (this.isAiming ? this.weapon.adsSpreadMultiplier : 1.0);

    const recoilScale =
      (this.isCrouchingActive ? this.weapon.crouchRecoilMultiplier : 1.0) *
      (this.isAiming ? this.weapon.adsRecoilMultiplier : 1.0);

    const vertDeg = (baseSpread + movePenalty * 0.45) * stanceSpreadFactor;
    const horizDeg =
      (baseSpread + movePenalty * this.weapon.horizontalMoveBias) * stanceSpreadFactor;

    const visualSpreadPx = Math.round(4 + horizDeg * 3.4 + this.sprayShotIndex * 0.45);
    return { horizDeg, vertDeg, visualSpreadPx, recoilScale };
  }

  private isDescendantOf(obj: THREE.Object3D, ancestor: THREE.Object3D): boolean {
    let curr: THREE.Object3D | null = obj;
    while (curr) {
      if (curr === ancestor) return true;
      curr = curr.parent;
    }
    return false;
  }

  public fireSingleShot(): void {
    if (
      this.disposed ||
      !this.playerAlive ||
      this.isReloading ||
      this.boltCycleTimer > 0 ||
      this.isUiBlocked() ||
      this.matchPhase !== 'PLAYING'
    ) {
      return;
    }

    if (this.weapon.isMelee) {
      this.sound.playMeleeSlash();
      this.fpsViewmodel.triggerMeleeSwing();
      this.camera.updateMatrixWorld(true);
      const camForward = new THREE.Vector3();
      this.camera.getWorldDirection(camForward);
      this.raycaster.set(this.camera.position, camForward);
      this.raycaster.far = this.weapon.meleeRangeMeters ?? 2.8;
      const hits = this.raycaster.intersectObjects([this.targetsGroup, this.worldGroup], true);
      this.raycaster.far = Infinity;

      if (hits.length > 0) {
        this.resolvePlayerHit(hits[0]);
      }
      this.emitTelemetryNow();
      return;
    }

    if (this.ammoInMag <= 0) {
      if (this.reserveAmmo > 0) {
        this.reloadWeapon();
      } else {
        this.sound.playEmptyClick();
        this.isFiring = false;
        this.emitTelemetryNow();
      }
      return;
    }

    this.ammoInMag -= 1;
    this.ammoMap[this.weapon.id] = this.ammoInMag;
    this.shotsFired += 1;
    this.sprayIdleTimer = 0;
    this.sound.playGunshot(this.weapon.id, false);

    const { horizDeg, vertDeg, recoilScale } = this.computeShotSpreadDeg();
    this.castAndResolveBullet(horizDeg, vertDeg);

    const pattern = this.weapon.sprayPattern;
    const step = pattern[Math.min(this.sprayShotIndex, pattern.length - 1)];
    this.recoilPitchRad += THREE.MathUtils.degToRad(step.pitchDeg * recoilScale);
    this.recoilYawRad += THREE.MathUtils.degToRad(step.yawDeg * recoilScale);
    this.sprayShotIndex = Math.min(pattern.length - 1, this.sprayShotIndex + 1);

    if (this.viewMode === 'fps') {
      this.fpsViewmodel.triggerRecoil(recoilScale);
    } else {
      this.character.triggerRecoil();
    }

    if (this.weapon.boltCycleSeconds && this.ammoInMag > 0) {
      if (this.weapon.unscopeAfterShot) {
        this.isAiming = false;
      }
      this.boltCycleTimer = this.weapon.boltCycleSeconds;
      this.boltSoundPlayed = false;
      this.applyViewModeVisibility();
      this.emitTelemetryNow();
      return;
    }

    if (this.ammoInMag === 0) {
      if (this.weapon.unscopeAfterShot) {
        this.isAiming = false;
        this.applyViewModeVisibility();
      }
      if (this.reserveAmmo > 0) {
        this.reloadWeapon();
      } else {
        this.isFiring = false;
        this.emitTelemetryNow();
      }
    } else {
      this.emitTelemetryNow();
    }
  }

  private fireBurstShot(pelletCount: number): void {
    if (
      this.disposed ||
      !this.playerAlive ||
      this.isReloading ||
      this.shopOpen ||
      this.matchPhase !== 'PLAYING'
    ) {
      return;
    }
    if (this.ammoInMag <= 0) {
      if (this.reserveAmmo > 0) {
        this.reloadWeapon();
      } else {
        this.sound.playEmptyClick();
        this.emitTelemetryNow();
      }
      return;
    }

    const pellets = Math.min(pelletCount, this.ammoInMag);
    this.ammoInMag -= pellets;
    this.ammoMap[this.weapon.id] = this.ammoInMag;
    this.shotsFired += pellets;
    this.sprayIdleTimer = 0;
    this.fireCooldown = this.weapon.altFireCooldownSec ?? 0.48;
    this.sound.playGunshot(this.weapon.id, true);

    const { horizDeg, vertDeg } = this.computeShotSpreadDeg();
    const burstSpread = this.weapon.altFireSpreadDeg ?? 4.5;

    for (let i = 0; i < pellets; i++) {
      this.castAndResolveBullet(horizDeg + burstSpread, vertDeg + burstSpread * 0.85);
    }

    this.recoilPitchRad += THREE.MathUtils.degToRad(1.9);
    if (this.viewMode === 'fps') {
      this.fpsViewmodel.triggerRecoil(1.4);
    } else {
      this.character.triggerRecoil();
    }

    if (this.ammoInMag === 0 && this.reserveAmmo > 0) {
      this.reloadWeapon();
    } else {
      this.emitTelemetryNow();
    }
  }

  private castAndResolveBullet(horizDeg: number, vertDeg: number): void {
    this.camera.updateMatrixWorld(true);
    const camForward = new THREE.Vector3();
    this.camera.getWorldDirection(camForward);
    const camRight = new THREE.Vector3().crossVectors(camForward, this.camera.up).normalize();
    const camUp = new THREE.Vector3().crossVectors(camRight, camForward).normalize();

    const randAngle = Math.random() * Math.PI * 2;
    const randRadius = Math.sqrt(Math.random());
    const offsetHorizRad = THREE.MathUtils.degToRad(horizDeg) * Math.cos(randAngle) * randRadius;
    const offsetVertRad = THREE.MathUtils.degToRad(vertDeg) * Math.sin(randAngle) * randRadius;

    const rayDir = camForward
      .clone()
      .addScaledVector(camRight, Math.tan(offsetHorizRad))
      .addScaledVector(camUp, Math.tan(offsetVertRad))
      .normalize();

    this.raycaster.set(this.camera.position, rayDir);
    const hits = this.raycaster.intersectObjects([this.targetsGroup, this.worldGroup], true);

    const fallbackEnd = this.camera.position.clone().addScaledVector(rayDir, 85);
    const hitPoint = hits.length > 0 ? hits[0].point.clone() : fallbackEnd;

    const muzzlePos =
      this.viewMode === 'fps'
        ? this.fpsViewmodel.getMuzzleWorldPosition(new THREE.Vector3())
        : this.character.getMuzzleWorldPosition(new THREE.Vector3());

    this.muzzleFlashMesh.position.copy(muzzlePos);
    this.muzzleFlashMesh.rotation.set(
      Math.random() * Math.PI,
      Math.random() * Math.PI,
      Math.random() * Math.PI
    );
    this.muzzleFlashMesh.visible = true;
    this.muzzleFlashTimer = 0.045;

    this.spawnTracer(muzzlePos, hitPoint);

    if (hits.length > 0) {
      this.resolvePlayerHit(hits[0]);
    }
  }

  private resolvePlayerHit(hitInfo: THREE.Intersection): void {
    const hitInsideTargets = this.isDescendantOf(hitInfo.object, this.targetsGroup);
    const dummy = hitInfo.object.userData.dummyTarget as DummyTarget | undefined;
    const bot = hitInfo.object.userData.combatBot as CombatBot | undefined;
    const zone = hitInfo.object.userData.hitboxZone as HitboxZone | undefined;

    if (dummy && zone && dummy.state === 'ALIVE') {
      const dmgResult = calculateValorantDamage(this.weapon, zone, hitInfo.distance);
      const applyRes = dummy.applyDamage(zone, dmgResult.rawDamage, true);
      this.recordHitFeedback(
        zone,
        dmgResult.rangeLabel,
        dmgResult.rawDamage,
        applyRes.hpDamage,
        applyRes.armorDamage,
        hitInfo.distance,
        dmgResult.isHeadshot,
        applyRes.killed,
        applyRes.hpRemaining,
        applyRes.maxHp,
        applyRes.armorRemaining,
        applyRes.maxArmor,
        hitInfo.point
      );
      return;
    }

    if (bot && zone && bot.state === 'ALIVE') {
      // Không bắn đồng đội Phe Ta
      if (bot.team === 'ally') {
        this.spawnImpactSparks(hitInfo.point, false);
        return;
      }
      const dmgResult = calculateValorantDamage(this.weapon, zone, hitInfo.distance);
      const applyRes = bot.applyDamage(dmgResult.rawDamage, zone, this.character.root.position);
      this.recordHitFeedback(
        zone,
        dmgResult.rangeLabel,
        dmgResult.rawDamage,
        applyRes.hpDamage,
        applyRes.armorDamage,
        hitInfo.distance,
        dmgResult.isHeadshot,
        applyRes.killed,
        applyRes.hpRemaining,
        applyRes.maxHp,
        applyRes.armorRemaining,
        applyRes.maxArmor,
        hitInfo.point
      );
      return;
    }

    if (!hitInsideTargets) {
      this.spawnImpactSparks(hitInfo.point, false);
      if (hitInfo.face) {
        this.spawnBulletDecal(hitInfo.point, hitInfo.face.normal, hitInfo.object);
      }
    } else {
      this.spawnImpactSparks(hitInfo.point, false);
    }
  }

  private recordHitFeedback(
    zone: HitboxZone,
    rangeLabel: string,
    damage: number,
    hpDamage: number,
    armorDamage: number,
    distanceMeters: number,
    isHeadshot: boolean,
    killed: boolean,
    targetHp: number,
    targetMaxHp: number,
    targetArmor: number,
    targetMaxArmor: number,
    hitPoint: THREE.Vector3
  ): void {
    this.sound.playHitmarker(isHeadshot);
    this.hitsCount += 1;
    if (killed) {
      this.killsCount += 1;
      this.creds += 300;
    }
    this.hitEventSeq += 1;
    this.lastHitTimestamp = Date.now();
    this.lastHit = {
      id: this.hitEventSeq,
      zone,
      zoneLabel: HITBOX_LABELS[zone],
      rangeLabel,
      damage,
      hpDamage,
      armorDamage,
      distanceMeters: Number(distanceMeters.toFixed(1)),
      isHeadshot,
      killed,
      targetHp,
      targetMaxHp,
      targetArmor,
      targetMaxArmor
    };
    this.spawnImpactSparks(hitPoint, true);
  }

  private applyDamageToPlayer(rawDamage: number): void {
    if (!this.playerAlive || this.matchPhase !== 'PLAYING') return;

    let armorDmg = 0;
    let hpDmg = rawDamage;
    if (this.playerArmor > 0) {
      armorDmg = Math.min(this.playerArmor, Math.round(rawDamage * 0.66));
      this.playerArmor -= armorDmg;
      hpDmg = Math.max(1, rawDamage - armorDmg);
    }

    this.playerHp = Math.max(0, this.playerHp - hpDmg);
    this.damageFlashTimer = 0.22;

    if (this.playerHp <= 0) {
      this.playerHp = 0;
      this.playerAlive = false;
      this.isFiring = false;
      this.isAiming = false;
      this.isReloading = false;
      this.applyViewModeVisibility();
      this.cycleSpectateTarget(1);
    }
  }

  private spawnBulletDecal(
    point: THREE.Vector3,
    localNormal: THREE.Vector3,
    object: THREE.Object3D
  ): void {
    const worldNormal = localNormal.clone();
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(object.matrixWorld);
    worldNormal.applyMatrix3(normalMatrix).normalize();

    const mat = new THREE.MeshBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.92,
      polygonOffset: true,
      polygonOffsetFactor: -1
    });
    const mesh = new THREE.Mesh(this.decalGeo, mat);
    mesh.position.copy(point).addScaledVector(worldNormal, 0.012);
    mesh.lookAt(point.clone().add(worldNormal));

    this.decalGroup.add(mesh);
    this.decals.push({ mesh, mat, life: DECAL_LIFETIME_SEC });

    if (this.decals.length > MAX_DECALS) {
      const oldest = this.decals.shift();
      if (oldest) {
        this.decalGroup.remove(oldest.mesh);
        oldest.mat.dispose();
      }
    }
  }

  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3): void {
    const distance = start.distanceTo(end);
    if (distance < 0.1) return;

    const mat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.92
    });
    const mesh = new THREE.Mesh(this.tracerGeo, mat);
    mesh.scale.set(1, 1, distance);
    mesh.position.copy(start).lerp(end, 0.5);
    mesh.lookAt(end);

    this.fxGroup.add(mesh);
    this.tracers.push({ mesh, mat, life: 0.07, maxLife: 0.07 });
  }

  private spawnImpactSparks(point: THREE.Vector3, hitTarget: boolean): void {
    const count = hitTarget ? 10 : 5;
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: hitTarget ? 0xf43f5e : 0xfbbf24,
        transparent: true,
        opacity: 1
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.copy(point);
      this.fxGroup.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      const speed = 2.0 + Math.random() * 3.5;
      this.sparks.push({
        mesh,
        mat,
        vx: Math.cos(angle) * speed,
        vy: 1.5 + Math.random() * 3.5,
        vz: Math.sin(angle) * speed,
        life: 0.22 + Math.random() * 0.14,
        maxLife: 0.36
      });
    }
  }

  public rotateCameraByDelta(deltaX: number, deltaY: number): void {
    if (this.isUiBlocked() || !this.playerAlive) return;
    const adsSensFactor = this.isAiming ? (this.weapon.hasSniperScope ? 0.52 : 0.65) : 1.0;
    const yawSensitivity =
      (this.viewMode === 'fps' ? 0.0032 : 0.0040) * adsSensFactor * this.cameraSensitivity;
    const pitchSensitivity =
      (this.viewMode === 'fps' ? 0.0028 : 0.0034) * adsSensFactor * this.cameraSensitivity;
    const minPitch = this.viewMode === 'fps' ? -1.22 : -0.38;
    const maxPitch = this.viewMode === 'fps' ? 1.22 : 0.68;

    this.targetYaw -= deltaX * yawSensitivity;
    this.targetPitch = THREE.MathUtils.clamp(
      this.targetPitch + deltaY * pitchSensitivity,
      minPitch,
      maxPitch
    );
  }

  public adjustZoom(delta: number): void {
    if (this.isUiBlocked() || !this.playerAlive) return;
    if (this.viewMode === 'fps') {
      this.baseFpsFov = THREE.MathUtils.clamp(this.baseFpsFov + delta * 0.02, 56, 78);
    } else {
      this.camDistance = THREE.MathUtils.clamp(this.camDistance + delta * 0.004, 2.7, 7.2);
    }
  }

  private resolveMovementInput(): { strafe: number; forward: number } {
    if (
      this.isUiBlocked() ||
      !this.playerAlive ||
      (this.matchPhase !== 'PLAYING' && this.matchPhase !== 'BUY_PHASE')
    ) {
      return { strafe: 0, forward: 0 };
    }
    let keyStrafe = 0;
    let keyForward = 0;

    if (this.keysPressed.has('KeyW') || this.keysPressed.has('ArrowUp')) keyForward += 1;
    if (this.keysPressed.has('KeyS') || this.keysPressed.has('ArrowDown')) keyForward -= 1;
    if (this.keysPressed.has('KeyD') || this.keysPressed.has('ArrowRight')) keyStrafe += 1;
    if (this.keysPressed.has('KeyA') || this.keysPressed.has('ArrowLeft')) keyStrafe -= 1;

    return {
      strafe: THREE.MathUtils.clamp(keyStrafe + this.joystickInput.x, -1, 1),
      forward: THREE.MathUtils.clamp(keyForward + this.joystickInput.y, -1, 1)
    };
  }

  private updateCameraTransform(dt: number, moveFactor: number): void {
    // Nếu người chơi đã chết trong round -> camera chuyển sang góc quay theo dõi đồng đội!
    if (!this.playerAlive && this.mode === 'match') {
      let targetBot = this.combatBots.find(
        (b) => b.id === this.spectateBotId && b.team === 'ally' && b.state === 'ALIVE'
      );
      if (!targetBot) {
        this.cycleSpectateTarget(1);
        targetBot = this.combatBots.find(
          (b) => b.id === this.spectateBotId && b.team === 'ally' && b.state === 'ALIVE'
        );
      }

      if (Math.abs(this.currentFov - 68) > 0.1) {
        this.currentFov = 68;
        this.camera.fov = 68;
        this.camera.updateProjectionMatrix();
      }

      if (targetBot) {
        const fwd = targetBot.getViewForward();
        const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
        const pos = targetBot.group.position;
        const desiredCam = new THREE.Vector3(
          pos.x - fwd.x * 3.1 + right.x * 0.55,
          2.65,
          pos.z - fwd.z * 3.1 + right.z * 0.55
        );
        this.camera.position.lerp(desiredCam, Math.min(10 * dt, 1));
        const lookAtPos = new THREE.Vector3(
          pos.x + fwd.x * 12,
          2.0,
          pos.z + fwd.z * 12
        );
        this.camera.lookAt(lookAtPos);
      }
      return;
    }

    const yawBlend = this.viewMode === 'fps' ? Math.min(34 * dt, 1) : Math.min(24 * dt, 1);
    const bodyBlend = Math.min(18 * dt, 1);

    this.cameraYaw += (this.targetYaw - this.cameraYaw) * yawBlend;
    this.cameraPitch += (this.targetPitch - this.cameraPitch) * yawBlend;

    const targetEyeHeight = this.isCrouchingActive ? CROUCH_EYE_HEIGHT : STAND_EYE_HEIGHT;
    this.currentEyeHeight += (targetEyeHeight - this.currentEyeHeight) * Math.min(14 * dt, 1);

    const targetFov = this.isAiming
      ? this.weapon.adsFov
      : this.viewMode === 'fps'
      ? this.baseFpsFov
      : 56;
    if (Math.abs(this.currentFov - targetFov) > 0.05) {
      const fovLerp =
        this.weapon.hasSniperScope && this.isAiming
          ? Math.min(48 * dt, 1)
          : Math.min(18 * dt, 1);
      this.currentFov += (targetFov - this.currentFov) * fovLerp;
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    this.sprayIdleTimer += dt;
    if (!this.isFiring && this.sprayIdleTimer > 0.14) {
      const recoveryRad = THREE.MathUtils.degToRad(this.weapon.recoverySpeedDeg) * dt;
      if (Math.abs(this.recoilPitchRad) <= recoveryRad) {
        this.recoilPitchRad = 0;
      } else {
        this.recoilPitchRad -= Math.sign(this.recoilPitchRad) * recoveryRad;
      }

      if (Math.abs(this.recoilYawRad) <= recoveryRad) {
        this.recoilYawRad = 0;
      } else {
        this.recoilYawRad -= Math.sign(this.recoilYawRad) * recoveryRad;
      }

      if (this.recoilPitchRad === 0 && this.recoilYawRad === 0) {
        this.sprayShotIndex = 0;
      }
    }

    const effectiveYaw = this.cameraYaw - this.recoilYawRad;
    this.bodyYaw += (effectiveYaw - this.bodyYaw) * bodyBlend;
    this.character.root.rotation.y = this.bodyYaw;

    const forwardX = -Math.sin(effectiveYaw);
    const forwardZ = -Math.cos(effectiveYaw);
    const charPos = this.character.root.position;

    if (this.viewMode === 'fps') {
      const effectivePitch = THREE.MathUtils.clamp(
        this.cameraPitch - this.recoilPitchRad,
        -1.35,
        1.35
      );
      const cosP = Math.cos(effectivePitch);
      const aimDir = new THREE.Vector3(
        forwardX * cosP,
        -Math.sin(effectivePitch),
        forwardZ * cosP
      );

      if (moveFactor > 0.05) {
        const bobRate = this.isWalkingActive || this.isCrouchingActive ? 6.5 : 10.5;
        this.headBobTime += dt * bobRate;
      }
      const bobScale = this.isWalkingActive || this.isCrouchingActive ? 0.015 : 0.036;
      const headBobY =
        this.isGrounded && moveFactor > 0.05
          ? Math.abs(Math.sin(this.headBobTime)) * bobScale * moveFactor
          : 0;

      this.camera.position.set(charPos.x, charPos.y + this.currentEyeHeight + headBobY, charPos.z);
      const lookTarget = this.camera.position.clone().addScaledVector(aimDir, 24);
      this.camera.lookAt(lookTarget);
      return;
    }

    const effectivePitch = THREE.MathUtils.clamp(
      this.cameraPitch - this.recoilPitchRad,
      -0.45,
      0.72
    );
    const rightX = Math.cos(effectiveYaw);
    const rightZ = -Math.sin(effectiveYaw);

    const shoulderPivot = new THREE.Vector3(
      charPos.x + rightX * SHOULDER_OFFSET_RIGHT,
      charPos.y + this.currentEyeHeight,
      charPos.z + rightZ * SHOULDER_OFFSET_RIGHT
    );

    const cosP = Math.cos(effectivePitch);
    const aimDir = new THREE.Vector3(
      forwardX * cosP,
      -Math.sin(effectivePitch),
      forwardZ * cosP
    );

    const tpsDist = this.isAiming ? Math.min(this.camDistance, 2.75) : this.camDistance;
    this.camera.position.set(
      shoulderPivot.x - aimDir.x * tpsDist,
      Math.max(0.45, shoulderPivot.y - aimDir.y * tpsDist),
      shoulderPivot.z - aimDir.z * tpsDist
    );

    const lookTarget = shoulderPivot.clone().addScaledVector(aimDir, 22);
    this.camera.lookAt(lookTarget);
  }

  private getTeamCounts(): { allyAlive: number; enemyAlive: number } {
    let allyAlive = this.playerAlive ? 1 : 0;
    let enemyAlive = 0;
    for (const bot of this.combatBots) {
      if (bot.state !== 'ALIVE') continue;
      if (bot.team === 'ally') allyAlive += 1;
      else enemyAlive += 1;
    }
    return { allyAlive, enemyAlive };
  }

  private finishRound(winner: 'ally' | 'enemy' | 'draw', reason: string): void {
    if (this.matchPhase !== 'PLAYING') return;
    this.matchPhase = 'ROUND_END';
    this.roundTransitionTimer = 3.5;
    this.roundWinner = winner;
    this.roundEndReason = reason;
    this.isFiring = false;
    this.isAiming = false;

    if (winner === 'ally') {
      this.allyScore += 1;
      this.roundRewardCreds = 3000;
    } else if (winner === 'enemy') {
      this.enemyScore += 1;
      this.roundRewardCreds = 1900;
    } else {
      this.roundRewardCreds = 2200;
    }

    this.creds += this.roundRewardCreds;
    for (const bot of this.combatBots) {
      if (winner === 'draw') {
        bot.awardCreds(2200);
      } else {
        bot.awardCreds(bot.team === winner ? 3000 : 1900);
      }
    }
    this.emitTelemetryNow();
  }

  private getPlayerCurrentLane(): LaneId {
    const px = this.character.root.position.x;
    if (px < -12) return 'left';
    if (px > 12) return 'right';
    return 'mid';
  }

  private rebalanceBotLanes(): void {
    if (!this.laneWaypoints || this.combatBots.length === 0) return;

    const lanes: LaneId[] = ['left', 'mid', 'right'];
    const rebalanceTeam = (team: 'ally' | 'enemy') => {
      const aliveBots = this.combatBots.filter(
        (b) => b.team === team && b.state === 'ALIVE'
      );
      if (aliveBots.length === 0) return;

      const counts: Record<LaneId, number> = { left: 0, mid: 0, right: 0 };
      if (team === 'ally' && this.playerAlive && this.mode === 'match') {
        counts[this.getPlayerCurrentLane()] += 1;
      }
      for (const b of aliveBots) {
        counts[b.assignedLane] += 1;
      }

      // Chuyển bớt bot khỏi đường đang quá đông sang đường ít người hơn
      for (let guard = 0; guard < aliveBots.length; guard++) {
        let maxLane: LaneId = 'left';
        let minLane: LaneId = 'left';
        for (const ln of lanes) {
          if (counts[ln] > counts[maxLane]) maxLane = ln;
          if (counts[ln] < counts[minLane]) minLane = ln;
        }
        if (counts[maxLane] - counts[minLane] <= 1 && counts[maxLane] <= 4) {
          break;
        }
        const candidate = aliveBots.find((b) => b.assignedLane === maxLane);
        if (!candidate) break;
        counts[maxLane] -= 1;
        counts[minLane] += 1;
        candidate.setLane(minLane, true);
      }
    };

    rebalanceTeam('ally');
    rebalanceTeam('enemy');
  }

  private startNextMatchRound(): void {
    const survivedLastRound = this.playerAlive;

    // Reset tiền có thể hoàn của round mới (trang bị giữ lại từ round trước không hoàn tiền được)
    this.paidThisRoundPrimary = 0;
    this.paidThisRoundSidearm = 0;
    this.paidThisRoundArmor = 0;

    this.playerAlive = true;
    this.playerHp = this.playerMaxHp;
    this.playerY = 0;
    this.verticalVel = 0;
    this.isGrounded = true;
    this.isReloading = false;
    this.boltCycleTimer = 0;
    this.spinUpTimer = 0;
    this.isAiming = false;
    this.isFiring = false;
    this.touchCrouchToggled = false;
    this.touchWalkToggled = false;
    this.sprayShotIndex = 0;
    this.recoilPitchRad = 0;
    this.recoilYawRad = 0;
    this.spectateBotId = null;

    if (!survivedLastRound) {
      // Nếu chết ở round trước -> mất giáp & súng chính, bắt đầu lại bằng Classic + Dao
      this.playerArmor = 0;
      this.playerMaxArmor = 0;
      this.armorTier = 'none';
      this.primaryWeapon = null;
      this.sidearmWeapon = 'classic';
      this.ammoMap = { classic: WEAPON_CONFIGS.classic.magazineSize };
      this.reserveMap = {
        classic:
          Math.max(0, WEAPON_CONFIGS.classic.totalMagazines - 1) *
          WEAPON_CONFIGS.classic.magazineSize
      };
      this.activeSlot = 'sidearm';
      this.weapon = WEAPON_CONFIGS.classic;
      this.ammoInMag = WEAPON_CONFIGS.classic.magazineSize;
      this.reserveAmmo = this.reserveMap.classic ?? 36;
    } else {
      // Nếu sống sót -> giữ lại súng & giáp còn lại, nạp đầy lại 4 băng (3 cho Odin)
      const refreshWeapon = (id: WeaponId | null) => {
        if (!id || id === 'knife') return;
        const cfg = WEAPON_CONFIGS[id];
        this.ammoMap[id] = cfg.magazineSize;
        this.reserveMap[id] = Math.max(0, cfg.totalMagazines - 1) * cfg.magazineSize;
      };
      refreshWeapon(this.primaryWeapon);
      refreshWeapon(this.sidearmWeapon);
      if (!this.weapon.isMelee) {
        this.ammoInMag = this.weapon.magazineSize;
        this.reserveAmmo = Math.max(0, this.weapon.totalMagazines - 1) * this.weapon.magazineSize;
      }
    }

    this.fpsViewmodel.setWeapon(this.weapon.id);
    this.character.setWeapon(this.weapon.id);

    const pSpawn = this.allySpawns[0] ?? { x: 0, z: 37.5, rotY: 0 };
    this.character.root.position.set(pSpawn.x, 0, pSpawn.z);
    this.targetYaw = 0;
    this.cameraYaw = 0;
    this.bodyYaw = 0;
    this.targetPitch = 0;
    this.cameraPitch = 0;

    // Reset toàn bộ 19 bot và phân bổ lại 3 đường
    let allyIdx = 1;
    let enemyIdx = 0;
    for (const bot of this.combatBots) {
      if (bot.team === 'ally') {
        const sp = this.allySpawns[allyIdx] ?? { x: 0, z: 36, rotY: 0 };
        const lane = this.getInitialLaneForSpawnIndex('ally', allyIdx);
        bot.resetForRound(sp.x, sp.z, Math.PI, lane);
        allyIdx++;
      } else {
        const sp = this.enemySpawns[enemyIdx] ?? { x: 0, z: -36, rotY: 0 };
        const lane = this.getInitialLaneForSpawnIndex('enemy', enemyIdx);
        bot.resetForRound(sp.x, sp.z, 0, lane);
        enemyIdx++;
      }
    }

    this.clearBulletDecals();
    this.buyTimeLeftSec = BUY_DURATION_SEC;
    this.roundTimeLeftSec = ROUND_DURATION_SEC;
    this.roundWinner = null;
    this.roundEndReason = '';
    this.matchPhase = 'BUY_PHASE';
    if (this.buyBarrierGroup) {
      this.buyBarrierGroup.visible = true;
    }
    this.applyViewModeVisibility();
    this.emitTelemetryNow();
  }

  private emitTelemetryNow(): void {
    if (!this.onTelemetry) return;
    const headingDeg =
      ((Math.round(-THREE.MathUtils.radToDeg(this.cameraYaw)) % 360) + 360) % 360;
    const { visualSpreadPx } = this.computeShotSpreadDeg();
    const reloadProgress =
      this.isReloading && this.weapon.reloadSeconds > 0
        ? 1 - Math.max(0, this.reloadTimer) / this.weapon.reloadSeconds
        : 0;
    const isBoltCycling = this.boltCycleTimer > 0;
    const boltCycleProgress =
      isBoltCycling && this.weapon.boltCycleSeconds
        ? 1 - Math.max(0, this.boltCycleTimer) / this.weapon.boltCycleSeconds
        : 0;

    let effectiveSpeed = RUN_SPEED * this.weapon.moveSpeedMultiplier;
    if (this.isCrouchingActive) effectiveSpeed *= CROUCH_SPEED_MULTIPLIER;
    else if (this.isWalkingActive) effectiveSpeed *= WALK_SPEED_MULTIPLIER;

    const counts =
      this.mode === 'match'
        ? this.getTeamCounts()
        : {
            allyAlive: 1,
            enemyAlive: this.practiceDummies.filter((d) => d.state === 'ALIVE').length
          };

    const specBot =
      !this.playerAlive && this.spectateBotId
        ? this.combatBots.find((b) => b.id === this.spectateBotId) ?? null
        : null;

    this.onTelemetry({
      mode: this.mode,
      yawDeg: headingDeg,
      pitchDeg: Math.round(THREE.MathUtils.radToDeg(this.cameraPitch)),
      hitsCount: this.hitsCount,
      killsCount: this.killsCount,
      shotsFired: this.shotsFired,
      weaponId: this.weapon.id,
      weaponName: this.weapon.name,
      weaponWeightKg: this.weapon.weightKg,
      currentMoveSpeedMs: Number(effectiveSpeed.toFixed(1)),
      activeSlot: this.activeSlot,
      primaryWeapon: this.primaryWeapon,
      sidearmWeapon: this.sidearmWeapon,
      meleeWeapon: this.meleeWeapon,
      creds: this.creds,
      playerHp: this.playerHp,
      playerMaxHp: this.playerMaxHp,
      playerArmor: this.playerArmor,
      playerMaxArmor: this.playerMaxArmor,
      armorTier: this.armorTier,
      playerAlive: this.playerAlive,
      damageFlash: this.damageFlashTimer > 0,
      spectatingBotName: specBot ? specBot.name : null,
      spectatingBotHp: specBot ? specBot.hp : 0,
      spectatingBotArmor: specBot ? specBot.armor : 0,
      ammoInMag: this.ammoInMag,
      reserveAmmo: this.reserveAmmo,
      magazineSize: this.weapon.magazineSize,
      isMelee: Boolean(this.weapon.isMelee),
      canAim: this.weapon.canAim,
      hideHipCrosshair: Boolean(this.weapon.hideHipCrosshair),
      hasSniperScope: Boolean(this.weapon.hasSniperScope),
      isBoltCycling,
      boltCycleProgress,
      isReloading: this.isReloading,
      reloadProgress,
      crosshairSpreadPx: visualSpreadPx,
      isCrouching: this.isCrouchingActive,
      isWalking: this.isWalkingActive,
      isAiming: this.isAiming,
      isAirborne: !this.isGrounded,
      makingFootstepNoise: this.makingFootstepNoise,
      isMuted: this.sound.muted,
      lastHit: this.lastHit,
      lastHitTimestamp: this.lastHitTimestamp,
      viewMode: this.viewMode,
      matchPhase: this.matchPhase,
      roundNumber: this.roundNumber,
      maxRounds: MAX_ROUNDS,
      buyTimeLeftSec: Math.max(0, Math.ceil(this.buyTimeLeftSec)),
      roundTimeLeftSec: Math.max(0, Math.ceil(this.roundTimeLeftSec)),
      canOpenShop: this.canOpenShop(),
      paidThisRoundPrimary: this.paidThisRoundPrimary,
      paidThisRoundSidearm: this.paidThisRoundSidearm,
      paidThisRoundArmor: this.paidThisRoundArmor,
      allyScore: this.allyScore,
      enemyScore: this.enemyScore,
      allyAliveCount: counts.allyAlive,
      enemyAliveCount: counts.enemyAlive,
      roundWinner: this.roundWinner,
      roundEndReason: this.roundEndReason,
      roundRewardCreds: this.roundRewardCreds
    });
  }

  private stepSimulation(dt: number): void {
    if (this.damageFlashTimer > 0) {
      this.damageFlashTimer = Math.max(0, this.damageFlashTimer - dt);
    }

    const shiftHeld =
      !this.isUiBlocked() &&
      (this.keysPressed.has('ShiftLeft') ||
        this.keysPressed.has('ShiftRight') ||
        this.touchWalkToggled);
    const ctrlOrCHeld =
      !this.isUiBlocked() &&
      (this.keysPressed.has('ControlLeft') ||
        this.keysPressed.has('ControlRight') ||
        this.keysPressed.has('KeyC') ||
        this.touchCrouchToggled);

    this.isWalkingActive = shiftHeld;
    this.isCrouchingActive = ctrlOrCHeld;

    const { strafe, forward } = this.resolveMovementInput();
    const rawMag = Math.hypot(strafe, forward);
    const moveFactor = Math.min(1, rawMag);
    this.currentMoveFactor = moveFactor;

    if (this.playerAlive) {
      if (!this.isGrounded) {
        this.playerY += this.verticalVel * dt;
        this.verticalVel -= GRAVITY * dt;
        if (this.playerY <= 0) {
          this.playerY = 0;
          this.verticalVel = 0;
          this.isGrounded = true;
          if (!this.isWalkingActive && !this.isCrouchingActive) {
            this.sound.playFootstep(this.weapon.weightKg);
          }
        }
      }
      this.character.root.position.y = this.playerY;

      const isMoving = moveFactor > 0.08;
      this.makingFootstepNoise =
        this.isGrounded && isMoving && !this.isWalkingActive && !this.isCrouchingActive;

      if (this.makingFootstepNoise) {
        this.footstepTimer -= dt;
        if (this.footstepTimer <= 0) {
          this.sound.playFootstep(this.weapon.weightKg);
          this.footstepTimer = 0.35 / Math.max(0.65, this.weapon.moveSpeedMultiplier);
        }
      } else {
        this.footstepTimer = 0.08;
      }

      if (moveFactor > 0.05) {
        const normS = rawMag > 1 ? strafe / rawMag : strafe;
        const normF = rawMag > 1 ? forward / rawMag : forward;

        const fwdX = -Math.sin(this.cameraYaw);
        const fwdZ = -Math.cos(this.cameraYaw);
        const rightX = Math.cos(this.cameraYaw);
        const rightZ = -Math.sin(this.cameraYaw);

        let stanceSpeed = RUN_SPEED * this.weapon.moveSpeedMultiplier;
        if (this.isCrouchingActive) {
          stanceSpeed *= CROUCH_SPEED_MULTIPLIER;
        } else if (this.isWalkingActive) {
          stanceSpeed *= WALK_SPEED_MULTIPLIER;
        }

        const speedForward = normF >= 0 ? stanceSpeed : stanceSpeed * BACKPEDAL_MULTIPLIER;
        const speedStrafe = stanceSpeed * STRAFE_MULTIPLIER;

        const vx = fwdX * normF * speedForward + rightX * normS * speedStrafe;
        const vz = fwdZ * normF * speedForward + rightZ * normS * speedStrafe;

        const r = 0.52;
        let nextX = THREE.MathUtils.clamp(
          this.character.root.position.x + vx * dt,
          this.worldBounds.minX,
          this.worldBounds.maxX
        );
        let nextZ = THREE.MathUtils.clamp(
          this.character.root.position.z + vz * dt,
          this.worldBounds.minZ,
          this.worldBounds.maxZ
        );

        const activeColliders =
          this.matchPhase === 'BUY_PHASE'
            ? [...this.boxColliders, ...this.barrierColliders]
            : this.boxColliders;

        for (const box of activeColliders) {
          if (
            nextX + r > box.minX &&
            nextX - r < box.maxX &&
            nextZ + r > box.minZ &&
            nextZ - r < box.maxZ
          ) {
            const prevX = this.character.root.position.x;
            const prevZ = this.character.root.position.z;
            if (
              nextX + r > box.minX &&
              nextX - r < box.maxX &&
              prevZ + r > box.minZ &&
              prevZ - r < box.maxZ
            ) {
              nextX = prevX;
            }
            if (
              nextX + r > box.minX &&
              nextX - r < box.maxX &&
              nextZ + r > box.minZ &&
              nextZ - r < box.maxZ
            ) {
              nextZ = prevZ;
            }
          }
        }

        this.character.root.position.x = nextX;
        this.character.root.position.z = nextZ;
      }
    } else {
      this.makingFootstepNoise = false;
    }

    this.updateCameraTransform(dt, moveFactor);

    // Nạp đạn, kéo búa, quay nòng & bắn
    if (this.playerAlive && (this.matchPhase === 'PLAYING' || this.matchPhase === 'BUY_PHASE')) {
      if (this.isReloading) {
        this.reloadTimer -= dt;
        const reloadProgress = 1 - Math.max(0, this.reloadTimer) / this.weapon.reloadSeconds;
        if (reloadProgress >= 0.68 && !this.reloadBoltSoundPlayed) {
          this.reloadBoltSoundPlayed = true;
          this.sound.playReloadComplete();
        }
        if (this.reloadTimer <= 0) {
          this.isReloading = false;
          const needed = this.weapon.magazineSize - this.ammoInMag;
          const toLoad = Math.min(needed, this.reserveAmmo);
          this.ammoInMag += toLoad;
          this.reserveAmmo -= toLoad;
          this.ammoMap[this.weapon.id] = this.ammoInMag;
          this.reserveMap[this.weapon.id] = this.reserveAmmo;
          this.sprayShotIndex = 0;
          this.recoilPitchRad = 0;
          this.recoilYawRad = 0;
        }
      }

      if (this.boltCycleTimer > 0 && this.weapon.boltCycleSeconds) {
        this.boltCycleTimer = Math.max(0, this.boltCycleTimer - dt);
        const cycleProgress = 1 - this.boltCycleTimer / this.weapon.boltCycleSeconds;
        if (cycleProgress >= 0.22 && !this.boltSoundPlayed) {
          this.boltSoundPlayed = true;
          this.sound.playBoltCycle(this.weapon.id === 'eagle');
        }
      }

      let spinReady = true;
      if (this.weapon.spinUpSeconds && this.weapon.spinUpSeconds > 0) {
        if (this.isFiring && !this.isReloading && this.boltCycleTimer <= 0) {
          if (this.spinUpTimer === 0 && !this.spinSoundPlayed) {
            this.spinSoundPlayed = true;
            this.sound.playSpinUpTick();
          }
          this.spinUpTimer = Math.min(this.weapon.spinUpSeconds, this.spinUpTimer + dt);
        } else {
          this.spinUpTimer = Math.max(0, this.spinUpTimer - dt * 1.6);
          this.spinSoundPlayed = false;
        }
        spinReady = this.spinUpTimer >= this.weapon.spinUpSeconds;
      }

      if (this.fireCooldown > 0) {
        this.fireCooldown -= dt;
      }
      if (
        this.isFiring &&
        this.weapon.automatic &&
        spinReady &&
        !this.isReloading &&
        this.boltCycleTimer <= 0 &&
        this.fireCooldown <= 0
      ) {
        this.fireSingleShot();
        this.fireCooldown = 60 / this.weapon.rpm;
      }
    }

    // Cập nhật vết đạn 5 giây, tia đạn & tia lửa
    for (let i = this.decals.length - 1; i >= 0; i--) {
      const d = this.decals[i];
      d.life -= dt;
      if (d.life <= 0) {
        this.decalGroup.remove(d.mesh);
        d.mat.dispose();
        this.decals.splice(i, 1);
      } else if (d.life < DECAL_FADE_SEC) {
        d.mat.opacity = 0.92 * (d.life / DECAL_FADE_SEC);
      }
    }

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) {
        this.muzzleFlashMesh.visible = false;
      }
    }

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life -= dt;
      if (tr.life <= 0) {
        this.fxGroup.remove(tr.mesh);
        tr.mat.dispose();
        this.tracers.splice(i, 1);
      } else {
        tr.mat.opacity = tr.life / tr.maxLife;
      }
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.life -= dt;
      if (sp.life <= 0) {
        this.fxGroup.remove(sp.mesh);
        sp.mat.dispose();
        this.sparks.splice(i, 1);
      } else {
        sp.vy -= 14 * dt;
        sp.mesh.position.x += sp.vx * dt;
        sp.mesh.position.y = Math.max(0.04, sp.mesh.position.y + sp.vy * dt);
        sp.mesh.position.z += sp.vz * dt;
        sp.mat.opacity = sp.life / sp.maxLife;
      }
    }

    // Cập nhật bots tập luyện hoặc 19 bots đấu đội 10v10
    if (this.mode === 'practice') {
      for (const dummy of this.practiceDummies) {
        dummy.update(dt);
      }
    } else {
      this.stepMatchSimulation(dt);
    }

    this.shadowDisc.position.x = this.character.root.position.x;
    this.shadowDisc.position.z = this.character.root.position.z;
    const airShadowScale = THREE.MathUtils.clamp(1 - this.playerY * 0.25, 0.45, 1);
    this.shadowDisc.scale.set(airShadowScale, airShadowScale, 1);

    const reloadProgress =
      this.isReloading && this.weapon.reloadSeconds > 0
        ? 1 - Math.max(0, this.reloadTimer) / this.weapon.reloadSeconds
        : 0;
    const boltCycleProgress =
      this.boltCycleTimer > 0 && this.weapon.boltCycleSeconds
        ? 1 - Math.max(0, this.boltCycleTimer) / this.weapon.boltCycleSeconds
        : 0;
    const isOdinBracing =
      this.weapon.id === 'odin' &&
      this.isFiring &&
      !this.isReloading &&
      !this.isUiBlocked() &&
      this.matchPhase === 'PLAYING';

    if (this.playerAlive) {
      if (this.viewMode === 'fps') {
        this.fpsViewmodel.update(
          dt,
          moveFactor,
          this.isAiming,
          this.isCrouchingActive,
          reloadProgress,
          !this.isGrounded,
          boltCycleProgress,
          isOdinBracing
        );
      } else {
        this.character.updateAnimation({
          dt,
          strafeInput: strafe,
          forwardInput: forward,
          moveSpeedFactor: moveFactor,
          aimPitch: this.cameraPitch - this.recoilPitchRad,
          headYawOffset: this.cameraYaw - this.bodyYaw,
          isCrouching: this.isCrouchingActive,
          isAirborne: !this.isGrounded,
          reloadProgress
        });
      }
    }

    this.telemetryCooldown -= dt;
    if (this.onTelemetry && this.telemetryCooldown <= 0) {
      this.telemetryCooldown = 0.06;
      this.emitTelemetryNow();
    }
  }

  private stepMatchSimulation(dt: number): void {
    const navGrid = this.navGrid;
    if (!navGrid) return;

    if (this.matchPhase === 'BUY_PHASE') {
      this.buyTimeLeftSec = Math.max(0, this.buyTimeLeftSec - dt);
      const buyColliders = [...this.boxColliders, ...this.barrierColliders];
      for (const bot of this.combatBots) {
        bot.update(
          dt,
          [],
          buyColliders,
          this.worldBounds,
          navGrid,
          false
        );
      }
      if (this.buyTimeLeftSec <= 0) {
        this.beginCombatPhase();
      }
      return;
    }

    if (this.matchPhase === 'ROUND_END') {
      this.roundTransitionTimer -= dt;
      for (const bot of this.combatBots) {
        if (bot.state === 'DEAD') {
          bot.update(dt, [], this.boxColliders, this.worldBounds, navGrid);
        }
      }
      if (this.roundTransitionTimer <= 0) {
        if (this.roundNumber >= MAX_ROUNDS) {
          this.matchPhase = 'MATCH_END';
          this.emitTelemetryNow();
        } else {
          this.roundNumber += 1;
          this.startNextMatchRound();
        }
      }
      return;
    }

    if (this.matchPhase !== 'PLAYING') return;

    this.roundTimeLeftSec = Math.max(0, this.roundTimeLeftSec - dt);

    const actors: CombatActorView[] = [
      {
        id: 'player',
        team: 'ally',
        position: this.character.root.position,
        eyeHeight: this.isCrouchingActive ? CROUCH_EYE_HEIGHT : STAND_EYE_HEIGHT,
        alive: this.playerAlive
      }
    ];
    for (const bot of this.combatBots) {
      actors.push({
        id: bot.id,
        team: bot.team,
        position: bot.group.position,
        eyeHeight: bot.getEyeHeight(),
        alive: bot.state === 'ALIVE'
      });
    }

    const botById = new Map<string, CombatBot>();
    for (const bot of this.combatBots) botById.set(bot.id, bot);

    for (const bot of this.combatBots) {
      const shot = bot.update(
        dt,
        actors,
        this.boxColliders,
        this.worldBounds,
        navGrid
      );
      if (!shot) continue;

      this.spawnTracer(shot.start, shot.end);
      if (shot.hitTargetId && shot.rawDamage > 0) {
        if (shot.hitTargetId === 'player') {
          this.applyDamageToPlayer(shot.rawDamage);
          if (!this.playerAlive) {
            bot.awardCreds(300);
          }
        } else {
          const targetBot = botById.get(shot.hitTargetId);
          if (targetBot && targetBot.state === 'ALIVE') {
            const hitRes = targetBot.applyDamage(
              shot.rawDamage,
              shot.hitZone ?? 'chest',
              bot.group.position
            );
            if (hitRes.killed) {
              bot.awardCreds(300);
            }
            this.spawnImpactSparks(shot.end, true);
          }
        }
      }
    }

    const { allyAlive, enemyAlive } = this.getTeamCounts();
    if (enemyAlive === 0) {
      this.finishRound('ally', 'Tiêu diệt toàn bộ Phe Địch!');
    } else if (allyAlive === 0) {
      this.finishRound('enemy', 'Phe Ta bị tiêu diệt hết!');
    } else if (this.roundTimeLeftSec <= 0) {
      if (allyAlive > enemyAlive) {
        this.finishRound('ally', `Hết giờ • Phe Ta còn nhiều người hơn (${allyAlive} vs ${enemyAlive})`);
      } else if (enemyAlive > allyAlive) {
        this.finishRound('enemy', `Hết giờ • Phe Địch còn nhiều người hơn (${enemyAlive} vs ${allyAlive})`);
      } else {
        this.finishRound('draw', `Hết giờ • Hòa quân số (${allyAlive} vs ${enemyAlive})`);
      }
    }
  }

  private startLoop(): void {
    const animate = () => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(animate);
      const dt = Math.min(this.clock.getDelta(), 0.05);
      this.stepSimulation(dt);
      this.renderer.render(this.scene, this.camera);
    };
    animate();
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);

    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    window.removeEventListener('resize', this.handleResize);

    this.sound.dispose();
    this.character.dispose();
    this.fpsViewmodel.dispose();
    this.practiceDummies.forEach((d) => d.dispose());
    this.combatBots.forEach((b) => b.dispose());
    disposeGroupResources(this.worldGroup);
    if (this.buyBarrierGroup) {
      disposeGroupResources(this.buyBarrierGroup);
    }
    disposeGroupResources(this.targetsGroup);
    disposeGroupResources(this.fxGroup);
    this.clearBulletDecals();
    this.sparkGeo.dispose();
    this.tracerGeo.dispose();
    this.decalGeo.dispose();
    this.muzzleFlashMesh.geometry.dispose();
    (this.muzzleFlashMesh.material as THREE.Material).dispose();
    this.shadowDisc.geometry.dispose();
    (this.shadowDisc.material as THREE.Material).dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
