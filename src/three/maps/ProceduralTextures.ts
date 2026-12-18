import * as THREE from 'three';
import type { WallPattern, WorldMaterialId } from './MapSchema';

export interface ProceduralSurfaceMaps {
  map?: THREE.CanvasTexture;
  normalMap?: THREE.CanvasTexture;
  normalScale: number;
}

const SIZE = 128;

function makeCanvas(w = SIZE, h = SIZE): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeat = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 2;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Chuyển đổi canvas heightmap (grayscale) sang tangent-space normal map
 * để tạo cảm giác nổi khối (gân container, khe ván gỗ, mạch gạch, đai thùng phuy)
 * mà không cần dựng thêm mesh hình học.
 */
function heightCanvasToNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength = 1.6,
  repeat = true
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hCtx = heightCanvas.getContext('2d')!;
  const src = hCtx.getImageData(0, 0, w, h).data;

  const [outCanvas, outCtx] = makeCanvas(w, h);
  const dstImg = outCtx.createImageData(w, h);
  const dst = dstImg.data;

  const sample = (x: number, y: number): number => {
    const sx = repeat ? ((x % w) + w) % w : Math.max(0, Math.min(w - 1, x));
    const sy = repeat ? ((y % h) + h) % h : Math.max(0, Math.min(h - 1, y));
    return src[(sy * w + sx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const u = sample(x, y - 1);
      const d = sample(x, y + 1);

      const dx = (l - r) * strength;
      const dy = (u - d) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  outCtx.putImageData(dstImg, 0, 0);
  return finalizeTexture(outCanvas, false, repeat);
}

/** Nhiễu giả ngẫu nhiên nhẹ (deterministic) tạo độ hạt tự nhiên cho bê tông / đá / gỗ. */
function addSubtleGrain(
  ctx: CanvasRenderingContext2D,
  seed: number,
  alpha: number,
  count: number
): void {
  let s = seed | 0;
  const rand = () => {
    s = (s * 1664525 + 1013904223) | 0;
    return ((s >>> 0) % 10000) / 10000;
  };
  for (let i = 0; i < count; i++) {
    const x = Math.floor(rand() * SIZE);
    const y = Math.floor(rand() * SIZE);
    const sz = rand() > 0.7 ? 2 : 1;
    const bright = rand() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${bright},${bright},${bright},${(alpha * (0.4 + rand() * 0.6)).toFixed(3)})`;
    ctx.fillRect(x, y, sz, sz);
  }
}

export type SurfaceArchetype =
  | 'crate'
  | 'container'
  | 'barrel'
  | 'concrete'
  | 'brick'
  | 'stone'
  | 'sand'
  | 'ice'
  | 'snow'
  | 'metal'
  | 'plain';

export function getSurfaceArchetype(matId: WorldMaterialId): SurfaceArchetype {
  switch (matId) {
    case 'wood_crate':
    case 'crate_amber':
      return 'crate';
    case 'container_red':
    case 'container_blue':
    case 'container_green':
      return 'container';
    case 'barrel_metal':
      return 'barrel';
    case 'bunker_concrete':
    case 'slate_wall':
    case 'backstop_dark':
      return 'concrete';
    case 'brick_wall':
      return 'brick';
    case 'snow_stone':
      return 'stone';
    case 'sandstone':
    case 'desert_wall':
    case 'desert_trim':
      return 'sand';
    case 'ice_wall':
      return 'ice';
    case 'snow_cap':
    case 'spray_board':
      return 'snow';
    case 'steel_dark':
    case 'counter_body':
    case 'counter_trim':
    case 'cover_cyan':
      return 'metal';
    default:
      return 'plain';
  }
}

/**
 * Tạo cặp Albedo + NormalMap cho từng chất liệu (dùng chung cache toàn cục hoặc theo catalog).
 * Lưu ý: container và barrel dùng clamp-to-edge theo UV hộp/trụ đơn lẻ để viền đai nằm đúng mép trên/dưới.
 */
export function buildSurfaceMaps(
  archetype: SurfaceArchetype,
  baseHex: string,
  sharedNormalCache: Map<string, THREE.CanvasTexture>,
  colorTextureCache: Map<string, THREE.CanvasTexture>
): ProceduralSurfaceMaps {
  if (archetype === 'plain' || archetype === 'snow' || archetype === 'metal') {
    return { normalScale: 0 };
  }

  const repeat = archetype !== 'container' && archetype !== 'barrel' && archetype !== 'crate';
  const colorKey = `surf:c:${archetype}:${baseHex.toLowerCase()}`;
  const normalKey = `surf:n:${archetype}`;

  let map = colorTextureCache.get(colorKey);
  let normalMap = sharedNormalCache.get(normalKey);

  if (map && normalMap) {
    return { map, normalMap, normalScale: archetype === 'container' || archetype === 'crate' ? 0.9 : 0.65 };
  }

  const base = new THREE.Color(baseHex);
  const darker = base.clone().multiplyScalar(0.72);
  const darkest = base.clone().multiplyScalar(0.48);
  const lighter = base.clone().lerp(new THREE.Color('#ffffff'), 0.16);
  const toCss = (c: THREE.Color) => `#${c.getHexString()}`;

  const [cCanvas, cCtx] = makeCanvas();
  const needNormal = !normalMap;
  const [hCanvas, hCtx] = needNormal ? makeCanvas() : [null, null];

  if (hCtx) {
    hCtx.fillStyle = '#808080';
    hCtx.fillRect(0, 0, SIZE, SIZE);
  }

  cCtx.fillStyle = toCss(base);
  cCtx.fillRect(0, 0, SIZE, SIZE);

  if (archetype === 'crate') {
    // Ván gỗ ngang
    const plankCount = 4;
    const plankH = SIZE / plankCount;
    for (let i = 0; i < plankCount; i++) {
      const y = i * plankH;
      cCtx.fillStyle = i % 2 === 0 ? toCss(base) : toCss(base.clone().multiplyScalar(0.92));
      cCtx.fillRect(0, y, SIZE, plankH);
      cCtx.fillStyle = toCss(darkest);
      cCtx.fillRect(0, y, SIZE, 2);
      if (hCtx) {
        hCtx.fillStyle = '#282828';
        hCtx.fillRect(0, y, SIZE, 3);
      }
    }
    // Thanh giằng chéo
    cCtx.strokeStyle = toCss(darker);
    cCtx.lineWidth = 14;
    cCtx.beginPath();
    cCtx.moveTo(10, 10);
    cCtx.lineTo(SIZE - 10, SIZE - 10);
    cCtx.stroke();
    if (hCtx) {
      hCtx.strokeStyle = '#c8c8c8';
      hCtx.lineWidth = 14;
      hCtx.beginPath();
      hCtx.moveTo(10, 10);
      hCtx.lineTo(SIZE - 10, SIZE - 10);
      hCtx.stroke();
    }
    // Khung viền 4 cạnh
    cCtx.strokeStyle = toCss(lighter);
    cCtx.lineWidth = 16;
    cCtx.strokeRect(8, 8, SIZE - 16, SIZE - 16);
    cCtx.strokeStyle = toCss(darkest);
    cCtx.lineWidth = 2;
    cCtx.strokeRect(16, 16, SIZE - 32, SIZE - 32);
    if (hCtx) {
      hCtx.strokeStyle = '#e4e4e4';
      hCtx.lineWidth = 16;
      hCtx.strokeRect(8, 8, SIZE - 16, SIZE - 16);
      hCtx.strokeStyle = '#202020';
      hCtx.lineWidth = 2;
      hCtx.strokeRect(16, 16, SIZE - 32, SIZE - 32);
    }
    addSubtleGrain(cCtx, 101, 0.08, 350);
  } else if (archetype === 'container') {
    // Sóng gân tôn dọc
    const ribW = 16;
    for (let x = 0; x < SIZE; x += ribW) {
      const grad = cCtx.createLinearGradient(x, 0, x + ribW, 0);
      grad.addColorStop(0, toCss(darker));
      grad.addColorStop(0.28, toCss(lighter));
      grad.addColorStop(0.65, toCss(base));
      grad.addColorStop(1, toCss(darker));
      cCtx.fillStyle = grad;
      cCtx.fillRect(x, 0, ribW, SIZE);
      if (hCtx) {
        const hGrad = hCtx.createLinearGradient(x, 0, x + ribW, 0);
        hGrad.addColorStop(0, '#303030');
        hGrad.addColorStop(0.3, '#e8e8e8');
        hGrad.addColorStop(0.7, '#b0b0b0');
        hGrad.addColorStop(1, '#303030');
        hCtx.fillStyle = hGrad;
        hCtx.fillRect(x, 0, ribW, SIZE);
      }
    }
    // Khung thép tối mép trên/dưới (thay thế 2 BoxGeometry rời trước đây!)
    cCtx.fillStyle = '#0f172a';
    cCtx.fillRect(0, 0, SIZE, 8);
    cCtx.fillRect(0, SIZE - 8, SIZE, 8);
    cCtx.fillStyle = 'rgba(255,255,255,0.12)';
    cCtx.fillRect(0, 8, SIZE, 2);
    cCtx.fillRect(0, SIZE - 10, SIZE, 2);
    if (hCtx) {
      hCtx.fillStyle = '#ffffff';
      hCtx.fillRect(0, 0, SIZE, 8);
      hCtx.fillRect(0, SIZE - 8, SIZE, 8);
      hCtx.fillStyle = '#202020';
      hCtx.fillRect(0, 8, SIZE, 2);
      hCtx.fillRect(0, SIZE - 10, SIZE, 2);
    }
  } else if (archetype === 'barrel') {
    // 2 vòng đai kim loại nổi (thay thế 2 CylinderGeometry rời trước đây!)
    const drawBand = (cy: number) => {
      cCtx.fillStyle = '#0f172a';
      cCtx.fillRect(0, cy - 6, SIZE, 12);
      cCtx.fillStyle = 'rgba(255,255,255,0.18)';
      cCtx.fillRect(0, cy - 6, SIZE, 2);
      cCtx.fillStyle = 'rgba(0,0,0,0.35)';
      cCtx.fillRect(0, cy + 5, SIZE, 2);
      if (hCtx) {
        hCtx.fillStyle = '#f5f5f5';
        hCtx.fillRect(0, cy - 5, SIZE, 10);
        hCtx.fillStyle = '#202020';
        hCtx.fillRect(0, cy - 7, SIZE, 2);
        hCtx.fillRect(0, cy + 5, SIZE, 2);
      }
    };
    drawBand(Math.round(SIZE * 0.28));
    drawBand(Math.round(SIZE * 0.72));
    // Viền nắp trên/dưới
    cCtx.fillStyle = toCss(darkest);
    cCtx.fillRect(0, 0, SIZE, 4);
    cCtx.fillRect(0, SIZE - 4, SIZE, 4);
    addSubtleGrain(cCtx, 303, 0.06, 260);
  } else if (archetype === 'brick') {
    const rows = 4;
    const cols = 2;
    const rh = SIZE / rows;
    const cw = SIZE / cols;
    for (let r = 0; r < rows; r++) {
      const offset = r % 2 === 0 ? 0 : cw / 2;
      for (let c = -1; c <= cols; c++) {
        const bx = c * cw + offset;
        const by = r * rh;
        const shade = (r * 3 + c) % 2 === 0 ? base : base.clone().multiplyScalar(0.9);
        cCtx.fillStyle = toCss(shade);
        cCtx.fillRect(bx + 2, by + 2, cw - 4, rh - 4);
      }
    }
    cCtx.strokeStyle = toCss(darkest);
    cCtx.lineWidth = 3;
    for (let r = 0; r <= rows; r++) {
      cCtx.beginPath();
      cCtx.moveTo(0, r * rh);
      cCtx.lineTo(SIZE, r * rh);
      cCtx.stroke();
    }
    if (hCtx) {
      hCtx.fillStyle = '#d0d0d0';
      hCtx.fillRect(0, 0, SIZE, SIZE);
      hCtx.strokeStyle = '#303030';
      hCtx.lineWidth = 4;
      for (let r = 0; r < rows; r++) {
        const y = r * rh;
        hCtx.beginPath();
        hCtx.moveTo(0, y);
        hCtx.lineTo(SIZE, y);
        hCtx.stroke();
        const offset = r % 2 === 0 ? 0 : cw / 2;
        for (let c = 0; c <= cols; c++) {
          const x = c * cw + offset;
          hCtx.beginPath();
          hCtx.moveTo(x, y);
          hCtx.lineTo(x, y + rh);
          hCtx.stroke();
        }
      }
    }
    addSubtleGrain(cCtx, 404, 0.08, 300);
  } else if (archetype === 'concrete' || archetype === 'stone' || archetype === 'sand') {
    // Tấm panel bê tông / khối đá với đường mạch mảnh
    cCtx.strokeStyle = `rgba(15, 23, 42, ${archetype === 'sand' ? 0.16 : 0.24})`;
    cCtx.lineWidth = 2;
    cCtx.strokeRect(1, 1, SIZE - 2, SIZE - 2);
    cCtx.beginPath();
    cCtx.moveTo(0, SIZE / 2);
    cCtx.lineTo(SIZE, SIZE / 2);
    cCtx.stroke();
    if (archetype === 'concrete') {
      cCtx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      const dots = [
        [10, 10],
        [SIZE - 12, 10],
        [10, SIZE / 2 - 12],
        [SIZE - 12, SIZE / 2 - 12],
        [10, SIZE / 2 + 10],
        [SIZE - 12, SIZE / 2 + 10],
        [10, SIZE - 12],
        [SIZE - 12, SIZE - 12]
      ];
      for (const [dx, dy] of dots) cCtx.fillRect(dx, dy, 3, 3);
    }
    addSubtleGrain(cCtx, archetype === 'sand' ? 707 : 505, 0.07, 420);
    if (hCtx) {
      hCtx.strokeStyle = '#404040';
      hCtx.lineWidth = 3;
      hCtx.strokeRect(1, 1, SIZE - 2, SIZE - 2);
      hCtx.beginPath();
      hCtx.moveTo(0, SIZE / 2);
      hCtx.lineTo(SIZE, SIZE / 2);
      hCtx.stroke();
      addSubtleGrain(hCtx, 606, 0.09, 320);
    }
  } else if (archetype === 'ice') {
    // Vân tinh thể băng chéo
    cCtx.strokeStyle = 'rgba(255,255,255,0.28)';
    cCtx.lineWidth = 4;
    for (let i = -SIZE; i < SIZE * 2; i += 32) {
      cCtx.beginPath();
      cCtx.moveTo(i, 0);
      cCtx.lineTo(i + 48, SIZE);
      cCtx.stroke();
    }
    cCtx.strokeStyle = 'rgba(12, 74, 110, 0.18)';
    cCtx.lineWidth = 2;
    for (let i = -SIZE; i < SIZE * 2; i += 44) {
      cCtx.beginPath();
      cCtx.moveTo(i + 20, 0);
      cCtx.lineTo(i - 20, SIZE);
      cCtx.stroke();
    }
    if (hCtx) {
      hCtx.strokeStyle = '#c8c8c8';
      hCtx.lineWidth = 4;
      for (let i = -SIZE; i < SIZE * 2; i += 32) {
        hCtx.beginPath();
        hCtx.moveTo(i, 0);
        hCtx.lineTo(i + 48, SIZE);
        hCtx.stroke();
      }
    }
  }

  if (!map) {
    map = finalizeTexture(cCanvas, true, repeat);
    colorTextureCache.set(colorKey, map);
  }
  if (!normalMap && hCanvas) {
    const strength = archetype === 'container' || archetype === 'crate' || archetype === 'barrel' ? 1.8 : 1.1;
    normalMap = heightCanvasToNormalTexture(hCanvas, strength, repeat);
    sharedNormalCache.set(normalKey, normalMap);
  }

  return {
    map,
    normalMap,
    normalScale: archetype === 'container' || archetype === 'crate' || archetype === 'barrel' ? 0.9 : 0.65
  };
}

/** Tạo normal map nhẹ khớp với các họa tiết WallPattern (checker / stripe / grid_tile). */
export function buildPatternNormalMap(
  pattern: Exclude<WallPattern, 'none'>,
  sharedNormalCache: Map<string, THREE.CanvasTexture>
): THREE.CanvasTexture {
  const key = `pat:n:${pattern}`;
  const cached = sharedNormalCache.get(key);
  if (cached) return cached;

  const [hCanvas, hCtx] = makeCanvas();
  hCtx.fillStyle = '#909090';
  hCtx.fillRect(0, 0, SIZE, SIZE);

  if (pattern === 'checker' || pattern === 'grid_tile') {
    const cell = SIZE / 2;
    hCtx.strokeStyle = '#303030';
    hCtx.lineWidth = 4;
    hCtx.strokeRect(1, 1, cell - 2, cell - 2);
    hCtx.strokeRect(cell + 1, 1, cell - 2, cell - 2);
    hCtx.strokeRect(1, cell + 1, cell - 2, cell - 2);
    hCtx.strokeRect(cell + 1, cell + 1, cell - 2, cell - 2);
  } else if (pattern === 'stripe_band') {
    hCtx.strokeStyle = '#353535';
    hCtx.lineWidth = 3;
    hCtx.beginPath();
    hCtx.moveTo(0, SIZE * 0.42);
    hCtx.lineTo(SIZE, SIZE * 0.42);
    hCtx.moveTo(0, SIZE * 0.58);
    hCtx.lineTo(SIZE, SIZE * 0.58);
    hCtx.moveTo(SIZE / 2, 0);
    hCtx.lineTo(SIZE / 2, SIZE);
    hCtx.stroke();
  } else if (pattern === 'stripe_hazard') {
    hCtx.strokeStyle = '#353535';
    hCtx.lineWidth = 4;
    hCtx.strokeRect(2, 2, SIZE - 4, SIZE - 4);
  }

  const tex = heightCanvasToNormalTexture(hCanvas, 1.0, true);
  sharedNormalCache.set(key, tex);
  return tex;
}
