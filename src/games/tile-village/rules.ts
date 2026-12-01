// 손으로 짓는 마을 — 규칙 계산 (화면과 분리된 순수 로직, docs/games/tile-village.md 4·5장)
// 상태는 평범한 객체라 structuredClone으로 복사해 AI가 미리 놓아 볼 수 있다.
// 지형 연결은 조각(segment)마다 노드 하나를 두고 합치기(union-find)로 관리한다.

import type { CONFIG as Cfg } from './config';
import { DX, DY, START_TILE, TILES, TILE_BY_ID, edgesOf, segEdges, type FeatureTerrain, type Terrain } from './tiles';

type Config = typeof Cfg;
export type Rng = () => number;

export interface Placed {
  x: number;
  y: number;
  type: string;
  rot: number;
  /** 조각마다 노드 번호 (tiles.ts의 segs 순서) */
  nodes: number[];
  /** 정자에 꽂힌 깃발 주인 */
  pavFlag: number | null;
  pavDone: boolean;
  /** 깃발이 꽂힌 조각 번호와 주인 (그리기용) */
  flags: { seg: number | 'pavilion'; player: number }[];
  /** 몇 번째로 놓였는지 */
  order: number;
}

export interface FeatureData {
  t: FeatureTerrain;
  /** 이 지형이 걸친 타일 (중복 가능 → 점수 계산 때 셈) */
  tiles: string[];
  /** 아직 이어지지 않은 변 수. 0이면 완성 */
  open: number;
  /** 플레이어별 깃발 수 */
  flags: number[];
  markets: number;
  fish: number;
  done: boolean;
}

export interface PlayerState {
  name: string;
  /** null = 사람, 0 = 쉬움, 1 = 보통 */
  ai: number | null;
  score: number;
  flags: number;
  /** 지형별 점수 (결과 화면 설명용) */
  byKind: Record<ScoreKind, number>;
}

export type ScoreKind = 'road' | 'river' | 'village' | 'pavilion';

export interface ScoreEvent {
  kind: ScoreKind;
  /** 지형이 걸친 타일 (반짝임 연출용) */
  tiles: string[];
  points: number;
  winners: number[];
  complete: boolean;
}

export interface GameState {
  board: Record<string, Placed>;
  parent: number[];
  data: (FeatureData | null)[];
  players: PlayerState[];
  /** 남은 덱 (앞에서부터 뽑음) */
  deck: string[];
  /** 이번 판에 놓을 타일 수 (첫 타일 제외) */
  target: number;
  placedCount: number;
  discarded: number;
}

export const key = (x: number, y: number) => `${x},${y}`;

// ── 준비 ─────────────────────────────────────

export function shuffledPool(rng: Rng): string[] {
  const pool: string[] = [];
  for (const t of TILES) for (let i = 0; i < t.count; i++) pool.push(t.id);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool;
}

export function createGame(players: { name: string; ai: number | null }[], tiles: number, flags: number, rng: Rng): GameState {
  const s: GameState = {
    board: {}, parent: [], data: [],
    players: players.map((p) => ({ ...p, score: 0, flags, byKind: { road: 0, river: 0, village: 0, pavilion: 0 } })),
    deck: shuffledPool(rng), target: tiles, placedCount: 0, discarded: 0,
  };
  placeTile(s, START_TILE.id, 0, 0, 0);
  s.placedCount = 0;
  return s;
}

/** 다음 타일 뽑기. 어디에도 못 놓는 타일은 버리고 다시 뽑는다. 더 없으면 null */
export function drawTile(s: GameState): string | null {
  while (s.deck.length) {
    const id = s.deck.shift()!;
    if (validPlacements(s, id).length) return id;
    s.discarded++;
  }
  return null;
}

export const isOver = (s: GameState) => s.placedCount >= s.target;
export const tilesLeft = (s: GameState) => Math.max(0, s.target - s.placedCount);

// ── 합치기 (union-find) ─────────────────────

function find(s: GameState, n: number): number {
  while (s.parent[n] !== n) {
    s.parent[n] = s.parent[s.parent[n]];
    n = s.parent[n];
  }
  return n;
}

export function featureOf(s: GameState, node: number): FeatureData {
  return s.data[find(s, node)]!;
}
export function rootOf(s: GameState, node: number): number {
  return find(s, node);
}

function union(s: GameState, a: number, b: number): number {
  const ra = find(s, a), rb = find(s, b);
  if (ra === rb) return ra;
  const A = s.data[ra]!, B = s.data[rb]!;
  A.tiles.push(...B.tiles);
  A.open += B.open;
  A.flags = A.flags.map((f, i) => f + (B.flags[i] ?? 0));
  A.markets += B.markets;
  A.fish += B.fish;
  s.parent[rb] = ra;
  s.data[rb] = null;
  return ra;
}

