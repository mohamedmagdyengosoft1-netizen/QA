import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, Hourglass, Timer, TrendingUp } from 'lucide-react';
import type { QaProductivity, TrendMetric, TrendPoint, TrendSeries } from '../utils/productivity';
import { formatDuration } from '../utils/productivity';
import { formatLatinNumber } from '../utils/format';
import { tr, trf } from '../i18n';

export const QA_COLORS = ['#0046FF', '#0D9488', '#7C3AED', '#EA580C', '#DB2777', '#0284C7', '#65A30D', '#CA8A04'];

const isPct = (m: TrendMetric) => m === 'accuracy' || m === 'passRate';
const metricValue = (p: TrendPoint, m: TrendMetric): number | null =>
  m === 'count' ? p.count : m === 'totalSec' ? p.totalSec : m === 'avgSec' ? p.avgSec : m === 'critical' ? p.critical ?? 0 : (p[m] ?? null);
const fmt = (v: number | null, m: TrendMetric) =>
  v === null ? '—' : isPct(m) ? `${formatLatinNumber(Math.round(v * 10) / 10)}%` : m === 'count' || m === 'critical' ? formatLatinNumber(Math.round(v * 10) / 10) : formatDuration(v);

// ------------------------------------------------------------------ one card per QA
export const QaCards: React.FC<{
  qa: QaProductivity[];
  colorOf: (name: string) => string;
  hidden: Set<string>;
  onToggle: (name: string) => void;
}> = ({ qa, colorOf, hidden, onToggle }) => (
  <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
    {qa.map((q) => {
      const off = hidden.has(q.name);
      const color = colorOf(q.name);
      const pct = q.monthlyTarget ? Math.min(100, (q.monthCount / q.monthlyTarget) * 100) : 0;
      return (
        <button
          key={q.name}
          type="button"
          onClick={() => onToggle(q.name)}
          aria-pressed={!off}
          title={off ? tr('اضغط علشان يظهر في الرسم') : tr('اضغط علشان تخفيه من الرسم')}
          className={`text-start bg-white dark:bg-[#171E31] rounded-3xl p-5 border shadow-[0_6px_18px_rgba(20,29,64,0.04)] transition-all ${
            off ? 'opacity-50 border-slate-200 dark:border-slate-800' : 'border-slate-200/70 dark:border-slate-800 hover:-translate-y-0.5'
          }`}
          style={off ? undefined : { boxShadow: `inset 0 3px 0 ${color}` }}
        >
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-full text-white font-extrabold flex items-center justify-center shrink-0" style={{ background: color }}>
              {q.name.trim().charAt(0) || '?'}
            </span>
            <div className="min-w-0 flex-1">
              <div dir="auto" className="font-extrabold text-[#0F172A] dark:text-white truncate">{q.name}</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {q.monthlyTarget ? trf('الشهر ده {0} من {1}', [q.monthCount, q.monthlyTarget]) : trf('{0} يوم شغل', [q.activeDays])}
              </div>
            </div>
          </div>

          <div className="mt-4">
            <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-slate-500 dark:text-slate-400">
              <Hourglass className="w-3.5 h-3.5" />
              {tr('إجمالي وقت التقييم')}
            </div>
            <div className="font-num text-3xl font-extrabold text-[#0F172A] dark:text-white mt-1">
              <span dir="ltr">{q.timedCount ? formatDuration(q.totalSec) : '—'}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 mt-3">
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 px-3 py-2.5">
              <div className="flex items-center gap-1 text-[10px] font-bold text-slate-500 dark:text-slate-400">
                <Timer className="w-3 h-3" />
                {tr('متوسط التقييم')}
              </div>
              <div className="font-num text-lg font-extrabold mt-0.5" style={{ color }}>
                {formatDuration(q.avgSec)}
              </div>
            </div>
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 px-3 py-2.5">
              <div className="flex items-center gap-1 text-[10px] font-bold text-slate-500 dark:text-slate-400">
                <BarChart3 className="w-3 h-3" />
                {tr('عدد التقييمات')}
              </div>
              <div className="font-num text-lg font-extrabold mt-0.5 text-[#0F172A] dark:text-white">{formatLatinNumber(q.count)}</div>
            </div>
          </div>

          {q.monthlyTarget > 0 && (
            <div className="h-1.5 mt-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
            </div>
          )}
        </button>
      );
    })}
  </section>
);

