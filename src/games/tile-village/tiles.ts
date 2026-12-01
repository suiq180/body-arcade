// 손으로 짓는 마을 — 타일 종류 (직접 만든 구성, docs/games/tile-village.md 4장)
// 방향: 0 = 북(화면 위), 1 = 동(오른쪽), 2 = 남(아래), 3 = 서(왼쪽)
// 타일 한 장 = 지형 조각(seg) 여러 개. 조각이 닿은 변은 그 지형, 나머지 변은 들판.
//   - 길·강 조각이 변 하나에만 닿으면 그 길·강은 타일 가운데에서 끝난다 (교차로·샘·마을 입구 등)
//   - 마을 조각이 변 여러 개에 닿으면 그 변들의 마을은 타일 안에서 이어져 있다

export type Terrain = 'field' | 'road' | 'river' | 'village';
export type FeatureTerrain = Exclude<Terrain, 'field'>;

export interface Seg {
  t: FeatureTerrain;
  /** 닿은 변 (회전 전) */
  e: number[];
  /** 마을의 장터 깃발 (+점수) */
  market?: boolean;
  /** 강의 물고기 (+점수) */
  fish?: boolean;
}

export interface TileDef {
  id: string;
  segs: Seg[];
  /** 가운데 정자 */
  pavilion?: boolean;
  /** 덱에 들어가는 장수 비율 */
  count: number;
}

const R = (...e: number[]): Seg => ({ t: 'road', e });
const W = (...e: number[]): Seg => ({ t: 'river', e });
const V = (...e: number[]): Seg => ({ t: 'village', e });
const Vm = (...e: number[]): Seg => ({ t: 'village', e, market: true });
const Wf = (...e: number[]): Seg => ({ t: 'river', e, fish: true });

/** 첫 타일 (덱에 들어가지 않음): 북쪽 마을 + 동서로 지나가는 길 */
export const START_TILE: TileDef = { id: 'start', segs: [V(0), R(1, 3)], count: 0 };

export const TILES: TileDef[] = [
  // 길
  { id: 'road-straight', segs: [R(0, 2)], count: 4 },
  { id: 'road-curve', segs: [R(2, 3)], count: 5 },
  { id: 'road-t', segs: [R(1), R(2), R(3)], count: 3 },
  { id: 'road-cross', segs: [R(0), R(1), R(2), R(3)], count: 1 },
  // 정자
  { id: 'pavilion', segs: [], pavilion: true, count: 2 },
  { id: 'pavilion-road', segs: [R(2)], pavilion: true, count: 2 },
  // 마을
  { id: 'v-cap', segs: [V(0)], count: 3 },
  { id: 'v-cap-road', segs: [V(0), R(1, 3)], count: 2 },
  { id: 'v-cap-curve-l', segs: [V(0), R(2, 3)], count: 2 },
  { id: 'v-cap-curve-r', segs: [V(0), R(1, 2)], count: 1 },
  { id: 'v-two-opp', segs: [V(0), V(2)], count: 2 },
  { id: 'v-two-adj', segs: [V(0), V(1)], count: 1 },
  { id: 'v-corridor', segs: [V(0, 2)], count: 1 },
  { id: 'v-corridor-m', segs: [Vm(0, 2)], count: 1 },
  { id: 'v-corner', segs: [V(0, 1)], count: 2 },
  { id: 'v-corner-m', segs: [Vm(0, 1)], count: 1 },
  { id: 'v-corner-road', segs: [V(0, 1), R(2, 3)], count: 2 },
  { id: 'v-three', segs: [V(0, 1, 3)], count: 2 },
  { id: 'v-three-m', segs: [Vm(0, 1, 3)], count: 1 },
  { id: 'v-three-road', segs: [V(0, 1, 3), R(2)], count: 1 },
  { id: 'v-full', segs: [Vm(0, 1, 2, 3)], count: 1 },
  // 강
  { id: 'river-spring', segs: [W(2)], count: 3 },
  { id: 'river-straight', segs: [W(0, 2)], count: 2 },
  { id: 'river-straight-f', segs: [Wf(0, 2)], count: 1 },
  { id: 'river-curve', segs: [W(2, 3)], count: 2 },
  { id: 'river-curve-f', segs: [Wf(2, 3)], count: 1 },
  { id: 'river-bridge', segs: [W(0, 2), R(1, 3)], count: 2 },
  { id: 'river-village', segs: [W(1, 3), V(0)], count: 1 },
  { id: 'river-curve-road', segs: [W(2, 3), R(0, 1)], count: 1 },
];

export const TILE_BY_ID: Record<string, TileDef> = Object.fromEntries([START_TILE, ...TILES].map((t) => [t.id, t]));

export const DX = [0, 1, 0, -1];
export const DY = [-1, 0, 1, 0];

/** 회전(r: 시계 방향 90° 단위)한 타일의 바깥 변 지형 4개 */
export function edgesOf(def: TileDef, rot: number): Terrain[] {
  const out: Terrain[] = ['field', 'field', 'field', 'field'];
  for (const s of def.segs) for (const e of s.e) out[(e + rot) % 4] = s.t;
  return out;
}

/** 회전한 조각이 닿은 변 */
export function segEdges(seg: Seg, rot: number): number[] {
  return seg.e.map((e) => (e + rot) % 4);
}
