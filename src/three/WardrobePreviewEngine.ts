import * as THREE from 'three';
import { CharacterModel } from './character/CharacterModel';
import { disposeGroupResources } from './character/materials';
import type { CharacterAppearance } from './character/types';

/**
 * Engine xem trước nhân vật 3D cho trang Tủ Đồ (/wardrobe).
 * Cho phép xoay 360 độ quanh nhân vật để kiểm tra mặt trước, mặt sau, tóc, áo, quần.
 */
export class WardrobePreviewEngine {
  private container: HTMLElement;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private character: CharacterModel;
  private pedestal: THREE.Mesh;

  private clock = new THREE.Clock();
  private rafId: number | null = null;
  private disposed = false;

  // Mặc định nhìn vào mặt trước (-Z của nhân vật)
  private orbitYaw = Math.PI;
  private targetOrbitYaw = Math.PI;
  private orbitPitch = 0.16;

  constructor(container: HTMLElement, initialAppearance: CharacterAppearance) {
    this.container = container;
    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0f172a);

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 40);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    const ambient = new THREE.AmbientLight(0xffffff, 0.75);
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.15);
    keyLight.position.set(4, 7, -6);
    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.55);
    rimLight.position.set(-4, 4, 5);
    this.scene.add(ambient, keyLight, rimLight);

    this.pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.25, 0.16, 28),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.25 })
    );
    this.pedestal.position.y = -0.08;
    this.scene.add(this.pedestal);

    this.character = new CharacterModel(initialAppearance);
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
    this.character.applyAppearance(appearance);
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

      this.orbitYaw += (this.targetOrbitYaw - this.orbitYaw) * Math.min(12 * dt, 1);
      const dist = 4.3;
      const targetY = 1.40;

      this.camera.position.set(
        Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * dist,
        targetY + Math.sin(this.orbitPitch) * dist,
        Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * dist
      );
      this.camera.lookAt(0, targetY, 0);

      this.character.updateAnimation({
        dt,
        strafeInput: 0,
        forwardInput: 0,
        moveSpeedFactor: 0,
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
    disposeGroupResources(this.pedestal);
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
