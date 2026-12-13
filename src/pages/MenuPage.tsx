import React from 'react';
import { Link } from 'react-router-dom';

export const MenuPage: React.FC = () => {
  return (
    <div className="menu-screen">
      <div className="menu-container">
        <div className="menu-header">
          <div className="menu-badge">VOXEL TACTICAL SHOOTER</div>
          <h1 className="menu-title">CHỌN CHẾ ĐỘ CHƠI</h1>
          <p className="menu-subtitle">
            Bấm <b>B</b> mở Shop trong trận • <b>Chuột phải</b> ẩn chuột / nhắm • <b>Shift</b> đi nhẹ • <b>Ctrl/C</b> ngồi • <b>Space</b> nhảy
          </p>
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
              Map tuyết chữ thập 3 đường rộng lớn với 19 Bot tự chia đường (10v10). 30s chuẩn bị mua súng hoàn tiền theo ô, 5 Round × 3 phút.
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
