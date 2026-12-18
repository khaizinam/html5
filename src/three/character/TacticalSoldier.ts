import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { HitboxZone, WeaponId } from '../weapons/weaponConfigs';

export type SoldierPaletteId = 'neutral' | 'ally' | 'enemy';
export type SoldierVariantId = 'seal' | 'swat' | 'nomad' | 'shadow';

export const SOLDIER_VARIANTS: readonly SoldierVariantId[] = ['seal', 'swat', 'nomad', 'shadow'];

export function pickRandomSoldierVariant(seed?: number): SoldierVariantId {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return SOLDIER_VARIANTS[Math.abs(Math.floor(seed)) % SOLDIER_VARIANTS.length];
  }
  return SOLDIER_VARIANTS[Math.floor(Math.random() * SOLDIER_VARIANTS.length)];
}

interface SolidPalette {
  uniform: string;
  uniformDark: string;
  gearDark: string;
  gearMid: string;
  accent: string;
  lens: string;
  scarfLight: string;
  hair: string;
  skin: string;
  eye: string;
  brow: string;
}

function getSolidPalette(
  paletteId: SoldierPaletteId,
  variant: SoldierVariantId,
  skinColor = '#f1c27d'
): SolidPalette {
  const isFemale = variant === 'swat' || variant === 'shadow';
  const hair = variant === 'swat' ? '#6b4226' : '#1c1917';
  const eye = isFemale ? '#2c1810' : '#0f172a';
  const brow = isFemale ? '#3b2416' : '#0f172a';

  if (paletteId === 'ally') {
    return {
      uniform: '#1d4ed8',
      uniformDark: '#1e3a8a',
      gearDark: '#0f172a',
      gearMid: '#172554',
      accent: '#38bdf8',
      lens: '#0ea5e9',
      scarfLight: '#bfdbfe',
      hair,
      skin: skinColor,
      eye,
      brow
    };
  }
  if (paletteId === 'enemy') {
    return {
      uniform: '#b91c1c',
      uniformDark: '#7f1d1d',
      gearDark: '#1c1214',
      gearMid: '#3b1116',
      accent: '#f87171',
      lens: '#ef4444',
      scarfLight: '#fecaca',
      hair,
      skin: skinColor,
      eye,
      brow
    };
  }

  // Neutral (sảnh chờ / tủ đồ): khối màu trơn gọn đẹp theo từng mẫu
  if (variant === 'swat') {
    return {
      uniform: '#1e293b',
      uniformDark: '#0f172a',
      gearDark: '#0b1120',
      gearMid: '#273549',
      accent: '#38bdf8',
      lens: '#3b82f6',
      scarfLight: '#cbd5e1',
      hair,
      skin: skinColor,
      eye,
      brow
    };
  }
  if (variant === 'nomad') {
    return {
      uniform: '#6b5b3e',
      uniformDark: '#4a3f2b',
      gearDark: '#2c251b',
      gearMid: '#443a2b',
      accent: '#d97706',
      lens: '#64748b',
      scarfLight: '#e5dccb',
      hair,
      skin: skinColor,
      eye,
      brow
    };
  }
  if (variant === 'shadow') {
    return {
      uniform: '#2b2730',
      uniformDark: '#18151c',
      gearDark: '#0e0d11',
      gearMid: '#221e28',
      accent: '#a855f7',
      lens: '#64748b',
      scarfLight: '#3f3a47',
      hair,
      skin: skinColor,
      eye,
      brow
    };
  }
  // seal
  return {
    uniform: '#334155',
    uniformDark: '#1e293b',
    gearDark: '#0f172a',
    gearMid: '#273449',
    accent: '#38bdf8',
    lens: '#3b82f6',
    scarfLight: '#cbd5e1',
    hair,
    skin: skinColor,
    eye,
    brow
  };
}

/**
 * Helper tích lũy nhiều khối hộp/trụ đơn màu rồi gộp thành DUY NHẤT 1 BufferGeometry
 * có vertex color (0 texture, 1 draw call cho cả khúc xương).
 */
class ColoredGeoBuilder {
  private parts: THREE.BufferGeometry[] = [];

