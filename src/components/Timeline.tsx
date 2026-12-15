import React, { useRef } from 'react';
import {
  ClipboardCopy,
  ClipboardPaste,
  CopyCheck,
  FilePlus2,
  Move,
  Pause,
  Play,
  Redo2,
  Repeat,
  RotateCw,
  SkipBack,
  Square,
  Trash2,
  Undo2,
} from 'lucide-react';
import type { AnimationClip, AxisLock, EditorSettings } from '../types/animation';

interface TimelineProps {
  clip: AnimationClip;
  currentFrame: number;
  isPlaying: boolean;
  hasCopiedPose: boolean;
  selectedBonesCount: number;
  canUndo: boolean;
  canRedo: boolean;
  settings: EditorSettings;
  onSeekFrame: (frame: number) => void;
  onTogglePlay: () => void;
  onStop: () => void;
  onToggleLoop: () => void;
  onAddKeyframe: () => void;
  onDeleteKeyframe: () => void;
  onPropagateBones: () => void;
  onCopyPose: () => void;
  onPastePose: () => void;
  onNewAnimation: () => void;
  onChangeDuration: (dur: number) => void;
  onChangeFps: (fps: number) => void;
  onUpdateSetting: <K extends keyof EditorSettings>(key: K, val: EditorSettings[K]) => void;
  onUndo: () => void;
  onRedo: () => void;
}

