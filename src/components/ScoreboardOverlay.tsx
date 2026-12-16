import React from 'react';
import type { GameMode, GunGameRankEntry, ScoreboardEntry } from '../three/ArenaEngine';

interface ScoreboardOverlayProps {
  mode: GameMode;
  mapName: string;
  roundNumber: number;
  maxRounds: number;
  roundTimeLeftSec?: number;
  allyScore: number;
  enemyScore: number;
  allyAliveCount: number;
  enemyAliveCount: number;
  entries: ScoreboardEntry[];
  gunGameRankings?: GunGameRankEntry[];
  isPinnedByClick: boolean;
  onClose?: () => void;
}

function formatClock(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const ScoreboardOverlay: React.FC<ScoreboardOverlayProps> = ({
  mode,
  mapName,
  roundNumber,
  maxRounds,
  roundTimeLeftSec = 0,
  allyScore,
  enemyScore,
  allyAliveCount,
  enemyAliveCount,
  entries,
  gunGameRankings = [],
  isPinnedByClick,
  onClose
}) => {
  if (mode === 'gungame' || mode === 'awp') {
    const isAwp = mode === 'awp';
    const medals = ['🥇', '🥈', '🥉'];
    return (
      <div
        className={`scoreboard-overlay ${isPinnedByClick ? 'interactive' : ''}`}
        onPointerDown={isPinnedByClick ? (e) => e.stopPropagation() : undefined}
      >
        <div className="scoreboard-modal" style={{ maxWidth: 680 }}>
          <div className="scoreboard-header">
            <div>
              <div
                className="scoreboard-kicker"
                style={{ color: isAwp ? '#c084fc' : '#fbbf24' }}
              >
                {isAwp
                  ? `ĐẤU SÚNG NHẮM AWP • 1 VS 4 • MỐC 30 MẠNG • CÒN ${formatClock(roundTimeLeftSec)}`
                  : 'XẾP HẠNG TĂNG TIẾN • 5 NGƯỜI (1 VS 4) • KHÔNG GIỚI HẠN GIỜ'}
              </div>
              <div className="scoreboard-title">{mapName}</div>
            </div>

            <div className="scoreboard-legend">
              {isAwp ? (
                <>
                  <span>Chỉ <b>AWP &amp; Dao</b></span>
                  <span>•</span>
                  <span>Hồi sinh <b>3s</b> + <b>3s bất tử</b> • Đạn <b>∞</b></span>
                </>
              ) : (
                <>
                  <span>
                    Cấp chung:{' '}
                    <b>
                      {gunGameRankings[0]
                        ? `LV ${gunGameRankings[0].level}/${gunGameRankings[0].maxLevel} (${gunGameRankings[0].weaponName})`
                        : 'LV 1/9'}
                    </b>
                  </span>
                  <span>•</span>
                  <span>
                    Đạt <b>4 mạng</b> trước = <b>+1 Điểm</b> &amp; lên cấp cả phòng
                  </span>
                </>
              )}
              {isPinnedByClick && onClose && (
                <button type="button" className="hud-link-btn" onClick={onClose}>
                  Đóng ✕
                </button>
              )}
            </div>
          </div>

          <div
            className="sb-team-panel"
            style={{
              borderColor: isAwp ? 'rgba(168, 85, 247, 0.5)' : 'rgba(245, 158, 11, 0.45)'
            }}
          >
            <table className="sb-table">
              <thead>
                <tr>
                  <th style={{ width: 64 }}>Hạng</th>
                  <th style={{ textAlign: 'left' }}>Người chơi</th>
                  {!isAwp && <th style={{ width: 130 }}>Mạng cấp này</th>}
                  <th style={{ width: 120 }}>{isAwp ? 'Mạng AWP' : 'Điểm'}</th>
                </tr>
              </thead>
              <tbody>
                {gunGameRankings.map((row, idx) => (
                  <tr
                    key={row.id}
                    className={`${row.isPlayer ? 'is-player' : ''} ${!row.alive ? 'is-dead' : ''}`}
                  >
                    <td className="sb-col-num" style={{ fontWeight: 900, fontSize: 14 }}>
                      {idx < 3 ? medals[idx] : `#${idx + 1}`}
                    </td>
                    <td className="sb-col-name">
                      <span className={`sb-status-dot ${row.alive ? 'alive' : 'dead'}`} />
                      <span>{row.name}</span>
                      {row.isPlayer && <span className="sb-you-badge">BẠN</span>}
                    </td>
                    {!isAwp && (
                      <td className="sb-col-num" style={{ fontWeight: 800, color: '#86efac' }}>
                        {row.killsAtLevel} / {row.killsRequired}
                      </td>
                    )}
                    <td className="sb-col-num">
                      <span className={`sb-gg-badge ${idx === 0 && row.points > 0 ? 'max' : ''}`}>
                        {isAwp ? `🎯 ${row.points} mạng` : `★ ${row.points} điểm`}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="scoreboard-footer">
            {isPinnedByClick
              ? 'Bấm [TAB] hoặc nút Đóng để ẩn bảng xếp hạng'
              : isAwp
              ? 'Thả phím [TAB] để đóng • Đấu AWP 1 vs 4 (1p30 hoặc chạm mốc 30 mạng trước), xếp hạng Top 3'
              : 'Thả phím [TAB] để đóng • Không giới hạn thời gian — kết thúc khi hoàn tất đủ 9 cấp súng, tính Top 3 điểm cao nhất'}
          </div>
        </div>
      </div>
    );
  }

  const allyRows = entries.filter((e) => e.team === 'ally');
  const enemyRows = entries.filter((e) => e.team === 'enemy');

  const renderTeamTable = (
    title: string,
    teamClass: 'ally' | 'enemy',
    teamRounds: number,
    aliveCount: number,
    rows: ScoreboardEntry[]
  ) => (
    <div className={`sb-team-panel ${teamClass}`}>
      <div className="sb-team-header">
        <div>
          <span className="sb-team-name">{title}</span>
          <span className="sb-team-alive">Sống: {aliveCount}/{rows.length}</span>
        </div>
          {mode === 'match' ? (
            <div className="sb-team-rounds">{teamRounds}</div>
          ) : null}
      </div>

      <table className="sb-table">
        <thead>
          <tr>
            <th style={{ textAlign: 'left' }}>Người chơi</th>
            <th style={{ textAlign: 'left' }}>Vũ khí</th>
            <th>K</th>
            <th>D</th>
            <th>A</th>
            <th>Điểm</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.id}
              className={`${row.isPlayer ? 'is-player' : ''} ${!row.alive ? 'is-dead' : ''}`}
            >
              <td className="sb-col-name">
                <span className={`sb-status-dot ${row.alive ? 'alive' : 'dead'}`} />
                <span>{row.name}</span>
                {row.isPlayer && <span className="sb-you-badge">BẠN</span>}
              </td>
              <td className="sb-col-weapon">{row.weaponName}</td>
              <td className="sb-col-num sb-k">{row.kills}</td>
              <td className="sb-col-num sb-d">{row.deaths}</td>
              <td className="sb-col-num sb-a">{row.assists}</td>
              <td className="sb-col-num sb-score">{row.score}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div
      className={`scoreboard-overlay ${isPinnedByClick ? 'interactive' : ''}`}
      onPointerDown={isPinnedByClick ? (e) => e.stopPropagation() : undefined}
    >
      <div className="scoreboard-modal">
        <div className="scoreboard-header">
          <div>
            <div className="scoreboard-kicker">
              {mode === 'match'
                ? `CHẾ ĐỘ SINH TỬ 10v10 • ROUND ${roundNumber} (CHẠM MỐC ${maxRounds} THẮNG)`
                : 'BẢNG ĐIỂM LUYỆN TẬP'}
            </div>
            <div className="scoreboard-title">{mapName}</div>
          </div>

          <div className="scoreboard-legend">
            <span>Kill: <b>+100đ</b></span>
            <span>•</span>
            <span>Hỗ trợ (A): <b>+35đ</b></span>
            {isPinnedByClick && onClose && (
              <button type="button" className="hud-link-btn" onClick={onClose}>
                Đóng ✕
              </button>
            )}
          </div>
        </div>

        <div className="scoreboard-grid">
          {renderTeamTable('PHE TA (BLUE)', 'ally', allyScore, allyAliveCount, allyRows)}
          {renderTeamTable(
            mode === 'match' ? 'PHE ĐỊCH (RED)' : 'MỤC TIÊU TẬP BẮN',
            'enemy',
            enemyScore,
            enemyAliveCount,
            enemyRows
          )}
        </div>

        <div className="scoreboard-footer">
          {isPinnedByClick
            ? 'Bấm [TAB] hoặc nút Đóng để ẩn bảng điểm'
            : 'Thả phím [TAB] để đóng bảng điểm • Bấm [Q] để đổi nhanh 2 vũ khí gần nhất'}
        </div>
      </div>
    </div>
  );
};
