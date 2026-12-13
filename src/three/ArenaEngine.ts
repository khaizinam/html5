import * as THREE from 'three';
import { SoundFX } from './audio/SoundFX';
import { CharacterModel } from './character/CharacterModel';
import { disposeGroupResources } from './character/materials';
import { FPSViewmodel } from './character/parts/fpsViewmodel';
import type { CharacterAppearance } from './character/types';
import { DummyTarget } from './targets/DummyTarget';
import {
  calculateCSGODamage,
  HITBOX_LABELS,
  WEAPON_CONFIGS,
  type HitboxZone,
  type WeaponConfig
} from './weapons/weaponConfigs';

export type CameraViewMode = 'fps' | 'tps';

export interface HitFeedback {
  id: number;
  zone: HitboxZone;
  zoneLabel: string;
  multiplier: number;
  damage: number;
  distanceMeters: number;
  falloffPct: number;
  isHeadshot: boolean;
  killed: boolean;
  dummyHp: number;
  dummyMaxHp: number;
  hasArmor: boolean;
}

export interface TelemetrySnapshot {
  yawDeg: number;
  pitchDeg: number;
  posX: number;
  posZ: number;
  hitsCount: number;
  shotsFired: number;
  ammoInMag: number;
  magazineSize: number;
  isReloading: boolean;
  reloadProgress: number;
  sprayIndex: number;
  crosshairSpreadPx: number;
  dummyHasArmor: boolean;
  isCrouching: boolean;
  isWalking: boolean;
  isAiming: boolean;
  isAirborne: boolean;
  isMoving: boolean;
  makingFootstepNoise: boolean;
  isMuted: boolean;
  lastHit: HitFeedback | null;
  lastHitTimestamp: number;
  viewMode: CameraViewMode;
  moveMode: 'Đứng yên' | 'Tiến tới' | 'Đi lùi' | 'Đi ngang trái' | 'Đi ngang phải' | 'Di chuyển chéo';
}

export interface MovementInputState {
  joyX: number;
  joyY: number;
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

const BAY_MIN_X = -11.2;
const BAY_MAX_X = 11.2;
const BAY_MIN_Z = 8.5;
const BAY_MAX_Z = 18.8;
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

export class ArenaEngine {
  private container: HTMLElement;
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

  // Cấu hình súng hiện tại (CS:GO AK-47)
  private weapon: WeaponConfig = WEAPON_CONFIGS.ak47;
  private ammoInMag = WEAPON_CONFIGS.ak47.magazineSize;
  private isReloading = false;
  private reloadTimer = 0;
  private reloadBoltSoundPlayed = false;

  // Góc nhìn, nhắm (ADS), ngồi (Ctrl/C), đi chậm (Shift) & độ giật CS:GO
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
  private manualCrouchToggle = false;
  private manualWalkToggle = false;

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
  private joyInput: MovementInputState = { joyX: 0, joyY: 0 };
  private isFiring = false;
  private fireCooldown = 0;

  // Hitboxes, hiệu ứng & vết đạn
  private raycaster = new THREE.Raycaster();
  private tracers: BulletTracer[] = [];
  private sparks: ImpactSpark[] = [];
  private decals: BulletDecal[] = [];
  private dummies: DummyTarget[] = [];
  private dummyHasArmor = false;

  private muzzleFlashMesh: THREE.Mesh;
  private muzzleFlashTimer = 0;
  private sparkGeo = new THREE.BoxGeometry(0.07, 0.07, 0.07);
  private tracerGeo = new THREE.BoxGeometry(0.024, 0.024, 1);
  private decalGeo = new THREE.PlaneGeometry(0.11, 0.11);

  private shotsFired = 0;
  private hitsCount = 0;
  private hitEventSeq = 0;
  private lastHit: HitFeedback | null = null;
  private lastHitTimestamp = 0;

  private onTelemetry?: (snapshot: TelemetrySnapshot) => void;
  private telemetryCooldown = 0;

  private obstacles: { x: number; z: number; radius: number }[] = [];

  constructor(
    container: HTMLElement,
    initialAppearance: CharacterAppearance,
    onTelemetry?: (snapshot: TelemetrySnapshot) => void
  ) {
    this.container = container;
    this.onTelemetry = onTelemetry;

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xdbeafe);
    this.scene.fog = new THREE.Fog(0xdbeafe, 28, 70);

