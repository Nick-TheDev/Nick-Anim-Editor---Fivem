import * as THREE from 'three';
import type { BoneTransform, Keyframe, PedModelType } from '../types/animation';

export interface BoneDef {
  name: string;
  label: string;
  boneId: number;
  parent: string | null;
  /** Exact GTA V LocalOffset [x, y, z] */
  pos: [number, number, number];
  /** Exact GTA V RotationQuaternion [x, y, z, w] */
  bindRot: [number, number, number, number];
  category: 'root' | 'macro' | 'finger';
  mirrorPair?: string;
  visualDir?: [number, number, number];
  visualLength?: number;
  visualRadius?: [number, number];
}

interface RawSkelBone {
  name: string;
  boneId: number;
  parent: string | null;
  pos: [number, number, number];
  rot: [number, number, number, number];
}

/**
 * Exact 55 SKEL_* bones extracted from Rockstar's mp_m_freemode_01.skel
 */
const MP_M_SKEL_DATA: RawSkelBone[] = [
  { name: 'SKEL_ROOT', boneId: 0, parent: null, pos: [0, 0.007101, -0.018706], rot: [0, 0, 1, -0.00000016] },
  { name: 'SKEL_Pelvis', boneId: 11816, parent: 'SKEL_ROOT', pos: [0, 0, 0], rot: [0, 0.7071066, 0, 0.7071069] },
  { name: 'SKEL_L_Thigh', boneId: 58271, parent: 'SKEL_Pelvis', pos: [0.073508, -0.000226, -0.096118], rot: [-0.02032079, 0.03898892, -0.02001204, 0.9988326] },
  { name: 'SKEL_L_Calf', boneId: 63931, parent: 'SKEL_L_Thigh', pos: [0.406518, 0, 0], rot: [0, 0, -0.02096096, 0.9997803] },
  { name: 'SKEL_L_Foot', boneId: 14201, parent: 'SKEL_L_Calf', pos: [0.41297, 0, 0], rot: [-0.02182293, -0.03278087, 0.6187744, 0.7845811] },
  { name: 'SKEL_L_Toe0', boneId: 2108, parent: 'SKEL_L_Foot', pos: [0.161524, 0, 0], rot: [0.984318, 0.1764031, -0.00000003, -0.00000016] },
  { name: 'SKEL_R_Thigh', boneId: 51826, parent: 'SKEL_Pelvis', pos: [0.073508, -0.000226, 0.096118], rot: [0.02032079, -0.03898892, -0.02001204, 0.9988326] },
  { name: 'SKEL_R_Calf', boneId: 36864, parent: 'SKEL_R_Thigh', pos: [0.406518, 0, 0], rot: [0, 0, -0.02096096, 0.9997803] },
  { name: 'SKEL_R_Foot', boneId: 52301, parent: 'SKEL_R_Calf', pos: [0.41297, 0, 0], rot: [0.021824, 0.03278111, 0.6187747, 0.7845807] },
  { name: 'SKEL_R_Toe0', boneId: 20781, parent: 'SKEL_R_Foot', pos: [0.161524, 0, 0], rot: [0.984318, 0.1764031, -0.00000003, -0.00000016] },
  { name: 'SKEL_Spine_Root', boneId: 57597, parent: 'SKEL_ROOT', pos: [0, 0, 0], rot: [0, -0.7071066, 0, 0.7071069] },
  { name: 'SKEL_Spine0', boneId: 23553, parent: 'SKEL_Spine_Root', pos: [0.018706, -0.01007, 0], rot: [0, 0, -0.0476105, 0.998866] },
  { name: 'SKEL_Spine1', boneId: 24816, parent: 'SKEL_Spine0', pos: [0.084855, 0, 0], rot: [-0.000005, -0.00000022, 0.04438791, 0.9990144] },
  { name: 'SKEL_Spine2', boneId: 24817, parent: 'SKEL_Spine1', pos: [0.085922, 0, 0], rot: [0.000005, -0.00000012, -0.02384524, 0.9997157] },
  { name: 'SKEL_Spine3', boneId: 24818, parent: 'SKEL_Spine2', pos: [0.112895, 0, 0], rot: [-0.000002, -0.00000007, 0.03328585, 0.9994458] },
  { name: 'SKEL_L_Clavicle', boneId: 64729, parent: 'SKEL_Spine3', pos: [0.21804, 0.036434, 0.031919], rot: [0.1195029, -0.7790336, -0.1008838, 0.6071641] },
  { name: 'SKEL_L_UpperArm', boneId: 45509, parent: 'SKEL_L_Clavicle', pos: [0.181895, 0, 0.000003], rot: [0.06216011, -0.3611891, 0.1357552, 0.9204615] },
  { name: 'SKEL_L_Forearm', boneId: 61163, parent: 'SKEL_L_UpperArm', pos: [0.274172, 0, 0.000001], rot: [0, 0, 0.03948124, 0.9992203] },
  { name: 'SKEL_L_Hand', boneId: 18905, parent: 'SKEL_L_Forearm', pos: [0.259194, 0, -0.000002], rot: [0.0000005, 0, 0, 1] },
  { name: 'SKEL_L_Finger00', boneId: 26610, parent: 'SKEL_L_Hand', pos: [0.025858, 0.022765, 0.000611], rot: [-0.049881, -0.1560187, 0.2483245, 0.9547278] },
  { name: 'SKEL_L_Finger01', boneId: 4089, parent: 'SKEL_L_Finger00', pos: [0.056322, 0, 0], rot: [0.00529732, 0.0118802, -0.1440035, 0.9894916] },
  { name: 'SKEL_L_Finger02', boneId: 4090, parent: 'SKEL_L_Finger01', pos: [0.035984, 0, 0], rot: [0.00160658, 0.01001729, -0.1155334, 0.9932517] },
  { name: 'SKEL_L_Finger10', boneId: 26611, parent: 'SKEL_L_Hand', pos: [0.106709, 0.029155, -0.021098], rot: [-0.644761, -0.05907948, -0.03299198, 0.7613833] },
  { name: 'SKEL_L_Finger11', boneId: 4169, parent: 'SKEL_L_Finger10', pos: [0.047289, -0.000001, 0], rot: [-0.01679835, -0.0311049, -0.2432399, 0.9693218] },
  { name: 'SKEL_L_Finger12', boneId: 4170, parent: 'SKEL_L_Finger11', pos: [0.024108, 0, 0], rot: [-0.00579213, -0.01015118, -0.1352631, 0.9907409] },
  { name: 'SKEL_L_Finger20', boneId: 26612, parent: 'SKEL_L_Hand', pos: [0.106343, 0.005138, -0.022736], rot: [-0.7020956, -0.1003085, -0.1254033, 0.6937391] },
  { name: 'SKEL_L_Finger21', boneId: 4185, parent: 'SKEL_L_Finger20', pos: [0.051797, -0.000001, 0], rot: [-0.00707372, -0.01521787, -0.2044839, 0.9787261] },
  { name: 'SKEL_L_Finger22', boneId: 4186, parent: 'SKEL_L_Finger21', pos: [0.032839, 0.000001, 0], rot: [-0.01617278, -0.02857394, -0.203467, 0.9785311] },
  { name: 'SKEL_L_Finger30', boneId: 26613, parent: 'SKEL_L_Hand', pos: [0.100143, -0.01751, -0.013328], rot: [-0.7838726, -0.02947541, -0.1443838, 0.6031819] },
  { name: 'SKEL_L_Finger31', boneId: 4137, parent: 'SKEL_L_Finger30', pos: [0.044589, 0, 0], rot: [0.00174393, -0.00134606, -0.2499219, 0.9682635] },
  { name: 'SKEL_L_Finger32', boneId: 4138, parent: 'SKEL_L_Finger31', pos: [0.030654, 0, 0], rot: [-0.02735427, -0.00507184, -0.2255001, 0.9738458] },
  { name: 'SKEL_L_Finger40', boneId: 26614, parent: 'SKEL_L_Hand', pos: [0.093704, -0.033939, 0.001599], rot: [-0.833551, 0.0709212, -0.1148118, 0.5357062] },
  { name: 'SKEL_L_Finger41', boneId: 4153, parent: 'SKEL_L_Finger40', pos: [0.038221, 0, 0], rot: [0.00281338, -0.02478253, -0.3497879, 0.9364969] },
  { name: 'SKEL_L_Finger42', boneId: 4154, parent: 'SKEL_L_Finger41', pos: [0.022897, 0, 0], rot: [-0.0205598, -0.00815803, -0.1041412, 0.9943165] },
  { name: 'SKEL_R_Clavicle', boneId: 10706, parent: 'SKEL_Spine3', pos: [0.21804, 0.036434, -0.031919], rot: [-0.1195012, 0.7790341, -0.1008799, 0.6071642] },
  { name: 'SKEL_R_UpperArm', boneId: 40269, parent: 'SKEL_R_Clavicle', pos: [0.181896, 0, -0.000002], rot: [-0.06215992, 0.3611891, 0.1357547, 0.9204615] },
  { name: 'SKEL_R_Forearm', boneId: 28252, parent: 'SKEL_R_UpperArm', pos: [0.274172, 0, -0.000002], rot: [0, 0, 0.03948174, 0.9992203] },
  { name: 'SKEL_R_Hand', boneId: 57005, parent: 'SKEL_R_Forearm', pos: [0.259194, 0, 0.000002], rot: [0, 0, 0, 1] },
  { name: 'SKEL_R_Finger00', boneId: 58866, parent: 'SKEL_R_Hand', pos: [0.025859, 0.022764, -0.000612], rot: [0.04988251, 0.1560175, 0.2483235, 0.9547281] },
  { name: 'SKEL_R_Finger01', boneId: 64016, parent: 'SKEL_R_Finger00', pos: [0.056322, 0, 0], rot: [-0.00529549, -0.01188148, -0.144004, 0.9894916] },
  { name: 'SKEL_R_Finger02', boneId: 64017, parent: 'SKEL_R_Finger01', pos: [0.035984, 0, 0], rot: [-0.00160569, -0.01001387, -0.1155339, 0.9932517] },
  { name: 'SKEL_R_Finger10', boneId: 58867, parent: 'SKEL_R_Hand', pos: [0.106708, 0.029155, 0.021097], rot: [-0.7613835, 0.03299154, 0.05908051, 0.6447607] },
  { name: 'SKEL_R_Finger11', boneId: 64096, parent: 'SKEL_R_Finger10', pos: [0.04729, 0, 0], rot: [0.01679898, -0.03110525, 0.2432409, 0.9693215] },
  { name: 'SKEL_R_Finger12', boneId: 64097, parent: 'SKEL_R_Finger11', pos: [0.024109, 0.000001, 0], rot: [0.00579213, -0.01015118, 0.1352631, 0.9907409] },
  { name: 'SKEL_R_Finger20', boneId: 58868, parent: 'SKEL_R_Hand', pos: [0.106344, 0.005137, 0.022735], rot: [-0.6937386, 0.1254027, 0.1003091, 0.7020962] },
  { name: 'SKEL_R_Finger21', boneId: 64112, parent: 'SKEL_R_Finger20', pos: [0.051797, 0.000001, 0], rot: [0.0070742, -0.01521778, 0.2044829, 0.9787263] },
  { name: 'SKEL_R_Finger22', boneId: 64113, parent: 'SKEL_R_Finger21', pos: [0.032839, 0, 0], rot: [0.01617279, -0.02857393, 0.2034675, 0.978531] },
  { name: 'SKEL_R_Finger30', boneId: 58869, parent: 'SKEL_R_Hand', pos: [0.100144, -0.01751, 0.013328], rot: [-0.6031813, 0.1443835, 0.02947568, 0.7838731] },
  { name: 'SKEL_R_Finger31', boneId: 64064, parent: 'SKEL_R_Finger30', pos: [0.044589, 0, 0], rot: [-0.00174368, -0.00134703, 0.2499224, 0.9682634] },
  { name: 'SKEL_R_Finger32', boneId: 64065, parent: 'SKEL_R_Finger31', pos: [0.030654, 0, 0], rot: [0.02735401, -0.00507293, 0.2255001, 0.9738458] },
  { name: 'SKEL_R_Finger40', boneId: 58870, parent: 'SKEL_R_Hand', pos: [0.093704, -0.033939, -0.0016], rot: [-0.5357045, 0.1148128, -0.07092129, 0.833552] },
  { name: 'SKEL_R_Finger41', boneId: 64080, parent: 'SKEL_R_Finger40', pos: [0.038221, -0.000001, 0], rot: [-0.00281356, -0.02478207, 0.3497879, 0.9364969] },
  { name: 'SKEL_R_Finger42', boneId: 64081, parent: 'SKEL_R_Finger41', pos: [0.022898, 0, 0], rot: [0.02055931, -0.00815807, 0.1041417, 0.9943165] },
  { name: 'SKEL_Neck_1', boneId: 39317, parent: 'SKEL_Spine3', pos: [0.248499, 0, 0], rot: [0.00000304, -0.00000017, 0.1091153, 0.9940291] },
  { name: 'SKEL_Head', boneId: 31086, parent: 'SKEL_Neck_1', pos: [0.113076, -0.000001, 0], rot: [0.00001197, -0.00000094, -0.119667, 0.9928141] },
];

