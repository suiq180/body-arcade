import * as THREE from 'three';

export const GHOST_RADIUS = .75;
export const NPC_RADIUS = .6;
const CLEARANCE = .25;

function distanceToSegment(point, start, end) {
  const dx = end.x - start.x, dz = end.z - start.z;
  const length = dx * dx + dz * dz;
  const t = length ? THREE.MathUtils.clamp(((point.x - start.x) * dx + (point.z - start.z) * dz) / length, 0, 1) : 0;
  return Math.hypot(point.x - (start.x + dx * t), point.z - (start.z + dz * t));
}

export function isGhostPositionSafe(position, { player, npcs, paths, obstacles }) {
  const separation = GHOST_RADIUS + NPC_RADIUS + CLEARANCE;
  if (Math.hypot(position.x - player.x, position.z - player.z) < separation) return false;
  for (const npc of npcs) if (Math.hypot(position.x - npc.x, position.z - npc.z) < separation) return false;
  for (const path of paths) {
    for (let i = 1; i < path.length; i++) {
      if (distanceToSegment(position, path[i - 1], path[i]) < separation) return false;
    }
  }
  for (const box of obstacles) {
    const x = THREE.MathUtils.clamp(position.x, box.min.x, box.max.x);
    const z = THREE.MathUtils.clamp(position.z, box.min.z, box.max.z);
    if (Math.hypot(position.x - x, position.z - z) < GHOST_RADIUS + CLEARANCE) return false;
  }
  return true;
}

export function isGhostMovementSafe(from, to, context) {
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / .2));
  const point = new THREE.Vector3();
  for (let i = 1; i <= steps; i++) {
    point.lerpVectors(from, to, i / steps);
    if (!isGhostPositionSafe(point, context)) return false;
  }
  return true;
}

export function chooseGhostPosition(candidates, context, visibleFromCctv) {
  return candidates.find(position => isGhostPositionSafe(position, context) && visibleFromCctv(position)) || null;
}