// ------------------------------------------------------------------ smooth, animated line chart
/** Monotone cubic (Fritsch–Carlson) — smooth through every point, never overshoots (same as Pareto). */
function monoPath(pts: Array<[number, number]>): string {
  const n = pts.length;
  if (n === 0) return '';
  if (n === 1) return `M${pts[0][0]},${pts[0][1]}`;
  const dxs: number[] = [];
  const slopes: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = pts[i + 1][0] - pts[i][0] || 1e-6;
    dxs.push(dx);
    slopes.push((pts[i + 1][1] - pts[i][1]) / dx);
  }
  const t: number[] = [slopes[0]];
  for (let i = 1; i < n - 1; i++) {
    const m0 = slopes[i - 1];
    const m1 = slopes[i];
    if (m0 * m1 <= 0) t.push(0);
    else {
      const w1 = 2 * dxs[i] + dxs[i - 1];
      const w2 = dxs[i] + 2 * dxs[i - 1];
      t.push((w1 + w2) / (w1 / m0 + w2 / m1));
    }
  }
  t.push(slopes[n - 2]);
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const dx = dxs[i] / 3;
    d += `C${pts[i][0] + dx},${pts[i][1] + t[i] * dx} ${pts[i + 1][0] - dx},${pts[i + 1][1] - t[i + 1] * dx} ${pts[i + 1][0]},${pts[i + 1][1]}`;
  }
  return d;
}

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Physics-driven trend chart (same feel as Pareto):
 * - every point is a spring (overshoots a little, then settles)
 * - new layouts draw the line in, points pop in one after another
 * - a glow keeps flowing along each line
 * - the hover guide and tooltip glide on springs
 */
