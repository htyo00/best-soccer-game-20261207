// Every sound is synthesised with WebAudio — no audio files, nothing to download. The
// context is created on the first user gesture (a key or a click), so browsers allow it.
// kick: a low thump; pass: a short tick; whistle: two-tone referee blasts; cheer: filtered
// crowd noise that swells, with a few stray whistles inside it.
export function createAudio() {
  let context = null;
  let master = null;
  let noiseBuffer = null;

  function ensure() {
    if (context !== null) return true;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = 0.32;
      master.connect(context.destination);
      const length = Math.floor(context.sampleRate * 1.5);
      noiseBuffer = context.createBuffer(1, length, context.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    } catch {
      context = null;
      return false;
    }
    return true;
  }

  /** Call from any gesture handler so the context is allowed to start. */
  function unlock() {
    if (ensure() && context.state === 'suspended') context.resume().catch(() => {});
  }

  function thump(frequency, seconds, gainValue) {
    if (!ensure()) return;
    const now = context.currentTime;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(frequency, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, frequency * 0.4), now + seconds);
    gain.gain.setValueAtTime(gainValue, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + seconds);
    osc.connect(gain).connect(master);
    osc.start(now);
    osc.stop(now + seconds + 0.02);
  }

  function noiseBurst(seconds, filterFrequency, gainValue, type = 'bandpass') {
    if (!ensure()) return;
    const now = context.currentTime;
    const source = context.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = filterFrequency;
    filter.Q.value = 0.8;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainValue, now + Math.min(0.25, seconds * 0.3));
    gain.gain.exponentialRampToValueAtTime(0.001, now + seconds);
    source.connect(filter).connect(gain).connect(master);
    source.start(now);
    source.stop(now + seconds + 0.05);
  }

  function whistleBlast(seconds, when = 0) {
    if (!ensure()) return;
    const now = context.currentTime + when;
    const osc = context.createOscillator();
    const gain = context.createGain();
    const lfo = context.createOscillator();
    const lfoGain = context.createGain();
    osc.type = 'square';
    osc.frequency.value = 2150;
    lfo.type = 'sine';
    lfo.frequency.value = 28;
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain).connect(osc.frequency);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.03);
    gain.gain.setValueAtTime(0.16, now + seconds - 0.05);
    gain.gain.linearRampToValueAtTime(0.0001, now + seconds);
    osc.connect(gain).connect(master);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + seconds + 0.02);
    lfo.stop(now + seconds + 0.02);
  }

  return {
    unlock,
    /** A boot kick: `power` 0..1. */
    kick(power = 0.6) {
      thump(130, 0.1, 0.25 + 0.55 * power);
      noiseBurst(0.05, 900, 0.12, 'highpass');
    },
    /** A short pass tick. */
    pass() {
      thump(190, 0.06, 0.3);
    },
    /** The ball bouncing on the grass. */
    bounce() {
      thump(95, 0.05, 0.16);
    },
    /** Kick-off: one short blast. Half/full time: two long blasts. */
    whistle(long = false) {
      if (long) {
        whistleBlast(0.5, 0);
        whistleBlast(0.5, 0.6);
        whistleBlast(0.9, 1.2);
      } else {
        whistleBlast(0.35, 0);
      }
    },
    /** The crowd roaring after a goal: noise swells, a few whistles ride on top. */
    cheer() {
      noiseBurst(2.2, 750, 0.5);
      noiseBurst(1.4, 1600, 0.18);
      whistleBlast(0.25, 0.15);
      whistleBlast(0.3, 0.9);
    },
  };
}
