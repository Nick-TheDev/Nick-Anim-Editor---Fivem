import { inflateSync } from 'fflate';
import type { AnimationClip, BoneTransform, Keyframe, PedModelType } from '../types/animation';
import { createRestPoseBones, getBoneById, SKELETONS } from './gtaBones';

function readPtr(view: DataView, offset: number): number | null {
  const lo = view.getUint32(offset, true);
  const hi = view.getUint32(offset + 4, true);
  if (lo === 0 && hi === 0) return null;
  if ((lo & 0xf0000000) === 0x50000000) {
    return lo & 0x0fffffff;
  }
  return null;
}

function readCString(bytes: Uint8Array, offset: number, maxLen = 256): string {
  let end = offset;
  while (end < bytes.length && end - offset < maxLen && bytes[end] !== 0) {
    end++;
  }
  return new TextDecoder('ascii').decode(bytes.subarray(offset, end));
}

function readBitsLSB(bytes: Uint8Array, byteStart: number, bitOffset: number, count: number): number {
  let val = 0;
  for (let i = 0; i < count; i++) {
    const b = bitOffset + i;
    const byteIdx = byteStart + (b >> 3);
    const bit = (bytes[byteIdx] >> (b & 7)) & 1;
    val |= bit << i;
  }
  return val >>> 0;
}

export interface ParsedYcdResult {
  clips: AnimationClip[];
  warnings: string[];
}

export function parseYcdFile(
  buffer: ArrayBuffer,
  fileName: string,
  model: PedModelType
): ParsedYcdResult {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.json')) {
    const text = new TextDecoder().decode(buffer);
    const parsed = JSON.parse(text) as AnimationClip | { clips: AnimationClip[] };
    const clips = 'clips' in parsed ? parsed.clips : [parsed];
    return { clips, warnings: [] };
  }
  if (lower.endsWith('.xml')) {
    return parseYcdXml(new TextDecoder().decode(buffer), fileName, model);
  }
  return parseRsc7Ycd(new Uint8Array(buffer), fileName, model);
}

