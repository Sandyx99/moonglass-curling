// MOONGLASS — Aurora Curling on a Frozen Lake.
// Game orchestration: screens (cinematic menu, rink/rival setup, career ladder, help),
// the match state machine (aim → charge → delivery → slide & sweep → resolve → measure →
// score), input, save slots, and the HUD. Physics and tactics live in engine.js, the night
// scene in render.js, content in data.js, synthesized sound in audio.js. No network, no
// external assets: everything is drawn and sounded from code.

import {
  RINKS, RIVALS, DIVISIONS, CALLS, HELP_LINES, CROWD_LINES, END_LINES,
  TEAM_NAMES, TEAM_COLOURS,
} from './data.js';
import {
  SHEET, makeRng, makeStone, cloneStone, stepWorld, anyMoving, speedOf,
  scoreEnd, measurePair, callTarget, planAiShot, chooseAiCall, previewPath,
  drawSpeed, powerToSpeed, speedToPower, polishLane, fadeLanes,
  inHouse, inFreeGuardZone, distToButton, otherTeam, bestStone,
} from './engine.js';
import {
  W, H, proj, drawScene, drawMagnifier, drawMeasure, drawStone,
  panel, roundRect, text, glowText,
} from './render.js';
import { SoundBank } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const sound = new SoundBank();

// Game camera: pulled up a touch so the delivery lunge at the hack stays in frame above
// the call bar instead of sliding underneath it.
const GAME_VIEW = { zoom: 0.96, lift: -46 };

const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');
const seed = Number(params.get('seed') || 1);
const rng = makeRng(seed * 1013904223 % 2147483647);

// --------------------------------------------------------------------------- state
const G = {
  screen: 'menu',           // menu | setup | career | game
  helpOpen: false,
  paused: false,
  time: 0,
  mouse: { x: W / 2, y: H / 2, down: false, scrub: 0, lastX: W / 2, lastY: H / 2 },
  buttons: [],
  snow: [],
  spray: [],
  slot: 1,
  save: null,
  setup: { mode: 'quick', rinkIdx: 9, rivalIdx: 13, ends: 10 },
  match: null,
  banner: '',
  bannerSub: '',
  bannerT: 0,
  frozen: false,            // staged screenshot scenes hold still
};

for (let i = 0; i < 150; i++) {
  G.snow.push({
    x: rng() * W, y: rng() * H, r: 0.8 + rng() * 2.2,
    vy: 14 + rng() * 30, drift: rng() * Math.PI * 2, alpha: 0.25 + rng() * 0.6,
  });
}

// --------------------------------------------------------------------------- saves
// Three independent save slots in localStorage: career progress, lifetime stats, settings
// and last setup choices. Everything is best-effort — private browsing may refuse storage,
// in which case the game simply plays without remembering.
function defaultSave() {
  return {
    unlocked: 0, beaten: [], wins: 0, losses: 0, endsWon: 0, stonesThrown: 0,
    sfx: true, music: true, rinkIdx: 9, rivalIdx: 13, ends: 10,
  };
}
function loadSave(slot) {
  try {
    const raw = localStorage.getItem(`moonglass-slot-${slot}`);
    if (raw) return { ...defaultSave(), ...JSON.parse(raw) };
  } catch (e) { /* storage unavailable */ }
  return defaultSave();
}
function storeSave() {
  try {
    localStorage.setItem(`moonglass-slot-${G.slot}`, JSON.stringify(G.save));
  } catch (e) { /* storage unavailable */ }
}
function applySave() {
  G.save = loadSave(G.slot);
  G.setup.rinkIdx = G.save.rinkIdx;
  G.setup.rivalIdx = G.save.rivalIdx;
  G.setup.ends = G.save.ends;
  sound.setSfx(G.save.sfx);
  sound.setMusic(G.save.music);
}
applySave();

function setBanner(main, sub = '', seconds = 3.4) {
  G.banner = main;
  G.bannerSub = sub;
  G.bannerT = seconds;
  if (statusEl) statusEl.textContent = sub ? `${main} ${sub}` : main;
}

// --------------------------------------------------------------------------- match setup
function newMatch(mode, rinkIdx, rivalIdx, ends) {
  const match = {
    mode,                       // quick | career | practice
    rink: RINKS[rinkIdx],
    rinkIdx,
    rival: RIVALS[rivalIdx],
    rivalIdx,
    endsTotal: ends,
    end: 1,
    scores: { you: 0, ai: 0 },
    endScores: [],              // { you, ai } per completed end
    hammer: 'ai',               // rival holds hammer first; you throw first
    stones: [],
    lanes: new Map(),
    scars: [],
    thrown: 0,                  // stones delivered this end (0..16)
    phase: 'aim',               // aim|charge|delivery|slide|settle|measure|endResult|matchResult|aiThink
    phaseT: 0,
    callId: 'draw',
    aiCallId: null,
    aimAngle: 0,
    spin: 0,
    power: 50,
    charging: false,
    delivery: null,             // { stone, shot, progress }
    activeStone: null,
    sweeping: false,
    aiPlan: null,
    preShot: null,              // snapshot for the free-guard rule
    measure: null,
    endOutcome: null,
    practiceThrown: 0,
    lastScorer: null,
    extraEnd: false,
    finished: false,
    winner: null,
  };
  G.match = match;
  G.screen = 'game';
  G.paused = false;
  startEnd(match, true);
  return match;
}

function firstThrower(match) {
  return otherTeam(match.hammer);
}
function currentTeam(match) {
  if (match.mode === 'practice') return 'you';
  const first = firstThrower(match);
  return match.thrown % 2 === 0 ? first : otherTeam(first);
}
function stonesLeftFor(match, team) {
  if (match.mode === 'practice') return Infinity;
  let left = 0;
  for (let i = match.thrown; i < 16; i++) {
    const t = i % 2 === 0 ? firstThrower(match) : otherTeam(firstThrower(match));
    if (t === team) left++;
  }
  return left;
}

function startEnd(match, first = false) {
  match.stones = [];
  match.thrown = 0;
  match.activeStone = null;
  match.delivery = null;
  match.measure = null;
  match.endOutcome = null;
  if (!first) {
    fadeLanes(match.lanes, 0.45);                    // lanes remember, but dimly
    match.scars = match.scars.slice(-Math.ceil(match.scars.length / 2));
  }
  const hammerName = match.hammer === 'you' ? 'You hold' : `${match.rival.name.split(' ')[0]} holds`;
  if (match.mode === 'practice') {
    setBanner('Practice ice', 'Free throws. Sweep lanes, test curl, press C to clear.', 4);
  } else {
    setBanner(
      match.extraEnd ? 'Extra end — winner takes the match' : `End ${match.end} of ${match.endsTotal}`,
      `${hammerName} the hammer ⚒ · ${match.rink.name}`,
      3.6,
    );
  }
  beginTurn(match);
}

function suggestedPower(match, callId) {
  const target = callTarget(callId, match.stones, 'you', match.rink);
  const weight = target ? target.weight : 1;
  return Math.max(8, Math.min(98, speedToPower(drawSpeed(match.rink) * weight)));
}

function beginTurn(match) {
  match.phaseT = 0;
  match.sweeping = false;
  match.activeStone = null;
  match.delivery = null;
  if (match.mode !== 'practice' && match.thrown >= 16) {
    finishEnd(match);
    return;
  }
  const team = currentTeam(match);
  if (team === 'ai') {
    match.phase = 'aiThink';
    match.aiPlan = null;
    match.aiCallId = null;
  } else {
    match.phase = 'aim';
    // Keep the player's chosen call if it still makes sense; otherwise fall back to draw.
    if (!callTarget(match.callId, match.stones, 'you', match.rink)) match.callId = 'draw';
    const target = callTarget(match.callId, match.stones, 'you', match.rink);
    if (target) {
      match.aimAngle = Math.atan2(target.x, target.y - SHEET.releaseY);
      if (match.callId === 'curler') match.spin = target.spinHint || 2;
    }
    match.power = suggestedPower(match, match.callId);
  }
}

// Snapshot the sheet before a delivery so a free-guard violation can be undone exactly.
function snapshot(match) {
  match.preShot = match.stones.map((s) => ({ id: s.id, x: s.x, y: s.y, out: s.out }));
}

function deliver(match, shot) {
  snapshot(match);
  const stone = makeStone(shot.team, 0, SHEET.hackY + 0.4);
  stone.angle = shot.spin * 0.4;
  match.delivery = { stone, shot, progress: 0, x: 0, y: SHEET.hackY + 0.4 };
  match.phase = 'delivery';
  match.phaseT = 0;
  sound.release();
}

