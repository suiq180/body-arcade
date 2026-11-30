import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CUSTOMER_LOOK, tintCustomerMaterial } from './customer-material.js';

export async function createCameraCharacters(canvas, ghostImage, onError = console.error) {
  const [gltf] = await Promise.all([
    new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}games/ghost-store/assets/daniel-man-1k.glb`),
    new Promise((resolve, reject) => {
      ghostImage.onload = resolve;
      ghostImage.onerror = () => reject(new Error('귀신 캐릭터 이미지를 불러오지 못했습니다.'));
      ghostImage.src = `${import.meta.env.BASE_URL}games/ghost-store/assets/ghost-far.webp`;
    })
  ]);
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(256, 384, false);
  renderer.setClearColor(0, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x777777, 2));
  const light = new THREE.DirectionalLight(0xffffff, 1.4);
  light.position.set(-1, 3, 3);
  scene.add(light);
  const model = gltf.scene;
  model.traverse(object => {
    if (!object.isMesh) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      tintCustomerMaterial(material, CUSTOMER_LOOK);
    }
  });
  const bounds = new THREE.Box3().setFromObject(model);
  const center = bounds.getCenter(new THREE.Vector3());
  const height = bounds.max.y - bounds.min.y;
  if (!Number.isFinite(height) || height <= 0) {
    renderer.dispose();
    throw new Error('손님 캐릭터 크기를 확인하지 못했습니다.');
  }
  model.position.set(-center.x, -bounds.min.y, -center.z);
  scene.add(model);
  const camera = new THREE.PerspectiveCamera(35, 256 / 384, .1, 100);
  camera.position.set(0, height / 2, height * 2.9);
  camera.lookAt(0, height / 2, 0);
  const contextLost = event => {
    event.preventDefault();
    onError(new Error('사람 캐릭터의 WebGL 연결이 끊어졌습니다. 복구를 기다립니다.'));
  };
  const contextRestored = () => {
    try { renderer.render(scene, camera); onError(null); }
    catch (error) { onError(error); }
  };
  canvas.addEventListener('webglcontextlost', contextLost);
  canvas.addEventListener('webglcontextrestored', contextRestored);
  renderer.render(scene, camera);
  return {
    dispose() {
      canvas.removeEventListener('webglcontextlost', contextLost);
      canvas.removeEventListener('webglcontextrestored', contextRestored);
      model.traverse(object => {
        if (object.geometry) object.geometry.dispose();
        if (object.material) {
          for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
            for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
            material.dispose();
          }
        }
      });
      renderer.dispose();
    }
  };
}
