import * as THREE from 'three';
import { buildWeaponPart, type WeaponBuild } from '../character/parts/weapon';
import type { BoxCollider, MapBounds } from '../maps/MapSchema';
import { WEAPON_CONFIGS, type WeaponId } from './weaponConfigs';

export type DroppableWeaponSlot = 'sidearm' | 'primary';

export interface DroppedWeaponInit {
  id: string;
  weaponId: WeaponId;
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  rotY?: number;
  ammoInMag: number;
  reserveAmmo: number;
  pickupBlockSec?: number;
}

const GROUND_Y = 0.14;
const DROP_GRAVITY = 18.0;

/**
 * Thực thể vũ khí rơi trên mặt đất (khi bot/người chết hoặc bấm G vứt súng).
 * Sử dụng đúng model 3D buildWeaponPart(weaponId) cùng vòng định vị phát sáng theo ô súng:
 * - Ô 2 (Súng ngắn / sidearm): viền xanh dương nhạt
 * - Ô 3 (Súng dài / primary): viền vàng hổ phách
 */
export class DroppedWeapon {
  public readonly id: string;
  public readonly weaponId: WeaponId;
  public readonly slot: DroppableWeaponSlot;
  public readonly group = new THREE.Group();
  public ammoInMag: number;
  public reserveAmmo: number;
  public pickupBlockTimer: number;

  private weaponBuild: WeaponBuild;
  private weaponPivot = new THREE.Group();
  private ringMesh: THREE.Mesh;
  private ringMat: THREE.MeshBasicMaterial;
  private vx: number;
  private vy: number;
  private vz: number;
  private grounded = false;
  private pulseTime = Math.random() * Math.PI * 2;
  private baseRingColor: number;

  constructor(init: DroppedWeaponInit) {
    this.id = init.id;
    this.weaponId = init.weaponId;
    const cfg = WEAPON_CONFIGS[init.weaponId];
    this.slot = cfg.slot === 'sidearm' ? 'sidearm' : 'primary';
    this.ammoInMag = init.ammoInMag;
    this.reserveAmmo = init.reserveAmmo;
    this.pickupBlockTimer = init.pickupBlockSec ?? 0;

    this.vx = init.vx ?? 0;
    this.vy = init.vy ?? 1.8;
    this.vz = init.vz ?? 0;

    this.group.position.set(init.x, Math.max(GROUND_Y, init.y), init.z);

    this.weaponBuild = buildWeaponPart(init.weaponId);
    // Phóng nhẹ 1.25x & đặt nằm ngang trên mặt đất cho dễ quan sát & nhặt
    this.weaponBuild.group.scale.setScalar(1.25);
    this.weaponBuild.group.rotation.set(0, 0, Math.PI / 2);
    this.weaponPivot.rotation.y = init.rotY ?? Math.random() * Math.PI * 2;
    this.weaponPivot.add(this.weaponBuild.group);
    this.group.add(this.weaponPivot);

    this.baseRingColor = this.slot === 'primary' ? 0xfbbf24 : 0x38bdf8;
    this.ringMat = new THREE.MeshBasicMaterial({
      color: this.baseRingColor,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide
    });
    const ringGeo = new THREE.RingGeometry(0.42, 0.52, 24);
    this.ringMesh = new THREE.Mesh(ringGeo, this.ringMat);
    this.ringMesh.rotation.x = -Math.PI / 2;
    this.ringMesh.position.y = -GROUND_Y + 0.03;
    this.group.add(this.ringMesh);
  }

  public setHighlighted(highlighted: boolean): void {
    if (highlighted) {
      this.ringMat.color.setHex(0x4ade80);
      this.ringMat.opacity = 0.92;
      this.ringMesh.scale.setScalar(1.18);
    } else {
      this.ringMat.color.setHex(this.baseRingColor);
      this.ringMat.opacity = 0.48 + Math.sin(this.pulseTime * 3.2) * 0.14;
      this.ringMesh.scale.setScalar(1.0);
    }
  }

  public update(dt: number, colliders: readonly BoxCollider[], bounds: MapBounds): void {
    this.pulseTime += dt;
    if (this.pickupBlockTimer > 0) {
      this.pickupBlockTimer = Math.max(0, this.pickupBlockTimer - dt);
    }

    if (!this.grounded) {
      const nextX = THREE.MathUtils.clamp(
        this.group.position.x + this.vx * dt,
        bounds.minX + 0.4,
        bounds.maxX - 0.4
      );
      const nextZ = THREE.MathUtils.clamp(
        this.group.position.z + this.vz * dt,
        bounds.minZ + 0.4,
        bounds.maxZ - 0.4
      );

      // Chặn súng vứt xuyên vào tường/thùng
      let blockedX = false;
      let blockedZ = false;
      const r = 0.35;
      for (let i = 0; i < colliders.length; i++) {
        const b = colliders[i];
        if (
          nextX > b.minX - r &&
          nextX < b.maxX + r &&
          this.group.position.z > b.minZ - r &&
          this.group.position.z < b.maxZ + r
        ) {
          blockedX = true;
        }
        if (
          this.group.position.x > b.minX - r &&
          this.group.position.x < b.maxX + r &&
          nextZ > b.minZ - r &&
          nextZ < b.maxZ + r
        ) {
          blockedZ = true;
        }
      }

      if (!blockedX) {
        this.group.position.x = nextX;
      } else {
        this.vx *= -0.35;
      }
      if (!blockedZ) {
        this.group.position.z = nextZ;
      } else {
        this.vz *= -0.35;
      }

      this.vy -= DROP_GRAVITY * dt;
      this.group.position.y += this.vy * dt;
      this.weaponPivot.rotation.y += dt * 2.4;

      if (this.group.position.y <= GROUND_Y) {
        this.group.position.y = GROUND_Y;
        if (Math.abs(this.vy) > 1.8) {
          this.vy = -this.vy * 0.25;
          this.vx *= 0.45;
          this.vz *= 0.45;
        } else {
          this.vx = 0;
          this.vy = 0;
          this.vz = 0;
          this.grounded = true;
        }
      }
    }

    // Giữ vòng chỉ thị luôn nằm sát mặt đất kể cả lúc súng đang rơi
    this.ringMesh.position.y = 0.03 - this.group.position.y;
  }

  public dispose(): void {
    this.weaponBuild.dispose();
    this.ringMesh.geometry.dispose();
    this.ringMat.dispose();
    this.group.clear();
  }
}