  public box(
    w: number,
    h: number,
    d: number,
    hex: string,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0
  ): this {
    const raw = new THREE.BoxGeometry(w, h, d);
    return this.push(raw, hex, x, y, z, rx, ry, rz);
  }

  public cyl(
    rt: number,
    rb: number,
    h: number,
    seg: number,
    hex: string,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0
  ): this {
    const raw = new THREE.CylinderGeometry(rt, rb, h, seg);
    return this.push(raw, hex, x, y, z, rx, ry, rz);
  }

  private push(
    raw: THREE.BufferGeometry,
    hex: string,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number
  ): this {
    const geo = raw.index ? raw.toNonIndexed() : raw;
    if (geo !== raw) raw.dispose();
    if (rx || ry || rz) {
      const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'XYZ'));
      geo.applyMatrix4(m);
    }
    if (x || y || z) {
      geo.translate(x, y, z);
    }
    if (!geo.attributes.normal) geo.computeVertexNormals();
    geo.deleteAttribute('uv');

    const count = geo.attributes.position.count;
    const col = new THREE.Color(hex);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.parts.push(geo);
    return this;
  }

  public build(scaleX = 1, scaleZ = 1): THREE.BufferGeometry {
    const merged = mergeGeometries(this.parts, false);
    for (const p of this.parts) p.dispose();
    this.parts = [];
    if (!merged) {
      const fallback = new THREE.BoxGeometry(0.1, 0.1, 0.1);
      fallback.userData.shared = true;
      return fallback;
    }
    if (scaleX !== 1 || scaleZ !== 1) {
      merged.scale(scaleX, 1, scaleZ);
    }
    merged.computeBoundingSphere();
    merged.computeBoundingBox();
    merged.userData.shared = true;
    return merged;
  }
}

interface MergedSoldierGeometries {
  head: THREE.BufferGeometry;
  chest: THREE.BufferGeometry;
  stomach: THREE.BufferGeometry;
  leftArmUpper: THREE.BufferGeometry;
  rightArmUpper: THREE.BufferGeometry;
  armForearm: THREE.BufferGeometry;
  legThigh: THREE.BufferGeometry;
  legShin: THREE.BufferGeometry;
}

const mergedGeoCache = new Map<string, MergedSoldierGeometries>();

