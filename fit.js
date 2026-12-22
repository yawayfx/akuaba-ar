// Works out how big a model should be and where it should sit so it stands in the middle of the marker.
// 1 unit = the width of the printed marker. Returns null if the model has no shape.
(function (root) {
  function computeFit(THREE, entityObj, mesh, targetSize) {
    entityObj.scale.set(1, 1, 1); entityObj.position.set(0, 0, 0);
    entityObj.updateMatrixWorld(true);
    var inv = new THREE.Matrix4().copy(entityObj.matrixWorld).invert();
    var box = new THREE.Box3();
    mesh.traverse(function (o) {
      if (o.isMesh && o.geometry) {
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        box.union(o.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)));
      }
    });
    if (box.isEmpty()) return null;
    var size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    var maxDim = Math.max(size.x, size.y, size.z);
    if (!isFinite(maxDim) || maxDim <= 0) return null;
    return { s: targetSize / maxDim, cx: c.x, cz: c.z, minY: box.min.y };
  }
  root.computeFit = computeFit;
  if (typeof module !== 'undefined') module.exports = { computeFit: computeFit };
})(typeof window !== 'undefined' ? window : globalThis);
