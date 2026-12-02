// Keyboard and mouse input. Keys are read as a held set each frame; one-shot
// actions (confirm, pause, restart, mute) are queued and taken once, so a
// held key does not repeat them.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_MUTE = 8;

const KEYMAP = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Space: 'drift',
  ShiftLeft: 'drift',
  ShiftRight: 'drift',
};

export function createInput(canvas) {
  const held = new Set();
  let queued = 0;

  function onKeyDown(event) {
    const name = KEYMAP[event.code];
    if (name) {
      held.add(name);
      event.preventDefault();
      return;
    }
    if (event.code === 'Enter' || event.code === 'Space') {
      queued |= ACTION_CONFIRM;
      event.preventDefault();
    } else if (event.code === 'KeyP' || event.code === 'Escape') {
      queued |= ACTION_PAUSE;
    } else if (event.code === 'KeyR') {
      queued |= ACTION_RESTART;
    } else if (event.code === 'KeyM') {
      queued |= ACTION_MUTE;
    }
  }

  function onKeyUp(event) {
    const name = KEYMAP[event.code];
    if (name) held.delete(name);
  }

  // A click (or tap) anywhere is a confirm: start the race, restart after it.
  function onPointerDown() {
    queued |= ACTION_CONFIRM;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onPointerDown);

  return {
    /** Steering: -1 left, 0 straight, 1 right, from the keys held now. */
    steer() {
      return (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0);
    },
    throttle() {
      return held.has('up');
    },
    brake() {
      return held.has('down');
    },
    drifting() {
      return held.has('drift');
    },
    /** One-shot actions queued since the last take, then cleared. */
    takeActions() {
      const actions = queued;
      queued = 0;
      return actions;
    },
  };
}
