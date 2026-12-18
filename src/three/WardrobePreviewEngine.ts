import * as THREE from 'three';
import { CharacterModel } from './character/CharacterModel';
import { disposeGroupResources } from './character/materials';
import type { SoldierPaletteId, SoldierVariantId } from './character/TacticalSoldier';
import type { CharacterAppearance } from './character/types';
import type { WeaponId } from './weapons/weaponConfigs';

export type LobbyPreviewMotion = 'idle' | 'walk' | 'run';

export interface WardrobePreviewOptions {
  /** Nền trong suốt để hiển thị đè lên backdrop của sảnh chờ. */
  transparent?: boolean;
  /** Bật bệ đứng phát sáng cyan, trang bị súng và bố cục camera kiểu sảnh chờ. */
  lobbyStyle?: boolean;
  /** Mẫu nhân vật ban đầu (seal / swat / nomad / shadow). */
  variant?: SoldierVariantId;
  /** Bảng màu ban đầu (neutral / ally / enemy). */
  palette?: SoldierPaletteId;
  /** Có trang bị vũ khí khi xem trước không. */
  equipWeapon?: boolean;
  /** Vũ khí cầm mặc định. */
  weaponId?: WeaponId;
}

/**
 * Engine xem trước nhân vật 3D cho trang Tủ Đồ (/wardrobe) và Sảnh Chờ (/).
 * Cho phép xoay 360 độ quanh nhân vật để kiểm tra mặt trước, mặt sau, tóc, áo, quần.
 */
export class WardrobePreviewEngine {
  private container: HTMLElement;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private character: CharacterModel;
  private pedestalGroup = new THREE.Group();
  private glowRings: THREE.Mesh[] = [];
  private lobbyStyle: boolean;
  private previewMotion: LobbyPreviewMotion = 'idle';
  private previewAiming = false;
  private currentAppearance: CharacterAppearance;
  private currentVariant: SoldierVariantId;
  private currentPalette: SoldierPaletteId;
  private currentEquipWeapon: boolean;
  private currentWeaponId: WeaponId;
  private elapsed = 0;

  private clock = new THREE.Clock();
  private rafId: number | null = null;
  private disposed = false;

  // Mặc định nhìn vào mặt trước (-Z của nhân vật)
  private orbitYaw = Math.PI;
  private targetOrbitYaw = Math.PI;
  private orbitPitch = 0.16;

