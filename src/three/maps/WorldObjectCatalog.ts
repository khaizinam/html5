import * as THREE from 'three';
import type {
  BoxCollider,
  MapObjectDef,
  SignDirection,
  TopCapStyle,
  WallPattern,
  WorldMaterialId
} from './MapSchema';
import {
  buildPatternNormalMap,
  buildSurfaceMaps,
  getSurfaceArchetype
} from './ProceduralTextures';

export interface WorldRaycastBox {
  id: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  cx: number;
  cz: number;
  hw: number;
  hd: number;
  rotY: number;
  isPerimeterWall: boolean;
  isWoodLike: boolean;
}

export type SerializedMaterialSpec =
  | {
      kind: 'world';
      id: WorldMaterialId;
      colorOverride?: string;
      pattern?: WallPattern;
      accentColor?: string;
    }
  | {
      kind: 'sign';
      direction: SignDirection;
      label: string;
      accentColor?: string;
    }
  | {
      kind: 'basic_lambert';
      color: number;
    };

interface MaterialPreset {
  color: number;
  roughness: number;
  metalness?: number;
}

const MATERIAL_PRESETS: Record<WorldMaterialId, MaterialPreset> = {
  snow_stone: { color: 0x94a3b8, roughness: 0.78 },
  snow_cap: { color: 0xf8fafc, roughness: 0.88 },
  ice_wall: { color: 0x0284c7, roughness: 0.35, metalness: 0.1 },
  wood_crate: { color: 0xb45309, roughness: 0.76 },
  crate_amber: { color: 0xd97706, roughness: 0.75 },
  bunker_concrete: { color: 0x475569, roughness: 0.75 },
  slate_wall: { color: 0x64748b, roughness: 0.78 },
  backstop_dark: { color: 0x1e293b, roughness: 0.75 },
  steel_dark: { color: 0x0f172a, roughness: 0.7, metalness: 0.15 },
  spray_board: { color: 0xf8fafc, roughness: 0.85 },
  counter_body: { color: 0x1e293b, roughness: 0.65 },
  counter_trim: { color: 0xf97316, roughness: 0.5 },
  cover_cyan: { color: 0x0ea5e9, roughness: 0.55 },
  sandstone: { color: 0xd6b588, roughness: 0.82 },
  desert_wall: { color: 0xc29b66, roughness: 0.85 },
  desert_trim: { color: 0xe7d2b1, roughness: 0.88 },
  container_red: { color: 0xb91c1c, roughness: 0.62, metalness: 0.25 },
  container_blue: { color: 0x1d4ed8, roughness: 0.62, metalness: 0.25 },
  container_green: { color: 0x15803d, roughness: 0.65, metalness: 0.2 },
  barrel_metal: { color: 0x334155, roughness: 0.48, metalness: 0.45 },
  brick_wall: { color: 0x9a3412, roughness: 0.82 }
};

const DEFAULT_MATERIAL_BY_TYPE: Record<MapObjectDef['type'], WorldMaterialId> = {
  box: 'slate_wall',
  wall: 'snow_stone',
  crate: 'wood_crate',
  bunker: 'bunker_concrete',
  ice_wall: 'ice_wall',
  ice_block: 'snow_stone',
  platform: 'steel_dark',
  pillar: 'bunker_concrete',
  barrel: 'barrel_metal',
  container: 'container_blue',
  spray_wall: 'spray_board',
  counter: 'counter_body',
  sign: 'steel_dark'
};

/**
 * Căn lại UV của BoxGeometry theo kích thước thực (mét) để họa tiết caro/sọc lặp đều,
 * không bị kéo giãn trên tường dài hay trụ hẹp.
 */
