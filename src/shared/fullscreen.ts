// 브라우저 전체화면 (작업 표시줄·주소창·탭이 안 보이게)
// 브라우저 보안상 클릭·키 입력 처리 중에만 켤 수 있다. Esc를 누르면 브라우저가 끈다.

export function isFullscreen(): boolean {
  return !!document.fullscreenElement;
}

export function canFullscreen(): boolean {
  return !!document.documentElement.requestFullscreen && document.fullscreenEnabled !== false;
}

/** 전체화면 켜기 (이미 켜져 있거나 막히면 조용히 넘어감) */
export function enterFullscreen(): void {
  if (isFullscreen() || !canFullscreen()) return;
  document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => { /* 막히면 창 모드 그대로 */ });
}

export function toggleFullscreen(): void {
  if (isFullscreen()) document.exitFullscreen().catch(() => {});
  else enterFullscreen();
}
