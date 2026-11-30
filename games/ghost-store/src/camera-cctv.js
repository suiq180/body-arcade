import { CameraManager } from './camera-manager.js';
import { loadPersonDetector } from './person-detection.js';
import { cctvDeadline } from './cctv-rules.js';
import { createCameraCharacters } from './camera-characters.js';
import { cameraOverlayRect } from './camera-overlay.js';
import './remote-control.css';

const app = document.getElementById('app');
app.innerHTML = `
  <main id="remote">
    <button id="open-cctv" type="button" disabled>CCTV</button>
    <form id="camera-pair">
      <label for="camera-code">PC 연결 코드</label>
      <input id="camera-code" inputmode="numeric" pattern="[0-9]{8}" maxlength="8" required autocomplete="off">
      <button type="submit">연결</button>
      <span id="pair-status" role="status"></span>
    </form>
    <section id="remote-monitor" class="camera-monitor" hidden aria-label="카메라 탐지 화면">
      <video id="remote-video" autoplay muted playsinline></video>
      <div id="person-detection" hidden>
        <canvas id="camera-person" aria-label="게임 사람 캐릭터" hidden></canvas>
        <img id="camera-ghost" alt="게임 귀신 캐릭터" hidden>
      </div>
      <div id="camera-info">
        <p id="camera-status" role="status">카메라 연결 중…</p>
        <small>손님 판별은 PC 게임 상태 기준</small>
      </div>
      <button id="close-cctv" type="button">닫기</button>
    </section>
  </main>`;
const $ = id => document.getElementById(id);
const video = $('remote-video');
const camera = new CameraManager(video, () => {
  closeCamera('카메라 연결이 종료되었습니다. 다시 시도하세요.');
}, { facingMode: 'environment', preferTorchCamera: false });
let active = false, generation = 0, detectorSession = null, personBox = null, lostTimer = null;
let detector = null, detectorPromise = null, characters = null, charactersPromise = null, detectionPending = Promise.resolve(), pageClosed = false, preparationError = '', characterRenderingError = '';
let code = new URLSearchParams(location.search).get('code') || '';
if (!/^\d{8}$/.test(code)) code = '';
let controllerId = null, pollTimer = null, polling = false, pairGeneration = 0, ghostTimer = null, lastPollError = '';
let latestState = null, knownEpoch = null, lastStateAt = 0, lastVisitor = '', shownVisitor = '', cameraTimer = null, cameraStartedAt = null, cameraDeadline = 0, openAfterPairing = false;
if (code) $('camera-code').value = code;

