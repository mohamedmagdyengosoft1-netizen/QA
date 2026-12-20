import React, { useEffect, useId, useRef, useState } from 'react';
import { formatLatinNumber } from '../utils/format';

import { tr, trf } from '../i18n';
interface RadialGaugeProps {
  value: number; // 0 - 100
  target: number; // 0 - 100
  targetPrefix?: string;
  title: string;
  subtitle?: string;
  dotColor: string;
  invertZones?: boolean;
  warningBand?: number;
  cardClassName?: string;
  toggleOption?: {
    primaryLabel: string;
    secondaryLabel: string;
    secondaryValue: number;
  };
}

export const RadialGauge: React.FC<RadialGaugeProps> = ({
  value,
  target,
  targetPrefix = 'T',
  title,
  subtitle,
  dotColor,
  invertZones = false,
  warningBand,
  cardClassName = 'bg-gradient-to-b from-[#F4FCF8] to-[#E7F6EE] dark:from-[#172329] dark:to-[#131E24]',
  toggleOption,
}) => {
  const uid = useId().replace(/:/g, '');
  const [activeMode, setActiveMode] = useState<'primary' | 'secondary'>('primary');

  const activeRawValue =
    toggleOption && activeMode === 'secondary' ? toggleOption.secondaryValue : value;
  const clampedTargetValue = Math.max(0, Math.min(100, activeRawValue));
  const [animatedVal, setAnimatedVal] = useState(0);

  // Spring physics animation for needle & number
  const stateRef = useRef({ current: 0, velocity: 0 });
  useEffect(() => {
    let rafId = 0;
    const stiffness = 0.085;
    const damping = 0.78;

    const tick = () => {
      const s = stateRef.current;
      const force = (clampedTargetValue - s.current) * stiffness;
      s.velocity = (s.velocity + force) * damping;
      s.current += s.velocity;

      if (Math.abs(clampedTargetValue - s.current) < 0.05 && Math.abs(s.velocity) < 0.05) {
        s.current = clampedTargetValue;
        s.velocity = 0;
        setAnimatedVal(clampedTargetValue);
        return;
      }
      setAnimatedVal(Math.max(0, Math.min(100, s.current)));
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [clampedTargetValue]);

  // SVG geometry (280x246 viewBox, center 140, 126)
  const cx = 140;
  const cy = 126;
  const bezelOuterR = 104;
  const dishR = 92;
  const arcR = 76;
  const startDeg = 135; // bottom-left
  const sweepDeg = 270; // clockwise to bottom-right (405 deg)

  const degToRad = (deg: number) => (deg * Math.PI) / 180;
  const valToDeg = (v: number) => startDeg + (Math.max(0, Math.min(100, v)) / 100) * sweepDeg;
  const polar = (radius: number, deg: number) => ({
    x: cx + radius * Math.cos(degToRad(deg)),
    y: cy + radius * Math.sin(degToRad(deg)),
  });

  const makeArcPath = (fromVal: number, toVal: number, radius = arcR): string => {
    const clampedFrom = Math.max(0, Math.min(100, fromVal));
    const clampedTo = Math.max(0, Math.min(100, toVal));
    if (clampedTo <= clampedFrom) return '';
    const d1 = valToDeg(clampedFrom);
    const d2 = valToDeg(clampedTo);
    const p1 = polar(radius, d1);
    const p2 = polar(radius, d2);
    const largeArc = d2 - d1 > 180 ? 1 : 0;
    return `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  };

  const targetClamped = Math.max(0, Math.min(100, target));
  const band = Math.max(2, Math.min(35, warningBand ?? (invertZones ? 8 : 10)));

  // Calibrated zones matching target threshold
  const segments: Array<{ from: number; to: number; color: string }> = invertZones
    ? (() => {
        const warnEnd = Math.min(98, targetClamped + band);
        return [
          { from: 0, to: targetClamped, color: '#16A34A' },
          { from: targetClamped, to: warnEnd, color: '#F59E0B' },
          { from: warnEnd, to: 100, color: '#EF4444' },
        ];
      })()
    : (() => {
        const warnStart = Math.max(2, targetClamped - band);
        return [
          { from: 0, to: warnStart, color: '#EF4444' },
          { from: warnStart, to: targetClamped, color: '#F59E0B' },
          { from: targetClamped, to: 100, color: '#16A34A' },
        ];
      })();

  // Needle geometry
  const needleDeg = valToDeg(animatedVal);
  const needleTip = polar(arcR, needleDeg);
  const needlePointTip = polar(arcR - 2, needleDeg);
  const needleBaseLeft = polar(4.5, needleDeg - 90);
  const needleBaseRight = polar(4.5, needleDeg + 90);
  const needleTail = polar(12, needleDeg + 180);

  // Active status & colors based on zone
  const delta = clampedTargetValue - targetClamped;
  const isGood = invertZones ? clampedTargetValue <= targetClamped : clampedTargetValue >= targetClamped;
  const isWarn = invertZones
    ? !isGood && clampedTargetValue <= Math.min(100, targetClamped + band)
    : !isGood && clampedTargetValue >= Math.max(0, targetClamped - band);

  const statusTone = isGood
    ? {
        label: tr("ممتاز"),
        valueColor: 'text-[#10B981] dark:text-emerald-400',
        dotTipColor: '#10B981',
        hubLedColor: '#34D399',
        pillBorder: 'border-emerald-300/80 dark:border-emerald-700',
        pillText: 'text-[#059669] dark:text-emerald-300',
        deltaBg: 'bg-emerald-50/90 dark:bg-emerald-950/50 border-emerald-200/90 dark:border-emerald-800',
      }
    : isWarn
      ? {
          label: tr("قريب من الهدف"),
          valueColor: 'text-[#F59E0B] dark:text-amber-400',
          dotTipColor: '#F59E0B',
          hubLedColor: '#FBBF24',
          pillBorder: 'border-amber-300/80 dark:border-amber-700',
          pillText: 'text-amber-700 dark:text-amber-300',
          deltaBg: 'bg-amber-50/90 dark:bg-amber-950/50 border-amber-200/90 dark:border-amber-800',
        }
      : {
          label: tr("يحتاج تحسين"),
          valueColor: 'text-[#EF4444] dark:text-rose-400',
          dotTipColor: '#EF4444',
          hubLedColor: '#F87171',
          pillBorder: 'border-rose-300/80 dark:border-rose-700',
          pillText: 'text-[#DC2626] dark:text-rose-300',
          deltaBg: 'bg-rose-50/90 dark:bg-rose-950/50 border-rose-200/90 dark:border-rose-800',
        };

  const deltaLabel = invertZones
    ? delta <= 0
      ? trf("{0}% تحت الحد الأقصى", [formatLatinNumber(Math.abs(delta), 1)])
      : trf("+{0}% فوق الحد الأقصى", [formatLatinNumber(delta, 1)])
    : delta >= 0
      ? trf("+{0}% أعلى من الهدف", [formatLatinNumber(delta, 1)])
      : trf("{0}% أقل من الهدف", [formatLatinNumber(delta, 1)]);

  // Target marker & floating blue pill coordinates
  const targetDeg = valToDeg(targetClamped);
  const targetPinInner = polar(arcR - 6, targetDeg);
  const targetPinOuter = polar(arcR + 7, targetDeg);
  const targetAnchor = polar(arcR + 24, targetDeg);
  const pillW = 54;
  const pillH = 20;
  const pillCx = Math.max(pillW / 2 + 4, Math.min(280 - pillW / 2 - 4, targetAnchor.x));
  const pillCy = Math.max(pillH / 2 + 4, Math.min(238 - pillH / 2 - 4, targetAnchor.y));

  // Ticks 0..100 step 5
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
    const innerR = isMajor ? arcR - 14 : arcR - 11;
    ticks.push({
      val: v,
      isMajor,
      p1: polar(outerR, deg),
      p2: polar(innerR, deg),
      labelPos: isMajor ? polar(arcR - 25, deg) : undefined,
    });
  }

  return (
    <div
      className={`print-card rounded-[28px] p-6 shadow-[0_14px_36px_rgba(20,29,64,0.06),inset_0_1px_0_rgba(255,255,255,0.8)] dark:shadow-[0_14px_36px_rgba(0,0,0,0.28)] border border-white/85 dark:border-slate-800 transition-all duration-200 flex flex-col items-center text-center ${cardClassName}`}
    >
      {/* Centered Header */}
      <div className="w-full flex flex-col items-center mb-3">
        <div className="flex items-center justify-center gap-2">
          <span
            className="inline-block w-2.5 h-2.5 rounded-full shrink-0 shadow-[0_0_8px_currentColor]"
            style={{ backgroundColor: dotColor, color: dotColor }}
            aria-hidden="true"
          />
          <h3 className="text-sm sm:text-base font-extrabold tracking-tight text-[#0F172A] dark:text-white">
            {title}
          </h3>
        </div>

        {toggleOption ? (
          <div className="mt-2.5 inline-flex items-center p-1 rounded-full bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-700 shadow-xs">
            <button
              type="button"
              onClick={() => setActiveMode('primary')}
              className={`min-h-[30px] px-3 py-1 rounded-full text-[11px] font-extrabold transition-all whitespace-nowrap ${
                activeMode === 'primary'
                  ? 'bg-[#2563EB] text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              <span className="font-num" dir="ltr">
                {toggleOption.primaryLabel} ({formatLatinNumber(value, 1)}%)
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveMode('secondary')}
              className={`min-h-[30px] px-3 py-1 rounded-full text-[11px] font-extrabold transition-all whitespace-nowrap ${
                activeMode === 'secondary'
                  ? 'bg-[#2563EB] text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              <span className="font-num" dir="ltr">
                {toggleOption.secondaryLabel} ({formatLatinNumber(toggleOption.secondaryValue, 1)}%)
              </span>
            </button>
          </div>
        ) : (
          subtitle && (
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-1 leading-relaxed max-w-[240px]">
              {subtitle}
            </p>
          )
        )}
      </div>

      {/* 3D Skeuomorphic Porcelain Dial */}
      <div className="relative w-full max-w-[310px] aspect-[280/246] flex items-center justify-center my-1">
        <svg
          viewBox="0 0 280 246"
          className="w-full h-full overflow-visible"
          role="img"
          aria-label={`${title}: ${formatLatinNumber(clampedTargetValue, 1)}%`}
        >
          <defs>
            {/* Outer raised bezel gradient */}
            <linearGradient id={`bezel-${uid}`} x1="15%" y1="10%" x2="85%" y2="90%">
              <stop className="gz-bz0" offset="0%" stopColor="#FFFFFF" />
              <stop className="gz-bz1" offset="52%" stopColor="#F1F5F9" />
              <stop className="gz-bz2" offset="100%" stopColor="#DCE3EC" />
            </linearGradient>

            {/* Recessed inner dial face */}
            <radialGradient id={`dish-${uid}`} cx="45%" cy="38%" r="65%">
              <stop className="gz-ds0" offset="0%" stopColor="#FFFFFF" />
              <stop className="gz-ds1" offset="72%" stopColor="#FAFBFD" />
              <stop className="gz-ds2" offset="100%" stopColor="#EEF2F7" />
            </radialGradient>

            {/* Outer bezel drop shadow */}
            <filter id={`dialShadow-${uid}`} x="-20%" y="-20%" width="140%" height="145%">
              <feDropShadow dx="0" dy="10" stdDeviation="9" floodColor="#0F172A" floodOpacity="0.11" />
              <feDropShadow className="gz-hl" dx="0" dy="-3" stdDeviation="4" floodColor="#FFFFFF" floodOpacity="0.85" />
            </filter>

            {/* Subtle inner shadow on dial dish */}
            <filter id={`dishInset-${uid}`} x="-15%" y="-15%" width="130%" height="130%">
              <feDropShadow className="gz-inset" dx="0" dy="2" stdDeviation="3" floodColor="#94A3B8" floodOpacity="0.22" />
            </filter>

            {/* Metallic hub bevel */}
            <linearGradient id={`hubRing-${uid}`} x1="20%" y1="15%" x2="80%" y2="85%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="45%" stopColor="#94A3B8" />
              <stop offset="100%" stopColor="#1E293B" />
            </linearGradient>

            <radialGradient id={`hubDark-${uid}`} cx="38%" cy="32%" r="65%">
              <stop offset="0%" stopColor="#475569" />
              <stop offset="55%" stopColor="#1E293B" />
              <stop offset="100%" stopColor="#090D16" />
            </radialGradient>

            {/* Needle shadow */}
            <filter id={`needleShadow-${uid}`} x="-35%" y="-35%" width="170%" height="170%">
              <feDropShadow dx="0" dy="3" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.28" />
            </filter>

            {/* Target pill shadow */}
            <filter id={`pillShadow-${uid}`} x="-30%" y="-30%" width="160%" height="170%">
              <feDropShadow dx="0" dy="3" stdDeviation="3" floodColor="#0284C7" floodOpacity="0.35" />
            </filter>
          </defs>

          {/* 3D Porcelain Outer Bezel */}
          <circle
            cx={cx}
            cy={cy}
            r={bezelOuterR}
            fill={`url(#bezel-${uid})`}
            className="gz-rim"
            stroke="#FFFFFF"
            strokeWidth="2"
            filter={`url(#dialShadow-${uid})`}
          />

          {/* Bezel Inner Rim Groove */}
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
            fill={`url(#dish-${uid})`}
            filter={`url(#dishInset-${uid})`}
          />

          {/* Soft inner highlight ring */}
          <circle
            cx={cx}
            cy={cy}
            r={dishR - 1}
            fill="none"
            className="gz-ring"
            stroke="#FFFFFF"
            strokeOpacity="0.7"
            strokeWidth="1"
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

          {/* Calibrated Zone Color Segments (Red -> Amber -> Green or Inverted) */}
          {segments.map((seg, i) => {
            const d = makeArcPath(seg.from, seg.to);
            if (!d) return null;
            return (
              <path
                key={i}
                d={d}
                fill="none"
                stroke={seg.color}
                strokeWidth="10.5"
                strokeLinecap={i === 0 || i === segments.length - 1 ? 'round' : 'butt'}
              />
            );
          })}

          {/* Crisp Tick Marks & 0-100 Labels */}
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
                  className="gz-dial-label font-num fill-slate-500 text-[10px] font-bold"
                  direction="ltr"
                >
                  {t.val}
                </text>
              )}
            </g>
          ))}

          {/* Target Tick Line */}
          <line
            x1={targetPinInner.x}
            y1={targetPinInner.y}
            x2={targetPinOuter.x}
            y2={targetPinOuter.y}
            stroke="#0284C7"
            strokeWidth="2.5"
            strokeLinecap="round"
          />

          {/* 3D Needle & Glowing Endpoint */}
          <g filter={`url(#needleShadow-${uid})`}>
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

          {/* Glowing Dot on the Arc Tip */}
          <circle
            cx={needleTip.x}
            cy={needleTip.y}
            r={5.5}
            fill={statusTone.dotTipColor}
            stroke="#FFFFFF"
            strokeWidth="2"
          />

          {/* 3D Metallic Center Hub */}
          <circle cx={cx} cy={cy} r={14} fill="rgba(15,23,42,0.14)" />
          <circle cx={cx} cy={cy} r={12.5} fill={`url(#hubRing-${uid})`} />
          <circle cx={cx} cy={cy} r={9.5} fill={`url(#hubDark-${uid})`} />
          <circle cx={cx} cy={cy} r={3.2} fill={statusTone.hubLedColor} />
          <circle cx={cx - 1} cy={cy - 1} r={1.1} fill="#FFFFFF" opacity="0.85" />

          {/* Floating Blue Target Badge on Arc Rim */}
          <g transform={`translate(${pillCx}, ${pillCy})`} filter={`url(#pillShadow-${uid})`}>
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
              {`${targetPrefix}: ${formatLatinNumber(targetClamped)}%`}
            </text>
          </g>
        </svg>
      </div>

      {/* Big Bold Percentage + Status Pill + Target Delta Pill */}
      <div className="mt-1 flex flex-col items-center gap-2">
        <div
          className={`font-num text-4xl sm:text-[40px] font-extrabold leading-none tracking-tight tabular-nums ${statusTone.valueColor}`}
          dir="ltr"
        >
          <span>{formatLatinNumber(animatedVal, 1)}</span>
          <span className="text-2xl font-bold text-slate-400 dark:text-slate-500 ml-0.5">%</span>
        </div>

        <span
          className={`inline-flex items-center justify-center px-5 py-1 rounded-full bg-white/95 dark:bg-slate-900/90 border text-xs font-extrabold shadow-xs ${statusTone.pillBorder} ${statusTone.pillText}`}
        >
          {statusTone.label}
        </span>

        <span
          className={`font-num inline-flex items-center justify-center px-3.5 py-1 rounded-full border text-[11px] font-bold ${statusTone.deltaBg} ${statusTone.pillText}`}
        >
          {deltaLabel}
        </span>
      </div>
    </div>
  );
};
