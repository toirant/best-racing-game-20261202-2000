// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between five screens: title,
// countdown, play, paused and results.
//
// ?shot=start|play|end (with &seed=N) stages that scene instead of running
// the loop, paints it twice and sets window.__shotReady for a screenshot.

import { BEST_KEY, LAPS, PLAYER, STEP } from './config.js';
import { createWorld, EVENT_BOOST, EVENT_BUMP, EVENT_CELL, EVENT_FINISH, EVENT_LAP } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_COUNTDOWN, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_RESULTS, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;
/** Each countdown number shows for this long, in seconds. */
const COUNT_STEP = 0.75;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld();
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return window.localStorage.getItem(BEST_KEY) || '';
  } catch {
    return '';
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, value);
  } catch {
    // Storage can be off (private windows): the best result then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world, scene.screen, scene.best || '', {
      now: scene.raceTime || 0,
      steer: 0,
      countdown: 0,
      message: '',
    });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let raceTime = 0;
  let finishRoll = 0;
  let countdown = 3;
  let countdownLeft = COUNT_STEP;
  let message = '';
  let messageUntil = 0;
  let accumulator = 0;
  let last = performance.now();
  let muted = false;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each lap.
  function announce(text) {
    status.textContent = text;
  }

  function showMessage(text, seconds) {
    message = text;
    messageUntil = raceTime + seconds;
  }

  function startCountdown() {
    world.reset();
    raceTime = 0;
    countdown = 3;
    countdownLeft = COUNT_STEP;
    message = '';
    screen = SCREEN_COUNTDOWN;
    audio.unlock();
    audio.beep();
    announce('Get ready. 3, 2, 1, go.');
  }

  function startRace() {
    screen = SCREEN_PLAY;
    announce('Go! Lap 1 of 3.');
  }

  function endRace() {
    screen = SCREEN_RESULTS;
    const total = world.formatTime(world.state.totalTime);
    const line = `${world.state.position}${ordinal(world.state.position)} · ${total}`;
    if (!best || world.state.totalTime < parseBest(best)) {
      best = line;
      saveBest(best);
    }
    announce(`Race complete. Finished ${world.state.position} of 8 in ${total}.`);
  }

  /** A stored best line back to seconds, for comparing totals. */
  function parseBest(line) {
    const match = /(\d+):(\d+\.\d+)/.exec(line);
    if (!match) return Infinity;
    return Number(match[1]) * 60 + Number(match[2]);
  }

  function ordinal(n) {
    if (n === 1) return 'st';
    if (n === 2) return 'nd';
    if (n === 3) return 'rd';
    return 'th';
  }

  function handleEvents(events) {
    if (events & EVENT_LAP) {
      audio.lap();
      const lap = world.state.player.lap;
      if (lap === LAPS - 1) showMessage('FINAL LAP!', 2.5);
      else showMessage(`LAP ${lap + 1}`, 2);
      announce(`Lap ${lap + 1} of ${LAPS}. Position ${world.state.position} of 8.`);
    }
    if (events & EVENT_CELL) audio.cell();
    if (events & EVENT_BOOST) {
      audio.boost();
      showMessage('BOOST!', 1.2);
    }
    if (events & EVENT_BUMP) audio.bump();
    if (events & EVENT_FINISH) {
      // The car crosses the line and keeps rolling; the results open once it
      // has cleared the line.
      audio.finish();
      showMessage('FINISH!', 2.5);
      finishRoll = 2.5;
    }
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_RESTART && screen !== SCREEN_TITLE) {
      startCountdown();
      return;
    }
    if (actions & ACTION_CONFIRM) {
      audio.unlock();
      if (screen === SCREEN_TITLE || screen === SCREEN_RESULTS) startCountdown();
      else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
      return;
    }
    if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      } else if (screen === SCREEN_COUNTDOWN) {
        screen = SCREEN_TITLE;
        announce('Ember Coast Grand Prix. Press Enter or click to race.');
      }
    }
  }

  function step() {
    if (screen === SCREEN_COUNTDOWN) {
      // 3, 2, 1, then GO for one beat before the race starts.
      countdownLeft -= STEP;
      if (countdownLeft <= 0) {
        countdownLeft += COUNT_STEP;
        if (countdown === 0) startRace();
        else {
          countdown -= 1;
          if (countdown === 0) audio.go();
          else audio.beep();
        }
      }
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    // The race clock stops at the line, even while the car rolls on.
    if (!world.state.finished) raceTime += STEP;
    const drive = {
      steer: input.steer(),
      throttle: input.throttle(),
      brake: input.brake(),
      drift: input.drifting(),
    };
    const events = world.step(drive, raceTime);
    handleEvents(events);
    if (world.state.finished && finishRoll > 0) {
      finishRoll -= STEP;
      if (finishRoll <= 0) endRace();
    }
    const player = world.state.player;
    audio.engine(player.speed / PLAYER.maxSpeed, drive.throttle, player.boostTime > 0);
    audio.skid(player.drifting || (player.offRoad && player.speed > 800) ? 1 : 0);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    while (accumulator >= STEP && (screen === SCREEN_COUNTDOWN || screen === SCREEN_PLAY)) {
      step();
      accumulator -= STEP;
    }
    if (screen !== SCREEN_COUNTDOWN && screen !== SCREEN_PLAY) accumulator = 0;
    renderer.draw(world, screen, best, {
      now: now / 1000,
      steer: input.steer(),
      countdown,
      message: raceTime < messageUntil ? message : '',
    });
  }

  // Leaving the tab pauses a running race rather than letting rivals pull away unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Ember Coast Grand Prix. Press Enter or click to race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
