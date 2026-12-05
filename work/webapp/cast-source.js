import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
let cachedBytes = null;

async function getBytes() {
  if (cachedBytes) return cachedBytes;
  const embedded = document.getElementById('model-data')?.textContent.trim();
  if (embedded) {
    cachedBytes = Uint8Array.from(atob(embedded), x => x.charCodeAt(0)).buffer;
  } else {
    const res = await fetch('./character.glb');
    if (!res.ok) throw Error('HTTP ' + res.status);
    cachedBytes = await res.arrayBuffer();
  }
  return cachedBytes;
}

export const hasAllLooksInBase = true;

export async function loadBaseModel() {
  return loader.parseAsync(await getBytes(), '');
}

export async function loadLookModel() {
  throw Error('Already included in base model');
}
