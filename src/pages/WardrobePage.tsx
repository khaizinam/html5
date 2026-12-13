import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  COLOR_PRESETS,
  DEFAULT_APPEARANCE,
  HAIR_OPTIONS,
  PANTS_OPTIONS,
  SHIRT_OPTIONS,
  type CharacterAppearance
} from '../three/character/types';
import { WardrobePreviewEngine } from '../three/WardrobePreviewEngine';

interface WardrobePageProps {
  appearance: CharacterAppearance;
  onChangeAppearance: (next: CharacterAppearance) => void;
}

type TabKey = 'hair' | 'shirt' | 'pants' | 'skin';

export const WardrobePage: React.FC<WardrobePageProps> = ({
  appearance,
  onChangeAppearance
}) => {
  const previewRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<WardrobePreviewEngine | null>(null);
  const draggingPointer = useRef<number | null>(null);
  const prevPos = useRef({ x: 0, y: 0 });
  const [activeTab, setActiveTab] = useState<TabKey>('hair');

  useEffect(() => {
    const el = previewRef.current;
    if (!el) return;
    const engine = new WardrobePreviewEngine(el, appearance);
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // Khởi tạo preview một lần khi mở tủ đồ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.setAppearance(appearance);
  }, [appearance]);

  const updateField = <K extends keyof CharacterAppearance>(
    key: K,
    value: CharacterAppearance[K]
  ) => {
    onChangeAppearance({ ...appearance, [key]: value });
  };

  return (
    <div className="wardrobe-layout">
      {/* Khung xem trước 3D */}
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
            <span>⚔️</span>
            <span>Vào Đấu Trường (TPS)</span>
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
          Kéo ngang/dọc để xoay 360° kiểm tra trang phục &amp; tóc
        </div>
      </div>

      {/* Bảng chọn Tóc / Áo / Quần */}
      <div className="wardrobe-panel">
        <div
          style={{
            padding: '16px 18px 8px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center'
          }}
        >
          <div>
            <div style={{ fontSize: 18, fontWeight: 800 }}>Tủ Đồ Nhân Vật 3D</div>
            <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>
              Mỗi bộ phận tách file riêng (head / hair / shirt / pants)
            </div>
          </div>
          <button
            type="button"
            className="tab-btn"
            onClick={() => onChangeAppearance({ ...DEFAULT_APPEARANCE })}
          >
            Mặc định
          </button>
        </div>

        <div className="tab-row">
          <button
            type="button"
            className={`tab-btn ${activeTab === 'hair' ? 'active' : ''}`}
            onClick={() => setActiveTab('hair')}
          >
            Tóc / Mũ
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'shirt' ? 'active' : ''}`}
            onClick={() => setActiveTab('shirt')}
          >
            Áo
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'pants' ? 'active' : ''}`}
            onClick={() => setActiveTab('pants')}
          >
            Quần &amp; Giày
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'skin' ? 'active' : ''}`}
            onClick={() => setActiveTab('skin')}
          >
            Màu Da
          </button>
        </div>

        <div className="wardrobe-scroll">
          {activeTab === 'hair' && (
            <>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>Kiểu tóc</div>
              <div className="style-grid">
                {HAIR_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`style-card ${appearance.hairStyle === opt.id ? 'selected' : ''}`}
                    onClick={() => updateField('hairStyle', opt.id)}
                  >
                    <div style={{ fontSize: 13, fontWeight: 800 }}>{opt.label}</div>
                    <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 4 }}>
                      {opt.description}
                    </div>
                  </button>
                ))}
              </div>

              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>Màu tóc</div>
              <div className="swatch-row">
                {COLOR_PRESETS.hair.map((col) => (
                  <button
                    key={col}
                    type="button"
                    className={`swatch-btn ${appearance.hairColor === col ? 'selected' : ''}`}
                    style={{ background: col }}
                    onClick={() => updateField('hairColor', col)}
                    aria-label={`Màu tóc ${col}`}
                  />
                ))}
              </div>
            </>
          )}

          {activeTab === 'shirt' && (
            <>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>Kiểu áo</div>
              <div className="style-grid">
                {SHIRT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`style-card ${appearance.shirtStyle === opt.id ? 'selected' : ''}`}
                    onClick={() => updateField('shirtStyle', opt.id)}
                  >
                    <div style={{ fontSize: 13, fontWeight: 800 }}>{opt.label}</div>
                    <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 4 }}>
                      {opt.description}
                    </div>
                  </button>
                ))}
              </div>

              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>Màu áo chính</div>
              <div className="swatch-row">
                {COLOR_PRESETS.shirt.map((col) => (
                  <button
                    key={col}
                    type="button"
                    className={`swatch-btn ${appearance.shirtColor === col ? 'selected' : ''}`}
                    style={{ background: col }}
                    onClick={() => updateField('shirtColor', col)}
                    aria-label={`Màu áo ${col}`}
                  />
                ))}
              </div>

              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>Màu viền / điểm nhấn</div>
              <div className="swatch-row">
                {COLOR_PRESETS.accent.map((col) => (
                  <button
                    key={col}
                    type="button"
                    className={`swatch-btn ${appearance.shirtAccentColor === col ? 'selected' : ''}`}
                    style={{ background: col }}
                    onClick={() => updateField('shirtAccentColor', col)}
                    aria-label={`Màu điểm nhấn ${col}`}
                  />
                ))}
              </div>
            </>
          )}

          {activeTab === 'pants' && (
            <>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>Kiểu quần</div>
              <div className="style-grid">
                {PANTS_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`style-card ${appearance.pantsStyle === opt.id ? 'selected' : ''}`}
                    onClick={() => updateField('pantsStyle', opt.id)}
                  >
                    <div style={{ fontSize: 13, fontWeight: 800 }}>{opt.label}</div>
                    <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 4 }}>
                      {opt.description}
                    </div>
                  </button>
                ))}
              </div>

              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>Màu quần</div>
              <div className="swatch-row">
                {COLOR_PRESETS.pants.map((col) => (
                  <button
                    key={col}
                    type="button"
                    className={`swatch-btn ${appearance.pantsColor === col ? 'selected' : ''}`}
                    style={{ background: col }}
                    onClick={() => updateField('pantsColor', col)}
                    aria-label={`Màu quần ${col}`}
                  />
                ))}
              </div>

              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>Màu giày</div>
              <div className="swatch-row">
                {COLOR_PRESETS.shoes.map((col) => (
                  <button
                    key={col}
                    type="button"
                    className={`swatch-btn ${appearance.shoeColor === col ? 'selected' : ''}`}
                    style={{ background: col }}
                    onClick={() => updateField('shoeColor', col)}
                    aria-label={`Màu giày ${col}`}
                  />
                ))}
              </div>
            </>
          )}

          {activeTab === 'skin' && (
            <>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>Tông màu da</div>
              <div className="swatch-row">
                {COLOR_PRESETS.skin.map((col) => (
                  <button
                    key={col}
                    type="button"
                    className={`swatch-btn ${appearance.skinColor === col ? 'selected' : ''}`}
                    style={{ background: col }}
                    onClick={() => updateField('skinColor', col)}
                    aria-label={`Màu da ${col}`}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
