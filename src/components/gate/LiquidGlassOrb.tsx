import React, { useEffect, useRef } from 'react';
import type { GateStatus } from './CombinationPadlock3D';

/**
 * Liquid Glass Orb lock screen.
 * - The orb fills in 6 equal steps: each typed digit pours liquid in, 6 digits = 100%.
 * - The liquid surface is a spring height-field (sloshes with pour impacts, bubbles and tilt).
 * - Wrong passcode: the glass cracks from an impact point, shatters into shards that
 *   fall with gravity while the liquid spills out, then the orb re-forms empty.
 */

export const PASSCODE_LENGTH = 6;

interface LiquidGlassOrbProps {
  passwordLength: number;
  status: GateStatus;
  darkMode: boolean;
  onErrorImpact?: () => void;
}

type RGB = [number, number, number];

interface Bubble {
  x: number;
  y: number;
  r: number;
  speed: number;
  phase: number;
}

interface Drop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
}

interface Ring {
  r: number;
  maxR: number;
  alpha: number;
  color: string;
  width: number;
}

interface CrackLine {
  pts: Array<[number, number]>; // jagged polyline from impact point outward (orb coords)
}

interface Shard {
  poly: Array<[number, number]>; // polygon in orb coords
  cx: number; // centroid (orb coords)
  cy: number;
  x: number; // current centroid position (screen coords)
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  alpha: number;
}

interface ScreenParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vRot: number;
  alpha: number;
  color: string;
  kind: 'confetti' | 'drop' | 'dust';
  floorY?: number;
  splat?: number;
}

// Canvas geometry (CSS pixels)
const W = 360;
const H = 360;
const CX = W / 2;
const CY = 168;
const R = 138;
const FLOOR_Y = CY + R + 22;
const COLS = 72;

const AMBER_TOP: RGB = [253, 214, 99];
const AMBER_BOT: RGB = [234, 88, 12];
const GREEN_TOP: RGB = [110, 231, 183];
const GREEN_BOT: RGB = [4, 120, 87];
const RED_TOP: RGB = [252, 129, 129];
const RED_BOT: RGB = [153, 27, 27];

const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const rgba = (c: RGB, a = 1) =>
  `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}, ${a})`;

