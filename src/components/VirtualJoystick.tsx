import React, { useRef, useState } from 'react';

interface VirtualJoystickProps {
  onChange: (x: number, y: number) => void;
}

const OUTER_RADIUS = 58;
const KNOB_RADIUS = 24;
const MAX_OFFSET = OUTER_RADIUS - KNOB_RADIUS * 0.45;

export const VirtualJoystick: React.FC<VirtualJoystickProps> = ({ onChange }) => {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const activePointerId = useRef<number | null>(null);
  const [knobPos, setKnobPos] = useState({ x: 0, y: 0 });
  const [isActive, setIsActive] = useState(false);

  const updateFromClientCoords = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    let dx = clientX - centerX;
    let dy = clientY - centerY;
    const dist = Math.hypot(dx, dy);

    if (dist > MAX_OFFSET) {
      dx = (dx / dist) * MAX_OFFSET;
      dy = (dy / dist) * MAX_OFFSET;
    }

    setKnobPos({ x: dx, y: dy });

    // Chuẩn hóa [-1..1]; lưu ý trục Y màn hình hướng xuống nên lên trên là +1 (tiến tới)
    const normX = dx / MAX_OFFSET;
    const normY = -dy / MAX_OFFSET;
    onChange(normX, normY);
  };

  const resetStick = () => {
    activePointerId.current = null;
    setIsActive(false);
    setKnobPos({ x: 0, y: 0 });
    onChange(0, 0);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (activePointerId.current !== null) return;
    activePointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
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

  return (
    <div
      ref={baseRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUpOrCancel}
      onPointerCancel={handlePointerUpOrCancel}
      style={{
        width: OUTER_RADIUS * 2,
        height: OUTER_RADIUS * 2,
        borderRadius: '999px',
        position: 'relative',
        touchAction: 'none',
        background: isActive ? 'rgba(15, 23, 42, 0.56)' : 'rgba(15, 23, 42, 0.38)',
        border: '2px solid rgba(255, 255, 255, 0.48)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        boxShadow: '0 10px 26px rgba(15, 23, 42, 0.28)',
        cursor: 'pointer'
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
          color: 'rgba(255,255,255,0.7)',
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
          color: 'rgba(255,255,255,0.7)',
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
          color: 'rgba(255,255,255,0.7)',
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
          color: 'rgba(255,255,255,0.7)',
          pointerEvents: 'none'
        }}
      >
        ▶
      </span>

      {/* Núm kéo joystick */}
      <div
        style={{
          width: KNOB_RADIUS * 2,
          height: KNOB_RADIUS * 2,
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
