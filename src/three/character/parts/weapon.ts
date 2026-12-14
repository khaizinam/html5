import * as THREE from 'three';
import type { WeaponId } from '../../weapons/weaponConfigs';
import { createClothMaterial, disposeGroupResources, makeBoxMesh } from '../materials';
import type { ModularPartBuild } from '../types';

export interface WeaponBuild extends ModularPartBuild {
  group: THREE.Group;
  muzzlePoint: THREE.Object3D;
  magGroup: THREE.Group;
  /** Bộ phận xoay/kéo riêng cho súng lục quay (cylinder) hoặc súng nhắm (bolt) */
  actionGroup?: THREE.Group;
}

/**
 * Tạo mô hình 3D khối vuông sắc nét và có tính đặc trưng cao cho từng vũ khí:
 * - knife: Dao găm chiến thuật có rãnh lưỡi + tay bảo vệ
 * - classic: Nhỏ gọn, toàn thân đen tuyền
 * - glock: Thân đen, tay nắm & thanh trượt màu xám, ổ đạn dài 20 viên lòi ra dưới đáy
 * - eagle: Lục quay 6 viên (Revolver) với ổ xoay 6 lỗ, búa đập lộ thiên, nòng dài thép sáng
 * - spectre: SMG gọn nhẹ có báng gập, thanh ray & giảm thanh khắc rãnh
 * - phantom: Súng trường giảm thanh hiện đại, kính ngắm Holo phát sáng xanh
 * - vandal: AK-47 báng/ốp gỗ nâu nổi bật, băng đạn cong kim loại, đầu ruồi đặc trưng
 * - odin: Súng máy nặng 2 nòng tản nhiệt, quai xách trên & hộp đạn 100 viên dây đồng
 * - operator: Súng nhắm hạng nặng nòng siêu dài, ống ngắm thấu kính xanh cyan, cần kéo khóa nòng
 */
