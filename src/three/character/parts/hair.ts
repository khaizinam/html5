import * as THREE from 'three';
import { createClothMaterial, disposeGroupResources, makeBoxMesh } from '../materials';
import type { HairStyleId, ModularPartBuild } from '../types';

export interface HairBuild extends ModularPartBuild {
  group: THREE.Group;
}

/**
 * Tạo kiểu tóc rời gắn lên headPivot.
 * Tất cả khối tóc đặt lệch ra ngoài khối đầu [-0.38, 0.38] để tránh tuyệt đối z-fighting.
 * Lưu ý: -Z là mặt trước, +Z là sau gáy (hướng về camera).
 */
export function buildHairPart(style: HairStyleId, hairColor: string): HairBuild {
  const group = new THREE.Group();
  if (style === 'bald') {
    return {
      group,
      dispose: () => {}
    };
  }

  const baseMat = createClothMaterial(hairColor, { roughness: 0.78, metalness: 0.04 });
  const shadeColor = new THREE.Color(hairColor).multiplyScalar(0.8);
  const shadeMat = new THREE.MeshStandardMaterial({
    color: shadeColor,
    roughness: 0.82,
    metalness: 0.03
  });

  if (style === 'spiky') {
    const crown = makeBoxMesh(0.83, 0.18, 0.83, baseMat);
    crown.position.set(0, 0.79, 0.01);

    const back = makeBoxMesh(0.86, 0.50, 0.12, shadeMat);
    back.position.set(0, 0.45, 0.44);

    const sideL = makeBoxMesh(0.10, 0.34, 0.46, shadeMat);
    sideL.position.set(-0.43, 0.52, 0.11);
    const sideR = makeBoxMesh(0.10, 0.34, 0.46, shadeMat);
    sideR.position.set(0.43, 0.52, 0.11);

    // Mái nhọn hướng trước (-Z)
    const bangCenter = makeBoxMesh(0.24, 0.14, 0.12, baseMat);
    bangCenter.position.set(0, 0.62, -0.43);
    const bangL = makeBoxMesh(0.22, 0.18, 0.11, shadeMat);
    bangL.position.set(-0.24, 0.59, -0.425);
    const bangR = makeBoxMesh(0.22, 0.16, 0.11, shadeMat);
    bangR.position.set(0.24, 0.60, -0.425);

    // Các chỏm gai trên đỉnh đầu
    const spikeCoords: [number, number, number, number][] = [
      [-0.20, 0.92, -0.10, -0.25],
      [0.20, 0.92, -0.05, 0.25],
      [0, 0.95, 0.12, 0],
      [-0.14, 0.89, 0.26, -0.15],
      [0.16, 0.89, 0.24, 0.15]
    ];
    for (const [sx, sy, sz, rz] of spikeCoords) {
      const spike = makeBoxMesh(0.18, 0.22, 0.18, baseMat);
      spike.position.set(sx, sy, sz);
      spike.rotation.z = rz;
      group.add(spike);
    }

    group.add(crown, back, sideL, sideR, bangCenter, bangL, bangR);
  } else if (style === 'undercut') {
    const topMain = makeBoxMesh(0.80, 0.20, 0.82, baseMat);
    topMain.position.set(0.03, 0.80, -0.02);

    const waveFront = makeBoxMesh(0.68, 0.14, 0.18, baseMat);
    waveFront.position.set(0.06, 0.72, -0.38);
    waveFront.rotation.z = -0.12;

    const backFade = makeBoxMesh(0.80, 0.34, 0.08, shadeMat);
    backFade.position.set(0, 0.54, 0.415);

    const sideFadeL = makeBoxMesh(0.07, 0.22, 0.52, shadeMat);
    sideFadeL.position.set(-0.41, 0.60, 0.08);
    const sideFadeR = makeBoxMesh(0.07, 0.22, 0.52, shadeMat);
    sideFadeR.position.set(0.41, 0.60, 0.08);

    group.add(topMain, waveFront, backFade, sideFadeL, sideFadeR);
  } else if (style === 'bob') {
    const crown = makeBoxMesh(0.86, 0.18, 0.86, baseMat);
    crown.position.set(0, 0.78, 0);

    const fringe = makeBoxMesh(0.82, 0.14, 0.11, baseMat);
    fringe.position.set(0, 0.62, -0.43);

    const sideL = makeBoxMesh(0.12, 0.62, 0.62, shadeMat);
    sideL.position.set(-0.43, 0.41, 0.06);
    const sideR = makeBoxMesh(0.12, 0.62, 0.62, shadeMat);
    sideR.position.set(0.43, 0.41, 0.06);

    const back = makeBoxMesh(0.88, 0.68, 0.14, baseMat);
    back.position.set(0, 0.38, 0.44);

    group.add(crown, fringe, sideL, sideR, back);
  } else if (style === 'ponytail') {
    const crown = makeBoxMesh(0.84, 0.18, 0.84, baseMat);
    crown.position.set(0, 0.78, 0);

    const fringe = makeBoxMesh(0.76, 0.12, 0.10, baseMat);
    fringe.position.set(0, 0.63, -0.425);

    const sideL = makeBoxMesh(0.09, 0.36, 0.48, shadeMat);
    sideL.position.set(-0.42, 0.52, 0.12);
    const sideR = makeBoxMesh(0.09, 0.36, 0.48, shadeMat);
    sideR.position.set(0.42, 0.52, 0.12);

    const backCap = makeBoxMesh(0.84, 0.54, 0.11, baseMat);
    backCap.position.set(0, 0.46, 0.425);

    // Dây buộc tóc + đuôi ngựa phía sau (+Z)
    const bandMat = createClothMaterial('#f43f5e', { roughness: 0.4 });
    const hairTie = makeBoxMesh(0.22, 0.18, 0.12, bandMat);
    hairTie.position.set(0, 0.58, 0.50);

    const tailUpper = makeBoxMesh(0.24, 0.42, 0.20, baseMat);
    tailUpper.position.set(0, 0.42, 0.62);
    tailUpper.rotation.x = 0.25;

    const tailLower = makeBoxMesh(0.18, 0.34, 0.16, shadeMat);
    tailLower.position.set(0, 0.12, 0.69);
    tailLower.rotation.x = 0.12;

    group.add(crown, fringe, sideL, sideR, backCap, hairTie, tailUpper, tailLower);
  } else if (style === 'cap') {
    const capColor = '#ef4444';
    const capMat = createClothMaterial(capColor, { roughness: 0.55 });
    const visorMat = createClothMaterial('#0f172a', { roughness: 0.45 });

    // Mũ lưỡi trai đội trên đầu
    const dome = makeBoxMesh(0.84, 0.26, 0.84, capMat);
    dome.position.set(0, 0.77, 0);

    // Lưỡi trai hướng về trước (-Z)
    const visor = makeBoxMesh(0.82, 0.06, 0.38, visorMat);
    visor.position.set(0, 0.63, -0.56);
    visor.rotation.x = 0.08;

    // Phần tóc lộ dưới gáy & mai
    const backHair = makeBoxMesh(0.80, 0.28, 0.10, baseMat);
    backHair.position.set(0, 0.44, 0.42);
    const sideL = makeBoxMesh(0.08, 0.22, 0.36, shadeMat);
    sideL.position.set(-0.41, 0.50, 0.12);
    const sideR = makeBoxMesh(0.08, 0.22, 0.36, shadeMat);
    sideR.position.set(0.41, 0.50, 0.12);

    group.add(dome, visor, backHair, sideL, sideR);
  }

  return {
    group,
    dispose() {
      disposeGroupResources(group);
    }
  };
}
