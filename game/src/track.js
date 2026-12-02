// The circuit: a closed loop of road segments built from the section list in
// config.js. Each segment knows its place on the track, its bend, its height,
// and what sits beside it (palms, rocks, billboards) or on it (boost pads,
// spark cells). Everything downstream — physics, rivals, rendering — reads
// the track only through the helpers here.

import {
  BOOST_SEGMENTS,
  CELL_SPOTS,
  ROAD_WIDTH,
  SECTIONS,
  SEGMENT_LENGTH,
} from './config.js';

/** Smoothstep easing: 0 at the start of a blend, 1 at the end, flat at both ends. */
export function easeInOut(a, b, t) {
  const u = t * t * (3 - 2 * t);
  return a + (b - a) * u;
}

/** Ease-in only: starts flat, ends at full rate. */
export function easeIn(a, b, t) {
  return a + (b - a) * t * t;
}

/** Ease-out only: starts at full rate, ends flat. */
export function easeOut(a, b, t) {
  return a + (b - a) * (1 - (1 - t) * (1 - t));
}

function buildSegments() {
  const segments = [];
  let lastY = 0;
  // Each section bends and climbs across its whole length: the bend eases in
  // over the first third, holds through the middle, and eases out over the
  // last third, while the height runs start to finish with a smoothstep, so
  // the road never kinks at a join.
  for (const [length, curve, hill] of SECTIONS) {
    const startY = lastY;
    const endY = startY + hill * SEGMENT_LENGTH;
    for (let n = 0; n < length; n += 1) {
      const t = n / length;
      const tNext = (n + 1) / length;
      const index = segments.length;
      segments.push({
        index,
        curve: sectionCurve(curve, t),
        p1: {
          world: { x: 0, y: startY + (endY - startY) * easeInOut(0, 1, t), z: index * SEGMENT_LENGTH },
          camera: {},
          screen: {},
        },
        p2: {
          world: { x: 0, y: startY + (endY - startY) * easeInOut(0, 1, tNext), z: (index + 1) * SEGMENT_LENGTH },
          camera: {},
          screen: {},
        },
        sprites: [],
        cars: [],
        boost: false,
        cells: [],
        color: Math.floor(index / 3) % 2 === 0 ? 'light' : 'dark',
        fog: 0,
        clip: 0,
      });
    }
    lastY = endY;
  }
  return segments;
}

/** A section's bend at fraction `t` along it: ease in, hold, ease out. */
function sectionCurve(curve, t) {
  if (t < 1 / 3) return easeIn(0, curve, t * 3);
  if (t < 2 / 3) return curve;
  return easeOut(curve, 0, (t - 2 / 3) * 3);
}

const segments = buildSegments();
export const TRACK_LENGTH = segments.length * SEGMENT_LENGTH;
export const SEGMENT_COUNT = segments.length;

/** The segment `z` world units along the track sits in (wraps past the line). */
export function findSegment(z) {
  const wrapped = ((z % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
  return segments[Math.floor(wrapped / SEGMENT_LENGTH)];
}

/** The segment at an absolute index, wrapping around the loop. */
export function segmentAt(index) {
  const wrapped = ((index % segments.length) + segments.length) % segments.length;
  return segments[wrapped];
}

/** Total distance along the track of a car at world `z` on lap `lap` (0-based). */
export function raceDistance(z, lap) {
  const wrapped = ((z % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
  return lap * TRACK_LENGTH + wrapped;
}

/** Scatter palms, rocks and billboards beside the road, deterministically. */
function scatterScenery(random) {
  const palmEvery = 7;
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index];
    // Palms line the coast side on the climb and the S-bends, rocks the cliff.
    const r = random();
    if (index % palmEvery === 3 && r < 0.75) {
      segment.sprites.push({ kind: 'palm', offset: r < 0.5 ? -2.4 - random() * 2.5 : 2.4 + random() * 2.5, scale: 0.8 + random() * 0.7 });
    } else if (index % 11 === 5 && r < 0.5) {
      segment.sprites.push({ kind: 'rock', offset: r < 0.5 ? -2.2 - random() * 1.6 : 2.2 + random() * 1.6, scale: 0.6 + random() * 0.8 });
    }
    // Billboards cheer the driver on the two long straights, far enough
    // down the road that the title screen stays clear of them.
    if ((index === 200 || index === 800) && r < 0.9) {
      segment.sprites.push({ kind: 'board', offset: index === 200 ? 3.4 : -3.4, scale: 1 });
    }
  }
  // The start gantry spans the finish line, a few segments past it so the
  // camera (waiting before the line) sees it down the straight.
  segments[6].sprites.push({ kind: 'gantry', offset: 0, scale: 1 });
}

/** Mark boost pads and spark cells on the road. */
function placePickups() {
  for (const at of BOOST_SEGMENTS) {
    if (at < segments.length) segments[at].boost = true;
  }
  for (const [at, offset] of CELL_SPOTS) {
    if (at < segments.length) segments[at].cells.push({ offset, taken: false, lap: -1 });
  }
}

/** A tiny seeded random source, so the scenery is the same every run. */
export function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

scatterScenery(createRandom(20261202));
placePickups();

export { segments };
export { ROAD_WIDTH };
