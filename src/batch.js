// Static batching: merge visible, never-changing meshes that share one material
// into a small number of larger meshes. Geometry is grouped by material, shadow
// flags, render order and a coarse floor cell so frustum culling still works.
// Objects with userData.noBatch, and their whole subtree, stay untouched.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function batchStatic(root, { cell = 30, skip = [] } = {}) {
  if (!root) return { merged: 0, removed: 0 };
  const skipSet = new Set(skip.filter(Boolean));
  root.updateWorldMatrix(true, true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const localMat = new THREE.Matrix4();
  const localCenter = new THREE.Vector3();
  const buckets = new Map();
  const usage = new Map();

  const excluded = (obj) => {
    for (let p = obj; p && p !== root.parent; p = p.parent) {
      if (skipSet.has(p) || p.userData.noBatch) return true;
    }
    return false;
  };

  root.traverse((obj) => {
    if (!obj.isMesh) return;
    if (!obj.geometry) return;
    usage.set(obj.geometry, (usage.get(obj.geometry) || 0) + 1);
  });

  root.traverse((obj) => {
    if (!obj.isMesh || obj.isInstancedMesh || obj.isSkinnedMesh) return;
    if (Array.isArray(obj.material) || !obj.material || !obj.geometry) return;
    if (!obj.visible || excluded(obj)) return;
    const geom = obj.geometry;
    if (geom.morphAttributes && Object.keys(geom.morphAttributes).length) return;
    const attrs = Object.keys(geom.attributes).sort().join(',');
    localCenter.setFromMatrixPosition(obj.matrixWorld).applyMatrix4(rootInv);
    const cx = Math.floor(localCenter.x / cell);
    const cz = Math.floor(localCenter.z / cell);
    const mat = obj.material;
    const key = [
      mat.uuid,
      obj.castShadow ? 1 : 0,
      obj.receiveShadow ? 1 : 0,
      obj.renderOrder || 0,
      attrs,
      cx,
      cz
    ].join('|');
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { mat, cast: obj.castShadow, receive: obj.receiveShadow, order: obj.renderOrder || 0, layers: obj.layers.mask, items: [] };
      buckets.set(key, bucket);
    }
    bucket.items.push(obj);
  });

  let mergedCount = 0;
  let removedCount = 0;
  for (const bucket of buckets.values()) {
    if (bucket.items.length < 2) continue;
    const geos = [];
    for (const obj of bucket.items) {
      const g = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
      localMat.multiplyMatrices(rootInv, obj.matrixWorld);
      g.applyMatrix4(localMat);
      geos.push(g);
    }
    const mergedGeo = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!mergedGeo) continue;
    const merged = new THREE.Mesh(mergedGeo, bucket.mat);
    merged.castShadow = bucket.cast;
    merged.receiveShadow = bucket.receive;
    merged.renderOrder = bucket.order;
    merged.layers.mask = bucket.layers;
    merged.name = `static-batch-${mergedCount}`;
    merged.matrixAutoUpdate = false;
    for (const obj of bucket.items) {
      if (obj.parent) obj.parent.remove(obj);
      const left = (usage.get(obj.geometry) || 1) - 1;
      usage.set(obj.geometry, left);
      if (left <= 0) obj.geometry.dispose();
      removedCount++;
    }
    root.add(merged);
    mergedCount++;
  }
  return { merged: mergedCount, removed: removedCount };
}
