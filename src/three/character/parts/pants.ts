import * as THREE from 'three';
import {
  createClothMaterial,
  disposeGroupResources,
  makeBoxMesh,
  makeCylinderMesh
} from '../materials';
import type { PantsBuild, PantsStyleId } from '../types';

/**
 * Tạo quần & giày rời gắn vào leftLegPivot và rightLegPivot.
 * Chân cơ sở: 0.28 x 0.72 x 0.30 (tâm y=-0.36, từ y=-0.72 tới y=0).
 * Giày nằm dưới đáy y=-0.78 (cao 0.16 -> chạm sàn tại y=-0.86).
 */
export function buildPantsPart(
  style: PantsStyleId,
  pantsColor: string,
  shoeColor: string
): PantsBuild {
  const leftLegGroup = new THREE.Group();
  const rightLegGroup = new THREE.Group();

  const isArmor = style === 'greaves';
  const pantsMat = createClothMaterial(pantsColor, {
    roughness: isArmor ? 0.38 : 0.72,
    metalness: isArmor ? 0.38 : 0.05
  });
  const shoeMat = createClothMaterial(shoeColor, { roughness: 0.55, metalness: 0.1 });
  const soleMat = createClothMaterial('#e2e8f0', { roughness: 0.6 });
  const trimMat = createClothMaterial(
    new THREE.Color(pantsColor).offsetHSL(0, 0, 0.18).getStyle(),
    { roughness: 0.5 }
  );

  function populateLeg(target: THREE.Group, sideSign: -1 | 1) {
    if (style === 'shorts') {
      const shortLeg = makeCylinderMesh(0.165, 0.16, 0.36, pantsMat, 12);
      shortLeg.position.y = -0.18;
      target.add(shortLeg);
    } else if (style === 'jeans') {
      const legCloth = makeCylinderMesh(0.16, 0.145, 0.70, pantsMat, 12);
      legCloth.position.y = -0.35;
      const cuff = makeCylinderMesh(0.152, 0.152, 0.08, trimMat, 12);
      cuff.position.y = -0.66;
      target.add(legCloth, cuff);
    } else if (style === 'cargo') {
      const legCloth = makeCylinderMesh(0.165, 0.15, 0.70, pantsMat, 12);
      legCloth.position.y = -0.35;
      const pocket = makeBoxMesh(0.06, 0.22, 0.18, trimMat);
      pocket.position.set(sideSign * 0.16, -0.34, 0);
      target.add(legCloth, pocket);
    } else if (style === 'trackpants') {
      const legCloth = makeCylinderMesh(0.16, 0.145, 0.70, pantsMat, 12);
      legCloth.position.y = -0.35;
      const stripe = makeBoxMesh(0.04, 0.68, 0.08, soleMat);
      stripe.position.set(sideSign * 0.155, -0.35, 0);
      target.add(legCloth, stripe);
    } else if (style === 'greaves') {
      const thigh = makeCylinderMesh(0.16, 0.15, 0.35, pantsMat, 12);
      thigh.position.y = -0.175;
      const shinPlate = makeCylinderMesh(0.172, 0.158, 0.36, trimMat, 12);
      shinPlate.position.y = -0.53;
      const kneeGuard = makeBoxMesh(0.18, 0.14, 0.07, soleMat);
      kneeGuard.position.set(0, -0.36, -0.17);
      target.add(thigh, shinPlate, kneeGuard);
    }

    // Giày bo tròn hướng mũi về -Z (phía trước)
    const shoeUpper = makeCylinderMesh(0.15, 0.16, 0.13, shoeMat, 12);
    shoeUpper.scale.set(1.0, 1.0, 1.25);
    shoeUpper.position.set(0, -0.765, -0.03);
    const shoeSole = makeCylinderMesh(0.16, 0.165, 0.04, soleMat, 12);
    shoeSole.scale.set(1.0, 1.0, 1.28);
    shoeSole.position.set(0, -0.84, -0.03);

    target.add(shoeUpper, shoeSole);
  }

  populateLeg(leftLegGroup, -1);
  populateLeg(rightLegGroup, 1);

  return {
    leftLegGroup,
    rightLegGroup,
    dispose() {
      disposeGroupResources(leftLegGroup);
      disposeGroupResources(rightLegGroup);
    }
  };
}
