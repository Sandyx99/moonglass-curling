// MOONGLASS content tables: the twelve frozen-lake rinks, the twenty-four rival skips who
// haunt them, the eight shot calls a skip can make, and the words the game speaks. Everything
// here is data the engine and renderer read; no behaviour lives in this file, so a rink's
// friction or a rival's temperament can be retuned without touching the physics.
//
// A rink is defined by how its ice behaves (friction: how hard the pebble bites, in m/s^2 of
// deceleration; curl: a multiplier on the lateral bite of a spinning stone; laneGain: how
// eagerly sweeping polishes a moon-glass lane into the surface) and by how it looks (the
// aurora palette, the ice tint, the lantern colour, the mountain silhouette seed). The early
// rinks are forgiving village ice; the late rinks are championship glass where a whisper of
// extra weight runs through the house and a polished lane bends a stone like a drawn bow.

export const RINKS = [
  { id: 'lantern-bay', name: 'Lantern Bay', place: 'Kittilä, Finland', friction: 0.470, curl: 0.85, laneGain: 0.9,
    aurora: ['#39ffb0', '#1fd67a', '#7a5cff'], ice: '#bfe0f2', deep: '#7fb6d9', lantern: '#ffb45e', seed: 11,
    blurb: 'Village ice under paper lanterns. Heavy pebble, honest curl, forgiving of a heavy hand.' },
  { id: 'reindeer-flat', name: 'Reindeer Flat', place: 'Kiruna, Sweden', friction: 0.455, curl: 0.92, laneGain: 1.0,
    aurora: ['#4dffc3', '#25c8ff', '#b45cff'], ice: '#c4e6f5', deep: '#84bcd8', lantern: '#ffc06a', seed: 23,
    blurb: 'A wide white pan where herders chalk the house each November and argue about it until March.' },
  { id: 'foxfire-shore', name: 'Foxfire Shore', place: 'Rovaniemi, Finland', friction: 0.445, curl: 0.98, laneGain: 1.05,
    aurora: ['#7dff6a', '#2effa8', '#3a7bff'], ice: '#b9dcf0', deep: '#79aecf', lantern: '#ffab4a', seed: 37,
    blurb: 'The old name for aurora is revontulet, fox-fire: sparks struck by a fox running over the snow.' },
  { id: 'black-ice-harbour', name: 'Black-Ice Harbour', place: 'Tromsø, Norway', friction: 0.430, curl: 1.02, laneGain: 1.1,
    aurora: ['#2effc8', '#18b8ff', '#8a4dff'], ice: '#a9cfe8', deep: '#5f93ba', lantern: '#ffb45e', seed: 41,
    blurb: 'Clear harbour ice over dark water. You can see fish turn beneath the sheet as your stone passes.' },
  { id: 'cathedral-pines', name: 'Cathedral Pines', place: 'Banff, Canada', friction: 0.440, curl: 1.05, laneGain: 1.0,
    aurora: ['#51ffb4', '#2ad4a7', '#6a5cff'], ice: '#c9e8f6', deep: '#8abfdd', lantern: '#ffd27a', seed: 53,
    blurb: 'A rink cut between spruce walls so tall the aurora only shows as a river overhead.' },
  { id: 'sister-lakes', name: 'The Sister Lakes', place: 'Yellowknife, Canada', friction: 0.425, curl: 1.10, laneGain: 1.15,
    aurora: ['#3affd2', '#37ff7a', '#c44dff'], ice: '#b3d9ef', deep: '#74a9cc', lantern: '#ffbe63', seed: 67,
    blurb: 'Two lakes joined by a channel of glass. Sweep a lane here and the next stone remembers it.' },
  { id: 'widows-glass', name: "Widow's Glass", place: 'Akureyri, Iceland', friction: 0.415, curl: 1.14, laneGain: 1.2,
    aurora: ['#69ffb0', '#1fe0ff', '#7a4dff'], ice: '#aed6ee', deep: '#6b9fc4', lantern: '#ffa94d', seed: 71,
    blurb: 'Named for the keeper who swept this sheet alone for forty winters and never lost a final on it.' },
  { id: 'obsidian-fjord', name: 'Obsidian Fjord', place: 'Nuuk, Greenland', friction: 0.405, curl: 1.18, laneGain: 1.25,
    aurora: ['#2bffb8', '#0fd0ff', '#a64dff'], ice: '#9fcbe9', deep: '#5789b3', lantern: '#ffb45e', seed: 83,
    blurb: 'Volcanic dust frozen into the surface makes frost scars bite twice as hard. Keep your spin clean.' },
  { id: 'the-long-night', name: 'The Long Night', place: 'Longyearbyen, Svalbard', friction: 0.398, curl: 1.22, laneGain: 1.3,
    aurora: ['#46ff9e', '#2effd8', '#5c6aff'], ice: '#a8d2ec', deep: '#6498bd', lantern: '#ffc978', seed: 97,
    blurb: 'Polar night for four months. The only clock is the aurora; the only law is the hammer.' },
  { id: 'aurora-throne', name: 'Aurora Throne', place: 'Fairbanks, Alaska', friction: 0.390, curl: 1.28, laneGain: 1.4,
    aurora: ['#7aff5e', '#2effb0', '#ff4dd8'], ice: '#b6def4', deep: '#7cabcf', lantern: '#ffd27a', seed: 103,
    blurb: 'Championship glass beneath the brightest curtains on Earth. Lanes polish like mirrors.' },
  { id: 'moon-glass-mere', name: 'Moon-Glass Mere', place: 'Lake Baikal, Siberia', friction: 0.382, curl: 1.34, laneGain: 1.55,
    aurora: ['#4dffc8', '#3aff7a', '#8a5cff'], ice: '#a2d4f0', deep: '#5d92ba', lantern: '#ffb45e', seed: 109,
    blurb: 'The clearest ice in the world, a metre thick over black water. A polished lane here bends fate.' },
  { id: 'the-button-at-worlds-end', name: "The Button at World's End", place: 'Antarctic Peninsula', friction: 0.375, curl: 1.42, laneGain: 1.7,
    aurora: ['#5effd2', '#2eff8a', '#b44dff'], ice: '#bde4f8', deep: '#84b4d6', lantern: '#ffe08a', seed: 127,
    blurb: 'A sheet scraped on sea ice at the bottom of the world. Win here and the aurora itself applauds.' },
];

