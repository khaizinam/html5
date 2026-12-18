import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { onlineClient, type OnlineGameEvent, type PublicRoomState } from '../network/onlineClient';
import { loadSavedSoldierVariant } from '../state/appearanceStore';
import type { BotDifficulty, GraphicsQuality } from '../state/controlSettingsStore';
import { RemotePlayer } from './network/RemotePlayer';
import { SoundFX } from './audio/SoundFX';
import { CombatBot, resetBotFramePathBudget, type CombatActorView } from './bots/CombatBot';
import { CharacterModel } from './character/CharacterModel';
import { DetachedCorpse } from './character/CorpsePhysics';
import { disposeGroupResources } from './character/materials';
import { FPSViewmodel } from './character/parts/fpsViewmodel';
import type { CharacterAppearance } from './character/types';
import { buildMapFromDefinition, type BuiltMapRuntime, type JumpPadRuntime } from './maps/MapBuilder';
import type { BoxCollider, LaneId, MapDefinition, MapThemeDef, SpawnPoint } from './maps/MapSchema';
import type { NavGrid } from './maps/NavGrid';
import {
  raycastClosestWorldBox,
  raycastWorldBoxes,
  type WorldRayHit
} from './maps/StaticMapBatcher';
import type { WorldRaycastBox } from './maps/WorldObjectCatalog';
import { DummyTarget } from './targets/DummyTarget';
import { DroppedWeapon } from './weapons/DroppedWeapon';
import {
  ARMOR_SHOP_OPTIONS,
  calculateValorantDamage,
  HITBOX_LABELS,
  WEAPON_CONFIGS,
  WEAPON_SLOT_NUMBER,
  type ArmorTier,
  type HitboxZone,
  type WeaponConfig,
  type WeaponId,
  type WeaponSlot
} from './weapons/weaponConfigs';

export type CameraViewMode = 'fps' | 'tps';
export type GameMode = 'practice' | 'match' | 'gungame' | 'awp';
export type MatchPhase = 'BUY_PHASE' | 'PLAYING' | 'ROUND_END' | 'MATCH_END';

export interface OnlineMatchConfig {
  room: PublicRoomState;
  clientId: string;
  playerName: string;
}

export const GUN_GAME_LADDER: WeaponId[] = [
  'classic',
  'glock',
  'eagle',
  'spectre',
  'phantom',
  'vandal',
  'odin',
  'scout',
  'operator'
];

export interface GunGameRankEntry {
  id: string;
  name: string;
  isPlayer: boolean;
  alive: boolean;
  points: number;
  killsAtLevel: number;
  killsRequired: number;
  level: number;
  maxLevel: number;
  weaponName: string;
  reachedAtMs: number;
}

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

export interface ScoreboardEntry {
  id: string;
  name: string;
  team: 'ally' | 'enemy';
  isPlayer: boolean;
  alive: boolean;
  kills: number;
  deaths: number;
  assists: number;
  score: number;
  weaponName: string;
  creds: number;
}

export interface NearbyWeaponPickup {
  id: string;
  weaponId: WeaponId;
  weaponName: string;
  slot: WeaponSlot;
  slotNumber: number;
  ammoInMag: number;
  reserveAmmo: number;
  willSwap: boolean;
}

export interface HoveredAllyInfo {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  weaponName: string;
}

export interface KillFeedItem {
  id: number;
  killerName: string;
  killerTeam: 'ally' | 'enemy';
  killerIsPlayer: boolean;
  victimName: string;
  victimTeam: 'ally' | 'enemy';
  victimIsPlayer: boolean;
  weaponName: string;
  isHeadshot: boolean;
  wallbang: boolean;
  timestamp: number;
}

export interface TelemetrySnapshot {
  mode: GameMode;
  mapId: string;
  mapName: string;
  yawDeg: number;
  pitchDeg: number;
  hitsCount: number;
  killsCount: number;
  deathsCount: number;
  assistsCount: number;
  playerScore: number;
  shotsFired: number;
  weaponId: WeaponId;
  weaponName: string;
  weaponWeightKg: number;
  currentMoveSpeedMs: number;
  activeSlot: WeaponSlot;
  meleeWeapon: WeaponId;
  sidearmWeapon: WeaponId | null;
  primaryWeapon: WeaponId | null;
  grenadeItem: string | null;
  flashItem: string | null;
  c4Item: string | null;
  canDropActiveWeapon: boolean;
  nearbyPickup: NearbyWeaponPickup | null;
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
  isInfiniteAmmo: boolean;
  isMelee: boolean;
  canAim: boolean;
  hideHipCrosshair: boolean;
  hasSniperScope: boolean;
  hasSniperCrosshair: boolean;
  zoomMultiplier: number;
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
  lastDamageTakenId: number;
  lastDamageTakenHp: number;
  viewMode: CameraViewMode;
  // Thông số trận 10v10 (5 round x 2 phút + 18s chuẩn bị)
  matchPhase: MatchPhase;
  roundNumber: number;
  maxRounds: number;
  buyTimeLeftSec: number;
  roundTimeLeftSec: number;
  roundEndTimeLeftSec: number;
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
  scoreboard: ScoreboardEntry[];
  hoveredAlly: HoveredAllyInfo | null;
  killFeed: KillFeedItem[];
  // Thông số chế độ Tăng Cấp đồng bộ (5 người • 9 cấp • 4 mạng lên cấp • Top 3 điểm cao nhất)
  gunGameLevel: number;
  gunGameMaxLevel: number;
  gunGameKillsAtLevel: number;
  gunGameKillsPerLevel: number;
  gunGamePlayerPoints: number;
  gunGameNextWeaponName: string | null;
  gunGameRankings: GunGameRankEntry[];
  gunGameTop3: GunGameRankEntry[];
  gunGameWinnerName: string;
  gunGameEndReason: string;
  gunGameBannerText: string;
  playerRespawnSec: number;
  playerInvulnSec: number;
}

interface BulletTracer {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
}

interface DamagePopupSprite {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  tex: THREE.CanvasTexture;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  baseScale: number;
}

interface SlashArcEffect {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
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

const RUN_SPEED = 7.8;
const WALK_SPEED_MULTIPLIER = 0.50;
const CROUCH_SPEED_MULTIPLIER = 0.48;
const RELOAD_SPEED_MULTIPLIER = 0.72;
const BACKPEDAL_MULTIPLIER = 0.78;
const STRAFE_MULTIPLIER = 0.88;

const STAND_EYE_HEIGHT = 2.46;
const CROUCH_EYE_HEIGHT = 1.26;
const JUMP_VELOCITY = 9.4; // Đỉnh nhảy ~2.21m (kèm STEP_UP_HEIGHT 0.45m) -> nhảy lên mượt mọi thùng hàng 2.05m-2.2m
const GRAVITY = 20.0;
const STEP_UP_HEIGHT = 0.45;
const SHOULDER_OFFSET_RIGHT = 0.78;
const MAX_DECALS = 90;
const DECAL_LIFETIME_SEC = 5.0;
const DECAL_FADE_SEC = 1.6;

const WINS_TO_WIN_MATCH = 5;
const MAX_BOT_SNIPERS_PER_TEAM = 2;
const BUY_DURATION_SEC = 18;
const ROUND_DURATION_SEC = 120;
const KILL_SCORE_POINTS = 100;
const ASSIST_SCORE_POINTS = 35;
const ASSIST_REWARD_CREDS = 100;
const MAX_DROPPED_WEAPONS = 24;
const AUTO_PICKUP_RANGE = 1.65;
const MANUAL_PICKUP_RANGE = 2.9;
const MAX_PENETRATED_TARGETS = 4;
const PENETRATION_DAMAGE_STEP = 0.25;
const KILL_FEED_LIFETIME_MS = 6500;
const EQUIP_DRAW_SECONDS = 0.4;
const HEAVY_KNIFE_DAMAGE = 150;
const HEAVY_KNIFE_RECOVERY_SEC = 1.15;
const AWP_DURATION_SEC = 90;
const AWP_KILL_LIMIT = 30;
const GUN_GAME_RESPAWN_SEC = 3;
const GUN_GAME_INVULN_SEC = 3;
const GUN_GAME_BOT_COUNT = 4;
const GUN_GAME_KILLS_PER_LEVEL = 4;
const GUN_GAME_BOT_NAMES = [
  'Sát Thủ #1',
  'Bóng Ma #2',
  'Lôi Thần #3',
  'Xạ Thủ #4'
];

export class ArenaEngine {
  private container: HTMLElement;
  private mode: GameMode;
  private botDifficulty: BotDifficulty = 'medium';
  private mapId = '';
  private mapName = '';
  private currentMap: BuiltMapRuntime | null = null;
  private scene: THREE.Scene;
  private ambientLight!: THREE.AmbientLight;
  private hemiLight!: THREE.HemisphereLight;
  private sunLight!: THREE.DirectionalLight;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private hoverOutlineMaterial: THREE.ShaderMaterial;
  private hoverOutlineCache = new WeakMap<THREE.Object3D, THREE.Mesh[]>();
  private hoveredOutlineMeshes: THREE.Mesh[] = [];
  private playerAppearance: CharacterAppearance;
  private character: CharacterModel;
  private corpses: DetachedCorpse[] = [];
  private fpsViewmodel: FPSViewmodel;
  private sound = new SoundFX();
  private shadowDisc: THREE.Mesh;
  private worldGroup = new THREE.Group();
  private targetsGroup = new THREE.Group();
  private pickupsGroup = new THREE.Group();
  private fxGroup = new THREE.Group();
  private decalGroup = new THREE.Group();

  private clock = new THREE.Clock();
  private rafId: number | null = null;
  private disposed = false;
  private fpsFrameCount = 0;
  private fpsLastSampleMs = performance.now();
  private currentFps = 0;

  // Trang bị 6 ô theo chuẩn: 1=Dao, 2=Súng ngắn, 3=Súng dài, 4=Bom, 5=Flash, 6=Bom C4
  private meleeWeapon: WeaponId = 'knife';
  private sidearmWeapon: WeaponId | null = 'classic';
  private primaryWeapon: WeaponId | null = null;
  private grenadeItem: string | null = null;
  private flashItem: string | null = null;
  private c4Item: string | null = null;
  private activeSlot: WeaponSlot = 'sidearm';
  private previousSlot: WeaponSlot | null = null;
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
  /** Thời gian bị làm chậm khi trúng đạn (tagging) & thời gian lệch tâm (aim punch) */
  private hitTagTimer = 0;
  private hitAimPunchTimer = 0;

  private isReloading = false;
  private reloadTimer = 0;
  private reloadBoltSoundPlayed = false;
  private reloadSoundStage = 0;
  private equipTimer = 0;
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
  private launchVelX = 0;
  private launchVelZ = 0;
  private jumpPadCooldown = 0;

  // Input
  private keysPressed = new Set<string>();
  private cameraSensitivity = 1.0;
  private isFiring = false;
  private fireCooldown = 0;

  // Map colliders & Entities
  private worldBounds = { minX: -11.2, maxX: 11.2, minZ: 8.5, maxZ: 18.8 };
  private boxColliders: BoxCollider[] = [];
  private worldRaycastWalls: WorldRaycastBox[] = [];
  private barrierColliders: BoxCollider[] = [];
  private jumpPads: JumpPadRuntime[] = [];
  private practiceDummies: DummyTarget[] = [];
  private combatBots: CombatBot[] = [];
  private onlineConfig: OnlineMatchConfig | null = null;
  private remotePlayers = new Map<string, RemotePlayer>();
  private onlineUnsubscribe: (() => void) | null = null;
  private onlineStateUnsubscribe: (() => void) | null = null;
  private onlineSyncTimer = 0;
  private myOnlineTeam: 'ally' | 'enemy' = 'ally';
  private droppedWeapons: DroppedWeapon[] = [];
  private droppedWeaponSeq = 0;
  private botLootScanCooldown = 0;
  private nearbyPickup: NearbyWeaponPickup | null = null;
  private hoveredAlly: HoveredAllyInfo | null = null;
  private allyScanCooldown = 0;
  private hoveredOutlineGroup: THREE.Object3D | null = null;
  private hoveredOutlineChecker: (() => boolean) | null = null;
  private killFeed: KillFeedItem[] = [];
  private killFeedSeq = 0;
  private allySpawns: SpawnPoint[] = [];
  private enemySpawns: SpawnPoint[] = [];
  private ffaSpawns: SpawnPoint[] = [];
  private buyBarrierGroup: THREE.Group | null = null;
  private navGrid: NavGrid | null = null;
  private laneWaypoints: Record<LaneId, { ally: THREE.Vector3[]; enemy: THREE.Vector3[] }> | null = null;
  private spectateBotId: string | null = null;

  // Trạng thái chế độ Tăng Cấp đồng bộ 5 người (cùng dùng 1 cấp súng 1..9, đủ 4 mạng lên cấp & +1 điểm)
  private gunGameGlobalLevel = 1;
  private gunGameProgress = new Map<
    string,
    { points: number; killsAtLevel: number; reachedAtMs: number }
  >();
  private gunGameBannerText = '';
  private gunGameBannerTimer = 0;
  private playerRespawnTimer = 0;
  private playerInvulnTimer = 0;
  private gunGameWinnerName = '';
  private gunGameEndReason = '';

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
  private tracerPool: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
  private sparks: ImpactSpark[] = [];
  private sparkPool: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
  private damagePopups: DamagePopupSprite[] = [];
  private damagePopupPool: { sprite: THREE.Sprite; mat: THREE.SpriteMaterial }[] = [];
  private slashArcs: SlashArcEffect[] = [];
  private slashArcPool: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
  private slashArcLightGeo = new THREE.RingGeometry(0.65, 1.25, 22, 1, -Math.PI * 0.44, Math.PI * 0.88);
  private slashArcHeavyGeo = new THREE.RingGeometry(0.55, 1.55, 22, 1, -Math.PI * 0.44, Math.PI * 0.88);
  private meleeSlashParity = 0;
  private decals: BulletDecal[] = [];
  private decalPool: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
  private lodUpdateCooldown = 0;
  private readonly scratchDecalNormal = new THREE.Vector3();
  private readonly scratchDecalLook = new THREE.Vector3();
  private readonly scratchNormalMatrix = new THREE.Matrix3();
  private graphicsQuality: GraphicsQuality = 'medium';
  /** Mốc sương mù gốc theo theme map (được co giãn theo tầm nhìn camera của từng mức đồ họa). */
  private themeFogNear = 50;
  private themeFogFar = 185;
  /** Số mẫu MSAA hiện tại của render target composer (0 = tắt khử răng cưa). */
  private msaaSamples = 0;
  /** Context WebGL ban đầu có bật native hardware antialias hay không. */
  private nativeAntialias = false;
  /** Cache CanvasTexture cho số sát thương (tránh tạo canvas & upload GPU mỗi viên đạn trúng). */
  private damageNumberTextureCache = new Map<string, THREE.CanvasTexture>();
  private readonly hoverCamFwd = new THREE.Vector3();

  private muzzleFlashMesh: THREE.Mesh;
  private muzzleFlashTimer = 0;
  private sparkGeo = new THREE.BoxGeometry(0.07, 0.07, 0.07);
  private tracerGeo = new THREE.BoxGeometry(0.024, 0.024, 1);
  private decalGeo = new THREE.PlaneGeometry(0.11, 0.11);

  private shotsFired = 0;
  private hitsCount = 0;
  private killsCount = 0;
  private actorStats = new Map<
    string,
    { kills: number; deaths: number; assists: number; score: number }
  >();
  private roundDamageHistory = new Map<string, Map<string, number>>();
  private hitEventSeq = 0;
  private lastHit: HitFeedback | null = null;
  private lastHitTimestamp = 0;
  private damageTakenSeq = 0;
  private lastDamageTakenHp = 0;

  private onTelemetry?: (snapshot: TelemetrySnapshot) => void;
  private telemetryCooldown = 0;

  constructor(
    container: HTMLElement,
    initialAppearance: CharacterAppearance,
    mapDefinition: MapDefinition,
    onTelemetry?: (snapshot: TelemetrySnapshot) => void,
    botDifficulty: BotDifficulty = 'medium',
    onlineConfig: OnlineMatchConfig | null = null,
    graphicsQuality: GraphicsQuality = 'medium'
  ) {
    this.container = container;
    this.onTelemetry = onTelemetry;
    this.botDifficulty = botDifficulty;
    this.onlineConfig = onlineConfig;
    this.graphicsQuality = graphicsQuality;
    this.mode = mapDefinition.mode;
    this.creds = this.mode === 'match' ? 800 : 9000;
    if (onlineConfig) {
      const mySlot = onlineConfig.room.slots.find(
        (s) => s?.type === 'human' && s.clientId === onlineConfig.clientId
      );
      if (mySlot?.type === 'human') {
        this.myOnlineTeam = mySlot.team;
      }
      this.onlineUnsubscribe = onlineClient.subscribeGameEvents((ev) => this.handleOnlineEvent(ev));
      this.onlineStateUnsubscribe = onlineClient.subscribe((snap) => {
        if (snap.room.exists) {
          this.handleOnlineRoomSnapshot(snap.room);
        }
      });
    }

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xdbeafe);
    this.scene.fog = new THREE.Fog(0xdbeafe, 45, 185);

    this.camera = new THREE.PerspectiveCamera(
      this.baseFpsFov,
      width / height,
      0.06,
      this.getCameraFarForQuality(graphicsQuality)
    );
    this.scene.add(this.camera);

    // Bật native hardware antialias khi vào trận ở mức Trung bình/Cao để render thẳng siêu mượt;
    // nếu vào trận ở mức Thấp rồi nâng lên giữa trận mới fallback sang MSAA trên composer.
    this.nativeAntialias = graphicsQuality !== 'low';
    this.renderer = new THREE.WebGLRenderer({
      antialias: this.nativeAntialias,
      powerPreference: 'high-performance'
    });
    this.renderer.setSize(width, height);
    const pixelRatio = this.getPixelRatioForQuality(graphicsQuality);
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = false;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.msaaSamples = this.getMsaaSamplesForQuality(graphicsQuality);
    const renderTarget = new THREE.WebGLRenderTarget(width, height, {
      type: this.renderer.capabilities.isWebGL2 ? THREE.HalfFloatType : THREE.UnsignedByteType,
      samples: this.msaaSamples
    });
    this.composer = new EffectComposer(this.renderer, renderTarget);
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(new OutputPass());

