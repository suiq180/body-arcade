export function createPersonDetectionGate({ duration = 2500, absence = 1500 } = {}) {
  let present = false, lastSeen = 0, visibleUntil = 0, box = null;
  return {
    update(detection, time) {
      if (detection) {
        if (!present) visibleUntil = time + duration;
        present = true;
        lastSeen = time;
        box = detection;
      } else if (present && time - lastSeen >= absence) {
        present = false;
      }
      return time < visibleUntil ? { detection: box, remaining: visibleUntil - time } : null;
    }
  };
}

export async function loadPersonDetector() {
  const [tf, coco] = await Promise.all([
    import('@tensorflow/tfjs-core'),
    import('@tensorflow-models/coco-ssd'),
    import('@tensorflow/tfjs-backend-cpu'),
    import('@tensorflow/tfjs-backend-webgl')
  ]);
  try {
    if (!await tf.setBackend('webgl')) throw new Error('WebGL 백엔드를 사용할 수 없습니다.');
    await tf.ready();
  } catch (error) {
    console.warn('사람 감지 WebGL 초기화 실패, CPU로 전환합니다:', error);
    if (!await tf.setBackend('cpu')) throw new Error('사람 감지 CPU 백엔드를 사용할 수 없습니다.');
    await tf.ready();
  }
  const model = await coco.load({ base: 'lite_mobilenet_v2', modelUrl: `${import.meta.env.BASE_URL}games/ghost-store/assets/coco-ssd/model.json` });
  return {
    async detect(canvas) {
      const predictions = await model.detect(canvas, 20, .6);
      return predictions.filter(item => item.class === 'person').sort((a, b) => b.score - a.score)[0] || null;
    },
    dispose() { model.dispose(); }
  };
}
