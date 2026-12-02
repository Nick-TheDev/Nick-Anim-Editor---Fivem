import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { inflateSync } from 'fflate';

export interface LoadedReferenceMesh {
  object: THREE.Object3D;
  format: 'ydr' | 'glb' | 'obj';
  trianglesCount: number;
  note?: string;
}

export async function loadReferenceMeshFile(file: File): Promise<LoadedReferenceMesh> {
  const lower = file.name.toLowerCase();
  const buffer = await file.arrayBuffer();

  if (lower.endsWith('.glb') || lower.endsWith('.gltf')) {
    const loader = new GLTFLoader();
    const gltf = await loader.parseAsync(buffer, '');
    const obj = gltf.scene || new THREE.Group();
    const tris = countTriangles(obj);
    normalizeMeshMaterial(obj);
    return { object: obj, format: 'glb', trianglesCount: tris };
  }

  if (lower.endsWith('.obj')) {
    const loader = new OBJLoader();
    const text = new TextDecoder().decode(buffer);
    const obj = loader.parse(text);
    const tris = countTriangles(obj);
    normalizeMeshMaterial(obj);
    return { object: obj, format: 'obj', trianglesCount: tris };
  }

  if (lower.endsWith('.ydr.xml') || lower.endsWith('.xml')) {
    const text = new TextDecoder().decode(buffer);
    return parseYdrXml(text);
  }

  if (lower.endsWith('.ydr')) {
    return parseRsc7Ydr(new Uint8Array(buffer), file.name);
  }

  throw new Error('Formato non supportato. Usa .ydr, .ydr.xml, .glb, .gltf o .obj.');
}

function normalizeMeshMaterial(obj: THREE.Object3D) {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const m = child as THREE.Mesh;
      m.castShadow = true;
      m.receiveShadow = true;
      if (!m.material) {
        m.material = new THREE.MeshStandardMaterial({ color: 0xf59f00, roughness: 0.45, metalness: 0.2 });
      }
    }
  });
}

function countTriangles(obj: THREE.Object3D): number {
  let tris = 0;
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const geo = (child as THREE.Mesh).geometry;
      if (geo.index) tris += geo.index.count / 3;
      else if (geo.attributes.position) tris += geo.attributes.position.count / 3;
    }
  });
  return Math.round(tris);
}

function parseYdrXml(xmlText: string): LoadedReferenceMesh {
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xf59f00, roughness: 0.4, metalness: 0.25 });

  const geometries = Array.from(doc.querySelectorAll('Geometries > Item'));
  let totalTris = 0;

  for (const gNode of geometries) {
    const vText = gNode.querySelector('VertexBuffer Data, VertexBuffer > Data')?.textContent?.trim();
    const iText = gNode.querySelector('IndexBuffer Data, IndexBuffer > Data')?.textContent?.trim();
    if (!vText) continue;

    const positions: number[] = [];
    for (const line of vText.split(/\r?\n/)) {
      const nums = line.trim().split(/[\s,]+/).map(Number);
      if (nums.length >= 3 && nums.slice(0, 3).every((n) => !Number.isNaN(n))) {
        positions.push(nums[0], nums[2], -nums[1]);
      }
    }

    if (positions.length < 9) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));

    if (iText) {
      const indices = iText
        .trim()
        .split(/[\s,]+/)
        .map(Number)
        .filter((n) => !Number.isNaN(n));
      if (indices.length >= 3) {
        geo.setIndex(indices);
        totalTris += indices.length / 3;
      }
    } else {
      totalTris += positions.length / 9;
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  if (group.children.length === 0) {
    throw new Error('Nessuna geometria valida trovata nel file .ydr.xml.');
  }
  return { object: group, format: 'ydr', trianglesCount: Math.round(totalTris) };
}

