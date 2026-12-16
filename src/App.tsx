import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type {
  AnimationClip,
  BoneTransform,
  EditorSettings,
  PedModelType,
  PedSlot,
  ReferenceMeshItem,
  SavedPose,
} from './types/animation';
import { createTPoseBones, getBoneMap, sampleClipAtFrame } from './engine/gtaBones';
import { PRESET_ANIMATIONS, type PresetEntry } from './engine/presets';
import { parseYcdFile } from './engine/ycdParser';
import { exportFiveMResourceZip, exportYcdBinary, exportYcdXml } from './engine/ycdWriter';
import { loadReferenceMeshFile } from './engine/ydrLoader';
import { Viewport3D } from './components/Viewport3D';
import { Sidebar } from './components/Sidebar';
import { Timeline } from './components/Timeline';
import { ExportFiveMModal, PresetsModal, TutorialModal } from './components/Modals';

const SAVED_POSES_KEY = 'nick_anim_editor_saved_poses_v1';

function createBlankClip(name = 'custom_anim', model: PedModelType = 'MP_M'): AnimationClip {
  return {
    name,
    dictName: `nick_${name}`,
    fps: 30,
    duration: 3,
    totalFrames: 90,
    looped: true,
    keyframes: [{ frame: 0, bones: createTPoseBones(model) }],
  };
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function App() {
  const initialClip = PRESET_ANIMATIONS.find((p) => p.id === 'combat_stance')!.build('MP_M');

  const [peds, setPeds] = useState<PedSlot[]>([
    {
      id: 'A',
      label: 'Ped A',
      model: 'MP_M',
      visible: true,
      offset: [0, 0, 0],
      clip: initialClip,
    },
  ]);
  const [activePedId, setActivePedId] = useState<'A' | 'B'>('A');
  const [currentFrame, setCurrentFrame] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [selectedBones, setSelectedBones] = useState<string[]>(['SKEL_R_Hand']);

  const [livePoses, setLivePoses] = useState<Record<'A' | 'B', Record<string, BoneTransform>>>(() => ({
    A: sampleClipAtFrame(initialClip.keyframes, 0, 'MP_M'),
    B: createTPoseBones('MP_M'),
  }));

  const [settings, setSettings] = useState<EditorSettings>({
    showMacroHandles: true,
    showFingerHandles: true,
    transparentMesh: true,
    mirrorEditing: false,
    gizmoMode: 'rotate',
    gizmoSpace: 'local',
    axisLock: 'none',
  });

  const [savedPoses, setSavedPoses] = useState<SavedPose[]>(() => {
    try {
      const raw = localStorage.getItem(SAVED_POSES_KEY);
      return raw ? (JSON.parse(raw) as SavedPose[]) : [];
    } catch {
      return [];
    }
  });

  const [copiedPose, setCopiedPose] = useState<Record<string, BoneTransform> | null>(null);
  const [refMeshes, setRefMeshes] = useState<Array<{ meta: ReferenceMeshItem; object: THREE.Object3D }>>([]);

  const [undoStack, setUndoStack] = useState<Array<{ peds: PedSlot[]; frame: number }>>([]);
  const [redoStack, setRedoStack] = useState<Array<{ peds: PedSlot[]; frame: number }>>([]);

  const [showPresets, setShowPresets] = useState(false);
  const [showTutorial, setShowTutorial] = useState(false);
  const [showFiveMModal, setShowFiveMModal] = useState(false);
  const [toast, setToast] = useState<{ msg: string; kind: 'ok' | 'err' } | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback((msg: string, kind: 'ok' | 'err' = 'ok') => {
    setToast({ msg, kind });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3600);
  }, []);

  const activePed = peds.find((p) => p.id === activePedId) ?? peds[0];

  const pushUndo = useCallback(
    (snapshotPeds: PedSlot[], snapshotFrame: number) => {
      setUndoStack((prev) => [...prev.slice(-29), { peds: structuredClone(snapshotPeds), frame: snapshotFrame }]);
      setRedoStack([]);
    },
    []
  );

  const resyncPosesAtFrame = useCallback((pedList: PedSlot[], frame: number) => {
    const next: Record<'A' | 'B', Record<string, BoneTransform>> = {
      A: createTPoseBones('MP_M'),
      B: createTPoseBones('MP_M'),
    };
    for (const p of pedList) {
      next[p.id] = sampleClipAtFrame(p.clip.keyframes, frame, p.model);
    }
    setLivePoses(next);
  }, []);

  const handleSeekFrame = useCallback(
    (frame: number) => {
      const clamped = Math.max(0, Math.min(activePed.clip.totalFrames, frame));
      setCurrentFrame(clamped);
      resyncPosesAtFrame(peds, clamped);
    },
    [activePed.clip.totalFrames, peds, resyncPosesAtFrame]
  );

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let last = performance.now();
    let frameAcc = currentFrame;

    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      const fps = activePed.clip.fps || 30;
      const total = Math.max(1, activePed.clip.totalFrames);
      frameAcc += dt * fps;

      if (frameAcc >= total) {
        if (activePed.clip.looped) {
          frameAcc = frameAcc % total;
        } else {
          frameAcc = total;
          setCurrentFrame(total);
          resyncPosesAtFrame(peds, total);
          setIsPlaying(false);
          return;
        }
      }

      setCurrentFrame(frameAcc);
      resyncPosesAtFrame(peds, frameAcc);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, activePed.clip.fps, activePed.clip.totalFrames, activePed.clip.looped, peds, resyncPosesAtFrame]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleUpdateSetting = useCallback(
    <K extends keyof EditorSettings>(key: K, val: EditorSettings[K]) => {
      setSettings((prev) => ({ ...prev, [key]: val }));
    },
    []
  );

  const handlePoseChanged = useCallback(
    (pedId: 'A' | 'B', pose: Record<string, BoneTransform>, commitUndo: boolean) => {
      setLivePoses((prev) => ({ ...prev, [pedId]: pose }));

      if (commitUndo) {
        const f = Math.round(currentFrame);
        setPeds((prev) => {
          pushUndo(prev, f);
          return prev.map((p) => {
            if (p.id !== pedId) return p;
            const kfs = [...p.clip.keyframes];
            const idx = kfs.findIndex((k) => Math.round(k.frame) === f);
            if (idx >= 0) {
              kfs[idx] = { frame: f, bones: structuredClone(pose) };
            } else {
              kfs.push({ frame: f, bones: structuredClone(pose) });
              kfs.sort((a, b) => a.frame - b.frame);
            }
            return { ...p, clip: { ...p.clip, keyframes: kfs } };
          });
        });
      }
    },
    [currentFrame, pushUndo]
  );

  const handleAddKeyframe = useCallback(() => {
    const f = Math.round(currentFrame);
    const pose = livePoses[activePedId];
    setPeds((prev) => {
      pushUndo(prev, f);
      return prev.map((p) => {
        if (p.id !== activePedId) return p;
        const kfs = [...p.clip.keyframes];
        const idx = kfs.findIndex((k) => Math.round(k.frame) === f);
        if (idx >= 0) kfs[idx] = { frame: f, bones: structuredClone(pose) };
        else {
          kfs.push({ frame: f, bones: structuredClone(pose) });
          kfs.sort((a, b) => a.frame - b.frame);
        }
        return { ...p, clip: { ...p.clip, keyframes: kfs } };
      });
    });
    showToast(`Keyframe salvato al frame ${f}`);
  }, [activePedId, currentFrame, livePoses, pushUndo, showToast]);

  const handleDeleteKeyframe = useCallback(() => {
    const f = Math.round(currentFrame);
    setPeds((prev) => {
      pushUndo(prev, f);
      return prev.map((p) => {
        if (p.id !== activePedId) return p;
        const kfs = p.clip.keyframes.filter((k) => Math.round(k.frame) !== f);
        if (kfs.length === 0) kfs.push({ frame: 0, bones: createTPoseBones(p.model) });
        const nextPeds = prev.map((x) => (x.id === activePedId ? { ...x, clip: { ...x.clip, keyframes: kfs } } : x));
        resyncPosesAtFrame(nextPeds, f);
        return { ...p, clip: { ...p.clip, keyframes: kfs } };
      });
    });
    showToast(`Keyframe rimosso al frame ${f}`);
  }, [activePedId, currentFrame, pushUndo, resyncPosesAtFrame, showToast]);

  const handlePropagateBones = useCallback(() => {
    if (selectedBones.length === 0) return;
    const f = Math.round(currentFrame);
    const pose = livePoses[activePedId];
    const targetBones = new Set(selectedBones);
    if (settings.mirrorEditing) {
      const bMap = getBoneMap(activePed.model);
      for (const b of selectedBones) {
        const pair = bMap.get(b)?.mirrorPair;
        if (pair) targetBones.add(pair);
      }
    }

    let updatedCount = 0;
    setPeds((prev) => {
      pushUndo(prev, f);
      return prev.map((p) => {
        if (p.id !== activePedId) return p;
        const kfs = p.clip.keyframes.map((k) => ({ frame: k.frame, bones: structuredClone(k.bones) }));
        let curIdx = kfs.findIndex((k) => Math.round(k.frame) === f);
        if (curIdx >= 0) {
          kfs[curIdx] = { frame: f, bones: structuredClone(pose) };
        } else {
          kfs.push({ frame: f, bones: structuredClone(pose) });
          kfs.sort((a, b) => a.frame - b.frame);
          curIdx = kfs.findIndex((k) => Math.round(k.frame) === f);
        }
        updatedCount = kfs.length;
        if (kfs.length < 2) return { ...p, clip: { ...p.clip, keyframes: kfs } };

        const neighborIdx = curIdx + 1 < kfs.length ? curIdx + 1 : curIdx - 1;
        const frameDist = Math.abs(kfs[neighborIdx].frame - kfs[curIdx].frame);

        for (const bName of targetBones) {
          const targetT = pose[bName];
          if (!targetT) continue;
          const qTarget = new THREE.Quaternion(...targetT.rot).normalize();
          const nRot = kfs[neighborIdx].bones[bName]?.rot;
          let deltaQ: THREE.Quaternion | null = null;

          if (frameDist <= 3 && nRot) {
            const qNeighbor = new THREE.Quaternion(...nRot).normalize();
            const dot = qTarget.dot(qNeighbor);
            if (dot < 0) qNeighbor.set(-qNeighbor.x, -qNeighbor.y, -qNeighbor.z, -qNeighbor.w);
            if (qTarget.angleTo(qNeighbor) > 0.015) {
              deltaQ = qNeighbor.clone().invert().multiply(qTarget).normalize();
            }
          }

          for (let i = 0; i < kfs.length; i++) {
            if (i === curIdx) continue;
            if (deltaQ && kfs[i].bones[bName]?.rot) {
              const qi = new THREE.Quaternion(...kfs[i].bones[bName].rot).normalize();
              const qNew = qi.multiply(deltaQ).normalize();
              kfs[i].bones[bName] = {
                ...kfs[i].bones[bName],
                rot: [qNew.x, qNew.y, qNew.z, qNew.w],
              };
            } else {
              kfs[i].bones[bName] = structuredClone(targetT);
            }
          }
        }

        return { ...p, clip: { ...p.clip, keyframes: kfs } };
      });
    });

    const names = Array.from(targetBones);
    const label = names.length > 1 ? `${names[0]} (+${names.length - 1})` : names[0];
    showToast(`Propagato ${label} su tutti i ${Math.max(updatedCount, activePed.clip.keyframes.length)} keyframe`);
  }, [activePed.clip.keyframes.length, activePed.model, activePedId, currentFrame, livePoses, pushUndo, selectedBones, settings.mirrorEditing, showToast]);

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const prevEntry = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r, { peds: structuredClone(peds), frame: currentFrame }]);
    setPeds(prevEntry.peds);
    setCurrentFrame(prevEntry.frame);
    resyncPosesAtFrame(prevEntry.peds, prevEntry.frame);
  }, [undoStack, peds, currentFrame, resyncPosesAtFrame]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const nextEntry = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((s) => [...s, { peds: structuredClone(peds), frame: currentFrame }]);
    setPeds(nextEntry.peds);
    setCurrentFrame(nextEntry.frame);
    resyncPosesAtFrame(nextEntry.peds, nextEntry.frame);
  }, [redoStack, peds, currentFrame, resyncPosesAtFrame]);

  const handleAddPedB = () => {
    if (peds.some((p) => p.id === 'B')) return;
    const newB: PedSlot = {
      id: 'B',
      label: 'Ped B',
      model: 'MP_M',
      visible: true,
      offset: [0.85, 0, 0],
      clip: createBlankClip('ped_b_anim', 'MP_M'),
    };
    setPeds((prev) => [...prev, newB]);
    setLivePoses((prev) => ({ ...prev, B: createTPoseBones('MP_M') }));
    setActivePedId('B');
    showToast('Ped B aggiunto alla scena');
  };

  const handleRemovePedB = () => {
    setPeds((prev) => prev.filter((p) => p.id !== 'B'));
    setActivePedId('A');
    showToast('Ped B rimosso');
  };

  const handleChangeModel = (model: PedModelType) => {
    setPeds((prev) => {
      pushUndo(prev, currentFrame);
      const next = prev.map((p) => {
        if (p.id !== activePedId) return p;
        const blank = createBlankClip(p.clip.name, model);
        return { ...p, model, clip: blank };
      });
      resyncPosesAtFrame(next, 0);
      return next;
    });
    setCurrentFrame(0);
    setSelectedBones(['SKEL_Head']);
  };

  const handleResetTPose = () => {
    const tpose = createTPoseBones(activePed.model);
    handlePoseChanged(activePedId, tpose, true);
    showToast('Ripristinata T-Pose');
  };

  const handleSavePose = (name: string) => {
    const newPose: SavedPose = {
      id: `${Date.now()}`,
      name,
      model: activePed.model,
      bones: structuredClone(livePoses[activePedId]),
      createdAt: Date.now(),
    };
    const next = [newPose, ...savedPoses];
    setSavedPoses(next);
    localStorage.setItem(SAVED_POSES_KEY, JSON.stringify(next));
    showToast(`Posa "${name}" salvata`);
  };

  const handleApplySavedPose = (pose: SavedPose) => {
    handlePoseChanged(activePedId, structuredClone(pose.bones), true);
    showToast(`Applicata posa "${pose.name}"`);
  };

  const handleDeleteSavedPose = (id: string) => {
    const next = savedPoses.filter((p) => p.id !== id);
    setSavedPoses(next);
    localStorage.setItem(SAVED_POSES_KEY, JSON.stringify(next));
  };

  const handleUploadRefMesh = async (file: File) => {
    try {
      if (file.size > 40 * 1024 * 1024) {
        showToast('Il file supera il limite di 40 MB', 'err');
        return;
      }
      const loaded = await loadReferenceMeshFile(file);
      const item: ReferenceMeshItem = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        format: loaded.format,
        attachBone: 'NONE',
        pos: [0, 0, 0],
        rot: [0, 0, 0],
        scale: 1,
        visible: true,
        trianglesCount: loaded.trianglesCount,
      };
      setRefMeshes((prev) => [...prev, { meta: item, object: loaded.object }]);
      showToast(loaded.note || `Importato ${file.name} (${loaded.trianglesCount} tri)`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Errore caricamento mesh', 'err');
    }
  };

  const handleImportYcd = async (file: File) => {
    try {
      const buf = await file.arrayBuffer();
      const res = parseYcdFile(buf, file.name, activePed.model);
      const imported = res.clips[0];
      if (!imported) {
        showToast('Nessun clip trovato nel file', 'err');
        return;
      }
      setIsPlaying(false);
      setPeds((prev) => {
        pushUndo(prev, currentFrame);
        const next = prev.map((p) => (p.id === activePedId ? { ...p, clip: imported } : p));
        resyncPosesAtFrame(next, 0);
        return next;
      });
      setCurrentFrame(0);
      showToast(`Importato "${imported.name}" (${imported.keyframes.length} keyframe · ${imported.duration}s)`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Errore importazione YCD', 'err');
    }
  };

  const handleSelectPreset = (preset: PresetEntry) => {
    const clip = preset.build(activePed.model);
    setIsPlaying(false);
    setPeds((prev) => {
      pushUndo(prev, currentFrame);
      const next = prev.map((p) => (p.id === activePedId ? { ...p, clip } : p));
      resyncPosesAtFrame(next, 0);
      return next;
    });
    setCurrentFrame(0);
    showToast(`Caricato preset "${preset.name}"`);
  };

  const handleNewAnimation = () => {
    const blank = createBlankClip('custom_anim', activePed.model);
    setIsPlaying(false);
    setPeds((prev) => {
      pushUndo(prev, currentFrame);
      const next = prev.map((p) => (p.id === activePedId ? { ...p, clip: blank } : p));
      resyncPosesAtFrame(next, 0);
      return next;
    });
    setCurrentFrame(0);
    showToast('Nuova animazione creata da zero');
  };

  const handleExportYcd = () => {
    try {
      const bytes = exportYcdBinary(activePed.clip, activePed.model);
      const fileName = `${(activePed.clip.dictName || activePed.clip.name || 'animation').replace(/[^a-zA-Z0-9_-]/g, '_')}.ycd`;
      downloadBlob(new Blob([bytes as BlobPart], { type: 'application/octet-stream' }), fileName);
      showToast(`Esportato ${fileName} (${(bytes.length / 1024).toFixed(1)} KB)`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Errore esportazione .ycd', 'err');
    }
  };

  const handleExportYcdXml = () => {
    try {
      const xml = exportYcdXml(activePed.clip, activePed.model);
      const fileName = `${(activePed.clip.dictName || activePed.clip.name || 'animation').replace(/[^a-zA-Z0-9_-]/g, '_')}.ycd.xml`;
      downloadBlob(new Blob([xml], { type: 'application/xml;charset=utf-8' }), fileName);
      showToast(`Esportato ${fileName} — su CodeWalker deve finire esattamente con .ycd.xml`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Errore esportazione .ycd.xml', 'err');
    }
  };

  const handleExportFiveMZip = async (commandName: string) => {
    try {
      const blob = await exportFiveMResourceZip(activePed.clip, activePed.model, commandName);
      const zipName = `${(activePed.clip.dictName || activePed.clip.name || 'anim_resource').replace(/[^a-zA-Z0-9_-]/g, '_')}_fivem.zip`;
      downloadBlob(blob, zipName);
      showToast(`Pacchetto FiveM-ready "${zipName}" esportato`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Errore esportazione ZIP', 'err');
    }
  };

  return (
    <div className="w-screen h-screen flex flex-col bg-[#0b0e17] overflow-hidden">
      <div className="flex-1 min-h-0 flex">
        <div className="flex-1 min-w-0 flex flex-col">
          <Viewport3D
            peds={peds}
            activePedId={activePedId}
            currentPoses={livePoses}
            selectedBones={selectedBones}
            settings={settings}
            refMeshes={refMeshes}
            onSelectBones={(bones, pedId) => {
              if (pedId && pedId !== activePedId) setActivePedId(pedId);
              setSelectedBones(bones);
            }}
            onPoseChanged={handlePoseChanged}
            onUpdateSetting={handleUpdateSetting}
            onUndo={handleUndo}
            onRedo={handleRedo}
          />
          <Timeline
            clip={activePed.clip}
            currentFrame={currentFrame}
            isPlaying={isPlaying}
            hasCopiedPose={copiedPose !== null}
            selectedBonesCount={selectedBones.length}
            canUndo={undoStack.length > 0}
            canRedo={redoStack.length > 0}
            settings={settings}
            onSeekFrame={handleSeekFrame}
            onTogglePlay={() => setIsPlaying((v) => !v)}
            onStop={() => {
              setIsPlaying(false);
              handleSeekFrame(0);
            }}
            onToggleLoop={() =>
              setPeds((prev) =>
                prev.map((p) =>
                  p.id === activePedId ? { ...p, clip: { ...p.clip, looped: !p.clip.looped } } : p
                )
              )
            }
            onAddKeyframe={handleAddKeyframe}
            onDeleteKeyframe={handleDeleteKeyframe}
            onPropagateBones={handlePropagateBones}
            onCopyPose={() => {
              setCopiedPose(structuredClone(livePoses[activePedId]));
              showToast('Posa copiata');
            }}
            onPastePose={() => {
              if (copiedPose) {
                handlePoseChanged(activePedId, structuredClone(copiedPose), true);
                showToast('Posa incollata');
              }
            }}
            onNewAnimation={handleNewAnimation}
            onChangeDuration={(dur) => {
              setPeds((prev) =>
                prev.map((p) => {
                  if (p.id !== activePedId) return p;
                  const totalFrames = Math.max(2, Math.round(dur * p.clip.fps));
                  return { ...p, clip: { ...p.clip, duration: dur, totalFrames } };
                })
              );
            }}
            onChangeFps={(fps) => {
              setPeds((prev) =>
                prev.map((p) => {
                  if (p.id !== activePedId) return p;
                  const totalFrames = Math.max(2, Math.round(p.clip.duration * fps));
                  return { ...p, clip: { ...p.clip, fps, totalFrames } };
                })
              );
            }}
            onUpdateSetting={handleUpdateSetting}
            onUndo={handleUndo}
            onRedo={handleRedo}
          />
        </div>

        <Sidebar
          peds={peds}
          activePedId={activePedId}
          savedPoses={savedPoses}
          refMeshes={refMeshes}
          onSelectPed={(id) => {
            setActivePedId(id);
            setSelectedBones(['SKEL_Head']);
          }}
          onAddPedB={handleAddPedB}
          onRemovePedB={handleRemovePedB}
          onChangeModel={handleChangeModel}
          onResetTPose={handleResetTPose}
          onSavePose={handleSavePose}
          onApplySavedPose={handleApplySavedPose}
          onDeleteSavedPose={handleDeleteSavedPose}
          onUploadRefMesh={handleUploadRefMesh}
          onUpdateRefMesh={(id, patch) =>
            setRefMeshes((prev) =>
              prev.map((m) => (m.meta.id === id ? { ...m, meta: { ...m.meta, ...patch } } : m))
            )
          }
          onRemoveRefMesh={(id) => {
            setRefMeshes((prev) => {
              const target = prev.find((m) => m.meta.id === id);
              if (target) target.object.removeFromParent();
              return prev.filter((m) => m.meta.id !== id);
            });
          }}
          onOpenPresets={() => setShowPresets(true)}
          onImportYcd={handleImportYcd}
          onExportYcd={handleExportYcd}
          onExportYcdXml={handleExportYcdXml}
          onExportFiveM={() => setShowFiveMModal(true)}
          onOpenTutorial={() => setShowTutorial(true)}
          onUpdateClipMeta={(patch) =>
            setPeds((prev) =>
              prev.map((p) => (p.id === activePedId ? { ...p, clip: { ...p.clip, ...patch } } : p))
            )
          }
        />
      </div>

      {showPresets && (
        <PresetsModal
          activeModel={activePed.model}
          onSelect={handleSelectPreset}
          onClose={() => setShowPresets(false)}
        />
      )}
      {showTutorial && <TutorialModal onClose={() => setShowTutorial(false)} />}
      {showFiveMModal && (
        <ExportFiveMModal
          dictName={activePed.clip.dictName || activePed.clip.name}
          clipName={activePed.clip.name}
          onConfirm={handleExportFiveMZip}
          onClose={() => setShowFiveMModal(false)}
        />
      )}

      {toast && (
        <div
          className={`fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg text-xs font-medium shadow-xl border backdrop-blur-md transition-all ${
            toast.kind === 'err'
              ? 'bg-rose-950/90 border-rose-500/60 text-rose-100'
              : 'bg-[#111829]/95 border-[#3b5bdb]/70 text-sky-100'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}

export default App;