// The twenty-four rival skips, two per rink in ladder order. skill (0..1) drives delivery error
// and sweeping judgement; style bends which shot calls they favour when the house is in doubt:
// 'guardian' protects a lead behind guards, 'raider' hunts takeouts, 'artist' lives for the
// big-curl draw, 'metronome' plays the percentage shot every time, 'gambler' will try the
// freeze or the raise with the game on the line. division groups them for the career ladder.
const R = (name, home, skill, style, quote) => ({ name, home, skill, style, quote });
export const RIVALS = [
  R('Aino Korhonen', 'Kittilä', 0.34, 'metronome', 'I learned on this bay. The lanterns know my weight.'),
  R('Elias Brandt', 'Kiruna', 0.38, 'guardian', 'A guard in front is a promise. I keep mine.'),
  R('Sofia Lindqvist', 'Luleå', 0.42, 'artist', 'Watch the curl. The ice draws the picture, I only sign it.'),
  R('Mikael Haugen', 'Tromsø', 0.45, 'raider', 'Your stone is sitting pretty. Past tense soon.'),
  R('Priya Nair', 'Banff', 0.48, 'metronome', 'Percentages. Every end, every stone, no romance.'),
  R('Tomasz Nowak', 'Gdańsk', 0.51, 'guardian', 'You may have the button. You may not keep it.'),
  R('June Calloway', 'Yellowknife', 0.54, 'artist', 'I polish lanes the way my grandmother polished silver.'),
  R('Henrik Voss', 'Bergen', 0.57, 'raider', 'Peel, chip, takeout — pick the way you lose the guard.'),
  R('Amara Okafor', 'Winnipeg', 0.60, 'metronome', 'The scoreboard is the only story I trust.'),
  R('Yuki Tanaka', 'Kitami', 0.62, 'artist', 'A curler around two guards is a haiku with granite.'),
  R('Ingrid Solberg', 'Akureyri', 0.65, 'guardian', 'Forty winters my family swept this glass. Come and take it.'),
  R('Dmitri Volkov', 'Irkutsk', 0.67, 'raider', 'Frost scars are just signatures. I sign often.'),
  R('Clara Beaumont', 'Chamonix', 0.70, 'artist', 'Beauty is a draw that stops on the button. Nothing else.'),
  R('Soren Dahl', 'Nuuk', 0.72, 'metronome', 'I have measured this sheet ten thousand times. Once more.'),
  R('Freya Nilsen', 'Longyearbyen', 0.74, 'gambler', 'In the long night, only the brave get the hammer.'),
  R('Marcus Reid', 'Fairbanks', 0.76, 'raider', 'I do not miss takeouts. I occasionally redecorate.'),
  R('Anya Petrova', 'Listvyanka', 0.78, 'artist', 'Baikal ice remembers every lane. I write in it daily.'),
  R('Jonas Weber', 'Innsbruck', 0.80, 'guardian', 'Behind my guards, ends go to die quietly.'),
  R('Mei-Lin Chao', 'Harbin', 0.82, 'metronome', 'Error is a luxury. I cannot afford it, so I do not buy it.'),
  R('Oskar Lindgren', 'Östersund', 0.84, 'gambler', 'Freeze to my stone? Bold. Let us see whose hand shakes.'),
  R('Valentina Rossi', 'Cortina', 0.86, 'artist', 'The aurora bends. So does my stone. We understand each other.'),
  R('Callum MacRae', 'Inverness', 0.88, 'raider', 'Curling was born on Scottish lochs, friend. Mind the lesson.'),
  R('Sigrun Aas', 'Hammerfest', 0.91, 'guardian', 'They call me the Wall of the North. Bring a bigger stone.'),
  R('The Aurora Skip', "World's End", 0.95, 'gambler', 'I have no name left. The ice took it as payment. Throw.'),
];

