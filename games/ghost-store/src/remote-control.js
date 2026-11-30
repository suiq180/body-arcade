import './remote-control.css';

const app = document.getElementById('app');
app.innerHTML = `
  <main id="remote">
    <button id="open-cctv" type="button">CCTV</button>
    <form id="remote-pair" hidden>
      <label for="remote-code">PC 연결 코드</label>
      <input id="remote-code" inputmode="numeric" pattern="[0-9]{8}" maxlength="8" required autocomplete="off">
      <button type="submit">연결</button>
      <button id="cancel-pair" type="button">취소</button>
    </form>
    <section id="remote-monitor" hidden aria-label="CCTV">
      <img id="remote-frame" alt="CCTV 영상">
      <p id="remote-status" role="status"></p>
      <button id="close-cctv" type="button">닫기</button>
    </section>
  </main>`;
const $ = id => document.getElementById(id);
const controllerId = crypto.randomUUID();
let code = new URLSearchParams(location.search).get('code') || '';
if (!/^\d{8}$/.test(code)) code = '';
let watching = false, timer = null, busy = false, loading = false, imageUrl = '', frameId = 0, generation = 0, expiryTimer = null, lastError = '';
const api = () => `/__game_remote/controller/${code}/`;

async function request(path, format = 'json') {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetch(api() + path, { cache: 'no-store', headers: { 'X-Controller-Id': controllerId }, signal: controller.signal });
    if (!response.ok) throw Object.assign(new Error(`서버 응답 ${response.status}`), { status: response.status });
    return await response[format]();
  } finally { clearTimeout(timeout); }
}
function clearFrame() {
  clearTimeout(expiryTimer);
  $('remote-frame').removeAttribute('src');
  if (imageUrl) URL.revokeObjectURL(imageUrl);
  imageUrl = ''; frameId = 0;
}
async function loadFrame(id, validUntil, current) {
  loading = true;
  let next = '';
  try {
    const blob = await request(`frame?id=${id}`, 'blob');
    if (current !== generation || !watching || Date.now() >= validUntil) return;
    next = URL.createObjectURL(blob);
    const image = new Image();
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => { image.src = ''; reject(new Error('영상 로딩 시간 초과')); }, 4000);
      image.onload = () => { clearTimeout(timeout); resolve(); };
      image.onerror = () => { clearTimeout(timeout); reject(new Error('영상 디코딩 실패')); };
      image.src = next;
    });
    if (current !== generation || !watching || Date.now() >= validUntil) return;
    clearFrame();
    $('remote-frame').src = next; imageUrl = next; next = ''; frameId = id;
    $('remote-status').textContent = '';
    expiryTimer = setTimeout(() => { clearFrame(); if (watching) $('remote-status').textContent = '영상 연결 중…'; }, Math.max(0, validUntil - Date.now()));
  } catch (error) {
    if (current === generation && error.status !== 409) {
      console.error('CCTV 영상 로딩 실패:', error);
      $('remote-status').textContent = '영상 연결 실패 · 재시도 중';
    }
  } finally { if (next) URL.revokeObjectURL(next); loading = false; }
}
async function poll() {
  if (!code || busy) return;
  busy = true;
  const current = generation, requestedWatch = watching, requestedAt = Date.now();
  try {
    const data = await request(`state?watch=${requestedWatch ? 1 : 0}`);
    if (current !== generation) return;
    lastError = '';
    if (!data.hostConnected || !data.state?.playing) {
      clearFrame();
      if (watching) $('remote-status').textContent = data.hostConnected ? 'PC 게임 시작 대기 중' : 'PC 연결 끊김 · 재연결 중';
    } else if (watching && data.frameId && data.frameValidMs > 0 && data.frameId !== frameId && !loading) {
      void loadFrame(data.frameId, requestedAt + data.frameValidMs, current);
    }
  } catch (error) {
    if (current === generation) {
      if (lastError !== error.message) console.error('CCTV 연결 실패:', error);
      lastError = error.message; clearFrame();
      if (watching) $('remote-status').textContent = error.status === 404 ? '연결 만료 · PC의 새 코드를 입력하세요' :
        error.status === 409 ? '다른 휴대폰 연결 중' : '연결 실패 · 재시도 중';
      if (error.status === 404) { code = ''; watching = false; $('remote-monitor').hidden = true; $('remote-pair').hidden = false; }
    }
  } finally {
    busy = false;
    if (code && requestedWatch !== watching) void poll();
  }
}
function openMonitor() {
  watching = true; generation++;
  $('open-cctv').hidden = true; $('remote-pair').hidden = true; $('remote-monitor').hidden = false;
  $('remote-status').textContent = '영상 연결 중…';
  clearInterval(timer); void poll(); timer = setInterval(poll, 300);
}
$('open-cctv').addEventListener('click', () => {
  if (code) openMonitor();
  else { $('open-cctv').hidden = true; $('remote-pair').hidden = false; $('remote-code').focus(); }
});
$('remote-pair').addEventListener('submit', event => {
  event.preventDefault();
  if (!$('remote-code').reportValidity()) return;
  code = $('remote-code').value; openMonitor();
});
$('cancel-pair').addEventListener('click', () => { $('remote-pair').hidden = true; $('open-cctv').hidden = false; });
$('close-cctv').addEventListener('click', () => {
  watching = false; generation++; clearFrame();
  $('remote-monitor').hidden = true; $('open-cctv').hidden = false;
  void poll();
});
window.addEventListener('pagehide', () => { watching = false; generation++; clearInterval(timer); clearFrame(); void poll(); });
window.addEventListener('pageshow', event => { if (event.persisted && code) { watching = false; void poll(); timer = setInterval(poll, 300); } });
