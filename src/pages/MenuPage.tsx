import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { onlineClient, type OnlineSnapshot } from '../network/onlineClient';
import { loadSavedAppearance } from '../state/appearanceStore';
import {
  clampSensitivity,
  type BotDifficulty,
  type ControlMode,
  type ControlSettings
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

  const handleCreateOnlineRoom = () => {
    const cleanName = requireValidName();
    if (!cleanName) return;
    const defaultMapId = battleMaps[0]?.id ?? 'de_frozen';
    onlineClient.createRoom(cleanName, selectedMode, defaultMapId, loadSavedAppearance());
  };

  const handleJoinOnlineRoom = () => {
    const cleanName = requireValidName();
    if (!cleanName) return;
    onlineClient.joinRoom(cleanName, loadSavedAppearance());
  };

  const isOnline = playMode === 'online';
  const room = onlineSnap.room;
  const isInOnlineRoom = Boolean(
    onlineSnap.clientId &&
      room.exists &&
      room.slots.some((s) => s?.type === 'human' && s.clientId === onlineSnap.clientId)
  );
  const isOnlineHost = Boolean(
    onlineSnap.clientId && room.exists && room.hostId === onlineSnap.clientId
  );
  const occupiedCount = room.slots.filter((s) => s !== null).length;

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
        </div>

        {isOnline ? (
          <div className="control-settings-panel" style={{ marginTop: 14 }}>
            <div className="control-settings-header" style={{ flexWrap: 'wrap', gap: 12 }}>
              <div>
                <div className="control-settings-label">
                  PHÒNG CHƠI ONLINE (1 PHÒNG • TỐI ĐA 10 NGƯỜI)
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

            {onlineSnap.status === 'connected' && !isInOnlineRoom && (
              <div
                style={{
                  marginTop: 14,
                  padding: 16,
                  borderRadius: 12,
                  background: 'rgba(15, 23, 42, 0.55)',
                  border: '1px solid rgba(148, 163, 184, 0.2)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 12
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15, color: '#f8fafc' }}>
                    {room.exists
                      ? `Phòng #${room.id} đang mở (${occupiedCount}/10 vị trí • ${
                          room.phase === 'IN_GAME' ? 'Đang trong trận' : 'Đang chờ'
                        })`
                      : 'Chưa có phòng nào trên server'}
                  </div>
                  <div style={{ fontSize: 13, color: '#94a3b8', marginTop: 3 }}>
                    {room.exists
                      ? 'Server chỉ cho phép 1 phòng duy nhất — nút Tạo phòng đã bị khóa. Bạn có thể tham gia vị trí trống.'
                      : 'Bấm Tạo phòng để làm Chủ phòng, chọn Map, Chế độ và thêm Bot.'}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button
                    type="button"
                    disabled={room.exists}
                    className="btn-pill btn-primary"
                    style={room.exists ? { opacity: 0.4, cursor: 'not-allowed' } : undefined}
                    onClick={handleCreateOnlineRoom}
                  >
                    {room.exists ? '🔒 Đã khóa Tạo phòng' : '➕ Tạo phòng'}
                  </button>
                  {room.exists && (
                    <button
                      type="button"
                      disabled={occupiedCount >= room.maxSlots}
                      className="btn-pill btn-secondary"
                      onClick={handleJoinOnlineRoom}
                    >
                      {occupiedCount >= room.maxSlots ? 'Phòng đầy (10/10)' : '🚪 Tham gia phòng'}
                    </button>
                  )}
                </div>
              </div>
            )}

            {onlineSnap.status === 'connected' && isInOnlineRoom && (
              <div style={{ marginTop: 14 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 10,
                    padding: '10px 14px',
                    borderRadius: 10,
                    background: 'rgba(15, 23, 42, 0.65)',
                    border: '1px solid rgba(56, 189, 248, 0.35)'
                  }}
                >
                  <div>
                    <b style={{ color: '#38bdf8' }}>PHÒNG #{room.id}</b> •{' '}
                    <span>{occupiedCount}/10 vị trí</span> •{' '}
                    <span style={{ color: isOnlineHost ? '#fde047' : '#cbd5e1' }}>
                      {isOnlineHost ? '👑 Bạn là Chủ phòng' : '👤 Thành viên'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn-pill btn-secondary"
                      onClick={() => onlineClient.leaveRoom()}
                    >
                      Rời phòng
                    </button>
                    {isOnlineHost && (
                      <button
                        type="button"
                        className="btn-pill btn-primary"
                        onClick={() => onlineClient.startGame()}
                      >
                        ▶ BẮT ĐẦU GAME
                      </button>
                    )}
                  </div>
                </div>

                {/* Chọn Chế độ & Map của phòng */}
                <div
                  style={{
                    display: 'flex',
                    gap: 12,
                    flexWrap: 'wrap',
                    marginTop: 12,
                    alignItems: 'center'
                  }}
                >
                  <label style={{ fontSize: 13, color: '#cbd5e1' }}>
                    Chế độ:{' '}
                    <select
                      disabled={!isOnlineHost}
                      value={room.mode}
                      onChange={(e) =>
                        onlineClient.updateRoomSettings(
                          e.target.value as BattleMode,
                          room.mapId
                        )
                      }
                      style={{
                        marginLeft: 6,
                        padding: '6px 10px',
                        borderRadius: 8,
                        background: '#0f172a',
                        color: '#f8fafc',
                        border: '1px solid rgba(148, 163, 184, 0.35)'
                      }}
                    >
                      {BATTLE_MODES.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label style={{ fontSize: 13, color: '#cbd5e1' }}>
                    Bản đồ:{' '}
                    <select
                      disabled={!isOnlineHost}
                      value={room.mapId}
                      onChange={(e) =>
                        onlineClient.updateRoomSettings(room.mode, e.target.value)
                      }
                      style={{
                        marginLeft: 6,
                        padding: '6px 10px',
                        borderRadius: 8,
                        background: '#0f172a',
                        color: '#f8fafc',
                        border: '1px solid rgba(148, 163, 184, 0.35)'
                      }}
                    >
                      {battleMaps.map((mp) => (
                        <option key={mp.id} value={mp.id}>
                          {mp.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* 10 Slot: 5 Phe Ta + 5 Phe Địch */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                    gap: 10,
                    marginTop: 12
                  }}
                >
                  {room.slots.map((slot, idx) => {
                    const teamLabel =
                      room.mode === 'match'
                        ? idx < 5
                          ? 'Phe Ta'
                          : 'Phe Địch'
                        : `Slot #${idx + 1}`;
                    const teamColor =
                      room.mode === 'match' ? (idx < 5 ? '#38bdf8' : '#f43f5e') : '#a855f7';

                    return (
                      <div
                        key={idx}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 10,
                          background: 'rgba(15, 23, 42, 0.62)',
                          border: `1px solid ${
                            slot ? 'rgba(148, 163, 184, 0.28)' : 'rgba(148, 163, 184, 0.14)'
                          }`,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 11, color: teamColor, fontWeight: 700 }}>
                            #{idx + 1} • {teamLabel}
                          </div>
                          {slot?.type === 'human' ? (
                            <div
                              style={{
                                fontSize: 13,
                                fontWeight: 600,
                                color: '#f8fafc',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap'
                              }}
                            >
                              {slot.name}{' '}
                              {slot.clientId === room.hostId && (
                                <span style={{ color: '#fde047', fontSize: 11 }}>[Chủ]</span>
                              )}
                              {slot.clientId === onlineSnap.clientId && (
                                <span style={{ color: '#4ade80', fontSize: 11 }}> (Bạn)</span>
                              )}
                            </div>
                          ) : slot?.type === 'bot' ? (
                            <div style={{ fontSize: 13, fontWeight: 600, color: '#cbd5e1' }}>
                              🤖 {slot.name}
                            </div>
                          ) : (
                            <div style={{ fontSize: 12, color: '#64748b' }}>
                              Vị trí trống (người khác có thể vào)
                            </div>
                          )}
                        </div>

                        <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                          {slot?.type === 'bot' && isOnlineHost && (
                            <>
                              <select
                                value={slot.difficulty}
                                onChange={(e) =>
                                  onlineClient.setBotDifficulty(
                                    idx,
                                    e.target.value as BotDifficulty
                                  )
                                }
                                style={{
                                  padding: '4px 6px',
                                  borderRadius: 6,
                                  fontSize: 11,
                                  background: '#1e293b',
                                  color: '#f8fafc',
                                  border: '1px solid rgba(148, 163, 184, 0.3)'
                                }}
                              >
                                <option value="medium">Bot Vừa</option>
                                <option value="hard">Bot Khó</option>
                              </select>
                              <button
                                type="button"
                                onClick={() => onlineClient.removeBot(idx)}
                                style={{
                                  padding: '4px 8px',
                                  borderRadius: 6,
                                  fontSize: 11,
                                  background: 'rgba(244, 63, 94, 0.2)',
                                  color: '#fda4af',
                                  border: '1px solid rgba(244, 63, 94, 0.4)',
                                  cursor: 'pointer'
                                }}
                              >
                                Xóa
                              </button>
                            </>
                          )}
                          {slot === null && (
                            <>
                              <button
                                type="button"
                                onClick={() => onlineClient.swapSlot(idx)}
                                style={{
                                  padding: '4px 7px',
                                  borderRadius: 6,
                                  fontSize: 11,
                                  background: 'rgba(56, 189, 248, 0.16)',
                                  color: '#7dd3fc',
                                  border: '1px solid rgba(56, 189, 248, 0.35)',
                                  cursor: 'pointer'
                                }}
                              >
                                Vào ô
                              </button>
                              {isOnlineHost && (
                                <button
                                  type="button"
                                  onClick={() => onlineClient.addBot(idx, 'medium')}
                                  style={{
                                    padding: '4px 7px',
                                    borderRadius: 6,
                                    fontSize: 11,
                                    background: 'rgba(148, 163, 184, 0.18)',
                                    color: '#e2e8f0',
                                    border: '1px solid rgba(148, 163, 184, 0.35)',
                                    cursor: 'pointer'
                                  }}
                                >
                                  + Bot
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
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
