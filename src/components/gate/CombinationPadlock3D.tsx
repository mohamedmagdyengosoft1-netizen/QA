import React, { useEffect, useRef, useState } from 'react';

export type GateStatus = 'idle' | 'typing' | 'verifying' | 'success' | 'error';

/**
 * 3D combination padlock lock screen.
 * Everything moves on springs: the body tilts with inertia, each digit rolls a drum
 * that overshoots and settles on its detent, and the shackle bounces.
 *
 * Wrong passcode ("jam"): the shackle is yanked twice but slams into the bolt,
 * sparks fly from the sockets, the body jolts, the red status LED blinks,
 * the drums flip to ✕ and then ratchet back to empty.
 */

interface CombinationPadlock3DProps {
  passwordLength: number;
  status: GateStatus;
  onTiltChange?: (tiltX: number, tiltY: number) => void;
}

const WHEEL_COUNT = 6;
const GLYPHS = ['–', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '●', '✓', '✕'];
const IDX_EMPTY = 0;
const IDX_DOT = 11;
const IDX_CHECK = 12;
const IDX_CROSS = 13;
const CELL = 58; // px height of one drum cell
const SHACKLE_JAM_Y = -11; // the bolt stops the shackle here when the code is wrong

type WheelState = 'empty' | 'filled' | 'success' | 'error';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  size: number;
  color: string;
  kind: 'spark' | 'confetti';
  rot: number;
  vRot: number;
}

const CONFETTI_COLORS = ['#10B981', '#34D399', '#F59E0B', '#F97316', '#EF4444', '#3B82F6', '#8B5CF6', '#EC4899'];

