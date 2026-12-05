import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadPacked } from './web-assets.js';

const loader = new GLTFLoader();
const assetUrls = __CAST_URLS__;
const byteCache = new Map();

function getPackedBytes(key, prefetched = null) {
  if (byteCache.has(key)) return byteCache.get(key);
  const p = loadPacked(assetUrls[key], prefetched).catch(e => {
    byteCache.delete(key);
    throw e;
  });
  byteCache.set(key, p);
  return p;
}

export const hasAllLooksInBase = false;

export async function loadBaseModel() {
  const pre = window.__deepFetch || null;
  window.__deepFetch = null;
  const bytes = await getPackedBytes('deep', pre);
  return loader.parseAsync(bytes, '');
}

export async function loadLookModel(look) {
  const bytes = await getPackedBytes(look);
  return loader.parseAsync(bytes, '');
}
