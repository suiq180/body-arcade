// 손으로 짓는 마을 — 그림 규칙 카드 4장 (처음 시작할 때 자동으로 한 번, 대기실 「📖 규칙 보기」)
// 그림은 게임과 같은 3D 타일을 작은 장면으로 한 번 그려 쓴다 (render3d.ts의 snapshotTiles).

import { CONFIG } from './config';
import { snapshotTiles, type SnapFlag, type SnapTile } from './render3d';

export interface RulePage {
  title: string;
  /** 그림 여러 장 (각각 아래 설명·표시) */
  pics: { tiles: SnapTile[]; flags?: SnapFlag[]; mark?: '✅' | '❌'; caption: string }[];
  /** 본문 (HTML — 고정 문구만) */
  body: string;
}

export function rulePages(colors: string[], flags: number): RulePage[] {
  const [c1, c2] = colors;
  return [
    {
      title: '① 손으로 타일 놓기',
      pics: [{ tiles: [{ type: 'v-cap-road', x: 0, y: 0, rot: 0 }], caption: '차례마다 이번 타일 1장' }],
      body: `<ol class="tv-steps">
        <li><b>🤏 집기</b> 화면 왼쪽 「이번 타일」에 손을 가져가 엄지·검지를 모아요</li>
        <li><b>↻ 돌리기</b> 집은 채로 손목을 돌리면 90°씩 돌아가요</li>
        <li><b>✋ 놓기</b> 지도 위 <span class="tv-ok">초록 칸</span>에서 손을 펴요</li>
      </ol><p class="small">차례마다 ${CONFIG.turnTimeSec}초. 놓은 직후엔 「↩ 다시 집기」로 되돌릴 수 있어요.</p>`,
    },
    {
      title: '② 맞닿는 변이 모두 맞아야 해요',
      pics: [
        { tiles: [{ type: 'start', x: 0, y: 0, rot: 0 }, { type: 'road-straight', x: 1, y: 0, rot: 1 }], mark: '✅', caption: '길 ↔ 길' },
        { tiles: [{ type: 'start', x: 0, y: 0, rot: 0 }, { type: 'road-straight', x: 1, y: 0, rot: 0 }], mark: '❌', caption: '길 ↔ 들판' },
      ],
      body: `<p>길은 길끼리, 강은 강끼리, 마을은 마을끼리, 들판은 들판끼리 닿아야 놓여요.</p>
        <p class="small">맞는 칸 위에선 <span class="tv-ok">초록</span>, 안 맞으면 <span class="tv-bad">빨강</span> — 빨강이면 손목을 돌려 보세요.</p>`,
    },
    {
      title: '③ 깃발 꽂고 완성하면 점수',
      pics: [{
        tiles: [{ type: 'start', x: 0, y: 0, rot: 0 }, { type: 'v-cap', x: 0, y: -1, rot: 2 }],
        flags: [{ x: 0, y: -1, type: 'v-cap', rot: 2, seg: 0, color: c1 }],
        caption: '성벽이 다 둘러싸인 마을 = 완성!',
      }],
      body: `<p>타일을 놓은 뒤 그 타일의 길·강·마을·정자에 <b>내 깃발</b>을 꽂을 수 있어요 (깃발 ${flags}개).</p>
        <table class="tv-score"><tbody>
          <tr><td>🚶 길</td><td>양 끝이 막히면</td><td>1장당 <b>1점</b></td></tr>
          <tr><td>🌊 강</td><td>양 끝이 막히면</td><td>1장당 <b>1점</b> + 물고기 1점</td></tr>
          <tr><td>🏘️ 마을</td><td>성벽이 다 둘러싸이면</td><td>1장당 <b>2점</b> + 장터 2점</td></tr>
          <tr><td>🏮 정자</td><td>주변 8칸이 다 차면</td><td><b>9점</b></td></tr>
        </tbody></table>
        <p class="small">완성되면 깃발은 다시 내 손으로 돌아와요.</p>`,
    },
    {
      title: '④ 깃발 싸움과 게임 끝',
      pics: [{
        tiles: [{ type: 'road-straight', x: -1, y: 0, rot: 1 }, { type: 'start', x: 0, y: 0, rot: 0 }, { type: 'road-straight', x: 1, y: 0, rot: 1 }],
        flags: [{ x: -1, y: 0, type: 'road-straight', rot: 1, seg: 0, color: c1 }, { x: 1, y: 0, type: 'road-straight', rot: 1, seg: 0, color: c2 }],
        caption: '이어진 길에 깃발 1 대 1 → 둘 다 점수',
      }],
      body: `<p>이미 깃발이 있는 지형엔 새로 못 꽂아요. 하지만 <b>타일로 이어 붙이면 합쳐져요</b> → 깃발이 더 많은 사람이 점수를 독차지, 같으면 모두 받아요.</p>
        <p class="small">타일을 다 쓰면 끝. 미완성 지형도 깃발 주인이 점수를 받아요 (길·강 1장당 1점, 마을 1장당 1점, 정자는 채워진 칸 + 1점).</p>`,
    },
  ];
}

/** 그림을 그려 둔다 (처음 열 때 한 번) */
export function renderPics(pages: RulePage[]): string[][] {
  return pages.map((p) => p.pics.map((pic) => snapshotTiles(pic.tiles, pic.flags ?? [], pic.tiles.length > 1 ? 420 : 300, 220)));
}
