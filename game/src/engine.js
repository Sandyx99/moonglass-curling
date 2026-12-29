// MOONGLASS engine: sheet geometry, stone physics (friction, spin curl, elastic collisions),
// the two signature ice systems — moon-glass lanes polished by sweeping, which make later
// stones curl harder, and frost scars gouged by collisions, which kill spin — plus scoring,
// the free-guard rule, shot-call targets, trajectory preview and the AI skip's tactical search.
//
// Coordinates are metres on the sheet: x across (0 is the centre line), y down-sheet from the
// hack toward the house. The sheet is a touch shorter than a regulation 45 m sheet so an end
// plays briskly, but every landmark keeps its real relationship: hog line 6.4 m in front of
// the tee, house radii 1.83 / 1.22 / 0.61 m, back line 1.83 m behind the tee.

export const SHEET = {
  halfWidth: 2.375,     // 4.75 m wide sheet
  length: 29.5,         // hack end to far boards, for rendering
  hackY: 0.9,
  releaseY: 2.1,        // where the delivery lets go of the stone
  hogY: 17.1,           // far hog line
  houseY: 23.5,         // tee / button
  backY: 25.33,         // back line
  houseR: 1.83,
  stoneR: 0.21,         // slightly heroic granite so stones read at distance
};

export const otherTeam = (team) => (team === 'you' ? 'ai' : 'you');
export const distToButton = (s) => Math.hypot(s.x, s.y - SHEET.houseY);
export const inHouse = (s) => !s.out && distToButton(s) - SHEET.stoneR <= SHEET.houseR;
// Free-guard zone: between hog line and tee line, outside the house.
export const inFreeGuardZone = (s) =>
  !s.out && s.y > SHEET.hogY && s.y < SHEET.houseY && !inHouse(s);

// Deterministic RNG (mulberry32) so ?seed= screenshots and replays are reproducible.
export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let nextStoneId = 1;
export function makeStone(team, x, y) {
  return {
    id: nextStoneId++, team, x, y, vx: 0, vy: 0, spin: 0,
    angle: 0, moving: false, out: false, touched: false, delivered: false,
    fade: 1, wobble: 0,
  };
}
export const cloneStone = (s) => ({ ...s });
export const speedOf = (s) => Math.hypot(s.vx, s.vy);

// --- moon-glass lanes ---------------------------------------------------------------
// Polished ice is stored on a coarse grid. Sweeping in front of a moving stone raises the
// polish of the cells it passes over; polish then (a) trims friction a little and (b) more
// than doubles the bite of spin, so a lane built early bends later stones home. Polish fades
// between ends, so a lane is an investment with a shelf life, not a permanent road.
const LANE_CELL_X = 0.3;
const LANE_CELL_Y = 0.55;
const laneKey = (x, y) => `${Math.round(x / LANE_CELL_X)},${Math.round(y / LANE_CELL_Y)}`;

export function polishLane(lanes, x, y, amount) {
  // Polish a soft brush footprint: centre cell strongest, neighbours feathered.
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      const key = laneKey(x + dx * LANE_CELL_X, y + dy * LANE_CELL_Y);
      const fall = dx === 0 && dy === 0 ? 1 : 0.45;
      lanes.set(key, Math.min(1, (lanes.get(key) || 0) + amount * fall));
    }
  }
}

export function laneAt(lanes, x, y) {
  if (!lanes || lanes.size === 0) return 0;
  let best = 0;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      const v = lanes.get(laneKey(x + dx * LANE_CELL_X, y + dy * LANE_CELL_Y)) || 0;
      const fall = dx === 0 && dy === 0 ? 1 : 0.6;
      if (v * fall > best) best = v * fall;
    }
  }
  return best;
}

export function fadeLanes(lanes, factor) {
  for (const [key, v] of lanes) {
    const nv = v * factor;
    if (nv < 0.04) lanes.delete(key); else lanes.set(key, nv);
  }
}