function parseRsc7Ycd(
  raw: Uint8Array,
  fileName: string,
  model: PedModelType
): ParsedYcdResult {
  const warnings: string[] = [];
  if (raw.length < 16) {
    throw new Error('File .ycd troppo piccolo o corrotto.');
  }

  const rawView = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const magic = rawView.getUint32(0, true);
  let dec: Uint8Array;

  if (magic === 0x37435352) {
    const version = rawView.getUint32(4, true);
    if (version !== 46) {
      warnings.push(`Versione RSC7 ${version} (attesa 46)`);
    }
    try {
      dec = inflateSync(raw.subarray(16));
    } catch {
      throw new Error('Decompressione deflate-raw RSC7 fallita.');
    }
  } else {
    dec = raw;
  }

  const view = new DataView(dec.buffer, dec.byteOffset, dec.byteLength);
  const dictName = fileName.replace(/\.(ycd|xml|json)$/i, '') || 'custom_dict';

  const animMapOff = readPtr(view, 0x18);
  const clipBucketsPtr = readPtr(view, 0x28);
  const clipBucketCount = view.getUint16(0x30, true);

  if (animMapOff === null) {
    throw new Error('Struttura ClipDictionary non valida (AnimationMap mancante).');
  }

  const collectMapEntries = (bucketsPtr: number | null, bucketCount: number): Array<{ hash: number; dataPtr: number }> => {
    const out: Array<{ hash: number; dataPtr: number }> = [];
    if (bucketsPtr === null || bucketCount === 0) return out;
    const seen = new Set<number>();
    for (let b = 0; b < Math.min(bucketCount, 4096); b++) {
      let entryOff = readPtr(view, bucketsPtr + b * 8);
      let guard = 0;
      while (entryOff !== null && entryOff + 24 <= dec.length && !seen.has(entryOff) && guard++ < 256) {
        seen.add(entryOff);
        const hash = view.getUint32(entryOff + 0x00, true);
        const dataPtr = readPtr(view, entryOff + 0x08);
        if (dataPtr !== null) out.push({ hash, dataPtr });
        entryOff = readPtr(view, entryOff + 0x10);
      }
    }
    return out;
  };

  const clipNameByAnimOff = new Map<number, string>();
  const clipMetaByAnimOff = new Map<number, { duration: number; name: string }>();

  for (const entry of collectMapEntries(clipBucketsPtr, clipBucketCount)) {
    const clipPtr = entry.dataPtr;
    if (clipPtr + 0x64 > dec.length) continue;
    const namePtr = readPtr(view, clipPtr + 0x18);
    const animPtr = readPtr(view, clipPtr + 0x50);
    const duration = view.getFloat32(clipPtr + 0x5c, true);
    let cName = '';
    if (namePtr !== null && namePtr < dec.length) {
      cName = readCString(dec, namePtr).replace(/_clip$/i, '');
    }
    if (animPtr !== null) {
      if (cName) clipNameByAnimOff.set(animPtr, cName);
      clipMetaByAnimOff.set(animPtr, { duration, name: cName });
    }
  }

  const animBucketsPtr = readPtr(view, animMapOff + 0x18);
  const animBucketCount = view.getUint16(animMapOff + 0x20, true);
  const animOffsets = collectMapEntries(animBucketsPtr, animBucketCount).map((e) => e.dataPtr);

  if (animOffsets.length === 0) {
    throw new Error('Nessuna animazione trovata nel file .ycd.');
  }

  const clips: AnimationClip[] = [];

  for (let aIdx = 0; aIdx < animOffsets.length; aIdx++) {
    const animOff = animOffsets[aIdx];
    const flags = view.getUint32(animOff + 0x10, true);
    const frames = view.getUint16(animOff + 0x14, true);
    const duration = view.getFloat32(animOff + 0x18, true);
    const looped = (flags & 0x10) !== 0;

    const seqListPtr = readPtr(view, animOff + 0x40);
    const seqCount = view.getUint16(animOff + 0x48, true);
    const boneIdsPtr = readPtr(view, animOff + 0x50);
    const boneIdsCount = view.getUint16(animOff + 0x58, true);

    if (seqListPtr === null || boneIdsPtr === null || seqCount === 0 || boneIdsCount === 0) {
      warnings.push(`Animazione #${aIdx + 1}: sequenze o bone ID mancanti.`);
      continue;
    }

    const boneIds: Array<{ boneId: number; track: number }> = [];
    for (let i = 0; i < boneIdsCount; i++) {
      const o = boneIdsPtr + i * 4;
      boneIds.push({
        boneId: view.getUint16(o, true),
        track: dec[o + 2],
      });
    }

    const allFrames: Array<Record<string, BoneTransform>> = [];

    for (let sIdx = 0; sIdx < seqCount; sIdx++) {
      const seqOff = readPtr(view, seqListPtr + sIdx * 8);
      if (seqOff === null) continue;

      const channelDataRel = view.getUint32(seqOff + 0x0c, true);
      const seqFrames = view.getUint16(seqOff + 0x16, true);
      const frameStride = view.getUint16(seqOff + 0x18, true);

      const frameDataStart = seqOff + 0x20 + channelDataRel;
      const idxTableOff = frameDataStart + seqFrames * frameStride;

      if (idxTableOff + 0x1a > dec.length) {
        warnings.push(`Sequenza ${sIdx} fuori dai limiti.`);
        continue;
      }

      const nVec3 = view.getUint16(idxTableOff + 0x00, true);
      const nStatic = view.getUint16(idxTableOff + 0x04, true);
      const nQuant = view.getUint16(idxTableOff + 0x08, true);
      const nIndir = view.getUint16(idxTableOff + 0x0a, true);
      const totalCh = boneIdsCount * 4;

      const pad4 = (n: number) => Math.ceil(n / 4) * 4;
      let cursor = idxTableOff + 0x12;

      const vec3Idx: number[] = [];
      for (let i = 0; i < nVec3; i++) vec3Idx.push(view.getUint16(cursor + i * 2, true));
      cursor += pad4(nVec3) * 2;

      const staticIdx: number[] = [];
      for (let i = 0; i < nStatic; i++) staticIdx.push(view.getUint16(cursor + i * 2, true));
      cursor += pad4(nStatic) * 2;

      const quantIdx: number[] = [];
      for (let i = 0; i < nQuant; i++) quantIdx.push(view.getUint16(cursor + i * 2, true));
      cursor += pad4(nQuant) * 2;

      const indirIdx: number[] = [];
      for (let i = 0; i < nIndir; i++) indirIdx.push(view.getUint16(cursor + i * 2, true));

      let defCursor = seqOff + 0x20;
      const vec3Vals: Array<[number, number, number]> = [];
      for (let i = 0; i < nVec3; i++) {
        vec3Vals.push([
          view.getFloat32(defCursor, true),
          view.getFloat32(defCursor + 4, true),
          view.getFloat32(defCursor + 8, true),
        ]);
        defCursor += 12;
      }

      const staticVals: number[] = [];
      for (let i = 0; i < nStatic; i++) {
        staticVals.push(view.getFloat32(defCursor, true));
        defCursor += 4;
      }

      const quantDefs: Array<{ bits: number; quantum: number; offset: number }> = [];
      for (let i = 0; i < nQuant; i++) {
        quantDefs.push({
          bits: view.getUint32(defCursor, true),
          quantum: view.getFloat32(defCursor + 4, true),
          offset: view.getFloat32(defCursor + 8, true),
        });
        defCursor += 12;
      }

      const indirDefs: Array<{
        f0: number;
        f1: number;
        words: number;
        quantum: number;
        offset: number;
        palBytes: Uint8Array;
      }> = [];
      for (let i = 0; i < nIndir; i++) {
        const f0 = view.getUint32(defCursor, true);
        const f1 = view.getUint32(defCursor + 4, true);
        const words = view.getUint32(defCursor + 8, true);
        const quantum = view.getFloat32(defCursor + 12, true);
        const offset = view.getFloat32(defCursor + 16, true);
        const palBytes = dec.subarray(defCursor + 20, defCursor + 20 + words * 4);
        indirDefs.push({ f0, f1, words, quantum, offset, palBytes });
        defCursor += 20 + words * 4;
      }

      const chVal = new Float64Array(totalCh);

      for (let f = 0; f < seqFrames; f++) {
        chVal.fill(0);
        for (let i = 0; i < nVec3; i++) {
          const baseCh = vec3Idx[i];
          chVal[baseCh] = vec3Vals[i][0];
          chVal[baseCh + 1] = vec3Vals[i][1];
          chVal[baseCh + 2] = vec3Vals[i][2];
        }
        for (let i = 0; i < nStatic; i++) {
          chVal[staticIdx[i]] = staticVals[i];
        }

        const fStart = frameDataStart + f * frameStride;
        let bitPos = 0;

        for (let i = 0; i < nQuant; i++) {
          const q = quantDefs[i];
          const iv = readBitsLSB(dec, fStart, bitPos, q.bits);
          bitPos += q.bits;
          chVal[quantIdx[i]] = q.offset + iv * q.quantum;
        }

        for (let i = 0; i < nIndir; i++) {
          const iq = indirDefs[i];
          const palIdx = readBitsLSB(dec, fStart, bitPos, iq.f0);
          bitPos += iq.f0;
          const iv = readBitsLSB(iq.palBytes, 0, palIdx * iq.f1, iq.f1);
          chVal[indirIdx[i]] = iq.offset + iv * iq.quantum;
        }

        const pose = createRestPoseBones(model);
        const rootPos: [number, number, number] = [0, 0, 0];
        let hasRootPos = false;

        for (let b = 0; b < boneIdsCount; b++) {
          const { boneId, track } = boneIds[b];
          const boneDef = getBoneById(model, boneId);
          if (!boneDef) continue;

          if (track === 0 && boneId === 0) {
            rootPos[0] = chVal[b * 4];
            rootPos[1] = chVal[b * 4 + 1];
            rootPos[2] = chVal[b * 4 + 2];
            hasRootPos = true;
          } else if (track === 1) {
            const x = chVal[b * 4];
            const y = chVal[b * 4 + 1];
            const z = chVal[b * 4 + 2];
            const w = chVal[b * 4 + 3];
            const norm = Math.hypot(x, y, z, w);
            if (norm > 0.001) {
              pose[boneDef.name] = {
                ...(pose[boneDef.name] ?? {}),
                rot: [x / norm, y / norm, z / norm, w / norm],
              };
            }
          }
        }

        if (hasRootPos && pose['SKEL_ROOT']) {
          pose['SKEL_ROOT'].pos = rootPos;
        }
        allFrames.push(pose);
      }
    }

    const totalFrames = Math.max(frames || allFrames.length, allFrames.length);
    const safeDuration = duration > 0.01 ? duration : totalFrames / 30;
    const estimatedFps = Math.max(15, Math.min(120, Math.round((totalFrames - 1) / safeDuration) || 30));

    const keyframes: Keyframe[] = [];
    const step = allFrames.length > 360 ? Math.ceil(allFrames.length / 240) : 1;
    for (let f = 0; f < allFrames.length; f += step) {
      keyframes.push({ frame: f, bones: allFrames[f] });
    }
    if (allFrames.length > 1 && keyframes[keyframes.length - 1].frame !== allFrames.length - 1) {
      keyframes.push({ frame: allFrames.length - 1, bones: allFrames[allFrames.length - 1] });
    }

    const meta = clipMetaByAnimOff.get(animOff);
    const clipName =
      clipNameByAnimOff.get(animOff) ||
      meta?.name ||
      (aIdx === 0 ? dictName : `${dictName}_${aIdx + 1}`);

    clips.push({
      name: clipName,
      dictName,
      fps: estimatedFps,
      duration: Number(safeDuration.toFixed(2)),
      totalFrames: Math.max(1, totalFrames),
      looped,
      keyframes,
    });
  }

  return { clips, warnings };
}