// ── 놓기 ─────────────────────────────────────

export function canPlace(s: GameState, type: string, x: number, y: number, rot: number): boolean {
  if (s.board[key(x, y)]) return false;
  const edges = edgesOf(TILE_BY_ID[type], rot);
  let touching = false;
  for (let d = 0; d < 4; d++) {
    const n = s.board[key(x + DX[d], y + DY[d])];
    if (!n) continue;
    touching = true;
    if (edgesOf(TILE_BY_ID[n.type], n.rot)[(d + 2) % 4] !== edges[d]) return false;
  }
  return touching;
}

/** 지금 놓인 타일 옆 빈칸 */
export function frontier(s: GameState): { x: number; y: number }[] {
  const out = new Map<string, { x: number; y: number }>();
  for (const p of Object.values(s.board)) {
    for (let d = 0; d < 4; d++) {
      const x = p.x + DX[d], y = p.y + DY[d];
      const k = key(x, y);
      if (!s.board[k] && !out.has(k)) out.set(k, { x, y });
    }
  }
  return [...out.values()];
}

export function validPlacements(s: GameState, type: string): { x: number; y: number; rot: number }[] {
  const out: { x: number; y: number; rot: number }[] = [];
  for (const c of frontier(s)) for (let r = 0; r < 4; r++) if (canPlace(s, type, c.x, c.y, r)) out.push({ ...c, rot: r });
  return out;
}

/** 그 칸에 어떤 방향으로든 놓을 수 있는지 */
export function cellRotations(s: GameState, type: string, x: number, y: number): number[] {
  const out: number[] = [];
  for (let r = 0; r < 4; r++) if (canPlace(s, type, x, y, r)) out.push(r);
  return out;
}

/** 타일을 놓고 이웃과 지형을 잇는다. 점수 계산은 resolve()에서 (깃발을 먼저 꽂을 수 있게) */
export function placeTile(s: GameState, type: string, x: number, y: number, rot: number): Placed {
  const def = TILE_BY_ID[type];
  const k = key(x, y);
  const p: Placed = { x, y, type, rot, nodes: [], pavFlag: null, pavDone: false, flags: [], order: Object.keys(s.board).length };
  for (const seg of def.segs) {
    const id = s.parent.length;
    s.parent.push(id);
    s.data.push({
      t: seg.t, tiles: [k], open: seg.e.length, flags: s.players.map(() => 0),
      markets: seg.market ? 1 : 0, fish: seg.fish ? 1 : 0, done: false,
    });
    p.nodes.push(id);
  }
  s.board[k] = p;
  for (let d = 0; d < 4; d++) {
    const n = s.board[key(x + DX[d], y + DY[d])];
    if (!n) continue;
    const mine = segAt(p, d);
    const theirs = segAt(n, (d + 2) % 4);
    if (mine < 0 || theirs < 0) continue;
    const root = union(s, p.nodes[mine], n.nodes[theirs]);
    s.data[root]!.open -= 2;
  }
  s.placedCount++;
  return p;
}

/** 이 타일에서 변 d에 닿은 조각 번호 (들판이면 -1) */
function segAt(p: Placed, d: number): number {
  const def = TILE_BY_ID[p.type];
  return def.segs.findIndex((seg) => segEdges(seg, p.rot).includes(d));
}

// ── 깃발 ─────────────────────────────────────

export interface FlagOption {
  seg: number | 'pavilion';
  terrain: FeatureTerrain | 'pavilion';
}

/** 방금 놓은 타일에서 깃발을 꽂을 수 있는 곳 */
export function flagOptions(s: GameState, k: string, player: number): FlagOption[] {
  const p = s.board[k];
  if (!p || s.players[player].flags <= 0) return [];
  const def = TILE_BY_ID[p.type];
  const out: FlagOption[] = [];
  const seen = new Set<number>();
  def.segs.forEach((seg, i) => {
    const r = find(s, p.nodes[i]);
    if (seen.has(r)) return;
    seen.add(r);
    const f = s.data[r]!;
    if (f.flags.every((c) => c === 0)) out.push({ seg: i, terrain: seg.t });
  });
  if (def.pavilion && p.pavFlag === null) out.push({ seg: 'pavilion', terrain: 'pavilion' });
  return out;
}

