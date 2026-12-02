// The screenshot scenes behind ?shot=start|play|end. Each one plays the real
// rules forward from a fresh race for a fixed number of steps, steered by a
// simple autopilot (hold the middle of the road, lift for hard bends, chase
// the racing line through a curve), so the frame is what a real race looks
// like and the same seed always gives the same frame.

import { PLAYER, STEP } from './config.js';
import { EVENT_FINISH } from './world.js';
import { findSegment } from './track.js';
import { SCREEN_PLAY, SCREEN_RESULTS, SCREEN_TITLE } from './render.js';

const START_SECONDS = 0;
const PLAY_SECONDS = 42;
const END_LIMIT_SECONDS = 400;
const SAMPLE = STEP;

/** Steer toward the inside of the bend ahead, lifting for hard bends. */
function autopilot(world) {
  const player = world.state.player;
  const segment = findSegment(player.z + 2400);
  const speedRatio = player.speed / PLAYER.maxSpeed;
  const inside = Math.max(-0.6, Math.min(0.6, -segment.curve * 0.22));
  const steer = Math.max(-1, Math.min(1, (inside - player.x) * 1.8 - segment.curve * 0.15));
  const brake = Math.abs(segment.curve) > 3.5 && speedRatio > 0.6;
  return { steer, throttle: !brake, brake, drift: false };
}

/** Run the race forward for `seconds`, steering with the autopilot. */
function driveFor(world, seconds) {
  let now = 0;
  let events = 0;
  for (let t = 0; t < seconds; t += SAMPLE) {
    events = world.step(autopilot(world), now);
    now += SAMPLE;
    if (events & EVENT_FINISH) break;
  }
  return { now, events };
}

/**
 * Set `world` to the named scene (start, play or end; any other name is
 * start) and return the screen to draw over it and the best result to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'end') {
    driveFor(world, START_SECONDS);
    return { screen: SCREEN_TITLE, best: 0 };
  }
  const limit = name === 'end' ? END_LIMIT_SECONDS : PLAY_SECONDS;
  const { now } = driveFor(world, limit);
  if (name === 'end' && world.state.finished) {
    // Roll on past the line, so the results open on open road.
    driveFor(world, 3);
  }
  const finished = world.state.finished;
  const best = finished ? world.formatTime(world.state.totalTime) : 0;
  return {
    screen: finished ? SCREEN_RESULTS : SCREEN_PLAY,
    best,
    raceTime: now,
  };
}
