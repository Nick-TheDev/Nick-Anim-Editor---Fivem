import { deflateSync } from 'fflate';
import JSZip from 'jszip';
import type { AnimationClip, BoneTransform, PedModelType } from '../types/animation';
import { sampleClipAtFrame, SKELETONS } from './gtaBones';

export function joaat(input: string): number {
  const s = input.toLowerCase();
  let hash = 0;
  for (let i = 0; i < s.length; i++) {
    hash = (hash + s.charCodeAt(i)) >>> 0;
    hash = (hash + ((hash << 10) >>> 0)) >>> 0;
    hash = (hash ^ (hash >>> 6)) >>> 0;
  }
  hash = (hash + ((hash << 3) >>> 0)) >>> 0;
  hash = (hash ^ (hash >>> 11)) >>> 0;
  hash = (hash + ((hash << 15) >>> 0)) >>> 0;
  return hash >>> 0;
}

function writePtr(view: DataView, offset: number, targetOffset: number | null) {
  if (targetOffset === null) {
    view.setUint32(offset, 0, true);
    view.setUint32(offset + 4, 0, true);
  } else {
    view.setUint32(offset, (0x50000000 | (targetOffset & 0x0fffffff)) >>> 0, true);
    view.setUint32(offset + 4, 0, true);
  }
}

function writeBitsLSB(bytes: Uint8Array, byteStart: number, bitOffset: number, count: number, value: number) {
  for (let i = 0; i < count; i++) {
    const b = bitOffset + i;
    const byteIdx = byteStart + (b >> 3);
    const bit = (value >>> i) & 1;
    if (bit) {
      bytes[byteIdx] |= 1 << (b & 7);
    }
  }
}

function alignUp(v: number, align: number): number {
  return (v + align - 1) & ~(align - 1);
}

/**
 * Builds a GTA V RSC7 (v46) crClipDictionary (.ycd) binary.
 */