const LABELS: Record<string, string> = {
  SKEL_ROOT: 'Root',
  SKEL_Pelvis: 'Bacino (Pelvis)',
  SKEL_L_Thigh: 'Coscia Sx',
  SKEL_L_Calf: 'Polpaccio Sx',
  SKEL_L_Foot: 'Piede Sx',
  SKEL_L_Toe0: 'Punta Sx',
  SKEL_R_Thigh: 'Coscia Dx',
  SKEL_R_Calf: 'Polpaccio Dx',
  SKEL_R_Foot: 'Piede Dx',
  SKEL_R_Toe0: 'Punta Dx',
  SKEL_Spine_Root: 'Radice Colonna',
  SKEL_Spine0: 'Lombare (Spine0)',
  SKEL_Spine1: 'Vita (Spine1)',
  SKEL_Spine2: 'Torace Basso (Spine2)',
  SKEL_Spine3: 'Torace Alto (Spine3)',
  SKEL_Neck_1: 'Collo',
  SKEL_Head: 'Testa',
  SKEL_L_Clavicle: 'Clavicola Sx',
  SKEL_L_UpperArm: 'Braccio Sx',
  SKEL_L_Forearm: 'Avambraccio Sx',
  SKEL_L_Hand: 'Mano Sx',
  SKEL_R_Clavicle: 'Clavicola Dx',
  SKEL_R_UpperArm: 'Braccio Dx',
  SKEL_R_Forearm: 'Avambraccio Dx',
  SKEL_R_Hand: 'Mano Dx',
};

