import * as THREE from 'three';
import type { WeaponId } from '../../weapons/weaponConfigs';
import { createClothMaterial, disposeGroupResources, makeBoxMesh } from '../materials';
import type { ModularPartBuild } from '../types';

export interface WeaponBuild extends ModularPartBuild {
  group: THREE.Group;
  muzzlePoint: THREE.Object3D;
  magGroup: THREE.Group;
}

/**
 * Tạo mô hình 3D khối vuông cho từng loại vũ khí trong Shop:
 * - knife (Dao cận chiến)
 * - classic, glock, eagle (Súng ngắn)
 * - spectre (SMG), phantom (Giảm thanh), vandal (AK), odin (Súng máy nặng 100 viên)
 * Quy ước local: -Z là hướng nòng/lưỡi dao về phía trước, +Y hướng lên trên.
 */
export function buildWeaponPart(weaponId: WeaponId): WeaponBuild {
  const group = new THREE.Group();
  const magGroup = new THREE.Group();
  const muzzlePoint = new THREE.Object3D();

  const darkMetal = createClothMaterial('#1e293b', { roughness: 0.42, metalness: 0.65 });
  const midMetal = createClothMaterial('#475569', { roughness: 0.38, metalness: 0.72 });
  const chromeMetal = createClothMaterial('#cbd5e1', { roughness: 0.25, metalness: 0.85 });
  const darkPolymer = createClothMaterial('#0f172a', { roughness: 0.65, metalness: 0.15 });
  const woodMat = createClothMaterial('#92400e', { roughness: 0.75, metalness: 0.05 });
  const gripWoodMat = createClothMaterial('#78350f', { roughness: 0.8, metalness: 0.04 });

  if (weaponId === 'knife') {
    const handle = makeBoxMesh(0.06, 0.08, 0.22, darkPolymer);
    handle.position.set(0, 0, 0.05);

    const guard = makeBoxMesh(0.11, 0.14, 0.035, midMetal);
    guard.position.set(0, 0.01, -0.07);

    const bladeBase = makeBoxMesh(0.028, 0.09, 0.36, chromeMetal);
    bladeBase.position.set(0, 0.02, -0.26);

    const bladeEdge = makeBoxMesh(0.016, 0.045, 0.18, chromeMetal);
    bladeEdge.position.set(0, 0.035, -0.48);

    const stripe = makeBoxMesh(0.032, 0.025, 0.28, createClothMaterial('#38bdf8', { roughness: 0.35 }));
    stripe.position.set(0, 0.02, -0.24);

    muzzlePoint.position.set(0, 0.02, -0.58);
    group.add(handle, guard, bladeBase, bladeEdge, stripe, magGroup, muzzlePoint);
  } else if (weaponId === 'classic' || weaponId === 'glock' || weaponId === 'eagle') {
    const isEagle = weaponId === 'eagle';
    const isGlock = weaponId === 'glock';

    const slideMat = isEagle ? chromeMetal : darkMetal;
    const frameMat = isGlock ? createClothMaterial('#334155', { roughness: 0.55 }) : darkPolymer;

    const slideLen = isEagle ? 0.52 : 0.38;
    const slideW = isEagle ? 0.095 : 0.078;
    const slideH = isEagle ? 0.09 : 0.072;

    const slide = makeBoxMesh(slideW, slideH, slideLen, slideMat);
    slide.position.set(0, 0.07, -0.14);

    const frame = makeBoxMesh(slideW - 0.01, 0.05, slideLen - 0.04, frameMat);
    frame.position.set(0, 0.01, -0.12);

    const grip = makeBoxMesh(slideW - 0.01, 0.22, 0.095, darkPolymer);
    grip.position.set(0, -0.09, 0.03);
    grip.rotation.x = -0.24;

    const sightRear = makeBoxMesh(0.05, 0.028, 0.03, midMetal);
    sightRear.position.set(0, 0.12, 0.07);
    const sightFront = makeBoxMesh(0.024, 0.028, 0.03, createClothMaterial('#22c55e', { roughness: 0.3 }));
    sightFront.position.set(0, 0.12, -0.14 - slideLen * 0.44);

    // Băng đạn rút gọn bên trong tay nắm
    const magBase = makeBoxMesh(slideW - 0.022, isGlock ? 0.24 : 0.18, 0.075, midMetal);
    magBase.position.set(0, isGlock ? -0.12 : -0.10, 0.035);
    magBase.rotation.x = -0.24;
    magGroup.add(magBase);

    muzzlePoint.position.set(0, 0.07, -0.14 - slideLen * 0.54);
    group.add(slide, frame, grip, sightRear, sightFront, magGroup, muzzlePoint);
  } else if (weaponId === 'spectre') {
    const body = makeBoxMesh(0.10, 0.13, 0.44, darkMetal);
    body.position.set(0, 0.05, -0.10);

    const stock = makeBoxMesh(0.07, 0.10, 0.28, darkPolymer);
    stock.position.set(0, 0.03, 0.26);

    const grip = makeBoxMesh(0.075, 0.19, 0.085, darkPolymer);
    grip.position.set(0, -0.09, 0.05);
    grip.rotation.x = -0.22;

    const suppressor = makeBoxMesh(0.075, 0.075, 0.32, midMetal);
    suppressor.position.set(0, 0.06, -0.48);

    const sight = makeBoxMesh(0.055, 0.06, 0.10, darkPolymer);
    sight.position.set(0, 0.14, -0.08);

    const mag = makeBoxMesh(0.062, 0.28, 0.085, midMetal);
    mag.position.set(0, -0.14, -0.16);
    mag.rotation.x = 0.08;
    magGroup.add(mag);

    muzzlePoint.position.set(0, 0.06, -0.66);
    group.add(body, stock, grip, suppressor, sight, magGroup, muzzlePoint);
  } else if (weaponId === 'phantom') {
    const body = makeBoxMesh(0.105, 0.14, 0.54, darkPolymer);
    body.position.set(0, 0.05, -0.08);

    const handguard = makeBoxMesh(0.10, 0.11, 0.34, darkMetal);
    handguard.position.set(0, 0.05, -0.46);

    const stock = makeBoxMesh(0.085, 0.14, 0.32, darkPolymer);
    stock.position.set(0, 0.02, 0.33);

    const grip = makeBoxMesh(0.078, 0.20, 0.09, darkPolymer);
    grip.position.set(0, -0.10, 0.08);
    grip.rotation.x = -0.28;

    const holoBase = makeBoxMesh(0.07, 0.06, 0.13, midMetal);
    holoBase.position.set(0, 0.145, -0.04);

    // Ống giảm thanh đặc trưng của Phantom
    const silencer = makeBoxMesh(0.072, 0.072, 0.38, midMetal);
    silencer.position.set(0, 0.055, -0.82);

    const mag = makeBoxMesh(0.072, 0.28, 0.11, darkMetal);
    mag.position.set(0, -0.14, -0.16);
    mag.rotation.x = 0.18;
    magGroup.add(mag);

    muzzlePoint.position.set(0, 0.055, -1.04);
    group.add(body, handguard, stock, grip, holoBase, silencer, magGroup, muzzlePoint);
  } else if (weaponId === 'odin') {
    // Súng máy nặng 100 viên hầm hố
    const body = makeBoxMesh(0.15, 0.18, 0.62, darkMetal);
    body.position.set(0, 0.05, -0.10);

    const shroud = makeBoxMesh(0.13, 0.13, 0.44, midMetal);
    shroud.position.set(0, 0.06, -0.58);

    const barrel = makeBoxMesh(0.065, 0.065, 0.34, chromeMetal);
    barrel.position.set(0, 0.055, -0.92);

    const carryHandle = makeBoxMesh(0.07, 0.06, 0.28, darkPolymer);
    carryHandle.position.set(0, 0.17, -0.12);

    const heavyStock = makeBoxMesh(0.11, 0.16, 0.34, darkPolymer);
    heavyStock.position.set(0, 0.02, 0.36);

    const grip = makeBoxMesh(0.085, 0.21, 0.095, darkPolymer);
    grip.position.set(0, -0.11, 0.08);
    grip.rotation.x = -0.25;

    // Hộp tiếp đạn 100 viên to bản dưới thân súng
    const ammoBox = makeBoxMesh(0.22, 0.24, 0.22, createClothMaterial('#365314', { roughness: 0.7 }));
    ammoBox.position.set(-0.03, -0.14, -0.20);
    const ammoBelt = makeBoxMesh(0.06, 0.10, 0.09, createClothMaterial('#eab308', { roughness: 0.4, metalness: 0.6 }));
    ammoBelt.position.set(0.07, -0.02, -0.20);
    magGroup.add(ammoBox, ammoBelt);

    muzzlePoint.position.set(0, 0.055, -1.12);
    group.add(body, shroud, barrel, carryHandle, heavyStock, grip, magGroup, muzzlePoint);
  } else if (weaponId === 'operator') {
    // Súng nhắm hạng nặng Operator / AWP với ống ngắm dài và nòng siêu dài
    const body = makeBoxMesh(0.11, 0.14, 0.62, createClothMaterial('#365314', { roughness: 0.6 }));
    body.position.set(0, 0.04, -0.06);

    const stock = makeBoxMesh(0.095, 0.15, 0.36, darkPolymer);
    stock.position.set(0, 0.01, 0.38);

    const grip = makeBoxMesh(0.08, 0.20, 0.09, darkPolymer);
    grip.position.set(0, -0.10, 0.08);
    grip.rotation.x = -0.26;

    const longBarrel = makeBoxMesh(0.055, 0.055, 0.86, darkMetal);
    longBarrel.position.set(0, 0.06, -0.78);

    const muzzleBrake = makeBoxMesh(0.088, 0.075, 0.11, midMetal);
    muzzleBrake.position.set(0, 0.06, -1.24);

    // Ống ngắm Sniper Scope trên thân súng
    const scopeMountF = makeBoxMesh(0.04, 0.05, 0.04, darkPolymer);
    scopeMountF.position.set(0, 0.13, -0.18);
    const scopeMountB = makeBoxMesh(0.04, 0.05, 0.04, darkPolymer);
    scopeMountB.position.set(0, 0.13, 0.04);

    const scopeTube = makeBoxMesh(0.068, 0.068, 0.44, darkMetal);
    scopeTube.position.set(0, 0.18, -0.08);
    const scopeBell = makeBoxMesh(0.092, 0.092, 0.12, midMetal);
    scopeBell.position.set(0, 0.18, -0.32);

    const mag = makeBoxMesh(0.075, 0.15, 0.14, darkMetal);
    mag.position.set(0, -0.09, -0.16);
    magGroup.add(mag);

    muzzlePoint.position.set(0, 0.06, -1.32);
    group.add(
      body,
      stock,
      grip,
      longBarrel,
      muzzleBrake,
      scopeMountF,
      scopeMountB,
      scopeTube,
      scopeBell,
      magGroup,
      muzzlePoint
    );
  } else {
    // Vandal / AK-47 mặc định
    const receiver = makeBoxMesh(0.11, 0.14, 0.50, darkMetal);
    receiver.position.set(0, 0.04, -0.06);

    const dustCover = makeBoxMesh(0.095, 0.05, 0.44, midMetal);
    dustCover.position.set(0, 0.13, -0.05);

    const stockMain = makeBoxMesh(0.09, 0.13, 0.34, woodMat);
    stockMain.position.set(0, 0.01, 0.33);
    stockMain.rotation.x = 0.10;

    const stockPad = makeBoxMesh(0.095, 0.16, 0.04, darkMetal);
    stockPad.position.set(0, -0.01, 0.50);

    const pistolGrip = makeBoxMesh(0.08, 0.20, 0.09, gripWoodMat);
    pistolGrip.position.set(0, -0.10, 0.07);
    pistolGrip.rotation.x = -0.28;

    const handguard = makeBoxMesh(0.115, 0.12, 0.34, woodMat);
    handguard.position.set(0, 0.04, -0.45);

    const gasTube = makeBoxMesh(0.065, 0.055, 0.30, midMetal);
    gasTube.position.set(0, 0.12, -0.44);

    const barrel = makeBoxMesh(0.055, 0.055, 0.48, darkMetal);
    barrel.position.set(0, 0.055, -0.78);

    const frontSight = makeBoxMesh(0.04, 0.09, 0.04, midMetal);
    frontSight.position.set(0, 0.11, -0.95);

    const muzzleBrake = makeBoxMesh(0.072, 0.072, 0.08, midMetal);
    muzzleBrake.position.set(0, 0.055, -1.04);

    const magTop = makeBoxMesh(0.075, 0.20, 0.12, midMetal);
    magTop.position.set(0, -0.11, -0.14);
    magTop.rotation.x = 0.18;

    const magBottom = makeBoxMesh(0.073, 0.18, 0.115, midMetal);
    magBottom.position.set(0, -0.27, -0.19);
    magBottom.rotation.x = 0.42;
    magGroup.add(magTop, magBottom);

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
  }

  return {
    group,
    muzzlePoint,
    magGroup,
    dispose() {
      disposeGroupResources(group);
    }
  };
}

export function buildAK47Part(): WeaponBuild {
  return buildWeaponPart('vandal');
}
