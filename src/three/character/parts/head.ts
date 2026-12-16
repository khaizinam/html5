import * as THREE from 'three';
import {
  createClothMaterial,
  disposeGroupResources,
  makeBoxMesh,
  makeSphereMesh
} from '../materials';
import type { ModularPartBuild } from '../types';

export interface HeadBuild extends ModularPartBuild {
  group: THREE.Group;
  updateSkinColor: (color: string) => void;
}

/**
 * Dựng khối đầu phong cách Roblox/Minecraft.
 * Mặt hướng về -Z (phía trước), gáy hướng về +Z (phía camera TPS).
 */
export function buildHeadPart(skinColor: string): HeadBuild {
  const group = new THREE.Group();

  const skinMat = createClothMaterial(skinColor, { roughness: 0.58, metalness: 0.02 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
  const shineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const browMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });
  const mouthMat = new THREE.MeshBasicMaterial({ color: 0x7c2d12 });

  // Khối đầu hình cầu: bán kính 0.42 (đường kính 0.84, tâm y=0.40) -> mượt và dễ ngắm trúng headshot từ mọi góc
  const skull = makeSphereMesh(0.42, skinMat, 18, 14);
  skull.position.y = 0.40;

  // Tai trái & phải (khối cầu dẹt bám 2 bên đầu)
  const earL = makeSphereMesh(0.10, skinMat, 10, 8);
  earL.scale.set(0.55, 1.0, 0.85);
  earL.position.set(-0.42, 0.39, 0.02);
  const earR = makeSphereMesh(0.10, skinMat, 10, 8);
  earR.scale.set(0.55, 1.0, 0.85);
  earR.position.set(0.42, 0.39, 0.02);

  // Mắt & lông mày bám theo mặt cầu trước (-Z)
  const eyeL = makeSphereMesh(0.065, eyeMat, 10, 8, false);
  eyeL.scale.set(1.0, 1.15, 0.45);
  eyeL.position.set(-0.15, 0.42, -0.39);
  const eyeR = makeSphereMesh(0.065, eyeMat, 10, 8, false);
  eyeR.scale.set(1.0, 1.15, 0.45);
  eyeR.position.set(0.15, 0.42, -0.39);

  const shineL = makeSphereMesh(0.022, shineMat, 8, 6, false);
  shineL.position.set(-0.13, 0.445, -0.415);
  const shineR = makeSphereMesh(0.022, shineMat, 8, 6, false);
  shineR.position.set(0.17, 0.445, -0.415);

  const browL = makeBoxMesh(0.14, 0.036, 0.03, browMat, false);
  browL.position.set(-0.15, 0.52, -0.375);
  const browR = makeBoxMesh(0.14, 0.036, 0.03, browMat, false);
  browR.position.set(0.15, 0.52, -0.375);

  const mouth = makeBoxMesh(0.14, 0.036, 0.03, mouthMat, false);
  mouth.position.set(0, 0.23, -0.375);

  group.add(skull, earL, earR, eyeL, eyeR, shineL, shineR, browL, browR, mouth);

  return {
    group,
    updateSkinColor(color: string) {
      skinMat.color.set(color);
    },
    dispose() {
      disposeGroupResources(group);
    }
  };
}
