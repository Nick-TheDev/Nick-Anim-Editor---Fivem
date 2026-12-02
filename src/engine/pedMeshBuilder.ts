import * as THREE from 'three';
import type { BoneTransform, PedModelType } from '../types/animation';
import { SKELETONS, type BoneDef } from './gtaBones';

export interface BuiltPedRig {
  worldGroup: THREE.Group;
  bones: Map<string, THREE.Bone>;
  handles: Map<string, { group: THREE.Group; sprite: THREE.Sprite; def: BoneDef; baseScale: number }>;
  hitMeshes: THREE.Mesh[];
  bodyMaterials: THREE.MeshPhysicalMaterial[];
  dispose: () => void;
}

function createHandleTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  ctx.beginPath();
  ctx.arc(32, 32, 23, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.48)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(32, 32, 18, 0, Math.PI * 2);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4.5;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(32, 32, 7.5, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

interface SkinMeshAccumulator {
  positions: number[];
  indices: number[];
  skinIndices: number[];
  skinWeights: number[];
}

function makePerpFrame(dir: THREE.Vector3): { axisX: THREE.Vector3; axisY: THREE.Vector3 } {
  const d = dir.clone().normalize();
  const up = Math.abs(d.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1);
  const axisX = new THREE.Vector3().crossVectors(up, d).normalize();
  const axisY = new THREE.Vector3().crossVectors(d, axisX).normalize();
  return { axisX, axisY };
}

function addSkinnedLoft(
  acc: SkinMeshAccumulator,
  rings: Array<{
    center: THREE.Vector3;
    rx: number;
    ry: number;
    axisX: THREE.Vector3;
    axisY: THREE.Vector3;
    b0: number;
    w0: number;
    b1: number;
    w1: number;
    offsetY?: number;
  }>,
  radialSegments = 16,
  capEnds = true
) {
  const baseVert = acc.positions.length / 3;

  for (const r of rings) {
    const oy = r.offsetY ?? 0;
    for (let s = 0; s < radialSegments; s++) {
      const a = (s / radialSegments) * Math.PI * 2;
      const ca = Math.cos(a) * r.rx;
      const sa = Math.sin(a) * r.ry + oy;
      const vx = r.center.x + r.axisX.x * ca + r.axisY.x * sa;
      const vy = r.center.y + r.axisX.y * ca + r.axisY.y * sa;
      const vz = r.center.z + r.axisX.z * ca + r.axisY.z * sa;
      acc.positions.push(vx, vy, vz);
      acc.skinIndices.push(r.b0, r.b1, 0, 0);
      acc.skinWeights.push(r.w0, r.w1, 0, 0);
    }
  }

  for (let i = 0; i < rings.length - 1; i++) {
    const rowA = baseVert + i * radialSegments;
    const rowB = baseVert + (i + 1) * radialSegments;
    for (let s = 0; s < radialSegments; s++) {
      const next = (s + 1) % radialSegments;
      acc.indices.push(rowA + s, rowA + next, rowB + next);
      acc.indices.push(rowA + s, rowB + next, rowB + s);
    }
  }

  if (capEnds && rings.length >= 2) {
    const startIdx = acc.positions.length / 3;
    const r0 = rings[0];
    acc.positions.push(
      r0.center.x + r0.axisY.x * (r0.offsetY ?? 0),
      r0.center.y + r0.axisY.y * (r0.offsetY ?? 0),
      r0.center.z + r0.axisY.z * (r0.offsetY ?? 0)
    );
    acc.skinIndices.push(r0.b0, r0.b1, 0, 0);
    acc.skinWeights.push(r0.w0, r0.w1, 0, 0);
    for (let s = 0; s < radialSegments; s++) {
      const next = (s + 1) % radialSegments;
      acc.indices.push(startIdx, baseVert + next, baseVert + s);
    }

    const endCenterIdx = acc.positions.length / 3;
    const rN = rings[rings.length - 1];
    const lastRow = baseVert + (rings.length - 1) * radialSegments;
    acc.positions.push(
      rN.center.x + rN.axisY.x * (rN.offsetY ?? 0),
      rN.center.y + rN.axisY.y * (rN.offsetY ?? 0),
      rN.center.z + rN.axisY.z * (rN.offsetY ?? 0)
    );
    acc.skinIndices.push(rN.b0, rN.b1, 0, 0);
    acc.skinWeights.push(rN.w0, rN.w1, 0, 0);
    for (let s = 0; s < radialSegments; s++) {
      const next = (s + 1) % radialSegments;
      acc.indices.push(endCenterIdx, lastRow + s, lastRow + next);
    }
  }
}

function getBindWorldPos(
  boneMap: Map<string, THREE.Bone>,
  name: string,
  gtaRootInv: THREE.Matrix4
): THREE.Vector3 {
  const b = boneMap.get(name)!;
  const v = new THREE.Vector3();
  b.getWorldPosition(v);
  return v.applyMatrix4(gtaRootInv);
}

function buildHumanSkinnedGeometry(
  model: 'MP_M' | 'MP_F',
  boneList: THREE.Bone[],
  boneMap: Map<string, THREE.Bone>,
  gtaRoot: THREE.Group
): THREE.BufferGeometry {
  const s = model === 'MP_F' ? 0.955 : 1.0;
  const f = model === 'MP_F';
  const gtaRootInv = gtaRoot.matrixWorld.clone().invert();

  const bIdx = (name: string) => {
    const idx = boneList.findIndex((b) => b.name === name);
    return idx >= 0 ? idx : 0;
  };
  const wp = (name: string) => getBindWorldPos(boneMap, name, gtaRootInv);

  const acc: SkinMeshAccumulator = {
    positions: [],
    indices: [],
    skinIndices: [],
    skinWeights: [],
  };

  const X = new THREE.Vector3(1, 0, 0);
  const Y = new THREE.Vector3(0, 1, 0);
  const Z = new THREE.Vector3(0, 0, 1);

  const pPelvis = wp('SKEL_Pelvis');
  const pSp0 = wp('SKEL_Spine0');
  const pSp1 = wp('SKEL_Spine1');
  const pSp2 = wp('SKEL_Spine2');
  const pSp3 = wp('SKEL_Spine3');
  const pChestTop = pSp3.clone().add(new THREE.Vector3(0, 0, 0.20 * s));
  const pNeck = wp('SKEL_Neck_1');
  const pHead = wp('SKEL_Head');

  const iPelvis = bIdx('SKEL_Pelvis');
  const iSp0 = bIdx('SKEL_Spine0');
  const iSp1 = bIdx('SKEL_Spine1');
  const iSp2 = bIdx('SKEL_Spine2');
  const iSp3 = bIdx('SKEL_Spine3');
  const iNeck = bIdx('SKEL_Neck_1');
  const iHead = bIdx('SKEL_Head');

  addSkinnedLoft(
    acc,
    [
      { center: pPelvis.clone().add(new THREE.Vector3(0, 0, -0.075 * s)), rx: (f ? 0.145 : 0.142) * s, ry: 0.105 * s, axisX: X, axisY: Y, b0: iPelvis, w0: 1, b1: iPelvis, w1: 0 },
      { center: pPelvis, rx: (f ? 0.165 : 0.155) * s, ry: 0.115 * s, axisX: X, axisY: Y, b0: iPelvis, w0: 0.8, b1: iSp0, w1: 0.2 },
      { center: pSp0, rx: (f ? 0.145 : 0.148) * s, ry: 0.105 * s, axisX: X, axisY: Y, b0: iSp0, w0: 0.85, b1: iSp1, w1: 0.15 },
      { center: pSp1, rx: (f ? 0.126 : 0.142) * s, ry: 0.100 * s, axisX: X, axisY: Y, b0: iSp1, w0: 0.85, b1: iSp2, w1: 0.15 },
      { center: pSp2, rx: (f ? 0.148 : 0.165) * s, ry: 0.115 * s, axisX: X, axisY: Y, b0: iSp2, w0: 0.85, b1: iSp3, w1: 0.15, offsetY: -0.008 * s },
      { center: pSp3, rx: (f ? 0.162 : 0.182) * s, ry: 0.118 * s, axisX: X, axisY: Y, b0: iSp3, w0: 0.9, b1: iSp2, w1: 0.1, offsetY: -0.012 * s },
      { center: pChestTop, rx: (f ? 0.155 : 0.180) * s, ry: 0.108 * s, axisX: X, axisY: Y, b0: iSp3, w0: 0.85, b1: iNeck, w1: 0.15, offsetY: -0.006 * s },
      { center: pNeck, rx: (f ? 0.052 : 0.058) * s, ry: 0.056 * s, axisX: X, axisY: Y, b0: iNeck, w0: 0.8, b1: iHead, w1: 0.2 },
      { center: pHead, rx: 0.055 * s, ry: 0.060 * s, axisX: X, axisY: Y, b0: iHead, w0: 0.85, b1: iNeck, w1: 0.15, offsetY: -0.01 * s },
      { center: pHead.clone().add(new THREE.Vector3(0, 0, 0.045 * s)), rx: 0.078 * s, ry: 0.095 * s, axisX: X, axisY: Y, b0: iHead, w0: 1, b1: iHead, w1: 0, offsetY: -0.015 * s },
      { center: pHead.clone().add(new THREE.Vector3(0, 0, 0.115 * s)), rx: 0.084 * s, ry: 0.102 * s, axisX: X, axisY: Y, b0: iHead, w0: 1, b1: iHead, w1: 0, offsetY: -0.008 * s },
      { center: pHead.clone().add(new THREE.Vector3(0, 0, 0.185 * s)), rx: 0.066 * s, ry: 0.080 * s, axisX: X, axisY: Y, b0: iHead, w0: 1, b1: iHead, w1: 0 },
      { center: pHead.clone().add(new THREE.Vector3(0, 0, 0.215 * s)), rx: 0.028 * s, ry: 0.034 * s, axisX: X, axisY: Y, b0: iHead, w0: 1, b1: iHead, w1: 0 },
    ],
    20
  );

  addSkinnedLoft(
    acc,
    [
      { center: pHead.clone().add(new THREE.Vector3(0, -0.092 * s, 0.085 * s)), rx: 0.016 * s, ry: 0.018 * s, axisX: X, axisY: Z, b0: iHead, w0: 1, b1: iHead, w1: 0 },
      { center: pHead.clone().add(new THREE.Vector3(0, -0.118 * s, 0.078 * s)), rx: 0.009 * s, ry: 0.010 * s, axisX: X, axisY: Z, b0: iHead, w0: 1, b1: iHead, w1: 0 },
    ],
    10
  );

  for (const side of ['L', 'R'] as const) {
    const thighName = `SKEL_${side}_Thigh`;
    const calfName = `SKEL_${side}_Calf`;
    const footName = `SKEL_${side}_Foot`;
    const toeName = `SKEL_${side}_Toe0`;

    const pThigh = wp(thighName);
    const pCalf = wp(calfName);
    const pFoot = wp(footName);
    const pToe = wp(toeName);

    const iThigh = bIdx(thighName);
    const iCalf = bIdx(calfName);
    const iFoot = bIdx(footName);
    const iToe = bIdx(toeName);

    const legFrame = makePerpFrame(pCalf.clone().sub(pThigh));
    const rTop = (f ? 0.092 : 0.094) * s;

    addSkinnedLoft(
      acc,
      [
        { center: pThigh.clone().add(new THREE.Vector3(0, 0, 0.05 * s)), rx: rTop * 0.9, ry: rTop * 0.92, axisX: legFrame.axisX, axisY: legFrame.axisY, b0: iPelvis, w0: 0.5, b1: iThigh, w1: 0.5 },
        { center: pThigh, rx: rTop, ry: rTop * 1.02, axisX: legFrame.axisX, axisY: legFrame.axisY, b0: iThigh, w0: 0.85, b1: iPelvis, w1: 0.15 },
        { center: pThigh.clone().lerp(pCalf, 0.48), rx: 0.076 * s, ry: 0.080 * s, axisX: legFrame.axisX, axisY: legFrame.axisY, b0: iThigh, w0: 1, b1: iThigh, w1: 0 },
        { center: pThigh.clone().lerp(pCalf, 0.86), rx: 0.060 * s, ry: 0.062 * s, axisX: legFrame.axisX, axisY: legFrame.axisY, b0: iThigh, w0: 0.8, b1: iCalf, w1: 0.2 },
        { center: pCalf, rx: 0.058 * s, ry: 0.060 * s, axisX: legFrame.axisX, axisY: legFrame.axisY, b0: iThigh, w0: 0.45, b1: iCalf, w1: 0.55 },
        { center: pCalf.clone().lerp(pFoot, 0.34), rx: 0.056 * s, ry: 0.062 * s, axisX: legFrame.axisX, axisY: legFrame.axisY, b0: iCalf, w0: 1, b1: iCalf, w1: 0 },
        { center: pCalf.clone().lerp(pFoot, 0.8), rx: 0.042 * s, ry: 0.044 * s, axisX: legFrame.axisX, axisY: legFrame.axisY, b0: iCalf, w0: 0.9, b1: iFoot, w1: 0.1 },
        { center: pFoot, rx: 0.042 * s, ry: 0.045 * s, axisX: legFrame.axisX, axisY: legFrame.axisY, b0: iCalf, w0: 0.35, b1: iFoot, w1: 0.65 },
      ],
      16
    );

    addSkinnedLoft(
      acc,
      [
        { center: pFoot.clone().add(new THREE.Vector3(0, 0.04 * s, -0.025 * s)), rx: 0.042 * s, ry: 0.036 * s, axisX: X, axisY: Z, b0: iFoot, w0: 1, b1: iFoot, w1: 0 },
        { center: pFoot.clone().add(new THREE.Vector3(0, -0.04 * s, -0.03 * s)), rx: 0.046 * s, ry: 0.036 * s, axisX: X, axisY: Z, b0: iFoot, w0: 0.8, b1: iToe, w1: 0.2 },
        { center: pToe.clone().add(new THREE.Vector3(0, 0.02 * s, -0.008 * s)), rx: 0.044 * s, ry: 0.024 * s, axisX: X, axisY: Z, b0: iToe, w0: 0.8, b1: iFoot, w1: 0.2 },
        { center: pToe.clone().add(new THREE.Vector3(0, -0.065 * s, -0.01 * s)), rx: 0.032 * s, ry: 0.015 * s, axisX: X, axisY: Z, b0: iToe, w0: 1, b1: iToe, w1: 0 },
      ],
      12
    );
  }

  for (const side of ['L', 'R'] as const) {
    const clavName = `SKEL_${side}_Clavicle`;
    const uArmName = `SKEL_${side}_UpperArm`;
    const fArmName = `SKEL_${side}_Forearm`;
    const handName = `SKEL_${side}_Hand`;

    const pClav = wp(clavName);
    const pUArm = wp(uArmName);
    const pFArm = wp(fArmName);
    const pHand = wp(handName);

    const iClav = bIdx(clavName);
    const iUArm = bIdx(uArmName);
    const iFArm = bIdx(fArmName);
    const iHand = bIdx(handName);

    const handDir = pHand.clone().sub(pFArm).normalize();
    const handEnd = pHand.clone().addScaledVector(handDir, 0.095 * s);

    const fClav = makePerpFrame(pUArm.clone().sub(pClav));
    const fUpper = makePerpFrame(pFArm.clone().sub(pUArm));
    const fFore = makePerpFrame(pHand.clone().sub(pFArm));

    addSkinnedLoft(
      acc,
      [
        { center: pClav, rx: 0.068 * s, ry: 0.064 * s, axisX: fClav.axisX, axisY: fClav.axisY, b0: iSp3, w0: 0.45, b1: iClav, w1: 0.55 },
        { center: pUArm, rx: 0.056 * s, ry: 0.058 * s, axisX: fUpper.axisX, axisY: fUpper.axisY, b0: iClav, w0: 0.35, b1: iUArm, w1: 0.65 },
        { center: pUArm.clone().lerp(pFArm, 0.45), rx: (f ? 0.044 : 0.052) * s, ry: (f ? 0.044 : 0.052) * s, axisX: fUpper.axisX, axisY: fUpper.axisY, b0: iUArm, w0: 1, b1: iUArm, w1: 0 },
        { center: pFArm, rx: 0.040 * s, ry: 0.042 * s, axisX: fFore.axisX, axisY: fFore.axisY, b0: iUArm, w0: 0.5, b1: iFArm, w1: 0.5 },
        { center: pFArm.clone().lerp(pHand, 0.38), rx: (f ? 0.036 : 0.042) * s, ry: (f ? 0.036 : 0.042) * s, axisX: fFore.axisX, axisY: fFore.axisY, b0: iFArm, w0: 1, b1: iFArm, w1: 0 },
        { center: pHand, rx: 0.028 * s, ry: 0.022 * s, axisX: fFore.axisX, axisY: fFore.axisY, b0: iFArm, w0: 0.35, b1: iHand, w1: 0.65 },
        { center: pHand.clone().lerp(handEnd, 0.55), rx: 0.018 * s, ry: 0.038 * s, axisX: Y, axisY: fFore.axisY, b0: iHand, w0: 1, b1: iHand, w1: 0 },
        { center: handEnd, rx: 0.014 * s, ry: 0.035 * s, axisX: Y, axisY: fFore.axisY, b0: iHand, w0: 1, b1: iHand, w1: 0 },
      ],
      14
    );

    const fingerLens = [
      [0.056, 0.036, 0.022],
      [0.047, 0.024, 0.020],
      [0.052, 0.033, 0.022],
      [0.045, 0.031, 0.020],
      [0.038, 0.023, 0.018],
    ];
    for (let fi = 0; fi < 5; fi++) {
      const f0 = `SKEL_${side}_Finger${fi}0`;
      const f1 = `SKEL_${side}_Finger${fi}1`;
      const f2 = `SKEL_${side}_Finger${fi}2`;
      const pf0 = wp(f0);
      const pf1 = wp(f1);
      const pf2 = wp(f2);
      const dir = pf2.clone().sub(pf1);
      if (dir.lengthSq() < 1e-6) dir.copy(handDir);
      else dir.normalize();
      const pfEnd = pf2.clone().addScaledVector(dir, fingerLens[fi][2] * s);
      const fFrame = makePerpFrame(dir);

      const if0 = bIdx(f0);
      const if1 = bIdx(f1);
      const if2 = bIdx(f2);

      addSkinnedLoft(
        acc,
        [
          { center: pf0, rx: 0.009 * s, ry: 0.0085 * s, axisX: fFrame.axisX, axisY: fFrame.axisY, b0: iHand, w0: 0.3, b1: if0, w1: 0.7 },
          { center: pf1, rx: 0.008 * s, ry: 0.0075 * s, axisX: fFrame.axisX, axisY: fFrame.axisY, b0: if0, w0: 0.45, b1: if1, w1: 0.55 },
          { center: pf2, rx: 0.007 * s, ry: 0.0065 * s, axisX: fFrame.axisX, axisY: fFrame.axisY, b0: if1, w0: 0.45, b1: if2, w1: 0.55 },
          { center: pfEnd, rx: 0.005 * s, ry: 0.0048 * s, axisX: fFrame.axisX, axisY: fFrame.axisY, b0: if2, w0: 1, b1: if2, w1: 0 },
        ],
        8
      );
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(acc.positions, 3));
  geo.setIndex(acc.indices);
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(acc.skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(acc.skinWeights, 4));
  geo.computeVertexNormals();
  return geo;
}

function buildDogSkinnedGeometry(
  boneList: THREE.Bone[],
  boneMap: Map<string, THREE.Bone>,
  gtaRoot: THREE.Group
): THREE.BufferGeometry {
  const gtaRootInv = gtaRoot.matrixWorld.clone().invert();
  const bIdx = (name: string) => {
    const idx = boneList.findIndex((b) => b.name === name);
    return idx >= 0 ? idx : 0;
  };
  const wp = (name: string) => getBindWorldPos(boneMap, name, gtaRootInv);

  const acc: SkinMeshAccumulator = { positions: [], indices: [], skinIndices: [], skinWeights: [] };
  const X = new THREE.Vector3(1, 0, 0);
  const Y = new THREE.Vector3(0, 1, 0);
  const Z = new THREE.Vector3(0, 0, 1);

  const pPelvis = wp('SKEL_Pelvis');
  const pSp0 = wp('SKEL_Spine0');
  const pSp1 = wp('SKEL_Spine1');
  const pSp2 = wp('SKEL_Spine2');
  const pNeck = wp('SKEL_Neck_1');
  const pHead = wp('SKEL_Head');

  addSkinnedLoft(
    acc,
    [
      { center: pPelvis.clone().add(new THREE.Vector3(0, 0.08, 0)), rx: 0.11, ry: 0.11, axisX: X, axisY: Z, b0: bIdx('SKEL_Pelvis'), w0: 1, b1: bIdx('SKEL_Pelvis'), w1: 0 },
      { center: pPelvis, rx: 0.125, ry: 0.13, axisX: X, axisY: Z, b0: bIdx('SKEL_Pelvis'), w0: 0.8, b1: bIdx('SKEL_Spine0'), w1: 0.2 },
      { center: pSp0, rx: 0.12, ry: 0.13, axisX: X, axisY: Z, b0: bIdx('SKEL_Spine0'), w0: 1, b1: bIdx('SKEL_Spine0'), w1: 0 },
      { center: pSp1, rx: 0.135, ry: 0.155, axisX: X, axisY: Z, b0: bIdx('SKEL_Spine1'), w0: 1, b1: bIdx('SKEL_Spine1'), w1: 0 },
      { center: pSp2, rx: 0.13, ry: 0.145, axisX: X, axisY: Z, b0: bIdx('SKEL_Spine2'), w0: 0.85, b1: bIdx('SKEL_Neck_1'), w1: 0.15 },
      { center: pNeck, rx: 0.095, ry: 0.105, axisX: X, axisY: Z, b0: bIdx('SKEL_Neck_1'), w0: 0.85, b1: bIdx('SKEL_Head'), w1: 0.15 },
      { center: pHead, rx: 0.10, ry: 0.105, axisX: X, axisY: Z, b0: bIdx('SKEL_Head'), w0: 1, b1: bIdx('SKEL_Head'), w1: 0 },
      { center: pHead.clone().add(new THREE.Vector3(0, -0.10, -0.02)), rx: 0.06, ry: 0.055, axisX: X, axisY: Z, b0: bIdx('SKEL_Head'), w0: 1, b1: bIdx('SKEL_Head'), w1: 0 },
      { center: pHead.clone().add(new THREE.Vector3(0, -0.21, -0.03)), rx: 0.036, ry: 0.034, axisX: X, axisY: Z, b0: bIdx('SKEL_Head'), w0: 1, b1: bIdx('SKEL_Head'), w1: 0 },
    ],
    14
  );

  const pT1 = wp('SKEL_Tail_01');
  const pT2 = wp('SKEL_Tail_02');
  addSkinnedLoft(
    acc,
    [
      { center: pT1, rx: 0.032, ry: 0.032, axisX: X, axisY: Z, b0: bIdx('SKEL_Pelvis'), w0: 0.4, b1: bIdx('SKEL_Tail_01'), w1: 0.6 },
      { center: pT2, rx: 0.024, ry: 0.024, axisX: X, axisY: Z, b0: bIdx('SKEL_Tail_01'), w0: 0.5, b1: bIdx('SKEL_Tail_02'), w1: 0.5 },
      { center: pT2.clone().add(new THREE.Vector3(0, 0.14, 0.06)), rx: 0.012, ry: 0.012, axisX: X, axisY: Z, b0: bIdx('SKEL_Tail_02'), w0: 1, b1: bIdx('SKEL_Tail_02'), w1: 0 },
    ],
    10
  );

  for (const side of ['L', 'R'] as const) {
    const pTh = wp(`SKEL_${side}_Thigh`);
    const pCa = wp(`SKEL_${side}_Calf`);
    const pFo = wp(`SKEL_${side}_Foot`);
    addSkinnedLoft(
      acc,
      [
        { center: pTh, rx: 0.068, ry: 0.072, axisX: X, axisY: Y, b0: bIdx(`SKEL_${side}_Thigh`), w0: 1, b1: bIdx(`SKEL_${side}_Thigh`), w1: 0 },
        { center: pCa, rx: 0.044, ry: 0.044, axisX: X, axisY: Y, b0: bIdx(`SKEL_${side}_Thigh`), w0: 0.5, b1: bIdx(`SKEL_${side}_Calf`), w1: 0.5 },
        { center: pFo, rx: 0.032, ry: 0.032, axisX: X, axisY: Y, b0: bIdx(`SKEL_${side}_Calf`), w0: 0.4, b1: bIdx(`SKEL_${side}_Foot`), w1: 0.6 },
        { center: pFo.clone().add(new THREE.Vector3(0, -0.08, -0.02)), rx: 0.028, ry: 0.02, axisX: X, axisY: Z, b0: bIdx(`SKEL_${side}_Foot`), w0: 1, b1: bIdx(`SKEL_${side}_Foot`), w1: 0 },
      ],
      10
    );

    const pUa = wp(`SKEL_${side}_UpperArm`);
    const pFa = wp(`SKEL_${side}_Forearm`);
    const pHa = wp(`SKEL_${side}_Hand`);
    addSkinnedLoft(
      acc,
      [
        { center: pUa, rx: 0.056, ry: 0.058, axisX: X, axisY: Y, b0: bIdx(`SKEL_${side}_UpperArm`), w0: 1, b1: bIdx(`SKEL_${side}_UpperArm`), w1: 0 },
        { center: pFa, rx: 0.038, ry: 0.038, axisX: X, axisY: Y, b0: bIdx(`SKEL_${side}_UpperArm`), w0: 0.5, b1: bIdx(`SKEL_${side}_Forearm`), w1: 0.5 },
        { center: pHa, rx: 0.03, ry: 0.03, axisX: X, axisY: Y, b0: bIdx(`SKEL_${side}_Forearm`), w0: 0.4, b1: bIdx(`SKEL_${side}_Hand`), w1: 0.6 },
        { center: pHa.clone().add(new THREE.Vector3(0, -0.07, -0.02)), rx: 0.026, ry: 0.02, axisX: X, axisY: Z, b0: bIdx(`SKEL_${side}_Hand`), w0: 1, b1: bIdx(`SKEL_${side}_Hand`), w1: 0 },
      ],
      10
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(acc.positions, 3));
  geo.setIndex(acc.indices);
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(acc.skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(acc.skinWeights, 4));
  geo.computeVertexNormals();
  return geo;
}

export function buildPedRig(
  model: PedModelType,
  pedId: 'A' | 'B',
  transparent: boolean
): BuiltPedRig {
  const worldGroup = new THREE.Group();
  worldGroup.name = `Ped_${pedId}`;

  // mp_m_freemode_01.skel faces -Y in GTA Z-up space, with SKEL_ROOT at pelvis height (~0.985m above floor)
  // Rx(-90 deg) maps GTA (x, y, z) -> Three (x, z, -y), so -Y faces +Z (camera) and +Z is +Y (up).
  const gtaRoot = new THREE.Group();
  gtaRoot.rotation.set(-Math.PI / 2, 0, 0, 'XYZ');
  gtaRoot.position.set(0, model === 'Dog' ? 0.58 : model === 'MP_F' ? 0.94 : 0.985, 0);
  worldGroup.add(gtaRoot);

  const defs = SKELETONS[model];
  const bones = new Map<string, THREE.Bone>();
  const boneList: THREE.Bone[] = [];
  const handles = new Map<string, { group: THREE.Group; sprite: THREE.Sprite; def: BoneDef; baseScale: number }>();
  const hitMeshes: THREE.Mesh[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const handleTex = createHandleTexture();

  const baseColor = pedId === 'A' ? 0x99d6ff : 0xa5f3fc;
  const emissiveColor = pedId === 'A' ? 0x1e6091 : 0x0e7490;

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: baseColor,
    emissive: emissiveColor,
    emissiveIntensity: 0.24,
    roughness: 0.42,
    metalness: 0.05,
    clearcoat: 0.15,
    transparent,
    opacity: transparent ? 0.52 : 0.96,
    depthWrite: !transparent,
  });
  materials.push(bodyMat);

  for (const def of defs) {
    const bone = new THREE.Bone();
    bone.name = def.name;
    bone.position.set(def.pos[0], def.pos[1], def.pos[2]);
    bone.quaternion.set(def.bindRot[0], def.bindRot[1], def.bindRot[2], def.bindRot[3]);
    bone.userData = { boneName: def.name, boneId: def.boneId, pedId };
    bones.set(def.name, bone);
    boneList.push(bone);

    if (def.parent && bones.has(def.parent)) {
      bones.get(def.parent)!.add(bone);
    } else {
      gtaRoot.add(bone);
    }
  }

  worldGroup.updateMatrixWorld(true);

  const skinGeo =
    model === 'Dog'
      ? buildDogSkinnedGeometry(boneList, bones, gtaRoot)
      : buildHumanSkinnedGeometry(model, boneList, bones, gtaRoot);
  geometries.push(skinGeo);

  const skinnedMesh = new THREE.SkinnedMesh(skinGeo, bodyMat);
  skinnedMesh.castShadow = true;
  skinnedMesh.receiveShadow = true;
  skinnedMesh.frustumCulled = false;
  gtaRoot.add(skinnedMesh);

  const skeleton = new THREE.Skeleton(boneList);
  skinnedMesh.bind(skeleton);

  for (const def of defs) {
    if (def.category !== 'macro' && def.category !== 'finger') continue;
    const bone = bones.get(def.name)!;
    const handleGroup = new THREE.Group();
    const isFinger = def.category === 'finger';
    const baseScale = isFinger ? 0.017 : def.name === 'SKEL_ROOT' ? 0.042 : 0.032;

    const spriteMat = new THREE.SpriteMaterial({
      map: handleTex,
      color: isFinger ? 0xe0f2fe : 0xffffff,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.scale.setScalar(baseScale);
    sprite.renderOrder = 999;

    const hitGeo = new THREE.SphereGeometry(isFinger ? 0.016 : 0.036, 8, 8);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    geometries.push(hitGeo);
    materials.push(spriteMat, hitMat);

    const hit = new THREE.Mesh(hitGeo, hitMat);
    hit.userData = {
      isBoneHandle: true,
      boneName: def.name,
      boneLabel: def.label,
      category: def.category,
      pedId,
    };

    handleGroup.add(sprite);
    handleGroup.add(hit);
    bone.add(handleGroup);

    handles.set(def.name, { group: handleGroup, sprite, def, baseScale });
    hitMeshes.push(hit);
  }

  return {
    worldGroup,
    bones,
    handles,
    hitMeshes,
    bodyMaterials: [bodyMat],
    dispose: () => {
      skeleton.dispose();
      handleTex.dispose();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

export function applyPoseToRig(rig: BuiltPedRig, pose: Record<string, BoneTransform>) {
  for (const [name, tf] of Object.entries(pose)) {
    const obj = rig.bones.get(name);
    if (!obj) continue;
    obj.quaternion.set(tf.rot[0], tf.rot[1], tf.rot[2], tf.rot[3]);
    if (tf.pos && name === 'SKEL_ROOT') {
      obj.position.set(tf.pos[0], tf.pos[1], tf.pos[2]);
    }
  }
}

export function extractPoseFromRig(rig: BuiltPedRig): Record<string, BoneTransform> {
  const out: Record<string, BoneTransform> = {};
  for (const [name, obj] of rig.bones.entries()) {
    const q = obj.quaternion;
    out[name] = {
      rot: [q.x, q.y, q.z, q.w],
      ...(name === 'SKEL_ROOT'
        ? { pos: [obj.position.x, obj.position.y, obj.position.z] }
        : {}),
    };
  }
  return out;
}
