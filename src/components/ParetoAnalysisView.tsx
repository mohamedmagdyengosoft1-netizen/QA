import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, Layers, ListOrdered, Sparkles } from 'lucide-react';
import type { AppConfig, AttributeCategory, EvaluationSubmission } from '../types';
import { buildBreakdown } from '../utils/agentStats';
import { formatLatinNumber } from '../utils/format';
import { getDir, tr, trf } from '../i18n';

/**
 * Pareto Analysis (Analysis Dashboard → "Pareto Analysis").
 * Which attributes / error reasons cause most of the Fails, as a physics-driven chart:
 * bars grow on springs with a staggered overshoot, re-order by sliding to their new
 * slot, lift when hovered; the cumulative line follows on springs with a comet
 * flowing along it, and the 80% line marks the "vital few".
 */

interface ParetoAnalysisViewProps {
  config: AppConfig;
  evaluations: EvaluationSubmission[];
  /** A date filter is set in the shared filter bar: use all its dates and hide the local period chips. */
  dateFiltered?: boolean;
}

type Mode = 'attributes' | 'reasons';
type CategoryFilter = 'all' | AttributeCategory;
type PeriodFilter = '4' | '8' | 'all';

interface ParetoItem {
  key: string;
  label: string;
  sub?: string;
  count: number;
}

const MAX_BARS = 12;

// ---------------------------------------------------------------- chart physics state
interface BarState {
  key: string;
  label: string;
  count: number;
  h: number; // animated height 0..1 (of max)
  vh: number;
  target: number;
  x: number; // animated slot position (float index)
  vx: number;
  slot: number;
  lift: number; // hover lift 0..1
  vl: number;
  cum: number; // animated cumulative % 0..100
  vc: number;
  cumTarget: number;
  vital: boolean;
  activateAt: number; // staggered start (ms timestamp)
  leaving: boolean;
}

