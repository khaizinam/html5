import type { MapDefinition, MapManifest, MapManifestEntry } from './MapSchema';

const MAPS_BASE_URL = './maps';

let cachedManifest: MapManifest | null = null;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function assertNumber(val: unknown, field: string): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    throw new Error(`File map không hợp lệ: trường "${field}" phải là số.`);
  }
  return val;
}

/**
 * Kiểm tra cấu trúc dữ liệu của file .map.json sau khi tải từ server hoặc nạp từ máy người dùng.
 */
export function validateMapDefinition(raw: unknown): MapDefinition {
  if (!isRecord(raw)) {
    throw new Error('File map không hợp lệ: nội dung phải là JSON object.');
  }

  if (typeof raw.id !== 'string' || !raw.id.trim()) {
    throw new Error('File map thiếu trường "id".');
  }
  if (typeof raw.name !== 'string' || !raw.name.trim()) {
    throw new Error('File map thiếu trường "name".');
  }
  if (
    raw.mode !== 'practice' &&
    raw.mode !== 'match' &&
    raw.mode !== 'gungame' &&
    raw.mode !== 'awp'
  ) {
    throw new Error(
      'File map có trường "mode" không hợp lệ (chỉ nhận "practice", "match", "gungame" hoặc "awp").'
    );
  }

  if (!isRecord(raw.bounds)) {
    throw new Error('File map thiếu trường "bounds".');
  }
  assertNumber(raw.bounds.minX, 'bounds.minX');
  assertNumber(raw.bounds.maxX, 'bounds.maxX');
  assertNumber(raw.bounds.minZ, 'bounds.minZ');
  assertNumber(raw.bounds.maxZ, 'bounds.maxZ');

  if (!isRecord(raw.floor)) {
    throw new Error('File map thiếu trường "floor".');
  }
  assertNumber(raw.floor.minX, 'floor.minX');
  assertNumber(raw.floor.maxX, 'floor.maxX');
  assertNumber(raw.floor.minZ, 'floor.minZ');
  assertNumber(raw.floor.maxZ, 'floor.maxZ');
  if (!Array.isArray(raw.floor.baseColors) || raw.floor.baseColors.length < 2) {
    throw new Error('File map thiếu "floor.baseColors" gồm 2 mã màu.');
  }

  if (!Array.isArray(raw.objects)) {
    throw new Error('File map thiếu danh sách vật thể "objects".');
  }
  for (let i = 0; i < raw.objects.length; i++) {
    const o = raw.objects[i];
    if (!isRecord(o) || typeof o.type !== 'string') {
      throw new Error(`Vật thể objects[${i}] không hợp lệ.`);
    }
    assertNumber(o.x, `objects[${i}].x`);
    assertNumber(o.z, `objects[${i}].z`);
    assertNumber(o.w, `objects[${i}].w`);
    assertNumber(o.h, `objects[${i}].h`);
    assertNumber(o.d, `objects[${i}].d`);
  }

  if (raw.mode === 'match') {
    if (!Array.isArray(raw.allySpawns) || raw.allySpawns.length === 0) {
      throw new Error('Map đấu đội (match) cần có danh sách "allySpawns".');
    }
    if (!Array.isArray(raw.enemySpawns) || raw.enemySpawns.length === 0) {
      throw new Error('Map đấu đội (match) cần có danh sách "enemySpawns".');
    }
    if (!isRecord(raw.laneWaypoints)) {
      throw new Error('Map đấu đội (match) cần có "laneWaypoints" cho 3 đường left/mid/right.');
    }
  }

  if (raw.mode === 'gungame' || raw.mode === 'awp') {
    const hasFfa = Array.isArray(raw.ffaSpawns) && raw.ffaSpawns.length >= 10;
    const hasTeamSpawns =
      Array.isArray(raw.allySpawns) &&
      raw.allySpawns.length > 0 &&
      Array.isArray(raw.enemySpawns) &&
      raw.enemySpawns.length > 0;
    if (!hasFfa && !hasTeamSpawns) {
      throw new Error('Map tăng cấp (gungame) cần có tối thiểu 10 điểm hồi sinh "ffaSpawns".');
    }
    if (!isRecord(raw.laneWaypoints)) {
      throw new Error('Map tăng cấp (gungame) cần có "laneWaypoints" để bot di chuyển.');
    }
  }

  const theme = isRecord(raw.theme)
    ? (raw.theme as unknown as MapDefinition['theme'])
    : {
        skyColor: '#dbeafe',
        fogColor: '#dbeafe',
        fogNear: 30,
        fogFar: 85
      };

  return {
    ...(raw as unknown as MapDefinition),
    version: 1,
    theme
  };
}

/**
 * Tải danh mục map (manifest.json) cực nhẹ (~1KB) mà KHÔNG tải dữ liệu vật thể của từng map.
 */
export async function fetchMapManifest(forceReload = false): Promise<MapManifest> {
  if (cachedManifest && !forceReload) {
    return cachedManifest;
  }

  const res = await fetch(`${MAPS_BASE_URL}/manifest.json`, { cache: 'no-cache' });
  if (!res.ok) {
    throw new Error(`Không thể tải danh mục map (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as unknown;
  if (!isRecord(data) || !Array.isArray(data.maps)) {
    throw new Error('File maps/manifest.json không đúng định dạng.');
  }

  cachedManifest = {
    version: 1,
    maps: data.maps as MapManifestEntry[]
  };
  return cachedManifest;
}

/**
 * Nạp duy nhất 1 file .map.json khi người chơi chọn vào trận (giống CS 1.6 nạp .bsp theo yêu cầu).
 * Không giữ dữ liệu các map khác trong RAM.
 */
export async function loadMapById(mapId: string): Promise<MapDefinition> {
  const manifest = await fetchMapManifest();
  const entry = manifest.maps.find((m) => m.id === mapId);
  const fileName = entry ? entry.file : `${mapId}.map.json`;
  return loadMapFromUrl(`${MAPS_BASE_URL}/${fileName}`);
}

export async function loadMapFromUrl(url: string): Promise<MapDefinition> {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) {
    throw new Error(`Không thể nạp file map "${url}" (HTTP ${res.status}).`);
  }
  const raw = (await res.json()) as unknown;
  return validateMapDefinition(raw);
}

/**
 * Nạp file .map.json trực tiếp từ máy tính của người chơi (tự làm map / mod map kiểu CS 1.6).
 */
export async function loadMapFromLocalFile(file: File): Promise<MapDefinition> {
  const text = await file.text();
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error(`File "${file.name}" không phải JSON hợp lệ.`);
  }
  return validateMapDefinition(raw);
}