function releaseStone(match) {
  const { stone, shot } = match.delivery;
  stone.x = 0;
  stone.y = SHEET.releaseY;
  stone.vx = Math.sin(shot.angle) * shot.speed;
  stone.vy = Math.cos(shot.angle) * shot.speed;
  stone.spin = shot.spin;
  stone.delivered = true;
  stone.moving = true;
  match.stones.push(stone);
  match.activeStone = stone;
  match.delivery = null;
  match.phase = 'slide';
  match.phaseT = 0;
  if (shot.team === 'you') {
    G.save.stonesThrown++;
    storeSave();
  }
  sound.startSlide();
}

// After every stone stops: enforce hog line and free-guard rules, clear the dead, and
// hand over the turn (or close the end).
function resolveShot(match) {
  sound.stopSlide();
  sound.stopSweep();
  const thrownStone = match.activeStone;
  const thrower = thrownStone ? thrownStone.team : currentTeam(match);
  let message = null;

  // Free-guard zone: before the fifth stone of the end, an opponent guard between hog
  // and house may not be removed. If it was, restore the sheet and remove the offender.
  if (match.mode !== 'practice' && match.thrown < 4 && match.preShot) {
    const foe = otherTeam(thrower);
    const violated = match.preShot.some((pre) => {
      const before = { x: pre.x, y: pre.y, out: pre.out };
      const now = match.stones.find((s) => s.id === pre.id);
      const wasGuard = inFreeGuardZone(before) &&
        match.stones.concat([]).length >= 0 && preTeam(match, pre.id) === foe;
      return wasGuard && now && now.out;
    });
    if (violated) {
      for (const pre of match.preShot) {
        const s = match.stones.find((st) => st.id === pre.id);
        if (s) { s.x = pre.x; s.y = pre.y; s.out = pre.out; s.vx = 0; s.vy = 0; s.fade = 1; }
      }
      match.stones = match.stones.filter((s) => s !== thrownStone);
      message = ['Free-guard violation', 'That guard was protected. Stone removed, guard restored.'];
      sound.groan();
    }
  }

  // Hog line: a stone stopping short without touching anything is removed.
  if (!message && thrownStone && match.stones.includes(thrownStone) &&
      !thrownStone.out && thrownStone.y < SHEET.hogY && !thrownStone.touched &&
      match.mode !== 'practice') {
    match.stones = match.stones.filter((s) => s !== thrownStone);
    message = ['Hogged!', 'Short of the hog line untouched — stone removed. Commit to the weight.'];
    if (thrower === 'you') sound.groan();
  }

  // Clear stones that left the sheet.
  match.stones = match.stones.filter((s) => !s.out);
  match.activeStone = null;
  match.preShot = null;

  if (match.mode === 'practice') {
    match.practiceThrown++;
    if (match.stones.length > 24) match.stones.splice(0, match.stones.length - 24);
    const { scorer, points } = scoreEnd(match.stones);
    setBanner(
      scorer ? `House: ${points} counting` : 'Practice ice',
      CROWD_LINES[Math.floor(rng() * CROWD_LINES.length)],
      2.6,
    );
    beginTurn(match);
    return;
  }

  match.thrown++;
  if (message) setBanner(message[0], message[1], 3.6);
  else announceHouse(match, thrower);
  if (match.thrown >= 16) finishEnd(match);
  else beginTurn(match);
}

function preTeam(match, id) {
  const s = match.stones.find((st) => st.id === id);
  return s ? s.team : null;
}

function announceHouse(match, thrower) {
  const { scorer, points, ranked } = scoreEnd(match.stones);
  if (!scorer) {
    setBanner('House is empty', 'First counter takes control of the end.', 2.4);
    return;
  }
  const shotStone = ranked[0].stone;
  const who = scorer === 'you' ? 'You sit shot' : `${match.rival.name.split(' ')[0]} sits shot`;
  const distCm = Math.round(distToButton(shotStone) * 100);
  setBanner(
    `${who} · ${points} counting`,
    `${distCm} cm from the button · ${CROWD_LINES[Math.floor(rng() * CROWD_LINES.length)]}`,
    2.6,
  );
  if (thrower === 'you' && scorer === 'you' && distCm < 45) sound.cheer(points >= 3);
}

function finishEnd(match) {
  const pair = measurePair(match.stones);
  if (pair) {
    match.measure = { pair, progress: 0 };
    match.phase = 'measure';
    match.phaseT = 0;
    setBanner('Too close to call', 'Bring out the brass measure…', 3.4);
    return;
  }
  scoreAndShowEnd(match);
}

function scoreAndShowEnd(match) {
  const { scorer, points } = scoreEnd(match.stones);
  const record = { you: 0, ai: 0 };
  if (scorer) {
    record[scorer] = points;
    match.scores[scorer] += points;
    if (scorer === 'you') G.save.endsWon++;
  }
  match.endScores.push(record);
  match.lastScorer = scorer;
  // Hammer: scoring hands it over; a blank end keeps it where it is.
  const hadHammer = match.hammer;
  if (scorer) match.hammer = otherTeam(scorer);
  const steal = scorer && scorer !== hadHammer;
  match.endOutcome = { scorer, points, steal, blank: !scorer };
  match.phase = 'endResult';
  match.phaseT = 0;
  if (!scorer) setBanner('Blank end', END_LINES.blank, 4);
  else if (steal) setBanner(`${scorer === 'you' ? 'You steal' : 'Stolen from you'} ${points}!`, END_LINES.steal, 4);
  else setBanner(`${scorer === 'you' ? 'You score' : match.rival.name + ' scores'} ${points}`,
    points >= 3 ? END_LINES.big : END_LINES.single, 4);
  if (scorer === 'you') sound.cheer(points >= 3);
  else if (scorer === 'ai' && points >= 3) sound.groan();
  storeSave();
}

function advanceAfterEnd(match) {
  const tied = match.scores.you === match.scores.ai;
  if (match.end >= match.endsTotal && !tied) {
    finishMatch(match);
    return;
  }
  if (match.end >= match.endsTotal && tied) {
    match.endsTotal++;
    match.extraEnd = true;
  } else {
    match.extraEnd = false;
  }
  match.end++;
  startEnd(match);
}

function finishMatch(match) {
  match.finished = true;
  match.winner = match.scores.you > match.scores.ai ? 'you' : 'ai';
  match.phase = 'matchResult';
  match.phaseT = 0;
  if (match.mode === 'career') {
    if (match.winner === 'you') {
      if (!G.save.beaten.includes(match.rivalIdx)) G.save.beaten.push(match.rivalIdx);
      G.save.unlocked = Math.max(G.save.unlocked, Math.min(RIVALS.length - 1, match.rivalIdx + 1));
      G.save.wins++;
    } else {
      G.save.losses++;
    }
    storeSave();
  } else if (match.mode === 'quick') {
    if (match.winner === 'you') G.save.wins++; else G.save.losses++;
    storeSave();
  }
  sound.fanfare(match.winner === 'you');
  if (match.winner === 'you') sound.cheer(true);
}

// AI turn: think, call the shot out loud, then deliver with its own sweeping judgement.
function aiThink(match) {
  const callId = chooseAiCall({
    stones: match.stones, team: 'ai', rink: match.rink, rival: match.rival, rng,
    scoreDiff: match.scores.ai - match.scores.you,
    end: match.end, endsTotal: match.endsTotal,
    stonesLeft: stonesLeftFor(match, 'ai'),
  });
  match.aiCallId = callId;
  match.aiPlan = planAiShot({
    stones: match.stones, team: 'ai', rink: match.rink, lanes: match.lanes,
    scars: match.scars, rival: match.rival, rng, callId,
  });
  const call = CALLS.find((c) => c.id === callId);
  setBanner(`${match.rival.name} calls: ${call.name}`, `“${call.callout}”`, 2.8);
}

function aiShouldSweep(match) {
  const s = match.activeStone;
  if (!s || s.team !== 'ai' || s.out) return false;
  const speed = speedOf(s);
  if (speed < 0.25) return false;
  // Predict where friction alone would stop it; sweep when that falls short of the target
  // (or of the house) and the stone is still in the sweeping window.
  const stopY = s.y + (s.vy * Math.abs(s.vy)) / (2 * match.rink.friction);
  const targetY = match.aiPlan && match.aiPlan.target ? match.aiPlan.target.y : SHEET.houseY;
  const skill = match.rival.skill;
  return stopY < targetY - 0.25 && s.y < SHEET.houseY - 1 && rng() < 0.35 + skill * 0.65;
}