function getMirrorPair(name: string): string | undefined {
  if (name.includes('_L_')) return name.replace('_L_', '_R_');
  if (name.includes('_R_')) return name.replace('_R_', '_L_');
  return undefined;
}

function getFriendlyLabel(name: string): string {
  if (LABELS[name]) return LABELS[name];
  const m = /^SKEL_([LR])_Finger(\d)(\d)$/.exec(name);
  if (m) {
    const names = ['Pollice', 'Indice', 'Medio', 'Anulare', 'Mignolo'];
    return `${names[Number(m[2])]} ${m[1] === 'L' ? 'Sx' : 'Dx'} ${Number(m[3]) + 1}`;
  }
  return name;
}

function buildHumanFromSkel(female: boolean): BoneDef[] {
  const s = female ? 0.955 : 1.0;
  return MP_M_SKEL_DATA.map((b) => {
    const isFinger = b.name.includes('Finger');
    const isSpineRoot = b.name === 'SKEL_Spine_Root';
    // Female subtle shoulder & hip adaptation while keeping Rockstar's exact bone axes & bind rotations
    let pos: [number, number, number] = [b.pos[0] * s, b.pos[1] * s, b.pos[2] * s];
    if (female && (b.name === 'SKEL_L_Clavicle' || b.name === 'SKEL_R_Clavicle')) {
      pos = [b.pos[0] * s, b.pos[1] * s, b.pos[2] * 0.88];
    } else if (female && (b.name === 'SKEL_L_Thigh' || b.name === 'SKEL_R_Thigh')) {
      pos = [b.pos[0] * s, b.pos[1] * s, b.pos[2] * 1.05];
    }

    return {
      name: b.name,
      label: getFriendlyLabel(b.name),
      boneId: b.boneId,
      parent: b.parent,
      pos,
      bindRot: [...b.rot],
      category: isFinger ? 'finger' : isSpineRoot ? 'root' : 'macro',
      mirrorPair: getMirrorPair(b.name),
    };
  });
}