export const LiquidGlassOrb: React.FC<LiquidGlassOrbProps> = ({
  passwordLength,
  status,
  darkMode,
  onErrorImpact,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const tiltWrapRef = useRef<HTMLDivElement | null>(null);
  const pipRefs = useRef<Array<HTMLSpanElement | null>>([]);

  const sim = useRef({
    status: 'idle' as GateStatus,
    darkMode,
    len: 0,
    goalFill: 0,
    targetFill: 0,
    fill: 0,
    fillVel: 0,
    shownPct: 0,
    phase: 0,
    // sloshing surface tilt (rad) as a damped spring driven by pointer motion
    tilt: 0,
    tiltVel: 0,
    // pointer (-1..1) and parallax spring
    px: 0,
    py: 0,
    lastPx: 0,
    rotX: 0,
    rotY: 0,
    rotVX: 0,
    rotVY: 0,
    pourUntil: 0,
    colorS: 0,
    colorE: 0,
    check: 0,
    glow: 0,
    // shatter
    crackStart: 0,
    impactX: 0,
    impactY: 0,
    cracks: [] as CrackLine[],
    broken: false,
    reform: 1,
    puddle: 0,
    flash: 0,
  });

  const heights = useRef(new Float32Array(COLS));
  const velocities = useRef(new Float32Array(COLS));
  const bubbles = useRef<Bubble[]>(
    Array.from({ length: 22 }, () => ({
      x: CX + (Math.random() - 0.5) * R * 1.4,
      y: CY + R - Math.random() * 40,
      r: 1.4 + Math.random() * 3.6,
      speed: 0.35 + Math.random() * 0.6,
      phase: Math.random() * Math.PI * 2,
    })),
  );
  const drops = useRef<Drop[]>([]);
  const rings = useRef<Ring[]>([]);
  const shards = useRef<Shard[]>([]);
  const screenParticles = useRef<ScreenParticle[]>([]);
  const snapshotRef = useRef<HTMLCanvasElement | null>(null);

  // ------------------------------------------------------------------ helpers
  const impulseAt = (x: number, strength: number, spread = 2) => {
    const idx = Math.round(((x - (CX - R)) / (2 * R)) * (COLS - 1));
    for (let k = -spread; k <= spread; k++) {
      const j = idx + k;
      if (j < 0 || j >= COLS) continue;
      velocities.current[j] += strength * (1 - Math.abs(k) / (spread + 1));
    }
  };

  const surfaceOffset = (x: number) => {
    const f = ((x - (CX - R)) / (2 * R)) * (COLS - 1);
    const i = Math.max(0, Math.min(COLS - 2, Math.floor(f)));
    const t = Math.max(0, Math.min(1, f - i));
    const h = heights.current[i] * (1 - t) + heights.current[i + 1] * t;
    return h + (x - CX) * Math.tan(sim.current.tilt);
  };

  const waterY = () => CY + R - sim.current.fill * 2 * R;

  // Front edge of the liquid surface (the surface is drawn as a disk seen from slightly above)
  const frontY = (x: number, wy: number) => {
    const dy = wy - CY;
    const hw = Math.sqrt(Math.max(0, R * R - dy * dy));
    const u = hw > 0 ? Math.min(1, Math.abs(x - CX) / hw) : 1;
    const e = hw * 0.2 * Math.sqrt(Math.max(0, 1 - u * u));
    return wy + e + surfaceOffset(x);
  };

  const overlayRect = () => canvasRef.current?.getBoundingClientRect();

  const ensureOverlaySize = () => {
    const ov = overlayRef.current;
    if (!ov) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(window.innerWidth * dpr);
    const h = Math.round(window.innerHeight * dpr);
    if (ov.width !== w || ov.height !== h) {
      ov.width = w;
      ov.height = h;
    }
  };

  // ------------------------------------------------------------------ props → simulation
  useEffect(() => {
    const s = sim.current;
    s.darkMode = darkMode;
  }, [darkMode]);

  useEffect(() => {
    const s = sim.current;
    const prevStatus = s.status;
    s.status = status;

    // update pips (3D beads under the orb)
    pipRefs.current.forEach((el, i) => {
      if (!el) return;
      el.dataset.on = i < passwordLength ? '1' : '0';
    });

    if (status === 'success' && prevStatus !== 'success') {
      s.goalFill = 1;
      s.targetFill = 1;
      for (let i = 0; i < 4; i++) {
        rings.current.push({ r: R - 10 - i * 14, maxR: R + 40, alpha: 0.85, color: '#10B981', width: 3 });
      }
      impulseAt(CX - 40, 5);
      impulseAt(CX + 50, -5);
      // confetti burst on the overlay
      const rect = overlayRect();
      if (rect) {
        ensureOverlaySize();
        const ox = rect.left + (CX / W) * rect.width;
        const oy = rect.top + (CY / H) * rect.height;
        const colors = ['#10B981', '#34D399', '#FBBF24', '#F59E0B', '#6EE7B7', '#3B82F6'];
        for (let i = 0; i < 90; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 4 + Math.random() * 11;
          screenParticles.current.push({
            x: ox,
            y: oy,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp - 5,
            size: 5 + Math.random() * 6,
            rot: Math.random() * Math.PI * 2,
            vRot: (Math.random() - 0.5) * 0.3,
            alpha: 1,
            color: colors[i % colors.length],
            kind: 'confetti',
          });
        }
      }
      return;
    }

    if (status === 'error' && prevStatus !== 'error') {
      onErrorImpact?.();
      startCrack();
      return;
    }

    if (status !== 'error' && prevStatus === 'error') {
      // re-form the orb empty
      s.broken = false;
      s.reform = 0;
      s.fill = 0;
      s.fillVel = 0;
      s.targetFill = 0;
      s.goalFill = 0;
      s.cracks = [];
      s.colorE = 0;
      s.shownPct = 0;
      heights.current.fill(0);
      velocities.current.fill(0);
      drops.current = [];
    }

    // typing / deleting
    const len = Math.min(PASSCODE_LENGTH, passwordLength);
    if (len !== s.len) {
      const added = len > s.len;
      s.len = len;
      s.goalFill = len / PASSCODE_LENGTH;
      if (added) {
        s.pourUntil = performance.now() + 300;
      } else {
        // draining: lower target directly and make the surface wobble
        s.targetFill = s.goalFill;
        impulseAt(CX + (Math.random() - 0.5) * R, -2.5, 4);
        s.tiltVel += (Math.random() - 0.5) * 0.02;
      }
    }
    if (status === 'idle' && passwordLength === 0) {
      s.goalFill = 0;
      s.targetFill = 0;
      s.check = 0;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passwordLength, status]);

  // ------------------------------------------------------------------ crack + shatter
  const startCrack = () => {
    const s = sim.current;
    s.crackStart = performance.now();
    const ang0 = -Math.PI * 0.75 + (Math.random() - 0.5) * 0.6;
    const d0 = R * (0.25 + Math.random() * 0.2);
    s.impactX = CX + Math.cos(ang0) * d0;
    s.impactY = CY + Math.sin(ang0) * d0;
    s.flash = 1;

    // radial jagged cracks from the impact point to beyond the rim
    const n = 12;
    const cracks: CrackLine[] = [];
    const angles: number[] = [];
    for (let i = 0; i < n; i++) {
      angles.push((i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.35);
    }
    angles.sort((a, b) => a - b);
    for (const a of angles) {
      const pts: Array<[number, number]> = [[s.impactX, s.impactY]];
      let x = s.impactX;
      let y = s.impactY;
      let dir = a;
      for (let k = 0; k < 9; k++) {
        const step = 22 + Math.random() * 22;
        dir += (Math.random() - 0.5) * 0.45;
        x += Math.cos(dir) * step;
        y += Math.sin(dir) * step;
        pts.push([x, y]);
      }
      cracks.push({ pts });
    }
    s.cracks = cracks;
    s.glow = 1;
  };

  const shatter = () => {
    const s = sim.current;
    const canvas = canvasRef.current;
    const rect = overlayRect();
    if (!canvas || !rect) return;

    // snapshot the intact (cracked) orb
    const snap = document.createElement('canvas');
    snap.width = canvas.width;
    snap.height = canvas.height;
    snap.getContext('2d')?.drawImage(canvas, 0, 0);
    snapshotRef.current = snap;

    ensureOverlaySize();
    const scale = rect.width / W;
    const toScreen = (x: number, y: number): [number, number] => [rect.left + x * scale, rect.top + y * scale];

    // Build shards: wedges between consecutive crack lines, cut by concentric rings around the impact
    const radii = [0, 30, 70, 125, 420];
    const lines = s.cracks;
    const list: Shard[] = [];
    const pointOnLine = (line: CrackLine, dist: number): [number, number] => {
      if (dist <= 0) return line.pts[0];
      let acc = 0;
      for (let i = 1; i < line.pts.length; i++) {
        const [x0, y0] = line.pts[i - 1];
        const [x1, y1] = line.pts[i];
        const seg = Math.hypot(x1 - x0, y1 - y0);
        if (acc + seg >= dist) {
          const t = (dist - acc) / seg;
          return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
        }
        acc += seg;
      }
      const [xa, ya] = line.pts[line.pts.length - 2];
      const [xb, yb] = line.pts[line.pts.length - 1];
      const ang = Math.atan2(yb - ya, xb - xa);
      return [xb + Math.cos(ang) * (dist - acc), yb + Math.sin(ang) * (dist - acc)];
    };
    for (let i = 0; i < lines.length; i++) {
      const a = lines[i];
      const b = lines[(i + 1) % lines.length];
      for (let k = 0; k < radii.length - 1; k++) {
        const r0 = radii[k] + (k > 0 ? (Math.random() - 0.5) * 10 : 0);
        const r1 = radii[k + 1] + (Math.random() - 0.5) * 12;
        const poly: Array<[number, number]> = [
          pointOnLine(a, r0),
          pointOnLine(a, r1),
          pointOnLine(b, r1),
          pointOnLine(b, r0),
        ];
        const pcx = poly.reduce((acc, p) => acc + p[0], 0) / poly.length;
        const pcy = poly.reduce((acc, p) => acc + p[1], 0) / poly.length;
        // skip shards entirely outside the sphere
        if (Math.hypot(pcx - CX, pcy - CY) > R + 40 && k > 1) continue;
        const dx = pcx - s.impactX;
        const dy = pcy - s.impactY;
        const dl = Math.max(1, Math.hypot(dx, dy));
        const push = 2.2 + Math.random() * 3.2 + (k === 0 ? 2.5 : 0);
        const [sx, sy] = toScreen(pcx, pcy);
        list.push({
          poly,
          cx: pcx,
          cy: pcy,
          x: sx,
          y: sy,
          vx: (dx / dl) * push + (Math.random() - 0.5) * 1.2,
          vy: (dy / dl) * push - 2.2 - Math.random() * 2,
          rot: 0,
          vRot: (Math.random() - 0.5) * 0.16,
          alpha: 1,
        });
      }
    }
    shards.current = list;

    // glass dust
    const [ix, iy] = toScreen(s.impactX, s.impactY);
    for (let i = 0; i < 70; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 3 + Math.random() * 9;
      screenParticles.current.push({
        x: ix,
        y: iy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 3,
        size: 1.5 + Math.random() * 3.5,
        rot: Math.random() * 6,
        vRot: (Math.random() - 0.5) * 0.5,
        alpha: 1,
        color: 'rgba(255,255,255,0.95)',
        kind: 'dust',
      });
    }

    // liquid spill: drops from the liquid volume fall to the floor and splat
    const wy = waterY();
    const [, floorScreen] = toScreen(0, FLOOR_Y);
    const liquidTop = Math.max(CY - R + 6, wy);
    const count = Math.round(30 + 90 * s.fill);
    const liq = mix(mix(AMBER_TOP, RED_TOP, s.colorE), AMBER_BOT, 0.35);
    for (let i = 0; i < count && s.fill > 0.02; i++) {
      const y = liquidTop + Math.random() * (CY + R - liquidTop);
      const hw = Math.sqrt(Math.max(0, R * R - (y - CY) * (y - CY)));
      const x = CX + (Math.random() * 2 - 1) * hw * 0.92;
      const [sx, sy] = toScreen(x, y);
      const out = (x - CX) / R;
      screenParticles.current.push({
        x: sx,
        y: sy,
        vx: out * (2 + Math.random() * 3) + (Math.random() - 0.5),
        vy: -1 - Math.random() * 2.5,
        size: 2.5 + Math.random() * 5,
        rot: 0,
        vRot: 0,
        alpha: 0.95,
        color: rgba(liq, 1),
        kind: 'drop',
        floorY: floorScreen + (Math.random() - 0.5) * 10,
      });
    }

    s.broken = true;
    s.puddle = 0.0001;
    s.flash = 1;
  };

  // ------------------------------------------------------------------ pointer → parallax & slosh
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const s = sim.current;
      s.px = (e.clientX / (window.innerWidth || 1) - 0.5) * 2;
      s.py = (e.clientY / (window.innerHeight || 1) - 0.5) * 2;
    };
    const onOrient = (e: DeviceOrientationEvent) => {
      const s = sim.current;
      if (typeof e.gamma === 'number') s.px = Math.max(-1, Math.min(1, e.gamma / 35));
      if (typeof e.beta === 'number') s.py = Math.max(-1, Math.min(1, (e.beta - 40) / 35));
    };
    const onResize = () => ensureOverlaySize();
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('deviceorientation', onOrient, { passive: true });
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('deviceorientation', onOrient);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  // ------------------------------------------------------------------ main loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const overlay = overlayRef.current;
    if (!canvas || !overlay) return;
    const ctx = canvas.getContext('2d');
    const octx = overlay.getContext('2d');
    if (!ctx || !octx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ensureOverlaySize();

    let raf = 0;
    let overlayDirty = false;

    const step = () => {
      const s = sim.current;
      const now = performance.now();
      const hts = heights.current;
      const vls = velocities.current;

      // ---------------- physics
      // pouring raises the target gradually so the level climbs with the stream
      if (now < s.pourUntil && !s.broken) {
        s.targetFill = Math.min(s.goalFill, s.targetFill + 1 / PASSCODE_LENGTH / 17);
        for (let k = 0; k < 2; k++) {
          drops.current.push({
            x: CX + (Math.random() - 0.5) * 7,
            y: CY - R + 4 + Math.random() * 6,
            vx: (Math.random() - 0.5) * 0.25,
            vy: 4 + Math.random() * 2,
            r: 2.2 + Math.random() * 1.8,
            alpha: 1,
          });
        }
      } else if (s.targetFill < s.goalFill && !s.broken && s.status !== 'error') {
        s.targetFill = Math.min(s.goalFill, s.targetFill + 1 / PASSCODE_LENGTH / 17);
      }

      // fill level spring (slight overshoot = liquid inertia)
      s.fillVel = (s.fillVel + (s.targetFill - s.fill) * 0.06) * 0.86;
      s.fill = Math.max(0, Math.min(1.02, s.fill + s.fillVel));
      s.shownPct += (Math.min(1, s.targetFill) * 100 - s.shownPct) * 0.12;

      // slosh: surface tilt follows pointer *motion* (inertia) and relaxes back
      const pointerVel = s.px - s.lastPx;
      s.lastPx = s.px;
      s.tiltVel += (-s.px * 0.12 - s.tilt) * 0.035 - pointerVel * 0.9 * 0.12;
      s.tiltVel *= 0.93;
      s.tilt = Math.max(-0.35, Math.min(0.35, s.tilt + s.tiltVel));

      // parallax spring for the whole orb (3D feel)
      s.rotVX = (s.rotVX + (-s.py * 9 - s.rotX) * 0.05) * 0.86;
      s.rotVY = (s.rotVY + (s.px * 12 - s.rotY) * 0.05) * 0.86;
      s.rotX += s.rotVX;
      s.rotY += s.rotVY;
      if (tiltWrapRef.current) {
        const sc = s.broken ? 1 : 0.55 + 0.45 * easeOutBack(s.reform);
        tiltWrapRef.current.style.transform = `rotateX(${s.rotX.toFixed(2)}deg) rotateY(${s.rotY.toFixed(2)}deg) scale(${sc.toFixed(3)})`;
        tiltWrapRef.current.style.opacity = String(s.broken ? 1 : Math.min(1, s.reform * 1.6));
      }
      if (s.reform < 1) s.reform = Math.min(1, s.reform + 0.035);

      // height-field waves
      for (let i = 0; i < COLS; i++) {
        vls[i] += -0.028 * hts[i];
        vls[i] *= 0.968;
        hts[i] = Math.max(-9, Math.min(9, hts[i] + vls[i]));
      }
      for (let pass = 0; pass < 4; pass++) {
        for (let i = 0; i < COLS; i++) {
          const l = i > 0 ? hts[i - 1] : hts[i];
          const r = i < COLS - 1 ? hts[i + 1] : hts[i];
          vls[i] += (l + r - 2 * hts[i]) * 0.12;
        }
      }
      // ambient ripples so the liquid never looks frozen
      s.phase += 0.045;
      if (Math.random() < 0.06) impulseAt(CX + (Math.random() - 0.5) * R * 1.6, (Math.random() - 0.5) * 0.7);

      // colour states
      if (s.status === 'success') {
        s.colorS = Math.min(1, s.colorS + 0.05);
        if (s.fill > 0.9) s.check = Math.min(1, s.check + 0.045);
      } else {
        s.colorS = Math.max(0, s.colorS - 0.08);
        s.check = 0;
      }
      if (s.status === 'error') s.colorE = Math.min(1, s.colorE + 0.18);
      s.glow *= 0.94;
      s.flash *= 0.85;

      // crack progression → shatter after the cracks have run across the glass
      if (s.status === 'error' && !s.broken && s.crackStart > 0 && now - s.crackStart > 190) {
        shatter();
      }
      if (s.broken) s.puddle = Math.min(1, s.puddle + 0.03);
      else s.puddle = Math.max(0, s.puddle - 0.05);

      // ---------------- draw orb
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      const cTop = mix(mix(AMBER_TOP, GREEN_TOP, s.colorS), RED_TOP, s.colorE);
      const cBot = mix(mix(AMBER_BOT, GREEN_BOT, s.colorS), RED_BOT, s.colorE);

      // floor: contact shadow + coloured caustic light under the orb
      drawFloor(ctx, s, cTop);

      if (!s.broken) {
        drawOrb(ctx, s, cTop, cBot, now);
      }

      // ---------------- overlay (screen-space shards, spill, dust, confetti)
      const ps = screenParticles.current;
      const sh = shards.current;
      if (ps.length || sh.length || overlayDirty) {
        octx.setTransform(dpr, 0, 0, dpr, 0, 0);
        octx.clearRect(0, 0, window.innerWidth, window.innerHeight);
        overlayDirty = ps.length > 0 || sh.length > 0;
        drawShards(octx, sh, dpr);
        drawScreenParticles(octx, ps);
      }

      raf = requestAnimationFrame(step);
    };

    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ------------------------------------------------------------------ drawing
  const drawFloor = (ctx: CanvasRenderingContext2D, s: typeof sim.current, cTop: RGB) => {
    ctx.save();
    ctx.translate(CX, FLOOR_Y);
    ctx.scale(1, 0.22);
    const sh = ctx.createRadialGradient(0, 0, 4, 0, 0, R * 0.85);
    sh.addColorStop(0, s.darkMode ? 'rgba(0,0,0,0.55)' : 'rgba(15,23,42,0.28)');
    sh.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sh;
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.85, 0, Math.PI * 2);
    ctx.fill();
    if (!s.broken && s.fill > 0.02) {
      const ca = ctx.createRadialGradient(0, 0, 2, 0, 0, R * 0.55);
      ca.addColorStop(0, rgba(cTop, 0.55 * Math.min(1, s.fill * 1.6)));
      ca.addColorStop(1, rgba(cTop, 0));
      ctx.fillStyle = ca;
      ctx.beginPath();
      ctx.arc(0, 0, R * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
    // spilled liquid puddle
    if (s.puddle > 0.001) {
      const pr = R * (0.4 + 0.75 * easeOutCubic(s.puddle));
      const pg = ctx.createRadialGradient(0, 0, 2, 0, 0, pr);
      pg.addColorStop(0, rgba(RED_BOT, 0.75));
      pg.addColorStop(0.7, rgba(RED_TOP, 0.45));
      pg.addColorStop(1, rgba(RED_TOP, 0));
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.arc(0, 0, pr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  const drawOrb = (ctx: CanvasRenderingContext2D, s: typeof sim.current, cTop: RGB, cBot: RGB, now: number) => {
    const lx = s.px * 10; // light follows pointer slightly
    const ly = s.py * 8;

    // back wall of the glass
    ctx.save();
    ctx.beginPath();
    ctx.arc(CX, CY, R, 0, Math.PI * 2);
    const back = ctx.createRadialGradient(CX + 30 - lx, CY + 40 - ly, 10, CX, CY, R);
    if (s.darkMode) {
      back.addColorStop(0, 'rgba(51, 65, 85, 0.55)');
      back.addColorStop(0.7, 'rgba(15, 23, 42, 0.78)');
      back.addColorStop(1, 'rgba(2, 6, 23, 0.92)');
    } else {
      back.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
      back.addColorStop(0.7, 'rgba(226, 232, 240, 0.62)');
      back.addColorStop(1, 'rgba(148, 163, 184, 0.7)');
    }
    ctx.fillStyle = back;
    ctx.fill();
    ctx.clip();

    const wy = waterY();

    // liquid
    if (s.fill > 0.004) {
      // back side of the surface disk (lighter "top face")
      const left = CX - R - 4;
      const right = CX + R + 4;
      const dy = wy - CY;
      const hw = Math.sqrt(Math.max(0, R * R - dy * dy));
      const body = new Path2D();
      body.moveTo(left, H);
      for (let x = left; x <= right; x += 3) body.lineTo(x, frontY(x, wy));
      body.lineTo(right, H);
      body.closePath();

      const face = new Path2D();
      let started = false;
      for (let x = left; x <= right; x += 3) {
        const u = hw > 0 ? Math.min(1, Math.abs(x - CX) / hw) : 1;
        const e = hw * 0.2 * Math.sqrt(Math.max(0, 1 - u * u));
        const y = wy - e + surfaceOffset(x) * 0.8;
        if (!started) {
          face.moveTo(x, y);
          started = true;
        } else face.lineTo(x, y);
      }
      for (let x = right; x >= left; x -= 3) face.lineTo(x, frontY(x, wy));
      face.closePath();

      // body gradient + spherical volume shading
      const bg = ctx.createLinearGradient(0, wy - 10, 0, CY + R);
      bg.addColorStop(0, rgba(cTop));
      bg.addColorStop(1, rgba(cBot));
      ctx.fillStyle = bg;
      ctx.fill(body);

      ctx.save();
      ctx.clip(body);
      const vol = ctx.createRadialGradient(CX - 34 - lx, CY - 10 - ly, R * 0.15, CX, CY, R);
      vol.addColorStop(0, 'rgba(255,255,255,0.18)');
      vol.addColorStop(0.65, 'rgba(0,0,0,0)');
      vol.addColorStop(1, 'rgba(0,0,0,0.38)');
      ctx.fillStyle = vol;
      ctx.fillRect(0, 0, W, H);
      // focused light inside the liquid (refraction caustic)
      const caus = ctx.createRadialGradient(CX + 34 + lx, CY + R * 0.62, 2, CX + 34 + lx, CY + R * 0.62, R * 0.55);
      caus.addColorStop(0, 'rgba(255, 250, 220, 0.55)');
      caus.addColorStop(1, 'rgba(255, 250, 220, 0)');
      ctx.fillStyle = caus;
      ctx.fillRect(0, 0, W, H);

      // bubbles (rise, wobble, pop at the surface)
      for (const b of bubbles.current) {
        b.phase += 0.07;
        b.y -= b.speed + b.r * 0.08;
        b.x += Math.sin(b.phase) * 0.35;
        const top = frontY(b.x, wy);
        if (b.y < top + 2) {
          impulseAt(b.x, -0.25, 2);
          b.y = CY + R - 4 - Math.random() * 10;
          b.x = CX + (Math.random() - 0.5) * R * 1.3;
        }
        if (b.y < wy - 2) continue;
        const g = ctx.createRadialGradient(b.x - b.r * 0.35, b.y - b.r * 0.35, 0.2, b.x, b.y, b.r);
        g.addColorStop(0, 'rgba(255,255,255,0.85)');
        g.addColorStop(0.55, 'rgba(255,255,255,0.12)');
        g.addColorStop(1, 'rgba(255,255,255,0.55)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // top face of the surface
      const fg = ctx.createLinearGradient(0, wy - hw * 0.2, 0, wy + hw * 0.2);
      fg.addColorStop(0, rgba(mix(cTop, [255, 255, 255], 0.5), 0.92));
      fg.addColorStop(1, rgba(mix(cTop, [255, 255, 255], 0.2), 0.95));
      ctx.fillStyle = fg;
      ctx.fill(face);

      // bright meniscus line along the front edge
      ctx.beginPath();
      for (let x = left; x <= right; x += 3) {
        const y = frontY(x, wy);
        if (x === left) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    // pour stream drops (fall inside the glass and kick the surface)
    for (let i = drops.current.length - 1; i >= 0; i--) {
      const d = drops.current[i];
      d.vy += 0.42;
      d.x += d.vx;
      d.y += d.vy;
      const surf = s.fill > 0.004 ? frontY(d.x, wy) : CY + R - 4;
      if (d.y >= surf) {
        impulseAt(d.x, 0.32 + d.r * 0.06, 4);
        if (Math.random() < 0.5) {
          // small splash bounce
          drops.current.push({
            x: d.x,
            y: surf - 2,
            vx: (Math.random() - 0.5) * 2.6,
            vy: -2 - Math.random() * 2.4,
            r: 1 + Math.random() * 1.2,
            alpha: 0.9,
          });
        }
        if (Math.random() < 0.4) {
          bubbles.current[Math.floor(Math.random() * bubbles.current.length)].y = surf + 8 + Math.random() * 20;
        }
        drops.current.splice(i, 1);
        continue;
      }
      if (d.vy > 0 && d.r < 1.5 && d.y > surf - 1) {
        drops.current.splice(i, 1);
        continue;
      }
      const g = ctx.createRadialGradient(d.x - d.r * 0.3, d.y - d.r * 0.4, 0.2, d.x, d.y, d.r * 1.4);
      g.addColorStop(0, rgba(mix(cTop, [255, 255, 255], 0.6)));
      g.addColorStop(1, rgba(cTop, 0.95));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(d.x, d.y, d.r * 0.85, d.r * (1 + Math.min(1, d.vy / 8) * 0.6), 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // percentage + status text (white inside liquid, dark on dry glass)
    const pct = s.status === 'success' ? 100 : Math.round(s.shownPct);
    const label =
      s.status === 'success'
        ? 'GRANTED'
        : s.status === 'error'
          ? 'DENIED'
          : s.status === 'verifying'
            ? 'VERIFYING'
            : s.len > 0
              ? `${s.len} / ${PASSCODE_LENGTH}`
              : 'READY';
    const drawText = (fill: string, sub: string) => {
      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (s.status === 'success' && s.check > 0.02) {
        ctx.save();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 8;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.shadowColor = 'rgba(0,0,0,0.25)';
        ctx.shadowBlur = 8;
        const p1 = [CX - 30, CY + 2];
        const p2 = [CX - 8, CY + 24];
        const p3 = [CX + 32, CY - 20];
        ctx.beginPath();
        ctx.moveTo(p1[0], p1[1]);
        const t1 = Math.min(1, s.check * 2);
        ctx.lineTo(p1[0] + (p2[0] - p1[0]) * t1, p1[1] + (p2[1] - p1[1]) * t1);
        if (s.check > 0.5) {
          const t2 = (s.check - 0.5) * 2;
          ctx.lineTo(p2[0] + (p3[0] - p2[0]) * t2, p2[1] + (p3[1] - p2[1]) * t2);
        }
        ctx.stroke();
        ctx.restore();
        return;
      }
      ctx.font = '800 11px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = sub;
      ctx.fillText(label.split('').join(' '), CX, CY - 34);
      ctx.font = '800 46px "Plus Jakarta Sans", "JetBrains Mono", sans-serif';
      ctx.fillStyle = fill;
      ctx.shadowColor = 'rgba(0,0,0,0.18)';
      ctx.shadowBlur = 6;
      ctx.shadowOffsetY = 2;
      ctx.fillText(`${pct}%`, CX, CY + 8);
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
    };
    drawText(s.darkMode ? '#F8FAFC' : '#1E293B', s.darkMode ? '#CBD5E1' : '#475569');
    if (s.fill > 0.004) {
      ctx.save();
      const clip = new Path2D();
      clip.moveTo(CX - R - 4, H);
      for (let x = CX - R - 4; x <= CX + R + 4; x += 3) clip.lineTo(x, frontY(x, wy));
      clip.lineTo(CX + R + 4, H);
      clip.closePath();
      ctx.clip(clip);
      drawText('#FFFFFF', 'rgba(255,255,255,0.9)');
      ctx.restore();
    }

    // cracks (grow from the impact point)
    if (s.cracks.length) {
      const prog = Math.min(1, (now - s.crackStart) / 150);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const c of s.cracks) {
        const nPts = Math.max(2, Math.ceil(c.pts.length * prog));
        ctx.beginPath();
        ctx.moveTo(c.pts[0][0], c.pts[0][1]);
        for (let i = 1; i < nPts; i++) ctx.lineTo(c.pts[i][0], c.pts[i][1]);
        ctx.strokeStyle = 'rgba(255,255,255,0.95)';
        ctx.lineWidth = 1.6;
        ctx.shadowColor = 'rgba(255,255,255,0.9)';
        ctx.shadowBlur = 6;
        ctx.stroke();
      }
      // concentric fracture rings around the impact
      for (const rr of [26, 58]) {
        if (prog < rr / 70) continue;
        ctx.beginPath();
        for (let a = 0; a <= Math.PI * 2 + 0.01; a += 0.35) {
          const jr = rr + Math.sin(a * 7) * 3;
          const x = s.impactX + Math.cos(a) * jr;
          const y = s.impactY + Math.sin(a) * jr;
          if (a === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = 'rgba(255,255,255,0.7)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }
      // white impact flash
      const fl = ctx.createRadialGradient(s.impactX, s.impactY, 0, s.impactX, s.impactY, 60);
      fl.addColorStop(0, `rgba(255,255,255,${0.9 * s.flash})`);
      fl.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = fl;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // glass: Fresnel edge, inner shadow, specular highlights
    const fres = ctx.createRadialGradient(CX, CY, R * 0.72, CX, CY, R);
    fres.addColorStop(0, 'rgba(255,255,255,0)');
    fres.addColorStop(0.85, s.darkMode ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.12)');
    fres.addColorStop(1, s.darkMode ? 'rgba(255,255,255,0.32)' : 'rgba(255,255,255,0.55)');
    ctx.fillStyle = fres;
    ctx.fillRect(0, 0, W, H);

    const inner = ctx.createRadialGradient(CX - 40 - lx, CY - 50 - ly, R * 0.5, CX, CY, R * 1.05);
    inner.addColorStop(0, 'rgba(0,0,0,0)');
    inner.addColorStop(1, 'rgba(2, 6, 23, 0.32)');
    ctx.fillStyle = inner;
    ctx.fillRect(0, 0, W, H);

    // big soft highlight (moves with the pointer)
    ctx.save();
    ctx.translate(CX - 50 - lx * 1.6, CY - 64 - ly * 1.4);
    ctx.rotate(-0.62);
    const hl = ctx.createRadialGradient(0, 0, 2, 0, 0, 52);
    hl.addColorStop(0, 'rgba(255,255,255,0.85)');
    hl.addColorStop(0.5, 'rgba(255,255,255,0.28)');
    hl.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.scale(1, 0.52);
    ctx.fillStyle = hl;
    ctx.beginPath();
    ctx.arc(0, 0, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // crescent reflection + sharp glint
    ctx.beginPath();
    ctx.arc(CX, CY, R - 12, Math.PI * 1.1 + s.px * 0.05, Math.PI * 1.42 + s.px * 0.05);
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(CX - 70 - lx, CY - 52 - ly, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.fill();

    // light refracted through the liquid onto the lower-right rim
    if (s.fill > 0.05) {
      ctx.beginPath();
      ctx.arc(CX, CY, R - 6, Math.PI * 0.08, Math.PI * 0.48);
      ctx.strokeStyle = rgba(mix(cTop, [255, 255, 255], 0.3), 0.6);
      ctx.lineWidth = 5;
      ctx.stroke();
    }
    ctx.restore(); // end sphere clip

    // outer rim
    const rim = ctx.createLinearGradient(CX - R, CY - R, CX + R, CY + R);
    if (s.colorS > 0.4) {
      rim.addColorStop(0, '#FFFFFF');
      rim.addColorStop(1, '#10B981');
    } else if (s.colorE > 0.4) {
      rim.addColorStop(0, '#FFFFFF');
      rim.addColorStop(1, '#EF4444');
    } else {
      rim.addColorStop(0, 'rgba(255,255,255,0.95)');
      rim.addColorStop(0.5, 'rgba(249, 115, 22, 0.55)');
      rim.addColorStop(1, 'rgba(255,255,255,0.6)');
    }
    ctx.beginPath();
    ctx.arc(CX, CY, R, 0, Math.PI * 2);
    ctx.strokeStyle = rim;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // neck / opening at the top where the liquid pours in
    ctx.save();
    ctx.translate(CX, CY - R + 1);
    ctx.scale(1, 0.32);
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, Math.PI * 2);
    ctx.fillStyle = s.darkMode ? 'rgba(2,6,23,0.85)' : 'rgba(71,85,105,0.55)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();

    // expanding rings (success)
    for (let i = rings.current.length - 1; i >= 0; i--) {
      const rg = rings.current[i];
      rg.r += 1.7;
      rg.alpha -= 0.02;
      if (rg.alpha <= 0 || rg.r > rg.maxR) {
        rings.current.splice(i, 1);
        continue;
      }
      ctx.beginPath();
      ctx.arc(CX, CY, rg.r, 0, Math.PI * 2);
      ctx.strokeStyle = rg.color;
      ctx.globalAlpha = rg.alpha;
      ctx.lineWidth = rg.width;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  };

  const drawShards = (octx: CanvasRenderingContext2D, list: Shard[], dpr: number) => {
    const snap = snapshotRef.current;
    const rect = overlayRect();
    if (!snap || !rect || !list.length) return;
    const scale = rect.width / W;
    for (let i = list.length - 1; i >= 0; i--) {
      const sh = list[i];
      sh.vy += 0.42;
      sh.vx *= 0.995;
      sh.x += sh.vx;
      sh.y += sh.vy;
      sh.rot += sh.vRot;
      if (sh.y > window.innerHeight * 0.55) sh.alpha -= 0.02;
      if (sh.alpha <= 0 || sh.y > window.innerHeight + 80) {
        list.splice(i, 1);
        continue;
      }
      octx.save();
      octx.globalAlpha = Math.max(0, sh.alpha);
      octx.translate(sh.x, sh.y);
      octx.rotate(sh.rot);
      octx.scale(scale, scale);
      octx.translate(-sh.cx, -sh.cy);
      const path = new Path2D();
      path.moveTo(sh.poly[0][0], sh.poly[0][1]);
      for (let k = 1; k < sh.poly.length; k++) path.lineTo(sh.poly[k][0], sh.poly[k][1]);
      path.closePath();
      octx.clip(path);
      const circle = new Path2D();
      circle.arc(CX, CY, R + 1.5, 0, Math.PI * 2);
      octx.clip(circle);
      octx.drawImage(snap, 0, 0, snap.width, snap.height, 0, 0, snap.width / dpr, snap.height / dpr);
      // glassy edge highlight
      octx.strokeStyle = 'rgba(255,255,255,0.75)';
      octx.lineWidth = 1.4;
      octx.stroke(path);
      octx.restore();
    }
  };

  const drawScreenParticles = (octx: CanvasRenderingContext2D, list: ScreenParticle[]) => {
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      if (p.kind === 'drop' && p.floorY !== undefined && p.splat !== undefined) {
        // flattened splat on the floor
        p.splat += 0.08;
        p.alpha -= 0.025;
        if (p.alpha <= 0) {
          list.splice(i, 1);
          continue;
        }
        octx.globalAlpha = p.alpha;
        octx.fillStyle = p.color;
        octx.beginPath();
        octx.ellipse(p.x, p.floorY, p.size * (1 + p.splat * 1.6), p.size * 0.35, 0, 0, Math.PI * 2);
        octx.fill();
        octx.globalAlpha = 1;
        continue;
      }
      p.vy += p.kind === 'dust' ? 0.3 : 0.38;
      p.vx *= 0.99;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vRot;
      if (p.kind === 'drop' && p.floorY !== undefined && p.y >= p.floorY) {
        p.splat = 0;
        continue;
      }
      if (p.kind !== 'drop' && p.y > window.innerHeight * 0.75) p.alpha -= 0.03;
      if (p.alpha <= 0.02 || p.y > window.innerHeight + 40) {
        list.splice(i, 1);
        continue;
      }
      octx.save();
      octx.globalAlpha = Math.max(0, p.alpha);
      octx.translate(p.x, p.y);
      octx.rotate(p.rot);
      octx.fillStyle = p.color;
      if (p.kind === 'confetti') {
        octx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.62);
      } else if (p.kind === 'dust') {
        octx.beginPath();
        octx.moveTo(0, -p.size);
        octx.lineTo(p.size * 0.7, p.size * 0.6);
        octx.lineTo(-p.size * 0.6, p.size * 0.4);
        octx.closePath();
        octx.fill();
      } else {
        const stretch = 1 + Math.min(1.2, Math.abs(p.vy) / 8);
        octx.rotate(Math.atan2(p.vy, p.vx) - Math.PI / 2 - p.rot);
        octx.beginPath();
        octx.ellipse(0, 0, p.size * 0.7, p.size * stretch * 0.7, 0, 0, Math.PI * 2);
        octx.fill();
        octx.fillStyle = 'rgba(255,255,255,0.55)';
        octx.beginPath();
        octx.arc(-p.size * 0.2, -p.size * 0.25, p.size * 0.22, 0, Math.PI * 2);
        octx.fill();
      }
      octx.restore();
    }
  };

  return (
    <div className="relative flex flex-col items-center justify-center select-none">
      <canvas ref={overlayRef} className="fixed inset-0 w-screen h-screen pointer-events-none z-50" aria-hidden="true" />
      <div style={{ perspective: '900px' }}>
        <div ref={tiltWrapRef} style={{ transformStyle: 'preserve-3d', willChange: 'transform' }}>
          <canvas
            ref={canvasRef}
            style={{ width: W, height: H }}
            className="block"
            aria-label="Liquid Glass Security Orb"
          />
        </div>
      </div>

      {/* 6 glass beads — one per digit */}
      <div className="-mt-3 flex items-center gap-2.5" dir="ltr" aria-hidden="true">
        {Array.from({ length: PASSCODE_LENGTH }, (_, i) => (
          <span
            key={i}
            ref={(el) => {
              pipRefs.current[i] = el;
            }}
            data-on={i < passwordLength ? '1' : '0'}
            className="orb-pip"
          />
        ))}
      </div>
    </div>
  );
};

function easeOutBack(t: number) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function easeOutCubic(t: number) {
  return 1 - Math.pow(1 - t, 3);
}
