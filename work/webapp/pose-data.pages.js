import { loadPacked } from './web-assets.js';

const dec = new TextDecoder();
const urls = __POSE_URLS__;
let catP = null;
let ptsP = null;

export function loadPoseCatalog() {
  return (catP ??= loadPacked(urls.catalog)
    .then(b => JSON.parse(dec.decode(b)))
    .catch(e => {
      catP = null;
      throw e;
    }));
}

export function loadPosePoints() {
  return (ptsP ??= loadPacked(urls.points)
    .then(b => JSON.parse(dec.decode(b)))
    .catch(e => {
      ptsP = null;
      throw e;
    }));
}