const S = Math.SQRT1_2;

function buildDogSkeleton(): BoneDef[] {
  return [
    { name: 'SKEL_ROOT', label: 'Root', boneId: 0, parent: null, pos: [0, 0, 0], bindRot: [0, 0, 1, 0], category: 'macro' },
    { name: 'SKEL_Pelvis', label: 'Bacino', boneId: 11816, parent: 'SKEL_ROOT', pos: [0, 0.22, 0], bindRot: [0, S, 0, S], category: 'macro' },
    { name: 'SKEL_Spine_Root', label: 'Radice Colonna', boneId: 57597, parent: 'SKEL_ROOT', pos: [0, 0.22, 0], bindRot: [0, -S, 0, S], category: 'root' },
    { name: 'SKEL_Spine0', label: 'Schiena Post.', boneId: 23553, parent: 'SKEL_Spine_Root', pos: [0.02, -0.14, 0], bindRot: [0, 0, 0, 1], category: 'macro' },
    { name: 'SKEL_Spine1', label: 'Torace', boneId: 24816, parent: 'SKEL_Spine0', pos: [0, -0.18, 0], bindRot: [0, 0, 0, 1], category: 'macro' },
    { name: 'SKEL_Spine2', label: 'Garrese', boneId: 24817, parent: 'SKEL_Spine1', pos: [0, -0.20, 0], bindRot: [0, 0, 0, 1], category: 'macro' },
    { name: 'SKEL_Neck_1', label: 'Collo', boneId: 39317, parent: 'SKEL_Spine2', pos: [0.08, -0.14, 0], bindRot: [0, 0, 0, 1], category: 'macro' },
    { name: 'SKEL_Head', label: 'Testa', boneId: 31086, parent: 'SKEL_Neck_1', pos: [0.12, -0.10, 0], bindRot: [0, 0, 0, 1], category: 'macro' },
    { name: 'SKEL_Tail_01', label: 'Coda Base', boneId: 839, parent: 'SKEL_Pelvis', pos: [-0.04, 0.08, 0], bindRot: [0, 0, 0, 1], category: 'macro' },
    { name: 'SKEL_Tail_02', label: 'Coda Punta', boneId: 840, parent: 'SKEL_Tail_01', pos: [0, 0.15, 0], bindRot: [0, 0, 0, 1], category: 'macro' },
    { name: 'SKEL_L_Thigh', label: 'Zampa Post. Sx', boneId: 58271, parent: 'SKEL_Pelvis', pos: [0.04, 0, -0.10], bindRot: [0, 0, 0, 1], category: 'macro', mirrorPair: 'SKEL_R_Thigh' },
    { name: 'SKEL_L_Calf', label: 'Stinco Post. Sx', boneId: 63931, parent: 'SKEL_L_Thigh', pos: [0.26, 0, 0], bindRot: [0, 0, 0, 1], category: 'macro', mirrorPair: 'SKEL_R_Calf' },
    { name: 'SKEL_L_Foot', label: 'Zampa Sx', boneId: 14201, parent: 'SKEL_L_Calf', pos: [0.26, 0, 0], bindRot: [0, 0, S, S], category: 'macro', mirrorPair: 'SKEL_R_Foot' },
    { name: 'SKEL_R_Thigh', label: 'Zampa Post. Dx', boneId: 51826, parent: 'SKEL_Pelvis', pos: [0.04, 0, 0.10], bindRot: [0, 0, 0, 1], category: 'macro', mirrorPair: 'SKEL_L_Thigh' },
    { name: 'SKEL_R_Calf', label: 'Stinco Post. Dx', boneId: 36864, parent: 'SKEL_R_Thigh', pos: [0.26, 0, 0], bindRot: [0, 0, 0, 1], category: 'macro', mirrorPair: 'SKEL_L_Calf' },
    { name: 'SKEL_R_Foot', label: 'Zampa Dx', boneId: 52301, parent: 'SKEL_R_Calf', pos: [0.26, 0, 0], bindRot: [0, 0, S, S], category: 'macro', mirrorPair: 'SKEL_L_Foot' },
    { name: 'SKEL_L_UpperArm', label: 'Zampa Ant. Sx', boneId: 45509, parent: 'SKEL_Spine2', pos: [-0.04, -0.06, 0.11], bindRot: [0, 1, 0, 0], category: 'macro', mirrorPair: 'SKEL_R_UpperArm' },
    { name: 'SKEL_L_Forearm', label: 'Avambr. Ant. Sx', boneId: 61163, parent: 'SKEL_L_UpperArm', pos: [0.26, 0, 0], bindRot: [0, 0, 0, 1], category: 'macro', mirrorPair: 'SKEL_R_Forearm' },
    { name: 'SKEL_L_Hand', label: 'Piede Ant. Sx', boneId: 18905, parent: 'SKEL_L_Forearm', pos: [0.25, 0, 0], bindRot: [0, 0, S, S], category: 'macro', mirrorPair: 'SKEL_R_Hand' },
    { name: 'SKEL_R_UpperArm', label: 'Zampa Ant. Dx', boneId: 40269, parent: 'SKEL_Spine2', pos: [-0.04, -0.06, -0.11], bindRot: [0, 1, 0, 0], category: 'macro', mirrorPair: 'SKEL_L_UpperArm' },
    { name: 'SKEL_R_Forearm', label: 'Avambr. Ant. Dx', boneId: 28252, parent: 'SKEL_R_UpperArm', pos: [0.26, 0, 0], bindRot: [0, 0, 0, 1], category: 'macro', mirrorPair: 'SKEL_L_Forearm' },
    { name: 'SKEL_R_Hand', label: 'Piede Ant. Dx', boneId: 57005, parent: 'SKEL_R_Forearm', pos: [0.25, 0, 0], bindRot: [0, 0, S, S], category: 'macro', mirrorPair: 'SKEL_L_Hand' },
  ];
}

