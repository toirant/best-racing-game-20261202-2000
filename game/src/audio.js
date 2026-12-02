// All sound is synthesised with WebAudio — no audio files, no network.
// The engine is two detuned oscillators whose pitch follows speed, the skid
// is looped filtered noise, and the lap, boost, pickup and countdown cues
// are short oscillator blips. Everything is created lazily on the first user
// gesture, so the page stays silent until the player opts in.

export function createAudio() {
  let context = null;
  let engineOscA = null;
  let engineOscB = null;
  let engineGain = null;
  let skidSource = null;
  let skidGain = null;
  let muted = false;

  /** Build the AudioContext and the always-on engine/skid voices. */
  function ensure() {
    if (context) return true;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      context = new AudioContextClass();
    } catch {
      return false;
    }
    engineOscA = context.createOscillator();
    engineOscA.type = 'sawtooth';
    engineOscB = context.createOscillator();
    engineOscB.type = 'square';
    engineGain = context.createGain();
    engineGain.gain.value = 0;
    const engineFilter = context.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 900;
    engineOscA.connect(engineFilter);
    engineOscB.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(context.destination);
    engineOscA.start();
    engineOscB.start();

    // Skid: a loop of white noise through a band-pass filter.
    const length = context.sampleRate;
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    skidSource = context.createBufferSource();
    skidSource.buffer = buffer;
    skidSource.loop = true;
    const skidFilter = context.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 800;
    skidGain = context.createGain();
    skidGain.gain.value = 0;
    skidSource.connect(skidFilter);
    skidFilter.connect(skidGain);
    skidGain.connect(context.destination);
    skidSource.start();
    return true;
  }

  /** Resume the context after a user gesture (browsers start it suspended). */
  function unlock() {
    if (ensure() && context.state === 'suspended') context.resume();
  }

  /** A short tone: frequency in Hz, seconds long, at this volume. */
  function blip(frequency, duration, volume, type = 'sine', slideTo = null) {
    if (!ensure() || muted) return;
    const start = context.currentTime;
    const osc = context.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, start);
    if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
    const gain = context.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    osc.connect(gain);
    gain.connect(context.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  return {
    unlock,
    /** Engine pitch and volume follow the car's speed (0..1) and throttle. */
    engine(speedRatio, throttle, boosting) {
      if (!ensure() || muted) return;
      const base = 55 + speedRatio * 165 + (boosting ? 40 : 0);
      const now = context.currentTime;
      engineOscA.frequency.setTargetAtTime(base, now, 0.05);
      engineOscB.frequency.setTargetAtTime(base * 1.5 + 3, now, 0.05);
      engineGain.gain.setTargetAtTime(throttle ? 0.05 + speedRatio * 0.05 : 0.015, now, 0.08);
    },
    /** Skid noise while drifting or sliding off the road. */
    skid(amount) {
      if (!ensure() || muted) return;
      skidGain.gain.setTargetAtTime(Math.min(0.14, amount * 0.14), context.currentTime, 0.05);
    },
    beep() {
      blip(660, 0.12, 0.2, 'square');
    },
    go() {
      blip(880, 0.3, 0.25, 'square', 1320);
    },
    lap() {
      blip(523, 0.12, 0.2);
      setTimeout(() => blip(784, 0.18, 0.2), 110);
    },
    boost() {
      blip(300, 0.35, 0.18, 'sawtooth', 1200);
    },
    cell() {
      blip(1046, 0.1, 0.15, 'sine', 1568);
    },
    bump() {
      blip(140, 0.15, 0.25, 'triangle', 70);
    },
    finish() {
      [523, 659, 784, 1046].forEach((note, i) => setTimeout(() => blip(note, 0.22, 0.2), i * 130));
    },
    toggleMute() {
      muted = !muted;
      if (engineGain) engineGain.gain.value = 0;
      if (skidGain) skidGain.gain.value = 0;
      return muted;
    },
  };
}