  constructor(
    container: HTMLElement,
    initialAppearance: CharacterAppearance,
    options?: WardrobePreviewOptions
  ) {
    this.container = container;
    this.lobbyStyle = Boolean(options?.lobbyStyle);
    const transparent = Boolean(options?.transparent);
    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    this.scene = new THREE.Scene();
    if (!transparent) {
      this.scene.background = new THREE.Color(0x0f172a);
    }

    this.camera = new THREE.PerspectiveCamera(this.lobbyStyle ? 38 : 42, width / height, 0.1, 40);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: transparent,
      powerPreference: 'high-performance'
    });
    if (transparent) {
      this.renderer.setClearColor(0x000000, 0);
    }
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    const ambient = new THREE.AmbientLight(0xffffff, this.lobbyStyle ? 0.88 : 0.75);
    const keyLight = new THREE.DirectionalLight(this.lobbyStyle ? 0xf0f9ff : 0xffffff, 1.25);
    keyLight.position.set(4, 7, -6);
    const rimLight = new THREE.DirectionalLight(0x38bdf8, this.lobbyStyle ? 1.15 : 0.55);
    rimLight.position.set(-4, 4, 5);
    this.scene.add(ambient, keyLight, rimLight);

    if (this.lobbyStyle) {
      const warmFill = new THREE.DirectionalLight(0xfbbf24, 0.32);
      warmFill.position.set(6, 3, 4);
      this.scene.add(warmFill);

      // Bệ đứng đa tầng phát sáng xanh cyan kiểu sảnh chờ FPS
      const baseOuter = new THREE.Mesh(
        new THREE.CylinderGeometry(1.38, 1.56, 0.16, 36),
        new THREE.MeshLambertMaterial({ color: 0x0f172a })
      );
      baseOuter.position.y = -0.1;
      const baseInner = new THREE.Mesh(
        new THREE.CylinderGeometry(1.06, 1.16, 0.08, 36),
        new THREE.MeshLambertMaterial({ color: 0x1e293b })
      );
      baseInner.position.y = -0.02;

      const outerRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.24, 0.028, 10, 48),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
      );
      outerRing.rotation.x = Math.PI / 2;
      outerRing.position.y = -0.01;

      const innerRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.88, 0.022, 10, 42),
        new THREE.MeshBasicMaterial({ color: 0x7dd3fc })
      );
      innerRing.rotation.x = Math.PI / 2;
      innerRing.position.y = 0.025;

      const coreGlow = new THREE.Mesh(
        new THREE.CircleGeometry(1.02, 36),
        new THREE.MeshBasicMaterial({
          color: 0x0ea5e9,
          transparent: true,
          opacity: 0.24,
          depthWrite: false
        })
      );
      coreGlow.rotation.x = -Math.PI / 2;
      coreGlow.position.y = 0.022;

      const haloGlow = new THREE.Mesh(
        new THREE.RingGeometry(1.28, 1.95, 42),
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.16,
          side: THREE.DoubleSide,
          depthWrite: false
        })
      );
      haloGlow.rotation.x = -Math.PI / 2;
      haloGlow.position.y = -0.14;

      this.glowRings.push(coreGlow, haloGlow);
      this.pedestalGroup.add(baseOuter, baseInner, outerRing, innerRing, coreGlow, haloGlow);
      this.orbitYaw = Math.PI + 0.18;
      this.targetOrbitYaw = Math.PI + 0.18;
      this.orbitPitch = 0.12;
    } else {
      const pedestal = new THREE.Mesh(
        new THREE.CylinderGeometry(1.15, 1.25, 0.16, 28),
        new THREE.MeshLambertMaterial({ color: 0x1e293b })
      );
      pedestal.position.y = -0.08;
      this.pedestalGroup.add(pedestal);
    }
    this.scene.add(this.pedestalGroup);

    this.currentAppearance = { ...initialAppearance };
    this.currentVariant = options?.variant ?? 'seal';
    this.currentPalette = options?.palette ?? 'neutral';
    this.currentEquipWeapon = options?.equipWeapon ?? this.lobbyStyle;
    this.currentWeaponId = options?.weaponId ?? 'phantom';

    this.character = new CharacterModel(this.currentAppearance, {
      equipWeapon: this.currentEquipWeapon,
      weaponId: this.currentWeaponId,
      palette: this.currentPalette,
      variant: this.currentVariant
    });
    this.scene.add(this.character.root);

    window.addEventListener('resize', this.handleResize);
    this.startLoop();
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = Math.max(this.container.clientWidth, 1);
    const h = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  public setAppearance(appearance: CharacterAppearance): void {
    this.currentAppearance = { ...appearance };
    this.character.applyAppearance(appearance);
  }

  public setOperator(variant: SoldierVariantId, palette?: SoldierPaletteId): void {
    const nextPalette = palette ?? this.currentPalette;
    if (variant === this.currentVariant && nextPalette === this.currentPalette) return;
    this.currentVariant = variant;
    this.currentPalette = nextPalette;
    this.scene.remove(this.character.root);
    this.character.dispose();
    this.character = new CharacterModel(this.currentAppearance, {
      equipWeapon: this.currentEquipWeapon,
      weaponId: this.currentWeaponId,
      palette: this.currentPalette,
      variant: this.currentVariant
    });
    this.scene.add(this.character.root);
  }

  public setWeapon(weaponId: WeaponId): void {
    this.currentWeaponId = weaponId;
    if (this.currentEquipWeapon) {
      this.character.setWeapon(weaponId);
    }
  }

  public setAiming(aiming: boolean): void {
    this.previewAiming = aiming;
  }

  public setMotion(motion: LobbyPreviewMotion): void {
    this.previewMotion = motion;
  }

  public rotatePreview(deltaX: number, deltaY: number): void {
    this.targetOrbitYaw -= deltaX * 0.01;
    this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + deltaY * 0.006, -0.15, 0.65);
  }

  public faceFront(): void {
    this.targetOrbitYaw = Math.PI;
    this.orbitPitch = 0.16;
  }

  public faceBack(): void {
    this.targetOrbitYaw = 0;
    this.orbitPitch = 0.16;
  }

  private startLoop(): void {
    const animate = () => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(animate);
      const dt = Math.min(this.clock.getDelta(), 0.05);
      this.elapsed += dt;

      if (this.lobbyStyle && this.glowRings.length === 2) {
        const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 2.4);
        (this.glowRings[0].material as THREE.MeshBasicMaterial).opacity = 0.18 + pulse * 0.12;
        (this.glowRings[1].material as THREE.MeshBasicMaterial).opacity = 0.11 + pulse * 0.09;
      }

      this.orbitYaw += (this.targetOrbitYaw - this.orbitYaw) * Math.min(12 * dt, 1);
      const dist = this.lobbyStyle ? 4.85 : 4.3;
      const targetY = this.lobbyStyle ? 1.32 : 1.4;
      const targetX = this.lobbyStyle ? -0.32 : 0;

      this.camera.position.set(
        targetX + Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * dist,
        targetY + Math.sin(this.orbitPitch) * dist,
        Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * dist
      );
      this.camera.lookAt(targetX, targetY, 0);

      const isWalk = this.previewMotion === 'walk';
      const isRun = this.previewMotion === 'run';
      this.character.updateAnimation({
        dt,
        strafeInput: 0,
        forwardInput: isWalk || isRun ? 1 : 0,
        moveSpeedFactor: isRun ? 1.0 : isWalk ? 0.5 : 0,
        isWalking: isWalk,
        isAiming: this.previewAiming,
        aimPitch: 0,
        headYawOffset: 0
      });

      this.renderer.render(this.scene, this.camera);
    };
    animate();
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.character.dispose();
    disposeGroupResources(this.pedestalGroup);
    this.glowRings = [];
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
