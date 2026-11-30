const role = new URLSearchParams(location.search).get('remote');
const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
const game = (location.pathname.replace(/\/$/, '') === '/cctv' || role === '1' || (role !== '0' && mobile))
  ? import('./camera-cctv.js')
  : import('./main.js');
game.catch(error => {
  console.error('게임 로딩 실패:', error);
  document.getElementById('app').textContent = '게임을 불러오지 못했습니다. 새로고침해 주세요.';
});
