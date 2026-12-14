import React, { useEffect, useRef, useState } from 'react';

interface VirtualJoystickProps {
  onChange: (x: number, y: number) => void;
  outerRadius?: number;
}

const DEADZONE = 0.08;

export const VirtualJoystick: React.FC<VirtualJoystickProps> = ({
  onChange,
  outerRadius = 62
}) => {
  const knobRadius = Math.round(outerRadius * 0.4);
  const maxOffset = outerRadius - knobRadius * 0.45;

  const baseRef = useRef<HTMLDivElement | null>(null);
  const activePointerId = useRef<number | null>(null);
  const onChangeRef = useRef(onChange);
  const [knobPos, setKnobPos] = useState({ x: 0, y: 0 });
  const [isActive, setIsActive] = useState(false);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    return () => {
      onChangeRef.current(0, 0);
    };
  }, []);

  const updateFromClientCoords = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    let dx = clientX - centerX;
    let dy = clientY - centerY;
    const dist = Math.hypot(dx, dy);

    if (dist > maxOffset) {
      dx = (dx / dist) * maxOffset;
      dy = (dy / dist) * maxOffset;
    }

    setKnobPos({ x: dx, y: dy });

    // Chuẩn hóa [-1..1]; trục Y màn hình hướng xuống nên lên trên là +1 (tiến tới)
    let normX = dx / maxOffset;
    let normY = -dy / maxOffset;
    const mag = Math.hypot(normX, normY);
    if (mag < DEADZONE) {
      normX = 0;
      normY = 0;
    }
    onChangeRef.current(normX, normY);
  };

  const resetStick = () => {
    activePointerId.current = null;
    setIsActive(false);
    setKnobPos({ x: 0, y: 0 });
    onChangeRef.current(0, 0);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    if (activePointerId.current !== null) return;
    activePointerId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }
    setIsActive(true);
    updateFromClientCoords(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (activePointerId.current !== e.pointerId) return;
    updateFromClientCoords(e.clientX, e.clientY);
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (activePointerId.current !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    resetStick();
  };

  const handleLostPointerCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current === e.pointerId) {
      resetStick();
    }
  };

  return (
    <div
      ref={baseRef}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUpOrCancel}
      onPointerCancel={handlePointerUpOrCancel}
      onLostPointerCapture={handleLostPointerCapture}
      style={{
        width: outerRadius * 2,
        height: outerRadius * 2,
        borderRadius: '999px',
        position: 'relative',
        touchAction: 'none',
        background: isActive ? 'rgba(15, 23, 42, 0.62)' : 'rgba(15, 23, 42, 0.42)',
        border: isActive
          ? '2px solid rgba(56, 189, 248, 0.85)'
          : '2px solid rgba(255, 255, 255, 0.45)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        boxShadow: '0 10px 26px rgba(15, 23, 42, 0.34)',
        cursor: 'grab'
      }}
      aria-label="Joystick di chuyển"
    >
      {/* Mũi tên chỉ hướng cơ bản */}
      <span
        style={{
          position: 'absolute',
          top: 6,
          left: '50%',
          transform: 'translateX(-50%)',
          fontSize: 10,
          fontWeight: 800,
          color: 'rgba(255,255,255,0.68)',
          pointerEvents: 'none'
        }}
      >
        ▲
      </span>
      <span
        style={{
          position: 'absolute',
          bottom: 6,
          left: '50%',
          transform: 'translateX(-50%)',
          fontSize: 10,
          fontWeight: 800,
          color: 'rgba(255,255,255,0.68)',
          pointerEvents: 'none'
        }}
      >
        ▼
      </span>
      <span
        style={{
          position: 'absolute',
          left: 8,
          top: '50%',
          transform: 'translateY(-50%)',
          fontSize: 10,
          fontWeight: 800,
          color: 'rgba(255,255,255,0.68)',
          pointerEvents: 'none'
        }}
      >
        ◀
      </span>
      <span
        style={{
          position: 'absolute',
          right: 8,
          top: '50%',
          transform: 'translateY(-50%)',
          fontSize: 10,
          fontWeight: 800,
          color: 'rgba(255,255,255,0.68)',
          pointerEvents: 'none'
        }}
      >
        ▶
      </span>

      {/* Núm kéo joystick */}
      <div
        style={{
          width: knobRadius * 2,
          height: knobRadius * 2,
          borderRadius: '999px',
          position: 'absolute',
          left: '50%',
          top: '50%',
          transform: `translate(calc(-50% + ${knobPos.x}px), calc(-50% + ${knobPos.y}px))`,
          background: isActive
            ? 'linear-gradient(135deg, #38bdf8, #2563eb)'
            : 'linear-gradient(135deg, #f8fafc, #cbd5e1)',
          border: '2px solid #ffffff',
          boxShadow: '0 6px 14px rgba(15, 23, 42, 0.35)',
          transition: isActive ? 'none' : 'transform 0.14s ease-out',
          pointerEvents: 'none'
        }}
      />
    </div>
  );
};