function parseRsc7Ydr(raw: Uint8Array, name: string): LoadedReferenceMesh {
  if (raw.length < 16) {
    throw new Error('File .ydr troppo piccolo.');
  }
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const magic = view.getUint32(0, true);
  let dec: Uint8Array;

  if (magic === 0x37435352) {
    try {
      dec = inflateSync(raw.subarray(16));
    } catch {
      throw new Error('Impossibile decomprimere lo stream RSC7 del file .ydr.');
    }
  } else {
    dec = raw;
  }

  const dView = new DataView(dec.buffer, dec.byteOffset, dec.byteLength);
  const readPtr = (off: number): number | null => {
    if (off + 8 > dec.length) return null;
    const lo = dView.getUint32(off, true);
    if ((lo & 0xf0000000) === 0x50000000 || (lo & 0xf0000000) === 0x60000000) {
      return lo & 0x0fffffff;
    }
    return null;
  };

  let minV = new THREE.Vector3(-0.15, -0.15, -0.15);
  let maxV = new THREE.Vector3(0.15, 0.15, 0.15);

  if (dec.length >= 0x50) {
    const bxMin = dView.getFloat32(0x30, true);
    const byMin = dView.getFloat32(0x34, true);
    const bzMin = dView.getFloat32(0x38, true);
    const bxMax = dView.getFloat32(0x40, true);
    const byMax = dView.getFloat32(0x44, true);
    const bzMax = dView.getFloat32(0x48, true);
    if (
      [bxMin, byMin, bzMin, bxMax, byMax, bzMax].every((n) => Number.isFinite(n) && Math.abs(n) < 100) &&
      bxMax > bxMin &&
      byMax > byMin &&
      bzMax > bzMin
    ) {
      minV = new THREE.Vector3(bxMin, bzMin, -byMax);
      maxV = new THREE.Vector3(bxMax, bzMax, -byMin);
    }
  }

  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: 0xf59f00,
    roughness: 0.38,
    metalness: 0.25,
    side: THREE.DoubleSide,
  });

  let extractedTris = 0;
  try {
    const highModelsPtr = readPtr(0x60);
    if (highModelsPtr !== null && highModelsPtr + 0x20 < dec.length) {
      const modelsPtr = readPtr(highModelsPtr);
      const modelCount = dView.getUint16(highModelsPtr + 8, true);
      if (modelsPtr !== null && modelCount > 0 && modelCount < 64) {
        for (let m = 0; m < modelCount; m++) {
          const modelOff = readPtr(modelsPtr + m * 8);
          if (modelOff === null || modelOff + 0x20 >= dec.length) continue;
          const geosPtr = readPtr(modelOff + 0x08);
          const geoCount = dView.getUint16(modelOff + 0x10, true);
          if (geosPtr === null || geoCount === 0 || geoCount > 128) continue;

          for (let g = 0; g < geoCount; g++) {
            const geoOff = readPtr(geosPtr + g * 8);
            if (geoOff === null || geoOff + 0x60 >= dec.length) continue;
            const vbOff = readPtr(geoOff + 0x18);
            const ibOff = readPtr(geoOff + 0x20);
            const idxCount = dView.getUint32(geoOff + 0x28, true);
            const vertCount = dView.getUint16(geoOff + 0x2c, true);
            const stride = dView.getUint16(geoOff + 0x32, true) || 36;
            if (vbOff === null || ibOff === null || vertCount === 0 || idxCount === 0) continue;

            const vDataOff = readPtr(vbOff + 0x10) ?? vbOff;
            const iDataOff = readPtr(ibOff + 0x10) ?? ibOff;
            if (vDataOff + vertCount * stride > dec.length || iDataOff + idxCount * 2 > dec.length) continue;

            const pos = new Float32Array(vertCount * 3);
            for (let v = 0; v < vertCount; v++) {
              const vo = vDataOff + v * stride;
              const x = dView.getFloat32(vo, true);
              const y = dView.getFloat32(vo + 4, true);
              const z = dView.getFloat32(vo + 8, true);
              pos[v * 3] = x;
              pos[v * 3 + 1] = z;
              pos[v * 3 + 2] = -y;
            }
            const idx = new Uint16Array(idxCount);
            for (let k = 0; k < idxCount; k++) {
              idx[k] = dView.getUint16(iDataOff + k * 2, true);
            }

            const bufGeo = new THREE.BufferGeometry();
            bufGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
            bufGeo.setIndex(new THREE.BufferAttribute(idx, 1));
            bufGeo.computeVertexNormals();
            const mesh = new THREE.Mesh(bufGeo, mat);
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            group.add(mesh);
            extractedTris += idxCount / 3;
          }
        }
      }
    }
  } catch {
  }

  if (group.children.length > 0) {
    return { object: group, format: 'ydr', trianglesCount: Math.round(extractedTris) };
  }

  const size = new THREE.Vector3().subVectors(maxV, minV);
  const center = new THREE.Vector3().addVectors(minV, maxV).multiplyScalar(0.5);
  const boxGeo = new THREE.BoxGeometry(Math.max(0.06, size.x), Math.max(0.06, size.y), Math.max(0.06, size.z));
  const proxyMat = new THREE.MeshStandardMaterial({
    color: 0xf59f00,
    transparent: true,
    opacity: 0.72,
    roughness: 0.35,
  });
  const wireMat = new THREE.LineBasicMaterial({ color: 0xffd43b });
  const mesh = new THREE.Mesh(boxGeo, proxyMat);
  mesh.position.copy(center);
  mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(boxGeo), wireMat));
  group.add(mesh);

  return {
    object: group,
    format: 'ydr',
    trianglesCount: 12,
    note: `${name}: usato ingombro Drawable (per mesh completa usa .ydr.xml o .glb)`,
  };
}