    this.camera = new THREE.PerspectiveCamera(this.baseFpsFov, width / height, 0.06, 120);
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
    this.buildArenaEnvironment();
    this.buildShootingDummies();
    this.scene.add(this.fxGroup, this.decalGroup);

    this.muzzleFlashMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.12, 0.16),
      new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.95 })
    );
    this.muzzleFlashMesh.visible = false;
    this.scene.add(this.muzzleFlashMesh);

    this.character = new CharacterModel(initialAppearance, { equipWeapon: true });
    this.character.root.position.set(0, 0, 13.5);
    this.scene.add(this.character.root);

    this.fpsViewmodel = new FPSViewmodel(initialAppearance);
    this.camera.add(this.fpsViewmodel.group);

    this.shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.55, 24),
      new THREE.MeshBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.28 })
    );
    this.shadowDisc.rotation.x = -Math.PI / 2;
    this.shadowDisc.position.set(0, 0.015, 13.5);
    this.scene.add(this.shadowDisc);

    this.applyViewModeVisibility();
    this.bindEvents();
    this.updateCameraTransform(1, 0);
    this.startLoop();
  }

  private applyViewModeVisibility(): void {
    const isFps = this.viewMode === 'fps';
    this.character.root.visible = !isFps;
    this.shadowDisc.visible = !isFps;
    this.fpsViewmodel.group.visible = isFps;
  }

  private setupLights(): void {
    const ambient = new THREE.AmbientLight(0xffffff, 0.65);
    const hemi = new THREE.HemisphereLight(0xf0f9ff, 0x4d7c0f, 0.75);
    hemi.position.set(0, 28, 0);

    const dir = new THREE.DirectionalLight(0xffffff, 1.05);
    dir.position.set(16, 28, 18);
    dir.castShadow = true;
    dir.shadow.mapSize.set(1024, 1024);
    dir.shadow.bias = -0.002;
    dir.shadow.normalBias = 0.05;
    dir.shadow.camera.near = 2;
    dir.shadow.camera.far = 75;
    const d = 28;
    dir.shadow.camera.left = -d;
    dir.shadow.camera.right = d;
    dir.shadow.camera.top = d;
    dir.shadow.camera.bottom = -d;

    this.scene.add(ambient, hemi, dir);
  }

  private buildArenaEnvironment(): void {
    // Trường tập bắn kiểu Valorant: chiều rộng 26m (X: -13..13), chiều dài 46m (Z: -25..21)
    const rangeWidth = 26;
    const rangeMinZ = -25;
    const rangeMaxZ = 21;
    const rangeDepth = rangeMaxZ - rangeMinZ;

    // Nền móng bê tông bên dưới
    const foundation = new THREE.Mesh(
      new THREE.BoxGeometry(rangeWidth + 2, 1.2, rangeDepth + 2),
      new THREE.MeshLambertMaterial({ color: 0x1e293b })
    );
    foundation.position.set(0, -0.62, (rangeMinZ + rangeMaxZ) / 2);
    foundation.castShadow = false;
    foundation.receiveShadow = false;
    this.worldGroup.add(foundation);

    // Mặt sàn ô gạch trường tập bắn dùng InstancedMesh (1 draw call)
    const tileCount = rangeWidth * rangeDepth;
    const tileGeo = new THREE.BoxGeometry(1, 0.16, 1);
    const tileMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const tiles = new THREE.InstancedMesh(tileGeo, tileMat, tileCount);
    tiles.castShadow = false;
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
          // Khu vực người chơi đứng bắn (sáng màu hơn, dễ phân biệt)
          color.setHex((gx + gz) % 2 === 0 ? 0xe2e8f0 : 0xcbd5e1);
        } else if (gz === 2 || gz === -3 || gz === -8 || gz === -15 || gz === -20) {
          // Vạch kẻ cự ly trong khu bot (~10m, 15m, 20m, 27m, 32m)
          color.setHex(0x0284c7);
        } else {
          // Khu bot tập bắn tách biệt (tối màu tương phản rõ với bot)
          color.setHex((gx + gz) % 2 === 0 ? 0x334155 : 0x475569);
        }
        tiles.setColorAt(idx, color);
        idx++;
      }
    }
    tiles.instanceMatrix.needsUpdate = true;
    if (tiles.instanceColor) tiles.instanceColor.needsUpdate = true;
    this.worldGroup.add(tiles);

    // Vách chắn phân tách khu người chơi & khu bot (quầy bắn cao 1.04m: đứng 2.46m hay ngồi 1.26m đều bắn qua được)
    const counterMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65 });
    const counterTrimMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.5 });

    const counterBody = new THREE.Mesh(new THREE.BoxGeometry(24.4, 0.96, 0.8), counterMat);
    counterBody.position.set(0, 0.48, 7.5);
    counterBody.castShadow = true;
    counterBody.receiveShadow = false;

    const counterTop = new THREE.Mesh(new THREE.BoxGeometry(24.6, 0.08, 0.92), counterTrimMat);
    counterTop.position.set(0, 1.00, 7.5);
    counterTop.castShadow = true;
    counterTop.receiveShadow = false;
    this.worldGroup.add(counterBody, counterTop);

    // Tường bao quanh trường bắn (2 bên, tường hậu bot, tường sau người chơi)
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

    // Bảng tường trắng thử quy luật giật (đặt góc trái ngay sát ngoài quầy bắn)
    const sprayWall = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 4.2, 0.35),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 })
    );
    sprayWall.position.set(-8.6, 2.1, 4.2);
    sprayWall.rotation.y = 0.34;
    sprayWall.castShadow = true;
    sprayWall.receiveShadow = false;
    this.worldGroup.add(sprayWall);

    // Bệ đứng cao cho bot ở trung-xa bên trái
    const botPlatform = new THREE.Mesh(
      new THREE.BoxGeometry(6.0, 0.85, 2.6),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 })
    );
    botPlatform.position.set(-6.0, 0.425, -11.5);
    botPlatform.castShadow = true;
    this.worldGroup.add(botPlatform);

    // Trụ che chắn nhẹ trong khu bot để bot di chuyển ló ra vào
    const coverMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.55 });
    const botCover = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.8, 1.2), coverMat);
    botCover.position.set(4.5, 1.4, -6.5);
    botCover.castShadow = true;
    this.worldGroup.add(botCover);

    // Thùng gỗ trong khu người chơi để tập peek / nhảy bắn
    const crateMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.75 });
    const bayCrates: [number, number][] = [
      [7.6, 10.6],
      [-7.8, 13.0]
    ];
    for (const [cx, cz] of bayCrates) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.25, 1.3), crateMat);
      crate.position.set(cx, 0.625, cz);
      crate.castShadow = true;
      crate.receiveShadow = false;
      this.worldGroup.add(crate);
      this.obstacles.push({ x: cx, z: cz, radius: 0.95 });
    }

    this.scene.add(this.worldGroup);
  }

  private buildShootingDummies(): void {
    // 6 Bot cầm AK-47 trong khu vực tách biệt (Z từ +2.5 tới -20.0), tự di chuyển trái/phải
    const botConfigs = [
      { x: 0, z: 2.5, strafeAmplitude: 3.6, strafeSpeed: 1.55, phaseOffset: 0.2 },
      { x: 0, z: -2.5, strafeAmplitude: 4.8, strafeSpeed: 1.85, phaseOffset: 1.4 },
      { x: 1.5, z: -8.0, strafeAmplitude: 5.0, strafeSpeed: 1.45, phaseOffset: 2.6 },
      { x: -6.0, y: 0.85, z: -11.5, strafeAmplitude: 2.1, strafeSpeed: 1.25, phaseOffset: 0.8 },
      { x: 0, z: -15.0, strafeAmplitude: 5.5, strafeSpeed: 1.7, phaseOffset: 3.9 },
      { x: 0, z: -20.0, strafeAmplitude: 4.5, strafeSpeed: 2.0, phaseOffset: 5.1 }
    ];

    for (const cfg of botConfigs) {
      const dummy = new DummyTarget(cfg);
      this.dummies.push(dummy);
      this.targetsGroup.add(dummy.group);
    }

    this.scene.add(this.targetsGroup);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.keysPressed.add(e.code);
    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) {
        this.tryJump();
      }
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
    if (this.isReloading && active) return;
    this.isAiming = active;
    this.emitTelemetryNow();
  }

  public toggleAim(): void {
    if (this.isReloading) return;
    this.isAiming = !this.isAiming;
    this.emitTelemetryNow();
  }

  public toggleCrouch(): void {
    this.manualCrouchToggle = !this.manualCrouchToggle;
    this.emitTelemetryNow();
  }

  public toggleWalk(): void {
    this.manualWalkToggle = !this.manualWalkToggle;
    this.emitTelemetryNow();
  }

  public tryJump(): void {
    if (!this.isGrounded) return;
    this.verticalVel = JUMP_VELOCITY;
    this.isGrounded = false;
    this.emitTelemetryNow();
  }

  public toggleMute(): void {
    this.sound.muted = !this.sound.muted;
    this.emitTelemetryNow();
  }

  public toggleDummyArmor(): void {
    this.dummyHasArmor = !this.dummyHasArmor;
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
    if (this.isReloading || this.ammoInMag >= this.weapon.magazineSize) return;
    this.isReloading = true;
    this.reloadTimer = this.weapon.reloadSeconds;
    this.reloadBoltSoundPlayed = false;
    this.isFiring = false;
    this.isAiming = false;
    this.sound.playReload();
    this.emitTelemetryNow();
  }

  public setJoystickInput(joyX: number, joyY: number): void {
    this.joyInput.joyX = THREE.MathUtils.clamp(joyX, -1, 1);
    this.joyInput.joyY = THREE.MathUtils.clamp(joyY, -1, 1);
  }

  public setFiring(active: boolean): void {
    this.isFiring = active;
    if (active && !this.isReloading && this.fireCooldown <= 0) {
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
    const isMoving = this.currentMoveFactor > 0.08;
    const isAirborne = !this.isGrounded;
    const sprayRatio = Math.min(1, this.sprayShotIndex / 14);
    const baseSpread = this.weapon.baseInaccuracyDeg + this.weapon.sprayInaccuracyDeg * sprayRatio;

    // Trên không trung (đang nhảy):
    // - Nếu đang Nhắm (ADS): bỏ phạt nhảy, bắn ổn định như lúc đứng bắn (không nhận bonus ngồi ghìm tâm)
    // - Nếu không Nhắm: bị phạt tản đạn mạnh như lúc chạy (loé 2 bên)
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

    // Trên mặt đất: đứng yên bắn chuẩn; di chuyển loé ra 2 bên; ngồi / nhắm giúp ghì tâm chắc hơn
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
    if (this.disposed || this.isReloading) return;

    if (this.ammoInMag <= 0) {
      this.reloadWeapon();
      return;
    }

    this.ammoInMag -= 1;
    this.shotsFired += 1;
    this.sprayIdleTimer = 0;
    this.sound.playGunshot();

    // 1. Lấy hướng tâm ngắm hiện tại + độ loé ngang/dọc theo trạng thái di chuyển, ngồi, nhắm
    this.camera.updateMatrixWorld(true);
    const camForward = new THREE.Vector3();
    this.camera.getWorldDirection(camForward);
    const camRight = new THREE.Vector3().crossVectors(camForward, this.camera.up).normalize();
    const camUp = new THREE.Vector3().crossVectors(camRight, camForward).normalize();

    const { horizDeg, vertDeg, recoilScale } = this.computeShotSpreadDeg();
    // Phân bố ngẫu nhiên dạng elip (ưu tiên loé mạnh sang 2 bên trái/phải khi di chuyển)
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

    const fallbackEnd = this.camera.position.clone().addScaledVector(rayDir, 75);
    const hitPoint = hits.length > 0 ? hits[0].point.clone() : fallbackEnd;
    const hitInfo = hits.length > 0 ? hits[0] : null;

    // 2. Tia lửa & đường đạn từ đầu nòng AK-47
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

    // 3. Xử lý va chạm bot tập bắn hoặc tường/địa hình (tuyệt đối không gắn vết đạn lên bot)
    if (hitInfo) {
      const hitInsideTargets = this.isDescendantOf(hitInfo.object, this.targetsGroup);
      const dummy = hitInfo.object.userData.dummyTarget as DummyTarget | undefined;
      const zone = hitInfo.object.userData.hitboxZone as HitboxZone | undefined;

      if (dummy && zone && dummy.state === 'ALIVE') {
        const distanceMeters = hitInfo.distance;
        const dmgResult = calculateCSGODamage({
          weapon: this.weapon,
          zone,
          distanceMeters,
          hasArmor: this.dummyHasArmor
        });

        const applyRes = dummy.applyDamage(zone, dmgResult.damage);
        this.sound.playHitmarker(dmgResult.isHeadshot);
        this.hitsCount += 1;
        this.hitEventSeq += 1;
        this.lastHitTimestamp = Date.now();
        this.lastHit = {
          id: this.hitEventSeq,
          zone,
          zoneLabel: HITBOX_LABELS[zone],
          multiplier: dmgResult.multiplier,
          damage: dmgResult.damage,
          distanceMeters: Number(distanceMeters.toFixed(1)),
          falloffPct: Math.round(dmgResult.falloffFactor * 100),
          isHeadshot: dmgResult.isHeadshot,
          killed: applyRes.killed,
          dummyHp: applyRes.hpRemaining,
          dummyMaxHp: applyRes.maxHp,
          hasArmor: this.dummyHasArmor
        };
        this.spawnImpactSparks(hitPoint, true);
      } else if (!hitInsideTargets) {
        this.spawnImpactSparks(hitPoint, false);
        if (hitInfo.face) {
          this.spawnBulletDecal(hitPoint, hitInfo.face.normal, hitInfo.object);
        }
      } else {
        this.spawnImpactSparks(hitPoint, false);
      }
    }

    // 4. Quy luật giật của súng (tính theo recoilScale của tư thế / nhảy / nhắm)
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

    if (this.ammoInMag === 0) {
      this.reloadWeapon();
    } else {
      this.emitTelemetryNow();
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

  private spawnImpactSparks(point: THREE.Vector3, hitDummy: boolean): void {
    const count = hitDummy ? 10 : 5;
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: hitDummy ? 0xf43f5e : 0xfbbf24,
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
    // Khi đang phóng to nhắm (ADS), độ nhạy chuột giảm nhẹ để ghì tâm chuẩn xác hơn
    const adsSensFactor = this.isAiming ? 0.65 : 1.0;
    const yawSensitivity = (this.viewMode === 'fps' ? 0.0032 : 0.0040) * adsSensFactor;
    const pitchSensitivity = (this.viewMode === 'fps' ? 0.0028 : 0.0034) * adsSensFactor;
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
    if (this.viewMode === 'fps') {
      this.baseFpsFov = THREE.MathUtils.clamp(this.baseFpsFov + delta * 0.02, 56, 78);
    } else {
      this.camDistance = THREE.MathUtils.clamp(this.camDistance + delta * 0.004, 2.7, 7.2);
    }
  }

  public resetCameraYaw(): void {
    const twoPi = Math.PI * 2;
    const normalize = (angle: number) => {
      let a = angle % twoPi;
      if (a > Math.PI) a -= twoPi;
      if (a < -Math.PI) a += twoPi;
      return a;
    };
    this.cameraYaw = normalize(this.cameraYaw);
    this.bodyYaw = normalize(this.bodyYaw);
    this.targetYaw = 0;
    this.targetPitch = this.viewMode === 'fps' ? 0 : 0.14;
    this.recoilPitchRad = 0;
    this.recoilYawRad = 0;
    this.sprayShotIndex = 0;
  }

  private resolveMovementInput(): { strafe: number; forward: number } {
    let keyStrafe = 0;
    let keyForward = 0;

    if (this.keysPressed.has('KeyW') || this.keysPressed.has('ArrowUp')) keyForward += 1;
    if (this.keysPressed.has('KeyS') || this.keysPressed.has('ArrowDown')) keyForward -= 1;
    if (this.keysPressed.has('KeyD') || this.keysPressed.has('ArrowRight')) keyStrafe += 1;
    if (this.keysPressed.has('KeyA') || this.keysPressed.has('ArrowLeft')) keyStrafe -= 1;

    const strafe = THREE.MathUtils.clamp(keyStrafe + this.joyInput.joyX, -1, 1);
    const forward = THREE.MathUtils.clamp(keyForward + this.joyInput.joyY, -1, 1);
    return { strafe, forward };
  }

  private getMoveModeLabel(strafe: number, forward: number): TelemetrySnapshot['moveMode'] {
    const absS = Math.abs(strafe);
    const absF = Math.abs(forward);
    if (absS < 0.08 && absF < 0.08) return 'Đứng yên';
    if (absS > 0.25 && absF > 0.25) return 'Di chuyển chéo';
    if (absF >= absS) return forward >= 0 ? 'Tiến tới' : 'Đi lùi';
    return strafe >= 0 ? 'Đi ngang phải' : 'Đi ngang trái';
  }

  private updateCameraTransform(dt: number, moveFactor: number): void {
    const yawBlend = this.viewMode === 'fps' ? Math.min(34 * dt, 1) : Math.min(24 * dt, 1);
    const bodyBlend = Math.min(18 * dt, 1);

    this.cameraYaw += (this.targetYaw - this.cameraYaw) * yawBlend;
    this.cameraPitch += (this.targetPitch - this.cameraPitch) * yawBlend;

    // Nội suy tầm mắt khi đứng <-> ngồi (Ctrl/C)
    const targetEyeHeight = this.isCrouchingActive ? CROUCH_EYE_HEIGHT : STAND_EYE_HEIGHT;
    this.currentEyeHeight += (targetEyeHeight - this.currentEyeHeight) * Math.min(14 * dt, 1);

    // Nội suy FOV phóng to khi nhắm (ADS)
    const targetFov = this.isAiming
      ? this.weapon.adsFov
      : this.viewMode === 'fps'
      ? this.baseFpsFov
      : 56;
    if (Math.abs(this.currentFov - targetFov) > 0.05) {
      this.currentFov += (targetFov - this.currentFov) * Math.min(16 * dt, 1);
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    // Hồi tâm dần khi ngừng bắn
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

  private emitTelemetryNow(strafe = 0, forward = 0): void {
    if (!this.onTelemetry) return;
    const headingDeg =
      ((Math.round(-THREE.MathUtils.radToDeg(this.cameraYaw)) % 360) + 360) % 360;
    const { visualSpreadPx } = this.computeShotSpreadDeg();
    const reloadProgress = this.isReloading
      ? 1 - Math.max(0, this.reloadTimer) / this.weapon.reloadSeconds
      : 0;

    this.onTelemetry({
      yawDeg: headingDeg,
      pitchDeg: Math.round(THREE.MathUtils.radToDeg(this.cameraPitch)),
      posX: Number(this.character.root.position.x.toFixed(1)),
      posZ: Number(this.character.root.position.z.toFixed(1)),
      hitsCount: this.hitsCount,
      shotsFired: this.shotsFired,
      ammoInMag: this.ammoInMag,
      magazineSize: this.weapon.magazineSize,
      isReloading: this.isReloading,
      reloadProgress,
      sprayIndex: this.sprayShotIndex,
      crosshairSpreadPx: visualSpreadPx,
      dummyHasArmor: this.dummyHasArmor,
      isCrouching: this.isCrouchingActive,
      isWalking: this.isWalkingActive,
      isAiming: this.isAiming,
      isAirborne: !this.isGrounded,
      isMoving: this.currentMoveFactor > 0.08,
      makingFootstepNoise: this.makingFootstepNoise,
      isMuted: this.sound.muted,
      lastHit: this.lastHit,
      lastHitTimestamp: this.lastHitTimestamp,
      viewMode: this.viewMode,
      moveMode: this.getMoveModeLabel(strafe, forward)
    });
  }

  private stepSimulation(dt: number): void {
    const shiftHeld =
      this.keysPressed.has('ShiftLeft') || this.keysPressed.has('ShiftRight');
    const ctrlOrCHeld =
      this.keysPressed.has('ControlLeft') ||
      this.keysPressed.has('ControlRight') ||
      this.keysPressed.has('KeyC');

    this.isWalkingActive = shiftHeld || this.manualWalkToggle;
    this.isCrouchingActive = ctrlOrCHeld || this.manualCrouchToggle;

    const { strafe, forward } = this.resolveMovementInput();
    const rawMag = Math.hypot(strafe, forward);
    const moveFactor = Math.min(1, rawMag);
    this.currentMoveFactor = moveFactor;

    // Vật lý nhảy (Space) & trọng lực
    if (!this.isGrounded) {
      this.playerY += this.verticalVel * dt;
      this.verticalVel -= GRAVITY * dt;
      if (this.playerY <= 0) {
        this.playerY = 0;
        this.verticalVel = 0;
        this.isGrounded = true;
        if (!this.isWalkingActive && !this.isCrouchingActive) {
          this.sound.playFootstep();
        }
      }
    }
    this.character.root.position.y = this.playerY;

    const isMoving = moveFactor > 0.08;
    // Chỉ gây tiếng bước chân khi đang chạm đất & chạy bình thường
    this.makingFootstepNoise =
      this.isGrounded && isMoving && !this.isWalkingActive && !this.isCrouchingActive;

    if (this.makingFootstepNoise) {
      this.footstepTimer -= dt;
      if (this.footstepTimer <= 0) {
        this.sound.playFootstep();
        this.footstepTimer = 0.34;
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

      let stanceSpeed = RUN_SPEED;
      if (this.isCrouchingActive) {
        stanceSpeed *= CROUCH_SPEED_MULTIPLIER;
      } else if (this.isWalkingActive) {
        stanceSpeed *= WALK_SPEED_MULTIPLIER;
      }

      const speedForward = normF >= 0 ? stanceSpeed : stanceSpeed * BACKPEDAL_MULTIPLIER;
      const speedStrafe = stanceSpeed * STRAFE_MULTIPLIER;

      const vx = fwdX * normF * speedForward + rightX * normS * speedStrafe;
      const vz = fwdZ * normF * speedForward + rightZ * normS * speedStrafe;

      let nextX = THREE.MathUtils.clamp(
        this.character.root.position.x + vx * dt,
        BAY_MIN_X,
        BAY_MAX_X
      );
      let nextZ = THREE.MathUtils.clamp(
        this.character.root.position.z + vz * dt,
        BAY_MIN_Z,
        BAY_MAX_Z
      );

      const charRadius = 0.55;
      for (const obs of this.obstacles) {
        const dx = nextX - obs.x;
        const dz = nextZ - obs.z;
        const dist = Math.hypot(dx, dz);
        const minDist = charRadius + obs.radius;
        if (dist < minDist && dist > 0.0001) {
          const push = (minDist - dist) / dist;
          nextX = THREE.MathUtils.clamp(nextX + dx * push, BAY_MIN_X, BAY_MAX_X);
          nextZ = THREE.MathUtils.clamp(nextZ + dz * push, BAY_MIN_Z, BAY_MAX_Z);
        }
      }

      this.character.root.position.x = nextX;
      this.character.root.position.z = nextZ;
    }

    this.updateCameraTransform(dt, moveFactor);

    if (this.isReloading) {
      this.reloadTimer -= dt;
      const reloadProgress = 1 - Math.max(0, this.reloadTimer) / this.weapon.reloadSeconds;
      if (reloadProgress >= 0.68 && !this.reloadBoltSoundPlayed) {
        this.reloadBoltSoundPlayed = true;
        this.sound.playReloadComplete();
      }
      if (this.reloadTimer <= 0) {
        this.isReloading = false;
        this.ammoInMag = this.weapon.magazineSize;
        this.sprayShotIndex = 0;
        this.recoilPitchRad = 0;
        this.recoilYawRad = 0;
      }
    }

    // Vết đạn trên tường & địa hình mờ dần rồi tự xóa sau 5 giây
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

    if (this.fireCooldown > 0) {
      this.fireCooldown -= dt;
    }
    if (this.isFiring && !this.isReloading && this.fireCooldown <= 0) {
      this.fireSingleShot();
      this.fireCooldown = 60 / this.weapon.rpm;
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

    for (const dummy of this.dummies) {
      dummy.update(dt);
    }

    this.shadowDisc.position.x = this.character.root.position.x;
    this.shadowDisc.position.z = this.character.root.position.z;
    const airShadowScale = THREE.MathUtils.clamp(1 - this.playerY * 0.25, 0.45, 1);
    this.shadowDisc.scale.set(airShadowScale, airShadowScale, 1);

    const reloadProgress = this.isReloading
      ? 1 - Math.max(0, this.reloadTimer) / this.weapon.reloadSeconds
      : 0;

    if (this.viewMode === 'fps') {
      this.fpsViewmodel.update(
        dt,
        moveFactor,
        this.isAiming,
        this.isCrouchingActive,
        reloadProgress,
        !this.isGrounded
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

    this.telemetryCooldown -= dt;
    if (this.onTelemetry && this.telemetryCooldown <= 0) {
      this.telemetryCooldown = 0.06;
      this.emitTelemetryNow(strafe, forward);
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
    this.dummies.forEach((d) => d.dispose());
    disposeGroupResources(this.worldGroup);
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