export function exportYcdBinary(clip: AnimationClip, model: PedModelType): Uint8Array {
  const bones = SKELETONS[model];
  const totalFrames = Math.max(2, clip.totalFrames);
  const duration = Math.max(0.033, clip.duration);

  const sampled: Record<string, BoneTransform>[] = [];
  for (let f = 0; f < totalFrames; f++) {
    sampled.push(sampleClipAtFrame(clip.keyframes, f, model));
  }

  const boneEntries: Array<{ boneId: number; track: number; boneName: string }> = [
    { boneId: 0, track: 0, boneName: 'SKEL_ROOT' },
    ...bones.map((b) => ({ boneId: b.boneId, track: 1, boneName: b.name })),
  ];
  const boneIdsCount = boneEntries.length;
  const totalChannels = boneIdsCount * 4;

  const channelSeries: Float32Array[] = [];
  for (let b = 0; b < boneIdsCount; b++) {
    const entry = boneEntries[b];
    for (let c = 0; c < 4; c++) {
      const arr = new Float32Array(totalFrames);
      for (let f = 0; f < totalFrames; f++) {
        const tf = sampled[f][entry.boneName];
        if (!tf) {
          arr[f] = c === 3 && entry.track === 1 ? 1 : 0;
        } else if (entry.track === 0) {
          arr[f] = c < 3 ? (tf.pos?.[c] ?? 0) : 0;
        } else {
          arr[f] = tf.rot[c];
        }
      }
      channelSeries.push(arr);
    }
  }

  const staticIndices: number[] = [];
  const staticValues: number[] = [];
  const quantIndices: number[] = [];
  const quantDefs: Array<{ bits: number; quantum: number; offset: number; seriesIdx: number }> = [];

  for (let ch = 0; ch < totalChannels; ch++) {
    if (boneEntries[ch >> 2].track === 0 && (ch & 3) === 3) {
      continue;
    }
    const arr = channelSeries[ch];
    let min = arr[0];
    let max = arr[0];
    for (let f = 1; f < totalFrames; f++) {
      if (arr[f] < min) min = arr[f];
      if (arr[f] > max) max = arr[f];
    }
    if (Math.abs(max - min) < 1e-6) {
      if (Math.abs(min) < 1e-6) {
        continue;
      }
      staticIndices.push(ch);
      staticValues.push(min);
    } else {
      const bits = 16;
      const maxInt = (1 << bits) - 1;
      const quantum = (max - min) / maxInt;
      quantIndices.push(ch);
      quantDefs.push({ bits, quantum, offset: min, seriesIdx: ch });
    }
  }

  const quantBitsPerFrame = quantDefs.reduce((acc, q) => acc + q.bits, 0);
  const frameStride = Math.max(4, alignUp(Math.ceil(quantBitsPerFrame / 8), 4));

  const seqOff = 0x0040;
  const seqHeaderSize = 0x20;
  const staticFloatsBytes = staticValues.length * 4;
  const quantDefsBytes = quantDefs.length * 12;
  const channelDataRel = staticFloatsBytes + quantDefsBytes;
  const frameDataStart = seqOff + seqHeaderSize + channelDataRel;
  const frameDataBytes = totalFrames * frameStride;

  const pad4 = (n: number) => Math.ceil(n / 4) * 4;
  const idxTableOff = frameDataStart + frameDataBytes;
  const staticListWords = pad4(staticIndices.length);
  const quantListWords = pad4(quantIndices.length);
  const idxListsBytes = (staticListWords + quantListWords) * 2;

  const trackTableOff = idxTableOff + 0x12 + idxListsBytes;
  const trackTableBytes = 0x12;
  const seqEndOff = alignUp(trackTableOff + trackTableBytes, 16);
  const seqDataLength = trackTableOff + trackTableBytes - (seqOff + seqHeaderSize);
  const seqChunkSize = seqEndOff - seqOff;

  const blockMapOff = seqEndOff;
  const blockMapBytes = 16;

  const boneIdsOff = blockMapOff + blockMapBytes;
  const boneIdsBytes = alignUp(boneIdsCount * 4, 16);

  const clipOff = boneIdsOff + boneIdsBytes;
  const clipBytes = 0x70;

  const animOff = clipOff + clipBytes;
  const animBytes = 0x60;

  const bucketCount = 11;
  const bucketsBytes = alignUp(bucketCount * 8, 16);

  const animBucketsOff = animOff + animBytes;
  const clipBucketsOff = animBucketsOff + bucketsBytes;
  const propBucketsOff = clipBucketsOff + bucketsBytes;

  const animMapOff = propBucketsOff + bucketsBytes;
  const animMapBytes = 0x30;

  const animEntryOff = animMapOff + animMapBytes;
  const clipEntryOff = animEntryOff + 32;

  const tagsOff = clipEntryOff + 32;
  const tagsBytes = 32;

  const safeClipName = (clip.name || 'custom_anim').replace(/[^a-zA-Z0-9_.-]/g, '_');
  const clipNameStr = `${safeClipName}_clip`;
  const clipNameOff = tagsOff + tagsBytes;
  const clipNameBytes = alignUp(clipNameStr.length + 1, 16);

  const propMapOff = clipNameOff + clipNameBytes;
  const propMapBytes = 16;

  const seqListOff = propMapOff + propMapBytes;
  const seqListBytes = 16;

  const minNeeded = seqListOff + seqListBytes + 32;
  let ss = 3;
  while ((0x200 << ss) * 32 < minNeeded && ss < 15) {
    ss++;
  }
  const virtualSize = (0x200 << ss) * 32;
  const systemFlags = (0x20000800 | ss) >>> 0;
  const graphicsFlags = 0xe0000000;

  const dec = new Uint8Array(virtualSize);
  const view = new DataView(dec.buffer);

  // ClipDictionary
  view.setUint32(0x00, 0, true);
  view.setUint32(0x04, 1, true);
  writePtr(view, 0x08, blockMapOff);
  writePtr(view, 0x10, null);
  writePtr(view, 0x18, animMapOff);
  view.setUint32(0x20, 0x0101, true);
  writePtr(view, 0x28, clipBucketsOff);
  view.setUint16(0x30, bucketCount, true);
  view.setUint16(0x32, 1, true);
  view.setUint32(0x34, 0x01000000, true);

  // Sequence
  view.setUint32(seqOff + 0x00, 0, true);
  view.setUint32(seqOff + 0x04, seqDataLength, true);
  view.setUint32(seqOff + 0x08, 0, true);
  view.setUint32(seqOff + 0x0c, channelDataRel, true);
  view.setUint32(seqOff + 0x10, trackTableOff - seqOff, true);
  view.setUint16(seqOff + 0x14, 0, true);
  view.setUint16(seqOff + 0x16, totalFrames, true);
  view.setUint16(seqOff + 0x18, frameStride, true);
  view.setUint16(seqOff + 0x1a, totalFrames, true);
  view.setUint16(seqOff + 0x1c, quantBitsPerFrame, true);
  view.setUint16(seqOff + 0x1e, 0, true);

  let cOff = seqOff + seqHeaderSize;
  for (let i = 0; i < staticValues.length; i++) {
    view.setFloat32(cOff, staticValues[i], true);
    cOff += 4;
  }

  for (let i = 0; i < quantDefs.length; i++) {
    const q = quantDefs[i];
    view.setUint32(cOff, q.bits, true);
    view.setFloat32(cOff + 4, q.quantum, true);
    view.setFloat32(cOff + 8, q.offset, true);
    cOff += 12;
  }

  for (let f = 0; f < totalFrames; f++) {
    const fStart = frameDataStart + f * frameStride;
    let bitPos = 0;
    for (let i = 0; i < quantDefs.length; i++) {
      const q = quantDefs[i];
      const val = channelSeries[q.seriesIdx][f];
      const maxInt = (1 << q.bits) - 1;
      const iv = q.quantum > 0 ? Math.max(0, Math.min(maxInt, Math.round((val - q.offset) / q.quantum))) : 0;
      writeBitsLSB(dec, fStart, bitPos, q.bits, iv);
      bitPos += q.bits;
    }
  }

  view.setUint16(idxTableOff + 0x00, 0, true);
  view.setUint16(idxTableOff + 0x02, 0, true);
  view.setUint16(idxTableOff + 0x04, staticIndices.length, true);
  view.setUint16(idxTableOff + 0x06, 0, true);
  view.setUint16(idxTableOff + 0x08, quantIndices.length, true);
  view.setUint16(idxTableOff + 0x0a, 0, true);
  view.setUint16(idxTableOff + 0x0c, 0, true);
  view.setUint16(idxTableOff + 0x0e, 0, true);
  view.setUint16(idxTableOff + 0x10, totalChannels, true);

  let idxCur = idxTableOff + 0x12;
  for (let i = 0; i < staticListWords; i++) {
    view.setUint16(idxCur, i < staticIndices.length ? staticIndices[i] : totalChannels, true);
    idxCur += 2;
  }
  for (let i = 0; i < quantListWords; i++) {
    view.setUint16(idxCur, i < quantIndices.length ? quantIndices[i] : totalChannels, true);
    idxCur += 2;
  }

  dec[trackTableOff + 0] = 0x02;
  dec[trackTableOff + 1] = 0x02;
  view.setUint32(trackTableOff + 2, staticIndices.length, true);
  view.setUint16(trackTableOff + 6, 0x0004, true);
  view.setUint16(trackTableOff + 8, 0, true);
  view.setUint16(trackTableOff + 10, 0, true);
  view.setUint16(trackTableOff + 12, 0x0104, true);
  view.setUint16(trackTableOff + 14, 0, true);
  view.setUint16(trackTableOff + 16, 0, true);

  view.setUint32(blockMapOff + 0x08, 1, true);

  for (let i = 0; i < boneIdsCount; i++) {
    const o = boneIdsOff + i * 4;
    view.setUint16(o, boneEntries[i].boneId, true);
    dec[o + 2] = boneEntries[i].track;
    dec[o + 3] = boneEntries[i].track;
  }

  writePtr(view, seqListOff, seqOff);

  for (let i = 0; i < clipNameStr.length; i++) {
    dec[clipNameOff + i] = clipNameStr.charCodeAt(i);
  }
  writePtr(view, propMapOff + 0x00, propBucketsOff);
  view.setUint16(propMapOff + 0x08, bucketCount, true);
  view.setUint16(propMapOff + 0x0a, 0, true);
  view.setUint32(propMapOff + 0x0c, 0x01000000, true);

  view.setUint32(clipOff + 0x00, 0, true);
  view.setUint32(clipOff + 0x04, 1, true);
  view.setUint32(clipOff + 0x10, 1, true);
  writePtr(view, clipOff + 0x18, clipNameOff);
  view.setUint16(clipOff + 0x20, clipNameStr.length, true);
  view.setUint16(clipOff + 0x22, clipNameStr.length + 1, true);
  writePtr(view, clipOff + 0x28, 0);
  writePtr(view, clipOff + 0x38, tagsOff);
  writePtr(view, clipOff + 0x40, propMapOff);
  view.setUint32(clipOff + 0x48, 1, true);
  writePtr(view, clipOff + 0x50, animOff);
  view.setFloat32(clipOff + 0x58, 0.0, true);
  view.setFloat32(clipOff + 0x5c, duration, true);
  view.setFloat32(clipOff + 0x60, 1.0, true);

  const animHash = joaat(safeClipName);
  const clipHash = joaat(clipNameStr);
  view.setUint32(animOff + 0x00, 0, true);
  view.setUint32(animOff + 0x04, 1, true);
  view.setUint32(animOff + 0x10, clip.looped ? 0x110 : 0x100, true);
  view.setUint16(animOff + 0x14, totalFrames, true);
  view.setUint16(animOff + 0x16, totalFrames + 30, true);
  view.setFloat32(animOff + 0x18, duration, true);
  view.setUint32(animOff + 0x1c, animHash, true);
  view.setUint32(animOff + 0x38, seqChunkSize, true);
  view.setUint32(animOff + 0x3c, 2, true);
  writePtr(view, animOff + 0x40, seqListOff);
  view.setUint16(animOff + 0x48, 1, true);
  view.setUint16(animOff + 0x4a, 1, true);
  writePtr(view, animOff + 0x50, boneIdsOff);
  view.setUint16(animOff + 0x58, boneIdsCount, true);
  view.setUint16(animOff + 0x5a, boneIdsCount, true);

  view.setUint32(animMapOff + 0x00, 0, true);
  view.setUint32(animMapOff + 0x04, 1, true);
  writePtr(view, animMapOff + 0x18, animBucketsOff);
  view.setUint16(animMapOff + 0x20, bucketCount, true);
  view.setUint16(animMapOff + 0x22, 1, true);
  view.setUint32(animMapOff + 0x24, 0x01000000, true);
  view.setUint32(animMapOff + 0x28, 1, true);

  view.setUint32(animEntryOff + 0x00, animHash, true);
  writePtr(view, animEntryOff + 0x08, animOff);
  writePtr(view, animEntryOff + 0x10, null);
  writePtr(view, animBucketsOff + (animHash % bucketCount) * 8, animEntryOff);

  view.setUint32(clipEntryOff + 0x00, clipHash, true);
  writePtr(view, clipEntryOff + 0x08, clipOff);
  writePtr(view, clipEntryOff + 0x10, null);
  writePtr(view, clipBucketsOff + (clipHash % bucketCount) * 8, clipEntryOff);

  const compressed = deflateSync(dec, { level: 6 });
  const out = new Uint8Array(16 + compressed.length);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, 0x37435352, true); // 'RSC7'
  outView.setUint32(4, 46, true);
  outView.setUint32(8, systemFlags, true);
  outView.setUint32(12, graphicsFlags, true);
  out.set(compressed, 16);

  return out;
}