export const Timeline: React.FC<TimelineProps> = ({
  clip,
  currentFrame,
  isPlaying,
  hasCopiedPose,
  selectedBonesCount,
  canUndo,
  canRedo,
  settings,
  onSeekFrame,
  onTogglePlay,
  onStop,
  onToggleLoop,
  onAddKeyframe,
  onDeleteKeyframe,
  onPropagateBones,
  onCopyPose,
  onPastePose,
  onNewAnimation,
  onChangeDuration,
  onChangeFps,
  onUpdateSetting,
  onUndo,
  onRedo,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const totalFrames = Math.max(1, clip.totalFrames);
  const currentSec = (currentFrame / Math.max(1, clip.fps)).toFixed(2);
  const hasKfAtCurrent = clip.keyframes.some((k) => Math.round(k.frame) === Math.round(currentFrame));

  const scrubFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    onSeekFrame(Math.round(ratio * totalFrames));
  };

  const handleTrackPointerDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubFromClientX(e.clientX);
  };

  const handleTrackPointerMove = (e: React.PointerEvent) => {
    if (e.buttons !== 1) return;
    scrubFromClientX(e.clientX);
  };

  const stepSec = clip.duration <= 2.5 ? 0.5 : clip.duration <= 8 ? 1.0 : 2.0;
  const timeTicks: Array<{ sec: number; pct: number }> = [];
  for (let t = 0; t <= clip.duration + 0.001; t += stepSec) {
    timeTicks.push({
      sec: Number(t.toFixed(1)),
      pct: Math.min(100, (t / Math.max(0.01, clip.duration)) * 100),
    });
  }

  const playheadPct = Math.max(0, Math.min(100, (currentFrame / totalFrames) * 100));

  return (
    <div className="min-h-[118px] shrink-0 bg-[#0d111b] border-t border-slate-800/90 flex flex-col select-none">
      <div className="min-h-9 px-2.5 py-1 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-1.5 bg-[#101522]">
        <div className="flex flex-wrap items-center gap-1">
          <IconBtn onClick={() => onSeekFrame(0)} title="Torna all'inizio">
            <SkipBack className="w-3.5 h-3.5" />
          </IconBtn>
          <IconBtn
            onClick={onTogglePlay}
            active={isPlaying}
            title={isPlaying ? 'Pausa (Spazio)' : 'Riproduci (Spazio)'}
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
          </IconBtn>
          <IconBtn onClick={onStop} title="Stop">
            <Square className="w-3 h-3 fill-current" />
          </IconBtn>
          <IconBtn onClick={onToggleLoop} active={clip.looped} title="Loop animazione">
            <Repeat className="w-3.5 h-3.5" />
          </IconBtn>

          <div className="px-2 py-0.5 rounded bg-[#0a0d16] border border-slate-800 text-[11px] font-mono text-slate-200 whitespace-nowrap">
            {currentSec}s <span className="text-slate-500">·</span> f{Math.round(currentFrame)}/{totalFrames}
          </div>

          <button
            type="button"
            onClick={onAddKeyframe}
            title="Aggiungi o aggiorna keyframe al frame corrente"
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#2f4bc4] hover:bg-[#3b5bdb] text-white text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            + KF
          </button>

          <button
            type="button"
            onClick={onPropagateBones}
            disabled={clip.keyframes.length < 2 || selectedBonesCount === 0}
            title="Duplica la modifica dell'osso selezionato su tutti i keyframe (mantenendo il movimento)"
            className="flex items-center gap-1 px-2 py-1 rounded bg-slate-800/90 hover:bg-slate-700 disabled:opacity-35 disabled:pointer-events-none text-sky-300 border border-slate-700/80 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <CopyCheck className="w-3.5 h-3.5" />
            Tutti KF
          </button>

          <IconBtn onClick={onCopyPose} title="Copia posa corrente">
            <ClipboardCopy className="w-3.5 h-3.5" />
          </IconBtn>
          <IconBtn onClick={onPastePose} disabled={!hasCopiedPose} title="Incolla posa copiata">
            <ClipboardPaste className="w-3.5 h-3.5" />
          </IconBtn>
          <IconBtn
            onClick={onDeleteKeyframe}
            disabled={!hasKfAtCurrent}
            title="Elimina keyframe al frame corrente"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </IconBtn>
          <IconBtn onClick={onNewAnimation} title="Nuova animazione da zero (svuota timeline)">
            <FilePlus2 className="w-3.5 h-3.5" />
          </IconBtn>

          <div className="h-4 w-px bg-slate-800 mx-1" />

          <label className="flex items-center gap-1 text-[11px] text-slate-400">
            Durata
            <input
              type="number"
              min="0.2"
              max="60"
              step="0.1"
              value={clip.duration}
              onChange={(e) => onChangeDuration(Math.max(0.2, Number(e.target.value) || 1))}
              className="w-12 px-1.5 py-0.5 rounded bg-[#090c14] border border-slate-700 text-xs font-mono text-slate-100 text-center"
            />
            <span className="text-[10px] text-slate-500">s</span>
          </label>

          <label className="flex items-center gap-1 text-[11px] text-slate-400 ml-1">
            FPS
            <input
              type="number"
              min="10"
              max="120"
              step="5"
              value={clip.fps}
              onChange={(e) => onChangeFps(Math.max(10, Math.min(120, Number(e.target.value) || 30)))}
              className="w-11 px-1.5 py-0.5 rounded bg-[#090c14] border border-slate-700 text-xs font-mono text-slate-100 text-center"
            />
          </label>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center rounded bg-[#090c14] border border-slate-800 p-0.5">
            <button
              type="button"
              onClick={() => onUpdateSetting('gizmoMode', 'translate')}
              className={`flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                settings.gizmoMode === 'translate'
                  ? 'bg-[#253b80] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Sposta osso (W)"
            >
              <Move className="w-3 h-3" />
              Sposta
            </button>
            <button
              type="button"
              onClick={() => onUpdateSetting('gizmoMode', 'rotate')}
              className={`flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                settings.gizmoMode === 'rotate'
                  ? 'bg-[#253b80] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Ruota osso (E)"
            >
              <RotateCw className="w-3 h-3" />
              Ruota
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              onUpdateSetting('gizmoSpace', settings.gizmoSpace === 'local' ? 'world' : 'local')
            }
            className="px-2 py-1 rounded bg-[#131826] border border-slate-800 text-[11px] text-slate-300 hover:text-white cursor-pointer"
            title="Cambia spazio Gizmo (Locale / Mondo)"
          >
            {settings.gizmoSpace === 'local' ? 'Locale' : 'Mondo'}
          </button>

          <div className="flex items-center rounded bg-[#090c14] border border-slate-800 p-0.5">
            {(['X', 'Y', 'Z'] as AxisLock[]).map((ax) => (
              <button
                key={ax}
                type="button"
                onClick={() =>
                  onUpdateSetting('axisLock', settings.axisLock === ax ? 'none' : ax)
                }
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold cursor-pointer transition-colors ${
                  settings.axisLock === ax
                    ? ax === 'X'
                      ? 'bg-rose-600 text-white'
                      : ax === 'Y'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-sky-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
                title={`Blocca asse ${ax} (Maiusc+${ax})`}
              >
                {ax}
              </button>
            ))}
          </div>

          <IconBtn onClick={onUndo} disabled={!canUndo} title="Annulla (Ctrl+Z)">
            <Undo2 className="w-3.5 h-3.5" />
          </IconBtn>
          <IconBtn onClick={onRedo} disabled={!canRedo} title="Ripeti (Ctrl+Y)">
            <Redo2 className="w-3.5 h-3.5" />
          </IconBtn>
        </div>
      </div>

      <div
        ref={trackRef}
        onPointerDown={handleTrackPointerDown}
        onPointerMove={handleTrackPointerMove}
        className="relative flex-1 bg-[#0a0d16] cursor-ew-resize overflow-hidden"
      >
        <div className="h-5 border-b border-slate-800/70 relative pointer-events-none">
          {timeTicks.map((t) => (
            <div
              key={t.sec}
              style={{ left: `${t.pct}%` }}
              className="absolute top-0 bottom-0 flex flex-col justify-between -translate-x-1/2"
            >
              <span className="text-[10px] font-mono text-slate-400 px-1">{t.sec.toFixed(1)}s</span>
              <span className="w-px h-1.5 bg-slate-600 mx-auto" />
            </div>
          ))}
        </div>

        <div className="relative h-[calc(100%-20px)] w-full">
          <div
            className="absolute inset-0 opacity-20 pointer-events-none"
            style={{
              backgroundImage:
                'repeating-linear-gradient(to right, #334155 0px, #334155 1px, transparent 1px, transparent 10px)',
            }}
          />

          {clip.keyframes.map((kf) => {
            const pct = Math.max(0, Math.min(100, (kf.frame / totalFrames) * 100));
            const isCurrent = Math.round(kf.frame) === Math.round(currentFrame);
            return (
              <div
                key={kf.frame}
                style={{ left: `${pct}%` }}
                onClick={(e) => {
                  e.stopPropagation();
                  onSeekFrame(kf.frame);
                }}
                title={`Keyframe @ frame ${kf.frame}`}
                className="absolute top-1.5 bottom-1.5 -translate-x-1/2 flex flex-col items-center cursor-pointer group"
              >
                <div
                  className={`w-[2px] h-full rounded-full transition-colors ${
                    isCurrent
                      ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)]'
                      : 'bg-[#4c6ef5]/85 group-hover:bg-sky-300'
                  }`}
                />
                {clip.keyframes.length <= 60 && (
                  <div
                    className={`w-2 h-2 rotate-45 -mt-1.5 border ${
                      isCurrent
                        ? 'bg-amber-400 border-amber-200'
                        : 'bg-[#4c6ef5] border-sky-200/70'
                    }`}
                  />
                )}
              </div>
            );
          })}

          <div
            style={{ left: `${playheadPct}%` }}
            className="absolute top-0 bottom-0 -translate-x-1/2 pointer-events-none z-10"
          >
            <div className="w-2.5 h-2.5 -mt-1 bg-sky-400 rotate-45 mx-auto border border-white shadow" />
            <div className="w-[2px] h-full bg-sky-400/90 mx-auto" />
          </div>
        </div>
      </div>
    </div>
  );
};

function IconBtn({
  onClick,
  active,
  disabled,
  title,
  children,
}: {
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`p-1.5 rounded border transition-colors ${
        disabled
          ? 'bg-[#101420] border-slate-800/50 text-slate-600 cursor-not-allowed'
          : active
          ? 'bg-[#253b80] border-[#4c6ef5] text-white cursor-pointer'
          : 'bg-[#131826] border-slate-800 text-slate-300 hover:text-white hover:border-slate-600 cursor-pointer'
      }`}
    >
      {children}
    </button>
  );
}
