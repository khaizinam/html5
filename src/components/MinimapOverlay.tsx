import React, { useEffect, useMemo, useRef } from 'react';
import type { MapDefinition } from '../three/maps/MapSchema';

interface MinimapOverlayProps {
  mapDef: MapDefinition;
  playerX: number;
  playerZ: number;
  playerYawRad: number;
  playerAlive: boolean;
}

const CANVAS_SIZE = 156;

/**
 * Minimap siêu nhẹ: dựng trước toàn bộ địa hình ra canvas đệm 1 lần duy nhất khi nạp map,
 * mỗi khung hình chỉ blit ảnh đệm xoay theo hướng nhìn + vẽ chấm xanh dương đậm của người chơi ở tâm.
 * Không vẽ đồng đội hay địch để tránh lag game.
 */
export const MinimapOverlay: React.FC<MinimapOverlayProps> = ({
  mapDef,
  playerX,
  playerZ,
  playerYawRad,
  playerAlive
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const terrainCache = useMemo(() => {
    const floor = mapDef.floor;
    const floorW = Math.max(10, floor.maxX - floor.minX);
    const floorD = Math.max(10, floor.maxZ - floor.minZ);
    const maxSpan = Math.max(floorW, floorD);
    // Bán kính quan sát đủ nhìn tổng thể địa hình xung quanh
    const viewRadiusMeters = Math.min(56, Math.max(20, maxSpan * 0.52));

    // Độ phân giải canvas đệm (2.5 px mỗi mét -> cực nét & nhẹ)
    const pxPerMeter = maxSpan > 90 ? 2.5 : 4.0;
    const padMeters = 2;
    const bufW = Math.ceil((floorW + padMeters * 2) * pxPerMeter);
    const bufH = Math.ceil((floorD + padMeters * 2) * pxPerMeter);

    const offscreen = document.createElement('canvas');
    offscreen.width = bufW;
    offscreen.height = bufH;
    const octx = offscreen.getContext('2d');

    if (octx) {
      octx.save();
      octx.scale(pxPerMeter, pxPerMeter);
      octx.translate(-floor.minX + padMeters, -floor.minZ + padMeters);

      // Sàn bản đồ
      octx.fillStyle = 'rgba(51, 65, 85, 0.72)';
      octx.fillRect(floor.minX, floor.minZ, floorW, floorD);

      // Viền ranh giới bản đồ
      octx.strokeStyle = 'rgba(148, 163, 184, 0.7)';
      octx.lineWidth = 1.0;
      octx.strokeRect(floor.minX, floor.minZ, floorW, floorD);

      // Vẽ toàn bộ tường & vật cản địa hình 1 lần duy nhất
      for (const obj of mapDef.objects) {
        if (obj.collider === false) continue;
        const isWood =
          obj.type === 'crate' ||
          obj.type === 'spray_wall' ||
          obj.material === 'wood_crate' ||
          obj.material === 'crate_amber';
        octx.fillStyle = isWood ? 'rgba(217, 119, 6, 0.84)' : 'rgba(203, 213, 225, 0.84)';
        const rotY = obj.rotY ?? 0;
        if (rotY !== 0) {
          octx.save();
          octx.translate(obj.x, obj.z);
          octx.rotate(-rotY);
          octx.fillRect(-obj.w / 2, -obj.d / 2, obj.w, obj.d);
          octx.restore();
        } else {
          octx.fillRect(obj.x - obj.w / 2, obj.z - obj.d / 2, obj.w, obj.d);
        }
      }
      octx.restore();
    }

    return {
      offscreen,
      originX: floor.minX - padMeters,
      originZ: floor.minZ - padMeters,
      worldW: floorW + padMeters * 2,
      worldD: floorD + padMeters * 2,
      viewRadiusMeters
    };
  }, [mapDef]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelSize = Math.round(CANVAS_SIZE * dpr);
    if (canvas.width !== pixelSize || canvas.height !== pixelSize) {
      canvas.width = pixelSize;
      canvas.height = pixelSize;
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    const cx = CANVAS_SIZE / 2;
    const cy = CANVAS_SIZE / 2;
    const radius = CANVAS_SIZE / 2 - 3;
    const scale = radius / terrainCache.viewRadiusMeters;

    ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    // 1. Nền tròn & cắt clip
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
    ctx.fill();
    ctx.clip();

    // 2. Blit ảnh đệm địa hình xoay quanh người chơi (1 drawImage duy nhất -> 0 lag!)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(playerYawRad);
    ctx.scale(scale, scale);
    ctx.translate(-playerX, -playerZ);
    ctx.drawImage(
      terrainCache.offscreen,
      terrainCache.originX,
      terrainCache.originZ,
      terrainCache.worldW,
      terrainCache.worldD
    );
    ctx.restore();

    // 3. Quạt hướng nhìn nhẹ hướng 12 giờ
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius * 0.48, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5);
    ctx.closePath();
    ctx.fillStyle = 'rgba(37, 99, 235, 0.22)';
    ctx.fill();

    // 4. Nhân vật luôn đặt tại tâm minimap: vòng tròn xanh dương đậm
    if (playerAlive) {
      ctx.beginPath();
      ctx.moveTo(cx, cy - 9.5);
      ctx.lineTo(cx - 4.0, cy - 3.2);
      ctx.lineTo(cx + 4.0, cy - 3.2);
      ctx.closePath();
      ctx.fillStyle = '#93c5fd';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(cx, cy, 5.2, 0, Math.PI * 2);
      ctx.fillStyle = '#1d4ed8';
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    }

    // 5. Chữ hướng Bắc (N)
    const northDist = radius - 9;
    const nx = cx + Math.sin(playerYawRad) * northDist;
    const ny = cy - Math.cos(playerYawRad) * northDist;
    ctx.font = '800 9px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(226, 232, 240, 0.78)';
    ctx.fillText('N', nx, ny);

    ctx.restore();
  }, [terrainCache, playerX, playerZ, playerYawRad, playerAlive]);

  return (
    <div className="minimap-shell" aria-label="Minimap">
      <canvas
        ref={canvasRef}
        className="minimap-canvas"
        style={{ width: CANVAS_SIZE, height: CANVAS_SIZE }}
      />
    </div>
  );
};
