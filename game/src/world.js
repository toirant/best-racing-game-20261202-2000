// The race itself: the player's car, seven rivals, laps, boost pads, spark
// cells and collisions. All movement runs in fixed 1/60 s steps. Positions
// along the track are kept as plain distances, so a lap is just another
// TRACK_LENGTH of road and the finish is a distance, not a special case.

import {
  CELL_POINTS,
  LAPS,
  PLAYER,
  RIVAL_COUNT,
  SEGMENT_LENGTH,
  START_OFFSET,
  STEP,
} from './config.js';
import { findSegment, segments, TRACK_LENGTH } from './track.js';

export const EVENT_NONE = 0;
export const EVENT_LAP = 1;
export const EVENT_FINISH = 2;
export const EVENT_CELL = 4;
export const EVENT_BOOST = 8;
export const EVENT_BUMP = 16;

const RIVAL_COLORS = ['#e04536', '#37b6e0', '#f2c94c', '#9b59d0', '#e07ab8', '#7ac74f', '#e08a37'];
const RIVAL_NAMES = ['Vex', 'Marisol', 'Kofi', 'Juno', 'Petra', 'Dario', 'Sable'];

/** Where each rival starts on the grid: staggered ahead of the player. */
function gridOffset(index) {
  return 400 + index * 520;
}

