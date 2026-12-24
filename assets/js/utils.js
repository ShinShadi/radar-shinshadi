import { CATEGORY_META, POSTER_THEMES } from './constants.js';

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Defense-in-depth display sanitizer: guarantees zero raw URLs, HTML tags, or broken RSS links ever render in Arabic copy
export function sanitizeDisplayText(str) {
  return String(str ?? '')
    .replace(/<\/?[a-zA-Z\u0600-\u06FF][^>]{0,500}>/g, ' ')
    .replace(/<[a-zA-Z\u0600-\u06FF]+\s+(?:href|src|target|rel|width|height)\s*=[\s\S]*$/gi, ' ')
    .replace(/\bhttps?:\/\/[^\s"'<>)\]]+/gi, '')
    .replace(/\bwww\.[a-z0-9.-]+\.[a-z]{2,}[^\s"'<>)\]]*/gi, '')
    .replace(/\bCBMi[A-Za-z0-9_-]{16,}(?:\?oc=\d+)?/g, '')
    .replace(/\b(?:target|rel|href|src)\s*=\s*["'][^"']*["']/gi, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\[…\]|\[\.\.\.\]/g, '…')
    .replace(/\s+/g, ' ')
    .trim();
}

export function escapeClean(str) {
  return escapeHtml(sanitizeDisplayText(str));
}

// Isolate Latin/English titles & product codes inside Arabic prose using <bdi dir="ltr">
// Prevents bidirectional punctuation scrambling on game/GPU names (e.g. GTA VI, RTX 5090, PS5 Pro)
export function formatBidiHtml(str) {
  const clean = sanitizeDisplayText(str);
  if (!clean) return '';
  const hasArabic = /[\u0600-\u06FF]/.test(clean);
  if (!hasArabic) return escapeHtml(clean);

  const latinSpanRe = /[A-Za-z][A-Za-z0-9&'’:+./|-]*(?:\s+[A-Za-z0-9][A-Za-z0-9&'’:+./|-]*)*/g;
  let out = '';
  let lastIdx = 0;
  let match;
  while ((match = latinSpanRe.exec(clean)) !== null) {
    const start = match.index;
    const raw = match[0];
    if (start > lastIdx) {
      out += escapeHtml(clean.slice(lastIdx, start));
    }
    // Preserve trailing punctuation outside <bdi>
    const trimmed = raw.replace(/[:.,;!?]+$/, '');
    const trailing = raw.slice(trimmed.length);
    if (trimmed.length >= 2) {
      out += `<bdi dir="ltr" class="bidi-en">${escapeHtml(trimmed)}</bdi>${escapeHtml(trailing)}`;
    } else {
      out += escapeHtml(raw);
    }
    lastIdx = start + raw.length;
  }
  if (lastIdx < clean.length) {
    out += escapeHtml(clean.slice(lastIdx));
  }
  return out;
}

export function safeGetStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function safeSetStorage(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // Ignore storage quota issues
  }
}

export function getArticleHotScore(a) {
  if (typeof a.hotScore === 'number' && Number.isFinite(a.hotScore)) {
    return a.hotScore;
  }
  const ts = new Date(a.latestPublishedAt || a.publishedAt || a.date || Date.now()).getTime();
  const ageHours = Math.max(0, (Date.now() - (Number.isFinite(ts) ? ts : Date.now())) / 3600000);
  const sourceCount = Math.max(1, a.sourceCount || 1 + (a.clusterSources?.length || 0));
  const freshness = 1.5 * Math.pow(0.5, ageHours / 10);
  const consensus = sourceCount * Math.pow(0.5, ageHours / 36);
  const multiBoost = sourceCount >= 2 ? 0.35 + Math.min(0.45, (sourceCount - 2) * 0.15) : 0;
  return freshness + consensus + multiBoost;
}

export function formatSourceCountLabel(count) {
  if (count <= 1) return '';
  if (count === 2) return 'مصدران';
  if (count <= 10) return `${count} مصادر`;
  return `${count} مصدراً`;
}

export function formatScoreDisplay(a) {
  if (a.score === null || a.score === undefined) return '';
  if (a.scoreScale === '%') return `${a.score}%`;
  if (a.scoreScale === '10') return `${a.score}/10`;
  return `${a.score}/100`;
}

export function getScorePercent(a) {
  if (a.score === null || a.score === undefined) return 0;
  if (a.scoreScale === '10') return Math.min(100, Math.round(a.score * 10));
  return Math.min(100, Math.round(a.score));
}

// Pure CSS conic-gradient circular score ring
export function buildScoreRingHtml(scoreDisplay, scorePct, { large = false, label = '' } = {}) {
  const pct = Math.max(0, Math.min(100, Number(scorePct) || 0));
  const ringColor = pct >= 80 ? '#CCFF00' : pct >= 65 ? '#00E5FF' : '#FF2A4B';
  const textCls =
    pct >= 80
      ? 'text-slate-950 dark:text-volt'
      : pct >= 65
        ? 'text-sky-700 dark:text-signal'
        : 'text-crimson';
  const ringCls = large ? 'score-ring score-ring-lg' : 'score-ring';
  const valSize = large ? 'text-xl' : 'text-base';
  const raw = String(scoreDisplay || '');
  const parts = raw.split('/');
  const mainVal = parts[0] || raw;
  const subScale = parts[1] ? `/${parts[1]}` : '';

  return `
    <div class="${ringCls}" style="--pct:${pct}%;--ring-color:${ringColor};" title="${escapeClean(label || scoreDisplay)}">
      <div class="score-ring-inner bg-white dark:bg-[#080A0F]">
        <span dir="ltr" class="font-mono ${valSize} font-black leading-none ${textCls}">${escapeHtml(mainVal)}</span>
        ${subScale ? `<span dir="ltr" class="font-mono text-[9px] font-bold text-slate-400 leading-none mt-0.5">${escapeHtml(subScale)}</span>` : ''}
      </div>
    </div>
  `;
}

// 48-hour Tactical Radar ECG Heartbeat SVG Waveform
export function buildRadarWaveSvg(pulseBins, accentColor = '#CCFF00') {
  const bins = Array.isArray(pulseBins) && pulseBins.length === 48 ? pulseBins : new Array(48).fill(0);
  const top = Math.max(2, ...bins);
  const baseY = 30;
  const step = 10;
  let d = `M 0 ${baseY}`;

  for (let h = 0; h < 48; h += 1) {
    const x = h * step;
    const val = bins[h] || 0;
    if (val <= 0) {
      d += ` L ${x + step} ${baseY}`;
    } else {
      const amp = 0.28 + 0.72 * (val / top);
      const peakUp = Math.round(22 * amp);
      const peakDown = Math.round(7 * amp);
      d += ` L ${x + 2} ${baseY}`;
      d += ` L ${x + 3.5} ${baseY + Math.round(3 * amp)}`;
      d += ` L ${x + 5.2} ${baseY - peakUp}`;
      d += ` L ${x + 7.2} ${baseY + peakDown}`;
      d += ` L ${x + 8.6} ${baseY}`;
      d += ` L ${x + step} ${baseY}`;
    }
  }

  return `
    <svg viewBox="0 0 480 44" preserveAspectRatio="none" class="radar-wave-svg" aria-hidden="true">
      <path d="${d}" fill="none" stroke="${escapeHtml(accentColor)}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  `;
}

export function hasExternalImage(imgUrl) {
  return Boolean(imgUrl && /^https?:\/\//i.test(imgUrl));
}

// Tactical Typographic Poster fallback (centered away from card overlay badges so text never collides)
export function buildTacticalPosterHtml(title, category = 'gaming', source = '', { compact = false } = {}) {
  const theme = POSTER_THEMES[category] || POSTER_THEMES.all;
  const meta = CATEGORY_META[category] || CATEGORY_META.all;
  const monogram = sanitizeDisplayText(source || meta.code)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  if (compact) {
    return `
      <div class="tactical-poster w-full h-full flex flex-col items-center justify-center p-1.5 overflow-hidden select-none text-center"
        style="--poster-from:${theme.from};--poster-to:${theme.to};--poster-glow:${theme.glow};">
        <span dir="ltr" class="relative z-10 font-mono text-sm font-black tracking-tight" style="color:${theme.accent}">${escapeHtml(monogram || meta.code.slice(0, 3))}</span>
      </div>
    `;
  }

  return `
    <div class="tactical-poster w-full h-full flex flex-col items-start justify-center px-5 pt-12 pb-9 overflow-hidden select-none"
      style="--poster-from:${theme.from};--poster-to:${theme.to};--poster-glow:${theme.glow};">
      <div class="relative z-10 space-y-2 max-w-[92%]">
        <div class="flex items-center gap-2">
          <span class="w-5 h-[2px]" style="background:${theme.accent}"></span>
          <span dir="ltr" class="font-mono text-[10px] font-black tracking-widest opacity-85" style="color:${theme.accent}">${escapeHtml(meta.code)}</span>
        </div>
        <div class="font-black text-base sm:text-lg leading-snug text-white line-clamp-2">${formatBidiHtml(title)}</div>
      </div>
    </div>
  `;
}

export function articleMatchesTopic(article, topicKey, topicLabel) {
  if (!article || article.category === 'reviews') return false;
  if (Array.isArray(article.topics) && article.topics.some((t) => t.key === topicKey)) {
    return true;
  }
  const needle = String(topicLabel || topicKey || '').trim().toLowerCase();
  if (!needle || needle.length < 2) return false;
  const hay = `${article.title || ''} ${article.originalTitle || ''} ${article.excerpt || ''} ${(article.tags || []).join(' ')}`.toLowerCase();
  return hay.includes(needle);
}
