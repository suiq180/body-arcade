// 부스 대기화면 (어트랙트 모드)
// 주소 끝에 ?booth 를 붙여 열면 켜진다 → https://minimode.netlify.app/?booth
//   - 처음 열면 홍보 영상이 화면 가득 무한 반복된다
//   - 마우스·키보드·터치·게임패드(아케이드 스틱) 아무 입력이나 들어오면 영상이 닫히고 허브가 나온다
//   - 클릭·키 입력이 들어올 때마다 전체화면이 아니면 다시 전체화면으로 바꾼다
//     (브라우저 보안상 입력이 있어야만 가능 → Esc로 풀려도 다음 클릭 때 다시 켜짐)
//   - 허브에서 한동안 아무도 만지지 않으면 다시 영상으로 돌아간다
//   - 게임·장치 준비 화면에서는 돌아가지 않는다 (카메라 게임은 가만히 서 있기도 하므로)
// ?booth 없이 열면 평소 사이트와 같고, 허브 왼쪽 아래 「▶ 홍보 영상」 버튼으로만 영상을 띄울 수 있다.
// (부스 모드에서도 이 버튼으로 언제든 바로 영상을 띄울 수 있다)

import { enterFullscreen } from './fullscreen';

/** 조절 수치 (CLAUDE.md 9장) */
export const ATTRACT_CONFIG = {
  /** 영상 파일 (public/ 기준) */
  videoSrc: '/attract/booth.mp4',
  /** 허브에서 이만큼(초) 아무 입력이 없으면 대기화면으로 */
  idleSec: 120,
  /** 입력이 들어올 때 전체화면으로 바꿀지 */
  keepFullscreen: true,
  /** 영상 아래 안내 문구 (빈 문자열이면 숨김) */
  prompt: '아무 버튼이나 눌러 시작하세요',
  /** 허브 구석 영상 버튼 문구 */
  buttonLabel: '▶ 홍보 영상',
  /** 영상이 닫힌 직후 같은 입력이 아래 화면을 누르지 않게 막는 시간(ms) */
  swallowMs: 400,
  /** 게임패드 확인 간격(ms) */
  padPollMs: 120,
  /** 게임패드 축을 이만큼 넘게 기울이면 입력으로 본다 */
  padAxisThreshold: 0.5,
} as const;

/** ?booth 로 열었는지 */
export function isBoothMode(): boolean {
  return new URLSearchParams(location.search).has('booth');
}

/** 지금 화면이 허브인지 (게임·장치 준비 화면이 아님) */
function onHub(): boolean {
  const kind = location.hash.split('/')[1];
  return kind !== 'play' && kind !== 'setup';
}

export function mountAttract(opts: { booth: boolean }): void {
  const { booth } = opts;
  const cfg = ATTRACT_CONFIG;

  const layer = document.createElement('div');
  layer.className = 'attract';
  layer.setAttribute('role', 'button');
  layer.setAttribute('aria-label', cfg.prompt || '시작하기');
  layer.innerHTML = `
    <video class="attract-video" muted loop playsinline preload="none"></video>
    ${cfg.prompt ? '<div class="attract-prompt"></div>' : ''}
  `;
  const video = layer.querySelector<HTMLVideoElement>('video')!;
  const prompt = layer.querySelector<HTMLElement>('.attract-prompt');
  if (prompt) prompt.textContent = cfg.prompt;
  document.body.appendChild(layer);

  // 허브 구석 버튼 (게임·장치 준비 화면에서는 숨김)
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'attract-btn';
  btn.textContent = cfg.buttonLabel;
  btn.setAttribute('aria-label', '홍보 영상 보기');
  document.body.appendChild(btn);
  const syncBtn = (): void => { btn.hidden = !onHub(); };
  syncBtn();

  let shown = false;
  let lastInput = performance.now();
  let swallowUntil = 0;
  let padPrev = '';

  const play = (): void => { video.play().catch(() => { /* 자동재생이 막혀도 다음 입력 때 다시 */ }); };
  // 혹시 영상이 멈추면 다시 튼다 (탭 전환·절전 복귀 등)
  video.addEventListener('pause', () => { if (shown) setTimeout(play, 300); });

  const show = (): void => {
    if (shown) return;
    shown = true;
    window.scrollTo(0, 0);
    if (!video.src) { video.preload = 'auto'; video.src = cfg.videoSrc; } // 처음 띄울 때만 영상을 받는다
    layer.classList.add('on');
    document.body.classList.add('attract-on');
    video.currentTime = 0;
    play();
  };

  const hide = (): void => {
    if (!shown) return;
    shown = false;
    layer.classList.remove('on');
    document.body.classList.remove('attract-on');
    video.pause();
    swallowUntil = performance.now() + cfg.swallowMs;
  };

  /** 사람 입력이 들어왔을 때 */
  const onInput = (e?: Event): void => {
    lastInput = performance.now();
    // 클릭·키 입력 처리 중일 때만 브라우저가 전체화면을 허락한다 (게임패드는 안 됨)
    if (booth && cfg.keepFullscreen && e && (e.type === 'pointerdown' || (e.type === 'keydown' && (e as KeyboardEvent).key !== 'Escape'))) {
      enterFullscreen();
    }
    if (shown) {
      e?.preventDefault();
      e?.stopPropagation();
      hide();
      return;
    }
    // 영상을 닫은 직후의 같은 입력(클릭의 뒷부분 등)이 카드를 누르지 않게
    if (e && performance.now() < swallowUntil && e.type !== 'pointermove') {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  // 캡처 단계에서 먼저 받아, 영상이 떠 있을 땐 아래 화면으로 넘기지 않는다
  const listenOpts = { capture: true, passive: false } as const;
  for (const type of ['pointerdown', 'click', 'keydown', 'touchstart', 'wheel'] as const) {
    window.addEventListener(type, onInput, listenOpts);
  }
  // 마우스 이동은 대기 시간만 초기화 (영상은 닫지 않음 — 살짝 스친 것만으로 닫히지 않게)
  window.addEventListener('pointermove', () => { if (!shown) lastInput = performance.now(); }, { passive: true });

  // 게임패드(아케이드 스틱): 버튼이나 레버가 바뀌면 입력으로 본다
  const padState = (): string => {
    const pads = navigator.getGamepads?.() ?? [];
    let s = '';
    for (const p of pads) {
      if (!p) continue;
      s += p.buttons.map((b) => (b.pressed ? '1' : '0')).join('');
      s += p.axes.map((a) => (Math.abs(a) > cfg.padAxisThreshold ? (a > 0 ? '+' : '-') : '0')).join('');
      s += '|';
    }
    return s;
  };
  const active = /[1+-]/; // 눌린 버튼·기운 축이 하나라도 있는지
  setInterval(() => {
    const now = padState();
    if (now !== padPrev && active.test(now)) onInput();
    padPrev = now;

    // 허브에서 오래 아무도 안 만지면 대기화면으로
    if (booth && !shown && onHub() && performance.now() - lastInput > cfg.idleSec * 1000) show();
  }, cfg.padPollMs);

  // 게임으로 들어가면 대기 시간 초기화 (나와서 바로 영상이 뜨지 않게)
  window.addEventListener('hashchange', () => { lastInput = performance.now(); syncBtn(); });

  // 버튼: 누르면 바로 영상 (이 클릭은 위의 입력 처리를 먼저 거치므로 영상이 곧바로 닫히지 않는다)
  btn.addEventListener('click', () => { lastInput = performance.now(); show(); });

  if (booth) show();
}