function playerShouldSweep(match) {
  const s = match.activeStone;
  if (!s || s.team !== 'you' || s.out) return false;
  return G.mouse.down || keys.has(' ') || G.mouse.scrub > 900;
}

// --------------------------------------------------------------------------- input
const keys = new Set();
let viewScale = 1;
let viewOffsetX = 0;
let viewOffsetY = 0;

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  viewScale = Math.min(canvas.width / W, canvas.height / H);
  viewOffsetX = (canvas.width - W * viewScale) / 2;
  viewOffsetY = (canvas.height - H * viewScale) / 2;
}
window.addEventListener('resize', resize);
resize();

function toGameCoords(event) {
  const rect = canvas.getBoundingClientRect();
  const px = (event.clientX - rect.left) * (canvas.width / rect.width);
  const py = (event.clientY - rect.top) * (canvas.height / rect.height);
  return { x: (px - viewOffsetX) / viewScale, y: (py - viewOffsetY) / viewScale };
}

function buttonAt(x, y) {
  for (let i = G.buttons.length - 1; i >= 0; i--) {
    const b = G.buttons[i];
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b;
  }
  return null;
}

canvas.addEventListener('pointermove', (event) => {
  const p = toGameCoords(event);
  const dx = p.x - G.mouse.lastX;
  const dy = p.y - G.mouse.lastY;
  G.mouse.scrub = Math.min(4000, G.mouse.scrub + Math.hypot(dx, dy) * 14);
  G.mouse.lastX = p.x;
  G.mouse.lastY = p.y;
  G.mouse.x = p.x;
  G.mouse.y = p.y;
  const match = G.match;
  if (G.screen === 'game' && match && (match.phase === 'aim' || match.phase === 'charge') &&
      !G.paused && !G.helpOpen) {
    // Aim: the mouse x at house depth sets the line.
    const aimX = (p.x - W / 2) / (170 - SHEET.houseY * 3.45);
    match.aimAngle = Math.max(-0.16, Math.min(0.16,
      Math.atan2(aimX, SHEET.houseY - SHEET.releaseY)));
  }
});

canvas.addEventListener('pointerdown', (event) => {
  sound.ensure();
  const p = toGameCoords(event);
  G.mouse.x = p.x;
  G.mouse.y = p.y;
  G.mouse.down = true;
  const b = buttonAt(p.x, p.y);
  if (b && !b.disabled) {
    sound.click();
    b.action();
    return;
  }
  const match = G.match;
  if (G.screen === 'game' && match && match.phase === 'aim' && !G.paused && !G.helpOpen) {
    match.phase = 'charge';
    match.charging = true;
    match.power = 18;
    match.phaseT = 0;
  }
});

window.addEventListener('pointerup', () => {
  const wasDown = G.mouse.down;
  G.mouse.down = false;
  const match = G.match;
  if (wasDown && G.screen === 'game' && match && match.phase === 'charge' && match.charging) {
    match.charging = false;
    deliver(match, {
      team: 'you',
      angle: match.aimAngle,
      speed: powerToSpeed(match.power),
      spin: match.spin,
    });
  }
});

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if ([' ', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(key)) event.preventDefault();
  if (keys.has(key)) return;
  keys.add(key);
  sound.ensure();
  const match = G.match;

  if (key === 'm') { toggleMusic(); return; }
  if (key === 'n') { toggleSfx(); return; }
  if (key === 'h') { G.helpOpen = !G.helpOpen; return; }
  if (key === 'escape') {
    if (G.helpOpen) G.helpOpen = false;
    else if (G.screen === 'game') G.paused = !G.paused;
    else G.screen = 'menu';
    return;
  }
  if (key === 'p' && G.screen === 'game') { G.paused = !G.paused; return; }
  if (G.screen !== 'game' || !match || G.paused || G.helpOpen) return;

  if (match.phase === 'aim' || match.phase === 'charge') {
    if (key === 'arrowleft') match.aimAngle -= 0.004;
    if (key === 'arrowright') match.aimAngle += 0.004;
    if (key === 'a' || key === 'q') match.spin = Math.max(-2, match.spin - 1);
    if (key === 'd' || key === 'e') match.spin = Math.min(2, match.spin + 1);
    const call = CALLS.find((c) => c.key === key);
    if (call) selectCall(match, call.id);
    if (key === ' ' && match.phase === 'aim') {
      match.phase = 'charge';
      match.charging = true;
      match.power = 18;
      match.phaseT = 0;
    }
  }
  if (key === 'c' && match.mode === 'practice' && match.phase === 'aim') {
    match.stones = [];
    match.lanes.clear();
    match.scars = [];
    setBanner('Sheet cleared', 'Fresh ice, fresh lanes to polish.', 2.2);
  }
  if (key === 'r' && match.mode === 'practice' && match.phase === 'aim') {
    match.stones = [];
    setBanner('Stones reset', 'Lanes and scars remain — read the ice you made.', 2.2);
  }
});

window.addEventListener('keyup', (event) => {
  const key = event.key.toLowerCase();
  keys.delete(key);
  const match = G.match;
  if (key === ' ' && G.screen === 'game' && match && match.phase === 'charge' && match.charging) {
    match.charging = false;
    deliver(match, {
      team: 'you', angle: match.aimAngle,
      speed: powerToSpeed(match.power), spin: match.spin,
    });
  }
});

function selectCall(match, callId) {
  if (!callTarget(callId, match.stones, 'you', match.rink)) {
    setBanner('That call needs a target', 'No stone there to play on — pick another call.', 2.2);
    return;
  }
  match.callId = callId;
  const target = callTarget(callId, match.stones, 'you', match.rink);
  match.aimAngle = Math.atan2(target.x, target.y - SHEET.releaseY);
  if (callId === 'curler') match.spin = target.spinHint || 2;
  match.power = suggestedPower(match, callId);
  const call = CALLS.find((c) => c.id === callId);
  setBanner(`Call: ${call.name}`, call.blurb, 2.6);
}

function toggleSfx() {
  G.save.sfx = !G.save.sfx;
  sound.ensure();
  sound.setSfx(G.save.sfx);
  storeSave();
  setBanner(`Sound ${G.save.sfx ? 'on' : 'off'}`, '', 1.4);
}
function toggleMusic() {
  G.save.music = !G.save.music;
  sound.ensure();
  sound.setMusic(G.save.music);
  storeSave();
  setBanner(`Music ${G.save.music ? 'on' : 'off'}`, '', 1.4);
}

// --------------------------------------------------------------------------- update
function spawnSpray(x, y, n, spread = 60) {
  const p = proj(x, y, GAME_VIEW);
  for (let i = 0; i < n; i++) {
    G.spray.push({
      x: p.x, y: p.y - 4,
      vx: (rng() - 0.5) * spread, vy: -rng() * 70 - 12,
      r: 1 + rng() * 2.2, life: 0.9,
    });
  }
  if (G.spray.length > 260) G.spray.splice(0, G.spray.length - 260);
}

