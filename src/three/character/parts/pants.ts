import * as THREE from 'three';
import { createClothMaterial, disposeGroupResources, makeBoxMesh } from '../materials';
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
      const shortLeg = makeBoxMesh(0.32, 0.36, 0.34, pantsMat);
      shortLeg.position.y = -0.18;
      target.add(shortLeg);
    } else if (style === 'jeans') {
      const legCloth = makeBoxMesh(0.31, 0.70, 0.33, pantsMat);
      legCloth.position.y = -0.35;
      const cuff = makeBoxMesh(0.32, 0.08, 0.34, trimMat);
      cuff.position.y = -0.66;
      target.add(legCloth, cuff);
    } else if (style === 'cargo') {
      const legCloth = makeBoxMesh(0.32, 0.70, 0.34, pantsMat);
      legCloth.position.y = -0.35;
      const pocket = makeBoxMesh(0.08, 0.22, 0.22, trimMat);
      pocket.position.set(sideSign * 0.17, -0.34, 0);
      target.add(legCloth, pocket);
    } else if (style === 'trackpants') {
      const legCloth = makeBoxMesh(0.31, 0.70, 0.33, pantsMat);
      legCloth.position.y = -0.35;
      const stripe = makeBoxMesh(0.04, 0.68, 0.10, soleMat);
      stripe.position.set(sideSign * 0.16, -0.35, 0);
      target.add(legCloth, stripe);
    } else if (style === 'greaves') {
      const thigh = makeBoxMesh(0.31, 0.35, 0.33, pantsMat);
      thigh.position.y = -0.175;
      const shinPlate = makeBoxMesh(0.34, 0.36, 0.36, trimMat);
      shinPlate.position.y = -0.53;
      const kneeGuard = makeBoxMesh(0.24, 0.14, 0.08, soleMat);
      kneeGuard.position.set(0, -0.36, -0.19);
      target.add(thigh, shinPlate, kneeGuard);
    }

    // Giày hướng mũi về -Z (phía trước)
    const shoeUpper = makeBoxMesh(0.32, 0.13, 0.38, shoeMat);
    shoeUpper.position.set(0, -0.765, -0.03);
    const shoeSole = makeBoxMesh(0.33, 0.04, 0.39, soleMat);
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
