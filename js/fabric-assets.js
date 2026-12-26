/* Each open project owns its decoded images and temporary object URLs. */

import { recordChecks } from './record-checks.js';

// Validate detached records only after the reader has checked the raster MIME
// type and base64. A valid data URL can still contain a truncated picture.
// Decode one at a time without borrowing the active quilt's cache by fabric ID.
async function checkPictures(record) {
  const { opened, repairs } = record;
  for (const [i, fabric] of opened.fabrics.entries()) {
    if (fabric.kind !== 'image') continue;
    const image = new Image();
    image.src = fabric.dataUrl;
    try {
      await image.decode();
    } catch (error) {
      if (error.name !== 'EncodingError') throw error;
      opened.fabrics[i] = recordChecks.repairFabric({
        ...fabric, kind: 'color', color: recordChecks.FALLBACK_FABRIC_COLOUR,
      });
      repairs.picturesLost++;
    }
  }
  return record;
}

function create() {
  const { dataUrlToBlob } = recordChecks;
  const fabricAssets = new Map();

  function fabricAsset(fabric) {
    if (!fabric || fabric.kind !== 'image') return null;
    let a = fabricAssets.get(fabric.id);
    if (!a) {
      let blob;
      try {
        blob = dataUrlToBlob(fabric.dataUrl);
      } catch (_) {
        return null;
      }
      const url = URL.createObjectURL(blob);
      const img = new Image();
      a = { url, img, ready: null };
      a.ready = new Promise((res) => {
        img.onload = () => res(img);
        img.onerror = () => res(null);
      });
      img.src = url;
      fabricAssets.set(fabric.id, a);
    }
    return a;
  }

  function releaseFabricAsset(id) {
    const a = fabricAssets.get(id);
    if (a) URL.revokeObjectURL(a.url);
    fabricAssets.delete(id);
  }

  function clear() {
    for (const id of fabricAssets.keys()) releaseFabricAsset(id);
  }
  return { fabricAsset, releaseFabricAsset, clear };
}
const fabricAssetsApi = { create, checkPictures };

export { fabricAssetsApi as fabricAssets };
