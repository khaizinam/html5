import * as THREE from 'three';

export function makeBoxMesh(
  w: number,
  h: number,
  d: number,
  material: THREE.Material,
  castShadow = false,
  receiveShadow = false
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  return mesh;
}

export function makeSphereMesh(
  radius: number,
  material: THREE.Material,
  widthSegments = 14,
  heightSegments = 10,
  castShadow = false,
  receiveShadow = false
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(radius, widthSegments, heightSegments),
    material
  );
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  return mesh;
}

export function makeCylinderMesh(
  radiusTop: number,
  radiusBottom: number,
  height: number,
  material: THREE.Material,
  radialSegments = 12,
  castShadow = false,
  receiveShadow = false
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radialSegments),
    material
  );
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  return mesh;
}

/**
 * Dùng MeshLambertMaterial (shader nhẹ hơn nhiều so với PBR MeshStandardMaterial)
 * để giữ FPS ổn định khi render 10v10 + nhiều chi tiết súng/nhân vật.
 */
export function createClothMaterial(
  color: string,
  _options?: { roughness?: number; metalness?: number }
): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({
    color: new THREE.Color(color)
  });
}

export function disposeGroupResources(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();

  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (obj.geometry && !obj.geometry.userData?.shared) geometries.add(obj.geometry);
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => {
          if (!m.userData?.shared) materials.add(m);
        });
      } else if (obj.material && !obj.material.userData?.shared) {
        materials.add(obj.material);
      }
    }
  });

  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
}
