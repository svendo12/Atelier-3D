import { LoadingManager } from 'three';

import { embeddedBuffer, embeddedImage, readEmbeddedVrm } from './anatomy/vrm-container.mjs';

export const checkLocalVrm=readEmbeddedVrm;

export function createLocalLoadingManager() {
  const manager = new LoadingManager();
  const urls = new Set();
  let closed = false;
  manager.setURLModifier(url => {
    if (url.startsWith('blob:')) {
      if (closed) {
        URL.revokeObjectURL(url);
        throw new Error('Der lokale Import wurde beendet.');
      }
      urls.add(url);
    } else if (!embeddedBuffer.test(url) && !embeddedImage.test(url)) {
      throw new Error('Externe Modellressourcen können beim lokalen Import nicht geladen werden.');
    }
    return url;
  });
  return {
    manager,
    release() {
      closed = true;
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
    }
  };
}
