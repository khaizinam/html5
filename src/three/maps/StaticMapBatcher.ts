import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BoxCollider, MapDefinition } from './MapSchema';
import {
  WorldObjectCatalog,
  type SerializedMaterialSpec,
  type WorldRaycastBox
} from './WorldObjectCatalog';

const BAKED_SCHEMA_VERSION = 1;
const SESSION_KEY_PREFIX = 'polystrike:baked-map:';
const MAX_SESSION_JSON_BYTES = 2_400_000;

export interface BakedGeometryBatch {
  materialKey: string;
  materialSpec: SerializedMaterialSpec;
  position: Float32Array;
  normal: Float32Array;
  uv: Float32Array;
}

export interface BakedMapAsset {
  version: number;
  mapId: string;
  signature: string;
  sourceMeshCount: number;
  batchCount: number;
  batches: BakedGeometryBatch[];
  colliders: BoxCollider[];
  raycastWalls: WorldRaycastBox[];
}

interface SerializedGeometryBatch {
  k: string;
  s: SerializedMaterialSpec;
  p: number[];
  n: number[];
  u: number[];
}

interface SerializedBakedMapAsset {
  v: number;
  id: string;
  sig: string;
  src: number;
  b: SerializedGeometryBatch[];
  c: BoxCollider[];
  w: WorldRaycastBox[];
}

/** Cache trong RAM theo phiên làm việc (0ms khi chơi lại cùng map trong tab hiện tại). */
const memorySessionCache = new Map<string, BakedMapAsset>();