function parseYcdXml(
  xmlText: string,
  fileName: string,
  model: PedModelType
): ParsedYcdResult {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const dictName = fileName.replace(/\.(ycd|xml)$/i, '') || 'xml_dict';
  const animNodes = Array.from(doc.querySelectorAll('Animations > Item'));
  if (animNodes.length === 0) {
    throw new Error('Nessun nodo <Animations><Item> trovato nel file .ycd.xml.');
  }

  const clips: AnimationClip[] = [];
  const skeletonById = new Map<number, string>();
  for (const b of SKELETONS[model]) skeletonById.set(b.boneId, b.name);

  for (let i = 0; i < animNodes.length; i++) {
    const anim = animNodes[i];
    const framesAttr = Number(anim.querySelector('Frames')?.getAttribute('value') ?? 60);
    const duration = Number(anim.querySelector('Duration')?.getAttribute('value') ?? 2.0);
    const fps = Math.max(15, Math.round(framesAttr / Math.max(0.1, duration)));

    const boneIds = Array.from(anim.querySelectorAll('BoneIds > Item')).map((el) => ({
      boneId: Number(el.querySelector('BoneId')?.getAttribute('value') ?? 0),
      track: Number(el.querySelector('Track')?.getAttribute('value') ?? 1),
    }));

    const frameMap = new Map<number, Record<string, BoneTransform>>();
    const seqItems = Array.from(anim.querySelectorAll('Sequences > Item'));
    for (const seq of seqItems) {
      const channels = Array.from(seq.querySelectorAll('Channels > Item'));
      channels.forEach((ch, idx) => {
        const boneEntry = boneIds[idx];
        if (!boneEntry) return;
        const bName = skeletonById.get(boneEntry.boneId);
        if (!bName) return;
        const valText = ch.querySelector('Values')?.textContent?.trim();
        if (!valText) return;
        const lines = valText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        lines.forEach((line, fIdx) => {
          const parts = line.split(/[\s,]+/).map(Number);
          if (!frameMap.has(fIdx)) frameMap.set(fIdx, createRestPoseBones(model));
          const pose = frameMap.get(fIdx)!;
          if (boneEntry.track === 0 && bName === 'SKEL_ROOT' && parts.length >= 3) {
            pose[bName] = { ...(pose[bName] ?? { rot: [0, 0, 0, 1] }), pos: [parts[0], parts[1], parts[2]] };
          } else if (boneEntry.track === 1 && parts.length >= 4) {
            pose[bName] = { ...(pose[bName] ?? {}), rot: [parts[0], parts[1], parts[2], parts[3]] };
          }
        });
      });
    }

    const keyframes: Keyframe[] = Array.from(frameMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([frame, bones]) => ({ frame, bones }));

    if (keyframes.length === 0) {
      keyframes.push({ frame: 0, bones: createRestPoseBones(model) });
    }

    clips.push({
      name: i === 0 ? dictName : `${dictName}_${i + 1}`,
      dictName,
      fps,
      duration,
      totalFrames: framesAttr,
      looped: true,
      keyframes,
    });
  }

  return { clips, warnings: [] };
}
