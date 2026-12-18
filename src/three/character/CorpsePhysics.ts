import * as THREE from 'three';
import { resolveCircleColliders, type MapBounds } from '../maps/NavGrid';
import type { BoxCollider } from '../maps/MapSchema';
import { CharacterModel } from './CharacterModel';
import type { SoldierPaletteId } from './TacticalSoldier';
import type { CharacterAppearance } from './types';

export const CORPSE_LIFETIME_SEC = 2.0;
const CORPSE_FADE_START_SEC = 0.85;
const CORPSE_GRAVITY = 15.0;
const CORPSE_FLOOR_Y = 0.2;

const UP_AXIS = new THREE.Vector3(0, 1, 0);
const TMP_FALL_AXIS = new THREE.Vector3();
const TMP_Q_YAW = new THREE.Quaternion();
const TMP_Q_FALL = new THREE.Quaternion();

export interface KnockbackInit {
  dirX: number;
  dirZ: number;
  velX: number;
  velZ: number;
  velY: number;
}

export function normalizeHorizontalDir(
  dirX?: number,
  dirZ?: number,
  fallbackYaw = 0
): { x: number; z: number } {
  if (typeof dirX === 'number' && typeof dirZ === 'number') {
    const len = Math.hypot(dirX, dirZ);
    if (len > 1e-4) {
      return { x: dirX / len, z: dirZ / len };
    }
  }
  // Fallback: backward relative to facing yaw (facing is -sin(yaw), -cos(yaw))
  return { x: Math.sin(fallbackYaw), z: Math.cos(fallbackYaw) };
}

export function createKnockbackInit(
  dirX?: number,
  dirZ?: number,
  fallbackYaw = 0,
  isHeadshot = false
): KnockbackInit {
  const dir = normalizeHorizontalDir(dirX, dirZ, fallbackYaw);
  const horizSpeed = isHeadshot ? 6.2 : 4.8;
  const upSpeed = isHeadshot ? 2.8 : 2.1;
  return {
    dirX: dir.x,
    dirZ: dir.z,
    velX: dir.x * horizSpeed,
    velZ: dir.z * horizSpeed,
    velY: upSpeed
  };
}

/**
 * Computes a world-space quaternion that keeps the character's facing `yaw`
 * while tilting the body backward onto the bullet travel direction `(dirX, dirZ)`.
 */
export function computeBackwardFallQuaternion(
  yaw: number,
  dirX: number,
  dirZ: number,
  fallProgress: number,
  outQuat: THREE.Quaternion
): void {
  // Rotating +Y around (dirZ, 0, -dirX) by +pi/2 maps +Y directly onto (dirX, 0, dirZ)
  TMP_FALL_AXIS.set(dirZ, 0, -dirX);
  if (TMP_FALL_AXIS.lengthSq() < 1e-6) {
    TMP_FALL_AXIS.set(1, 0, 0);
  } else {
    TMP_FALL_AXIS.normalize();
  }
  TMP_Q_YAW.setFromAxisAngle(UP_AXIS, yaw);
  TMP_Q_FALL.setFromAxisAngle(TMP_FALL_AXIS, (Math.PI / 2) * fallProgress);
  outQuat.copy(TMP_Q_FALL).multiply(TMP_Q_YAW);
}

export function setGroupOpacity(root: THREE.Object3D, opacity: number): void {
  const clamped = THREE.MathUtils.clamp(opacity, 0, 1);
  const isFading = clamped < 0.999;

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat) continue;
      mat.transparent = isFading;
      mat.opacity = clamped;
      mat.depthWrite = !isFading;
    }
  });
}

const CORPSE_BOUNDS: MapBounds = { minX: -120, maxX: 120, minZ: -120, maxZ: 120 };

export function stepCorpseKnockback(
  pos: THREE.Vector3,
  kb: KnockbackInit,
  dt: number,
  colliders: readonly BoxCollider[],
  floorY = CORPSE_FLOOR_Y
): void {
  const damping = Math.exp(-7.2 * dt);
  kb.velX *= damping;
  kb.velZ *= damping;

  const nextX = pos.x + kb.velX * dt;
  const nextZ = pos.z + kb.velZ * dt;
  if (Math.abs(kb.velX) > 0.01 || Math.abs(kb.velZ) > 0.01) {
    const resolved = resolveCircleColliders(nextX, nextZ, 0.42, colliders, CORPSE_BOUNDS);
    pos.x = resolved.x;
    pos.z = resolved.z;
  }

  kb.velY -= CORPSE_GRAVITY * dt;
  pos.y += kb.velY * dt;
  if (pos.y <= floorY) {
    pos.y = floorY;
    kb.velY = 0;
  }
}

export class DetachedCorpse {
  public readonly model: CharacterModel;
  private life = 0;
  private fallProgress = 0;
  private yaw: number;
  private kb: KnockbackInit;
  private baseFloorY: number;

  constructor(
    appearance: CharacterAppearance,
    x: number,
    y: number,
    z: number,
    yaw: number,
    hitDir?: { x: number; z: number },
    isHeadshot = false,
    palette: SoldierPaletteId = 'ally'
  ) {
    this.model = new CharacterModel(appearance, { equipWeapon: false, palette });
    this.model.root.position.set(x, Math.max(0.05, y), z);
    this.yaw = yaw;
    this.baseFloorY = CORPSE_FLOOR_Y;
    this.kb = createKnockbackInit(hitDir?.x, hitDir?.z, yaw, isHeadshot);
    this.model.root.rotation.order = 'YXZ';
    this.model.root.quaternion.setFromAxisAngle(UP_AXIS, yaw);
  }

  public update(dt: number, colliders: readonly BoxCollider[]): boolean {
    this.life += dt;
    this.fallProgress = Math.min(1, this.fallProgress + dt * 6.5);

    stepCorpseKnockback(this.model.root.position, this.kb, dt, colliders, this.baseFloorY);
    computeBackwardFallQuaternion(
      this.yaw,
      this.kb.dirX,
      this.kb.dirZ,
      this.fallProgress,
      this.model.root.quaternion
    );

    if (this.life >= CORPSE_FADE_START_SEC) {
      const fadeT = THREE.MathUtils.clamp(
        (this.life - CORPSE_FADE_START_SEC) / (CORPSE_LIFETIME_SEC - CORPSE_FADE_START_SEC),
        0,
        1
      );
      setGroupOpacity(this.model.root, 1 - fadeT);
    }

    return this.life >= CORPSE_LIFETIME_SEC;
  }

  public dispose(): void {
    this.model.dispose();
  }
}