export const DIVISIONS = [
  { name: 'Lantern Division', note: 'Village ice, warm light, first lessons.' },
  { name: 'Foxfire Division', note: 'The curl starts to mean it.' },
  { name: 'Black-Ice Division', note: 'Clear ice over dark water.' },
  { name: 'Cathedral Division', note: 'Tall pines, taller reputations.' },
  { name: 'Widow Division', note: 'Glass that punishes a lazy sweep.' },
  { name: 'Long-Night Division', note: 'Polar dark and championship weight.' },
  { name: 'Throne Division', note: 'The brightest aurora, the coldest hands.' },
  { name: 'Moon-Glass Division', note: 'Lanes bend fate here.' },
];

// The eight shot calls. Each has a target rule the hint marker and the AI both use, a suggested
// weight band (as a fraction of draw weight to the button), and the words the skip calls out.
export const CALLS = [
  { id: 'draw', name: 'Draw', key: '1', weight: 1.0, blurb: 'Slide it into the house and stop on the button.',
    callout: 'Draw to the button — weight is everything.' },
  { id: 'guard', name: 'Guard', key: '2', weight: 0.94, blurb: 'Park a stone in front of the house to protect what is behind it.',
    callout: 'Guard in front. Make them come around.' },
  { id: 'takeout', name: 'Takeout', key: '3', weight: 1.42, blurb: 'Hit their best stone hard and remove it from the house.',
    callout: 'Takeout! Hit it on the nose and roll clear.' },
  { id: 'freeze', name: 'Freeze', key: '4', weight: 1.02, blurb: 'Stop dead against their shot stone; almost impossible to move.',
    callout: 'Freeze to it. Touch it and stop breathing.' },
  { id: 'raise', name: 'Raise', key: '5', weight: 1.18, blurb: 'Tap your own guard forward into the house for the point.',
    callout: 'Raise the guard in — gentle, it knows the way.' },
  { id: 'peel', name: 'Peel', key: '6', weight: 1.55, blurb: 'Blast their guard away and roll your own stone out too.',
    callout: 'Peel it clean. Nothing left standing.' },
  { id: 'chip', name: 'Chip', key: '7', weight: 1.22, blurb: 'Clip the side of their stone and spill it out of the house.',
    callout: 'Chip the edge — just enough to spill it.' },
  { id: 'curler', name: 'Curler', key: '8', weight: 1.04, blurb: 'Big spin around the guard, riding a moon-glass lane home.',
    callout: 'The big curler. Trust the lane, trust the spin.' },
];

