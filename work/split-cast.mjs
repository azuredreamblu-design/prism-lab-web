import crypto from 'node:crypto';
import { gzipSync } from 'node:zlib';

const TYPE_COMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const COMP_SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

function collectTextureIndices(obj, out) {
  if (!obj || typeof obj !== 'object') return;
  if (Array.isArray(obj)) {
    for (const v of obj) collectTextureIndices(v, out);
    return;
  }
  for (const [k, v] of Object.entries(obj)) {
    if (k === 'index' && typeof v === 'number') out.add(v);
    else collectTextureIndices(v, out);
  }
}

function readU32Buffer(buf, offset, count) {
  const out = Buffer.allocUnsafe(count * 2);
  let max = 0;
  for (let i = 0; i < count; i++) {
    const val = buf.readUInt32LE(offset + i * 4);
    if (val > 65535) return null;
    if (val > max) max = val;
    out.writeUInt16LE(val, i * 2);
  }
  return out;
}

/**
 * Extract a self-contained subset GLB from `cast.glb` containing only the requested
 * mesh indices (and optionally animations), compacting u32 indices to u16 when possible.
 */
export function extractCastSubset(castBuffer, { meshIndices, includeAnimations = false }) {
  const jsonLen = castBuffer.readUInt32LE(12);
  const binOffset = 20 + jsonLen + 8;
  const src = JSON.parse(castBuffer.subarray(20, 20 + jsonLen).toString('utf8'));

  const meshSet = new Set(meshIndices);
  const keepNodes = new Set();
  const stack = [...(src.scenes[0]?.nodes || [])];
  // Keep full skeleton hierarchy (non-mesh nodes) plus requested mesh nodes.
  for (const ni of stack) {
    const n = src.nodes[ni];
    if (n.mesh === undefined || meshSet.has(n.mesh)) keepNodes.add(ni);
  }
  const visit = [...keepNodes];
  while (visit.length) {
    const ni = visit.pop();
    for (const ch of src.nodes[ni].children || []) {
      if (!keepNodes.has(ch)) {
        keepNodes.add(ch);
        visit.push(ch);
      }
    }
  }

  const usedMeshes = new Set();
  const usedSkins = new Set();
  const usedMaterials = new Set();
  const usedTextures = new Set();
  const usedImages = new Set();
  const usedSamplers = new Set();
  const usedAccessors = new Set();

  for (const ni of keepNodes) {
    const n = src.nodes[ni];
    if (n.mesh !== undefined) usedMeshes.add(n.mesh);
    if (n.skin !== undefined) usedSkins.add(n.skin);
  }
  for (const mi of usedMeshes) {
    for (const p of src.meshes[mi].primitives) {
      if (p.material !== undefined) usedMaterials.add(p.material);
      if (p.indices !== undefined) usedAccessors.add(p.indices);
      for (const acc of Object.values(p.attributes)) usedAccessors.add(acc);
    }
  }
  for (const si of usedSkins) {
    if (src.skins[si].inverseBindMatrices !== undefined) usedAccessors.add(src.skins[si].inverseBindMatrices);
  }
  if (includeAnimations && src.animations) {
    for (const an of src.animations) {
      for (const s of an.samplers) {
        usedAccessors.add(s.input);
        usedAccessors.add(s.output);
      }
    }
  }
  for (const mati of usedMaterials) collectTextureIndices(src.materials[mati], usedTextures);
  for (const ti of usedTextures) {
    const t = src.textures[ti];
    if (t.source !== undefined) usedImages.add(t.source);
    if (t.sampler !== undefined) usedSamplers.add(t.sampler);
  }

  const nodeMap = new Map();
  const nodes = [];
  for (const ni of [...keepNodes].sort((a, b) => a - b)) {
    nodeMap.set(ni, nodes.length);
    nodes.push(structuredClone(src.nodes[ni]));
  }

  const skinMap = new Map();
  const skins = [];
  for (const si of [...usedSkins].sort((a, b) => a - b)) {
    skinMap.set(si, skins.length);
    skins.push(structuredClone(src.skins[si]));
  }

  const matMap = new Map();
  const materials = [];
  for (const mati of [...usedMaterials].sort((a, b) => a - b)) {
    matMap.set(mati, materials.length);
    materials.push(structuredClone(src.materials[mati]));
  }

  const samplerMap = new Map();
  const samplers = [];
  for (const si of [...usedSamplers].sort((a, b) => a - b)) {
    samplerMap.set(si, samplers.length);
    samplers.push(structuredClone(src.samplers[si]));
  }

  // Deduplicate identical images by SHA-1 hash.
  const imgHashToNew = new Map();
  const imgMap = new Map();
  const images = [];
  const imgData = [];
  for (const ii of [...usedImages].sort((a, b) => a - b)) {
    const im = src.images[ii];
    const bv = src.bufferViews[im.bufferView];
    const slice = castBuffer.subarray(binOffset + (bv.byteOffset || 0), binOffset + (bv.byteOffset || 0) + bv.byteLength);
    const h = crypto.createHash('sha1').update(slice).digest('hex');
    if (imgHashToNew.has(h)) {
      imgMap.set(ii, imgHashToNew.get(h));
    } else {
      const idx = images.length;
      imgHashToNew.set(h, idx);
      imgMap.set(ii, idx);
      images.push(structuredClone(im));
      imgData.push(slice);
    }
  }

  const texMap = new Map();
  const textures = [];
  for (const ti of [...usedTextures].sort((a, b) => a - b)) {
    texMap.set(ti, textures.length);
    const t = structuredClone(src.textures[ti]);
    if (t.source !== undefined) t.source = imgMap.get(t.source);
    if (t.sampler !== undefined) t.sampler = samplerMap.get(t.sampler);
    textures.push(t);
  }

  const remapTextures = obj => {
    if (!obj || typeof obj !== 'object') return;
    if (Array.isArray(obj)) {
      for (const v of obj) remapTextures(v);
      return;
    }
    for (const [k, v] of Object.entries(obj)) {
      if (k === 'index' && typeof v === 'number') obj[k] = texMap.get(v);
      else remapTextures(v);
    }
  };
  for (const m of materials) remapTextures(m);

  // Copy accessors and their sliced buffer data, compacting u32 indices to u16 when possible.
  const indexAccSet = new Set();
  for (const mi of usedMeshes) {
    for (const p of src.meshes[mi].primitives) {
      if (p.indices !== undefined) indexAccSet.add(p.indices);
    }
  }

  const binParts = [];
  const bufferViews = [];
  const bvStrides = [];
  let binByteLen = 0;

  const pushBV = (bytes, target, stride) => {
    const pad = (4 - (binByteLen % 4)) % 4;
    if (pad) {
      binParts.push(Buffer.alloc(pad));
      binByteLen += pad;
    }
    const bv = { buffer: 0, byteOffset: binByteLen, byteLength: bytes.length };
    if (target !== undefined) bv.target = target;
    bufferViews.push(bv);
    bvStrides.push(stride);
    binParts.push(bytes);
    binByteLen += bytes.length;
    return bufferViews.length - 1;
  };

  for (let i = 0; i < images.length; i++) {
    images[i].bufferView = pushBV(imgData[i], undefined, 0);
  }

  // Group identical source (bufferView + byteOffset + count + componentType) so shared buffers stay shared.
  const accSourceCache = new Map();
  const accMap = new Map();
  const accessors = [];

  for (const ai of [...usedAccessors].sort((a, b) => a - b)) {
    const acc = structuredClone(src.accessors[ai]);
    const srcBv = src.bufferViews[acc.bufferView];
    const elemSize = TYPE_COMP[acc.type] * COMP_SIZE[acc.componentType];
    const byteLength = acc.count * elemSize;
    const srcStart = (srcBv.byteOffset || 0) + (acc.byteOffset || 0);
    const cacheKey = `${acc.bufferView}:${acc.byteOffset || 0}:${acc.count}:${acc.componentType}:${indexAccSet.has(ai)}`;

    let newBvIdx;
    if (accSourceCache.has(cacheKey)) {
      const cached = accSourceCache.get(cacheKey);
      newBvIdx = cached.bvIdx;
      acc.componentType = cached.componentType;
    } else {
      let slice = castBuffer.subarray(binOffset + srcStart, binOffset + srcStart + byteLength);
      let stride = elemSize;
      if (indexAccSet.has(ai) && acc.componentType === 5125) {
        const u16 = readU32Buffer(castBuffer, binOffset + srcStart, acc.count);
        if (u16) {
          slice = u16;
          acc.componentType = 5123;
          stride = 2;
        }
      }
      newBvIdx = pushBV(slice, srcBv.target, stride);
      accSourceCache.set(cacheKey, { bvIdx: newBvIdx, componentType: acc.componentType });
    }
    acc.bufferView = newBvIdx;
    delete acc.byteOffset;
    accMap.set(ai, accessors.length);
    accessors.push(acc);
  }

  const meshMap = new Map();
  const meshes = [];
  for (const mi of [...usedMeshes].sort((a, b) => a - b)) {
    meshMap.set(mi, meshes.length);
    const m = structuredClone(src.meshes[mi]);
    for (const p of m.primitives) {
      if (p.material !== undefined) p.material = matMap.get(p.material);
      if (p.indices !== undefined) p.indices = accMap.get(p.indices);
      for (const [k, v] of Object.entries(p.attributes)) p.attributes[k] = accMap.get(v);
    }
    meshes.push(m);
  }

  for (const n of nodes) {
    if (n.children) n.children = n.children.filter(c => keepNodes.has(c)).map(c => nodeMap.get(c));
    if (n.mesh !== undefined) n.mesh = meshMap.get(n.mesh);
    if (n.skin !== undefined) n.skin = skinMap.get(n.skin);
  }
  for (const s of skins) {
    s.joints = s.joints.map(j => nodeMap.get(j));
    if (s.skeleton !== undefined) s.skeleton = nodeMap.get(s.skeleton);
    if (s.inverseBindMatrices !== undefined) s.inverseBindMatrices = accMap.get(s.inverseBindMatrices);
  }

  const animations = [];
  if (includeAnimations && src.animations) {
    for (const an of src.animations) {
      const copy = structuredClone(an);
      for (const s of copy.samplers) {
        s.input = accMap.get(s.input);
        s.output = accMap.get(s.output);
      }
      for (const c of copy.channels) {
        if (c.target.node !== undefined) c.target.node = nodeMap.get(c.target.node);
      }
      animations.push(copy);
    }
  }

  const totalPad = (4 - (binByteLen % 4)) % 4;
  if (totalPad) {
    binParts.push(Buffer.alloc(totalPad));
    binByteLen += totalPad;
  }

  const outJson = {
    asset: src.asset,
    scene: 0,
    scenes: [{ name: src.scenes[0].name, nodes: src.scenes[0].nodes.filter(n => keepNodes.has(n)).map(n => nodeMap.get(n)) }],
    nodes,
    meshes,
    materials,
    ...(textures.length ? { textures } : {}),
    ...(images.length ? { images } : {}),
    ...(samplers.length ? { samplers } : {}),
    skins,
    accessors,
    bufferViews,
    buffers: [{ byteLength: binByteLen }],
    ...(animations.length ? { animations } : {})
  };

  let jsonBytes = Buffer.from(JSON.stringify(outJson), 'utf8');
  const jsonPad = (4 - (jsonBytes.length % 4)) % 4;
  if (jsonPad) jsonBytes = Buffer.concat([jsonBytes, Buffer.alloc(jsonPad, 0x20)]);
  const binBytes = Buffer.concat(binParts);

  return { jsonBytes, binBytes, json: outJson, bvStrides };
}

