import * as THREE from 'three';
import type { BoxCollider, MapObjectDef, TopCapStyle, WorldMaterialId } from './MapSchema';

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
  counter: 'counter_body'
};

/**
 * Thư viện vật thể & vật liệu dựng sẵn của lõi game (giống bộ prefab/texture cốt lõi của CS 1.6).
 * Mỗi map chỉ cần khai báo danh sách object trong file .map.json, lõi game sẽ tự khởi tạo mesh
 * và tái sử dụng material cache theo từng map để tránh tốn bộ nhớ GPU.
 */
export class WorldObjectCatalog {
  private materialCache = new Map<string, THREE.MeshStandardMaterial>();

  public getMaterial(id: WorldMaterialId, colorOverride?: string): THREE.MeshStandardMaterial {
    const key = colorOverride ? `${id}:${colorOverride.toLowerCase()}` : id;
    const cached = this.materialCache.get(key);
    if (cached) return cached;

    const preset = MATERIAL_PRESETS[id] ?? MATERIAL_PRESETS.slate_wall;
    const mat = new THREE.MeshStandardMaterial({
      color: colorOverride ? new THREE.Color(colorOverride) : preset.color,
      roughness: preset.roughness,
      metalness: preset.metalness ?? 0
    });
    this.materialCache.set(key, mat);
    return mat;
  }

  public spawnObject(
    def: MapObjectDef,
    targetGroup: THREE.Group,
    colliders: BoxCollider[]
  ): void {
    const baseY = def.y ?? 0;
    const matId = def.material ?? DEFAULT_MATERIAL_BY_TYPE[def.type];
    const mainMat = this.getMaterial(matId, def.color);
    const castShadow = def.castShadow ?? true;
    const receiveShadow = def.receiveShadow ?? false;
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

    if (def.type === 'barrel') {
      const radius = Math.max(0.25, Math.min(def.w, def.d) * 0.5);
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(radius, radius, def.h, 12),
        mainMat
      );
      mesh.position.set(def.x, baseY + def.h / 2, def.z);
      mesh.rotation.y = rotY;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      tagWallMesh(mesh, objTagId);
      targetGroup.add(mesh);

      // Vòng đai kim loại trên thùng phuy
      const bandMat = this.getMaterial('steel_dark');
      const bandGeo = new THREE.CylinderGeometry(radius + 0.025, radius + 0.025, 0.08, 12);
      const bandTop = new THREE.Mesh(bandGeo, bandMat);
      bandTop.position.set(def.x, baseY + def.h * 0.72, def.z);
      const bandBot = new THREE.Mesh(bandGeo, bandMat);
      bandBot.position.set(def.x, baseY + def.h * 0.28, def.z);
      tagWallMesh(bandTop, objTagId, true);
      tagWallMesh(bandBot, objTagId, true);
      targetGroup.add(bandTop, bandBot);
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
        mat: THREE.MeshStandardMaterial,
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
      const containerGroup = new THREE.Group();
      containerGroup.position.set(def.x, baseY, def.z);
      containerGroup.rotation.y = rotY;

      const body = new THREE.Mesh(new THREE.BoxGeometry(def.w, def.h, def.d), mainMat);
      body.position.y = def.h / 2;
      body.castShadow = castShadow;
      body.receiveShadow = receiveShadow;
      containerGroup.add(body);

      // Thanh gân thép trang trí đặc trưng container
      const trimMat = this.getMaterial('steel_dark');
      const topFrame = new THREE.Mesh(
        new THREE.BoxGeometry(def.w + 0.06, 0.12, def.d + 0.06),
        trimMat
      );
      topFrame.position.y = def.h - 0.06;
      const botFrame = new THREE.Mesh(
        new THREE.BoxGeometry(def.w + 0.06, 0.12, def.d + 0.06),
        trimMat
      );
      botFrame.position.y = 0.06;
      tagWallMesh(body, objTagId, false);
      tagWallMesh(topFrame, objTagId, true);
      tagWallMesh(botFrame, objTagId, true);
      containerGroup.add(topFrame, botFrame);
      targetGroup.add(containerGroup);
    } else {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(def.w, def.h, def.d), mainMat);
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

    if (def.collider !== false) {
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
  }
}
