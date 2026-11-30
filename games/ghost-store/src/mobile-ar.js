import * as THREE from 'three';
import { CameraManager } from './camera-manager.js';
import { HorrorDirector } from './horror-director.js';
import { createGhostModel, updateGhostModel, disposeGhost } from './ghost-model.js';
import { createAutomaticPlacement } from './ar-placement.js';
import './mobile-ar.css';

export function createMobileAr({ root, getState, getCustomer, onCapture, toggleCctv, toggleTorch, onEvent, onInteract, getAudio }) {
  const entry = document.createElement('button');
  entry.id = 'mobile-camera-entry';
  entry.type = 'button';
  entry.textContent = '실제 카메라 · CCTV / AR';
  document.getElementById('ar-panel').append(entry);
  root.insertAdjacentHTML('beforeend', `
    <section id="mobile-camera" hidden aria-label="실제 카메라 모드">
      <video id="mobile-video" autoplay muted playsinline></video>
      <img id="mobile-photo" alt="촬영 결과" hidden>
      <canvas id="mobile-customer" aria-hidden="true" hidden></canvas>
      <div id="mobile-frame"><span id="mobile-time"></span></div>
      <div id="mobile-ghost" role="img" aria-label="게임 귀신 오버레이">
        <img id="mobile-ghost-far" src="${import.meta.env.BASE_URL}games/ghost-store/assets/ghost-far.webp" alt="">
        <img id="mobile-ghost-near" src="${import.meta.env.BASE_URL}games/ghost-store/assets/ghost-near.webp" alt="">
        <img id="mobile-ghost-close" src="${import.meta.env.BASE_URL}games/ghost-store/assets/ghost-close.webp" alt="">
      </div>
      <div id="mobile-beam"></div>
      <div id="mobile-crosshair" aria-hidden="true"></div>
      <div id="mobile-fx" aria-hidden="true"></div>
      <div id="mobile-camera-ui">
        <div id="mobile-info" role="status" aria-live="polite">
          <strong id="mobile-mode">실제 카메라</strong>
          <p id="mobile-clue">게임 이벤트 대기 중 · 실제 귀신 탐지가 아닙니다.</p>
          <p id="mobile-support">AR 지원 여부 확인 중</p>
          <p id="mobile-led">LED 상태: 카메라 대기</p>
          <p id="mobile-photo-info">촬영된 사진 없음</p>
          <p id="mobile-message">카메라 시작을 누르고 권한을 허용하세요. HTTPS가 필요합니다.</p>
        </div>
        <div id="mobile-controls">
          <button id="mobile-start" type="button">카메라 시작</button>
          <button id="mobile-switch" type="button">전면/후면 전환</button>
          <select id="mobile-devices" aria-label="카메라 선택"><option value="">카메라 선택</option></select>
          <button id="mobile-capture" type="button">사진 촬영</button>
          <button id="mobile-retake" type="button">다시 촬영</button>
          <button id="mobile-review" type="button" aria-pressed="false">촬영 결과 확인</button>
          <button id="mobile-cctv" type="button">CCTV 모드</button>
          <button id="mobile-torch" type="button" aria-pressed="false">손전등 OFF</button>
          <button id="mobile-ar-start" type="button">AR 모드 시작</button>
          <button id="mobile-stop" type="button">카메라 종료</button>
          <button id="mobile-back" type="button">게임으로 돌아가기</button>
          <button id="mobile-effects" type="button" aria-pressed="true">공포 연출 ON</button>
        </div>
      </div>
    </section>`);
  const el = Object.fromEntries(['mobile-camera', 'mobile-video', 'mobile-photo', 'mobile-customer', 'mobile-frame', 'mobile-ghost', 'mobile-ghost-far', 'mobile-ghost-near', 'mobile-ghost-close', 'mobile-beam', 'mobile-fx',
    'mobile-mode', 'mobile-clue', 'mobile-support', 'mobile-led', 'mobile-photo-info', 'mobile-message', 'mobile-start', 'mobile-cctv', 'mobile-time',
    'mobile-torch', 'mobile-ar-start', 'mobile-stop', 'mobile-back', 'mobile-camera-ui', 'mobile-controls', 'mobile-effects',
    'mobile-switch', 'mobile-devices', 'mobile-capture', 'mobile-retake', 'mobile-review']
    .map(id => [id, document.getElementById(id)]));
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const camera = new CameraManager(el['mobile-video'], () => {
    stopHorrorLoop();
    showClue();
    if (!closed) message('카메라 연결이 종료되었습니다. 권한과 카메라 상태를 확인하세요.');
  }, { facingMode: isMobile ? 'environment' : 'user' });
  const horror = new HorrorDirector();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let clue = null, mode = 'cctv', supported = false, session = null, xrStarting = false;
  let renderer = null, hitSource = null, xrScene = null, xrCamera = null, reticle = null, ghost = null, xrCustomer = null, xrAnchor = null;
  let placement = null, beamX = .5, beamY = .45, torchRequest = 0, closed = true;
  let clockTimer = null, generation = 0, effects = true, horrorFrame = 0, lastHorrorTime = 0, drone = null;
  let orientation = null, orientationBase = null, orientationWatching = null;
  let photo = null, changingCamera = false;
  let xrReturn = null, xrFailure = null;
  let lastCustomerRender = 0;
  let customerRenderer = null, customerScene = null, customerCamera = null, customerModel = null, customerKey = null, customerRendererFailed = false;

  const message = text => { el['mobile-message'].textContent = text; };
  function onOrientation(event) {
    if (!Number.isFinite(event.beta) || !Number.isFinite(event.gamma)) return;
    orientation = { beta: event.beta, gamma: event.gamma, alpha: Number.isFinite(event.alpha) ? event.alpha : null };
  }
  function getOrientationWatching() {
    if (!orientation) return null;
    if (!orientationBase && ['glimpse', 'lurking'].includes(horror.phase)) {
      orientationBase = { ...orientation };
      orientationWatching = true;
    }
    if (!orientationBase) return null;
    const angularDifference = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
    const heading = orientation.alpha == null || orientationBase.alpha == null ? 0 : angularDifference(orientation.alpha, orientationBase.alpha);
    const difference = Math.max(angularDifference(orientation.beta, orientationBase.beta), angularDifference(orientation.gamma, orientationBase.gamma), heading);
    if (difference > 24) orientationWatching = false;
    else if (difference < 12) orientationWatching = true;
    return orientationWatching;
  }
  function getOverlayPosition() {
    if (!horror.position) return null;
    if (mode !== 'ar' || !orientation || !orientationBase) return horror.position;
    const difference = (a, b) => ((a - b + 540) % 360) - 180;
    const heading = orientation.alpha == null || orientationBase.alpha == null ? 0 : difference(orientation.alpha, orientationBase.alpha);
    return {
      x: horror.position.x - heading / 60,
      y: horror.position.y + difference(orientation.beta, orientationBase.beta) / 60
    };
  }
  for (const id of ['mobile-ghost-far', 'mobile-ghost-near', 'mobile-ghost-close']) {
    const image = el[id];
    const failed = () => { console.error('귀신 에셋을 불러오지 못했습니다:', image.src); message('귀신 이미지를 불러오지 못했습니다.'); };
    image.addEventListener('error', failed);
    if (image.complete && !image.naturalWidth) failed();
  }
  function showClue() {
    el['mobile-clue'].textContent = clue
      ? `게임 이벤트 · ${clue.name} · ${clue.camera} · 귀신 출현 신호`
      : '게임 이벤트 대기 중 · 실제 귀신 탐지가 아닙니다.';
  }
  function stopDrone() {
    if (!drone) return;
    drone.osc.stop(); drone.osc.disconnect(); drone.gain.disconnect(); drone = null;
  }
  function syncDrone(proximity, active) {
    const audio = getAudio();
    if (!effects || !active || !audio.enabled || !audio.context || audio.context.state !== 'running') { stopDrone(); return; }
    if (!drone) {
      const osc = audio.context.createOscillator(), gain = audio.context.createGain();
      osc.type = 'sine'; osc.frequency.value = 52; gain.gain.value = 0;
      osc.connect(gain); gain.connect(audio.master); osc.start();
      drone = { osc, gain };
    }
    drone.gain.gain.setTargetAtTime(.008 + Math.min(1, proximity) * .025, audio.context.currentTime, .35);
  }
  function horrorSound(kind, proximity) {
    const audio = getAudio();
    if (!effects || !audio.enabled || !audio.context || audio.context.state !== 'running') return;
    const now = audio.context.currentTime, osc = audio.context.createOscillator(), gain = audio.context.createGain();
    osc.type = kind === 'approach' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(kind === 'approach' ? 180 : 90, now);
    osc.frequency.exponentialRampToValueAtTime(kind === 'approach' ? 60 : 55, now + .4);
    gain.gain.setValueAtTime(.0001, now);
    gain.gain.exponentialRampToValueAtTime(.012 + Math.min(1, proximity) * .022, now + .04);
    gain.gain.exponentialRampToValueAtTime(.0001, now + .55);
    osc.connect(gain); gain.connect(audio.master);
    osc.onended = () => { osc.disconnect(); gain.disconnect(); };
    osc.start(now); osc.stop(now + .6);
  }
  function updateHorror(dt, { aiming, watching, proximity = .3, xr = false }) {
    const active = !!clue && !closed && (xr ? !!placement : !!camera.track);
    const events = horror.advance(dt, { mode: xr ? 'ar' : mode, aiming, watching, enabled: active });
    for (const event of events) {
      if (event === 'glimpse' || event === 'approach') horrorSound(event, proximity);
      if (event === 'reveal') { onInteract(); onEvent(); message('게임 이벤트 · 조명에 귀신이 드러납니다.'); }
      if (event === 'closer') { onInteract(); horrorSound('glimpse', proximity); message('게임 이벤트 · 형체가 더 가까워졌습니다.'); }
      if (event === 'approach') { onInteract(); message('게임 이벤트 · 귀신이 다가옵니다.'); }
      if (event === 'flee') message('게임 이벤트 · 귀신이 사라졌습니다.');
      if (event === 'vanish' && horror.phase === 'waiting') orientationBase = null;
    }
    const phase = horror.phase;
    const visible = active && (phase === 'glimpse' ? mode === 'cctv' && !xr : mode !== 'cctv' && ['lurking', 'approach', 'flee'].includes(phase));
    if (!xr) {
      const position = getOverlayPosition();
      el['mobile-ghost'].style.setProperty('--ghost-x', `${position ? position.x * 100 : 22}%`);
      el['mobile-ghost'].style.setProperty('--ghost-y', `${position ? position.y * 100 : 40}%`);
      el['mobile-ghost'].style.setProperty('--ghost-opacity', String(phase === 'glimpse' ? .48 : .22 + horror.reveal * .66));
      el['mobile-ghost'].classList.toggle('visible', visible);
      el['mobile-ghost'].classList.toggle('lit', horror.reveal > .15);
      el['mobile-ghost'].classList.toggle('near', horror.proximity > 0 || horror.reveal > .15);
      el['mobile-ghost'].classList.toggle('glimpse', visible && phase === 'glimpse');
      el['mobile-ghost'].classList.toggle('approach', visible && effects && phase === 'approach');
      el['mobile-ghost'].classList.toggle('flee', visible && phase === 'flee');
      el['mobile-customer'].style.visibility = visible ? 'hidden' : '';
    }
    el['mobile-fx'].classList.toggle('active', effects && visible && (phase === 'glimpse' || horror.reveal > .1));
    el['mobile-fx'].classList.toggle('approach', effects && visible && phase === 'approach');
    el['mobile-camera'].classList.toggle('scaring', effects && visible && phase === 'approach');
    syncDrone(proximity, visible && phase !== 'flee');
    return { phase, visible, reveal: horror.reveal };
  }
    function cloneCustomer() {
      const customer = getCustomer();
      if (!customer?.present || !customer.actor) return null;
      const model = customer.actor.clone(true);
      model.position.set(0, 0, 0);
      model.rotation.set(0, 0, 0);
      model.visible = true;
      return model;
    }
    function renderCustomer(time) {
      if (time - lastCustomerRender < 1000 / 30) return;
      lastCustomerRender = time;
      const customer = getCustomer();
      if (!customer?.present || !customer.actor) {
        if (customerRenderer) customerRenderer.clear();
        customerKey = null;
        return;
      }
      if (customerRendererFailed) return;
      if (!customerRenderer) {
        try {
          customerRenderer = new THREE.WebGLRenderer({ canvas: el['mobile-customer'], alpha: true, antialias: !isMobile });
          customerRenderer.setPixelRatio(Math.min(devicePixelRatio, isMobile ? 1 : 1.5));
          customerRenderer.setSize(240, 400, false);
          customerRenderer.setClearColor(0x000000, 0);
          customerScene = new THREE.Scene();
          customerScene.add(new THREE.HemisphereLight(0xe4dfd5, 0x49453f, 2));
          const light = new THREE.DirectionalLight(0xffffff, 1.4);
          light.position.set(-1, 3, 3); customerScene.add(light);
          customerCamera = new THREE.PerspectiveCamera(35, 240 / 400, .1, 20);
          customerCamera.position.set(0, 1, 4); customerCamera.lookAt(0, 1, 0);
        } catch (error) {
          console.error('카메라 손님 렌더러 생성 실패:', error);
          message('카메라 손님 이미지를 표시하지 못했습니다.');
          customerRendererFailed = true;
          return;
        }
      }
      try {
        const key = `${customer.visit}:${customer.modelReady}`;
        if (customerKey !== key) {
          if (customerModel) customerScene.remove(customerModel);
          customerModel = cloneCustomer();
          if (customerModel) customerScene.add(customerModel);
          customerKey = key;
        }
        if (customerModel && !reducedMotion.matches) customerModel.position.y = Math.sin(time * .0015) * .008;
        customerRenderer.render(customerScene, customerCamera);
      } catch (error) {
        console.error('카메라 손님 표시 실패:', error);
        message('카메라 손님 이미지를 표시하지 못했습니다.');
        customerRendererFailed = true;
      }
    }
  function stopHorrorLoop() {
    if (horrorFrame) cancelAnimationFrame(horrorFrame);
    horrorFrame = 0; lastHorrorTime = 0;
    stopDrone();
    el['mobile-customer'].hidden = true;
    el['mobile-ghost'].classList.remove('visible', 'lit', 'near', 'glimpse', 'approach', 'flee');
    el['mobile-fx'].classList.remove('active', 'approach');
    el['mobile-camera'].classList.remove('scaring');
  }
  function startHorrorLoop() {
    if (horrorFrame || closed || session || !camera.track) return;
    el['mobile-customer'].hidden = false;
    lastHorrorTime = 0;
    const frame = time => {
      if (closed || session || !camera.track) { horrorFrame = 0; stopDrone(); return; }
      const dt = lastHorrorTime ? Math.min((time - lastHorrorTime) / 1000, .1) : 0;
      lastHorrorTime = time;
      const directionWatching = getOrientationWatching();
      const position = getOverlayPosition();
      const aiming = !!position && mode === 'torch' && getState().torch && Math.hypot((beamX - position.x) * innerWidth, (beamY - position.y) * innerHeight) < Math.min(innerWidth, innerHeight) * .18;
      const watching = mode === 'cctv' ? directionWatching : aiming || directionWatching;
      updateHorror(dt, { aiming, watching, proximity: .2 + Math.max(horror.reveal, horror.proximity * .5) * .6 });
      renderCustomer(time);
      horrorFrame = requestAnimationFrame(frame);
    };
    horrorFrame = requestAnimationFrame(frame);
  }
  function setMode(next) {
    mode = next;
    el['mobile-mode'].textContent = next === 'cctv' ? 'LIVE CCTV · 실제 카메라' : next === 'torch' ? '손전등 · 실제 카메라' : session ? 'WebXR · 공간 추적' : '카메라 오버레이 · 공간 추적 없음';
    el['mobile-frame'].classList.toggle('cctv', next === 'cctv');
    el['mobile-camera'].classList.toggle('cctv-video', next === 'cctv');
    el['mobile-cctv'].setAttribute('aria-pressed', String(next === 'cctv'));
    el['mobile-beam'].classList.toggle('on', next === 'torch' && getState().torch);
    el['mobile-torch'].setAttribute('aria-pressed', String(getState().torch));
    el['mobile-torch'].textContent = getState().torch ? '손전등 ON' : '손전등 OFF';
    showClue();
  }
  async function refreshDevices() {
    try {
      const devices = await camera.listCameras();
      const selected = camera.track?.getSettings?.().deviceId;
      el['mobile-devices'].replaceChildren(new Option('카메라 선택', ''));
      devices.forEach((device, index) => {
        el['mobile-devices'].add(new Option(device.label || `카메라 ${index + 1}`, device.deviceId));
      });
      if (selected) el['mobile-devices'].value = selected;
    } catch (error) {
      console.error('카메라 목록 확인 실패:', error);
      message(`카메라는 연결되었지만 기기 목록을 확인하지 못했습니다: ${errorMessage(error)}`);
    }
  }
  function showPhoto(show) {
    el['mobile-photo'].hidden = !show;
    el['mobile-camera'].classList.toggle('reviewing', show);
    el['mobile-review'].setAttribute('aria-pressed', String(show));
    el['mobile-review'].textContent = show ? '실시간 화면 보기' : '촬영 결과 확인';
  }
  function capturePhoto() {
    if (session || xrStarting) { message('WebXR을 종료한 후 카메라 사진을 촬영하세요.'); return; }
    const video = el['mobile-video'];
    if (!camera.track || !video.videoWidth || !video.videoHeight) { message('촬영 실패 · 카메라를 시작한 후 다시 촬영하세요.'); return; }
    try {
      const aspect = innerWidth / innerHeight, videoAspect = video.videoWidth / video.videoHeight;
      const sourceWidth = videoAspect > aspect ? video.videoHeight * aspect : video.videoWidth;
      const sourceHeight = videoAspect > aspect ? video.videoHeight : video.videoWidth / aspect;
      const scale = Math.min(1, 1280 / Math.max(sourceWidth, sourceHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(sourceWidth * scale));
      canvas.height = Math.max(1, Math.round(sourceHeight * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('사진 캔버스를 사용할 수 없습니다.');
      context.drawImage(video, (video.videoWidth - sourceWidth) / 2, (video.videoHeight - sourceHeight) / 2, sourceWidth, sourceHeight, 0, 0, canvas.width, canvas.height);
      const sample = document.createElement('canvas');
      sample.width = sample.height = 32;
      const sampleContext = sample.getContext('2d', { willReadFrequently: true });
      if (!sampleContext) throw new Error('사진 밝기를 분석할 수 없습니다.');
      sampleContext.drawImage(canvas, 0, 0, 32, 32);
      const pixels = sampleContext.getImageData(0, 0, 32, 32).data;
      let luminance = 0;
      for (let i = 0; i < pixels.length; i += 4) luminance += .2126 * pixels[i] + .7152 * pixels[i + 1] + .0722 * pixels[i + 2];
      const dataUrl = canvas.toDataURL('image/jpeg', .88);
      if (!dataUrl.startsWith('data:image/jpeg;base64,') || dataUrl.length <= 23) throw new Error('JPEG 이미지가 생성되지 않았습니다.');
      const encoded = dataUrl.slice(dataUrl.indexOf(',') + 1);
      const bytes = Math.floor(encoded.length * 3 / 4) - (encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0);
      if (!bytes) throw new Error('촬영 이미지가 비어 있습니다.');
      photo = { dataUrl, width: canvas.width, height: canvas.height, bytes, capturedAt: new Date().toISOString(), brightness: luminance / (pixels.length / 4) };
      el['mobile-photo'].src = photo.dataUrl;
      const result = onCapture(photo);
      el['mobile-photo-info'].textContent = `JPEG · ${photo.width}×${photo.height} · ${Math.ceil(photo.bytes / 1024)} KB · ${new Date(photo.capturedAt).toLocaleString('ko-KR')}`;
      showPhoto(true);
      message(`촬영 완료 · ${result} ${photo.brightness < 35 ? '사진이 어두워요.' : ''}`);
    } catch (error) {
      console.error('촬영 실패:', error);
      message(`촬영 실패 · 다시 촬영하세요: ${errorMessage(error)}`);
    }
  }
  async function switchCamera(options) {
    if (session || xrStarting) { message('WebXR을 종료한 후 카메라를 전환하세요.'); return; }
    if (changingCamera) return;
    changingCamera = true;
    el['mobile-switch'].disabled = true;
    el['mobile-devices'].disabled = true;
    el['mobile-led'].textContent = 'LED 상태: 카메라 전환 중';
    showPhoto(false);
    stopHorrorLoop();
    try {
      await camera.switchCamera(options);
      if (closed) { camera.stop(); return; }
      message('카메라가 전환되었습니다.');
      await refreshDevices();
      startHorrorLoop();
      if (mode === 'torch') await updateTorch();
      else await disableLedForMode();
    } catch (error) {
      if (!closed) message(`카메라 전환 실패 · 다시 시도하세요: ${errorMessage(error)}`);
    } finally {
      changingCamera = false;
      el['mobile-switch'].disabled = false;
      el['mobile-devices'].disabled = false;
    }
  }
  function errorMessage(error) {
    if (error?.name === 'NotAllowedError' || error?.name === 'PermissionDeniedError') return '카메라 권한이 거부되었습니다. 브라우저 사이트 설정에서 권한을 허용하세요.';
    if (error?.name === 'NotFoundError' || error?.name === 'OverconstrainedError') return '사용 가능한 카메라를 찾지 못했습니다.';
    if (error?.name === 'NotReadableError') return '카메라가 사용 중이거나 연결되지 않았습니다.';
    return error?.message || '카메라를 시작하지 못했습니다.';
  }
  async function startCamera() {
    if (session || xrStarting) { message('WebXR을 종료한 후 카메라를 시작하세요.'); return; }
    const requestGeneration = generation;
    try {
      await camera.start();
      if (closed || generation !== requestGeneration) return;
      message(`카메라 연결됨 · CCTV와 손전등이 같은 영상을 사용합니다.${camera.notice ? ` ${camera.notice}` : ''}`);
      setMode(mode);
      startHorrorLoop();
      await refreshDevices();
      if (mode === 'torch') await updateTorch();
      else await disableLedForMode();
    } catch (error) {
      if (!closed && generation === requestGeneration) message(errorMessage(error));
    }
  }
  async function updateTorch() {
    const request = ++torchRequest;
    const on = getState().torch;
    setMode('torch');
    if (session) {
      el['mobile-led'].textContent = 'LED: WebXR에서는 직접 제어할 수 없습니다.';
      message('WebXR에서는 화면 조명 효과를 사용합니다. LED 제어는 지원하지 않습니다.');
      return;
    }
    if (!camera.track) { el['mobile-led'].textContent = 'LED 상태: 카메라 대기'; message('카메라를 시작하면 손전등 화면 효과를 사용할 수 있습니다.'); return; }
    try {
      const led = await camera.setTorch(on);
      if (request !== torchRequest || closed) return;
      el['mobile-led'].textContent = led ? `LED ${on ? 'ON' : 'OFF'} 명령 적용됨` : 'LED 제어 미지원 · 화면 조명 사용';
      message(led ? (on ? '카메라 LED ON 명령이 적용되었습니다.' : '카메라 LED OFF 명령이 적용되었습니다.') : 'LED 제어 미지원 · 화면 조명 효과를 사용합니다.');
    } catch (error) {
      if (request !== torchRequest || closed) return;
      el['mobile-led'].textContent = 'LED 제어 실패 · 실제 상태 확인 필요';
      message(`LED 제어 실패 · 화면 조명 효과를 사용합니다: ${errorMessage(error)}`);
    }
  }
  async function disableLedForMode() {
    const request = ++torchRequest;
    if (!camera.track) return;
    try {
      const supported = await camera.setTorch(false);
      if (request !== torchRequest || closed || mode === 'torch') return;
      el['mobile-led'].textContent = supported ? 'LED OFF 명령 적용됨' : 'LED 제어 미지원 · 화면 조명 사용';
    } catch (error) {
      if (request !== torchRequest || closed || mode === 'torch') return;
      el['mobile-led'].textContent = 'LED OFF 실패 · 실제 상태 확인 필요';
      message(`LED OFF 실패: ${errorMessage(error)}`);
    }
  }
  function stopCamera() {
    torchRequest++;
    stopHorrorLoop();
    horror.reset(!!clue);
    orientationBase = null; orientationWatching = null;
    showPhoto(false);
    camera.stop();
    el['mobile-led'].textContent = 'LED 상태: 카메라 종료';
    showClue();
    message('카메라가 종료되었습니다.');
  }
  function destroyRenderer() {
    if (!renderer) return;
    renderer.setAnimationLoop(null);
    if (xrCustomer && xrScene) xrScene.remove(xrCustomer);
    xrCustomer = null;
    if (xrScene) disposeGhost(xrScene);
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
    renderer = null; xrScene = null; xrCamera = null; reticle = null; ghost = null; xrAnchor = null; placement = null;
  }
  function endSessionUi() {
    hitSource?.cancel(); hitSource = null;
    session = null;
    stopHorrorLoop();
    el['mobile-camera'].classList.remove('xr-active');
    destroyRenderer();
    if (!xrStarting) void restoreAfterXr();
  }
  async function restoreAfterXr() {
    const previous = xrReturn;
    const failure = xrFailure;
    xrReturn = null; xrFailure = null;
    if (!previous || closed || generation !== previous.generation) return;
    setMode(failure ? 'ar' : previous.mode);
    await startCamera();
    if (closed || generation !== previous.generation) return;
    if (camera.track) {
      message(failure
        ? `WebXR 시작 실패: ${errorMessage(failure)} · 공간 추적 없는 2D 오버레이로 복귀했습니다.`
        : 'AR이 종료되어 이전 카메라 모드로 복귀했습니다.');
    } else {
      message(`${failure ? `WebXR 시작 실패: ${errorMessage(failure)} · ` : 'AR 종료 · '}카메라 복귀 실패: ${el['mobile-message'].textContent}`);
    }
  }
  async function startXr() {
    if (!getCustomer()?.present) { message('게임에 손님이 입장한 후 AR을 시작하세요.'); return; }
    if (!supported) {
      setMode('ar');
      message('WebXR 미지원 · 공간에 고정되지 않는 2D 카메라 오버레이입니다.');
      await startCamera();
      if (camera.track) message('WebXR 미지원 · 공간에 고정되지 않는 2D 카메라 오버레이입니다.');
      return;
    }
    if (session || xrStarting) return;
    if (camera.pending || changingCamera) { message('카메라 연결이 완료된 후 AR을 시작하세요.'); return; }
    xrStarting = true;
    const requestGeneration = generation;
    xrReturn = { mode, generation: requestGeneration };
    xrFailure = null;
    stopCamera();
    el['mobile-camera'].classList.add('xr-active');
    let activeSession;
    try {
      activeSession = await navigator.xr.requestSession('immersive-ar', {
        requiredFeatures: ['dom-overlay'],
        optionalFeatures: ['hit-test', 'anchors'],
        domOverlay: { root: el['mobile-camera'] }
      });
      if (closed || generation !== requestGeneration) { await activeSession.end(); return; }
      session = activeSession;
      activeSession.addEventListener('end', () => {
        queueMicrotask(() => { if (session === activeSession) endSessionUi(); });
      }, { once: true });
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
      renderer.domElement.id = 'mobile-xr-canvas';
      el['mobile-camera'].insertBefore(renderer.domElement, el['mobile-frame']);
      renderer.xr.enabled = true;
      renderer.xr.setReferenceSpaceType('local');
      xrScene = new THREE.Scene();
      xrCamera = new THREE.PerspectiveCamera();
      const ambient = new THREE.HemisphereLight(0xc0c9bd, 0x343936, 1.1);
      xrScene.add(ambient);
      const flashlight = new THREE.SpotLight(0xffefd7, 0, 12, .45, .6, 1);
      xrScene.add(flashlight, flashlight.target);
      ghost = createGhostModel((file, error) => {
        console.error('AR 귀신 에셋 불러오기 실패:', file, error);
        if (session === activeSession) message('AR 귀신 이미지를 불러오지 못했습니다.');
      });
      xrScene.add(ghost);
      xrCustomer = cloneCustomer();
      if (xrCustomer) { xrCustomer.visible = false; xrScene.add(xrCustomer); }
      const reticleGeometry = new THREE.RingGeometry(.12, .15, 32);
      reticleGeometry.rotateX(-Math.PI / 2);
      reticle = new THREE.Mesh(reticleGeometry, new THREE.MeshBasicMaterial({ color: 0xffaa88, side: THREE.DoubleSide }));
      reticle.matrixAutoUpdate = false; reticle.visible = false; xrScene.add(reticle);
      await renderer.xr.setSession(activeSession);
      if (session !== activeSession) return;
      const viewer = await activeSession.requestReferenceSpace('viewer');
      if (session !== activeSession) return;
      try {
        try {
          hitSource = await activeSession.requestHitTestSource({ space: viewer, entityTypes: ['plane', 'point'] });
        } catch (error) {
          console.warn('평면·특징점 동시 탐색 미지원:', error);
          hitSource = await activeSession.requestHitTestSource({ space: viewer });
        }
        if (session !== activeSession) { hitSource.cancel(); hitSource = null; return; }
      } catch (error) {
        console.warn('표면 탐색 미지원 · 카메라 방향으로 배치합니다:', error);
        hitSource = null;
      }
      if (session !== activeSession) return;
      const viewerPosition = new THREE.Vector3(), viewerRotation = new THREE.Quaternion(), direction = new THREE.Vector3(), toGhost = new THREE.Vector3();
      const hitMatrix = new THREE.Matrix4(), hitNormal = new THREE.Vector3();
      const automaticPlacement = createAutomaticPlacement();
      let anchorRequested = false, anchorLost = false, placementVersion = 0, placementMethod = '', trackingLost = false, emulatedNotified = false;
      function placeCharacter(position, method) {
        if (xrAnchor) { xrAnchor.delete(); xrAnchor = null; }
        automaticPlacement.markPlaced();
        placementVersion++;
        placementMethod = method;
        placement = position.clone();
        ghost.position.copy(placement);
        ghost.rotation.y = Math.atan2(viewerPosition.x - placement.x, viewerPosition.z - placement.z);
        if (xrCustomer) { xrCustomer.position.copy(placement); xrCustomer.rotation.y = ghost.rotation.y; xrCustomer.visible = true; }
        anchorRequested = true;
        anchorLost = false;
        horror.reset(!!clue);
        message(`${method} · 공간 고정을 확인 중입니다.`);
      }
      activeSession.addEventListener('select', () => {
        if (session !== activeSession || !reticle?.visible || !ghost) return;
        const position = new THREE.Vector3().setFromMatrixPosition(reticle.matrix);
        hitNormal.set(0, 1, 0).transformDirection(reticle.matrix);
        if (Math.abs(hitNormal.y) < .75) position.y = viewerPosition.y - 1.4;
        placeCharacter(position, '인식된 표면 기준 배치');
      });
      setMode('ar');
      message('정면을 천천히 살펴보세요. 추적이 시작되면 카메라 앞에 자동 배치합니다.');
      let lastXrTime = 0;
      renderer.setAnimationLoop((time, frame) => {
        if (!frame) return;
        const reference = renderer.xr.getReferenceSpace();
        if (!reference) return;
        const viewerPose = frame.getViewerPose(reference);
        if (!viewerPose) {
          automaticPlacement.update(time, null);
          reticle.visible = false;
          if (!trackingLost) { trackingLost = true; message('공간 추적을 기다리는 중입니다. 주변을 천천히 살펴보세요.'); }
          return;
        }
        if (trackingLost) { trackingLost = false; message('공간 추적이 다시 연결되었습니다.'); }
        const viewTransform = viewerPose.transform;
        viewerPosition.set(viewTransform.position.x, viewTransform.position.y, viewTransform.position.z);
        viewerRotation.set(viewTransform.orientation.x, viewTransform.orientation.y, viewTransform.orientation.z, viewTransform.orientation.w);
        direction.set(0, 0, -1).applyQuaternion(viewerRotation);
        if (viewerPose.emulatedPosition && !emulatedNotified) {
          emulatedNotified = true;
          message('위치 추적이 추정 모드입니다. 실제 공간 고정이 불안정할 수 있습니다.');
        }
        let pose = null;
        if (hitSource) {
          try {
            for (const hit of frame.getHitTestResults(hitSource)) {
              const candidate = hit.getPose(reference);
              if (candidate) { pose = candidate; break; }
            }
          } catch (error) {
            console.warn('표면 탐색 중단 · 카메라 방향 배치 유지:', error);
            hitSource.cancel(); hitSource = null;
            message('표면 탐색이 중단되어 카메라 방향 기준 배치를 사용합니다.');
          }
        }
        reticle.visible = !!pose;
        if (pose) reticle.matrix.copy(hitMatrix.fromArray(pose.transform.matrix));
        const forward = automaticPlacement.update(time, viewTransform);
        if (forward) placeCharacter(forward, '카메라 방향 기준 가상 거리 배치');
        if (placement) {
          if (anchorRequested) {
            anchorRequested = false;
            if (typeof frame.createAnchor === 'function') {
              try {
                const transform = new XRRigidTransform({ x: placement.x, y: placement.y, z: placement.z });
                const requestedVersion = placementVersion;
                frame.createAnchor(transform, reference).then(anchor => {
                  if (session !== activeSession || placementVersion !== requestedVersion) { anchor.delete(); return; }
                  xrAnchor = anchor;
                  message(`${placementMethod} · 공간 앵커 사용 중.`);
                }).catch(error => {
                  console.warn('공간 앵커 생성 실패:', error);
                  if (session === activeSession && placementVersion === requestedVersion) message(`${placementMethod} · 앵커 미지원, 로컬 좌표가 흔들릴 수 있습니다.`);
                });
              } catch (error) {
                console.warn('공간 앵커 생성 실패:', error);
                message(`${placementMethod} · 앵커 생성 실패, 로컬 좌표가 흔들릴 수 있습니다.`);
              }
            } else message(`${placementMethod} · 앵커 미지원, 로컬 좌표가 흔들릴 수 있습니다.`);
          }
          if (xrAnchor) {
            const anchorPose = frame.getPose(xrAnchor.anchorSpace, reference);
            if (anchorPose) {
              placement.set(anchorPose.transform.position.x, anchorPose.transform.position.y, anchorPose.transform.position.z);
              if (anchorLost) { anchorLost = false; message('공간 앵커 추적이 다시 연결되었습니다.'); }
            } else if (!anchorLost) {
              anchorLost = true;
              message('공간 앵커 추적이 일시 중단됐습니다. 주변을 천천히 살펴보세요.');
            }
          }
          toGhost.copy(placement); toGhost.y += 1; toGhost.sub(viewerPosition);
          const distance = toGhost.length(), watching = direction.dot(toGhost.normalize()) > .94;
          const lit = getState().torch && watching;
          const dt = lastXrTime ? Math.min((time - lastXrTime) / 1000, .1) : 0;
          lastXrTime = time;
          const visual = updateHorror(dt, { aiming: lit, watching, proximity: THREE.MathUtils.clamp(1 - distance / 6, 0, 1), xr: true });
          const motion = reducedMotion.matches ? 0 : 1;
          ghost.position.copy(placement);
          ghost.position.x += Math.sin(time * .0007) * .04 * motion;
          ghost.position.y += Math.sin(time * .002) * .02 * motion;
          if (visual.phase === 'approach' && effects && motion) {
            const progress = 1 - horror.timer / 1.1;
            ghost.position.lerp(viewerPosition, progress * .8);
          }
          const progress = visual.phase === 'approach' ? 1 - horror.timer / 1.1 : visual.phase === 'flee' ? horror.timer / .65 : 0;
          const spritePhase = visual.phase === 'approach' && !effects ? 'lurking' : visual.phase;
          updateGhostModel(ghost, { phase: spritePhase, reveal: visual.reveal, proximity: horror.proximity, progress, visible: visual.visible, motion, time });
          if (xrCustomer) { xrCustomer.position.copy(placement); xrCustomer.visible = !visual.visible; }
          flashlight.position.copy(viewerPosition);
          flashlight.target.position.copy(placement).add(new THREE.Vector3(0, 1, 0));
          flashlight.target.updateMatrixWorld();
          flashlight.intensity = lit ? 4 : 0;
          ambient.intensity = visual.visible && effects ? .75 : 1.1;
        }
        renderer.render(xrScene, xrCamera);
      });
    } catch (error) {
      xrFailure = error;
      console.warn('WebXR 시작 실패:', error);
      if (activeSession && session === activeSession) {
        try { await activeSession.end(); } catch (endError) { console.error('AR 세션 종료 실패:', endError); endSessionUi(); }
      }
      el['mobile-camera'].classList.remove('xr-active');
    } finally {
      xrStarting = false;
      if (!session) void restoreAfterXr();
    }
  }
  async function close() {
    closed = true;
    generation++;
    window.removeEventListener('deviceorientation', onOrientation);
    orientation = null; orientationBase = null; orientationWatching = null;
    photo = null; el['mobile-photo'].removeAttribute('src'); el['mobile-photo-info'].textContent = '촬영된 사진 없음'; showPhoto(false);
    if (customerRenderer) {
      customerRenderer.dispose();
      customerRenderer = null; customerScene = null; customerCamera = null; customerModel = null; customerKey = null;
    }
    customerRendererFailed = false;
    lastCustomerRender = 0;
    clearInterval(clockTimer); clockTimer = null;
    stopCamera();
    if (session) {
      try { await session.end(); } catch (error) { console.error('AR 세션 종료 실패:', error); endSessionUi(); }
    }
    el['mobile-camera'].hidden = true;
  }
  function open(nextMode = 'cctv', start = false) {
    if (!getState().started || getState().over) return;
    closed = false;
    el['mobile-camera'].hidden = false;
    window.addEventListener('deviceorientation', onOrientation);
    const updateClock = () => { el['mobile-time'].textContent = `CAM · ${new Date().toLocaleTimeString('ko-KR', { hour12: false })}`; };
    updateClock(); clearInterval(clockTimer); clockTimer = setInterval(updateClock, 1000);
    setMode(nextMode);
    message('카메라 시작을 누르고 권한을 허용한 뒤 주변을 천천히 살펴보세요. HTTPS가 필요합니다.');
    if (start) void startCamera();
  }
  entry.addEventListener('click', () => open());
  el['mobile-start'].addEventListener('click', startCamera);
  el['mobile-switch'].addEventListener('click', () => {
    const current = camera.track?.getSettings?.().facingMode || camera.facingMode;
    void switchCamera({ facingMode: current === 'user' ? 'environment' : 'user' });
  });
  el['mobile-devices'].addEventListener('change', () => {
    if (el['mobile-devices'].value) void switchCamera({ deviceId: el['mobile-devices'].value, facingMode: camera.facingMode });
  });
  el['mobile-capture'].addEventListener('click', capturePhoto);
  el['mobile-retake'].addEventListener('click', () => { showPhoto(false); message('다시 촬영할 준비가 되었습니다.'); });
  el['mobile-review'].addEventListener('click', () => {
    if (!photo) { message('먼저 화면을 촬영하세요.'); return; }
    showPhoto(el['mobile-photo'].hidden);
  });
  el['mobile-cctv'].addEventListener('click', async () => {
    if (session) { message('먼저 AR 세션을 종료하세요.'); return; }
    if (!getState().cctv) toggleCctv();
    setMode('cctv');
    await startCamera();
  });
  el['mobile-torch'].addEventListener('click', async () => {
    const wasOn = getState().torch;
    if (!getState().torch) toggleTorch();
    else if (mode === 'torch') toggleTorch();
    const closer = wasOn && !getState().torch && horror.torchOff();
    await updateTorch();
    if (closer && !closed) { onInteract(); message(`${el['mobile-message'].textContent} 게임 이벤트 · 어둠 속 형체가 가까워졌습니다.`); }
    if (!session && !camera.track) await startCamera();
  });
  el['mobile-ar-start'].addEventListener('click', startXr);
  el['mobile-stop'].addEventListener('click', async () => {
    if (session) {
      try { await session.end(); } catch (error) { message(`AR 종료 실패: ${errorMessage(error)}`); }
    } else { generation++; stopCamera(); }
  });
  el['mobile-back'].addEventListener('click', close);
  el['mobile-effects'].addEventListener('click', () => {
    effects = !effects;
    el['mobile-effects'].setAttribute('aria-pressed', String(effects));
    el['mobile-effects'].textContent = effects ? '공포 연출 ON' : '공포 연출 OFF';
    if (!effects) { stopDrone(); el['mobile-fx'].classList.remove('active', 'approach'); }
  });
  el['mobile-camera-ui'].addEventListener('beforexrselect', event => event.preventDefault());
  const aimBeam = event => {
    if (mode !== 'torch' || !getState().torch || session) return;
    beamX = event.clientX / innerWidth; beamY = event.clientY / innerHeight;
    el['mobile-beam'].style.setProperty('--beam-x', `${beamX * 100}%`);
    el['mobile-beam'].style.setProperty('--beam-y', `${beamY * 100}%`);
  };
  function moveBeam(x, y, dt) {
    if (mode !== 'torch' || !getState().torch || session) return;
    beamX = THREE.MathUtils.clamp(beamX + x * dt * .7, 0, 1);
    beamY = THREE.MathUtils.clamp(beamY + y * dt * .7, 0, 1);
    el['mobile-beam'].style.setProperty('--beam-x', `${beamX * 100}%`);
    el['mobile-beam'].style.setProperty('--beam-y', `${beamY * 100}%`);
  }
  function focusControl(step) {
    const controls = [...el['mobile-controls'].querySelectorAll('button, select')].filter(control => !control.disabled);
    if (!controls.length) return;
    const index = controls.indexOf(document.activeElement);
    controls[(index < 0 ? 0 : (index + step + controls.length) % controls.length)].focus();
  }
  el['mobile-camera'].addEventListener('pointerdown', aimBeam, { passive: true });
  el['mobile-camera'].addEventListener('pointermove', aimBeam, { passive: true });
  if (navigator.xr?.isSessionSupported) {
    navigator.xr.isSessionSupported('immersive-ar').then(value => {
      supported = value;
      el['mobile-support'].textContent = value ? 'WebXR AR 지원 · 평면 인식은 기기 권한 필요' : 'WebXR 미지원 · 2D 카메라 오버레이';
    }).catch(error => {
      el['mobile-support'].textContent = `WebXR 지원 확인 실패 · 2D 오버레이 사용: ${errorMessage(error)}`;
    });
  } else el['mobile-support'].textContent = 'WebXR 미지원 · 2D 카메라 오버레이';
  window.addEventListener('pagehide', close);
  return {
    isOpen: () => !closed,
    open,
    close,
    capture: capturePhoto,
    moveBeam,
    focusControl,
    activateControl() {
      if (el['mobile-camera-ui'].contains(document.activeElement) && document.activeElement.tagName === 'BUTTON') document.activeElement.click();
      else focusControl(1);
    },
    selectCctv() { el['mobile-cctv'].click(); },
    clearClue() { clue = null; horror.reset(false); orientationBase = null; stopHorrorLoop(); showClue(); },
    ghostEvent(data) {
      if (clue?.visit === data.visit) return;
      clue = data; horror.reset(true); orientationBase = null; showClue(); onEvent(); startHorrorLoop();
      if (!closed) message('CCTV 게임 이벤트: 귀신 출현 신호가 포착되었습니다.');
    }
  };
}
