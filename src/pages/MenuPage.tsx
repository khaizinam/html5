import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  clampSensitivity,
  type BotDifficulty,
  type ControlMode,
  type ControlSettings
} from '../state/controlSettingsStore';
import { setCustomMapDefinition } from '../state/customMapStore';
import { fetchMapManifest, loadMapFromLocalFile } from '../three/maps/MapLoader';
import type { MapManifestEntry } from '../three/maps/MapSchema';

type BattleMode = 'match' | 'gungame' | 'awp';

interface BattleModeOption {
  id: BattleMode;
  icon: string;
  name: string;
  tag: string;
  desc: string;
  accent: string;
}

const BATTLE_MODES: BattleModeOption[] = [
  {
    id: 'match',
    icon: '⚔️',
    name: 'Sinh Tử',
    tag: 'ĐẤU ĐỘI 10v10 • SHOP',
    desc: '5 Round × 2 phút • Khởi đầu $800, mua súng & giáp ở Shop [B], đấu chiến thuật 3 đường.',
    accent: '#38bdf8'
  },
  {
    id: 'gungame',
    icon: '🔥',
    name: 'Tăng Tiến',
    tag: '5 NGƯỜI (1 VS 4) • 9 CẤP',
    desc: 'Không giới hạn giờ • Hạ 1 mạng hồi full Máu+Giáp • Đủ 4 mạng +1đ & cả phòng lên cấp • Top 3 điểm.',
    accent: '#f59e0b'
  },
  {
    id: 'awp',
    icon: '🎯',
    name: 'Đấu Súng Nhắm AWP',
    tag: '5 NGƯỜI (1 VS 4) • 1p30 / 30 MẠNG',
    desc: '1p30 hoặc chạm mốc 30 mạng trước • Hồi sinh 3s + 3s bất tử • Đạn vô hạn • AWP 180 dmg xuyên giáp.',
    accent: '#a855f7'
  }
];

interface MenuPageProps {
  controlSettings: ControlSettings;
  onChangeControlSettings: (next: ControlSettings) => void;
}

