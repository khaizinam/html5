import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShopModal } from '../components/ShopModal';
import { TouchControlsOverlay } from '../components/TouchControlsOverlay';
import {
  clampSensitivity,
  type ControlMode,
  type ControlSettings
} from '../state/controlSettingsStore';
import { ArenaEngine, type GameMode, type TelemetrySnapshot } from '../three/ArenaEngine';
import type { CharacterAppearance } from '../three/character/types';
import { WEAPON_CONFIGS } from '../three/weapons/weaponConfigs';

interface ArenaPageProps {
  appearance: CharacterAppearance;
  mode: GameMode;
  controlSettings: ControlSettings;
  onChangeControlSettings: (next: ControlSettings) => void;
}

function formatTime(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const ArenaPage: React.FC<ArenaPageProps> = ({
  appearance,
  mode,
  controlSettings,
  onChangeControlSettings
}) => {
  const navigate = useNavigate();
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ArenaEngine | null>(null);

  const cameraPointerId = useRef<number | null>(null);
  const lastPointer = useRef({ x: 0, y: 0 });
  const wasLockedBeforeShopRef = useRef(false);
  const intentionalUnlockRef = useRef(false);
  const isPointerLockedRef = useRef(false);
  const isShopOpenRef = useRef(false);
  const isPauseOpenRef = useRef(false);
  const controlModeRef = useRef<ControlMode>(controlSettings.controlMode);
  const matchPhaseRef = useRef(mode === 'match' ? 'BUY_PHASE' : 'PLAYING');
  const [isPointerLocked, setIsPointerLocked] = useState(false);
  const [isShopOpen, setIsShopOpen] = useState(false);
  const [isPauseOpen, setIsPauseOpen] = useState(false);
  const isTouchMode = controlSettings.controlMode === 'touch_joystick';

  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>({
    mode,
    yawDeg: 0,
    pitchDeg: 0,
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
    creds: mode === 'match' ? 800 : 9000,
    playerHp: 100,
    playerMaxHp: 100,
    playerArmor: 0,
    playerMaxArmor: 0,
    armorTier: 'none',
    playerAlive: true,
    damageFlash: false,
    spectatingBotName: null,
    spectatingBotHp: 0,
    spectatingBotArmor: 0,
    ammoInMag: 12,
    reserveAmmo: 36,
    magazineSize: 12,
    isMelee: false,
    canAim: false,
    hideHipCrosshair: false,
    hasSniperScope: false,
    isBoltCycling: false,
    boltCycleProgress: 0,
    isReloading: false,
    reloadProgress: 0,
    crosshairSpreadPx: 5,
    isCrouching: false,
    isWalking: false,
    isAiming: false,
    isAirborne: false,
    makingFootstepNoise: false,
    isMuted: false,
    lastHit: null,
    lastHitTimestamp: 0,
    viewMode: 'fps',
    matchPhase: mode === 'match' ? 'BUY_PHASE' : 'PLAYING',
    roundNumber: 1,
    maxRounds: 5,
    buyTimeLeftSec: mode === 'match' ? 18 : 0,
    roundTimeLeftSec: 120,
    canOpenShop: true,
    paidThisRoundPrimary: 0,
    paidThisRoundSidearm: 0,
    paidThisRoundArmor: 0,
    allyScore: 0,
    enemyScore: 0,
    allyAliveCount: mode === 'match' ? 10 : 1,
    enemyAliveCount: mode === 'match' ? 10 : 6,
    roundWinner: null,
    roundEndReason: '',
    roundRewardCreds: 0
  });

  const [hitFlash, setHitFlash] = useState(false);
  const [showHitCard, setShowHitCard] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const engine = new ArenaEngine(el, appearance, setTelemetry, mode);
    engine.setCameraSensitivity(controlSettings.cameraSensitivity);
    engineRef.current = engine;

    return () => {
      intentionalUnlockRef.current = true;
      if (document.pointerLockElement === viewportRef.current) {
        document.exitPointerLock?.();
      }
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  useEffect(() => {
    engineRef.current?.setAppearance(appearance);
  }, [appearance]);

  useEffect(() => {
    controlModeRef.current = controlSettings.controlMode;
    engineRef.current?.setCameraSensitivity(controlSettings.cameraSensitivity);
  }, [controlSettings]);

  const handleSelectControlMode = (nextMode: ControlMode) => {
    if (nextMode === controlSettings.controlMode) return;
    cameraPointerId.current = null;
    if (nextMode === 'touch_joystick') {
      if (document.pointerLockElement === viewportRef.current) {
        intentionalUnlockRef.current = true;
        document.exitPointerLock?.();
      }
      engineRef.current?.setFiring(false);
    } else {
      engineRef.current?.resetTouchInputs();
    }
    onChangeControlSettings({
      ...controlSettings,
      controlMode: nextMode
    });
  };

  const handleToggleControlMode = () => {
    handleSelectControlMode(
      controlSettings.controlMode === 'touch_joystick' ? 'keyboard_mouse' : 'touch_joystick'
    );
  };

  const handleSensitivityChange = (value: number) => {
    const nextSens = clampSensitivity(value);
    engineRef.current?.setCameraSensitivity(nextSens);
    onChangeControlSettings({
      ...controlSettings,
      cameraSensitivity: nextSens
    });
  };

  const requestLock = () => {
    if (controlModeRef.current === 'touch_joystick') return;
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

  useEffect(() => {
    isShopOpenRef.current = isShopOpen;
  }, [isShopOpen]);

  useEffect(() => {
    isPauseOpenRef.current = isPauseOpen;
  }, [isPauseOpen]);

  useEffect(() => {
    matchPhaseRef.current = telemetry.matchPhase;
  }, [telemetry.matchPhase]);

  const openPauseMenu = () => {
    if (matchPhaseRef.current === 'MATCH_END') return;
    if (document.pointerLockElement === viewportRef.current) {
      intentionalUnlockRef.current = true;
      document.exitPointerLock?.();
    }
    engineRef.current?.setPauseMenuOpen(true);
    setIsPauseOpen(true);
  };

  const resumeFromPause = () => {
    engineRef.current?.setPauseMenuOpen(false);
    setIsPauseOpen(false);
    if (controlModeRef.current === 'keyboard_mouse') {
      requestLock();
    }
  };

  const openShop = () => {
    if (isPauseOpenRef.current || !engineRef.current?.canOpenShop()) return;
    const currentlyLocked = document.pointerLockElement === viewportRef.current;
    wasLockedBeforeShopRef.current = currentlyLocked;
    if (currentlyLocked) {
      intentionalUnlockRef.current = true;
      document.exitPointerLock?.();
    }
    engineRef.current?.setShopOpen(true);
    setIsShopOpen(true);
  };

  const closeShop = () => {
    engineRef.current?.setShopOpen(false);
    setIsShopOpen(false);
    if (wasLockedBeforeShopRef.current && controlModeRef.current === 'keyboard_mouse') {
      wasLockedBeforeShopRef.current = false;
      requestLock();
    } else {
      wasLockedBeforeShopRef.current = false;
    }
  };

  useEffect(() => {
    if (isShopOpen && !telemetry.canOpenShop) {
      engineRef.current?.setShopOpen(false);
      setIsShopOpen(false);
      wasLockedBeforeShopRef.current = false;
    }
  }, [isShopOpen, telemetry.canOpenShop]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyB' && !e.repeat) {
        e.preventDefault();
        if (isPauseOpenRef.current) return;
        if (isShopOpenRef.current) {
          closeShop();
        } else {
          openShop();
        }
      } else if (e.code === 'Escape' && !e.repeat) {
        e.preventDefault();
        if (isShopOpenRef.current) {
          closeShop();
        } else if (isPauseOpenRef.current) {
          resumeFromPause();
        } else if (matchPhaseRef.current !== 'MATCH_END') {
          openPauseMenu();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!telemetry.lastHitTimestamp) return;
    setHitFlash(true);
    setShowHitCard(true);
    const flashTimer = window.setTimeout(() => setHitFlash(false), 120);
    const cardTimer = window.setTimeout(() => setShowHitCard(false), 2200);
    return () => {
      window.clearTimeout(flashTimer);
      window.clearTimeout(cardTimer);
    };
  }, [telemetry.lastHitTimestamp]);

  useEffect(() => {
    const handlePointerLockChange = () => {
      const wasLocked = isPointerLockedRef.current;
      const locked = document.pointerLockElement === viewportRef.current;
      isPointerLockedRef.current = locked;
      setIsPointerLocked(locked);
      if (!locked) {
        engineRef.current?.setFiring(false);
        engineRef.current?.setAiming(false);
        // Nếu thoát pointer lock do bấm ESC (không phải chủ động mở Shop hay hết trận) -> mở Menu ESC
        if (
          wasLocked &&
          !intentionalUnlockRef.current &&
          !isShopOpenRef.current &&
          matchPhaseRef.current !== 'MATCH_END'
        ) {
          engineRef.current?.setPauseMenuOpen(true);
          setIsPauseOpen(true);
        }
        intentionalUnlockRef.current = false;
      }
    };

    const handleLockedMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement !== viewportRef.current) return;
      engineRef.current?.rotateCameraByDelta(e.movementX, e.movementY);
    };

    const handleGlobalMouseUp = (e: MouseEvent) => {
      if (e.button === 0 && controlModeRef.current === 'keyboard_mouse') {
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

  // Mở khóa chuột khi trận đấu kết thúc để bấm Chơi Lại / Về Menu
  useEffect(() => {
    if (telemetry.matchPhase === 'MATCH_END' && document.pointerLockElement === viewportRef.current) {
      intentionalUnlockRef.current = true;
      document.exitPointerLock?.();
    }
  }, [telemetry.matchPhase]);

  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isShopOpen || isPauseOpen || telemetry.matchPhase === 'MATCH_END') return;

    if (controlModeRef.current === 'touch_joystick') {
      if (e.button === 2) {
        e.preventDefault();
        return;
      }
      if (cameraPointerId.current !== null) return;
      cameraPointerId.current = e.pointerId;
      lastPointer.current = { x: e.clientX, y: e.clientY };
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable
      }
      return;
    }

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
    if (isShopOpen || isPauseOpen || document.pointerLockElement === viewportRef.current) return;
    if (cameraPointerId.current !== e.pointerId) return;
    const dx = e.clientX - lastPointer.current.x;
    const dy = e.clientY - lastPointer.current.y;
    lastPointer.current = { x: e.clientX, y: e.clientY };
    engineRef.current?.rotateCameraByDelta(dx, dy);
  };

  const handleViewportPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 0 && controlModeRef.current === 'keyboard_mouse') {
      engineRef.current?.setFiring(false);
    }
    if (cameraPointerId.current !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    cameraPointerId.current = null;
  };

  const handleViewportLostPointerCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    if (cameraPointerId.current === e.pointerId) {
      cameraPointerId.current = null;
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (isShopOpen || isPauseOpen) return;
    engineRef.current?.adjustZoom(e.deltaY);
  };

  const gap = Math.min(34, telemetry.crosshairSpreadPx);
  const lastHit = telemetry.lastHit;

  const isSniperScoped =
    telemetry.playerAlive &&
    telemetry.viewMode === 'fps' &&
    telemetry.hasSniperScope &&
    telemetry.isAiming &&
    !telemetry.isReloading &&
    !telemetry.isBoltCycling &&
    !isShopOpen &&
    !isPauseOpen;

  const showNormalCrosshair =
    telemetry.playerAlive &&
    !isShopOpen &&
    !isPauseOpen &&
    (telemetry.matchPhase === 'PLAYING' || telemetry.matchPhase === 'BUY_PHASE') &&
    !telemetry.isReloading &&
    !telemetry.isBoltCycling &&
    !isSniperScoped &&
    (!telemetry.hideHipCrosshair || telemetry.isAiming);

  const ammoText = telemetry.isMelee
    ? 'DAO'
    : telemetry.isReloading
    ? 'NẠP...'
    : telemetry.ammoInMag === 0 && telemetry.reserveAmmo === 0
    ? '0 / 0'
    : `${telemetry.ammoInMag} / ${telemetry.reserveAmmo}`;

  return (
    <div
      ref={viewportRef}
      className="arena-viewport"
      style={{ cursor: isPointerLocked && !isShopOpen && !isPauseOpen ? 'none' : 'default' }}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={handleViewportPointerDown}
      onPointerMove={handleViewportPointerMove}
      onPointerUp={handleViewportPointerEnd}
      onPointerCancel={handleViewportPointerEnd}
      onLostPointerCapture={handleViewportLostPointerCapture}
      onWheel={handleWheel}
    >
      {/* Canvas 3D */}
      <div ref={containerRef} style={{ position: 'absolute', inset: 0 }} />

      {/* Nháy đỏ nhẹ khi trúng đạn địch */}
      {telemetry.damageFlash && <div className="damage-vignette" />}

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

      {/* Viền tối nhẹ khi đang ADS */}
      {telemetry.playerAlive && telemetry.isAiming && !isSniperScoped && !isShopOpen && (
        <div className="ads-vignette" />
      )}

      {/* Tâm ngắm động */}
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

      {/* Thanh tiến trình nạp đạn / kéo búa / lên đạn */}
      {telemetry.playerAlive && (telemetry.isReloading || telemetry.isBoltCycling) && !isShopOpen && (
        <div
          className="hud-soft-center"
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            transform: 'translate(-50%, -50%)',
            zIndex: 16,
            minWidth: 150,
            textAlign: 'center',
            pointerEvents: 'none'
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 700 }}>
            {telemetry.isReloading
              ? 'Đang nạp đạn...'
              : telemetry.weaponId === 'eagle'
              ? 'Kéo búa lục quay...'
              : 'Lên đạn khóa nòng...'}
          </div>
          <div
            style={{
              marginTop: 5,
              height: 4,
              borderRadius: 999,
              background: 'rgba(255, 255, 255, 0.2)',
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
                background: 'rgba(125, 211, 252, 0.9)'
              }}
            />
          </div>
        </div>
      )}

      {/* Thông báo sát thương gọn nhẹ */}
      {showHitCard && lastHit && !isShopOpen && telemetry.playerAlive && (
        <div
          className="hud-soft-hit"
          style={{
            position: 'absolute',
            left: '50%',
            top: 'calc(50% + 44px)',
            transform: 'translateX(-50%)',
            zIndex: 18,
            textAlign: 'center',
            pointerEvents: 'none'
          }}
        >
          <div
            style={{
              fontSize: 13,
              fontWeight: 800,
              color: lastHit.isHeadshot ? 'rgba(253, 224, 71, 0.92)' : 'rgba(252, 165, 165, 0.9)'
            }}
          >
            {lastHit.zoneLabel} • -{lastHit.damage} ({lastHit.distanceMeters}m)
          </div>
          <div style={{ fontSize: 11, color: 'rgba(241, 245, 249, 0.72)' }}>
            {lastHit.killed
              ? 'Hạ gục! +$300'
              : `Địch: ${lastHit.targetHp} Máu | ${lastHit.targetArmor} Giáp`}
          </div>
        </div>
      )}

      {/* TRÊN TRÁI: Hướng dẫn B Shop & nút về Menu (màu chữ nhẹ, không che vật thể) */}
      <div
        className="hud-soft-text"
        style={{
          position: 'absolute',
          top: 14,
          left: 16,
          zIndex: 20,
          display: 'flex',
          alignItems: 'center',
          gap: 12
        }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="hud-link-btn"
          disabled={!telemetry.canOpenShop}
          style={!telemetry.canOpenShop ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
          onClick={() => (isShopOpen ? closeShop() : openShop())}
        >
          {telemetry.canOpenShop
            ? mode === 'match'
              ? `[B] Shop (${telemetry.buyTimeLeftSec}s)`
              : '[B] Shop'
            : '[B] Đã khóa Shop'}
        </button>
        <button type="button" className="hud-link-btn" onClick={() => navigate('/')}>
          Menu
        </button>
        {!isTouchMode && !isPointerLocked && !isShopOpen && !isPauseOpen && (
          <span style={{ fontSize: 12, opacity: 0.72 }}>Chuột phải: Khóa chuột</span>
        )}
      </div>

      {/* TRÊN PHẢI: Chuyển nhanh chế độ Phím+Chuột / Cảm ứng Joystick & Mở Cài đặt */}
      {!isShopOpen && telemetry.matchPhase !== 'MATCH_END' && (
        <div
          className="hud-soft-text"
          style={{
            position: 'absolute',
            top: 14,
            right: 16,
            zIndex: 25,
            display: 'flex',
            alignItems: 'center',
            gap: 8
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className={`hud-link-btn hud-mode-pill ${isTouchMode ? 'touch-active' : ''}`}
            title="Chuyển đổi giữa Phím + Chuột và Cảm ứng Joystick"
            onClick={handleToggleControlMode}
          >
            {isTouchMode ? '🕹️ Joystick' : '⌨️ Phím+Chuột'}
          </button>
          <button
            type="button"
            className="hud-link-btn"
            title="Mở cài đặt & tạm dừng"
            onClick={() => (isPauseOpen ? resumeFromPause() : openPauseMenu())}
          >
            ⚙️ Cài đặt
          </button>
        </div>
      )}

      {/* TRÊN GIỮA (Chế độ 10v10): Round, Đồng hồ 2 phút, Số người còn sống & Tỉ số */}
      {mode === 'match' && (
        <div
          className="hud-soft-scoreboard"
          style={{
            position: 'absolute',
            top: 12,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 20,
            pointerEvents: 'none'
          }}
        >
          <span style={{ color: 'rgba(125, 211, 252, 0.88)', fontWeight: 800 }}>
            Ta {telemetry.allyAliveCount}
          </span>
          <span style={{ opacity: 0.55 }}>|</span>
          <span style={{ fontWeight: 800 }}>{telemetry.allyScore}</span>
          <span style={{ opacity: 0.75, fontSize: 12, padding: '0 6px' }}>
            {telemetry.matchPhase === 'BUY_PHASE'
              ? `R${telemetry.roundNumber}/${telemetry.maxRounds} • MUA ĐỒ ${telemetry.buyTimeLeftSec}s`
              : `R${telemetry.roundNumber}/${telemetry.maxRounds} • ${formatTime(telemetry.roundTimeLeftSec)}`}
          </span>
          <span style={{ fontWeight: 800 }}>{telemetry.enemyScore}</span>
          <span style={{ opacity: 0.55 }}>|</span>
          <span style={{ color: 'rgba(252, 165, 165, 0.88)', fontWeight: 800 }}>
            {telemetry.enemyAliveCount} Địch
          </span>
        </div>
      )}

      {/* DƯỚI TRÁI: Máu & Giáp tối giản màu nhẹ (Chế độ Phím + Chuột) */}
      {!isTouchMode && telemetry.playerAlive && (
        <div
          className="hud-soft-text"
          style={{
            position: 'absolute',
            left: 18,
            bottom: 16,
            zIndex: 20,
            pointerEvents: 'none',
            display: 'flex',
            alignItems: 'baseline',
            gap: 16
          }}
        >
          <span style={{ fontSize: 22, fontWeight: 800, color: 'rgba(134, 239, 172, 0.85)' }}>
            +{telemetry.playerHp}
          </span>
          <span
            style={{
              fontSize: 18,
              fontWeight: 800,
              color:
                telemetry.playerArmor > 0
                  ? 'rgba(125, 211, 252, 0.85)'
                  : 'rgba(226, 232, 240, 0.48)'
            }}
          >
            🛡️ {telemetry.playerArmor}
          </span>
        </div>
      )}

      {/* DƯỚI PHẢI: Số tiền kế bên Số đạn / Băng đạn & Tên súng (Chế độ Phím + Chuột) */}
      {!isTouchMode && telemetry.playerAlive && (
        <div
          className="hud-soft-text"
          style={{
            position: 'absolute',
            right: 18,
            bottom: 16,
            zIndex: 20,
            textAlign: 'right'
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'flex-end', gap: 14 }}>
            <span style={{ fontSize: 16, fontWeight: 800, color: 'rgba(253, 224, 71, 0.82)' }}>
              ${telemetry.creds.toLocaleString()}
            </span>
            <span
              style={{
                fontSize: 24,
                fontWeight: 900,
                color:
                  !telemetry.isMelee && telemetry.ammoInMag <= 5
                    ? 'rgba(252, 165, 165, 0.92)'
                    : 'rgba(248, 250, 252, 0.82)'
              }}
            >
              {ammoText}
            </span>
          </div>
          <div style={{ fontSize: 12, opacity: 0.72, marginTop: 2 }}>
            {telemetry.weaponName} • [1]{' '}
            {telemetry.primaryWeapon ? WEAPON_CONFIGS[telemetry.primaryWeapon].name : '—'} | [2]{' '}
            {WEAPON_CONFIGS[telemetry.sidearmWeapon].name} | [3] Dao
          </div>
        </div>
      )}

      {/* BỘ ĐIỀU KHIỂN CẢM ỨNG JOYSTICK (Cho cả Desktop & Tablet cảm ứng) */}
      {isTouchMode &&
        telemetry.playerAlive &&
        !isShopOpen &&
        !isPauseOpen &&
        (telemetry.matchPhase === 'PLAYING' || telemetry.matchPhase === 'BUY_PHASE') && (
          <TouchControlsOverlay
            telemetry={telemetry}
            onJoystickChange={(x, y) => engineRef.current?.setJoystickInput(x, y)}
            onFireChange={(active) => engineRef.current?.setFiring(active)}
            onRotateCamera={(dx, dy) => engineRef.current?.rotateCameraByDelta(dx, dy)}
            onSecondaryAction={() => engineRef.current?.triggerSecondaryAction()}
            onJump={() => engineRef.current?.tryJump()}
            onReload={() => engineRef.current?.reloadWeapon()}
            onToggleCrouch={() => engineRef.current?.toggleTouchCrouch()}
            onToggleWalk={() => engineRef.current?.toggleTouchWalk()}
            onEquipSlot={(slot) => engineRef.current?.equipSlot(slot)}
            onToggleViewMode={() => engineRef.current?.toggleViewMode()}
          />
        )}

      {/* GIAI ĐOẠN CHUẨN BỊ 18s ĐẦU ROUND */}
      {mode === 'match' && telemetry.matchPhase === 'BUY_PHASE' && !isShopOpen && (
        <div
          className="hud-soft-scoreboard"
          style={{
            position: 'absolute',
            top: 52,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 20,
            padding: '6px 14px',
            gap: 10,
            pointerEvents: 'auto'
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <span style={{ color: '#fde047', fontWeight: 800, fontSize: 12 }}>
            CHUẨN BỊ {telemetry.buyTimeLeftSec}s • Cổng đã khóa (được di chuyển, chưa được bắn) •{' '}
            {isTouchMode ? 'Chạm Shop để mua súng' : 'Bấm [B] mua súng'}
          </span>
          <button
            type="button"
            className="hud-link-btn"
            style={{ color: '#7dd3fc', fontWeight: 800 }}
            onClick={() => engineRef.current?.skipBuyPhase()}
          >
            Vào trận ngay →
          </button>
        </div>
      )}

      {/* THANH THEO DÕI ĐỒNG ĐỘI KHI CHẾT TRONG ROUND */}
      {mode === 'match' && !telemetry.playerAlive && telemetry.matchPhase === 'PLAYING' && (
        <div
          className="hud-soft-scoreboard"
          style={{
            position: 'absolute',
            bottom: 22,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 25,
            pointerEvents: 'auto',
            padding: '8px 14px',
            gap: 10
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {telemetry.spectatingBotName ? (
            <>
              <button
                type="button"
                className="hud-link-btn"
                onClick={() => engineRef.current?.cycleSpectateTarget(-1)}
              >
                ◀
              </button>
              <span>
                Đang xem: <b style={{ color: '#7dd3fc' }}>{telemetry.spectatingBotName}</b> (
                {telemetry.spectatingBotHp} Máu | {telemetry.spectatingBotArmor} Giáp)
                {!isTouchMode && ' • Click hoặc A/D để đổi'}
              </span>
              <button
                type="button"
                className="hud-link-btn"
                onClick={() => engineRef.current?.cycleSpectateTarget(1)}
              >
                ▶
              </button>
            </>
          ) : (
            <span>Đang chờ kết thúc round...</span>
          )}
        </div>
      )}

      {/* THÔNG BÁO KẾT THÚC ROUND */}
      {mode === 'match' && telemetry.matchPhase === 'ROUND_END' && (
        <div
          className="round-banner"
          style={{
            borderColor:
              telemetry.roundWinner === 'ally'
                ? 'rgba(56, 189, 248, 0.6)'
                : telemetry.roundWinner === 'enemy'
                ? 'rgba(248, 113, 113, 0.6)'
                : 'rgba(226, 232, 240, 0.4)'
          }}
        >
          <div
            style={{
              fontSize: 22,
              fontWeight: 900,
              color:
                telemetry.roundWinner === 'ally'
                  ? '#7dd3fc'
                  : telemetry.roundWinner === 'enemy'
                  ? '#fca5a5'
                  : '#f8fafc'
            }}
          >
            {telemetry.roundWinner === 'ally'
              ? `PHE TA THẮNG ROUND ${telemetry.roundNumber}!`
              : telemetry.roundWinner === 'enemy'
              ? `PHE ĐỊCH THẮNG ROUND ${telemetry.roundNumber}`
              : `HÒA ROUND ${telemetry.roundNumber}`}
          </div>
          <div style={{ fontSize: 13, color: '#cbd5e1', marginTop: 4 }}>{telemetry.roundEndReason}</div>
          <div style={{ fontSize: 14, fontWeight: 800, color: '#fde047', marginTop: 6 }}>
            +${telemetry.roundRewardCreds.toLocaleString()} cho round tiếp theo
          </div>
        </div>
      )}

      {/* BẢNG TỔNG KẾT SAU 5 ROUND */}
      {mode === 'match' && telemetry.matchPhase === 'MATCH_END' && (
        <div className="shop-backdrop" onPointerDown={(e) => e.stopPropagation()}>
          <div className="shop-modal" style={{ maxWidth: 460, textAlign: 'center' }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: '#38bdf8', letterSpacing: '0.08em' }}>
              KẾT THÚC 5 ROUND • MAP FROZEN
            </div>
            <div
              style={{
                fontSize: 28,
                fontWeight: 900,
                marginTop: 8,
                color:
                  telemetry.allyScore > telemetry.enemyScore
                    ? '#4ade80'
                    : telemetry.enemyScore > telemetry.allyScore
                    ? '#f87171'
                    : '#f8fafc'
              }}
            >
              {telemetry.allyScore > telemetry.enemyScore
                ? 'PHE TA CHIẾN THẮNG!'
                : telemetry.enemyScore > telemetry.allyScore
                ? 'PHE ĐỊCH CHIẾN THẮNG'
                : 'TRẬN ĐẤU HÒA!'}
            </div>
            <div style={{ fontSize: 20, fontWeight: 800, marginTop: 8 }}>
              Tỉ số: {telemetry.allyScore} - {telemetry.enemyScore}
            </div>
            <div style={{ fontSize: 13, color: '#94a3b8', marginTop: 8 }}>
              Tổng mạng bạn hạ: <b style={{ color: '#f8fafc' }}>{telemetry.killsCount}</b> • Trúng:{' '}
              <b style={{ color: '#f8fafc' }}>{telemetry.hitsCount}</b>
            </div>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 12, marginTop: 22 }}>
              <button
                type="button"
                className="btn-pill btn-primary"
                onClick={() => engineRef.current?.restartMatch()}
              >
                Chơi Lại 5 Round
              </button>
              <button
                type="button"
                className="btn-pill btn-secondary"
                onClick={() => navigate('/')}
              >
                Về Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Menu ESC & Cài đặt điều khiển */}
      {isPauseOpen && (
        <div
          className="shop-backdrop"
          onPointerDown={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
        >
          <div
            className="shop-modal"
            style={{
              maxWidth: 460,
              padding: '24px 24px',
              display: 'flex',
              flexDirection: 'column',
              gap: 16
            }}
          >
            <div style={{ textAlign: 'center' }}>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  color: '#38bdf8',
                  letterSpacing: '0.09em'
                }}
              >
                CÀI ĐẶT &amp; TẠM DỪNG
              </div>
              <div style={{ fontSize: 20, fontWeight: 900, marginTop: 4 }}>Chế Độ Điều Khiển</div>
            </div>

            <div className="settings-mode-grid">
              <button
                type="button"
                className={`settings-mode-card ${!isTouchMode ? 'active' : ''}`}
                onClick={() => handleSelectControlMode('keyboard_mouse')}
              >
                <div className="settings-mode-icon">⌨️</div>
                <div className="settings-mode-title">Phím + Chuột</div>
                <div className="settings-mode-sub">
                  WASD di chuyển • Chuột phải khóa tâm/nhắm • Trái bắn
                </div>
              </button>

              <button
                type="button"
                className={`settings-mode-card ${isTouchMode ? 'active' : ''}`}
                onClick={() => handleSelectControlMode('touch_joystick')}
              >
                <div className="settings-mode-icon">🕹️</div>
                <div className="settings-mode-title">Cảm ứng Joystick</div>
                <div className="settings-mode-sub">
                  Joystick ảo &amp; nút bắn/nhắm trên màn hình (Desktop &amp; Tablet)
                </div>
              </button>
            </div>

            <div className="settings-slider-box">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: 13
                }}
              >
                <span style={{ color: '#cbd5e1', fontWeight: 700 }}>Độ nhạy xoay góc nhìn</span>
                <span style={{ color: '#7dd3fc', fontWeight: 800 }}>
                  {controlSettings.cameraSensitivity.toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min={0.4}
                max={2.2}
                step={0.05}
                value={controlSettings.cameraSensitivity}
                onChange={(e) => handleSensitivityChange(Number(e.target.value))}
                className="control-sens-slider"
                style={{ width: '100%', marginTop: 8 }}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <button
                type="button"
                className="tactical-btn"
                style={{ padding: '10px 12px', borderRadius: 12 }}
                onClick={() => engineRef.current?.toggleViewMode()}
              >
                Góc nhìn: {telemetry.viewMode === 'fps' ? 'FPS' : 'TPS'}
              </button>
              <button
                type="button"
                className={`tactical-btn ${telemetry.isMuted ? 'active' : ''}`}
                style={{ padding: '10px 12px', borderRadius: 12 }}
                onClick={() => engineRef.current?.toggleMute()}
              >
                {telemetry.isMuted ? '🔇 Đã tắt tiếng' : '🔊 Đang bật tiếng'}
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 4 }}>
              <button
                type="button"
                className="btn-pill btn-primary"
                style={{ justifyContent: 'center' }}
                onClick={resumeFromPause}
              >
                Tiếp tục chơi
              </button>
              <button
                type="button"
                className="btn-pill btn-secondary"
                style={{ justifyContent: 'center' }}
                onClick={() => navigate('/')}
              >
                Thoát về Menu chính
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Menu Shop (B) */}
      {isShopOpen && (
        <ShopModal
          mode={mode}
          creds={telemetry.creds}
          buyTimeLeftSec={telemetry.buyTimeLeftSec}
          playerHp={telemetry.playerHp}
          playerArmor={telemetry.playerArmor}
          armorTier={telemetry.armorTier}
          primaryWeapon={telemetry.primaryWeapon}
          sidearmWeapon={telemetry.sidearmWeapon}
          paidThisRoundPrimary={telemetry.paidThisRoundPrimary}
          paidThisRoundSidearm={telemetry.paidThisRoundSidearm}
          paidThisRoundArmor={telemetry.paidThisRoundArmor}
          onBuyWeapon={(id) => engineRef.current?.buyWeapon(id)}
          onBuyArmor={(tier) => engineRef.current?.buyArmor(tier)}
          onRefundSlot={(slot) => engineRef.current?.refundWeaponSlot(slot)}
          onRefundArmor={() => engineRef.current?.refundArmor()}
          onRefillCreds={() => engineRef.current?.refillCreds()}
          onClose={closeShop}
        />
      )}
    </div>
  );
};