function getOrBuildMergedGeometries(
  paletteId: SoldierPaletteId,
  variant: SoldierVariantId,
  skinColor: string
): MergedSoldierGeometries {
  const key = `${paletteId}:${variant}:${skinColor.toLowerCase()}`;
  const cached = mergedGeoCache.get(key);
  if (cached) return cached;

  const p = getSolidPalette(paletteId, variant, skinColor);
  const isFemale = variant === 'swat' || variant === 'shadow';

  // 1. ĐẦU (1 mesh duy nhất gồm mặt, mắt, khẩu trang, mũ/tóc/khăn, kính, tai nghe, cổ)
  const hb = new ColoredGeoBuilder();
  hb.box(0.50, 0.44, 0.46, p.skin, 0, 0, 0);
  // Mắt & lông mày (tách rõ > 5mm khỏi mặt để không Z-fighting)
  const browH = isFemale ? 0.026 : 0.036;
  hb.box(0.11, 0.08, 0.012, '#ffffff', -0.115, 0.008, 0.236)
    .box(0.11, 0.08, 0.012, '#ffffff', 0.115, 0.008, 0.236)
    .box(0.062, 0.062, 0.012, p.eye, -0.112, 0.006, 0.244)
    .box(0.062, 0.062, 0.012, p.eye, 0.112, 0.006, 0.244)
    .box(0.022, 0.022, 0.01, '#ffffff', -0.125, 0.018, 0.251)
    .box(0.022, 0.022, 0.01, '#ffffff', 0.10, 0.018, 0.251)
    .box(0.13, browH, 0.012, p.brow, -0.115, 0.062, 0.242, 0, 0, -0.14)
    .box(0.13, browH, 0.012, p.brow, 0.115, 0.062, 0.242, 0, 0, 0.14);

  if (variant === 'seal') {
    hb.box(0.52, 0.20, 0.48, p.gearDark, 0, -0.135, 0.015)
      .box(0.62, 0.26, 0.60, p.gearDark, 0, 0.22, -0.01)
      .box(0.58, 0.18, 0.12, p.gearDark, 0, -0.005, -0.24)
      .box(0.06, 0.17, 0.34, p.gearDark, -0.275, 0.0, -0.02)
      .box(0.06, 0.17, 0.34, p.gearDark, 0.275, 0.0, -0.02)
      .box(0.56, 0.055, 0.09, p.gearMid, 0, 0.115, 0.32)
      .box(0.66, 0.055, 0.64, p.accent, 0, 0.22, -0.01)
      .box(0.13, 0.11, 0.09, p.gearMid, 0, 0.31, 0.315)
      .box(0.48, 0.13, 0.10, p.gearMid, 0, 0.21, 0.325)
      .box(0.18, 0.08, 0.03, p.lens, -0.115, 0.21, 0.382)
      .box(0.18, 0.08, 0.03, p.lens, 0.115, 0.21, 0.382)
      .box(0.10, 0.19, 0.17, p.gearMid, -0.355, 0.0, 0.0)
      .box(0.10, 0.19, 0.17, p.gearMid, 0.355, 0.0, 0.0)
      .box(0.03, 0.03, 0.24, p.gearDark, 0.32, -0.11, 0.16, 0, -0.38, 0);
  } else if (variant === 'swat') {
    hb.box(0.52, 0.20, 0.48, p.gearDark, 0, -0.135, 0.015)
      .box(0.60, 0.26, 0.58, p.hair, 0, 0.22, -0.01)
      .box(0.56, 0.30, 0.12, p.hair, 0, -0.065, -0.24)
      .box(0.07, 0.29, 0.42, p.hair, -0.285, -0.06, -0.04)
      .box(0.07, 0.29, 0.42, p.hair, 0.285, -0.06, -0.04)
      .box(0.22, 0.11, 0.06, p.hair, -0.11, 0.105, 0.30, 0, 0, 0.28)
      .box(0.22, 0.11, 0.06, p.hair, 0.11, 0.105, 0.30, 0, 0, -0.28)
      .box(0.18, 0.12, 0.16, p.accent, 0, 0.24, -0.35)
      .box(0.24, 0.28, 0.22, p.hair, 0, 0.16, -0.47, 0.48, 0, 0)
      .box(0.22, 0.32, 0.20, p.hair, 0, -0.08, -0.58, 0.34, 0, 0)
      .box(0.16, 0.26, 0.15, p.hair, 0, -0.32, -0.64, 0.2, 0, 0)
      .box(0.635, 0.075, 0.615, p.gearDark, 0, 0.21, -0.01)
      .box(0.48, 0.13, 0.10, p.gearMid, 0, 0.21, 0.325)
      .box(0.18, 0.08, 0.03, p.lens, -0.115, 0.21, 0.382)
      .box(0.18, 0.08, 0.03, p.lens, 0.115, 0.21, 0.382);
  } else if (variant === 'nomad') {
    // Khăn trùm trơn 2 tông màu (không họa tiết caro)
    hb.box(0.62, 0.26, 0.60, p.scarfLight, 0, 0.22, -0.01)
      .box(0.07, 0.31, 0.42, p.scarfLight, -0.28, -0.07, -0.04)
      .box(0.07, 0.31, 0.42, p.scarfLight, 0.28, -0.07, -0.04)
      .box(0.58, 0.32, 0.12, p.scarfLight, 0, -0.075, -0.24)
      .box(0.53, 0.21, 0.49, p.scarfLight, 0, -0.135, 0.015)
      .box(0.66, 0.06, 0.64, p.accent, 0, 0.22, -0.01);
  } else {
    // shadow: trùm đầu tối màu trơn
    hb.box(0.62, 0.26, 0.60, p.gearDark, 0, 0.22, -0.01)
      .box(0.07, 0.32, 0.42, p.gearDark, -0.28, -0.075, -0.04)
      .box(0.07, 0.32, 0.42, p.gearDark, 0.28, -0.075, -0.04)
      .box(0.58, 0.33, 0.12, p.gearDark, 0, -0.08, -0.24)
      .box(0.52, 0.20, 0.48, p.gearMid, 0, -0.135, 0.015)
      .box(0.66, 0.055, 0.64, p.accent, 0, 0.22, -0.01);
  }
  hb.box(0.26, 0.16, 0.26, variant === 'nomad' ? p.scarfLight : p.gearDark, 0, -0.27, 0);

  // 2. NGỰC (1 mesh duy nhất: thân trên, giáp, dây vai, balo, ăng-ten, khăn cổ, vạch ngực)
  const cb = new ColoredGeoBuilder();
  cb.box(0.62, 0.56, 0.34, p.uniform, 0, 0.64, 0)
    .box(0.56, 0.54, 0.08, p.gearDark, 0, 0.56, 0.19)
    .box(0.56, 0.52, 0.08, p.gearDark, 0, 0.58, -0.19)
    .box(0.13, 0.10, 0.40, p.gearMid, -0.20, 0.90, 0)
    .box(0.13, 0.10, 0.40, p.gearMid, 0.20, 0.90, 0)
    .box(0.13, 0.17, 0.06, p.gearMid, -0.17, 0.38, 0.25)
    .box(0.13, 0.17, 0.06, p.gearMid, 0, 0.38, 0.25)
    .box(0.13, 0.17, 0.06, p.gearMid, 0.17, 0.38, 0.25);

  if (variant === 'seal' || variant === 'swat') {
    cb.box(0.32, 0.09, 0.02, p.accent, 0, 0.68, 0.24);
  }
  if (variant === 'seal') {
    cb.box(0.44, 0.50, 0.22, p.gearMid, 0, 0.54, -0.35)
      .cyl(0.012, 0.016, 0.46, 5, p.gearDark, -0.18, 0.96, -0.35, 0, 0, 0.2);
  } else if (variant === 'nomad') {
    cb.box(0.66, 0.14, 0.48, p.scarfLight, 0, 0.95, 0)
      .box(0.30, 0.20, 0.06, p.scarfLight, 0, 0.80, 0.25, 0, 0, Math.PI / 4);
  } else if (variant === 'shadow') {
    cb.box(0.62, 0.15, 0.46, p.gearDark, 0, 0.94, 0);
  }

  // 3. BỤNG (1 mesh duy nhất: thân dưới, thắt lưng, túi hông, vạt áo khoác Shadow)
  const sb = new ColoredGeoBuilder();
  sb.box(0.58, 0.36, 0.32, p.uniformDark, 0, 0.18, 0)
    .box(0.64, 0.11, 0.38, p.gearDark, 0, 0.06, 0)
    .box(0.11, 0.15, 0.16, p.gearMid, -0.34, 0.06, 0.02)
    .box(0.11, 0.15, 0.16, p.gearMid, 0.34, 0.06, 0.02);

  if (variant === 'shadow') {
    sb.box(0.28, 0.46, 0.08, p.uniformDark, -0.22, -0.18, 0.20, -0.12, 0, 0)
      .box(0.28, 0.46, 0.08, p.uniformDark, 0.22, -0.18, 0.20, -0.12, 0, 0)
      .box(0.64, 0.48, 0.09, p.uniformDark, 0, -0.19, -0.20, 0.14, 0, 0)
      .box(0.08, 0.46, 0.38, p.uniformDark, -0.34, -0.18, 0, 0, 0, -0.1)
      .box(0.08, 0.46, 0.38, p.uniformDark, 0.34, -0.18, 0, 0, 0, 0.1);
  }

  // 4. BẮP TAY TRÁI / PHẢI (mỗi bên 1 mesh: ống tay + đệm vai/nếp xắn + vạch vai)
  const buildArmUpper = (side: -1 | 1) => {
    const ab = new ColoredGeoBuilder();
    ab.box(0.22, 0.38, 0.22, p.uniform, 0, -0.19, 0);
    if (variant === 'nomad') {
      ab.box(0.245, 0.08, 0.245, p.uniformDark, 0, -0.32, 0);
    } else {
      ab.box(0.26, 0.16, 0.26, p.gearMid, 0, -0.055, 0);
    }
    ab.box(0.03, 0.10, 0.13, p.accent, side * 0.13, -0.22, 0);
    return ab.build(0.66, 0.66);
  };

  // 5. CẲNG TAY (1 mesh: ống tay/da + găng tay)
  const fb = new ColoredGeoBuilder();
  fb.box(0.20, 0.30, 0.20, variant === 'nomad' ? p.skin : p.uniformDark, 0, -0.15, 0)
    .box(0.225, 0.19, 0.225, p.gearDark, 0, -0.37, 0);

  // 6. ĐÙI & CẲNG CHÂN (mỗi khúc 1 mesh: quần / quần + bọc gối + giày)
  const tb = new ColoredGeoBuilder();
  tb.box(0.29, 0.48, 0.31, p.uniformDark, 0, -0.24, 0);

  const shb = new ColoredGeoBuilder();
  shb.box(0.27, 0.34, 0.29, p.uniformDark, 0, -0.17, 0)
    .box(0.32, 0.30, 0.38, p.gearDark, 0, -0.45, 0.03)
    .box(0.25, 0.18, 0.09, p.gearMid, 0, -0.03, 0.155);

  // Thu gọn ngang (X/Z) thân, tay, chân để cân đối với đầu nhỏ (giữ nguyên chiều cao Y và chiều dài xương IK)
  const result: MergedSoldierGeometries = {
    head: hb.build(),
    chest: cb.build(0.68, 0.72),
    stomach: sb.build(0.68, 0.72),
    leftArmUpper: buildArmUpper(-1),
    rightArmUpper: buildArmUpper(1),
    armForearm: fb.build(0.66, 0.66),
    legThigh: tb.build(0.66, 0.68),
    legShin: shb.build(0.66, 0.68)
  };

  mergedGeoCache.set(key, result);
  return result;
}

