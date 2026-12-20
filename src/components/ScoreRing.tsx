import React, { useEffect, useId, useRef, useState } from 'react';
import { getFinalResultStyle } from '../config';
import { tr } from '../i18n';
import type { FinalCallResult } from '../types';
import { formatLatinNumber } from '../utils/format';

interface ScoreRingProps {
  accuracy: number;
  finalResult: FinalCallResult;
  passThreshold?: number;
  warningBand?: number;
  size?: number;
}

export const ScoreRing: React.FC<ScoreRingProps> = ({
  accuracy,
  finalResult,
  passThreshold = 75,
  warningBand = 10,
  size = 310,
}) => {
  const uid = useId().replace(/:/g, '');
  const normalized = Math.max(0, Math.min(100, accuracy));
  const [animatedPct, setAnimatedPct] = useState(normalized);
  const animRef = useRef({ current: normalized, velocity: 0 });

  useEffect(() => {
    let rafId = 0;
    const step = () => {
      const s = animRef.current;
      const force = (normalized - s.current) * 0.1;
      s.velocity = (s.velocity + force) * 0.77;
      s.current += s.velocity;
      if (Math.abs(normalized - s.current) < 0.05 && Math.abs(s.velocity) < 0.05) {
        s.current = normalized;
        s.velocity = 0;
        setAnimatedPct(normalized);
        return;
      }
      setAnimatedPct(Math.max(0, Math.min(100, s.current)));
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [normalized]);

  const resultStyle = getFinalResultStyle(finalResult);
  const toneColors =
    resultStyle.tone === 'green'
      ? {
          tip: '#10B981',
          led: '#34D399',
          valueClass: 'text-[#10B981] dark:text-emerald-400',
        }
      : resultStyle.tone === 'yellow'
        ? {
            tip: '#F59E0B',
            led: '#FBBF24',
            valueClass: 'text-amber-600 dark:text-amber-400',
          }
        : {
            tip: '#EF4444',
            led: '#F87171',
            valueClass: 'text-[#DC2626] dark:text-rose-400',
          };

  // Large, crisp 3D Dial geometry (260x236 viewBox — dial fills almost full width)
  const cx = 130;
  const cy = 122;
  const bezelOuterR = 112;
  const dishR = 99;
  const arcR = 81;
  const startDeg = 135;
  const sweepDeg = 270;

  const degToRad = (deg: number) => (deg * Math.PI) / 180;
  const valToDeg = (v: number) => startDeg + (Math.max(0, Math.min(100, v)) / 100) * sweepDeg;
  const polar = (radius: number, deg: number) => ({
    x: cx + radius * Math.cos(degToRad(deg)),
    y: cy + radius * Math.sin(degToRad(deg)),
  });

  const makeArcPath = (fromVal: number, toVal: number): string => {
    const a = Math.max(0, Math.min(100, fromVal));
    const b = Math.max(0, Math.min(100, toVal));
    if (b <= a) return '';
    const d1 = valToDeg(a);
    const d2 = valToDeg(b);
    const p1 = polar(arcR, d1);
    const p2 = polar(arcR, d2);
    const largeArc = d2 - d1 > 180 ? 1 : 0;
    return `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${arcR} ${arcR} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  };

  const targetClamped = Math.max(5, Math.min(98, passThreshold));
  const band = Math.max(2, Math.min(35, warningBand));
  const warnStart = Math.max(2, targetClamped - band);
  const segments = [
    { from: 0, to: warnStart, color: '#EF4444' },
    { from: warnStart, to: targetClamped, color: '#F59E0B' },
    { from: targetClamped, to: 100, color: '#16A34A' },
  ];

  const needleDeg = valToDeg(animatedPct);
  const needleTip = polar(arcR, needleDeg);
  const needlePointTip = polar(arcR - 2, needleDeg);
  const needleBaseLeft = polar(4.5, needleDeg - 90);
  const needleBaseRight = polar(4.5, needleDeg + 90);
  const needleTail = polar(12, needleDeg + 180);

  const targetDeg = valToDeg(targetClamped);
  const targetPinInner = polar(arcR - 6, targetDeg);
  const targetPinOuter = polar(arcR + 7, targetDeg);
  const targetAnchor = polar(arcR + 24, targetDeg);
  const pillW = 50;
  const pillH = 19;
  const pillCx = Math.max(pillW / 2 + 2, Math.min(260 - pillW / 2 - 2, targetAnchor.x));
  const pillCy = Math.max(pillH / 2 + 2, Math.min(234 - pillH / 2 - 2, targetAnchor.y));

  const ticks: Array<{
    val: number;
    isMajor: boolean;
    p1: { x: number; y: number };
    p2: { x: number; y: number };
    labelPos?: { x: number; y: number };
  }> = [];

  for (let v = 0; v <= 100; v += 5) {
    const isMajor = v % 20 === 0;
    const deg = valToDeg(v);
    const outerR = arcR - 7;
    const innerR = isMajor ? arcR - 14.5 : arcR - 11;
    ticks.push({
      val: v,
      isMajor,
      p1: polar(outerR, deg),
      p2: polar(innerR, deg),
      labelPos: isMajor ? polar(arcR - 26, deg) : undefined,
    });
  }

  return (
    <div className="flex flex-col items-center justify-center gap-2 w-full">
      <div
        className="relative flex items-center justify-center w-full"
        style={{ maxWidth: size }}
      >
        <svg
          viewBox="0 0 260 236"
          className="w-full h-auto overflow-visible"
          role="img"
          aria-label={`Accuracy: ${formatLatinNumber(normalized)}%`}
        >
          <defs>
            <linearGradient id={`sr-bezel-${uid}`} x1="15%" y1="10%" x2="85%" y2="90%">
              <stop className="gz-bz0" offset="0%" stopColor="#FFFFFF" />
              <stop className="gz-bz1" offset="52%" stopColor="#F1F5F9" />
              <stop className="gz-bz2" offset="100%" stopColor="#DCE3EC" />
            </linearGradient>

            <radialGradient id={`sr-dish-${uid}`} cx="45%" cy="38%" r="65%">
              <stop className="gz-ds0" offset="0%" stopColor="#FFFFFF" />
              <stop className="gz-ds1" offset="72%" stopColor="#FAFBFD" />
              <stop className="gz-ds2" offset="100%" stopColor="#EEF2F7" />
            </radialGradient>

            <filter id={`sr-dialShadow-${uid}`} x="-20%" y="-20%" width="140%" height="145%">
              <feDropShadow dx="0" dy="10" stdDeviation="9" floodColor="#0F172A" floodOpacity="0.12" />
              <feDropShadow className="gz-hl" dx="0" dy="-3" stdDeviation="4" floodColor="#FFFFFF" floodOpacity="0.85" />
            </filter>

            <filter id={`sr-dishInset-${uid}`} x="-15%" y="-15%" width="130%" height="130%">
              <feDropShadow className="gz-inset" dx="0" dy="2" stdDeviation="3" floodColor="#94A3B8" floodOpacity="0.22" />
            </filter>

            <linearGradient id={`sr-hubRing-${uid}`} x1="20%" y1="15%" x2="80%" y2="85%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="45%" stopColor="#94A3B8" />
              <stop offset="100%" stopColor="#1E293B" />
            </linearGradient>

            <radialGradient id={`sr-hubDark-${uid}`} cx="38%" cy="32%" r="65%">
              <stop offset="0%" stopColor="#475569" />
              <stop offset="55%" stopColor="#1E293B" />
              <stop offset="100%" stopColor="#090D16" />
            </radialGradient>

            <filter id={`sr-needleShadow-${uid}`} x="-35%" y="-35%" width="170%" height="170%">
              <feDropShadow dx="0" dy="3" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.28" />
            </filter>

            <filter id={`sr-pillShadow-${uid}`} x="-30%" y="-30%" width="160%" height="170%">
              <feDropShadow dx="0" dy="3" stdDeviation="2.8" floodColor="#0284C7" floodOpacity="0.35" />
            </filter>
          </defs>

          {/* 3D Porcelain Bezel */}
          <circle
            cx={cx}
            cy={cy}
            r={bezelOuterR}
            fill={`url(#sr-bezel-${uid})`}
            className="gz-rim"
            stroke="#FFFFFF"
            strokeWidth="2"
            filter={`url(#sr-dialShadow-${uid})`}
          />

          <circle
            cx={cx}
            cy={cy}
            r={dishR + 2}
            fill="none"
            className="gz-groove"
            stroke="#E2E8F0"
            strokeWidth="2"
          />

          {/* Recessed Dial Dish */}
          <circle
            cx={cx}
            cy={cy}
            r={dishR}
            fill={`url(#sr-dish-${uid})`}
            filter={`url(#sr-dishInset-${uid})`}
          />

          {/* Track Underlay */}
          <path
            d={makeArcPath(0, 100)}
            fill="none"
            className="gz-track"
            stroke="#E2E8F0"
            strokeWidth="12"
            strokeLinecap="round"
          />

          {/* Segmented Zone Arc */}
          {segments.map((seg, i) => {
            const d = makeArcPath(seg.from, seg.to);
            if (!d) return null;
            return (
              <path
                key={i}
                d={d}
                fill="none"
                stroke={seg.color}
                strokeWidth="11"
                strokeLinecap={i === 0 || i === segments.length - 1 ? 'round' : 'butt'}
              />
            );
          })}

          {/* 0-100 Ticks & Numbers */}
          {ticks.map((t) => (
            <g key={t.val}>
              <line
                x1={t.p1.x}
                y1={t.p1.y}
                x2={t.p2.x}
                y2={t.p2.y}
                className={t.isMajor ? 'gz-tick-major' : 'gz-tick-minor'}
                stroke={t.isMajor ? '#475569' : '#94A3B8'}
                strokeWidth={t.isMajor ? 1.8 : 1}
                strokeLinecap="round"
              />
              {t.labelPos && (
                <text
                  x={t.labelPos.x}
                  y={t.labelPos.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  direction="ltr"
                  className="gz-dial-label font-num fill-slate-500 text-[10px] font-bold"
                >
                  {t.val}
                </text>
              )}
            </g>
          ))}

          {/* Target Line */}
          <line
            x1={targetPinInner.x}
            y1={targetPinInner.y}
            x2={targetPinOuter.x}
            y2={targetPinOuter.y}
            stroke="#0284C7"
            strokeWidth="2.5"
            strokeLinecap="round"
          />

          {/* 3D Needle */}
          <g filter={`url(#sr-needleShadow-${uid})`}>
            <polygon
              points={`${needlePointTip.x},${needlePointTip.y} ${needleBaseLeft.x},${needleBaseLeft.y} ${needleTail.x},${needleTail.y} ${needleBaseRight.x},${needleBaseRight.y}`}
              fill="#CBD5E1"
              stroke="#475569"
              strokeWidth="0.8"
            />
            <line
              x1={cx}
              y1={cy}
              x2={needlePointTip.x}
              y2={needlePointTip.y}
              stroke="#FFFFFF"
              strokeWidth="1.2"
              strokeOpacity="0.85"
            />
          </g>

          {/* Glowing Endpoint Dot */}
          <circle
            cx={needleTip.x}
            cy={needleTip.y}
            r={5.5}
            fill={toneColors.tip}
            stroke="#FFFFFF"
            strokeWidth="2"
          />

          {/* 3D Metallic Hub */}
          <circle cx={cx} cy={cy} r={14} fill="rgba(15,23,42,0.14)" />
          <circle cx={cx} cy={cy} r={12.5} fill={`url(#sr-hubRing-${uid})`} />
          <circle cx={cx} cy={cy} r={9.5} fill={`url(#sr-hubDark-${uid})`} />
          <circle cx={cx} cy={cy} r={3.2} fill={toneColors.led} />
          <circle cx={cx - 1} cy={cy - 1} r={1.1} fill="#FFFFFF" opacity="0.85" />

          {/* Floating Blue Target Pill */}
          <g transform={`translate(${pillCx}, ${pillCy})`} filter={`url(#sr-pillShadow-${uid})`}>
            <rect
              x={-pillW / 2}
              y={-pillH / 2}
              width={pillW}
              height={pillH}
              rx={6}
              fill="#0284C7"
              stroke="#FFFFFF"
              strokeWidth="1.4"
            />
            <text
              x="0"
              y="0.5"
              textAnchor="middle"
              dominantBaseline="central"
              direction="ltr"
              className="font-num fill-white text-[9.5px] font-extrabold"
            >
              {`T: ${formatLatinNumber(targetClamped)}%`}
            </text>
          </g>
        </svg>
      </div>

      {/* Big Live Accuracy Readout */}
      <div
        className={`font-num text-4xl font-extrabold leading-none tracking-tight tabular-nums ${toneColors.valueClass}`}
        dir="ltr"
      >
        <span>{formatLatinNumber(normalized)}</span>
        <span className="text-2xl font-bold text-slate-400 dark:text-slate-500 ml-0.5">%</span>
      </div>

      <span
        className={`inline-flex items-center px-4 py-1.5 rounded-full text-xs font-extrabold border ${resultStyle.bg} ${resultStyle.text} ${resultStyle.border}`}
      >
        {tr(finalResult)}
      </span>
    </div>
  );
};
