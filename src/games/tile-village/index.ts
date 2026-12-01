// 손으로 짓는 마을 — 땅 타일을 손으로 집어 돌려 놓는 땅따먹기 전략 게임 (docs/games/tile-village.md)
// 입력: 카메라 손 추적 어댑터 (손 위치, open / pinch / fist, 손목 회전각)
// 흐름: 대기실(인원·AI·모드) → (처음 한 번: 그림 규칙 카드 4장 → 연습 판 또는 바로 시작) → [차례: 이번 타일 집기 → 돌리기 → 놓기 → 깃발 고르기 → 완성 점수] × 타일 수 → 마지막 점수 → 결과
// 판정은 rules.ts, 3D 그리기는 render3d.ts.

import type * as THREE from 'three';
import type { HandFrame } from '../../input/camera-hand';
import { angleDiff, type HandState } from '../../input/hand-gestures';
import { mountDebugPanel } from '../../shared/debug-panel';
import { HAND_STATE_COLORS, drawHand } from '../../shared/hand-draw';
import { escapeHtml } from '../../shared/html';
import { fitCanvas } from '../../shared/pose-draw';
import { sfx } from '../../shared/sfx';
import type { GameModule } from '../types';
import { CONFIG, MODES, type ModeId } from './config';
import { BoardView, anchorWorld, disposeSnapshots } from './render3d';
import { renderPics, rulePages } from './rulebook';
import {
  aiChoose, autoPlace, canPlace, cellRotations, createGame, drawTile, finalScoring, flagOptions, frontier, isOver,
  key, placeTile, putFlag, ranking, resolve, tilesLeft,
  type FlagOption, type GameState, type ScoreEvent, type ScoreKind,
} from './rules';
import './style.css';

type Phase = 'lobby' | 'turnIntro' | 'aim' | 'flag' | 'aiMove' | 'resolve' | 'final' | 'done';

const COLORS = ['#ff6b6b', '#4dabf7', '#51cf66', '#fcc419'];
const HAND_ICON: Record<HandState, string> = { open: '✋', pinch: '🤏', fist: '✊' };
const AI_LEVEL_LABEL = ['쉬움', '보통'];
const KIND_LABEL: Record<ScoreKind | 'pavilion', string> = { road: '🚶 길', river: '🌊 강', village: '🏘️ 마을', pavilion: '🏮 정자' };
const MAX_PLAYERS = 4;

/** 연습 판: 정해진 타일 3장으로 놓기 → 돌리기 → 깃발·완성을 따라 해 본다 */
const TUT_STEPS = [
  { tile: 'road-curve', x: 1, y: 0, rot0: 0, text: '<b>① 놓기</b> 왼쪽 「이번 타일」에 손을 가져가 🤏 집고, 반짝이는 칸 위에서 ✋ 손을 펴세요' },
  { tile: 'road-straight', x: -1, y: 0, rot0: 0, text: '<b>② 돌리기</b> 이번엔 방향이 안 맞아요(빨강). 🤏 집은 채로 손목을 돌려 길이 이어지면(초록) ✋ 놓으세요' },
  { tile: 'v-cap', x: 0, y: -1, rot0: 2, text: '<b>③ 깃발</b> 마을을 막는 타일이에요. 놓은 뒤 「🚩 🏘️ 마을」 버튼을 🤏 집어 깃발을 꽂으면 마을 완성!' },
];

interface TurnLog {
  turn: number; player: string; ai: boolean; tile: string; x: number; y: number; rot: number;
  /** 차례 시작부터 놓을 때까지 (ms) */
  thinkMs: number; failedDrops: number; flag: string | null; points: number; timeout: boolean;
}