export function putFlag(s: GameState, k: string, opt: FlagOption, player: number): void {
  const p = s.board[k];
  if (s.players[player].flags <= 0) return;
  s.players[player].flags--;
  p.flags.push({ seg: opt.seg, player });
  if (opt.seg === 'pavilion') p.pavFlag = player;
  else featureOf(s, p.nodes[opt.seg]).flags[player]++;
}

// ── 점수 ─────────────────────────────────────

function leaders(flags: number[]): number[] {
  const max = Math.max(...flags);
  if (max <= 0) return [];
  return flags.map((c, i) => (c === max ? i : -1)).filter((i) => i >= 0);
}

const uniq = (a: string[]) => [...new Set(a)];

function featurePoints(f: FeatureData, complete: boolean, cfg: Config): number {
  const n = uniq(f.tiles).length;
  switch (f.t) {
    case 'road': return n * cfg.scoreRoad;
    case 'river': return n * cfg.scoreRiver + (complete ? f.fish * cfg.scoreRiverFish : 0);
    case 'village': return complete
      ? n * cfg.scoreVillage + f.markets * cfg.scoreVillageMarket
      : n * cfg.scoreVillageIncomplete + f.markets * cfg.scoreVillageMarketIncomplete;
  }
}

function award(s: GameState, ev: ScoreEvent): void {
  for (const w of ev.winners) {
    s.players[w].score += ev.points;
    s.players[w].byKind[ev.kind] += ev.points;
  }
}

/** 깃발들을 주인에게 돌려준다 (지형 완성 시) */
function returnFlags(s: GameState, root: number): void {
  for (const p of Object.values(s.board)) {
    p.flags = p.flags.filter((fl) => {
      if (fl.seg === 'pavilion') return true;
      if (find(s, p.nodes[fl.seg]) !== root) return true;
      s.players[fl.player].flags++;
      return false;
    });
  }
}

function pavilionNeighbors(s: GameState, p: Placed): number {
  let c = 0;
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    if ((dx || dy) && s.board[key(p.x + dx, p.y + dy)]) c++;
  }
  return c;
}

/** 방금 놓은 타일 주변에서 완성된 지형을 찾아 점수를 준다 */
export function resolve(s: GameState, k: string, cfg: Config): ScoreEvent[] {
  const p = s.board[k];
  const events: ScoreEvent[] = [];
  const roots = new Set(p.nodes.map((n) => find(s, n)));
  for (const r of roots) {
    const f = s.data[r]!;
    if (f.done || f.open > 0) continue;
    f.done = true;
    const ev: ScoreEvent = { kind: f.t, tiles: uniq(f.tiles), points: featurePoints(f, true, cfg), winners: leaders(f.flags), complete: true };
    award(s, ev);
    returnFlags(s, r);
    events.push(ev);
  }
  // 정자: 이 타일과 주변 8칸
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    const q = s.board[key(p.x + dx, p.y + dy)];
    if (!q || !TILE_BY_ID[q.type].pavilion || q.pavDone) continue;
    if (pavilionNeighbors(s, q) < 8) continue;
    q.pavDone = true;
    const tiles = [key(q.x, q.y)];
    for (let ex = -1; ex <= 1; ex++) for (let ey = -1; ey <= 1; ey++) if (ex || ey) tiles.push(key(q.x + ex, q.y + ey));
    const ev: ScoreEvent = { kind: 'pavilion', tiles, points: cfg.scorePavilion, winners: q.pavFlag !== null ? [q.pavFlag] : [], complete: true };
    award(s, ev);
    if (q.pavFlag !== null) {
      s.players[q.pavFlag].flags++;
      q.flags = q.flags.filter((fl) => fl.seg !== 'pavilion');
    }
    events.push(ev);
  }
  return events.filter((e) => e.winners.length || e.points > 0);
}

/** 게임 끝: 미완성 지형·정자 점수 */
export function finalScoring(s: GameState, cfg: Config): ScoreEvent[] {
  const events: ScoreEvent[] = [];
  s.data.forEach((f, r) => {
    if (!f || f.done || find(s, r) !== r) return;
    const w = leaders(f.flags);
    if (!w.length) return;
    const ev: ScoreEvent = { kind: f.t, tiles: uniq(f.tiles), points: featurePoints(f, false, cfg), winners: w, complete: false };
    award(s, ev);
    events.push(ev);
  });
  for (const q of Object.values(s.board)) {
    if (!TILE_BY_ID[q.type].pavilion || q.pavDone || q.pavFlag === null) continue;
    const ev: ScoreEvent = { kind: 'pavilion', tiles: [key(q.x, q.y)], points: pavilionNeighbors(s, q) + 1, winners: [q.pavFlag], complete: false };
    award(s, ev);
    events.push(ev);
  }
  return events;
}

