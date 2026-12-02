import type { AnimationClip, BoneTransform, Keyframe, PedModelType } from '../types/animation';
import { applyDeltaEuler, createRestPoseBones, getBoneMap } from './gtaBones';

export interface PresetEntry {
  id: string;
  name: string;
  category: 'Combattimento' | 'Base / Idle' | 'Movimento' | 'Social / RP' | 'Azione' | 'Animale';
  description: string;
  models: PedModelType[];
  fps: number;
  duration: number;
  looped: boolean;
  build: (model: PedModelType) => AnimationClip;
}

function makePose(
  model: PedModelType,
  deltas: Record<string, [number, number, number]>,
  rootPos?: [number, number, number]
): Record<string, BoneTransform> {
  const pose = createRestPoseBones(model);
  const map = getBoneMap(model);
  for (const [bName, [rx, ry, rz]] of Object.entries(deltas)) {
    const def = map.get(bName);
    if (!def) continue;
    pose[bName] = {
      ...(pose[bName] ?? {}),
      rot: applyDeltaEuler(def.bindRot, rx, ry, rz),
    };
  }
  if (rootPos && pose['SKEL_ROOT']) {
    pose['SKEL_ROOT'] = { ...pose['SKEL_ROOT'], pos: rootPos };
  }
  return pose;
}

function buildClip(
  name: string,
  fps: number,
  duration: number,
  looped: boolean,
  keyframes: Keyframe[]
): AnimationClip {
  const totalFrames = Math.max(2, Math.round(duration * fps));
  return {
    name,
    dictName: `nick_${name}`,
    fps,
    duration,
    totalFrames,
    looped,
    keyframes,
  };
}

