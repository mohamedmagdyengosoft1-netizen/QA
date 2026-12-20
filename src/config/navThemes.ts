import type React from 'react';

export type NavAnimationStyle =
  | 'bubble-hop'
  | 'gooey-drop'
  | 'morph-notch'
  | 'mac-dock'
  | 'trampoline-arc'
  | 'coin-flip-3d'
  | 'elastic-worm'
  | 'spotlight-island';

export type NavTabKey = 'score-sheet' | 'dashboard' | 'nav-playground' | 'admin-panel';

export interface TabThemeSpec {
  id: NavTabKey;
  labelAr: string;
  labelEn: string;
  color: string;
  colorDark: string;
  grad: string;
  soft: string;
  tint: string;
  glow: string;
}

export const TAB_THEMES: Record<NavTabKey, TabThemeSpec> = {
  'score-sheet': {
    id: 'score-sheet',
    labelAr: 'شيت التقييم',
    labelEn: 'Score Sheet',
    color: '#14B8A6',
    colorDark: '#0EA5E9',
    grad: 'linear-gradient(135deg, #14B8A6 0%, #0EA5E9 100%)',
    soft: 'rgba(20, 184, 166, 0.14)',
    tint: 'rgba(20, 184, 166, 0.08)',
    glow: 'rgba(14, 165, 233, 0.34)',
  },
  dashboard: {
    id: 'dashboard',
    labelAr: 'لوحة التحليل',
    labelEn: 'Analysis',
    color: '#8B5CF6',
    colorDark: '#EC4899',
    grad: 'linear-gradient(135deg, #8B5CF6 0%, #EC4899 100%)',
    soft: 'rgba(139, 92, 246, 0.14)',
    tint: 'rgba(139, 92, 246, 0.08)',
    glow: 'rgba(236, 72, 153, 0.34)',
  },
  'nav-playground': {
    id: 'nav-playground',
    labelAr: 'استوديو الحركات',
    labelEn: 'Style Studio',
    color: '#2563EB',
    colorDark: '#06B6D4',
    grad: 'linear-gradient(135deg, #2563EB 0%, #06B6D4 100%)',
    soft: 'rgba(37, 99, 235, 0.14)',
    tint: 'rgba(37, 99, 235, 0.08)',
    glow: 'rgba(6, 182, 212, 0.34)',
  },
  'admin-panel': {
    id: 'admin-panel',
    labelAr: 'لوحة الإدارة',
    labelEn: 'Admin Panel',
    color: '#F59E0B',
    colorDark: '#EF4444',
    grad: 'linear-gradient(135deg, #F59E0B 0%, #EF4444 100%)',
    soft: 'rgba(245, 158, 11, 0.14)',
    tint: 'rgba(245, 158, 11, 0.08)',
    glow: 'rgba(239, 68, 68, 0.34)',
  },
};

export function getTabCssVariables(tabId: NavTabKey): React.CSSProperties {
  const t = TAB_THEMES[tabId] || TAB_THEMES['score-sheet'];
  return {
    '--tab-color': t.color,
    '--tab-color-dark': t.colorDark,
    '--tab-grad': t.grad,
    '--tab-color-soft': t.soft,
    '--tab-tint': t.tint,
    '--tab-glow': t.glow,
  } as React.CSSProperties;
}

export interface NavStyleMeta {
  id: NavAnimationStyle;
  titleAr: string;
  titleEn: string;
  subtitle: string;
  descriptionAr: string;
  descriptionEn: string;
}

export const NAV_ANIMATION_STYLES: NavStyleMeta[] = [
  {
    id: 'bubble-hop',
    titleAr: 'الفقاعة المطاطية القافزة',
    titleEn: 'Elastic Hopping Bubble',
    subtitle: 'bubble-hop',
    descriptionAr: 'كرة متدرجة مرفوعة 54px تطفو فوق التبويب النشط مع انضغاط وتمدد مرن للأيقونة.',
    descriptionEn: 'Lifted 54px gradient orb floating above the active slot with squash-and-stretch icon pop.',
  },
  {
    id: 'gooey-drop',
    titleAr: 'القطرة السائلة المتماسكة',
    titleEn: 'Gooey Liquid Metaball Drop',
    subtitle: 'gooey-drop',
    descriptionAr: 'فلتر SVG ضبابي مع مصفوفة ألفا يصنع جسراً سائلاً لزجاً يتمدد ويلتحم بين التبويبات.',
    descriptionEn: 'Scoped SVG Gaussian blur + alpha threshold filter creating a viscous liquid bridge between tabs.',
  },
  {
    id: 'morph-notch',
    titleAr: 'الشريط المنحوت المتحرك',
    titleEn: 'Morphing Cutout Notch Bar',
    subtitle: 'morph-notch',
    descriptionAr: 'مسار SVG ديناميكي مدفوع بنوابض فيزيائية ينحت تجويفاً مقعراً ينزلق تحت الكرة العائمة.',
    descriptionEn: 'Spring-driven SVG vector path that carves and slides a concave U-cradle beneath the floating orb.',
  },
  {
    id: 'mac-dock',
    titleAr: 'تكبير الموجة المتدرج',
    titleEn: 'Wave Dock Magnification',
    subtitle: 'mac-dock',
    descriptionAr: 'حساب موجة جيب التمام لقرب المؤشر يرفع ويكبّر الأيقونات المجاورة بسلاسة.',
    descriptionEn: 'Cosine-wave pointer proximity smoothly magnifies and lifts hovered and neighboring icons.',
  },
  {
    id: 'trampoline-arc',
    titleAr: 'القفزة المكافئة المرنة',
    titleEn: 'Parabolic Trampoline Hop',
    subtitle: 'trampoline-arc',
    descriptionAr: 'يقذف الكرة والأيقونة في قوس مكافئ يرتفع حسب المسافة مع ارتداد ضاغط للشريط عند الهبوط.',
    descriptionEn: 'Launches the orb along a curved parabolic arc with downward bar recoil compression on landing.',
  },
  {
    id: 'coin-flip-3d',
    titleAr: 'الميدالية الدوارة ثلاثية الأبعاد',
    titleEn: '3D Flipping Medallion',
    subtitle: 'coin-flip-3d',
    descriptionAr: 'دوران 360° حول المحور Y في الفضاء ثلاثي الأبعاد باتجاه الحركة مع وميض لامع مائل.',
    descriptionEn: '360° Y-axis 3D perspective flip matching travel direction with a diagonal specular sheen flash.',
  },
  {
    id: 'elastic-worm',
    titleAr: 'الكبسولة المطاطية الممتدة',
    titleEn: 'Elastic Stretch Pill',
    subtitle: 'elastic-worm',
    descriptionAr: 'نابضان أفقيان (حافة أمامية سريعة وحافة خلفية لزجة) يمددان الكبسولة ثم يشدانها للمكان النشط.',
    descriptionEn: 'Dual-spring horizontal capsule (fast leading edge + viscous trailing edge) stretching across slots.',
  },
  {
    id: 'spotlight-island',
    titleAr: 'شعاع الكشاف الداكن',
    titleEn: 'Spotlight Cone Beam',
    subtitle: 'spotlight-island',
    descriptionAr: 'كبسولة داكنة أنيقة ينزلق فيها شريط إضاءة علوي مع مخروط ضوء ناعم فوق التبويب النشط.',
    descriptionEn: 'Sleek dark obsidian capsule with a neon top emitter bar and volumetric light cone above the active tab.',
  },
];
