// 「손으로 짓는 마을」 카드·소개 페이지 정보 — 사이트가 이 파일을 자동으로 찾아 등록한다
// 상세 기획: docs/games/tile-village.md

import type { GameMeta } from '../types';

export const meta: GameMeta = {
  id: 'tile-village',
  order: 11,
  title: '손으로 짓는 마을',
  tagline: '집고, 돌리고, 이어 붙여 땅따먹기',
  howTo: [
    '차례가 오면 왼쪽 「이번 타일」에 손을 가져가 🤏 집어요',
    '집은 채로 손목을 돌리면 타일이 90°씩 돌아가요',
    '맞닿는 변이 모두 맞는 초록 칸 위에서 ✋ 손을 펴면 놓여요',
    '놓은 타일의 길·강·마을·정자에 내 깃발을 꽂을 수 있어요',
    '지형이 완성되면 깃발이 많은 사람이 점수! 남의 마을에 이어 붙여 끼어들 수도 있어요',
    '빠른 판(24장)·정식 판(36장), 빈자리는 AI 로봇이 채워요',
    '처음이라면 그림 규칙 카드와 1분 연습 판으로 익힐 수 있어요',
  ],
  description: '땅 타일을 손으로 집어 돌려 이어 붙이고, 길·강·마을을 완성해 깃발 점수를 모으는 보드게임식 전략 게임.',
  devices: ['camera'],
  status: 'ready',
  thumbnail: { emoji: '🏘️', from: '#b2f2bb', to: '#2b8a3e' },
  playTime: '빠른 판 6~8분 · 정식 판 10~12분',
  players: '1~4명 (AI 상대 가능)',
  load: () => import('./index'),
};
