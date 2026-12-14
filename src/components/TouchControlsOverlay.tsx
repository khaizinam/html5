import React, { useEffect, useRef, useState } from 'react';
import type { TelemetrySnapshot } from '../three/ArenaEngine';
import { WEAPON_CONFIGS, type WeaponSlot } from '../three/weapons/weaponConfigs';
import { VirtualJoystick } from './VirtualJoystick';

interface TouchControlsOverlayProps {
  telemetry: TelemetrySnapshot;
  onJoystickChange: (x: number, y: number) => void;
  onFireChange: (active: boolean) => void;
  onRotateCamera: (dx: number, dy: number) => void;
  onSecondaryAction: () => void;
  onJump: () => void;
  onReload: () => void;
  onToggleCrouch: () => void;
  onToggleWalk: () => void;
  onEquipSlot: (slot: WeaponSlot) => void;
  onDropWeapon: () => void;
  onPickupWeapon: () => void;
  onToggleViewMode: () => void;
}

export const TouchControlsOverlay: React.FC<TouchControlsOverlayProps> = ({
  telemetry,
  onJoystickChange,
  onFireChange,
  onRotateCamera,
  onSecondaryAction,
  onJump,
  onReload,
  onToggleCrouch,
  onToggleWalk,
  onEquipSlot,
  onDropWeapon,
  onPickupWeapon,
  onToggleViewMode
}) => {
  const firePointerId = useRef<number | null>(null);
  const lastFirePos = useRef({ x: 0, y: 0 });
  const onFireChangeRef = useRef(onFireChange);
  const [isFirePressed, setIsFirePressed] = useState(false);

  useEffect(() => {
    onFireChangeRef.current = onFireChange;
  }, [onFireChange]);

  useEffect(() => {
    return () => {
      onFireChangeRef.current(false);
    };
  }, []);

  const weaponCfg = WEAPON_CONFIGS[telemetry.weaponId];
  const altBurstCount = weaponCfg.altFireBurstCount ?? 0;
  const hasSecondaryAction = telemetry.canAim || altBurstCount > 0 || telemetry.isMelee;
  const canReload =
    !telemetry.isMelee &&
    !telemetry.isReloading &&
    telemetry.ammoInMag < telemetry.magazineSize &&
    (telemetry.isInfiniteAmmo || telemetry.reserveAmmo > 0);

  const ammoText = telemetry.isMelee
    ? 'DAO'
    : telemetry.isReloading
    ? 'NẠP...'
    : telemetry.isInfiniteAmmo
    ? `${telemetry.ammoInMag}/∞`
    : `${telemetry.ammoInMag}/${telemetry.reserveAmmo}`;

  const handleFirePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    if (firePointerId.current !== null) return;
    firePointerId.current = e.pointerId;
    lastFirePos.current = { x: e.clientX, y: e.clientY };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable
    }
    setIsFirePressed(true);
    onFireChange(true);
  };

  const handleFirePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (firePointerId.current !== e.pointerId) return;
    const dx = e.clientX - lastFirePos.current.x;
    const dy = e.clientY - lastFirePos.current.y;
    lastFirePos.current = { x: e.clientX, y: e.clientY };
    if (dx !== 0 || dy !== 0) {
      onRotateCamera(dx, dy);
    }
  };

  const finishFirePointer = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (firePointerId.current !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    firePointerId.current = null;
    setIsFirePressed(false);
    onFireChange(false);
  };

  const handleFireLostCapture = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (firePointerId.current !== e.pointerId) return;
    firePointerId.current = null;
    setIsFirePressed(false);
    onFireChange(false);
  };

  const triggerInstantAction = (
    e: React.PointerEvent<HTMLButtonElement>,
    action: () => void
  ) => {
    e.stopPropagation();
    e.preventDefault();
    action();
  };

  return (
    <div className="touch-overlay" onContextMenu={(e) => e.preventDefault()}>
      {/* TRÁI DƯỚI: Đi nhẹ / Ngồi + Joystick di chuyển */}
      <div
        className="touch-left-cluster"
        onPointerDown={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div className="touch-stance-row">
          <button
            type="button"
            className={`tactical-btn touch-action-btn ${telemetry.isWalking ? 'active' : ''}`}
            onPointerDown={(e) => triggerInstantAction(e, onToggleWalk)}
          >
            Đi nhẹ
          </button>
          <button
            type="button"
            className={`tactical-btn touch-action-btn ${telemetry.isCrouching ? 'active' : ''}`}
            onPointerDown={(e) => triggerInstantAction(e, onToggleCrouch)}
          >
            Ngồi
          </button>
        </div>
        <VirtualJoystick onChange={onJoystickChange} outerRadius={62} />
      </div>

      {/* GIỮA DƯỚI: Máu / Giáp / Đạn / Tiền & Chuyển vũ khí nhanh */}
      <div
        className="touch-center-cluster"
        onPointerDown={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div className="touch-status-bar">
          <span style={{ color: '#86efac', fontWeight: 800 }}>+{telemetry.playerHp}</span>
          <span
            style={{
              color: telemetry.playerArmor > 0 ? '#7dd3fc' : 'rgba(226, 232, 240, 0.5)',
              fontWeight: 800
            }}
          >
            🛡️ {telemetry.playerArmor}
          </span>
          <span style={{ opacity: 0.35 }}>|</span>
          <span
            style={{
              color: !telemetry.isMelee && telemetry.ammoInMag <= 5 ? '#fca5a5' : '#f8fafc',
              fontWeight: 900
            }}
          >
            {ammoText}
          </span>
          <span style={{ opacity: 0.35 }}>|</span>
          <span style={{ color: '#fde047', fontWeight: 800 }}>
            {telemetry.mode === 'gungame'
              ? `★${telemetry.gunGamePlayerPoints}đ · LV${telemetry.gunGameLevel}/${telemetry.gunGameMaxLevel}`
              : telemetry.mode === 'awp'
              ? `🎯 ${telemetry.killsCount} mạng`
              : `$${telemetry.creds.toLocaleString()}`}
          </span>
        </div>

        <div className="touch-weapon-bar">
          <button
            type="button"
            className={`touch-slot-btn ${telemetry.activeSlot === 'melee' ? 'active' : ''}`}
            onPointerDown={(e) => triggerInstantAction(e, () => onEquipSlot('melee'))}
          >
            1 · Dao
          </button>
          <button
            type="button"
            disabled={!telemetry.sidearmWeapon}
            className={`touch-slot-btn ${telemetry.activeSlot === 'sidearm' ? 'active' : ''}`}
            onPointerDown={(e) => {
              if (!telemetry.sidearmWeapon) return;
              triggerInstantAction(e, () => onEquipSlot('sidearm'));
            }}
          >
            2 · {telemetry.sidearmWeapon ? WEAPON_CONFIGS[telemetry.sidearmWeapon].name : 'Trống'}
          </button>
          <button
            type="button"
            disabled={!telemetry.primaryWeapon}
            className={`touch-slot-btn ${telemetry.activeSlot === 'primary' ? 'active' : ''}`}
            onPointerDown={(e) => {
              if (!telemetry.primaryWeapon) return;
              triggerInstantAction(e, () => onEquipSlot('primary'));
            }}
          >
            3 · {telemetry.primaryWeapon ? WEAPON_CONFIGS[telemetry.primaryWeapon].name : 'Trống'}
          </button>
          {telemetry.canDropActiveWeapon && (
            <button
              type="button"
              className="touch-slot-btn"
              onPointerDown={(e) => triggerInstantAction(e, onDropWeapon)}
            >
              G · Vứt
            </button>
          )}
          {telemetry.nearbyPickup && (
            <button
              type="button"
              className="touch-slot-btn active"
              onPointerDown={(e) => triggerInstantAction(e, onPickupWeapon)}
            >
              E · {telemetry.nearbyPickup.willSwap ? 'Đổi' : 'Nhặt'} {telemetry.nearbyPickup.weaponName}
            </button>
          )}
        </div>
      </div>

      {/* PHẢI DƯỚI: Cụm nút Bắn (kéo để xoay tâm) + Nhắm/Chùm + Nhảy + Nạp đạn + FPS/TPS */}
      <div
        className="touch-right-cluster"
        onPointerDown={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div className="touch-secondary-grid">
          <button
            type="button"
            className="tactical-btn touch-action-btn"
            onPointerDown={(e) => triggerInstantAction(e, onToggleViewMode)}
          >
            {telemetry.viewMode === 'fps' ? 'FPS' : 'TPS'}
          </button>
          <button
            type="button"
            disabled={!canReload}
            className="tactical-btn touch-action-btn"
            style={!canReload ? { opacity: 0.42 } : undefined}
            onPointerDown={(e) => {
              if (!canReload) return;
              triggerInstantAction(e, onReload);
            }}
          >
            Nạp đạn
          </button>
          {hasSecondaryAction ? (
            <button
              type="button"
              className={`tactical-btn touch-action-btn ${telemetry.isAiming ? 'active' : ''}`}
              onPointerDown={(e) => triggerInstantAction(e, onSecondaryAction)}
            >
              {telemetry.isMelee
                ? 'Đâm 150'
                : altBurstCount > 0
                ? `Chùm ${altBurstCount}`
                : telemetry.isAiming
                ? 'Đang nhắm'
                : 'Nhắm'}
            </button>
          ) : (
            <div />
          )}
          <button
            type="button"
            className="tactical-btn touch-action-btn"
            onPointerDown={(e) => triggerInstantAction(e, onJump)}
          >
            Nhảy
          </button>
        </div>

        <button
          type="button"
          className={`fire-btn touch-fire-btn ${isFirePressed ? 'pressed' : ''}`}
          onPointerDown={handleFirePointerDown}
          onPointerMove={handleFirePointerMove}
          onPointerUp={finishFirePointer}
          onPointerCancel={finishFirePointer}
          onLostPointerCapture={handleFireLostCapture}
          aria-label="Nút bắn và kéo xoay tâm"
        >
          <span>{telemetry.isMelee ? 'CHÉM' : 'BẮN'}</span>
          <span className="touch-fire-sub">Kéo xoay</span>
        </button>
      </div>
    </div>
  );
};