// ── AI (기획서 5장) ─────────────────────────

export interface AiMove { x: number; y: number; rot: number; flag: FlagOption | null }

/** 깃발 하나가 앞으로 벌어들일 만한 점수 (대략) */
function flagPotential(s: GameState, k: string, opt: FlagOption): number {
  const p = s.board[k];
  if (opt.seg === 'pavilion') return (pavilionNeighbors(s, p) + 1) * 0.8;
  const f = featureOf(s, p.nodes[opt.seg]);
  const n = uniq(f.tiles).length;
  const closeness = f.open <= 1 ? 1 : f.open <= 2 ? 0.8 : 0.55;
  if (f.t === 'village') return (n * 2 + f.markets * 2) * closeness + 1;
  return (n + (f.t === 'river' ? f.fish : 0)) * closeness + 0.3;
}

function evaluate(s: GameState, type: string, mv: { x: number; y: number; rot: number }, me: number, cfg: Config): { value: number; flag: FlagOption | null } {
  let best = { value: -Infinity, flag: null as FlagOption | null };
  const base = s.players.map((p) => p.score);
  const sim0 = structuredClone(s);
  const placed = placeTile(sim0, type, mv.x, mv.y, mv.rot);
  const k = key(mv.x, mv.y);
  const options: (FlagOption | null)[] = [null, ...flagOptions(sim0, k, me)];
  for (const opt of options) {
    const sim = structuredClone(sim0);
    if (opt) putFlag(sim, k, opt, me);
    const potential = opt ? flagPotential(sim, k, opt) : 0;
    const evs = resolve(sim, k, cfg);
    const completedNow = opt && evs.some((e) => e.winners.includes(me));
    let value = 0;
    sim.players.forEach((p, i) => {
      const d = p.score - base[i];
      value += i === me ? d * cfg.aiOwnPointWeight : -d * cfg.aiOtherPointWeight;
    });
    // 내 깃발이 다수인 미완성 지형을 키우면 +, 남의 것을 키우면 −
    for (const n of placed.nodes) {
      const f = featureOf(sim, n);
      if (f.done) continue;
      const lead = leaders(f.flags);
      if (lead.includes(me)) value += 0.6;
      else if (lead.length) value -= 0.4;
    }
    if (opt && !completedNow) {
      const keep = s.players[me].flags - 1 >= cfg.aiKeepFlags || potential > cfg.aiFlagMinValue * 2;
      if (!keep || potential < cfg.aiFlagMinValue) continue;
      value += potential * 0.5;
    }
    if (value > best.value) best = { value, flag: opt };
  }
  return best;
}

export function aiChoose(s: GameState, type: string, me: number, level: number, cfg: Config, rng: Rng): AiMove {
  const moves = validPlacements(s, type);
  if (!moves.length) throw new Error('놓을 곳이 없는 타일');
  if (level <= 0) {
    const mv = moves[Math.floor(rng() * moves.length)];
    const sim = structuredClone(s);
    placeTile(sim, type, mv.x, mv.y, mv.rot);
    const k = key(mv.x, mv.y);
    const opts = flagOptions(sim, k, me);
    // 쉬움: 바로 완성되는 지형에만 깃발
    const flag = opts.find((o) => {
      const t = structuredClone(sim);
      putFlag(t, k, o, me);
      return resolve(t, k, cfg).some((e) => e.winners.includes(me));
    }) ?? (opts.length && s.players[me].flags > 1 && rng() < 0.4 ? opts[Math.floor(rng() * opts.length)] : null);
    return { ...mv, flag };
  }
  let best: AiMove = { ...moves[0], flag: null };
  let bestV = -Infinity;
  for (const mv of moves) {
    const { value, flag } = evaluate(s, type, mv, me, cfg);
    const v = value + rng() * 0.05; // 같은 점수면 무작위
    if (v > bestV) { bestV = v; best = { ...mv, flag }; }
  }
  return best;
}

/** 시간 초과: 가장 좋은 자리에 놓고 깃발은 꽂지 않음 */
export function autoPlace(s: GameState, type: string, me: number, cfg: Config, rng: Rng): AiMove {
  return { ...aiChoose(s, type, me, 1, cfg, rng), flag: null };
}

// ── 그리기·안내용 ───────────────────────────

export function terrainAt(s: GameState, x: number, y: number, d: number): Terrain | null {
  const p = s.board[key(x, y)];
  return p ? edgesOf(TILE_BY_ID[p.type], p.rot)[d] : null;
}

export function ranking(s: GameState): number[] {
  return s.players.map((_, i) => i).sort((a, b) => s.players[b].score - s.players[a].score);
}
