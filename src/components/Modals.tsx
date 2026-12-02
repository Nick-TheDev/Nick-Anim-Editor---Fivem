import React, { useState } from 'react';
import { Check, Download, Play, Search, X } from 'lucide-react';
import type { PedModelType } from '../types/animation';
import { PRESET_ANIMATIONS, type PresetEntry } from '../engine/presets';

export const PresetsModal: React.FC<{
  activeModel: PedModelType;
  onSelect: (preset: PresetEntry) => void;
  onClose: () => void;
}> = ({ activeModel, onSelect, onClose }) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('Tutte');

  const categories = ['Tutte', 'Base / Idle', 'Combattimento', 'Movimento', 'Social / RP', 'Azione', 'Animale'];

  const filtered = PRESET_ANIMATIONS.filter((p) => {
    const matchesModel = p.models.includes(activeModel);
    const matchesCat = category === 'Tutte' || p.category === category;
    const matchesQ =
      !query.trim() ||
      p.name.toLowerCase().includes(query.toLowerCase()) ||
      p.description.toLowerCase().includes(query.toLowerCase());
    return matchesModel && matchesCat && matchesQ;
  });

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-[#0e121e] border border-slate-700/80 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[82vh]">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-white">Animazioni predefinite ({activeModel})</h2>
            <p className="text-xs text-slate-400">
              Seleziona una base pronta all&apos;uso da caricare e modificare nella timeline
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-slate-800/80 space-y-2.5 bg-[#0b0e17]">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cerca animazione..."
              className="w-full pl-8 pr-3 py-1.5 rounded-md bg-[#131826] border border-slate-800 text-xs text-white focus:outline-none focus:border-[#3b5bdb]"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                  category === cat
                    ? 'bg-[#2f4bc4] text-white'
                    : 'bg-[#131826] text-slate-400 hover:text-slate-200 border border-slate-800'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="p-5 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-3">
          {filtered.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                onSelect(preset);
                onClose();
              }}
              className="text-left p-3.5 rounded-lg bg-[#131826] hover:bg-[#19223a] border border-slate-800 hover:border-[#3b5bdb] transition-all cursor-pointer group"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold font-mono text-white group-hover:text-sky-300">
                  {preset.name}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] text-slate-300">
                  {preset.category}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1.5 leading-relaxed">
                {preset.description}
              </p>
              <div className="flex items-center justify-between mt-3 pt-2 border-t border-slate-800/80 text-[10px] text-slate-400 font-mono">
                <span>
                  {preset.duration}s · {preset.fps} fps
                </span>
                <span className="flex items-center gap-1 text-sky-400 font-sans font-medium">
                  <Play className="w-3 h-3 fill-current" />
                  Carica
                </span>
              </div>
            </button>
          ))}
          {filtered.length === 0 && (
            <div className="col-span-full py-10 text-center text-xs text-slate-500">
              Nessuna animazione trovata per {activeModel}.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const TutorialModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-xl bg-[#0e121e] border border-slate-700/80 rounded-xl shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-bold text-white">Guida rapida — Nick Anim Editor</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs text-slate-300 leading-relaxed max-h-[75vh] overflow-y-auto">
          <div className="grid grid-cols-3 gap-2.5">
            <div className="p-3 rounded-lg bg-[#131826] border border-slate-800">
              <div className="text-[10px] font-mono text-sky-400 font-bold mb-1">01 · IMPORTA O CREA</div>
              Parti da zero in T-Pose, carica un preset da <strong className="text-white">Animazioni predefinite</strong> oppure importa un <strong className="text-white">.ycd</strong> esistente.
            </div>
            <div className="p-3 rounded-lg bg-[#131826] border border-slate-800">
              <div className="text-[10px] font-mono text-sky-400 font-bold mb-1">02 · POSA &amp; KEYFRAME</div>
              Clicca un pallino sull&apos;osso per attivare il gizmo <strong className="text-white">Ruota/Sposta</strong>, poi premi <strong className="text-white">+ KF</strong> sul frame desiderato.
            </div>
            <div className="p-3 rounded-lg bg-[#131826] border border-slate-800">
              <div className="text-[10px] font-mono text-sky-400 font-bold mb-1">03 · ESPORTA</div>
              Scarica il binario <strong className="text-white">.ycd</strong> (RSC7 v46) oppure il pacchetto <strong className="text-white">FiveM-ready (.zip)</strong> con resource completa.
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-[#0b0e17] border border-slate-800 space-y-1.5">
            <div className="text-[11px] font-bold text-white uppercase tracking-wider mb-1">Comandi principali</div>
            <p><strong className="text-sky-300">Camera:</strong> Tasto sinistro orbita · Rotella/destro pan · Rotella zoom · <code className="px-1 bg-slate-800 rounded">F</code> centra osso.</p>
            <p><strong className="text-sky-300">Selezione:</strong> Clicca un handle per selezionare · <code className="px-1 bg-slate-800 rounded">Shift+clic</code> per multi-selezione.</p>
            <p><strong className="text-sky-300">Gizmo:</strong> <code className="px-1 bg-slate-800 rounded">W</code> Sposta · <code className="px-1 bg-slate-800 rounded">E</code> Ruota · <code className="px-1 bg-slate-800 rounded">Maiusc+X/Y/Z</code> blocca un asse.</p>
            <p><strong className="text-sky-300">Timeline:</strong> <code className="px-1 bg-slate-800 rounded">Spazio</code> Play/Pausa · Trascina la testina per scrub · <code className="px-1 bg-slate-800 rounded">Ctrl+Z / Ctrl+Y</code> Annulla/Ripeti.</p>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-slate-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-[#2f4bc4] hover:bg-[#3b5bdb] text-white text-xs font-medium cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            Capito
          </button>
        </div>
      </div>
    </div>
  );
};

export const ExportFiveMModal: React.FC<{
  dictName: string;
  clipName: string;
  onConfirm: (commandName: string) => void;
  onClose: () => void;
}> = ({ dictName, clipName, onConfirm, onClose }) => {
  const [command, setCommand] = useState(clipName.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase() || 'playanim');

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#0e121e] border border-slate-700/80 rounded-xl shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-bold text-white">Esporta Resource FiveM (.zip)</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3 text-xs">
          <div className="p-3 rounded-lg bg-[#131826] border border-slate-800 font-mono text-[11px] text-slate-300 space-y-1">
            <div><span className="text-slate-500">Resource:</span> {dictName}/</div>
            <div><span className="text-slate-500">Stream:</span> stream/{dictName}.ycd</div>
            <div><span className="text-slate-500">Anim:</span> {clipName}</div>
          </div>

          <label className="block space-y-1">
            <span className="text-slate-300 font-medium">Comando in gioco (/comando + F6)</span>
            <input
              type="text"
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              className="w-full px-3 py-1.5 rounded-md bg-[#090c14] border border-slate-700 text-xs font-mono text-white focus:outline-none focus:border-[#3b5bdb]"
            />
          </label>
        </div>

        <div className="px-5 py-3 border-t border-slate-800 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs cursor-pointer"
          >
            Annulla
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm(command.trim() || 'playanim');
              onClose();
            }}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-[#2f4bc4] hover:bg-[#3b5bdb] text-white text-xs font-medium cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Scarica ZIP
          </button>
        </div>
      </div>
    </div>
  );
};