const ParetoChart: React.FC<{
  items: ParetoItem[];
  total: number;
  vitalPct: number;
  dark: boolean;
  onHover: (i: ParetoItem | null) => void;
}> = ({ items, total, vitalPct, dark, onHover }) => {
  const vitalRef = useRef(vitalPct);
  vitalRef.current = vitalPct;
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bars = useRef<BarState[]>([]);
  const pointer = useRef({ x: -1, y: -1, inside: false, tx: 0, ty: 0, tvx: 0, tvy: 0, alpha: 0 });
  const hoverKey = useRef<string | null>(null);
  const comet = useRef(0);
  const size = useRef({ w: 900, h: 420 });
  const darkRef = useRef(dark);
  darkRef.current = dark;
  const onHoverRef = useRef(onHover);
  onHoverRef.current = onHover;
  const itemsRef = useRef(items);
  itemsRef.current = items;

  // new data → retarget bars (keep the ones that still exist so they slide)
  useEffect(() => {
    const now = performance.now();
    // count axis is split in 5 equal steps (same gridlines as 0/20/40/60/80/100%)
    const max = Math.max(5, Math.ceil(Math.max(1, ...items.map((i) => i.count)) / 5) * 5);
    let cum = 0;
    const next = new Map(items.map((it, idx) => {
      cum += it.count;
      return [it.key, { it, idx, cumPct: total ? (cum / total) * 100 : 0 }] as const;
    }));
    let crossed = false;
    const vitalKeys = new Set<string>();
    for (const it of items) {
      if (!crossed) vitalKeys.add(it.key);
      if ((next.get(it.key)?.cumPct ?? 0) >= vitalPct) crossed = true;
    }

    const existing = new Map(bars.current.map((b) => [b.key, b]));
    const list: BarState[] = [];
    items.forEach((it, idx) => {
      const n = next.get(it.key)!;
      const b = existing.get(it.key);
      if (b) {
        b.label = it.label;
        b.count = it.count;
        b.target = it.count / max;
        b.slot = idx;
        b.cumTarget = n.cumPct;
        b.vital = vitalKeys.has(it.key);
        b.leaving = false;
        b.activateAt = now + idx * 45;
        list.push(b);
        existing.delete(it.key);
      } else {
        list.push({
          key: it.key,
          label: it.label,
          count: it.count,
          h: 0,
          vh: 0,
          target: it.count / max,
          x: idx,
          vx: 0,
          slot: idx,
          lift: 0,
          vl: 0,
          cum: 0,
          vc: 0,
          cumTarget: n.cumPct,
          vital: vitalKeys.has(it.key),
          activateAt: now + 120 + idx * 70,
          leaving: false,
        });
      }
    });
    // bars that disappeared shrink away
    for (const b of existing.values()) {
      b.leaving = true;
      b.target = 0;
      list.push(b);
    }
    bars.current = list;
  }, [items, total, vitalPct]);

  // size
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      size.current = { w: Math.max(320, el.clientWidth), h: el.clientWidth < 640 ? 360 : 430 };
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let raf = 0;

    const loop = () => {
      const { w, h } = size.current;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
      }
      const now = performance.now();
      // Pareto is always read left → right (biggest bar on the left), in both languages
      const rtl = false;
      const textRtl = getDir() === 'rtl';
      const dk = darkRef.current;
      const padL = 46;
      const padR = 54;
      const padT = 28;
      const padB = 74;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;
      const active = bars.current.filter((b) => !b.leaving);
      const n = Math.max(1, active.length);
      const slotW = plotW / n;
      const barW = Math.min(64, slotW * 0.62);
      const xOf = (slot: number) => {
        const cx = padL + slotW * (slot + 0.5);
        return rtl ? w - cx : cx;
      };
      const yBar = (v: number) => padT + plotH * (1 - v);
      const yCum = (pct: number) => padT + plotH * (1 - pct / 100);

      // ------------ physics
      for (const b of bars.current) {
        if (now >= b.activateAt) {
          b.vh = (b.vh + (b.target - b.h) * 0.11) * 0.8;
          b.h += b.vh;
          b.vc = (b.vc + (b.cumTarget - b.cum) * 0.09) * 0.8;
          b.cum += b.vc;
        }
        b.vx = (b.vx + (b.slot - b.x) * 0.12) * 0.76;
        b.x += b.vx;
        const wantLift = hoverKey.current === b.key ? 1 : 0;
        b.vl = (b.vl + (wantLift - b.lift) * 0.2) * 0.7;
        b.lift += b.vl;
      }
      bars.current = bars.current.filter((b) => !(b.leaving && b.h < 0.004 && Math.abs(b.vh) < 0.002));

      // hover detection
      const p = pointer.current;
      let hovered: BarState | null = null;
      if (p.inside) {
        for (const b of active) {
          const cx = xOf(b.x);
          if (Math.abs(p.x - cx) <= slotW / 2 && p.y >= padT - 10 && p.y <= h - padB + 40) hovered = b;
        }
      }
      const hk = hovered ? hovered.key : null;
      if (hk !== hoverKey.current) {
        hoverKey.current = hk;
        onHoverRef.current(hk ? itemsRef.current.find((i) => i.key === hk) ?? null : null);
      }

      // ------------ draw
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.textBaseline = 'middle';

      // grid + axes labels
      const maxCount = Math.max(5, Math.ceil(Math.max(1, ...active.map((b) => b.count)) / 5) * 5);
      for (let g = 0; g <= 5; g++) {
        const y = padT + (plotH * g) / 5;
        ctx.strokeStyle = dk ? 'rgba(148,163,184,0.12)' : 'rgba(148,163,184,0.25)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(w - padR, y);
        ctx.stroke();
        // count axis on the reading-start side, cumulative % on the other side
        ctx.fillStyle = dk ? '#A3B1C6' : '#475569';
        const countLabel = String(Math.round((maxCount * (5 - g)) / 5));
        const pctLabel = `${(5 - g) * 20}%`;
        ctx.textAlign = 'right';
        ctx.fillText(rtl ? pctLabel : countLabel, padL - 8, y);
        ctx.textAlign = 'left';
        ctx.fillText(rtl ? countLabel : pctLabel, w - padR + 8, y);
      }

      // 80% threshold
      const y80 = yCum(vitalRef.current);
      ctx.save();
      ctx.setLineDash([6, 6]);
      ctx.lineDashOffset = -now / 60;
      ctx.strokeStyle = 'rgba(239,68,68,0.65)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(padL, y80);
      ctx.lineTo(w - padR, y80);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = '#EF4444';
      ctx.font = '800 11px "JetBrains Mono", monospace';
      ctx.textAlign = rtl ? 'left' : 'right';
      ctx.fillText(`${vitalRef.current}%`, rtl ? padL + 4 : w - padR - 4, y80 - 9);

      // bars
      for (const b of bars.current) {
        const cx = xOf(b.x);
        const hh = Math.max(0, b.h) * plotH;
        const bw = barW;
        const top = yBar(Math.max(0, b.h));
        const x0 = cx - bw / 2;
        const r = Math.min(4, bw / 2, hh / 2);
        // plain flat bars: solid colour, slightly rounded top, a bit darker on hover
        const hoverMix = Math.max(0, Math.min(1, b.lift));
        const base = b.vital ? [0, 70, 255] : dk ? [71, 85, 105] : [203, 213, 225];
        const hover = b.vital ? [0, 52, 196] : dk ? [100, 116, 139] : [148, 163, 184];
        const col = base.map((c, i) => Math.round(c + (hover[i] - c) * hoverMix));
        ctx.save();
        ctx.globalAlpha = b.leaving ? Math.max(0, b.h * 4) : 1;
        ctx.fillStyle = `rgb(${col[0]}, ${col[1]}, ${col[2]})`;
        if (hh > 0.5) {
          ctx.beginPath();
          ctx.moveTo(x0, padT + plotH);
          ctx.lineTo(x0, top + r);
          ctx.quadraticCurveTo(x0, top, x0 + r, top);
          ctx.lineTo(x0 + bw - r, top);
          ctx.quadraticCurveTo(x0 + bw, top, x0 + bw, top + r);
          ctx.lineTo(x0 + bw, padT + plotH);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();

        if (!b.leaving) {
          // count above the bar
          ctx.fillStyle = dk ? '#F8FAFC' : '#0F172A';
          ctx.font = '800 12px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          if (hh > 4) ctx.fillText(String(b.count), cx, top - 11);
          // rank + short label under the bar
          ctx.fillStyle = b.vital ? '#0046FF' : dk ? '#A3B1C6' : '#475569';
          ctx.font = '800 11px "JetBrains Mono", monospace';
          ctx.fillText(`#${b.slot + 1}`, cx, padT + plotH + 14);
          ctx.save();
          ctx.translate(cx, padT + plotH + 28);
          ctx.rotate(rtl ? 0.42 : -0.42);
          ctx.direction = textRtl ? 'rtl' : 'ltr';
          ctx.textAlign = 'right';
          ctx.fillStyle = dk ? '#CBD5E1' : '#334155';
          ctx.font = '700 10.5px "Cairo", "Plus Jakarta Sans", sans-serif';
          const short = b.label.length > 14 ? `${b.label.slice(0, 13)}…` : b.label;
          ctx.fillText(short, 0, 0);
          ctx.restore();
        }
      }

      // cumulative curve (smooth through animated points)
      const pts = active
        .slice()
        .sort((a, b) => a.slot - b.slot)
        .map((b) => [xOf(b.x), yCum(Math.max(0, Math.min(100, b.cum)))] as [number, number]);
      if (pts.length > 1) {
        // monotone cubic (Fritsch–Carlson): a smooth curve through every point without overshoot
        const path = new Path2D();
        const nPts = pts.length;
        const dxs: number[] = [];
        const slopes: number[] = [];
        for (let i = 0; i < nPts - 1; i++) {
          const dx = pts[i + 1][0] - pts[i][0] || 1e-6;
          dxs.push(dx);
          slopes.push((pts[i + 1][1] - pts[i][1]) / dx);
        }
        const tangents: number[] = [slopes[0]];
        for (let i = 1; i < nPts - 1; i++) {
          const m0 = slopes[i - 1];
          const m1 = slopes[i];
          if (m0 * m1 <= 0) tangents.push(0);
          else {
            const w1 = 2 * dxs[i] + dxs[i - 1];
            const w2 = dxs[i] + 2 * dxs[i - 1];
            tangents.push((w1 + w2) / (w1 / m0 + w2 / m1));
          }
        }
        tangents.push(slopes[nPts - 2]);
        path.moveTo(pts[0][0], pts[0][1]);
        const curveSegs: Array<[number, number, number, number, number, number, number, number]> = [];
        for (let i = 0; i < nPts - 1; i++) {
          const dx = dxs[i] / 3;
          const seg: [number, number, number, number, number, number, number, number] = [
            pts[i][0],
            pts[i][1],
            pts[i][0] + dx,
            pts[i][1] + tangents[i] * dx,
            pts[i + 1][0] - dx,
            pts[i + 1][1] - tangents[i + 1] * dx,
            pts[i + 1][0],
            pts[i + 1][1],
          ];
          curveSegs.push(seg);
          path.bezierCurveTo(seg[2], seg[3], seg[4], seg[5], seg[6], seg[7]);
        }
        // soft area under the curve
        const area = new Path2D(path);
        area.lineTo(pts[pts.length - 1][0], padT + plotH);
        area.lineTo(pts[0][0], padT + plotH);
        area.closePath();
        const ag = ctx.createLinearGradient(0, padT, 0, padT + plotH);
        ag.addColorStop(0, 'rgba(13,148,136,0.16)');
        ag.addColorStop(1, 'rgba(13,148,136,0)');
        ctx.fillStyle = ag;
        ctx.fill(area);

        ctx.strokeStyle = '#0D9488';
        ctx.lineWidth = 3;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.shadowColor = 'rgba(13,148,136,0.45)';
        ctx.shadowBlur = 10;
        ctx.stroke(path);
        ctx.shadowBlur = 0;

        // points
        for (const b of active) {
          const x = xOf(b.x);
          const y = yCum(Math.max(0, Math.min(100, b.cum)));
          const rr = 3 + b.lift * 2.5;
          ctx.beginPath();
          ctx.arc(x, y, rr, 0, Math.PI * 2);
          ctx.fillStyle = dk ? '#0F172A' : '#FFFFFF';
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#0D9488';
          ctx.stroke();
        }

        // marker where the cumulative curve crosses the vital line (e.g. 80%)
        const targetY = yCum(Math.max(0, Math.min(100, vitalRef.current)));
        const bez = (sg: number[], f: number) => {
          const u = 1 - f;
          return [
            u * u * u * sg[0] + 3 * u * u * f * sg[2] + 3 * u * f * f * sg[4] + f * f * f * sg[6],
            u * u * u * sg[1] + 3 * u * u * f * sg[3] + 3 * u * f * f * sg[5] + f * f * f * sg[7],
          ];
        };
        let hit: [number, number] | null = null;
        if (pts[0][1] <= targetY) hit = [pts[0][0], pts[0][1]];
        for (let k = 0; !hit && k < curveSegs.length; k++) {
          let prev = bez(curveSegs[k], 0);
          for (let step = 1; step <= 48; step++) {
            const cur = bez(curveSegs[k], step / 48);
            if ((prev[1] - targetY) * (cur[1] - targetY) <= 0 && prev[1] !== cur[1]) {
              const r = (targetY - prev[1]) / (cur[1] - prev[1]);
              hit = [prev[0] + (cur[0] - prev[0]) * r, targetY];
              break;
            }
            prev = cur;
          }
        }
        if (hit) {
          const [cx, cy] = hit;
          const pulse = (Math.sin(performance.now() / 380) + 1) / 2; // 0..1
          // drop line to the axis so you see which bar reaches the vital %
          ctx.save();
          ctx.setLineDash([3, 4]);
          ctx.strokeStyle = 'rgba(13,148,136,0.55)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx, padT + plotH);
          ctx.stroke();
          ctx.restore();
          const R = 12 + pulse * 8;
          const cg = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
          cg.addColorStop(0, `rgba(45,212,191,${0.75 - pulse * 0.35})`);
          cg.addColorStop(1, 'rgba(45,212,191,0)');
          ctx.fillStyle = cg;
          ctx.beginPath();
          ctx.arc(cx, cy, R, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(cx, cy, 6, 0, Math.PI * 2);
          ctx.fillStyle = dk ? '#0F172A' : '#FFFFFF';
          ctx.fill();
          ctx.lineWidth = 3;
          ctx.strokeStyle = '#0D9488';
          ctx.stroke();
          // small label
          const label = `${Math.round(vitalRef.current)}%`;
          ctx.save();
          ctx.font = '800 11px "JetBrains Mono", monospace';
          const lw = ctx.measureText(label).width + 12;
          const lx = Math.min(w - lw - 4, cx + 10);
          const ly = cy - 26;
          ctx.fillStyle = '#0D9488';
          ctx.beginPath();
          ctx.roundRect(lx, ly, lw, 18, 6);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'left';
          ctx.fillText(label, lx + 6, ly + 13);
          ctx.restore();
        }
      }

      // tooltip following the pointer on a spring
      const tip = hovered;
      p.alpha += ((tip ? 1 : 0) - p.alpha) * 0.2;
      if (tip) {
        p.tvx = (p.tvx + (xOf(tip.x) - p.tx) * 0.2) * 0.7;
        p.tvy = (p.tvy + (yBar(Math.max(0, tip.h)) - 40 - p.ty) * 0.2) * 0.7;
        p.tx += p.tvx;
        p.ty += p.tvy;
      }
      if (p.alpha > 0.02 && hoverKey.current) {
        const b = bars.current.find((x) => x.key === hoverKey.current);
        if (b) {
          const share = total ? (b.count / total) * 100 : 0;
          const line1 = b.label;
          const line2 = `${b.count} · ${share.toFixed(1)}% · Σ ${Math.round(b.cumTarget)}%`;
          ctx.font = '700 12px "Cairo", sans-serif';
          const tw = Math.max(ctx.measureText(line1).width, 150) + 24;
          const th = 48;
          const bx = Math.max(6, Math.min(w - tw - 6, p.tx - tw / 2));
          const by = Math.max(4, p.ty - th);
          ctx.save();
          ctx.globalAlpha = p.alpha;
          ctx.fillStyle = dk ? 'rgba(15,23,42,0.95)' : 'rgba(15,23,42,0.92)';
          ctx.beginPath();
          ctx.roundRect(bx, by, tw, th, 12);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'center';
          ctx.direction = textRtl ? 'rtl' : 'ltr';
          ctx.fillText(line1, bx + tw / 2, by + 16);
          ctx.font = '700 11px "JetBrains Mono", monospace';
          ctx.fillStyle = '#5EEAD4';
          ctx.direction = 'ltr';
          ctx.fillText(line2, bx + tw / 2, by + 34);
          ctx.restore();
        }
      }

      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [total]);

  return (
    <div ref={wrapRef} className="w-full">
      <canvas
        ref={canvasRef}
        className="block w-full cursor-crosshair"
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          pointer.current.x = e.clientX - r.left;
          pointer.current.y = e.clientY - r.top;
          pointer.current.inside = true;
        }}
        onPointerLeave={() => {
          pointer.current.inside = false;
        }}
        aria-label="Pareto chart"
        role="img"
      />
    </div>
  );
};

