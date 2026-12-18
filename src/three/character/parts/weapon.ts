import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { WeaponId } from '../../weapons/weaponConfigs';
import { createClothMaterial, disposeGroupResources, makeBoxMesh } from '../materials';
import type { ModularPartBuild } from '../types';

/** Cache BufferGeometry đã gộp theo (weaponId:slot) để dùng chung VRAM cho cả 19 bot. */
const weaponMergedGeoCache = new Map<string, THREE.BufferGeometry>();

/**
 * Gộp toàn bộ THREE.Mesh con trực tiếp (không đụng tới các Group con dùng cho animation nạp đạn)
 * thành duy nhất 1 Mesh dùng vertexColors (giảm ~20-25 draw calls/súng -> còn ~3-4 draw calls).
 */
function mergeDirectMeshes(
  container: THREE.Group,
  cacheKey: string,
  solidMat: THREE.MeshLambertMaterial,
  tempMaterials: Set<THREE.Material>
): void {
  const directMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < container.children.length; i++) {
    const ch = container.children[i];
    if (ch instanceof THREE.Mesh && !Array.isArray(ch.material)) {
      directMeshes.push(ch);
    }
  }
  if (directMeshes.length === 0) return;

  let merged = weaponMergedGeoCache.get(cacheKey);
  if (!merged) {
    const parts: THREE.BufferGeometry[] = [];
    for (const m of directMeshes) {
      m.updateMatrix();
      const raw = m.geometry;
      const geo = raw.index ? raw.toNonIndexed() : raw.clone();
      geo.applyMatrix4(m.matrix);
      if (!geo.attributes.normal) geo.computeVertexNormals();
      geo.deleteAttribute('uv');

      const mat = m.material as THREE.MeshLambertMaterial | THREE.MeshBasicMaterial;
      const col = mat.color ? mat.color : new THREE.Color(0xffffff);
      const count = geo.attributes.position.count;
      const colors = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        colors[i * 3] = col.r;
        colors[i * 3 + 1] = col.g;
        colors[i * 3 + 2] = col.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      parts.push(geo);
    }
    const built = parts.length === 1 ? parts[0] : mergeGeometries(parts, false);
    if (parts.length > 1) {
      for (const p of parts) p.dispose();
    }
    if (!built) return;
    built.computeBoundingSphere();
    built.computeBoundingBox();
    built.userData.shared = true;
    weaponMergedGeoCache.set(cacheKey, built);
    merged = built;
  }

  for (const m of directMeshes) {
    container.remove(m);
    if (!m.geometry.userData?.shared) m.geometry.dispose();
    if (!Array.isArray(m.material)) tempMaterials.add(m.material);
  }

  const combined = new THREE.Mesh(merged, solidMat);
  combined.castShadow = false;
  combined.receiveShadow = false;
  container.add(combined);
}

export interface WeaponBuild extends ModularPartBuild {
  group: THREE.Group;
  muzzlePoint: THREE.Object3D;
  magGroup: THREE.Group;
  /** Băng đạn mới / vòng đạn mới cho hoạt ảnh nạp đạn */
  spareMagGroup?: THREE.Group;
  /** Bộ phận xoay/kéo riêng cho súng lục quay (cylinder), súng nhắm (bolt), khóa nòng súng trường/LMG, hoặc thanh trượt súng ngắn */
  actionGroup?: THREE.Group;
  /** Trục bung ổ quay sang trái cho súng lục quay (eagle) */
  cylinderPivot?: THREE.Group;
  /** Chốt mở ổ đạn bên trái khung súng lục quay */
  latchGroup?: THREE.Group;
  /** Búa đập lộ thiên phía sau súng lục quay */
  hammerGroup?: THREE.Group;
  /** 6 vỏ đạn cũ rơi ra khi ngửa mũi súng lục quay */
  spentShellsGroup?: THREE.Group;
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
  const spareMagGroup = new THREE.Group();
  spareMagGroup.visible = false;
  const actionGroup = new THREE.Group();
  const muzzlePoint = new THREE.Object3D();
  let cylinderPivot: THREE.Group | undefined;
  let latchGroup: THREE.Group | undefined;
  let hammerGroup: THREE.Group | undefined;
  let spentShellsGroup: THREE.Group | undefined;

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
    // CLASSIC: Nhỏ gọn, toàn thân đen tuyền, thanh trượt tách rời để kéo chốt
    const slide = makeBoxMesh(0.066, 0.062, 0.32, jetBlack);
    slide.position.set(0, 0.068, -0.11);

    const slideTopRib = makeBoxMesh(0.052, 0.014, 0.30, darkMetal);
    slideTopRib.position.set(0, 0.104, -0.11);