    // Viền hover dạng BackSide (inverted-hull) đẩy theo pháp tuyến trong view-space:
    // KHÔNG cần chạy EffectComposer/OutlinePass -> không bao giờ làm sáng nhạt toàn màn hình hay ám màu tường phía sau,
    // đồng thời nhanh hơn nhiều so với render lại cả scene + blur!
    this.hoverOutlineMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0xff2b2b) },
        uThickness: { value: 0.038 }
      },
      vertexShader: /* glsl */ `
        uniform float uThickness;
        void main() {
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          float dist = length(mvPos.xyz);
          float thickness = clamp(dist * 0.0036, uThickness * 0.85, uThickness * 2.8);
          vec3 viewNormal = normalize(normalMatrix * normal);
          mvPos.xyz += viewNormal * thickness;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        void main() {
          gl_FragColor = vec4(uColor, 1.0);
          #include <colorspace_fragment>
        }
      `,
      side: THREE.BackSide,
      depthTest: true,
      depthWrite: false
    });
    this.hoverOutlineMaterial.userData.shared = true;

    this.setupLights();
    this.scene.add(this.worldGroup, this.targetsGroup, this.pickupsGroup, this.fxGroup, this.decalGroup);

    this.muzzleFlashMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.12, 0.16),
      new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.95 })
    );
    this.muzzleFlashMesh.visible = false;
    this.scene.add(this.muzzleFlashMesh);

    this.playerAppearance = { ...initialAppearance };
    this.character = new CharacterModel(this.playerAppearance, {
      equipWeapon: true,
      weaponId: this.weapon.id,
      palette: 'ally',
      variant: loadSavedSoldierVariant()
    });
    this.scene.add(this.character.root);

    this.fpsViewmodel = new FPSViewmodel(initialAppearance, this.weapon.id);
    this.camera.add(this.fpsViewmodel.group);

    this.shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.55, 16),
      new THREE.MeshBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.28 })
    );
    this.shadowDisc.rotation.x = -Math.PI / 2;
    this.scene.add(this.shadowDisc);

    this.loadMap(mapDefinition);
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
    this.ambientLight = new THREE.AmbientLight(0xffffff, 0.68);
    this.hemiLight = new THREE.HemisphereLight(0xf0f9ff, 0x334155, 0.72);
    this.hemiLight.position.set(0, 28, 0);

    this.sunLight = new THREE.DirectionalLight(0xffffff, 1.0);
    this.sunLight.position.set(16, 30, 18);
    this.sunLight.castShadow = false;

    for (const light of [this.ambientLight, this.hemiLight, this.sunLight]) {
      light.matrixAutoUpdate = false;
      light.updateMatrix();
    }

    this.scene.add(this.ambientLight, this.hemiLight, this.sunLight);
  }

  private applyMapTheme(theme: MapThemeDef): void {
    this.scene.background = new THREE.Color(theme.skyColor);
    // Mở rộng tầm nhìn sương mù để tương thích cả map mở rộng 3x (120m x 144m)
    this.themeFogNear = Math.max(theme.fogNear, 50);
    this.themeFogFar = Math.max(theme.fogFar, 185);
    this.scene.fog = new THREE.Fog(theme.fogColor, this.themeFogNear, this.themeFogFar);
    this.applyFogForQuality();
    this.ambientLight.intensity = theme.ambientIntensity ?? 0.68;
    if (theme.hemiSkyColor) this.hemiLight.color.set(theme.hemiSkyColor);
    if (theme.hemiGroundColor) this.hemiLight.groundColor.set(theme.hemiGroundColor);
    this.hemiLight.intensity = theme.hemiIntensity ?? 0.72;
    this.sunLight.color.set(theme.sunColor ?? '#ffffff');
    this.sunLight.intensity = theme.sunIntensity ?? 1.0;
  }

  /**
   * Giải phóng hoàn toàn toàn bộ vật thể, collider, bot, navGrid và hiệu ứng đạn của map cũ
   * trước khi nạp map mới (cơ chế nạp/gỡ map động kiểu CS 1.6 để không ngốn RAM/VRAM).
   */
  public unloadCurrentMap(): void {
    this.clearHoveredOutline();
    this.clearAllBulletEffects();
    this.clearCorpses();
    this.clearDroppedWeapons();

    for (const dummy of this.practiceDummies) {
      this.targetsGroup.remove(dummy.group);
      dummy.dispose();
    }
    this.practiceDummies = [];

    for (const bot of this.combatBots) {
      this.targetsGroup.remove(bot.group);
      bot.dispose();
    }
    this.combatBots = [];
    for (const rp of this.remotePlayers.values()) {
      this.targetsGroup.remove(rp.group);
      rp.dispose();
    }
    this.remotePlayers.clear();
    this.targetsGroup.clear();

    if (this.buyBarrierGroup && this.buyBarrierGroup.parent === this.scene) {
      this.scene.remove(this.buyBarrierGroup);
    }
    this.buyBarrierGroup = null;

    this.worldGroup.clear();
    if (this.currentMap) {
      this.currentMap.dispose();
      this.currentMap = null;
    }

    this.boxColliders = [];
    this.worldRaycastWalls = [];
    this.barrierColliders = [];
    this.jumpPads = [];
    this.allySpawns = [];
    this.enemySpawns = [];
    this.ffaSpawns = [];
    this.gunGameGlobalLevel = 1;
    this.gunGameProgress.clear();
    this.gunGameBannerText = '';
    this.gunGameBannerTimer = 0;
    this.playerRespawnTimer = 0;
    this.playerInvulnTimer = 0;
    this.gunGameWinnerName = '';
    this.gunGameEndReason = '';
    this.navGrid = null;
    this.laneWaypoints = null;
  }

  private isTeamMode(): boolean {
    return this.mode === 'match';
  }

  private isFfaMode(): boolean {
    return this.mode === 'gungame' || this.mode === 'awp';
  }

  private hasInfiniteReserveAmmo(): boolean {
    return this.mode === 'practice' || this.isFfaMode();
  }

  private applyAwpOnlyLoadoutToPlayer(withDrawDelay = false): void {
    const opCfg = WEAPON_CONFIGS.operator;
    this.primaryWeapon = 'operator';
    this.sidearmWeapon = null;
    this.activeSlot = 'primary';
    this.previousSlot = 'melee';
    this.weapon = opCfg;
    this.ammoMap = { operator: opCfg.magazineSize };
    this.reserveMap = { operator: 999 };
    this.ammoInMag = opCfg.magazineSize;
    this.reserveAmmo = 999;
    this.playerHp = this.playerMaxHp;
    this.playerMaxArmor = 50;
    this.playerArmor = 50;
    this.armorTier = 'heavy';
    this.isReloading = false;
    this.reloadTimer = 0;
    this.boltCycleTimer = 0;
    this.spinUpTimer = 0;
    this.spinSoundPlayed = false;
    this.isAiming = false;
    this.sprayShotIndex = 0;
    this.recoilPitchRad = 0;
    this.recoilYawRad = 0;
    this.equipTimer = withDrawDelay ? EQUIP_DRAW_SECONDS : 0;
    this.fpsViewmodel.setWeapon('operator');
    this.character.setWeapon('operator');
    this.applyViewModeVisibility();
  }

  /**
   * Nạp một MapDefinition đã tải ngoài vào lõi game và dựng toàn bộ vật thể + thực thể của map đó.
   */
  public loadMap(mapDefinition: MapDefinition): void {
    this.unloadCurrentMap();

    const built = buildMapFromDefinition(mapDefinition);
    this.currentMap = built;
    this.mode = mapDefinition.mode;
    this.mapId = mapDefinition.id;
    this.mapName = mapDefinition.name;

    this.applyMapTheme(mapDefinition.theme);
    this.worldGroup.add(built.group);
    this.worldGroup.matrixAutoUpdate = false;
    this.worldGroup.updateMatrix();
    this.worldGroup.updateMatrixWorld(true);
    this.boxColliders = built.colliders;
    this.worldRaycastWalls = built.raycastWalls;
    console.info(
      `[StaticBatcher] ${mapDefinition.id}: ${built.batchStats.sourceMeshCount} meshes -> ${built.batchStats.batchCount} draw calls (cached in session)`
    );
    this.barrierColliders = built.barrierColliders;
    this.jumpPads = built.jumpPads;
    this.worldBounds = built.bounds;
    this.allySpawns = built.allySpawns;
    this.enemySpawns = built.enemySpawns;
    this.ffaSpawns =
      built.ffaSpawns.length > 0
        ? built.ffaSpawns
        : [...built.allySpawns, ...built.enemySpawns];
    this.buyBarrierGroup = built.buyBarrierGroup;
    this.navGrid = built.navGrid;
    this.laneWaypoints = built.laneWaypoints;

    if (this.buyBarrierGroup.children.length > 0) {
      this.scene.add(this.buyBarrierGroup);
    }

    // Reset trang bị, tiền, máu, trạng thái trận đấu cho map mới
    this.creds = this.mode === 'match' ? 800 : 9000;
    this.paidThisRoundPrimary = 0;
    this.paidThisRoundSidearm = 0;
    this.paidThisRoundArmor = 0;
    this.playerHp = this.playerMaxHp;
    this.playerArmor = 0;
    this.playerMaxArmor = 0;
    this.armorTier = 'none';
    this.playerAlive = true;
    this.damageFlashTimer = 0;
    this.hitTagTimer = 0;
    this.hitAimPunchTimer = 0;
    this.primaryWeapon = null;
    this.sidearmWeapon = 'classic';
    this.grenadeItem = null;
    this.flashItem = null;
    this.c4Item = null;
    this.activeSlot = 'sidearm';
    this.previousSlot = null;
    this.weapon = WEAPON_CONFIGS.classic;
    const initClassicReserve = this.hasInfiniteReserveAmmo()
      ? 999
      : Math.max(0, WEAPON_CONFIGS.classic.totalMagazines - 1) *
        WEAPON_CONFIGS.classic.magazineSize;
    this.ammoMap = { classic: WEAPON_CONFIGS.classic.magazineSize };
    this.reserveMap = { classic: initClassicReserve };
    this.ammoInMag = WEAPON_CONFIGS.classic.magazineSize;
    this.reserveAmmo = initClassicReserve;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.equipTimer = 0;
    this.boltCycleTimer = 0;
    this.spinUpTimer = 0;
    this.spinSoundPlayed = false;
    this.isFiring = false;
    this.isAiming = false;
    this.sprayShotIndex = 0;
    this.recoilPitchRad = 0;
    this.recoilYawRad = 0;
    this.playerY = 0;
    this.verticalVel = 0;
    this.isGrounded = true;
    this.launchVelX = 0;
    this.launchVelZ = 0;
    this.jumpPadCooldown = 0;
    this.shotsFired = 0;
    this.hitsCount = 0;
    this.killsCount = 0;
    this.lastHit = null;
    this.lastHitTimestamp = 0;
    this.lastDamageTakenHp = 0;
    this.spectateBotId = null;
    this.hoveredAlly = null;
    this.killFeed = [];

    this.fpsViewmodel.setWeapon(this.weapon.id);
    this.character.setWeapon(this.weapon.id);

    this.roundNumber = 1;
    this.allyScore = 0;
    this.enemyScore = 0;
    this.roundWinner = null;
    this.roundEndReason = '';
    this.roundRewardCreds = 0;
    this.roundTimeLeftSec =
      this.mode === 'awp'
        ? AWP_DURATION_SEC
        : this.mode === 'gungame'
        ? 0
        : ROUND_DURATION_SEC;
    this.gunGameGlobalLevel = 1;
    this.gunGameProgress.clear();
    this.gunGameBannerText = '';
    this.gunGameBannerTimer = 0;
    this.playerRespawnTimer = 0;
    this.playerInvulnTimer = 0;
    this.gunGameWinnerName = '';
    this.gunGameEndReason = '';

    let initialPlayerSpawn: SpawnPoint = built.playerSpawn;

    if (this.isTeamMode()) {
      this.matchPhase = 'BUY_PHASE';
      this.buyTimeLeftSec = BUY_DURATION_SEC;
      this.buyBarrierGroup.visible = true;

      if (this.onlineConfig && built.laneWaypoints && built.allySpawns.length > 0 && built.enemySpawns.length > 0) {
        let allySpawnIdx = 0;
        let enemySpawnIdx = 0;
        const myClientId = this.onlineConfig.clientId;
        this.onlineConfig.room.slots.forEach((slot) => {
          if (!slot) return;
          if (slot.type === 'human') {
            const isAlly = slot.team === 'ally';
            const sp = isAlly
              ? built.allySpawns[allySpawnIdx++ % built.allySpawns.length]
              : built.enemySpawns[enemySpawnIdx++ % built.enemySpawns.length];
            if (slot.clientId === myClientId) {
              initialPlayerSpawn = sp;
              this.myOnlineTeam = slot.team;
            } else {
              const rpPalette = slot.team === this.myOnlineTeam ? 'ally' : 'enemy';
              const rp = new RemotePlayer(slot.clientId, slot.name, slot.team, slot.appearance, rpPalette);
              rp.group.position.set(sp.x, 0, sp.z);
              this.remotePlayers.set(slot.clientId, rp);
              this.targetsGroup.add(rp.group);
            }
          }
        });
        this.assignLanesByWeaponPriority(false);
      } else if (built.laneWaypoints && built.allySpawns.length > 0 && built.enemySpawns.length > 0) {
        // 9 Bot Đồng đội Phe Ta (Blue Team)
        const allyCount = Math.min(9, Math.max(0, built.allySpawns.length - 1));
        for (let i = 1; i <= allyCount; i++) {
          const sp = built.allySpawns[i];
          const lane = this.getInitialLaneForSpawnIndex('ally', i);
          const bot = new CombatBot(
            `ally-${i}`,
            `Đồng đội #${i}`,
            'ally',
            sp.x,
            sp.z,
            Math.PI,
            lane,
            built.laneWaypoints,
            i,
            this.botDifficulty
          );
          this.combatBots.push(bot);
          this.targetsGroup.add(bot.group);
        }

        // 10 Bot Phe Địch (Red Team)
        const enemyCount = Math.min(10, built.enemySpawns.length);
        for (let i = 0; i < enemyCount; i++) {
          const sp = built.enemySpawns[i];
          const lane = this.getInitialLaneForSpawnIndex('enemy', i);
          const bot = new CombatBot(
            `enemy-${i + 1}`,
            `Địch #${i + 1}`,
            'enemy',
            sp.x,
            sp.z,
            0,
            lane,
            built.laneWaypoints,
            i + 10,
            this.botDifficulty
          );
          this.combatBots.push(bot);
          this.targetsGroup.add(bot.group);
        }

        // Phân bổ 4 Mid (ưu tiên súng bắn xa ngon nhất) - 3 Trái - 3 Phải ngay đầu Round 1
        this.assignLanesByWeaponPriority(false);
      }
    } else if (this.isFfaMode()) {
      this.matchPhase = 'PLAYING';
      this.buyTimeLeftSec = 0;
      this.buyBarrierGroup.visible = false;

      // Xáo trộn các điểm hồi sinh FFA để 5 người (Bạn + 4 Bot) rải đều an toàn trên toàn bản đồ
      const pool = [...this.ffaSpawns];
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = pool[i];
        pool[i] = pool[j];
        pool[j] = tmp;
      }

      if (pool.length > 0) {
        initialPlayerSpawn = pool[0];
      }

      const nowMs = Date.now();
      const initialLevel = this.onlineConfig
        ? Math.max(1, this.onlineConfig.room.gunGameGlobalLevel || 1)
        : 1;
      this.gunGameGlobalLevel = initialLevel;
      const myInitStat = this.onlineConfig?.room.stats?.[this.onlineConfig.clientId];
      this.gunGameProgress.set('player', {
        points: myInitStat?.points ?? 0,
        killsAtLevel: myInitStat?.killsAtLevel ?? 0,
        reachedAtMs: myInitStat?.reachedAtMs ?? nowMs
      });
      this.playerInvulnTimer = GUN_GAME_INVULN_SEC;

      const startWeaponId: WeaponId =
        this.mode === 'awp' ? 'operator' : this.getGunGameWeaponForLevel(initialLevel);
      if (this.mode === 'awp') {
        this.applyAwpOnlyLoadoutToPlayer(false);
      } else {
        this.applyGunGameWeaponToPlayer(initialLevel, true, false);
      }

      const lanes: LaneId[] = ['left', 'mid', 'right'];
      if (this.onlineConfig) {
        const myClientId = this.onlineConfig.clientId;
        let spawnIdx = 0;
        this.onlineConfig.room.slots.forEach((slot) => {
          if (!slot || slot.type !== 'human') return;
          const serverSp = this.onlineConfig!.room.spawns?.[slot.clientId];
          const sp = serverSp ?? pool[spawnIdx % Math.max(1, pool.length)] ?? { x: 0, z: 0, rotY: 0 };
          spawnIdx++;
          if (slot.clientId === myClientId) {
            initialPlayerSpawn = sp;
          } else {
            const rp = new RemotePlayer(slot.clientId, slot.name, 'enemy', slot.appearance);
            rp.group.position.set(sp.x, 0, sp.z);
            this.remotePlayers.set(slot.clientId, rp);
            this.targetsGroup.add(rp.group);
            const st = this.onlineConfig!.room.stats?.[slot.clientId];
            this.gunGameProgress.set(slot.clientId, {
              points: st?.points ?? 0,
              killsAtLevel: st?.killsAtLevel ?? 0,
              reachedAtMs: st?.reachedAtMs ?? nowMs
            });
          }
        });
        if (this.onlineConfig.room.phase === 'ROUND_END') {
          this.matchPhase = 'MATCH_END';
          this.gunGameWinnerName = this.onlineConfig.room.winnerName || 'Người chơi';
          this.gunGameEndReason = this.onlineConfig.room.endReason || 'Đang tổng kết điểm...';
        }
      } else if (built.laneWaypoints) {
        for (let i = 0; i < GUN_GAME_BOT_COUNT; i++) {
          const sp = pool[i + 1] ?? pool[i % Math.max(1, pool.length)] ?? { x: 0, z: 0, rotY: 0 };
          const lane = lanes[i % lanes.length];
          const botId = `ffa-${i + 1}`;
          const botName = GUN_GAME_BOT_NAMES[i] ?? `Đấu Sĩ #${i + 1}`;
          const bot = new CombatBot(
            botId,
            botName,
            'enemy',
            sp.x,
            sp.z,
            sp.rotY,
            lane,
            built.laneWaypoints,
            i + 1,
            this.botDifficulty
          );
          if (this.mode === 'awp') {
            bot.awpOnlyMode = true;
          }
          bot.respawnForGunGame(sp.x, sp.z, sp.rotY, startWeaponId, lane);
          this.combatBots.push(bot);
          this.targetsGroup.add(bot.group);
          this.gunGameProgress.set(botId, {
            points: 0,
            killsAtLevel: 0,
            reachedAtMs: nowMs + i + 1
          });
        }
      }
    } else {
      this.matchPhase = 'PLAYING';
      this.buyTimeLeftSec = 0;
      this.buyBarrierGroup.visible = false;

      for (const cfg of built.practiceDummies) {
        const dummy = new DummyTarget(cfg);
        this.practiceDummies.push(dummy);
        this.targetsGroup.add(dummy.group);
      }
    }

    const startPos = initialPlayerSpawn;
    this.character.root.position.set(startPos.x, 0, startPos.z);
    this.shadowDisc.position.set(startPos.x, 0.015, startPos.z);
    this.targetYaw = startPos.rotY;
    this.cameraYaw = startPos.rotY;
    this.bodyYaw = startPos.rotY;
    this.targetPitch = 0;
    this.cameraPitch = 0;

    this.targetsGroup.updateMatrixWorld(true);
    this.allyScanCooldown = 0;
    this.resetAllActorStats();
    this.applyViewModeVisibility();
    this.emitTelemetryNow();
  }

  private ensureActorStats(actorId: string): {
    kills: number;
    deaths: number;
    assists: number;
    score: number;
  } {
    let st = this.actorStats.get(actorId);
    if (!st) {
      st = { kills: 0, deaths: 0, assists: 0, score: 0 };
      this.actorStats.set(actorId, st);
    }
    return st;
  }

  private resetAllActorStats(): void {
    this.actorStats.clear();
    this.roundDamageHistory.clear();
    this.ensureActorStats('player');
    for (const bot of this.combatBots) {
      this.ensureActorStats(bot.id);
    }
  }

  private recordActorDamage(attackerId: string, victimId: string, damageDealt: number): void {
    if (damageDealt <= 0 || attackerId === victimId) return;
    let contributors = this.roundDamageHistory.get(victimId);
    if (!contributors) {
      contributors = new Map<string, number>();
      this.roundDamageHistory.set(victimId, contributors);
    }
    contributors.set(attackerId, (contributors.get(attackerId) ?? 0) + damageDealt);
  }

  private recordActorKill(killerId: string, victimId: string): void {
    const killerStats = this.ensureActorStats(killerId);
    killerStats.kills += 1;
    killerStats.score += KILL_SCORE_POINTS;

    const victimStats = this.ensureActorStats(victimId);
    victimStats.deaths += 1;

    const contributors = this.roundDamageHistory.get(victimId);
    if (contributors) {
      for (const [assisterId, totalDmg] of contributors.entries()) {
        if (assisterId === killerId || totalDmg <= 0) continue;
        const assistStats = this.ensureActorStats(assisterId);
        assistStats.assists += 1;
        assistStats.score += ASSIST_SCORE_POINTS;

        if (assisterId === 'player') {
          this.creds += ASSIST_REWARD_CREDS;
        } else {
          const assistBot = this.combatBots.find((b) => b.id === assisterId);
          if (assistBot) assistBot.awardCreds(ASSIST_REWARD_CREDS);
        }
      }
      this.roundDamageHistory.delete(victimId);
    }
  }

  private buildScoreboard(): ScoreboardEntry[] {
    const pStats = this.ensureActorStats('player');
    const entries: ScoreboardEntry[] = [
      {
        id: 'player',
        name: 'Bạn',
        team: 'ally',
        isPlayer: true,
        alive: this.playerAlive,
        kills: pStats.kills,
        deaths: pStats.deaths,
        assists: pStats.assists,
        score: pStats.score,
        weaponName: this.weapon.name,
        creds: this.creds
      }
    ];

    if (this.isTeamMode()) {
      for (const bot of this.combatBots) {
        const st = this.ensureActorStats(bot.id);
        entries.push({
          id: bot.id,
          name: bot.name,
          team: bot.team,
          isPlayer: false,
          alive: bot.state === 'ALIVE',
          kills: st.kills,
          deaths: st.deaths,
          assists: st.assists,
          score: st.score,
          weaponName: WEAPON_CONFIGS[bot.weaponId]?.name ?? bot.weaponId,
          creds: bot.creds
        });
      }
    } else {
      for (let i = 0; i < this.practiceDummies.length; i++) {
        const dummy = this.practiceDummies[i];
        const dummyId = `dummy-${i + 1}`;
        const st = this.ensureActorStats(dummyId);
        entries.push({
          id: dummyId,
          name: `Bot Tập #${i + 1}`,
          team: 'enemy',
          isPlayer: false,
          alive: dummy.state === 'ALIVE',
          kills: st.kills,
          deaths: st.deaths,
          assists: st.assists,
          score: st.score,
          weaponName: 'Target',
          creds: 0
        });
      }
    }

    entries.sort((a, b) => {
      if (a.team !== b.team) return a.team === 'ally' ? -1 : 1;
      if (b.score !== a.score) return b.score - a.score;
      if (b.kills !== a.kills) return b.kills - a.kills;
      if (b.assists !== a.assists) return b.assists - a.assists;
      return a.deaths - b.deaths;
    });

    return entries;
  }

  private pushKillFeed(entry: Omit<KillFeedItem, 'id' | 'timestamp'>): void {
    this.killFeedSeq += 1;
    const now = Date.now();
    this.killFeed.unshift({
      ...entry,
      id: this.killFeedSeq,
      timestamp: now
    });
    if (this.killFeed.length > 6) {
      this.killFeed.length = 6;
    }
  }

  private pruneKillFeed(): void {
    if (this.killFeed.length === 0) return;
    const now = Date.now();
    this.killFeed = this.killFeed.filter((item) => now - item.timestamp <= KILL_FEED_LIFETIME_MS);
  }

  private broadcastGunshotToBots(
    shooterTeam: 'ally' | 'enemy',
    x: number,
    z: number,
    shooterId?: string
  ): void {
    for (const bot of this.combatBots) {
      if (bot.state !== 'ALIVE') continue;
      if (this.isFfaMode()) {
        if (shooterId && bot.id === shooterId) continue;
      } else if (bot.team === shooterTeam) {
        continue;
      }
      bot.hearSound(x, z, 'gunshot');
    }
  }

  private getGunGameWeaponForLevel(level: number): WeaponId {
    const idx = THREE.MathUtils.clamp(level - 1, 0, GUN_GAME_LADDER.length - 1);
    return GUN_GAME_LADDER[idx];
  }

  private applyGunGameWeaponToPlayer(
    level: number,
    healFull: boolean,
    withDrawDelay: boolean
  ): void {
    const weaponId = this.getGunGameWeaponForLevel(level);
    const cfg = WEAPON_CONFIGS[weaponId];

    if (cfg.slot === 'primary') {
      this.primaryWeapon = weaponId;
      this.sidearmWeapon = null;
    } else if (cfg.slot === 'sidearm') {
      this.sidearmWeapon = weaponId;
      this.primaryWeapon = null;
    } else {
      this.primaryWeapon = null;
      this.sidearmWeapon = null;
    }

    this.ammoMap = { [weaponId]: cfg.magazineSize };
    this.reserveMap = { [weaponId]: 999 };
    this.previousSlot = 'melee';
    this.activeSlot = cfg.slot;
    this.weapon = cfg;
    this.ammoInMag = cfg.magazineSize;
    this.reserveAmmo = 999;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.boltCycleTimer = 0;
    this.spinUpTimer = 0;
    this.spinSoundPlayed = false;
    this.isAiming = false;
    this.sprayShotIndex = 0;
    this.recoilPitchRad = 0;
    this.recoilYawRad = 0;
    this.equipTimer = withDrawDelay ? EQUIP_DRAW_SECONDS : 0;

    if (healFull) {
      this.playerHp = this.playerMaxHp;
      this.playerMaxArmor = 50;
      this.playerArmor = 50;
      this.armorTier = 'heavy';
    }

    this.fpsViewmodel.setWeapon(weaponId);
    this.character.setWeapon(weaponId);
    this.applyViewModeVisibility();
  }

  private pickSafeRandomSpawn(excludeActorId: string): SpawnPoint {
    const spawns = this.ffaSpawns;
    if (spawns.length === 0) {
      return { x: 0, z: 0, rotY: 0 };
    }

    const livingPositions: Array<{ x: number; z: number }> = [];
    if (excludeActorId !== 'player' && this.playerAlive) {
      livingPositions.push({
        x: this.character.root.position.x,
        z: this.character.root.position.z
      });
    }
    for (const bot of this.combatBots) {
      if (bot.state === 'ALIVE' && bot.id !== excludeActorId) {
        livingPositions.push({ x: bot.group.position.x, z: bot.group.position.z });
      }
    }
    for (const [cid, rp] of this.remotePlayers.entries()) {
      if (rp.alive && cid !== excludeActorId) {
        livingPositions.push({ x: rp.group.position.x, z: rp.group.position.z });
      }
    }

    const scored = spawns.map((sp) => {
      let minDist = Infinity;
      for (const pos of livingPositions) {
        const d = Math.hypot(sp.x - pos.x, sp.z - pos.z);
        if (d < minDist) minDist = d;
      }
      return { sp, minDist };
    });

    const safePool = scored.filter((item) => item.minDist >= 26);
    let chosen: SpawnPoint;
    if (safePool.length > 0) {
      chosen = safePool[Math.floor(Math.random() * safePool.length)].sp;
    } else {
      scored.sort((a, b) => b.minDist - a.minDist);
      const topK = scored.slice(0, Math.min(3, scored.length));
      chosen = topK[Math.floor(Math.random() * topK.length)].sp;
    }

    // Hướng mặt vào trung tâm bản đồ để tránh vừa hồi sinh đã úp mặt vào tường biên
    const yawToCenter = Math.atan2(-chosen.x, -chosen.z);
    return { x: chosen.x, z: chosen.z, rotY: yawToCenter };
  }

  private spawnDetachedCorpse(
    appearance: CharacterAppearance,
    x: number,
    y: number,
    z: number,
    yaw: number,
    hitDir?: { x: number; z: number },
    isHeadshot = false
  ): void {
    const corpse = new DetachedCorpse(appearance, x, y, z, yaw, hitDir, isHeadshot);
    this.fxGroup.add(corpse.model.root);
    this.corpses.push(corpse);
  }

  private clearCorpses(): void {
    for (const corpse of this.corpses) {
      this.fxGroup.remove(corpse.model.root);
      corpse.dispose();
    }
    this.corpses = [];
  }

  private updateCorpses(dt: number): void {
    for (let i = this.corpses.length - 1; i >= 0; i--) {
      const corpse = this.corpses[i];
      if (corpse.update(dt, this.boxColliders)) {
        this.fxGroup.remove(corpse.model.root);
        corpse.dispose();
        this.corpses.splice(i, 1);
      }
    }
  }

  private recreatePlayerCharacterModel(): void {
    const prevPos = this.character.root.position.clone();
    const prevRotY = this.character.root.rotation.y;
    this.scene.remove(this.character.root);
    this.character.dispose();
    this.character = new CharacterModel(this.playerAppearance, {
      equipWeapon: true,
      weaponId: this.weapon.id,
      palette: 'ally',
      variant: loadSavedSoldierVariant()
    });
    this.character.root.position.copy(prevPos);
    this.character.root.rotation.y = prevRotY;
    this.scene.add(this.character.root);
    this.applyViewModeVisibility();
  }

  private respawnPlayerForGunGame(overrideSpawn?: SpawnPoint): void {
    const sp = overrideSpawn ?? this.pickSafeRandomSpawn('player');

    this.playerAlive = true;
    this.recreatePlayerCharacterModel();
    this.playerRespawnTimer = 0;
    this.playerInvulnTimer = GUN_GAME_INVULN_SEC;
    this.damageFlashTimer = 0;
    this.hitTagTimer = 0;
    this.hitAimPunchTimer = 0;
    this.playerY = 0;
    this.verticalVel = 0;
    this.isGrounded = true;
    this.launchVelX = 0;
    this.launchVelZ = 0;
    this.jumpPadCooldown = 0;
    this.isFiring = false;
    this.spectateBotId = null;

    this.character.root.position.set(sp.x, 0, sp.z);
    this.shadowDisc.position.set(sp.x, 0.015, sp.z);
    // overrideSpawn từ server đã là camera yaw (0 = -Z); pickSafeRandomSpawn trả atan2(-x, -z) nên cần +Math.PI
    const camYaw = overrideSpawn ? sp.rotY : sp.rotY + Math.PI;
    this.targetYaw = camYaw;
    this.cameraYaw = camYaw;
    this.bodyYaw = camYaw;
    this.targetPitch = 0;
    this.cameraPitch = 0;

    if (this.mode === 'awp') {
      this.applyAwpOnlyLoadoutToPlayer(true);
    } else {
      this.applyGunGameWeaponToPlayer(this.gunGameGlobalLevel, true, true);
    }
    this.sound.playWeaponDraw(false);
    this.emitTelemetryNow();
  }

  private buildGunGameRankings(): GunGameRankEntry[] {
    if (!this.isFfaMode()) return [];

    const maxLevel = this.mode === 'awp' ? 1 : GUN_GAME_LADDER.length;
    const sharedWeaponId =
      this.mode === 'awp'
        ? 'operator'
        : this.getGunGameWeaponForLevel(this.gunGameGlobalLevel);
    const sharedWeaponName = WEAPON_CONFIGS[sharedWeaponId]?.name ?? sharedWeaponId;
    const entries: Array<GunGameRankEntry & { totalKills: number; deaths: number }> = [];

    const pProg = this.gunGameProgress.get('player') ?? {
      points: 0,
      killsAtLevel: 0,
      reachedAtMs: 0
    };
    const pStats = this.ensureActorStats('player');
    entries.push({
      id: 'player',
      name: 'Bạn',
      isPlayer: true,
      alive: this.playerAlive,
      points: this.mode === 'awp' ? pStats.kills : pProg.points,
      killsAtLevel: pProg.killsAtLevel,
      killsRequired: GUN_GAME_KILLS_PER_LEVEL,
      level: this.mode === 'awp' ? 1 : this.gunGameGlobalLevel,
      maxLevel,
      weaponName: sharedWeaponName,
      reachedAtMs: pProg.reachedAtMs,
      totalKills: pStats.kills,
      deaths: pStats.deaths
    });

    for (const bot of this.combatBots) {
      const bProg = this.gunGameProgress.get(bot.id) ?? {
        points: 0,
        killsAtLevel: 0,
        reachedAtMs: 0
      };
      const bStats = this.ensureActorStats(bot.id);
      entries.push({
        id: bot.id,
        name: bot.name,
        isPlayer: false,
        alive: bot.state === 'ALIVE',
        points: this.mode === 'awp' ? bStats.kills : bProg.points,
        killsAtLevel: bProg.killsAtLevel,
        killsRequired: GUN_GAME_KILLS_PER_LEVEL,
        level: this.mode === 'awp' ? 1 : this.gunGameGlobalLevel,
        maxLevel,
        weaponName: sharedWeaponName,
        reachedAtMs: bProg.reachedAtMs,
        totalKills: bStats.kills,
        deaths: bStats.deaths
      });
    }

    const seenOnlineIds = new Set<string>(['player']);
    if (this.onlineConfig) {
      for (const slot of this.onlineConfig.room.slots) {
        if (!slot || slot.type !== 'human' || slot.clientId === this.onlineConfig.clientId) continue;
        seenOnlineIds.add(slot.clientId);
        const rp = this.remotePlayers.get(slot.clientId);
        const rProg = this.gunGameProgress.get(slot.clientId) ?? {
          points: 0,
          killsAtLevel: 0,
          reachedAtMs: 0
        };
        const rStats = this.ensureActorStats(slot.clientId);
        entries.push({
          id: slot.clientId,
          name: slot.name || rp?.name || `Player-${slot.clientId.slice(0, 4)}`,
          isPlayer: false,
          alive: rp ? rp.alive : true,
          points: rProg.points,
          killsAtLevel: rProg.killsAtLevel,
          killsRequired: GUN_GAME_KILLS_PER_LEVEL,
          level: this.gunGameGlobalLevel,
          maxLevel,
          weaponName: sharedWeaponName,
          reachedAtMs: rProg.reachedAtMs,
          totalKills: rStats.kills,
          deaths: rStats.deaths
        });
      }
    }

    for (const rp of this.remotePlayers.values()) {
      if (seenOnlineIds.has(rp.id)) continue;
      const rProg = this.gunGameProgress.get(rp.id) ?? {
        points: 0,
        killsAtLevel: 0,
        reachedAtMs: 0
      };
      const rStats = this.ensureActorStats(rp.id);
      entries.push({
        id: rp.id,
        name: rp.name,
        isPlayer: false,
        alive: rp.alive,
        points: rProg.points,
        killsAtLevel: rProg.killsAtLevel,
        killsRequired: GUN_GAME_KILLS_PER_LEVEL,
        level: this.gunGameGlobalLevel,
        maxLevel,
        weaponName: sharedWeaponName,
        reachedAtMs: rProg.reachedAtMs,
        totalKills: rStats.kills,
        deaths: rStats.deaths
      });
    }

    entries.sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      if (this.mode === 'awp') {
        if (a.deaths !== b.deaths) return a.deaths - b.deaths;
        return a.reachedAtMs - b.reachedAtMs;
      }
      if (b.killsAtLevel !== a.killsAtLevel) return b.killsAtLevel - a.killsAtLevel;
      if (b.totalKills !== a.totalKills) return b.totalKills - a.totalKills;
      return a.reachedAtMs - b.reachedAtMs;
    });

    return entries.map(({ totalKills: _totalKills, deaths: _deaths, ...rest }) => rest);
  }

  private finishGunGameMatch(winnerName: string, reason: string): void {
    if (this.matchPhase === 'MATCH_END') return;
    this.matchPhase = 'MATCH_END';
    this.isFiring = false;
    this.isAiming = false;
    this.gunGameWinnerName = winnerName;
    this.gunGameEndReason = reason;
    this.emitTelemetryNow();
  }

  private handleGunGameKill(
    killerId: string,
    victimId: string,
    _killedWithWeaponId: WeaponId
  ): void {
    if (!this.isFfaMode() || this.matchPhase !== 'PLAYING') return;

    if (victimId === 'player') {
      this.playerRespawnTimer = GUN_GAME_RESPAWN_SEC;
    } else {
      const victimBot = this.combatBots.find((b) => b.id === victimId);
      if (victimBot) {
        victimBot.respawnTimer = GUN_GAME_RESPAWN_SEC;
        victimBot.readyToRespawn = false;
      }
    }

    const nowMs = Date.now();
    const killerBot =
      killerId === 'player' ? null : this.combatBots.find((b) => b.id === killerId) ?? null;
    const killerName = killerId === 'player' ? 'Bạn' : (killerBot?.name ?? killerId);

    // 1. Hạ gục 1 mạng lập tức tự hồi FULL 100 Máu + 50 Giáp!
    if (killerId === 'player' && this.playerAlive) {
      this.playerHp = this.playerMaxHp;
      this.playerMaxArmor = 50;
      this.playerArmor = 50;
      this.armorTier = 'heavy';
    } else if (killerBot && killerBot.state === 'ALIVE') {
      killerBot.healFullForGunGame();
    }

    // Chế độ Đấu AWP (1 vs 4): kết thúc ngay khi có người đạt mốc 30 mạng trước (hoặc hết 1p30)
    if (this.mode === 'awp') {
      let awpProg = this.gunGameProgress.get(killerId);
      if (!awpProg) {
        awpProg = { points: 0, killsAtLevel: 0, reachedAtMs: nowMs };
        this.gunGameProgress.set(killerId, awpProg);
      }
      awpProg.reachedAtMs = nowMs;
      const killerKills = this.ensureActorStats(killerId).kills;
      if (killerKills >= AWP_KILL_LIMIT) {
        this.finishGunGameMatch(
          killerName,
          `${killerName} đã đạt mốc ${AWP_KILL_LIMIT} mạng hạ gục đầu tiên!`
        );
      }
      return;
    }

    // 2. Cộng tiến độ mạng ở cấp hiện tại; ai đạt đủ 4 mạng đầu tiên ghi +1 Điểm & nâng cấp toàn phòng!
    let prog = this.gunGameProgress.get(killerId);
    if (!prog) {
      prog = { points: 0, killsAtLevel: 0, reachedAtMs: nowMs };
      this.gunGameProgress.set(killerId, prog);
    }
    prog.killsAtLevel += 1;

    const maxLevel = GUN_GAME_LADDER.length;
    if (prog.killsAtLevel >= GUN_GAME_KILLS_PER_LEVEL) {
      prog.points += 1;
      prog.reachedAtMs = nowMs;

      // Hoàn tất mốc 4 mạng ở Level cuối (Cấp 9: AWP) -> Tổng kết Top 3 điểm cao nhất!
      if (this.gunGameGlobalLevel >= maxLevel) {
        const rankings = this.buildGunGameRankings();
        const top1 = rankings[0];
        const winnerName = top1 ? top1.name : killerName;
        const winnerPts = top1 ? top1.points : prog.points;
        this.finishGunGameMatch(
          winnerName,
          `Hoàn tất đủ ${maxLevel}/${maxLevel} cấp súng (${killerName} +1đ ở Cấp AWP) • Hạng 1: ${winnerName} (${winnerPts} điểm)!`
        );
        return;
      }

      // Nâng cấp súng ĐỒNG BỘ cho TẤT CẢ 5 người chơi lên cấp tiếp theo & reset mốc về 0/4
      this.gunGameGlobalLevel = Math.min(maxLevel, this.gunGameGlobalLevel + 1);
      for (const entry of this.gunGameProgress.values()) {
        entry.killsAtLevel = 0;
      }

      const nextWeaponId = this.getGunGameWeaponForLevel(this.gunGameGlobalLevel);
      const nextWeaponName = WEAPON_CONFIGS[nextWeaponId]?.name ?? nextWeaponId;

      if (this.playerAlive) {
        this.applyGunGameWeaponToPlayer(this.gunGameGlobalLevel, false, true);
        this.sound.playReloadComplete();
      }
      for (const bot of this.combatBots) {
        if (bot.state === 'ALIVE') {
          bot.setGunGameWeapon(nextWeaponId, false);
        }
      }

      this.gunGameBannerText = `★ ${killerName} đạt ${GUN_GAME_KILLS_PER_LEVEL} mạng (+1 ĐIỂM) → Cả phòng lên Cấp ${this.gunGameGlobalLevel}/${maxLevel}: ${nextWeaponName}!`;
      this.gunGameBannerTimer = 3.4;
      this.emitTelemetryNow();
    }
  }

  private getOrCreateOutlineMeshes(group: THREE.Object3D): THREE.Mesh[] {
    const cached = this.hoverOutlineCache.get(group);
    if (cached) return cached;

    const created: THREE.Mesh[] = [];
    const sourceMeshes: THREE.Mesh[] = [];
    group.traverse((child) => {
      if (
        child instanceof THREE.Mesh &&
        !child.userData.isHoverOutline &&
        !child.userData.isDecorativeTrim &&
        child.userData.hitboxZone
      ) {
        if (!child.geometry.boundingSphere) {
          child.geometry.computeBoundingSphere();
        }
        // Bỏ qua chi tiết siêu nhỏ (vd: 2 mắt bán kính 0.036)
        if ((child.geometry.boundingSphere?.radius ?? 0) >= 0.08) {
          sourceMeshes.push(child);
        }
      }
    });

    const noopRaycast = () => {};
    for (const src of sourceMeshes) {
      const outline = new THREE.Mesh(src.geometry, this.hoverOutlineMaterial);
      outline.userData.isHoverOutline = true;
      outline.userData.isDecorativeTrim = true;
      outline.castShadow = false;
      outline.receiveShadow = false;
      outline.frustumCulled = false;
      outline.raycast = noopRaycast;
      outline.visible = false;
      src.add(outline);
      created.push(outline);
    }

    this.hoverOutlineCache.set(group, created);
    return created;
  }

  private clearHoveredOutline(): void {
    for (let i = 0; i < this.hoveredOutlineMeshes.length; i++) {
      this.hoveredOutlineMeshes[i].visible = false;
    }
    this.hoveredOutlineMeshes = [];
    this.hoveredOutlineGroup = null;
    this.hoveredOutlineChecker = null;
  }

  private setHoveredOutline(
    group: THREE.Object3D,
    disposition: 'ally' | 'enemy',
    isAliveCheck: () => boolean
  ): void {
    const colorHex = disposition === 'ally' ? 0x22c55e : 0xff2b2b;
    if (this.hoveredOutlineGroup !== group) {
      this.clearHoveredOutline();
      const meshes = this.getOrCreateOutlineMeshes(group);
      for (let i = 0; i < meshes.length; i++) {
        meshes[i].visible = true;
      }
      this.hoveredOutlineMeshes = meshes;
      this.hoveredOutlineGroup = group;
    }
    this.hoveredOutlineChecker = isAliveCheck;
    (this.hoverOutlineMaterial.uniforms.uColor.value as THREE.Color).setHex(colorHex);
  }

  private updateHoveredAlly(dt: number): void {
    if (!this.playerAlive || this.isUiBlocked()) {
      this.hoveredAlly = null;
      this.clearHoveredOutline();
      return;
    }
    this.allyScanCooldown -= dt;
    if (this.allyScanCooldown > 0) return;
    this.allyScanCooldown = 0.04;

    // Đồng bộ ma trận camera & targetsGroup (giống khi bắn) để raycast hover chính xác ngay từ frame đầu và không bị trễ 1 frame
    this.syncFpsCameraOrientation();
    this.camera.updateMatrixWorld(true);
    this.targetsGroup.updateMatrixWorld(true);
    this.camera.getWorldDirection(this.hoverCamFwd);

    let scanNear = 0.2;
    if (this.viewMode === 'tps') {
      const dx = this.character.root.position.x - this.camera.position.x;
      const dy = this.character.root.position.y + this.currentEyeHeight - this.camera.position.y;
      const dz = this.character.root.position.z - this.camera.position.z;
      scanNear = Math.max(0.5, Math.hypot(dx, dy, dz) - 0.35);
    }
    const scanFar = 140;

    // Kiểm tra tường AABB gần nhất trước để cắt bớt tầm raycast, không cần duyệt mesh của worldGroup
    const closestWall = raycastClosestWorldBox(
      this.camera.position,
      this.hoverCamFwd,
      scanNear,
      scanFar,
      this.worldRaycastWalls,
      true
    );
    this.raycaster.near = scanNear;
    this.raycaster.far = closestWall ? closestWall.distance : scanFar;
    this.raycaster.set(this.camera.position, this.hoverCamFwd);
    const hits = this.raycaster.intersectObjects([this.targetsGroup], true);
    const first = this.pickFirstValidBulletHit(hits);
    if (!first) {
      this.hoveredAlly = null;
      this.clearHoveredOutline();
      return;
    }

    const myTeam = this.onlineConfig ? this.myOnlineTeam : 'ally';

    const bot = first.object.userData.combatBot as CombatBot | undefined;
    if (bot && bot.state === 'ALIVE') {
      const isAlly = !this.isFfaMode() && this.isTeamMode() && bot.team === myTeam;
      this.setHoveredOutline(bot.group, isAlly ? 'ally' : 'enemy', () => bot.state === 'ALIVE');
      if (isAlly) {
        this.hoveredAlly = {
          id: bot.id,
          name: bot.name,
          hp: bot.hp,
          maxHp: bot.maxHp,
          armor: bot.armor,
          maxArmor: bot.maxArmor,
          weaponName: WEAPON_CONFIGS[bot.weaponId]?.name ?? bot.weaponId
        };
      } else {
        this.hoveredAlly = null;
      }
      return;
    }

    const remote = first.object.userData.remotePlayer as RemotePlayer | undefined;
    if (remote && remote.alive) {
      const isAlly = !this.isFfaMode() && this.isTeamMode() && remote.team === myTeam;
      this.setHoveredOutline(remote.group, isAlly ? 'ally' : 'enemy', () => remote.alive);
      if (isAlly) {
        this.hoveredAlly = {
          id: remote.id,
          name: remote.name,
          hp: remote.hp,
          maxHp: remote.maxHp,
          armor: remote.armor,
          maxArmor: remote.maxArmor,
          weaponName: WEAPON_CONFIGS[remote.weaponId]?.name ?? remote.weaponId
        };
      } else {
        this.hoveredAlly = null;
      }
      return;
    }

    const dummy = first.object.userData.dummyTarget as DummyTarget | undefined;
    if (dummy && dummy.state === 'ALIVE') {
      this.hoveredAlly = null;
      this.setHoveredOutline(dummy.group, 'enemy', () => dummy.state === 'ALIVE');
      return;
    }

    this.hoveredAlly = null;
    this.clearHoveredOutline();
  }

  private getInitialLaneForSpawnIndex(team: 'ally' | 'enemy', index: number): LaneId {
    // Khởi tạo tạm theo tỷ lệ 3 Trái - 4 Giữa - 3 Phải trước khi sắp xếp lại theo sức mạnh vũ khí tầm xa
    if (team === 'ally') {
      const allyLanes: LaneId[] = ['left', 'left', 'left', 'mid', 'mid', 'mid', 'right', 'right', 'right'];
      return allyLanes[(index - 1) % allyLanes.length];
    }
    const enemyLanes: LaneId[] = ['left', 'left', 'left', 'mid', 'mid', 'mid', 'mid', 'right', 'right', 'right'];
    return enemyLanes[index % enemyLanes.length];
  }

  /** Chấm điểm độ mạnh tầm xa của vũ khí để ưu tiên 4 người súng ngon nhất đứng Mid đọ súng */
  private getLongRangeWeaponScore(weaponId: WeaponId): number {
    switch (weaponId) {
      case 'operator':
        return 100;
      case 'scout':
        return 92;
      case 'vandal':
        return 86;
      case 'phantom':
        return 78;
      case 'eagle':
        return 64;
      case 'odin':
        return 54;
      case 'spectre':
        return 32;
      case 'glock':
        return 20;
      case 'classic':
        return 10;
      default:
        return 0;
    }
  }

  private static readonly PREVENTED_CTRL_CODES = new Set([
    'KeyW',
    'KeyA',
    'KeyS',
    'KeyD',
    'KeyE',
    'KeyQ',
    'KeyR',
    'KeyF',
    'KeyV',
    'KeyB',
    'KeyC',
    'KeyT',
    'KeyN',
    'KeyP',
    'KeyG',
    'KeyH',
    'KeyL',
    'KeyO',
    'KeyU',
    'Digit1',
    'Digit2',
    'Digit3',
    'Digit4',
    'Digit5',
    'Digit6',
    'Space',
    'Tab',
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight'
  ]);

  private static readonly TELEX_KEY_TO_CODE: Record<string, string> = {
    w: 'KeyW',
    'ư': 'KeyW',
    'ừ': 'KeyW',
    'ứ': 'KeyW',
    'ử': 'KeyW',
    'ữ': 'KeyW',
    'ự': 'KeyW',
    a: 'KeyA',
    'á': 'KeyA',
    'à': 'KeyA',
    'ả': 'KeyA',
    'ã': 'KeyA',
    'ạ': 'KeyA',
    'ă': 'KeyA',
    'ắ': 'KeyA',
    'ằ': 'KeyA',
    'ẳ': 'KeyA',
    'ẵ': 'KeyA',
    'ặ': 'KeyA',
    'â': 'KeyA',
    'ấ': 'KeyA',
    'ầ': 'KeyA',
    'ẩ': 'KeyA',
    'ẫ': 'KeyA',
    'ậ': 'KeyA',
    s: 'KeyS',
    d: 'KeyD',
    'đ': 'KeyD',
    e: 'KeyE',
    'é': 'KeyE',
    'è': 'KeyE',
    'ẻ': 'KeyE',
    'ẽ': 'KeyE',
    'ẹ': 'KeyE',
    'ê': 'KeyE',
    'ế': 'KeyE',
    'ề': 'KeyE',
    'ể': 'KeyE',
    'ễ': 'KeyE',
    'ệ': 'KeyE',
    r: 'KeyR',
    q: 'KeyQ',
    g: 'KeyG',
    v: 'KeyV',
    f: 'KeyF',
    c: 'KeyC',
    ' ': 'Space'
  };

  private static readonly GAME_CONTROL_CODES = new Set([
    'KeyW',
    'KeyA',
    'KeyS',
    'KeyD',
    'KeyC',
    'KeyR',
    'KeyQ',
    'KeyG',
    'KeyE',
    'KeyV',
    'KeyF'
  ]);

  private resolveControlCode(e: KeyboardEvent): string {
    if (e.code && e.code !== 'Unidentified') {
      return e.code;
    }
    const lowerKey = (e.key || '').toLowerCase();
    return ArenaEngine.TELEX_KEY_TO_CODE[lowerKey] ?? (e.code || e.key);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    // Chặn phím tắt trình duyệt (Ctrl+W/R/S/D/A/F/Q/1..3...) khi đang giữ Ctrl để ngồi & di chuyển,
    // nhưng vẫn giữ nguyên Ctrl+Shift+I/J/C và F12 để mở DevTools debug.
    const lowerKey = (e.key || '').toLowerCase();
    const code = this.resolveControlCode(e);
    if (
      (e.ctrlKey || e.metaKey || e.altKey) &&
      !(e.ctrlKey && e.shiftKey && (code === 'KeyI' || code === 'KeyJ' || code === 'KeyC')) &&
      (ArenaEngine.PREVENTED_CTRL_CODES.has(code) ||
        ['w', 'ư', 'a', 's', 'd', 'đ', 'e', 'g', 'q', 'r', 'f', 'v', 'b', 'c', 't', 'n', 'p'].includes(
          lowerKey
        ))
    ) {
      e.preventDefault();
    }

    const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
    const isTextInputFocused = activeTag === 'INPUT' || activeTag === 'TEXTAREA';
    if (!isTextInputFocused && !this.isUiBlocked() && ArenaEngine.GAME_CONTROL_CODES.has(code)) {
      e.preventDefault();
    }

    if (code && code !== 'Process' && code !== 'Unidentified') {
      this.keysPressed.add(code);
    }
    if (this.isUiBlocked()) return;

    if (!this.playerAlive) {
      if (code === 'Space' || code === 'KeyD' || code === 'ArrowRight') {
        e.preventDefault();
        if (!e.repeat) this.cycleSpectateTarget(1);
      } else if (code === 'KeyA' || code === 'ArrowLeft') {
        e.preventDefault();
        if (!e.repeat) this.cycleSpectateTarget(-1);
      }
      return;
    }

    if (code === 'Space') {
      e.preventDefault();
      if (!e.repeat) this.tryJump();
    } else if (code === 'Digit1' && !e.repeat) {
      this.equipSlot('primary');
    } else if (code === 'Digit2' && !e.repeat) {
      this.equipSlot('sidearm');
    } else if (code === 'Digit3' && !e.repeat) {
      this.equipSlot('melee');
    } else if (code === 'Digit4' && !e.repeat) {
      this.equipSlot('grenade');
    } else if (code === 'Digit5' && !e.repeat) {
      this.equipSlot('flash');
    } else if (code === 'Digit6' && !e.repeat) {
      this.equipSlot('c4');
    } else if (code === 'KeyQ' && !e.repeat) {
      this.cycleWeaponSlot();
    } else if (code === 'KeyG' && !e.repeat) {
      this.dropActiveWeapon();
    } else if (code === 'KeyE' && !e.repeat) {
      this.pickupNearbyWeapon();
    } else if (code === 'KeyV' && !e.repeat) {
      this.toggleViewMode();
    } else if (code === 'KeyR' && !e.repeat) {
      this.reloadWeapon();
    } else if (code === 'KeyF' && !e.repeat) {
      this.toggleAim();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    const code = this.resolveControlCode(e);
    if (e.code) this.keysPressed.delete(e.code);
    if (code) this.keysPressed.delete(code);
    const lowerKey = (e.key || '').toLowerCase();
    const mapped = ArenaEngine.TELEX_KEY_TO_CODE[lowerKey];
    if (mapped) this.keysPressed.delete(mapped);
    if ((!e.code || e.code === 'Unidentified') && (e.key === 'Process' || e.key === 'Unidentified')) {
      this.keysPressed.delete('KeyW');
      this.keysPressed.delete('KeyA');
      this.keysPressed.delete('KeyS');
      this.keysPressed.delete('KeyD');
    }
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.handleWindowBlur();
    }
  };

  private handleWindowBlur = (): void => {
    this.keysPressed.clear();
    this.isFiring = false;
  };

  private getPixelRatioForQuality(quality: GraphicsQuality): number {
    const dpr = window.devicePixelRatio || 1;
    if (quality === 'low') return 1;
    if (quality === 'medium') return Math.min(dpr, 1.25);
    return Math.min(dpr, 1.5);
  }

  private getCameraFarForQuality(quality: GraphicsQuality): number {
    if (quality === 'low') return 135;
    if (quality === 'medium') return 185;
    return 220;
  }

  /** MSAA: Thấp tắt, Trung bình 2x, Cao 4x (chỉ WebGL2 hỗ trợ MSAA render target). */
  private getMsaaSamplesForQuality(quality: GraphicsQuality): number {
    if (!this.renderer.capabilities.isWebGL2) return 0;
    if (quality === 'low') return 0;
    if (quality === 'medium') return 2;
    return 4;
  }

  private applyMsaaForQuality(quality: GraphicsQuality): void {
    const samples = this.getMsaaSamplesForQuality(quality);
    if (samples === this.msaaSamples) return;
    this.msaaSamples = samples;
    for (const target of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      target.samples = samples;
      // dispose() buộc three.js cấp phát lại framebuffer với số mẫu mới ở lần render kế tiếp
      target.dispose();
    }
  }

  /**
   * Co giãn sương mù theo tầm nhìn camera: sương phủ kín (fog.far) ngay trước mặt phẳng cắt xa,
   * tránh vật thể bị "cắt" đột ngột ở mức Thấp và tránh vẽ vùng đã bị sương che ở mức Cao.
   */
  private applyFogForQuality(): void {
    const fog = this.scene.fog;
    if (!(fog instanceof THREE.Fog)) return;
    const cameraFar = this.getCameraFarForQuality(this.graphicsQuality);
    const far = cameraFar - 4;
    const scale = far / this.themeFogFar;
    fog.far = far;
    fog.near = Math.min(this.themeFogNear * scale, far * 0.6);
  }

  private getMaxDecalsForQuality(quality: GraphicsQuality): number {
    if (quality === 'low') return 24;
    if (quality === 'medium') return 45;
    return MAX_DECALS;
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.graphicsQuality = quality;
    const pixelRatio = this.getPixelRatioForQuality(quality);
    this.renderer.setPixelRatio(pixelRatio);
    this.composer.setPixelRatio(pixelRatio);
    this.camera.far = this.getCameraFarForQuality(quality);
    this.camera.updateProjectionMatrix();
    this.applyFogForQuality();
    this.applyMsaaForQuality(quality);
    const maxDecals = this.getMaxDecalsForQuality(quality);
    while (this.decals.length > maxDecals) {
      const oldest = this.decals.shift();
      if (oldest) {
        oldest.mesh.visible = false;
        this.decalPool.push({ mesh: oldest.mesh, mat: oldest.mat });
      }
    }
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = Math.max(this.container.clientWidth, 1);
    const h = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const pixelRatio = this.getPixelRatioForQuality(this.graphicsQuality);
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(pixelRatio);
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown, { capture: true });
    window.addEventListener('keyup', this.handleKeyUp, { capture: true });
    window.addEventListener('blur', this.handleWindowBlur);
    window.addEventListener('contextmenu', this.handleWindowBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    window.addEventListener('resize', this.handleResize);
  }

  private isUiBlocked(): boolean {
    return this.shopOpen || this.pauseMenuOpen;
  }

  /** Cho phép bắn, chém dao, nhặt súng cả trong 8s hậu round (ROUND_END) trước khi sang round mới. */
  private isActionPhase(): boolean {
    return this.matchPhase === 'PLAYING' || this.matchPhase === 'ROUND_END';
  }

  private isMovementPhase(): boolean {
    return (
      this.matchPhase === 'PLAYING' ||
      this.matchPhase === 'BUY_PHASE' ||
      this.matchPhase === 'ROUND_END'
    );
  }

  public setShopOpen(open: boolean): void {
    this.shopOpen = open;
    if (open) {
      this.isFiring = false;
      this.isAiming = false;
      this.keysPressed.clear();
      this.applyViewModeVisibility();
    }
  }

  public setPauseMenuOpen(open: boolean): void {
    this.pauseMenuOpen = open;
    if (open) {
      this.isFiring = false;
      this.isAiming = false;
      this.keysPressed.clear();
      this.applyViewModeVisibility();
    }
  }

  public setCameraSensitivity(sensitivity: number): void {
    this.cameraSensitivity = THREE.MathUtils.clamp(sensitivity, 0.4, 2.2);
  }

  public setBotDifficulty(difficulty: BotDifficulty): void {
    this.botDifficulty = difficulty;
    for (const bot of this.combatBots) {
      bot.setDifficulty(difficulty);
    }
  }

  private isSlotOwned(slot: WeaponSlot | null): boolean {
    if (!slot) return false;
    if (slot === 'melee') return true;
    if (slot === 'sidearm') return this.sidearmWeapon !== null;
    if (slot === 'primary') return this.primaryWeapon !== null;
    return false;
  }

  public equipSlot(slot: WeaponSlot, forceRefresh = false): void {
    if (!this.playerAlive) return;
    let targetWeapon: WeaponId | null = null;
    if (slot === 'melee') targetWeapon = this.meleeWeapon;
    else if (slot === 'sidearm') targetWeapon = this.sidearmWeapon;
    else if (slot === 'primary') targetWeapon = this.primaryWeapon;
    else {
      // Các ô 4 (Bom), 5 (Flash), 6 (Bom C4) được giữ chỗ cho chế độ bom/lựu đạn sắp tới
      return;
    }

    if (!targetWeapon) return;
    if (!forceRefresh && this.activeSlot === slot && this.weapon.id === targetWeapon) return;

    const prevSlot = this.activeSlot;
    if (!this.weapon.isMelee && this.isSlotOwned(prevSlot)) {
      this.ammoMap[this.weapon.id] = this.ammoInMag;
      this.reserveMap[this.weapon.id] = this.reserveAmmo;
    }

    if (prevSlot !== slot) {
      if (this.isSlotOwned(prevSlot)) {
        this.previousSlot = prevSlot;
      } else if (!this.isSlotOwned(this.previousSlot) || this.previousSlot === slot) {
        this.previousSlot = null;
      }
    }

    this.activeSlot = slot;
    this.weapon = WEAPON_CONFIGS[targetWeapon];
    this.ammoInMag = this.weapon.isMelee
      ? 0
      : (this.ammoMap[targetWeapon] ?? this.weapon.magazineSize);
    this.reserveAmmo = this.weapon.isMelee
      ? 0
      : this.hasInfiniteReserveAmmo()
      ? 999
      : (this.reserveMap[targetWeapon] ??
          Math.max(0, this.weapon.totalMagazines - 1) * this.weapon.magazineSize);

    this.isReloading = false;
    this.reloadTimer = 0;
    this.equipTimer = EQUIP_DRAW_SECONDS;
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
    this.sound.playWeaponDraw(Boolean(this.weapon.isMelee));
    this.applyViewModeVisibility();
    this.emitTelemetryNow();
  }

  /**
   * Phím Q (kiểu CS 1.6 lastinv): chỉ đổi qua lại giữa 2 vũ khí được dùng gần nhất.
   * Nếu chưa có vũ khí trước đó: mặc định về Ô 1 (Dao), hoặc sang Ô 2 (Súng ngắn) nếu đang cầm Ô 1.
   */
  public cycleWeaponSlot(): void {
    if (!this.playerAlive || this.isUiBlocked()) return;

    if (
      this.previousSlot &&
      this.previousSlot !== this.activeSlot &&
      this.isSlotOwned(this.previousSlot)
    ) {
      this.equipSlot(this.previousSlot);
      return;
    }

    if (this.activeSlot === 'melee') {
      if (this.sidearmWeapon) {
        this.equipSlot('sidearm');
      } else if (this.primaryWeapon) {
        this.equipSlot('primary');
      }
      return;
    }

    this.equipSlot('melee');
  }

  /** Xóa sạch toàn bộ vũ khí rơi dưới đất và giải phóng bộ nhớ GPU */
  public clearDroppedWeapons(): void {
    for (const dw of this.droppedWeapons) {
      this.pickupsGroup.remove(dw.group);
      dw.dispose();
    }
    this.droppedWeapons = [];
    this.nearbyPickup = null;
  }

  private spawnDroppedWeapon(
    weaponId: WeaponId,
    x: number,
    y: number,
    z: number,
    ammoInMag: number,
    reserveAmmo: number,
    vx = 0,
    vy = 2.0,
    vz = 0,
    pickupBlockSec = 0
  ): void {
    const cfg = WEAPON_CONFIGS[weaponId];
    if (!cfg || cfg.isMelee) return;

    this.droppedWeaponSeq += 1;
    const dw = new DroppedWeapon({
      id: `drop-${this.droppedWeaponSeq}`,
      weaponId,
      x,
      y,
      z,
      vx,
      vy,
      vz,
      ammoInMag,
      reserveAmmo,
      pickupBlockSec
    });
    this.droppedWeapons.push(dw);
    this.pickupsGroup.add(dw.group);

    if (this.droppedWeapons.length > MAX_DROPPED_WEAPONS) {
      const oldest = this.droppedWeapons.shift();
      if (oldest) {
        this.pickupsGroup.remove(oldest.group);
        oldest.dispose();
      }
    }
  }

  private spawnDroppedWeaponFromBot(bot: CombatBot): void {
    if (this.mode === 'gungame' || this.mode === 'awp') return;
    const info = bot.getDropWeaponInfo();
    if (!info) return;
    const angle = Math.random() * Math.PI * 2;
    const speed = 1.1 + Math.random() * 1.0;
    this.spawnDroppedWeapon(
      info.weaponId,
      bot.group.position.x,
      1.15,
      bot.group.position.z,
      info.ammoInMag,
      info.reserveAmmo,
      Math.cos(angle) * speed,
      2.3,
      Math.sin(angle) * speed,
      0.25
    );
  }

  private dropPlayerWeaponSlotInternal(
    slot: 'sidearm' | 'primary',
    tossSpeed: number,
    pickupBlockSec: number
  ): boolean {
    const weaponId = slot === 'primary' ? this.primaryWeapon : this.sidearmWeapon;
    if (!weaponId) return false;
    const cfg = WEAPON_CONFIGS[weaponId];
    if (!cfg || cfg.isMelee) return false;

    const isCurrentlyHeld = this.activeSlot === slot && this.weapon.id === weaponId;
    const mag = isCurrentlyHeld ? this.ammoInMag : (this.ammoMap[weaponId] ?? cfg.magazineSize);
    const res = isCurrentlyHeld
      ? this.reserveAmmo
      : (this.reserveMap[weaponId] ?? Math.max(0, cfg.totalMagazines - 1) * cfg.magazineSize);

    // Hướng ném súng theo góc nhìn camera hiện tại
    const fwdX = -Math.sin(this.cameraYaw);
    const fwdZ = -Math.cos(this.cameraYaw);
    const spawnX = this.character.root.position.x + fwdX * 0.65;
    const spawnZ = this.character.root.position.z + fwdZ * 0.65;
    const spawnY = this.playerY + (this.isCrouchingActive ? 0.95 : 1.55);

    this.spawnDroppedWeapon(
      weaponId,
      spawnX,
      spawnY,
      spawnZ,
      mag,
      res,
      fwdX * tossSpeed,
      2.3,
      fwdZ * tossSpeed,
      pickupBlockSec
    );

    if (slot === 'primary') {
      this.primaryWeapon = null;
      this.paidThisRoundPrimary = 0;
    } else {
      this.sidearmWeapon = null;
      this.paidThisRoundSidearm = 0;
    }
    delete this.ammoMap[weaponId];
    delete this.reserveMap[weaponId];
    return true;
  }

  /** Phím G: vứt khẩu súng đang cầm (Ô 2 Súng ngắn hoặc Ô 3 Súng dài; không thể vứt Ô 1 Dao) */
  public dropActiveWeapon(): void {
    if (this.mode === 'gungame' || this.mode === 'awp') return;
    if (!this.playerAlive || this.isUiBlocked()) return;
    if (this.activeSlot !== 'primary' && this.activeSlot !== 'sidearm') return;

    const droppedSlot = this.activeSlot;
    const dropped = this.dropPlayerWeaponSlotInternal(droppedSlot, 4.6, 0.95);
    if (!dropped) return;

    this.sound.playReload();

    // Chuyển sang vũ khí còn lại theo thứ tự ưu tiên
    const fallbackSlot: WeaponSlot =
      droppedSlot === 'primary'
        ? this.sidearmWeapon
          ? 'sidearm'
          : 'melee'
        : this.primaryWeapon
        ? 'primary'
        : 'melee';
    this.equipSlot(fallbackSlot);
  }

  private dropPlayerWeaponOnDeath(): void {
    if (this.mode === 'gungame' || this.mode === 'awp') return;
    // Khi người chơi chết: ưu tiên rơi súng đang cầm (nếu là súng), ngược lại rơi súng dài rồi tới súng ngắn
    if (this.activeSlot === 'primary' && this.primaryWeapon) {
      this.dropPlayerWeaponSlotInternal('primary', 1.8, 0.3);
    } else if (this.activeSlot === 'sidearm' && this.sidearmWeapon) {
      this.dropPlayerWeaponSlotInternal('sidearm', 1.8, 0.3);
    } else if (this.primaryWeapon) {
      this.dropPlayerWeaponSlotInternal('primary', 1.8, 0.3);
    } else if (this.sidearmWeapon) {
      this.dropPlayerWeaponSlotInternal('sidearm', 1.8, 0.3);
    }
  }

  private collectDroppedWeapon(dw: DroppedWeapon, allowSwap: boolean, autoEquip: boolean): boolean {
    const targetSlot = dw.slot; // 'sidearm' (Ô 2) hoặc 'primary' (Ô 3)
    const currentlyOwned = targetSlot === 'primary' ? this.primaryWeapon : this.sidearmWeapon;

    if (currentlyOwned) {
      if (!allowSwap) return false;
      // Đổi súng cùng ô: thả khẩu cũ xuống đất rồi nhặt khẩu mới vào đúng ô đó
      this.dropPlayerWeaponSlotInternal(targetSlot, 2.2, 0.95);
    }

    const idx = this.droppedWeapons.indexOf(dw);
    if (idx >= 0) {
      this.droppedWeapons.splice(idx, 1);
    }
    this.pickupsGroup.remove(dw.group);

    if (targetSlot === 'primary') {
      this.primaryWeapon = dw.weaponId;
      this.paidThisRoundPrimary = 0;
    } else {
      this.sidearmWeapon = dw.weaponId;
      this.paidThisRoundSidearm = 0;
    }

    this.ammoMap[dw.weaponId] = dw.ammoInMag;
    this.reserveMap[dw.weaponId] = dw.reserveAmmo;
    dw.dispose();

    this.sound.playReloadComplete();
    if (autoEquip || this.activeSlot === targetSlot) {
      this.equipSlot(targetSlot, true);
    } else {
      this.emitTelemetryNow();
    }
    return true;
  }

  /** Phím E: nhặt hoặc đổi vũ khí rơi gần nhất vào đúng ô (Ô 2 Súng ngắn / Ô 3 Súng dài) */
  public pickupNearbyWeapon(): boolean {
    if (!this.playerAlive || this.isUiBlocked() || !this.nearbyPickup) return false;
    const dw = this.droppedWeapons.find((item) => item.id === this.nearbyPickup?.id);
    if (!dw) return false;
    return this.collectDroppedWeapon(dw, true, true);
  }

  private updateDroppedWeapons(dt: number): void {
    const px = this.character.root.position.x;
    const pz = this.character.root.position.z;
    const fwdX = -Math.sin(this.cameraYaw);
    const fwdZ = -Math.cos(this.cameraYaw);

    let bestCandidate: DroppedWeapon | null = null;
    let bestScore = Infinity;

    for (let i = this.droppedWeapons.length - 1; i >= 0; i--) {
      const dw = this.droppedWeapons[i];
      dw.update(dt, this.boxColliders, this.worldBounds);

      if (!this.playerAlive) {
        dw.setHighlighted(false);
        continue;
      }

      const dx = dw.group.position.x - px;
      const dz = dw.group.position.z - pz;
      const dist = Math.hypot(dx, dz);

      // Tự động nhặt khi đi ngang qua nếu ô tương ứng đang trống (và không phải súng mình vừa bấm G ném)
      const slotEmpty =
        dw.slot === 'primary' ? this.primaryWeapon === null : this.sidearmWeapon === null;
      if (slotEmpty && dw.pickupBlockTimer <= 0 && dist <= AUTO_PICKUP_RANGE) {
        const shouldAutoEquip =
          this.activeSlot === 'melee' || (dw.slot === 'primary' && this.activeSlot === 'sidearm');
        this.collectDroppedWeapon(dw, false, shouldAutoEquip);
        continue;
      }

      if (dist <= MANUAL_PICKUP_RANGE && dw.pickupBlockTimer <= 0) {
        const dot = dist > 0.01 ? (dx * fwdX + dz * fwdZ) / dist : 1;
        // Ưu tiên súng ở gần và đúng hướng nhìn
        const score = dist - Math.max(0, dot) * 0.9;
        if (score < bestScore) {
          bestScore = score;
          bestCandidate = dw;
        }
      }
    }

    for (const dw of this.droppedWeapons) {
      dw.setHighlighted(dw === bestCandidate);
    }

    if (bestCandidate) {
      const cfg = WEAPON_CONFIGS[bestCandidate.weaponId];
      const willSwap =
        bestCandidate.slot === 'primary'
          ? this.primaryWeapon !== null
          : this.sidearmWeapon !== null;
      this.nearbyPickup = {
        id: bestCandidate.id,
        weaponId: bestCandidate.weaponId,
        weaponName: cfg.name,
        slot: bestCandidate.slot,
        slotNumber: WEAPON_SLOT_NUMBER[bestCandidate.slot],
        ammoInMag: bestCandidate.ammoInMag,
        reserveAmmo: bestCandidate.reserveAmmo,
        willSwap
      };
    } else {
      this.nearbyPickup = null;
    }

    // Cho phép các bot nhặt súng ngon hơn súng đang có hoặc súng nhiều đạn hơn khi gần hết đạn
    this.updateBotWeaponLooting(dt);
  }

  private updateBotWeaponLooting(dt: number): void {
    if (this.mode !== 'match' || !this.isActionPhase() || this.droppedWeapons.length === 0) {
      if (this.combatBots.length > 0) {
        for (const bot of this.combatBots) bot.setLootTarget(null);
      }
      return;
    }

    // 1. Bot đi ngang qua gần súng rơi (<= 2.2m) -> lượm ngay nếu súng ngon hơn hoặc đang thiếu đạn
    for (const bot of this.combatBots) {
      if (bot.state !== 'ALIVE') continue;
      for (let i = this.droppedWeapons.length - 1; i >= 0; i--) {
        const dw = this.droppedWeapons[i];
        if (dw.pickupBlockTimer > 0) continue;
        const dist = Math.hypot(
          dw.group.position.x - bot.group.position.x,
          dw.group.position.z - bot.group.position.z
        );
        if (dist > 2.2) continue;
        if (!bot.wantsDroppedWeapon(dw.weaponId, dw.slot, dw.ammoInMag + dw.reserveAmmo)) {
          continue;
        }

        const oldWeapon = bot.equipLootedWeapon(dw.weaponId, dw.slot, dw.ammoInMag, dw.reserveAmmo);
        this.droppedWeapons.splice(i, 1);
        this.pickupsGroup.remove(dw.group);
        dw.dispose();

        if (oldWeapon) {
          const angle = Math.random() * Math.PI * 2;
          this.spawnDroppedWeapon(
            oldWeapon.weaponId,
            bot.group.position.x,
            1.1,
            bot.group.position.z,
            oldWeapon.ammoInMag,
            oldWeapon.reserveAmmo,
            Math.cos(angle) * 1.4,
            1.8,
            Math.sin(angle) * 1.4,
            0.9
          );
        }
        break;
      }
    }

    // 2. Quét định kỳ mỗi 0.45s: nếu gần bot (<= 11m) có súng ngon hơn hoặc bot gần hết đạn -> chạy tới lượm
    this.botLootScanCooldown -= dt;
    if (this.botLootScanCooldown > 0) return;
    this.botLootScanCooldown = 0.45;

    for (const bot of this.combatBots) {
      if (bot.state !== 'ALIVE' || bot.isInActiveFirefight()) {
        bot.setLootTarget(null);
        continue;
      }

      let bestDw: DroppedWeapon | null = null;
      let bestPriority = -Infinity;
      const maxSearchDist = bot.isLowOnAmmo() ? 16 : 10.5;

      for (const dw of this.droppedWeapons) {
        if (dw.pickupBlockTimer > 0) continue;
        const totalAmmo = dw.ammoInMag + dw.reserveAmmo;
        if (!bot.wantsDroppedWeapon(dw.weaponId, dw.slot, totalAmmo)) continue;
        const dist = Math.hypot(
          dw.group.position.x - bot.group.position.x,
          dw.group.position.z - bot.group.position.z
        );
        if (dist > maxSearchDist) continue;
        const priority = CombatBot.getWeaponValueScore(dw.weaponId) - dist * 4;
        if (priority > bestPriority) {
          bestPriority = priority;
          bestDw = dw;
        }
      }

      bot.setLootTarget(bestDw ? bestDw.group.position : null);
    }
  }

  public canOpenShop(): boolean {
    if (this.mode === 'gungame' || this.mode === 'awp') return false;
    if (this.mode === 'practice') return true;
    return this.playerAlive && this.matchPhase === 'BUY_PHASE';
  }

  public skipBuyPhase(): void {
    if (!this.isTeamMode() || this.matchPhase !== 'BUY_PHASE') return;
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

    const maxReserve = this.hasInfiniteReserveAmmo()
      ? 999
      : Math.max(0, cfg.totalMagazines - 1) * cfg.magazineSize;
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
        this.equipSlot(this.sidearmWeapon ? 'sidearm' : 'melee');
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
    this.reserveMap.classic = this.hasInfiniteReserveAmmo()
      ? 999
      : Math.max(0, classicCfg.totalMagazines - 1) * classicCfg.magazineSize;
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
    if (this.isFfaMode()) {
      if (this.currentMap) {
        this.loadMap(this.currentMap.definition);
      }
      return;
    }
    if (!this.isTeamMode()) return;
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
    this.targetsGroup.updateMatrixWorld(true);
    this.allyScanCooldown = 0;
    this.resetAllActorStats();
    this.playerAlive = false; // Ép reset về Classic + 0 Giáp
    for (const bot of this.combatBots) {
      bot.resetEconomyForNewMatch();
    }
    this.startNextMatchRound();
  }

  public cycleSpectateTarget(dir: 1 | -1 = 1): void {
    const alivePool =
      this.isFfaMode()
        ? this.combatBots.filter((b) => b.state === 'ALIVE')
        : this.combatBots.filter((b) => b.team === 'ally' && b.state === 'ALIVE');
    if (alivePool.length === 0) {
      this.spectateBotId = null;
      return;
    }
    const idx = alivePool.findIndex((b) => b.id === this.spectateBotId);
    const nextIdx =
      idx === -1 ? 0 : (idx + dir + alivePool.length) % alivePool.length;
    this.spectateBotId = alivePool[nextIdx].id;
    this.emitTelemetryNow();
  }

  public setAppearance(appearance: CharacterAppearance): void {
    this.playerAppearance = { ...appearance };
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
    if ((this.isReloading || this.boltCycleTimer > 0 || this.equipTimer > 0) && active) return;
    this.isAiming = active;
    this.applyViewModeVisibility();
    this.emitTelemetryNow();
  }

  public toggleAim(): void {
    if (
      !this.playerAlive ||
      !this.weapon.canAim ||
      this.isReloading ||
      this.boltCycleTimer > 0 ||
      this.equipTimer > 0
    ) {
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
    if (
      this.isUiBlocked() ||
      this.isReloading ||
      this.boltCycleTimer > 0 ||
      this.equipTimer > 0
    ) {
      return;
    }
    if (this.weapon.isMelee) {
      if (!this.isActionPhase()) return;
      if (this.fireCooldown <= 0) {
        this.fireHeavyMeleeStab();
      }
      return;
    }
    if (this.weapon.altFireBurstCount && this.weapon.altFireBurstCount > 0) {
      if (!this.isActionPhase()) return;
      if (this.fireCooldown <= 0) {
        this.fireBurstShot(this.weapon.altFireBurstCount);
      }
      return;
    }
    this.toggleAim();
  }

  public tryJump(): void {
    if (!this.playerAlive || !this.isGrounded || !this.isMovementPhase()) {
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
      d.mesh.visible = false;
      this.decalPool.push({ mesh: d.mesh, mat: d.mat });
    }
    this.decals = [];
  }

  /** Hủy toàn bộ vết đạn, tia đạn, tia lửa và chớp nòng đang tồn tại */
  public clearAllBulletEffects(): void {
    this.clearBulletDecals();
    for (const tr of this.tracers) {
      tr.mesh.visible = false;
      this.tracerPool.push({ mesh: tr.mesh, mat: tr.mat });
    }
    this.tracers = [];
    for (const sp of this.sparks) {
      sp.mesh.visible = false;
      this.sparkPool.push({ mesh: sp.mesh, mat: sp.mat });
    }
    this.sparks = [];
    for (const dp of this.damagePopups) {
      dp.sprite.visible = false;
      this.damagePopupPool.push({ sprite: dp.sprite, mat: dp.mat });
    }
    this.damagePopups = [];
    for (const arc of this.slashArcs) {
      arc.mesh.visible = false;
      this.slashArcPool.push({ mesh: arc.mesh, mat: arc.mat });
    }
    this.slashArcs = [];
    this.muzzleFlashTimer = 0;
    if (this.muzzleFlashMesh) {
      this.muzzleFlashMesh.visible = false;
    }
  }

  public reloadWeapon(): void {
    if (!this.playerAlive || this.weapon.isMelee || this.equipTimer > 0) return;
    const hasReserve = this.hasInfiniteReserveAmmo() || this.reserveAmmo > 0;
    if (this.isReloading || this.ammoInMag >= this.weapon.magazineSize || !hasReserve) {
      return;
    }
    this.isReloading = true;
    this.reloadTimer = this.weapon.reloadSeconds;
    this.reloadBoltSoundPlayed = false;
    this.reloadSoundStage = 0;
    this.boltCycleTimer = 0;
    this.spinUpTimer = 0;
    this.spinSoundPlayed = false;
    this.isFiring = false;
    this.isAiming = false;
    this.applyViewModeVisibility();
    if (
      this.weapon.id !== 'phantom' &&
      this.weapon.id !== 'vandal' &&
      this.weapon.id !== 'odin' &&
      this.weapon.id !== 'classic' &&
      this.weapon.id !== 'glock' &&
      this.weapon.id !== 'eagle'
    ) {
      this.sound.playReload();
    }
    this.emitTelemetryNow();
  }

  public setFiring(active: boolean): void {
    if (!this.playerAlive) {
      if (active) this.cycleSpectateTarget(1);
      this.isFiring = false;
      return;
    }
    if (this.isUiBlocked() || !this.isActionPhase()) {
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

    if (
      !this.isReloading &&
      this.boltCycleTimer <= 0 &&
      this.equipTimer <= 0 &&
      this.fireCooldown <= 0
    ) {
      if (
        !this.weapon.isMelee &&
        this.ammoInMag <= 0 &&
        !this.hasInfiniteReserveAmmo() &&
        this.reserveAmmo <= 0
      ) {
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

    const aimPunchRatio = Math.min(1, this.hitAimPunchTimer / 0.26);
    const aimPunchHoriz = aimPunchRatio * 2.85;
    const aimPunchVert = aimPunchRatio * 2.25;

    if (isAirborne) {
      if (this.isAiming) {
        const horizDeg = baseSpread + aimPunchHoriz;
        const vertDeg = baseSpread + aimPunchVert;
        const visualSpreadPx = Math.round(4 + horizDeg * 3.4 + this.sprayShotIndex * 0.45);
        return {
          horizDeg,
          vertDeg,
          visualSpreadPx,
          recoilScale: 1.0
        };
      }

      const jumpPenalty = this.weapon.runInaccuracyDeg;
      const vertDeg = baseSpread + jumpPenalty * 0.45 + aimPunchVert;
      const horizDeg = baseSpread + jumpPenalty * this.weapon.horizontalMoveBias + aimPunchHoriz;
      const visualSpreadPx = Math.round(4 + horizDeg * 3.4 + this.sprayShotIndex * 0.45);
      return { horizDeg, vertDeg, visualSpreadPx, recoilScale: 1.0 };
    }

    let movePenalty = 0;
    // Phát bắn đầu tiên (sprayShotIndex === 0) khi di chuyển không bị phạt độ lệch; bắn liên tục sẽ phạt như thường
    if (isMoving && this.sprayShotIndex > 0) {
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

    const vertDeg = (baseSpread + movePenalty * 0.45) * stanceSpreadFactor + aimPunchVert;
    const horizDeg =
      (baseSpread + movePenalty * this.weapon.horizontalMoveBias) * stanceSpreadFactor +
      aimPunchHoriz;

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
      this.equipTimer > 0 ||
      this.isUiBlocked() ||
      !this.isActionPhase()
    ) {
      return;
    }

    if (this.weapon.isMelee) {
      this.sound.playMeleeSlash(false);
      this.fpsViewmodel.triggerMeleeSlash();
      this.performMeleeStrike(this.weapon.meleeRangeMeters ?? 3.1, null);
      this.emitTelemetryNow();
      return;
    }

    if (this.ammoInMag <= 0) {
      if (this.hasInfiniteReserveAmmo() || this.reserveAmmo > 0) {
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
    this.broadcastGunshotToBots(
      'ally',
      this.character.root.position.x,
      this.character.root.position.z,
      'player'
    );

    const { horizDeg, vertDeg, recoilScale } = this.computeShotSpreadDeg();
    this.castAndResolveBullet(horizDeg, vertDeg);

    const pattern = this.weapon.sprayPattern;
    const step = pattern[Math.min(this.sprayShotIndex, pattern.length - 1)];
    this.recoilPitchRad += THREE.MathUtils.degToRad(step.pitchDeg * recoilScale);
    this.recoilYawRad += THREE.MathUtils.degToRad(step.yawDeg * recoilScale);
    this.sprayShotIndex = Math.min(Math.max(pattern.length - 1, 14), this.sprayShotIndex + 1);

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
      if (this.hasInfiniteReserveAmmo() || this.reserveAmmo > 0) {
        this.reloadWeapon();
      } else {
        this.isFiring = false;
        this.emitTelemetryNow();
      }
    } else {
      this.emitTelemetryNow();
    }
  }

  /** Chuột phải khi cầm dao: cú vung đâm cực mạnh gây 150 sát thương ở mọi vùng + khoảng dừng lớn thu dao */
  private fireHeavyMeleeStab(): void {
    if (
      this.disposed ||
      !this.playerAlive ||
      !this.weapon.isMelee ||
      this.equipTimer > 0 ||
      this.isUiBlocked() ||
      !this.isActionPhase()
    ) {
      return;
    }

    this.fireCooldown = HEAVY_KNIFE_RECOVERY_SEC;
    this.sound.playMeleeSlash(true);
    this.fpsViewmodel.triggerMeleeHeavyStab();
    this.performMeleeStrike((this.weapon.meleeRangeMeters ?? 3.1) + 0.18, HEAVY_KNIFE_DAMAGE);
    this.emitTelemetryNow();
  }

  private spawnMeleeSlashArc(
    origin: THREE.Vector3,
    forward: THREE.Vector3,
    isHeavy: boolean,
    parity: number
  ): void {
    const targetGeo = isHeavy ? this.slashArcHeavyGeo : this.slashArcLightGeo;
    const color = isHeavy ? 0xfbbf24 : 0xbae6fd;

    let pooled = this.slashArcPool.pop();
    if (!pooled && this.slashArcs.length >= 12) {
      const oldest = this.slashArcs.shift();
      if (oldest) {
        pooled = { mesh: oldest.mesh, mat: oldest.mat };
      }
    }
    if (!pooled) {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(targetGeo, mat);
      this.fxGroup.add(mesh);
      pooled = { mesh, mat };
    } else {
      if (pooled.mesh.geometry !== targetGeo) {
        pooled.mesh.geometry = targetGeo;
      }
      pooled.mat.color.setHex(color);
      pooled.mat.opacity = 0.92;
    }

    const { mesh, mat } = pooled;
    mesh.visible = true;
    const dir = forward.clone().normalize();
    mesh.position.copy(origin).addScaledVector(dir, 0.55);
    mesh.position.y -= 0.16;

    // RingGeometry nằm trong mặt phẳng XY (+X là tâm cung). Xoay mặt phẳng cung nằm ngang (XZ) hướng về phía forward.
    const yaw = Math.atan2(-dir.x, -dir.z);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.y = yaw + Math.PI / 2;
    mesh.rotation.x = Math.PI / 2;
    // Nghiêng chéo tạo đường chém bán nguyệt trái/phải tự nhiên (hoặc ngang cho đâm mạnh)
    mesh.rotation.z = isHeavy ? 0 : parity === 0 ? 0.42 : -0.42;

    const startScale = 0.82;
    const endScale = isHeavy ? 1.28 : 1.15;
    mesh.scale.setScalar(startScale);

    this.slashArcs.push({
      mesh,
      mat,
      life: isHeavy ? 0.24 : 0.19,
      maxLife: isHeavy ? 0.24 : 0.19,
      startScale,
      endScale
    });
  }

  private performMeleeStrike(rangeMeters: number, fixedRawDamage: number | null): void {
    this.syncFpsCameraOrientation();
    this.camera.updateMatrixWorld(true);
    this.targetsGroup.updateMatrixWorld(true);
    const camForward = new THREE.Vector3();
    this.camera.getWorldDirection(camForward);

    let strikeOrigin = this.camera.position.clone();
    if (this.viewMode === 'tps') {
      strikeOrigin = new THREE.Vector3(
        this.character.root.position.x,
        this.character.root.position.y + this.currentEyeHeight,
        this.character.root.position.z
      );
    }

    const isHeavy = fixedRawDamage !== null;
    const parity = this.meleeSlashParity;
    this.meleeSlashParity = (this.meleeSlashParity + 1) % 2;
    this.spawnMeleeSlashArc(strikeOrigin, camForward, isHeavy, parity);

    if (this.onlineConfig) {
      const tip = strikeOrigin.clone().addScaledVector(camForward, rangeMeters);
      onlineClient.send({
        type: 'player_fire',
        weaponId: 'knife',
        start: [strikeOrigin.x, strikeOrigin.y, strikeOrigin.z],
        end: [tip.x, tip.y, tip.z]
      });
    }

    // Quét hình bán nguyệt trước mặt theo nhiều góc ngang + dọc thay vì 1 tia điểm duy nhất
    const yawOffsetsDeg = [0, -14, 14, -28, 28, -42, 42];
    const pitchOffsetsDeg = [0, -10];
    const upAxis = new THREE.Vector3(0, 1, 0);
    const rightAxis = new THREE.Vector3().crossVectors(camForward, upAxis).normalize();

    const hitActorIds = new Set<string>();
    let centerWallHitPoint: THREE.Vector3 | null = null;
    const scratchRayDir = new THREE.Vector3();

    this.raycaster.near = 0.06;

    for (const pitchDeg of pitchOffsetsDeg) {
      for (const yawDeg of yawOffsetsDeg) {
        scratchRayDir.copy(camForward);
        if (yawDeg !== 0) {
          scratchRayDir.applyAxisAngle(upAxis, THREE.MathUtils.degToRad(yawDeg));
        }
        if (pitchDeg !== 0 && rightAxis.lengthSq() > 1e-6) {
          scratchRayDir.applyAxisAngle(rightAxis, THREE.MathUtils.degToRad(pitchDeg));
        }
        scratchRayDir.normalize();

        const wallHit = raycastClosestWorldBox(
          strikeOrigin,
          scratchRayDir,
          0.06,
          rangeMeters,
          this.worldRaycastWalls,
          true
        );
        this.raycaster.far = wallHit ? wallHit.distance : rangeMeters;
        this.raycaster.set(strikeOrigin, scratchRayDir);
        const hits = this.raycaster.intersectObjects([this.targetsGroup], true);
        const validHit = this.pickFirstValidBulletHit(hits);
        if (!validHit) {
          if (wallHit && yawDeg === 0 && pitchDeg === 0 && !centerWallHitPoint) {
            centerWallHitPoint = wallHit.point;
          }
          continue;
        }

        const dummy = validHit.object.userData.dummyTarget as DummyTarget | undefined;
        const bot = validHit.object.userData.combatBot as CombatBot | undefined;
        const remote = validHit.object.userData.remotePlayer as RemotePlayer | undefined;

        if (dummy) {
          const idx = this.practiceDummies.indexOf(dummy);
          const actorKey = `dummy-${idx}`;
          if (hitActorIds.has(actorKey)) continue;
          hitActorIds.add(actorKey);
          this.resolvePlayerHit(validHit, fixedRawDamage);
        } else if (bot) {
          if (hitActorIds.has(bot.id)) continue;
          hitActorIds.add(bot.id);
          this.resolvePlayerHit(validHit, fixedRawDamage);
        } else if (remote) {
          if (hitActorIds.has(remote.id)) continue;
          hitActorIds.add(remote.id);
          this.resolvePlayerHit(validHit, fixedRawDamage);
        }
      }
    }

    this.raycaster.far = Infinity;
    if (hitActorIds.size === 0 && centerWallHitPoint) {
      this.spawnImpactSparks(centerWallHitPoint, false);
    }
  }

  private fireBurstShot(pelletCount: number): void {
    if (
      this.disposed ||
      !this.playerAlive ||
      this.isReloading ||
      this.equipTimer > 0 ||
      this.shopOpen ||
      !this.isActionPhase()
    ) {
      return;
    }
    if (this.ammoInMag <= 0) {
      if (this.hasInfiniteReserveAmmo() || this.reserveAmmo > 0) {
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
    this.broadcastGunshotToBots(
      'ally',
      this.character.root.position.x,
      this.character.root.position.z,
      'player'
    );

    const burstWeaponId = this.weapon.id;
    const { horizDeg, vertDeg } = this.computeShotSpreadDeg();
    const burstSpread = this.weapon.altFireSpreadDeg ?? 1.45;
    const moveH = horizDeg * 0.45;
    const moveV = vertDeg * 0.45;

    for (let i = 0; i < pellets; i++) {
      if (!this.isActionPhase() || this.weapon.id !== burstWeaponId) break;
      // Viên đầu bám sát tâm, 3 viên còn lại gom chặt quanh tâm thay vì toè rộng
      const spreadH = i === 0 ? moveH + 0.35 : moveH + burstSpread;
      const spreadV = i === 0 ? moveV + 0.35 : moveV + burstSpread * 0.78;
      this.castAndResolveBullet(spreadH, spreadV);
    }

    this.recoilPitchRad += THREE.MathUtils.degToRad(1.15);
    if (this.viewMode === 'fps') {
      this.fpsViewmodel.triggerRecoil(1.1);
    } else {
      this.character.triggerRecoil();
    }

    if (this.ammoInMag === 0 && (this.hasInfiniteReserveAmmo() || this.reserveAmmo > 0)) {
      this.reloadWeapon();
    } else {
      this.emitTelemetryNow();
    }
  }

  private isObjectVisibleInHierarchy(obj: THREE.Object3D): boolean {
    let curr: THREE.Object3D | null = obj;
    while (curr) {
      if (!curr.visible) return false;
      curr = curr.parent;
    }
    return true;
  }

  private pickFirstValidBulletHit(hits: THREE.Intersection[]): THREE.Intersection | null {
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      if (!this.isObjectVisibleInHierarchy(h.object)) continue;
      if (h.object.userData.isDecorativeTrim) continue;
      const hitInsideTargets = this.isDescendantOf(h.object, this.targetsGroup);
      if (hitInsideTargets) {
        const zone = h.object.userData.hitboxZone as HitboxZone | undefined;
        if (!zone) continue;
        const bot = h.object.userData.combatBot as CombatBot | undefined;
        if (bot && bot.state !== 'ALIVE') continue;
        const dummy = h.object.userData.dummyTarget as DummyTarget | undefined;
        if (dummy && dummy.state !== 'ALIVE') continue;
        const remote = h.object.userData.remotePlayer as RemotePlayer | undefined;
        if (remote && !remote.alive) continue;
        return h;
      }
      return h;
    }
    return null;
  }

  private syncFpsCameraOrientation(): void {
    if (this.viewMode !== 'fps') return;
    this.cameraYaw = this.targetYaw;
    this.cameraPitch = this.targetPitch;
    const effectiveYaw = this.cameraYaw - this.recoilYawRad;
    const effectivePitch = THREE.MathUtils.clamp(
      this.cameraPitch - this.recoilPitchRad,
      -1.35,
      1.35
    );
    const forwardX = -Math.sin(effectiveYaw);
    const forwardZ = -Math.cos(effectiveYaw);
    const cosP = Math.cos(effectivePitch);
    this.camera.lookAt(
      this.camera.position.x + forwardX * cosP * 20,
      this.camera.position.y + -Math.sin(effectivePitch) * 20,
      this.camera.position.z + forwardZ * cosP * 20
    );
  }

  private castAndResolveBullet(horizDeg: number, vertDeg: number): void {
    this.syncFpsCameraOrientation();
    this.camera.updateMatrixWorld(true);
    this.targetsGroup.updateMatrixWorld(true);
    const camForward = new THREE.Vector3();
    this.camera.getWorldDirection(camForward);

    const maxBulletRange = 260;

    // Xác định gốc bắn & hướng tâm chuẩn xác cho cả FPS và TPS:
    // Ở góc nhìn TPS, camera lùi sau vai ~3.9m nên không được bắn từ camera kẻo kẹt tường sau lưng/bên hông!
    let shotOrigin = this.camera.position.clone();
    let baseAimDir = camForward.clone();

    if (this.viewMode === 'tps') {
      const charEye = new THREE.Vector3(
        this.character.root.position.x,
        this.character.root.position.y + this.currentEyeHeight,
        this.character.root.position.z
      );
      const minDistFromCam = Math.max(0.5, this.camera.position.distanceTo(charEye) - 0.35);
      const camWallHit = raycastClosestWorldBox(
        this.camera.position,
        camForward,
        minDistFromCam,
        maxBulletRange,
        this.worldRaycastWalls,
        true
      );
      this.raycaster.near = minDistFromCam;
      this.raycaster.far = camWallHit ? camWallHit.distance : maxBulletRange;
      this.raycaster.set(this.camera.position, camForward);
      const camHits = this.raycaster.intersectObjects([this.targetsGroup], true);
      const aimHit = this.pickFirstValidBulletHit(camHits);
      const aimPoint = aimHit
        ? aimHit.point
        : camWallHit
        ? camWallHit.point
        : this.camera.position.clone().addScaledVector(camForward, maxBulletRange);
      shotOrigin = charEye;
      baseAimDir = aimPoint.sub(shotOrigin).normalize();
    }

    const aimRight = new THREE.Vector3().crossVectors(baseAimDir, this.camera.up).normalize();
    const aimUp = new THREE.Vector3().crossVectors(aimRight, baseAimDir).normalize();

    const randAngle = Math.random() * Math.PI * 2;
    const randRadius = Math.sqrt(Math.random());
    const offsetHorizRad = THREE.MathUtils.degToRad(horizDeg) * Math.cos(randAngle) * randRadius;
    const offsetVertRad = THREE.MathUtils.degToRad(vertDeg) * Math.sin(randAngle) * randRadius;

    const rayDir = baseAimDir
      .clone()
      .addScaledVector(aimRight, Math.tan(offsetHorizRad))
      .addScaledVector(aimUp, Math.tan(offsetVertRad))
      .normalize();

    // Đạn bay tầm xa (260m): raycast THREE chỉ quét targetsGroup (hitbox người),
    // còn tường tĩnh/sàn quét bằng thuật toán AABB/OBB slab cực nhanh (không duyệt mesh worldGroup)
    this.raycaster.near = 0.06;
    this.raycaster.far = maxBulletRange;
    this.raycaster.set(shotOrigin, rayDir);
    const targetHits = this.raycaster.intersectObjects([this.targetsGroup], true);
    const wallHits = raycastWorldBoxes(
      shotOrigin,
      rayDir,
      0.06,
      maxBulletRange,
      this.worldRaycastWalls,
      true
    );

    type CombinedHit =
      | { kind: 'target'; distance: number; hit: THREE.Intersection }
      | { kind: 'world'; distance: number; hit: WorldRayHit };
    const combinedHits: CombinedHit[] = [];
    for (let i = 0; i < targetHits.length; i++) {
      combinedHits.push({ kind: 'target', distance: targetHits[i].distance, hit: targetHits[i] });
    }
    for (let i = 0; i < wallHits.length; i++) {
      combinedHits.push({ kind: 'world', distance: wallHits[i].distance, hit: wallHits[i] });
    }
    if (combinedHits.length > 1) {
      combinedHits.sort((a, b) => a.distance - b.distance);
    }

    const fallbackEnd = shotOrigin.clone().addScaledVector(rayDir, maxBulletRange);
    let finalEndPoint = fallbackEnd;

    let wallDamageMult = 1.0;
    let totalWallTravelMeters = 0;
    let didWallbang = false;
    const penetratedWallIds = new Set<string>();
    const hitActorIds = new Set<string>();

    for (let i = 0; i < combinedHits.length; i++) {
      const entry = combinedHits[i];
      if (entry.kind === 'world') {
        const wh = entry.hit;
        const wall = wh.wall;
        if (wall && penetratedWallIds.has(wall.id)) {
          continue;
        }

        this.spawnImpactSparks(wh.point, false);
        this.spawnBulletDecal(wh.point, wh.normal);
        finalEndPoint = wh.point.clone();

        if (wall && !wall.isPerimeterWall) {
          const travelMeters = wh.travelMeters;

          // Sượt mép / góc tường rất mỏng (<= 0.55m): đạn lướt thẳng qua góc, không bị kẹt oan!
          if (travelMeters <= 0.55) {
            penetratedWallIds.add(wall.id);
            wallDamageMult *= 0.85;
            continue;
          }

          // Bắn xuyên tường mỏng / thùng gỗ / góc vát tường dày (tổng chiều dày xuyên <= 2.9m)
          const nextTotalTravel = totalWallTravelMeters + travelMeters;
          if (travelMeters <= 2.8 && nextTotalTravel <= 3.1) {
            penetratedWallIds.add(wall.id);
            totalWallTravelMeters = nextTotalTravel;
            didWallbang = true;
            const retention = wall.isWoodLike
              ? travelMeters <= 1.6
                ? 0.72
                : 0.58
              : travelMeters <= 1.4
              ? 0.6
              : travelMeters <= 2.1
              ? 0.48
              : 0.36;
            wallDamageMult *= retention;
            continue;
          }
        }

        // Tường dày đặc (> 2.8m) / tường biên / mặt sàn -> chặn đạn hoàn toàn
        break;
      }

      const h = entry.hit;
      if (!this.isObjectVisibleInHierarchy(h.object)) continue;
      // Bỏ qua các viền trang trí nhô ra ngoài mép (viền tuyết cap, gân thép container, đai thùng phuy)
      if (h.object.userData.isDecorativeTrim) continue;

      const dummy = h.object.userData.dummyTarget as DummyTarget | undefined;
      const bot = h.object.userData.combatBot as CombatBot | undefined;
      const remote = h.object.userData.remotePlayer as RemotePlayer | undefined;
      const zone = h.object.userData.hitboxZone as HitboxZone | undefined;

      if (remote) {
        if (!remote.alive || !zone) continue;
        if (!this.isFfaMode() && remote.team === this.myOnlineTeam) {
          continue;
        }
        if (hitActorIds.has(remote.id)) continue;

        const shotWeapon = this.weapon;
        const personFactor = Math.max(0.25, 1 - hitActorIds.size * PENETRATION_DAMAGE_STEP);
        const totalMult = wallDamageMult * personFactor;
        const dmgResult = calculateValorantDamage(shotWeapon, zone, h.distance);
        const scaledRawDmg = dmgResult.isHeadshot
          ? Math.max(150, Math.round(dmgResult.rawDamage * totalMult))
          : Math.max(1, Math.round(dmgResult.rawDamage * totalMult));

        onlineClient.send({
          type: 'player_hit',
          targetId: remote.id,
          rawDamage: scaledRawDmg,
          zone,
          weaponId: shotWeapon.id,
          weaponName: shotWeapon.name,
          isHeadshot: dmgResult.isHeadshot,
          wallbang: didWallbang,
          hitDirX: rayDir.x,
          hitDirZ: rayDir.z
        });

        this.spawnImpactSparks(h.point, true);

        hitActorIds.add(remote.id);
        finalEndPoint = h.point.clone();
        if (hitActorIds.size >= MAX_PENETRATED_TARGETS) break;
        continue;
      }

      if (dummy) {
        if (dummy.state !== 'ALIVE' || !zone) continue;
        const dummyIdx = this.practiceDummies.indexOf(dummy);
        const dummyId = dummyIdx >= 0 ? `dummy-${dummyIdx + 1}` : 'dummy-0';
        if (hitActorIds.has(dummyId)) continue;

        const shotWeapon = this.weapon;
        const personFactor = Math.max(0.25, 1 - hitActorIds.size * PENETRATION_DAMAGE_STEP);
        const totalMult = wallDamageMult * personFactor;
        const dmgResult = calculateValorantDamage(shotWeapon, zone, h.distance);
        const scaledRawDmg = dmgResult.isHeadshot
          ? Math.max(150, Math.round(dmgResult.rawDamage * totalMult))
          : Math.max(1, Math.round(dmgResult.rawDamage * totalMult));
        const applyRes = dummy.applyDamage(zone, scaledRawDmg, !shotWeapon.ignoreArmor, {
          x: rayDir.x,
          z: rayDir.z
        });

        this.recordActorDamage('player', dummyId, applyRes.hpDamage + applyRes.armorDamage);
        if (applyRes.killed) {
          this.recordActorKill('player', dummyId);
          this.pushKillFeed({
            killerName: 'Bạn',
            killerTeam: 'ally',
            killerIsPlayer: true,
            victimName: `Bot Tập #${dummyIdx + 1}`,
            victimTeam: 'enemy',
            victimIsPlayer: false,
            weaponName: this.weapon.name,
            isHeadshot: dmgResult.isHeadshot,
            wallbang: didWallbang
          });
        }
        this.recordHitFeedback(
          zone,
          didWallbang ? `${dmgResult.rangeLabel} • Xuyên tường` : dmgResult.rangeLabel,
          scaledRawDmg,
          applyRes.hpDamage,
          applyRes.armorDamage,
          h.distance,
          dmgResult.isHeadshot,
          applyRes.killed,
          applyRes.hpRemaining,
          applyRes.maxHp,
          applyRes.armorRemaining,
          applyRes.maxArmor,
          h.point
        );

        hitActorIds.add(dummyId);
        finalEndPoint = h.point.clone();
        if (hitActorIds.size >= MAX_PENETRATED_TARGETS) break;
        continue;
      }

      if (bot) {
        if (bot.state !== 'ALIVE' || !zone) continue;
        if (!this.isFfaMode() && bot.team === 'ally') {
          // Không gây sát thương đồng đội, cho tia đạn đi tiếp
          continue;
        }
        if (hitActorIds.has(bot.id)) continue;

        if (bot.invulnTimer > 0) {
          this.spawnImpactSparks(h.point, false);
          hitActorIds.add(bot.id);
          finalEndPoint = h.point.clone();
          continue;
        }

        const shotWeapon = this.weapon;
        const personFactor = Math.max(0.25, 1 - hitActorIds.size * PENETRATION_DAMAGE_STEP);
        const totalMult = wallDamageMult * personFactor;
        const dmgResult = calculateValorantDamage(shotWeapon, zone, h.distance);
        const scaledRawDmg = dmgResult.isHeadshot
          ? Math.max(150, Math.round(dmgResult.rawDamage * totalMult))
          : Math.max(1, Math.round(dmgResult.rawDamage * totalMult));
        const applyRes = bot.applyDamage(
          scaledRawDmg,
          zone,
          this.character.root.position,
          Boolean(shotWeapon.ignoreArmor)
        );

        this.recordActorDamage('player', bot.id, applyRes.hpDamage + applyRes.armorDamage);
        if (applyRes.killed) {
          this.recordActorKill('player', bot.id);
          this.spawnDroppedWeaponFromBot(bot);
          this.pushKillFeed({
            killerName: 'Bạn',
            killerTeam: 'ally',
            killerIsPlayer: true,
            victimName: bot.name,
            victimTeam: bot.team,
            victimIsPlayer: false,
            weaponName: shotWeapon.name,
            isHeadshot: dmgResult.isHeadshot,
            wallbang: didWallbang
          });
          if (this.isFfaMode()) {
            this.handleGunGameKill('player', bot.id, shotWeapon.id);
          }
        }
        this.recordHitFeedback(
          zone,
          didWallbang ? `${dmgResult.rangeLabel} • Xuyên tường` : dmgResult.rangeLabel,
          scaledRawDmg,
          applyRes.hpDamage,
          applyRes.armorDamage,
          h.distance,
          dmgResult.isHeadshot,
          applyRes.killed,
          applyRes.hpRemaining,
          applyRes.maxHp,
          applyRes.armorRemaining,
          applyRes.maxArmor,
          h.point
        );

        hitActorIds.add(bot.id);
        finalEndPoint = h.point.clone();
        if (this.matchPhase !== 'PLAYING' || hitActorIds.size >= MAX_PENETRATED_TARGETS) break;
        continue;
      }

      // (Các va chạm tường/sàn đã được xử lý ở nhánh entry.kind === 'world' phía trên)
    }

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

    this.spawnTracer(muzzlePos, finalEndPoint, this.weapon.id);
    if (this.onlineConfig) {
      onlineClient.send({
        type: 'player_fire',
        weaponId: this.weapon.id,
        start: [muzzlePos.x, muzzlePos.y, muzzlePos.z],
        end: [finalEndPoint.x, finalEndPoint.y, finalEndPoint.z]
      });
    }
  }

  private resolvePlayerHit(
    hitInfo: THREE.Intersection,
    fixedRawDamage: number | null = null
  ): void {
    const hitInsideTargets = this.isDescendantOf(hitInfo.object, this.targetsGroup);
    const dummy = hitInfo.object.userData.dummyTarget as DummyTarget | undefined;
    const bot = hitInfo.object.userData.combatBot as CombatBot | undefined;
    const remote = hitInfo.object.userData.remotePlayer as RemotePlayer | undefined;
    const zone = hitInfo.object.userData.hitboxZone as HitboxZone | undefined;

    if (remote && zone && remote.alive) {
      if (!this.isFfaMode() && remote.team === this.myOnlineTeam) {
        this.spawnImpactSparks(hitInfo.point, false);
        return;
      }
      const strikeWeapon = this.weapon;
      const dmgResult = calculateValorantDamage(strikeWeapon, zone, hitInfo.distance);
      const finalDamage = fixedRawDamage !== null ? fixedRawDamage : dmgResult.rawDamage;
      const hitDirX = remote.group.position.x - this.character.root.position.x;
      const hitDirZ = remote.group.position.z - this.character.root.position.z;
      onlineClient.send({
        type: 'player_hit',
        targetId: remote.id,
        rawDamage: finalDamage,
        zone,
        weaponId: strikeWeapon.id,
        weaponName: fixedRawDamage !== null ? 'Dao (Đâm mạnh)' : strikeWeapon.name,
        isHeadshot: dmgResult.isHeadshot,
        wallbang: false,
        hitDirX,
        hitDirZ
      });
      this.spawnImpactSparks(hitInfo.point, true);
      return;
    }

    if (dummy && zone && dummy.state === 'ALIVE') {
      const dmgResult = calculateValorantDamage(this.weapon, zone, hitInfo.distance);
      const finalDamage = fixedRawDamage !== null ? fixedRawDamage : dmgResult.rawDamage;
      const hitDir = {
        x: dummy.group.position.x - this.camera.position.x,
        z: dummy.group.position.z - this.camera.position.z
      };
      const applyRes = dummy.applyDamage(zone, finalDamage, !this.weapon.ignoreArmor, hitDir);
      const dummyIdx = this.practiceDummies.indexOf(dummy);
      const dummyId = dummyIdx >= 0 ? `dummy-${dummyIdx + 1}` : 'dummy-0';
      this.recordActorDamage('player', dummyId, applyRes.hpDamage + applyRes.armorDamage);
      if (applyRes.killed) {
        this.recordActorKill('player', dummyId);
        this.pushKillFeed({
          killerName: 'Bạn',
          killerTeam: 'ally',
          killerIsPlayer: true,
          victimName: `Bot Tập #${dummyIdx + 1}`,
          victimTeam: 'enemy',
          victimIsPlayer: false,
          weaponName: fixedRawDamage !== null ? 'Dao (Đâm mạnh)' : this.weapon.name,
          isHeadshot: dmgResult.isHeadshot,
          wallbang: false
        });
      }
      this.recordHitFeedback(
        zone,
        fixedRawDamage !== null ? 'Đâm mạnh' : dmgResult.rangeLabel,
        finalDamage,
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
      if (!this.isFfaMode() && bot.team === 'ally') {
        this.spawnImpactSparks(hitInfo.point, false);
        return;
      }
      if (bot.invulnTimer > 0) {
        this.spawnImpactSparks(hitInfo.point, false);
        return;
      }
      const strikeWeapon = this.weapon;
      const dmgResult = calculateValorantDamage(strikeWeapon, zone, hitInfo.distance);
      const finalDamage = fixedRawDamage !== null ? fixedRawDamage : dmgResult.rawDamage;
      const applyRes = bot.applyDamage(
        finalDamage,
        zone,
        this.character.root.position,
        Boolean(strikeWeapon.ignoreArmor)
      );
      this.recordActorDamage('player', bot.id, applyRes.hpDamage + applyRes.armorDamage);
      if (applyRes.killed) {
        this.recordActorKill('player', bot.id);
        this.spawnDroppedWeaponFromBot(bot);
        this.pushKillFeed({
          killerName: 'Bạn',
          killerTeam: 'ally',
          killerIsPlayer: true,
          victimName: bot.name,
          victimTeam: bot.team,
          victimIsPlayer: false,
          weaponName: fixedRawDamage !== null ? 'Dao (Đâm mạnh)' : strikeWeapon.name,
          isHeadshot: dmgResult.isHeadshot,
          wallbang: false
        });
        if (this.isFfaMode()) {
          this.handleGunGameKill('player', bot.id, strikeWeapon.id);
        }
      }
      this.recordHitFeedback(
        zone,
        fixedRawDamage !== null ? 'Đâm mạnh' : dmgResult.rangeLabel,
        finalDamage,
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
    const displayHpLoss = hpDamage > 0 ? hpDamage : damage;
    if (displayHpLoss > 0) {
      this.spawnDamageNumber(hitPoint, displayHpLoss, isHeadshot);
    }
  }

  private applyDamageToPlayer(
    rawDamage: number,
    attackerId?: string,
    ignoreArmor = false,
    hitDir?: { x: number; z: number },
    isHeadshot = false
  ): void {
    if (!this.playerAlive || this.matchPhase !== 'PLAYING' || this.playerInvulnTimer > 0) return;

    let armorDmg = 0;
    let hpDmg = rawDamage;
    if (!ignoreArmor && this.playerArmor > 0) {
      armorDmg = Math.min(this.playerArmor, Math.round(rawDamage * 0.66));
      this.playerArmor -= armorDmg;
      hpDmg = Math.max(1, rawDamage - armorDmg);
    }

    if (attackerId) {
      this.recordActorDamage(attackerId, 'player', hpDmg + armorDmg);
    }

    this.playerHp = Math.max(0, this.playerHp - hpDmg);
    this.damageFlashTimer = 0.22;
    if (hpDmg > 0) {
      this.damageTakenSeq += 1;
      this.lastDamageTakenHp = hpDmg;
    }

    // Hiệu ứng trúng đạn (tagging + aim punch): chậm di chuyển ~280ms và lệch tâm ~260ms
    this.hitTagTimer = Math.min(0.34, Math.max(this.hitTagTimer, 0.28));
    this.hitAimPunchTimer = Math.min(0.32, Math.max(this.hitAimPunchTimer, 0.26));
    const punchScale = this.playerArmor > 0 ? 0.58 : 1.0;
    this.recoilPitchRad += THREE.MathUtils.degToRad((1.2 + Math.random() * 0.8) * punchScale);
    this.recoilYawRad += THREE.MathUtils.degToRad((Math.random() - 0.5) * 2.0 * punchScale);

    if (this.playerHp <= 0) {
      if (!this.isFfaMode() && !this.onlineConfig) {
        this.dropPlayerWeaponOnDeath();
      }
      this.playerHp = 0;
      this.playerAlive = false;
      this.isFiring = false;
      this.isAiming = false;
      this.isReloading = false;
      this.spawnDetachedCorpse(
        this.playerAppearance,
        this.character.root.position.x,
        this.playerY,
        this.character.root.position.z,
        this.bodyYaw,
        hitDir,
        isHeadshot
      );
      if (this.isFfaMode()) {
        this.playerRespawnTimer = GUN_GAME_RESPAWN_SEC;
      }
      if (attackerId) {
        this.recordActorKill(attackerId, 'player');
      } else {
        this.ensureActorStats('player').deaths += 1;
      }
      this.applyViewModeVisibility();
      this.cycleSpectateTarget(1);
    }
  }

  private spawnBulletDecal(
    point: THREE.Vector3,
    normal: THREE.Vector3,
    object?: THREE.Object3D
  ): void {
    const worldNormal = this.scratchDecalNormal.copy(normal);
    if (object) {
      this.scratchNormalMatrix.getNormalMatrix(object.matrixWorld);
      worldNormal.applyMatrix3(this.scratchNormalMatrix);
    }
    worldNormal.normalize();

    const maxDecals = this.getMaxDecalsForQuality(this.graphicsQuality);
    let pooled = this.decalPool.pop();
    if (!pooled && this.decals.length >= maxDecals) {
      const oldest = this.decals.shift();
      if (oldest) {
        pooled = { mesh: oldest.mesh, mat: oldest.mat };
      }
    }
    if (!pooled) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x0f172a,
        transparent: true,
        opacity: 0.92,
        polygonOffset: true,
        polygonOffsetFactor: -1
      });
      const mesh = new THREE.Mesh(this.decalGeo, mat);
      mesh.matrixAutoUpdate = false;
      this.decalGroup.add(mesh);
      pooled = { mesh, mat };
    }

    pooled.mat.opacity = 0.92;
    pooled.mesh.visible = true;
    pooled.mesh.position.copy(point).addScaledVector(worldNormal, 0.012);
    this.scratchDecalLook.copy(point).add(worldNormal);
    pooled.mesh.lookAt(this.scratchDecalLook);
    pooled.mesh.updateMatrix();

    this.decals.push({ mesh: pooled.mesh, mat: pooled.mat, life: DECAL_LIFETIME_SEC });
  }

  private spawnTracer(
    start: THREE.Vector3,
    end: THREE.Vector3,
    weaponId?: WeaponId,
    isRemote = false
  ): void {
    const distance = start.distanceTo(end);
    if (distance < 0.1) return;

    const isSniper = weaponId === 'operator' || weaponId === 'scout';
    const color = isSniper ? (isRemote ? 0xfef9c3 : 0xffffff) : isRemote ? 0xfbbf24 : 0xfde047;
    const opacity = isSniper ? 0.98 : 0.92;

    let pooled = this.tracerPool.pop();
    if (!pooled && this.tracers.length >= 48) {
      const oldest = this.tracers.shift();
      if (oldest) {
        pooled = { mesh: oldest.mesh, mat: oldest.mat };
      }
    }
    if (!pooled) {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity
      });
      const mesh = new THREE.Mesh(this.tracerGeo, mat);
      this.fxGroup.add(mesh);
      pooled = { mesh, mat };
    } else {
      pooled.mat.color.setHex(color);
      pooled.mat.opacity = opacity;
    }

    const thickness = isRemote ? (isSniper ? 2.4 : 1.75) : isSniper ? 0.55 : 1;
    pooled.mesh.visible = true;
    pooled.mesh.scale.set(thickness, thickness, distance);
    pooled.mesh.position.copy(start).lerp(end, 0.5);
    pooled.mesh.lookAt(end);

    const tracerLife = isRemote ? (isSniper ? 0.2 : 0.13) : isSniper ? 0.04 : 0.07;
    this.tracers.push({ mesh: pooled.mesh, mat: pooled.mat, life: tracerLife, maxLife: tracerLife });
  }

  private spawnImpactSparks(point: THREE.Vector3, hitTarget: boolean): void {
    const baseCount = hitTarget ? 10 : 5;
    const count = hitTarget
      ? baseCount
      : this.graphicsQuality === 'low'
        ? Math.max(2, Math.round(baseCount * 0.4))
        : this.graphicsQuality === 'medium'
          ? Math.max(3, Math.round(baseCount * 0.6))
          : baseCount;
    const color = hitTarget ? 0xf43f5e : 0xfbbf24;

    for (let i = 0; i < count; i++) {
      let pooled = this.sparkPool.pop();
      if (!pooled && this.sparks.length >= 96) {
        const oldest = this.sparks.shift();
        if (oldest) {
          pooled = { mesh: oldest.mesh, mat: oldest.mat };
        }
      }
      if (!pooled) {
        const mat = new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 1
        });
        const mesh = new THREE.Mesh(this.sparkGeo, mat);
        this.fxGroup.add(mesh);
        pooled = { mesh, mat };
      } else {
        pooled.mat.color.setHex(color);
        pooled.mat.opacity = 1;
      }

      pooled.mesh.visible = true;
      pooled.mesh.position.copy(point);

      const angle = Math.random() * Math.PI * 2;
      const speed = 2.0 + Math.random() * 3.5;
      this.sparks.push({
        mesh: pooled.mesh,
        mat: pooled.mat,
        vx: Math.cos(angle) * speed,
        vy: 1.5 + Math.random() * 3.5,
        vz: Math.sin(angle) * speed,
        life: 0.22 + Math.random() * 0.14,
        maxLife: 0.36
      });
    }
  }

  private getDamageNumberTexture(hpLoss: number, isHeadshot: boolean): THREE.CanvasTexture | null {
    const key = `${hpLoss}_${isHeadshot ? 1 : 0}`;
    const cached = this.damageNumberTextureCache.get(key);
    if (cached) return cached;

    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 72;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const text = `-${hpLoss}`;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = `900 ${isHeadshot ? 46 : 38}px system-ui, -apple-system, Segoe UI, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.95)';
    ctx.strokeText(text, canvas.width / 2, canvas.height / 2);

    ctx.fillStyle = isHeadshot ? '#ff2a2a' : '#ef4444';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    if (this.damageNumberTextureCache.size < 160) {
      this.damageNumberTextureCache.set(key, tex);
    }
    return tex;
  }

  private spawnDamageNumber(hitPoint: THREE.Vector3, hpLoss: number, isHeadshot: boolean): void {
    const tex = this.getDamageNumberTexture(hpLoss, isHeadshot);
    if (!tex) return;

    let pooled = this.damagePopupPool.pop();
    if (!pooled && this.damagePopups.length >= 24) {
      const oldest = this.damagePopups.shift();
      if (oldest) {
        pooled = { sprite: oldest.sprite, mat: oldest.mat };
      }
    }
    if (!pooled) {
      const mat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthTest: false,
        depthWrite: false
      });
      const sprite = new THREE.Sprite(mat);
      sprite.renderOrder = 999;
      this.fxGroup.add(sprite);
      pooled = { sprite, mat };
    } else {
      if (pooled.mat.map !== tex) {
        pooled.mat.map = tex;
        pooled.mat.needsUpdate = true;
      }
      pooled.mat.opacity = 1;
    }

    const { sprite, mat } = pooled;
    sprite.visible = true;
    sprite.position.set(
      hitPoint.x + (Math.random() - 0.5) * 0.16,
      hitPoint.y + 0.32,
      hitPoint.z + (Math.random() - 0.5) * 0.16
    );
    const dist = this.camera.position.distanceTo(sprite.position);
    const baseScale = THREE.MathUtils.clamp(dist * 0.065, 0.55, 2.8) * (isHeadshot ? 1.2 : 1.0);
    sprite.scale.set(baseScale * 2.2, baseScale, 1);

    this.damagePopups.push({
      sprite,
      mat,
      tex,
      vx: (Math.random() - 0.5) * 1.1,
      vy: 2.1,
      vz: (Math.random() - 0.5) * 1.1,
      life: 0.85,
      maxLife: 0.85,
      baseScale
    });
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
    if (this.viewMode === 'fps') {
      this.cameraYaw = this.targetYaw;
      this.cameraPitch = this.targetPitch;
    }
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
    if (this.isUiBlocked() || !this.playerAlive || !this.isMovementPhase()) {
      return { strafe: 0, forward: 0 };
    }
    let keyStrafe = 0;
    let keyForward = 0;

    if (this.keysPressed.has('KeyW') || this.keysPressed.has('ArrowUp')) keyForward += 1;
    if (this.keysPressed.has('KeyS') || this.keysPressed.has('ArrowDown')) keyForward -= 1;
    if (this.keysPressed.has('KeyD') || this.keysPressed.has('ArrowRight')) keyStrafe += 1;
    if (this.keysPressed.has('KeyA') || this.keysPressed.has('ArrowLeft')) keyStrafe -= 1;

    return {
      strafe: THREE.MathUtils.clamp(keyStrafe, -1, 1),
      forward: THREE.MathUtils.clamp(keyForward, -1, 1)
    };
  }

  private updateCameraTransform(dt: number, moveFactor: number): void {
    // Nếu người chơi đã chết -> camera chuyển sang góc quay theo dõi bot còn sống!
    if (!this.playerAlive && (this.isTeamMode() || this.isFfaMode())) {
      let targetBot = this.combatBots.find(
        (b) =>
          b.id === this.spectateBotId &&
          b.state === 'ALIVE' &&
          (this.isFfaMode() || b.team === 'ally')
      );
      if (!targetBot) {
        this.cycleSpectateTarget(1);
        targetBot = this.combatBots.find(
          (b) =>
            b.id === this.spectateBotId &&
            b.state === 'ALIVE' &&
            (this.isFfaMode() || b.team === 'ally')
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

    const yawBlend = this.viewMode === 'fps' ? 1 : Math.min(24 * dt, 1);
    const bodyBlend = this.viewMode === 'fps' ? 1 : Math.min(18 * dt, 1);

    this.cameraYaw += (this.targetYaw - this.cameraYaw) * yawBlend;
    this.cameraPitch += (this.targetPitch - this.cameraPitch) * yawBlend;

    const targetEyeHeight = this.isCrouchingActive ? CROUCH_EYE_HEIGHT : STAND_EYE_HEIGHT;
    this.currentEyeHeight += (targetEyeHeight - this.currentEyeHeight) * Math.min(14 * dt, 1);

    const baseViewFov = this.viewMode === 'fps' ? this.baseFpsFov : 56;
    const zoomMult =
      this.weapon.zoomMultiplier ?? (this.weapon.hasSniperScope ? 1.8 : 1.25);
    const targetFov = this.isAiming ? baseViewFov / zoomMult : baseViewFov;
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
    // Chờ 8s sau khi kết thúc round: vẫn cho phép chạy, bắn, nhặt súng trước khi reset round mới
    this.roundTransitionTimer = 8.0;
    this.roundWinner = winner;
    this.roundEndReason = reason;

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
    if (px < -10) return 'left';
    if (px > 10) return 'right';
    return 'mid';
  }

  /**
   * Phân bổ chiến thuật chuẩn 10 người/đội (3 Trái – 4 Giữa – 3 Phải):
   * - 4 người có súng bắn xa ngon nhất (OP > Vandal > Phantom > R8 > Odin) giữ Mid đọ súng & núp.
   * - Súng yếu hơn (Classic / Glock / Spectre) hoặc khi Mid đã đủ 4 người sẽ tự tách chạy đều ra 2 cánh,
   *   mỗi bot nhận 1 vai trò & vị trí tách biệt (ambush / lurker / patrol / mid_duelist).
   */
  private assignLanesByWeaponPriority(includePlayerLane: boolean): void {
    if (!this.laneWaypoints || this.combatBots.length === 0) return;

    const assignTeam = (team: 'ally' | 'enemy') => {
      const aliveBots = this.combatBots.filter(
        (b) => b.team === team && b.state === 'ALIVE'
      );
      if (aliveBots.length === 0) return;

      const playerLane: LaneId | null =
        includePlayerLane && team === 'ally' && this.playerAlive && this.isTeamMode()
          ? this.getPlayerCurrentLane()
          : null;

      let midQuota = Math.min(4, aliveBots.length);
      if (playerLane === 'mid') {
        midQuota = Math.max(0, midQuota - 1);
      }

      // Xếp hạng bot theo độ mạnh súng tầm xa (+ jitter nhỏ để khi súng ngang nhau không lặp mãi 1 bot)
      const ranked = aliveBots
        .map((bot) => ({
          bot,
          score: this.getLongRangeWeaponScore(bot.weaponId) + Math.random() * 4.5
        }))
        .sort((a, b) => b.score - a.score);

      const midBots = ranked.slice(0, midQuota).map((r) => r.bot);
      const flankBots = ranked.slice(midQuota).map((r) => r.bot);

      // 4 bot Mid nhận chỉ số slot riêng 0..3 để tách 4 góc đọ súng & núp khác nhau
      midBots.forEach((bot, idx) => {
        bot.assignTacticalAssignment('mid', idx, false);
      });

      // Số còn lại chia đều sang 2 cánh Trái & Phải (ưu tiên theo vị trí X hiện tại cho đỡ cắt chéo)
      const totalFlankWithPlayer = flankBots.length + (playerLane && playerLane !== 'mid' ? 1 : 0);
      let leftTarget = Math.ceil(totalFlankWithPlayer / 2);
      if (playerLane === 'left') leftTarget = Math.max(0, leftTarget - 1);
      leftTarget = Math.min(flankBots.length, leftTarget);

      flankBots.sort((a, b) => a.group.position.x - b.group.position.x);
      const leftBots = flankBots.slice(0, leftTarget);
      const rightBots = flankBots.slice(leftTarget);

      leftBots.forEach((bot, idx) => {
        bot.assignTacticalAssignment('left', idx, false);
      });
      rightBots.forEach((bot, idx) => {
        bot.assignTacticalAssignment('right', idx, false);
      });
    };

    assignTeam('ally');
    assignTeam('enemy');
  }

  private rebalanceBotLanes(): void {
    this.assignLanesByWeaponPriority(true);
  }

  private startNextMatchRound(): void {
    const survivedLastRound = this.playerAlive;

    // Reset tiền có thể hoàn của round mới (trang bị giữ lại từ round trước không hoàn tiền được)
    this.paidThisRoundPrimary = 0;
    this.paidThisRoundSidearm = 0;
    this.paidThisRoundArmor = 0;

    this.playerAlive = true;
    this.recreatePlayerCharacterModel();
    this.playerHp = this.playerMaxHp;
    this.hitTagTimer = 0;
    this.hitAimPunchTimer = 0;
    this.playerY = 0;
    this.verticalVel = 0;
    this.isGrounded = true;
    this.launchVelX = 0;
    this.launchVelZ = 0;
    this.jumpPadCooldown = 0;
    this.isReloading = false;
    this.boltCycleTimer = 0;
    this.spinUpTimer = 0;
    this.isAiming = false;
    this.isFiring = false;
    this.sprayShotIndex = 0;
    this.recoilPitchRad = 0;
    this.recoilYawRad = 0;
    this.spectateBotId = null;

    if (this.mode === 'awp') {
      this.applyAwpOnlyLoadoutToPlayer();
    } else if (!survivedLastRound) {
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
      this.previousSlot = null;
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
    this.targetYaw = pSpawn.rotY;
    this.cameraYaw = pSpawn.rotY;
    this.bodyYaw = pSpawn.rotY;
    this.targetPitch = 0;
    this.cameraPitch = 0;

    // Reset toàn bộ 19 bot và phân bổ lại 3 đường
    // Chỉ giới hạn tối đa 2 BOT súng nhắm mỗi phe (không tính vũ khí của người chơi)
    const isMatchPoint =
      this.allyScore >= WINS_TO_WIN_MATCH - 1 || this.enemyScore >= WINS_TO_WIN_MATCH - 1;
    let allyIdx = 1;
    let enemyIdx = 0;
    let allyBotSnipers = 0;
    let enemyBotSnipers = 0;
    // Đếm trước số bot sống sót từ round trước đã cầm sẵn súng nhắm
    for (const bot of this.combatBots) {
      if (bot.state === 'ALIVE' && (bot.weaponId === 'operator' || bot.weaponId === 'scout')) {
        if (bot.team === 'ally') allyBotSnipers++;
        else enemyBotSnipers++;
      }
    }
    for (const bot of this.combatBots) {
      const alreadySniper =
        bot.state === 'ALIVE' && (bot.weaponId === 'operator' || bot.weaponId === 'scout');
      if (bot.team === 'ally') {
        const sp = this.allySpawns[allyIdx] ?? { x: 0, z: 36, rotY: 0 };
        const lane = this.getInitialLaneForSpawnIndex('ally', allyIdx);
        const allowSniper = !alreadySniper && allyBotSnipers < MAX_BOT_SNIPERS_PER_TEAM;
        bot.resetForRound(sp.x, sp.z, Math.PI, lane, {
          allowSniper,
          roundNumber: this.roundNumber,
          isMatchPoint
        });
        if (!alreadySniper && (bot.weaponId === 'operator' || bot.weaponId === 'scout')) {
          allyBotSnipers++;
        }
        allyIdx++;
      } else {
        const sp = this.enemySpawns[enemyIdx] ?? { x: 0, z: -36, rotY: 0 };
        const lane = this.getInitialLaneForSpawnIndex('enemy', enemyIdx);
        const allowSniper = !alreadySniper && enemyBotSnipers < MAX_BOT_SNIPERS_PER_TEAM;
        bot.resetForRound(sp.x, sp.z, 0, lane, {
          allowSniper,
          roundNumber: this.roundNumber,
          isMatchPoint
        });
        if (!alreadySniper && (bot.weaponId === 'operator' || bot.weaponId === 'scout')) {
          enemyBotSnipers++;
        }
        enemyIdx++;
      }
    }

    // Sau khi toàn bộ bot mua xong súng cho round mới -> ưu tiên 4 bot súng xa ngon nhất vào Mid, còn lại chia 2 cánh
    this.assignLanesByWeaponPriority(false);

    this.roundDamageHistory.clear();
    this.clearDroppedWeapons();
    this.clearAllBulletEffects();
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
    if (this.isReloading) effectiveSpeed *= RELOAD_SPEED_MULTIPLIER;

    const counts =
      this.isTeamMode()
        ? this.getTeamCounts()
        : this.isFfaMode()
        ? {
            allyAlive: this.playerAlive ? 1 : 0,
            enemyAlive: this.combatBots.filter((b) => b.state === 'ALIVE').length
          }
        : {
            allyAlive: 1,
            enemyAlive: this.practiceDummies.filter((d) => d.state === 'ALIVE').length
          };

    const gunGameRankings = this.buildGunGameRankings();
    const pGunProg = this.gunGameProgress.get('player');
    const gunGameLevel = this.gunGameGlobalLevel;
    const gunGameKillsAtLevel = pGunProg?.killsAtLevel ?? 0;
    const gunGamePlayerPoints = pGunProg?.points ?? 0;
    const gunGameMaxLevel = GUN_GAME_LADDER.length;
    const gunGameNextWeaponName =
      this.mode === 'gungame' && gunGameLevel < gunGameMaxLevel
        ? (WEAPON_CONFIGS[GUN_GAME_LADDER[gunGameLevel]]?.name ?? null)
        : null;

    const specBot =
      !this.playerAlive && this.spectateBotId
        ? this.combatBots.find((b) => b.id === this.spectateBotId) ?? null
        : null;

    const pStats = this.ensureActorStats('player');
    this.onTelemetry({
      mode: this.mode,
      mapId: this.mapId,
      mapName: this.mapName,
      yawDeg: headingDeg,
      pitchDeg: Math.round(THREE.MathUtils.radToDeg(this.cameraPitch)),
      hitsCount: this.hitsCount,
      killsCount: this.killsCount,
      deathsCount: pStats.deaths,
      assistsCount: pStats.assists,
      playerScore: pStats.score,
      shotsFired: this.shotsFired,
      weaponId: this.weapon.id,
      weaponName: this.weapon.name,
      weaponWeightKg: this.weapon.weightKg,
      currentMoveSpeedMs: Number(effectiveSpeed.toFixed(1)),
      activeSlot: this.activeSlot,
      meleeWeapon: this.meleeWeapon,
      sidearmWeapon: this.sidearmWeapon,
      primaryWeapon: this.primaryWeapon,
      grenadeItem: this.grenadeItem,
      flashItem: this.flashItem,
      c4Item: this.c4Item,
      canDropActiveWeapon:
        this.mode !== 'gungame' &&
        this.mode !== 'awp' &&
        this.playerAlive &&
        ((this.activeSlot === 'primary' && this.primaryWeapon !== null) ||
          (this.activeSlot === 'sidearm' && this.sidearmWeapon !== null)),
      nearbyPickup: this.nearbyPickup,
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
      isInfiniteAmmo: this.hasInfiniteReserveAmmo(),
      isMelee: Boolean(this.weapon.isMelee),
      canAim: this.weapon.canAim,
      hideHipCrosshair: Boolean(this.weapon.hideHipCrosshair),
      hasSniperScope: Boolean(this.weapon.hasSniperScope),
      hasSniperCrosshair: Boolean(this.weapon.hasSniperCrosshair),
      zoomMultiplier:
        this.weapon.zoomMultiplier ?? (this.weapon.hasSniperScope ? 1.8 : 1.25),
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
      lastDamageTakenId: this.damageTakenSeq,
      lastDamageTakenHp: this.lastDamageTakenHp,
      viewMode: this.viewMode,
      matchPhase: this.matchPhase,
      roundNumber: this.roundNumber,
      maxRounds: WINS_TO_WIN_MATCH,
      buyTimeLeftSec: Math.max(0, Math.ceil(this.buyTimeLeftSec)),
      roundTimeLeftSec: Math.max(0, Math.ceil(this.roundTimeLeftSec)),
      roundEndTimeLeftSec:
        this.matchPhase === 'ROUND_END' ? Math.max(0, Math.ceil(this.roundTransitionTimer)) : 0,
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
      roundRewardCreds: this.roundRewardCreds,
      scoreboard: this.buildScoreboard(),
      hoveredAlly: this.hoveredAlly,
      killFeed: [...this.killFeed],
      gunGameLevel,
      gunGameMaxLevel,
      gunGameKillsAtLevel,
      gunGameKillsPerLevel: GUN_GAME_KILLS_PER_LEVEL,
      gunGamePlayerPoints,
      gunGameNextWeaponName,
      gunGameRankings,
      gunGameTop3: gunGameRankings.slice(0, 3),
      gunGameWinnerName: this.gunGameWinnerName,
      gunGameEndReason: this.gunGameEndReason,
      gunGameBannerText: this.gunGameBannerTimer > 0 ? this.gunGameBannerText : '',
      playerRespawnSec: Math.max(0, Math.ceil(this.playerRespawnTimer)),
      playerInvulnSec: Number(Math.max(0, this.playerInvulnTimer).toFixed(1))
    });
  }

  private stepSimulation(dt: number): void {
    if (this.damageFlashTimer > 0) {
      this.damageFlashTimer = Math.max(0, this.damageFlashTimer - dt);
    }
    if (this.hitTagTimer > 0) {
      this.hitTagTimer = Math.max(0, this.hitTagTimer - dt);
    }
    if (this.hitAimPunchTimer > 0) {
      this.hitAimPunchTimer = Math.max(0, this.hitAimPunchTimer - dt);
    }

    const shiftHeld =
      !this.isUiBlocked() &&
      (this.keysPressed.has('ShiftLeft') || this.keysPressed.has('ShiftRight'));
    const ctrlOrCHeld =
      !this.isUiBlocked() &&
      (this.keysPressed.has('ControlLeft') ||
        this.keysPressed.has('ControlRight') ||
        this.keysPressed.has('KeyC'));

    this.isWalkingActive = shiftHeld;
    this.isCrouchingActive = ctrlOrCHeld;

    const { strafe, forward } = this.resolveMovementInput();
    const rawMag = Math.hypot(strafe, forward);
    const moveFactor = Math.min(1, rawMag);
    this.currentMoveFactor = moveFactor;

    if (this.playerAlive) {
      const activeColliders =
        this.matchPhase === 'BUY_PHASE'
          ? [...this.boxColliders, ...this.barrierColliders]
          : this.boxColliders;

      const isMoving = moveFactor > 0.08;
      this.makingFootstepNoise =
        this.isGrounded && isMoving && !this.isWalkingActive && !this.isCrouchingActive;

      if (this.makingFootstepNoise) {
        this.footstepTimer -= dt;
        if (this.footstepTimer <= 0) {
          this.sound.playFootstep(this.weapon.weightKg);
          this.footstepTimer = 0.29 / Math.max(0.65, this.weapon.moveSpeedMultiplier);
        }
      } else {
        this.footstepTimer = 0.08;
      }

      const r = 0.52;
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
        if (this.isReloading) {
          stanceSpeed *= RELOAD_SPEED_MULTIPLIER;
        }
        if (this.hitTagTimer > 0) {
          stanceSpeed *= 0.42;
        }

        const speedForward = normF >= 0 ? stanceSpeed : stanceSpeed * BACKPEDAL_MULTIPLIER;
        const speedStrafe = stanceSpeed * STRAFE_MULTIPLIER;

        const vx = fwdX * normF * speedForward + rightX * normS * speedStrafe;
        const vz = fwdZ * normF * speedForward + rightZ * normS * speedStrafe;

        const hasLaunchVel = !this.isGrounded && (this.launchVelX !== 0 || this.launchVelZ !== 0);
        const moveVx = hasLaunchVel ? this.launchVelX + vx * 0.25 : vx;
        const moveVz = hasLaunchVel ? this.launchVelZ + vz * 0.25 : vz;

        let nextX = THREE.MathUtils.clamp(
          this.character.root.position.x + moveVx * dt,
          this.worldBounds.minX,
          this.worldBounds.maxX
        );
        let nextZ = THREE.MathUtils.clamp(
          this.character.root.position.z + moveVz * dt,
          this.worldBounds.minZ,
          this.worldBounds.maxZ
        );

        for (const box of activeColliders) {
          if (this.playerY >= box.maxY - STEP_UP_HEIGHT) continue;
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

      // Hỗ trợ leo bậc thang/dốc và nhảy lên thùng hàng/địa hình cao
      let supportY = 0;
      const px = this.character.root.position.x;
      const pz = this.character.root.position.z;
      const footR = r * 0.85;
      for (const box of activeColliders) {
        if (
          px + footR > box.minX &&
          px - footR < box.maxX &&
          pz + footR > box.minZ &&
          pz - footR < box.maxZ &&
          box.maxY <= this.playerY + STEP_UP_HEIGHT &&
          box.maxY > supportY
        ) {
          supportY = box.maxY;
        }
      }

      if (this.isGrounded) {
        if (supportY > this.playerY) {
          this.playerY = supportY;
        } else if (supportY < this.playerY - 0.05) {
          this.isGrounded = false;
          this.verticalVel = 0;
        } else {
          this.playerY = supportY;
        }
      } else {
        this.playerY += this.verticalVel * dt;
        this.verticalVel -= GRAVITY * dt;
        if (this.playerY <= supportY && this.verticalVel <= 0) {
          this.playerY = supportY;
          this.verticalVel = 0;
          this.isGrounded = true;
          this.launchVelX = 0;
          this.launchVelZ = 0;
          if (!this.isWalkingActive && !this.isCrouchingActive) {
            this.sound.playFootstep(this.weapon.weightKg);
          }
        }
      }

      this.jumpPadCooldown = Math.max(0, this.jumpPadCooldown - dt);
      if (
        this.jumpPads.length > 0 &&
        this.isActionPhase() &&
        this.jumpPadCooldown <= 0 &&
        this.playerY <= 0.6
      ) {
        const curX = this.character.root.position.x;
        const curZ = this.character.root.position.z;
        for (const pad of this.jumpPads) {
          if (Math.hypot(curX - pad.x, curZ - pad.z) <= pad.radius) {
            const vy = Math.sqrt(2 * GRAVITY * pad.peakHeight);
            const flightTime = (2 * vy) / GRAVITY;
            this.verticalVel = vy;
            this.isGrounded = false;
            this.launchVelX = (pad.targetX - curX) / flightTime;
            this.launchVelZ = (pad.targetZ - curZ) / flightTime;
            this.jumpPadCooldown = 0.45;
            this.sound.playJumpPad();
            break;
          }
        }
      }

      this.character.root.position.y = this.playerY;
      this.shadowDisc.position.y = this.playerY + 0.015;
    } else {
      this.makingFootstepNoise = false;
    }

    this.updateCameraTransform(dt, moveFactor);

    // Rút súng (0.4s kéo cò), nạp đạn, kéo búa, quay nòng & bắn
    if (this.playerAlive && this.isMovementPhase()) {
      if (this.equipTimer > 0) {
        this.equipTimer = Math.max(0, this.equipTimer - dt);
      }
      if (this.isReloading) {
        this.reloadTimer -= dt;
        const reloadProgress = 1 - Math.max(0, this.reloadTimer) / this.weapon.reloadSeconds;
        if (this.weapon.id === 'eagle') {
          if (this.reloadSoundStage < 1 && reloadProgress >= 0.06) {
            this.reloadSoundStage = 1;
            this.sound.playRevolverReloadStage(1);
          }
          if (this.reloadSoundStage < 2 && reloadProgress >= 0.19) {
            this.reloadSoundStage = 2;
            this.sound.playRevolverReloadStage(2);
          }
          if (this.reloadSoundStage < 3 && reloadProgress >= 0.49) {
            this.reloadSoundStage = 3;
            this.sound.playRevolverReloadStage(3);
          }
          if (this.reloadSoundStage < 4 && reloadProgress >= 0.69) {
            this.reloadSoundStage = 4;
            this.sound.playRevolverReloadStage(4);
          }
          if (this.reloadSoundStage < 5 && reloadProgress >= 0.80) {
            this.reloadSoundStage = 5;
            this.sound.playRevolverReloadStage(5);
          }
        } else if (
          this.weapon.id === 'phantom' ||
          this.weapon.id === 'vandal' ||
          this.weapon.id === 'odin' ||
          this.weapon.id === 'classic' ||
          this.weapon.id === 'glock'
        ) {
          const isM4 = this.weapon.id === 'phantom';
          const isOdin = this.weapon.id === 'odin';
          const tMagOut = isM4 ? 0.12 : 0.13;
          const tMagIn = isM4 ? 0.50 : isOdin ? 0.52 : 0.54;
          const tBoltPull = isM4 ? 0.70 : isOdin ? 0.74 : 0.72;
          const tBoltRelease = isM4 ? 0.83 : isOdin ? 0.85 : 0.84;

          if (this.reloadSoundStage < 1 && reloadProgress >= tMagOut) {
            this.reloadSoundStage = 1;
            this.sound.playReloadMagOut(this.weapon.id);
          }
          if (this.reloadSoundStage < 2 && reloadProgress >= tMagIn) {
            this.reloadSoundStage = 2;
            this.sound.playReloadMagIn(this.weapon.id);
          }
          if (this.reloadSoundStage < 3 && reloadProgress >= tBoltPull) {
            this.reloadSoundStage = 3;
            this.sound.playReloadBoltPull(this.weapon.id);
          }
          if (this.reloadSoundStage < 4 && reloadProgress >= tBoltRelease) {
            this.reloadSoundStage = 4;
            this.sound.playReloadBoltRelease(this.weapon.id);
          }
        } else if (reloadProgress >= 0.68 && !this.reloadBoltSoundPlayed) {
          this.reloadBoltSoundPlayed = true;
          this.sound.playReloadComplete();
        }
        if (this.reloadTimer <= 0) {
          this.isReloading = false;
          this.reloadSoundStage = 0;
          if (this.hasInfiniteReserveAmmo()) {
            this.ammoInMag = this.weapon.magazineSize;
            this.reserveAmmo = 999;
          } else {
            const needed = this.weapon.magazineSize - this.ammoInMag;
            const toLoad = Math.min(needed, this.reserveAmmo);
            this.ammoInMag += toLoad;
            this.reserveAmmo -= toLoad;
          }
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
        this.equipTimer <= 0 &&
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
        d.mesh.visible = false;
        this.decalPool.push({ mesh: d.mesh, mat: d.mat });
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
        tr.mesh.visible = false;
        this.tracerPool.push({ mesh: tr.mesh, mat: tr.mat });
        this.tracers.splice(i, 1);
      } else {
        tr.mat.opacity = tr.life / tr.maxLife;
      }
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.life -= dt;
      if (sp.life <= 0) {
        sp.mesh.visible = false;
        this.sparkPool.push({ mesh: sp.mesh, mat: sp.mat });
        this.sparks.splice(i, 1);
      } else {
        sp.vy -= 14 * dt;
        sp.mesh.position.x += sp.vx * dt;
        sp.mesh.position.y = Math.max(0.04, sp.mesh.position.y + sp.vy * dt);
        sp.mesh.position.z += sp.vz * dt;
        sp.mat.opacity = sp.life / sp.maxLife;
      }
    }

    for (let i = this.damagePopups.length - 1; i >= 0; i--) {
      const dp = this.damagePopups[i];
      dp.life -= dt;
      if (dp.life <= 0) {
        dp.sprite.visible = false;
        this.damagePopupPool.push({ sprite: dp.sprite, mat: dp.mat });
        this.damagePopups.splice(i, 1);
      } else {
        dp.vy = Math.max(0.55, dp.vy - 2.6 * dt);
        dp.sprite.position.x += dp.vx * dt;
        dp.sprite.position.y += dp.vy * dt;
        dp.sprite.position.z += dp.vz * dt;
        const elapsed = dp.maxLife - dp.life;
        const popScale = elapsed < 0.1 ? 0.8 + (elapsed / 0.1) * 0.35 : 1.15 - Math.min(0.15, (elapsed - 0.1) * 0.4);
        const dist = this.camera.position.distanceTo(dp.sprite.position);
        const worldScale = THREE.MathUtils.clamp(dist * 0.065, 0.55, 2.8);
        const s = Math.max(dp.baseScale, worldScale) * popScale;
        dp.sprite.scale.set(s * 2.2, s, 1);
        dp.mat.opacity = dp.life < 0.32 ? dp.life / 0.32 : 1;
      }
    }

    for (let i = this.slashArcs.length - 1; i >= 0; i--) {
      const arc = this.slashArcs[i];
      arc.life -= dt;
      if (arc.life <= 0) {
        arc.mesh.visible = false;
        this.slashArcPool.push({ mesh: arc.mesh, mat: arc.mat });
        this.slashArcs.splice(i, 1);
      } else {
        const t = 1 - arc.life / arc.maxLife;
        const scale = arc.startScale + (arc.endScale - arc.startScale) * t;
        arc.mesh.scale.setScalar(scale);
        arc.mat.opacity = 0.92 * (1 - t);
      }
    }

    // Cập nhật vũ khí rơi dưới đất, xác chết & dọn dòng kill feed cũ
    this.updateDroppedWeapons(dt);
    this.updateCorpses(dt);
    this.pruneKillFeed();

    // Cấp ngân sách A* pathfinding mỗi frame (tối đa 2 bot tính lại đường/frame) để tránh khựng hình
    resetBotFramePathBudget(2);

    // Cập nhật bots tập luyện, chế độ FFA 1 vs 4 (Tăng Tiến / Đấu AWP) hoặc 19 bots Sinh Tử 10v10
    if (this.mode === 'practice') {
      for (const dummy of this.practiceDummies) {
        dummy.update(dt);
      }
    } else if (this.isFfaMode()) {
      this.stepGunGameSimulation(dt);
    } else {
      this.stepMatchSimulation(dt);
    }

    // Quét hover viền sáng & thông tin đồng đội SAU khi bot/dummy đã cập nhật vị trí của frame hiện tại
    this.updateHoveredAlly(dt);

    // Cập nhật LOD cho bot & người chơi online mỗi 0.2s (ẩn mắt/súng khi ở xa camera)
    this.lodUpdateCooldown -= dt;
    if (this.lodUpdateCooldown <= 0) {
      this.lodUpdateCooldown = 0.2;
      const camPos = this.camera.position;
      for (let i = 0; i < this.combatBots.length; i++) {
        const bot = this.combatBots[i];
        if (bot.state === 'ALIVE') {
          bot.updateLod(camPos.distanceToSquared(bot.group.position));
        }
      }
      this.remotePlayers.forEach((rp) => {
        if (rp.alive) {
          rp.updateLod(camPos.distanceToSquared(rp.group.position));
        }
      });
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
      this.isActionPhase();

    if (this.playerAlive) {
      const equipProgress =
        this.equipTimer > 0 ? 1 - this.equipTimer / EQUIP_DRAW_SECONDS : 1;
      if (this.viewMode === 'fps') {
        this.fpsViewmodel.update(
          dt,
          moveFactor,
          this.isAiming,
          this.isCrouchingActive,
          reloadProgress,
          !this.isGrounded,
          boltCycleProgress,
          isOdinBracing,
          equipProgress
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
          isWalking: this.isWalkingActive,
          isAiming: this.isAiming,
          reloadProgress
        });
      }
    }

    if (this.onlineConfig) {
      const listenerPos = this.camera.position;
      const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
      for (const rp of this.remotePlayers.values()) {
        rp.update(dt);
        if (rp.steppedThisTick) {
          const weightKg = WEAPON_CONFIGS[rp.weaponId]?.weightKg ?? 3.5;
          this.sound.playSpatialFootstep(
            weightKg,
            rp.group.position.x,
            rp.group.position.y,
            rp.group.position.z,
            listenerPos.x,
            listenerPos.y,
            listenerPos.z,
            camRight.x,
            camRight.z
          );
        }
      }
      this.onlineSyncTimer -= dt;
      if (this.onlineSyncTimer <= 0) {
        this.onlineSyncTimer = 0.04;
        onlineClient.send({
          type: 'player_state',
          state: {
            x: this.character.root.position.x,
            y: this.character.root.position.y,
            z: this.character.root.position.z,
            yaw: this.bodyYaw,
            pitch: this.cameraPitch - this.recoilPitchRad,
            isCrouching: this.isCrouchingActive,
            weaponId: this.weapon.id,
            hp: this.playerHp,
            armor: this.playerArmor,
            alive: this.playerAlive,
            team: this.myOnlineTeam
          }
        });
      }
      if (this.onlineConfig.room.phase === 'ROUND_END' && this.onlineConfig.room.roundEndsAt) {
        const secLeft = Math.max(
          0,
          Math.ceil((this.onlineConfig.room.roundEndsAt - Date.now()) / 1000)
        );
        this.gunGameEndReason = `Hạng 1: ${this.onlineConfig.room.winnerName || 'Người chơi'} • Ván mới bắt đầu sau ${secLeft}s`;
      }
    }

    this.telemetryCooldown -= dt;
    if (this.onTelemetry && this.telemetryCooldown <= 0) {
      this.telemetryCooldown = 0.1;
      this.emitTelemetryNow();
    }
  }

  private stepGunGameSimulation(dt: number): void {
    const navGrid = this.navGrid;
    if (!navGrid || this.matchPhase !== 'PLAYING') return;

    // Tăng Tiến không giới hạn thời gian; Đấu AWP đếm ngược 1p30 (90s)
    if (this.mode === 'awp') {
      this.roundTimeLeftSec = Math.max(0, this.roundTimeLeftSec - dt);
    }

    if (this.gunGameBannerTimer > 0) {
      this.gunGameBannerTimer = Math.max(0, this.gunGameBannerTimer - dt);
    }

    if (this.playerInvulnTimer > 0) {
      this.playerInvulnTimer = Math.max(0, this.playerInvulnTimer - dt);
    }
    if (!this.playerAlive) {
      this.playerRespawnTimer = Math.max(0, this.playerRespawnTimer - dt);
      if (!this.onlineConfig && this.playerRespawnTimer <= 0) {
        this.respawnPlayerForGunGame();
      }
    }

    const actors: CombatActorView[] = [
      {
        id: 'player',
        team: 'ally',
        position: this.character.root.position,
        eyeHeight:
          this.playerY + (this.isCrouchingActive ? CROUCH_EYE_HEIGHT : STAND_EYE_HEIGHT),
        alive: this.playerAlive,
        makingFootstepNoise: this.makingFootstepNoise
      }
    ];
    for (const bot of this.combatBots) {
      actors.push({
        id: bot.id,
        team: bot.team,
        position: bot.group.position,
        eyeHeight: bot.getEyeHeight(),
        alive: bot.state === 'ALIVE',
        makingFootstepNoise: bot.isMakingFootstepNoise
      });
    }

    const botById = new Map<string, CombatBot>();
    for (const bot of this.combatBots) botById.set(bot.id, bot);

    const camForward = new THREE.Vector3();
    this.camera.getWorldDirection(camForward);
    const camRight = new THREE.Vector3().crossVectors(camForward, this.camera.up).normalize();
    const listenerPos = this.camera.position;

    const lanes: LaneId[] = ['left', 'mid', 'right'];

    for (const bot of this.combatBots) {
      const shot = bot.update(
        dt,
        actors,
        this.boxColliders,
        this.worldBounds,
        navGrid
      );

      if (bot.state === 'DEAD' && bot.readyToRespawn) {
        const sp = this.pickSafeRandomSpawn(bot.id);
        const weaponId: WeaponId =
          this.mode === 'awp'
            ? 'operator'
            : this.getGunGameWeaponForLevel(this.gunGameGlobalLevel);
        const lane = lanes[Math.floor(Math.random() * lanes.length)];
        bot.respawnForGunGame(sp.x, sp.z, sp.rotY, weaponId, lane);
        continue;
      }

      if (bot.steppedThisTick) {
        const wCfg = WEAPON_CONFIGS[bot.weaponId];
        this.sound.playSpatialFootstep(
          wCfg?.weightKg ?? 1.0,
          bot.group.position.x,
          0.1,
          bot.group.position.z,
          listenerPos.x,
          listenerPos.y,
          listenerPos.z,
          camRight.x,
          camRight.z
        );
      }

      if (!shot) continue;

      if (shot.weaponId === 'knife') {
        const slashDir = shot.end.clone().sub(shot.start);
        if (slashDir.lengthSq() > 1e-6) {
          this.spawnMeleeSlashArc(shot.start, slashDir.normalize(), false, Math.random() > 0.5 ? 0 : 1);
        }
      } else {
        this.spawnTracer(shot.start, shot.end, shot.weaponId, true);
      }
      this.broadcastGunshotToBots(bot.team, shot.start.x, shot.start.z, bot.id);
      this.sound.playSpatialGunshot(
        shot.weaponId,
        shot.start.x,
        shot.start.y,
        shot.start.z,
        listenerPos.x,
        listenerPos.y,
        listenerPos.z,
        camRight.x,
        camRight.z
      );

      if (shot.hitTargetId && shot.rawDamage > 0) {
        const shotCfg = WEAPON_CONFIGS[shot.weaponId];
        const weaponName = shotCfg?.name ?? shot.weaponId;
        const ignoreArmor = Boolean(shotCfg?.ignoreArmor);
        const isHeadshot = shot.hitZone === 'head';
        if (shot.hitTargetId === 'player') {
          const wasAlive = this.playerAlive;
          const hitDir = {
            x: this.character.root.position.x - bot.group.position.x,
            z: this.character.root.position.z - bot.group.position.z
          };
          this.applyDamageToPlayer(shot.rawDamage, bot.id, ignoreArmor, hitDir, isHeadshot);
          if (wasAlive && !this.playerAlive) {
            this.pushKillFeed({
              killerName: bot.name,
              killerTeam: 'enemy',
              killerIsPlayer: false,
              victimName: 'Bạn',
              victimTeam: 'ally',
              victimIsPlayer: true,
              weaponName,
              isHeadshot,
              wallbang: false
            });
            this.handleGunGameKill(bot.id, 'player', shot.weaponId);
            if (this.matchPhase !== 'PLAYING') return;
          }
        } else {
          const targetBot = botById.get(shot.hitTargetId);
          if (targetBot && targetBot.state === 'ALIVE' && targetBot.invulnTimer <= 0) {
            const hitRes = targetBot.applyDamage(
              shot.rawDamage,
              shot.hitZone ?? 'chest',
              bot.group.position,
              ignoreArmor
            );
            this.recordActorDamage(bot.id, targetBot.id, hitRes.hpDamage + hitRes.armorDamage);
            if (hitRes.killed) {
              this.recordActorKill(bot.id, targetBot.id);
              this.pushKillFeed({
                killerName: bot.name,
                killerTeam: 'enemy',
                killerIsPlayer: false,
                victimName: targetBot.name,
                victimTeam: 'enemy',
                victimIsPlayer: false,
                weaponName,
                isHeadshot,
                wallbang: false
              });
              this.handleGunGameKill(bot.id, targetBot.id, shot.weaponId);
              if (this.matchPhase !== 'PLAYING') return;
            }
            this.spawnImpactSparks(shot.end, true);
          }
        }
      }
    }

    if (this.mode === 'awp' && this.roundTimeLeftSec <= 0) {
      const rankings = this.buildGunGameRankings();
      const top1 = rankings[0];
      const winnerName = top1 ? top1.name : 'Bạn';
      const winnerPts = top1 ? top1.points : 0;
      this.finishGunGameMatch(
        winnerName,
        `Hết 1p30 Đấu AWP • ${winnerName} dẫn đầu với ${winnerPts} mạng hạ gục!`
      );
    }
  }

  private stepMatchSimulation(dt: number): void {
    const navGrid = this.navGrid;
    if (!navGrid) return;

    if (this.matchPhase === 'BUY_PHASE') {
      this.buyTimeLeftSec = Math.max(0, this.buyTimeLeftSec - dt);
      const buyColliders = [...this.boxColliders, ...this.barrierColliders];
      const buyCamFwd = new THREE.Vector3();
      this.camera.getWorldDirection(buyCamFwd);
      const buyCamRight = new THREE.Vector3().crossVectors(buyCamFwd, this.camera.up).normalize();
      const buyListener = this.camera.position;
      for (const bot of this.combatBots) {
        bot.update(
          dt,
          [],
          buyColliders,
          this.worldBounds,
          navGrid,
          false
        );
        if (bot.steppedThisTick) {
          const wCfg = WEAPON_CONFIGS[bot.weaponId];
          this.sound.playSpatialFootstep(
            wCfg?.weightKg ?? 1.0,
            bot.group.position.x,
            0.1,
            bot.group.position.z,
            buyListener.x,
            buyListener.y,
            buyListener.z,
            buyCamRight.x,
            buyCamRight.z
          );
        }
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
        if (this.allyScore >= WINS_TO_WIN_MATCH || this.enemyScore >= WINS_TO_WIN_MATCH) {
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
        eyeHeight:
          this.playerY + (this.isCrouchingActive ? CROUCH_EYE_HEIGHT : STAND_EYE_HEIGHT),
        alive: this.playerAlive,
        makingFootstepNoise: this.makingFootstepNoise
      }
    ];
    for (const bot of this.combatBots) {
      actors.push({
        id: bot.id,
        team: bot.team,
        position: bot.group.position,
        eyeHeight: bot.getEyeHeight(),
        alive: bot.state === 'ALIVE',
        makingFootstepNoise: bot.isMakingFootstepNoise
      });
    }

    const botById = new Map<string, CombatBot>();
    for (const bot of this.combatBots) botById.set(bot.id, bot);

    // Vector phải của camera để phát âm thanh súng 3D (trái/phải + giảm dần theo khoảng cách) cho mọi model đang bắn
    const camForward = new THREE.Vector3();
    this.camera.getWorldDirection(camForward);
    const camRight = new THREE.Vector3().crossVectors(camForward, this.camera.up).normalize();
    const listenerPos = this.camera.position;

    for (const bot of this.combatBots) {
      const shot = bot.update(
        dt,
        actors,
        this.boxColliders,
        this.worldBounds,
        navGrid
      );
      if (bot.steppedThisTick) {
        const wCfg = WEAPON_CONFIGS[bot.weaponId];
        this.sound.playSpatialFootstep(
          wCfg?.weightKg ?? 1.0,
          bot.group.position.x,
          0.1,
          bot.group.position.z,
          listenerPos.x,
          listenerPos.y,
          listenerPos.z,
          camRight.x,
          camRight.z
        );
      }
      if (!shot) continue;

      if (shot.weaponId === 'knife') {
        const slashDir = shot.end.clone().sub(shot.start);
        if (slashDir.lengthSq() > 1e-6) {
          this.spawnMeleeSlashArc(shot.start, slashDir.normalize(), false, Math.random() > 0.5 ? 0 : 1);
        }
      } else {
        this.spawnTracer(shot.start, shot.end, shot.weaponId, true);
      }
      this.broadcastGunshotToBots(bot.team, shot.start.x, shot.start.z);
      this.sound.playSpatialGunshot(
        shot.weaponId,
        shot.start.x,
        shot.start.y,
        shot.start.z,
        listenerPos.x,
        listenerPos.y,
        listenerPos.z,
        camRight.x,
        camRight.z
      );
      if (shot.hitTargetId && shot.rawDamage > 0) {
        const shotCfg = WEAPON_CONFIGS[shot.weaponId];
        const weaponName = shotCfg?.name ?? shot.weaponId;
        const ignoreArmor = Boolean(shotCfg?.ignoreArmor);
        const isHeadshot = shot.hitZone === 'head';
        if (shot.hitTargetId === 'player') {
          const wasAlive = this.playerAlive;
          const hitDir = {
            x: this.character.root.position.x - bot.group.position.x,
            z: this.character.root.position.z - bot.group.position.z
          };
          this.applyDamageToPlayer(shot.rawDamage, bot.id, ignoreArmor, hitDir, isHeadshot);
          if (wasAlive && !this.playerAlive) {
            bot.awardCreds(300);
            this.pushKillFeed({
              killerName: bot.name,
              killerTeam: bot.team,
              killerIsPlayer: false,
              victimName: 'Bạn',
              victimTeam: 'ally',
              victimIsPlayer: true,
              weaponName,
              isHeadshot,
              wallbang: false
            });
          }
        } else {
          const targetBot = botById.get(shot.hitTargetId);
          if (targetBot && targetBot.state === 'ALIVE') {
            const hitRes = targetBot.applyDamage(
              shot.rawDamage,
              shot.hitZone ?? 'chest',
              bot.group.position,
              ignoreArmor
            );
            this.recordActorDamage(bot.id, targetBot.id, hitRes.hpDamage + hitRes.armorDamage);
            if (hitRes.killed) {
              bot.awardCreds(300);
              this.recordActorKill(bot.id, targetBot.id);
              this.spawnDroppedWeaponFromBot(targetBot);
              this.pushKillFeed({
                killerName: bot.name,
                killerTeam: bot.team,
                killerIsPlayer: false,
                victimName: targetBot.name,
                victimTeam: targetBot.team,
                victimIsPlayer: false,
                weaponName,
                isHeadshot,
                wallbang: false
              });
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

  public getFps(): number {
    return this.currentFps;
  }

  private startLoop(): void {
    this.fpsFrameCount = 0;
    this.fpsLastSampleMs = performance.now();
    const animate = () => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(animate);
      const dt = Math.min(this.clock.getDelta(), 0.05);
      // Nếu tab đang ẩn: bỏ qua render GPU; khi offline tạm dừng luôn simulation để tiết kiệm CPU/GPU
      if (document.hidden) {
        if (this.onlineConfig) {
          this.stepSimulation(dt);
        }
        return;
      }
      this.fpsFrameCount += 1;
      const nowMs = performance.now();
      const elapsedMs = nowMs - this.fpsLastSampleMs;
      if (elapsedMs >= 1000) {
        this.currentFps = Math.round((this.fpsFrameCount * 1000) / elapsedMs);
        this.fpsFrameCount = 0;
        this.fpsLastSampleMs = nowMs;
      }
      this.stepSimulation(dt);
      if (this.hoveredOutlineGroup && this.hoveredOutlineChecker && !this.hoveredOutlineChecker()) {
        this.clearHoveredOutline();
      }
      // Chỉ đi qua composer khi vào trận ở mức Thấp (không có native AA) rồi bật MSAA giữa trận
      const needsComposerMsaa = !this.nativeAntialias && this.msaaSamples > 0;
      if (needsComposerMsaa) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    };
    animate();
  }

  private handleOnlineRoomSnapshot(room: PublicRoomState): void {
    if (this.disposed || !this.onlineConfig) return;
    this.onlineConfig.room = room;
    const myId = this.onlineConfig.clientId;
    const activeHumanIds = new Set<string>();

    for (const slot of room.slots) {
      if (!slot || slot.type !== 'human') continue;
      activeHumanIds.add(slot.clientId);
      if (slot.clientId === myId) {
        this.myOnlineTeam = slot.team;
        continue;
      }
      const rp = this.remotePlayers.get(slot.clientId);
      if (rp) {
        if (slot.name) rp.name = slot.name;
        rp.team = slot.team;
      }
    }

    for (const [cid, rp] of this.remotePlayers.entries()) {
      if (!activeHumanIds.has(cid)) {
        this.targetsGroup.remove(rp.group);
        rp.dispose();
        this.remotePlayers.delete(cid);
      }
    }
  }

  private handleOnlineEvent(ev: OnlineGameEvent): void {
    if (this.disposed || !this.onlineConfig) return;
    const myId = this.onlineConfig.clientId;

    if (ev.type === 'player_state') {
      if (ev.clientId === myId) return;
      let rp = this.remotePlayers.get(ev.clientId);
      if (!rp) {
        const slot = this.onlineConfig.room.slots.find(
          (s) => s?.type === 'human' && s.clientId === ev.clientId
        );
        const name = slot?.type === 'human' ? slot.name : `Player-${ev.clientId.slice(0, 4)}`;
        const app = slot?.type === 'human' ? slot.appearance : null;
        const rpPalette = !this.isFfaMode() && ev.state.team === this.myOnlineTeam ? 'ally' : 'enemy';
        rp = new RemotePlayer(ev.clientId, name, ev.state.team, app, rpPalette);
        this.remotePlayers.set(ev.clientId, rp);
        this.targetsGroup.add(rp.group);
      }
      rp.applySyncState(ev.state);
    } else if (ev.type === 'player_fire') {
      if (ev.clientId === myId) return;
      const start = new THREE.Vector3(ev.start[0], ev.start[1], ev.start[2]);
      const end = new THREE.Vector3(ev.end[0], ev.end[1], ev.end[2]);
      if (ev.weaponId === 'knife') {
        const fwd = end.clone().sub(start);
        if (fwd.lengthSq() > 1e-6) {
          this.spawnMeleeSlashArc(start, fwd.normalize(), false, Math.random() > 0.5 ? 0 : 1);
        }
      } else {
        this.spawnTracer(start, end, ev.weaponId, true);
      }
      const listenerPos = this.camera.position;
      const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
      this.sound.playSpatialGunshot(
        ev.weaponId,
        start.x,
        start.y,
        start.z,
        listenerPos.x,
        listenerPos.y,
        listenerPos.z,
        camRight.x,
        camRight.z
      );
    } else if (ev.type === 'player_damaged') {
      if (!this.playerAlive || this.matchPhase !== 'PLAYING') return;
      this.playerHp = ev.hp;
      this.playerArmor = ev.armor;
      this.damageFlashTimer = 0.22;
      if (ev.hpDamage > 0) {
        this.damageTakenSeq += 1;
        this.lastDamageTakenHp = ev.hpDamage;
      }
      this.hitTagTimer = Math.min(0.34, Math.max(this.hitTagTimer, 0.28));
      this.hitAimPunchTimer = Math.min(0.32, Math.max(this.hitAimPunchTimer, 0.26));
      const punchScale = this.playerArmor > 0 ? 0.58 : 1.0;
      this.recoilPitchRad += THREE.MathUtils.degToRad((1.2 + Math.random() * 0.8) * punchScale);
      this.recoilYawRad += THREE.MathUtils.degToRad((Math.random() - 0.5) * 2.0 * punchScale);

      if (ev.killed || this.playerHp <= 0) {
        this.playerHp = 0;
        this.playerArmor = 0;
        this.playerAlive = false;
        this.playerRespawnTimer = GUN_GAME_RESPAWN_SEC;
        this.isFiring = false;
        this.isAiming = false;
        this.isReloading = false;
        const attackerRp = ev.attackerId ? this.remotePlayers.get(ev.attackerId) : undefined;
        const hitDir =
          typeof ev.hitDirX === 'number' && typeof ev.hitDirZ === 'number'
            ? { x: ev.hitDirX, z: ev.hitDirZ }
            : attackerRp
              ? {
                  x: this.character.root.position.x - attackerRp.group.position.x,
                  z: this.character.root.position.z - attackerRp.group.position.z
                }
              : undefined;
        this.spawnDetachedCorpse(
          this.playerAppearance,
          this.character.root.position.x,
          this.playerY,
          this.character.root.position.z,
          this.bodyYaw,
          hitDir,
          ev.isHeadshot
        );
        this.applyViewModeVisibility();
      }
      this.emitTelemetryNow();
    } else if (ev.type === 'hit_confirm') {
      const rp = this.remotePlayers.get(ev.targetId);
      if (rp) {
        rp.hp = ev.hpRemaining;
        rp.armor = ev.armorRemaining;
        if (ev.killed) {
          rp.alive = false;
          if (!rp.corpseSpawnedForDeath) {
            rp.corpseSpawnedForDeath = true;
            rp.group.visible = false;
            const hitDir =
              typeof ev.hitDirX === 'number' && typeof ev.hitDirZ === 'number'
                ? { x: ev.hitDirX, z: ev.hitDirZ }
                : {
                    x: rp.group.position.x - this.camera.position.x,
                    z: rp.group.position.z - this.camera.position.z
                  };
            this.spawnDetachedCorpse(
              rp.appearance,
              rp.group.position.x,
              rp.group.position.y,
              rp.group.position.z,
              rp.group.rotation.y,
              hitDir,
              ev.isHeadshot
            );
          }
        }
      }
      this.recordHitFeedback(
        ev.zone,
        'Online',
        ev.rawDamage,
        ev.hpDamage,
        ev.armorDamage,
        0,
        ev.isHeadshot,
        ev.killed,
        ev.hpRemaining,
        100,
        ev.armorRemaining,
        50,
        rp ? rp.group.position.clone().add(new THREE.Vector3(0, 1.5, 0)) : this.camera.position.clone()
      );
      this.emitTelemetryNow();
    } else if (ev.type === 'player_respawn') {
      this.gunGameGlobalLevel = Math.max(1, ev.gunGameGlobalLevel || 1);
      if (this.matchPhase === 'PLAYING') {
        this.respawnPlayerForGunGame(ev.spawn);
      }
    } else if (ev.type === 'player_killed') {
      this.gunGameGlobalLevel = Math.max(1, ev.gunGameGlobalLevel || 1);
      if (ev.victimId !== myId) {
        const victimRp = this.remotePlayers.get(ev.victimId);
        if (victimRp) {
          victimRp.alive = false;
          if (!victimRp.corpseSpawnedForDeath) {
            victimRp.corpseSpawnedForDeath = true;
            victimRp.group.visible = false;
            const killerRp = ev.killerId !== myId ? this.remotePlayers.get(ev.killerId) : undefined;
            const killerPos = ev.killerId === myId ? this.camera.position : killerRp?.group.position;
            const hitDir =
              typeof ev.hitDirX === 'number' && typeof ev.hitDirZ === 'number'
                ? { x: ev.hitDirX, z: ev.hitDirZ }
                : killerPos
                  ? {
                      x: victimRp.group.position.x - killerPos.x,
                      z: victimRp.group.position.z - killerPos.z
                    }
                  : undefined;
            this.spawnDetachedCorpse(
              victimRp.appearance,
              victimRp.group.position.x,
              victimRp.group.position.y,
              victimRp.group.position.z,
              victimRp.group.rotation.y,
              hitDir,
              ev.isHeadshot
            );
          }
        }
      }
      for (const [cid, st] of Object.entries(ev.stats || {})) {
        const key = cid === myId ? 'player' : cid;
        this.gunGameProgress.set(key, {
          points: st.points,
          killsAtLevel: st.killsAtLevel,
          reachedAtMs: st.reachedAtMs
        });
        const actorStat = this.ensureActorStats(key);
        actorStat.kills = st.kills;
        actorStat.deaths = st.deaths;
      }

      if (ev.killerId === myId && this.playerAlive) {
        this.playerHp = this.playerMaxHp;
        this.playerArmor = 50;
        this.armorTier = 'heavy';
        this.playerMaxArmor = 50;
      }

      if (ev.leveledUp) {
        if (this.playerAlive) {
          this.applyGunGameWeaponToPlayer(this.gunGameGlobalLevel, false, true);
          this.sound.playReloadComplete();
        }
        this.gunGameBannerText = ev.levelUpBanner;
        this.gunGameBannerTimer = 3.4;
      }

      this.pushKillFeed({
        killerName: ev.killerId === myId ? 'Bạn' : ev.killerName,
        killerTeam: ev.killerTeam,
        killerIsPlayer: ev.killerId === myId,
        victimName: ev.victimId === myId ? 'Bạn' : ev.victimName,
        victimTeam: ev.victimTeam,
        victimIsPlayer: ev.victimId === myId,
        weaponName: ev.weaponName,
        isHeadshot: ev.isHeadshot,
        wallbang: ev.wallbang
      });
      this.emitTelemetryNow();
    } else if (ev.type === 'round_end') {
      this.onlineConfig.room = ev.room;
      this.finishGunGameMatch(ev.room.winnerName, ev.room.endReason);
    } else if (ev.type === 'round_reset') {
      this.onlineConfig.room = ev.room;
      this.gunGameGlobalLevel = 1;
      this.gunGameProgress.clear();
      this.targetsGroup.updateMatrixWorld(true);
      this.allyScanCooldown = 0;
      this.resetAllActorStats();
      this.matchPhase = 'PLAYING';
      this.gunGameWinnerName = '';
      this.gunGameEndReason = '';
      this.playerAlive = true;
      this.recreatePlayerCharacterModel();
      this.playerRespawnTimer = 0;
      this.playerInvulnTimer = GUN_GAME_INVULN_SEC;
      this.playerHp = this.playerMaxHp;
      this.playerArmor = 50;
      this.armorTier = 'heavy';
      this.playerMaxArmor = 50;
      this.applyGunGameWeaponToPlayer(1, true, false);
      const serverSp = ev.spawn ?? ev.room.spawns?.[myId];
      const sp = serverSp ?? this.pickSafeRandomSpawn('player');
      const camYaw = serverSp ? sp.rotY : sp.rotY + Math.PI;
      this.playerY = 0;
      this.verticalVel = 0;
      this.isGrounded = true;
      this.launchVelX = 0;
      this.launchVelZ = 0;
      this.jumpPadCooldown = 0;
      this.character.root.position.set(sp.x, 0, sp.z);
      this.shadowDisc.position.set(sp.x, 0.015, sp.z);
      this.targetYaw = camYaw;
      this.cameraYaw = camYaw;
      this.bodyYaw = camYaw;
      this.targetPitch = 0;
      this.cameraPitch = 0;
      // Cập nhật vị trí khởi đầu cho các người chơi khác nếu server gửi kèm spawns
      if (ev.room.spawns) {
        for (const [cid, rp] of this.remotePlayers.entries()) {
          const rsp = ev.room.spawns[cid];
          if (rsp) {
            rp.alive = true;
            rp.corpseSpawnedForDeath = false;
            rp.group.visible = true;
            rp.group.position.set(rsp.x, 0, rsp.z);
          }
        }
      }
      this.applyViewModeVisibility();
      this.gunGameBannerText = `★ VÁN MỚI BẮT ĐẦU — CẤP 1/${GUN_GAME_LADDER.length}!`;
      this.gunGameBannerTimer = 3.0;
      this.emitTelemetryNow();
    }
  }

  /** Trả về thống kê render thời gian thực từ renderer.info (draw calls, tam giác, bộ nhớ). */
  public getPerfStats(): {
    calls: number;
    triangles: number;
    geometries: number;
    textures: number;
    batchStats: { sourceMeshCount: number; batchCount: number } | null;
  } {
    return {
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      batchStats: this.currentMap ? this.currentMap.batchStats : null
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);

    window.removeEventListener('keydown', this.handleKeyDown, { capture: true });
    window.removeEventListener('keyup', this.handleKeyUp, { capture: true });
    window.removeEventListener('blur', this.handleWindowBlur);
    window.removeEventListener('contextmenu', this.handleWindowBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('resize', this.handleResize);

    if (this.onlineUnsubscribe) {
      this.onlineUnsubscribe();
      this.onlineUnsubscribe = null;
    }
    if (this.onlineStateUnsubscribe) {
      this.onlineStateUnsubscribe();
      this.onlineStateUnsubscribe = null;
    }
    this.sound.dispose();
    this.character.dispose();
    this.fpsViewmodel.dispose();
    this.unloadCurrentMap();
    this.clearCorpses();
    disposeGroupResources(this.fxGroup);
    disposeGroupResources(this.decalGroup);
    this.decalPool = [];
    this.tracerPool = [];
    this.sparkPool = [];
    this.damagePopupPool = [];
    this.slashArcPool = [];
    this.sparkGeo.dispose();
    this.tracerGeo.dispose();
    this.decalGeo.dispose();
    this.slashArcLightGeo.dispose();
    this.slashArcHeavyGeo.dispose();
    this.muzzleFlashMesh.geometry.dispose();
    (this.muzzleFlashMesh.material as THREE.Material).dispose();
    this.shadowDisc.geometry.dispose();
    (this.shadowDisc.material as THREE.Material).dispose();
    this.damageNumberTextureCache.forEach((tex) => tex.dispose());
    this.damageNumberTextureCache.clear();
    this.hoverOutlineMaterial.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
