/* Each open project owns its decoded images and temporary object URLs. */
(function (Q) {
  'use strict';

  function create() {
    const { dataUrlToBlob } = Q.recordChecks;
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
  Q.fabricAssets = { create };
})((globalThis.Q = globalThis.Q || {}));