    const sightR = makeBoxMesh(0.042, 0.020, 0.022, midMetal);
    sightR.position.set(0, 0.115, 0.035);
    const sightF = makeBoxMesh(0.018, 0.022, 0.022, sightRed);
    sightF.position.set(0, 0.115, -0.25);
    actionGroup.add(slide, slideTopRib, sightR, sightF);

    // Nòng trong lộ ra khi kéo thanh trượt về sau
    const innerBarrel = makeBoxMesh(0.036, 0.036, 0.24, midMetal);
    innerBarrel.position.set(0, 0.064, -0.14);

    const frame = makeBoxMesh(0.060, 0.042, 0.29, darkPolymer);
    frame.position.set(0, 0.018, -0.10);

    const triggerGuard = makeBoxMesh(0.026, 0.045, 0.085, darkPolymer);
    triggerGuard.position.set(0, -0.022, -0.05);

    const grip = makeBoxMesh(0.062, 0.19, 0.082, jetBlack);
    grip.position.set(0, -0.085, 0.03);
    grip.rotation.x = -0.22;

    const magPad = makeBoxMesh(0.054, 0.16, 0.066, darkMetal);
    magPad.position.set(0, -0.095, 0.032);
    magPad.rotation.x = -0.22;
    magGroup.add(magPad);

    const spareMagPad = makeBoxMesh(0.054, 0.16, 0.066, darkMetal);
    spareMagPad.position.set(0, -0.095, 0.032);
    spareMagPad.rotation.x = -0.22;
    const spareClassicRound = makeBoxMesh(0.028, 0.022, 0.052, brassMat);
    spareClassicRound.position.set(0, -0.008, 0.014);
    spareClassicRound.rotation.x = -0.22;
    spareMagGroup.add(spareMagPad, spareClassicRound);