export const SKELETONS: Record<PedModelType, BoneDef[]> = {
  MP_M: buildHumanFromSkel(false),
  MP_F: buildHumanFromSkel(true),
  Dog: buildDogSkeleton(),
};

export function getBoneMap(model: PedModelType): Map<string, BoneDef> {
  const m = new Map<string, BoneDef>();
  for (const b of SKELETONS[model]) m.set(b.name, b);
  return m;
}

export function getBoneById(model: PedModelType, boneId: number): BoneDef | undefined {
  return SKELETONS[model].find((b) => b.boneId === boneId);
}

/** Exact .skel bind/rest pose (A-pose in mp_m_freemode_01.skel) */
export function createRestPoseBones(model: PedModelType): Record<string, BoneTransform> {
  const out: Record<string, BoneTransform> = {};
  for (const b of SKELETONS[model]) {
    out[b.name] = {
      rot: [...b.bindRot],
      ...(b.name === 'SKEL_ROOT' ? { pos: [...b.pos] } : {}),
    };
  }
  return out;
}

/** True horizontal T-Pose (raises arms from .skel A-pose to horizontal) */
export function createTPoseBones(model: PedModelType): Record<string, BoneTransform> {
  const out = createRestPoseBones(model);
  if (model === 'Dog') return out;
  const map = getBoneMap(model);
  const lClav = map.get('SKEL_L_Clavicle');
  const rClav = map.get('SKEL_R_Clavicle');
  const lU = map.get('SKEL_L_UpperArm');
  const rU = map.get('SKEL_R_UpperArm');
  if (lClav) out['SKEL_L_Clavicle'] = { rot: applyDeltaEuler(lClav.bindRot, 0, 0.25, 0) };
  if (rClav) out['SKEL_R_Clavicle'] = { rot: applyDeltaEuler(rClav.bindRot, 0, -0.25, 0) };
  if (lU) out['SKEL_L_UpperArm'] = { rot: applyDeltaEuler(lU.bindRot, 0, 0.72, -0.1) };
  if (rU) out['SKEL_R_UpperArm'] = { rot: applyDeltaEuler(rU.bindRot, 0, -0.72, -0.1) };
  return out;
}

