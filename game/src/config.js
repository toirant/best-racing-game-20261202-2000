// Ember Coast Grand Prix — tuning, palette and the circuit layout.
// The playfield is a 1280x720 logical area; the renderer scales it to the window,
// so no rule below depends on the screen size.

export const VIEW = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** One road segment is this long, in world units, along the track. */
export const SEGMENT_LENGTH = 200;

/** How many segments ahead the camera draws. */
export const DRAW_DISTANCE = 240;

/** Road half-width in world units; the car sits at |x| <= 1 in road units. */
export const ROAD_WIDTH = 2100;

export const LANES = 3;

/** Camera height above the road and field of view, as in a chase camera. */
export const CAMERA_HEIGHT = 1080;
export const FIELD_OF_VIEW = 100;
/** cameraDepth = 1 / tan(fov/2), in radians. */
export const CAMERA_DEPTH = 1 / Math.tan(((FIELD_OF_VIEW / 2) * Math.PI) / 180);

/** The player's chase-camera offset behind the car, in world units. */
export const PLAYER_Z = CAMERA_HEIGHT * CAMERA_DEPTH;

export const PLAYER = {
  /** Top speed, world units per second. */
  maxSpeed: SEGMENT_LENGTH / STEP,
  /** Seconds to reach top speed from a standstill. */
  accelTime: 4.5,
  /** Braking is this strong, as a fraction of top speed per second. */
  brake: 1.0,
  /** Coasting slowdown, as a fraction of top speed per second. */
  decel: 0.22,
  /** Off-road slowdown, as a fraction of top speed per second. */
  offRoadDecel: 0.75,
  /** Off-road speed cap, as a fraction of top speed. */
  offRoadLimit: 0.32,
  /** How far the car slides sideways per second at full steering lock. */
  steer: 3.4,
  /** Extra steering while the handbrake is held (a drift). */
  driftSteer: 1.5,
  /** How strongly a curve pushes the car outward, per unit of curve. */
  centrifugal: 0.26,
  /** Seconds a boost pad adds full extra speed. */
  boostTime: 1.6,
  /** Top-speed multiplier while boosting. */
  boostFactor: 1.35,
};

/** A race is this many laps of the circuit. */
export const LAPS = 3;

/** The car waits this far before the start line, so the gantry and the line
 * sit ahead of the camera on the title screen and the finish falls on the
 * line itself. */
export const START_OFFSET = 4000;

/** World-unit widths for the roadside sprites and the cars (the road's half-width is ROAD_WIDTH). */
export const SPRITE_WIDTH = { palm: 900, rock: 700, board: 2600 };
export const CAR_WIDTH = 850;
export const CELL_RADIUS = 260;
export const CELL_HEIGHT = 240;

/** Rivals on the grid with the player (7 rivals, 8 cars). */
export const RIVAL_COUNT = 7;

/** Points for a collected spark cell. */
export const CELL_POINTS = 100;

/** Where the best result is kept between visits (this browser only). */
export const BEST_KEY = 'ember-coast-grand-prix.best';

export const PALETTE = {
  skyTop: '#1d2b53',
  skyMid: '#7e57c2',
  skyLow: '#ff9e5e',
  sun: '#ffd166',
  sea: '#1b6f8f',
  sand: '#e8c07a',
  grassLight: '#3f9e4d',
  grassDark: '#35873f',
  roadLight: '#565b66',
  roadDark: '#4e535e',
  kerbLight: '#f2ede4',
  kerbDark: '#e04536',
  lineLight: '#f5f1e6',
  lineDark: '#565b66',
  rumbleLight: '#f2ede4',
  rumbleDark: '#c93b2e',
  treeTrunk: '#6b4226',
  treeLight: '#2f8f4e',
  treeDark: '#237040',
  rock: '#8d99a6',
  rockDark: '#6e7a88',
  hudPanel: 'rgba(12, 16, 28, 0.72)',
  hudText: '#f5f1e6',
  hudAccent: '#ffd166',
  hudMuted: '#aab3c5',
  boost: '#37e0c8',
  cell: '#ffe066',
};

/**
 * The circuit, as a list of sections. Each section is [segments, curve, hill]:
 * segments is how long it runs, curve bends the road (positive bends right,
 * negative bends left; 2 is gentle, 6 is a hairpin), hill raises or lowers the
 * road (positive climbs). The sections join with smooth easing, so the road
 * never kinks. The start/finish line sits at the start of the first section.
 *
 * The lap reads like a coastal drive: a sunset straight, a hairpin up the
 * cliff, a climb along the sea, palm S-bends, a downhill harbour straight,
 * a chicane, and a long sweeper back to the line.
 */
export const SECTIONS = [
  [120, 0, 0], // Start/finish straight
  [160, 0, 8], // Sunset straight, gentle climb
  [70, 6, 0], // Ember hairpin (right)
  [50, 0, 0], // Cliff straight
  [130, -2, 22], // Coast climb (left sweeper, uphill)
  [60, -4, 0], // Palm S-bend, left
  [60, 4, 0], // Palm S-bend, right
  [60, -3, 0], // Palm S-bend, left
  [130, 0, -14], // Harbour straight, downhill
  [35, 5, 0], // Chicane, right
  [35, -5, 0], // Chicane, left
  [160, 2, -16], // Long sweeper home, descending back to sea level
  [90, 0, 0], // Final straight
];

/** Names shown on the track map for each section, in order. */
export const SECTION_NAMES = [
  'Start Straight',
  'Sunset Straight',
  'Ember Hairpin',
  'Cliff Straight',
  'Coast Climb',
  'Palm S-Bends',
  'Harbour Straight',
  'Harbour Chicane',
  'Sweeper Home',
  'Final Straight',
];

/** Segments (counted from the start line) that carry a boost pad. */
export const BOOST_SEGMENTS = [180, 520, 880, 1080];

/** Where spark cells float on the road: [segment, lane offset -1..1]. */
export const CELL_SPOTS = [
  [60, -0.55], [95, 0.55], [150, 0], [230, -0.6], [300, 0.6],
  [360, 0], [430, -0.55], [500, 0.55], [560, 0], [640, -0.6],
  [700, 0.6], [760, 0], [830, -0.55], [900, 0.55], [960, 0],
  [1020, -0.6], [1080, 0.6], [1120, 0],
];

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