export interface SoldierMaterials {
  paletteId: SoldierPaletteId;
  variant: SoldierVariantId;
  skinColor: string;
  zones: Record<HitboxZone, THREE.MeshLambertMaterial>;
}

export function createSoldierMaterials(
  paletteId: SoldierPaletteId,
  skinColor = '#f1c27d',
  variant: SoldierVariantId = 'seal'
): SoldierMaterials {
  const makeZoneMat = () =>
    new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });

  return {
    paletteId,
    variant,
    skinColor,
    zones: {
      head: makeZoneMat(),
      chest: makeZoneMat(),
      stomach: makeZoneMat(),
      arm: makeZoneMat(),
      leg: makeZoneMat()
    }
  };
}

export function updateSoldierMaterialsSkin(_mats: SoldierMaterials, _skinColor: string): void {
  // Màu da được bake trực tiếp vào vertex color của geometry đã gộp
}

function makePartMesh(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  zone: HitboxZone,
  tagFn?: (mesh: THREE.Mesh, zone: HitboxZone) => void
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = false;
  m.receiveShadow = false;
  if (tagFn) tagFn(m, zone);
  return m;
}

export interface TacticalSoldierParts {
  headGroup: THREE.Group;
  torsoGroup: THREE.Group;
  leftArmGroup: THREE.Group;
  rightArmGroup: THREE.Group;
  leftLegGroup: THREE.Group;
  rightLegGroup: THREE.Group;
  /** Khớp khuỷu tay (rotation.x < 0 gập cẳng tay về phía trước +Z local). */
  leftElbowPivot: THREE.Group;
  rightElbowPivot: THREE.Group;
  /** Khớp đầu gối (rotation.x > 0 gập cẳng chân về phía sau -Z local). */
  leftKneePivot: THREE.Group;
  rightKneePivot: THREE.Group;
  /** Điểm gắn vũ khí ở lòng bàn tay (nằm trong elbowPivot). */
  leftHandMount: THREE.Group;
  rightHandMount: THREE.Group;
  /** Rỗng vì mọi chi tiết phụ đã gộp thẳng vào từng xương (chỉ 11 draw calls / nhân vật). */
  detailMeshes: THREE.Object3D[];
}