/**
 * Encode a subset GLB with lossless stride-aware byte-delta + transpose on geometry/animation
 * bufferViews, then gzip level 9. Images stay untouched.
 */
export function packLosslessGlb({ jsonBytes, binBytes, json, bvStrides }) {
  const transformed = Buffer.allocUnsafe(binBytes.length);
  binBytes.copy(transformed);

  for (let i = 0; i < json.bufferViews.length; i++) {
    const stride = bvStrides[i];
    if (!stride || stride <= 1) continue;
    const bv = json.bufferViews[i];
    const start = bv.byteOffset || 0;
    const len = bv.byteLength;
    const n = Math.floor(len / stride);
    if (!n) continue;
    for (let s = 0; s < stride; s++) {
      let prev = 0;
      for (let k = 0; k < n; k++) {
        const b = binBytes[start + k * stride + s];
        transformed[start + s * n + k] = (b - prev) & 0xff;
        prev = b;
      }
    }
  }

  const bvCount = json.bufferViews.length;
  // Use 12 bytes per bv entry so full uint32 offset, length, stride fit cleanly without overflow.
  const meta = Buffer.allocUnsafe(12 + bvCount * 12);
  meta.write('PGLB', 0, 'ascii');
  meta.writeUInt32LE(jsonBytes.length, 4);
  meta.writeUInt32LE(bvCount, 8);
  for (let i = 0; i < bvCount; i++) {
    const bv = json.bufferViews[i];
    meta.writeUInt32LE(bv.byteOffset || 0, 12 + i * 12);
    meta.writeUInt32LE(bv.byteLength, 12 + i * 12 + 4);
    meta.writeUInt32LE(bvStrides[i] || 0, 12 + i * 12 + 8);
  }

  return gzipSync(Buffer.concat([meta, jsonBytes, transformed]), { level: 9 });
}