export const TrendChart: React.FC<{
  keys: TrendPoint[];
  series: TrendSeries[];
  metric: TrendMetric;
  colorOf: (name: string) => string;
  /** dashed reference line (e.g. quality target) in the metric's units */
  refLine?: { value: number; label: string } | null;
  ariaLabel?: string;
}> = ({ keys, series, metric, colorOf, refLine, ariaLabel }) => {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(800);
  const [hover, setHover] = useState<number | null>(null);
  const [, setFrame] = useState(0);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const H = 300;
  const pad = { l: 58, r: 22, t: 26, b: 34 };
  const iw = Math.max(10, w - pad.l - pad.r);
  const ih = H - pad.t - pad.b;
  const n = keys.length;

  const target = useMemo(() => {
    const out: Record<string, Array<number | null>> = {};
    for (const sr of series) out[sr.name] = sr.points.map((p) => metricValue(p, metric));
    return out;
  }, [series, metric]);
  const targetMax = useMemo(() => {
    const vals = Object.values(target).flat().filter((v): v is number => v !== null);
    const m = Math.max(1, ...vals);
    if (isPct(metric)) return 100;
    if (metric === 'count' || metric === 'critical') return Math.max(4, Math.ceil((m * 1.12) / 4) * 4);
    const step = m > 3600 ? 900 : m > 600 ? 300 : 60;
    return Math.ceil((m * 1.12) / step) * step;
  }, [target, metric]);

  // percentages zoom in on the band where the values are (e.g. 70–100%) instead of 0–100
  const floor = useMemo(() => {
    if (!isPct(metric)) return 0;
    const vals = Object.values(target).flat().filter((v): v is number => v !== null && v > 0);
    if (!vals.length) return 0;
    // 100 − floor is a multiple of 20 so the 5 ticks land on round numbers (60, 70, 80 …)
    return Math.max(0, 100 - Math.ceil((100 - Math.min(...vals) + 6) / 20) * 20);
  }, [target, metric]);
  const floorRef = useRef(floor);
  floorRef.current = floor;

  // ---- physics state (refs; a frame counter re-renders while anything moves)
  const pos = useRef<Record<string, number[]>>({});
  const vel = useRef<Record<string, number[]>>({});
  const maxS = useRef({ p: targetMax, v: 0 });
  const reveal = useRef({ p: 1, v: 0 });
  const pop = useRef<{ start: number; scale: number[]; vel: number[] }>({ start: 0, scale: [], vel: [] });
  const guide = useRef({ x: 0, v: 0, a: 0 });
  const tip = useRef({ x: 0, v: 0 });
  const raf = useRef(0);
  const running = useRef(false);
  const keySig = keys.map((k) => k.key).join('|');
  const lastSig = useRef('');

  const x = (i: number) => pad.l + (n <= 1 ? iw / 2 : (i / (n - 1)) * iw);
  const xRef = useRef(x);
  xRef.current = x;

  const kick = () => {
    if (running.current) return;
    running.current = true;
    const step = () => {
      const tgt = targetRef.current;
      let moving = false;
      const K = 0.085;
      const D = 0.8;
      for (const [name, arr] of Object.entries(tgt)) {
        const P = (pos.current[name] ||= arr.map(() => 0));
        const V = (vel.current[name] ||= arr.map(() => 0));
        arr.forEach((t, i) => {
          const goal = t ?? 0;
          V[i] = (V[i] + (goal - P[i]) * K) * D;
          P[i] += V[i];
          if (Math.abs(V[i]) > 1e-3 || Math.abs(goal - P[i]) > 1e-3) moving = true;
        });
      }
      const m = maxS.current;
      m.v = (m.v + (maxRef.current - m.p) * 0.09) * 0.78;
      m.p += m.v;
      if (Math.abs(m.v) > 1e-3 || Math.abs(maxRef.current - m.p) > 1e-3) moving = true;
      const r = reveal.current;
      r.v = (r.v + (1 - r.p) * 0.05) * 0.8;
      r.p = Math.min(1, r.p + r.v);
      if (r.p < 0.999) moving = true;
      const pp = pop.current;
      const now = performance.now();
      pp.scale.forEach((sc, i) => {
        if (now - pp.start < i * 35) {
          moving = true;
          return;
        }
        pp.vel[i] = (pp.vel[i] + (1 - sc) * 0.16) * 0.72;
        pp.scale[i] = sc + pp.vel[i];
        if (Math.abs(pp.vel[i]) > 1e-3 || Math.abs(1 - pp.scale[i]) > 1e-3) moving = true;
      });
      const g = guide.current;
      const gt = hoverRef.current === null ? g.x : xRef.current(hoverRef.current);
      g.v = (g.v + (gt - g.x) * 0.22) * 0.68;
      g.x += g.v;
      g.a += ((hoverRef.current === null ? 0 : 1) - g.a) * 0.2;
      if (Math.abs(g.v) > 0.05 || Math.abs(gt - g.x) > 0.05 || Math.abs((hoverRef.current === null ? 0 : 1) - g.a) > 0.01) moving = true;
      setFrame((f) => (f + 1) % 1e6);
      if (moving) raf.current = requestAnimationFrame(step);
      else running.current = false;
    };
    raf.current = requestAnimationFrame(step);
  };
  const targetRef = useRef(target);
  targetRef.current = target;
  const maxRef = useRef(targetMax);
  maxRef.current = targetMax;
  const hoverRef = useRef<number | null>(hover);
  hoverRef.current = hover;

  useEffect(() => {
    if (reducedMotion()) {
      pos.current = Object.fromEntries(Object.entries(target).map(([k, a]) => [k, a.map((v) => v ?? 0)]));
      vel.current = Object.fromEntries(Object.entries(target).map(([k, a]) => [k, a.map(() => 0)]));
      maxS.current = { p: targetMax, v: 0 };
      reveal.current = { p: 1, v: 0 };
      pop.current = { start: 0, scale: keys.map(() => 1), vel: keys.map(() => 0) };
      setFrame((f) => f + 1);
      return;
    }
    if (keySig !== lastSig.current) {
      // new layout: line draws in from the baseline, points pop in one after another
      lastSig.current = keySig;
      pos.current = Object.fromEntries(Object.entries(target).map(([k, a]) => [k, a.map(() => floorRef.current)]));
      vel.current = Object.fromEntries(Object.entries(target).map(([k, a]) => [k, a.map(() => 0)]));
      reveal.current = { p: 0, v: 0 };
      pop.current = { start: performance.now() + 120, scale: keys.map(() => 0), vel: keys.map(() => 0) };
    } else {
      // same layout: keep current positions; QAs that just appeared rise from the baseline
      for (const [k, a] of Object.entries(target)) {
        if (!pos.current[k] || pos.current[k].length !== a.length) {
          pos.current[k] = a.map(() => floorRef.current);
          vel.current[k] = a.map(() => 0);
        }
      }
    }
    kick();
  }, [target, targetMax, keySig]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => kick(), [hover, w]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const maxV = Math.max(1e-6, maxS.current.p);
  const span = Math.max(1e-6, maxV - floor);
  const y = (v: number) => pad.t + ih - ((Math.max(floor - 0.08 * span, Math.min(v, maxV * 1.25)) - floor) / span) * ih;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => floor + t * (targetMax - floor));
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 64))));
  const ids = useMemo(() => `trend-${Math.random().toString(36).slice(2, 8)}`, []);
  const rv = reveal.current.p;

  if (!n || !series.length) {
    return (
      <div ref={wrap} className="h-[200px] flex items-center justify-center text-sm text-slate-500">
        {tr('مفيش بيانات في الفترة دي.')}
      </div>
    );
  }

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
    const px = e.clientX - r.left;
    const i = n <= 1 ? 0 : Math.round(((px - pad.l) / iw) * (n - 1));
    const next = Math.max(0, Math.min(n - 1, i));
    if (hover === null) guide.current.x = x(next);
    setHover(next);
  };

  const withData = series.filter((o) => o.points.some((p) => (metricValue(p, metric) ?? 0) > 0)).length;
  const crowded = withData > 3 || n > 40;
  const g = guide.current;
  const tipLeftSide = g.x > w / 2;

  return (
    <div ref={wrap} className="relative" dir="ltr">
      <svg width={w} height={H} onMouseMove={onMove} onMouseLeave={() => setHover(null)} role="img" aria-label={ariaLabel || tr('ترند الإنتاجية')}>
        <defs>
          {series.map((sr, k) => (
            <linearGradient key={sr.name} id={`${ids}-g${k}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={colorOf(sr.name)} stopOpacity={withData > 2 ? 0.1 : 0.2} />
              <stop offset="100%" stopColor={colorOf(sr.name)} stopOpacity={0} />
            </linearGradient>
          ))}
          <filter id={`${ids}-glow`} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3" />
          </filter>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={w - pad.r} y1={y(t)} y2={y(t)} stroke="currentColor" className="text-slate-200 dark:text-slate-700" strokeDasharray={t ? '3 4' : undefined} />
            <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" className="fill-slate-400 font-num" fontSize="11">
              {fmt(t, metric)}
            </text>
          </g>
        ))}
        {refLine && (
          <g>
            <line x1={pad.l} x2={w - pad.r} y1={y(refLine.value)} y2={y(refLine.value)} stroke="#F97316" strokeWidth={1.5} strokeDasharray="6 5" />
            <text x={w - pad.r} y={y(refLine.value) - 6} textAnchor="end" fill="#EA580C" fontSize="11" fontWeight={800} className="font-num">
              {refLine.label}
            </text>
          </g>
        )}
        {keys.map((k, i) =>
          i % every === 0 || i === n - 1 ? (
            <text key={k.key} x={x(i)} y={H - 10} textAnchor="middle" className={`font-num ${hover === i ? 'fill-slate-700 dark:fill-slate-200' : 'fill-slate-400'}`} fontSize="11" fontWeight={hover === i ? 800 : 400}>
              {k.label}
            </text>
          ) : null,
        )}
        {/* gliding hover guide */}
        <line x1={g.x} x2={g.x} y1={pad.t} y2={pad.t + ih} stroke="#94A3B8" strokeDasharray="4 4" opacity={g.a} />

        {series.map((sr, k) => {
          const color = colorOf(sr.name);
          const P = pos.current[sr.name] || [];
          const tgt = target[sr.name] || [];
          const runs: Array<Array<[number, number, number]>> = [];
          let cur: Array<[number, number, number]> = [];
          tgt.forEach((t, i) => {
            if (t === null || t === undefined) {
              // percentages: a day with no evaluations isn't 0%, so the line simply joins the days that have data
              if (isPct(metric)) return;
              if (cur.length) runs.push(cur);
              cur = [];
            } else cur.push([x(i), y(P[i] ?? 0), i]);
          });
          if (cur.length) runs.push(cur);
          return (
            <g key={sr.name}>
              {runs.map((run, j) => {
                const pts = run.map(([a, b]) => [a, b] as [number, number]);
                const d = monoPath(pts);
                const area = run.length > 1 ? `${d}L${pts[pts.length - 1][0]},${pad.t + ih}L${pts[0][0]},${pad.t + ih}Z` : '';
                return (
                  <g key={j}>
                    {area && <path d={area} fill={`url(#${ids}-g${k})`} opacity={rv} />}
                    <path d={d} fill="none" stroke={color} strokeWidth={2.75} strokeLinejoin="round" strokeLinecap="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - rv} />
                    {/* glow that keeps flowing along the line */}
                    {run.length > 1 && rv > 0.98 && (
                      <path d={d} fill="none" stroke={color} strokeWidth={6} strokeLinecap="round" pathLength={1} strokeDasharray="0.07 0.93" opacity={0.55} filter={`url(#${ids}-glow)`}>
                        <animate attributeName="stroke-dashoffset" values="1;0" dur={`${2.6 + k * 0.4}s`} repeatCount="indefinite" />
                      </path>
                    )}
                  </g>
                );
              })}
              {tgt.map((t, i) => {
                if (t === null || t === undefined) return null;
                const sc = Math.max(0, pop.current.scale[i] ?? 1);
                const near = hover === null ? 0 : Math.max(0, 1 - Math.abs(hover - i) / 2.5);
                const r = (n > 30 ? 1.5 : 3.2) * sc + near * 2.6;
                const showLabel = (!crowded || hover === i) && !(!t && withData > 1 && hover !== i) && sr.points.some((p) => (metricValue(p, metric) ?? 0) > 0);
                const sameAbove = series.slice(0, k).filter((o) => {
                  const ov = pos.current[o.name]?.[i];
                  return ov !== undefined && (target[o.name]?.[i] ?? null) !== null && Math.abs(y(ov) - y(P[i] ?? 0)) < 14;
                }).length;
                return (
                  <g key={i}>
                    <circle cx={x(i)} cy={y(P[i] ?? 0)} r={Math.max(0, r)} fill="white" stroke={color} strokeWidth={2} />
                    {showLabel && sc > 0.05 && (
                      <text
                        x={x(i)}
                        y={y(P[i] ?? 0) - 10 - sameAbove * 13 - (1 - Math.min(1, sc)) * 8 - near * 3}
                        textAnchor="middle"
                        fontSize={(n > 25 ? 10 : 11) + near * 1.5}
                        fontWeight={800}
                        className="font-num"
                        fill={color}
                        stroke="white"
                        strokeWidth={3}
                        paintOrder="stroke"
                        opacity={Math.min(1, sc)}
                      >
                        {fmt(t, metric)}
                      </text>
                    )}
                  </g>
                );
              })}
              {/* pulsing head at the latest point */}
              {(() => {
                const last = tgt.length - 1;
                if (last < 0 || tgt[last] === null || rv < 0.98) return null;
                const cy = y(P[last] ?? 0);
                return (
                  <g>
                    <circle cx={x(last)} cy={cy} r={9} fill={color} opacity={0.18}>
                      <animate attributeName="r" values="6;13;6" dur="2.2s" repeatCount="indefinite" />
                      <animate attributeName="opacity" values="0.3;0.04;0.3" dur="2.2s" repeatCount="indefinite" />
                    </circle>
                    <circle cx={x(last)} cy={cy} r={4.5} fill={color} stroke="white" strokeWidth={2} />
                  </g>
                );
              })()}
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <div
          className="pointer-events-none absolute top-2 z-10 min-w-[170px] rounded-xl bg-[#0F172A] text-white text-xs p-3 shadow-xl"
          style={{ ...(tipLeftSide ? { right: w - g.x + 14 } : { left: g.x + 14 }), opacity: g.a, transform: `translateY(${(1 - g.a) * 6}px)` }}
        >
          <div className="font-num font-extrabold mb-1.5">{keys[hover].label}</div>
          {series.map((sr) => (
            <div key={sr.name} className="flex items-center justify-between gap-3 py-0.5" dir="rtl">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full" style={{ background: colorOf(sr.name) }} />
                {sr.name}
              </span>
              <span className="font-num font-bold">{fmt(metricValue(sr.points[hover], metric), metric)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const TrendIcon = TrendingUp;