/**
 * Dựng bộ khung 4 mẫu lính đặc nhiệm Voxel (seal / swat / nomad / shadow) hướng mặt +Z.
 * Toàn bộ chi tiết cùng xương đã được gộp (mergeGeometries + vertexColors) -> chỉ 11 mesh/nhân vật, 0 texture.
 */
export function buildTacticalSoldierParts(
  mats: SoldierMaterials,
  tagFn?: (mesh: THREE.Mesh, zone: HitboxZone) => void
): TacticalSoldierParts {
  const geos = getOrBuildMergedGeometries(mats.paletteId, mats.variant, mats.skinColor);

  const headGroup = new THREE.Group();
  headGroup.add(makePartMesh(geos.head, mats.zones.head, 'head', tagFn));

  const torsoGroup = new THREE.Group();
  torsoGroup.add(
    makePartMesh(geos.chest, mats.zones.chest, 'chest', tagFn),
    makePartMesh(geos.stomach, mats.zones.stomach, 'stomach', tagFn)
  );

  const buildArm = (upperGeo: THREE.BufferGeometry) => {
    const g = new THREE.Group();
    g.add(makePartMesh(upperGeo, mats.zones.arm, 'arm', tagFn));

    const elbowPivot = new THREE.Group();
    elbowPivot.position.set(0, -0.37, 0);
    g.add(elbowPivot);
    elbowPivot.add(makePartMesh(geos.armForearm, mats.zones.arm, 'arm', tagFn));

    const handMount = new THREE.Group();
    handMount.position.set(0, -0.40, 0.02);
    elbowPivot.add(handMount);

    return { group: g, elbowPivot, handMount };
  };
  const leftArm = buildArm(geos.leftArmUpper);
  const rightArm = buildArm(geos.rightArmUpper);

  const buildLeg = () => {
    const g = new THREE.Group();
    g.add(makePartMesh(geos.legThigh, mats.zones.leg, 'leg', tagFn));

    const kneePivot = new THREE.Group();
    kneePivot.position.set(0, -0.46, 0);
    g.add(kneePivot);
    kneePivot.add(makePartMesh(geos.legShin, mats.zones.leg, 'leg', tagFn));

    return { group: g, kneePivot };
  };
  const leftLeg = buildLeg();
  const rightLeg = buildLeg();

  return {
    headGroup,
    torsoGroup,
    leftArmGroup: leftArm.group,
    rightArmGroup: rightArm.group,
    leftLegGroup: leftLeg.group,
    rightLegGroup: rightLeg.group,
    leftElbowPivot: leftArm.elbowPivot,
    rightElbowPivot: rightArm.elbowPivot,
    leftKneePivot: leftLeg.kneePivot,
    rightKneePivot: rightLeg.kneePivot,
    leftHandMount: leftArm.handMount,
    rightHandMount: rightArm.handMount,
    detailMeshes: []
  };
}

