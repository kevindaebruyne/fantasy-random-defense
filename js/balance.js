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
  // 특수 능력(기절, 연쇄, 둔화 등)은 6단계에서 추가
  units: {
    archer:    { name: "궁수",     legendaryName: "바람의 명궁", damage: 10, attackSpeed: 1.5, range: 3,        color: "#3f8fd8", symbol: "궁" },
    knight:    { name: "기사",     legendaryName: "성기사",      damage: 20, attackSpeed: 0.8, range: 1,        color: "#8a8f9e", symbol: "기" },
    buffer:    { name: "버퍼",     legendaryName: "대현자",      damage: 5,  attackSpeed: 1.0, range: 2,        color: "#3fae6a", symbol: "버" },
    lightning: { name: "번개술사", legendaryName: "뇌신",        damage: 8,  attackSpeed: 1.0, range: 3,        color: "#d8c23f", symbol: "번" },
    sniper:    { name: "저격수",   legendaryName: "매의 눈",     damage: 50, attackSpeed: 0.4, range: Infinity, color: "#6b5a3f", symbol: "저" },
    bomber:    { name: "폭탄병",   legendaryName: "화염 술사",   damage: 12, attackSpeed: 0.7, range: 2.5,      color: "#d8603f", symbol: "폭" },
    ice:       { name: "얼음술사", legendaryName: "서리 여왕",   damage: 6,  attackSpeed: 1.0, range: 2.5,      color: "#6fd0e8", symbol: "얼" },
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
