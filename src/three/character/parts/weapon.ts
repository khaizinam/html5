import * as THREE from 'three';
import { createClothMaterial, disposeGroupResources, makeBoxMesh } from '../materials';
import type { ModularPartBuild } from '../types';

export interface WeaponBuild extends ModularPartBuild {
  group: THREE.Group;
  muzzlePoint: THREE.Object3D;
  magGroup: THREE.Group;
}

/**
 * Dựng mô hình súng AK-47 khối vuông (Roblox/Minecraft style).
 * Quy ước local: -Z hướng nòng súng về phía trước, +Y hướng lên trên, +Z báng súng.
 * Mọi khối tách lệch nhẹ để tránh tuyệt đối z-fighting.
 */
export function buildAK47Part(): WeaponBuild {
  const group = new THREE.Group();

  const metalDarkMat = createClothMaterial('#1e293b', { roughness: 0.42, metalness: 0.65 });
  const metalMidMat = createClothMaterial('#475569', { roughness: 0.38, metalness: 0.72 });
  const woodMat = createClothMaterial('#92400e', { roughness: 0.75, metalness: 0.05 });
  const gripMat = createClothMaterial('#78350f', { roughness: 0.8, metalness: 0.04 });
  const magMat = createClothMaterial('#334155', { roughness: 0.5, metalness: 0.45 });

  // Thân súng (Receiver)
  const receiver = makeBoxMesh(0.11, 0.14, 0.50, metalDarkMat);
  receiver.position.set(0, 0.04, -0.06);

  // Nắp hộp khóa nòng phía trên
  const dustCover = makeBoxMesh(0.095, 0.05, 0.44, metalMidMat);
  dustCover.position.set(0, 0.13, -0.05);

  // Báng súng gỗ phía sau (+Z)
  const stockMain = makeBoxMesh(0.09, 0.13, 0.34, woodMat);
  stockMain.position.set(0, 0.01, 0.33);
  stockMain.rotation.x = 0.10;

  const stockPad = makeBoxMesh(0.095, 0.16, 0.04, metalDarkMat);
  stockPad.position.set(0, -0.01, 0.50);

  // Tay cầm cò súng (Pistol grip)
  const pistolGrip = makeBoxMesh(0.08, 0.20, 0.09, gripMat);
  pistolGrip.position.set(0, -0.10, 0.07);
  pistolGrip.rotation.x = -0.28;

  // Ốp lót tay gỗ phía trước
  const handguard = makeBoxMesh(0.115, 0.12, 0.34, woodMat);
  handguard.position.set(0, 0.04, -0.45);

  // Ống dẫn khí phía trên ốp tay
  const gasTube = makeBoxMesh(0.065, 0.055, 0.30, metalMidMat);
  gasTube.position.set(0, 0.12, -0.44);

  // Nòng súng chính vươn dài về -Z
  const barrel = makeBoxMesh(0.055, 0.055, 0.48, metalDarkMat);
  barrel.position.set(0, 0.055, -0.78);

  // Đầu ruồi ngắm ở đầu nòng
  const frontSight = makeBoxMesh(0.04, 0.09, 0.04, metalMidMat);
  frontSight.position.set(0, 0.11, -0.95);

  // Loa che lửa đầu nòng
  const muzzleBrake = makeBoxMesh(0.072, 0.072, 0.08, metalMidMat);
  muzzleBrake.position.set(0, 0.055, -1.04);

  // Băng đạn cong đặc trưng của AK-47 (gồm 2 đoạn góc nghiêng đặt trong magGroup để animate tháo/lắp)
  const magGroup = new THREE.Group();
  const magTop = makeBoxMesh(0.075, 0.20, 0.12, magMat);
  magTop.position.set(0, -0.11, -0.14);
  magTop.rotation.x = 0.18;

  const magBottom = makeBoxMesh(0.073, 0.18, 0.115, magMat);
  magBottom.position.set(0, -0.27, -0.19);
  magBottom.rotation.x = 0.42;
  magGroup.add(magTop, magBottom);

  // Điểm đầu nòng để xuất tia lửa & đạn
  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.055, -1.10);

  group.add(
    receiver,
    dustCover,
    stockMain,
    stockPad,
    pistolGrip,
    handguard,
    gasTube,
    barrel,
    frontSight,
    muzzleBrake,
    magGroup,
    muzzlePoint
  );

  return {
    group,
    muzzlePoint,
    magGroup,
    dispose() {
      disposeGroupResources(group);
    }
  };
}
