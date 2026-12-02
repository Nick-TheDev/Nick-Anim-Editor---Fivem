export type PedModelType = 'MP_M' | 'MP_F' | 'Dog';

export type GizmoMode = 'rotate' | 'translate';
export type GizmoSpace = 'local' | 'world';
export type AxisLock = 'none' | 'X' | 'Y' | 'Z';

export interface BoneTransform {
  /** Local quaternion [x, y, z, w] in GTA V bone space */
  rot: [number, number, number, number];
  /** Optional local position [x, y, z] in GTA V bone space (mainly SKEL_ROOT) */
  pos?: [number, number, number];
}

export interface Keyframe {
  frame: number;
  bones: Record<string, BoneTransform>;
}

export interface AnimationClip {
  name: string;
  dictName: string;
  fps: number;
  duration: number;
  totalFrames: number;
  looped: boolean;
  keyframes: Keyframe[];
}

export interface SavedPose {
  id: string;
  name: string;
  model: PedModelType;
  bones: Record<string, BoneTransform>;
  createdAt: number;
}

export interface ReferenceMeshItem {
  id: string;
  name: string;
  format: 'ydr' | 'glb' | 'obj';
  attachBone: string; // 'NONE' or bone name like 'SKEL_R_Hand'
  pos: [number, number, number];
  rot: [number, number, number]; // degrees
  scale: number;
  visible: boolean;
  /** Raw geometry data stored in memory / Three Object3D ref map */
  trianglesCount: number;
}

export interface PedSlot {
  id: 'A' | 'B';
  label: string;
  model: PedModelType;
  visible: boolean;
  offset: [number, number, number];
  clip: AnimationClip;
}

export interface EditorSettings {
  showMacroHandles: boolean;
  showFingerHandles: boolean;
  transparentMesh: boolean;
  mirrorEditing: boolean;
  gizmoMode: GizmoMode;
  gizmoSpace: GizmoSpace;
  axisLock: AxisLock;
}
