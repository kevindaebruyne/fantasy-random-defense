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
    summonCost: 20,       // 소환 비용
    // 웨이브 시작 시 받는 고정 골드 (from ~ to 웨이브)
    waveGold: [
      { from: 1,  to: 10, gold: 60 },
      { from: 11, to: 25, gold: 100 },
      { from: 26, to: 40, gold: 120 },
    ],
  },

  // ---------- 배치 / 합성 ----------
  placement: {
    maxPerSlot: 2,   // 한 칸에 같은 등급 최대 인원 (여기에 1명 더 끌어다 놓으면 합성)
  },

  // ---------- 유닛 등급 ----------
  // chance: 소환 확률(%), statMul: 공격력 배율 (일반 기준), color: 테두리 색
  // sellPrice: 판매 가격, mergeInto: 합성 결과 등급 (null = 합성 안 됨)
  // 신화는 배율 대신 mythicUnits의 고유 능력치를 쓴다
  grades: {
    common:    { name: "일반", chance: 65,  statMul: 1,  color: "#b0b0b0", sellPrice: 10,  mergeInto: "rare" },
    rare:      { name: "희귀", chance: 25,  statMul: 3,  color: "#3d8bff", sellPrice: 30,  mergeInto: "epic" },
    epic:      { name: "영웅", chance: 8,   statMul: 10, color: "#b04dff", sellPrice: 100, mergeInto: "legendary" },
    legendary: { name: "전설", chance: 1.5, statMul: 35, color: "#ff9a1f", sellPrice: 350, mergeInto: null },
    mythic:    { name: "신화", chance: 0.5, statMul: 0,  color: "#ff2b2b", sellPrice: 600, mergeInto: null },
  },

  // ---------- 유닛 7종 (일반 등급 기준 능력치) ----------
  // damage: 공격력, attackSpeed: 초당 공격 횟수, range: 사거리(칸, Infinity = 맵 전체)
  // legendaryName: 전설 등급일 때 이름, symbol: 유닛 안에 표시할 글자
  //
  // ability: 특수 능력. normal = 일반·희귀, epic = 영웅, legendary = 전설
  //   궁수     shots: 화살 수 (화살마다 다른 몬스터), attackSpeedBonus: 공속 증가
  //   기사     stun: 기절 시간(초), stunAll: 사거리 안 몬스터 전부 기절
  //   버퍼     buffRange: 버프 범위(칸), buffBonus: 공격력·공속 증가 (겹치지 않고 가장 큰 값만)
  //   번개술사 chain: 연쇄 수(첫 대상 포함), chainRange: 다음 대상까지 최대 거리(칸), shock: 감전(정지) 시간
  //   저격수   bossBonus: 보스 추가 피해, critChance: 치명타 확률, critMul: 치명타 배율
  //   폭탄병   splash: 폭발 반지름(칸), fireDuration: 불길 지속(초), fireDpsRatio: 불길 초당 피해 (공격력 대비)
  //   얼음술사 slow: 이동속도 감소, slowDuration: 둔화 시간(초) (겹치지 않고 가장 강한 것만)
  //            freezeChance: 얼림 확률, freezeDuration: 얼림 시간(초)
  units: {
    archer: {
      name: "궁수", legendaryName: "바람의 명궁", damage: 10, attackSpeed: 1.5, range: 3, color: "#3f8fd8", symbol: "궁",
      ability: {
        normal:    { shots: 1 },
        epic:      { shots: 2 },
        legendary: { shots: 3, attackSpeedBonus: 0.5 },
      },
    },
    knight: {
      name: "기사", legendaryName: "성기사", damage: 20, attackSpeed: 0.8, range: 1, color: "#8a8f9e", symbol: "기",
      ability: {
        normal:    { stun: 0.3 },
        epic:      { stun: 0.6 },
        legendary: { stun: 0.6, stunAll: true },
      },
    },
    buffer: {
      name: "버퍼", legendaryName: "대현자", damage: 5, attackSpeed: 1.0, range: 2, color: "#3fae6a", symbol: "버",
      ability: {
        normal:    { buffRange: 2, buffBonus: 0.10 },
        epic:      { buffRange: 2, buffBonus: 0.20 },
        legendary: { buffRange: 3, buffBonus: 0.35 },
      },
    },
    lightning: {
      name: "번개술사", legendaryName: "뇌신", damage: 8, attackSpeed: 1.0, range: 3, color: "#d8c23f", symbol: "번",
      ability: {
        normal:    { chain: 3, chainRange: 2 },
        epic:      { chain: 5, chainRange: 2 },
        legendary: { chain: 8, chainRange: 2, shock: 0.5 },
      },
    },
    sniper: {
      name: "저격수", legendaryName: "매의 눈", damage: 50, attackSpeed: 0.4, range: Infinity, color: "#6b5a3f", symbol: "저",
      ability: {
        normal:    { bossBonus: 0.5 },
        epic:      { bossBonus: 1.0 },
        legendary: { bossBonus: 1.0, critChance: 0.3, critMul: 3 },
      },
    },
    bomber: {
      name: "폭탄병", legendaryName: "화염 술사", damage: 12, attackSpeed: 0.7, range: 2.5, color: "#d8603f", symbol: "폭",
      ability: {
        normal:    { splash: 1 },
        epic:      { splash: 1.5 },
        legendary: { splash: 1.5, fireDuration: 3, fireDpsRatio: 0.3 },
      },
    },
    ice: {
      name: "얼음술사", legendaryName: "서리 여왕", damage: 6, attackSpeed: 1.0, range: 2.5, color: "#6fd0e8", symbol: "얼",
      ability: {
        normal:    { slow: 0.2, slowDuration: 2 },
        epic:      { slow: 0.3, slowDuration: 2 },
        legendary: { slow: 0.4, slowDuration: 2, freezeChance: 0.1, freezeDuration: 1 },
      },
    },
  },

  // ---------- 효과 표시 시간 (초, 화면용) ----------
  effects: {
    lightning: 0.18,  // 번개 선
    explosion: 0.3,   // 폭발 원
    text: 0.7,        // "치명타!" 같은 글자
  },

  // ---------- 신화 유닛 5종 (고유 능력치, 등급 배율 없음) ----------
  // 특수 능력은 9단계에서 추가
  mythicUnits: {
    askal:     { name: "용기사 아스칼",         damage: 2000, attackSpeed: 0.5, range: 4, color: "#a02828", symbol: "용" },
    chronoa:   { name: "시간의 마녀 크로노아",  damage: 800,  attackSpeed: 1.0, range: 4, color: "#5a3fa0", symbol: "시" },
    leonhart:  { name: "검성 레온하르트",       damage: 1200, attackSpeed: 1.2, range: 2, color: "#c8c8d8", symbol: "검" },
    seraphina: { name: "성녀 세라피나",         damage: 600,  attackSpeed: 1.0, range: 3, color: "#f0d870", symbol: "성" },
    nox:       { name: "공허의 군주 녹스",      damage: 1000, attackSpeed: 1.0, range: 4, color: "#2a1a3a", symbol: "공" },
  },

  // ---------- 디버그 ----------
  debug: {
    summonSimCount: 1000, // 소환 확률 시뮬레이션 횟수
  },

  // ---------- 투사체 ----------
  projectile: {
    speed: 12, // 투사체 속도 (칸/초)
  },

  // ---------- 몬스터 종류 ----------
  // hpMul: 웨이브 체력에 곱하는 배율, speed: 초당 이동 칸 수, lifeDamage: 출구 도달 시 생명력 감소
  // isBoss: 보스 여부 (저격수 보스 추가 피해 등에 사용, 보스는 7단계에서 추가)
  monsters: {
    normal: { name: "일반", hpMul: 1, speed: 1, lifeDamage: 1, color: "#7bc96f", radius: 0.3, isBoss: false },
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