function applyWorldBoxUVs(
  geo: THREE.BoxGeometry,
  w: number,
  h: number,
  d: number,
  tileMeters = 2.0
): void {
  const uv = geo.attributes.uv;
  if (!uv) return;
  // 6 mặt của Three.js BoxGeometry theo thứ tự: +X, -X, +Y, -Y, +Z, -Z (mỗi mặt 4 đỉnh)
  const faceDims: Array<[number, number]> = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h]
  ];
  for (let f = 0; f < 6; f++) {
    const [fw, fh] = faceDims[f];
    const uScale = Math.max(0.5, fw / tileMeters);
    const vScale = Math.max(0.5, fh / tileMeters);
    const base = f * 4;
    for (let i = 0; i < 4; i++) {
      uv.setXY(base + i, uv.getX(base + i) * uScale, uv.getY(base + i) * vScale);
    }
  }
  uv.needsUpdate = true;
}

function createPatternTexture(
  pattern: Exclude<WallPattern, 'none'>,
  baseHex: string,
  accentHex?: string
): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const baseColor = new THREE.Color(baseHex);
  const darker = baseColor.clone().multiplyScalar(0.76);
  const lighter = baseColor.clone().lerp(new THREE.Color('#ffffff'), 0.2);

  ctx.fillStyle = `#${baseColor.getHexString()}`;
  ctx.fillRect(0, 0, size, size);

  if (pattern === 'checker') {
    const alt = accentHex ?? `#${darker.getHexString()}`;
    const cell = size / 2;
    ctx.fillStyle = alt;
    ctx.fillRect(0, 0, cell, cell);
    ctx.fillRect(cell, cell, cell, cell);
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.38)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, cell - 2, cell - 2);
    ctx.strokeRect(cell + 1, 1, cell - 2, cell - 2);
    ctx.strokeRect(1, cell + 1, cell - 2, cell - 2);
    ctx.strokeRect(cell + 1, cell + 1, cell - 2, cell - 2);
  } else if (pattern === 'stripe_hazard') {
    ctx.fillStyle = accentHex ?? '#facc15';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#1e293b';
    const stripeW = 24;
    for (let offset = -size; offset < size * 2; offset += stripeW * 2) {
      ctx.beginPath();
      ctx.moveTo(offset, 0);
      ctx.lineTo(offset + stripeW, 0);
      ctx.lineTo(offset + stripeW - size, size);
      ctx.lineTo(offset - size, size);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.5)';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, size - 3, size - 3);
  } else if (pattern === 'stripe_band') {
    ctx.fillStyle = `#${lighter.getHexString()}`;
    ctx.fillRect(0, 0, size, size * 0.42);
    ctx.fillStyle = accentHex ?? '#f59e0b';
    ctx.fillRect(0, size * 0.42, size, size * 0.16);
    ctx.fillStyle = `#${darker.getHexString()}`;
    ctx.fillRect(0, size * 0.58, size, size * 0.42);
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(size / 2, 0);
    ctx.lineTo(size / 2, size);
    ctx.moveTo(0, size * 0.42);
    ctx.lineTo(size, size * 0.42);
    ctx.moveTo(0, size * 0.58);
    ctx.lineTo(size, size * 0.58);
    ctx.stroke();
  } else if (pattern === 'grid_tile') {
    const cell = size / 2;
    ctx.fillStyle = `#${lighter.getHexString()}`;
    ctx.fillRect(0, 0, cell, cell);
    ctx.fillRect(cell, cell, cell, cell);
    ctx.strokeStyle = accentHex ?? 'rgba(15, 23, 42, 0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, cell - 3, cell - 3);
    ctx.strokeRect(cell + 1.5, 1.5, cell - 3, cell - 3);
    ctx.strokeRect(1.5, cell + 1.5, cell - 3, cell - 3);
    ctx.strokeRect(cell + 1.5, cell + 1.5, cell - 3, cell - 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  tex.needsUpdate = true;
  return tex;
}

function createSignTexture(
  direction: SignDirection,
  label: string,
  accentHex = '#facc15'
): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(0.5, 0.5);
  const vw = 512;
  const vh = 256;

  // Nền bảng tối + viền vàng/cam nổi bật
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, vw, vh);

  // Dải sọc cảnh báo nhỏ ở 2 mép trên/dưới
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, vw, 16);
  ctx.fillRect(0, vh - 16, vw, 16);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, vw - 20, vh - 20);

  // Vẽ mũi tên vector sắc nét
  ctx.fillStyle = accentHex;
  const drawArrowLeft = (cx: number, cy: number, len: number) => {
    ctx.beginPath();
    ctx.moveTo(cx - len / 2, cy);
    ctx.lineTo(cx - len / 2 + 54, cy - 46);
    ctx.lineTo(cx - len / 2 + 54, cy - 18);
    ctx.lineTo(cx + len / 2, cy - 18);
    ctx.lineTo(cx + len / 2, cy + 18);
    ctx.lineTo(cx - len / 2 + 54, cy + 18);
    ctx.lineTo(cx - len / 2 + 54, cy + 46);
    ctx.closePath();
    ctx.fill();
  };
  const drawArrowRight = (cx: number, cy: number, len: number) => {
    ctx.beginPath();
    ctx.moveTo(cx + len / 2, cy);
    ctx.lineTo(cx + len / 2 - 54, cy - 46);
    ctx.lineTo(cx + len / 2 - 54, cy - 18);
    ctx.lineTo(cx - len / 2, cy - 18);
    ctx.lineTo(cx - len / 2, cy + 18);
    ctx.lineTo(cx + len / 2 - 54, cy + 18);
    ctx.lineTo(cx + len / 2 - 54, cy + 46);
    ctx.closePath();
    ctx.fill();
  };
  const drawArrowUp = (cx: number, cy: number) => {
    ctx.beginPath();
    ctx.moveTo(cx, cy - 48);
    ctx.lineTo(cx + 52, cy + 6);
    ctx.lineTo(cx + 20, cy + 6);
    ctx.lineTo(cx + 20, cy + 48);
    ctx.lineTo(cx - 20, cy + 48);
    ctx.lineTo(cx - 20, cy + 6);
    ctx.lineTo(cx - 52, cy + 6);
    ctx.closePath();
    ctx.fill();
  };

  if (direction === 'left') {
    drawArrowLeft(vw / 2, 98, 220);
  } else if (direction === 'right') {
    drawArrowRight(vw / 2, 98, 220);
  } else if (direction === 'both') {
    drawArrowLeft(vw * 0.28, 98, 160);
    drawArrowRight(vw * 0.72, 98, 160);
  } else {
    drawArrowUp(vw / 2, 98);
  }

  // Nhãn chữ trắng to rõ bên dưới
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 46px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, vw / 2, 198);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Thư viện vật thể & vật liệu dựng sẵn của lõi game (giống bộ prefab/texture cốt lõi của CS 1.6).
 * Mỗi map chỉ cần khai báo danh sách object trong file .map.json, lõi game sẽ tự khởi tạo mesh
 * và tái sử dụng material cache theo từng map để tránh tốn bộ nhớ GPU.
 */