function updateMatch(match, dt) {
  match.phaseT += dt;
  const world = { stones: match.stones, rink: match.rink, lanes: match.lanes, scars: match.scars, events: [] };

  switch (match.phase) {
    case 'charge': {
      // Weight builds while held — slow enough to land draw weight on purpose, with the
      // top of the meter reserved for takeout-and-then-some.
      match.power = Math.min(100, match.power + dt * 30);
      break;
    }
    case 'aiThink': {
      if (!match.aiPlan && match.phaseT > 0.55) aiThink(match);
      if (match.aiPlan && match.phaseT > 1.75) {
        deliver(match, {
          team: 'ai', angle: match.aiPlan.angle,
          speed: match.aiPlan.speed, spin: match.aiPlan.spin,
        });
      }
      break;
    }
    case 'delivery': {
      const d = match.delivery;
      d.progress = Math.min(1, match.phaseT / 0.85);
      // Lunge out of the hack, easing into the release point.
      const ease = 1 - Math.pow(1 - d.progress, 2.2);
      d.y = SHEET.hackY + 0.4 + (SHEET.releaseY - SHEET.hackY - 0.4) * ease;
      d.x = Math.sin(d.shot.angle) * ease * 0.6;
      if (d.progress >= 1) releaseStone(match);
      break;
    }
    case 'slide': {
      const active = match.activeStone;
      match.sweeping = active && (active.team === 'you' ? playerShouldSweep(match) : aiShouldSweep(match));
      const steps = Math.max(1, Math.round(dt * 1.55 * 120));
      const subDt = (dt * 1.55) / steps;
      for (let i = 0; i < steps; i++) {
        stepWorld(world, subDt, {
          sweepingTeam: match.sweeping && active ? active.team : null,
          recordScars: true,
        });
      }
      for (const ev of world.events) {
        if (ev.type === 'clack') {
          sound.clack(Math.min(1, ev.impact / 2.4));
          spawnSpray(ev.x, ev.y, Math.round(4 + ev.impact * 7), 90);
          if (ev.impact > 1.6) setBanner('Granite on granite!', 'A frost scar gouges the sheet — spin dies there now.', 2.2);
        }
      }
      if (active && !active.out) {
        sound.updateSlide(speedOf(active), match.sweeping);
        if (match.sweeping && speedOf(active) > 0.3) {
          // Sweeping polishes the moon-glass lane just ahead of the stone.
          const sp = speedOf(active);
          const aheadX = active.x + (active.vx / sp) * 0.45;
          const aheadY = active.y + (active.vy / sp) * 0.45;
          polishLane(match.lanes, aheadX, aheadY, dt * 1.5 * match.rink.laneGain);
          spawnSpray(aheadX, aheadY, 2, 46);
          sound.startSweep();
        } else {
          sound.stopSweep();
        }
      }
      if (!anyMoving(match.stones)) {
        match.phase = 'settle';
        match.phaseT = 0;
        sound.stopSlide();
        sound.stopSweep();
      }
      break;
    }
    case 'settle': {
      // Let out-stones fade into the snow before the sheet is judged.
      for (const s of match.stones) if (s.out) s.fade = Math.max(0, s.fade - dt * 1.6);
      if (match.phaseT > 0.75) resolveShot(match);
      break;
    }
    case 'measure': {
      const before = Math.floor(match.measure.progress * 8);
      match.measure.progress = Math.min(1, match.phaseT / 2.6);
      if (Math.floor(match.measure.progress * 8) > before) sound.measureTick();
      if (match.phaseT > 3.4) {
        match.measure = null;
        scoreAndShowEnd(match);
      }
      break;
    }
    default:
      break;
  }
}

function update(dt) {
  G.time += dt;
  G.mouse.scrub *= Math.pow(0.02, dt); // scrub energy decays fast
  if (G.bannerT > 0) G.bannerT -= dt;
  for (const flake of G.snow) {
    flake.y += flake.vy * dt;
    flake.x += Math.sin(G.time * 0.8 + flake.drift) * 16 * dt;
    if (flake.y > H + 6) { flake.y = -6; flake.x = rng() * W; }
    if (flake.x > W + 6) flake.x = -6;
    if (flake.x < -6) flake.x = W + 6;
  }
  for (const p of G.spray) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 260 * dt;
    p.life -= dt * 1.5;
  }
  G.spray = G.spray.filter((p) => p.life > 0);
  sound.updateMusic(dt);
  if (G.screen === 'game' && G.match && !G.paused && !G.helpOpen && !G.frozen) {
    updateMatch(G.match, dt);
  }
}

// --------------------------------------------------------------------------- UI drawing
function button(x, y, w, h, label, action, opts = {}) {
  const hover = G.mouse.x >= x && G.mouse.x <= x + w && G.mouse.y >= y && G.mouse.y <= y + h;
  const b = { x, y, w, h, action, disabled: !!opts.disabled };
  G.buttons.push(b);
  ctx.save();
  roundRect(ctx, x, y, w, h, opts.radius || 12);
  if (opts.disabled) ctx.fillStyle = 'rgba(30,44,64,0.55)';
  else if (opts.primary) {
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, hover ? '#ffb45e' : '#f59a3d');
    grad.addColorStop(1, hover ? '#e07b2a' : '#c8641e');
    ctx.fillStyle = grad;
  } else if (opts.selected) ctx.fillStyle = hover ? 'rgba(64,140,200,0.92)' : 'rgba(44,110,170,0.92)';
  else ctx.fillStyle = hover ? 'rgba(38,74,118,0.92)' : 'rgba(12,30,56,0.85)';
  ctx.fill();
  ctx.strokeStyle = opts.selected ? '#ffd98a' : 'rgba(160,215,255,0.45)';
  ctx.lineWidth = opts.selected ? 2.2 : 1.2;
  ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + 1, opts.size || 19,
    opts.disabled ? '#7d93ab' : opts.primary ? '#2a1602' : '#eaf6ff',
    'center', 700, opts.font || 'Georgia, serif');
  ctx.restore();
  return b;
}

function drawBanner() {
  if (!G.banner || G.bannerT <= 0) return;
  const alpha = Math.min(1, G.bannerT / 0.5);
  ctx.save();
  ctx.globalAlpha = alpha;
  // In game the banner sits right of the scoreboard so neither hides the other.
  const cx = G.screen === 'game' ? 742 : W / 2;
  const w = Math.min(560, Math.max(400, G.banner.length * 15.5 + 80));
  panel(ctx, cx - w / 2, 14, w, G.bannerSub ? 66 : 46, 0.78);
  glowText(ctx, G.banner, cx, G.bannerSub ? 38 : 37, 26, '#fff3d6', 'rgba(255,180,80,0.55)');
  if (G.bannerSub) text(ctx, G.bannerSub, cx, 65, 15.5, '#bfe0f5', 'center', 500, 'Verdana, sans-serif');
  ctx.restore();
}

function menuStones() {
  // A quiet house for the menu vista: ember sitting shot, frost guarding, one frozen pair.
  const mk = (team, x, y, angle) => {
    const s = makeStone(team, x, y);
    s.angle = angle;
    return s;
  };
  return [
    mk('you', 0.28, SHEET.houseY - 0.22, 0.6),
    mk('ai', -0.72, SHEET.houseY + 0.42, 2.1),
    mk('you', 0.95, SHEET.houseY + 0.78, 4.0),
    mk('ai', -0.18, SHEET.houseY - 2.45, 1.2),
    mk('you', -1.25, SHEET.houseY - 0.95, 5.1),
  ];
}
let cachedMenuStones = null;
function menuLanes() {
  const lanes = new Map();
  for (let y = 6; y < 22; y += 0.55) {
    polishLane(lanes, Math.sin(y * 0.22) * 0.8, y, 0.55);
  }
  return lanes;
}
let cachedMenuLanes = null;

function drawMenu() {
  if (!cachedMenuStones) cachedMenuStones = menuStones();
  if (!cachedMenuLanes) cachedMenuLanes = menuLanes();
  drawScene(ctx, {
    rink: RINKS[9], time: G.time, stones: cachedMenuStones,
    lanes: cachedMenuLanes, scars: [], snow: G.snow, zoom: 0.88, lift: 26,
  });
  // Title block, left of the sheet so the house stays in frame.
  glowText(ctx, 'MOONGLASS', 318, 104, 74, '#f4fbff', 'rgba(80,255,190,0.75)');
  text(ctx, 'Aurora Curling on a Frozen Lake', 318, 152, 27, '#ffe3a3', 'center', 600);
  text(ctx, 'Polish moon-glass lanes · dodge frost scars · out-skip 24 rivals', 318, 186, 16.5,
    '#cfe9f7', 'center', 500, 'Verdana, sans-serif');

  const bx = 128;
  let by = 238;
  const bw = 380;
  button(bx, by, bw, 58, '🥌  Quick Match', () => { G.setup.mode = 'quick'; G.screen = 'setup'; }, { primary: true, size: 24 });
  by += 72;
  button(bx, by, bw, 58, '🏆  Career Ladder', () => { G.screen = 'career'; }, { size: 24 });
  by += 72;
  button(bx, by, bw, 58, '🧊  Practice Ice', () => {
    G.save.rinkIdx = G.setup.rinkIdx; storeSave();
    newMatch('practice', G.setup.rinkIdx, G.setup.rivalIdx, 10);
  }, { size: 24 });
  by += 72;
  button(bx, by, bw, 50, '❓  How to Play', () => { G.helpOpen = true; }, { size: 21 });
  by += 62;
  button(bx, by, 184, 46, G.save.sfx ? '🔊 Sound On' : '🔇 Sound Off', toggleSfx, { size: 18 });
  button(bx + 196, by, 184, 46, G.save.music ? '🎵 Music On' : '🎵 Music Off', toggleMusic, { size: 18 });

  // Save slots.
  panel(ctx, 884, 238, 300, 218, 0.78);
  text(ctx, 'SAVE SLOTS', 1034, 266, 19, '#ffe3a3', 'center', 700);
  for (let slot = 1; slot <= 3; slot++) {
    const save = slot === G.slot ? G.save : loadSave(slot);
    const y = 288 + (slot - 1) * 54;
    button(904, y, 260, 46,
      `Slot ${slot} · ${save.beaten.length}/24 beaten · ${save.wins}W`,
      () => { G.slot = slot; applySave(); setBanner(`Save slot ${slot}`, 'Career, settings and stats loaded.', 2); },
      { selected: slot === G.slot, size: 16.5 });
  }
  text(ctx, 'Progress lives on this device.', 1034, 440, 14, '#9fc4e0', 'center', 500, 'Verdana, sans-serif');

  // Feature strip along the bottom.
  panel(ctx, 190, 640, 900, 58, 0.72);
  text(ctx, '12 rinks · 24 rival skips · 8 shot calls · free-guard zone · hammer · brass measure · house magnifier',
    W / 2, 662, 18.5, '#eaf6ff', 'center', 600);
  text(ctx, 'Aim with the mouse · hold to charge weight · release to deliver · sweep to polish the lane',
    W / 2, 686, 15, '#a8d0ea', 'center', 500, 'Verdana, sans-serif');
}

