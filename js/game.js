// =============================================
// game.js - 게임 로직 (웨이브, 이동, 공격, 소환, 합성)
// 1단계: 몬스터가 입구에서 출구로 이동, 출구 도달 시 생명력 감소
// =============================================

// 게임 상태 전체를 담는 객체
const game = {
  life: 0,
  wave: 0,
  monsters: [],      // 맵 위에 있는 몬스터
  spawnQueue: 0,     // 아직 나오지 않은 몬스터 수
  spawnTimer: 0,     // 다음 몬스터 등장까지 남은 시간
  isGameOver: false,
};

// 게임을 처음 상태로 되돌린다
function resetGame() {
  game.life = BALANCE.player.startLife;
  game.wave = 0;
  game.monsters = [];
  game.spawnQueue = 0;
  game.spawnTimer = 0;
  game.isGameOver = false;
}

// 웨이브 번호에 따른 일반 몬스터 체력: 50 × 1.14^(웨이브 - 1)
function getWaveHp(wave) {
  return Math.round(BALANCE.wave.baseHp * Math.pow(BALANCE.wave.hpGrowth, wave - 1));
}

// 웨이브가 진행 중인지 (나올 몬스터나 맵 위 몬스터가 남아 있음)
function isWaveRunning() {
  return game.spawnQueue > 0 || game.monsters.length > 0;
}

// 테스트용 웨이브 시작 (3단계에서 정식 웨이브 시스템으로 바뀐다)
function startWave() {
  if (game.isGameOver || isWaveRunning()) return;
  game.wave += 1;
  game.spawnQueue = BALANCE.wave.monsterCount;
  game.spawnTimer = 0; // 첫 몬스터는 바로 등장
}

// 몬스터 1마리 생성 (길의 첫 지점에서 출발)
function spawnMonster(typeKey) {
  const type = BALANCE.monsters[typeKey];
  const start = BALANCE.map.path[0];
  const hp = Math.round(getWaveHp(game.wave) * type.hpMul);

  game.monsters.push({
    type: typeKey,
    x: start.col + 0.5,   // 칸 좌표 (칸 중앙 = +0.5)
    y: start.row + 0.5,
    targetIndex: 1,       // 지금 향하고 있는 길 지점 번호
    speed: type.speed,
    hp: hp,
    maxHp: hp,
    reachedExit: false,
  });
}

// 몬스터 1마리를 dt초만큼 길을 따라 이동시킨다
function moveMonster(m, dt) {
  const path = BALANCE.map.path;
  let moveLeft = m.speed * dt; // 이번 프레임에 움직일 거리 (칸)

  // 꺾이는 지점을 지나쳐도 남은 거리만큼 계속 이동
  while (moveLeft > 0 && m.targetIndex < path.length) {
    const tx = path[m.targetIndex].col + 0.5;
    const ty = path[m.targetIndex].row + 0.5;
    const dx = tx - m.x;
    const dy = ty - m.y;
    const dist = Math.hypot(dx, dy);

    if (dist <= moveLeft) {
      m.x = tx;
      m.y = ty;
      moveLeft -= dist;
      m.targetIndex += 1;
    } else {
      m.x += (dx / dist) * moveLeft;
      m.y += (dy / dist) * moveLeft;
      moveLeft = 0;
    }
  }

  // 마지막 지점까지 도착하면 출구 도달
  if (m.targetIndex >= path.length) {
    m.reachedExit = true;
  }
}

// 매 프레임 호출: dt = 지난 프레임부터 흐른 시간(초)
function updateGame(dt) {
  if (game.isGameOver) return;

  // 1) 몬스터 등장
  if (game.spawnQueue > 0) {
    game.spawnTimer -= dt;
    if (game.spawnTimer <= 0) {
      spawnMonster("normal");
      game.spawnQueue -= 1;
      game.spawnTimer += BALANCE.wave.spawnInterval;
    }
  }

  // 2) 몬스터 이동
  for (const m of game.monsters) {
    moveMonster(m, dt);
  }

  // 3) 출구에 도달한 몬스터: 생명력 감소 후 제거
  for (const m of game.monsters) {
    if (m.reachedExit) {
      game.life -= BALANCE.monsters[m.type].lifeDamage;
    }
  }
  game.monsters = game.monsters.filter((m) => !m.reachedExit);

  // 4) 패배 판정
  if (game.life <= 0) {
    game.life = 0;
    game.isGameOver = true;
  }
}