export class WorldObjectCatalog {
  private materialCache = new Map<string, THREE.Material>();
  private textureCache = new Map<string, THREE.CanvasTexture>();
  private normalCache = new Map<string, THREE.CanvasTexture>();

  public getMaterial(
    id: WorldMaterialId,
    colorOverride?: string,
    pattern?: WallPattern,
    accentColor?: string
  ): THREE.MeshLambertMaterial {
    const activePattern = pattern && pattern !== 'none' ? pattern : 'none';
    const key = `w:${id}:${(colorOverride ?? '').toLowerCase()}:${activePattern}:${(accentColor ?? '').toLowerCase()}`;
    const cached = this.materialCache.get(key);
    if (cached && cached instanceof THREE.MeshLambertMaterial) return cached;

    const preset = MATERIAL_PRESETS[id] ?? MATERIAL_PRESETS.slate_wall;
    const baseColor = colorOverride ? new THREE.Color(colorOverride) : new THREE.Color(preset.color);
    const baseHex = `#${baseColor.getHexString()}`;

    let map: THREE.CanvasTexture | undefined;
    let normalMap: THREE.CanvasTexture | undefined;
    let normalScaleVal = 0.65;

    if (activePattern !== 'none') {
      const texKey = `pat:${activePattern}:${baseColor.getHexString()}:${(accentColor ?? '').toLowerCase()}`;
      map = this.textureCache.get(texKey);
      if (!map) {
        map = createPatternTexture(activePattern, baseHex, accentColor);
        this.textureCache.set(texKey, map);
      }
      normalMap = buildPatternNormalMap(activePattern, this.normalCache);
      normalScaleVal = 0.55;
    } else {
      const archetype = getSurfaceArchetype(id);
      const maps = buildSurfaceMaps(archetype, baseHex, this.normalCache, this.textureCache);
      map = maps.map;
      normalMap = maps.normalMap;
      normalScaleVal = maps.normalScale;
    }

    const mat = new THREE.MeshLambertMaterial({
      color: map ? 0xffffff : baseColor,
      map,
      normalMap,
      normalScale: normalMap ? new THREE.Vector2(normalScaleVal, normalScaleVal) : undefined
    });
    const spec: SerializedMaterialSpec = {
      kind: 'world',
      id,
      colorOverride,
      pattern: activePattern !== 'none' ? activePattern : undefined,
      accentColor
    };
    mat.userData.materialKey = key;
    mat.userData.materialSpec = spec;
    this.materialCache.set(key, mat);
    return mat;
  }

