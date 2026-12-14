import * as THREE from 'three';
import { NavGrid } from './NavGrid';

export type LaneId = 'left' | 'mid' | 'right';

export interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number;
}

export interface SpawnPoint {
  x: number;
  z: number;
  rotY: number;
}

export interface FrozenMapBuild {
  group: THREE.Group;
  buyBarrierGroup: THREE.Group;
  colliders: BoxCollider[];
  barrierColliders: BoxCollider[];
  navGrid: NavGrid;
  allySpawns: SpawnPoint[];
  enemySpawns: SpawnPoint[];
  laneWaypoints: Record<LaneId, { ally: THREE.Vector3[]; enemy: THREE.Vector3[] }>;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

/**
 * Map Frozen mở rộng (68m x 84m, X: -34..+34, Z: -42..+42):
 * - Đường giữa (Mid: |X| <= 5.5) thông suốt 84m không có chướng ngại vật để đọ súng ngắm (OP) / súng dài
 * - Đường ngang trung tâm (|Z| <= 5.5) thông suốt 68m giao với Mid thành hình chữ thập (+)
 * - 2 đường cánh Trái (X < -16) & Phải (X > +16) có tường tuyết, hầm núp & thùng gỗ che chắn
 */
export function buildFrozenMap(): FrozenMapBuild {
  const group = new THREE.Group();
  const buyBarrierGroup = new THREE.Group();
  const colliders: BoxCollider[] = [];

  const minX = -34;
  const maxX = 34;
  const minZ = -42;
  const maxZ = 42;
  const width = maxX - minX; // 68
  const depth = maxZ - minZ; // 84

  // Nền móng dưới đáy
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(width + 2, 1.2, depth + 2),
    new THREE.MeshLambertMaterial({ color: 0x1e293b })
  );
  base.position.set(0, -0.62, 0);
  group.add(base);

  // Sàn tuyết & hành lang chữ thập dùng InstancedMesh (1 draw call)
  const tileCount = width * depth;
  const tileGeo = new THREE.BoxGeometry(1, 0.16, 1);
  const tileMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const tiles = new THREE.InstancedMesh(tileGeo, tileMat, tileCount);
  tiles.receiveShadow = true;

  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  let idx = 0;

  for (let gx = minX; gx < maxX; gx++) {
    for (let gz = minZ; gz < maxZ; gz++) {
      const cx = gx + 0.5;
      const cz = gz + 0.5;
      matrix.makeTranslation(cx, -0.08, cz);
      tiles.setMatrixAt(idx, matrix);

      const inCrossVertical = Math.abs(cx) <= 5.5;
      const inCrossHorizontal = Math.abs(cz) <= 5.5;

      if (inCrossVertical || inCrossHorizontal) {
        // Hành lang chữ thập giao tranh tầm xa (mặt băng sáng)
        color.setHex((gx + gz) % 2 === 0 ? 0xbae6fd : 0x7dd3fc);
      } else if (cz >= 32) {
        // Khu xuất phát Phe Ta (ánh xanh nhẹ)
        color.setHex((gx + gz) % 2 === 0 ? 0xdbeafe : 0xe2e8f0);
      } else if (cz <= -32) {
        // Khu xuất phát Phe Địch (ánh đỏ nhẹ)
        color.setHex((gx + gz) % 2 === 0 ? 0xfee2e2 : 0xe2e8f0);
      } else {
        // 2 đường cánh tuyết phủ
        color.setHex((gx + gz) % 2 === 0 ? 0xf8fafc : 0xe2e8f0);
      }
      tiles.setColorAt(idx, color);
      idx++;
    }
  }
  tiles.instanceMatrix.needsUpdate = true;
  if (tiles.instanceColor) tiles.instanceColor.needsUpdate = true;
  group.add(tiles);

