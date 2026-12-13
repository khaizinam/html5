import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArenaEngine, type TelemetrySnapshot } from '../three/ArenaEngine';
import type { CharacterAppearance } from '../three/character/types';

interface ArenaPageProps {
  appearance: CharacterAppearance;
}

export const ArenaPage: React.FC<ArenaPageProps> = ({ appearance }) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ArenaEngine | null>(null);

  const cameraPointerId = useRef<number | null>(null);
  const lastPointer = useRef({ x: 0, y: 0 });
  const [isPointerLocked, setIsPointerLocked] = useState(false);

  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>({
    yawDeg: 0,
    pitchDeg: 0,
    posX: 0,
    posZ: 14,
    hitsCount: 0,
    shotsFired: 0,
    ammoInMag: 30,
    magazineSize: 30,
    isReloading: false,
    reloadProgress: 0,
    sprayIndex: 0,
    crosshairSpreadPx: 5,
    dummyHasArmor: false,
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

  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const isLocked = document.pointerLockElement === viewportRef.current;

    if (e.button === 2) {
      e.preventDefault();
      if (!isLocked) {
        requestLock();
      } else {
        engineRef.current?.toggleAim();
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
    if (document.pointerLockElement === viewportRef.current) return;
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
    engineRef.current?.adjustZoom(e.deltaY);
  };

  const gap = Math.min(34, telemetry.crosshairSpreadPx);
  const lastHit = telemetry.lastHit;

  const stanceLabel = telemetry.isAirborne
    ? telemetry.isAiming
      ? 'Đang nhảy + Nhắm (như đứng)'
      : 'Đang nhảy (tâm loé)'
    : telemetry.isCrouching
    ? 'Ngồi ghì tâm'
    : telemetry.isWalking
    ? 'Đi chậm im lặng'
    : 'Đứng';

  return (
    <div
      ref={viewportRef}
      className="arena-viewport"
      style={{ cursor: isPointerLocked ? 'none' : 'grab' }}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={handleViewportPointerDown}
      onPointerMove={handleViewportPointerMove}
      onPointerUp={handleViewportPointerEnd}
      onPointerCancel={handleViewportPointerEnd}
      onWheel={handleWheel}
    >
      {/* Canvas 3D */}
      <div ref={containerRef} style={{ position: 'absolute', inset: 0 }} />

      {/* Viền tối nhẹ khi đang phóng to nhắm (ADS) */}
      {telemetry.isAiming && <div className="ads-vignette" />}

      {/* Tâm ngắm động CS:GO / Valorant */}
      {!telemetry.isReloading && (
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

      {/* Thanh tiến trình nạp đạn ở chính giữa khi bấm R */}
      {telemetry.isReloading && (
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
            minWidth: 160,
            textAlign: 'center',
            pointerEvents: 'none'
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 800, color: '#38bdf8', letterSpacing: '0.04em' }}>
            ĐANG NẠP ĐẠN...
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
                width: `${Math.round(telemetry.reloadProgress * 100)}%`,
                background: '#38bdf8'
              }}
            />
          </div>
        </div>
      )}

      {/* Chi tiết sát thương theo bộ phận & khoảng cách */}
      {showHitCard && lastHit && (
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
            {lastHit.zoneLabel} (x{lastHit.multiplier}) • -{lastHit.damage} HP
          </div>
          <div style={{ fontSize: 11, color: '#cbd5e1', marginTop: 2 }}>
            Cự ly: <b>{lastHit.distanceMeters}m</b> (còn {lastHit.falloffPct}% dmg) •{' '}
            {lastHit.hasArmor ? 'Có giáp' : 'Không giáp'} •{' '}
            {lastHit.killed ? 'HẠ GỤC!' : `HP: ${lastHit.dummyHp}/${lastHit.dummyMaxHp}`}
          </div>
        </div>
      )}

      {/* HUD Góc Trên gọn gàng cho PC */}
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
          <Link to="/wardrobe" className="btn-pill btn-primary">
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
            <span>{telemetry.dummyHasArmor ? 'Có Giáp' : 'Không Giáp'}</span>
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
            {isPointerLocked ? '🔒 Đang khóa chuột (ESC thoát)' : '🖱️ Chuột phải để khóa chuột'}
          </div>
        </div>

        {/* Thẻ đạn & trạng thái súng tối giản */}
        <div
          className="hud-card"
          style={{
            borderRadius: 16,
            padding: '10px 14px',
            minWidth: 225,
            pointerEvents: 'none'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: '#475569' }}>
              AK-47 {telemetry.isAiming ? '• ZOOM' : ''}
            </span>
            <span
              style={{
                fontSize: 20,
                fontWeight: 900,
                color: telemetry.ammoInMag <= 6 ? '#dc2626' : '#0f172a'
              }}
            >
              {telemetry.isReloading ? 'NẠP...' : `${telemetry.ammoInMag} / ∞`}
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: 12,
              fontSize: 12,
              marginTop: 4
            }}
          >
            <span style={{ fontWeight: 700, color: '#475569' }}>Tư thế</span>
            <span style={{ fontWeight: 800, color: '#0f172a' }}>{stanceLabel}</span>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: 12,
              fontSize: 12,
              marginTop: 3
            }}
          >
            <span style={{ fontWeight: 700, color: '#475569' }}>Bước chân</span>
            <span
              style={{
                fontWeight: 800,
                color: telemetry.makingFootstepNoise ? '#dc2626' : '#16a34a'
              }}
            >
              {telemetry.makingFootstepNoise ? 'Gây tiếng' : 'Im lặng'}
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: 12,
              fontSize: 12,
              marginTop: 3
            }}
          >
            <span style={{ fontWeight: 700, color: '#475569' }}>Trúng / Bắn</span>
            <span style={{ fontWeight: 800, color: '#dc2626' }}>
              {telemetry.hitsCount} / {telemetry.shotsFired}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
