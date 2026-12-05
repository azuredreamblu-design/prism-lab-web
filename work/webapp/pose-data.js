import catalog from './gallery-catalog.json';
import galleryPoints from './gallery-points.json';
import duetPoints from './duet-points.json';

export async function loadPoseCatalog() {
  return catalog;
}

export async function loadPosePoints() {
  return { galleryPoints, duetPoints };
}