export const CombinationPadlock3D: React.FC<CombinationPadlock3DProps> = ({
  passwordLength,
  status,
  onTiltChange,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const padlockRef = useRef<HTMLDivElement | null>(null);
  const shackleRef = useRef<HTMLDivElement | null>(null);
  const shadowRef = useRef<HTMLDivElement | null>(null);
  const sheenRef = useRef<HTMLDivElement | null>(null);
  const ledRef = useRef<HTMLSpanElement | null>(null);
  const socketRefs = useRef<Array<HTMLDivElement | null>>([]);
  const stripRefs = useRef<Array<HTMLDivElement | null>>([]);
  const fxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const onTiltRef = useRef(onTiltChange);
  onTiltRef.current = onTiltChange;

  const [wheelStates, setWheelStates] = useState<WheelState[]>(Array(WHEEL_COUNT).fill('empty'));

  const phys = useRef({
    // body tilt (deg) on springs toward the pointer
    rx: 0,
    ry: 0,
    vrx: 0,
    vry: 0,
    tx: 0,
    ty: 0,
    // body jolt (z-rotation deg + x offset px) and vertical bounce
    rz: 0,
    vrz: 0,
    ox: 0,
    vox: 0,
    oy: 0,
    voy: 0,
    // shackle
    sy: 0,
    vsy: 0,
    sa: 0,
    vsa: 0,
    sTargetY: 0,
    sTargetA: 0,
    jammed: false,
    // drums
    pos: new Array(WHEEL_COUNT).fill(IDX_EMPTY) as number[],
    vel: new Array(WHEEL_COUNT).fill(0) as number[],
    target: new Array(WHEEL_COUNT).fill(IDX_EMPTY) as number[],
    // status LED
    led: 'off' as 'off' | 'amber' | 'green' | 'red',
    ledUntil: 0,
    blinkUntil: 0,
    prevLen: 0,
  });
  const particles = useRef<Particle[]>([]);
  const timers = useRef<number[]>([]);

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };
  const clearTimers = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };

  const setWheel = (i: number, st: WheelState) =>
    setWheelStates((prev) => {
      if (prev[i] === st) return prev;
      const copy = [...prev];
      copy[i] = st;
      return copy;
    });

  const ensureFxSize = () => {
    const c = fxCanvasRef.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(window.innerWidth * dpr);
    const h = Math.round(window.innerHeight * dpr);
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
  };

  const sparksFromSockets = (count: number) => {
    ensureFxSize();
    for (const el of socketRefs.current) {
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const ox = r.left + r.width / 2;
      const oy = r.top + 2;
      for (let i = 0; i < count; i++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
        const sp = 3 + Math.random() * 7;
        particles.current.push({
          x: ox,
          y: oy,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          life: 1,
          size: 1.2 + Math.random() * 1.8,
          color: Math.random() < 0.3 ? '#FFFFFF' : Math.random() < 0.6 ? '#FDE047' : '#FB923C',
          kind: 'spark',
          rot: 0,
          vRot: 0,
        });
      }
    }
  };

  const confettiBurst = () => {
    const stage = stageRef.current;
    if (!stage) return;
    ensureFxSize();
    const r = stage.getBoundingClientRect();
    const ox = r.left + r.width / 2;
    const oy = r.top + r.height / 2;
    for (let i = 0; i < 90; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 4.5 + Math.random() * 11;
      particles.current.push({
        x: ox,
        y: oy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 5.5,
        life: 1,
        size: 5 + Math.random() * 6,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        kind: 'confetti',
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.3,
      });
    }
  };

  // ---------------------------------------------------------------- pointer
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const p = phys.current;
      const nx = (e.clientX / (window.innerWidth || 1) - 0.5) * 2;
      const ny = (e.clientY / (window.innerHeight || 1) - 0.5) * 2;
      p.ty = nx * 16;
      p.tx = -ny * 13;
    };
    const onLeave = () => {
      phys.current.tx = 0;
      phys.current.ty = 0;
    };
    const onOrient = (e: DeviceOrientationEvent) => {
      const p = phys.current;
      if (typeof e.gamma === 'number') p.ty = Math.max(-16, Math.min(16, e.gamma * 0.5));
      if (typeof e.beta === 'number') p.tx = Math.max(-13, Math.min(13, -(e.beta - 40) * 0.4));
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('mouseleave', onLeave);
    window.addEventListener('deviceorientation', onOrient, { passive: true });
    window.addEventListener('resize', ensureFxSize);
    return () => {
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('mouseleave', onLeave);
      window.removeEventListener('deviceorientation', onOrient);
      window.removeEventListener('resize', ensureFxSize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------------------------------------------------------------- animation loop
  useEffect(() => {
    let raf = 0;
    const fx = fxCanvasRef.current;
    const fctx = fx?.getContext('2d') ?? null;
    ensureFxSize();
    let fxDirty = false;

    const loop = () => {
      const p = phys.current;
      const now = performance.now();

      // body tilt with inertia
      p.vrx = (p.vrx + (p.tx - p.rx) * 0.055) * 0.84;
      p.vry = (p.vry + (p.ty - p.ry) * 0.055) * 0.84;
      p.rx += p.vrx;
      p.ry += p.vry;
      // jolts
      p.vrz = (p.vrz - p.rz * 0.16) * 0.8;
      p.rz += p.vrz;
      p.vox = (p.vox - p.ox * 0.18) * 0.78;
      p.ox += p.vox;
      p.voy = (p.voy - p.oy * 0.2) * 0.72;
      p.oy += p.voy;
      if (padlockRef.current) {
        padlockRef.current.style.transform = `translate3d(${p.ox.toFixed(2)}px, ${p.oy.toFixed(2)}px, 0) rotateX(${p.rx.toFixed(2)}deg) rotateY(${p.ry.toFixed(2)}deg) rotateZ(${p.rz.toFixed(2)}deg)`;
      }
      if (sheenRef.current) {
        const angle = 125 + p.ry * 2.2 - p.rx * 1.4;
        const pos = 50 + p.ry * 2.1;
        sheenRef.current.style.background = `linear-gradient(${angle.toFixed(1)}deg, rgba(255,255,255,0) ${Math.max(10, pos - 22)}%, rgba(255,255,255,0.42) ${pos}%, rgba(255,255,255,0) ${Math.min(90, pos + 22)}%)`;
      }
      if (shadowRef.current) {
        const sx = -p.ry * 1.3 + p.ox * 0.6;
        const sy = p.rx * 0.6;
        const sc = 1 - Math.abs(p.rx) * 0.005 + p.oy * 0.004;
        shadowRef.current.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) scale(${sc.toFixed(3)})`;
      }

      // shackle spring (with a hard stop against the bolt when jammed)
      p.vsy = (p.vsy + (p.sTargetY - p.sy) * 0.14) * 0.8;
      p.sy += p.vsy;
      if (p.jammed && p.sy < SHACKLE_JAM_Y) {
        p.sy = SHACKLE_JAM_Y;
        p.vsy = Math.abs(p.vsy) * 0.55; // bounce off the bolt
      }
      p.vsa = (p.vsa + (p.sTargetA - p.sa) * 0.12) * 0.8;
      p.sa += p.vsa;
      if (shackleRef.current) {
        shackleRef.current.style.transform = `translateY(${p.sy.toFixed(2)}px) rotate(${p.sa.toFixed(2)}deg)`;
      }

      // drums
      for (let i = 0; i < WHEEL_COUNT; i++) {
        p.vel[i] = (p.vel[i] + (p.target[i] - p.pos[i]) * 0.085) * 0.8;
        p.pos[i] += p.vel[i];
        const el = stripRefs.current[i];
        if (el) {
          const blur = Math.min(2.4, Math.abs(p.vel[i]) * 1.6);
          el.style.transform = `translate3d(0, ${(-p.pos[i] * CELL).toFixed(2)}px, 0)`;
          el.style.filter = blur > 0.15 ? `blur(${blur.toFixed(2)}px)` : 'none';
        }
      }

      // status LED
      if (ledRef.current) {
        let color = p.led;
        if (color === 'amber' && now > p.ledUntil) color = 'off';
        if (color === 'red' && now < p.blinkUntil && Math.floor(now / 110) % 2 === 0) color = 'off';
        ledRef.current.dataset.led = color;
      }

      onTiltRef.current?.(p.rx, p.ry);

      // sparks + confetti
      if (fx && fctx) {
        const list = particles.current;
        if (list.length || fxDirty) {
          const dpr = Math.min(2, window.devicePixelRatio || 1);
          fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          fctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
          fxDirty = list.length > 0;
          for (let i = list.length - 1; i >= 0; i--) {
            const q = list[i];
            if (q.kind === 'spark') {
              q.vy += 0.32;
              q.vx *= 0.97;
              q.life -= 0.035;
              const x0 = q.x;
              const y0 = q.y;
              q.x += q.vx;
              q.y += q.vy;
              if (q.life <= 0) {
                list.splice(i, 1);
                continue;
              }
              fctx.globalAlpha = Math.max(0, q.life);
              fctx.strokeStyle = q.color;
              fctx.lineWidth = q.size;
              fctx.lineCap = 'round';
              fctx.shadowColor = '#F97316';
              fctx.shadowBlur = 8;
              fctx.beginPath();
              fctx.moveTo(x0, y0);
              fctx.lineTo(q.x, q.y);
              fctx.stroke();
              fctx.shadowBlur = 0;
            } else {
              q.vy += 0.28;
              q.vx *= 0.985;
              q.x += q.vx;
              q.y += q.vy;
              q.rot += q.vRot;
              if (q.y > window.innerHeight * 0.72) q.life -= 0.032;
              if (q.life <= 0.02 || q.y > window.innerHeight + 40) {
                list.splice(i, 1);
                continue;
              }
              fctx.save();
              fctx.globalAlpha = Math.max(0, q.life);
              fctx.translate(q.x, q.y);
              fctx.rotate(q.rot);
              fctx.fillStyle = q.color;
              fctx.fillRect(-q.size / 2, -q.size / 3, q.size, q.size * 0.65);
              fctx.restore();
            }
          }
          fctx.globalAlpha = 1;
        }
      }

      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => clearTimers(), []);

  // ---------------------------------------------------------------- typing / deleting
  useEffect(() => {
    if (status === 'success' || status === 'error') return;
    const p = phys.current;
    const prev = p.prevLen;
    const next = Math.min(WHEEL_COUNT, passwordLength);
    p.prevLen = next;

    if (next > prev) {
      for (let i = prev; i < next; i++) {
        // roll the drum from empty through the digits onto the "●" detent
        p.pos[i] = IDX_EMPTY;
        p.vel[i] = 0.9 + Math.random() * 0.4;
        p.target[i] = IDX_DOT;
        setWheel(i, 'filled');
      }
      // a knock on the body + the shackle rattles
      p.vrx -= 2.4;
      p.vrz += (Math.random() - 0.5) * 1.6;
      p.voy += 2.2;
      p.vsy -= 3.2;
      p.vsa += (Math.random() - 0.5) * 3;
      p.led = 'amber';
      p.ledUntil = performance.now() + 160;
    } else if (next < prev) {
      for (let i = next; i < prev; i++) {
        p.target[i] = IDX_EMPTY;
        p.vel[i] -= 0.5;
        setWheel(i, 'empty');
      }
      p.vrz += (Math.random() - 0.5) * 0.8;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passwordLength, status]);

  // ---------------------------------------------------------------- success / error / reset
  useEffect(() => {
    const p = phys.current;
    if (status === 'success') {
      clearTimers();
      p.jammed = false;
      p.led = 'green';
      for (let i = 0; i < WHEEL_COUNT; i++) {
        later(() => {
          p.target[i] = IDX_CHECK;
          p.vel[i] += 0.5;
          setWheel(i, 'success');
        }, i * 70);
      }
      later(() => {
        // shackle springs open
        p.sTargetY = -36;
        p.sTargetA = -24;
        p.vsy -= 14;
        p.voy += 4;
        confettiBurst();
      }, 360);
      return;
    }

    if (status === 'error') {
      clearTimers();
      p.led = 'red';
      p.blinkUntil = performance.now() + 1100;
      p.jammed = true;
      // first yank: shackle slams into the bolt
      p.vsy -= 16;
      p.vrz += 7;
      p.vox -= 9;
      p.voy -= 3;
      sparksFromSockets(16);
      for (let i = 0; i < WHEEL_COUNT; i++) {
        later(() => {
          p.target[i] = IDX_CROSS;
          p.vel[i] += 0.8;
          setWheel(i, 'error');
        }, i * 35);
      }
      // second, angrier yank
      later(() => {
        p.vsy -= 14;
        p.vrz -= 8;
        p.vox += 10;
        sparksFromSockets(12);
      }, 220);
      // drums ratchet back to empty
      later(() => {
        for (let i = WHEEL_COUNT - 1; i >= 0; i--) {
          later(() => {
            p.target[i] = IDX_EMPTY;
            p.vel[i] -= 1.1;
            setWheel(i, 'empty');
          }, (WHEEL_COUNT - 1 - i) * 55);
        }
      }, 650);
      later(() => {
        p.jammed = false;
      }, 1000);
      p.prevLen = 0;
      return;
    }

    if (status === 'idle' && passwordLength === 0) {
      p.sTargetY = 0;
      p.sTargetA = 0;
      p.jammed = false;
      if (p.led !== 'red' || performance.now() > p.blinkUntil) p.led = 'off';
      for (let i = 0; i < WHEEL_COUNT; i++) {
        if (p.target[i] !== IDX_EMPTY) {
          p.target[i] = IDX_EMPTY;
          setWheel(i, 'empty');
        }
      }
      p.prevLen = 0;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, passwordLength]);

  const haloGradient =
    status === 'success'
      ? 'radial-gradient(circle, rgba(16,185,129,0.45) 0%, rgba(16,185,129,0) 70%)'
      : status === 'error'
        ? 'radial-gradient(circle, rgba(239,68,68,0.5) 0%, rgba(239,68,68,0) 70%)'
        : 'radial-gradient(circle, rgba(249,115,22,0.34) 0%, rgba(239,68,68,0) 72%)';

  const bodyGradient =
    status === 'success'
      ? 'linear-gradient(155deg, #6EE7B7 0%, #10B981 42%, #047857 100%)'
      : status === 'error'
        ? 'linear-gradient(155deg, #FCA5A5 0%, #EF4444 42%, #991B1B 100%)'
        : 'linear-gradient(155deg, #FFB067 0%, #F97316 40%, #C2410C 78%, #9F1239 100%)';

  const bodyEdge =
    status === 'success' ? '#065F46' : status === 'error' ? '#7F1D1D' : '#9A3412';

  return (
    <div
      ref={stageRef}
      className="relative flex flex-col items-center justify-center pt-4 pb-4 select-none"
      style={{ perspective: '900px' }}
    >
      <canvas
        ref={fxCanvasRef}
        className="fixed inset-0 w-screen h-screen pointer-events-none z-50"
        aria-hidden="true"
      />

      <div
        className="absolute inset-x-0 top-0 h-52 pointer-events-none transition-all duration-300"
        style={{ background: haloGradient }}
        aria-hidden="true"
      />

      <div ref={padlockRef} className="relative flex flex-col items-center" style={{ transformStyle: 'preserve-3d' }}>
        {/* Shackle */}
        <div
          ref={shackleRef}
          className="relative z-0 -mb-3 w-[132px] h-[70px]"
          style={{ transformOrigin: '86% 95%', transform: 'translateZ(-14px)' }}
        >
          <svg viewBox="0 0 132 72" className="w-full h-full drop-shadow-[0_6px_10px_rgba(15,23,42,0.35)]">
            <defs>
              <linearGradient id="shackleMetal" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#64748B" />
                <stop offset="18%" stopColor="#E2E8F0" />
                <stop offset="32%" stopColor="#FFFFFF" />
                <stop offset="50%" stopColor="#94A3B8" />
                <stop offset="70%" stopColor="#F1F5F9" />
                <stop offset="100%" stopColor="#475569" />
              </linearGradient>
              <linearGradient id="shackleShade" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="rgba(255,255,255,0.0)" />
                <stop offset="100%" stopColor="rgba(15,23,42,0.35)" />
              </linearGradient>
            </defs>
            <path
              d="M 24 72 L 24 40 C 24 17 43 6 66 6 C 89 6 108 17 108 40 L 108 72"
              fill="none"
              stroke="url(#shackleMetal)"
              strokeWidth="17"
              strokeLinecap="round"
            />
            <path
              d="M 24 72 L 24 40 C 24 17 43 6 66 6 C 89 6 108 17 108 40 L 108 72"
              fill="none"
              stroke="url(#shackleShade)"
              strokeWidth="17"
              strokeLinecap="round"
            />
            <path
              d="M 20 70 L 20 40 C 20 19 40 10 66 10 C 92 10 104 19 104 36"
              fill="none"
              stroke="rgba(255,255,255,0.7)"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </svg>
        </div>

        {/* Body: a thick slab — front face + visible bottom edge for depth */}
        <div className="relative z-10" style={{ transformStyle: 'preserve-3d' }}>
          <div
            className="absolute inset-0 rounded-[30px]"
            style={{ background: bodyEdge, transform: 'translate3d(0, 14px, -18px)', filter: 'brightness(0.85)' }}
            aria-hidden="true"
          />
          <div
            className="relative w-[272px] sm:w-[290px] h-[118px] rounded-[30px] p-3.5 transition-[background] duration-300"
            style={{
              background: bodyGradient,
              boxShadow: `0 14px 0 ${bodyEdge}, 0 26px 40px rgba(15,23,42,0.35), inset 0 3px 4px rgba(255,255,255,0.6), inset 0 -6px 10px rgba(0,0,0,0.28)`,
            }}
          >
            {/* sockets where the shackle enters */}
            {[0, 1].map((k) => (
              <div
                key={k}
                ref={(el) => {
                  socketRefs.current[k] = el;
                }}
                className={`absolute -top-2 ${k === 0 ? 'left-[78px] sm:left-[87px]' : 'right-[78px] sm:right-[87px]'} w-8 h-4 rounded-t-lg bg-gradient-to-b from-slate-600 to-slate-950 shadow-[inset_0_2px_3px_rgba(0,0,0,0.8)]`}
                aria-hidden="true"
              />
            ))}

            {/* status LED */}
            <span ref={ledRef} data-led="off" className="padlock-led absolute top-2 left-1/2 -translate-x-1/2" aria-hidden="true" />

            {['top-3 left-3', 'top-3 right-3', 'bottom-3 left-3', 'bottom-3 right-3'].map((pos) => (
              <span
                key={pos}
                className={`absolute ${pos} w-2.5 h-2.5 rounded-full bg-gradient-to-br from-white via-slate-300 to-slate-600 shadow-[inset_0_1px_1px_rgba(255,255,255,0.9),0_1px_2px_rgba(0,0,0,0.45)]`}
                aria-hidden="true"
              />
            ))}

            <div ref={sheenRef} className="absolute inset-0 rounded-[30px] pointer-events-none mix-blend-overlay" aria-hidden="true" />

            {/* Tumbler tray with 6 rolling drums */}
            <div
              dir="ltr"
              className="relative w-full h-full rounded-[20px] bg-gradient-to-b from-[#05080F] via-[#0F172A] to-[#05080F] px-2.5 py-2 flex items-center justify-between gap-1.5 shadow-[inset_0_5px_12px_rgba(0,0,0,0.9),0_1px_0_rgba(255,255,255,0.35)]"
            >
              {Array.from({ length: WHEEL_COUNT }, (_, idx) => {
                const st = wheelStates[idx];
                const tone =
                  st === 'success'
                    ? 'text-emerald-300 [text-shadow:0_0_10px_rgba(52,211,153,0.9)]'
                    : st === 'error'
                      ? 'text-rose-400 [text-shadow:0_0_10px_rgba(251,113,133,0.95)]'
                      : st === 'filled'
                        ? 'text-amber-200 [text-shadow:0_0_8px_rgba(251,191,36,0.7)]'
                        : 'text-slate-400';
                return (
                  <div
                    key={idx}
                    className={`relative flex-1 overflow-hidden rounded-[10px] border ${
                      st === 'error'
                        ? 'border-rose-500/60'
                        : st === 'success'
                          ? 'border-emerald-400/60'
                          : st === 'filled'
                            ? 'border-amber-400/40'
                            : 'border-slate-600/60'
                    } bg-gradient-to-b from-[#1E293B] via-[#475569] to-[#0F172A]`}
                    style={{ height: CELL }}
                  >
                    <div ref={(el) => { stripRefs.current[idx] = el; }} className="absolute inset-x-0 top-0 will-change-transform">
                      {GLYPHS.map((g, gi) => (
                        <div
                          key={gi}
                          className={`flex items-center justify-center font-num font-extrabold text-xl ${
                            gi === IDX_DOT || gi === IDX_CHECK || gi === IDX_CROSS || gi === IDX_EMPTY
                              ? tone
                              : 'text-slate-100'
                          }`}
                          style={{ height: CELL }}
                        >
                          {g}
                        </div>
                      ))}
                    </div>
                    {/* cylinder curvature + glass */}
                    <div className="absolute inset-0 pointer-events-none bg-[linear-gradient(180deg,rgba(0,0,0,0.75)_0%,rgba(0,0,0,0.05)_32%,rgba(255,255,255,0.08)_50%,rgba(0,0,0,0.05)_68%,rgba(0,0,0,0.8)_100%)]" />
                    <div className="absolute inset-x-2 top-1.5 h-1 rounded-full bg-white/10 blur-[1px] pointer-events-none" />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div
        ref={shadowRef}
        className="mt-7 w-[230px] h-6 rounded-full blur-md transition-colors duration-300"
        style={{
          background:
            status === 'success'
              ? 'radial-gradient(ellipse, rgba(16,185,129,0.45) 0%, rgba(16,185,129,0) 72%)'
              : status === 'error'
                ? 'radial-gradient(ellipse, rgba(239,68,68,0.5) 0%, rgba(239,68,68,0) 72%)'
                : 'radial-gradient(ellipse, rgba(15,23,42,0.38) 0%, rgba(15,23,42,0) 72%)',
        }}
        aria-hidden="true"
      />
    </div>
  );
};
