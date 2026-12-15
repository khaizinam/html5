import * as THREE from 'three';
import { disposeGroupResources } from '../character/materials';
import type { BotPatrolConfig } from '../targets/DummyTarget';
import type {
  BoxCollider,
  LaneId,
  MapBounds,
  MapDefinition,
  SpawnPoint
} from './MapSchema';
import { NavGrid } from './NavGrid';
import { WorldObjectCatalog } from './WorldObjectCatalog';

export interface BuiltMapRuntime {
  definition: MapDefinition;
  group: THREE.Group;
  buyBarrierGroup: THREE.Group;
  colliders: BoxCollider[];
  barrierColliders: BoxCollider[];
  navGrid: NavGrid | null;
  playerSpawn: SpawnPoint;
  allySpawns: SpawnPoint[];
  enemySpawns: SpawnPoint[];
  ffaSpawns: SpawnPoint[];
  laneWaypoints: Record<LaneId, { ally: THREE.Vector3[]; enemy: THREE.Vector3[] }> | null;
  practiceDummies: BotPatrolConfig[];
  bounds: MapBounds;
  dispose: () => void;
}

/**
 * Dựng toàn bộ khung cảnh 3D, sàn InstancedMesh, vật thể (prefab), hàng rào mua đồ,
 * BoxCollider và NavGrid từ một đối tượng MapDefinition đã nạp ngoài.
 * Hỗ trợ giải phóng toàn bộ bộ nhớ GPU (dispose) ngay khi thoát hoặc đổi map.
 */
