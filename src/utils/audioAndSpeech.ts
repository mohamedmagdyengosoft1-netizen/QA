import type { SoundSettings, VoiceSettings } from '../types';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function playSoundEffect(
  type: 'success' | 'warning' | 'click',
  settings: SoundSettings,
): void {
  if (!settings.enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const vol = Math.max(0.05, Math.min(1, settings.volume)) * 0.22;
  const now = ctx.currentTime;

  const playTone = (freq: number, start: number, duration: number, wave: OscillatorType = 'sine') => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(vol, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  };

  if (type === 'success') {
    playTone(523.25, now, 0.16, 'triangle');
    playTone(659.25, now + 0.09, 0.18, 'triangle');
    playTone(783.99, now + 0.18, 0.28, 'triangle');
  } else if (type === 'warning') {
    playTone(392, now, 0.14, 'sine');
    playTone(349.23, now + 0.12, 0.18, 'sine');
  } else {
    playTone(620, now, 0.055, 'sine');
  }
}

export function speakArabic(text: string, settings: VoiceSettings): void {
  if (!settings.enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'ar-EG';
    utterance.rate = Math.max(0.6, Math.min(1.6, settings.rate || 1));
    window.speechSynthesis.speak(utterance);
  } catch {
    // Ignore speech synthesis errors on unsupported browsers
  }
}