  const snowStoneMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.78 });
  const snowCapMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.88 });
  const iceWallMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35, metalness: 0.1 });
  const crateMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.76 });
  const bunkerMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.75 });

  function addBlock(
    x: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    addSnowTop = false
  ) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, h / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    group.add(mesh);

    if (addSnowTop) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.14, d + 0.08), snowCapMat);
      cap.position.set(x, h + 0.07, z);
      group.add(cap);
    }

    colliders.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minZ: z - d / 2,
      maxZ: z + d / 2,
      maxY: h
    });
  }

  // Tường bao quanh map 68m x 84m
  addBlock(0, minZ - 0.5, width + 2, 5.5, 1.0, snowStoneMat, true);
  addBlock(0, maxZ + 0.5, width + 2, 5.5, 1.0, snowStoneMat, true);
  addBlock(minX - 0.5, 0, 1.0, 5.5, depth, snowStoneMat, true);
  addBlock(maxX + 0.5, 0, 1.0, 5.5, depth, snowStoneMat, true);

  // 4 Khối tường phân cách giữa Mid và 2 Cánh tại 4 góc phần tư (GIỮ TRỐNG HOÀN TOÀN CHỮ THẬP |X|<=5.5 & |Z|<=5.5)
  const quadrantWallPositions: [number, number][] = [
    [-11.5, 18.5],
    [11.5, 18.5],
    [-11.5, -18.5],
    [11.5, -18.5]
  ];
  for (const [qx, qz] of quadrantWallPositions) {
    // Tường dọc ngăn cách đường giữa với đường cánh (mở lối sang ngang tại khu vực chữ thập & gần spawn)
    addBlock(qx, qz, 2.4, 3.8, 19.0, snowStoneMat, true);
  }

  // Che chắn ngang trước cửa spawn 2 bên cánh (vẫn để trống tầm nhìn đường giữa X: -5.5..+5.5)
  addBlock(-18.5, 29.5, 9.0, 2.8, 1.4, bunkerMat, true);
  addBlock(18.5, 29.5, 9.0, 2.8, 1.4, bunkerMat, true);
  addBlock(-18.5, -29.5, 9.0, 2.8, 1.4, bunkerMat, true);
  addBlock(18.5, -29.5, 9.0, 2.8, 1.4, bunkerMat, true);

  // Địa hình che chắn & núp phong phú trên ĐƯỜNG CÁNH TRÁI (X: -32 .. -14)
  addBlock(-23.0, 20.0, 4.4, 2.6, 1.6, bunkerMat, true);
  addBlock(-28.0, 13.5, 3.6, 1.7, 3.0, crateMat, true);
  addBlock(-18.0, 11.5, 3.4, 2.5, 1.6, iceWallMat, true);
  addBlock(-24.5, 8.2, 2.6, 1.5, 2.6, crateMat, false);

  addBlock(-23.0, -20.0, 4.4, 2.6, 1.6, bunkerMat, true);
  addBlock(-28.0, -13.5, 3.6, 1.7, 3.0, crateMat, true);
  addBlock(-18.0, -11.5, 3.4, 2.5, 1.6, iceWallMat, true);
  addBlock(-24.5, -8.2, 2.6, 1.5, 2.6, crateMat, false);

  // Địa hình che chắn & núp phong phú trên ĐƯỜNG CÁNH PHẢI (X: +14 .. +32)
  addBlock(23.0, 20.0, 4.4, 2.6, 1.6, bunkerMat, true);
  addBlock(28.0, 13.5, 3.6, 1.7, 3.0, crateMat, true);
  addBlock(18.0, 11.5, 3.4, 2.5, 1.6, iceWallMat, true);
  addBlock(24.5, 8.2, 2.6, 1.5, 2.6, crateMat, false);

  addBlock(23.0, -20.0, 4.4, 2.6, 1.6, bunkerMat, true);
  addBlock(28.0, -13.5, 3.6, 1.7, 3.0, crateMat, true);
  addBlock(18.0, -11.5, 3.4, 2.5, 1.6, iceWallMat, true);
  addBlock(24.5, -8.2, 2.6, 1.5, 2.6, crateMat, false);

  // Thùng gỗ & cột núp mép rìa ngoài của 4 góc (không chắn đường chữ thập)
  const cornerCovers: [number, number][] = [
    [-8.0, 8.0],
    [8.0, 8.0],
    [-8.0, -8.0],
    [8.0, -8.0],
    [-30.0, 25.0],
    [30.0, 25.0],
    [-30.0, -25.0],
    [30.0, -25.0]
  ];
  for (const [cx, cz] of cornerCovers) {
    addBlock(cx, cz, 2.0, 1.6, 2.0, crateMat, true);
  }

  // Hàng rào năng lượng 18 giây đầu Round (chặn cả 3 cổng cho tới khi hết BUY_PHASE)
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
  const allyBarrierBeamMat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.72
  });
  const enemyBarrierBeamMat = new THREE.MeshBasicMaterial({
    color: 0xfda4af,
    transparent: true,
    opacity: 0.72
  });

  const allyBarrier = new THREE.Mesh(new THREE.PlaneGeometry(width, 3.8), allyBarrierMat);
  allyBarrier.position.set(0, 1.9, 31.5);
  const allyTopBeam = new THREE.Mesh(new THREE.BoxGeometry(width, 0.14, 0.16), allyBarrierBeamMat);
  allyTopBeam.position.set(0, 3.75, 31.5);

  const enemyBarrier = new THREE.Mesh(new THREE.PlaneGeometry(width, 3.8), enemyBarrierMat);
  enemyBarrier.position.set(0, 1.9, -31.5);
  const enemyTopBeam = new THREE.Mesh(new THREE.BoxGeometry(width, 0.14, 0.16), enemyBarrierBeamMat);
  enemyTopBeam.position.set(0, 3.75, -31.5);

  buyBarrierGroup.add(allyBarrier, allyTopBeam, enemyBarrier, enemyTopBeam);
  // Lưu ý: KHÔNG add buyBarrierGroup vào group (worldGroup) để tia đạn & raycast không bị chắn bởi hàng rào tàng hình khi hết BUY_PHASE.

  const barrierColliders: BoxCollider[] = [
    { minX: minX, maxX: maxX, minZ: 31.0, maxZ: 32.0, maxY: 4.5 },
    { minX: minX, maxX: maxX, minZ: -32.0, maxZ: -31.0, maxY: 4.5 }
  ];

  // Điểm xuất phát Phe Ta (Z = +36..+39)
  const allySpawns: SpawnPoint[] = [
    { x: 0, z: 37.5, rotY: 0 },
    { x: -24.0, z: 36.5, rotY: 0 },
    { x: -18.0, z: 37.0, rotY: 0 },
    { x: -10.0, z: 36.5, rotY: 0 },
    { x: -3.5, z: 37.5, rotY: 0 },
    { x: 3.5, z: 37.5, rotY: 0 },
    { x: 10.0, z: 36.5, rotY: 0 },
    { x: 18.0, z: 37.0, rotY: 0 },
    { x: 24.0, z: 36.5, rotY: 0 },
    { x: -29.0, z: 35.5, rotY: 0 }
  ];

  // Điểm xuất phát Phe Địch (Z = -36..-39)
  const enemySpawns: SpawnPoint[] = [
    { x: 0, z: -37.5, rotY: Math.PI },
    { x: -24.0, z: -36.5, rotY: Math.PI },
    { x: -18.0, z: -37.0, rotY: Math.PI },
    { x: -10.0, z: -36.5, rotY: Math.PI },
    { x: -3.5, z: -37.5, rotY: Math.PI },
    { x: 3.5, z: -37.5, rotY: Math.PI },
    { x: 10.0, z: -36.5, rotY: Math.PI },
    { x: 18.0, z: -37.0, rotY: Math.PI },
    { x: 24.0, z: -36.5, rotY: Math.PI },
    { x: 29.0, z: -35.5, rotY: Math.PI }
  ];

  // Waypoint theo 3 đường rõ ràng (Trái / Giữa / Phải), đặt ở hành lang thoáng không xuyên tường
  const laneWaypoints: Record<LaneId, { ally: THREE.Vector3[]; enemy: THREE.Vector3[] }> = {
    left: {
      ally: [
        new THREE.Vector3(-26.5, 0, 27.0),
        new THREE.Vector3(-27.5, 0, 19.5),
        new THREE.Vector3(-23.0, 0, 13.5),
        new THREE.Vector3(-20.0, 0, 0),
        new THREE.Vector3(-23.0, 0, -13.5),
        new THREE.Vector3(-27.5, 0, -19.5),
        new THREE.Vector3(-26.5, 0, -27.0)
      ],
      enemy: [
        new THREE.Vector3(-26.5, 0, -27.0),
        new THREE.Vector3(-27.5, 0, -19.5),
        new THREE.Vector3(-23.0, 0, -13.5),
        new THREE.Vector3(-20.0, 0, 0),
        new THREE.Vector3(-23.0, 0, 13.5),
        new THREE.Vector3(-27.5, 0, 19.5),
        new THREE.Vector3(-26.5, 0, 27.0)
      ]
    },
    mid: {
      ally: [
        new THREE.Vector3(0, 0, 27.0),
        new THREE.Vector3(0, 0, 14.0),
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0, -14.0),
        new THREE.Vector3(0, 0, -27.0)
      ],
      enemy: [
        new THREE.Vector3(0, 0, -27.0),
        new THREE.Vector3(0, 0, -14.0),
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0, 14.0),
        new THREE.Vector3(0, 0, 27.0)
      ]
    },
    right: {
      ally: [
        new THREE.Vector3(26.5, 0, 27.0),
        new THREE.Vector3(27.5, 0, 19.5),
        new THREE.Vector3(23.0, 0, 13.5),
        new THREE.Vector3(20.0, 0, 0),
        new THREE.Vector3(23.0, 0, -13.5),
        new THREE.Vector3(27.5, 0, -19.5),
        new THREE.Vector3(26.5, 0, -27.0)
      ],
      enemy: [
        new THREE.Vector3(26.5, 0, -27.0),
        new THREE.Vector3(27.5, 0, -19.5),
        new THREE.Vector3(23.0, 0, -13.5),
        new THREE.Vector3(20.0, 0, 0),
        new THREE.Vector3(23.0, 0, 13.5),
        new THREE.Vector3(27.5, 0, 19.5),
        new THREE.Vector3(26.5, 0, 27.0)
      ]
    }
  };

  const bounds = { minX: minX + 0.8, maxX: maxX - 0.8, minZ: minZ + 0.8, maxZ: maxZ - 0.8 };
  const navGrid = new NavGrid(colliders, bounds, 1.0, 0.68);

  return {
    group,
    buyBarrierGroup,
    colliders,
    barrierColliders,
    navGrid,
    allySpawns,
    enemySpawns,
    laneWaypoints,
    bounds
  };
}