export const ARM_UPPER_LEN = 0.37;
export const ARM_FOREARM_LEN = 0.40;

export interface WeaponGripPoints {
  /** Điểm đặt tay phải (nắm báng/tay cầm súng) trong tọa độ local của weapon (nòng hướng -Z). */
  right: THREE.Vector3;
  /** Điểm đặt tay trái (bợ dưới băng đạn với súng ngắn, ốp lót tay với súng dài; null với dao). */
  left: THREE.Vector3 | null;
}

const WEAPON_GRIP_MAP: Record<WeaponId, WeaponGripPoints> = {
  knife: {
    right: new THREE.Vector3(0, 0, 0.06),
    left: null
  },
  // Súng ngắn: tay phải nắm trên tay cầm, tay trái bợ ngay dưới đáy băng đạn (teacup support)
  classic: {
    right: new THREE.Vector3(0, -0.075, 0.03),
    left: new THREE.Vector3(0, -0.185, 0.04)
  },
  glock: {
    right: new THREE.Vector3(0, -0.08, 0.035),
    left: new THREE.Vector3(0, -0.195, 0.045)
  },
  eagle: {
    right: new THREE.Vector3(0, -0.075, 0.08),
    left: new THREE.Vector3(0, -0.195, 0.095)
  },
  // Súng dài: tay phải nắm báng, tay trái đỡ ốp lót tay phía trước
  spectre: {
    right: new THREE.Vector3(0, -0.09, 0.05),
    left: new THREE.Vector3(0, -0.015, -0.22)
  },
  phantom: {
    right: new THREE.Vector3(0, -0.1, 0.08),
    left: new THREE.Vector3(0, -0.015, -0.24)
  },
  vandal: {
    right: new THREE.Vector3(0, -0.1, 0.07),
    left: new THREE.Vector3(0, -0.015, -0.24)
  },
  odin: {
    right: new THREE.Vector3(0, -0.11, 0.08),
    left: new THREE.Vector3(0, -0.02, -0.28)
  },
  scout: {
    right: new THREE.Vector3(0, -0.09, 0.08),
    left: new THREE.Vector3(0, -0.015, -0.26)
  },
  operator: {
    right: new THREE.Vector3(0, -0.1, 0.08),
    left: new THREE.Vector3(0, -0.015, -0.28)
  }
};

