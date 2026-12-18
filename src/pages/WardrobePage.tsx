import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { loadSavedSoldierVariant, saveSoldierVariant } from '../state/appearanceStore';
import type { SoldierPaletteId, SoldierVariantId } from '../three/character/TacticalSoldier';
import type { CharacterAppearance } from '../three/character/types';
import {
  WardrobePreviewEngine,
  type LobbyPreviewMotion
} from '../three/WardrobePreviewEngine';
import type { WeaponId } from '../three/weapons/weaponConfigs';

interface WardrobePageProps {
  appearance: CharacterAppearance;
  onChangeAppearance: (next: CharacterAppearance) => void;
}

const OPERATOR_CARDS: Array<{
  id: SoldierVariantId;
  name: string;
  icon: string;
  accent: string;
}> = [
  { id: 'seal', name: 'SEAL', icon: '🛡️', accent: '#38bdf8' },
  { id: 'swat', name: 'SWAT', icon: '⚡', accent: '#60a5fa' },
  { id: 'nomad', name: 'NOMAD', icon: '🏜️', accent: '#f59e0b' },
  { id: 'shadow', name: 'SHADOW', icon: '🌙', accent: '#a855f7' }
];

const PREVIEW_WEAPONS: Array<{ id: WeaponId; label: string }> = [
  { id: 'phantom', label: 'Phantom' },
  { id: 'vandal', label: 'Vandal' },
  { id: 'classic', label: 'Classic' },
  { id: 'eagle', label: 'R8' },
  { id: 'spectre', label: 'Spectre' },
  { id: 'odin', label: 'Odin' },
  { id: 'operator', label: 'AWP' },
  { id: 'knife', label: 'Dao' }
];

