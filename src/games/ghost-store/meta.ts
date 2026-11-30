// 「귀신도 편의점에 옵니다」 카드·소개 페이지 정보 — 사이트가 이 파일을 자동으로 찾아 등록한다
// 상세 기획: docs/games/ghost-store.md

import type { GameMeta } from '../types';

export const meta: GameMeta = {
  id: 'ghost-store',
  order: 6,
  title: '귀신도 편의점에 옵니다',
  tagline: '오늘 밤, 손님은 사람일까… 귀신일까?',
  howTo: [
    '심야 편의점 계산대에 서서 다가오는 손님을 관찰해요',
    'Z로 계산, X로 퇴치 (← → 선택 · Enter 실행), 화면 드래그나 I J K L로 둘러보기',
    '멈칫하는 걸음 · 기우는 고개 · 깜빡이는 그림자로 귀신을 가려내요 — 라운드가 지날수록 판단 시간이 짧아져요',
    '귀신을 계산해 주거나 시간을 넘기면 귀신 사진이 튀어나오고 멘탈이 깎여요',
  ],
  description: '심야 편의점에서 손님이 사람인지 귀신인지 가려내요. 현재 웹 체험판은 키보드·마우스·게임패드로 플레이해요 (VR·휴대폰 CCTV 연결 미지원).',
  devices: ['xr'],
  status: 'ready',
  thumbnail: { emoji: '👻', from: '#495057', to: '#1a1b1e' },
  playTime: '8분',
  players: '1명',
  load: () => import('./index'),
};