export function getWeaponGripPoints(weaponId: WeaponId): WeaponGripPoints {
  return WEAPON_GRIP_MAP[weaponId] ?? WEAPON_GRIP_MAP.phantom;
}

const _ikToTarget = new THREE.Vector3();
const _ikDir = new THREE.Vector3();
const _ikBendOut = new THREE.Vector3();
const _ikUpperDir = new THREE.Vector3();
const _ikX = new THREE.Vector3();
const _ikY = new THREE.Vector3();
const _ikZ = new THREE.Vector3();
const _ikMat = new THREE.Matrix4();

/**
 * Giải IK 2 xương giải tích (định lý cosin) để khóa chính xác bàn tay vào điểm cầm súng.
 * - shoulderPos, targetPos, poleDir nằm trong cùng hệ tọa độ cha của armPivot (vd: upperBody).
 * - elbowBendsNegZ: true cho CharacterModel (armGroup xoay Y=180°), false cho CombatBot/DummyTarget.
 */
export function solveTwoBoneArmIK(
  armPivot: THREE.Object3D,
  elbowPivot: THREE.Object3D,
  shoulderPos: THREE.Vector3,
  targetPos: THREE.Vector3,
  poleDir: THREE.Vector3,
  elbowBendsNegZ: boolean,
  upperLen = ARM_UPPER_LEN,
  forearmLen = ARM_FOREARM_LEN
): void {
  _ikToTarget.subVectors(targetPos, shoulderPos);
  const rawDist = _ikToTarget.length();
  if (rawDist < 1e-5) return;

  _ikDir.copy(_ikToTarget).divideScalar(rawDist);
  const minDist = Math.abs(upperLen - forearmLen) + 0.02;
  const maxDist = upperLen + forearmLen - 0.008;
  const dist = THREE.MathUtils.clamp(rawDist, minDist, maxDist);

  const cosShoulder = THREE.MathUtils.clamp(
    (upperLen * upperLen + dist * dist - forearmLen * forearmLen) / (2 * upperLen * dist),
    -1,
    1
  );
  const cosElbow = THREE.MathUtils.clamp(
    (upperLen * upperLen + forearmLen * forearmLen - dist * dist) / (2 * upperLen * forearmLen),
    -1,
    1
  );
  const shoulderAngle = Math.acos(cosShoulder);
  const bendAngle = Math.PI - Math.acos(cosElbow);

  _ikBendOut.copy(poleDir).addScaledVector(_ikDir, -poleDir.dot(_ikDir));
  if (_ikBendOut.lengthSq() < 1e-5) {
    _ikBendOut.set(0, -1, 0);
  } else {
    _ikBendOut.normalize();
  }

  _ikUpperDir
    .copy(_ikDir)
    .multiplyScalar(Math.cos(shoulderAngle))
    .addScaledVector(_ikBendOut, Math.sin(shoulderAngle))
    .normalize();

  _ikY.copy(_ikUpperDir).negate();
  _ikZ.copy(_ikBendOut);
  if (!elbowBendsNegZ) _ikZ.negate();
  _ikZ.addScaledVector(_ikY, -_ikZ.dot(_ikY)).normalize();
  _ikX.crossVectors(_ikY, _ikZ).normalize();

  _ikMat.makeBasis(_ikX, _ikY, _ikZ);
  armPivot.quaternion.setFromRotationMatrix(_ikMat);
  elbowPivot.rotation.set(-bendAngle, 0, 0);
}