export function buildWeaponPart(weaponId: WeaponId): WeaponBuild {
  const group = new THREE.Group();
  const magGroup = new THREE.Group();
  const actionGroup = new THREE.Group();
  const muzzlePoint = new THREE.Object3D();

  const jetBlack = createClothMaterial('#090d16', { roughness: 0.55, metalness: 0.25 });
  const darkMetal = createClothMaterial('#1e293b', { roughness: 0.42, metalness: 0.65 });
  const midMetal = createClothMaterial('#475569', { roughness: 0.36, metalness: 0.72 });
  const greyMat = createClothMaterial('#94a3b8', { roughness: 0.45, metalness: 0.45 });
  const gripGrey = createClothMaterial('#64748b', { roughness: 0.72, metalness: 0.1 });
  const chromeMetal = createClothMaterial('#e2e8f0', { roughness: 0.22, metalness: 0.88 });
  const darkPolymer = createClothMaterial('#111827', { roughness: 0.68, metalness: 0.15 });
  const woodMat = createClothMaterial('#92400e', { roughness: 0.72, metalness: 0.06 });
  const gripWoodMat = createClothMaterial('#78350f', { roughness: 0.78, metalness: 0.04 });
  const brassMat = createClothMaterial('#eab308', { roughness: 0.35, metalness: 0.75 });
  const lensMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const sightGreen = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
  const sightRed = new THREE.MeshBasicMaterial({ color: 0xf43f5e });

  if (weaponId === 'knife') {
    const pommel = makeBoxMesh(0.068, 0.09, 0.045, midMetal);
    pommel.position.set(0, 0, 0.17);

    const handle = makeBoxMesh(0.056, 0.075, 0.21, darkPolymer);
    handle.position.set(0, 0, 0.05);

    const guard = makeBoxMesh(0.115, 0.145, 0.035, chromeMetal);
    guard.position.set(0, 0.01, -0.07);

    const bladeSpine = makeBoxMesh(0.026, 0.085, 0.36, chromeMetal);
    bladeSpine.position.set(0, 0.025, -0.26);

    // Rãnh máu trên lưỡi dao
    const fuller = makeBoxMesh(0.032, 0.024, 0.26, darkMetal);
    fuller.position.set(0, 0.025, -0.24);

    const bladeTip = makeBoxMesh(0.016, 0.048, 0.16, chromeMetal);
    bladeTip.position.set(0, 0.04, -0.49);

    muzzlePoint.position.set(0, 0.03, -0.58);
    group.add(pommel, handle, guard, bladeSpine, fuller, bladeTip, magGroup, muzzlePoint);
  } else if (weaponId === 'classic') {
    // CLASSIC: Nhỏ gọn, toàn thân đen tuyền
    const slide = makeBoxMesh(0.066, 0.062, 0.32, jetBlack);
    slide.position.set(0, 0.068, -0.11);

    const slideTopRib = makeBoxMesh(0.052, 0.014, 0.30, darkMetal);
    slideTopRib.position.set(0, 0.104, -0.11);

    const frame = makeBoxMesh(0.060, 0.042, 0.29, darkPolymer);
    frame.position.set(0, 0.018, -0.10);

    const triggerGuard = makeBoxMesh(0.026, 0.045, 0.085, darkPolymer);
    triggerGuard.position.set(0, -0.022, -0.05);

    const grip = makeBoxMesh(0.062, 0.19, 0.082, jetBlack);
    grip.position.set(0, -0.085, 0.03);
    grip.rotation.x = -0.22;

    const sightR = makeBoxMesh(0.042, 0.020, 0.022, midMetal);
    sightR.position.set(0, 0.115, 0.035);
    const sightF = makeBoxMesh(0.018, 0.022, 0.022, sightRed);
    sightF.position.set(0, 0.115, -0.25);

    const magPad = makeBoxMesh(0.054, 0.16, 0.066, darkMetal);
    magPad.position.set(0, -0.095, 0.032);
    magPad.rotation.x = -0.22;
    magGroup.add(magPad);

    muzzlePoint.position.set(0, 0.068, -0.28);
    group.add(slide, slideTopRib, frame, triggerGuard, grip, sightR, sightF, magGroup, muzzlePoint);
  } else if (weaponId === 'glock') {
    // GLOCK-18: Thân đen, nắm xám + thanh trượt xám đặc trưng, ổ đạn dài lòi dưới đáy
    const slide = makeBoxMesh(0.076, 0.070, 0.38, greyMat);
    slide.position.set(0, 0.074, -0.13);

    // Khe thoát đạn màu đen trên thanh trượt xám
    const ejectionPort = makeBoxMesh(0.080, 0.026, 0.08, jetBlack);
    ejectionPort.position.set(0, 0.092, -0.10);

    // Thân dưới màu đen
    const lowerFrame = makeBoxMesh(0.070, 0.046, 0.36, jetBlack);
    lowerFrame.position.set(0, 0.018, -0.12);

    const railUnder = makeBoxMesh(0.056, 0.022, 0.12, darkMetal);
    railUnder.position.set(0, -0.014, -0.22);

    const triggerGuard = makeBoxMesh(0.028, 0.046, 0.09, jetBlack);
    triggerGuard.position.set(0, -0.022, -0.06);

    // Tay nắm màu xám nổi bật trên thân đen
    const grip = makeBoxMesh(0.072, 0.21, 0.095, gripGrey);
    grip.position.set(0, -0.095, 0.035);
    grip.rotation.x = -0.24;

    const sightR = makeBoxMesh(0.048, 0.022, 0.026, jetBlack);
    sightR.position.set(0, 0.118, 0.04);
    const sightF = makeBoxMesh(0.020, 0.024, 0.026, sightGreen);
    sightF.position.set(0, 0.118, -0.30);

    // Ổ đạn dài (Extended 20-round Mag) nhô dài hẳn ra khỏi tay nắm!
    const extendedMagBody = makeBoxMesh(0.056, 0.36, 0.072, jetBlack);
    extendedMagBody.position.set(0, -0.20, 0.062);
    extendedMagBody.rotation.x = -0.24;

    const extendedMagBase = makeBoxMesh(0.064, 0.036, 0.084, brassMat);
    extendedMagBase.position.set(0, -0.36, 0.102);
    extendedMagBase.rotation.x = -0.24;
    magGroup.add(extendedMagBody, extendedMagBase);

    muzzlePoint.position.set(0, 0.074, -0.34);
    group.add(
      slide,
      ejectionPort,
      lowerFrame,
      railUnder,
      triggerGuard,
      grip,
      sightR,
      sightF,
      magGroup,
      muzzlePoint
    );
  } else if (weaponId === 'eagle') {
    // LỤC QUAY 6 VIÊN (REVOLVER): Ổ quay 6 lỗ giữa thân, nòng dài thép sáng có rãnh tản nhiệt, búa đập
    const frameBack = makeBoxMesh(0.076, 0.125, 0.18, midMetal);
    frameBack.position.set(0, 0.055, -0.01);

    const topStrap = makeBoxMesh(0.064, 0.032, 0.34, chromeMetal);
    topStrap.position.set(0, 0.125, -0.10);

    // Ổ quay 6 viên xoay quanh trục Z khi lên búa
    const cylinderCore = makeBoxMesh(0.115, 0.115, 0.145, chromeMetal);
    const fluteTop = makeBoxMesh(0.042, 0.126, 0.13, darkMetal);
    const fluteSide = makeBoxMesh(0.126, 0.042, 0.13, darkMetal);
    actionGroup.position.set(0, 0.068, -0.12);
    actionGroup.add(cylinderCore, fluteTop, fluteSide);

    // Búa đập lộ thiên phía sau (kéo ra sau khi nạp từng viên)
    const hammer = makeBoxMesh(0.026, 0.055, 0.055, darkMetal);
    hammer.position.set(0, 0.135, 0.085);
    hammer.rotation.x = -0.35;

    // Nòng dài hạng nặng + thanh dưới nòng
    const barrelMain = makeBoxMesh(0.064, 0.068, 0.36, chromeMetal);
    barrelMain.position.set(0, 0.092, -0.36);

    const underLug = makeBoxMesh(0.048, 0.042, 0.32, midMetal);
    underLug.position.set(0, 0.038, -0.34);

    const frontSight = makeBoxMesh(0.022, 0.038, 0.045, sightRed);
    frontSight.position.set(0, 0.140, -0.51);

    const triggerGuard = makeBoxMesh(0.026, 0.048, 0.095, darkMetal);
    triggerGuard.position.set(0, -0.022, -0.04);

    // Báng gỗ cong đặc trưng của súng lục quay
    const woodGrip = makeBoxMesh(0.072, 0.22, 0.098, woodMat);
    woodGrip.position.set(0, -0.09, 0.085);
    woodGrip.rotation.x = -0.38;

    muzzlePoint.position.set(0, 0.092, -0.56);
    group.add(
      frameBack,
      topStrap,
      actionGroup,
      hammer,
      barrelMain,
      underLug,
      frontSight,
      triggerGuard,
      woodGrip,
      magGroup,
      muzzlePoint
    );
  } else if (weaponId === 'spectre') {
    const body = makeBoxMesh(0.095, 0.125, 0.44, darkMetal);
    body.position.set(0, 0.05, -0.10);

    const railTop = makeBoxMesh(0.055, 0.022, 0.34, midMetal);
    railTop.position.set(0, 0.122, -0.10);

    const holo = makeBoxMesh(0.058, 0.055, 0.09, darkPolymer);
    holo.position.set(0, 0.155, -0.08);
    const holoGlass = makeBoxMesh(0.042, 0.032, 0.02, lensMat);
    holoGlass.position.set(0, 0.158, -0.09);

    const stockArm = makeBoxMesh(0.042, 0.045, 0.28, midMetal);
    stockArm.position.set(0, 0.06, 0.24);
    const stockPad = makeBoxMesh(0.062, 0.12, 0.04, darkPolymer);
    stockPad.position.set(0, 0.02, 0.38);

    const grip = makeBoxMesh(0.072, 0.19, 0.085, darkPolymer);
    grip.position.set(0, -0.09, 0.05);
    grip.rotation.x = -0.22;

    const suppressor = makeBoxMesh(0.076, 0.076, 0.34, darkPolymer);
    suppressor.position.set(0, 0.058, -0.49);
    const supRing = makeBoxMesh(0.082, 0.082, 0.05, midMetal);
    supRing.position.set(0, 0.058, -0.36);

    const mag = makeBoxMesh(0.058, 0.29, 0.082, midMetal);
    mag.position.set(0, -0.145, -0.16);
    mag.rotation.x = 0.08;
    magGroup.add(mag);

    muzzlePoint.position.set(0, 0.058, -0.68);
    group.add(
      body,
      railTop,
      holo,
      holoGlass,
      stockArm,
      stockPad,
      grip,
      suppressor,
      supRing,
      magGroup,
      muzzlePoint
    );
  } else if (weaponId === 'phantom') {
    const body = makeBoxMesh(0.102, 0.138, 0.54, darkPolymer);
    body.position.set(0, 0.05, -0.08);

    const rail = makeBoxMesh(0.062, 0.024, 0.58, midMetal);
    rail.position.set(0, 0.128, -0.22);

    const handguard = makeBoxMesh(0.096, 0.105, 0.34, darkMetal);
    handguard.position.set(0, 0.048, -0.46);

    const stock = makeBoxMesh(0.082, 0.14, 0.32, darkPolymer);
    stock.position.set(0, 0.02, 0.33);

    const grip = makeBoxMesh(0.076, 0.20, 0.088, darkPolymer);
    grip.position.set(0, -0.10, 0.08);
    grip.rotation.x = -0.28;

    const holoFrame = makeBoxMesh(0.072, 0.068, 0.12, midMetal);
    holoFrame.position.set(0, 0.165, -0.04);
    const holoGlass = makeBoxMesh(0.052, 0.042, 0.02, lensMat);
    holoGlass.position.set(0, 0.168, -0.04);

    const silencer = makeBoxMesh(0.074, 0.074, 0.38, darkMetal);
    silencer.position.set(0, 0.055, -0.82);
    const silencerTip = makeBoxMesh(0.078, 0.078, 0.04, midMetal);
    silencerTip.position.set(0, 0.055, -0.99);

    const mag = makeBoxMesh(0.068, 0.28, 0.108, midMetal);
    mag.position.set(0, -0.14, -0.16);
    mag.rotation.x = 0.18;
    magGroup.add(mag);

    muzzlePoint.position.set(0, 0.055, -1.04);
    group.add(
      body,
      rail,
      handguard,
      stock,
      grip,
      holoFrame,
      holoGlass,
      silencer,
      silencerTip,
      magGroup,
      muzzlePoint
    );
  } else if (weaponId === 'odin') {
    const body = makeBoxMesh(0.15, 0.18, 0.62, darkMetal);
    body.position.set(0, 0.05, -0.10);

    const shroud = makeBoxMesh(0.135, 0.135, 0.46, midMetal);
    shroud.position.set(0, 0.06, -0.58);

    const barrelTop = makeBoxMesh(0.055, 0.055, 0.36, chromeMetal);
    barrelTop.position.set(0, 0.072, -0.93);
    const barrelBot = makeBoxMesh(0.048, 0.048, 0.34, darkMetal);
    barrelBot.position.set(0, 0.025, -0.91);

    const carryHandle = makeBoxMesh(0.065, 0.065, 0.28, darkPolymer);
    carryHandle.position.set(0, 0.175, -0.12);

    const heavyStock = makeBoxMesh(0.11, 0.16, 0.34, darkPolymer);
    heavyStock.position.set(0, 0.02, 0.36);

    const grip = makeBoxMesh(0.085, 0.21, 0.095, darkPolymer);
    grip.position.set(0, -0.11, 0.08);
    grip.rotation.x = -0.25;

    const ammoBox = makeBoxMesh(
      0.22,
      0.24,
      0.22,
      createClothMaterial('#365314', { roughness: 0.7 })
    );
    ammoBox.position.set(-0.03, -0.14, -0.20);
    const ammoBelt = makeBoxMesh(0.06, 0.10, 0.09, brassMat);
    ammoBelt.position.set(0.07, -0.02, -0.20);
    magGroup.add(ammoBox, ammoBelt);

    muzzlePoint.position.set(0, 0.06, -1.14);
    group.add(
      body,
      shroud,
      barrelTop,
      barrelBot,
      carryHandle,
      heavyStock,
      grip,
      magGroup,
      muzzlePoint
    );
  } else if (weaponId === 'scout') {
    // SCOUT (SSG-08): Súng ngắm nhẹ thân xám xanh thanh mảnh, nòng mảnh dài, ống ngắm gọn
    const scoutChassis = createClothMaterial('#334155', { roughness: 0.52, metalness: 0.28 });
    const body = makeBoxMesh(0.088, 0.11, 0.56, scoutChassis);
    body.position.set(0, 0.04, -0.05);

    const stock = makeBoxMesh(0.076, 0.12, 0.34, darkPolymer);
    stock.position.set(0, 0.015, 0.36);

    const grip = makeBoxMesh(0.068, 0.18, 0.08, darkPolymer);
    grip.position.set(0, -0.09, 0.08);
    grip.rotation.x = -0.25;

    const slimBarrel = makeBoxMesh(0.042, 0.042, 0.74, chromeMetal);
    slimBarrel.position.set(0, 0.06, -0.68);

    const flashHider = makeBoxMesh(0.058, 0.058, 0.09, darkMetal);
    flashHider.position.set(0, 0.06, -1.07);

    const boltHandle = makeBoxMesh(0.076, 0.024, 0.024, chromeMetal);
    boltHandle.position.set(0.06, 0.075, 0.02);
    actionGroup.add(boltHandle);

    const scopeMountF = makeBoxMesh(0.034, 0.045, 0.036, darkPolymer);
    scopeMountF.position.set(0, 0.115, -0.15);
    const scopeMountB = makeBoxMesh(0.034, 0.045, 0.036, darkPolymer);
    scopeMountB.position.set(0, 0.115, 0.04);

    const scopeTube = makeBoxMesh(0.058, 0.058, 0.36, midMetal);
    scopeTube.position.set(0, 0.16, -0.06);
    const scopeBell = makeBoxMesh(0.078, 0.078, 0.10, darkMetal);
    scopeBell.position.set(0, 0.16, -0.26);
    const scopeLens = makeBoxMesh(0.062, 0.062, 0.02, lensMat);
    scopeLens.position.set(0, 0.16, -0.315);

    const mag = makeBoxMesh(0.062, 0.16, 0.11, darkMetal);
    mag.position.set(0, -0.085, -0.14);
    magGroup.add(mag);

    muzzlePoint.position.set(0, 0.06, -1.14);
    group.add(
      body,
      stock,
      grip,
      slimBarrel,
      flashHider,
      actionGroup,
      scopeMountF,
      scopeMountB,
      scopeTube,
      scopeBell,
      scopeLens,
      magGroup,
      muzzlePoint
    );
  } else if (weaponId === 'operator') {
    const body = makeBoxMesh(0.11, 0.14, 0.62, createClothMaterial('#14532d', { roughness: 0.58 }));
    body.position.set(0, 0.04, -0.06);

    const stock = makeBoxMesh(0.092, 0.15, 0.36, darkPolymer);
    stock.position.set(0, 0.01, 0.38);

    const cheekRest = makeBoxMesh(0.098, 0.04, 0.18, midMetal);
    cheekRest.position.set(0, 0.095, 0.32);

    const grip = makeBoxMesh(0.078, 0.20, 0.088, darkPolymer);
    grip.position.set(0, -0.10, 0.08);
    grip.rotation.x = -0.26;

    const longBarrel = makeBoxMesh(0.055, 0.055, 0.88, darkMetal);
    longBarrel.position.set(0, 0.06, -0.78);

    const muzzleBrake = makeBoxMesh(0.092, 0.076, 0.12, midMetal);
    muzzleBrake.position.set(0, 0.06, -1.25);

    const boltHandle = makeBoxMesh(0.085, 0.028, 0.028, chromeMetal);
    boltHandle.position.set(0.07, 0.08, 0.02);
    actionGroup.add(boltHandle);

    const scopeMountF = makeBoxMesh(0.04, 0.05, 0.04, darkPolymer);
    scopeMountF.position.set(0, 0.13, -0.18);
    const scopeMountB = makeBoxMesh(0.04, 0.05, 0.04, darkPolymer);
    scopeMountB.position.set(0, 0.13, 0.04);

    const scopeTube = makeBoxMesh(0.070, 0.070, 0.44, darkMetal);
    scopeTube.position.set(0, 0.18, -0.08);
    const scopeBell = makeBoxMesh(0.096, 0.096, 0.12, midMetal);
    scopeBell.position.set(0, 0.18, -0.32);
    const scopeLens = makeBoxMesh(0.076, 0.076, 0.02, lensMat);
    scopeLens.position.set(0, 0.18, -0.385);

    const mag = makeBoxMesh(0.074, 0.15, 0.14, darkMetal);
    mag.position.set(0, -0.09, -0.16);
    magGroup.add(mag);

    muzzlePoint.position.set(0, 0.06, -1.34);
    group.add(
      body,
      stock,
      cheekRest,
      grip,
      longBarrel,
      muzzleBrake,
      actionGroup,
      scopeMountF,
      scopeMountB,
      scopeTube,
      scopeBell,
      scopeLens,
      magGroup,
      muzzlePoint
    );
  } else {
    // VANDAL / AK-47: Báng gỗ + ốp lót gỗ nâu nổi bật + băng đạn cong + đầu ruồi
    const receiver = makeBoxMesh(0.108, 0.14, 0.50, darkMetal);
    receiver.position.set(0, 0.04, -0.06);

    const dustCover = makeBoxMesh(0.092, 0.048, 0.44, midMetal);
    dustCover.position.set(0, 0.13, -0.05);

    const stockMain = makeBoxMesh(0.088, 0.135, 0.34, woodMat);
    stockMain.position.set(0, 0.01, 0.33);
    stockMain.rotation.x = 0.10;

    const stockPad = makeBoxMesh(0.092, 0.16, 0.04, darkMetal);
    stockPad.position.set(0, -0.01, 0.50);

    const pistolGrip = makeBoxMesh(0.078, 0.20, 0.088, gripWoodMat);
    pistolGrip.position.set(0, -0.10, 0.07);
    pistolGrip.rotation.x = -0.28;

    const handguard = makeBoxMesh(0.112, 0.12, 0.34, woodMat);
    handguard.position.set(0, 0.04, -0.45);

    const gasTube = makeBoxMesh(0.062, 0.055, 0.30, midMetal);
    gasTube.position.set(0, 0.12, -0.44);

    const barrel = makeBoxMesh(0.052, 0.052, 0.50, darkMetal);
    barrel.position.set(0, 0.055, -0.78);

    const frontSight = makeBoxMesh(0.036, 0.095, 0.04, midMetal);
    frontSight.position.set(0, 0.11, -0.96);

    const muzzleBrake = makeBoxMesh(0.072, 0.072, 0.08, midMetal);
    muzzleBrake.position.set(0, 0.055, -1.05);

    const magTop = makeBoxMesh(0.072, 0.20, 0.118, midMetal);
    magTop.position.set(0, -0.11, -0.14);
    magTop.rotation.x = 0.18;

    const magBottom = makeBoxMesh(0.070, 0.18, 0.112, midMetal);
    magBottom.position.set(0, -0.27, -0.19);
    magBottom.rotation.x = 0.42;
    magGroup.add(magTop, magBottom);

    muzzlePoint.position.set(0, 0.055, -1.11);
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
    actionGroup,
    dispose() {
      disposeGroupResources(group);
    }
  };
}

export function buildAK47Part(): WeaponBuild {
  return buildWeaponPart('vandal');
}
