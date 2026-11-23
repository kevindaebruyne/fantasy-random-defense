// =============================================
// balance.js - 모든 숫자와 데이터를 모아 두는 곳
// 밸런스 조정은 이 파일만 수정한다.
// =============================================

const BALANCE = {
  // ---------- 맵 ----------
  map: {
    cols: 18,       // 가로 칸 수
    rows: 10,       // 세로 칸 수
    tileSize: 48,   // 한 칸의 픽셀 크기

    // 몬스터가 지나가는 길 (칸 좌표, 꺾이는 지점만 적는다)
    // 첫 점은 화면 왼쪽 밖(입구), 마지막 점은 화면 오른쪽 밖(출구)
    path: [
      { col: -1, row: 1 },
      { col: 3,  row: 1 },
      { col: 3,  row: 7 },
      { col: 8,  row: 7 },
      { col: 8,  row: 2 },
      { col: 13, row: 2 },
      { col: 13, row: 8 },
      { col: 18, row: 8 },
    ],

    // 유닛 배치 칸 (길 바로 옆, 첫 맵은 16칸)
    slots: [
      { col: 2,  row: 2 },
      { col: 4,  row: 3 },
      { col: 2,  row: 5 },
      { col: 4,  row: 5 },
      { col: 5,  row: 6 },
      { col: 7,  row: 6 },
      { col: 6,  row: 8 },
      { col: 7,  row: 4 },
      { col: 9,  row: 4 },
      { col: 10, row: 1 },
      { col: 11, row: 3 },
      { col: 12, row: 5 },
      { col: 14, row: 4 },
      { col: 14, row: 6 },
      { col: 15, row: 7 },
      { col: 16, row: 9 },
    ],
  },

  // ---------- 플레이어 ----------
  player: {
    startLife: 20,
  },

  // ---------- 골드 ----------
  gold: {
    startGold: 60,        // 웨이브 1 시작 전 골드
    summonCost: 20,       // 소환 비용 (지금은 테스트 궁수 배치 비용)
    // 웨이브 시작 시 받는 고정 골드 (from ~ to 웨이브)
    waveGold: [
      { from: 1,  to: 10, gold: 60 },
      { from: 11, to: 25, gold: 100 },
      { from: 26, to: 40, gold: 120 },
    ],
  },

  // ---------- 유닛 등급 ----------
  // statMul: 공격력 배율 (일반 기준)
  grades: {
    common: { name: "일반", statMul: 1, color: "#d8d8d8" },
  },

  // ---------- 유닛 종류 (일반 등급 기준 능력치) ----------
  // damage: 공격력, attackSpeed: 초당 공격 횟수, range: 사거리(칸)
  units: {
    archer: { name: "궁수", damage: 10, attackSpeed: 1.5, range: 3, color: "#3f8fd8", symbol: "궁" },
  },

  // ---------- 투사체 ----------
  projectile: {
    arrowSpeed: 12, // 화살 속도 (칸/초)
  },

  // ---------- 몬스터 종류 ----------
  // hpMul: 웨이브 체력에 곱하는 배율, speed: 초당 이동 칸 수, lifeDamage: 출구 도달 시 생명력 감소
  monsters: {
    normal: { name: "일반", hpMul: 1, speed: 1, lifeDamage: 1, color: "#7bc96f", radius: 0.3 },
  },

  // ---------- 웨이브 ----------
  wave: {
    totalWaves: 40,       // 이 웨이브까지 버티면 클리어
    monsterCount: 20,     // 웨이브당 몬스터 수
    spawnInterval: 0.8,   // 몬스터 등장 간격 (초)
    baseHp: 35,           // 1웨이브 일반 몬스터 체력
    hpGrowth: 1.14,       // 웨이브마다 체력 배율
  },
};