function drawSetup() {
  drawScene(ctx, {
    rink: RINKS[G.setup.rinkIdx], time: G.time, stones: cachedMenuStones || [],
    lanes: cachedMenuLanes, scars: [], snow: G.snow, zoom: 0.9, lift: 30,
  });
  panel(ctx, 36, 24, 1208, 672, 0.82);
  glowText(ctx, G.setup.mode === 'career' ? 'Career Match' : 'Quick Match', W / 2, 56, 40,
    '#f4fbff', 'rgba(80,255,190,0.6)');
  text(ctx, 'Choose your rink', 330, 94, 21, '#ffe3a3', 'center', 700);
  text(ctx, 'Choose your rival skip', 950, 94, 21, '#ffe3a3', 'center', 700);

  // Rink cards: 3 columns x 4 rows, each with its aurora colours and ice character.
  RINKS.forEach((rink, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = 58 + col * 196;
    const y = 112 + row * 84;
    const selected = G.setup.rinkIdx === i;
    button(x, y, 184, 76, '', () => { G.setup.rinkIdx = i; }, { selected });
    // Aurora swatch.
    const grad = ctx.createLinearGradient(x + 10, y + 10, x + 174, y + 30);
    grad.addColorStop(0, rink.aurora[0]);
    grad.addColorStop(0.55, rink.aurora[1]);
    grad.addColorStop(1, rink.aurora[2]);
    ctx.fillStyle = grad;
    roundRect(ctx, x + 10, y + 9, 164, 13, 6);
    ctx.fill();
    text(ctx, rink.name, x + 92, y + 38, 16.5, '#ffffff', 'center', 700);
    text(ctx, rink.place, x + 92, y + 56, 12.5, '#a8d0ea', 'center', 500, 'Verdana, sans-serif');
    const speed = rink.friction < 0.40 ? 'glass · big curl' : rink.friction < 0.43 ? 'keen · lively curl' : 'heavy · honest curl';
    text(ctx, speed, x + 92, y + 70, 11.5, '#7fd8c8', 'center', 600, 'Verdana, sans-serif');
  });
  const rink = RINKS[G.setup.rinkIdx];
  // Wrap the rink blurb under the cards.
  ctx.font = '500 15px Verdana, sans-serif';
  const blurbWords = rink.blurb.split(' ');
  let blurbLine = '';
  let blurbY = 466;
  for (const word of blurbWords) {
    if (ctx.measureText(blurbLine + word).width > 560) {
      text(ctx, blurbLine, 352, blurbY, 15, '#d6ecfa', 'center', 500, 'Verdana, sans-serif');
      blurbLine = '';
      blurbY += 21;
    }
    blurbLine += word + ' ';
  }
  text(ctx, blurbLine, 352, blurbY, 15, '#d6ecfa', 'center', 500, 'Verdana, sans-serif');

  // Rival list: 2 columns x 12 rows with skill pips and style.
  RIVALS.forEach((rival, i) => {
    const col = Math.floor(i / 12);
    const row = i % 12;
    const x = 668 + col * 282;
    const y = 112 + row * 32;
    const selected = G.setup.rivalIdx === i;
    button(x, y, 270, 28, '', () => { G.setup.rivalIdx = i; }, { selected, radius: 8 });
    text(ctx, `${i + 1}. ${rival.name}`, x + 10, y + 15, 14, '#ffffff', 'left', 600, 'Verdana, sans-serif');
    const pips = Math.round(rival.skill * 10);
    text(ctx, '●'.repeat(Math.max(1, Math.round(pips / 2))), x + 172, y + 15, 10, '#ffd98a', 'left', 700, 'Verdana, sans-serif');
    text(ctx, rival.style, x + 262, y + 15, 11.5, '#8fd8ff', 'right', 600, 'Verdana, sans-serif');
  });
  const rival = RIVALS[G.setup.rivalIdx];
  text(ctx, `“${rival.quote}”`, 950, 522, 15, '#ffe9c4', 'center', 500);
  text(ctx, `${rival.name} · ${rival.home} · ${rival.style} · skill ${Math.round(rival.skill * 100)}`,
    950, 546, 14, '#a8d0ea', 'center', 500, 'Verdana, sans-serif');

  // Ends selector and actions.
  text(ctx, 'Ends', 110, 540, 19, '#ffe3a3', 'center', 700);
  [4, 6, 10].forEach((ends, i) => {
    button(160 + i * 92, 516, 82, 48, String(ends),
      () => { G.setup.ends = ends; }, { selected: G.setup.ends === ends, size: 22 });
  });
  text(ctx, '8 stones each per end · hammer · free-guard zone · extra end if tied',
    352, 588, 14.5, '#9fc4e0', 'center', 500, 'Verdana, sans-serif');
  button(668, 584, 220, 58, '← Back', () => { G.screen = 'menu'; }, { size: 22 });
  button(908, 584, 312, 58, '🥌  Throw First Stone', () => {
    G.save.rinkIdx = G.setup.rinkIdx;
    G.save.rivalIdx = G.setup.rivalIdx;
    G.save.ends = G.setup.ends;
    storeSave();
    newMatch(G.setup.mode, G.setup.rinkIdx, G.setup.rivalIdx, G.setup.ends);
  }, { primary: true, size: 22 });
}

function drawCareer() {
  drawScene(ctx, {
    rink: RINKS[10], time: G.time, stones: cachedMenuStones || [],
    lanes: cachedMenuLanes, scars: [], snow: G.snow, zoom: 0.9, lift: 30,
  });
  panel(ctx, 36, 24, 1208, 672, 0.84);
  glowText(ctx, 'Career Ladder', W / 2, 60, 42, '#f4fbff', 'rgba(80,255,190,0.6)');
  const division = DIVISIONS[Math.min(DIVISIONS.length - 1, Math.floor(G.save.unlocked / 3))];
  text(ctx, `Slot ${G.slot} · ${G.save.beaten.length}/24 skips beaten · ${G.save.wins} wins · ${G.save.losses} losses · now in the ${division.name}`,
    W / 2, 96, 17, '#cfe9f7', 'center', 500, 'Verdana, sans-serif');

  // 24 rungs in two columns, grouped by division colour, locked until the rung below falls.
  RIVALS.forEach((rival, i) => {
    const col = Math.floor(i / 12);
    const row = i % 12;
    const x = 70 + col * 590;
    const y = 122 + row * 42;
    const beaten = G.save.beaten.includes(i);
    const unlocked = i <= G.save.unlocked;
    const isNext = i === G.save.unlocked && !beaten;
    button(x, y, 560, 37, '', () => {
      if (!unlocked) return;
      G.setup.mode = 'career';
      G.setup.rivalIdx = i;
      G.setup.rinkIdx = Math.min(RINKS.length - 1, Math.floor(i / 2));
      G.screen = 'setup';
    }, { selected: isNext, disabled: !unlocked, radius: 9 });
    const div = DIVISIONS[Math.min(DIVISIONS.length - 1, Math.floor(i / 3))];
    text(ctx, `${i + 1}`, x + 26, y + 19, 17, isNext ? '#ffd98a' : '#8fb8d8', 'center', 700, 'Verdana, sans-serif');
    text(ctx, rival.name, x + 52, y + 19, 17.5, unlocked ? '#ffffff' : '#6d86a0', 'left', 700);
    text(ctx, `${rival.home} · ${rival.style}`, x + 300, y + 19, 13.5, '#9fc4e0', 'left', 500, 'Verdana, sans-serif');
    text(ctx, div.name.replace(' Division', ''), x + 452, y + 19, 12.5, '#7fd8c8', 'left', 600, 'Verdana, sans-serif');
    text(ctx, beaten ? '✓' : isNext ? '▶ next' : unlocked ? '↻' : '🔒',
      x + 548, y + 19, 14.5, beaten ? '#7dffb0' : isNext ? '#ffd98a' : '#8fb8d8', 'right', 700, 'Verdana, sans-serif');
  });

  button(70, 632, 220, 50, '← Menu', () => { G.screen = 'menu'; }, { size: 20 });
  text(ctx, 'Beat a skip to unlock the next rung. Career matches use the rival\'s home rink — later ice is faster and curls harder.',
    760, 657, 15.5, '#cfe9f7', 'center', 500, 'Verdana, sans-serif');
}