  public getBasicLambertMaterial(color: number): THREE.MeshLambertMaterial {
    const key = `bl:${color}`;
    const cached = this.materialCache.get(key);
    if (cached && cached instanceof THREE.MeshLambertMaterial) return cached;
    const mat = new THREE.MeshLambertMaterial({ color });
    mat.userData.materialKey = key;
    mat.userData.materialSpec = { kind: 'basic_lambert', color } as SerializedMaterialSpec;
    this.materialCache.set(key, mat);
    return mat;
  }

  public getMaterialFromSpec(spec: SerializedMaterialSpec): THREE.Material {
    if (spec.kind === 'world') {
      return this.getMaterial(spec.id, spec.colorOverride, spec.pattern, spec.accentColor);
    }
    if (spec.kind === 'sign') {
      return this.getSignMaterial(spec.direction, spec.label, spec.accentColor);
    }
    return this.getBasicLambertMaterial(spec.color);
  }

  private getSignMaterial(
    direction: SignDirection,
    label: string,
    accentColor?: string
  ): THREE.MeshBasicMaterial {
    const key = `sign:${direction}:${label}:${(accentColor ?? '').toLowerCase()}`;
    const cached = this.materialCache.get(key);
    if (cached && cached instanceof THREE.MeshBasicMaterial) return cached;

    const tex = createSignTexture(direction, label, accentColor ?? '#facc15');
    this.textureCache.set(key, tex);
    const mat = new THREE.MeshBasicMaterial({ map: tex });
    mat.userData.materialKey = key;
    mat.userData.materialSpec = {
      kind: 'sign',
      direction,
      label,
      accentColor
    } as SerializedMaterialSpec;
    this.materialCache.set(key, mat);
    return mat;
  }