export const WardrobePage: React.FC<WardrobePageProps> = ({ appearance }) => {
  const previewRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<WardrobePreviewEngine | null>(null);
  const draggingPointer = useRef<number | null>(null);
  const prevPos = useRef({ x: 0, y: 0 });

  const [variant, setVariant] = useState<SoldierVariantId>(() => loadSavedSoldierVariant());
  const [palette, setPalette] = useState<SoldierPaletteId>('neutral');
  const [motion, setMotion] = useState<LobbyPreviewMotion>('idle');
  const [weaponId, setWeaponId] = useState<WeaponId>('phantom');
  const [isAiming, setIsAiming] = useState(false);

  useEffect(() => {
    const el = previewRef.current;
    if (!el) return;
    const engine = new WardrobePreviewEngine(el, appearance, {
      variant,
      palette,
      equipWeapon: true,
      weaponId
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.setAppearance(appearance);
  }, [appearance]);

  useEffect(() => {
    engineRef.current?.setOperator(variant, palette);
  }, [variant, palette]);

  useEffect(() => {
    engineRef.current?.setMotion(motion);
  }, [motion]);

  useEffect(() => {
    engineRef.current?.setWeapon(weaponId);
  }, [weaponId]);

  useEffect(() => {
    engineRef.current?.setAiming(isAiming);
  }, [isAiming]);

  const handleSelectVariant = (next: SoldierVariantId) => {
    setVariant(next);
    saveSoldierVariant(next);
  };

  return (
    <div className="wardrobe-layout">
      {/* Khung xem trước nhân vật 3D */}
      <div
        style={{ position: 'relative', width: '100%', height: '100%', touchAction: 'none' }}
        onPointerDown={(e) => {
          draggingPointer.current = e.pointerId;
          prevPos.current = { x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (draggingPointer.current !== e.pointerId) return;
          const dx = e.clientX - prevPos.current.x;
          const dy = e.clientY - prevPos.current.y;
          prevPos.current = { x: e.clientX, y: e.clientY };
          engineRef.current?.rotatePreview(dx, dy);
        }}
        onPointerUp={(e) => {
          if (draggingPointer.current !== e.pointerId) return;
          draggingPointer.current = null;
        }}
        onPointerCancel={() => {
          draggingPointer.current = null;
        }}
      >
        <div ref={previewRef} style={{ width: '100%', height: '100%' }} />

        <div
          style={{
            position: 'absolute',
            top: 16,
            left: 16,
            right: 16,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            pointerEvents: 'none'
          }}
        >
          <Link
            to="/"
            className="btn-pill btn-primary"
            style={{ pointerEvents: 'auto' }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <span>←</span>
            <span>Về Sảnh Chờ</span>
          </Link>

          <div
            style={{ display: 'flex', gap: 8, pointerEvents: 'auto' }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="btn-pill btn-secondary"
              onClick={() => engineRef.current?.faceFront()}
            >
              Mặt trước
            </button>
            <button
              type="button"
              className="btn-pill btn-secondary"
              onClick={() => engineRef.current?.faceBack()}
            >
              Sau lưng
            </button>
          </div>
        </div>

        <div
          className="hud-dark"
          style={{
            position: 'absolute',
            left: 16,
            bottom: 16,
            padding: '8px 12px',
            borderRadius: 10,
            fontSize: 12,
            pointerEvents: 'none'
          }}
        >
          Kéo ngang/dọc để xoay 360° xem mô hình &amp; tư thế cầm súng
        </div>
      </div>

      {/* Bảng chọn 4 mẫu nhân vật đặc nhiệm & thử tư thế */}
      <div className="wardrobe-panel">
        <div style={{ padding: '16px 18px 8px' }}>
          <div style={{ fontSize: 18, fontWeight: 800 }}>Chọn Nhân Vật 3D</div>
        </div>

        <div className="wardrobe-scroll">
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>Mẫu đặc nhiệm</div>
          <div className="style-grid">
            {OPERATOR_CARDS.map((op) => {
              const active = variant === op.id;
              return (
                <button
                  key={op.id}
                  type="button"
                  className={`style-card ${active ? 'selected' : ''}`}
                  style={{
                    ...(active ? { borderColor: op.accent } : undefined),
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    padding: '14px 12px',
                    textAlign: 'center'
                  }}
                  onClick={() => handleSelectVariant(op.id)}
                >
                  <span style={{ fontSize: 16 }}>{op.icon}</span>
                  <span style={{ fontSize: 14, fontWeight: 900, color: active ? op.accent : '#f8fafc' }}>
                    {op.name}
                  </span>
                </button>
              );
            })}
          </div>

          <div style={{ fontSize: 13, fontWeight: 700, margin: '14px 0 8px' }}>Màu phe xem trước</div>
          <div className="tab-row" style={{ padding: 0, border: 'none', gap: 6 }}>
            {(
              [
                { id: 'neutral', label: 'Mặc định' },
                { id: 'ally', label: '🔵 Phe ta' },
                { id: 'enemy', label: '🔴 Phe địch' }
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                className={`tab-btn ${palette === p.id ? 'active' : ''}`}
                onClick={() => setPalette(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div style={{ fontSize: 13, fontWeight: 700, margin: '14px 0 8px' }}>Chuyển động</div>
          <div className="tab-row" style={{ padding: 0, border: 'none', gap: 6, flexWrap: 'wrap' }}>
            {(
              [
                { id: 'idle', label: '🧍 Đứng' },
                { id: 'walk', label: '🚶 Đi' },
                { id: 'run', label: '🏃 Chạy' }
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                className={`tab-btn ${motion === m.id ? 'active' : ''}`}
                onClick={() => setMotion(m.id)}
              >
                {m.label}
              </button>
            ))}
            <button
              type="button"
              className={`tab-btn ${isAiming ? 'active' : ''}`}
              onClick={() => setIsAiming((v) => !v)}
            >
              🎯 Nhắm
            </button>
          </div>

          <div style={{ fontSize: 13, fontWeight: 700, margin: '14px 0 8px' }}>Cầm thử vũ khí</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {PREVIEW_WEAPONS.map((w) => (
              <button
                key={w.id}
                type="button"
                className={`tab-btn ${weaponId === w.id ? 'active' : ''}`}
                onClick={() => setWeaponId(w.id)}
              >
                {w.label}
              </button>
            ))}
          </div>

        </div>
      </div>
    </div>
  );
};
