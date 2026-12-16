import * as THREE from 'three';
import {
  createClothMaterial,
  disposeGroupResources,
  makeBoxMesh,
  makeCylinderMesh
} from '../materials';
import type { ShirtBuild, ShirtStyleId } from '../types';

function makeTorsoCylinder(
  rTop: number,
  rBot: number,
  h: number,
  mat: THREE.Material
): THREE.Mesh {
  const m = makeCylinderMesh(rTop, rBot, h, mat, 16);
  m.scale.set(1.06, 1, 0.70);
  return m;
}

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
    const body = makeTorsoCylinder(0.39, 0.35, 0.91, mainMat);
    body.position.y = 0.455;

    const chestStripe = makeTorsoCylinder(0.402, 0.396, 0.16, accentMat);
    chestStripe.position.y = 0.58;

    const collar = makeCylinderMesh(0.20, 0.21, 0.06, accentMat, 14);
    collar.position.y = 0.91;

    const sleeveL = makeCylinderMesh(0.145, 0.135, 0.32, mainMat, 12);
    sleeveL.position.y = -0.14;
    const sleeveR = makeCylinderMesh(0.145, 0.135, 0.32, mainMat, 12);
    sleeveR.position.y = -0.14;

    torsoGroup.add(body, chestStripe, collar);
    leftSleeveGroup.add(sleeveL);
    rightSleeveGroup.add(sleeveR);
  } else if (style === 'hoodie') {
    const body = makeTorsoCylinder(0.40, 0.37, 0.93, mainMat);
    body.position.y = 0.46;

    // Túi trước (-Z)
    const pocket = makeBoxMesh(0.46, 0.24, 0.08, accentMat);
    pocket.position.set(0, 0.22, -0.25);

    // Dây áo (-Z)
    const drawL = makeCylinderMesh(0.018, 0.018, 0.26, innerTeeMat, 8);
    drawL.position.set(-0.11, 0.72, -0.26);
    const drawR = makeCylinderMesh(0.018, 0.018, 0.26, innerTeeMat, 8);
    drawR.position.set(0.11, 0.72, -0.26);

    // Mũ trùm xếp phía sau gáy (+Z)
    const backHood = makeCylinderMesh(0.28, 0.32, 0.26, accentMat, 14);
    backHood.scale.set(1.05, 1, 0.65);
    backHood.position.set(0, 0.86, 0.25);
    backHood.rotation.x = -0.22;

    const sleeveL = makeCylinderMesh(0.15, 0.135, 0.56, mainMat, 12);
    sleeveL.position.y = -0.26;
    const cuffL = makeCylinderMesh(0.142, 0.142, 0.10, accentMat, 12);
    cuffL.position.y = -0.58;

    const sleeveR = makeCylinderMesh(0.15, 0.135, 0.56, mainMat, 12);
    sleeveR.position.y = -0.26;
    const cuffR = makeCylinderMesh(0.142, 0.142, 0.10, accentMat, 12);
    cuffR.position.y = -0.58;

    torsoGroup.add(body, pocket, drawL, drawR, backHood);
    leftSleeveGroup.add(sleeveL, cuffL);
    rightSleeveGroup.add(sleeveR, cuffR);
  } else if (style === 'jacket') {
    const innerShirt = makeTorsoCylinder(0.38, 0.34, 0.88, innerTeeMat);
    innerShirt.position.y = 0.45;

    const jacketShell = makeTorsoCylinder(0.41, 0.38, 0.92, mainMat);
    jacketShell.position.y = 0.46;

    const collarBack = makeCylinderMesh(0.24, 0.26, 0.14, accentMat, 14);
    collarBack.position.set(0, 0.94, 0.06);
    const backStripe = makeBoxMesh(0.22, 0.62, 0.05, accentMat);
    backStripe.position.set(0, 0.48, 0.27);

    const sleeveL = makeCylinderMesh(0.15, 0.135, 0.56, mainMat, 12);
    sleeveL.position.y = -0.26;
    const bandL = makeCylinderMesh(0.148, 0.148, 0.10, accentMat, 12);
    bandL.position.y = -0.45;

    const sleeveR = makeCylinderMesh(0.15, 0.135, 0.56, mainMat, 12);
    sleeveR.position.y = -0.26;
    const bandR = makeCylinderMesh(0.148, 0.148, 0.10, accentMat, 12);
    bandR.position.y = -0.45;

    torsoGroup.add(innerShirt, jacketShell, collarBack, backStripe);
    leftSleeveGroup.add(sleeveL, bandL);
    rightSleeveGroup.add(sleeveR, bandR);
  } else if (style === 'armor') {
    const underSuit = makeTorsoCylinder(0.38, 0.34, 0.88, darkMat);
    underSuit.position.y = 0.45;

    const chestPlate = makeTorsoCylinder(0.42, 0.39, 0.56, mainMat);
    chestPlate.position.y = 0.58;

    const coreTrim = makeTorsoCylinder(0.43, 0.41, 0.26, accentMat);
    coreTrim.position.y = 0.62;

    const belt = makeTorsoCylinder(0.405, 0.395, 0.16, darkMat);
    belt.position.y = 0.14;
    const buckle = makeBoxMesh(0.20, 0.18, 0.08, accentMat);
    buckle.position.set(0, 0.14, -0.26);

    const pauldronL = makeCylinderMesh(0.175, 0.165, 0.28, accentMat, 12);
    pauldronL.position.y = -0.06;
    const armGuardL = makeCylinderMesh(0.14, 0.13, 0.28, mainMat, 12);
    armGuardL.position.y = -0.44;

    const pauldronR = makeCylinderMesh(0.175, 0.165, 0.28, accentMat, 12);
    pauldronR.position.y = -0.06;
    const armGuardR = makeCylinderMesh(0.14, 0.13, 0.28, mainMat, 12);
    armGuardR.position.y = -0.44;

    torsoGroup.add(underSuit, chestPlate, coreTrim, belt, buckle);
    leftSleeveGroup.add(pauldronL, armGuardL);
    rightSleeveGroup.add(pauldronR, armGuardR);
  } else if (style === 'tank') {
    const body = makeTorsoCylinder(0.39, 0.35, 0.90, mainMat);
    body.position.y = 0.45;

    const numberPatch = makeTorsoCylinder(0.40, 0.39, 0.28, accentMat);
    numberPatch.position.y = 0.54;

    const trimTop = makeTorsoCylinder(0.398, 0.395, 0.08, accentMat);
    trimTop.position.y = 0.87;

    const wristL = makeCylinderMesh(0.135, 0.135, 0.10, accentMat, 12);
    wristL.position.y = -0.52;
    const wristR = makeCylinderMesh(0.135, 0.135, 0.10, accentMat, 12);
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
