// =============================================
// sound.js - 효과음 (Web Audio API로 코드에서 소리를 만든다, 소리 파일 없음)
// 11단계: 소환/합성/강화/판매/공격/처치/생명력/보스/증강/게임 오버/클리어
// 배경음악: 곡 7개 (악보는 balance.js의 BGM)
// =============================================

const Sound = (() => {
  // 공격 소리는 동시에 이 개수까지만 (너무 시끄럽지 않게)
  const MAX_ATTACK_VOICES = 4;
  // 같은 소리를 너무 자주 내지 않게 하는 최소 간격 (초)
  const MIN_GAP = { attack: 0.05, kill: 0.06, castleHit: 0.08 }; // castleHit: 성 피해 3종 묶음

  let ctx = null;        // AudioContext (처음 쓸 때 만든다: 브라우저는 클릭 이후에만 소리를 허용)
  let master = null;     // 전체 볼륨
  let volume = 0.6;      // 0 ~ 1
  let muted = false;
  let activeAttacks = 0; // 지금 울리고 있는 공격 소리 수
  const lastPlayed = {}; // 소리 종류별 마지막 재생 시각

  // 저장된 설정 불러오기 (저장소를 못 쓰는 환경이면 기본값)
  try {
    const saved = JSON.parse(localStorage.getItem("td-sound") || "null");
    if (saved) {
      volume = typeof saved.volume === "number" ? saved.volume : volume;
      muted = !!saved.muted;
    }
  } catch (e) { /* 무시 */ }

  function save() {
    try { localStorage.setItem("td-sound", JSON.stringify({ volume, muted })); } catch (e) { /* 무시 */ }
  }

  function ensureContext() {
    if (ctx) return ctx;
    const AC = typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.connect(ctx.destination);
    applyVolume();
    if (typeof BALANCE !== "undefined" && BALANCE.BGM) setupMusic();
    return ctx;
  }

  function applyVolume() {
    if (master) master.gain.value = muted ? 0 : volume * 0.5;
  }

  // 사용자가 클릭했을 때 불러서 소리를 켠다 (시작 버튼 등)
  function unlock() {
    const c = ensureContext();
    if (c && c.state === "suspended") c.resume();
  }

  // ---------- 소리 재료 ----------

  // 음 하나: 주파수 freq에서 (slideTo가 있으면 그쪽으로 미끄러지며) dur초
  function tone(freq, dur, { type = "sine", vol = 0.3, delay = 0, slideTo = null, attack = 0.005 } = {}) {
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
    return dur + delay;
  }

  // 잡음: 필터로 높은/낮은 소리를 골라 "쉭", "쾅" 같은 소리
  function noise(dur, { vol = 0.3, delay = 0, filter = "lowpass", freq = 1000, slideTo = null, q = 1 } = {}) {
    const t = ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (slideTo) f.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(gain).connect(master);
    src.start(t);
    src.stop(t + dur + 0.02);
    return dur + delay;
  }

  // 음 여러 개를 차례로 (아르페지오)
  function arpeggio(freqs, step, opts) {
    let end = 0;
    freqs.forEach((f, i) => { end = Math.max(end, tone(f, opts.dur || 0.25, { ...opts, delay: (opts.delay || 0) + i * step })); });
    return end;
  }

  // ---------- 소리 목록 ----------

  const SOUNDS = {
    // 소환 (등급이 높을수록 음이 많고 밝아짐)
    summon_common:    () => tone(520, 0.12, { type: "triangle", vol: 0.25 }),
    summon_rare:      () => arpeggio([520, 780], 0.07, { type: "triangle", vol: 0.25, dur: 0.18 }),
    summon_epic:      () => arpeggio([523, 659, 784], 0.07, { type: "triangle", vol: 0.28, dur: 0.25 }),
    summon_legendary: () => {
      arpeggio([523, 659, 784, 1047], 0.08, { type: "square", vol: 0.12, dur: 0.3 });
      return tone(1568, 0.6, { type: "sine", vol: 0.12, delay: 0.32 });
    },
    // 신화: 낮은 울림 + 큰 화음 + 반짝이는 소리
    summon_mythic: () => {
      tone(65, 1.4, { type: "sawtooth", vol: 0.2, slideTo: 130 });
      [261, 329, 392, 523, 659].forEach((f) => tone(f, 1.6, { type: "triangle", vol: 0.1, delay: 0.15, attack: 0.08 }));
      for (let i = 0; i < 8; i++) tone(1500 + i * 220, 0.15, { type: "sine", vol: 0.08, delay: 0.3 + i * 0.06 });
      return noise(1.2, { vol: 0.12, filter: "highpass", freq: 3000, slideTo: 9000, delay: 0.1 });
    },

    merge: () => {
      tone(300, 0.3, { type: "sawtooth", vol: 0.1, slideTo: 900 });
      return arpeggio([880, 1175], 0.08, { type: "sine", vol: 0.2, dur: 0.3, delay: 0.25 });
    },
    upgrade: () => {
      noise(0.08, { vol: 0.35, filter: "bandpass", freq: 2500, q: 4 }); // 망치 "깡"
      tone(1200, 0.4, { type: "square", vol: 0.06 });
      return tone(660, 0.3, { type: "triangle", vol: 0.2, delay: 0.1, slideTo: 990 });
    },
    // 판매: 동전 "띠링" (높은 음 두 개가 빠르게, 살짝 쇳소리)
    sell: () => {
      tone(1976, 0.08, { type: "square", vol: 0.06 });
      tone(1976, 0.08, { type: "sine", vol: 0.18 });
      tone(2637, 0.3, { type: "square", vol: 0.05, delay: 0.07 });
      return tone(2637, 0.3, { type: "sine", vol: 0.18, delay: 0.07 });
    },

    // 공격 (짧고 작게)
    attack_archer:    () => tone(700, 0.08, { type: "triangle", vol: 0.08, slideTo: 300 }),
    attack_knight:    () => noise(0.09, { vol: 0.12, filter: "bandpass", freq: 1800, slideTo: 600, q: 2 }),
    attack_buffer:    () => tone(880, 0.1, { type: "sine", vol: 0.05 }),
    attack_lightning: () => noise(0.12, { vol: 0.1, filter: "highpass", freq: 2500 }),
    attack_sniper:    () => noise(0.12, { vol: 0.18, filter: "lowpass", freq: 3000, slideTo: 200 }),
    attack_bomber:    () => noise(0.25, { vol: 0.2, filter: "lowpass", freq: 600, slideTo: 80 }),
    attack_ice:       () => tone(1600, 0.1, { type: "sine", vol: 0.06, slideTo: 2400 }),
    attack_mythic_askal: () => noise(0.4, { vol: 0.2, filter: "lowpass", freq: 900, slideTo: 150 }),
    attack_mythic:    () => tone(440, 0.15, { type: "sawtooth", vol: 0.05, slideTo: 880 }),

    kill: () => tone(400, 0.07, { type: "square", vol: 0.04, slideTo: 150 }),
    // 성 피해: 몬스터가 출구에 닿아 생명력이 줄 때 (일반 / 엘리트 / 보스)
    castleHit_normal: () => {
      tone(160, 0.18, { type: "sine", vol: 0.35, slideTo: 55 });
      return noise(0.25, { vol: 0.18, filter: "lowpass", freq: 900, slideTo: 300 });
    },
    castleHit_elite: () => {
      tone(150, 0.25, { type: "sine", vol: 0.38, slideTo: 45 });
      tone(150, 0.25, { type: "sine", vol: 0.38, slideTo: 45, delay: 0.09 });
      return noise(0.45, { vol: 0.22, filter: "lowpass", freq: 1200, slideTo: 250 });
    },
    castleHit_boss: () => {
      tone(110, 0.45, { type: "sine", vol: 0.45, slideTo: 32 });
      tone(110, 0.45, { type: "sine", vol: 0.4, slideTo: 32, delay: 0.12 });
      noise(0.9, { vol: 0.26, filter: "lowpass", freq: 1400, slideTo: 150 });
      // 아주 낮은 울림: 톱니파를 저역 필터로
      const t = ctx.currentTime;
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = 38;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 120;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.35, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
      o.connect(lp).connect(g).connect(master);
      o.start(t);
      o.stop(t + 0.92);
      return 0.9;
    },
    shield: () => arpeggio([988, 1319], 0.06, { type: "sine", vol: 0.15, dur: 0.3 }),

    // 보스 등장 경고: 사이렌 (높낮이가 오르내리는 소리 3번) + 낮은 북소리
    bossWarning: () => {
      const cycle = 0.6;
      for (let i = 0; i < 3; i++) {
        const t = i * cycle;
        tone(440, cycle / 2, { type: "sawtooth", vol: 0.1, delay: t, slideTo: 880, attack: 0.03 });
        tone(880, cycle / 2, { type: "sawtooth", vol: 0.1, delay: t + cycle / 2, slideTo: 440, attack: 0.01 });
        noise(0.3, { vol: 0.3, filter: "lowpass", freq: 180, delay: t });
      }
      return cycle * 3;
    },
    bossDefeat: () => arpeggio([392, 523, 659, 784], 0.1, { type: "triangle", vol: 0.2, dur: 0.4 }),
    timeStop: () => tone(1200, 0.6, { type: "sine", vol: 0.12, slideTo: 300 }),
    execute: () => tone(200, 0.3, { type: "sawtooth", vol: 0.1, slideTo: 60 }),

    augmentOpen: () => {
      for (let i = 0; i < 6; i++) tone(1047 + i * 180, 0.4, { type: "sine", vol: 0.07, delay: i * 0.05 });
      return 0.7;
    },
    augmentPick: () => arpeggio([784, 1047, 1319], 0.06, { type: "triangle", vol: 0.2, dur: 0.35 }),
    // 새로고침: 카드를 촤라락 섞는 소리 (짧은 "탁" 소리 여러 개 + 마지막에 카드를 모으는 "톡")
    reroll: () => {
      noise(0.35, { vol: 0.06, filter: "bandpass", freq: 1800, slideTo: 3500, q: 1 }); // 스치는 소리
      for (let i = 0; i < 9; i++) {
        noise(0.03, { vol: 0.22, filter: "bandpass", freq: 2500 + Math.random() * 1500, q: 4, delay: i * 0.032 });
      }
      return noise(0.06, { vol: 0.25, filter: "lowpass", freq: 900, delay: 0.34 });
    },

    gameOver: () => arpeggio([392, 349, 311, 262], 0.28, { type: "triangle", vol: 0.25, dur: 0.6 }),
    clear: () => {
      arpeggio([523, 659, 784, 1047], 0.13, { type: "square", vol: 0.1, dur: 0.3 });
      [523, 659, 784, 1047].forEach((f) => tone(f, 1.4, { type: "triangle", vol: 0.1, delay: 0.6, attack: 0.05 }));
      return 2;
    },
    click: () => tone(660, 0.05, { type: "triangle", vol: 0.08 }),
    swap: () => noise(0.12, { vol: 0.1, filter: "bandpass", freq: 600, slideTo: 1800, q: 1.5 }), // 두 칸 맞바꾸기 "슉"
    error: () => tone(180, 0.15, { type: "square", vol: 0.08 }),
  };

  // 장 전환: 잡음을 대역 필터로 낮은 소리 → 높은 소리로 올리는 "휙" + 그 장의 짧은 음들 (chapter_1 ~ chapter_4)
  if (typeof CHAPTERS !== "undefined" && typeof BALANCE !== "undefined") {
    const cfg = BALANCE.effects.chapter;
    for (const ch of CHAPTERS) {
      SOUNDS["chapter_" + ch.id] = () => {
        noise(cfg.whooshTime, { vol: 0.35, filter: "bandpass", freq: cfg.whooshFrom, slideTo: cfg.whooshTo, q: 1.5 });
        const s = ch.sound;
        return arpeggio(s.notes, cfg.noteGap, { type: s.type, vol: s.vol, dur: 0.28, delay: cfg.noteStart });
      };
    }
  }

  // 소리 재생 (이름이 없거나 소리를 낼 수 없으면 조용히 무시)
  function play(name) {
    if (muted || !SOUNDS[name]) return;
    const c = ensureContext();
    if (!c || c.state !== "running") return;

    const isAttack = name.startsWith("attack_");
    const groupKey = isAttack ? "attack" : name.startsWith("castleHit") ? "castleHit" : name;
    const gap = MIN_GAP[groupKey] || 0;
    const now = c.currentTime;
    if (gap && lastPlayed[groupKey] !== undefined && now - lastPlayed[groupKey] < gap) return;
    if (isAttack && activeAttacks >= MAX_ATTACK_VOICES) return;
    lastPlayed[groupKey] = now;

    const length = SOUNDS[name]() || 0.2;
    if (isAttack) {
      activeAttacks += 1;
      setTimeout(() => { activeAttacks = Math.max(0, activeAttacks - 1); }, length * 1000);
    }
  }

  // =============================================
  // 배경음악: 악보·빠르기·음량은 balance.js의 BGM, 여기서는 악기 소리와 재생 순서(스케줄러)
  // setInterval로 조금 앞을 내다보며 AudioContext 시간에 맞춰 음을 예약한다 (박자가 틀어지지 않게)
  // =============================================

  let musicOn = true;       // 음악 켜기/끄기 (효과음과 따로)
  try {
    if (localStorage.getItem("td-music") === "off") musicOn = false;
  } catch (e) { /* 저장소를 못 쓰면 켜진 상태로 */ }

  let musicOut = null;      // 음악 전용 음량 → 압축기 → master
  let noiseBuffer = null;   // 북에 쓰는 흰 소음 1초 (한 번 만들어 재사용)
  let musicTimer = null;
  let wantTrack = null;     // 지금 틀어야 하는 곡 이름 (ui.js가 알려 줌)
  let wantHold = false;     // 일시정지 중이면 true
  let nextFade = null;      // 다음 곡 바꿈에만 쓰는 줄었다 커지는 시간 { sec, until }
  let player = null;        // 지금 곡: { key, song, bus, step, nextTime, done }
  const parsedSongs = {};

  function setupMusic() {
    musicOut = ctx.createGain();
    musicOut.gain.value = BGM().musicScale;
    const comp = ctx.createDynamicsCompressor();
    musicOut.connect(comp).connect(master);
    const len = ctx.sampleRate;
    noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    musicTimer = setInterval(musicTick, BGM().tickMs);
  }

  function BGM() { return BALANCE.BGM; }

  // ---------- 악보 읽기 ----------

  const NOTE_NUM = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function noteFreq(name) {
    const m = /^([A-G])(#?)(-?\d)$/.exec(name);
    if (!m) return null;
    const midi = 12 * (Number(m[3]) + 1) + NOTE_NUM[m[1]] + (m[2] ? 1 : 0);
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function tokens(str) { return (str || "").trim().split(/\s+/).filter(Boolean); }

  // 성부 하나: 칸마다 { freq, steps } (음이 시작하는 칸) 또는 null ("-")
  function parseVoice(v) {
    const list = tokens(v.notes);
    const events = list.map((tok, i) => {
      if (tok === "-") return null;
      let j = i + 1;
      while (j < list.length && list[j] === "-") j++;
      return { freq: noteFreq(tok), steps: j - i };
    });
    return { inst: v.inst, vol: v.vol, events, len: list.length };
  }

  function getSong(key) {
    if (parsedSongs[key]) return parsedSongs[key];
    const s = BGM().songs[key];
    if (!s) return null;
    const voices = s.voices.map(parseVoice);
    const drums = tokens(s.drums);
    parsedSongs[key] = {
      stepSec: 60 / s.bpm / 2,
      loop: s.loop,
      voices,
      drums,
      length: Math.max(drums.length, ...voices.map((v) => v.len)),
    };
    return parsedSongs[key];
  }

  // ---------- 악기 ----------

  // 소리 크기 변화: 아주 작게 시작 → a초 동안 커짐 → 유지 → 끝나기 전 r초 동안 작아짐
  function envelope(g, t, dur, vol, a, r) {
    const aEnd = t + Math.min(a, dur * 0.5);
    const rStart = Math.max(aEnd, t + dur - r);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, aEnd);
    g.gain.setValueAtTime(vol, rStart);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }

  // 시작 음량에서 바로 줄어드는 소리 (튕기는 소리)
  function decay(g, t, dur, vol) {
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }

  function osc(type, freq, t, end, dest) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.connect(dest);
    o.start(t);
    o.stop(end + 0.02);
    return o;
  }

  function filter(type, freq, dest) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.connect(dest);
    return f;
  }

  function gainTo(dest) {
    const g = ctx.createGain();
    g.connect(dest);
    return g;
  }

  // sustain: 일시정지 뒤 이어서 틀 때 이어지던 음을 다시 내는 악기
  const INSTRUMENTS = {
    flute: { sustain: true, play(f, t, dur, vol, out) {
      const g = gainTo(out);
      envelope(g, t, dur, vol, 0.04, 0.08);
      const o = osc("triangle", f, t, t + dur, g);
      // 떨림: 5Hz, 0.25초에 걸쳐 주파수의 0.6%까지 깊어짐
      const depth = ctx.createGain();
      depth.gain.setValueAtTime(0, t);
      depth.gain.linearRampToValueAtTime(f * 0.006, t + 0.25);
      depth.connect(o.frequency);
      osc("sine", 5, t, t + dur, depth);
    } },
    shawm: { sustain: true, play(f, t, dur, vol, out) {
      const d = dur * 0.92;
      const g = gainTo(out);
      envelope(g, t, d, vol, 0.01, 0.05);
      osc("square", f, t, t + d, filter("lowpass", 2200, g));
    } },
    brass: { sustain: true, play(f, t, dur, vol, out) {
      const d = dur * 0.96;
      const g = gainTo(out);
      envelope(g, t, d, vol, 0.06, 0.12);
      const lp = filter("lowpass", 500, g);
      lp.frequency.setValueAtTime(500, t);
      lp.frequency.linearRampToValueAtTime(1400, t + 0.15);
      osc("sawtooth", f, t, t + d, lp);
      osc("sawtooth", f * 1.005, t, t + d, lp);
    } },
    lute: { sustain: false, play(f, t, dur, vol, out) {
      const d = Math.min(0.7, Math.max(0.25, dur));
      const g = gainTo(out);
      decay(g, t, d, vol);
      osc("square", f, t, t + d, filter("lowpass", 1600, g));
    } },
    harp: { sustain: false, play(f, t, dur, vol, out) {
      const g = gainTo(out);
      decay(g, t, 0.9, vol);
      osc("triangle", f, t, t + 0.9, g);
    } },
    drone: { sustain: true, play(f, t, dur, vol, out) {
      const g = gainTo(out);
      envelope(g, t, dur, vol, 0.3, 0.3);
      const lp = filter("lowpass", 500, g);
      osc("sawtooth", f, t, t + dur, lp);
      osc("sawtooth", f * 1.5, t, t + dur, lp);
    } },
    organ: { sustain: true, play(f, t, dur, vol, out) {
      const g = gainTo(out);
      envelope(g, t, dur, vol, 0.15, 0.2);
      const lp = filter("lowpass", 650, g);
      osc("sawtooth", f, t, t + dur, lp);
      osc("sawtooth", f * 1.5, t, t + dur, lp);
      osc("sawtooth", f / 2, t, t + dur, lp);
      osc("square", (f / 2) * 1.003, t, t + dur, lp);
    } },
    // 장별 곡 악기 (frost: tri, sine, bell / fire: square, sawLow)
    tri: { sustain: true, play(f, t, dur, vol, out) {
      const d = dur * 0.95;
      const g = gainTo(out);
      envelope(g, t, d, vol, 0.02, 0.08);
      osc("triangle", f, t, t + d, g);
    } },
    sine: { sustain: true, play(f, t, dur, vol, out) {
      const d = dur * 0.95;
      const g = gainTo(out);
      envelope(g, t, d, vol, 0.03, 0.1);
      osc("sine", f, t, t + d, g);
    } },
    bell: { sustain: false, play(f, t, dur, vol, out) {
      const g = gainTo(out);
      decay(g, t, 0.35, vol);
      osc("sine", f, t, t + 0.35, g);
    } },
    square: { sustain: true, play(f, t, dur, vol, out) {
      const d = dur * 0.9;
      const g = gainTo(out);
      envelope(g, t, d, vol, 0.005, 0.04);
      osc("square", f, t, t + d, g);
    } },
    sawLow: { sustain: false, play(f, t, dur, vol, out) {
      const d = dur * 0.9;
      const g = gainTo(out);
      envelope(g, t, d, vol, 0.005, 0.04);
      osc("sawtooth", f, t, t + d, filter("lowpass", 900, g));
    } },
    pulse: { sustain: false, play(f, t, dur, vol, out) {
      const d = Math.min(dur * 0.9, 0.25);
      const g = gainTo(out);
      decay(g, t, d, vol);
      osc("square", f, t, t + d, filter("lowpass", 350, g));
    } },
  };

  // ---------- 북 ----------

  // 낮게 떨어지는 사인파 (쿵)
  function thump(t, from, to, vol, dur, out) {
    const g = gainTo(out);
    decay(g, t, dur, vol);
    const o = osc("sine", from, t, t + dur, g);
    o.frequency.exponentialRampToValueAtTime(to, t + dur);
  }

  // 흰 소음을 필터로 걸러서 (스네어, 찰랑, 심벌)
  function hiss(t, type, freq, vol, dur, out) {
    const g = gainTo(out);
    decay(g, t, dur, vol);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.connect(filter(type, freq, g));
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  function bigDrum(t, out) {
    thump(t, 95, 42, 0.7, 0.6, out);
    hiss(t, "lowpass", 200, 0.3, 0.15, out);
  }

  const DRUMS = {
    K: (t, out) => thump(t, 130, 55, 0.45, 0.2, out),
    T: bigDrum,
    s: (t, out) => hiss(t, "bandpass", 1800, 0.22, 0.12, out),
    h: (t, out) => hiss(t, "highpass", 7000, 0.07, 0.04, out),
    X: (t, out) => { bigDrum(t, out); hiss(t, "highpass", 3000, 0.16, 1, out); },
    B: (t, out) => thump(t, 120, 45, 0.45, 0.12, out),          // fire 곡 1·3박 쿵
    n: (t, out) => hiss(t, "highpass", 1500, 0.12, 0.09, out),  // fire 곡 2·4박 짧은 잡음
  };

  // ---------- 재생 순서 관리 ----------

  function playStep(p, step, t) {
    const song = p.song;
    for (const v of song.voices) {
      const ev = v.events[step % v.len];
      if (ev && ev.freq && INSTRUMENTS[v.inst]) INSTRUMENTS[v.inst].play(ev.freq, t, ev.steps * song.stepSec, v.vol, p.bus);
    }
    if (song.drums.length > 0) {
      const d = DRUMS[song.drums[step % song.drums.length]];
      if (d) d(t, p.bus);
    }
  }

  // 곡 하나의 소리 통로 (곡마다 따로 두어서 바뀔 때 하나만 줄일 수 있게)
  function makeBus(t, fade) {
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0.0001, t);
    bus.gain.exponentialRampToValueAtTime(1, t + fade);
    bus.connect(musicOut);
    return bus;
  }

  function fadeOutBus(bus, fade) {
    const now = ctx.currentTime;
    bus.gain.cancelScheduledValues(now);
    bus.gain.setValueAtTime(Math.max(0.0001, bus.gain.value), now);
    bus.gain.exponentialRampToValueAtTime(0.0001, now + fade);
    setTimeout(() => bus.disconnect(), (fade + 0.2) * 1000);
  }

  // 새 곡: 지금 곡을 줄인 뒤 처음부터
  function switchTo(key) {
    const song = getSong(key);
    // 장이 바뀌어 곡이 바뀔 때만 더 길게 (setNextFade로 한 번만, 1초 안에 쓰지 않으면 버림)
    const fade = nextFade && performance.now() < nextFade.until ? nextFade.sec : BGM().fadeTime;
    nextFade = null;
    let start = ctx.currentTime + 0.05;
    if (player && player.bus) {
      fadeOutBus(player.bus, fade);
      start = ctx.currentTime + fade;
    }
    player = song ? { key, song, bus: makeBus(start, fade), step: 0, nextTime: start, done: false } : null;
  }

  // 멈춤: 소리를 끄고, 아직 울리지 않은 칸으로 되돌려 둔다 (이어서 틀 때 그 칸부터)
  function silence() {
    const now = ctx.currentTime;
    fadeOutBus(player.bus, BGM().pauseFade);
    player.bus = null;
    while (player.step > 0 && player.nextTime - player.song.stepSec > now) {
      player.step -= 1;
      player.nextTime -= player.song.stepSec;
      player.done = false;
    }
  }

  // 이어서 틀기: 길게 이어지던 음(지속음 등)은 남은 길이만큼 다시 낸다
  function resume() {
    const song = player.song;
    const t = ctx.currentTime + 0.05;
    player.bus = makeBus(t, BGM().pauseFade);
    player.nextTime = t;
    if (player.done) return;
    for (const v of song.voices) {
      if (!INSTRUMENTS[v.inst] || !INSTRUMENTS[v.inst].sustain) continue;
      const idx = player.step % v.len;
      if (v.events[idx]) continue;
      for (let k = idx - 1; k >= 0; k--) {
        const ev = v.events[k];
        if (!ev) continue;
        const left = ev.steps - (idx - k);
        if (left > 0 && ev.freq) INSTRUMENTS[v.inst].play(ev.freq, t, left * song.stepSec, v.vol, player.bus);
        break;
      }
    }
  }

  function musicTick() {
    if (!ctx || ctx.state !== "running") return;
    const hidden = typeof document !== "undefined" && document.hidden;
    if (wantHold || hidden || !musicOn) {
      if (player && player.bus) silence();
      return;
    }
    if (!wantTrack) return;
    if (!player || player.key !== wantTrack) switchTo(wantTrack);
    else if (!player.bus) resume();
    if (!player) return;

    const song = player.song;
    const now = ctx.currentTime;
    if (player.nextTime < now - 0.2) player.nextTime = now; // 많이 밀렸으면 지금부터
    while (!player.done && player.nextTime < now + BGM().lookahead) {
      playStep(player, player.step, player.nextTime);
      player.step += 1;
      player.nextTime += song.stepSec;
      if (!song.loop && player.step >= song.length) player.done = true;
    }
  }

  // ui.js가 매 프레임 알려 준다: 지금 틀 곡과 일시정지 여부
  function setMusic(track, hold) {
    wantTrack = track;
    wantHold = !!hold;
  }

  // 다음 곡 바꿈 한 번만 줄었다 커지는 시간을 sec초로 (장 전환)
  function setNextFade(sec) {
    nextFade = { sec, until: performance.now() + 1000 };
  }

  function setMusicOn(on) {
    musicOn = !!on;
    try { localStorage.setItem("td-music", musicOn ? "on" : "off"); } catch (e) { /* 무시 */ }
    musicTick();
  }

  // 브라우저는 첫 클릭 전에는 소리를 막는다: 첫 클릭/키 입력 때 소리를 켜면 스케줄러가 곡을 시작
  if (typeof window !== "undefined") {
    window.addEventListener("pointerdown", unlock, true);
    window.addEventListener("keydown", unlock, true);
  }
  if (typeof document !== "undefined") {
    // 탭이 숨겨지면 바로 멈추고, 돌아오면 이어서
    document.addEventListener("visibilitychange", musicTick);
  }

  return {
    play,
    unlock,
    getVolume: () => volume,
    isMuted: () => muted,
    setVolume(v) { volume = Math.min(1, Math.max(0, v)); applyVolume(); save(); },
    setMuted(m) { muted = !!m; applyVolume(); save(); },
    names: Object.keys(SOUNDS),
    setMusic,
    setNextFade,
    isMusicOn: () => musicOn,
    setMusicOn,
  };
})();