function drawScoreboard(match) {
  const ends = Math.max(match.endsTotal, match.endScores.length);
  const cellW = ends > 8 ? 27 : 34;
  const w = 118 + ends * cellW + 58;
  panel(ctx, 18, 14, w, 104, 0.80);
  text(ctx, match.mode === 'practice' ? 'PRACTICE' : `END ${Math.min(match.end, match.endsTotal)}${match.extraEnd ? ' · EXTRA' : ''} / ${match.endsTotal}`,
    34, 36, 15, '#ffe3a3', 'left', 700, 'Verdana, sans-serif');
  text(ctx, match.rink.name, 34, 58, 13, '#9fc4e0', 'left', 500, 'Verdana, sans-serif');
  const rows = [
    { team: 'you', label: 'EMBER', colour: '#ffb08a' },
    { team: 'ai', label: 'FROST', colour: '#a8d8ff' },
  ];
  rows.forEach((row, r) => {
    const y = 82 + r * 26;
    text(ctx, row.label, 34, y, 14.5, row.colour, 'left', 700, 'Verdana, sans-serif');
    if (match.hammer === row.team && match.mode !== 'practice') {
      text(ctx, '⚒', 104, y, 16, '#ffd98a', 'center', 700, 'Verdana, sans-serif');
    }
    for (let e = 0; e < ends; e++) {
      const x = 122 + e * cellW;
      const isCurrent = e === match.end - 1 && !match.finished;
      ctx.fillStyle = isCurrent ? 'rgba(255,217,138,0.22)' : 'rgba(255,255,255,0.06)';
      roundRect(ctx, x, y - 11, cellW - 4, 22, 5);
      ctx.fill();
      const rec = match.endScores[e];
      text(ctx, rec ? String(rec[row.team]) : '·', x + (cellW - 4) / 2, y + 1, 15,
        rec && rec[row.team] > 0 ? '#ffffff' : '#7d9ab5', 'center', 700, 'Verdana, sans-serif');
    }
    text(ctx, String(match.scores[row.team]), 122 + ends * cellW + 26, y, 24, '#ffffff', 'center', 700);
  });
  // Stones remaining this end, as little granite dots.
  if (match.mode !== 'practice') {
    const y = 128;
    for (const [team, colour] of [['you', '#ff7847'], ['ai', '#3fa9ff']]) {
      const left = stonesLeftFor(match, team);
      const x0 = team === 'you' ? 34 : 34 + 9 * 17;
      text(ctx, team === 'you' ? 'stones' : '', x0 - 2, y, 11, '#9fc4e0', 'left', 500, 'Verdana, sans-serif');
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i < left ? colour : 'rgba(120,150,180,0.30)';
        ctx.beginPath();
        ctx.arc(x0 + 46 + i * 16, y, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const turn = currentTeam(match);
    text(ctx, match.phase === 'endResult' || match.phase === 'matchResult' || match.phase === 'measure'
      ? '' : turn === 'you' ? '▶ your stone' : `▶ ${match.rival.name.split(' ')[0]} to throw`,
      360, y, 13.5, turn === 'you' ? '#ffb08a' : '#a8d8ff', 'left', 700, 'Verdana, sans-serif');
  }
}

function drawCallBar(match) {
  const y = H - 92;
  panel(ctx, 14, y, 806, 80, 0.82);
  text(ctx, 'SHOT CALL', 30, y + 18, 12.5, '#ffe3a3', 'left', 700, 'Verdana, sans-serif');
  CALLS.forEach((call, i) => {
    const x = 26 + i * 98;
    const available = !!callTarget(call.id, match.stones, 'you', match.rink);
    const selected = match.callId === call.id && currentTeam(match) === 'you';
    const aiSelected = match.aiCallId === call.id && currentTeam(match) === 'ai';
    button(x, y + 30, 90, 40, call.name, () => {
      if (match.phase === 'aim') selectCall(match, call.id);
    }, { selected: selected || aiSelected, disabled: !available, size: 16, radius: 9 });
    text(ctx, call.key, x + 10, y + 40, 11, '#8fb8d8', 'center', 700, 'Verdana, sans-serif');
  });

  // Curl selector + power meter on the right of the bar.
  panel(ctx, 832, y, 434, 80, 0.82);
  text(ctx, 'CURL  A / D', 852, y + 18, 12.5, '#ffe3a3', 'left', 700, 'Verdana, sans-serif');
  for (let s = -2; s <= 2; s++) {
    const x = 852 + (s + 2) * 44;
    button(x, y + 30, 38, 40, s === 0 ? '·' : s < 0 ? '↩'.repeat(-s) : '↪'.repeat(s), () => {
      if (match.phase === 'aim') match.spin = s;
    }, { selected: match.spin === s, size: 15, radius: 9 });
  }
  const meterX = 1086;
  const meterW = 162;
  text(ctx, 'WEIGHT', meterX, y + 18, 12.5, '#ffe3a3', 'left', 700, 'Verdana, sans-serif');
  roundRect(ctx, meterX, y + 32, meterW, 20, 9);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fill();
  const fillW = meterW * (match.power / 100);
  const grad = ctx.createLinearGradient(meterX, 0, meterX + meterW, 0);
  grad.addColorStop(0, '#3fd8ff');
  grad.addColorStop(0.55, '#7dffb0');
  grad.addColorStop(0.8, '#ffd98a');
  grad.addColorStop(1, '#ff7847');
  ctx.fillStyle = grad;
  if (fillW > 4) {
    roundRect(ctx, meterX, y + 32, fillW, 20, 9);
    ctx.fill();
  }
  // Weight markers: guard / draw / takeout for this rink's ice.
  const ds = drawSpeed(match.rink);
  for (const [label, mult, dx] of [['G', 0.94, -8], ['D', 1.0, 8], ['T', 1.42, 0]]) {
    const mx = meterX + meterW * (speedToPower(ds * mult) / 100);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(mx, y + 29); ctx.lineTo(mx, y + 55); ctx.stroke();
    text(ctx, label, mx + dx, y + 66, 11.5, '#cfe9f7', 'center', 700, 'Verdana, sans-serif');
  }
  if (match.phase === 'aim') {
    text(ctx, 'hold mouse / SPACE, release to throw', meterX + meterW / 2, y + 66, 0, '#000');
  }
}

function drawGame() {
  const match = G.match;
  const team = currentTeam(match);
  const aiming = (match.phase === 'aim' || match.phase === 'charge') && team === 'you';
  const target = aiming ? callTarget(match.callId, match.stones, 'you', match.rink) : null;
  const preview = aiming
    ? previewPath(match.stones, {
        team: 'you', angle: match.aimAngle,
        speed: powerToSpeed(match.phase === 'charge' ? match.power : suggestedPower(match, match.callId)),
        spin: match.spin,
      }, match.rink, match.lanes, match.scars)
    : null;
  const shot = scoreEnd(match.stones).ranked[0];
  // While aiming, the curler crouches in the hack with the stone in hand, breathing.
  const aimDelivery = aiming
    ? {
        stone: { id: 987654, team: 'you', angle: match.spin * 0.4, fade: 1 },
        x: Math.sin(match.aimAngle) * 1.4,
        y: SHEET.hackY + 0.55 + Math.sin(G.time * 1.6) * 0.03,
        progress: 0.18,
      }
    : null;
  drawScene(ctx, {
    ...GAME_VIEW,
    rink: match.rink, time: G.time, stones: match.stones,
    lanes: match.lanes, scars: match.scars, snow: G.snow,
    previewPath: preview,
    targetMarker: target,
    delivery: match.delivery
      ? { stone: match.delivery.stone, x: match.delivery.x, y: match.delivery.y, progress: match.delivery.progress }
      : aimDelivery,
    sweepStone: match.phase === 'slide' && match.sweeping ? match.activeStone : null,
    spray: G.spray,
    shotStoneId: shot && match.phase !== 'slide' ? shot.stone.id : null,
  });

  drawScoreboard(match);

  // Rival card, top-left under the scoreboard.
  if (match.mode !== 'practice') {
    panel(ctx, 18, 148, 300, 86, 0.72);
    text(ctx, match.rival.name, 34, 170, 19, '#a8d8ff', 'left', 700);
    text(ctx, `${match.rival.home} · ${match.rival.style} · skill ${Math.round(match.rival.skill * 100)}`,
      34, 194, 13.5, '#cfe9f7', 'left', 500, 'Verdana, sans-serif');
    const pips = Math.round(match.rival.skill * 10);
    text(ctx, '●'.repeat(pips) + '○'.repeat(10 - pips), 34, 216, 13, '#ffd98a', 'left', 700, 'Verdana, sans-serif');
  } else {
    panel(ctx, 18, 148, 300, 86, 0.72);
    text(ctx, 'Practice Ice', 34, 170, 19, '#ffb08a', 'left', 700);
    text(ctx, `${match.practiceThrown} stones thrown`, 34, 194, 13.5, '#cfe9f7', 'left', 500, 'Verdana, sans-serif');
    text(ctx, 'C clear sheet · R reset stones', 34, 216, 13, '#9fc4e0', 'left', 500, 'Verdana, sans-serif');
  }

  // Top-right controls.
  button(W - 64, 14, 50, 44, '⏸', () => { G.paused = true; }, { size: 19 });
  button(W - 122, 14, 50, 44, '❓', () => { G.helpOpen = true; }, { size: 19 });
  button(W - 180, 14, 50, 44, G.save.sfx ? '🔊' : '🔇', toggleSfx, { size: 19 });
  button(W - 238, 14, 50, 44, G.save.music ? '🎵' : '🚫', toggleMusic, { size: 19 });

  // House magnifier whenever stones crowd the house or one is arriving.
  const nearHouse = match.stones.some((s) => !s.out && s.y > SHEET.hogY - 1.5);
  const arriving = match.activeStone && match.activeStone.y > SHEET.hogY - 3;
  if (nearHouse || arriving || match.phase === 'measure' || match.phase === 'endResult') {
    drawMagnifier(ctx, W - 150, 246, 112, match.stones, G.time, shot ? shot.stone.id : null);
  }

  // Prompts sit left of the sheet so the delivery lunge stays unobstructed.
  if (match.phase === 'slide' && match.activeStone && match.activeStone.team === 'you' && !match.activeStone.out) {
    const label = match.sweeping ? 'SWEEPING — polishing the lane!' : 'Hold / scrub to SWEEP';
    panel(ctx, 18, H - 142, 400, 40, 0.78);
    text(ctx, label, 218, H - 122, 18, match.sweeping ? '#7dffd8' : '#ffe3a3', 'center', 700, 'Verdana, sans-serif');
  }
  if (match.phase === 'aim' || match.phase === 'charge') {
    panel(ctx, 18, H - 150, 430, 48, 0.70);
    const call = CALLS.find((c) => c.id === match.callId);
    text(ctx, `${call.name}: ${call.blurb}`, 34, H - 134, 15, '#eaf6ff', 'left', 600, 'Verdana, sans-serif');
    text(ctx, match.phase === 'charge' ? 'Release to deliver!' : 'Hold mouse / SPACE to charge weight',
      34, H - 114, 14, '#ffe3a3', 'left', 600, 'Verdana, sans-serif');
  }

  drawCallBar(match);

  if (match.phase === 'measure' && match.measure) {
    drawMeasure(ctx, GAME_VIEW, match.measure.pair, match.measure.progress, G.time);
  }
  if (match.phase === 'endResult') drawEndResult(match);
  if (match.phase === 'matchResult') drawMatchResult(match);
}

function drawEndResult(match) {
  const o = match.endOutcome;
  panel(ctx, W / 2 - 300, 196, 600, 250, 0.88);
  const title = o.blank ? 'Blank End'
    : o.scorer === 'you' ? `You score ${o.points}` : `${match.rival.name} scores ${o.points}`;
  glowText(ctx, title, W / 2, 240, 42, o.scorer === 'you' ? '#ffb08a' : '#a8d8ff', 'rgba(120,200,255,0.5)');
  text(ctx, o.blank ? END_LINES.blank : o.steal ? END_LINES.steal : o.points >= 3 ? END_LINES.big : END_LINES.single,
    W / 2, 282, 17, '#d6ecfa', 'center', 500, 'Verdana, sans-serif');
  text(ctx, `EMBER ${match.scores.you}  —  ${match.scores.ai} FROST`, W / 2, 326, 34, '#ffffff', 'center', 700);
  const lastEnd = match.end >= match.endsTotal;
  const tied = match.scores.you === match.scores.ai;
  text(ctx, lastEnd && tied ? 'Tied! An extra end will decide the match.'
    : lastEnd ? 'That was the final end.'
    : `${match.hammer === 'you' ? 'You hold' : match.rival.name.split(' ')[0] + ' holds'} the hammer next end.`,
    W / 2, 362, 16.5, '#ffe3a3', 'center', 600, 'Verdana, sans-serif');
  button(W / 2 - 140, 384, 280, 52, lastEnd && !tied ? 'See Result' : 'Next End →',
    () => advanceAfterEnd(match), { primary: true, size: 22 });
}

function drawMatchResult(match) {
  const won = match.winner === 'you';
  panel(ctx, W / 2 - 340, 150, 680, 360, 0.90);
  glowText(ctx, won ? '🏆 Victory under the Aurora' : 'The Ice Keeps Its Secret',
    W / 2, 204, 42, won ? '#ffe9b8' : '#a8d8ff', 'rgba(255,190,80,0.6)');
  text(ctx, won
    ? `You out-skipped ${match.rival.name} on ${match.rink.name}.`
    : `${match.rival.name} takes it on ${match.rink.name}. “${match.rival.quote}”`,
    W / 2, 248, 17.5, '#d6ecfa', 'center', 500, 'Verdana, sans-serif');
  text(ctx, `EMBER ${match.scores.you}  —  ${match.scores.ai} FROST`, W / 2, 300, 44, '#ffffff', 'center', 700);
  // End-by-end strip.
  match.endScores.forEach((rec, i) => {
    const x = W / 2 - match.endScores.length * 26 + i * 52;
    text(ctx, String(i + 1), x + 20, 344, 13, '#8fb8d8', 'center', 600, 'Verdana, sans-serif');
    text(ctx, `${rec.you}–${rec.ai}`, x + 20, 368, 17,
      rec.you > rec.ai ? '#ffb08a' : rec.ai > rec.you ? '#a8d8ff' : '#cfe9f7',
      'center', 700, 'Verdana, sans-serif');
  });
  if (match.mode === 'career' && won && match.rivalIdx < RIVALS.length - 1) {
    text(ctx, `Unlocked: ${RIVALS[match.rivalIdx + 1].name} of ${RIVALS[match.rivalIdx + 1].home}`,
      W / 2, 402, 17, '#7dffb0', 'center', 600, 'Verdana, sans-serif');
  }
  let bx = W / 2 - 330;
  button(bx, 434, 200, 54, 'Rematch', () => {
    newMatch(match.mode, match.rinkIdx, match.rivalIdx, G.setup.ends);
  }, { size: 20 });
  bx += 216;
  if (match.mode === 'career' && won && match.rivalIdx < RIVALS.length - 1) {
    button(bx, 434, 220, 54, 'Next Rival →', () => {
      const next = match.rivalIdx + 1;
      newMatch('career', Math.min(RINKS.length - 1, Math.floor(next / 2)), next, G.setup.ends);
    }, { primary: true, size: 20 });
    bx += 236;
  } else {
    button(bx, 434, 220, 54, 'Career Ladder', () => { G.screen = 'career'; }, { size: 20 });
    bx += 236;
  }
  button(bx, 434, 200, 54, 'Menu', () => { G.screen = 'menu'; }, { size: 20 });
}

function drawHelp() {
  ctx.fillStyle = 'rgba(3,8,20,0.72)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, 140, 36, 1000, 648, 0.95);
  glowText(ctx, 'How to Play MOONGLASS', W / 2, 78, 38, '#f4fbff', 'rgba(80,255,190,0.55)');
  let y = 122;
  for (const [title, body] of HELP_LINES) {
    text(ctx, title, 196, y, 16.5, '#ffe3a3', 'left', 700, 'Verdana, sans-serif');
    // Wrap body text to the panel width.
    ctx.font = '500 15px Verdana, sans-serif';
    const words = body.split(' ');
    let line = '';
    let ly = y;
    for (const word of words) {
      if (ctx.measureText(line + word).width > 700) {
        text(ctx, line, 392, ly, 15, '#d6ecfa', 'left', 500, 'Verdana, sans-serif');
        line = '';
        ly += 20;
      }
      line += word + ' ';
    }
    text(ctx, line, 392, ly, 15, '#d6ecfa', 'left', 500, 'Verdana, sans-serif');
    y = ly + 30;
    if (y > 620) break;
  }
  button(W / 2 - 110, 626, 220, 46, 'Close (H)', () => { G.helpOpen = false; }, { primary: true, size: 19 });
}

function drawPause() {
  ctx.fillStyle = 'rgba(3,8,20,0.66)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 240, 170, 480, 380, 0.94);
  glowText(ctx, 'Paused', W / 2, 224, 44, '#f4fbff', 'rgba(80,255,190,0.5)');
  text(ctx, 'The aurora waits. The ice does not melt.', W / 2, 262, 16.5, '#cfe9f7', 'center', 500, 'Verdana, sans-serif');
  button(W / 2 - 160, 292, 320, 54, '▶ Resume', () => { G.paused = false; }, { primary: true, size: 22 });
  button(W / 2 - 160, 360, 320, 54, '❓ How to Play', () => { G.helpOpen = true; }, { size: 20 });
  button(W / 2 - 160, 428, 154, 50, G.save.sfx ? '🔊 Sound' : '🔇 Sound', toggleSfx, { size: 18 });
  button(W / 2 + 6, 428, 154, 50, G.save.music ? '🎵 Music' : '🚫 Music', toggleMusic, { size: 18 });
  button(W / 2 - 160, 490, 320, 50, 'Abandon Match → Menu', () => {
    G.paused = false;
    G.screen = 'menu';
  }, { size: 19 });
}

// --------------------------------------------------------------------------- shot staging
// ?shot=menu|delivery|house|career&seed=N stages a deterministic cinematic scene for the
// entry screenshots: real game state, frozen mid-moment, no debug hooks.
function stageShot(name) {
  G.frozen = true;
  G.time = 14.25;
  if (name === 'menu') {
    G.screen = 'menu';
    return;
  }
  if (name === 'career') {
    G.save.beaten = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    G.save.unlocked = 12;
    G.save.wins = 14;
    G.save.losses = 3;
    G.screen = 'career';
    return;
  }
  if (name === 'delivery') {
    const match = newMatch('quick', 10, 16, 10);
    match.end = 6;
    match.scores = { you: 4, ai: 3 };
    match.endScores = [
      { you: 2, ai: 0 }, { you: 0, ai: 1 }, { you: 1, ai: 0 },
      { you: 0, ai: 2 }, { you: 1, ai: 0 },
    ];
    match.hammer = 'you';
    const add = (team, x, y, angle) => {
      const s = makeStone(team, x, y);
      s.angle = angle;
      match.stones.push(s);
      return s;
    };
    add('ai', -0.15, SHEET.houseY - 2.5, 1.1);          // centre guard
    add('ai', 0.34, SHEET.houseY - 0.3, 2.4);           // frost sitting shot
    add('you', -0.85, SHEET.houseY + 0.55, 4.2);
    add('ai', 1.05, SHEET.houseY + 0.9, 0.4);
    add('you', -1.3, SHEET.houseY - 1.15, 5.3);
    // A glowing moon-glass lane curving up the sheet, built by earlier sweeping.
    for (let y = 5; y < 21.5; y += 0.5) {
      polishLane(match.lanes, Math.sin(y * 0.20) * 0.95 - 0.2, y, 0.85);
    }
    match.scars.push({ x: 0.7, y: SHEET.houseY - 1.4, angle: 0.5, len: 1.1, strength: 0.9 });
    match.scars.push({ x: -0.5, y: SHEET.houseY + 0.2, angle: -0.4, len: 0.9, strength: 0.8 });
    // The player's curler mid-flight, brush down, spray flying.
    const active = add('you', -0.72, 13.8, 2.8);
    active.vx = 0.35;
    active.vy = 2.6;
    active.spin = 2;
    active.moving = true;
    match.activeStone = active;
    match.thrown = 11;
    match.phase = 'slide';
    match.sweeping = true;
    match.callId = 'curler';
    match.spin = 2;
    match.power = 63;
    setBanner('The big curler rides the moon-glass lane', 'Sweep! Polish it brighter — Anya Petrova watches from the far end.', 99);
    for (let i = 0; i < 42; i++) {
      const p = proj(active.x, active.y, GAME_VIEW);
      G.spray.push({
        x: p.x + (rng() - 0.5) * 90, y: p.y - rng() * 46,
        vx: (rng() - 0.5) * 40, vy: -rng() * 40, r: 1 + rng() * 2.4, life: 0.5 + rng() * 0.5,
      });
    }
    return;
  }
  if (name === 'house') {
    const match = newMatch('quick', 9, 20, 10);
    match.end = 9;
    match.scores = { you: 6, ai: 5 };
    match.endScores = [
      { you: 1, ai: 0 }, { you: 0, ai: 2 }, { you: 2, ai: 0 }, { you: 0, ai: 1 },
      { you: 1, ai: 0 }, { you: 0, ai: 2 }, { you: 2, ai: 0 }, { you: 0, ai: 0 },
    ];
    match.hammer = 'ai';
    const add = (team, x, y, angle) => {
      const s = makeStone(team, x, y);
      s.angle = angle;
      match.stones.push(s);
      return s;
    };
    add('you', 0.30, SHEET.houseY - 0.18, 0.7);         // ember, a whisker from button
    add('ai', -0.38, SHEET.houseY + 0.10, 2.2);         // frost, nearly as close
    add('you', 0.92, SHEET.houseY + 0.62, 4.4);
    add('ai', -1.02, SHEET.houseY - 0.72, 5.0);
    add('you', -0.55, SHEET.houseY + 1.05, 1.6);
    add('ai', 1.28, SHEET.houseY - 0.35, 3.1);
    add('you', 0.12, SHEET.houseY - 2.42, 2.9);         // guard
    add('ai', -0.85, SHEET.houseY - 2.9, 0.2);
    add('you', -1.45, SHEET.houseY + 0.35, 5.6);
    add('ai', 0.68, SHEET.houseY + 1.32, 1.9);
    for (let y = 8; y < 21; y += 0.55) {
      polishLane(match.lanes, Math.cos(y * 0.18) * 0.7 + 0.25, y, 0.7);
    }
    match.scars.push({ x: 0.45, y: SHEET.houseY - 0.9, angle: 0.9, len: 1.2, strength: 0.95 });
    match.scars.push({ x: -0.8, y: SHEET.houseY + 0.5, angle: -0.7, len: 1.0, strength: 0.85 });
    match.thrown = 16;
    const pair = measurePair(match.stones) || {
      a: { stone: match.stones[0], d: distToButton(match.stones[0]) },
      b: { stone: match.stones[1], d: distToButton(match.stones[1]) },
    };
    match.measure = { pair, progress: 0.92 };
    match.phase = 'measure';
    setBanner('End 9 — too close to call', 'The brass measure decides. Valentina Rossi holds her breath.', 99);
    return;
  }
  G.screen = 'menu';
}

// --------------------------------------------------------------------------- main loop
let lastTimestamp = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastTimestamp) / 1000);
  lastTimestamp = now;
  update(dt);

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#040a18';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(viewScale, 0, 0, viewScale, viewOffsetX, viewOffsetY);

  G.buttons = [];
  if (G.screen === 'menu') drawMenu();
  else if (G.screen === 'setup') drawSetup();
  else if (G.screen === 'career') drawCareer();
  else if (G.screen === 'game' && G.match) drawGame();
  drawBanner();
  if (G.paused && G.screen === 'game') drawPause();
  if (G.helpOpen) drawHelp();

  requestAnimationFrame(frame);
}

if (shotMode) stageShot(shotMode);
requestAnimationFrame(frame);