export function applyDeltaEuler(
  bindRot: [number, number, number, number],
  rx: number,
  ry: number,
  rz: number
): [number, number, number, number] {
  const qBind = new THREE.Quaternion(...bindRot);
  const qDelta = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'XYZ'));
  const qRes = qBind.multiply(qDelta).normalize();
  return [qRes.x, qRes.y, qRes.z, qRes.w];
}

/** Exact GTA V sagittal mirror from mp_m_freemode_01.skel: (-qx, -qy, +qz, +qw) */
export function computeMirroredRotation(
  _sourceBone: BoneDef,
  _targetBone: BoneDef,
  sourceRot: [number, number, number, number]
): [number, number, number, number] {
  const q = new THREE.Quaternion(-sourceRot[0], -sourceRot[1], sourceRot[2], sourceRot[3]).normalize();
  return [q.x, q.y, q.z, q.w];
}

export function sampleClipAtFrame(
  keyframes: Keyframe[],
  frame: number,
  model: PedModelType
): Record<string, BoneTransform> {
  const base = createRestPoseBones(model);
  if (keyframes.length === 0) return base;

  const sorted = keyframes.length > 1 ? [...keyframes].sort((a, b) => a.frame - b.frame) : keyframes;

  if (frame <= sorted[0].frame || sorted.length === 1) {
    return mergePose(base, sorted[0].bones);
  }
  if (frame >= sorted[sorted.length - 1].frame) {
    return mergePose(base, sorted[sorted.length - 1].bones);
  }

  let prev = sorted[0];
  let next = sorted[sorted.length - 1];
  for (let i = 0; i < sorted.length - 1; i++) {
    if (frame >= sorted[i].frame && frame <= sorted[i + 1].frame) {
      prev = sorted[i];
      next = sorted[i + 1];
      break;
    }
  }

  const span = next.frame - prev.frame;
  const alpha = span > 0 ? (frame - prev.frame) / span : 0;

  const qA = new THREE.Quaternion();
  const qB = new THREE.Quaternion();
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();

  for (const name of Object.keys(base)) {
    const a = prev.bones[name] ?? base[name];
    const b = next.bones[name] ?? base[name];
    qA.set(a.rot[0], a.rot[1], a.rot[2], a.rot[3]);
    qB.set(b.rot[0], b.rot[1], b.rot[2], b.rot[3]);
    qA.slerp(qB, alpha).normalize();

    const transform: BoneTransform = { rot: [qA.x, qA.y, qA.z, qA.w] };
    if (a.pos || b.pos) {
      const pa = a.pos ?? [0, 0, 0];
      const pb = b.pos ?? [0, 0, 0];
      vA.set(pa[0], pa[1], pa[2]);
      vB.set(pb[0], pb[1], pb[2]);
      vA.lerp(vB, alpha);
      transform.pos = [vA.x, vA.y, vA.z];
    }
    base[name] = transform;
  }
  return base;
}

function mergePose(
  base: Record<string, BoneTransform>,
  override: Record<string, BoneTransform>
): Record<string, BoneTransform> {
  const out = { ...base };
  for (const [k, v] of Object.entries(override)) {
    if (out[k]) {
      out[k] = {
        rot: [...v.rot],
        ...(v.pos ? { pos: [...v.pos] } : out[k].pos ? { pos: [...out[k].pos!] } : {}),
      };
    }
  }
  return out;
}
