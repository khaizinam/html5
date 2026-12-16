import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { onlineClient, type OnlineSnapshot } from '../network/onlineClient';
import { loadSavedAppearance } from '../state/appearanceStore';
import {
  clampSensitivity,
  type BotDifficulty,
  type ControlMode,
  type ControlSettings,
  type GraphicsQuality
} from '../state/controlSettingsStore';
import { setCustomMapDefinition } from '../state/customMapStore';
import {
  loadPlayConnectionMode,
  loadPlayerName,
  loadServerUrl,
  savePlayConnectionMode,
  savePlayerName,
  saveServerUrl,
  type PlayConnectionMode
} from '../state/playerProfileStore';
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
    desc: 'Chạm mốc 5 điểm thắng trước • Mỗi round 2 phút • Khởi đầu $800, mua súng & giáp ở Shop [B], đấu chiến thuật 3 đường.',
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

  const [playerName, setPlayerName] = useState<string>(() => loadPlayerName());
  const [nameError, setNameError] = useState<string | null>(null);
  const [playMode, setPlayMode] = useState<PlayConnectionMode>(() => loadPlayConnectionMode());
  const [serverUrl, setServerUrl] = useState<string>(() => loadServerUrl());
  const [onlineSnap, setOnlineSnap] = useState<OnlineSnapshot>(() => onlineClient.getSnapshot());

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

  useEffect(() => {
    const unsubState = onlineClient.subscribe(setOnlineSnap);
    const unsubEvents = onlineClient.subscribeGameEvents((ev) => {
      if (ev.type === 'game_started') {
        navigate(`/play/map/${ev.room.mapId}?mode=${ev.room.mode}&online=1`);
      }
    });
    // Nếu người chơi quay về Menu chính thì giải phóng slot khỏi server ngay
    onlineClient.leaveRoom();
    return () => {
      unsubState();
      unsubEvents();
    };
  }, [navigate]);

  useEffect(() => {
    if (playMode === 'online') {
      onlineClient.connect(serverUrl);
    }
  }, [playMode, serverUrl]);

  const handlePlayerNameChange = (val: string) => {
    setPlayerName(val);
    const saved = savePlayerName(val);
    if (saved) setNameError(null);
  };

  const handleSwitchPlayMode = (nextMode: PlayConnectionMode) => {
    setPlayMode(nextMode);
    savePlayConnectionMode(nextMode);
    if (nextMode === 'offline') {
      onlineClient.disconnect();
    } else {
      onlineClient.connect(serverUrl);
    }
  };

  const requireValidName = (): string | null => {
    const clean = savePlayerName(playerName);
    setPlayerName(clean);
    if (!clean) {
      setNameError('Vui lòng nhập tên nhân vật trước khi tạo hoặc vào phòng!');
      return null;
    }
    setNameError(null);
    return clean;
  };

  const handleJoinOnlineRoom = () => {
    const cleanName = requireValidName();
    if (!cleanName) return;
    onlineClient.joinRoom(cleanName, loadSavedAppearance());
  };

  const isOnline = playMode === 'online';
  const room = onlineSnap.room;
  const occupiedCount = room.slots.filter((s) => s !== null).length;
  const onlineMapLabel = (
    maps.find((m) => m.id === room.mapId)?.name ?? room.mapId.replace(/^de_/, '')
  ).toUpperCase();

  const setControlMode = (mode: ControlMode) => {
    if (mode === controlSettings.controlMode) return;
    onChangeControlSettings({ ...controlSettings, controlMode: mode });
  };

  const setBotDifficulty = (difficulty: BotDifficulty) => {
    if (difficulty === controlSettings.botDifficulty) return;
    onChangeControlSettings({ ...controlSettings, botDifficulty: difficulty });
  };

  const setGraphicsQuality = (quality: GraphicsQuality) => {
    if (quality === controlSettings.graphicsQuality) return;
    onChangeControlSettings({ ...controlSettings, graphicsQuality: quality });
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
          <div className="menu-badge">POLYSTRIKE • VOXEL TACTICAL SHOOTER • 2 MAP × 3 CHẾ ĐỘ</div>
          <h1 className="menu-title">POLYSTRIKE</h1>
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

        {/* Tên nhân vật & Chế độ Offline / Online */}
        <div className="control-settings-panel" style={{ marginBottom: 14 }}>
          <div className="control-settings-header" style={{ gap: 16, flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 260px' }}>
              <div className="control-settings-label">TÊN NHÂN VẬT (LƯU TRONG LOCALSTORAGE)</div>
              <div style={{ display: 'flex', gap: 8, marginTop: 6, alignItems: 'center' }}>
                <input
                  type="text"
                  maxLength={20}
                  value={playerName}
                  onChange={(e) => handlePlayerNameChange(e.target.value)}
                  placeholder="Nhập tên nhân vật của bạn..."
                  style={{
                    flex: 1,
                    padding: '9px 12px',
                    borderRadius: 10,
                    border: nameError
                      ? '1px solid #f43f5e'
                      : '1px solid rgba(148, 163, 184, 0.35)',
                    background: 'rgba(15, 23, 42, 0.78)',
                    color: '#f8fafc',
                    fontSize: 14,
                    outline: 'none'
                  }}
                />
              </div>
              {nameError && (
                <div style={{ color: '#fda4af', fontSize: 12, marginTop: 4 }}>{nameError}</div>
              )}
            </div>

            <div>
              <div className="control-settings-label" style={{ marginBottom: 6 }}>
                CHẾ ĐỘ KẾT NỐI
              </div>
              <div className="control-mode-switch" role="group" aria-label="Offline hoặc Online">
                <button
                  type="button"
                  className={`control-mode-btn ${!isOnline ? 'active' : ''}`}
                  onClick={() => handleSwitchPlayMode('offline')}
                >
                  <span>🖥️</span>
                  <span>Offline</span>
                </button>
                <button
                  type="button"
                  className={`control-mode-btn ${isOnline ? 'active' : ''}`}
                  onClick={() => handleSwitchPlayMode('online')}
                >
                  <span>🌐</span>
                  <span>Online (Socket)</span>
                </button>
              </div>
            </div>
          </div>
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

          <div
            className="control-settings-header"
            style={{
              marginTop: 12,
              paddingTop: 12,
              borderTop: '1px solid rgba(148, 163, 184, 0.18)'
            }}
          >
            <div>
              <div className="control-settings-label">CHẤT LƯỢNG ĐỒ HỌA (TỐI ƯU FPS)</div>
              <div className="control-settings-desc">
                {controlSettings.graphicsQuality === 'low'
                  ? 'Thấp: PixelRatio 1x, tắt khử răng cưa, tầm nhìn 135m, giảm vết đạn & tia lửa để đạt FPS tối đa.'
                  : controlSettings.graphicsQuality === 'medium'
                  ? 'Trung bình: Cân bằng (PixelRatio tối đa 1.25x, khử răng cưa MSAA 2x, tầm nhìn 185m).'
                  : 'Cao: Độ nét tối đa (PixelRatio tối đa 2x, MSAA 4x, tầm nhìn 220m, hiệu ứng đầy đủ).'}
              </div>
            </div>
            <div className="control-mode-switch" role="group" aria-label="Chất lượng đồ họa">
              <button
                type="button"
                className={`control-mode-btn ${controlSettings.graphicsQuality === 'low' ? 'active' : ''}`}
                onClick={() => setGraphicsQuality('low')}
              >
                <span>⚡</span>
                <span>Thấp</span>
              </button>
              <button
                type="button"
                className={`control-mode-btn ${controlSettings.graphicsQuality === 'medium' ? 'active' : ''}`}
                onClick={() => setGraphicsQuality('medium')}
              >
                <span>⚖️</span>
                <span>Vừa</span>
              </button>
              <button
                type="button"
                className={`control-mode-btn ${controlSettings.graphicsQuality === 'high' ? 'active' : ''}`}
                onClick={() => setGraphicsQuality('high')}
              >
                <span>✨</span>
                <span>Cao</span>
              </button>
            </div>
          </div>
        </div>

        {isOnline ? (
          <div className="control-settings-panel" style={{ marginTop: 14 }}>
            <div className="control-settings-header" style={{ flexWrap: 'wrap', gap: 12 }}>
              <div>
                <div className="control-settings-label">
                  ONLINE (.IO) • MAP {onlineMapLabel} • CHẾ ĐỘ TĂNG TIẾN (TỐI ĐA 5 NGƯỜI, KHÔNG BOT)
                </div>
                <div className="control-settings-desc">
                  Trạng thái:{' '}
                  <b
                    style={{
                      color:
                        onlineSnap.status === 'connected'
                          ? '#4ade80'
                          : onlineSnap.status === 'connecting'
                          ? '#facc15'
                          : '#f87171'
                    }}
                  >
                    {onlineSnap.status === 'connected'
                      ? `Đã kết nối${onlineSnap.pingMs !== null ? ` (${onlineSnap.pingMs}ms)` : ''}`
                      : onlineSnap.status === 'connecting'
                      ? 'Đang kết nối...'
                      : 'Chưa kết nối'}
                  </b>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  type="text"
                  value={serverUrl}
                  onChange={(e) => setServerUrl(e.target.value)}
                  style={{
                    width: 220,
                    padding: '7px 10px',
                    borderRadius: 8,
                    border: '1px solid rgba(148, 163, 184, 0.35)',
                    background: 'rgba(15, 23, 42, 0.78)',
                    color: '#e2e8f0',
                    fontSize: 12
                  }}
                />
                <button
                  type="button"
                  className="btn-pill btn-secondary"
                  onClick={() => {
                    const cleanUrl = saveServerUrl(serverUrl);
                    setServerUrl(cleanUrl);
                    onlineClient.disconnect();
                    onlineClient.connect(cleanUrl);
                  }}
                >
                  Kết nối lại
                </button>
              </div>
            </div>

            {onlineSnap.error && (
              <div className="manifest-error" style={{ marginTop: 10 }}>
                {onlineSnap.error}
              </div>
            )}

            {onlineSnap.status === 'connected' && (
              <div
                style={{
                  marginTop: 14,
                  padding: 16,
                  borderRadius: 12,
                  background: 'rgba(15, 23, 42, 0.55)',
                  border: '1px solid rgba(56, 189, 248, 0.25)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 12
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 15, color: '#f8fafc' }}>
                      Phòng {onlineMapLabel} Tăng Tiến ({occupiedCount}/5 người chơi) • Cấp hiện tại:{' '}
                      <span style={{ color: '#facc15' }}>{room.gunGameGlobalLevel}/9</span>
                    </div>
                    <div style={{ fontSize: 13, color: '#94a3b8', marginTop: 3 }}>
                      Vào trận ngay ở cấp súng hiện tại của phòng. Đạt 10/10 cấp sẽ hiện bảng điểm 20s rồi tự động reset ván mới.
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={occupiedCount >= room.maxSlots}
                    className="btn-pill btn-primary"
                    onClick={handleJoinOnlineRoom}
                  >
                    {occupiedCount >= room.maxSlots
                      ? 'Phòng đầy (5/5)'
                      : '▶ VÀO TRẬN ONLINE NGAY'}
                  </button>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                    gap: 8
                  }}
                >
                  {room.slots.map((slot, idx) => (
                    <div
                      key={idx}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: 'rgba(15, 23, 42, 0.72)',
                        border: `1px solid ${
                          slot ? 'rgba(56, 189, 248, 0.35)' : 'rgba(148, 163, 184, 0.14)'
                        }`,
                        fontSize: 12
                      }}
                    >
                      <div style={{ color: '#64748b', fontSize: 11 }}>Slot #{idx + 1}</div>
                      <div style={{ color: slot ? '#f8fafc' : '#475569', fontWeight: 600 }}>
                        {slot ? slot.name : 'Trống'}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <>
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

          </>
        )}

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