const game: GameModule<'camera-hand'> = {
  setup: 'camera-hand',
  modes: [{ players: 1, label: '▶ 시작하기 (인원·모드 고르기)' }],

  start(container, input, { onFinish }) {
    Object.assign(input.opts, { smoothing: CONFIG.handSmoothing });
    container.innerHTML = `
      <div class="br-hud"><span class="br-progress" data-el="info"></span><span class="br-scores" data-el="turnInfo"></span></div>
      <div class="tv-stage" data-el="stage">
        <div class="tv-3d" data-el="view"></div>
        <div class="tv-tray-label" data-el="trayLabel" hidden></div>
        <aside class="tv-players" data-el="players"></aside>
        <div class="tv-flags" data-el="flagLayer"></div>
        <div class="tv-pops" data-el="pops"></div>
        <div class="tv-cam"><div class="tv-cam-slot" data-el="camSlot"></div><canvas data-el="camCanvas"></canvas></div>
        <div class="tv-coach" data-el="coach" hidden></div>
        <div class="tv-toast" data-el="toast" hidden></div>
        <div class="tv-banner" data-el="banner" hidden></div>
        <div class="tv-overlay" data-el="overlay" hidden></div>
        <div class="tv-handlost" data-el="pause" hidden>✋ 손이 안 보여요 · 손을 올리면 이어서 조작돼요</div>
        <div class="tv-cursor" data-el="cursor" hidden></div>
      </div>
      <p class="br-help muted">✋ 왼쪽 「이번 타일」 위로 → 🤏 집기 → 손목 돌려 회전 → 초록 칸 위에서 ✋ 펴서 놓기 → 🤏 깃발 고르기 · 화면 버튼도 🤏 집기로 눌러요</p>`;

    const $ = <T extends HTMLElement>(s: string) => container.querySelector<T>(s)!;
    const stage = $('[data-el="stage"]');
    const overlay = $('[data-el="overlay"]');
    const banner = $('[data-el="banner"]');
    const toastEl = $('[data-el="toast"]');
    const cursor = $('[data-el="cursor"]');
    const pauseEl = $('[data-el="pause"]');
    const flagLayer = $('[data-el="flagLayer"]');
    const pops = $('[data-el="pops"]');
    const trayLabel = $('[data-el="trayLabel"]');
    const coach = $('[data-el="coach"]');
    const camCanvas = $<HTMLCanvasElement>('[data-el="camCanvas"]');
    const camCtx = camCanvas.getContext('2d')!;
    input.video.className = 'tv-cam-video';
    $('[data-el="camSlot"]').appendChild(input.video);

    const view = new BoardView($('[data-el="view"]'), CONFIG);
    const rng = Math.random;

    // ── 상태 ───────────────────────────────
    let phase: Phase = 'lobby';
    let phaseUntil = 0;
    let humans = 1, ais = 2, aiLevel = 1;
    let modeId: ModeId = 'quick';
    let gs: GameState | null = null;
    let current = 0;
    let tile: string | null = null;
    let turnNo = 0;
    let holding = false;
    let heldRot = 0;
    let grabAngle = 0, grabBase = 0, rotStep = 0;
    let releaseSince = 0;
    let snapCell: { x: number; y: number; ok: boolean } | null = null;
    let placedKey: string | null = null;
    let undoState: GameState | null = null;
    let turnRemainMs = 0;
    let turnStart = 0;
    let failedDrops = 0;
    let aiPlan: { from: THREE.Vector3; to: { x: number; y: number }; rot: number; flag: FlagOption | null; start: number } | null = null;
    let humanTurns: number[] = [];
    let lastTick = 0;
    let handLostMs = 0;
    const log: { mode?: ModeId; humans?: number; ais?: number; aiLevel?: string; turns: TurnLog[]; discarded: number; handLostMs: number } = { turns: [], discarded: 0, handLostMs: 0 };
    let turnLog: TurnLog | null = null;
    let rulesShown = false;
    let rulesPage = 0;
    let rulesThen: 'start' | 'lobby' = 'start';
    let rulePics: string[][] | null = null;
    /** 연습 판 진행 (null이면 진짜 게임) */
    let tut: { step: number } | null = null;
    const tutStep = () => (tut ? TUT_STEPS[tut.step] : null);

    let hand: HandFrame = input.last;
    let hx = 0.5, hy = 0.5;
    let hovered: HTMLElement | null = null;
    let raf = 0;
    let last = performance.now();
    let toastTimer = 0;

    // ── 화면 도우미 ─────────────────────────
    function toast(msg: string): void {
      toastEl.textContent = msg;
      toastEl.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => { toastEl.hidden = true; }, 2200);
    }
    function showBanner(html: string): void { banner.innerHTML = html; banner.hidden = false; }
    function hideBanner(): void { banner.hidden = true; }
    function showOverlay(html: string): void { overlay.innerHTML = html; overlay.hidden = false; }
    function hideOverlay(): void { overlay.hidden = true; overlay.innerHTML = ''; }
    const color = (i: number) => COLORS[i % COLORS.length];
    const isHuman = (i = current) => gs?.players[i].ai === null;
    const pname = (i: number) => escapeHtml(gs!.players[i].name);

    function renderPlayers(): void {
      if (!gs) { $('[data-el="players"]').innerHTML = ''; return; }
      $('[data-el="players"]').innerHTML = gs.players.map((p, i) => `
        <div class="tv-player${i === current && phase !== 'final' && phase !== 'done' ? ' now' : ''}" style="--pc:${color(i)}">
          <span class="tv-dot"></span><b>${p.ai !== null ? '🤖 ' : ''}${escapeHtml(p.name)}</b>
          <span class="tv-meta">${p.score}점 · 🚩${p.flags}</span>
        </div>`).join('');
    }

    function renderHud(): void {
      const info = $('[data-el="info"]');
      const turn = $('[data-el="turnInfo"]');
      if (!gs) { info.textContent = '손으로 짓는 마을'; turn.textContent = ''; return; }
      info.textContent = tut ? `🎓 연습 판 · ${tut.step + 1} / ${TUT_STEPS.length}` : `${MODES[modeId].label} · 남은 타일 ${tilesLeft(gs)}장`;
      if (phase === 'final' || phase === 'done') { turn.textContent = '게임 끝!'; return; }
      const timer = (phase === 'aim' || phase === 'flag') && isHuman() && Number.isFinite(turnRemainMs) ? ` · ⏱ ${Math.ceil(turnRemainMs / 1000)}초` : '';
      turn.innerHTML = `<span style="color:${color(current)}">●</span> ${pname(current)}의 차례${timer}`;
    }

    // ── 대기실 ───────────────────────────────
    function showLobby(): void {
      phase = 'lobby';
      const total = humans + ais;
      showOverlay(`<div class="tv-panel">
        <h2>🏘️ 손으로 짓는 마을</h2>
        <p class="small">타일을 손으로 집어 돌려 이어 붙이고, 길·강·마을을 완성해 깃발 점수를 모아요.</p>
        <div class="tv-row"><span>사람</span><button class="btn ghost" data-act="h-">−</button><b>${humans}명</b><button class="btn ghost" data-act="h+">+</button></div>
        <div class="tv-row"><span>AI 상대 🤖</span><button class="btn ghost" data-act="a-">−</button><b>${ais}명</b><button class="btn ghost" data-act="a+">+</button></div>
        ${ais ? `<div class="tv-row"><span>AI 실력</span>${AI_LEVEL_LABEL.map((l, i) => `<button class="btn ${i === aiLevel ? 'primary' : 'ghost'}" data-act="lv-${i}">${l}</button>`).join('')}</div>` : ''}
        <div class="tv-row">${(Object.keys(MODES) as ModeId[]).map((m) => `<button class="btn ${m === modeId ? 'primary' : 'ghost'}" data-act="mode-${m}">${MODES[m].label}<small>${MODES[m].tiles}장 · 깃발 ${MODES[m].flags}개 · ${MODES[m].time}</small></button>`).join('')}</div>
        <p class="small">${total === 1 ? '혼자: 최고 점수에 도전해요.' : `모두 ${total}명 · 한 카메라 앞에서 차례로 해요${ais ? ' (AI는 자동으로 둬요)' : ''}`}</p>
        <div class="tv-row"><button class="btn ghost" data-act="rules">📖 규칙 보기</button><button class="btn ghost" data-act="tut">🎓 연습 판 (1분)</button></div>
        <button class="btn primary big" data-act="go">▶ 게임 시작</button>
      </div>`);
    }

    // ── 그림 규칙 카드 ───────────────────────
    function showRules(page: number, then: 'start' | 'lobby' = rulesThen): void {
      phase = 'lobby';
      rulesShown = true;
      rulesThen = then;
      const pages = rulePages(COLORS, MODES[modeId].flags);
      rulesPage = Math.max(0, Math.min(pages.length - 1, page));
      rulePics ??= renderPics(pages);
      const pg = pages[rulesPage];
      const lastPage = rulesPage === pages.length - 1;
      showOverlay(`<div class="tv-panel tv-rules">
        <div class="tv-rules-top"><span>📖 규칙 ${rulesPage + 1} / ${pages.length}</span><button class="btn ghost" data-act="r-skip">${then === 'start' ? '건너뛰고 시작 ▶▶' : '닫기 ✕'}</button></div>
        <h2>${pg.title}</h2>
        <div class="tv-pics">${pg.pics.map((pic, i) => `<figure>${pic.mark ? `<span class="tv-mark">${pic.mark}</span>` : ''}<img src="${rulePics![rulesPage][i]}" alt=""><figcaption>${pic.caption}</figcaption></figure>`).join('')}</div>
        <div class="tv-rules-body">${pg.body}</div>
        <div class="tv-row tv-rules-nav">
          <button class="btn ghost" data-act="r-prev" ${rulesPage === 0 ? 'disabled' : ''}>◀ 이전</button>
          <span class="tv-dots">${pages.map((_, i) => `<i class="${i === rulesPage ? 'on' : ''}"></i>`).join('')}</span>
          ${lastPage
            ? `<button class="btn ghost" data-act="tut">🎓 연습 판 (1분)</button><button class="btn primary" data-act="${then === 'start' ? 'r-skip' : 'r-lobby'}">${then === 'start' ? '▶ 바로 시작' : '대기실로'}</button>`
            : '<button class="btn primary" data-act="r-next">다음 ▶</button>'}
        </div>
      </div>`);
    }

    function onAct(act: string): void {
      unlockOnce();
      if (act === 'h-') humans = Math.max(ais ? 1 : 1, humans - 1);
      else if (act === 'h+') humans = Math.min(MAX_PLAYERS - ais, humans + 1);
      else if (act === 'a-') ais = Math.max(0, ais - 1);
      else if (act === 'a+') ais = Math.min(MAX_PLAYERS - humans, ais + 1);
      else if (act.startsWith('lv-')) aiLevel = Number(act.slice(3));
      else if (act.startsWith('mode-')) modeId = act.slice(5) as ModeId;
      else if (act === 'go') { if (rulesShown) startGame(); else showRules(0, 'start'); return; }
      else if (act === 'rules') { showRules(0, 'lobby'); return; }
      else if (act === 'r-prev') { showRules(rulesPage - 1); return; }
      else if (act === 'r-next') { showRules(rulesPage + 1); return; }
      else if (act === 'r-skip') { if (rulesThen === 'start') startGame(); else showLobby(); return; }
      else if (act === 'r-lobby' || act === 'tut-lobby') { showLobby(); return; }
      else if (act === 'tut') { startTutorial(); return; }
      else if (act === 'tut-go') { startGame(); return; }
      else if (act.startsWith('flag-')) { chooseFlag(Number(act.slice(5))); return; }
      else if (act === 'noflag') { chooseFlag(-1); return; }
      else if (act === 'undo') { undoPlace(); return; }
      if (phase === 'lobby') showLobby();
    }
    stage.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-act]');
      if (b && !b.disabled) onAct(b.dataset.act!);
    });
    let unlocked = false;
    function unlockOnce(): void { if (!unlocked) { unlocked = true; sfx.tick(); } }

    // ── 게임 진행 ─────────────────────────────
    function startGame(): void {
      hideOverlay();
      tut = null;
      coach.hidden = true;
      view.clearTiles();
      const list = [
        ...Array.from({ length: humans }, (_, i) => ({ name: `P${i + 1}`, ai: null as number | null })),
        ...Array.from({ length: ais }, (_, i) => ({ name: `로봇 ${['하나', '둘', '셋'][i]}`, ai: aiLevel })),
      ];
      gs = createGame(list, MODES[modeId].tiles, MODES[modeId].flags, rng);
      Object.assign(log, { mode: modeId, humans, ais, aiLevel: AI_LEVEL_LABEL[aiLevel], turns: [], discarded: 0 });
      view.setColors(gs.players.map((_, i) => color(i)));
      for (const p of Object.values(gs.board)) view.addTile(p);
      view.fit(gs.board);
      view.snapCamera();
      humanTurns = gs.players.map(() => 0);
      current = -1;
      sfx.roundStart();
      nextTurn();
    }

    // ── 연습 판 ───────────────────────────────
    function startTutorial(): void {
      hideOverlay();
      rulesShown = true;
      view.clearTiles();
      gs = createGame([{ name: '연습', ai: null }], TUT_STEPS.length, 1, rng);
      gs.deck = TUT_STEPS.map((t) => t.tile);
      tut = { step: -1 };
      view.setColors([color(0)]);
      for (const p of Object.values(gs.board)) view.addTile(p);
      view.fit(gs.board);
      view.snapCamera();
      humanTurns = [0];
      current = -1;
      sfx.roundStart();
      nextTurn();
    }

    function tutorialDone(): void {
      phase = 'lobby';
      tile = null;
      view.setTray(null);
      view.setHints([]);
      coach.hidden = true;
      const pts = gs?.players[0].score ?? 0;
      showOverlay(`<div class="tv-panel">
        <h2>🎉 연습 끝!</h2>
        <p>타일을 집고, 돌리고, 놓고, 깃발을 꽂아 마을을 완성했어요${pts ? ` (+${pts}점)` : ''}.</p>
        <p class="small">진짜 게임에서는 차례마다 ${CONFIG.turnTimeSec}초, 타일은 무작위로 나와요. 남의 마을에 끼어드는 것도 잊지 마세요!</p>
        <div class="tv-row"><button class="btn ghost" data-act="tut-lobby">대기실로</button><button class="btn primary big" data-act="tut-go">▶ 진짜 게임 시작</button></div>
      </div>`);
    }

    function nextTurn(): void {
      if (!gs) return;
      if (tut) {
        if (tut.step + 1 >= TUT_STEPS.length) { tutorialDone(); return; }
        tut.step++;
      } else if (isOver(gs)) { finalPhase(); return; }
      tile = tut ? gs.deck.shift() ?? null : drawTile(gs);
      log.discarded = gs.discarded;
      if (!tile) { finalPhase(); return; }
      current = (current + 1) % gs.players.length;
      turnNo++;
      holding = false;
      heldRot = tutStep()?.rot0 ?? 0;
      placedKey = null;
      undoState = null;
      failedDrops = 0;
      snapCell = null;
      view.setHeld(null);
      view.setGhost(null);
      view.setTray(tile, heldRot);
      clearFlagButtons();
      phase = 'turnIntro';
      phaseUntil = performance.now() + CONFIG.turnIntroMs;
      if (tut) {
        showBanner(`<b>🎓 연습 ${tut.step + 1} / ${TUT_STEPS.length}</b>`);
        coach.innerHTML = tutStep()!.text;
        coach.hidden = false;
      } else showBanner(`<b style="color:${color(current)}">${isHuman() ? '' : '🤖 '}${pname(current)}의 차례!</b><span>남은 타일 ${tilesLeft(gs)}장</span>`);
      sfx.question();
      renderPlayers();
    }

    function beginPlay(now: number): void {
      hideBanner();
      turnStart = now;
      turnLog = { turn: turnNo, player: gs!.players[current].name, ai: !isHuman(), tile: tile!, x: 0, y: 0, rot: 0, thinkMs: 0, failedDrops: 0, flag: null, points: 0, timeout: false };
      if (isHuman()) {
        phase = 'aim';
        turnRemainMs = tut ? Infinity : CONFIG.turnTimeSec * 1000;
        humanTurns[current]++;
      } else {
        const mv = aiChoose(gs!, tile!, current, gs!.players[current].ai!, CONFIG, rng);
        aiPlan = { from: view.trayWorld(), to: { x: mv.x, y: mv.y }, rot: mv.rot, flag: mv.flag, start: now };
        phase = 'aiMove';
        view.setTray(null);
      }
    }

    function grab(): void {
      holding = true;
      grabAngle = hand.angle;
      grabBase = heldRot;
      rotStep = 0;
      releaseSince = 0;
      view.setTray(null);
      sfx.tick();
    }

    function dropBack(msg?: string): void {
      holding = false;
      view.setHeld(null);
      view.setGhost(null);
      view.setTray(tile, heldRot);
      snapCell = null;
      if (msg) toast(msg);
    }

    function doPlace(x: number, y: number, rot: number): void {
      undoState = structuredClone(gs!);
      const p = placeTile(gs!, tile!, x, y, rot);
      placedKey = key(x, y);
      view.addTile(p);
      view.setHeld(null);
      view.setGhost(null);
      view.setHints([]);
      view.fit(gs!.board);
      holding = false;
      sfx.correct();
      if (turnLog) Object.assign(turnLog, { x, y, rot, thinkMs: Math.round(performance.now() - turnStart), failedDrops });
      renderHud();
    }

    function release(): void {
      if (snapCell?.ok) {
        doPlace(snapCell.x, snapCell.y, heldRot);
        if (tut && tut.step < TUT_STEPS.length - 1) {
          // 연습 ①·②는 깃발 없이 다음으로
          flagOpts = [];
          phase = 'flag';
          toast(tut.step === 0 ? '👍 잘했어요! 이제 돌려 볼까요?' : '👍 길이 이어졌어요!');
          chooseFlag(-1);
          return;
        }
        enterFlag();
      } else if (snapCell) {
        failedDrops++;
        sfx.wrong();
        const rots = cellRotations(gs!, tile!, snapCell.x, snapCell.y);
        dropBack(rots.length ? '이 칸은 방향이 안 맞아요 — 손목을 돌려 보세요 ↻' : '이 칸에는 이 타일이 안 맞아요');
      } else {
        dropBack(tut ? '반짝이는 칸 위에서 손을 펴 보세요' : undefined);
      }
    }

    // 깃발 고르기
    let flagOpts: FlagOption[] = [];
    function enterFlag(): void {
      phase = 'flag';
      flagOpts = flagOptions(gs!, placedKey!, current);
      if (tut) flagOpts = flagOpts.filter((o) => o.terrain === 'village');
      renderFlagButtons();
    }

    function renderFlagButtons(): void {
      const p = gs!.board[placedKey!];
      const r = stage.getBoundingClientRect();
      const left = gs!.players[current].flags;
      flagLayer.innerHTML = `
        ${flagOpts.map((o, i) => {
          const s = view.worldToScreen(anchorWorld(p, o.seg));
          return `<button class="btn tv-flag-btn" data-act="flag-${i}" style="left:${s.x * r.width}px;top:${s.y * r.height}px;--pc:${color(current)}">🚩 ${KIND_LABEL[o.terrain]}</button>`;
        }).join('')}
        <div class="tv-flag-bar">
          <span>${left ? `깃발을 꽂을 곳을 🤏 집어 고르세요 (남은 깃발 ${left}개)` : '남은 깃발이 없어요'}</span>
          <button class="btn ghost" data-act="undo">↩ 다시 집기</button>
          ${tut && flagOpts.length ? '' : `<button class="btn primary" data-act="noflag">${flagOpts.length && left ? '깃발 안 꽂기' : '다음으로'}</button>`}
        </div>`;
    }
    function clearFlagButtons(): void { flagLayer.innerHTML = ''; hovered = null; }

    function undoPlace(): void {
      if (phase !== 'flag' || !undoState || !placedKey) return;
      view.removeTile(placedKey);
      gs = undoState;
      undoState = null;
      placedKey = null;
      clearFlagButtons();
      view.fit(gs.board);
      phase = 'aim';
      view.setTray(null);
      holding = true;
      grabAngle = hand.angle;
      grabBase = heldRot;
      rotStep = 0;
      releaseSince = 0;
    }

    function chooseFlag(i: number, timeout = false): void {
      if (phase !== 'flag' && phase !== 'aiMove') return;
      const opt = i >= 0 ? flagOpts[i] : null;
      if (opt) { putFlag(gs!, placedKey!, opt, current); sfx.item(); }
      if (turnLog) { turnLog.flag = opt ? opt.terrain : null; turnLog.timeout ||= timeout; }
      clearFlagButtons();
      score();
    }

    function score(): void {
      view.syncFlags(gs!.board);
      const events = resolve(gs!, placedKey!, CONFIG);
      view.syncFlags(gs!.board);
      showEvents(events);
      if (turnLog) {
        turnLog.points = events.filter((e) => e.winners.includes(current)).reduce((s, e) => s + e.points, 0);
        log.turns.push(turnLog);
        turnLog = null;
      }
      renderPlayers();
      phase = 'resolve';
      phaseUntil = performance.now() + (events.length ? CONFIG.completeShowMs : 350);
    }

    function showEvents(events: ScoreEvent[]): void {
      const r = stage.getBoundingClientRect();
      for (const ev of events) {
        const c = ev.winners.length ? color(ev.winners[0]) : '#ffffff';
        view.flash(ev.tiles, c, CONFIG.completeShowMs);
        if (!ev.winners.length) continue;
        const [tx, ty] = ev.tiles[0].split(',').map(Number);
        const s = view.worldToScreen(anchorWorld({ x: tx, y: ty, type: 'pavilion', rot: 0 }, 'pavilion'));
        const el = document.createElement('div');
        el.className = 'tv-pop';
        el.style.cssText = `left:${s.x * r.width}px;top:${s.y * r.height}px;--pc:${c}`;
        el.textContent = `${KIND_LABEL[ev.kind]} ${ev.complete ? '완성! ' : ''}+${ev.points} ${ev.winners.map((w) => gs!.players[w].name).join('·')}`;
        pops.appendChild(el);
        setTimeout(() => el.remove(), 2400);
      }
      if (events.some((e) => e.winners.length)) sfx.finish();
    }

    function timeoutTurn(): void {
      if (turnLog) turnLog.timeout = true;
      if (phase === 'flag') { toast('⏱ 시간 끝! 깃발 없이 넘어가요'); chooseFlag(-1, true); return; }
      const mv = autoPlace(gs!, tile!, current, CONFIG, rng);
      dropBack('⏱ 시간 끝! 로봇이 대신 놓았어요');
      view.setTray(null);
      doPlace(mv.x, mv.y, mv.rot);
      flagOpts = [];
      phase = 'flag';
      chooseFlag(-1, true);
    }

    function finalPhase(): void {
      if (!gs) return;
      phase = 'final';
      view.setTray(null);
      view.setHeld(null);
      view.setHints([]);
      clearFlagButtons();
      const events = finalScoring(gs, CONFIG);
      view.syncFlags(gs.board);
      for (const ev of events) view.flash(ev.tiles, color(ev.winners[0]), CONFIG.finalShowMs);
      renderPlayers();
      renderHud();
      const order = ranking(gs);
      showBanner(`<b>🏁 마지막 점수 계산!</b><span>미완성 지형도 깃발 주인이 점수를 받아요</span>
        <ol class="tv-rank">${order.map((i) => `<li style="--pc:${color(i)}"><b>${pname(i)}</b> ${gs!.players[i].score}점</li>`).join('')}</ol>`);
      phaseUntil = performance.now() + CONFIG.finalShowMs;
      sfx.finish();
    }

    function finish(): void {
      phase = 'done';
      hideBanner();
      log.handLostMs = Math.round(handLostMs);
      const s = gs!;
      onFinish({
        scores: s.players.map((p) => p.score),
        names: s.players.map((p) => `${p.ai !== null ? '🤖 ' : ''}${p.name}`),
        colors: s.players.map((_, i) => color(i)),
        details: s.players.map((p) => `마을 ${p.byKind.village} · 길 ${p.byKind.road} · 강 ${p.byKind.river} · 정자 ${p.byKind.pavilion}`),
        summary: [
          `${MODES[modeId].label} · 타일 ${s.placedCount}장${s.discarded ? ` (못 놓아 버린 타일 ${s.discarded}장)` : ''}`,
          `지도 크기: ${Object.keys(s.board).length}칸`,
        ],
        log,
      });
    }

    // ── 손 입력 ───────────────────────────────
    const offState = input.on('state', (st) => {
      if (st !== 'pinch') return;
      if (hovered) { hovered.click(); return; }
      if (phase === 'aim' && !holding && nearTray()) grab();
    });

    function nearTray(): boolean {
      const r = stage.getBoundingClientRect();
      const dx = (hx - view.trayScreen.x) * r.width, dy = (hy - view.trayScreen.y) * r.height;
      return Math.hypot(dx, dy) < CONFIG.grabRadius * r.height;
    }

    function updateHand(now: number): void {
      hand = input.last;
      const m = CONFIG.handMargin;
      const clamp = (v: number) => Math.max(0, Math.min(1, (v - m) / (1 - 2 * m)));
      if (hand.present) { hx = clamp(hand.x); hy = clamp(hand.y); }
      const r = stage.getBoundingClientRect();
      const cx = hx * r.width, cy = hy * r.height;
      const buttonsUp = !overlay.hidden || phase === 'flag';
      const showCursor = hand.present && ((phase === 'aim' || phase === 'flag') && isHuman() || buttonsUp);
      cursor.hidden = !showCursor && phase !== 'aiMove';
      if (showCursor) {
        cursor.style.transform = `translate(${cx}px, ${cy}px)`;
        cursor.textContent = hand.state ? HAND_ICON[hand.state] : '✋';
        cursor.classList.remove('ai');
      }
      let target: HTMLElement | null = null;
      if (showCursor && buttonsUp) {
        const el = document.elementFromPoint(r.left + cx, r.top + cy) as HTMLElement | null;
        target = el?.closest<HTMLElement>('[data-act]:not([disabled])') ?? null;
        if (target && !stage.contains(target)) target = null;
      }
      if (target !== hovered) { hovered?.classList.remove('hand-hover'); target?.classList.add('hand-hover'); hovered = target; }

      // 들고 있는 타일
      if (phase === 'aim' && holding && gs && tile) {
        if (hand.present) {
          // 회전: 손목 각도 차이를 90° 단위로 (여유각으로 흔들림 방지)
          const steps = (angleDiff(hand.angle, grabAngle) * 180 / Math.PI) / CONFIG.rotateSnapDeg;
          if (Math.abs(steps - rotStep) > 0.5 + CONFIG.rotateHysteresisDeg / CONFIG.rotateSnapDeg) {
            rotStep = Math.round(steps);
            const next = (((grabBase + rotStep) % 4) + 4) % 4;
            if (next !== heldRot) { heldRot = next; sfx.tick(); }
          }
          // 놓기: 핀치가 잠깐 풀린 건 봐준다
          if (hand.state !== 'pinch') {
            if (!releaseSince) releaseSince = now;
            else if (now - releaseSince > CONFIG.pinchReleaseGraceMs) { release(); return; }
          } else releaseSince = 0;
        }
        const ground = view.screenToWorld(hx, hy, 0);
        snapCell = null;
        let pos = view.screenToWorld(hx, hy, 0.45);
        if (ground) {
          const gx = Math.round(ground.x), gy = Math.round(ground.z);
          const near = Math.hypot(ground.x - gx, ground.z - gy) < CONFIG.hoverSnapRadius;
          const free = !gs.board[key(gx, gy)] && frontier(gs).some((c) => c.x === gx && c.y === gy);
          if (near && free) {
            const st = tutStep();
            const onTarget = !st || (st.x === gx && st.y === gy);
            snapCell = { x: gx, y: gy, ok: onTarget && canPlace(gs, tile, gx, gy, heldRot) };
            pos = ground.clone().set(gx, 0.28, gy);
          }
        }
        view.setGhost(snapCell);
        if (pos) view.setHeld(tile, pos, heldRot);
      }
    }

    function updateHints(): void {
      if (!gs || !tile || phase !== 'aim' || !isHuman()) { view.setHints([]); return; }
      const st = tutStep();
      if (st) { view.setHints([{ x: st.x, y: st.y }]); return; }
      const show = holding || humanTurns[current] <= CONFIG.hintTurns;
      view.setHints(show ? frontier(gs).filter((c) => cellRotations(gs!, tile!, c.x, c.y).length) : []);
    }

    function updateTrayLabel(): void {
      const show = !!gs && !!tile && (phase === 'aim' && isHuman() && !holding || phase === 'turnIntro');
      trayLabel.hidden = !show;
      if (!show) return;
      const r = stage.getBoundingClientRect();
      trayLabel.style.left = `${view.trayScreen.x * r.width}px`;
      trayLabel.style.top = `${(view.trayScreen.y + 0.13) * r.height}px`;
      trayLabel.classList.toggle('near', phase === 'aim' && nearTray());
      trayLabel.innerHTML = `이번 타일<small>${phase === 'aim' && nearTray() ? '🤏 지금 집으세요!' : '✋ 손을 가져와 🤏 집기'}</small>`;
    }

    // AI 차례: 로봇 손이 타일을 옮기는 연출
    function stepAi(now: number): void {
      if (!aiPlan || !gs || !tile) return;
      const t = Math.min(1, (now - aiPlan.start) / CONFIG.aiThinkMs);
      const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      const to = { x: aiPlan.to.x, y: 0.28, z: aiPlan.to.y };
      const pos = aiPlan.from.clone();
      pos.x += (to.x - pos.x) * e;
      pos.z += (to.z - pos.z) * e;
      pos.y = aiPlan.from.y + (to.y - aiPlan.from.y) * e + Math.sin(e * Math.PI) * 0.6;
      const rot = Math.round(aiPlan.rot * Math.min(1, t * 1.6));
      view.setHeld(tile, pos, rot);
      if (t > 0.6) view.setGhost({ x: aiPlan.to.x, y: aiPlan.to.y, ok: true });
      const s = view.worldToScreen(pos);
      const r = stage.getBoundingClientRect();
      cursor.hidden = false;
      cursor.classList.add('ai');
      cursor.textContent = '🤖';
      cursor.style.transform = `translate(${s.x * r.width}px, ${s.y * r.height}px)`;
      if (t >= 1) {
        const plan = aiPlan;
        aiPlan = null;
        cursor.hidden = true;
        doPlace(plan.to.x, plan.to.y, plan.rot);
        flagOpts = plan.flag ? [plan.flag] : [];
        chooseFlag(plan.flag ? 0 : -1);
      }
    }

    // ── 매 프레임 ─────────────────────────────
    const ro = new ResizeObserver(() => {
      view.resize(stage.clientWidth, stage.clientHeight);
      if (gs) view.fit(gs.board);
      if (phase === 'flag') renderFlagButtons();
    });
    ro.observe(stage);

    function tick(now: number): void {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(100, now - last);
      last = now;
      updateHand(now);

      // 손이 안 보여도 화면·시간은 멈추지 않는다 (손을 내리고 둘 곳을 생각할 수 있게, 2026-12-01 사용자 요청)
      // → 왼쪽 위에 작은 안내만. 들고 있던 타일은 그 자리에 그대로.
      const humanWaiting = (phase === 'aim' || phase === 'flag') && isHuman();
      const handLost = humanWaiting && !hand.present;
      pauseEl.hidden = !handLost;
      if (handLost) handLostMs += dt;

      switch (phase) {
        case 'turnIntro': if (now >= phaseUntil) beginPlay(now); break;
        case 'aim':
        case 'flag':
          turnRemainMs -= dt;
          if (turnRemainMs <= 0) timeoutTurn();
          else if (turnRemainMs < 5000 && Math.floor((turnRemainMs + dt) / 1000) !== Math.floor(turnRemainMs / 1000)) sfx.tick();
          break;
        case 'aiMove': stepAi(now); break;
        case 'resolve': if (now >= phaseUntil) nextTurn(); break;
        case 'final': if (now >= phaseUntil) finish(); break;
      }
      updateHints();
      updateTrayLabel();
      if (now - lastTick > 200) { lastTick = now; renderHud(); }
      view.render(now);
      drawCam();
    }

    function drawCam(): void {
      const rect = fitCanvas(camCanvas, input.video);
      camCtx.clearRect(0, 0, camCanvas.clientWidth, camCanvas.clientHeight);
      if (hand.landmarks && hand.state) drawHand(camCtx, rect, hand.landmarks, HAND_STATE_COLORS[hand.state], 2);
    }

    const offDebug = mountDebugPanel(container, CONFIG, '손으로 짓는 마을');
    (window as unknown as { __tileVillage?: unknown }).__tileVillage = {
      get gs() { return gs; }, get phase() { return phase; }, get current() { return current; }, get tile() { return tile; },
      get heldRot() { return heldRot; }, get holding() { return holding; }, get snapCell() { return snapCell; }, get log() { return log; },
      onAct, view, CONFIG, get tut() { return tut; },
    };
    view.resize(stage.clientWidth, stage.clientHeight);
    view.fit({ '0,0': { x: 0, y: 0 } as never });
    view.snapCamera();
    renderHud();
    showLobby();
    raf = requestAnimationFrame(tick);

    return {
      destroy() {
        cancelAnimationFrame(raf);
        clearTimeout(toastTimer);
        ro.disconnect();
        offState();
        offDebug();
        view.dispose();
        disposeSnapshots();
        delete (window as unknown as { __tileVillage?: unknown }).__tileVillage;
        container.innerHTML = '';
      },
    };
  },
};

export default game;
