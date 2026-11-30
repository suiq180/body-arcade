import * as THREE from 'three';
import { createGhostModel, updateGhostModel, disposeGhost } from './ghost-model.js';
import { chooseGhostPosition, isGhostMovementSafe } from './ghost-space.js';
import { difficultyForRound, randomBetween, shuffled } from './difficulty.js';
import { createCctvExposure } from './cctv-exposure.js';

const CCTV = { pos: [-5.7, 4.4, 4.8], look: [0, 1, 0] };
const CCTV_GHOST_LAYER = 1;

export function createArSystem(ctx) {
  const { scene, camera } = ctx;
  const cctvCamera = new THREE.PerspectiveCamera(67, camera.aspect, camera.near, camera.far);
  cctvCamera.position.set(...CCTV.pos);
  cctvCamera.lookAt(...CCTV.look);
  cctvCamera.updateMatrixWorld(true);
  const exposure = createCctvExposure();
  const ghost = createGhostModel((file, error) => {
    document.getElementById('status').textContent = '캐릭터 이미지를 불러오지 못했습니다.';
    console.error('캐릭터 에셋을 불러오지 못했습니다:', file, error);
  });
  ghost.traverse(object => object.layers.set(CCTV_GHOST_LAYER));
  scene.add(ghost);
  const candidates = [];
  for (let z = -9; z <= 2; z++) {
    for (const x of [-4, -3.5, -2.5, -1.5, 1.5, 2.5, 3.5, 4]) candidates.push(new THREE.Vector3(x, 0, z));
  }
  const ray = new THREE.Ray(), direction = new THREE.Vector3(), projected = new THREE.Vector3(), hitPoint = new THREE.Vector3();
  const destination = new THREE.Vector3();
  let round = -1, spawn = null, obstacles = [], obstacleTime = 0;
  let remaining = 0, showing = false, behavior = 0, warned = false, previousSpawn = null, appearances = 0, maxAppearances = 1, cctvVisible = false;
  let eventId = 0, ghostEvent = null, reportedAppearance = false;

  function collectObstacles(person) {
    const result = [], box = new THREE.Box3();
    scene.updateMatrixWorld(true);
    scene.traverseVisible(object => {
      if (!object.isMesh || !object.geometry) return;
      for (let node = object; node && node !== scene; node = node.parent) if (node === person || node === ghost) return;
      if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
      if (!object.geometry.boundingBox) return;
      box.copy(object.geometry.boundingBox).applyMatrix4(object.matrixWorld);
      if (box.max.y > .1 && box.min.y < 2.1) result.push(box.clone());
    });
    return result;
  }
  function safetyContext(person) {
    return { player: camera.position, npcs: [person.position], paths: [ctx.getNpcPath()], obstacles };
  }
  function clearRay(view, target) {
    direction.copy(target).sub(view.position);
    ray.set(view.position, direction.normalize());
    const distance = view.position.distanceTo(target) - .02;
    for (const box of obstacles) if (ray.intersectBox(box, hitPoint) && hitPoint.distanceTo(view.position) < distance) return false;
    return true;
  }
  function visibleFromCamera(position, view, preference) {
    const target = new THREE.Vector3(position.x, 1.15, position.z);
    projected.copy(target).project(view);
    if (Math.abs(projected.x) >= .95 || Math.abs(projected.y) >= .9 || projected.z <= -1 || projected.z >= 1) return false;
    if (preference === 'edge' && Math.abs(projected.x) < .4) return false;
    if (!clearRay(view, target)) return false;
    if (preference === 'partial') {
      return !clearRay(view, new THREE.Vector3(position.x, .25, position.z)) ||
        !clearRay(view, new THREE.Vector3(position.x, 1.8, position.z));
    }
    return true;
  }
  function selectPosition(safety) {
    const order = shuffled(candidates);
    const preferences = behavior === 1 ? ['edge', 'any'] : behavior === 3 ? ['partial', 'any'] : ['any'];
    for (const preference of preferences) {
      const found = chooseGhostPosition(order, safety, position =>
        (!previousSpawn || position.distanceTo(previousSpawn) >= 1.5) && visibleFromCamera(position, cctvCamera, preference));
      if (found) return found;
    }
    return null;
  }
  function resetVisit() {
    spawn = null;
    showing = false;
    remaining = randomBetween([5, 12]);
    appearances = 0;
    maxAppearances = Math.random() < .7 ? 1 : 2;
    exposure.reset(); cctvVisible = false;
    reportedAppearance = false;
    ghost.visible = false;
    warned = false;
  }
  function update(dt, time) {
    if (ctx.enabled === false) { ghost.visible = false; return; }
    const st = ctx.getState(), person = ctx.getPerson();
    if (round !== ctx.getRound()) { round = ctx.getRound(); resetVisit(); }
    const present = st.started && !st.over && st.ghost && person.visible && !['idle', 'leaving'].includes(ctx.getPhase());
    if (!present || !ctx.isWorldReady()) { ghost.visible = false; return; }
    if (!obstacleTime || time - obstacleTime > 2000) { obstacles = collectObstacles(person); obstacleTime = time; }
    const safety = safetyContext(person), difficulty = difficultyForRound(round);
    remaining -= dt;
    if (remaining <= 0) {
      if (showing) {
        showing = false;
        ghost.visible = false;
        remaining = randomBetween([14, 25]);
      } else {
        if (appearances >= maxAppearances) { ghost.visible = false; return; }
        behavior = Math.floor(Math.random() * 4);
        spawn = selectPosition(safety);
        if (!spawn) {
          if (!warned) console.warn('안전하고 CCTV에서 보이는 캐릭터 위치를 찾지 못했습니다. 다시 시도합니다.');
          warned = true;
          remaining = 1;
          return;
        }
        warned = false;
        ghost.position.copy(spawn);
        previousSpawn = spawn.clone();
        appearances++;
        exposure.reset();
        reportedAppearance = false;
        showing = true;
        remaining = randomBetween(difficulty.visible);
      }
    }
    if (!showing || !spawn) { ghost.visible = false; return; }
    const motion = behavior === 2 ? .35 : .08;
    destination.set(spawn.x + Math.sin(time * .0004) * motion, spawn.y, spawn.z + Math.cos(time * .0004) * motion);
    if (isGhostMovementSafe(ghost.position, destination, safety)) ghost.position.copy(destination);
    const alpha = Math.min(1, remaining / .25);
    updateGhostModel(ghost, { phase: 'lurking', reveal: 0, proximity: 0, progress: 0, visible: true, alpha, motion: behavior === 2 ? 1 : 0, time });
    ghost.updateMatrixWorld(true);
    cctvVisible = exposure.update(ghost.visible, visibleFromCamera(ghost.position, cctvCamera, 'any'), time);
    if (cctvVisible && !reportedAppearance) {
      ghostEvent = { id: ++eventId, occurredAt: Date.now() };
      reportedAppearance = true;
    }
  }
  function renderCctv(renderer, time) {
    const remaining = ghost.visible && cctvVisible ? exposure.remaining(time) : 0;
    if (remaining > 0) cctvCamera.layers.enable(CCTV_GHOST_LAYER);
    else cctvCamera.layers.disable(CCTV_GHOST_LAYER);
    renderer.render(scene, cctvCamera);
    return remaining;
  }
  function dispose() { disposeGhost(ghost); scene.remove(ghost); }
  function resize(aspect) {
    cctvCamera.aspect = aspect; cctvCamera.updateProjectionMatrix();
  }
  return { update, renderCctv, resize, resetVisit, dispose, getGhostEvent: () => ghostEvent };
}