export function createWorld() {
  const state = {
    player: { x: 0, z: 0, speed: 0, lap: 0, boostTime: 0, offRoad: false, drifting: false },
    rivals: [],
    distance: 0,
    lapStart: 0,
    lapTimes: [],
    totalTime: 0,
    score: 0,
    cells: 0,
    position: RIVAL_COUNT + 1,
    finished: false,
    bumpCooldown: 0,
    time: 0,
  };

  function resetRivals() {
    state.rivals = [];
    for (let i = 0; i < RIVAL_COUNT; i += 1) {
      state.rivals.push({
        name: RIVAL_NAMES[i],
        color: RIVAL_COLORS[i],
        // Rivals top out between 84% and 97% of the player's top speed, so the
        // player can catch them but never walks away.
        speedFactor: 0.84 + (i % 4) * 0.04 + (i >= 4 ? 0.02 : 0),
        z: gridOffset(i),
        offset: -0.6 + (i % 3) * 0.6,
        lane: -0.6 + (i % 3) * 0.6,
        wobble: i * 1.7,
        speed: 0,
      });
    }
  }

  function reset() {
    // The car waits just before the start line, so the gantry and the line
    // sit ahead of the camera on the title screen. The position stays wrapped
    // to the track (the renderer compares it with segment heights directly),
    // while the race distance is measured from the line: it starts negative
    // by the offset, so the finish falls on the line itself.
    state.player.x = 0;
    state.player.z = TRACK_LENGTH - START_OFFSET;
    state.distance = -START_OFFSET;
    state.player.speed = 0;
    state.player.lap = 0;
    state.player.boostTime = 0;
    state.player.offRoad = false;
    state.player.drifting = false;
    state.lapStart = 0;
    state.lapTimes = [];
    state.totalTime = 0;
    state.score = 0;
    state.cells = 0;
    state.position = RIVAL_COUNT + 1;
    state.finished = false;
    state.bumpCooldown = 0;
    state.time = 0;
    resetRivals();
    for (const segment of segments) {
      for (const cell of segment.cells) cell.lap = -1;
    }
  }

  /**
   * Advance the race one fixed step. `drive` holds the player's inputs for
   * this step ({ steer, throttle, brake, drift }); `now` is the race clock in
   * seconds. Returns an event bitmask for sounds and messages.
   */
  function step(drive, now) {
    const player = state.player;
    const dt = STEP;
    state.time = now;
    let events = EVENT_NONE;
    if (state.finished) {
      // Victory roll: the car keeps moving past the line and slows gently,
      // so the results screen opens on open road, not on the line itself.
      player.speed = Math.max(0, player.speed - PLAYER.maxSpeed * 0.12 * dt);
      player.z += player.speed * dt;
      player.z = ((player.z % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
      state.distance += player.speed * dt;
      return EVENT_NONE;
    }

    const maxSpeed = PLAYER.maxSpeed * (player.boostTime > 0 ? PLAYER.boostFactor : 1);
    const speedRatio = player.speed / PLAYER.maxSpeed;
    const segment = findSegment(player.z);
    const offRoad = Math.abs(player.x) > 1;

    // Longitudinal: accelerate, brake, coast, and the off-road penalty.
    if (drive.throttle) player.speed += (PLAYER.maxSpeed / PLAYER.accelTime) * dt;
    else if (drive.brake) player.speed -= PLAYER.maxSpeed * PLAYER.brake * dt;
    else player.speed -= PLAYER.maxSpeed * PLAYER.decel * dt;
    if (offRoad) {
      // Off the road the car scrubs speed down to the off-road limit, but it
      // can still crawl back: the penalty is a cap, not a wall.
      if (player.speed > PLAYER.maxSpeed * PLAYER.offRoadLimit) {
        player.speed -= PLAYER.maxSpeed * PLAYER.offRoadDecel * dt;
        if (player.speed < PLAYER.maxSpeed * PLAYER.offRoadLimit) {
          player.speed = PLAYER.maxSpeed * PLAYER.offRoadLimit;
        }
      }
    }
    player.speed = Math.max(0, Math.min(maxSpeed, player.speed));

    // Lateral: steering scales with speed, the handbrake sharpens it into a
    // drift, and a bend pushes the car toward the outside of the turn.
    const steerPower = PLAYER.steer * (drive.drift ? PLAYER.driftSteer : 1);
    player.x += drive.steer * steerPower * speedRatio * dt;
    player.x -= dt * 2 * speedRatio * speedRatio * segment.curve * PLAYER.centrifugal;
    player.x = Math.max(-2.4, Math.min(2.4, player.x));
    player.offRoad = offRoad;
    player.drifting = drive.drift && Math.abs(drive.steer) > 0 && speedRatio > 0.35;

    // Boost pads fire once per pass.
    if (segment.boost && player.boostTime <= 0 && player.speed > PLAYER.maxSpeed * 0.2) {
      player.boostTime = PLAYER.boostTime;
      events |= EVENT_BOOST;
    }
    if (player.boostTime > 0) player.boostTime -= dt;

    // Spark cells: floating rings on the road, one per lap each.
    for (const cell of segment.cells) {
      if (cell.lap !== state.player.lap && Math.abs(player.x - cell.offset) < 0.4) {
        cell.lap = state.player.lap;
        state.score += CELL_POINTS;
        state.cells += 1;
        events |= EVENT_CELL;
      }
    }

    // Move along the road and count laps off total distance. The position
    // wraps to the track; the absolute distance never does.
    const beforeLap = state.player.lap;
    player.z += player.speed * dt;
    player.z = ((player.z % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
    state.distance += player.speed * dt;
    state.player.lap = Math.max(0, Math.min(LAPS, Math.floor(state.distance / TRACK_LENGTH)));
    if (state.distance >= LAPS * TRACK_LENGTH) {
      state.finished = true;
      state.totalTime = now;
      if (state.lapTimes.length < LAPS) state.lapTimes.push(now - state.lapStart);
      events |= EVENT_FINISH;
      updatePosition();
      return events;
    }
    if (state.player.lap > beforeLap) {
      state.lapTimes.push(now - state.lapStart);
      state.lapStart = now;
      events |= EVENT_LAP;
    }

    updateRivals(dt, now);
    if (checkCollisions()) events |= EVENT_BUMP;
    updatePosition();
    if (state.bumpCooldown > 0) state.bumpCooldown -= dt;
    return events;
  }

  /** Rivals drive their own race: they ease between lanes, lift for bends, and wobble. */
  function updateRivals(dt, now) {
    for (const rival of state.rivals) {
      const segment = findSegment(rival.z);
      // A rival lifts a little for a bend, more for a hard one.
      const bend = Math.abs(segment.curve);
      const cornerFactor = bend > 3 ? 0.72 : bend > 1.5 ? 0.86 : 1;
      const target = PLAYER.maxSpeed * rival.speedFactor * cornerFactor;
      rival.speed += (target - rival.speed) * Math.min(1, dt * 1.5);
      rival.z += rival.speed * dt;
      // Drift between lanes slowly, with a personal wobble so no two rivals
      // sit on the same line for long.
      const wobble = Math.sin(now * 0.5 + rival.wobble) * 0.25;
      const want = rival.lane + wobble;
      rival.offset += (want - rival.offset) * Math.min(1, dt * 0.8);
      // A rival that falls a full lap behind the player gets a quiet tow back
      // into the pack, so the race never spreads into a lonely time trial.
      if (rival.z + TRACK_LENGTH < state.distance) {
        rival.z += TRACK_LENGTH * 0.25;
      }
    }
  }

  /** Bumping a rival costs speed and shoves the player sideways. */
  function checkCollisions() {
    if (state.bumpCooldown > 0) return false;
    const player = state.player;
    for (const rival of state.rivals) {
      // Both distances are absolute along the race, so the gap is exact even
      // across the start line.
      const along = rival.z - state.distance;
      if (Math.abs(along) < SEGMENT_LENGTH * 0.9 && Math.abs(rival.offset - player.x) < 0.45) {
        player.speed *= 0.55;
        player.x += player.x <= rival.offset ? -0.35 : 0.35;
        player.x = Math.max(-2.4, Math.min(2.4, player.x));
        state.bumpCooldown = 0.6;
        return true;
      }
    }
    return false;
  }

  function updatePosition() {
    let ahead = 0;
    for (const rival of state.rivals) {
      if (rival.z > state.distance) ahead += 1;
    }
    state.position = ahead + 1;
  }

  /** Speed in km/h for the readout: the top speed reads 320. */
  function speedKmh() {
    return Math.round((state.player.speed / PLAYER.maxSpeed) * 320);
  }

  /** The race clock formatted as m:ss.t. */
  function formatTime(seconds) {
    const total = Math.max(0, seconds);
    const minutes = Math.floor(total / 60);
    const rest = total - minutes * 60;
    return `${minutes}:${rest.toFixed(1).padStart(4, '0')}`;
  }

  reset();
  return {
    state,
    reset,
    step,
    speedKmh,
    formatTime,
  };
}
