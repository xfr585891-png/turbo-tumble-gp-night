// track.js — geometry of the Sunset Palm circuit.
// A closed Catmull-Rom spline through hand-placed control points gives the
// racing line; everything else (kerbs, grid slots, item boxes, boost pads,
// palm trees) is derived from samples along that spline, so the picture and
// the physics always agree about where the road is.

export const WORLD = { width: 2600, height: 1800 };
export const ROAD_HALF = 92;          // half the asphalt width, in world units
export const SAMPLE_COUNT = 480;      // centerline samples around the loop

// Control points, clockwise from the start straight (bottom). The west side
// pinches into a tight hairpin, the north-east has a fast S, and the south
// straight is where the grid and the finish line live.
const CONTROL = [
  [760, 1420], [1250, 1460], [1720, 1400], [2050, 1220], [2140, 920],
  [1980, 640], [2080, 400], [1780, 250], [1400, 330], [1080, 240],
  [760, 330], [560, 560], [700, 820], [520, 1080], [560, 1330],
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t +
      (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
      (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    y: 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t +
      (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
      (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  };
}

// Build the sampled centerline once. Each sample carries its tangent angle
// and a curvature estimate the AI uses to brake for corners.
export function buildCenterline() {
  const points = [];
  const n = CONTROL.length;
  const perSegment = Math.floor(SAMPLE_COUNT / n);
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    for (let j = 0; j < perSegment; j++) {
      points.push(catmullRom(p0, p1, p2, p3, j / perSegment));
    }
  }
  while (points.length < SAMPLE_COUNT) points.push({ ...points[points.length - 1] });
  for (let i = 0; i < points.length; i++) {
    const prev = points[(i - 1 + points.length) % points.length];
    const next = points[(i + 1) % points.length];
    points[i].angle = Math.atan2(next.y - prev.y, next.x - prev.x);
    const ahead = points[(i + 14) % points.length];
    let bend = Math.atan2(ahead.y - points[i].y, ahead.x - points[i].x) - points[i].angle;
    while (bend > Math.PI) bend -= Math.PI * 2;
    while (bend < -Math.PI) bend += Math.PI * 2;
    points[i].bend = Math.abs(bend);
  }
  return points;
}

export const CENTERLINE = buildCenterline();

// The finish line sits on the south straight; sample 8 is just past it so
// grid slots (behind the line) wrap to the end of the sample list.
export const START_INDEX = 8;

export function sampleAt(index) {
  const n = CENTERLINE.length;
  return CENTERLINE[((Math.round(index) % n) + n) % n];
}

// A point offset sideways from the centerline: positive offset is to the
// right of the direction of travel.
export function offsetPoint(index, offset) {
  const p = sampleAt(index);
  return {
    x: p.x + Math.cos(p.angle + Math.PI / 2) * offset,
    y: p.y + Math.sin(p.angle + Math.PI / 2) * offset,
    angle: p.angle,
  };
}

// Nearest centerline sample to (x, y), searching a window around a hint so
// a kart on a parallel straight never snaps to the wrong leg of the track.
export function nearestIndex(x, y, hint) {
  const n = CENTERLINE.length;
  let best = hint;
  let bestDist = Infinity;
  for (let d = -70; d <= 70; d++) {
    const i = (((hint + d) % n) + n) % n;
    const p = CENTERLINE[i];
    const dist = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
    if (dist < bestDist) { bestDist = dist; best = i; }
  }
  return { index: best, distance: Math.sqrt(bestDist) };
}

// Full search, used only when a kart is reset onto the track.
export function nearestIndexAnywhere(x, y) {
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < CENTERLINE.length; i++) {
    const p = CENTERLINE[i];
    const dist = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
    if (dist < bestDist) { bestDist = dist; best = i; }
  }
  return best;
}

// A sandy shortcut chord across the infield on the east side: driving it
// cuts the S-bend but the loose sand caps your speed, so it is a gamble.
export const SHORTCUT = { x1: 1980, y1: 660, x2: 2050, y2: 1180, half: 46 };

export function distanceToSegment(x, y, s) {
  const dx = s.x2 - s.x1;
  const dy = s.y2 - s.y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((x - s.x1) * dx + (y - s.y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const px = s.x1 + dx * t;
  const py = s.y1 + dy * t;
  return Math.hypot(x - px, y - py);
}

// Surface under a point: 'road', 'sand' (shortcut / beach) or 'grass'.
export function surfaceAt(x, y, hintIndex) {
  const near = nearestIndex(x, y, hintIndex);
  if (near.distance <= ROAD_HALF) return { kind: 'road', index: near.index, distance: near.distance };
  if (distanceToSegment(x, y, SHORTCUT) <= SHORTCUT.half) {
    return { kind: 'sand', index: near.index, distance: near.distance };
  }
  return { kind: 'grass', index: near.index, distance: near.distance };
}

// Deterministic pseudo-random generator so decoration and screenshot mode
// look identical on every load for a given seed.
export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function next() {
    state ^= state << 13; state >>>= 0;
    state ^= state >> 17;
    state ^= state << 5; state >>>= 0;
    return state / 4294967296;
  };
}

// Palm trees, rocks and flower patches scattered on the island, kept clear
// of the asphalt and the shortcut.
export function buildDecorations(seed) {
  const rng = makeRng(seed * 7919 + 13);
  const palms = [];
  const rocks = [];
  const flowers = [];
  let guard = 0;
  while (palms.length < 90 && guard++ < 4000) {
    const x = 180 + rng() * (WORLD.width - 360);
    const y = 140 + rng() * (WORLD.height - 280);
    const idx = nearestIndexAnywhere(x, y);
    const p = CENTERLINE[idx];
    if (Math.hypot(p.x - x, p.y - y) < ROAD_HALF + 55) continue;
    if (distanceToSegment(x, y, SHORTCUT) < SHORTCUT.half + 40) continue;
    palms.push({ x, y, size: 0.8 + rng() * 0.7, lean: (rng() - 0.5) * 0.5, hue: rng() });
  }
  guard = 0;
  while (rocks.length < 46 && guard++ < 2000) {
    const x = 160 + rng() * (WORLD.width - 320);
    const y = 120 + rng() * (WORLD.height - 240);
    const idx = nearestIndexAnywhere(x, y);
    const p = CENTERLINE[idx];
    if (Math.hypot(p.x - x, p.y - y) < ROAD_HALF + 34) continue;
    rocks.push({ x, y, r: 8 + rng() * 18, shade: rng() });
  }
  guard = 0;
  while (flowers.length < 130 && guard++ < 3000) {
    const x = 200 + rng() * (WORLD.width - 400);
    const y = 160 + rng() * (WORLD.height - 320);
    const idx = nearestIndexAnywhere(x, y);
    const p = CENTERLINE[idx];
    if (Math.hypot(p.x - x, p.y - y) < ROAD_HALF + 18) continue;
    flowers.push({ x, y, r: 3 + rng() * 5, tone: rng() });
  }
  return { palms, rocks, flowers };
}

// Item boxes sit in rows of three across the road at four places per lap.
export function buildItemBoxes() {
  const rows = [70, 185, 300, 415];
  const boxes = [];
  for (const row of rows) {
    for (const offset of [-52, 0, 52]) {
      const p = offsetPoint(row, offset);
      boxes.push({ x: p.x, y: p.y, index: row, cooldown: 0, spin: row + offset });
    }
  }
  return boxes;
}

// Boost pads: chevron strips on the fast exits.
export function buildBoostPads() {
  return [120, 248, 362].map((index) => {
    const p = sampleAt(index);
    return { x: p.x, y: p.y, angle: p.angle, index };
  });
}

// Starting grid: two columns of four, staggered, just behind the line.
export function gridSlot(position) {
  const row = Math.floor(position / 2);
  const column = position % 2;
  const index = START_INDEX - 10 - row * 11 - column * 4;
  const offset = column === 0 ? -44 : 44;
  return { ...offsetPoint(index, offset), index: ((index % SAMPLE_COUNT) + SAMPLE_COUNT) % SAMPLE_COUNT };
}
