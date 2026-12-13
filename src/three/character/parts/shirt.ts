import * as THREE from 'three';
import { createClothMaterial, disposeGroupResources, makeBoxMesh } from '../materials';
import type { ShirtBuild, ShirtStyleId } from '../types';

/**
 * Tạo áo & tay áo rời để gắn vào upperBody, leftArmPivot và rightArmPivot.
 * Thân cơ sở: 0.76 x 0.90 x 0.44 (tâm y=0.45).
 * Tay cơ sở: 0.24 x 0.72 x 0.24 (tâm y=-0.34).
 */
export function buildShirtPart(
  style: ShirtStyleId,
  shirtColor: string,
  accentColor: string
): ShirtBuild {
  const torsoGroup = new THREE.Group();
  const leftSleeveGroup = new THREE.Group();
  const rightSleeveGroup = new THREE.Group();

  const mainMat = createClothMaterial(shirtColor, {
    roughness: style === 'armor' ? 0.36 : 0.68,
    metalness: style === 'armor' ? 0.35 : 0.05
  });
  const accentMat = createClothMaterial(accentColor, {
    roughness: style === 'armor' ? 0.32 : 0.6,
    metalness: style === 'armor' ? 0.4 : 0.05
  });
  const darkMat = createClothMaterial('#0f172a', { roughness: 0.7 });
  const innerTeeMat = createClothMaterial('#f8fafc', { roughness: 0.75 });

  if (style === 'tshirt') {
    const body = makeBoxMesh(0.80, 0.91, 0.48, mainMat);
    body.position.y = 0.455;

    const chestStripe = makeBoxMesh(0.82, 0.16, 0.50, accentMat);
    chestStripe.position.y = 0.58;

    const collar = makeBoxMesh(0.36, 0.06, 0.36, accentMat);
    collar.position.y = 0.91;

    const sleeveL = makeBoxMesh(0.28, 0.32, 0.28, mainMat);
    sleeveL.position.y = -0.14;
    const sleeveR = makeBoxMesh(0.28, 0.32, 0.28, mainMat);
    sleeveR.position.y = -0.14;

    torsoGroup.add(body, chestStripe, collar);
    leftSleeveGroup.add(sleeveL);
    rightSleeveGroup.add(sleeveR);
  } else if (style === 'hoodie') {
    const body = makeBoxMesh(0.82, 0.93, 0.50, mainMat);
    body.position.y = 0.46;

    // Túi trước (-Z)
    const pocket = makeBoxMesh(0.56, 0.26, 0.06, accentMat);
    pocket.position.set(0, 0.22, -0.26);

    // Dây áo (-Z)
    const drawL = makeBoxMesh(0.04, 0.26, 0.04, innerTeeMat);
    drawL.position.set(-0.12, 0.72, -0.26);
    const drawR = makeBoxMesh(0.04, 0.26, 0.04, innerTeeMat);
    drawR.position.set(0.12, 0.72, -0.26);

    // Mũ trùm xếp phía sau gáy (+Z) - nhìn cực rõ ở góc camera TPS!
    const backHood = makeBoxMesh(0.68, 0.30, 0.24, accentMat);
    backHood.position.set(0, 0.86, 0.28);
    backHood.rotation.x = -0.22;

    const sleeveL = makeBoxMesh(0.29, 0.56, 0.29, mainMat);
    sleeveL.position.y = -0.26;
    const cuffL = makeBoxMesh(0.30, 0.10, 0.30, accentMat);
    cuffL.position.y = -0.58;

    const sleeveR = makeBoxMesh(0.29, 0.56, 0.29, mainMat);
    sleeveR.position.y = -0.26;
    const cuffR = makeBoxMesh(0.30, 0.10, 0.30, accentMat);
    cuffR.position.y = -0.58;

    torsoGroup.add(body, pocket, drawL, drawR, backHood);
    leftSleeveGroup.add(sleeveL, cuffL);
    rightSleeveGroup.add(sleeveR, cuffR);
  } else if (style === 'jacket') {
    // Áo trong sáng màu (nhỏ hơn lớp áo khoác ở mọi chiều để không trùng mặt)
    const innerShirt = makeBoxMesh(0.78, 0.88, 0.46, innerTeeMat);
    innerShirt.position.y = 0.45;

    // Thân áo khoác phía sau (+Z) và hai vạt mở trước (-Z), tách khoảng hở Z=[0.01..0.02]
    const backPanel = makeBoxMesh(0.84, 0.92, 0.24, mainMat);
    backPanel.position.set(0, 0.46, 0.14);

    const lapelL = makeBoxMesh(0.26, 0.91, 0.26, mainMat);
    lapelL.position.set(-0.285, 0.46, -0.12);
    const lapelR = makeBoxMesh(0.26, 0.91, 0.26, mainMat);
    lapelR.position.set(0.285, 0.46, -0.12);

    // Cổ áo & sọc lưng nổi bật cho góc TPS
    const collarBack = makeBoxMesh(0.68, 0.14, 0.18, accentMat);
    collarBack.position.set(0, 0.95, 0.16);
    const backStripe = makeBoxMesh(0.24, 0.62, 0.04, accentMat);
    backStripe.position.set(0, 0.48, 0.28);

    const sleeveL = makeBoxMesh(0.29, 0.56, 0.29, mainMat);
    sleeveL.position.y = -0.26;
    const bandL = makeBoxMesh(0.30, 0.10, 0.30, accentMat);
    bandL.position.y = -0.45;

    const sleeveR = makeBoxMesh(0.29, 0.56, 0.29, mainMat);
    sleeveR.position.y = -0.26;
    const bandR = makeBoxMesh(0.30, 0.10, 0.30, accentMat);
    bandR.position.y = -0.45;

    torsoGroup.add(innerShirt, backPanel, lapelL, lapelR, collarBack, backStripe);
    leftSleeveGroup.add(sleeveL, bandL);
    rightSleeveGroup.add(sleeveR, bandR);
  } else if (style === 'armor') {
    const underSuit = makeBoxMesh(0.78, 0.88, 0.46, darkMat);
    underSuit.position.y = 0.45;

    const chestPlate = makeBoxMesh(0.84, 0.56, 0.52, mainMat);
    chestPlate.position.y = 0.58;

    const coreTrim = makeBoxMesh(0.46, 0.34, 0.55, accentMat);
    coreTrim.position.y = 0.62;

    const belt = makeBoxMesh(0.83, 0.16, 0.50, darkMat);
    belt.position.y = 0.14;
    const buckle = makeBoxMesh(0.20, 0.18, 0.52, accentMat);
    buckle.position.y = 0.14;

    // Cầu vai hai bên
    const pauldronL = makeBoxMesh(0.34, 0.28, 0.36, accentMat);
    pauldronL.position.y = -0.06;
    const armGuardL = makeBoxMesh(0.27, 0.28, 0.27, mainMat);
    armGuardL.position.y = -0.44;

    const pauldronR = makeBoxMesh(0.34, 0.28, 0.36, accentMat);
    pauldronR.position.y = -0.06;
    const armGuardR = makeBoxMesh(0.27, 0.28, 0.27, mainMat);
    armGuardR.position.y = -0.44;

    torsoGroup.add(underSuit, chestPlate, coreTrim, belt, buckle);
    leftSleeveGroup.add(pauldronL, armGuardL);
    rightSleeveGroup.add(pauldronR, armGuardR);
  } else if (style === 'tank') {
    const body = makeBoxMesh(0.79, 0.90, 0.47, mainMat);
    body.position.y = 0.45;

    const numberPatch = makeBoxMesh(0.38, 0.38, 0.50, accentMat);
    numberPatch.position.y = 0.54;

    const trimTop = makeBoxMesh(0.80, 0.08, 0.48, accentMat);
    trimTop.position.y = 0.87;

    // Áo ba lỗ: không tạo tay áo, chỉ có vòng tay thể thao nhỏ
    const wristL = makeBoxMesh(0.26, 0.10, 0.26, accentMat);
    wristL.position.y = -0.52;
    const wristR = makeBoxMesh(0.26, 0.10, 0.26, accentMat);
    wristR.position.y = -0.52;

    torsoGroup.add(body, numberPatch, trimTop);
    leftSleeveGroup.add(wristL);
    rightSleeveGroup.add(wristR);
  }

  return {
    torsoGroup,
    leftSleeveGroup,
    rightSleeveGroup,
    dispose() {
      disposeGroupResources(torsoGroup);
      disposeGroupResources(leftSleeveGroup);
      disposeGroupResources(rightSleeveGroup);
    }
  };
}
