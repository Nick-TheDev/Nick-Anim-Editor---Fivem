import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import type {
  AxisLock,
  BoneTransform,
  EditorSettings,
  PedSlot,
  ReferenceMeshItem,
} from '../types/animation';
import { computeMirroredRotation, getBoneMap } from '../engine/gtaBones';
import { applyPoseToRig, buildPedRig, extractPoseFromRig, type BuiltPedRig } from '../engine/pedMeshBuilder';

interface Viewport3DProps {
  peds: PedSlot[];
  activePedId: 'A' | 'B';
  currentPoses: Record<'A' | 'B', Record<string, BoneTransform>>;
  selectedBones: string[];
  settings: EditorSettings;
  refMeshes: Array<{ meta: ReferenceMeshItem; object: THREE.Object3D }>;
  onSelectBones: (bones: string[], pedId?: 'A' | 'B') => void;
  onPoseChanged: (pedId: 'A' | 'B', pose: Record<string, BoneTransform>, commitUndo: boolean) => void;
  onUpdateSetting: <K extends keyof EditorSettings>(key: K, val: EditorSettings[K]) => void;
  onUndo: () => void;
  onRedo: () => void;
}

function createCheckerTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cells = 8;
  const step = size / cells;
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#cdd5e0' : '#9aa7b8';
      ctx.fillRect(x * step, y * step, step, step);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(24, 24);
  tex.anisotropy = 8;
  return tex;
}

function createSkyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#7292b8');
  grad.addColorStop(0.42, '#b9cde2');
  grad.addColorStop(0.54, '#e6eef7');
  grad.addColorStop(1.0, '#dce5f0');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 4, 512);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const Viewport3D: React.FC<Viewport3DProps> = ({
  peds,
  activePedId,
  currentPoses,
  selectedBones,
  settings,
  refMeshes,
  onSelectBones,
  onPoseChanged,
  onUpdateSetting,
  onUndo,
  onRedo,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [fps, setFps] = useState(60);
  const [hoveredBone, setHoveredBone] = useState<string | null>(null);

  const latestRef = useRef({
    peds,
    activePedId,
    selectedBones,
    settings,
    onSelectBones,
    onPoseChanged,
    onUpdateSetting,
    onUndo,
    onRedo,
  });
  latestRef.current = {
    peds,
    activePedId,
    selectedBones,
    settings,
    onSelectBones,
    onPoseChanged,
    onUpdateSetting,
    onUndo,
    onRedo,
  };

  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const orbitRef = useRef<OrbitControls | null>(null);
  const gizmoRef = useRef<TransformControls | null>(null);
  const rigsRef = useRef<Map<'A' | 'B', BuiltPedRig>>(new Map());
  const hoveredBoneRef = useRef<string | null>(null);
  const isGizmoDraggingRef = useRef(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const scene = new THREE.Scene();
    const skyTex = createSkyTexture();
    scene.background = skyTex;
    scene.fog = new THREE.Fog('#dce5f0', 18, 52);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(44, el.clientWidth / el.clientHeight, 0.05, 120);
    camera.position.set(1.4, 1.55, 2.55);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(el.clientWidth, el.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    el.appendChild(renderer.domElement);

    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x64748b, 1.05);
    scene.add(hemi);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.15);
    dirLight.position.set(4, 7, 5);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(1024, 1024);
    dirLight.shadow.camera.near = 0.5;
    dirLight.shadow.camera.far = 20;
    dirLight.shadow.camera.left = -3;
    dirLight.shadow.camera.right = 3;
    dirLight.shadow.camera.top = 3;
    dirLight.shadow.camera.bottom = -3;
    scene.add(dirLight);

    const rimLight = new THREE.DirectionalLight(0xbae6fd, 0.45);
    rimLight.position.set(-4, 3, -4);
    scene.add(rimLight);

    const checkerTex = createCheckerTexture();
    const floorGeo = new THREE.PlaneGeometry(80, 80);
    const floorMat = new THREE.MeshStandardMaterial({
      map: checkerTex,
      roughness: 0.88,
      metalness: 0.04,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.target.set(0, 0.95, 0);
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.08;
    orbit.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: THREE.MOUSE.PAN,
    };
    orbit.minDistance = 0.4;
    orbit.maxDistance = 16;
    orbit.maxPolarAngle = Math.PI * 0.495;
    orbit.update();
    orbitRef.current = orbit;

    const gizmo = new TransformControls(camera, renderer.domElement);
    gizmo.setSize(0.72);
    scene.add(gizmo.getHelper());
    gizmoRef.current = gizmo;

    let multiStartQuats = new Map<string, THREE.Quaternion>();
    let primaryStartQuat = new THREE.Quaternion();

    gizmo.addEventListener('dragging-changed', (event) => {
      const dragging = Boolean(event.value);
      isGizmoDraggingRef.current = dragging;
      orbit.enabled = !dragging;

      const { activePedId: pid, selectedBones: sel, onPoseChanged: commitPose } = latestRef.current;
      const rig = rigsRef.current.get(pid);
      if (!rig) return;

      if (dragging) {
        multiStartQuats.clear();
        const primary = sel[0] ? rig.bones.get(sel[0]) : undefined;
        if (primary) primaryStartQuat.copy(primary.quaternion);
        for (const bName of sel.slice(1)) {
          const obj = rig.bones.get(bName);
          if (obj) multiStartQuats.set(bName, obj.quaternion.clone());
        }
      } else {
        const pose = extractPoseFromRig(rig);
        commitPose(pid, pose, true);
      }
    });

    gizmo.addEventListener('objectChange', () => {
      const { activePedId: pid, peds: pedList, selectedBones: sel, settings: cfg, onPoseChanged: updatePose } =
        latestRef.current;
      const rig = rigsRef.current.get(pid);
      const pedSlot = pedList.find((p) => p.id === pid);
      if (!rig || !pedSlot || sel.length === 0) return;

      const primaryName = sel[0];
      const primaryObj = rig.bones.get(primaryName);
      if (!primaryObj) return;

      if (sel.length > 1 && cfg.gizmoMode === 'rotate') {
        const deltaQ = primaryStartQuat.clone().invert().multiply(primaryObj.quaternion);
        for (const extraName of sel.slice(1)) {
          const extraObj = rig.bones.get(extraName);
          const startQ = multiStartQuats.get(extraName);
          if (extraObj && startQ) {
            extraObj.quaternion.copy(startQ).multiply(deltaQ).normalize();
          }
        }
      }

      if (cfg.mirrorEditing && cfg.gizmoMode === 'rotate') {
        const bMap = getBoneMap(pedSlot.model);
        for (const bName of sel) {
          const def = bMap.get(bName);
          if (!def?.mirrorPair) continue;
          const targetDef = bMap.get(def.mirrorPair);
          const srcObj = rig.bones.get(bName);
          const tgtObj = rig.bones.get(def.mirrorPair);
          if (targetDef && srcObj && tgtObj && !sel.includes(def.mirrorPair)) {
            const mRot = computeMirroredRotation(def, targetDef, [
              srcObj.quaternion.x,
              srcObj.quaternion.y,
              srcObj.quaternion.z,
              srcObj.quaternion.w,
            ]);
            tgtObj.quaternion.set(mRot[0], mRot[1], mRot[2], mRot[3]);
          }
        }
      }

      updatePose(pid, extractPoseFromRig(rig), false);
    });

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPos = { x: 0, y: 0 };

    const getHitBone = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const hitPool: THREE.Mesh[] = [];
      for (const rig of rigsRef.current.values()) {
        if (!rig.worldGroup.visible) continue;
        for (const hm of rig.hitMeshes) {
          const cat = hm.userData.category;
          const { settings: cfg } = latestRef.current;
          if (cat === 'macro' && !cfg.showMacroHandles) continue;
          if (cat === 'finger' && !cfg.showFingerHandles) continue;
          hitPool.push(hm);
        }
      }

      const hits = raycaster.intersectObjects(hitPool, false);
      return hits[0]?.object?.userData as { boneName: string; pedId: 'A' | 'B' } | undefined;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (isGizmoDraggingRef.current) return;
      const hit = getHitBone(e.clientX, e.clientY);
      const next = hit ? `${hit.pedId}:${hit.boneName}` : null;
      if (next !== hoveredBoneRef.current) {
        hoveredBoneRef.current = next;
        setHoveredBone(hit ? hit.boneName : null);
        renderer.domElement.style.cursor = hit ? 'pointer' : 'default';
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      downPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.button !== 0 || isGizmoDraggingRef.current) return;
      const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
      if (dist > 5) return;

      const hit = getHitBone(e.clientX, e.clientY);
      if (!hit) return;

      const { activePedId: curPed, selectedBones: curSel, onSelectBones: select } = latestRef.current;
      if (e.shiftKey && hit.pedId === curPed) {
        const exists = curSel.includes(hit.boneName);
        const nextSel = exists
          ? curSel.filter((b) => b !== hit.boneName)
          : [...curSel, hit.boneName];
        select(nextSel, hit.pedId);
      } else {
        select([hit.boneName], hit.pedId);
      }
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const onKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      const { activePedId: pid, selectedBones: sel, settings: cfg, onUpdateSetting: setCfg, onUndo: undo, onRedo: redo } =
        latestRef.current;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        redo();
        return;
      }
      if (e.key.toLowerCase() === 'f' && sel.length > 0) {
        const rig = rigsRef.current.get(pid);
        const boneObj = rig?.bones.get(sel[0]);
        if (boneObj) {
          const wp = new THREE.Vector3();
          boneObj.getWorldPosition(wp);
          orbit.target.copy(wp);
          orbit.update();
        }
        return;
      }
      if (e.shiftKey && ['x', 'y', 'z'].includes(e.key.toLowerCase())) {
        const axis = e.key.toUpperCase() as AxisLock;
        setCfg('axisLock', cfg.axisLock === axis ? 'none' : axis);
        return;
      }
      if (e.key.toLowerCase() === 'w') {
        setCfg('gizmoMode', 'translate');
      } else if (e.key.toLowerCase() === 'e') {
        setCfg('gizmoMode', 'rotate');
      }
    };
    window.addEventListener('keydown', onKeyDown);

    const resizeObs = new ResizeObserver(() => {
      if (!el) return;
      camera.aspect = el.clientWidth / el.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(el.clientWidth, el.clientHeight);
    });
    resizeObs.observe(el);

    let rafId = 0;
    let frames = 0;
    let lastTime = performance.now();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      orbit.update();
      renderer.render(scene, camera);

      frames++;
      const now = performance.now();
      if (now - lastTime >= 500) {
        setFps(Math.round((frames * 1000) / (now - lastTime)));
        frames = 0;
        lastTime = now;
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      gizmo.dispose();
      orbit.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      checkerTex.dispose();
      skyTex.dispose();
      for (const r of rigsRef.current.values()) r.dispose();
      rigsRef.current.clear();
      renderer.dispose();
      if (el.contains(renderer.domElement)) el.removeChild(renderer.domElement);
    };
  }, []);

  const modelKey = peds.map((p) => `${p.id}:${p.model}:${p.visible}`).join('|');
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    for (const [id, rig] of rigsRef.current.entries()) {
      const slot = peds.find((p) => p.id === id);
      if (!slot || rig.worldGroup.userData.model !== slot.model) {
        scene.remove(rig.worldGroup);
        rig.dispose();
        rigsRef.current.delete(id);
      }
    }

    for (const slot of peds) {
      let rig = rigsRef.current.get(slot.id);
      if (!rig) {
        rig = buildPedRig(slot.model, slot.id, settings.transparentMesh);
        rig.worldGroup.userData.model = slot.model;
        scene.add(rig.worldGroup);
        rigsRef.current.set(slot.id, rig);
      }
      rig.worldGroup.visible = slot.visible;
      rig.worldGroup.position.set(slot.offset[0], slot.offset[1], slot.offset[2]);
    }
  }, [modelKey, peds, settings.transparentMesh]);

  useEffect(() => {
    if (isGizmoDraggingRef.current) return;
    for (const slot of peds) {
      const rig = rigsRef.current.get(slot.id);
      const pose = currentPoses[slot.id];
      if (rig && pose) {
        applyPoseToRig(rig, pose);
      }
    }
  }, [peds, currentPoses]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    const activeRig = rigsRef.current.get(activePedId);
    for (const item of refMeshes) {
      const { meta, object } = item;
      object.visible = meta.visible;
      object.position.set(meta.pos[0], meta.pos[1], meta.pos[2]);
      object.rotation.set(
        THREE.MathUtils.degToRad(meta.rot[0]),
        THREE.MathUtils.degToRad(meta.rot[1]),
        THREE.MathUtils.degToRad(meta.rot[2])
      );
      object.scale.setScalar(meta.scale);

      const targetParent =
        meta.attachBone !== 'NONE' && activeRig?.bones.get(meta.attachBone)
          ? activeRig.bones.get(meta.attachBone)!
          : scene;

      if (object.parent !== targetParent) {
        targetParent.add(object);
      }
    }
  }, [refMeshes, activePedId, modelKey]);

  useEffect(() => {
    for (const [id, rig] of rigsRef.current.entries()) {
      for (const mat of rig.bodyMaterials) {
        mat.transparent = settings.transparentMesh;
        mat.opacity = settings.transparentMesh ? 0.45 : 0.96;
        mat.depthWrite = !settings.transparentMesh;
        mat.needsUpdate = true;
      }

      for (const [bName, h] of rig.handles.entries()) {
        const isMacro = h.def.category === 'macro';
        const isFinger = h.def.category === 'finger';
        h.group.visible = (isMacro && settings.showMacroHandles) || (isFinger && settings.showFingerHandles);

        const isSelected = id === activePedId && selectedBones.includes(bName);
        const isPrimary = id === activePedId && selectedBones[0] === bName;
        const isHover = hoveredBone === bName && id === activePedId;

        const spriteMat = h.sprite.material;
        if (isPrimary) {
          spriteMat.color.setHex(0xff922b);
          h.sprite.scale.setScalar(h.baseScale * 1.45);
        } else if (isSelected) {
          spriteMat.color.setHex(0x38d9a9);
          h.sprite.scale.setScalar(h.baseScale * 1.3);
        } else if (isHover) {
          spriteMat.color.setHex(0xffd43b);
          h.sprite.scale.setScalar(h.baseScale * 1.28);
        } else {
          spriteMat.color.setHex(isFinger ? 0xe0f2fe : 0xffffff);
          h.sprite.scale.setScalar(h.baseScale);
        }
      }
    }

    const gizmo = gizmoRef.current;
    if (gizmo) {
      const rig = rigsRef.current.get(activePedId);
      const targetBone = selectedBones[0] ? rig?.bones.get(selectedBones[0]) : undefined;
      if (targetBone) {
        gizmo.attach(targetBone);
        gizmo.setMode(settings.gizmoMode);
        gizmo.setSpace(settings.gizmoSpace);
        gizmo.showX = settings.axisLock === 'none' || settings.axisLock === 'X';
        gizmo.showY = settings.axisLock === 'none' || settings.axisLock === 'Y';
        gizmo.showZ = settings.axisLock === 'none' || settings.axisLock === 'Z';
      } else {
        gizmo.detach();
      }
    }
  }, [settings, activePedId, selectedBones, hoveredBone, modelKey]);

  const activePed = peds.find((p) => p.id === activePedId);
  const activeBoneDef = activePed ? getBoneMap(activePed.model).get(selectedBones[0] ?? '') : undefined;

  return (
    <div className="relative flex-1 h-full overflow-hidden">
      <div ref={containerRef} className="w-full h-full" />

      <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-2">
        <span className="px-2 py-0.5 rounded bg-slate-900/55 backdrop-blur-sm text-[11px] font-mono text-slate-100 border border-white/10">
          {fps} fps
        </span>
        {activeBoneDef && (
          <span className="px-2.5 py-0.5 rounded bg-slate-900/75 backdrop-blur-sm text-[11px] font-medium text-sky-200 border border-sky-400/30">
            Ped {activePedId} · {activeBoneDef.label} ({activeBoneDef.name})
            {selectedBones.length > 1 ? ` +${selectedBones.length - 1}` : ''}
          </span>
        )}
        {settings.axisLock !== 'none' && (
          <span className="px-2 py-0.5 rounded bg-amber-500/90 text-slate-950 text-[11px] font-bold">
            Asse bloccato: {settings.axisLock}
          </span>
        )}
      </div>

      <div className="pointer-events-none absolute bottom-3 left-3 bg-[#101420]/85 backdrop-blur-md border border-slate-700/60 rounded-lg px-3 py-2 text-[11px] text-slate-300 shadow-lg space-y-1">
        {[
          ['LMB drag', 'Orbita'],
          ['MMB drag', 'Pan'],
          ['Rotella', 'Zoom'],
          ['Clic dot', 'Seleziona'],
          ['Shift+clic', 'Multi-selezione'],
          ['Ctrl+Z', 'Annulla'],
          ['Ctrl+Y', 'Ripeti'],
          ['F', 'Focus osso'],
          ['Maiusc+X/Y/Z', 'Blocca asse'],
        ].map(([k, desc]) => (
          <div key={k} className="flex items-center justify-between gap-4">
            <span className="px-1.5 py-0.5 rounded bg-slate-800/90 border border-slate-700 text-[10px] font-mono text-slate-200">
              {k}
            </span>
            <span className="text-slate-300">{desc}</span>
          </div>
        ))}
      </div>

      <div className="absolute bottom-3 right-3 bg-[#101420]/90 backdrop-blur-md border border-slate-700/70 rounded-lg px-3 py-2.5 text-xs text-slate-200 shadow-lg space-y-2 w-48">
        <ToggleRow
          label="Handle macro"
          checked={settings.showMacroHandles}
          onChange={(v) => onUpdateSetting('showMacroHandles', v)}
        />
        <ToggleRow
          label="Handle dita"
          checked={settings.showFingerHandles}
          onChange={(v) => onUpdateSetting('showFingerHandles', v)}
        />
        <ToggleRow
          label="Mesh trasparente"
          checked={settings.transparentMesh}
          onChange={(v) => onUpdateSetting('transparentMesh', v)}
        />
        <ToggleRow
          label="Modifica specchio"
          checked={settings.mirrorEditing}
          onChange={(v) => onUpdateSetting('mirrorEditing', v)}
        />
      </div>
    </div>
  );
};

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between cursor-pointer select-none">
      <span className="text-[11px] font-medium text-slate-200">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
          checked ? 'bg-[#3b5bdb]' : 'bg-slate-700'
        }`}
      >
        <span
          className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
            checked ? 'translate-x-3.5' : 'translate-x-0.5'
          }`}
        />
      </button>
    </label>
  );
}