// --- frost scars --------------------------------------------------------------------
// A hard collision gouges a pale scar. A spinning stone crossing scarred ice loses most of
// its curl bite while it is on the scar — the physical reason takeout-heavy ends run straight.
export function scarAt(scars, x, y) {
  if (!scars || scars.length === 0) return 0;
  let best = 0;
  for (const scar of scars) {
    const dx = x - scar.x;
    const dy = y - scar.y;
    const along = dx * Math.cos(scar.angle) + dy * Math.sin(scar.angle);
    const across = -dx * Math.sin(scar.angle) + dy * Math.cos(scar.angle);
    if (Math.abs(along) < scar.len / 2 && Math.abs(across) < 0.22) {
      const v = scar.strength * (1 - Math.abs(across) / 0.22);
      if (v > best) best = v;
    }
  }
  return best;
}

// --- physics ------------------------------------------------------------------------
// One fixed step of the whole sheet. `world` is { stones, rink, lanes, scars, events }.
// opts.sweepingTeam names the team currently sweeping (only its moving stones benefit);
// opts.recordScars lets live play gouge new scars while AI lookahead stays read-only.
export function stepWorld(world, dt, opts = {}) {
  const { stones, rink, lanes, scars } = world;
  const events = world.events || (world.events = []);

  for (const s of stones) {
    const speed = speedOf(s);
    if (speed <= 0.001) { s.vx = 0; s.vy = 0; s.moving = false; continue; }
    s.moving = true;
    const ux = s.vx / speed;
    const uy = s.vy / speed;
    const sweeping = opts.sweepingTeam === s.team && !s.out;
    const lane = s.out ? 0 : laneAt(lanes, s.x, s.y);
    const scar = s.out ? 0 : scarAt(scars, s.x, s.y);

    // Friction: pebble bite, cut hard by sweeping, eased by a polished lane, and much
    // heavier in the snow beyond the sheet edge so runaway stones die quickly.
    let decel = rink.friction * (sweeping ? 0.68 : 1) * (1 - 0.16 * lane);
    if (s.out) decel = 1.6;
    const newSpeed = Math.max(0, speed - decel * dt);
    s.vx = ux * newSpeed;
    s.vy = uy * newSpeed;

    // Curl: spin bites harder as the stone slows (the classic late break), harder still on
    // a moon-glass lane, and barely at all across a frost scar. Sweeping straightens.
    if (newSpeed > 0.02 && s.spin !== 0 && !s.out) {
      const lateBite = 0.32 + 1.05 * (1 - Math.min(newSpeed, 5.2) / 5.2);
      let aCurl = s.spin * 0.024 * rink.curl * lateBite;
      aCurl *= 1 + 1.6 * lane;
      aCurl *= 1 - 0.88 * scar;
      if (sweeping) aCurl *= 0.5;
      // Right-hand normal of travel: spin > 0 curls right, spin < 0 curls left.
      s.vx += uy * aCurl * dt;
      s.vy += -ux * aCurl * dt;
    }

    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.angle += s.spin * dt * 0.9;

    if (!s.out && (Math.abs(s.x) > SHEET.halfWidth + SHEET.stoneR * 0.4 ||
        s.y > SHEET.backY + SHEET.stoneR || s.y < -0.6)) {
      s.out = true;
      events.push({ type: 'out', stone: s });
    }
  }

  // Stone-on-stone: equal masses, near-elastic, with spin handed over in the kiss.
  for (let i = 0; i < stones.length; i++) {
    for (let j = i + 1; j < stones.length; j++) {
      const a = stones[i];
      const b = stones[j];
      if (a.out && b.out) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      const minD = SHEET.stoneR * 2;
      if (d2 >= minD * minD || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      // Separate the overlap so stones never interpenetrate or jitter.
      const push = (minD - d) / 2 + 0.0005;
      if (!a.out) { a.x -= nx * push; a.y -= ny * push; }
      if (!b.out) { b.x += nx * push; b.y += ny * push; }
      const rvx = b.vx - a.vx;
      const rvy = b.vy - a.vy;
      const along = rvx * nx + rvy * ny;
      if (along >= 0) continue; // already separating
      const restitution = 0.82;
      const impulse = (-(1 + restitution) * along) / 2;
      a.vx = (a.vx - impulse * nx) * 0.97; a.vy = (a.vy - impulse * ny) * 0.97;
      b.vx = (b.vx + impulse * nx) * 0.97; b.vy = (b.vy + impulse * ny) * 0.97;
      // The struck stone inherits some spin; the striker keeps the rest.
      const aSpin = a.spin;
      const bSpin = b.spin;
      a.spin = aSpin * 0.55 + bSpin * 0.2;
      b.spin = bSpin * 0.55 + aSpin * 0.35;
      a.touched = true;
      b.touched = true;
      const impact = Math.abs(along);
      events.push({ type: 'clack', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, impact, a, b });
      if (opts.recordScars && impact > 0.85 && scars) {
        scars.push({
          x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
          angle: Math.atan2(ny, nx) + Math.PI / 2,
          len: 0.5 + Math.min(0.9, impact * 0.28),
          strength: Math.min(1, 0.45 + impact * 0.22),
        });
        if (scars.length > 90) scars.splice(0, scars.length - 90);
      }
    }
  }
  return stones.some((s) => speedOf(s) > 0.02);
}

export const anyMoving = (stones) => stones.some((s) => speedOf(s) > 0.02);

// Weight helpers. Draw weight is the release speed that friction alone would stop exactly on
// the button; every call's suggested weight is a multiple of it (see data.js CALLS).
export function drawSpeed(rink) {
  return Math.sqrt(2 * rink.friction * (SHEET.houseY - SHEET.releaseY));
}
export function speedForDistance(rink, distance, arrivalSpeed = 0) {
  return Math.sqrt(Math.max(0.1, 2 * rink.friction * distance + arrivalSpeed * arrivalSpeed));
}
export const powerToSpeed = (power) => 2.4 + (power / 100) * 4.6;   // 2.4 .. 7.0 m/s
export const speedToPower = (speed) => ((speed - 2.4) / 4.6) * 100;

// Simulate one delivery on cloned stones. Used by the trajectory preview (partial, honest
// only early) and by the AI's candidate search. Returns final clones plus the path taken.
export function simulateShot(stones, shot, rink, lanes, scars, opts = {}) {
  const clones = stones.filter((s) => !s.out).map(cloneStone);
  const thrown = makeStone(shot.team, 0, SHEET.releaseY);
  thrown.vx = Math.sin(shot.angle) * shot.speed;
  thrown.vy = Math.cos(shot.angle) * shot.speed;
  thrown.spin = shot.spin;
  thrown.delivered = true;
  clones.push(thrown);
  const world = { stones: clones, rink, lanes, scars, events: [] };
  const path = [{ x: thrown.x, y: thrown.y }];
  const dt = 1 / 40;
  for (let step = 0; step < 40 * 18; step++) {
    const moving = stepWorld(world, dt, { sweepingTeam: opts.sweepTeam || null });
    if (step % 4 === 0) path.push({ x: thrown.x, y: thrown.y });
    if (!moving) break;
  }
  path.push({ x: thrown.x, y: thrown.y });
  return { stones: clones, thrown, path };
}

// --- scoring ------------------------------------------------------------------------
// Only the team owning the closest stone scores, counting every stone nearer the button
// than the opponent's best. Returns { scorer, points, ranked } with ranked stones sorted
// closest-first (in-house only), which the measure animation and HUD both read.
export function scoreEnd(stones) {
  const ranked = stones
    .filter((s) => inHouse(s))
    .map((s) => ({ stone: s, d: distToButton(s) }))
    .sort((a, b) => a.d - b.d);
  if (ranked.length === 0) return { scorer: null, points: 0, ranked };
  const scorer = ranked[0].stone.team;
  let points = 0;
  for (const entry of ranked) {
    if (entry.stone.team !== scorer) break;
    points++;
  }
  return { scorer, points, ranked };
}

// A measure is needed when the two closest stones belong to different teams and finish
// within a whisker (14 cm) of each other — close enough that eyes cannot be trusted.
export function measurePair(stones) {
  const { ranked } = scoreEnd(stones);
  if (ranked.length < 2) return null;
  const [first, second] = ranked;
  if (first.stone.team === second.stone.team) return null;
  if (second.d - first.d > 0.14) return null;
  return { a: first, b: second };
}

export const bestStone = (stones, team) =>
  stones.filter((s) => s.team === team && !s.out)
    .sort((a, b) => distToButton(a) - distToButton(b))[0] || null;

export const guardsOf = (stones, team) =>
  stones.filter((s) => s.team === team && inFreeGuardZone(s));

// --- shot-call targets ---------------------------------------------------------------
// Where each call wants the stone (or its victim) to end up, given the current house.
// Returns { x, y, weight, spinHint, label } or null when the call makes no sense yet
// (a takeout with nothing to take out), which the UI greys out and the AI never picks.
export function callTarget(callId, stones, team, rink) {
  const foe = otherTeam(team);
  const foeBest = bestStone(stones, foe);
  const ownBest = bestStone(stones, team);
  const foeGuards = guardsOf(stones, foe);
  const ownGuards = guardsOf(stones, team);
  const button = { x: 0, y: SHEET.houseY };
  switch (callId) {
    case 'draw': {
      // Draw to the button, or to the open side of it when the centre is occupied.
      const occupied = stones.some((s) => !s.out && distToButton(s) < 0.55);
      return { x: occupied ? (ownBest && ownBest.x > 0 ? -0.75 : 0.75) : 0, y: SHEET.houseY - 0.15,
        weight: 1.0, spinHint: 0, label: 'button' };
    }
    case 'guard': {
      // Guard the centre line in front of the house, offset toward our best stone.
      const gx = ownBest && inHouse(ownBest) ? ownBest.x * 0.8 : 0;
      return { x: gx, y: SHEET.houseY - 2.55, weight: 0.94, spinHint: 0, label: 'centre guard' };
    }
    case 'takeout':
      if (!foeBest || !inHouse(foeBest)) return null;
      return { x: foeBest.x, y: foeBest.y, weight: 1.42, spinHint: 0, label: 'their shot stone', victim: foeBest };
    case 'freeze':
      if (!foeBest || !inHouse(foeBest)) return null;
      return { x: foeBest.x, y: foeBest.y - SHEET.stoneR * 2 - 0.02, weight: 1.02,
        spinHint: 0, label: 'frozen to theirs', victim: foeBest };
    case 'raise': {
      const guard = ownGuards.sort((a, b) => Math.abs(a.x) - Math.abs(b.x))[0];
      if (!guard) return null;
      return { x: guard.x, y: guard.y, weight: 1.18, spinHint: 0, label: 'raise the guard', victim: guard };
    }
    case 'peel': {
      const guard = foeGuards.sort((a, b) => Math.abs(a.x) - Math.abs(b.x))[0];
      if (!guard) return null;
      return { x: guard.x, y: guard.y, weight: 1.55, spinHint: 0, label: 'peel the guard', victim: guard };
    }
    case 'chip': {
      if (!foeBest || !inHouse(foeBest)) return null;
      const side = foeBest.x >= 0 ? 1 : -1;
      return { x: foeBest.x + side * SHEET.stoneR * 1.15, y: foeBest.y - 0.1, weight: 1.22,
        spinHint: 0, label: 'chip it out', victim: foeBest };
    }
    case 'curler': {
      // Come around the guard line with hard spin, riding any lane that exists.
      const guard = foeGuards[0] || ownGuards[0];
      const side = guard && guard.x > 0 ? -1 : 1;
      return { x: button.x, y: button.y - 0.1, weight: 1.05, spinHint: side * 2,
        label: 'around the guard', viaX: side * 1.5 };
    }
    default:
      return null;
  }
}

// --- AI skip -------------------------------------------------------------------------
// The rival skip reads the house, picks a call from temperament and score, then searches a
// fan of candidate deliveries by full simulation (collisions included) and throws the best
// one it finds — degraded by an error term scaled to its skill, so a village skip sprays
// weight while the Aurora Skip is a metronome with a mean streak.

function evaluateFor(stones, team) {
  const foe = otherTeam(team);
  const { scorer, points } = scoreEnd(stones);
  let value = 0;
  if (scorer === team) value += 3.2 + points * 2.4;
  else if (scorer === foe) value -= 3.2 + points * 2.4;
  for (const s of stones) {
    if (s.out) continue;
    const d = distToButton(s);
    if (inHouse(s)) {
      const closeness = Math.max(0, 1.9 - d);
      value += (s.team === team ? 1 : -1) * closeness * 0.9;
    } else if (inFreeGuardZone(s)) {
      // A centre guard is an asset; a wide guard is decoration.
      const guardValue = Math.max(0, 0.55 - Math.abs(s.x) * 0.22);
      value += (s.team === team ? 1 : -1) * guardValue;
    }
  }
  return value;
}

export function chooseAiCall(ctx) {
  // ctx: { stones, team, scoreDiff (ai - you), end, endsTotal, stonesLeft, rival, rng }
  const { stones, team, rival, rng } = ctx;
  const foe = otherTeam(team);
  const foeBest = bestStone(stones, foe);
  const ownBest = bestStone(stones, team);
  const foeCounting = foeBest && inHouse(foeBest) &&
    (!ownBest || distToButton(foeBest) < distToButton(ownBest));
  const ownCounting = ownBest && inHouse(ownBest) &&
    (!foeBest || distToButton(ownBest) < distToButton(foeBest));
  const foeGuards = guardsOf(stones, foe);
  const ownGuards = guardsOf(stones, team);
  const lateEnd = ctx.stonesLeft <= 4;
  const finalEnd = ctx.end >= ctx.endsTotal;
  const style = rival.style;

  const weighted = [];
  const add = (id, w) => { if (w > 0) weighted.push([id, w]); };

  if (foeCounting) {
    // They sit shot stone: remove it, freeze to it, or draw past it.
    add('takeout', (style === 'raider' ? 3.6 : style === 'guardian' ? 1.2 : 2.2) * (lateEnd ? 1.5 : 0.8));
    add('chip', style === 'raider' ? 1.8 : 1.0);
    add('freeze', (style === 'gambler' || style === 'artist') && lateEnd ? 3.2 : 1.5);
    add('draw', style === 'artist' ? 3.0 : 2.2);
    add('curler', foeGuards.length && style === 'artist' ? 3.4 : 1.2);
    if (ownGuards.length) add('raise', style === 'gambler' ? 2.6 : 1.4);
  } else if (ownCounting) {
    // We sit shot: protect it, or add another counter.
    add('guard', style === 'guardian' ? 5 : ctx.scoreDiff > 0 ? 3.4 : 2);
    add('draw', style === 'artist' || ctx.scoreDiff < 0 ? 3 : 1.8);
    add('curler', foeGuards.length ? 2 : 0.8);
    if (foeGuards.length) add('peel', style === 'raider' ? 3.4 : 1.5);
    if (ownGuards.length && lateEnd) add('raise', 1.6);
  } else {
    // Empty or neutral house: build position.
    add('draw', style === 'artist' ? 3.4 : 2.6);
    add('guard', (style === 'guardian' || ctx.scoreDiff > 0) && !finalEnd ? 3.2 : 1.4);
    add('curler', foeGuards.length ? 2.4 : 0.7);
    if (foeGuards.length) add('peel', style === 'raider' ? 3 : 1.3);
    if (ownGuards.length) add('raise', 1.5);
  }
  if (finalEnd && ctx.scoreDiff < 0) {
    // Desperation in the last end: only counting stones matter.
    add('draw', 3); add('curler', 2); add('takeout', 2);
  }
  // Filter to calls that are actually available, then pick by weight with a little dice.
  const available = weighted.filter(([id]) => callTarget(id, stones, team, ctx.rink));
  if (available.length === 0) return 'draw';
  const total = available.reduce((sum, [, w]) => sum + w, 0);
  let roll = rng() * total;
  for (const [id, w] of available) {
    roll -= w;
    if (roll <= 0) return id;
  }
  return available[available.length - 1][0];
}

export function planAiShot(ctx) {
  // ctx: { stones, team, rink, lanes, scars, rival, rng, callId }
  const { stones, team, rink, lanes, scars, rival, rng } = ctx;
  const callId = ctx.callId || chooseAiCall(ctx);
  const target = callTarget(callId, stones, team, rink) ||
    { x: 0, y: SHEET.houseY, weight: 1, spinHint: 0 };
  const baseAngle = Math.atan2(target.x, target.y - SHEET.releaseY);
  const dist = Math.hypot(target.x, target.y - SHEET.releaseY);
  const hitting = ['takeout', 'peel', 'chip', 'raise'].includes(callId);
  const arrival = hitting ? (callId === 'peel' ? 2.0 : callId === 'raise' ? 0.95 : callId === 'chip' ? 1.3 : 1.45) : 0;
  const baseSpeed = hitting
    ? speedForDistance(rink, dist, arrival)
    : drawSpeed(rink) * target.weight;

  const spinOptions = callId === 'curler'
    ? [target.spinHint, target.spinHint * 0.75]
    : [0, 0.7, -0.7, 1.4, -1.4];
  const angleSteps = hitting ? [-0.016, -0.008, 0, 0.008, 0.016] : [-0.03, -0.015, 0, 0.015, 0.03];
  const speedSteps = hitting ? [0.86, 0.94, 1.0, 1.07] : [0.94, 0.975, 1.0, 1.025, 1.06];

  let best = null;
  for (const spin of spinOptions) {
    // A spinning stone breaks sideways, so aim off-line against the curl.
    const aimCompensation = -spin * 0.017 * rink.curl;
    for (const da of angleSteps) {
      for (const sm of speedSteps) {
        const shot = { team, angle: baseAngle + aimCompensation + da, speed: baseSpeed * sm, spin };
        const result = simulateShot(stones, shot, rink, lanes, scars);
        let value = evaluateFor(result.stones, team);
        // Keeping your own stone in play is worth real points; rolling out is waste.
        if (result.thrown.out) value -= 1.1;
        else if (inHouse(result.thrown)) value += 1.15;
        else if (inFreeGuardZone(result.thrown)) value += 0.7;
        // Call-specific bonuses so a peel that actually peels beats a lucky draw.
        if (target.victim) {
          const victimAfter = result.stones.find((s) => s.id === target.victim.id);
          if (callId === 'peel' && victimAfter && victimAfter.out) value += 0.9;
          if (callId === 'takeout' && victimAfter && (victimAfter.out || !inHouse(victimAfter))) value += 1.0;
          if (callId === 'raise' && victimAfter && inHouse(victimAfter)) value += 1.2;
          if (callId === 'freeze' && result.thrown && !result.thrown.out &&
              Math.hypot(result.thrown.x - target.x, result.thrown.y - target.y) < 0.4) value += 1.0;
        }
        if (callId === 'guard' && inFreeGuardZone(result.thrown)) value += 0.8;
        if (!best || value > best.value) best = { ...shot, value };
      }
    }
  }

  // Skill error: gaussian-ish perturbation. The Aurora Skip (0.95) is nearly exact;
  // a village skip (0.34) can miss weight by a full stone-length and line by a guard.
  const err = 1 - rival.skill;
  const gauss = () => (rng() + rng() + rng() - 1.5) / 1.5;
  best.angle += gauss() * err * 0.030;
  best.speed *= 1 + gauss() * err * 0.055;
  best.spin += gauss() * err * 0.5;
  best.callId = callId;
  best.target = target;
  return best;
}

// Honest-partial preview: simulate the player's intended delivery but only reveal the first
// portion of the path, so aim help never becomes an autopilot.
export function previewPath(stones, shot, rink, lanes, scars) {
  const { path } = simulateShot(stones, shot, rink, lanes, scars);
  const reveal = Math.max(4, Math.floor(path.length * 0.58));
  return path.slice(0, reveal);
}