export function buildMapFromDefinition(definition: MapDefinition): BuiltMapRuntime {
  const group = new THREE.Group();
  const buyBarrierGroup = new THREE.Group();
  const catalog = new WorldObjectCatalog();
  const colliders: BoxCollider[] = [];
  const barrierColliders: BoxCollider[] = [];

  const floor = definition.floor;
  const floorWidth = Math.max(1, Math.round(floor.maxX - floor.minX));
  const floorDepth = Math.max(1, Math.round(floor.maxZ - floor.minZ));
  const centerX = (floor.minX + floor.maxX) / 2;
  const centerZ = (floor.minZ + floor.maxZ) / 2;

  // 1. Nền móng dưới sàn
  const foundation = new THREE.Mesh(
    new THREE.BoxGeometry(floorWidth + 2, 1.2, floorDepth + 2),
    new THREE.MeshLambertMaterial({
      color: new THREE.Color(floor.foundationColor ?? '#1e293b')
    })
  );
  foundation.position.set(centerX, -0.62, centerZ);
  group.add(foundation);

  // 2. Mặt sàn InstancedMesh (gộp toàn bộ ô sàn vào duy nhất 1 draw call; hỗ trợ tileSize=2 cho map siêu lớn)
  const tileSize = Math.max(1, Math.round(floor.tileSize ?? 1));
  const cols = Math.max(1, Math.ceil(floorWidth / tileSize));
  const rows = Math.max(1, Math.ceil(floorDepth / tileSize));
  const tileCount = cols * rows;
  const tileGeo = new THREE.BoxGeometry(tileSize, 0.16, tileSize);
  const tileMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const tiles = new THREE.InstancedMesh(tileGeo, tileMat, tileCount);
  tiles.receiveShadow = true;

  const baseColorA = new THREE.Color(floor.baseColors[0]);
  const baseColorB = new THREE.Color(floor.baseColors[1]);

  const parsedZones = (floor.zones ?? []).map((zone) => {
    if (zone.kind === 'rect') {
      return {
        kind: 'rect' as const,
        minX: zone.minX,
        maxX: zone.maxX,
        minZ: zone.minZ,
        maxZ: zone.maxZ,
        colorA: new THREE.Color(zone.colors[0]),
        colorB: new THREE.Color(zone.colors[1])
      };
    }
    if (zone.kind === 'lineZ') {
      return {
        kind: 'lineZ' as const,
        zSet: new Set(zone.zValues),
        color: new THREE.Color(zone.color)
      };
    }
    return {
      kind: 'lineX' as const,
      xSet: new Set(zone.xValues),
      color: new THREE.Color(zone.color)
    };
  });

  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  let idx = 0;

  for (let ix = 0; ix < cols; ix++) {
    for (let iz = 0; iz < rows; iz++) {
      const gx = floor.minX + ix * tileSize;
      const gz = floor.minZ + iz * tileSize;
      const cx = gx + tileSize * 0.5;
      const cz = gz + tileSize * 0.5;
      const isEven = (((ix + iz) % 2) + 2) % 2 === 0;

      matrix.makeTranslation(cx, -0.08, cz);
      tiles.setMatrixAt(idx, matrix);

      color.copy(isEven ? baseColorA : baseColorB);

      // Áp dụng các vùng màu theo thứ tự ưu tiên từ trên xuống dưới (như layer)
      for (let zi = 0; zi < parsedZones.length; zi++) {
        const z = parsedZones[zi];
        if (z.kind === 'rect') {
          if (cx >= z.minX && cx <= z.maxX && cz >= z.minZ && cz <= z.maxZ) {
            color.copy(isEven ? z.colorA : z.colorB);
            break;
          }
        } else if (z.kind === 'lineZ') {
          if (z.zSet.has(gz)) {
            color.copy(z.color);
            break;
          }
        } else if (z.kind === 'lineX') {
          if (z.xSet.has(gx)) {
            color.copy(z.color);
            break;
          }
        }
      }

      tiles.setColorAt(idx, color);
      idx++;
    }
  }
  tiles.instanceMatrix.needsUpdate = true;
  if (tiles.instanceColor) tiles.instanceColor.needsUpdate = true;
  group.add(tiles);

  // 3. Khởi tạo các vật thể từ thư viện lõi (WorldObjectCatalog)
  for (const objDef of definition.objects) {
    catalog.spawnObject(objDef, group, colliders);
  }

  // 4. Hàng rào BUY_PHASE (nếu có) — tách riêng khỏi worldGroup để không chắn raycast khi tắt
  if (definition.buyBarriers && definition.buyBarriers.length > 0) {
    const allyBarrierMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide
    });
    const enemyBarrierMat = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide
    });
    const allyBeamMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.72
    });
    const enemyBeamMat = new THREE.MeshBasicMaterial({
      color: 0xfda4af,
      transparent: true,
      opacity: 0.72
    });

    for (const b of definition.buyBarriers) {
      const h = b.height ?? 3.8;
      const rotY = b.rotY ?? 0;
      const isAlly = b.team === 'ally';
      const plane = new THREE.Mesh(
        new THREE.PlaneGeometry(b.width, h),
        isAlly ? allyBarrierMat : enemyBarrierMat
      );
      plane.position.set(b.x, h / 2, b.z);
      plane.rotation.y = rotY;

      const topBeam = new THREE.Mesh(
        new THREE.BoxGeometry(b.width, 0.14, 0.16),
        isAlly ? allyBeamMat : enemyBeamMat
      );
      topBeam.position.set(b.x, h - 0.05, b.z);
      topBeam.rotation.y = rotY;

      buyBarrierGroup.add(plane, topBeam);
      barrierColliders.push({
        minX: b.colliderMinX ?? floor.minX,
        maxX: b.colliderMaxX ?? floor.maxX,
        minZ: b.colliderMinZ,
        maxZ: b.colliderMaxZ,
        maxY: h + 0.7
      });
    }
  }

  // 5. Chuyển đổi laneWaypoints thành Vector3
  let laneWaypoints: Record<LaneId, { ally: THREE.Vector3[]; enemy: THREE.Vector3[] }> | null =
    null;
  if (definition.laneWaypoints) {
    const toVecs = (pts: Array<[number, number] | { x: number; z: number }>) =>
      pts.map((pt) =>
        Array.isArray(pt) ? new THREE.Vector3(pt[0], 0, pt[1]) : new THREE.Vector3(pt.x, 0, pt.z)
      );
    laneWaypoints = {
      left: {
        ally: toVecs(definition.laneWaypoints.left.ally),
        enemy: toVecs(definition.laneWaypoints.left.enemy)
      },
      mid: {
        ally: toVecs(definition.laneWaypoints.mid.ally),
        enemy: toVecs(definition.laneWaypoints.mid.enemy)
      },
      right: {
        ally: toVecs(definition.laneWaypoints.right.ally),
        enemy: toVecs(definition.laneWaypoints.right.enemy)
      }
    };
  }

  // 6. Khởi tạo NavGrid cho các chế độ chiến đấu (Sinh Tử, Tăng Tiến, Đấu AWP)
  const navGrid =
    definition.mode === 'match' || definition.mode === 'gungame' || definition.mode === 'awp'
      ? new NavGrid(
          colliders,
          definition.bounds,
          definition.navGridConfig?.cellSize ?? 1.0,
          definition.navGridConfig?.agentRadius ?? 0.68
        )
      : null;

  const allySpawns = definition.allySpawns ?? [];
  const enemySpawns = definition.enemySpawns ?? [];
  const ffaSpawns =
    definition.ffaSpawns && definition.ffaSpawns.length > 0
      ? definition.ffaSpawns
      : [...allySpawns, ...enemySpawns];
  const playerSpawn: SpawnPoint =
    definition.playerSpawn ??
    ffaSpawns[0] ??
    allySpawns[0] ?? {
      x: 0,
      z: 0,
      rotY: 0
    };

  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    disposeGroupResources(group);
    disposeGroupResources(buyBarrierGroup);
    group.clear();
    buyBarrierGroup.clear();
    catalog.dispose();
  };

  return {
    definition,
    group,
    buyBarrierGroup,
    colliders,
    barrierColliders,
    navGrid,
    playerSpawn,
    allySpawns,
    enemySpawns,
    ffaSpawns,
    laneWaypoints,
    practiceDummies: definition.practiceDummies ?? [],
    bounds: { ...definition.bounds },
    dispose
  };
}