  public spawnObject(
    def: MapObjectDef,
    targetGroup: THREE.Group,
    colliders: BoxCollider[],
    raycastWalls?: WorldRaycastBox[]
  ): void {
    const baseY = def.y ?? 0;
    const matId = def.material ?? DEFAULT_MATERIAL_BY_TYPE[def.type];
    const mainMat = this.getMaterial(matId, def.color, def.pattern, def.accentColor);
    // shadowMap đang tắt trong ArenaEngine để giữ FPS cao; tắt cờ đổ bóng giúp tránh overhead và gộp batch đồng nhất
    const castShadow = false;
    const receiveShadow = false;
    const rotY = def.rotY ?? 0;

    const absCos = Math.abs(Math.cos(rotY));
    const absSin = Math.abs(Math.sin(rotY));
    const aabbW = def.w * absCos + def.d * absSin;
    const aabbD = def.w * absSin + def.d * absCos;
    const worldAabb = {
      minX: def.x - aabbW / 2,
      maxX: def.x + aabbW / 2,
      minY: baseY,
      maxY: baseY + def.h,
      minZ: def.z - aabbD / 2,
      maxZ: def.z + aabbD / 2
    };

    const isPerimeterWall = def.type === 'wall' && Math.max(def.w, def.d) >= 40;
    const isWoodLike =
      def.type === 'crate' ||
      def.type === 'spray_wall' ||
      def.type === 'counter' ||
      matId === 'wood_crate' ||
      matId === 'crate_amber' ||
      matId === 'spray_board';

    const tagWallMesh = (obj: THREE.Object3D, objectId: string, isDecorativeTrim = false) => {
      obj.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.userData.worldObjectId = objectId;
          child.userData.worldAabb = worldAabb;
          child.userData.isPerimeterWall = isPerimeterWall;
          child.userData.isWoodLike = isWoodLike;
          child.userData.isDecorativeTrim = isDecorativeTrim;
        }
      });
    };
    const objTagId = `${def.type}:${def.x}:${def.z}:${def.w}:${def.d}`;

    if (def.type === 'sign') {
      // Biển chỉ hướng gắn tường (mặt trước hướng +Z khi rotY = 0; không tạo collider mặc định)
      const dir: SignDirection = def.signDirection ?? 'right';
      const defaultLabel =
        dir === 'left' ? 'RẼ TRÁI' : dir === 'right' ? 'RẼ PHẢI' : dir === 'both' ? 'TRÁI / PHẢI' : 'ĐI THẲNG';
      const label = def.signLabel ?? defaultLabel;
      const sideMat = this.getMaterial('steel_dark');
      const frontMat = this.getSignMaterial(dir, label, def.accentColor ?? def.color);
      const thickness = Math.max(0.06, def.d);
      const geo = new THREE.BoxGeometry(def.w, def.h, thickness);
      // Mặt index 4 của BoxGeometry là +Z (mặt trước)
      const mesh = new THREE.Mesh(geo, [sideMat, sideMat, sideMat, sideMat, frontMat, sideMat]);
      mesh.position.set(def.x, baseY + def.h / 2, def.z);
      mesh.rotation.y = rotY;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      tagWallMesh(mesh, objTagId, true);
      targetGroup.add(mesh);
    } else if (def.type === 'barrel') {
      // 2 vòng đai kim loại đã được bake trực tiếp vào texture + normalMap của barrel_metal (1 mesh thay vì 3 mesh)
      const radius = Math.max(0.25, Math.min(def.w, def.d) * 0.5);
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(radius, radius, def.h, 10),
        mainMat
      );
      mesh.position.set(def.x, baseY + def.h / 2, def.z);
      mesh.rotation.y = rotY;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      tagWallMesh(mesh, objTagId);
      targetGroup.add(mesh);
    } else if (def.type === 'counter') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(def.w, def.h, def.d), mainMat);
      body.position.set(def.x, baseY + def.h / 2, def.z);
      body.rotation.y = rotY;
      body.castShadow = castShadow;
      body.receiveShadow = receiveShadow;
      tagWallMesh(body, objTagId);
      targetGroup.add(body);

      const trimMat = this.getMaterial('counter_trim');
      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(def.w + 0.2, 0.08, def.d + 0.12),
        trimMat
      );
      trim.position.set(def.x, baseY + def.h + 0.04, def.z);
      trim.rotation.y = rotY;
      trim.castShadow = castShadow;
      tagWallMesh(trim, objTagId, true);
      targetGroup.add(trim);
    } else if (def.type === 'ice_block') {
      // Khối băng tuyết vát 4 góc 45° đặc trưng của map Frozen (3 tầng: băng trắng -> dải băng xanh xám -> tuyết phủ đỉnh)
      const hw = def.w / 2;
      const hd = def.d / 2;
      const bevel = Math.min(hw, hd) * 0.24;

      const makeOctaShape = (halfW: number, halfD: number, bev: number) => {
        const s = new THREE.Shape();
        s.moveTo(-halfW + bev, -halfD);
        s.lineTo(halfW - bev, -halfD);
        s.lineTo(halfW, -halfD + bev);
        s.lineTo(halfW, halfD - bev);
        s.lineTo(halfW - bev, halfD);
        s.lineTo(-halfW + bev, halfD);
        s.lineTo(-halfW, halfD - bev);
        s.lineTo(-halfW, -halfD + bev);
        s.closePath();
        return s;
      };

      const extrudePrism = (
        shape: THREE.Shape,
        height: number,
        yOffset: number,
        mat: THREE.MeshLambertMaterial,
        isTrim = false
      ) => {
        const geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
        geo.rotateX(-Math.PI / 2);
        const m = new THREE.Mesh(geo, mat);
        m.position.y = yOffset;
        m.castShadow = castShadow;
        m.receiveShadow = receiveShadow;
        tagWallMesh(m, objTagId, isTrim);
        return m;
      };

      const blockGroup = new THREE.Group();
      blockGroup.position.set(def.x, baseY, def.z);
      blockGroup.rotation.y = rotY;

      const outerShape = makeOctaShape(hw, hd, bevel);
      const bandShape = makeOctaShape(hw + 0.02, hd + 0.02, bevel);
      const capShape = makeOctaShape(hw + 0.06, hd + 0.06, bevel);

      const icePaleMat = this.getMaterial(matId, def.color ?? '#cbd5e1');
      const iceBandMat = this.getMaterial('ice_wall', '#93aba8');
      const snowCapMat = this.getMaterial('snow_cap');

      const botH = def.h * 0.34;
      const midH = def.h * 0.32;
      const topH = def.h * 0.34;

      blockGroup.add(
        extrudePrism(outerShape, botH, 0, icePaleMat, false),
        extrudePrism(bandShape, midH, botH, iceBandMat, false),
        extrudePrism(outerShape, topH, botH + midH, icePaleMat, false),
        extrudePrism(capShape, 0.16, def.h, snowCapMat, true)
      );
      targetGroup.add(blockGroup);
    } else if (def.type === 'container') {
      // Sóng tôn dọc & khung thép trên/dưới đã được bake vào texture + normalMap (1 mesh thay vì 3 mesh)
      const body = new THREE.Mesh(new THREE.BoxGeometry(def.w, def.h, def.d), mainMat);
      body.position.set(def.x, baseY + def.h / 2, def.z);
      body.rotation.y = rotY;
      body.castShadow = castShadow;
      body.receiveShadow = receiveShadow;
      tagWallMesh(body, objTagId, false);
      targetGroup.add(body);
    } else {
      const boxGeo = new THREE.BoxGeometry(def.w, def.h, def.d);
      const archetype = getSurfaceArchetype(matId);
      const isTiledSurface =
        (def.pattern && def.pattern !== 'none') ||
        archetype === 'concrete' ||
        archetype === 'brick' ||
        archetype === 'stone' ||
        archetype === 'sand' ||
        archetype === 'ice';
      if (isTiledSurface) {
        const tileMeters =
          def.pattern === 'stripe_band'
            ? Math.max(2.4, def.h)
            : archetype === 'brick'
            ? 1.6
            : 2.2;
        applyWorldBoxUVs(boxGeo, def.w, def.h, def.d, tileMeters);
      }
      const mesh = new THREE.Mesh(boxGeo, mainMat);
      mesh.position.set(def.x, baseY + def.h / 2, def.z);
      mesh.rotation.y = rotY;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      tagWallMesh(mesh, objTagId);
      targetGroup.add(mesh);

      const capStyle: TopCapStyle = def.topCap ?? 'none';
      if (capStyle !== 'none') {
        const capMatId: WorldMaterialId =
          capStyle === 'snow'
            ? 'snow_cap'
            : capStyle === 'sand'
            ? 'desert_trim'
            : 'counter_trim';
        const capHeight = capStyle === 'trim_orange' ? 0.08 : 0.14;
        const cap = new THREE.Mesh(
          new THREE.BoxGeometry(def.w + 0.08, capHeight, def.d + 0.08),
          this.getMaterial(capMatId)
        );
        cap.position.set(def.x, baseY + def.h + capHeight / 2, def.z);
        cap.rotation.y = rotY;
        tagWallMesh(cap, objTagId, true);
        targetGroup.add(cap);
      }
    }

    if (raycastWalls && def.type !== 'sign') {
      if (def.type === 'ice_block' && Math.abs(rotY) < 1e-4) {
        const bevel = Math.min(def.w / 2, def.d / 2) * 0.24;
        const innerW = Math.max(0.2, def.w - bevel * 2);
        const innerD = Math.max(0.2, def.d - bevel * 2);
        const midW = Math.max(0.2, def.w - bevel);
        const midD = Math.max(0.2, def.d - bevel);
        const parts: Array<[number, number]> = [
          [innerW, def.d],
          [def.w, innerD],
          [midW, midD]
        ];
        for (const [pw, pd] of parts) {
          raycastWalls.push({
            id: objTagId,
            minX: def.x - pw / 2,
            maxX: def.x + pw / 2,
            minY: baseY,
            maxY: baseY + def.h,
            minZ: def.z - pd / 2,
            maxZ: def.z + pd / 2,
            cx: def.x,
            cz: def.z,
            hw: pw / 2,
            hd: pd / 2,
            rotY: 0,
            isPerimeterWall,
            isWoodLike
          });
        }
      } else {
        raycastWalls.push({
          id: objTagId,
          minX: worldAabb.minX,
          maxX: worldAabb.maxX,
          minY: worldAabb.minY,
          maxY: worldAabb.maxY,
          minZ: worldAabb.minZ,
          maxZ: worldAabb.maxZ,
          cx: def.x,
          cz: def.z,
          hw: def.w / 2,
          hd: def.d / 2,
          rotY,
          isPerimeterWall,
          isWoodLike
        });
      }
    }

    const hasCollider = def.collider ?? def.type !== 'sign';
    if (hasCollider) {
      if (def.type === 'ice_block' && Math.abs(rotY) < 1e-4) {
        // Khối băng bát giác vát 4 góc: tách thành 2 hộp chữ thập + 1 hộp trung tâm để không tạo góc vuông tàng hình ở 4 mép vát
        const bevel = Math.min(def.w / 2, def.d / 2) * 0.24;
        const innerW = Math.max(0.2, def.w - bevel * 2);
        const innerD = Math.max(0.2, def.d - bevel * 2);
        const midW = Math.max(0.2, def.w - bevel);
        const midD = Math.max(0.2, def.d - bevel);
        colliders.push(
          {
            minX: def.x - innerW / 2,
            maxX: def.x + innerW / 2,
            minZ: def.z - def.d / 2,
            maxZ: def.z + def.d / 2,
            maxY: baseY + def.h
          },
          {
            minX: def.x - def.w / 2,
            maxX: def.x + def.w / 2,
            minZ: def.z - innerD / 2,
            maxZ: def.z + innerD / 2,
            maxY: baseY + def.h
          },
          {
            minX: def.x - midW / 2,
            maxX: def.x + midW / 2,
            minZ: def.z - midD / 2,
            maxZ: def.z + midD / 2,
            maxY: baseY + def.h
          }
        );
      } else {
        // Nếu object xoay quanh trục Y, tính bounding AABB theo cos/sin để collider khớp thực tế
        const absCos = Math.abs(Math.cos(rotY));
        const absSin = Math.abs(Math.sin(rotY));
        const aabbW = def.w * absCos + def.d * absSin;
        const aabbD = def.w * absSin + def.d * absCos;

        colliders.push({
          minX: def.x - aabbW / 2,
          maxX: def.x + aabbW / 2,
          minZ: def.z - aabbD / 2,
          maxZ: def.z + aabbD / 2,
          maxY: baseY + def.h
        });
      }
    }
  }

  public dispose(): void {
    this.materialCache.forEach((mat) => mat.dispose());
    this.materialCache.clear();
    this.textureCache.forEach((tex) => tex.dispose());
    this.textureCache.clear();
    this.normalCache.forEach((tex) => tex.dispose());
    this.normalCache.clear();
  }
}
