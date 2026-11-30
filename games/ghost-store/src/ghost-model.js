import * as THREE from 'three';

const ASSETS = ['ghost-far.webp', 'ghost-near.webp', 'ghost-close.webp'];

export function createGhostModel(onError) {
  const root = new THREE.Group();
  const loader = new THREE.TextureLoader();
  const layers = ASSETS.map((file, index) => {
    const texture = loader.load(`${import.meta.env.BASE_URL}games/ghost-store/assets/${file}`, undefined, undefined, error => onError(file, error));
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.SpriteMaterial({ map: texture, transparent: true, opacity: 0, depthWrite: false });
    const sprite = new THREE.Sprite(material);
    const sizes = [[1.3, 1.95, .97], [1.2, 1.8, .98], [1.35, 2.03, 1.1]];
    sprite.scale.set(sizes[index][0], sizes[index][1], 1);
    sprite.position.y = sizes[index][2];
    root.add(sprite);
    return sprite;
  });
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(.33, 24),
    new THREE.MeshBasicMaterial({ color: 0x151713, transparent: true, opacity: .14, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.y = .6;
  shadow.position.y = .01;
  root.add(shadow);
  root.userData.layers = layers;
  root.userData.shadow = shadow;
  root.visible = false;
  return root;
}

export function updateGhostModel(ghost, { phase, reveal, proximity, progress, visible, motion, time, alpha = 1 }) {
  const close = phase === 'approach' ? THREE.MathUtils.smoothstep(progress, .18, .8) : 0;
  const nearAmount = Math.max(reveal, proximity ? .8 : 0);
  const near = nearAmount * (1 - close);
  const far = (1 - nearAmount) * (1 - close);
  const fade = phase === 'flee' ? Math.max(0, progress) : 1;
  const opacity = visible ? alpha * fade * (.32 + .55 * Math.max(reveal, proximity ? .35 : 0, close)) : 0;
  const brightness = .48 + .52 * Math.max(reveal, close);
  ghost.userData.layers.forEach((sprite, index) => {
    sprite.material.opacity = opacity * [far, near, close][index];
    sprite.material.color.setRGB(brightness, brightness, brightness);
    sprite.material.rotation = motion ? Math.sin(time * .0013 + index) * .025 : 0;
  });
  ghost.userData.shadow.material.opacity = visible ? .14 * fade * alpha : 0;
  ghost.visible = visible;
}

export function disposeGhost(root) {
  const geometries = new Set(), materials = new Set(), textures = new Set();
  root.traverse(object => {
    if (object.geometry && !object.isSprite) geometries.add(object.geometry);
    if (object.material) (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => {
      materials.add(material);
      Object.values(material).forEach(value => { if (value?.isTexture) textures.add(value); });
    });
  });
  geometries.forEach(geometry => geometry.dispose());
  materials.forEach(material => material.dispose());
  textures.forEach(texture => texture.dispose());
}