// ---------------------------------------------------------------- view
export const ParetoAnalysisView: React.FC<ParetoAnalysisViewProps> = ({ config, evaluations, dateFiltered = false }) => {
  const [mode, setMode] = useState<Mode>('attributes');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [period, setPeriod] = useState<PeriodFilter>('8');
  const [hovered, setHovered] = useState<ParetoItem | null>(null);
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const vitalPct = config.systemTargets.paretoVitalPct ?? 80;

  useEffect(() => {
    const mo = new MutationObserver(() => setDark(document.documentElement.classList.contains('dark')));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
  }, []);

  const scoped = useMemo(() => {
    if (period === 'all' || dateFiltered) return evaluations;
    const from = new Date();
    from.setDate(from.getDate() - Number(period) * 7);
    const fromStr = from.toISOString().slice(0, 10);
    return evaluations.filter((e) => (e.callDate || '') >= fromStr);
  }, [evaluations, period, dateFiltered]);

  const data = useMemo(() => buildBreakdown(scoped, config), [scoped, config]);

  const allItems: ParetoItem[] = useMemo(() => {
    const rows = category === 'all' ? data.rows : data.rows.filter((r) => r.category === category);
    if (mode === 'attributes') {
      return rows.map((r) => ({ key: `a:${r.attributeId}`, label: tr(r.name), count: r.failCount }));
    }
    const ids = new Set(rows.map((r) => r.attributeId));
    return data.reasons
      .filter((r) => ids.has(r.attributeId))
      .map((r) => ({ key: `r:${r.attributeId}:${r.reason}`, label: tr(r.reason), sub: tr(r.attributeName), count: r.count }));
  }, [data, mode, category]);

  const total = allItems.reduce((a, i) => a + i.count, 0);
  const chartItems = allItems.slice(0, MAX_BARS);

  // vital few
  let cum = 0;
  let vitalCount = 0;
  for (const it of allItems) {
    vitalCount += 1;
    cum += it.count;
    if (total && (cum / total) * 100 >= vitalPct) break;
  }
  const vitalShare = allItems.length ? (vitalCount / allItems.length) * 100 : 0;

  const chip = (active: boolean) =>
    `min-h-[36px] px-3.5 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap ${
      active
        ? 'bg-[#2563EB] text-white border-[#2563EB]'
        : 'bg-white dark:bg-[#171E31] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#2563EB]'
    }`;

  return (
    <div className="pb-28 lg:pb-10 space-y-6 animate-pop-in">
      <section className="bg-white dark:bg-[#171E31] rounded-3xl p-6 shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-[#0F172A] dark:text-white">
              {tr('تحليل باريتو')} <span className="font-latin text-slate-400 text-lg">Pareto Analysis</span>
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {trf('القليل الحيوي: البنود والأسباب القليلة اللي عاملة {0}% من الأخطاء.', [vitalPct])}
            </p>
          </div>
          <div className="inline-flex p-1 rounded-2xl bg-[#EEF0FA] dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
            {(
              [
                ['attributes', tr('البنود'), <Layers key="l" className="w-4 h-4" />],
                ['reasons', tr('أسباب الأخطاء'), <ListOrdered key="o" className="w-4 h-4" />],
              ] as Array<[Mode, string, React.ReactNode]>
            ).map(([id, label, icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setMode(id)}
                className={`min-h-[38px] inline-flex items-center gap-2 px-4 rounded-xl text-sm font-bold transition-all ${
                  mode === id ? 'bg-white dark:bg-[#171E31] text-[#2563EB] shadow-sm' : 'text-slate-500'
                }`}
              >
                {icon}
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-slate-500 dark:text-slate-400 me-1">{tr('التصنيف')}:</span>
          {(
            [
              ['all', tr('الكل')],
              ['Customer Critical', 'Customer Critical'],
              ['Business Critical', 'Business Critical'],
            ] as Array<[CategoryFilter, string]>
          ).map(([id, label]) => (
            <button key={id} type="button" className={chip(category === id)} onClick={() => setCategory(id)}>
              {label}
            </button>
          ))}
          <span className="w-px h-6 bg-slate-200 dark:bg-slate-700 mx-2" aria-hidden="true" />
          <span className="text-xs font-bold text-slate-500 dark:text-slate-400 me-1">{tr('الفترة')}:</span>
          {dateFiltered ? (
            <span className="text-xs font-bold text-[#0046FF] dark:text-sky-300">{tr('حسب الفلتر اللي فوق')}</span>
          ) : (
            [
              ['4', tr('آخر 4 أسابيع')],
              ['8', tr('آخر 8 أسابيع')],
              ['all', tr('كل الفترات')],
            ] as Array<[PeriodFilter, string]>
          ).map(([id, label]) => (
            <button key={id} type="button" className={chip(period === id)} onClick={() => setPeriod(id)}>
              {label}
            </button>
          ))}
        </div>
      </section>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: tr('إجمالي الأخطاء'), value: formatLatinNumber(total), num: true },
          { label: mode === 'attributes' ? tr('عدد البنود') : tr('عدد الأسباب'), value: formatLatinNumber(allItems.length), num: true },
          {
            label: trf('القليل الحيوي ({0}%)', [vitalPct]),
            value: trf('{0} من {1}', [formatLatinNumber(vitalCount), formatLatinNumber(allItems.length)]),
            sub: trf('{0}% من العناصر عاملين {1}% من الأخطاء', [formatLatinNumber(Math.round(vitalShare)), vitalPct]),
          },
          { label: tr('الأول في القايمة'), value: allItems[0]?.label ?? '—', sub: allItems[0]?.sub, red: true },
        ].map((k) => (
          <div key={k.label} className="bg-white dark:bg-[#171E31] rounded-2xl p-5 border border-slate-200/70 dark:border-slate-800 shadow-[0_6px_18px_rgba(20,29,64,0.04)] min-w-0">
            <div className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">{k.label}</div>
            <div
              className={`mt-2 font-extrabold truncate ${k.num ? 'font-num text-2xl' : 'text-lg'} ${
                k.red ? 'text-[#DC2626] dark:text-rose-400' : 'text-[#0F172A] dark:text-white'
              }`}
            >
              {k.value}
            </div>
            {k.sub && <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">{k.sub}</div>}
          </div>
        ))}
      </section>

      <section className="bg-white dark:bg-[#171E31] rounded-3xl p-5 sm:p-6 shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-[#2563EB]" />
            <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white">
              {mode === 'attributes' ? tr('باريتو البنود') : tr('باريتو أسباب الأخطاء')}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[11px] font-bold text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-[#0046FF]" />
              {tr('القليل الحيوي')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-slate-300 dark:bg-slate-600" />
              {tr('الباقي')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-0.5 rounded bg-[#0D9488]" />
              {tr('النسبة التراكمية')}
            </span>
          </div>
        </div>
        {total === 0 ? (
          <div className="py-16 text-center text-sm font-bold text-[#16A34A] dark:text-emerald-400">{tr('مفيش أخطاء مسجلة في الفترة دي 👏')}</div>
        ) : (
          <>
            <ParetoChart items={chartItems} total={total} vitalPct={vitalPct} dark={dark} onHover={setHovered} />
            <div className="h-6 text-center text-xs text-slate-500 dark:text-slate-400">
              {hovered ? (
                <span>
                  <b className="text-[#0F172A] dark:text-white">{hovered.label}</b>
                  {hovered.sub ? ` · ${hovered.sub}` : ''}
                </span>
              ) : allItems.length > MAX_BARS ? (
                trf('ظاهر أكتر {0} في الرسم من {1}', [formatLatinNumber(MAX_BARS), formatLatinNumber(allItems.length)])
              ) : (
                <span className="inline-flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5" />
                  {tr('عدّي بالماوس على أي عمود للتفاصيل')}
                </span>
              )}
            </div>
          </>
        )}
      </section>

      {total > 0 && (
        <section className="bg-white dark:bg-[#171E31] rounded-3xl shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-start text-sm">
              <thead>
                <tr className="bg-slate-50/70 dark:bg-slate-900/40 border-b border-slate-200 dark:border-slate-800 text-[11px] font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-6 text-start">#</th>
                  <th className="py-3 px-3 text-start">{mode === 'attributes' ? tr('البند') : tr('السبب')}</th>
                  <th className="py-3 px-3 text-center">{tr('عدد الأخطاء')}</th>
                  <th className="py-3 px-3 text-center">{tr('النسبة')}</th>
                  <th className="py-3 px-3 text-center">{tr('النسبة التراكمية')}</th>
                  <th className="py-3 px-6 text-center" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {(() => {
                  let c = 0;
                  let crossed = false;
                  return allItems.map((it, i) => {
                    c += it.count;
                    const cumPct = (c / total) * 100;
                    const vital = !crossed;
                    if (cumPct >= vitalPct) crossed = true;
                    return (
                      <tr key={it.key} className={hovered?.key === it.key ? 'bg-[#EEF0FA]/60 dark:bg-slate-800/40' : ''}>
                        <td className="py-3 px-6 font-num font-extrabold text-slate-400">{i + 1}</td>
                        <td className="py-3 px-3">
                          <div className="font-bold text-[#0F172A] dark:text-white">{it.label}</div>
                          {it.sub && <div className="text-[11px] text-slate-500 dark:text-slate-400">{it.sub}</div>}
                        </td>
                        <td className="py-3 px-3 text-center font-num font-extrabold text-[#0F172A] dark:text-white">{it.count}</td>
                        <td className="py-3 px-3 text-center font-num text-slate-600 dark:text-slate-300" dir="ltr">
                          {((it.count / total) * 100).toFixed(1)}%
                        </td>
                        <td className="py-3 px-3 min-w-[160px]">
                          <div className="flex items-center gap-2" dir="ltr">
                            <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-[#0D9488] to-[#2DD4BF] transition-[width] duration-700"
                                style={{ width: `${cumPct}%` }}
                              />
                            </div>
                            <span className="font-num text-[11px] font-bold text-slate-600 dark:text-slate-300 w-10 text-end">{Math.round(cumPct)}%</span>
                          </div>
                        </td>
                        <td className="py-3 px-6 text-center">
                          {vital && (
                            <span className="inline-block px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800">
                              {tr('القليل الحيوي')}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  });
                })()}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
