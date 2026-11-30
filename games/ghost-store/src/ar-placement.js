import * as THREE from 'three';

export function cameraForwardPlacement(transform) {
  const { position, orientation } = transform;
  const direction = new THREE.Vector3(0, 0, -1).applyQuaternion(
    new THREE.Quaternion(orientation.x, orientation.y, orientation.z, orientation.w)
  );
  direction.y = 0;
  if (direction.lengthSq() < .0025) return null;
  direction.normalize().multiplyScalar(2.5);
  return new THREE.Vector3(position.x + direction.x, position.y - 1.4, position.z + direction.z);
}

export function createAutomaticPlacement() {
  let trackingStart = null, placed = false;
  return {
    markPlaced() { placed = true; },
    update(time, transform) {
      if (placed) return null;
      if (!transform) { trackingStart = null; return null; }
      if (trackingStart === null) trackingStart = time;
      if (time - trackingStart < 700) return null;
      const position = cameraForwardPlacement(transform);
      if (position) placed = true;
      return position;
    }
  };
}
