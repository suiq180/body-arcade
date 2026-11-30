import { embeddedGame } from '../embedded';

// remote=0: 휴대폰에서도 CCTV 리모컨 화면 대신 게임 본편을 연다.
// (휴대폰 CCTV 연결은 로컬 개발 서버의 중계 기능이 있어야 해서 정적 사이트에서는 동작하지 않는다)
export default embeddedGame('games/ghost-store/index.html?remote=0', '귀신도 편의점에 옵니다');
