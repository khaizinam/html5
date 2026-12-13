import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShopModal } from '../components/ShopModal';
import { ArenaEngine, type TelemetrySnapshot } from '../three/ArenaEngine';
import type { CharacterAppearance } from '../three/character/types';
import { WEAPON_CONFIGS } from '../three/weapons/weaponConfigs';

interface ArenaPageProps {
  appearance: CharacterAppearance;
}

export const ArenaPage: React.FC<ArenaPageProps> = ({ appearance }) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ArenaEngine | null>(null);

  const cameraPointerId = useRef<number | null>(null);
  const lastPointer = useRef({ x: 0, y: 0 });
  const wasLockedBeforeShopRef = useRef(false);
  const [isPointerLocked, setIsPointerLocked] = useState(false);
  const [isShopOpen, setIsShopOpen] = useState(false);

  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>({
    yawDeg: 0,
    pitchDeg: 0,
    posX: 0,
    posZ: 13.5,
    hitsCount: 0,
    killsCount: 0,
    shotsFired: 0,
    weaponId: 'classic',
    weaponName: 'Classic',
    weaponWeightKg: 0.9,
    currentMoveSpeedMs: 6.6,
    activeSlot: 'sidearm',
    primaryWeapon: null,
    sidearmWeapon: 'classic',
    meleeWeapon: 'knife',
    creds: 9000,
    playerHp: 100,
    playerMaxHp: 100,
    playerArmor: 0,
    playerMaxArmor: 0,
    armorTier: 'none',
    ammoInMag: 12,
    reserveAmmo: 36,
    magazineSize: 12,
    isMelee: false,
    canAim: false,
    hideHipCrosshair: false,
    hasSniperScope: false,
    isSpinningUp: false,
    spinUpProgress: 1,
    isBoltCycling: false,
    boltCycleProgress: 0,
    isReloading: false,
    reloadProgress: 0,
    sprayIndex: 0,
    crosshairSpreadPx: 5,
    dummyHasArmor: true,
    isCrouching: false,
    isWalking: false,
    isAiming: false,
    isAirborne: false,
    isMoving: false,
    makingFootstepNoise: false,
    isMuted: false,
    lastHit: null,
    lastHitTimestamp: 0,
    viewMode: 'fps',
    moveMode: 'Đứng yên'
  });

  const [hitFlash, setHitFlash] = useState(false);
  const [showHitCard, setShowHitCard] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const engine = new ArenaEngine(el, appearance, setTelemetry);
    engineRef.current = engine;

    return () => {
      if (document.pointerLockElement === viewportRef.current) {
        document.exitPointerLock?.();
      }
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.setAppearance(appearance);
  }, [appearance]);

  const requestLock = () => {
    const vp = viewportRef.current;
    if (!vp || document.pointerLockElement === vp) return;
    try {
      const maybePromise = vp.requestPointerLock?.() as unknown;
      if (maybePromise && typeof (maybePromise as Promise<void>).catch === 'function') {
        (maybePromise as Promise<void>).catch(() => {});
      }
    } catch {
      // Ignore browser rejection if user cancels quickly
    }
  };

  const openShop = () => {
    const currentlyLocked = document.pointerLockElement === viewportRef.current;
    wasLockedBeforeShopRef.current = currentlyLocked;
    if (currentlyLocked) {
      document.exitPointerLock?.();
    }
    engineRef.current?.setShopOpen(true);
    setIsShopOpen(true);
  };

  const closeShop = () => {
    engineRef.current?.setShopOpen(false);
    setIsShopOpen(false);
    if (wasLockedBeforeShopRef.current) {
      wasLockedBeforeShopRef.current = false;
      requestLock();
    }
  };

  // Phím tắt B mở/đóng Shop (và ESC đóng Shop nếu đang mở)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyB' && !e.repeat) {
        e.preventDefault();
        if (isShopOpen) {
          closeShop();
        } else {
          openShop();
        }
      } else if (e.code === 'Escape' && isShopOpen) {
        closeShop();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isShopOpen]);

  useEffect(() => {
    if (!telemetry.lastHitTimestamp) return;
    setHitFlash(true);
    setShowHitCard(true);
    const flashTimer = window.setTimeout(() => setHitFlash(false), 120);
    const cardTimer = window.setTimeout(() => setShowHitCard(false), 2600);
    return () => {
      window.clearTimeout(flashTimer);
      window.clearTimeout(cardTimer);
    };
  }, [telemetry.lastHitTimestamp]);

  useEffect(() => {
    const handlePointerLockChange = () => {
      const locked = document.pointerLockElement === viewportRef.current;
      setIsPointerLocked(locked);
      if (!locked) {
        engineRef.current?.setFiring(false);
        engineRef.current?.setAiming(false);
      }
    };

    const handleLockedMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement !== viewportRef.current) return;
      engineRef.current?.rotateCameraByDelta(e.movementX, e.movementY);
    };

    const handleGlobalMouseUp = (e: MouseEvent) => {
      if (e.button === 0) {
        engineRef.current?.setFiring(false);
      }
    };

    document.addEventListener('pointerlockchange', handlePointerLockChange);
    document.addEventListener('mousemove', handleLockedMouseMove);
    window.addEventListener('mouseup', handleGlobalMouseUp);

    return () => {
      document.removeEventListener('pointerlockchange', handlePointerLockChange);
      document.removeEventListener('mousemove', handleLockedMouseMove);
      window.removeEventListener('mouseup', handleGlobalMouseUp);
    };
  }, []);

  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isShopOpen) return;
    const isLocked = document.pointerLockElement === viewportRef.current;

    if (e.button === 2) {
      e.preventDefault();
      if (!isLocked) {
        requestLock();
      } else {
        engineRef.current?.triggerSecondaryAction();
      }
      return;
    }

    if (isLocked) {
      if (e.button === 0) {
        engineRef.current?.setFiring(true);
      }
      return;
    }

    if (cameraPointerId.current !== null) return;
    cameraPointerId.current = e.pointerId;
    lastPointer.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isShopOpen || document.pointerLockElement === viewportRef.current) return;
    if (cameraPointerId.current !== e.pointerId) return;
    const dx = e.clientX - lastPointer.current.x;
    const dy = e.clientY - lastPointer.current.y;
    lastPointer.current = { x: e.clientX, y: e.clientY };
    engineRef.current?.rotateCameraByDelta(dx, dy);
  };

  const handleViewportPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 0) {
      engineRef.current?.setFiring(false);
    }
    if (cameraPointerId.current !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    cameraPointerId.current = null;
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (isShopOpen) return;
    engineRef.current?.adjustZoom(e.deltaY);
  };

  const gap = Math.min(34, telemetry.crosshairSpreadPx);
  const lastHit = telemetry.lastHit;

  const stanceLabel = telemetry.isAirborne
    ? telemetry.isAiming
      ? 'Nhảy + Nhắm (như đứng)'
      : 'Đang nhảy (tâm loé)'
    : telemetry.isCrouching
    ? 'Ngồi ghì tâm'
    : telemetry.isWalking
    ? 'Đi chậm im lặng'
    : 'Đứng';

  const isSniperScoped =
    telemetry.viewMode === 'fps' &&
    telemetry.hasSniperScope &&
    telemetry.isAiming &&
    !telemetry.isReloading &&
    !telemetry.isBoltCycling &&
    !isShopOpen;

  const showNormalCrosshair =
    !isShopOpen &&
    !telemetry.isReloading &&
    !telemetry.isBoltCycling &&
    !isSniperScoped &&
    (!telemetry.hideHipCrosshair || telemetry.isAiming);

  return (
    <div
      ref={viewportRef}
      className="arena-viewport"
      style={{ cursor: isPointerLocked && !isShopOpen ? 'none' : 'default' }}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={handleViewportPointerDown}
      onPointerMove={handleViewportPointerMove}
      onPointerUp={handleViewportPointerEnd}
      onPointerCancel={handleViewportPointerEnd}
      onWheel={handleWheel}
    >
      {/* Canvas 3D */}
      <div ref={containerRef} style={{ position: 'absolute', inset: 0 }} />

      {/* Ống ngắm Sniper Scope khi bật nhắm Operator */}
      {isSniperScoped && (
        <div className="sniper-scope-overlay">
          <div className="sniper-scope-ring">
            <div className="sniper-scope-line-h" />
            <div className="sniper-scope-line-v" />
            <div className="sniper-scope-dot" />
          </div>
        </div>
      )}

      {/* Viền tối nhẹ khi đang phóng to nhắm (ADS súng thường) */}
      {telemetry.isAiming && !isSniperScoped && !isShopOpen && <div className="ads-vignette" />}

      {/* Tâm ngắm động CS:GO / Valorant (ẩn đối với Operator khi chưa bật nhắm) */}
      {showNormalCrosshair && (
        <div className={`tps-crosshair ${hitFlash ? 'hit' : ''}`}>
          <div className="tps-crosshair-dot" />
          <div
            className="tps-crosshair-tick"
            style={{
              left: '50%',
              top: '50%',
              width: 2,
              height: 8,
              transform: `translate(-50%, calc(-100% - ${gap}px))`
            }}
          />
          <div
            className="tps-crosshair-tick"
            style={{
              left: '50%',
              top: '50%',
              width: 2,
              height: 8,
              transform: `translate(-50%, ${gap}px)`
            }}
          />
          <div
            className="tps-crosshair-tick"
            style={{
              left: '50%',
              top: '50%',
              width: 8,
              height: 2,
              transform: `translate(calc(-100% - ${gap}px), -50%)`
            }}
          />
          <div
            className="tps-crosshair-tick"
            style={{
              left: '50%',
              top: '50%',
              width: 8,
              height: 2,
              transform: `translate(${gap}px, -50%)`
            }}
          />
        </div>
      )}

      {/* Thanh tiến trình nạp đạn / lên đạn khóa nòng */}
      {(telemetry.isReloading || telemetry.isBoltCycling) && !isShopOpen && (
        <div
          className="hud-dark"
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            transform: 'translate(-50%, -50%)',
            zIndex: 16,
            padding: '8px 14px',
            borderRadius: 12,
            minWidth: 170,
            textAlign: 'center',
            pointerEvents: 'none'
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 800, color: '#38bdf8', letterSpacing: '0.04em' }}>
            {telemetry.isReloading
              ? 'ĐANG NẠP ĐẠN...'
              : telemetry.weaponId === 'eagle'
              ? 'KÉO BÚA LỤC QUAY...'
              : 'LÊN ĐẠN KHÓA NÒNG...'}
          </div>
          <div
            style={{
              marginTop: 5,
              height: 5,
              borderRadius: 999,
              background: 'rgba(255, 255, 255, 0.18)',
              overflow: 'hidden'
            }}
          >
            <div
              style={{
                height: '100%',
                width: `${Math.round(
                  (telemetry.isReloading ? telemetry.reloadProgress : telemetry.boltCycleProgress) *
                    100
                )}%`,
                background: '#38bdf8'
              }}
            />
          </div>
        </div>
      )}

      {/* Chi tiết sát thương theo bộ phận, khoảng cách & Giáp nặng của Bot */}
      {showHitCard && lastHit && !isShopOpen && (
        <div
          className="hud-dark"
          style={{
            position: 'absolute',
            left: '50%',
            top: 'calc(50% + 48px)',
            transform: 'translateX(-50%)',
            zIndex: 18,
            padding: '8px 14px',
            borderRadius: 12,
            textAlign: 'center',
            pointerEvents: 'none',
            borderColor: lastHit.isHeadshot ? '#facc15' : 'rgba(248, 113, 113, 0.55)'
          }}
        >
          <div
            style={{
              fontSize: 13,
              fontWeight: 900,
              color: lastHit.isHeadshot ? '#fde047' : '#f87171'
            }}
          >
            {lastHit.isHeadshot ? '💀 HEADSHOT! ' : ''}
            {lastHit.zoneLabel} • -{lastHit.damage} DMG
            {lastHit.armorDamage > 0
              ? ` (${lastHit.hpDamage} Máu + ${lastHit.armorDamage} Giáp)`
              : ''}
          </div>
          <div style={{ fontSize: 11, color: '#cbd5e1', marginTop: 2 }}>
            Cự ly: <b>{lastHit.distanceMeters}m</b> (khung {lastHit.rangeLabel}) •{' '}
            {lastHit.killed
              ? 'HẠ GỤC! (+$300)'
              : `Bot còn: ${lastHit.dummyHp} Máu | ${lastHit.dummyArmor} Giáp`}
          </div>
        </div>
      )}

      {/* HUD Góc Trên */}
      <div
        style={{
          position: 'absolute',
          top: 16,
          left: 16,
          right: 16,
          zIndex: 20,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: 12,
          pointerEvents: 'none',
          flexWrap: 'wrap'
        }}
      >
        <div
          style={{
            display: 'flex',
            gap: 8,
            alignItems: 'center',
            pointerEvents: 'auto',
            flexWrap: 'wrap'
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="btn-pill btn-primary"
            onClick={() => (isShopOpen ? closeShop() : openShop())}
          >
            <span>🛒</span>
            <span>[B] Shop (${telemetry.creds.toLocaleString()})</span>
          </button>
          <Link to="/wardrobe" className="btn-pill btn-secondary">
            <span>👕</span>
            <span>Tủ Đồ</span>
          </Link>
          <button
            type="button"
            className="btn-pill btn-secondary"
            onClick={() => engineRef.current?.toggleViewMode()}
          >
            <span>👁️</span>
            <span>{telemetry.viewMode === 'fps' ? 'FPS' : 'TPS'}</span>
          </button>
          <button
            type="button"
            className="btn-pill btn-secondary"
            onClick={() => engineRef.current?.toggleDummyArmor()}
          >
            <span>🛡️</span>
            <span>{telemetry.dummyHasArmor ? 'Bot: Giáp Nặng' : 'Bot: Không Giáp'}</span>
          </button>
          <button
            type="button"
            className="btn-pill btn-secondary"
            onClick={() => engineRef.current?.toggleMute()}
          >
            <span>{telemetry.isMuted ? '🔇' : '🔊'}</span>
          </button>
          <div
            className="hud-dark"
            style={{
              padding: '8px 14px',
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 700,
              borderColor: isPointerLocked ? '#22c55e' : 'rgba(148, 163, 184, 0.35)',
              color: isPointerLocked ? '#86efac' : '#e2e8f0'
            }}
          >
            {isPointerLocked ? '🔒 Đang khóa chuột (ESC thoát)' : '🖱️ Chuột phải: Khóa chuột'}
          </div>
        </div>

        {/* Thẻ Máu / Giáp / Vũ khí / 3 Slot */}
        <div
          className="hud-card"
          style={{
            borderRadius: 16,
            padding: '10px 14px',
            minWidth: 255,
            pointerEvents: 'auto'
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {/* Máu & Giáp */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'baseline' }}>
              <span style={{ fontSize: 16, fontWeight: 900, color: '#16a34a' }}>
                ❤️ {telemetry.playerHp}
              </span>
              <span
                style={{
                  fontSize: 15,
                  fontWeight: 900,
                  color: telemetry.playerArmor > 0 ? '#0284c7' : '#94a3b8'
                }}
              >
                🛡️ {telemetry.playerArmor}
              </span>
            </div>
            <span style={{ fontSize: 12, fontWeight: 800, color: '#b45309' }}>
              ${telemetry.creds.toLocaleString()}
            </span>
          </div>

          {/* Tên súng & Đạn */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              marginTop: 6,
              paddingTop: 6,
              borderTop: '1px solid rgba(148, 163, 184, 0.28)'
            }}
          >
            <span style={{ fontSize: 13, fontWeight: 800, color: '#0f172a' }}>
              {telemetry.weaponName} {telemetry.isAiming ? '• ZOOM' : ''}
            </span>
            <span
              style={{
                fontSize: 18,
                fontWeight: 900,
                color: !telemetry.isMelee && telemetry.ammoInMag <= 5 ? '#dc2626' : '#0f172a'
              }}
            >
              {telemetry.isMelee
                ? 'CẬN CHIẾN'
                : telemetry.isReloading
                ? 'NẠP...'
                : telemetry.ammoInMag === 0 && telemetry.reserveAmmo === 0
                ? 'HẾT ĐẠN'
                : `${telemetry.ammoInMag} / ${telemetry.reserveAmmo}`}
            </span>
          </div>

          {/* 3 Ô Vũ Khí [1] [2] [3] */}
          <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
            <button
              type="button"
              disabled={!telemetry.primaryWeapon}
              className={`slot-pill ${telemetry.activeSlot === 'primary' ? 'active' : ''}`}
              onClick={() => engineRef.current?.equipSlot('primary')}
              style={{ opacity: telemetry.primaryWeapon ? 1 : 0.45 }}
            >
              [1] {telemetry.primaryWeapon ? WEAPON_CONFIGS[telemetry.primaryWeapon].name : 'Trống'}
            </button>
            <button
              type="button"
              className={`slot-pill ${telemetry.activeSlot === 'sidearm' ? 'active' : ''}`}
              onClick={() => engineRef.current?.equipSlot('sidearm')}
            >
              [2] {WEAPON_CONFIGS[telemetry.sidearmWeapon].name}
            </button>
            <button
              type="button"
              className={`slot-pill ${telemetry.activeSlot === 'melee' ? 'active' : ''}`}
              onClick={() => engineRef.current?.equipSlot('melee')}
            >
              [3] Dao
            </button>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: 12,
              fontSize: 11.5,
              marginTop: 6
            }}
          >
            <span style={{ fontWeight: 700, color: '#475569' }}>
              {stanceLabel} • {telemetry.makingFootstepNoise ? '🔊 Ồn' : '🔇 Im lặng'}
            </span>
            <span style={{ fontWeight: 800, color: '#0284c7' }}>
              {telemetry.weaponWeightKg}kg ({telemetry.currentMoveSpeedMs}m/s)
            </span>
          </div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: 12,
              fontSize: 11.5,
              marginTop: 2
            }}
          >
            <span style={{ fontWeight: 700, color: '#475569' }}>
              Đã trúng: {telemetry.hitsCount} / {telemetry.shotsFired}
            </span>
            <span style={{ fontWeight: 800, color: '#dc2626' }}>
              Hạ: {telemetry.killsCount}
            </span>
          </div>
        </div>
      </div>

      {/* Menu Shop (B) */}
      {isShopOpen && (
        <ShopModal
          creds={telemetry.creds}
          playerHp={telemetry.playerHp}
          playerArmor={telemetry.playerArmor}
          armorTier={telemetry.armorTier}
          primaryWeapon={telemetry.primaryWeapon}
          sidearmWeapon={telemetry.sidearmWeapon}
          onBuyWeapon={(id) => engineRef.current?.buyWeapon(id)}
          onBuyArmor={(tier) => engineRef.current?.buyArmor(tier)}
          onRefillCreds={() => engineRef.current?.refillCreds()}
          onClose={closeShop}
        />
      )}
    </div>
  );
};
