import * as THREE from 'three';
import { createClothMaterial, disposeGroupResources, makeBoxMesh } from '../materials';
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

  // Khối đầu chính: 0.76 x 0.76 x 0.76 (tâm y=0.38 -> X:[-0.38,0.38], Y:[0,0.76], Z:[-0.38,0.38])
  const skull = makeBoxMesh(0.76, 0.76, 0.76, skinMat);
  skull.position.y = 0.38;

  // Tai trái & phải (nhô hẳn khỏi mặt bên X = +-0.38)
  const earL = makeBoxMesh(0.08, 0.18, 0.14, skinMat);
  earL.position.set(-0.40, 0.36, 0.02);
  const earR = makeBoxMesh(0.08, 0.18, 0.14, skinMat);
  earR.position.set(0.40, 0.36, 0.02);

  // Mắt & lông mày ở mặt trước (-Z)
  const eyeL = makeBoxMesh(0.11, 0.13, 0.03, eyeMat, false);
  eyeL.position.set(-0.17, 0.36, -0.39);
  const eyeR = makeBoxMesh(0.11, 0.13, 0.03, eyeMat, false);
  eyeR.position.set(0.17, 0.36, -0.39);

  const shineL = makeBoxMesh(0.04, 0.04, 0.035, shineMat, false);
  shineL.position.set(-0.15, 0.39, -0.396);
  const shineR = makeBoxMesh(0.04, 0.04, 0.035, shineMat, false);
  shineR.position.set(0.19, 0.39, -0.396);

  const browL = makeBoxMesh(0.14, 0.04, 0.03, browMat, false);
  browL.position.set(-0.17, 0.47, -0.39);
  const browR = makeBoxMesh(0.14, 0.04, 0.03, browMat, false);
  browR.position.set(0.17, 0.47, -0.39);

  const mouth = makeBoxMesh(0.16, 0.04, 0.03, mouthMat, false);
  mouth.position.set(0, 0.18, -0.39);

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
