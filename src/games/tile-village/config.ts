// 손으로 짓는 마을 — 밸런스 수치 (docs/games/tile-village.md 9장)
// 게임 화면에서 ` 키를 누르면 디버그 패널에서 실시간으로 바꿔 볼 수 있다.

export type ModeId = 'quick' | 'full';

export const MODES: Record<ModeId, { label: string; tiles: number; flags: number; time: string }> = {
  quick: { label: '빠른 판', tiles: 24, flags: 5, time: '약 6~8분' },
  full: { label: '정식 판', tiles: 36, flags: 7, time: '약 10~12분' },
};

export const CONFIG = {
  /** 차례 제한 시간 (초) — 넘기면 AI가 대신 놓고 깃발은 꽂지 않음 */
  turnTimeSec: 40,
  /** AI 차례 연출 시간 (ms) */
  aiThinkMs: 2000,
  /** 손목 회전 90° 스냅 + 여유각 (도) — 45° 근처에서 왔다 갔다 하지 않게 */
  rotateSnapDeg: 90,
  rotateHysteresisDeg: 12,
  /** 핀치가 잠깐 풀려도 이 시간(ms) 안에 다시 잡히면 놓지 않은 것으로 */
  pinchReleaseGraceMs: 150,
  handSmoothing: 0.35,
  /** 손 화면 가장자리 여유 (0~0.5) — 화면 끝까지 손을 뻗지 않아도 되게 */
  handMargin: 0.08,
  /** 타일 한 칸 크기 기준, 이 안이면 그 칸에 미리보기 */
  hoverSnapRadius: 0.75,
  /** 「이번 타일」을 집을 수 있는 거리 (화면 높이 비율) */
  grabRadius: 0.16,
  /** 빈칸 깜빡임 안내를 보여 주는 처음 차례 수 (사람마다) */
  hintTurns: 3,
  /** 차례 시작 배너 (ms) */
  turnIntroMs: 1100,
  /** 지형 완성 연출 (ms) */
  completeShowMs: 1400,
  /** 게임 끝 점수 계산 연출 (ms) */
  finalShowMs: 3200,

  // 점수 (기획서 4장)
  scoreRoad: 1,
  scoreRiver: 1,
  scoreRiverFish: 1,
  scoreVillage: 2,
  scoreVillageMarket: 2,
  scoreVillageIncomplete: 1,
  scoreVillageMarketIncomplete: 1,
  scorePavilion: 9,

  // AI 「보통」 평가 가중치 — 기획서에 없어서 추가
  aiOwnPointWeight: 1,
  aiOtherPointWeight: 0.8,
  aiFlagMinValue: 2.5,
  aiKeepFlags: 1,

  // 3D 시점
  camTiltDeg: 55,
  camFov: 38,
  camFitMargin: 1.1,
  /** 카메라 따라가기 부드러움 (ms) */
  camEaseMs: 450,
};
