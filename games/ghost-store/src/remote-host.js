import { HalfFloatType, UnsignedByteType, WebGLRenderTarget } from 'three';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const API = '/__game_remote/';

export function createRemoteHost({ container, renderer, getState }) {
  const button = document.createElement('button');
  button.id = 'remote-host-toggle';
  button.type = 'button';
  button.textContent = '휴대폰 연결';
  container.append(button);
  const info = document.createElement('div');
  info.id = 'remote-host-info';
  info.hidden = true;
  document.getElementById('app').append(info);
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  let sceneTarget = null, outputTarget = null, outputPass = null, pixels = null, image = null;
  let session = null, timer = null, pending = false, capturing = false, lastFrame = 0, lastCommand = 0, watching = false, watchVersion = 0;
  let controlFailure = '', frameFailure = '', controllerConnected = false, lastView = '', view = 0;

  function readState() {
    const state = getState();
    const key = `${state.cctv}:${state.cam}`;
    if (key !== lastView) { lastView = key; view++; }
    return { ...state, view };
  }

  function showError(error, type) {
    const text = error instanceof Error ? error.message : String(error);
    if ((type === 'frame' ? frameFailure : controlFailure) !== text) console.error('휴대폰 연결 오류:', error);
    if (type === 'frame') frameFailure = text; else controlFailure = text;
    showReady();
  }
  function showReady() {
    if (!session) return;
    const failure = controlFailure || frameFailure;
    info.textContent = failure ? `연결 오류: ${failure} · 재시도 중. 코드 ${session.code}` :
      `휴대폰 ${controllerConnected ? '연결됨' : '연결 대기'} · ${location.protocol}//localhost${location.port ? `:${location.port}` : ''}/cctv · 연결 코드 ${session.code}`;
  }
  async function request(url, options) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    try {
      const response = await fetch(url, { cache: 'no-store', ...options, signal: controller.signal });
      if (!response.ok) throw Object.assign(new Error(`서버 응답 ${response.status}`), { status: response.status });
      return await response.json();
    } finally { clearTimeout(timeout); }
  }
  async function createSession(expected = null) {
    const created = await request(`${API}session`, { method: 'POST', headers: { 'Content-Type': 'application/json' } });
    if (expected && session !== expected) {
      await request(`${API}host/${created.key}/session`, { method: 'DELETE' });
      return;
    }
    session = created; lastCommand = 0; lastFrame = 0; controllerConnected = false;
    controlFailure = ''; frameFailure = ''; showReady();
  }
  async function poll() {
    if (!session || pending) return;
    pending = true;
    const current = session;
    try {
      const state = readState();
      const data = await request(`${API}host/${current.key}/commands`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ after: lastCommand, ...state })
      });
      if (session !== current) return;
      controllerConnected = data.controllerConnected;
      watching = data.watching; watchVersion = data.watchVersion;
      controlFailure = ''; showReady();
    } catch (error) {
      if (session === current) {
        controllerConnected = false;
        watching = false;
        if (error.status === 404) {
          try { await createSession(current); }
          catch (createError) { showError(createError, 'control'); }
        } else showError(error, 'control');
      }
    } finally { pending = false; }
  }
  async function stop() {
    const current = session;
    session = null;
    watching = false;
    sceneTarget?.dispose(); outputTarget?.dispose(); outputPass?.dispose();
    sceneTarget = null; outputTarget = null; outputPass = null; pixels = null; image = null;
    clearInterval(timer); timer = null;
    button.textContent = '휴대폰 연결';
    info.hidden = true;
    if (!current) return;
    try {
      await request(`${API}host/${current.key}/session`, { method: 'DELETE' });
    } catch (error) {
      console.error('휴대폰 연결 종료 실패:', error);
      info.hidden = false;
      info.textContent = `연결 종료 요청 실패: ${error.message}`;
    }
  }
  button.addEventListener('click', async () => {
    if (session) { await stop(); return; }
    button.disabled = true;
    try {
      await createSession();
      button.textContent = '휴대폰 연결 종료';
      info.hidden = false;
      showReady();
      await poll();
      timer = setInterval(poll, 350);
    } catch (error) {
      console.error('휴대폰 연결 시작 실패:', error);
      info.hidden = false;
      info.textContent = `휴대폰 연결 시작 실패: ${error.message}`;
    } finally { button.disabled = false; }
  });
  function shouldCapture(time) {
    return !!session && watching && getState().playing && !capturing && time - lastFrame >= 250;
  }
  function capture(time, renderCctv) {
    if (!shouldCapture(time)) return;
    if (!context) { showError(new Error('게임 화면을 캡처할 수 없습니다.'), 'frame'); return; }
    lastFrame = time;
    const current = session, source = renderer.domElement, frameState = readState(), version = watchVersion;
    const scale = Math.min(1, 640 / Math.max(source.width, source.height));
    const width = Math.max(1, Math.round(source.width * scale));
    const height = Math.max(1, Math.round(source.height * scale));
    let encodeTimeout;
    try {
      if (!sceneTarget) {
        const supportsHalfFloat = renderer.extensions.has('EXT_color_buffer_half_float') || renderer.extensions.has('EXT_color_buffer_float');
        if (!supportsHalfFloat) console.warn('고정밀 CCTV 렌더 타깃을 지원하지 않아 8비트 영상으로 전환합니다.');
        sceneTarget = new WebGLRenderTarget(width, height, { type: supportsHalfFloat ? HalfFloatType : UnsignedByteType });
        outputTarget = new WebGLRenderTarget(width, height, { depthBuffer: false });
        outputPass = new OutputPass();
      }
      if (canvas.width !== width || canvas.height !== height || !pixels) {
        canvas.width = width; canvas.height = height;
        sceneTarget.setSize(width, height); outputTarget.setSize(width, height);
        pixels = new Uint8Array(width * height * 4);
        image = context.createImageData(width, height);
      }
      const previousTarget = renderer.getRenderTarget();
      let exposureRemaining, capturedAt;
      try {
        renderer.setRenderTarget(sceneTarget);
        capturedAt = Date.now();
        exposureRemaining = renderCctv(renderer, performance.now());
        outputPass.render(renderer, outputTarget, sceneTarget);
        renderer.readRenderTargetPixels(outputTarget, 0, 0, width, height, pixels);
      } finally {
        renderer.setRenderTarget(previousTarget);
      }
      const expiresAt = Math.floor(capturedAt + (exposureRemaining > 0 ? exposureRemaining : 5000));
      const stride = width * 4;
      for (let y = 0; y < height; y++) image.data.set(pixels.subarray((height - 1 - y) * stride, (height - y) * stride), y * stride);
      context.putImageData(image, 0, 0);
      capturing = true;
      let expired = false;
      encodeTimeout = setTimeout(() => {
        expired = true; capturing = false;
        if (session === current) showError(new Error('게임 영상 인코딩 시간 초과'), 'frame');
      }, 4000);
      canvas.toBlob(async blob => {
        if (expired) return;
        clearTimeout(encodeTimeout);
        try {
          if (!blob) throw new Error('게임 화면 JPEG 생성 실패');
          if (session !== current) return;
          await request(`${API}host/${current.key}/frame`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg', 'X-Frame-State': JSON.stringify(frameState), 'X-Watch-Version': String(version), 'X-Frame-Expires': String(expiresAt) }, body: blob });
          if (session === current) { frameFailure = ''; showReady(); }
        } catch (error) {
          if (session === current && error.status !== 409) showError(error, 'frame');
        } finally { capturing = false; }
      }, 'image/jpeg', .72);
    } catch (error) { clearTimeout(encodeTimeout); capturing = false; showError(error, 'frame'); }
  }
  window.addEventListener('pagehide', () => { void stop(); });
  return { capture, shouldCapture };
}