    muzzlePoint.position.set(0, 0.068, -0.28);
    group.add(
      innerBarrel,
      frame,
      triggerGuard,
      grip,
      actionGroup,
      magGroup,
      spareMagGroup,
      muzzlePoint
    );
  } else if (weaponId === 'glock') {
    // GLOCK-18: Thân đen, nắm xám + thanh trượt xám tách rời để kéo chốt, ổ đạn dài 20 viên
    const slide = makeBoxMesh(0.076, 0.070, 0.38, greyMat);
    slide.position.set(0, 0.074, -0.13);

    // Khe thoát đạn màu đen trên thanh trượt xám
    const ejectionPort = makeBoxMesh(0.080, 0.026, 0.08, jetBlack);
    ejectionPort.position.set(0, 0.092, -0.10);

    const sightR = makeBoxMesh(0.048, 0.022, 0.026, jetBlack);
    sightR.position.set(0, 0.118, 0.04);
    const sightF = makeBoxMesh(0.020, 0.024, 0.026, sightGreen);
    sightF.position.set(0, 0.118, -0.30);
    actionGroup.add(slide, ejectionPort, sightR, sightF);

    // Nòng thép lộ ra khi kéo thanh trượt
    const innerBarrel = makeBoxMesh(0.040, 0.040, 0.29, darkMetal);
    innerBarrel.position.set(0, 0.070, -0.16);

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

    // Ổ đạn dài (Extended 20-round Mag) nhô dài hẳn ra khỏi tay nắm!
    const extendedMagBody = makeBoxMesh(0.056, 0.36, 0.072, jetBlack);
    extendedMagBody.position.set(0, -0.20, 0.062);
    extendedMagBody.rotation.x = -0.24;

    const extendedMagBase = makeBoxMesh(0.064, 0.036, 0.084, brassMat);
    extendedMagBase.position.set(0, -0.36, 0.102);
    extendedMagBase.rotation.x = -0.24;
    magGroup.add(extendedMagBody, extendedMagBase);

    const spareExtBody = makeBoxMesh(0.056, 0.36, 0.072, jetBlack);
    spareExtBody.position.set(0, -0.20, 0.062);
    spareExtBody.rotation.x = -0.24;
    const spareExtBase = makeBoxMesh(0.064, 0.036, 0.084, brassMat);
    spareExtBase.position.set(0, -0.36, 0.102);
    spareExtBase.rotation.x = -0.24;
    const spareGlockRound = makeBoxMesh(0.032, 0.022, 0.058, brassMat);
    spareGlockRound.position.set(0, -0.012, 0.016);
    spareGlockRound.rotation.x = -0.24;
    spareMagGroup.add(spareExtBody, spareExtBase, spareGlockRound);

    muzzlePoint.position.set(0, 0.074, -0.34);
    group.add(
      innerBarrel,
      lowerFrame,
      railUnder,
      triggerGuard,
      grip,
      actionGroup,
      magGroup,
      spareMagGroup,
      muzzlePoint
    );
  } else if (weaponId === 'eagle') {
    // LỤC QUAY 6 VIÊN (REVOLVER): Ổ quay bung sang trái, chốt mở ổ, búa đập, 6 vỏ đạn cũ & vòng đạn mới
    const frameBack = makeBoxMesh(0.076, 0.125, 0.18, midMetal);
    frameBack.position.set(0, 0.055, -0.01);

    const topStrap = makeBoxMesh(0.064, 0.032, 0.34, chromeMetal);
    topStrap.position.set(0, 0.125, -0.10);

    // Chốt khóa ổ đạn bên trái khung súng (kéo chốt sau)
    latchGroup = new THREE.Group();
    const latchKnob = makeBoxMesh(0.024, 0.032, 0.048, darkMetal);
    latchKnob.position.set(-0.046, 0.078, -0.015);
    latchGroup.add(latchKnob);

    // Trục xoay bung ổ đạn sang trái (-X) đặt tại cạnh dưới-trái khung súng
    cylinderPivot = new THREE.Group();
    cylinderPivot.position.set(-0.048, 0.012, -0.12);

    // Ổ quay 6 viên xoay quanh trục Z khi lên búa (tọa độ tương đối so với cylinderPivot)
    const cylinderCore = makeBoxMesh(0.115, 0.115, 0.145, chromeMetal);
    const fluteTop = makeBoxMesh(0.042, 0.126, 0.13, darkMetal);
    const fluteSide = makeBoxMesh(0.126, 0.042, 0.13, darkMetal);
    const ejectorRod = makeBoxMesh(0.022, 0.022, 0.12, midMetal);
    ejectorRod.position.set(0, 0, -0.11);
    actionGroup.position.set(0.048, 0.056, 0);
    actionGroup.add(cylinderCore, fluteTop, fluteSide, ejectorRod);
    cylinderPivot.add(actionGroup);

    // 6 vỏ đạn cũ nằm trong ổ quay (sẽ trượt tuột ra khi ngửa mũi súng lên trời)
    spentShellsGroup = new THREE.Group();
    spentShellsGroup.visible = false;
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const shell = makeBoxMesh(0.022, 0.022, 0.095, brassMat);
      shell.position.set(
        0.048 + Math.cos(ang) * 0.036,
        0.056 + Math.sin(ang) * 0.036,
        0.025
      );
      spentShellsGroup.add(shell);
    }
    cylinderPivot.add(spentShellsGroup);

    // Vòng đạn mới (Speedloader 6 viên) để nạp vào ổ quay đang mở
    const speedloaderRing = makeBoxMesh(0.106, 0.106, 0.036, darkPolymer);
    speedloaderRing.position.set(0, 0, 0.068);
    spareMagGroup.add(speedloaderRing);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const bullet = makeBoxMesh(0.022, 0.022, 0.092, brassMat);
      bullet.position.set(Math.cos(ang) * 0.036, Math.sin(ang) * 0.036, 0.005);
      spareMagGroup.add(bullet);
    }
    cylinderPivot.add(spareMagGroup);

    // Búa đập lộ thiên phía sau (xoay quanh trục khớp dưới-sau để kéo búa)
    hammerGroup = new THREE.Group();
    hammerGroup.position.set(0, 0.105, 0.072);
    const hammerSpur = makeBoxMesh(0.026, 0.058, 0.052, darkMetal);
    hammerSpur.position.set(0, 0.028, 0.012);
    hammerSpur.rotation.x = -0.35;
    hammerGroup.add(hammerSpur);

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
      latchGroup,
      cylinderPivot,
      hammerGroup,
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
    silencerTip.position.set(0, 0.055, -1.005);

    // Khe tiếp đạn (magwell) & cửa thoát vỏ đạn bên phải thân súng M4A1
    const magwell = makeBoxMesh(0.088, 0.056, 0.132, darkMetal);
    magwell.position.set(0, -0.022, -0.152);
    const ejectionPort = makeBoxMesh(0.012, 0.042, 0.145, jetBlack);
    ejectionPort.position.set(0.049, 0.074, -0.085);

    // Khóa nòng chữ T (Charging Handle) ở đuôi thân trên + bệ khóa nòng (Bolt Carrier) trượt về +Z
    const chargingStem = makeBoxMesh(0.028, 0.022, 0.145, midMetal);
    chargingStem.position.set(0, 0.122, 0.135);
    const chargingBar = makeBoxMesh(0.124, 0.026, 0.032, chromeMetal);
    chargingBar.position.set(0, 0.125, 0.205);
    const chargingLatchL = makeBoxMesh(0.028, 0.030, 0.044, darkMetal);
    chargingLatchL.position.set(-0.060, 0.125, 0.194);
    const boltCarrier = makeBoxMesh(0.016, 0.034, 0.122, chromeMetal);
    boltCarrier.position.set(0.052, 0.074, -0.085);
    actionGroup.add(chargingStem, chargingBar, chargingLatchL, boltCarrier);

    // Băng đạn hiện tại (sẽ được rút ra và rơi đi khi nạp đạn)
    const mag = makeBoxMesh(0.068, 0.28, 0.108, midMetal);
    mag.position.set(0, -0.14, -0.16);
    mag.rotation.x = 0.18;
    const magBase = makeBoxMesh(0.074, 0.026, 0.116, darkPolymer);
    magBase.position.set(0, -0.275, -0.184);
    magBase.rotation.x = 0.18;
    magGroup.add(mag, magBase);

    // Băng đạn mới (có viên đạn đồng vàng ở đỉnh để thấy rõ băng mới khi cầm cắm vào)
    const spareMag = makeBoxMesh(0.068, 0.28, 0.108, midMetal);
    spareMag.position.set(0, -0.14, -0.16);
    spareMag.rotation.x = 0.18;
    const spareMagBase = makeBoxMesh(0.074, 0.026, 0.116, darkPolymer);
    spareMagBase.position.set(0, -0.275, -0.184);
    spareMagBase.rotation.x = 0.18;
    const spareRound = makeBoxMesh(0.038, 0.026, 0.084, brassMat);
    spareRound.position.set(0, 0.008, -0.134);
    spareRound.rotation.x = 0.18;
    spareMagGroup.add(spareMag, spareMagBase, spareRound);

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
      magwell,
      ejectionPort,
      actionGroup,
      magGroup,
      spareMagGroup,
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

    const ammoBoxMat = createClothMaterial('#365314', { roughness: 0.7 });
    const ammoBox = makeBoxMesh(0.22, 0.24, 0.22, ammoBoxMat);
    ammoBox.position.set(-0.03, -0.14, -0.20);
    const ammoBelt = makeBoxMesh(0.06, 0.10, 0.09, brassMat);
    ammoBelt.position.set(0.07, -0.02, -0.20);
    magGroup.add(ammoBox, ammoBelt);

    // Hộp đạn mới + dây đạn đồng sáng cho hoạt ảnh nạp đạn M249
    const spareAmmoBox = makeBoxMesh(0.22, 0.24, 0.22, ammoBoxMat);
    spareAmmoBox.position.set(-0.03, -0.14, -0.20);
    const spareAmmoBelt = makeBoxMesh(0.06, 0.12, 0.095, brassMat);
    spareAmmoBelt.position.set(0.07, -0.01, -0.20);
    const spareAmmoCap = makeBoxMesh(0.20, 0.03, 0.20, darkMetal);
    spareAmmoCap.position.set(-0.03, -0.015, -0.20);
    spareMagGroup.add(spareAmmoBox, spareAmmoBelt, spareAmmoCap);

    // Rãnh khóa nòng & tay kéo khóa nòng bên phải thân súng M249
    const odinSlot = makeBoxMesh(0.016, 0.044, 0.25, jetBlack);
    odinSlot.position.set(0.074, 0.068, -0.08);
    const odinBoltCarrier = makeBoxMesh(0.020, 0.036, 0.15, chromeMetal);
    odinBoltCarrier.position.set(0.078, 0.068, -0.14);
    const odinHandleStem = makeBoxMesh(0.068, 0.024, 0.030, midMetal);
    odinHandleStem.position.set(0.108, 0.068, -0.17);
    const odinHandleKnob = makeBoxMesh(0.030, 0.046, 0.042, darkPolymer);
    odinHandleKnob.position.set(0.142, 0.068, -0.17);
    actionGroup.add(odinBoltCarrier, odinHandleStem, odinHandleKnob);

    muzzlePoint.position.set(0, 0.06, -1.14);
    group.add(
      body,
      shroud,
      barrelTop,
      barrelBot,
      carryHandle,
      heavyStock,
      grip,
      odinSlot,
      actionGroup,
      magGroup,
      spareMagGroup,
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

    // Rãnh trượt khóa nòng & buồng đạn bên phải thân súng AK-47
    const akEjectionSlot = makeBoxMesh(0.014, 0.048, 0.23, jetBlack);
    akEjectionSlot.position.set(0.051, 0.078, -0.095);

    // Bệ khóa nòng thép sáng + tay kéo khóa nòng móc cong đặc trưng bên phải AK-47
    const akBoltCarrier = makeBoxMesh(0.020, 0.040, 0.165, chromeMetal);
    akBoltCarrier.position.set(0.055, 0.078, -0.155);
    const akHandleArm = makeBoxMesh(0.076, 0.022, 0.028, chromeMetal);
    akHandleArm.position.set(0.090, 0.082, -0.190);
    const akHandleHook = makeBoxMesh(0.024, 0.042, 0.028, chromeMetal);
    akHandleHook.position.set(0.120, 0.098, -0.190);
    actionGroup.add(akBoltCarrier, akHandleArm, akHandleHook);

    // Băng đạn cong hiện tại (rút bẻ về trước và bỏ đi khi thay băng)
    const magTop = makeBoxMesh(0.072, 0.20, 0.118, midMetal);
    magTop.position.set(0, -0.11, -0.14);
    magTop.rotation.x = 0.18;

    const magBottom = makeBoxMesh(0.070, 0.18, 0.112, midMetal);
    magBottom.position.set(0, -0.27, -0.19);
    magBottom.rotation.x = 0.42;

    const magFloor = makeBoxMesh(0.076, 0.022, 0.122, darkMetal);
    magFloor.position.set(0, -0.355, -0.228);
    magFloor.rotation.x = 0.42;
    magGroup.add(magTop, magBottom, magFloor);

    // Băng đạn cong mới (có viên đạn đồng vàng trên miệng băng để phân biệt rõ khi cắm vào)
    const spareMagTop = makeBoxMesh(0.072, 0.20, 0.118, midMetal);
    spareMagTop.position.set(0, -0.11, -0.14);
    spareMagTop.rotation.x = 0.18;

    const spareMagBottom = makeBoxMesh(0.070, 0.18, 0.112, midMetal);
    spareMagBottom.position.set(0, -0.27, -0.19);
    spareMagBottom.rotation.x = 0.42;

    const spareMagFloor = makeBoxMesh(0.076, 0.022, 0.122, darkMetal);
    spareMagFloor.position.set(0, -0.355, -0.228);
    spareMagFloor.rotation.x = 0.42;

    const spareAkRound = makeBoxMesh(0.040, 0.026, 0.090, brassMat);
    spareAkRound.position.set(0, -0.002, -0.120);
    spareAkRound.rotation.x = 0.18;
    spareMagGroup.add(spareMagTop, spareMagBottom, spareMagFloor, spareAkRound);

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
      akEjectionSlot,
      actionGroup,
      magGroup,
      spareMagGroup,
      muzzlePoint
    );
  }

  // Gộp mesh tĩnh trong từng cụm (giữ nguyên toàn bộ Group con phục vụ animation nạp đạn & kéo khóa nòng)
  const solidMat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
  const tempMaterials = new Set<THREE.Material>([
    jetBlack,
    darkMetal,
    midMetal,
    greyMat,
    gripGrey,
    chromeMetal,
    darkPolymer,
    woodMat,
    gripWoodMat,
    brassMat,
    lensMat,
    sightGreen,
    sightRed
  ]);
  mergeDirectMeshes(group, `${weaponId}:body`, solidMat, tempMaterials);
  mergeDirectMeshes(magGroup, `${weaponId}:mag`, solidMat, tempMaterials);
  mergeDirectMeshes(spareMagGroup, `${weaponId}:spareMag`, solidMat, tempMaterials);
  mergeDirectMeshes(actionGroup, `${weaponId}:action`, solidMat, tempMaterials);
  if (cylinderPivot) mergeDirectMeshes(cylinderPivot, `${weaponId}:cyl`, solidMat, tempMaterials);
  if (latchGroup) mergeDirectMeshes(latchGroup, `${weaponId}:latch`, solidMat, tempMaterials);
  if (hammerGroup) mergeDirectMeshes(hammerGroup, `${weaponId}:hammer`, solidMat, tempMaterials);
  if (spentShellsGroup) {
    mergeDirectMeshes(spentShellsGroup, `${weaponId}:shells`, solidMat, tempMaterials);
  }
  tempMaterials.forEach((m) => m.dispose());

  return {
    group,
    muzzlePoint,
    magGroup,
    spareMagGroup,
    actionGroup,
    cylinderPivot,
    latchGroup,
    hammerGroup,
    spentShellsGroup,
    dispose() {
      disposeGroupResources(group);
    }
  };
}

export function buildAK47Part(): WeaponBuild {
  return buildWeaponPart('vandal');
}
