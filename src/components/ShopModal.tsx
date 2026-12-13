import React from 'react';
import {
  ARMOR_SHOP_OPTIONS,
  SHOP_WEAPONS,
  type ArmorTier,
  type WeaponConfig,
  type WeaponId
} from '../three/weapons/weaponConfigs';

interface ShopModalProps {
  mode: 'practice' | 'match';
  creds: number;
  buyTimeLeftSec: number;
  playerHp: number;
  playerArmor: number;
  armorTier: ArmorTier;
  primaryWeapon: WeaponId | null;
  sidearmWeapon: WeaponId;
  paidThisRoundPrimary: number;
  paidThisRoundSidearm: number;
  paidThisRoundArmor: number;
  onBuyWeapon: (id: WeaponId) => void;
  onBuyArmor: (tier: Exclude<ArmorTier, 'none'>) => void;
  onRefundSlot: (slot: 'primary' | 'sidearm') => void;
  onRefundArmor: () => void;
  onRefillCreds: () => void;
  onClose: () => void;
}

export const ShopModal: React.FC<ShopModalProps> = ({
  mode,
  creds,
  buyTimeLeftSec,
  playerHp,
  playerArmor,
  armorTier,
  primaryWeapon,
  sidearmWeapon,
  paidThisRoundPrimary,
  paidThisRoundSidearm,
  paidThisRoundArmor,
  onBuyWeapon,
  onBuyArmor,
  onRefundSlot,
  onRefundArmor,
  onRefillCreds,
  onClose
}) => {
  const sidearms = SHOP_WEAPONS.filter((w) => w.category === 'sidearm');
  const smgs = SHOP_WEAPONS.filter((w) => w.category === 'smg');
  const rifles = SHOP_WEAPONS.filter((w) => w.category === 'rifle' || w.category === 'sniper');
  const heavies = SHOP_WEAPONS.filter((w) => w.category === 'heavy');

  const renderWeaponCard = (w: WeaponConfig) => {
    const equipped =
      (w.slot === 'primary' && primaryWeapon === w.id) ||
      (w.slot === 'sidearm' && sidearmWeapon === w.id);
    const slotPaid = w.slot === 'primary' ? paidThisRoundPrimary : paidThisRoundSidearm;
    const canAfford = creds + slotPaid >= w.price || equipped;
    const netDelta = w.price - slotPaid;

    let badgeText: string;
    let badgeColor: string;
    if (equipped) {
      badgeText = slotPaid > 0 ? `HOÀN +$${slotPaid.toLocaleString()}` : 'ĐANG CÓ';
      badgeColor = slotPaid > 0 ? '#7dd3fc' : '#86efac';
    } else if (slotPaid > 0 && w.price > 0) {
      if (netDelta === 0) {
        badgeText = 'ĐỔI $0';
        badgeColor = '#7dd3fc';
      } else if (netDelta < 0) {
        badgeText = `ĐỔI +$${Math.abs(netDelta).toLocaleString()}`;
        badgeColor = '#4ade80';
      } else {
        badgeText = `ĐỔI -$${netDelta.toLocaleString()}`;
        badgeColor = canAfford ? '#fbbf24' : '#f87171';
      }
    } else {
      badgeText = w.price === 0 ? 'MIỄN PHÍ' : `$${w.price.toLocaleString()}`;
      badgeColor = canAfford ? '#fbbf24' : '#f87171';
    }

    return (
      <button
        key={w.id}
        type="button"
        disabled={!canAfford}
        className={`shop-item-btn ${equipped ? 'equipped' : ''}`}
        onClick={() => {
          if (equipped && slotPaid > 0 && (w.slot === 'primary' || w.slot === 'sidearm')) {
            onRefundSlot(w.slot);
          } else {
            onBuyWeapon(w.id);
          }
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 14, fontWeight: 800 }}>{w.name}</span>
          <span
            style={{
              fontSize: 12,
              fontWeight: 800,
              color: badgeColor
            }}
          >
            {badgeText}
          </span>
        </div>
        <div style={{ fontSize: 11, color: '#cbd5e1', marginTop: 3 }}>
          {w.subtitle} • <b>{w.weightKg}kg</b> • <b>{w.magazineSize} viên × {w.totalMagazines} băng</b>
        </div>
        <div
          style={{
            marginTop: 6,
            paddingTop: 5,
            borderTop: '1px solid rgba(148, 163, 184, 0.16)',
            display: 'flex',
            flexWrap: 'wrap',
            gap: '2px 8px',
            fontSize: 10,
            color: '#94a3b8'
          }}
        >
          {w.damageTiers.slice(0, 4).map((t) => (
            <span key={t.label}>
              <b style={{ color: '#e2e8f0' }}>{t.label}:</b> {t.head}/{t.body}
            </span>
          ))}
        </div>
      </button>
    );
  };

  return (
    <div
      className="shop-backdrop"
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="shop-modal">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
            borderBottom: '1px solid rgba(148, 163, 184, 0.2)',
            paddingBottom: 14
          }}
        >
          <div>
            <div style={{ fontSize: 20, fontWeight: 900, letterSpacing: '0.02em' }}>
              🛒 CỬA HÀNG VŨ KHÍ &amp; GIÁP{' '}
              {mode === 'match' ? `• CÒN ${buyTimeLeftSec}s CHUẨN BỊ` : '(NHẤN B ĐỂ ĐÓNG)'}
            </div>
            <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 3 }}>
              Máu: <b style={{ color: '#4ade80' }}>{playerHp}</b> • Giáp:{' '}
              <b style={{ color: '#38bdf8' }}>{playerArmor}</b> • Đổi súng cùng ô được hoàn tiền chênh lệch • Click lại súng vừa mua để hoàn tiền
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                background: 'rgba(251, 191, 36, 0.16)',
                border: '1px solid rgba(251, 191, 36, 0.5)',
                color: '#fde047',
                padding: '8px 14px',
                borderRadius: 12,
                fontSize: 16,
                fontWeight: 900
              }}
            >
              ${creds.toLocaleString()}
            </div>
            {mode === 'practice' && (
              <button type="button" className="btn-pill btn-secondary" onClick={onRefillCreds}>
                Nạp $9,000
              </button>
            )}
            <button type="button" className="btn-pill btn-primary" onClick={onClose}>
              Đóng [B]
            </button>
          </div>
        </div>

        <div className="shop-grid">
          <div className="shop-col">
            <div className="shop-col-title">Súng Ngắn (Ô 2)</div>
            {sidearms.map(renderWeaponCard)}
          </div>

          <div className="shop-col">
            <div className="shop-col-title">Tiểu Liên / SMG (Ô 1)</div>
            {smgs.map(renderWeaponCard)}

            <div className="shop-col-title" style={{ marginTop: 8 }}>
              Súng Máy Nặng 100 Viên (Ô 1)
            </div>
            {heavies.map(renderWeaponCard)}
          </div>

          <div className="shop-col">
            <div className="shop-col-title">Súng Trường &amp; Súng Nhắm (Ô 1)</div>
            {rifles.map(renderWeaponCard)}
          </div>

          <div className="shop-col">
            <div className="shop-col-title">Giáp Bảo Hộ</div>
            {ARMOR_SHOP_OPTIONS.map((opt) => {
              const equipped = armorTier === opt.tier && playerArmor >= opt.points;
              const canAfford = creds + paidThisRoundArmor >= opt.price || equipped;
              const netDelta = opt.price - paidThisRoundArmor;

              let armorBadge = `$${opt.price.toLocaleString()}`;
              let armorColor = canAfford ? '#fbbf24' : '#f87171';
              if (equipped) {
                armorBadge =
                  paidThisRoundArmor > 0
                    ? `HOÀN +$${paidThisRoundArmor.toLocaleString()}`
                    : 'ĐANG MẶC';
                armorColor = paidThisRoundArmor > 0 ? '#7dd3fc' : '#86efac';
              } else if (paidThisRoundArmor > 0) {
                if (netDelta === 0) {
                  armorBadge = 'ĐỔI $0';
                  armorColor = '#7dd3fc';
                } else if (netDelta < 0) {
                  armorBadge = `ĐỔI +$${Math.abs(netDelta).toLocaleString()}`;
                  armorColor = '#4ade80';
                } else {
                  armorBadge = `ĐỔI -$${netDelta.toLocaleString()}`;
                }
              }

              return (
                <button
                  key={opt.tier}
                  type="button"
                  disabled={!canAfford}
                  className={`shop-item-btn ${equipped ? 'equipped' : ''}`}
                  onClick={() => {
                    if (equipped && paidThisRoundArmor > 0) {
                      onRefundArmor();
                    } else {
                      onBuyArmor(opt.tier);
                    }
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8
                    }}
                  >
                    <span style={{ fontSize: 14, fontWeight: 800 }}>
                      {opt.name} (+{opt.points})
                    </span>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 800,
                        color: armorColor
                      }}
                    >
                      {armorBadge}
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: '#cbd5e1', marginTop: 4 }}>{opt.desc}</div>
                </button>
              );
            })}

            <div
              style={{
                marginTop: 'auto',
                padding: '10px 12px',
                borderRadius: 10,
                background: 'rgba(15, 23, 42, 0.7)',
                fontSize: 11,
                color: '#94a3b8',
                lineHeight: 1.5
              }}
            >
              <div style={{ fontWeight: 800, color: '#e2e8f0', marginBottom: 3 }}>
                Đặc tính nổi bật
              </div>
              <div>• <b>Khối lượng:</b> Súng nặng chạy chậm &amp; bước chân trầm hơn</div>
              <div>• <b>Classic:</b> Chuột phải bắn 4 viên Shotgun</div>
              <div>• <b>Lục Quay R8:</b> 6 viên, mỗi phát kéo búa nạp</div>
              <div>• <b>Odin:</b> Súng máy nặng 100 viên áp đảo tầm trung</div>
              <div>• <b>OP:</b> Quick-scope flick nhanh, bắn xong hủy nhắm</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
