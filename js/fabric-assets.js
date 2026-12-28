/* Each open project owns its decoded images and temporary object URLs. */

import { recordChecks } from './record-checks.js';
import { projectFiles } from './project-files.js';

// Both the reader and the editor display the same blob, even where the
// browser blocks inline data URLs. A decode failure says nothing conclusive
// about the original bytes (for example, a policy may block blobs too).
function picture(fabric) {
  let url;
  try {
    url = URL.createObjectURL(recordChecks.dataUrlToBlob(fabric.dataUrl));
    const img = new Image();
    img.src = url;
    return { url, img, ready: img.decode().then(() => img, () => null) };
  } catch {
    if (url) URL.revokeObjectURL(url);
    return null;
  }
}

// Probe detached files one picture at a time. Only install their display
// status if Open completes. Neither the fabric records nor repairs change.
async function checkPictures(record) {
  const unavailable = [];
  for (const fabric of record.opened.fabrics) {
    if (fabric.kind !== 'image') continue;
    const asset = picture(fabric);
    if (!await asset?.ready) unavailable.push(fabric.id);
    if (asset) URL.revokeObjectURL(asset.url);
  }
  return { ...record, opened: { ...record.opened, unavailable } };
}

function create(redraw) {
  // A null entry keeps redraws from retrying a failed photo indefinitely.
  const assets = new Map();
  const unavailable = (id) => assets.get(id) === null;

  function fabricAsset(fabric) {
    if (!fabric || fabric.kind !== 'image') return null;
    const { id } = fabric;
    if (assets.has(id)) return assets.get(id);
    const asset = picture(fabric);
    assets.set(id, asset);
    asset?.ready.then((img) => {
      if (img || assets.get(id) !== asset) return;
      URL.revokeObjectURL(asset.url);
      assets.set(id, null);
      redraw();
    });
    return asset;
  }

  async function retry(fabric) {
    if (!fabric || !unavailable(fabric.id)) return;
    assets.delete(fabric.id);
    const asset = fabricAsset(fabric);
    if (await asset?.ready && assets.get(fabric.id) === asset) redraw();
  }

  function releaseFabricAsset(id) {
    const asset = assets.get(id);
    if (asset) URL.revokeObjectURL(asset.url);
    assets.delete(id);
  }

  function clear(failed = []) {
    for (const id of assets.keys()) releaseFabricAsset(id);
    for (const id of failed) assets.set(id, null);
  }
  return { fabricAsset, releaseFabricAsset, clear, unavailable, retry };
}
// File Open and the block library decode the same detached project.
const readBrowserFile = (data) => checkPictures(projectFiles.readProjectFile(data));
const fabricAssetsApi = { create, checkPictures, readBrowserFile };

export { fabricAssetsApi as fabricAssets };
