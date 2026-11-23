// =============================================
// main.js - 게임 시작과 반복 실행(게임 루프)
// =============================================

let lastTime = 0;

function gameLoop(now) {
  // 지난 프레임부터 흐른 시간(초). 탭을 오래 비웠다 돌아와도 순간이동하지 않도록 최대 0.1초로 제한
  const dt = Math.min((now - lastTime) / 1000, 0.1);
  lastTime = now;

  // 시작 전/일시정지면 멈춤. 2배속이면 같은 프레임에 두 번 진행 (한 번에 큰 dt를 쓰지 않아 계산이 정확함)
  if (isGameRunning()) {
    for (let i = 0; i < uiState.speed; i++) updateGame(dt);
  }
  render();

  requestAnimationFrame(gameLoop);
}

resetGame();
requestAnimationFrame((now) => {
  lastTime = now;
  requestAnimationFrame(gameLoop);
});
