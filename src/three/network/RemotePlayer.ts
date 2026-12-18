import * as THREE from 'three';
import type { RemotePlayerSyncState } from '../../network/onlineClient';
import { loadSavedAppearance } from '../../state/appearanceStore';
import { CharacterModel } from '../character/CharacterModel';
import {
  pickRandomSoldierVariant,
  type SoldierPaletteId,
  type SoldierVariantId
} from '../character/TacticalSoldier';
import type { CharacterAppearance } from '../character/types';
import type { HitboxZone, WeaponId } from '../weapons/weaponConfigs';

export class RemotePlayer {
  public readonly id: string;
  public name: string;
  public team: 'ally' | 'enemy';
  public readonly appearance: CharacterAppearance;
  public readonly model: CharacterModel;
  public readonly group: THREE.Group;

  public hp = 100;
  public maxHp = 100;
  public armor = 50;
  public maxArmor = 50;
  public alive = true;
  public corpseSpawnedForDeath = false;
  public steppedThisTick = false;
  public weaponId: WeaponId = 'classic';

  private stepDistAccum = 0;

  private targetPos = new THREE.Vector3();
  private targetYaw = 0;
  private targetPitch = 0;
  private targetCrouch = false;
  private hasInitialSync = false;

  constructor(
    id: string,
    name: string,
    team: 'ally' | 'enemy',
    appearance?: CharacterAppearance | null,
    paletteOverride?: SoldierPaletteId,
    variant?: SoldierVariantId
  ) {
    this.id = id;
    this.name = name;
    this.team = team;
    this.appearance = appearance ? { ...appearance } : loadSavedAppearance();
    let idHash = 0;
    for (let i = 0; i < id.length; i++) idHash = (idHash * 31 + id.charCodeAt(i)) | 0;
    this.model = new CharacterModel(this.appearance, {
      palette: paletteOverride ?? (team === 'ally' ? 'ally' : 'enemy'),
      variant: variant ?? pickRandomSoldierVariant(idHash)
    });
    this.group = this.model.root;
    this.tagHitboxes();
  }

  private tagHitboxes(): void {
    const tagZone = (obj: THREE.Object3D, zone: HitboxZone) => {
      obj.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.userData.hitboxZone = zone;
          child.userData.remotePlayer = this;
        }
      });
    };

    tagZone(this.model.upperBody, 'chest');
    tagZone(this.model.leftArmPivot, 'arm');
    tagZone(this.model.rightArmPivot, 'arm');
    tagZone(this.model.leftLegPivot, 'leg');
    tagZone(this.model.rightLegPivot, 'leg');
    // Tag head last so it overrides upperBody chest tag on head meshes
    tagZone(this.model.headPivot, 'head');

    // Không tính model súng đang cầm là hitbox 'arm' kẻo che mất ngực/đầu làm giảm sát thương
    this.model.weaponMount.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        delete child.userData.hitboxZone;
        delete child.userData.remotePlayer;
        child.userData.isDecorativeTrim = true;
      }
    });
  }

  public applySyncState(state: RemotePlayerSyncState): void {
    const wasAlive = this.alive;
    this.targetPos.set(state.x, state.y, state.z);
    this.targetYaw = state.yaw;
    this.targetPitch = state.pitch;
    this.targetCrouch = state.isCrouching;
    this.hp = state.hp;
    this.armor = state.armor;
    this.alive = state.alive;
    this.team = state.team;

    if (state.weaponId !== this.weaponId) {
      this.weaponId = state.weaponId;
      this.model.setWeapon(state.weaponId);
      this.tagHitboxes();
    }

    // Snap vị trí ngay khi mới vào, khi hồi sinh, hoặc khi dịch chuyển quá xa (> 6m) để không bị bay/teleport dọc map
    if (!wasAlive && state.alive) {
      this.corpseSpawnedForDeath = false;
    }
    if (!this.hasInitialSync || (!wasAlive && state.alive) || this.group.position.distanceTo(this.targetPos) > 6) {
      this.hasInitialSync = true;
      this.group.position.copy(this.targetPos);
      this.group.rotation.y = this.targetYaw;
    }

    this.group.visible = this.alive;
  }

  public update(dt: number): void {
    this.steppedThisTick = false;
    if (!this.hasInitialSync || !this.alive) return;

    const prevX = this.group.position.x;
    const prevZ = this.group.position.z;

    const blend = Math.min(1, dt * 16);
    this.group.position.lerp(this.targetPos, blend);

    // Shortest-angle yaw interpolation
    let diffYaw = this.targetYaw - this.group.rotation.y;
    while (diffYaw > Math.PI) diffYaw -= Math.PI * 2;
    while (diffYaw < -Math.PI) diffYaw += Math.PI * 2;
    this.group.rotation.y += diffYaw * blend;

    const moveDist = Math.hypot(this.group.position.x - prevX, this.group.position.z - prevZ);
    const speedFactor = THREE.MathUtils.clamp(moveDist / Math.max(dt * 6.5, 0.001), 0, 1);
    const isAirborne = this.group.position.y > 0.15;

    if (!isAirborne && moveDist > 0.002 && moveDist < 2.5) {
      this.stepDistAccum += moveDist;
      if (this.stepDistAccum >= 1.85) {
        this.stepDistAccum = 0;
        this.steppedThisTick = true;
      }
    }

    this.model.updateAnimation({
      dt,
      strafeInput: 0,
      forwardInput: speedFactor > 0.05 ? 1 : 0,
      moveSpeedFactor: speedFactor,
      aimPitch: this.targetPitch,
      headYawOffset: 0,
      isCrouching: this.targetCrouch,
      isAirborne,
      reloadProgress: 0
    });
  }

  private currentLod = 0;

  /**
   * Ẩn mô hình súng nhiều chi tiết khi người chơi ở xa (> 40m) để giảm draw call,
   * vẫn giữ nguyên toàn bộ hitbox thân/đầu để bắn chính xác.
   */
  public updateLod(distSq: number): void {
    const nextLod = distSq > 1600 ? 2 : distSq > 1024 ? 1 : 0; // 32m / 40m
    if (nextLod === this.currentLod) return;
    this.currentLod = nextLod;
    const showDetails = nextLod === 0;
    for (let i = 0; i < this.model.detailMeshes.length; i++) {
      this.model.detailMeshes[i].visible = showDetails;
    }
    this.model.weaponMount.visible = nextLod < 2;
  }

  public dispose(): void {
    this.model.dispose();
  }
}