function fmtFloat(v: number): string {
  const clean = Math.abs(v) < 1e-8 ? 0 : Number(v.toFixed(8));
  return Object.is(clean, -0) ? '0' : String(clean);
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatValuesArray(values: number[], indent: string): string {
  const rows: string[] = [];
  for (let i = 0; i < values.length; i += 10) {
    rows.push(
      indent +
        values
          .slice(i, i + 10)
          .map(fmtFloat)
          .join(' ')
    );
  }
  return rows.join('\n');
}

/**
 * Exports a CodeWalker-compatible .ycd.xml (ClipDictionary XML schema).
 */
export function exportYcdXml(clip: AnimationClip, model: PedModelType): string {
  const bones = SKELETONS[model];
  const totalFrames = Math.max(2, clip.totalFrames);
  const duration = Math.max(0.033, clip.duration);

  const sampled: Record<string, BoneTransform>[] = [];
  for (let f = 0; f < totalFrames; f++) {
    sampled.push(sampleClipAtFrame(clip.keyframes, f, model));
  }

  const boneEntries = [
    { boneId: 0, track: 0, boneName: 'SKEL_ROOT' },
    ...bones.map((b) => ({ boneId: b.boneId, track: 1, boneName: b.name })),
  ].sort((a, b) => a.track - b.track || a.boneId - b.boneId);

  const seqFrameLimit =
    totalFrames <= 255 ? Math.max(31, Math.ceil((totalFrames + 2) / 16) * 16 - 1) : 127;

  const ranges: Array<{ start: number; end: number }> = [];
  if (seqFrameLimit > totalFrames) {
    ranges.push({ start: 0, end: totalFrames });
  } else {
    const numSeqs = Math.max(1, Math.ceil((totalFrames - 1) / seqFrameLimit));
    for (let s = 0; s < numSeqs; s++) {
      const start = s * seqFrameLimit;
      const end =
        s < numSeqs - 1 ? Math.min(totalFrames, start + seqFrameLimit + 1) : totalFrames;
      ranges.push({ start, end });
    }
  }

  const safeClipName = (clip.name || 'custom_anim').replace(/[^a-zA-Z0-9_.-]/g, '_');
  const clipShortName = safeClipName.replace(/\.clip$/i, '');
  const clipFullName = `pack:/${clipShortName}.clip`;
  const animHashName = `${clipShortName}_anim`;

  const boneXml = boneEntries
    .map(
      (b) =>
        `    <Item>\n     <BoneId value="${b.boneId}" />\n     <Track value="${b.track}" />\n     <Unk0 value="${b.track}" />\n    </Item>`
    )
    .join('\n');

  const sequencesXml = ranges
    .map((range, sIdx) => {
      const numFrames = Math.max(1, range.end - range.start);
      const seqHashName = `hash_${sIdx.toString(16).padStart(8, '0')}`;
      const sequenceDataXml = boneEntries
        .map((entry) => {
          const chCount = entry.track === 0 ? 3 : 4;
          const chanItems: string[] = [];
          for (let chIdx = 0; chIdx < chCount; chIdx++) {
            const values: number[] = new Array(numFrames);
            for (let f = 0; f < numFrames; f++) {
              const tf = sampled[range.start + f][entry.boneName];
              const rawVal = !tf
                ? chIdx === 3 && entry.track === 1
                  ? 1
                  : 0
                : entry.track === 0
                  ? (tf.pos?.[chIdx] ?? 0)
                  : tf.rot[chIdx];
              const rounded = Number(rawVal.toFixed(6));
              values[f] = Object.is(rounded, -0) ? 0 : rounded;
            }
            let min = values[0];
            let max = values[0];
            for (let f = 1; f < numFrames; f++) {
              if (values[f] < min) min = values[f];
              if (values[f] > max) max = values[f];
            }
            if (Math.abs(max - min) < 1e-6) {
              chanItems.push(
                `        <Item>\n         <Type value="StaticFloat" />\n         <Value value="${fmtFloat(min)}" />\n        </Item>`
              );
            } else {
              const rawQuantum = (max - min) / 65535;
              const quantum = Math.max(1e-6, Math.ceil(rawQuantum * 1e8) / 1e8);
              const valsBlock = formatValuesArray(values, '          ');
              chanItems.push(
                `        <Item>\n         <Type value="QuantizeFloat" />\n         <Quantum value="${fmtFloat(quantum)}" />\n         <Offset value="${fmtFloat(min)}" />\n         <Values>\n${valsBlock}\n         </Values>\n        </Item>`
              );
            }
          }
          return `      <Item>\n       <Channels>\n${chanItems.join('\n')}\n       </Channels>\n      </Item>`;
        })
        .join('\n');
      return `    <Item>\n     <Hash>${escapeXml(seqHashName)}</Hash>\n     <FrameCount value="${numFrames}" />\n     <SequenceData>\n${sequenceDataXml}\n     </SequenceData>\n    </Item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<ClipDictionary>
 <Clips>
  <Item>
   <Hash>${escapeXml(clipShortName)}</Hash>
   <Name>${escapeXml(clipFullName)}</Name>
   <Type value="Animation" />
   <Unknown30 value="0" />
   <Tags />
   <Properties />
   <AnimationHash>${escapeXml(animHashName)}</AnimationHash>
   <StartTime value="0" />
   <EndTime value="${fmtFloat(duration)}" />
   <Rate value="1" />
  </Item>
 </Clips>
 <Animations>
  <Item>
   <Hash>${escapeXml(animHashName)}</Hash>
   <Unknown10 value="0" />
   <FrameCount value="${totalFrames}" />
   <SequenceFrameLimit value="${seqFrameLimit}" />
   <Duration value="${fmtFloat(duration)}" />
   <Unknown1C>${escapeXml(animHashName)}</Unknown1C>
   <BoneIds>
${boneXml}
   </BoneIds>
   <Sequences>
${sequencesXml}
   </Sequences>
  </Item>
 </Animations>
</ClipDictionary>
`;
}

export async function exportFiveMResourceZip(
  clip: AnimationClip,
  model: PedModelType,
  commandName = 'playcustomanim'
): Promise<Blob> {
  const dictName = (clip.dictName || clip.name || 'custom_anim').replace(/[^a-zA-Z0-9_-]/g, '_');
  const clipName = (clip.name || 'custom_anim').replace(/[^a-zA-Z0-9_-]/g, '_');
  const ycdBytes = exportYcdBinary(clip, model);

  const fxmanifest = `fx_version 'cerulean'
game 'gta5'

author 'Nick-TheDev'
description 'Custom FiveM Animation Resource - ${clipName}'
version '1.0.0'

client_scripts {
    'client.lua'
}

files {
    'stream/${dictName}.ycd'
}
`;

  const flag = clip.looped ? 1 : 0;
  const clientLua = `local animDict = "${dictName}"
local animName = "${clipName}"
local isPlaying = false

local function loadAnimDict(dict)
    if not HasAnimDictLoaded(dict) then
        RequestAnimDict(dict)
        local timeout = 0
        while not HasAnimDictLoaded(dict) and timeout < 100 do
            Wait(25)
            timeout = timeout + 1
        end
    end
end

local function toggleAnimation()
    local ped = PlayerPedId()
    if isPlaying then
        ClearPedTasks(ped)
        isPlaying = false
        return
    end

    loadAnimDict(animDict)
    if HasAnimDictLoaded(animDict) then
        TaskPlayAnim(ped, animDict, animName, 4.0, -4.0, -1, ${flag}, 0.0, false, false, false)
        isPlaying = true
    else
        print("^1[AnimEditor] Impossibile caricare animDict: " .. animDict .. "^0")
    end
end

RegisterCommand("${commandName}", function()
    toggleAnimation()
end, false)

RegisterKeyMapping("${commandName}", "Riproduci animazione ${clipName}", "keyboard", "F6")
`;

  const readme = `FiveM Resource Ready - ${clipName}
=========================================
1. Copia questa cartella nella directory resources/ del tuo server FiveM.
2. Aggiungi "ensure ${dictName}" nel tuo server.cfg.
3. In gioco, usa /${commandName} oppure premi F6 per avviare/fermare l'animazione.

Dict: ${dictName}
Clip: ${clipName}
Durata: ${clip.duration.toFixed(2)}s (${clip.totalFrames} frame @ ${clip.fps} FPS)
Loop: ${clip.looped ? 'Sì' : 'No'}
`;

  const zip = new JSZip();
  const root = zip.folder(dictName)!;
  root.file('fxmanifest.lua', fxmanifest);
  root.file('client.lua', clientLua);
  root.file('README.txt', readme);
  root.folder('stream')!.file(`${dictName}.ycd`, ycdBytes);

  return zip.generateAsync({ type: 'blob' });
}
