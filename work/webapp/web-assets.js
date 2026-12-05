import { gunzipSync } from 'three/addons/libs/fflate.module.js';

function unpackPglb(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const jsonLen = dv.getUint32(4, true);
  const bvCount = dv.getUint32(8, true);
  const metaEnd = 12 + bvCount * 12;
  const jsonStart = metaEnd;
  const binStart = metaEnd + jsonLen;
  const binLen = bytes.length - binStart;
  const totalLen = 12 + 8 + jsonLen + 8 + binLen;

  const out = new Uint8Array(totalLen);
  const outDv = new DataView(out.buffer);
  outDv.setUint32(0, 0x46546c67, true); // 'glTF'
  outDv.setUint32(4, 2, true);
  outDv.setUint32(8, totalLen, true);
  outDv.setUint32(12, jsonLen, true);
  outDv.setUint32(16, 0x4e4f534a, true); // 'JSON'
  out.set(bytes.subarray(jsonStart, binStart), 20);

  const binHeaderPos = 20 + jsonLen;
  outDv.setUint32(binHeaderPos, binLen, true);
  outDv.setUint32(binHeaderPos + 4, 0x004e4942, true); // 'BIN\0'
  const outBin = out.subarray(binHeaderPos + 8);
  outBin.set(bytes.subarray(binStart));

  for (let i = 0; i < bvCount; i++) {
    const stride = dv.getUint32(12 + i * 12 + 8, true);
    if (stride <= 1) continue;
    const offset = dv.getUint32(12 + i * 12, true);
    const len = dv.getUint32(12 + i * 12 + 4, true);
    const n = (len / stride) | 0;
    if (!n) continue;
    for (let s = 0; s < stride; s++) {
      let prev = 0;
      const srcBase = binStart + offset + s * n;
      for (let k = 0; k < n; k++) {
        prev = (prev + bytes[srcBase + k]) & 0xff;
        outBin[offset + k * stride + s] = prev;
      }
    }
  }
  return out.buffer;
}

// Decompress gzipped binary assets (and restore PGLB buffers when present).
export async function loadPacked(url, prefetchedResponse = null) {
  let r;
  try {
    r = prefetchedResponse ? await prefetchedResponse : await fetch(url);
  } catch {
    r = await fetch(url);
  }
  if (!r.ok) throw Error('HTTP ' + r.status + ' · ' + url);
  const blob = await r.blob();
  let buf;
  if (typeof DecompressionStream === 'function') {
    buf = await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  } else {
    const data = gunzipSync(new Uint8Array(await blob.arrayBuffer()));
    buf = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
  }
  const bytes = new Uint8Array(buf);
  if (bytes.length >= 12 && bytes[0] === 0x50 && bytes[1] === 0x47 && bytes[2] === 0x4c && bytes[3] === 0x42) {
    return unpackPglb(bytes);
  }
  return buf;
}
