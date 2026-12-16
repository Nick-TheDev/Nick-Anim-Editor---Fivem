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
  if (count <= 0 || count > 32) return 0;
  let val = 0;
  for (let i = 0; i < count; i++) {
    const b = bitOffset + i;
    const byteIdx = byteStart + (b >> 3);
    if (byteIdx >= bytes.length) break;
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
  const clipMetaByAnimOff = new Map<number, { duration: number; name: string; primary?: boolean }>();

  for (const entry of collectMapEntries(clipBucketsPtr, clipBucketCount)) {
    const clipPtr = entry.dataPtr;
    if (clipPtr + 0x64 > dec.length) continue;
    const clipType = dec[clipPtr + 0x10];
    const namePtr = readPtr(view, clipPtr + 0x18);
    let cName = '';
    if (namePtr !== null && namePtr < dec.length) {
      cName = readCString(dec, namePtr)
        .replace(/^pack:\//i, '')
        .replace(/_clip$/i, '')
        .replace(/\.clip$/i, '');
    }

    if (clipType === 2) {
      const itemsPtr = readPtr(view, clipPtr + 0x50);
      const itemCount = view.getUint16(clipPtr + 0x58, true);
      const duration = view.getFloat32(clipPtr + 0x60, true);
      if (itemsPtr !== null) {
        for (let i = 0; i < Math.min(itemCount, 64); i++) {
          const itemOff = itemsPtr + i * 24;
          if (itemOff + 24 > dec.length) break;
          const animPtr = readPtr(view, itemOff + 0x10);
          if (animPtr !== null) {
            const label = i === 0 ? cName : `${cName}_${i + 1}`;
            if (label && !clipNameByAnimOff.has(animPtr)) clipNameByAnimOff.set(animPtr, label);
            if (!clipMetaByAnimOff.has(animPtr)) clipMetaByAnimOff.set(animPtr, { duration, name: label, primary: i === 0 });
          }
        }
      }
    } else {
      const animPtr = readPtr(view, clipPtr + 0x50);
      const duration = view.getFloat32(clipPtr + 0x5c, true);
      if (animPtr !== null) {
        if (cName) clipNameByAnimOff.set(animPtr, cName);
        clipMetaByAnimOff.set(animPtr, { duration, name: cName, primary: true });
      }
    }
  }

  const animBucketsPtr = readPtr(view, animMapOff + 0x18);
  const animBucketCount = view.getUint16(animMapOff + 0x20, true);
  const animOffsets = collectMapEntries(animBucketsPtr, animBucketCount).map((e) => e.dataPtr);

  if (animOffsets.length === 0) {
    throw new Error('Nessuna animazione trovata nel file .ycd.');
  }

  const clips: AnimationClip[] = [];
  const clipScores = new WeakMap<AnimationClip, number>();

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

    if (seqListPtr === null || boneIdsPtr === null || seqCount === 0 || boneIdsCount === 0 || boneIdsCount > 1024) {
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

      if (seqFrames > 20000 || idxTableOff + 0x12 > dec.length) {
        warnings.push(`Sequenza ${sIdx} fuori dai limiti.`);
        continue;
      }

      const hdr = Array.from({ length: 9 }, (_, i) => view.getUint16(idxTableOff + i * 2, true));
      const totalCh = boneIdsCount * 4;

      const pad4 = (n: number) => Math.ceil(n / 4) * 4;
      let cursor = idxTableOff + 0x12;

      const readIdxList = (count: number): number[] => {
        const list: number[] = [];
        const padded = pad4(count);
        if (cursor + padded * 2 > dec.length) return list;
        for (let i = 0; i < count; i++) list.push(view.getUint16(cursor + i * 2, true));
        cursor += padded * 2;
        return list;
      };

      const vec3AIdx = readIdxList(hdr[0]);
      const vec3BIdx = readIdxList(hdr[1]);
      const staticIdx = readIdxList(hdr[2]);
      const rawIdx = readIdxList(hdr[3]);
      const quantIdx = readIdxList(hdr[4]);
      const indirIdx = readIdxList(hdr[5]);
      const linearIdx = readIdxList(hdr[6]);
      const reconIdx = readIdxList(hdr[7]);

      let defCursor = seqOff + 0x20;
      const vec3AVals: Array<[number, number, number]> = [];
      for (let i = 0; i < vec3AIdx.length && defCursor + 12 <= frameDataStart; i++) {
        vec3AVals.push([
          view.getFloat32(defCursor, true),
          view.getFloat32(defCursor + 4, true),
          view.getFloat32(defCursor + 8, true),
        ]);
        defCursor += 12;
      }

      const vec3BVals: Array<[number, number, number]> = [];
      for (let i = 0; i < vec3BIdx.length && defCursor + 12 <= frameDataStart; i++) {
        vec3BVals.push([
          view.getFloat32(defCursor, true),
          view.getFloat32(defCursor + 4, true),
          view.getFloat32(defCursor + 8, true),
        ]);
        defCursor += 12;
      }

      const staticVals: number[] = [];
      for (let i = 0; i < staticIdx.length && defCursor + 4 <= frameDataStart; i++) {
        staticVals.push(view.getFloat32(defCursor, true));
        defCursor += 4;
      }

      const rawVals: number[] = [];
      for (let i = 0; i < rawIdx.length && defCursor + seqFrames * 4 <= frameDataStart; i++) {
        rawVals.push(view.getFloat32(defCursor, true));
        defCursor += seqFrames * 4;
      }

      const quantDefs: Array<{ bits: number; quantum: number; offset: number }> = [];
      for (let i = 0; i < quantIdx.length && defCursor + 12 <= frameDataStart; i++) {
        const bits = view.getUint32(defCursor, true);
        quantDefs.push({
          bits: bits <= 32 ? bits : 0,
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
      for (let i = 0; i < indirIdx.length && defCursor + 20 <= frameDataStart; i++) {
        const f0 = view.getUint32(defCursor, true);
        const f1 = view.getUint32(defCursor + 4, true);
        const words = view.getUint32(defCursor + 8, true);
        const quantum = view.getFloat32(defCursor + 12, true);
        const offset = view.getFloat32(defCursor + 16, true);
        const byteLen = words * 4;
        if (defCursor + 20 + byteLen > frameDataStart) break;
        const palBytes = dec.subarray(defCursor + 20, defCursor + 20 + byteLen);
        indirDefs.push({ f0, f1, words, quantum, offset, palBytes });
        defCursor += 20 + byteLen;
      }

      const linearVals: number[] = [];
      for (let i = 0; i < linearIdx.length && defCursor + 16 <= frameDataStart; i++) {
        const words = view.getUint32(defCursor, true);
        const b0 = dec[defCursor + 4];
        const q = view.getFloat32(defCursor + 8, true);
        const off = view.getFloat32(defCursor + 12, true);
        const blockBytes = words * 4;
        if (words < 4 || defCursor + blockBytes > frameDataStart) break;
        const initRaw = b0 <= 8 && defCursor + 17 < defCursor + blockBytes ? dec[defCursor + 17] : 1 << Math.max(0, Math.min(16, b0 - 1));
        linearVals.push(off + initRaw * q);
        defCursor += blockBytes;
      }

      const chVal = new Float64Array(totalCh);
      const reconBones = new Set<number>();
      for (const r of reconIdx) reconBones.add(r >> 2);

      for (let f = 0; f < seqFrames; f++) {
        chVal.fill(0);
        for (let i = 0; i < vec3AVals.length; i++) {
          const baseCh = vec3AIdx[i];
          if (baseCh + 2 < totalCh) {
            chVal[baseCh] = vec3AVals[i][0];
            chVal[baseCh + 1] = vec3AVals[i][1];
            chVal[baseCh + 2] = vec3AVals[i][2];
          }
        }
        for (let i = 0; i < vec3BVals.length; i++) {
          const baseCh = vec3BIdx[i];
          if (baseCh + 2 < totalCh) {
            chVal[baseCh] = vec3BVals[i][0];
            chVal[baseCh + 1] = vec3BVals[i][1];
            chVal[baseCh + 2] = vec3BVals[i][2];
          }
        }
        for (let i = 0; i < staticVals.length; i++) {
          if (staticIdx[i] < totalCh) chVal[staticIdx[i]] = staticVals[i];
        }
        for (let i = 0; i < rawVals.length; i++) {
          if (rawIdx[i] < totalCh) chVal[rawIdx[i]] = rawVals[i];
        }
        for (let i = 0; i < linearVals.length; i++) {
          if (linearIdx[i] < totalCh) chVal[linearIdx[i]] = linearVals[i];
        }

        const fStart = frameDataStart + f * frameStride;
        let bitPos = 0;

        for (let i = 0; i < quantDefs.length; i++) {
          const q = quantDefs[i];
          const iv = readBitsLSB(dec, fStart, bitPos, q.bits);
          bitPos += q.bits;
          if (quantIdx[i] < totalCh) chVal[quantIdx[i]] = q.offset + iv * q.quantum;
        }

        for (let i = 0; i < indirDefs.length; i++) {
          const iq = indirDefs[i];
          const palIdx = readBitsLSB(dec, fStart, bitPos, iq.f0);
          bitPos += iq.f0;
          const iv = readBitsLSB(iq.palBytes, 0, palIdx * iq.f1, iq.f1);
          if (indirIdx[i] < totalCh) chVal[indirIdx[i]] = iq.offset + iv * iq.quantum;
        }

        for (const r of reconIdx) {
          const base = (r >> 2) * 4;
          const comp = r & 3;
          if (base + 3 >= totalCh) continue;
          const a0 = chVal[base];
          const a1 = chVal[base + 1];
          const a2 = chVal[base + 2];
          const m = Math.sqrt(Math.max(0, 1 - (a0 * a0 + a1 * a1 + a2 * a2)));
          const vals = [a0, a1, a2];
          vals.splice(comp, 0, m);
          chVal[base] = vals[0];
          chVal[base + 1] = vals[1];
          chVal[base + 2] = vals[2];
          chVal[base + 3] = vals[3];
        }

        const pose = createRestPoseBones(model);
        const rootPos: [number, number, number] = [0, 0, 0];
        let hasRootPos = false;
        let hasRootRot = false;

        for (let b = 0; b < boneIdsCount; b++) {
          const { boneId, track } = boneIds[b];
          const boneDef = getBoneById(model, boneId);
          if (!boneDef) continue;

          if (track === 0 && boneId === 0) {
            if (!hasRootPos) {
              rootPos[0] = chVal[b * 4];
              rootPos[1] = chVal[b * 4 + 1];
              rootPos[2] = chVal[b * 4 + 2];
              hasRootPos = true;
            }
          } else if (track === 1) {
            if (boneId === 0 && hasRootRot) continue;
            const x = chVal[b * 4];
            const y = chVal[b * 4 + 1];
            const z = chVal[b * 4 + 2];
            let w = chVal[b * 4 + 3];
            if (!reconBones.has(b) && w === 0) {
              const sq = x * x + y * y + z * z;
              if (sq <= 1.0001) w = Math.sqrt(Math.max(0, 1 - sq));
            }
            const norm = Math.hypot(x, y, z, w);
            if (norm > 0.001) {
              pose[boneDef.name] = {
                ...(pose[boneDef.name] ?? {}),
                rot: [x / norm, y / norm, z / norm, w / norm],
              };
              if (boneId === 0) hasRootRot = true;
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

    const clipObj: AnimationClip = {
      name: clipName,
      dictName,
      fps: estimatedFps,
      duration: Number(safeDuration.toFixed(2)),
      totalFrames: Math.max(1, totalFrames),
      looped,
      keyframes,
    };
    clipScores.set(clipObj, (meta?.primary ? 100000 : 0) + boneIdsCount * 100 + totalFrames);
    clips.push(clipObj);
  }

  clips.sort((a, b) => (clipScores.get(b) ?? 0) - (clipScores.get(a) ?? 0));
  return { clips, warnings };
}

function evalXmlFloatChannel(ch: Element, numFrames: number): number[] | null {
  const typeAttr = ch.querySelector('Type')?.getAttribute('value')?.trim() ?? '';
  if (typeAttr === 'StaticFloat') {
    const val = Number(ch.querySelector('Value')?.getAttribute('value') ?? 0);
    return new Array(numFrames).fill(Number.isFinite(val) ? val : 0);
  }
  const valuesText = ch.querySelector('Values')?.textContent?.trim();
  if (!valuesText) return null;
  const nums = valuesText.split(/\s+/).map(Number).filter((n) => Number.isFinite(n));
  if (nums.length === 0) return null;
  if (typeAttr === 'IndirectQuantizeFloat') {
    const frameText = ch.querySelector('Frames')?.textContent?.trim();
    if (frameText) {
      const idxs = frameText.split(/\s+/).map(Number);
      const out = new Array(numFrames);
      for (let f = 0; f < numFrames; f++) {
        const idx = idxs[f % idxs.length] ?? 0;
        out[f] = nums[idx] ?? nums[0];
      }
      return out;
    }
  }
  const out = new Array(numFrames);
  for (let f = 0; f < numFrames; f++) {
    out[f] = nums[f < nums.length ? f : nums.length - 1];
  }
  return out;
}

function parseYcdXml(
  xmlText: string,
  fileName: string,
  model: PedModelType
): ParsedYcdResult {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const parseErr = doc.querySelector('parsererror');
  if (parseErr) {
    throw new Error('File .ycd.xml non valido o malformato.');
  }

  const dictName = fileName.replace(/\.(ycd\.xml|ycd|xml)$/i, '') || 'xml_dict';
  const animNodes = Array.from(doc.querySelectorAll('Animations > Item'));
  if (animNodes.length === 0) {
    throw new Error('Nessun nodo <Animations><Item> trovato nel file .ycd.xml.');
  }

  const clipNodes = Array.from(doc.querySelectorAll('Clips > Item'));
  const clipByAnimHash = new Map<string, { name: string; duration?: number }>();
  for (const cn of clipNodes) {
    const rawName = (cn.querySelector('Name')?.textContent ?? '').trim();
    const shortName =
      rawName.replace(/^pack:\//i, '').replace(/\.clip$/i, '').trim() ||
      (cn.querySelector('Hash')?.textContent ?? '').trim();
    const aHash = (cn.querySelector('AnimationHash')?.textContent ?? '').trim().toLowerCase();
    const startT = Number(cn.querySelector('StartTime')?.getAttribute('value') ?? 0);
    const endT = Number(cn.querySelector('EndTime')?.getAttribute('value') ?? NaN);
    if (aHash && shortName) {
      clipByAnimHash.set(aHash, {
        name: shortName,
        duration: Number.isFinite(endT) ? Math.max(0.033, endT - startT) : undefined,
      });
    }
  }

  const clips: AnimationClip[] = [];
  const skeletonById = new Map<number, string>();
  for (const b of SKELETONS[model]) skeletonById.set(b.boneId, b.name);

  for (let i = 0; i < animNodes.length; i++) {
    const anim = animNodes[i];
    const animHash = (anim.querySelector('Hash')?.textContent ?? '').trim().toLowerCase();
    const clipMeta = animHash ? clipByAnimHash.get(animHash) : undefined;
    const totalFrames = Math.max(
      2,
      Number(
        anim.querySelector('FrameCount')?.getAttribute('value') ??
          anim.querySelector('Frames')?.getAttribute('value') ??
          60
      )
    );
    const duration = Math.max(
      0.033,
      Number(anim.querySelector('Duration')?.getAttribute('value') ?? clipMeta?.duration ?? 2.0)
    );
    const fps = Math.max(15, Math.min(120, Math.round((totalFrames - 1) / Math.max(0.033, duration))));

    const boneIds = Array.from(anim.querySelectorAll('BoneIds > Item')).map((el) => ({
      boneId: Number(el.querySelector('BoneId')?.getAttribute('value') ?? 0),
      track: Number(el.querySelector('Track')?.getAttribute('value') ?? 1),
    }));

    const framePoses: Record<string, BoneTransform>[] = Array.from({ length: totalFrames }, () =>
      createRestPoseBones(model)
    );

    const seqFrameLimit = Number(anim.querySelector('SequenceFrameLimit')?.getAttribute('value') ?? totalFrames + 1);
    const seqItems = Array.from(anim.querySelectorAll('Sequences > Item'));
    let frameOffsetBase = 0;
    for (let seqIdx = 0; seqIdx < seqItems.length; seqIdx++) {
      const seq = seqItems[seqIdx];
      const seqFrames = Math.max(
        1,
        Number(
          seq.querySelector('FrameCount')?.getAttribute('value') ??
            seq.querySelector('NumFrames')?.getAttribute('value') ??
            totalFrames
        )
      );
      const seqDataItems = Array.from(seq.querySelectorAll('SequenceData > Item'));

      if (seqDataItems.length > 0) {
        seqDataItems.forEach((seqData, boneIdx) => {
          const boneEntry = boneIds[boneIdx];
          if (!boneEntry) return;
          const bName = boneEntry.boneId === 0 ? 'SKEL_ROOT' : skeletonById.get(boneEntry.boneId);
          if (!bName || (boneEntry.track !== 0 && boneEntry.track !== 1)) return;

          const channels = Array.from(seqData.querySelectorAll('Channels > Item'));
          if (channels.length === 0) return;

          const firstType = channels[0].querySelector('Type')?.getAttribute('value')?.trim() ?? '';
          if (channels.length === 1 && firstType === 'StaticVector3') {
            const vEl = channels[0].querySelector('Value');
            const x = Number(vEl?.getAttribute('x') ?? 0);
            const y = Number(vEl?.getAttribute('y') ?? 0);
            const z = Number(vEl?.getAttribute('z') ?? 0);
            for (let f = 0; f < seqFrames && frameOffsetBase + f < totalFrames; f++) {
              const pose = framePoses[frameOffsetBase + f];
              pose[bName] = { ...(pose[bName] ?? { rot: [0, 0, 0, 1] }), pos: [x, y, z] };
            }
            return;
          }
          if (channels.length === 1 && firstType === 'StaticQuaternion') {
            const vEl = channels[0].querySelector('Value');
            const x = Number(vEl?.getAttribute('x') ?? 0);
            const y = Number(vEl?.getAttribute('y') ?? 0);
            const z = Number(vEl?.getAttribute('z') ?? 0);
            const w = Number(vEl?.getAttribute('w') ?? 1);
            for (let f = 0; f < seqFrames && frameOffsetBase + f < totalFrames; f++) {
              const pose = framePoses[frameOffsetBase + f];
              pose[bName] = { ...(pose[bName] ?? {}), rot: [x, y, z, w] };
            }
            return;
          }

          const series = channels.map((ch) => evalXmlFloatChannel(ch, seqFrames));
          for (let f = 0; f < seqFrames && frameOffsetBase + f < totalFrames; f++) {
            const pose = framePoses[frameOffsetBase + f];
            if (boneEntry.track === 0 && bName === 'SKEL_ROOT') {
              pose[bName] = {
                ...(pose[bName] ?? { rot: [0, 0, 0, 1] }),
                pos: [series[0]?.[f] ?? 0, series[1]?.[f] ?? 0, series[2]?.[f] ?? 0],
              };
            } else if (boneEntry.track === 1) {
              const x = series[0]?.[f] ?? 0;
              const y = series[1]?.[f] ?? 0;
              const z = series[2]?.[f] ?? 0;
              const hasCachedW = channels.some((c) =>
                (c.querySelector('Type')?.getAttribute('value') ?? '').startsWith('CachedQuaternion')
              );
              const w = hasCachedW
                ? Math.sqrt(Math.max(0, 1 - (x * x + y * y + z * z)))
                : (series[3]?.[f] ?? 1);
              const len = Math.hypot(x, y, z, w) || 1;
              pose[bName] = { ...(pose[bName] ?? {}), rot: [x / len, y / len, z / len, w / len] };
            }
          }
        });
      } else {
        const legacyChannels = Array.from(seq.querySelectorAll('Channels > Item'));
        legacyChannels.forEach((ch, idx) => {
          const boneEntry = boneIds[idx];
          if (!boneEntry) return;
          const bName = boneEntry.boneId === 0 ? 'SKEL_ROOT' : skeletonById.get(boneEntry.boneId);
          if (!bName) return;
          const valText = ch.querySelector('Values')?.textContent?.trim();
          if (!valText) return;
          const lines = valText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
          lines.forEach((line, fIdx) => {
            const gIdx = frameOffsetBase + fIdx;
            if (gIdx >= totalFrames) return;
            const parts = line.split(/[\s,]+/).map(Number);
            const pose = framePoses[gIdx];
            if (boneEntry.track === 0 && bName === 'SKEL_ROOT' && parts.length >= 3) {
              pose[bName] = { ...(pose[bName] ?? { rot: [0, 0, 0, 1] }), pos: [parts[0], parts[1], parts[2]] };
            } else if (boneEntry.track === 1 && parts.length >= 4) {
              pose[bName] = { ...(pose[bName] ?? {}), rot: [parts[0], parts[1], parts[2], parts[3]] };
            }
          });
        });
      }

      const stepFrames =
        seqIdx < seqItems.length - 1 && seqFrameLimit > 0 && seqFrames > seqFrameLimit
          ? seqFrameLimit
          : seqFrames;
      frameOffsetBase += stepFrames;
    }

    const keyframes: Keyframe[] = framePoses.map((bones, frame) => ({ frame, bones }));
    clips.push({
      name: clipMeta?.name || (i === 0 ? dictName : `${dictName}_${i + 1}`),
      dictName,
      fps,
      duration,
      totalFrames,
      looped: true,
      keyframes,
    });
  }

  return { clips, warnings: [] };
}
