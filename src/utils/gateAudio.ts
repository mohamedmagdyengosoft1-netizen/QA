// Synthesized lock-screen sounds (Web Audio API, no audio files needed).
let gateAudioCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AC =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!gateAudioCtx) gateAudioCtx = new AC();
  if (gateAudioCtx.state === 'suspended') {
    gateAudioCtx.resume().catch(() => {});
  }
  return gateAudioCtx;
}

function getNoise(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
  const len = Math.floor(ctx.sampleRate * 1.5);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  noiseBuffer = buf;
  return buf;
}

export type GateSound =
  | 'tick'
  | 'backspace'
  | 'unlock'
  | 'error'
  | 'splash'
  | 'shatter'
  | 'clank';

export function playGateSound(kind: GateSound, enabled: boolean): void {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + 0.005;
  const master = ctx.createGain();
  master.gain.value = 0.9;
  master.connect(ctx.destination);

  const tone = (
    freq: number,
    endFreq: number,
    start: number,
    dur: number,
    type: OscillatorType,
    peak = 0.08,
  ) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), start + dur);
    }
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  };

  const noise = (
    start: number,
    dur: number,
    peak: number,
    type: BiquadFilterType,
    freq: number,
    q = 1,
  ) => {
    const src = ctx.createBufferSource();
    src.buffer = getNoise(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(start, Math.random() * 0.5);
    src.stop(start + dur + 0.02);
  };

  // A struck piece of metal: inharmonic partials decaying at different rates
  const metalHit = (start: number, pitch: number, peak: number) => {
    const partials = [1, 2.27, 3.59, 5.18, 6.77];
    partials.forEach((m, i) => {
      tone(pitch * m * (0.98 + Math.random() * 0.04), pitch * m, start, 0.45 - i * 0.06, 'sine', peak / (1 + i * 0.7));
    });
    noise(start, 0.07, peak * 3, 'bandpass', 2200, 0.9);
    tone(130, 60, start, 0.16, 'sine', peak * 2.2);
  };

  switch (kind) {
    case 'tick': {
      // mechanical detent + the drum rolling over two more notches
      noise(now, 0.014, 0.22, 'bandpass', 3200, 2);
      tone(1900, 1300, now, 0.03, 'triangle', 0.045);
      noise(now + 0.045, 0.01, 0.09, 'bandpass', 3800, 2);
      noise(now + 0.085, 0.01, 0.06, 'bandpass', 4200, 2);
      break;
    }
    case 'backspace':
      noise(now, 0.012, 0.12, 'bandpass', 2400, 2);
      tone(520, 300, now, 0.06, 'sine', 0.05);
      break;
    case 'splash': {
      // liquid pouring: a gurgle of rising "bloops"
      noise(now, 0.28, 0.05, 'lowpass', 900, 0.7);
      const n = 5;
      for (let i = 0; i < n; i++) {
        const t = now + i * 0.048 + Math.random() * 0.02;
        const f = 380 + Math.random() * 520;
        tone(f, f * 2.1, t, 0.055, 'sine', 0.045);
      }
      break;
    }
    case 'unlock':
      tone(523.25, 523.25, now, 0.14, 'triangle', 0.09);
      tone(659.25, 659.25, now + 0.08, 0.16, 'triangle', 0.09);
      tone(783.99, 783.99, now + 0.16, 0.2, 'triangle', 0.1);
      tone(1046.5, 1046.5, now + 0.25, 0.32, 'sine', 0.09);
      break;
    case 'error':
      tone(210, 140, now, 0.14, 'sawtooth', 0.065);
      tone(165, 110, now + 0.12, 0.22, 'sawtooth', 0.065);
      break;
    case 'shatter': {
      // 1) the glass cracks
      noise(now, 0.035, 0.35, 'highpass', 2600, 0.8);
      tone(3400, 1700, now, 0.05, 'triangle', 0.07);
      // 2) it bursts (timed with the visual shatter ~0.19s later)
      const b = now + 0.19;
      tone(150, 55, b, 0.22, 'sine', 0.32);
      noise(b, 0.5, 0.55, 'bandpass', 4200, 0.6);
      noise(b, 0.28, 0.3, 'highpass', 7000, 0.7);
      // 3) shards tinkling and landing
      for (let i = 0; i < 30; i++) {
        const t = b + 0.02 + Math.pow(Math.random(), 1.8) * 0.95;
        const f = 2400 + Math.random() * 5200;
        const p = 0.025 + Math.random() * 0.05;
        const d = 0.05 + Math.random() * 0.12;
        tone(f, f * 0.995, t, d, 'sine', p);
        tone(f * 2.76, f * 2.75, t, d * 0.6, 'sine', p * 0.45);
      }
      for (let i = 0; i < 10; i++) {
        noise(b + 0.5 + Math.random() * 0.6, 0.015, 0.08 + Math.random() * 0.08, 'highpass', 5000, 1);
      }
      break;
    }
    case 'clank': {
      // shackle slams into the bolt twice, then the drums ratchet back
      metalHit(now, 520, 0.09);
      metalHit(now + 0.22, 560, 0.085);
      const r0 = now + 0.65;
      for (let i = 0; i < 18; i++) {
        const t = r0 + i * 0.022 + Math.random() * 0.006;
        noise(t, 0.01, 0.12, 'bandpass', 3400 + Math.random() * 800, 2.5);
        tone(2100, 1500, t, 0.014, 'triangle', 0.02);
      }
      break;
    }
  }

  // free the per-call master node after the longest sound
  window.setTimeout(() => {
    try {
      master.disconnect();
    } catch {
      /* already disconnected */
    }
  }, 2500);
}