export const HELP_LINES = [
  ['Aim', 'Move the mouse (or ← →) to set the line. The dotted preview is honest for the first part of the journey, then the ice keeps its secrets.'],
  ['Curl', 'Press A / D (or Q / E) to set spin, from hard left to hard right. Spin bends the stone late, as it slows. A polished moon-glass lane bends it far more.'],
  ['Power', 'Hold the mouse button (or SPACE) to charge weight, release to deliver. The meter marks draw weight, guard weight and takeout weight for the call you picked.'],
  ['Sweep', 'While your stone slides, hold the mouse / SPACE or scrub the mouse fast. Sweeping cuts friction so the stone runs farther and straighter — and polishes a glowing moon-glass lane into the ice.'],
  ['Moon-glass lanes', 'A polished lane remembers: the next stone crossing it curls harder and runs freer. Build a lane early, then ride it home with a Curler. Lanes fade a little each end.'],
  ['Frost scars', 'Collisions gouge pale scars into the sheet. A spinning stone crossing a scar loses its bite and runs straight. Scars are where good curl goes to die.'],
  ['Shot calls', 'Keys 1–8 (or click the call bar) pick Draw, Guard, Takeout, Freeze, Raise, Peel, Chip or Curler. The call sets the hint marker and suggested weight; your hand still throws it.'],
  ['Free-guard zone', 'For the first four stones of an end, a guard sitting between the hog line and the house cannot be removed. Try it and your stone is taken away and theirs restored.'],
  ['Hog line', 'A stone that stops short of the far hog line without touching another stone is removed. Commit to the weight.'],
  ['Scoring', 'Only one team scores per end: whoever owns the stone closest to the button counts every stone nearer than the opponent\'s best. A blank end keeps the hammer where it is.'],
  ['Hammer', 'The team with last stone holds the hammer — marked ⚒. Score and the hammer passes; blank and it stays. Tied after the last end? An extra end decides it.'],
  ['Measure', 'When two stones finish a whisker apart, the brass measure comes out. No arguing with brass.'],
  ['Career', 'Beat a rival to climb the ladder through eight divisions toward the Aurora Skip. Progress, settings and stats live in three save slots on this device.'],
  ['Keys', 'P / Esc pause · H help · M music · N sound · C clear practice stones · R restart end (practice).'],
];

export const CROWD_LINES = [
  'A hush rolls down the lantern line…',
  'Somewhere a thermos lid clicks. Nobody breathes.',
  'The aurora leans in to watch.',
  'Old skips nod, slowly, the way ice nods.',
  'A child on the shore points at the glowing lane.',
  'The pines hold their snow. Even the wind waits.',
];

export const END_LINES = {
  blank: 'A blank end. The hammer stays, the tension compounds.',
  steal: 'A steal! Points without the hammer — the cruellest currency in curling.',
  big: 'A crooked number on the board. The lanterns sway.',
  single: 'One point, honestly earned on cold glass.',
};

export const TEAM_NAMES = { you: 'You · Ember', ai: 'Rival · Frost' };
export const TEAM_COLOURS = {
  you: { handle: '#ff7847', handleDark: '#c64a24', glow: 'rgba(255,140,80,', label: 'EMBER' },
  ai: { handle: '#3fa9ff', handleDark: '#1d6fc4', glow: 'rgba(90,180,255,', label: 'FROST' },
};