function hidePerson() {
  clearTimeout(lostTimer); lostTimer = null;
  personBox = null;
  $('person-detection').hidden = true;
}
function positionPerson() {
  if (!personBox) return false;
  const { bbox, sourceWidth, sourceHeight } = personBox;
  const rect = cameraOverlayRect(bbox, sourceWidth, sourceHeight, $('remote-monitor').clientWidth, $('remote-monitor').clientHeight);
  const marker = $('person-detection');
  if (!rect) { marker.hidden = true; return false; }
  Object.assign(marker.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
  marker.hidden = false;
  return true;
}
function showPerson(detection, sourceWidth, sourceHeight) {
  const visitor = latestState?.visitor;
  if (!active || !visitor?.present) { hidePerson(); return; }
  if (!detection) return;
  if (visitor.kind === 'person' && characterRenderingError) return;
  const key = `${visitor.epoch}:${visitor.round}`;
  if (key !== lastVisitor) return;
  if (key === shownVisitor && !ghostTimer) return;
  personBox = { bbox: detection.bbox, sourceWidth, sourceHeight };
  if (!positionPerson()) {
    console.warn('카메라 인식 좌표를 표시할 수 없습니다:', detection.bbox);
    personBox = null;
    return;
  }
  if (key !== shownVisitor) {
    shownVisitor = key;
    $('camera-person').hidden = visitor.kind !== 'person';
    $('camera-ghost').hidden = visitor.kind !== 'ghost';
    clearTimeout(ghostTimer);
    ghostTimer = setTimeout(hideGhost, 3000);
    console.debug('CCTV 캐릭터 표시:', key, visitor.kind, detection.bbox);
  }
  clearTimeout(lostTimer);
  lostTimer = setTimeout(() => {
    console.debug('CCTV 인식 대상 이탈:', key);
    hidePerson();
  }, 1500);
}
function stopDetection() {
  const session = detectorSession;
  detectorSession = null;
  hidePerson();
  if (!session) return;
  session.stopped = true;
  clearTimeout(session.timer);
}
async function detectFrame(session) {
  if (session.stopped) return;
  let failed = false;
  session.busy = true;
  try {
    if (video.readyState >= 2 && video.videoWidth && video.videoHeight) {
      const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
      const width = Math.max(1, Math.round(video.videoWidth * scale));
      const height = Math.max(1, Math.round(video.videoHeight * scale));
      const frameVisitor = lastVisitor;
      session.canvas.width = width; session.canvas.height = height;
      session.context.drawImage(video, 0, 0, width, height);
      const result = detectionPending.then(() => detector.detect(session.canvas));
      detectionPending = result.then(() => undefined, () => undefined);
      const person = await result;
      if (!session.stopped) {
        session.failures = 0;
        if (frameVisitor !== lastVisitor) return;
        $('camera-status').textContent = !latestState
          ? 'PC 연결 재시도 중 · 손님 정보를 기다립니다.'
          : characterRenderingError && latestState.visitor?.kind === 'person'
          ? characterRenderingError
          : person
          ? latestState?.visitor?.present ? '게임 손님 정보와 카메라 위치를 연결했습니다.' : 'PC 게임의 손님을 기다리는 중입니다.'
          : personBox ? '인식이 잠시 끊겨 이전 위치를 유지합니다.' : '인식되지 않았습니다. 노트북 손님을 화면에 크게 비춰 주세요.';
        showPerson(person, width, height);
      }
    }
  } catch (error) {
    if (!session.stopped) {
      session.failures++;
      failed = session.failures >= 3;
      console.error(`사람 감지 실패 (${session.failures}/3):`, error);
      $('camera-status').textContent = failed
        ? '사람 감지에 실패했습니다. 닫은 후 다시 시도하세요.'
        : '사람 감지 오류 · 다시 시도 중…';
    }
  } finally {
    session.busy = false;
    if (!session.stopped && !failed) session.timer = setTimeout(() => { void detectFrame(session); }, 500);
  }
}
function startDetection() {
  const session = { canvas: null, context: null, busy: false, stopped: false, timer: null, failures: 0 };
  detectorSession = session;
  try {
    session.canvas = document.createElement('canvas');
    session.context = session.canvas.getContext('2d');
    if (!session.context) throw new Error('사람 감지용 화면을 만들 수 없습니다.');
    $('camera-status').textContent = '노트북 손님을 카메라로 비춰 주세요.';
    void detectFrame(session);
  } catch (error) {
    if (!session.stopped) {
      console.error('사람 감지 시작 실패:', error);
      $('camera-status').textContent = '사람 감지를 시작하지 못했습니다.';
    }
  }
}
function hideGhost() {
  if (ghostTimer) console.debug('CCTV 캐릭터 표시 종료:', shownVisitor);
  clearTimeout(ghostTimer);
  ghostTimer = null;
  hidePerson();
}
function showVisitor(state) {
  const visitor = state?.visitor;
  const key = visitor?.present ? `${visitor.epoch}:${visitor.round}` : '';
  if (key !== lastVisitor) {
    hideGhost(); lastVisitor = key;
    if (key) console.debug('CCTV 게임 손님 수신:', key, visitor.kind);
  }
}
function updateCameraDeadline(round) {
  const deadline = cctvDeadline(cameraStartedAt, round);
  if (deadline === null) return;
  if (cameraDeadline && deadline >= cameraDeadline) return;
  cameraDeadline = deadline;
  clearTimeout(cameraTimer);
  cameraTimer = setTimeout(() => closeCamera('CCTV 사용 시간이 종료되었습니다.'), Math.max(0, deadline - performance.now()));
}
async function pollGhost() {
  if (!code || polling) return;
  if (!controllerId) {
    if (!crypto.randomUUID) { $('pair-status').textContent = '보안 연결에서만 PC에 연결할 수 있습니다.'; return; }
    controllerId = crypto.randomUUID();
  }
  polling = true;
  const requestedCode = code, current = pairGeneration;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetch(`/__game_remote/controller/${requestedCode}/state?watch=0`, {
      cache: 'no-store', headers: { 'X-Controller-Id': controllerId }, signal: controller.signal
    });
    if (!response.ok) throw Object.assign(new Error(`서버 응답 ${response.status}`), { status: response.status });
    const data = await response.json();
    if (current !== pairGeneration || requestedCode !== code) return;
    lastPollError = '';
    $('pair-status').textContent = data.hostConnected
      ? preparationError || (detector && characters ? 'PC 연결됨 · CCTV 준비 완료' : 'PC 연결됨 · 인식 모델과 캐릭터 준비 중…')
      : 'PC 연결 대기 중';
    if (!data.hostConnected || !data.state?.visitor) {
      latestState = null;
      $('open-cctv').disabled = true;
      if (active) closeCamera('PC 연결이 끊겼습니다. 다시 연결하세요.');
      return;
    }
    const state = data.state;
    if (knownEpoch !== null && knownEpoch !== state.visitor.epoch) {
      shownVisitor = ''; lastVisitor = ''; hideGhost();
      if (active) closeCamera('게임이 재시작되었습니다. CCTV를 다시 여세요.');
    }
    knownEpoch = state.visitor.epoch;
    latestState = state; lastStateAt = performance.now();
    $('open-cctv').disabled = !detector || !characters;
    if (openAfterPairing && detector && characters) {
      openAfterPairing = false;
      void openCamera();
    }
    showVisitor(state);
    if (active) updateCameraDeadline(state.round);
  } catch (error) {
    if (current === pairGeneration) {
      if (lastPollError !== error.message) console.error('PC 게임 이벤트 연결 실패:', error);
      lastPollError = error.message;
      latestState = null;
      $('open-cctv').disabled = true;
      if (active) {
        hidePerson();
        $('camera-status').textContent = 'PC 연결 재시도 중 · 손님 정보를 기다립니다.';
      }
      $('pair-status').textContent = error.status === 404 ? '코드를 확인하거나 PC에서 새 코드를 받으세요.' :
        error.status === 409 ? '다른 휴대폰이 연결되어 있습니다.' : 'PC 연결 실패 · 재시도 중';
    }
  } finally {
    clearTimeout(timeout);
    polling = false;
    if (current !== pairGeneration) void pollGhost();
  }
}
function beginPolling() {
  clearInterval(pollTimer);
  if (!code) return;
  void pollGhost();
  pollTimer = setInterval(pollGhost, 500);
}
function closeCamera(message = '') {
  if (active) console.debug('CCTV 종료 및 카메라 자원 정리');
  active = false; generation++;
  clearTimeout(cameraTimer); cameraTimer = null; cameraDeadline = 0; cameraStartedAt = null;
  hideGhost(); stopDetection(); camera.stop(); shownVisitor = '';
  $('remote-monitor').hidden = true;
  $('open-cctv').hidden = false;
  $('camera-pair').hidden = false;
  $('open-cctv').disabled = !latestState || !detector || !characters;
  if (message) $('pair-status').textContent = message;
}
async function openCamera() {
  if (active) return;
  if (!latestState || performance.now() - lastStateAt > 2000) {
    $('pair-status').textContent = '먼저 PC 연결 코드를 입력하고 연결해 주세요.';
    return;
  }
  active = true;
  const current = ++generation;
  $('open-cctv').disabled = true;
  $('open-cctv').hidden = true;
  $('camera-pair').hidden = true;
  $('remote-monitor').hidden = false;
  $('camera-status').textContent = '후면 카메라 권한을 확인하고 있습니다.';
  try {
    await camera.start();
    if (!active || current !== generation) return;
    console.debug('CCTV 카메라 준비:', video.videoWidth, video.videoHeight);
    cameraStartedAt = performance.now();
    updateCameraDeadline(latestState.round);
    showVisitor(latestState);
    startDetection();
  } catch (error) {
    if (active && current === generation) {
      console.error('카메라 시작 실패:', error);
      $('camera-status').textContent = error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError'
        ? '카메라 권한이 거부되었습니다. 브라우저 설정에서 허용한 후 다시 시도하세요.'
        : `카메라 시작 실패: ${error.message}`;
    }
  } finally { $('open-cctv').disabled = !latestState || !detector || !characters; }
}
$('open-cctv').addEventListener('click', () => { void openCamera(); });
$('camera-pair').addEventListener('submit', async event => {
  event.preventDefault();
  if (!$('camera-code').reportValidity()) return;
  if (code !== $('camera-code').value) { shownVisitor = ''; lastVisitor = ''; knownEpoch = null; }
  latestState = null;
  openAfterPairing = true;
  code = $('camera-code').value; pairGeneration++;
  hideGhost();
  $('pair-status').textContent = 'PC 연결 중…';
  preparationError = '';
  beginPolling();
  try {
    if (!detectorPromise) detectorPromise = loadPersonDetector().then(value => {
      if (pageClosed) value.dispose(); else detector = value;
      return value;
    }).catch(error => { detectorPromise = null; throw error; });
    if (!charactersPromise) charactersPromise = createCameraCharacters($('camera-person'), $('camera-ghost'), error => {
      characterRenderingError = error ? '사람 캐릭터 화면 오류 · 복구를 기다립니다.' : '';
      if (error) {
        console.error('CCTV 캐릭터 렌더링 오류:', error);
        if (latestState?.visitor?.kind === 'person') hidePerson();
        if (active) $('camera-status').textContent = characterRenderingError;
      } else console.debug('CCTV 캐릭터 화면 복구 완료');
    }).then(value => {
      if (pageClosed) value.dispose(); else characters = value;
      return value;
    }).catch(error => { charactersPromise = null; throw error; });
    await Promise.all([detectorPromise, charactersPromise]);
    if (pageClosed) return;
    $('open-cctv').disabled = !latestState;
    if (latestState) {
      $('pair-status').textContent = 'PC 연결됨 · CCTV 준비 완료';
      if (openAfterPairing) { openAfterPairing = false; void openCamera(); }
    }
  } catch (error) {
    console.error('카메라 캐릭터 준비 실패:', error);
    openAfterPairing = false;
    preparationError = '인식 모델 또는 캐릭터를 불러오지 못했습니다. 연결을 다시 시도하세요.';
    $('pair-status').textContent = preparationError;
  }
});
$('close-cctv').addEventListener('click', () => closeCamera());
window.addEventListener('resize', positionPerson);
window.addEventListener('pagehide', () => {
  pageClosed = true;
  closeCamera(); clearInterval(pollTimer); pairGeneration++;
  void detectionPending.then(() => detector?.dispose());
  characters?.dispose();
});