function fnv1aHash(str: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

function computeMapSignature(definition: MapDefinition): string {
  const payload = JSON.stringify({
    v: BAKED_SCHEMA_VERSION,
    id: definition.id,
    floor: definition.floor,
    objects: definition.objects
  });
  return `${BAKED_SCHEMA_VERSION}:${fnv1aHash(payload)}:${payload.length}`;
}

function roundArray(arr: Float32Array, decimals = 4): number[] {
  const scale = 10 ** decimals;
  const out = new Array<number>(arr.length);
  for (let i = 0; i < arr.length; i++) {
    out[i] = Math.round(arr[i] * scale) / scale;
  }
  return out;
}

function loadFromSessionStorage(mapId: string, expectedSig: string): BakedMapAsset | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(`${SESSION_KEY_PREFIX}${mapId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SerializedBakedMapAsset;
    if (!parsed || parsed.v !== BAKED_SCHEMA_VERSION || parsed.sig !== expectedSig) {
      return null;
    }
    const batches: BakedGeometryBatch[] = parsed.b.map((item) => ({
      materialKey: item.k,
      materialSpec: item.s,
      position: new Float32Array(item.p),
      normal: new Float32Array(item.n),
      uv: new Float32Array(item.u)
    }));
    return {
      version: parsed.v,
      mapId: parsed.id,
      signature: parsed.sig,
      sourceMeshCount: parsed.src,
      batchCount: batches.length,
      batches,
      colliders: parsed.c,
      raycastWalls: parsed.w
    };
  } catch {
    return null;
  }
}

function saveToSessionStorage(asset: BakedMapAsset): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    const serialized: SerializedBakedMapAsset = {
      v: asset.version,
      id: asset.mapId,
      sig: asset.signature,
      src: asset.sourceMeshCount,
      b: asset.batches.map((batch) => ({
        k: batch.materialKey,
        s: batch.materialSpec,
        p: roundArray(batch.position, 4),
        n: roundArray(batch.normal, 4),
        u: roundArray(batch.uv, 4)
      })),
      c: asset.colliders,
      w: asset.raycastWalls
    };
    const json = JSON.stringify(serialized);
    if (json.length > MAX_SESSION_JSON_BYTES) return;

    const targetKey = `${SESSION_KEY_PREFIX}${asset.mapId}`;
    try {
      sessionStorage.setItem(targetKey, json);
    } catch {
      // Nếu đầy bộ nhớ sessionStorage, dọn các map cũ khác rồi thử lưu lại 1 lần
      const keysToRemove: string[] = [];
      for (let i = 0; i < sessionStorage.length; i++) {
        const k = sessionStorage.key(i);
        if (k && k.startsWith(SESSION_KEY_PREFIX) && k !== targetKey) {
          keysToRemove.push(k);
        }
      }
      for (const k of keysToRemove) sessionStorage.removeItem(k);
      try {
        sessionStorage.setItem(targetKey, json);
      } catch {
        // Vẫn giữ được trong memorySessionCache
      }
    }
  } catch {
    // Bỏ qua nếu trình duyệt chặn storage (private mode / sandbox)
  }
}

/** Chuẩn hóa 1 BufferGeometry về non-indexed và chỉ giữ 3 attribute đồng nhất: position, normal, uv. */
function normalizeSubGeometry(
  source: THREE.BufferGeometry,
  start: number,
  count: number,
  worldMatrix: THREE.Matrix4
): THREE.BufferGeometry {
  const nonIndexed = source.index ? source.toNonIndexed() : source.clone();
  nonIndexed.applyMatrix4(worldMatrix);
  if (!nonIndexed.attributes.normal) {
    nonIndexed.computeVertexNormals();
  }
  const posAttr = nonIndexed.attributes.position as THREE.BufferAttribute;
  const normAttr = nonIndexed.attributes.normal as THREE.BufferAttribute;
  const uvAttr = nonIndexed.attributes.uv as THREE.BufferAttribute | undefined;

  const actualCount = Math.min(count, posAttr.count - start);
  const pos = new Float32Array(actualCount * 3);
  const norm = new Float32Array(actualCount * 3);
  const uv = new Float32Array(actualCount * 2);

  for (let i = 0; i < actualCount; i++) {
    const si = start + i;
    pos[i * 3] = posAttr.getX(si);
    pos[i * 3 + 1] = posAttr.getY(si);
    pos[i * 3 + 2] = posAttr.getZ(si);

    norm[i * 3] = normAttr.getX(si);
    norm[i * 3 + 1] = normAttr.getY(si);
    norm[i * 3 + 2] = normAttr.getZ(si);

    if (uvAttr) {
      uv[i * 2] = uvAttr.getX(si);
      uv[i * 2 + 1] = uvAttr.getY(si);
    }
  }

  nonIndexed.dispose();

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

function buildBakedMapAsset(definition: MapDefinition, signature: string): BakedMapAsset {
  const tempGroup = new THREE.Group();
  const catalog = new WorldObjectCatalog();
  const colliders: BoxCollider[] = [];
  const raycastWalls: WorldRaycastBox[] = [];

  for (const objDef of definition.objects) {
    catalog.spawnObject(objDef, tempGroup, colliders, raycastWalls);
  }
  tempGroup.updateMatrixWorld(true);

  const buckets = new Map<
    string,
    { spec: SerializedMaterialSpec; geos: THREE.BufferGeometry[] }
  >();
  let sourceMeshCount = 0;

  const pushToBucket = (mat: THREE.Material, geo: THREE.BufferGeometry) => {
    const key = mat.userData?.materialKey as string | undefined;
    const spec = mat.userData?.materialSpec as SerializedMaterialSpec | undefined;
    if (!key || !spec) {
      geo.dispose();
      return;
    }
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { spec, geos: [] };
      buckets.set(key, bucket);
    }
    bucket.geos.push(geo);
  };

  tempGroup.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || child instanceof THREE.InstancedMesh) return;
    sourceMeshCount += 1;
    const geo = child.geometry;
    const mat = child.material;

    if (Array.isArray(mat) && geo.groups && geo.groups.length > 0) {
      for (const grp of geo.groups) {
        const subMat = mat[grp.materialIndex ?? 0];
        if (!subMat) continue;
        const subGeo = normalizeSubGeometry(geo, grp.start, grp.count, child.matrixWorld);
        pushToBucket(subMat, subGeo);
      }
    } else if (!Array.isArray(mat)) {
      const totalVerts = geo.index ? geo.index.count : geo.attributes.position.count;
      const subGeo = normalizeSubGeometry(geo, 0, totalVerts, child.matrixWorld);
      pushToBucket(mat, subGeo);
    }
  });

  // Giải phóng toàn bộ mesh tạm sau khi đã trích xuất geometry
  tempGroup.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose();
    }
  });
  catalog.dispose();

  const batches: BakedGeometryBatch[] = [];
  for (const [materialKey, bucket] of buckets) {
    if (bucket.geos.length === 0) continue;
    const merged =
      bucket.geos.length === 1 ? bucket.geos[0] : mergeGeometries(bucket.geos, false);
    if (bucket.geos.length > 1) {
      for (const g of bucket.geos) g.dispose();
    }
    if (!merged) continue;

    batches.push({
      materialKey,
      materialSpec: bucket.spec,
      position: new Float32Array((merged.attributes.position as THREE.BufferAttribute).array),
      normal: new Float32Array((merged.attributes.normal as THREE.BufferAttribute).array),
      uv: new Float32Array((merged.attributes.uv as THREE.BufferAttribute).array)
    });
    merged.dispose();
  }

  return {
    version: BAKED_SCHEMA_VERSION,
    mapId: definition.id,
    signature,
    sourceMeshCount,
    batchCount: batches.length,
    batches,
    colliders,
    raycastWalls
  };
}

/**
 * Lấy bản map đã gộp (Static Batching) từ session (RAM -> sessionStorage),
 * hoặc tiến hành gộp toàn bộ vật thể tĩnh từ JSON rồi lưu lại vào session.
 */
export function getOrBuildBakedMap(definition: MapDefinition): BakedMapAsset {
  const signature = computeMapSignature(definition);

  const memHit = memorySessionCache.get(signature);
  if (memHit) return memHit;

  const sessionHit = loadFromSessionStorage(definition.id, signature);
  if (sessionHit) {
    memorySessionCache.set(signature, sessionHit);
    return sessionHit;
  }

  const built = buildBakedMapAsset(definition, signature);
  memorySessionCache.set(signature, built);
  saveToSessionStorage(built);
  return built;
}

/**
 * Biên dịch & lưu cache map gộp trước khi vào trận (nhường 1 frame để UI loading vẽ kịp).
 */
export function prepareBakedMap(definition: MapDefinition): Promise<BakedMapAsset> {
  const signature = computeMapSignature(definition);
  const memHit = memorySessionCache.get(signature);
  if (memHit) return Promise.resolve(memHit);

  return new Promise((resolve) => {
    const run = () => resolve(getOrBuildBakedMap(definition));
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(run);
    } else {
      setTimeout(run, 0);
    }
  });
}

/** Đóng băng ma trận biến đổi cho toàn bộ cây Object3D tĩnh để Three.js không tính lại mỗi frame. */
export function freezeStaticHierarchy(root: THREE.Object3D): void {
  root.traverse((obj) => {
    obj.matrixAutoUpdate = false;
    obj.updateMatrix();
  });
  root.updateMatrixWorld(true);
}

/** Dựng lại các Mesh đã gộp từ BakedMapAsset bằng material của catalog hiện tại. */
export function instantiateBakedMapGroup(
  baked: BakedMapAsset,
  catalog: WorldObjectCatalog
): THREE.Group {
  const staticGroup = new THREE.Group();
  staticGroup.name = `baked_static_${baked.mapId}`;

  for (const batch of baked.batches) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(batch.position.slice(), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(batch.normal.slice(), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(batch.uv.slice(), 2));
    geo.computeBoundingSphere();
    geo.computeBoundingBox();

    const mat = catalog.getMaterialFromSpec(batch.materialSpec);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    staticGroup.add(mesh);
  }

  staticGroup.matrixAutoUpdate = false;
  staticGroup.updateMatrix();
  return staticGroup;
}

export interface WorldRayHit {
  distance: number;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  wall: WorldRaycastBox | null; // null = mặt sàn y = 0
  travelMeters: number;
}

/**
 * Kiểm tra tia cắt 1 khối hộp AABB/OBB xoay quanh trục Y bằng thuật toán slab (nhanh gấp hàng chục lần raycast mesh).
 */
function intersectRayBox(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  near: number,
  far: number,
  box: WorldRaycastBox
): WorldRayHit | null {
  let lox: number;
  let loz: number;
  let ldx: number;
  let ldz: number;
  let cosR = 1;
  let sinR = 0;
  const isRotated = Math.abs(box.rotY) > 1e-4;

  if (isRotated) {
    cosR = Math.cos(box.rotY);
    sinR = Math.sin(box.rotY);
    const rx = ox - box.cx;
    const rz = oz - box.cz;
    // Nghịch đảo phép quay Y (rotY) của Three.js: (x' = x*cos - z*sin, z' = x*sin + z*cos)
    lox = rx * cosR - rz * sinR;
    loz = rx * sinR + rz * cosR;
    ldx = dx * cosR - dz * sinR;
    ldz = dx * sinR + dz * cosR;
  } else {
    lox = ox - box.cx;
    loz = oz - box.cz;
    ldx = dx;
    ldz = dz;
  }

  let tmin = -Infinity;
  let tmax = Infinity;
  let hitAxis = -1; // 0 = X, 1 = Y, 2 = Z
  let hitSign = 0;

  const testSlab = (
    o: number,
    d: number,
    minB: number,
    maxB: number,
    axis: number
  ): boolean => {
    if (Math.abs(d) < 1e-7) {
      return o >= minB && o <= maxB;
    }
    const invD = 1 / d;
    let t1 = (minB - o) * invD;
    let t2 = (maxB - o) * invD;
    let s1 = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      s1 = 1;
    }
    if (t1 > tmin) {
      tmin = t1;
      hitAxis = axis;
      hitSign = s1;
    }
    if (t2 < tmax) {
      tmax = t2;
    }
    return tmin <= tmax;
  };

  if (
    !testSlab(lox, ldx, -box.hw, box.hw, 0) ||
    !testSlab(oy, dy, box.minY, box.maxY, 1) ||
    !testSlab(loz, ldz, -box.hd, box.hd, 2)
  ) {
    return null;
  }

  if (tmax < near || tmin > far) return null;
  const hitT = tmin >= near ? tmin : tmax;
  if (hitT < near || hitT > far) return null;

  const entry = Math.max(0, tmin);
  const exit = Math.max(entry, tmax);

  let nx = 0;
  let ny = 0;
  let nz = 0;
  if (hitAxis === 0) nx = hitSign;
  else if (hitAxis === 1) ny = hitSign;
  else nz = hitSign;

  if (isRotated && (nx !== 0 || nz !== 0)) {
    const wnx = nx * cosR + nz * sinR;
    const wnz = -nx * sinR + nz * cosR;
    nx = wnx;
    nz = wnz;
  }

  return {
    distance: hitT,
    point: new THREE.Vector3(ox + dx * hitT, oy + dy * hitT, oz + dz * hitT),
    normal: new THREE.Vector3(nx, ny, nz),
    wall: box,
    travelMeters: exit - entry
  };
}

/**
 * Raycast toàn bộ tường tĩnh + (tùy chọn) mặt sàn y = 0, trả về danh sách sắp xếp theo khoảng cách tăng dần.
 */
export function raycastWorldBoxes(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  near: number,
  far: number,
  walls: WorldRaycastBox[],
  includeFloor = true
): WorldRayHit[] {
  const hits: WorldRayHit[] = [];
  const ox = origin.x;
  const oy = origin.y;
  const oz = origin.z;
  const dx = dir.x;
  const dy = dir.y;
  const dz = dir.z;

  for (let i = 0; i < walls.length; i++) {
    const hit = intersectRayBox(ox, oy, oz, dx, dy, dz, near, far, walls[i]);
    if (hit) hits.push(hit);
  }

  if (includeFloor && dy < -1e-6) {
    const tFloor = -oy / dy;
    if (tFloor >= near && tFloor <= far) {
      hits.push({
        distance: tFloor,
        point: new THREE.Vector3(ox + dx * tFloor, 0, oz + dz * tFloor),
        normal: new THREE.Vector3(0, 1, 0),
        wall: null,
        travelMeters: 999
      });
    }
  }

  if (hits.length > 1) {
    hits.sort((a, b) => a.distance - b.distance);
  }
  return hits;
}

/** Tìm nhanh điểm va chạm tường/sàn gần nhất (dùng cho hover outline & TPS aim & giới hạn raycaster.far). */
export function raycastClosestWorldBox(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  near: number,
  far: number,
  walls: WorldRaycastBox[],
  includeFloor = true
): WorldRayHit | null {
  let closest: WorldRayHit | null = null;
  let bestT = far;
  const ox = origin.x;
  const oy = origin.y;
  const oz = origin.z;
  const dx = dir.x;
  const dy = dir.y;
  const dz = dir.z;

  for (let i = 0; i < walls.length; i++) {
    const hit = intersectRayBox(ox, oy, oz, dx, dy, dz, near, bestT, walls[i]);
    if (hit && hit.distance < bestT) {
      bestT = hit.distance;
      closest = hit;
    }
  }

  if (includeFloor && dy < -1e-6) {
    const tFloor = -oy / dy;
    if (tFloor >= near && tFloor < bestT) {
      closest = {
        distance: tFloor,
        point: new THREE.Vector3(ox + dx * tFloor, 0, oz + dz * tFloor),
        normal: new THREE.Vector3(0, 1, 0),
        wall: null,
        travelMeters: 999
      };
    }
  }

  return closest;
}
