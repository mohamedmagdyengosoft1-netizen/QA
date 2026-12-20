import React, {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  LayoutGroup,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'motion/react';
import { Lock } from 'lucide-react';
import {
  getTabCssVariables,
  TAB_THEMES,
  type NavAnimationStyle,
  type NavTabKey,
} from '../../config/navThemes';

import { tr } from '../../i18n';
export interface NavBarItem<T extends string = NavTabKey> {
  id: T;
  label: string;
  icon: React.ReactNode;
  locked?: boolean;
}

interface FloatingCapsuleNavProps<T extends string = NavTabKey> {
  items: NavBarItem<T>[];
  activeId: T;
  styleMode: NavAnimationStyle;
  dir: 'rtl' | 'ltr';
  onSelect: (id: T) => void;
  variant?: 'header' | 'dock' | 'sandbox';
  themeKey?: NavTabKey;
  scrollable?: boolean;
}

interface TabRect {
  left: number;
  width: number;
  center: number;
}

export function FloatingCapsuleNav<T extends string = NavTabKey>({
  items,
  activeId,
  styleMode,
  dir,
  onSelect,
  variant = 'header',
  themeKey,
  scrollable = false,
}: FloatingCapsuleNavProps<T>) {
  const uid = useId().replace(/:/g, '');
  const gooFilterId = `goo-${uid}`;
  const reducedMotion = useReducedMotion();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const barShellRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const [rects, setRects] = useState<Record<string, TabRect>>({});
  const [barSize, setBarSize] = useState<{ w: number; h: number }>({ w: 460, h: 60 });
  const [hoveredId, setHoveredId] = useState<T | null>(null);
  const [pointerX, setPointerX] = useState<number | null>(null);

  // Magnetic pointer offsets per button
  const [magOffsets, setMagOffsets] = useState<Record<string, { x: number; y: number }>>({});

  const activeIndex = Math.max(
    0,
    items.findIndex((i) => i.id === activeId),
  );
  const prevIndexRef = useRef(activeIndex);
  const [jumpSeq, setJumpSeq] = useState<{
    fromIdx: number;
    toIdx: number;
    dirSign: number;
    key: number;
  }>({ fromIdx: activeIndex, toIdx: activeIndex, dirSign: 1, key: 0 });

  // Measure button positions accurately in both RTL and LTR
  const measure = () => {
    const container = containerRef.current;
    if (!container) return;
    const cRect = container.getBoundingClientRect();
    const nextRects: Record<string, TabRect> = {};
    for (const item of items) {
      const el = itemRefs.current[item.id];
      if (!el) continue;
      const bRect = el.getBoundingClientRect();
      const left = bRect.left - cRect.left;
      nextRects[item.id] = {
        left,
        width: bRect.width,
        center: left + bRect.width / 2,
      };
    }
    setRects(nextRects);
    setBarSize({ w: cRect.width || 460, h: cRect.height || 60 });
  };

  useLayoutEffect(() => {
    measure();
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(container);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [items, dir, styleMode, scrollable]);

  // Keep active scrollable tab visible inside horizontal overflow bars
  useEffect(() => {
    if (!scrollable) return;
    const el = itemRefs.current[activeId];
    if (el) {
      el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', inline: 'nearest', block: 'nearest' });
    }
  }, [activeId, scrollable, reducedMotion]);

  const activeRect = rects[activeId] || { left: 10, width: 100, center: 60 };

  // Motion values for springs
  const targetCenter = useMotionValue(activeRect.center);
  const targetLeft = useMotionValue(activeRect.left);
  const targetRight = useMotionValue(activeRect.left + activeRect.width);

  // Shared primary spring
  const centerSpring = useSpring(targetCenter, {
    stiffness: reducedMotion ? 900 : 380,
    damping: reducedMotion ? 60 : 26,
    mass: 0.85,
  });

  // Trailing viscous droplet spring for Gooey Drop
  const trailCenterSpring = useSpring(targetCenter, {
    stiffness: reducedMotion ? 900 : 185,
    damping: reducedMotion ? 60 : 22,
    mass: 1.1,
  });

  // Morph Notch center spring
  const notchXSpring = useSpring(targetCenter, {
    stiffness: reducedMotion ? 900 : 320,
    damping: reducedMotion ? 60 : 26,
  });

  // Elastic Worm dual springs (fast leading edge, viscous trailing edge)
  const [wormDirection, setWormDirection] = useState<'right' | 'left'>('right');
  const wormLeftSpring = useSpring(targetLeft, {
    stiffness: reducedMotion ? 900 : wormDirection === 'left' ? 520 : 190,
    damping: reducedMotion ? 60 : wormDirection === 'left' ? 30 : 24,
  });
  const wormRightSpring = useSpring(targetRight, {
    stiffness: reducedMotion ? 900 : wormDirection === 'right' ? 520 : 190,
    damping: reducedMotion ? 60 : wormDirection === 'right' ? 30 : 24,
  });
  const wormWidthTransform = useTransform(
    [wormLeftSpring, wormRightSpring],
    ([l, r]: number[]) => Math.max(24, r - l),
  );

  // Dynamic SVG Morph Notch vector path driven by notchXSpring
  const [notchPath, setNotchPath] = useState('');
  useEffect(() => {
    const buildPath = (cx: number) => {
      const w = barSize.w;
      const h = barSize.h;
      const r = Math.min(35, h / 2);
      const notchHalf = 36;
      const notchDepth = 28;
      const safeCx = Math.max(notchHalf + r * 0.6, Math.min(w - notchHalf - r * 0.6, cx));
      const x1 = safeCx - notchHalf;
      const x2 = safeCx + notchHalf;
      return [
        `M ${r} 0`,
        `L ${x1} 0`,
        `C ${x1 + 14} 0, ${safeCx - 22} ${notchDepth}, ${safeCx} ${notchDepth}`,
        `C ${safeCx + 22} ${notchDepth}, ${x2 - 14} 0, ${x2} 0`,
        `L ${w - r} 0`,
        `Q ${w} 0 ${w} ${r}`,
        `L ${w} ${h - r}`,
        `Q ${w} ${h} ${w - r} ${h}`,
        `L ${r} ${h}`,
        `Q 0 ${h} 0 ${h - r}`,
        `L 0 ${r}`,
        `Q 0 0 ${r} 0`,
        `Z`,
      ].join(' ');
    };

    setNotchPath(buildPath(notchXSpring.get()));
    const unsub = notchXSpring.on('change', (latest) => {
      setNotchPath(buildPath(latest));
    });
    return () => unsub();
  }, [notchXSpring, barSize.w, barSize.h]);

  // Update motion targets whenever activeRect changes
  useEffect(() => {
    const prevIdx = prevIndexRef.current;
    if (prevIdx !== activeIndex) {
      const prevId = items[prevIdx]?.id;
      const prevLeft = prevId && rects[prevId] ? rects[prevId].left : activeRect.left;
      const movingRight = activeRect.left >= prevLeft;
      setWormDirection(movingRight ? 'right' : 'left');
      setJumpSeq((s) => ({
        fromIdx: prevIdx,
        toIdx: activeIndex,
        dirSign: movingRight ? 1 : -1,
        key: s.key + 1,
      }));
      prevIndexRef.current = activeIndex;
    }

    targetCenter.set(activeRect.center);
    targetLeft.set(activeRect.left);
    targetRight.set(activeRect.left + activeRect.width);
  }, [activeRect.center, activeRect.left, activeRect.width, activeIndex, items, rects, targetCenter, targetLeft, targetRight]);

  // Trampoline bar downward recoil compression on landing
  useEffect(() => {
    if (styleMode !== 'trampoline-arc' || reducedMotion || jumpSeq.key === 0) return;
    const timer = window.setTimeout(() => {
      barShellRef.current?.animate(
        [
          { transform: 'translateY(0px) scaleY(1)' },
          { transform: 'translateY(4px) scaleY(0.95)', offset: 0.45 },
          { transform: 'translateY(-1px) scaleY(1.01)', offset: 0.78 },
          { transform: 'translateY(0px) scaleY(1)' },
        ],
        { duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
    }, 260);
    return () => window.clearTimeout(timer);
  }, [jumpSeq.key, styleMode, reducedMotion]);

  // Active orb horizontal offset helpers (48px orb => -24px center offset)
  const orbLeft = useTransform(centerSpring, (c) => c - 24);
  const trailOrbLeft = useTransform(trailCenterSpring, (c) => c - 24);
  const spotLeft = useTransform(centerSpring, (c) => c - 46);

  const resolvedThemeKey: NavTabKey =
    themeKey ?? (activeId in TAB_THEMES ? (activeId as NavTabKey) : 'nav-playground');
  const activeTheme = TAB_THEMES[resolvedThemeKey] || TAB_THEMES['score-sheet'];
  const tabVars = useMemo(() => getTabCssVariables(resolvedThemeKey), [resolvedThemeKey]);
  const isDarkSpotlight = styleMode === 'spotlight-island';

  const hasFloatingOrb =
    styleMode === 'bubble-hop' ||
    styleMode === 'morph-notch' ||
    styleMode === 'trampoline-arc';

  const handleContainerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion || styleMode !== 'mac-dock') return;
    const rect = containerRef.current?.getBoundingClientRect();
    if (rect) {
      setPointerX(e.clientX - rect.left);
    }
  };

  const handleContainerPointerLeave = () => {
    setPointerX(null);
    setHoveredId(null);
    setMagOffsets({});
  };

  const handleButtonMouseMove = (id: T, e: React.MouseEvent<HTMLButtonElement>) => {
    if (reducedMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = ((e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2)) * 3.5;
    const dy = ((e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2)) * 2.5;
    setMagOffsets((prev) => ({ ...prev, [id]: { x: dx, y: dy } }));
  };

  const handleButtonMouseLeave = (id: T) => {
    setMagOffsets((prev) => ({ ...prev, [id]: { x: 0, y: 0 } }));
  };

  const tabSpan = Math.max(1, Math.abs(jumpSeq.toIdx - jumpSeq.fromIdx));
  const trampolinePeak = scrollable ? Math.min(22, 12 + tabSpan * 2.5) : Math.min(34, 18 + tabSpan * 5);

  const activeItem = items[activeIndex];

  return (
    <div
      style={tabVars}
      dir={dir}
      className={`relative select-none ${
        scrollable
          ? 'w-full overflow-x-auto pb-1.5'
          : variant === 'dock'
            ? 'w-full max-w-[440px] mx-auto'
            : 'w-full sm:w-auto max-w-full'
      }`}
    >
      {/* Scoped SVG Filter for Gooey Liquid Metaball Drop */}
      {styleMode === 'gooey-drop' && (
        <svg className="absolute w-0 h-0 pointer-events-none" aria-hidden="true">
          <defs>
            <filter id={gooFilterId}>
              <feGaussianBlur in="SourceGraphic" stdDeviation="7" result="blur" />
              <feColorMatrix
                in="blur"
                mode="matrix"
                values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9"
                result="goo"
              />
              <feComposite in="SourceGraphic" in2="goo" operator="atop" />
            </filter>
          </defs>
        </svg>
      )}

      {/* Capsule Outer Shell */}
      <div
        ref={barShellRef}
        className={`relative transition-colors duration-300 ${
          scrollable ? 'inline-block min-w-full align-top' : ''
        } ${
          hasFloatingOrb
            ? scrollable && styleMode === 'trampoline-arc'
              ? 'pt-[34px]'
              : 'pt-[22px]'
            : scrollable && styleMode === 'mac-dock'
              ? 'pt-4'
              : ''
        }`}
      >
        {/* 1) Bubble Hop / 3) Morph Notch floating 48px orb sitting in the lifted icon slot */}
        {(styleMode === 'bubble-hop' || styleMode === 'morph-notch') && (
          <motion.div
            key={`orb-wrap-${styleMode}`}
            style={{ left: orbLeft, background: 'var(--tab-grad)', boxShadow: '0 10px 26px var(--tab-glow)' }}
            animate={
              reducedMotion
                ? undefined
                : {
                    scaleX: [1, 1.16, 0.92, 1.04, 1],
                    scaleY: [1, 0.86, 1.14, 0.96, 1],
                  }
            }
            transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
            className={`pointer-events-none absolute z-20 w-[48px] h-[48px] rounded-full flex items-center justify-center text-white border-[3px] border-white dark:border-slate-900 ${
              styleMode === 'morph-notch' ? 'top-[2px]' : 'top-0'
            }`}
          >
            <motion.span
              key={`orb-icon-${activeId}`}
              initial={reducedMotion ? false : { scale: 0.65, rotate: dir === 'rtl' ? 18 : -18 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 460, damping: 20 }}
              className="flex items-center justify-center"
            >
              {activeItem?.icon}
            </motion.span>
          </motion.div>
        )}

        {/* 5) Trampoline parabolic arc floating orb */}
        {styleMode === 'trampoline-arc' && (
          <motion.div
            style={{ left: orbLeft, background: 'var(--tab-grad)', boxShadow: '0 12px 28px var(--tab-glow)' }}
            key={`tramp-orb-${jumpSeq.key}`}
            animate={
              reducedMotion
                ? undefined
                : {
                    y: [0, -trampolinePeak, 2, -1, 0],
                    scale: [1, 1.12, 0.92, 1.04, 1],
                  }
            }
            transition={{ duration: 0.46, times: [0, 0.42, 0.72, 0.88, 1], ease: 'easeOut' }}
            className={`pointer-events-none absolute z-20 w-[48px] h-[48px] rounded-full flex items-center justify-center text-white border-[3px] border-white dark:border-slate-900 ${
              scrollable ? 'top-[12px]' : 'top-0'
            }`}
          >
            {activeItem?.icon}
          </motion.div>
        )}

        {/* Inner Measured Track Container */}
        <div
          ref={containerRef}
          onPointerMove={handleContainerPointerMove}
          onPointerLeave={handleContainerPointerLeave}
          className={`relative flex items-center gap-1.5 px-2.5 py-1.5 ${
            scrollable ? 'w-max min-w-full justify-start' : 'justify-between'
          } ${
            styleMode === 'morph-notch'
              ? 'bg-transparent'
              : isDarkSpotlight
                ? 'rounded-full bg-[#0B1120] border border-slate-800 shadow-[0_18px_40px_rgba(2,6,23,0.45)]'
                : 'rounded-full bg-white/95 dark:bg-[#171E31]/95 backdrop-blur-xl border border-slate-200/80 dark:border-slate-800 shadow-[0_12px_36px_rgba(20,29,64,0.08)]'
          }`}
        >
          {/* Style 3: Morphing Cutout Notch SVG Vector Bar */}
          {styleMode === 'morph-notch' && notchPath && (
            <svg
              width={barSize.w}
              height={barSize.h}
              viewBox={`0 0 ${barSize.w} ${barSize.h}`}
              className="absolute inset-0 w-full h-full pointer-events-none drop-shadow-[0_10px_28px_rgba(20,29,64,0.08)]"
              aria-hidden="true"
            >
              <path
                d={notchPath}
                className="fill-white dark:fill-[#171E31] stroke-slate-200/80 dark:stroke-slate-800"
                strokeWidth="1.2"
              />
            </svg>
          )}

          {/* Style 1 & 5: Soft tinted pill base capsule */}
          {(styleMode === 'bubble-hop' || styleMode === 'trampoline-arc') && (
            <motion.div
              style={{
                left: activeRect.left,
                width: activeRect.width,
                background: 'var(--tab-color-soft)',
              }}
              animate={{ left: activeRect.left, width: activeRect.width }}
              transition={
                reducedMotion
                  ? { duration: 0 }
                  : { type: 'spring', stiffness: 380, damping: 28 }
              }
              className="absolute top-1.5 bottom-1.5 rounded-full pointer-events-none"
              aria-hidden="true"
            />
          )}

          {/* Style 2: Gooey Liquid Metaball Drop Filtered Layer */}
          {styleMode === 'gooey-drop' && (
            <div
              className="absolute inset-0 pointer-events-none overflow-hidden rounded-full"
              style={{ filter: `url(#${gooFilterId})` }}
              aria-hidden="true"
            >
              {/* Leading active liquid pill */}
              <motion.div
                animate={{
                  left: activeRect.left + 2,
                  width: Math.max(48, activeRect.width - 4),
                }}
                transition={
                  reducedMotion
                    ? { duration: 0 }
                    : { type: 'spring', stiffness: 420, damping: 28 }
                }
                style={{ background: 'var(--tab-grad)' }}
                className="absolute top-1.5 bottom-1.5 rounded-full"
              />
              {/* Lagging metaball droplet creating viscous bridge */}
              <motion.div
                style={{ left: trailOrbLeft, background: 'var(--tab-grad)' }}
                className="absolute top-2.5 bottom-2.5 w-[48px] rounded-full"
              />
            </div>
          )}

          {/* Style 4: Wave Dock active gradient badge */}
          {styleMode === 'mac-dock' && (
            <motion.div
              animate={{
                left: activeRect.left,
                width: activeRect.width,
              }}
              transition={
                reducedMotion
                  ? { duration: 0 }
                  : { type: 'spring', stiffness: 390, damping: 28 }
              }
              style={{ background: 'var(--tab-grad)', boxShadow: '0 8px 22px var(--tab-glow)' }}
              className="absolute top-1.5 bottom-1.5 rounded-full pointer-events-none"
              aria-hidden="true"
            />
          )}

          {/* Style 6: 3D Flipping Medallion */}
          {styleMode === 'coin-flip-3d' && (
            <div
              className="absolute inset-0 pointer-events-none"
              style={{ perspective: '800px' }}
              aria-hidden="true"
            >
              <motion.div
                animate={{
                  left: activeRect.left,
                  width: activeRect.width,
                }}
                transition={
                  reducedMotion
                    ? { duration: 0 }
                    : { type: 'spring', stiffness: 360, damping: 26 }
                }
                className="absolute top-1.5 bottom-1.5"
              >
                <motion.div
                  key={`coin-${jumpSeq.key}`}
                  initial={reducedMotion ? false : { rotateY: 0 }}
                  animate={{ rotateY: 360 * jumpSeq.dirSign }}
                  transition={{ duration: 0.56, ease: [0.22, 1, 0.36, 1] }}
                  style={{
                    background: 'var(--tab-grad)',
                    boxShadow: '0 8px 24px var(--tab-glow)',
                    transformStyle: 'preserve-3d',
                  }}
                  className="relative w-full h-full rounded-full overflow-hidden"
                >
                  {/* Diagonal white specular sheen flash */}
                  <motion.div
                    key={`sheen-${jumpSeq.key}`}
                    initial={{ x: '-140%' }}
                    animate={{ x: '220%' }}
                    transition={{ duration: 0.52, ease: 'easeInOut' }}
                    className="absolute inset-y-0 w-1/2 -skew-x-25 bg-gradient-to-r from-transparent via-white/55 to-transparent"
                  />
                </motion.div>
              </motion.div>
            </div>
          )}

          {/* Style 7: Elastic Stretch Pill (dual-spring leading + trailing edges) */}
          {styleMode === 'elastic-worm' && (
            <motion.div
              style={{
                left: wormLeftSpring,
                width: wormWidthTransform,
                background: 'var(--tab-grad)',
                boxShadow: '0 8px 22px var(--tab-glow)',
              }}
              className="absolute top-1.5 bottom-1.5 rounded-full pointer-events-none"
              aria-hidden="true"
            />
          )}

          {/* Style 8: Spotlight Cone Beam */}
          {styleMode === 'spotlight-island' && (
            <motion.div
              style={{ left: spotLeft }}
              className="absolute top-0 bottom-0 w-[92px] pointer-events-none flex flex-col items-center"
              aria-hidden="true"
            >
              {/* Neon top emitter bar */}
              <div
                className="w-12 h-[3.5px] rounded-full"
                style={{
                  background: 'var(--tab-grad)',
                  boxShadow: '0 0 12px var(--tab-color), 0 2px 10px var(--tab-glow)',
                }}
              />
              {/* Soft volumetric polygon light cone */}
              <div
                className="w-full flex-1 opacity-40"
                style={{
                  clipPath: 'polygon(22% 0%, 78% 0%, 100% 100%, 0% 100%)',
                  background: `linear-gradient(180deg, ${activeTheme.color} 0%, transparent 95%)`,
                }}
              />
            </motion.div>
          )}

          {/* Tab Buttons (Stacked vertical capsule layout: icon top, label bottom) */}
          <LayoutGroup id={`nav-group-${uid}`}>
            {items.map((item) => {
              const isActive = item.id === activeId;
              const isHovered = hoveredId === item.id;
              const myRect = rects[item.id];
              const mag = magOffsets[item.id] || { x: 0, y: 0 };

              // Cosine-wave magnification for mac-dock
              let dockScale = 1;
              let dockLift = 0;
              if (styleMode === 'mac-dock' && pointerX !== null && myRect && !reducedMotion) {
                const dist = Math.abs(pointerX - myRect.center);
                const maxDist = 115;
                if (dist < maxDist) {
                  const factor = Math.cos((dist / maxDist) * (Math.PI / 2));
                  dockScale = 1 + factor * 0.28;
                  dockLift = -factor * 8;
                }
              }

              const hasSolidActiveBg =
                styleMode === 'gooey-drop' ||
                styleMode === 'mac-dock' ||
                styleMode === 'coin-flip-3d' ||
                styleMode === 'elastic-worm';

              const textClass = isDarkSpotlight
                ? isActive
                  ? 'text-white drop-shadow-[0_0_8px_rgba(255,255,255,0.65)]'
                  : 'text-slate-400 hover:text-slate-200'
                : isActive
                  ? hasSolidActiveBg
                    ? 'text-white'
                    : 'text-[#0F172A] dark:text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#0F172A] dark:hover:text-white';

              return (
                <motion.button
                  key={item.id}
                  ref={(el) => {
                    itemRefs.current[item.id] = el;
                  }}
                  type="button"
                  onClick={() => onSelect(item.id)}
                  onMouseEnter={() => setHoveredId(item.id)}
                  onMouseMove={(e) => handleButtonMouseMove(item.id, e)}
                  onMouseLeave={() => {
                    handleButtonMouseLeave(item.id);
                    setHoveredId(null);
                  }}
                  whileTap={{ scale: reducedMotion ? 1 : 0.94 }}
                  animate={{
                    x: mag.x,
                    y: styleMode === 'mac-dock' ? dockLift : mag.y,
                    scale: styleMode === 'mac-dock' ? dockScale : 1,
                  }}
                  transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                  className={`relative z-10 h-[58px] shrink-0 px-4 sm:px-5 pt-2.5 pb-2 rounded-full flex flex-col items-center justify-between text-[11px] sm:text-xs font-extrabold whitespace-nowrap cursor-pointer transition-colors ${textClass}`}
                >
                  {/* Shared-layout hover glow pill */}
                  {isHovered && !isActive && (
                    <motion.span
                      layoutId={`${uid}-hover-glow`}
                      transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                      style={{
                        background: isDarkSpotlight
                          ? 'rgba(255,255,255,0.08)'
                          : 'var(--tab-tint)',
                      }}
                      className="absolute inset-0 rounded-full pointer-events-none"
                      aria-hidden="true"
                    />
                  )}

                  {/* Top icon slot (keeps h-5 spacer when lifted into floating orb so bottom text aligns cleanly) */}
                  <motion.span
                    animate={
                      isActive && !reducedMotion
                        ? { y: hasFloatingOrb ? -4 : -1, scale: hasFloatingOrb ? 0.85 : 1.08 }
                        : { y: 0, scale: 1 }
                    }
                    transition={{ type: 'spring', stiffness: 420, damping: 20 }}
                    className={`relative h-5 flex items-center justify-center shrink-0 ${
                      hasFloatingOrb && isActive ? 'opacity-0 pointer-events-none' : 'opacity-100'
                    }`}
                  >
                    {item.icon}
                  </motion.span>

                  {/* Bottom single-line label + optional lock indicator */}
                  <span
                    style={{
                      color: isActive && hasFloatingOrb ? 'var(--tab-color)' : undefined,
                    }}
                    className="relative inline-flex items-center justify-center gap-1 leading-none truncate"
                  >
                    <span>{item.label}</span>
                    {item.locked && (
                      <span
                        className={`inline-flex items-center justify-center w-3.5 h-3.5 rounded-full text-[9px] shrink-0 ${
                          isActive && hasSolidActiveBg
                            ? 'bg-white/25 text-white'
                            : isDarkSpotlight
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-300'
                        }`}
                        title={tr("محمي برمز الإدارة")}
                      >
                        <Lock className="w-2.5 h-2.5" />
                      </span>
                    )}
                  </span>
                </motion.button>
              );
            })}
          </LayoutGroup>
        </div>
      </div>
    </div>
  );
}
