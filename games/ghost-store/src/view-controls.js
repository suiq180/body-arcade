import * as THREE from 'three';

export function createViewControls(camera, canvas, canLook) {
  const rotation = new THREE.Euler(0, 0, 0, 'YXZ');
  let pointer = null;
  function lookBy(x, y) {
    if (!canLook()) return;
    rotation.setFromQuaternion(camera.quaternion);
    rotation.y -= x;
    rotation.x = THREE.MathUtils.clamp(rotation.x - y, -1.2, 1.2);
    rotation.z = 0;
    camera.quaternion.setFromEuler(rotation);
  }
  canvas.addEventListener('pointerdown', event => {
    if (!canLook() || (event.pointerType === 'mouse' && event.button !== 0)) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (!pointer || pointer.id !== event.pointerId) return;
    lookBy((event.clientX - pointer.x) * .004, (event.clientY - pointer.y) * .004);
    pointer.x = event.clientX; pointer.y = event.clientY;
  });
  const endPointer = event => { if (pointer?.id === event.pointerId) pointer = null; };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('lostpointercapture', endPointer);
  return { lookBy };
}
