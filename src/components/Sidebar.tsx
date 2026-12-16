import React, { useRef, useState } from 'react';
import {
  Bookmark,
  Download,
  Eye,
  EyeOff,
  FileArchive,
  FileCode2,
  HelpCircle,
  Play,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  PedModelType,
  PedSlot,
  ReferenceMeshItem,
  SavedPose,
} from '../types/animation';
import { SKELETONS } from '../engine/gtaBones';

interface SidebarProps {
  peds: PedSlot[];
  activePedId: 'A' | 'B';
  savedPoses: SavedPose[];
  refMeshes: Array<{ meta: ReferenceMeshItem }>;
  onSelectPed: (id: 'A' | 'B') => void;
  onAddPedB: () => void;
  onRemovePedB: () => void;
  onChangeModel: (model: PedModelType) => void;
  onResetTPose: () => void;
  onSavePose: (name: string) => void;
  onApplySavedPose: (pose: SavedPose) => void;
  onDeleteSavedPose: (id: string) => void;
  onUploadRefMesh: (file: File) => void;
  onUpdateRefMesh: (id: string, patch: Partial<ReferenceMeshItem>) => void;
  onRemoveRefMesh: (id: string) => void;
  onOpenPresets: () => void;
  onImportYcd: (file: File) => void;
  onExportYcd: () => void;
  onExportYcdXml: () => void;
  onExportFiveM: () => void;
  onOpenTutorial: () => void;
  onUpdateClipMeta: (patch: { name?: string; dictName?: string }) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  peds,
  activePedId,
  savedPoses,
  refMeshes,
  onSelectPed,
  onAddPedB,
  onRemovePedB,
  onChangeModel,
  onResetTPose,
  onSavePose,
  onApplySavedPose,
  onDeleteSavedPose,
  onUploadRefMesh,
  onUpdateRefMesh,
  onRemoveRefMesh,
  onOpenPresets,
  onImportYcd,
  onExportYcd,
  onExportYcdXml,
  onExportFiveM,
  onOpenTutorial,
  onUpdateClipMeta,
}) => {
  const ydrInputRef = useRef<HTMLInputElement>(null);
  const ycdInputRef = useRef<HTMLInputElement>(null);
  const [poseNameInput, setPoseNameInput] = useState('');
  const [showPoseSaver, setShowPoseSaver] = useState(false);

  const activePed = peds.find((p) => p.id === activePedId) ?? peds[0];
  const hasPedB = peds.some((p) => p.id === 'B');

  const handleSavePoseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const label = poseNameInput.trim() || `Posa ${savedPoses.length + 1}`;
    onSavePose(label);
    setPoseNameInput('');
    setShowPoseSaver(false);
  };

  return (
    <aside className="w-[268px] shrink-0 h-full bg-[#0e121e] border-l border-slate-800/90 flex flex-col text-slate-200 select-none">
      <div className="px-3.5 pt-3 pb-2.5 border-b border-slate-800/80">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[13px] font-bold tracking-tight text-white">
              Nick Anim <span className="text-slate-500 font-normal mx-0.5">—</span>{' '}
              <span className="text-slate-200 font-semibold">Editor</span>
            </div>
            <div className="text-[9px] tracking-[0.14em] text-slate-500 font-semibold uppercase mt-0.5">
              GTA V / FIVEM .YCD
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 mt-2">
          <span className="px-1.5 py-0.5 rounded bg-slate-800/90 border border-slate-700/70 text-[10px] font-mono text-slate-300">
            v1.0.0
          </span>
          <span className="px-1.5 py-0.5 rounded bg-[#1e2c59] text-[#7ea6ff] text-[9px] font-bold tracking-wider uppercase">
            OSS
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenTutorial}
          className="mt-2.5 w-full flex items-center justify-center gap-1.5 py-1.5 rounded-md bg-[#2f4bc4] hover:bg-[#3b5bdb] text-white text-xs font-medium transition-colors cursor-pointer shadow-sm"
        >
          <HelpCircle className="w-3.5 h-3.5" />
          Tutorial
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-4">
        <Section title="PEDS">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onSelectPed('A')}
              className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                activePedId === 'A'
                  ? 'bg-[#19233f] border-[#3b5bdb] text-white'
                  : 'bg-[#131826] border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
              Ped A
            </button>

            {!hasPedB ? (
              <button
                type="button"
                onClick={onAddPedB}
                className="flex-1 flex items-center justify-center gap-1 py-1.5 px-2 rounded-md text-xs font-medium bg-[#131826] border border-slate-800 text-slate-300 hover:border-slate-600 hover:text-white transition-colors cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Aggiungi Ped B
              </button>
            ) : (
              <div className="flex-1 flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onSelectPed('B')}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                    activePedId === 'B'
                      ? 'bg-[#19233f] border-[#3b5bdb] text-white'
                      : 'bg-[#131826] border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-cyan-300" />
                  Ped B
                </button>
                <button
                  type="button"
                  onClick={onRemovePedB}
                  title="Rimuovi Ped B"
                  className="p-1.5 rounded-md bg-[#131826] border border-slate-800 text-slate-400 hover:text-rose-400 hover:border-rose-500/40 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>
        </Section>

        <Section title="MODELLO">
          <div className="grid grid-cols-3 gap-1 bg-[#131826] p-1 rounded-md border border-slate-800">
            {(['MP_M', 'MP_F', 'Dog'] as PedModelType[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onChangeModel(m)}
                className={`py-1.5 rounded text-xs font-medium transition-colors cursor-pointer ${
                  activePed.model === m
                    ? 'bg-[#253b80] text-white shadow-xs'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </Section>

        <Section title="MODELLI DI POSA">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onResetTPose}
              className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md bg-[#131826] hover:bg-[#1a2236] border border-slate-800 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3 text-slate-400" />
              T-Pose
            </button>
            <button
              type="button"
              onClick={() => setShowPoseSaver((v) => !v)}
              className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md bg-[#131826] hover:bg-[#1a2236] border border-slate-800 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
            >
              <Save className="w-3 h-3 text-slate-400" />
              Save
            </button>
          </div>

          {showPoseSaver && (
            <form onSubmit={handleSavePoseSubmit} className="mt-2 flex gap-1">
              <input
                type="text"
                value={poseNameInput}
                onChange={(e) => setPoseNameInput(e.target.value)}
                placeholder="Nome posa..."
                className="flex-1 min-w-0 px-2 py-1 rounded bg-[#090c14] border border-slate-700 text-xs text-white focus:outline-none focus:border-[#3b5bdb]"
              />
              <button
                type="submit"
                className="px-2.5 py-1 rounded bg-[#3b5bdb] hover:bg-[#4c6ef5] text-white text-xs font-medium cursor-pointer"
              >
                OK
              </button>
            </form>
          )}

          {savedPoses.filter((p) => p.model === activePed.model).length > 0 && (
            <div className="mt-2 space-y-1 max-h-24 overflow-y-auto">
              {savedPoses
                .filter((p) => p.model === activePed.model)
                .map((pose) => (
                  <div
                    key={pose.id}
                    className="flex items-center justify-between px-2 py-1 rounded bg-[#131826] border border-slate-800/80 text-[11px]"
                  >
                    <button
                      type="button"
                      onClick={() => onApplySavedPose(pose)}
                      className="flex items-center gap-1.5 text-left text-slate-200 hover:text-sky-300 truncate cursor-pointer flex-1"
                    >
                      <Bookmark className="w-3 h-3 text-sky-400 shrink-0" />
                      <span className="truncate">{pose.name}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSavedPose(pose.id)}
                      className="text-slate-500 hover:text-rose-400 ml-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
            </div>
          )}
        </Section>

        <Section title="MESH DI RIFERIMENTO">
          <input
            ref={ydrInputRef}
            type="file"
            accept=".ydr,.xml,.glb,.gltf,.obj"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadRefMesh(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => ydrInputRef.current?.click()}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-md bg-[#131826] hover:bg-[#1a2236] border border-slate-800 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-slate-400" />
            Carica YDR
          </button>
          <div className="text-[10px] text-slate-500 mt-1">
            .ydr / .ydr.xml / .glb · max 40 MB
          </div>

          {refMeshes.length === 0 ? (
            <div className="text-[11px] text-slate-500 mt-1">Nessun oggetto importato</div>
          ) : (
            <div className="mt-2 space-y-2">
              {refMeshes.map(({ meta }) => (
                <div
                  key={meta.id}
                  className="p-2 rounded-md bg-[#131826] border border-slate-800 space-y-1.5 text-[11px]"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-medium text-slate-200 truncate" title={meta.name}>
                      {meta.name}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onUpdateRefMesh(meta.id, { visible: !meta.visible })}
                        className="text-slate-400 hover:text-white cursor-pointer"
                        title="Mostra/Nascondi"
                      >
                        {meta.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveRefMesh(meta.id)}
                        className="text-slate-400 hover:text-rose-400 cursor-pointer"
                        title="Rimuovi"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-slate-400">Osso:</span>
                    <select
                      value={meta.attachBone}
                      onChange={(e) => onUpdateRefMesh(meta.id, { attachBone: e.target.value })}
                      className="flex-1 min-w-0 bg-[#090c14] border border-slate-700 rounded px-1.5 py-0.5 text-[10px] text-slate-200"
                    >
                      <option value="NONE">Scena (Origine)</option>
                      {SKELETONS[activePed.model]
                        .filter((b) => b.category !== 'finger')
                        .map((b) => (
                          <option key={b.name} value={b.name}>
                            {b.label} ({b.name})
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-slate-400">Scala:</span>
                    <input
                      type="range"
                      min="0.1"
                      max="3"
                      step="0.05"
                      value={meta.scale}
                      onChange={(e) => onUpdateRefMesh(meta.id, { scale: Number(e.target.value) })}
                      className="flex-1 accent-[#3b5bdb]"
                    />
                    <span className="text-[10px] font-mono text-slate-300 w-7 text-right">
                      {meta.scale.toFixed(1)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Section>

        <Section title="IMPORTA">
          <div className="space-y-2">
            <div>
              <button
                type="button"
                onClick={onOpenPresets}
                className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-md bg-[#2f4bc4] hover:bg-[#3b5bdb] text-white text-xs font-medium transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Animazioni predefinite
              </button>
              <div className="text-[10px] text-slate-500 mt-1">Animazioni pronte all&apos;uso</div>
            </div>

            <div>
              <input
                ref={ycdInputRef}
                type="file"
                accept=".ycd,.xml,.json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onImportYcd(f);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => ycdInputRef.current?.click()}
                className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-md bg-[#131826] hover:bg-[#1a2236] border border-slate-800 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-slate-400" />
                Importa YCD
              </button>
              <div className="text-[10px] text-slate-500 mt-1">.ycd / .ycd.xml - tutti i keyframe</div>
            </div>
          </div>
        </Section>

        <Section title="ESPORTA">
          <div className="space-y-2">
            <div className="space-y-1.5 mb-2">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] text-slate-500 w-9 shrink-0">Dict:</span>
                <input
                  type="text"
                  value={activePed.clip.dictName}
                  onChange={(e) => onUpdateClipMeta({ dictName: e.target.value })}
                  className="flex-1 min-w-0 px-2 py-1 rounded bg-[#090c14] border border-slate-800 text-[11px] font-mono text-slate-200 focus:outline-none focus:border-[#3b5bdb]"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] text-slate-500 w-9 shrink-0">Clip:</span>
                <input
                  type="text"
                  value={activePed.clip.name}
                  onChange={(e) => onUpdateClipMeta({ name: e.target.value })}
                  className="flex-1 min-w-0 px-2 py-1 rounded bg-[#090c14] border border-slate-800 text-[11px] font-mono text-slate-200 focus:outline-none focus:border-[#3b5bdb]"
                />
              </div>
            </div>

            <div>
              <button
                type="button"
                onClick={onExportYcd}
                className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-md bg-[#2f4bc4] hover:bg-[#3b5bdb] text-white text-xs font-medium transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Esporta .ycd
              </button>
              <div className="text-[10px] text-slate-500 mt-1">binario RSC7 pronto per /stream</div>
            </div>

            <div>
              <button
                type="button"
                onClick={onExportYcdXml}
                className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-md bg-[#131826] hover:bg-[#1a2236] border border-slate-800 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
              >
                <FileCode2 className="w-3.5 h-3.5 text-slate-400" />
                Esporta .ycd.xml
              </button>
              <div className="text-[10px] text-slate-500 mt-1">XML CodeWalker importabile</div>
            </div>

            <div>
              <button
                type="button"
                onClick={onExportFiveM}
                className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-md bg-[#131826] hover:bg-[#1a2236] border border-slate-800 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
              >
                <FileArchive className="w-3.5 h-3.5 text-slate-400" />
                Esporta FiveM-ready
              </button>
              <div className="text-[10px] text-slate-500 mt-1">ZIP: resource + stream + client.lua</div>
            </div>
          </div>
        </Section>
      </div>

      <div className="px-3.5 py-2 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400 bg-[#0b0e17]">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          <span className="font-medium text-slate-300">Locale Offline</span>
        </div>
        <span className="px-1.5 py-0.5 rounded bg-slate-800/80 text-[10px] font-mono text-sky-300">
          RSC7 v46
        </span>
      </div>
    </aside>
  );
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-[10px] font-bold tracking-[0.08em] text-slate-400 uppercase mb-1.5">
        {title}
      </div>
      {children}
    </div>
  );
}
