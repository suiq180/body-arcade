export class CameraManager {
  constructor(video, onEnded, { facingMode = 'environment', preferTorchCamera = true } = {}) {
    this.video = video;
    this.onEnded = onEnded;
    this.stream = null;
    this.pending = null;
    this.generation = 0;
    this.torchPending = Promise.resolve();
    this.preferredDeviceId = null;
    this.facingMode = facingMode;
    this.preferTorchCamera = preferTorchCamera;
    this.explicitDevice = false;
    this.notice = '';
  }

  async start() {
    if (this.pending) return this.pending;
    if (this.stream?.getVideoTracks().some(track => track.readyState === 'live')) return this.stream;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('카메라는 HTTPS 또는 localhost에서 사용할 수 있습니다.');
    }
    const generation = this.generation;
    const pending = (async () => {
      let stream = await navigator.mediaDevices.getUserMedia({
        audio: false, video: {
          ...(!this.preferredDeviceId ? { facingMode: { ideal: this.facingMode } } : {}),
          ...(this.preferredDeviceId ? { deviceId: { exact: this.preferredDeviceId } } : {})
        }
      });
      if (generation !== this.generation) {
        stream.getTracks().forEach(track => track.stop());
        throw new Error('카메라 시작이 취소되었습니다.');
      }
      this.stream = stream;
      this.notice = '';
      try {
        stream = await this.chooseTorchCamera(stream, generation);
      } catch (error) {
        if (this.stream) this.stop();
        throw error;
      }
      if (generation !== this.generation) {
        stream.getTracks().forEach(track => track.stop());
        throw new Error('카메라 시작이 취소되었습니다.');
      }
      this.video.srcObject = stream;
      stream.getVideoTracks().forEach(track => track.addEventListener('ended', () => {
        if (this.stream !== stream) return;
        this.stop();
        this.onEnded();
      }, { once: true }));
      try {
        await this.video.play();
        if (generation !== this.generation) throw new Error('카메라 시작이 취소되었습니다.');
        return stream;
      } catch (error) {
        if (this.stream === stream) this.stop();
        throw error;
      }
    })();
    this.pending = pending;
    try { return await pending; }
    finally { if (this.pending === pending) this.pending = null; }
  }

  get track() {
    return this.stream?.getVideoTracks().find(track => track.readyState === 'live') || null;
  }

  async chooseTorchCamera(stream, generation) {
    const original = stream.getVideoTracks()[0];
    const originalId = original?.getSettings?.().deviceId;
    if (!this.preferTorchCamera || this.explicitDevice || this.facingMode !== 'environment' || !originalId || original.getSettings().facingMode !== 'environment' || original.getCapabilities?.().torch || !navigator.mediaDevices.enumerateDevices) return stream;
    let devices;
    try {
      devices = await navigator.mediaDevices.enumerateDevices();
    } catch (error) {
      this.notice = `후면 렌즈 목록 확인 실패: ${error.message}`;
      return stream;
    }
    if (generation !== this.generation) return stream;
    const alternatives = devices.filter(device => device.kind === 'videoinput' && device.deviceId !== originalId && /back|rear|environment|후면/i.test(device.label));
    if (!alternatives.length) return stream;
    stream.getTracks().forEach(track => track.stop());
    this.stream = null;
    let failure = '';
    for (const device of alternatives) {
      if (generation !== this.generation) throw new Error('카메라 시작이 취소되었습니다.');
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { deviceId: { exact: device.deviceId }, facingMode: { ideal: 'environment' } } });
      } catch (error) {
        failure = error.message || error.name;
        continue;
      }
      if (generation !== this.generation) { stream.getTracks().forEach(track => track.stop()); throw new Error('카메라 시작이 취소되었습니다.'); }
      this.stream = stream;
      const track = stream.getVideoTracks()[0];
      if (track?.getSettings().facingMode === 'environment' && track.getCapabilities?.().torch) {
        this.preferredDeviceId = device.deviceId;
        this.notice = 'LED 지원 후면 렌즈를 선택했습니다.';
        return stream;
      }
      stream.getTracks().forEach(track => track.stop());
      this.stream = null;
    }
    if (generation !== this.generation) throw new Error('카메라 시작이 취소되었습니다.');
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { deviceId: { exact: originalId }, facingMode: { ideal: 'environment' } } });
    if (generation !== this.generation) { stream.getTracks().forEach(track => track.stop()); throw new Error('카메라 시작이 취소되었습니다.'); }
    this.stream = stream;
    if (failure) this.notice = `다른 후면 렌즈 확인 실패: ${failure}`;
    return stream;
  }

  async switchCamera({ deviceId = null, facingMode = this.facingMode } = {}) {
    const pending = this.pending;
    this.stop();
    const generation = this.generation;
    if (pending) await Promise.allSettled([pending]);
    if (generation !== this.generation) throw new Error('카메라 전환이 취소되었습니다.');
    this.preferredDeviceId = deviceId;
    this.explicitDevice = !!deviceId || facingMode !== 'environment';
    this.facingMode = facingMode;
    return this.start();
  }

  async listCameras() {
    if (!navigator.mediaDevices?.enumerateDevices) throw new Error('이 브라우저는 카메라 목록을 제공하지 않습니다.');
    return (await navigator.mediaDevices.enumerateDevices()).filter(device => device.kind === 'videoinput');
  }

  setTorch(enabled) {
    const track = this.track;
    if (!track) return Promise.resolve(false);
    const operation = this.torchPending.then(async () => {
      if (track.readyState !== 'live') return false;
      let capabilities = track.getCapabilities?.();
      if (!capabilities?.torch && typeof ImageCapture !== 'undefined') {
        const capture = new ImageCapture(track);
        capabilities = await capture.getPhotoCapabilities();
      }
      if (!capabilities?.torch) return false;
      await track.applyConstraints({ advanced: [{ torch: enabled }] });
      return true;
    });
    this.torchPending = operation.then(() => undefined, error => {
      console.warn('카메라 LED 제어 실패:', error);
    });
    return operation;
  }

  stop() {
    this.generation++;
    this.torchPending = Promise.resolve();
    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = null;
    this.video.srcObject = null;
  }
}