export const PRESET_ANIMATIONS: PresetEntry[] = [
  {
    id: 'idle_relaxed',
    name: 'idle_relaxed',
    category: 'Base / Idle',
    description: 'Postura naturale in piedi con respirazione leggera.',
    models: ['MP_M', 'MP_F'],
    fps: 30,
    duration: 2.4,
    looped: true,
    build: (model) => {
      const k0 = makePose(model, {
        SKEL_L_UpperArm: [0, -0.45, 0.08],
        SKEL_L_Forearm: [0, 0, 0.22],
        SKEL_R_UpperArm: [0, 0.45, 0.08],
        SKEL_R_Forearm: [0, 0, 0.22],
        SKEL_Spine1: [0, 0, 0.03],
        SKEL_Head: [0, 0, 0.04],
      });
      const kMid = makePose(model, {
        SKEL_L_UpperArm: [0, -0.42, 0.1],
        SKEL_L_Forearm: [0, 0, 0.28],
        SKEL_R_UpperArm: [0, 0.42, 0.1],
        SKEL_R_Forearm: [0, 0, 0.28],
        SKEL_Spine1: [0, 0, -0.02],
        SKEL_Spine2: [0, 0, -0.02],
        SKEL_Head: [0, 0, 0.06],
      });
      return buildClip('idle_relaxed', 30, 2.4, true, [
        { frame: 0, bones: k0 },
        { frame: 36, bones: kMid },
        { frame: 72, bones: k0 },
      ]);
    },
  },
  {
    id: 'combat_stance',
    name: 'combat_stance_01',
    category: 'Combattimento',
    description: 'Guardia da combattimento con oscillazione fluida del busto.',
    models: ['MP_M', 'MP_F'],
    fps: 30,
    duration: 2.0,
    looped: true,
    build: (model) => {
      const a = makePose(
        model,
        {
          SKEL_ROOT: [0, 0, -0.58],
          SKEL_Spine_Root: [0.12, 0, 0.14],
          SKEL_Spine1: [0.1, 0, 0.08],
          SKEL_Head: [-0.15, 0, 0.22],
          SKEL_L_UpperArm: [-0.18, 0.25, 0.95],
          SKEL_L_Forearm: [0.25, 0.15, 1.55],
          SKEL_R_UpperArm: [0.18, -0.35, 1.15],
          SKEL_R_Forearm: [-0.25, -0.15, 1.68],
          SKEL_L_Thigh: [0.1, 0.15, 0.42],
          SKEL_L_Calf: [0, 0, -0.55],
          SKEL_R_Thigh: [-0.1, -0.15, -0.32],
          SKEL_R_Calf: [0, 0, -0.45],
        },
        [0.007, 0.002, -0.14]
      );
      const b = makePose(
        model,
        {
          SKEL_ROOT: [0, 0, -0.58],
          SKEL_Spine_Root: [0.15, 0.03, 0.18],
          SKEL_Spine1: [0.12, 0, 0.1],
          SKEL_Head: [-0.15, 0, 0.25],
          SKEL_L_UpperArm: [-0.2, 0.28, 1.02],
          SKEL_L_Forearm: [0.25, 0.15, 1.62],
          SKEL_R_UpperArm: [0.2, -0.38, 1.22],
          SKEL_R_Forearm: [-0.25, -0.15, 1.74],
          SKEL_L_Thigh: [0.1, 0.15, 0.48],
          SKEL_L_Calf: [0, 0, -0.62],
          SKEL_R_Thigh: [-0.1, -0.15, -0.36],
          SKEL_R_Calf: [0, 0, -0.52],
        },
        [0.007, 0.002, -0.17]
      );
      return buildClip('combat_stance_01', 30, 2.0, true, [
        { frame: 0, bones: a },
        { frame: 30, bones: b },
        { frame: 60, bones: a },
      ]);
    },
  },
  {
    id: 'walk_cycle',
    name: 'walk_cycle',
    category: 'Movimento',
    description: 'Ciclo di camminata bilanciato con oscillazione braccia e bacino.',
    models: ['MP_M', 'MP_F'],
    fps: 30,
    duration: 1.2,
    looped: true,
    build: (model) => {
      const f0 = makePose(
        model,
        {
          SKEL_L_Thigh: [0, 0, 0.42],
          SKEL_L_Calf: [0, 0, -0.12],
          SKEL_R_Thigh: [0, 0, -0.38],
          SKEL_R_Calf: [0, 0, -0.45],
          SKEL_L_UpperArm: [0, -0.42, -0.35],
          SKEL_L_Forearm: [0, 0, 0.22],
          SKEL_R_UpperArm: [0, 0.42, 0.42],
          SKEL_R_Forearm: [0, 0, 0.35],
          SKEL_Spine1: [-0.08, 0, 0.04],
        },
        [0, 0.007, -0.04]
      );
      const f9 = makePose(
        model,
        {
          SKEL_L_Thigh: [0, 0, 0.05],
          SKEL_L_Calf: [0, 0, -0.08],
          SKEL_R_Thigh: [0, 0, 0.16],
          SKEL_R_Calf: [0, 0, -0.75],
          SKEL_L_UpperArm: [0, -0.44, 0],
          SKEL_L_Forearm: [0, 0, 0.25],
          SKEL_R_UpperArm: [0, 0.44, 0],
          SKEL_R_Forearm: [0, 0, 0.25],
          SKEL_Spine1: [0, 0, 0.02],
        },
        [0, 0.007, -0.01]
      );
      const f18 = makePose(
        model,
        {
          SKEL_L_Thigh: [0, 0, -0.38],
          SKEL_L_Calf: [0, 0, -0.45],
          SKEL_R_Thigh: [0, 0, 0.42],
          SKEL_R_Calf: [0, 0, -0.12],
          SKEL_L_UpperArm: [0, -0.42, 0.42],
          SKEL_L_Forearm: [0, 0, 0.35],
          SKEL_R_UpperArm: [0, 0.42, -0.35],
          SKEL_R_Forearm: [0, 0, 0.22],
          SKEL_Spine1: [0.08, 0, 0.04],
        },
        [0, 0.007, -0.04]
      );
      const f27 = makePose(
        model,
        {
          SKEL_L_Thigh: [0, 0, 0.16],
          SKEL_L_Calf: [0, 0, -0.75],
          SKEL_R_Thigh: [0, 0, 0.05],
          SKEL_R_Calf: [0, 0, -0.08],
          SKEL_L_UpperArm: [0, -0.44, 0],
          SKEL_L_Forearm: [0, 0, 0.25],
          SKEL_R_UpperArm: [0, 0.44, 0],
          SKEL_R_Forearm: [0, 0, 0.25],
          SKEL_Spine1: [0, 0, 0.02],
        },
        [0, 0.007, -0.01]
      );
      return buildClip('walk_cycle', 30, 1.2, true, [
        { frame: 0, bones: f0 },
        { frame: 9, bones: f9 },
        { frame: 18, bones: f18 },
        { frame: 27, bones: f27 },
        { frame: 36, bones: f0 },
      ]);
    },
  },
  {
    id: 'run_sprint',
    name: 'sprint_loop',
    category: 'Movimento',
    description: 'Corsa veloce con inclinazione in avanti e ginocchia alte.',
    models: ['MP_M', 'MP_F'],
    fps: 30,
    duration: 0.8,
    looped: true,
    build: (model) => {
      const a = makePose(
        model,
        {
          SKEL_Spine_Root: [0, 0, 0.22],
          SKEL_L_Thigh: [0, 0, 0.82],
          SKEL_L_Calf: [0, 0, -0.35],
          SKEL_R_Thigh: [0, 0, -0.65],
          SKEL_R_Calf: [0, 0, -1.25],
          SKEL_L_UpperArm: [0, -0.25, -0.75],
          SKEL_L_Forearm: [0, 0, 1.45],
          SKEL_R_UpperArm: [0, 0.25, 0.85],
          SKEL_R_Forearm: [0, 0, 1.35],
        },
        [0, 0.007, -0.08]
      );
      const b = makePose(
        model,
        {
          SKEL_Spine_Root: [0, 0, 0.22],
          SKEL_L_Thigh: [0, 0, -0.65],
          SKEL_L_Calf: [0, 0, -1.25],
          SKEL_R_Thigh: [0, 0, 0.82],
          SKEL_R_Calf: [0, 0, -0.35],
          SKEL_L_UpperArm: [0, -0.25, 0.85],
          SKEL_L_Forearm: [0, 0, 1.35],
          SKEL_R_UpperArm: [0, 0.25, -0.75],
          SKEL_R_Forearm: [0, 0, 1.45],
        },
        [0, 0.007, -0.08]
      );
      return buildClip('sprint_loop', 30, 0.8, true, [
        { frame: 0, bones: a },
        { frame: 12, bones: b },
        { frame: 24, bones: a },
      ]);
    },
  },
  {
    id: 'salute_military',
    name: 'salute_military',
    category: 'Social / RP',
    description: 'Saluto militare con braccio destro alla fronte.',
    models: ['MP_M', 'MP_F'],
    fps: 30,
    duration: 2.0,
    looped: false,
    build: (model) => {
      const rest = makePose(model, {
        SKEL_L_UpperArm: [0, -0.45, 0],
        SKEL_R_UpperArm: [0, 0.45, 0],
      });
      const salute = makePose(model, {
        SKEL_L_UpperArm: [0, -0.45, 0],
        SKEL_R_UpperArm: [0.35, -0.85, 0.65],
        SKEL_R_Forearm: [-0.25, 0, 1.95],
        SKEL_R_Hand: [0, 0, 0],
      });
      return buildClip('salute_military', 30, 2.0, false, [
        { frame: 0, bones: rest },
        { frame: 15, bones: salute },
        { frame: 45, bones: salute },
        { frame: 60, bones: rest },
      ]);
    },
  },
  {
    id: 'wave_hello',
    name: 'wave_hello',
    category: 'Social / RP',
    description: 'Saluto amichevole con la mano destra alzata.',
    models: ['MP_M', 'MP_F'],
    fps: 30,
    duration: 2.0,
    looped: true,
    build: (model) => {
      const w1 = makePose(model, {
        SKEL_L_UpperArm: [0, -0.45, 0.05],
        SKEL_R_UpperArm: [0, -1.1, 0.35],
        SKEL_R_Forearm: [0, 0.25, 1.25],
        SKEL_R_Hand: [0, -0.25, 0],
      });
      const w2 = makePose(model, {
        SKEL_L_UpperArm: [0, -0.45, 0.05],
        SKEL_R_UpperArm: [0, -1.1, 0.35],
        SKEL_R_Forearm: [0, -0.25, 0.95],
        SKEL_R_Hand: [0, 0.25, 0],
      });
      return buildClip('wave_hello', 30, 2.0, true, [
        { frame: 0, bones: w1 },
        { frame: 15, bones: w2 },
        { frame: 30, bones: w1 },
        { frame: 45, bones: w2 },
        { frame: 60, bones: w1 },
      ]);
    },
  },
  {
    id: 'aim_pistol',
    name: 'aim_pistol_2h',
    category: 'Combattimento',
    description: 'Mira tattica a due mani con pistola.',
    models: ['MP_M', 'MP_F'],
    fps: 30,
    duration: 1.5,
    looped: true,
    build: (model) => {
      const aim1 = makePose(
        model,
        {
          SKEL_Spine_Root: [-0.15, 0, 0.08],
          SKEL_Head: [0.12, 0, 0],
          SKEL_R_UpperArm: [0.15, -0.68, 1.25],
          SKEL_R_Forearm: [0, 0, 0.28],
          SKEL_L_UpperArm: [-0.15, 0.68, 1.15],
          SKEL_L_Forearm: [0, 0, 0.55],
          SKEL_L_Thigh: [0, 0.08, 0.18],
          SKEL_L_Calf: [0, 0, -0.22],
          SKEL_R_Thigh: [0, -0.08, -0.15],
          SKEL_R_Calf: [0, 0, -0.2],
        },
        [0, 0.007, -0.06]
      );
      const aim2 = makePose(
        model,
        {
          SKEL_Spine_Root: [-0.15, 0, 0.1],
          SKEL_Head: [0.12, 0, 0],
          SKEL_R_UpperArm: [0.15, -0.7, 1.27],
          SKEL_R_Forearm: [0, 0, 0.3],
          SKEL_L_UpperArm: [-0.15, 0.7, 1.17],
          SKEL_L_Forearm: [0, 0, 0.57],
          SKEL_L_Thigh: [0, 0.08, 0.18],
          SKEL_L_Calf: [0, 0, -0.22],
          SKEL_R_Thigh: [0, -0.08, -0.15],
          SKEL_R_Calf: [0, 0, -0.2],
        },
        [0, 0.007, -0.07]
      );
      return buildClip('aim_pistol_2h', 30, 1.5, true, [
        { frame: 0, bones: aim1 },
        { frame: 22, bones: aim2 },
        { frame: 45, bones: aim1 },
      ]);
    },
  },
  {
    id: 'phone_call',
    name: 'phone_call',
    category: 'Azione',
    description: 'Chiamata al cellulare con mano destra all’orecchio.',
    models: ['MP_M', 'MP_F'],
    fps: 30,
    duration: 2.0,
    looped: true,
    build: (model) => {
      const p1 = makePose(model, {
        SKEL_L_UpperArm: [0, -0.45, 0.05],
        SKEL_L_Forearm: [0, 0, 0.25],
        SKEL_R_UpperArm: [0.25, -0.45, 0.85],
        SKEL_R_Forearm: [-0.2, 0, 1.85],
        SKEL_Head: [0, 0.08, 0.05],
      });
      const p2 = makePose(model, {
        SKEL_L_UpperArm: [0, -0.45, 0.08],
        SKEL_L_Forearm: [0, 0, 0.3],
        SKEL_R_UpperArm: [0.25, -0.45, 0.88],
        SKEL_R_Forearm: [-0.2, 0, 1.88],
        SKEL_Head: [-0.05, 0.1, 0.08],
      });
      return buildClip('phone_call', 30, 2.0, true, [
        { frame: 0, bones: p1 },
        { frame: 30, bones: p2 },
        { frame: 60, bones: p1 },
      ]);
    },
  },
  {
    id: 'sit_chair',
    name: 'sit_chair',
    category: 'Social / RP',
    description: 'Seduto su sedia/panca con braccia appoggiate.',
    models: ['MP_M', 'MP_F'],
    fps: 30,
    duration: 2.0,
    looped: true,
    build: (model) => {
      const s1 = makePose(
        model,
        {
          SKEL_Spine_Root: [0, 0, -0.05],
          SKEL_L_Thigh: [0, 0.05, 1.48],
          SKEL_L_Calf: [0, 0, -1.48],
          SKEL_R_Thigh: [0, -0.05, 1.48],
          SKEL_R_Calf: [0, 0, -1.48],
          SKEL_L_UpperArm: [0, -0.35, 0.35],
          SKEL_L_Forearm: [0, 0, 0.65],
          SKEL_R_UpperArm: [0, 0.35, 0.35],
          SKEL_R_Forearm: [0, 0, 0.65],
        },
        [0, 0.007, -0.44]
      );
      const s2 = makePose(
        model,
        {
          SKEL_Spine_Root: [0, 0, -0.02],
          SKEL_Head: [0.06, 0, 0.05],
          SKEL_L_Thigh: [0, 0.05, 1.48],
          SKEL_L_Calf: [0, 0, -1.48],
          SKEL_R_Thigh: [0, -0.05, 1.48],
          SKEL_R_Calf: [0, 0, -1.48],
          SKEL_L_UpperArm: [0, -0.35, 0.35],
          SKEL_L_Forearm: [0, 0, 0.65],
          SKEL_R_UpperArm: [0, 0.35, 0.35],
          SKEL_R_Forearm: [0, 0, 0.65],
        },
        [0, 0.007, -0.44]
      );
      return buildClip('sit_chair', 30, 2.0, true, [
        { frame: 0, bones: s1 },
        { frame: 30, bones: s2 },
        { frame: 60, bones: s1 },
      ]);
    },
  },
  {
    id: 'crouch_stealth',
    name: 'crouch_stealth',
    category: 'Azione',
    description: 'Posizione accovacciata stealth.',
    models: ['MP_M', 'MP_F'],
    fps: 30,
    duration: 1.6,
    looped: true,
    build: (model) => {
      const c1 = makePose(
        model,
        {
          SKEL_Spine_Root: [0, 0, 0.28],
          SKEL_Head: [0, 0, -0.22],
          SKEL_L_Thigh: [0, 0.14, 1.15],
          SKEL_L_Calf: [0, 0, -1.85],
          SKEL_R_Thigh: [0, -0.14, 0.95],
          SKEL_R_Calf: [0, 0, -1.65],
          SKEL_L_UpperArm: [0, -0.2, 0.5],
          SKEL_L_Forearm: [0, 0, 0.85],
          SKEL_R_UpperArm: [0, 0.2, 0.5],
          SKEL_R_Forearm: [0, 0, 0.85],
        },
        [0, 0.007, -0.38]
      );
      return buildClip('crouch_stealth', 30, 1.6, true, [
        { frame: 0, bones: c1 },
        { frame: 48, bones: c1 },
      ]);
    },
  },
  {
    id: 'hands_up',
    name: 'hands_up',
    category: 'Social / RP',
    description: 'Mani in alto (resa / rapina).',
    models: ['MP_M', 'MP_F'],
    fps: 30,
    duration: 2.0,
    looped: true,
    build: (model) => {
      const h1 = makePose(model, {
        SKEL_L_UpperArm: [0, 1.05, 0.35],
        SKEL_L_Forearm: [0, 0, 1.05],
        SKEL_R_UpperArm: [0, -1.05, 0.35],
        SKEL_R_Forearm: [0, 0, 1.05],
        SKEL_Head: [0, 0, 0.05],
      });
      const h2 = makePose(model, {
        SKEL_L_UpperArm: [0, 1.12, 0.38],
        SKEL_L_Forearm: [0, 0, 1.1],
        SKEL_R_UpperArm: [0, -1.12, 0.38],
        SKEL_R_Forearm: [0, 0, 1.1],
        SKEL_Head: [0.05, 0, 0.08],
      });
      return buildClip('hands_up', 30, 2.0, true, [
        { frame: 0, bones: h1 },
        { frame: 30, bones: h2 },
        { frame: 60, bones: h1 },
      ]);
    },
  },
  {
    id: 'dog_sit_wag',
    name: 'dog_sit_wag',
    category: 'Animale',
    description: 'Cane seduto che scodinzola.',
    models: ['Dog'],
    fps: 30,
    duration: 1.2,
    looped: true,
    build: () => {
      const d1 = makePose(
        'Dog',
        {
          SKEL_Spine0: [0, 0, -0.45],
          SKEL_Spine1: [0, 0, -0.22],
          SKEL_Neck_1: [0, 0, 0.25],
          SKEL_L_Thigh: [0, 0.05, 0.85],
          SKEL_L_Calf: [0, 0, -0.95],
          SKEL_R_Thigh: [0, -0.05, 0.85],
          SKEL_R_Calf: [0, 0, -0.95],
          SKEL_Tail_01: [0, 0.45, 0],
          SKEL_Tail_02: [0, 0.35, 0],
        },
        [0, 0, -0.14]
      );
      const d2 = makePose(
        'Dog',
        {
          SKEL_Spine0: [0, 0, -0.45],
          SKEL_Spine1: [0, 0, -0.22],
          SKEL_Neck_1: [0, 0, 0.25],
          SKEL_L_Thigh: [0, 0.05, 0.85],
          SKEL_L_Calf: [0, 0, -0.95],
          SKEL_R_Thigh: [0, -0.05, 0.85],
          SKEL_R_Calf: [0, 0, -0.95],
          SKEL_Tail_01: [0, -0.45, 0],
          SKEL_Tail_02: [0, -0.35, 0],
        },
        [0, 0, -0.14]
      );
      return buildClip('dog_sit_wag', 30, 1.2, true, [
        { frame: 0, bones: d1 },
        { frame: 18, bones: d2 },
        { frame: 36, bones: d1 },
      ]);
    },
  },
];
