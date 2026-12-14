import React from 'react';
import { Link } from 'react-router-dom';
import {
  clampSensitivity,
  type ControlMode,
  type ControlSettings
} from '../state/controlSettingsStore';

interface MenuPageProps {
  controlSettings: ControlSettings;
  onChangeControlSettings: (next: ControlSettings) => void;
}

export const MenuPage: React.FC<MenuPageProps> = ({
  controlSettings,
  onChangeControlSettings
}) => {
  const isTouchMode = controlSettings.controlMode === 'touch_joystick';

  const setControlMode = (mode: ControlMode) => {
    if (mode === controlSettings.controlMode) return;
    onChangeControlSettings({ ...controlSettings, controlMode: mode });
  };

  const setSensitivity = (val: number) => {
    onChangeControlSettings({
      ...controlSettings,
      cameraSensitivity: clampSensitivity(val)
    });
  };

  return (
    <div className="menu-screen">
      <div className="menu-container">
        <div className="menu-header">
          <div className="menu-badge">VOXEL TACTICAL SHOOTER</div>
          <h1 className="menu-title">CHỌN CHẾ ĐỘ CHƠI</h1>
          <p className="menu-subtitle">
            {isTouchMode ? (
              <>
                <b>Joystick trái</b> di chuyển • <b>Vuốt màn hình / kéo nút Bắn</b> xoay góc nhìn •{' '}
                <b>Nút bên phải</b> Bắn, Nhắm, Nhảy, Nạp đạn
              </>
            ) : (
              <>
                Bấm <b>B</b> mở Shop trong trận • <b>Chuột phải</b> ẩn chuột / nhắm • <b>Shift</b> đi
                nhẹ • <b>Ctrl/C</b> ngồi • <b>Space</b> nhảy
              </>
            )}
          </p>
        </div>

        {/* Cài đặt chế độ điều khiển cho cả Desktop & Tablet cảm ứng */}
        <div className="control-settings-panel">
          <div className="control-settings-header">
            <div>
              <div className="control-settings-label">CÀI ĐẶT ĐIỀU KHIỂN (DESKTOP &amp; TABLET)</div>
              <div className="control-settings-desc">
                Chuyển đổi linh hoạt giữa bàn phím + chuột và cảm ứng Joystick bất cứ lúc nào (kể cả
                trong trận).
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
        </div>

        <div className="menu-cards">
          <Link to="/play/practice" className="menu-mode-card practice">
            <div className="menu-mode-tag">CHẾ ĐỘ 1</div>
            <div className="menu-mode-name">🎯 Trường Tập Bắn</div>
            <p className="menu-mode-desc">
              Map tập luyện hiện tại: test độ giật 8 loại vũ khí, cự ly sát thương, tường vết đạn và 6 bot di chuyển ngang.
            </p>
            <div className="menu-mode-meta">Tiền khởi đầu: $9,000 • Tự do thử súng</div>
          </Link>

          <Link to="/play/match" className="menu-mode-card match">
            <div className="menu-mode-tag">CHẾ ĐỘ 2 • 10v10</div>
            <div className="menu-mode-name">❄️ Đấu Đội Map Frozen</div>
            <p className="menu-mode-desc">
              Map tuyết chữ thập 3 đường rộng lớn với 19 Bot tự chia đường (10v10). 18s chuẩn bị mua súng hoàn tiền theo ô, 5 Round × 2 phút.
            </p>
            <div className="menu-mode-meta">Khởi đầu: $800 • Hạ địch +$300 • Thắng +$3,000</div>
          </Link>
        </div>

        <div style={{ marginTop: 22, display: 'flex', justifyContent: 'center' }}>
          <Link to="/wardrobe" className="btn-pill btn-secondary">
            <span>👕</span>
            <span>Tủ Đồ Nhân Vật (Tóc / Áo / Quần)</span>
          </Link>
        </div>
      </div>
    </div>
  );
};
