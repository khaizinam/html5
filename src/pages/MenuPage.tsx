import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { onlineClient, type OnlineSnapshot } from '../network/onlineClient';
import { loadSavedSoldierVariant } from '../state/appearanceStore';
import {
  clampSensitivity,
  type BotDifficulty,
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
import type { CharacterAppearance } from '../three/character/types';
import { fetchMapManifest, loadMapFromLocalFile } from '../three/maps/MapLoader';
import type { MapManifestEntry } from '../three/maps/MapSchema';
import {
  WardrobePreviewEngine,
  type LobbyPreviewMotion
} from '../three/WardrobePreviewEngine';

type BattleMode = 'match' | 'gungame' | 'awp';

interface BattleModeOption {
  id: BattleMode;
  icon: string;
  name: string;
  shortName: string;
  playersBadge: string;
  shortDesc: string;
  desc: string;
  accent: string;
  themeClass: string;
}

const BATTLE_MODES: BattleModeOption[] = [
  {
    id: 'match',
    icon: '⚔️',
    name: 'SINH TỬ',
    shortName: 'SINH TỬ',
    playersBadge: '10v10',
    shortDesc: 'Đấu đội 10v10 • Shop',
    desc: 'Chạm mốc 5 điểm thắng trước • 2 phút/round • Mua súng & giáp tại Shop [B], đấu chiến thuật 3 đường.',
    accent: '#38bdf8',
    themeClass: 'theme-match'
  },
  {
    id: 'gungame',
    icon: '🔥',
    name: 'TĂNG TIẾN',
    shortName: 'TĂNG TIẾN',
    playersBadge: '5 (1v4)',
    shortDesc: 'FFA • 9 cấp vũ khí',
    desc: 'Hạ 1 mạng hồi full Máu+Giáp • Đủ 4 mạng +1đ & cả phòng lên cấp súng • Top 3 điểm cao nhất.',
    accent: '#f59e0b',
    themeClass: 'theme-gungame'
  },
  {
    id: 'awp',
    icon: '🎯',
    name: 'ĐẤU AWP',
    shortName: 'ĐẤU AWP',
    playersBadge: '5 (1v4)',
    shortDesc: '1p30 / 30 mạng • AWP',
    desc: '1p30 hoặc chạm 30 mạng trước • Hồi sinh 3s + bất tử 3s • Đạn vô hạn • AWP 180 dmg xuyên giáp.',
    accent: '#a855f7',
    themeClass: 'theme-awp'
  }
];

interface MenuPageProps {
  appearance: CharacterAppearance;
  controlSettings: ControlSettings;
  onChangeControlSettings: (next: ControlSettings) => void;
}

const CrosshairLogo: React.FC<{ size?: number }> = ({ size = 28 }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <circle cx="16" cy="16" r="10.5" stroke="#38bdf8" strokeWidth="2.5" />
    <circle cx="16" cy="16" r="3" fill="#e0f2fe" />
    <path
      d="M16 2v6M16 24v6M2 16h6M24 16h6"
      stroke="#7dd3fc"
      strokeWidth="2.5"
      strokeLinecap="round"
    />
  </svg>
);

const VoxelAvatar: React.FC<{ appearance: CharacterAppearance; size?: number }> = ({
  appearance,
  size = 48
}) => {
  const skin = appearance.skinColor || '#f1c27d';
  return (
    <div
      className="lobby-voxel-avatar"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 40 40" width="100%" height="100%">
        <defs>
          <linearGradient id="avBg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1d4ed8" />
            <stop offset="100%" stopColor="#0f172a" />
          </linearGradient>
        </defs>
        <rect width="40" height="40" rx="8" fill="url(#avBg)" />
        {/* Vai giáp & áo rằn ri */}
        <rect x="6" y="29" width="28" height="11" rx="3" fill="#334155" />
        <rect x="11" y="29" width="18" height="11" fill="#0f172a" />
        <rect x="15" y="33" width="10" height="4" rx="1" fill="#1e293b" stroke="#38bdf8" strokeWidth="0.7" />
        {/* Tai nghe chiến thuật */}
        <rect x="7" y="16" width="4" height="9" rx="1" fill="#1e293b" />
        <rect x="29" y="16" width="4" height="9" rx="1" fill="#1e293b" />
        {/* Đầu & mặt */}
        <rect x="11" y="13" width="18" height="15" rx="2" fill={skin} />
        {/* Mũ bảo hộ + kính tác chiến */}
        <rect x="9" y="6" width="22" height="10" rx="2.5" fill="#0f172a" />
        <rect x="9" y="13" width="22" height="2" fill="#38bdf8" />
        <rect x="17" y="4.5" width="6" height="4.5" rx="1" fill="#1e293b" />
        <rect x="11.5" y="9" width="17" height="5" rx="1.2" fill="#1e293b" />
        <rect x="13" y="10.2" width="6" height="2.6" rx="0.6" fill="#38bdf8" opacity="0.75" />
        <rect x="21" y="10.2" width="6" height="2.6" rx="0.6" fill="#38bdf8" opacity="0.75" />
        {/* Lông mày & mắt */}
        <path d="M13 17.5 L18 18.8" stroke="#0f172a" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M27 17.5 L22 18.8" stroke="#0f172a" strokeWidth="1.6" strokeLinecap="round" />
        <rect x="14" y="19.2" width="3.8" height="3.2" rx="0.5" fill="#ffffff" />
        <rect x="22.2" y="19.2" width="3.8" height="3.2" rx="0.5" fill="#ffffff" />
        <rect x="15" y="19.6" width="2.2" height="2.5" rx="0.4" fill="#0f172a" />
        <rect x="23" y="19.6" width="2.2" height="2.5" rx="0.4" fill="#0f172a" />
        {/* Khẩu trang balaclava đen */}
        <rect x="10.5" y="22.5" width="19" height="6" rx="1.2" fill="#0f172a" />
      </svg>
    </div>
  );
};

export const MenuPage: React.FC<MenuPageProps> = ({
  appearance,
  controlSettings,
  onChangeControlSettings
}) => {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const previewEngineRef = useRef<WardrobePreviewEngine | null>(null);
  const dragPointerIdRef = useRef<number | null>(null);
  const lastDragPosRef = useRef({ x: 0, y: 0 });
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedMode, setSelectedMode] = useState<BattleMode>('match');
  const [selectedMapId, setSelectedMapId] = useState<string>('de_frozen');
  const [maps, setMaps] = useState<MapManifestEntry[]>([]);
  const [loadingManifest, setLoadingManifest] = useState(true);
  const [manifestError, setManifestError] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const [playerName, setPlayerName] = useState<string>(() => loadPlayerName());
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [playMode, setPlayMode] = useState<PlayConnectionMode>(() => loadPlayConnectionMode());
  const [serverUrl, setServerUrl] = useState<string>(() => loadServerUrl());
  const [onlineSnap, setOnlineSnap] = useState<OnlineSnapshot>(() => onlineClient.getSnapshot());
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [previewMotion, setPreviewMotion] = useState<LobbyPreviewMotion>('idle');

  const isHardBot = controlSettings.botDifficulty === 'hard';
  const activeModeMeta =
    BATTLE_MODES.find((item) => item.id === selectedMode) ?? BATTLE_MODES[0];
  const battleMaps = maps.filter((m) => m.mode !== 'practice');
  const selectedMap =
    battleMaps.find((m) => m.id === selectedMapId) ?? battleMaps[0] ?? null;

  // Khởi tạo sân khấu 3D nhân vật ở giữa sảnh chờ
  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el) return;
    const engine = new WardrobePreviewEngine(el, appearance, {
      transparent: true,
      lobbyStyle: true,
      variant: loadSavedSoldierVariant()
    });
    previewEngineRef.current = engine;
    return () => {
      engine.dispose();
      previewEngineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    previewEngineRef.current?.setAppearance(appearance);
  }, [appearance]);

  useEffect(() => {
    previewEngineRef.current?.setMotion(previewMotion);
  }, [previewMotion]);

  // Đóng modal cài đặt bằng phím Escape
  useEffect(() => {
    if (!isSettingsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsSettingsOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isSettingsOpen]);

  useEffect(() => {
    let active = true;
    setLoadingManifest(true);
    setManifestError(null);

    fetchMapManifest()
      .then((manifest) => {
        if (!active) return;
        setMaps(manifest.maps);
        const firstBattle = manifest.maps.find((m) => m.mode !== 'practice');
        if (firstBattle) {
          setSelectedMapId((prev) =>
            manifest.maps.some((m) => m.id === prev && m.mode !== 'practice')
              ? prev
              : firstBattle.id
          );
        }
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

  const startEditName = () => {
    setIsEditingName(true);
    setTimeout(() => nameInputRef.current?.focus(), 0);
  };

  const finishEditName = () => {
    const clean = savePlayerName(playerName);
    setPlayerName(clean);
    if (clean) setNameError(null);
    setIsEditingName(false);
  };

  const handleSwitchPlayMode = (nextMode: PlayConnectionMode) => {
    setPlayMode(nextMode);
    savePlayConnectionMode(nextMode);
    setNameError(null);
    if (nextMode === 'offline') {
      onlineClient.disconnect();
    } else {
      onlineClient.connect(serverUrl);
    }
  };

  const handleReconnectServer = () => {
    const cleanUrl = saveServerUrl(serverUrl);
    setServerUrl(cleanUrl);
    onlineClient.disconnect();
    onlineClient.connect(cleanUrl);
  };

  const requireValidName = (): string | null => {
    const clean = savePlayerName(playerName);
    setPlayerName(clean);
    if (!clean) {
      setNameError('Vui lòng nhập tên nhân vật trước khi vào phòng Online!');
      startEditName();
      return null;
    }
    setNameError(null);
    return clean;
  };

  const handleJoinOnlineRoom = () => {
    const cleanName = requireValidName();
    if (!cleanName) return;
    onlineClient.joinRoom(cleanName, appearance);
  };

  const handleStartMatch = () => {
    if (isOnline) {
      if (onlineSnap.status !== 'connected') {
        handleReconnectServer();
        return;
      }
      if (occupiedCount < room.maxSlots) {
        handleJoinOnlineRoom();
      }
      return;
    }
    const targetId = selectedMap?.id ?? 'de_frozen';
    navigate(`/play/map/${encodeURIComponent(targetId)}?mode=${selectedMode}`);
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragPointerIdRef.current = e.pointerId;
    lastDragPosRef.current = { x: e.clientX, y: e.clientY };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragPointerIdRef.current !== e.pointerId) return;
    const dx = e.clientX - lastDragPosRef.current.x;
    const dy = e.clientY - lastDragPosRef.current.y;
    lastDragPosRef.current = { x: e.clientX, y: e.clientY };
    previewEngineRef.current?.rotatePreview(dx, dy);
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragPointerIdRef.current !== e.pointerId) return;
    dragPointerIdRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
  };

  const isOnline = playMode === 'online';
  const room = onlineSnap.room;
  const occupiedCount = room.slots.filter((s) => s !== null).length;
  const onlineMapLabel = (
    maps.find((m) => m.id === room.mapId)?.name ?? room.mapId.replace(/^de_/, '')
  ).toUpperCase();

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

  const displayName = playerName.trim() || 'PolyPlayer';
  const startDisabled = isOnline
    ? onlineSnap.status === 'connecting' ||
      (onlineSnap.status === 'connected' && occupiedCount >= room.maxSlots)
    : loadingManifest && !selectedMap;

  const startLabel = isOnline
    ? onlineSnap.status === 'connecting'
      ? 'ĐANG KẾT NỐI'
      : onlineSnap.status !== 'connected'
      ? 'KẾT NỐI LẠI'
      : occupiedCount >= room.maxSlots
      ? 'PHÒNG ĐẦY'
      : 'VÀO TRẬN'
    : 'BẮT ĐẦU';

  return (
    <div className="lobby-root">
      {/* 1. NỀN ĐẤU TRƯỜNG TACTICAL TOÀN MÀN HÌNH */}
      <div className="lobby-backdrop" aria-hidden="true">
        <div className="lobby-sky-glow" />
        <div className="lobby-horizon-glow" />
        <div className="lobby-wall-left">
          <div className="lobby-wall-stencil">POLYSTRIKE</div>
        </div>
        <div className="lobby-wall-right" />
        <div className="lobby-floor-grid" />
        <div className="lobby-vignette" />
      </div>

      {/* 2. SÂN KHẤU NHÂN VẬT 3D (KÉO ĐỂ XOAY 360°) */}
      <div
        ref={previewContainerRef}
        className="lobby-stage-canvas"
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={handleStagePointerUp}
        title="Kéo chuột để xoay nhân vật"
      />

      {/* Bộ chọn 3 dáng chuyển động xem trước: Đứng / Đi / Chạy */}
      <div className="lobby-motion-bar" role="group" aria-label="Chuyển động mô hình">
        {(
          [
            { id: 'idle', label: 'Đứng', icon: '🧍' },
            { id: 'walk', label: 'Đi', icon: '🚶' },
            { id: 'run', label: 'Chạy', icon: '🏃' }
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            className={`lobby-motion-btn ${previewMotion === item.id ? 'active' : ''}`}
            onClick={() => setPreviewMotion(item.id)}
          >
            <span>{item.icon}</span>
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      {/* 3. THANH TRÊN CÙNG (gọn gàng, không lặp lại nút chức năng) */}
      <header className="lobby-topbar">
        <div className="lobby-brand">
          <CrosshairLogo size={26} />
          <span className="lobby-brand-text">POLYSTRIKE</span>
        </div>

        <div className="lobby-top-right">
          <span className="lobby-top-tagline">VOXEL TACTICAL SHOOTER</span>
        </div>
      </header>

      {/* 4. KHÔNG GIAN CHÍNH (TRÁI + PHẢI, Ở GIỮA ĐỂ TRỐNG CHO NHÂN VẬT 3D) */}
      <main className="lobby-main">
        {/* CỘT TRÁI */}
        <aside className="lobby-left">
          {/* Thẻ hồ sơ người chơi (nơi duy nhất đổi tên) */}
          <div className="lobby-profile-card">
            <div className="lobby-profile-avatar-link">
              <VoxelAvatar appearance={appearance} size={50} />
            </div>
            <div className="lobby-profile-info">
              {isEditingName ? (
                <input
                  ref={nameInputRef}
                  type="text"
                  maxLength={20}
                  value={playerName}
                  onChange={(e) => handlePlayerNameChange(e.target.value)}
                  onBlur={finishEditName}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') finishEditName();
                    if (e.key === 'Escape') setIsEditingName(false);
                  }}
                  placeholder="Nhập tên..."
                  className="lobby-name-input"
                />
              ) : (
                <button
                  type="button"
                  className="lobby-name-display"
                  onClick={startEditName}
                  title="Bấm để đổi tên nhân vật"
                >
                  <span className="lobby-name-text">{displayName}</span>
                  <span className="lobby-name-edit">✎</span>
                </button>
              )}
              <div className="lobby-profile-sub">
                <span>Người chơi</span>
                <div className="lobby-profile-bar">
                  <div className="lobby-profile-bar-fill" />
                </div>
              </div>
            </div>
          </div>

          {nameError && <div className="lobby-inline-error">{nameError}</div>}

          {/* Danh sách menu dọc (mỗi chức năng chỉ xuất hiện duy nhất tại đây) */}
          <nav className="lobby-side-menu" aria-label="Menu sảnh chờ">
            <Link to="/wardrobe" className="lobby-side-btn primary">
              <span className="lobby-side-icon">👕</span>
              <span>Tùy Chỉnh Nhân Vật</span>
            </Link>
            <Link to="/play/practice" className="lobby-side-btn">
              <span className="lobby-side-icon">🎯</span>
              <span>Trường Tập Bắn</span>
            </Link>
            <button
              type="button"
              className="lobby-side-btn"
              onClick={() => fileInputRef.current?.click()}
            >
              <span className="lobby-side-icon">📂</span>
              <span>Nạp Map (.map.json)</span>
            </button>
            <button
              type="button"
              className="lobby-side-btn"
              onClick={() => setIsSettingsOpen(true)}
            >
              <span className="lobby-side-icon">⚙️</span>
              <span>Cài Đặt</span>
            </button>
          </nav>

          {importError && <div className="lobby-inline-error">{importError}</div>}

          {/* Thẻ nổi bật góc trái dưới (trạng thái Online hoặc thông tin nhanh) */}
          <div className="lobby-feature-banner">
            {isOnline ? (
              <>
                <div className="lobby-banner-eyebrow">PHÒNG ONLINE • .IO</div>
                <div className="lobby-banner-title">
                  {onlineSnap.status === 'connected'
                    ? `${onlineMapLabel}`
                    : 'KẾT NỐI SOCKET'}
                </div>
                <div className="lobby-banner-meta">
                  {onlineSnap.status === 'connected'
                    ? `${occupiedCount}/${room.maxSlots} người • Cấp ${room.gunGameGlobalLevel}/9`
                    : onlineSnap.status === 'connecting'
                    ? 'Đang kết nối máy chủ...'
                    : 'Chưa kết nối được máy chủ'}
                </div>
              </>
            ) : (
              <>
                <div className="lobby-banner-eyebrow">PHÍM TẮT CHIẾN ĐẤU</div>
                <div className="lobby-banner-title">PHÍM + CHUỘT</div>
                <div className="lobby-banner-meta">
                  <b>B</b> Shop • <b>1-3</b> Súng • <b>Q</b> Đổi • <b>G</b> Vứt • <b>E</b> Nhặt
                </div>
              </>
            )}
          </div>
        </aside>

        {/* CỘT PHẢI: CHỌN CHẾ ĐỘ CHƠI + BẢN ĐỒ + BẮT ĐẦU */}
        <section className="lobby-right" aria-label="Chọn chế độ và bản đồ">
          {isOnline ? (
            <>
              <div className="lobby-section-title">PHÒNG ONLINE (SOCKET)</div>

              <div className="lobby-featured-card theme-gungame">
                <div className="lobby-featured-art" aria-hidden="true" />
                <div className="lobby-featured-badge">
                  <span>👥</span>
                  <span>
                    {onlineSnap.status === 'connected'
                      ? `${occupiedCount}/${room.maxSlots}`
                      : '0/5'}
                  </span>
                </div>
                <div className="lobby-featured-content">
                  <div className="lobby-featured-kicker">
                    TĂNG TIẾN FFA • KHÔNG BOT • CẤP {room.gunGameGlobalLevel}/9
                  </div>
                  <div className="lobby-featured-name">MAP {onlineMapLabel}</div>
                  <div className="lobby-featured-desc">
                    Vào trận ngay ở cấp súng hiện tại của phòng. Đạt 10/10 cấp sẽ hiện bảng điểm 20s rồi tự reset ván mới.
                  </div>
                </div>
              </div>

              {/* 5 slot phòng Online */}
              <div className="lobby-panel-box">
                <div className="lobby-panel-head">
                  <span>👥 NGƯỜI CHƠI TRONG PHÒNG</span>
                  <span
                    className={`lobby-status-pill ${
                      onlineSnap.status === 'connected'
                        ? 'ok'
                        : onlineSnap.status === 'connecting'
                        ? 'warn'
                        : 'err'
                    }`}
                  >
                    {onlineSnap.status === 'connected'
                      ? `Đã kết nối${onlineSnap.pingMs !== null ? ` • ${onlineSnap.pingMs}ms` : ''}`
                      : onlineSnap.status === 'connecting'
                      ? 'Đang kết nối...'
                      : 'Mất kết nối'}
                  </span>
                </div>

                {onlineSnap.error && (
                  <div className="lobby-inline-error" style={{ marginBottom: 8 }}>
                    {onlineSnap.error}
                  </div>
                )}

                <div className="lobby-slots-grid">
                  {room.slots.map((slot, idx) => (
                    <div key={idx} className={`lobby-slot-item ${slot ? 'filled' : ''}`}>
                      <span className="lobby-slot-num">#{idx + 1}</span>
                      <span className="lobby-slot-name">{slot ? slot.name : 'Trống'}</span>
                    </div>
                  ))}
                </div>

                <div className="lobby-server-row">
                  <input
                    type="text"
                    value={serverUrl}
                    onChange={(e) => setServerUrl(e.target.value)}
                    placeholder="ws://localhost:3001"
                    className="lobby-server-input"
                  />
                  <button
                    type="button"
                    className="lobby-server-btn"
                    onClick={handleReconnectServer}
                  >
                    Kết nối lại
                  </button>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="lobby-section-title">CHỌN CHẾ ĐỘ CHƠI</div>

              {/* Thẻ xem trước chế độ đang chọn (chỉ hiển thị thông tin, không lặp nút Bắt đầu) */}
              <div
                className={`lobby-featured-card ${activeModeMeta.themeClass}`}
                style={{ '--mode-accent': activeModeMeta.accent } as React.CSSProperties}
              >
                <div className="lobby-featured-art" aria-hidden="true" />
                <div className="lobby-featured-badge">
                  <span>👥</span>
                  <span>{activeModeMeta.playersBadge}</span>
                </div>
                <div className="lobby-featured-content">
                  <div className="lobby-featured-kicker">
                    {activeModeMeta.icon} {activeModeMeta.shortDesc.toUpperCase()}
                  </div>
                  <div className="lobby-featured-name">{activeModeMeta.name}</div>
                  <div className="lobby-featured-desc">{activeModeMeta.desc}</div>
                </div>
              </div>

              {/* 3 thẻ chế độ nhỏ bên dưới */}
              <div className="lobby-mode-grid" role="radiogroup" aria-label="Chọn chế độ chơi">
                {BATTLE_MODES.map((m) => {
                  const active = selectedMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={`lobby-mode-tile ${m.themeClass} ${active ? 'active' : ''}`}
                      style={{ '--mode-accent': m.accent } as React.CSSProperties}
                      onClick={() => setSelectedMode(m.id)}
                    >
                      <div className="lobby-tile-art" aria-hidden="true" />
                      <div className="lobby-tile-badge">{m.playersBadge}</div>
                      <div className="lobby-tile-body">
                        <div className="lobby-tile-title">
                          <span>{m.icon}</span>
                          <span>{m.shortName}</span>
                        </div>
                        <div className="lobby-tile-sub">{m.shortDesc}</div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Khung chọn bản đồ (thay vị trí 'Nhiệm vụ hôm nay' của mockup) */}
              <div className="lobby-panel-box">
                <div className="lobby-panel-head">
                  <span>🗺️ CHỌN BẢN ĐỒ</span>
                  <span style={{ opacity: 0.65, fontSize: 11 }}>{battleMaps.length} bản đồ</span>
                </div>

                {loadingManifest && (
                  <div className="lobby-map-empty">Đang đọc danh mục bản đồ...</div>
                )}

                {manifestError && (
                  <div className="lobby-inline-error">{manifestError}</div>
                )}

                {!loadingManifest && battleMaps.length > 0 && (
                  <div className="lobby-map-list" role="radiogroup" aria-label="Chọn bản đồ">
                    {battleMaps.map((m) => {
                      const active = (selectedMap?.id ?? '') === m.id;
                      const isFrozen = m.id.includes('frozen');
                      return (
                        <button
                          key={m.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={`lobby-map-row ${active ? 'active' : ''} ${
                            isFrozen ? 'map-frozen' : 'map-construction'
                          }`}
                          style={{ '--map-accent': m.accentColor } as React.CSSProperties}
                          onClick={() => setSelectedMapId(m.id)}
                        >
                          <div className="lobby-map-thumb" aria-hidden="true">
                            {isFrozen ? '❄️' : '🏗️'}
                          </div>
                          <div className="lobby-map-meta">
                            <div className="lobby-map-name">
                              {m.name.replace(/^[^\p{L}\p{N}]+/u, '')}
                            </div>
                            <div className="lobby-map-sub">{m.sizeLabel} • 3 chế độ</div>
                          </div>
                          <span className="lobby-map-check">{active ? '✓' : ''}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}

          {/* Thanh BẮT ĐẦU góc phải dưới */}
          <div className="lobby-start-bar">
            <button
              type="button"
              className="lobby-quick-toggle"
              onClick={() => handleSwitchPlayMode(isOnline ? 'offline' : 'online')}
              title="Chuyển đổi giữa chế độ Offline (với Bot) và Online (Socket)"
            >
              <span className="lobby-quick-icon">{isOnline ? '🌐' : '⚡'}</span>
              <span>Chế độ Online</span>
              <span className={`lobby-switch-track ${isOnline ? 'on' : ''}`}>
                <span className="lobby-switch-thumb" />
              </span>
            </button>

            <button
              type="button"
              className="lobby-start-btn"
              onClick={handleStartMatch}
              disabled={startDisabled}
            >
              <span className="lobby-start-inner">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="2.4" />
                  <circle cx="12" cy="12" r="2.2" fill="currentColor" />
                  <path
                    d="M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                </svg>
                <span>{startLabel}</span>
                <span className="lobby-start-chev">»</span>
              </span>
            </button>
          </div>
        </section>
      </main>

      {/* 5. THANH TRẠNG THÁI DƯỚI CÙNG */}
      <footer className="lobby-bottombar">
        <div className="lobby-bottom-left">
          <div className="lobby-ping-indicator">
            <span
              className={`lobby-ping-dot ${
                !isOnline
                  ? 'ok'
                  : onlineSnap.status === 'connected'
                  ? 'ok'
                  : onlineSnap.status === 'connecting'
                  ? 'warn'
                  : 'err'
              }`}
            />
            <span>
              {!isOnline
                ? 'Offline • Sẵn sàng'
                : onlineSnap.status === 'connected'
                ? onlineSnap.pingMs !== null
                  ? `${onlineSnap.pingMs}ms`
                  : 'Online'
                : onlineSnap.status === 'connecting'
                ? 'Đang kết nối...'
                : 'Mất kết nối'}
            </span>
          </div>
          <span className="lobby-bottom-sep" />
          <span className="lobby-bottom-item">⌨️ Phím + Chuột</span>
        </div>
        <div className="lobby-bottom-hint">Kéo nhân vật ở giữa để xoay 360°</div>
      </footer>

      {/* Input ẩn để nạp file .map.json */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.map.json,application/json"
        style={{ display: 'none' }}
        onChange={handleImportMapFile}
      />

      {/* 6. MODAL CÀI ĐẶT */}
      {isSettingsOpen && (
        <div
          className="lobby-modal-backdrop"
          onClick={() => setIsSettingsOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Cài đặt game"
        >
          <div className="lobby-modal" onClick={(e) => e.stopPropagation()}>
            <div className="lobby-modal-head">
              <div>
                <div className="lobby-modal-eyebrow">POLYSTRIKE • HỆ THỐNG</div>
                <h2 className="lobby-modal-title">Cài Đặt &amp; Đồ Họa</h2>
              </div>
              <button
                type="button"
                className="lobby-modal-close"
                onClick={() => setIsSettingsOpen(false)}
                aria-label="Đóng"
              >
                ✕
              </button>
            </div>

            <div className="lobby-setting-group">
              <div className="lobby-setting-row">
                <label htmlFor="lobby-sens-slider" className="lobby-setting-label">
                  Độ nhạy xoay góc nhìn
                </label>
                <span className="lobby-setting-val">
                  {controlSettings.cameraSensitivity.toFixed(2)}x
                </span>
              </div>
              <input
                id="lobby-sens-slider"
                type="range"
                min={0.4}
                max={2.2}
                step={0.05}
                value={controlSettings.cameraSensitivity}
                onChange={(e) => setSensitivity(Number(e.target.value))}
                className="control-sens-slider"
              />
            </div>

            <div className="lobby-setting-group">
              <div className="lobby-setting-row">
                <div>
                  <div className="lobby-setting-label">Độ khó Bot (100% sát thương thật)</div>
                  <div className="lobby-setting-desc">
                    {isHardBot
                      ? 'Khó: phản xạ nhanh hơn, tỉ lệ Headshot 30%.'
                      : 'Trung bình: cân bằng, tỉ lệ Headshot 18%.'}
                  </div>
                </div>
                <div className="control-mode-switch" role="group" aria-label="Độ khó Bot">
                  <button
                    type="button"
                    className={`control-mode-btn ${!isHardBot ? 'active' : ''}`}
                    onClick={() => setBotDifficulty('medium')}
                  >
                    ⚔️ Vừa
                  </button>
                  <button
                    type="button"
                    className={`control-mode-btn ${isHardBot ? 'active' : ''}`}
                    onClick={() => setBotDifficulty('hard')}
                  >
                    🔥 Khó
                  </button>
                </div>
              </div>
            </div>

            <div className="lobby-setting-group">
              <div className="lobby-setting-row">
                <div>
                  <div className="lobby-setting-label">Chất lượng đồ họa (tối ưu FPS)</div>
                  <div className="lobby-setting-desc">
                    {controlSettings.graphicsQuality === 'low'
                      ? 'Thấp: PixelRatio 1x, tắt MSAA, tầm nhìn 135m.'
                      : controlSettings.graphicsQuality === 'medium'
                      ? 'Vừa: PixelRatio tối đa 1.25x, MSAA 2x, tầm nhìn 185m.'
                      : 'Cao: PixelRatio tối đa 1.5x, MSAA 4x, tầm nhìn 220m.'}
                  </div>
                </div>
                <div className="control-mode-switch" role="group" aria-label="Chất lượng đồ họa">
                  <button
                    type="button"
                    className={`control-mode-btn ${controlSettings.graphicsQuality === 'low' ? 'active' : ''}`}
                    onClick={() => setGraphicsQuality('low')}
                  >
                    ⚡ Thấp
                  </button>
                  <button
                    type="button"
                    className={`control-mode-btn ${controlSettings.graphicsQuality === 'medium' ? 'active' : ''}`}
                    onClick={() => setGraphicsQuality('medium')}
                  >
                    ⚖️ Vừa
                  </button>
                  <button
                    type="button"
                    className={`control-mode-btn ${controlSettings.graphicsQuality === 'high' ? 'active' : ''}`}
                    onClick={() => setGraphicsQuality('high')}
                  >
                    ✨ Cao
                  </button>
                </div>
              </div>
            </div>

            <div className="lobby-setting-group">
              <div className="lobby-setting-label" style={{ marginBottom: 6 }}>
                Máy chủ Online (WebSocket)
              </div>
              <div className="lobby-server-row">
                <input
                  type="text"
                  value={serverUrl}
                  onChange={(e) => setServerUrl(e.target.value)}
                  className="lobby-server-input"
                  placeholder="ws://localhost:3001"
                />
                <button
                  type="button"
                  className="lobby-server-btn"
                  onClick={handleReconnectServer}
                >
                  Lưu &amp; Kết nối
                </button>
              </div>
            </div>

            <div className="lobby-modal-foot">
              <button
                type="button"
                className="btn-pill btn-primary"
                onClick={() => setIsSettingsOpen(false)}
              >
                Xong
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