export const MenuPage: React.FC<MenuPageProps> = ({
  controlSettings,
  onChangeControlSettings
}) => {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedMode, setSelectedMode] = useState<BattleMode>('match');
  const [maps, setMaps] = useState<MapManifestEntry[]>([]);
  const [loadingManifest, setLoadingManifest] = useState(true);
  const [manifestError, setManifestError] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const isTouchMode = controlSettings.controlMode === 'touch_joystick';
  const isHardBot = controlSettings.botDifficulty === 'hard';
  const activeModeMeta =
    BATTLE_MODES.find((item) => item.id === selectedMode) ?? BATTLE_MODES[0];

  const battleMaps = maps.filter((m) => m.mode !== 'practice');

  useEffect(() => {
    let active = true;
    setLoadingManifest(true);
    setManifestError(null);

    fetchMapManifest()
      .then((manifest) => {
        if (!active) return;
        setMaps(manifest.maps);
        setLoadingManifest(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setManifestError(
          err instanceof Error ? err.message : 'Không thể đọc danh mục map (maps/manifest.json).'
        );
        setLoadingManifest(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const setControlMode = (mode: ControlMode) => {
    if (mode === controlSettings.controlMode) return;
    onChangeControlSettings({ ...controlSettings, controlMode: mode });
  };

  const setBotDifficulty = (difficulty: BotDifficulty) => {
    if (difficulty === controlSettings.botDifficulty) return;
    onChangeControlSettings({ ...controlSettings, botDifficulty: difficulty });
  };

  const setSensitivity = (val: number) => {
    onChangeControlSettings({
      ...controlSettings,
      cameraSensitivity: clampSensitivity(val)
    });
  };

  const handleImportMapFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError(null);
    try {
      const parsed = await loadMapFromLocalFile(file);
      setCustomMapDefinition(parsed);
      navigate('/play/custom');
    } catch (err: unknown) {
      setImportError(err instanceof Error ? err.message : 'Không thể nạp file map đã chọn.');
    }
  };

  return (
    <div className="menu-screen">
      <div className="menu-container">
        <div className="menu-header">
          <div className="menu-badge">VOXEL TACTICAL SHOOTER • 2 MAP × 3 CHẾ ĐỘ</div>
          <h1 className="menu-title">CHỌN CHẾ ĐỘ &amp; BẢN ĐỒ</h1>
          <p className="menu-subtitle">
            {isTouchMode ? (
              <>
                <b>Joystick trái</b> di chuyển • <b>Vuốt màn hình / kéo nút Bắn</b> xoay góc nhìn •{' '}
                <b>Nút bên phải</b> Bắn, Nhắm, Nhảy, Nạp đạn
              </>
            ) : (
              <>
                Bấm <b>B</b> Shop • <b>1-3</b> Ô vũ khí • <b>Q</b> đổi nhanh • <b>G</b> vứt súng •{' '}
                <b>E</b> nhặt súng • <b>TAB</b> bảng điểm • <b>C/Ctrl</b> ngồi
              </>
            )}
          </p>
        </div>

        {/* Cài đặt điều khiển & Độ khó Bot */}
        <div className="control-settings-panel">
          <div className="control-settings-header">
            <div>
              <div className="control-settings-label">CÀI ĐẶT ĐIỀU KHIỂN (DESKTOP &amp; TABLET)</div>
              <div className="control-settings-desc">
                Chuyển đổi linh hoạt giữa bàn phím + chuột và cảm ứng Joystick bất cứ lúc nào.
              </div>
            </div>
            <div className="control-mode-switch" role="group" aria-label="Chế độ điều khiển">
              <button
                type="button"
                className={`control-mode-btn ${!isTouchMode ? 'active' : ''}`}
                onClick={() => setControlMode('keyboard_mouse')}
              >
                <span>⌨️</span>
                <span>Phím + Chuột</span>
              </button>
              <button
                type="button"
                className={`control-mode-btn ${isTouchMode ? 'active' : ''}`}
                onClick={() => setControlMode('touch_joystick')}
              >
                <span>🕹️</span>
                <span>Cảm ứng Joystick</span>
              </button>
            </div>
          </div>

          <div className="control-sensitivity-row">
            <label htmlFor="menu-sens-slider" className="control-sens-label">
              Độ nhạy xoay góc nhìn: <b>{controlSettings.cameraSensitivity.toFixed(2)}x</b>
            </label>
            <input
              id="menu-sens-slider"
              type="range"
              min={0.4}
              max={2.2}
              step={0.05}
              value={controlSettings.cameraSensitivity}
              onChange={(e) => setSensitivity(Number(e.target.value))}
              className="control-sens-slider"
            />
          </div>

          <div
            className="control-settings-header"
            style={{
              marginTop: 12,
              paddingTop: 12,
              borderTop: '1px solid rgba(148, 163, 184, 0.18)'
            }}
          >
            <div>
              <div className="control-settings-label">ĐỘ KHÓ BOT (100% SÁT THƯƠNG THẬT)</div>
              <div className="control-settings-desc">
                {isHardBot
                  ? 'Khó: Bot phản xạ rất nhanh, độ chuẩn cao, tỉ lệ Headshot 30%.'
                  : 'Trung bình: Bot phản xạ cân bằng, độ chuẩn vừa, tỉ lệ Headshot 18%.'}
              </div>
            </div>
            <div className="control-mode-switch" role="group" aria-label="Độ khó Bot">
              <button
                type="button"
                className={`control-mode-btn ${!isHardBot ? 'active' : ''}`}
                onClick={() => setBotDifficulty('medium')}
              >
                <span>⚔️</span>
                <span>Trung bình</span>
              </button>
              <button
                type="button"
                className={`control-mode-btn ${isHardBot ? 'active' : ''}`}
                onClick={() => setBotDifficulty('hard')}
              >
                <span>🔥</span>
                <span>Khó</span>
              </button>
            </div>
          </div>
        </div>

        {/* BƯỚC 1: CHỌN 1 TRONG 3 CHẾ ĐỘ CHƠI */}
        <div className="menu-section-heading">1. CHỌN CHẾ ĐỘ CHƠI</div>
        <div className="mode-selector-grid" role="radiogroup" aria-label="Chọn chế độ chơi">
          {BATTLE_MODES.map((m) => {
            const active = selectedMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={active}
                className={`mode-selector-card ${active ? 'active' : ''}`}
                style={active ? { borderColor: m.accent } : undefined}
                onClick={() => setSelectedMode(m.id)}
              >
                <div className="mode-selector-top">
                  <span className="mode-selector-tag" style={{ color: m.accent }}>
                    {m.tag}
                  </span>
                  {active && <span className="mode-selected-pill">ĐANG CHỌN</span>}
                </div>
                <div className="mode-selector-name">
                  <span>{m.icon}</span>
                  <span>{m.name}</span>
                </div>
                <div className="mode-selector-desc">{m.desc}</div>
              </button>
            );
          })}
        </div>

        {/* BƯỚC 2: CHỌN 1 TRONG 2 BẢN ĐỒ (FROZEN HOẶC CONSTRUCTION) */}
        <div className="menu-section-heading" style={{ marginTop: 18 }}>
          2. CHỌN BẢN ĐỒ ĐỂ BẮT ĐẦU ({activeModeMeta.icon} {activeModeMeta.name.toUpperCase()})
        </div>

        {loadingManifest && (
          <div className="map-status-box">Đang đọc danh mục map từ thư mục maps/...</div>
        )}

        {manifestError && (
          <div className="map-status-box error">
            <div>{manifestError}</div>
            <div style={{ fontSize: 12, opacity: 0.8, marginTop: 4 }}>
              Hãy chạy game qua web server (ví dụ <code>npm run preview</code>) hoặc dùng nút
              &ldquo;Nạp File Map (.map.json)&rdquo; bên dưới.
            </div>
          </div>
        )}

        {!loadingManifest && battleMaps.length > 0 && (
          <div className="menu-cards two-col">
            {battleMaps.map((m) => (
              <Link
                key={m.id}
                to={`/play/map/${encodeURIComponent(m.id)}?mode=${selectedMode}`}
                className={`menu-mode-card ${selectedMode}`}
              >
                <div className="menu-mode-top">
                  <span className="menu-mode-tag" style={{ color: m.accentColor }}>
                    {m.tag}
                  </span>
                  <span className="menu-map-file-pill">
                    {m.file} • {m.sizeLabel}
                  </span>
                </div>
                <div className="menu-mode-name">{m.name}</div>
                <p className="menu-mode-desc">{m.description}</p>
                <div className="menu-mode-meta" style={{ color: activeModeMeta.accent }}>
                  ▶ Vào chơi {activeModeMeta.icon} {activeModeMeta.name} trên {m.name} →
                </div>
              </Link>
            ))}
          </div>
        )}

        {importError && (
          <div className="map-status-box error" style={{ marginTop: 14 }}>
            {importError}
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,.map.json,application/json"
          style={{ display: 'none' }}
          onChange={handleImportMapFile}
        />

        <div className="menu-footer-actions">
          <Link to="/play/practice" className="btn-pill btn-secondary">
            <span>🎯</span>
            <span>Trường Tập Bắn</span>
          </Link>

          <button
            type="button"
            className="btn-pill btn-primary"
            onClick={() => fileInputRef.current?.click()}
          >
            <span>📂</span>
            <span>Nạp File Map Ngoài (.map.json)</span>
          </button>

          <Link to="/wardrobe" className="btn-pill btn-secondary">
            <span>👕</span>
            <span>Tủ Đồ Nhân Vật</span>
          </Link>
        </div>
      </div>
    </div>
  );
};
