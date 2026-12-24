import {
  AUTO_REFRESH_MS,
  CATEGORY_IMAGES,
  CATEGORY_META,
  DEALS_CACHE_TTL_MS,
  DEFAULT_ARTICLES,
  PLATFORM_STYLE,
  REVIEWS_LIVE_REFRESH_MS,
  STORAGE_KEYS,
  SUB_FILTERS,
} from './constants.js';
import {
  buildScoreRingHtml,
  escapeClean,
  escapeHtml,
  formatBidiHtml,
  formatScoreDisplay,
  formatSourceCountLabel,
  getArticleHotScore,
  getScorePercent,
  safeGetStorage,
  safeSetStorage,
  sanitizeDisplayText,
} from './utils.js';
import {
  getFollowedUnreadArticles,
  renderBandedFeedHtml,
  renderCardMediaHtml,
  renderDealsView,
  renderMyRadarView,
  renderSourcesModalContent,
} from './views.js';

const savedUserArticles = safeGetStorage(STORAGE_KEYS.userArticles, []);
const cachedArticles = safeGetStorage(STORAGE_KEYS.articles, DEFAULT_ARTICLES);
const cachedReleases = safeGetStorage(STORAGE_KEYS.releases, []);
const cachedDeals = safeGetStorage(STORAGE_KEYS.deals, { updatedAt: 0, deals: [] });
const cachedTrending = safeGetStorage(STORAGE_KEYS.trendingTopics, []);
const cachedSourcesStatus = safeGetStorage(STORAGE_KEYS.sourcesStatus, []);
const savedSortBy = safeGetStorage(STORAGE_KEYS.sortBy, 'hot');

const state = {
  userArticles: Array.isArray(savedUserArticles) ? savedUserArticles : [],
  articles: Array.isArray(cachedArticles) && cachedArticles.length ? cachedArticles : [...DEFAULT_ARTICLES],
  releases: Array.isArray(cachedReleases) ? cachedReleases : [],
  deals: Array.isArray(cachedDeals?.deals) ? cachedDeals.deals : [],
  dealsUpdatedAt: cachedDeals?.updatedAt || 0,
  trendingTopics: Array.isArray(cachedTrending) ? cachedTrending : [],
  sourcesStatus: Array.isArray(cachedSourcesStatus) ? cachedSourcesStatus : [],
  bookmarks: safeGetStorage(STORAGE_KEYS.bookmarks, []),
  readIds: safeGetStorage(STORAGE_KEYS.readIds, []),
  mutedSources: safeGetStorage(STORAGE_KEYS.mutedSources, []),
  followedTopics: safeGetStorage(STORAGE_KEYS.followedTopics, []),
  hideRead: Boolean(safeGetStorage(STORAGE_KEYS.hideRead, false)),
  shareCounts: safeGetStorage(STORAGE_KEYS.shares, {}),
  readerScale: safeGetStorage(STORAGE_KEYS.readerScale, 'md'),
  theme: safeGetStorage(STORAGE_KEYS.theme, 'dark'),
  activeCategory: 'all',
  activeSubFilter: 'all',
  searchQuery: '',
  sortBy: ['hot', 'newest', 'score', 'shared'].includes(savedSortBy) ? savedSortBy : 'hot',
  showBookmarksOnly: false,
  selectedArticleId: null,
  shareModalArticleId: null,
  sharePlatform: 'x',
  isRefreshing: false,
  isRefreshingDeals: false,
  lastUpdatedAt: null,
  sourcesOk: null,
  sourcesTotal: null,
  clusteredCount: 0,
  multiSourceStories: 0,
  nextRefreshAt: Date.now() + AUTO_REFRESH_MS,
  // Reviews & Releases state
  isRefreshingReviews: false,
  reviewsLastUpdatedAt: null,
  nextReviewsRefreshAt: Date.now() + REVIEWS_LIVE_REFRESH_MS,
  reviewsPageView: 'both',
  releaseMediaFilter: 'all',
  reviewSortField: 'date',
  reviewSortDir: 'desc',
  freshlyArrivedReviewIds: new Set(),
  // Deals state
  dealsFilter: 'all',
  dealsSort: 'rating',
};

function applyTheme(theme) {
  const html = document.documentElement;
  if (theme === 'dark') {
    html.classList.add('dark');
  } else {
    html.classList.remove('dark');
  }
  state.theme = theme;
  safeSetStorage(STORAGE_KEYS.theme, theme);
}

function getShareCount(article) {
  return (article.shares || 0) + (state.shareCounts[article.id] || 0);
}

function incrementShareCount(articleId) {
  state.shareCounts[articleId] = (state.shareCounts[articleId] || 0) + 1;
  safeSetStorage(STORAGE_KEYS.shares, state.shareCounts);
  renderAll();
}

function markArticleRead(articleId) {
  if (!articleId) return;
  if (state.readIds.includes(articleId)) return;
  state.readIds.unshift(articleId);
  if (state.readIds.length > 800) {
    state.readIds = state.readIds.slice(0, 800);
  }
  safeSetStorage(STORAGE_KEYS.readIds, state.readIds);
}

function isArticleRead(articleId) {
  return state.readIds.includes(articleId);
}

function toggleFollowTopic(key, label, category = 'gaming') {
  const cleanKey = String(key || '').trim().toLowerCase();
  const cleanLabel = String(label || key || '').trim();
  if (!cleanKey || !cleanLabel) return;
  const idx = state.followedTopics.findIndex((t) => t.key === cleanKey);
  if (idx === -1) {
    state.followedTopics.unshift({ key: cleanKey, label: cleanLabel, category, at: Date.now() });
    showToast(`تمت إضافة «${cleanLabel}» إلى رادارك`);
  } else {
    state.followedTopics.splice(idx, 1);
    showToast(`تم إلغاء رصد «${cleanLabel}»`);
  }
  safeSetStorage(STORAGE_KEYS.followedTopics, state.followedTopics);
  renderAll();
}

function toggleMuteSource(sourceName) {
  if (!sourceName) return;
  const lower = sourceName.toLowerCase();
  const idx = state.mutedSources.findIndex((s) => s.toLowerCase() === lower);
  if (idx === -1) {
    state.mutedSources.push(sourceName);
    showToast(`تم كتم المصدر: ${sourceName}`);
  } else {
    state.mutedSources.splice(idx, 1);
    showToast(`تمت إعادة تفعيل المصدر: ${sourceName}`);
  }
  safeSetStorage(STORAGE_KEYS.mutedSources, state.mutedSources);
  renderAll();
  const modal = document.getElementById('sourcesModal');
  if (modal && !modal.classList.contains('hidden')) {
    renderSourcesModalContent(document.getElementById('sourcesModalContent'), state);
  }
}

function getArticleUrl(article) {
  if (article.sourceUrl) return article.sourceUrl;
  const origin =
    window.location && window.location.origin && window.location.origin !== 'null'
      ? window.location.origin
      : 'https://shinshadi-radar.vercel.app';
  return `${origin}/#article=${encodeURIComponent(article.id)}`;
}

function buildDefaultShareText(article, platform) {
  const catMeta = CATEGORY_META[article.category] || CATEGORY_META.all;
  const catTag = catMeta.hashtag || '#ShinShadi_Radar';
  const url = getArticleUrl(article);
  const scoreText = formatScoreDisplay(article);
  const cleanTitle = sanitizeDisplayText(article.title);
  const cleanExcerpt = sanitizeDisplayText(article.excerpt);
  const headerScore = scoreText
    ? `⭐ تقييم ${article.source || ''}: ${scoreText}${article.verdict ? ` (${sanitizeDisplayText(article.verdict)})` : ''}\n`
    : '';

  if (platform === 'x') {
    return `📡 ${cleanTitle}\n${headerScore}\n${cleanExcerpt}\n\n${catTag} #ShinShadi_Radar\n${url}`;
  }
  return `*📡 ShinShadi Radar | ${catMeta.label}*\n${headerScore}*${cleanTitle}*\n\n${cleanExcerpt}\n\n🔗 التفاصيل: ${url}`;
}

function showToast(msg) {
  const toast = document.getElementById('toast');
  const toastMsg = document.getElementById('toastMsg');
  if (!toast || !toastMsg) return;
  toastMsg.textContent = msg;
  toast.classList.remove('hidden');
  toast.classList.add('flex');
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => {
    toast.classList.add('hidden');
    toast.classList.remove('flex');
  }, 2600);
}

function copyTextToClipboard(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard
      .writeText(text)
      .then(() => showToast('تم نسخ نص المشاركة بنجاح!'))
      .catch(() => fallbackCopy(text));
  } else {
    fallbackCopy(text);
  }
}

function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
    showToast('تم نسخ نص المشاركة بنجاح!');
  } catch {
    showToast('تعذر النسخ التلقائي');
  }
  document.body.removeChild(ta);
}

function syncSortControls() {
  const sortEl = document.getElementById('sortSelect');
  if (sortEl && sortEl.value !== state.sortBy) {
    sortEl.value = state.sortBy;
  }
  const quickGroup = document.getElementById('quickSortGroup');
  if (!quickGroup) return;
  const hideQuick =
    (state.activeCategory === 'reviews' && !state.showBookmarksOnly) ||
    state.activeCategory === 'myradar' ||
    state.activeCategory === 'deals';
  quickGroup.classList.toggle('hidden', hideQuick);
  quickGroup.querySelectorAll('[data-quick-sort]').forEach((btn) => {
    const mode = btn.getAttribute('data-quick-sort');
    const active = state.sortBy === mode;
    btn.className = active
      ? 'px-2.5 py-1 text-[11px] font-black transition cursor-pointer bg-slate-950 text-volt dark:bg-volt dark:text-obsidian'
      : 'px-2.5 py-1 text-[11px] font-bold transition cursor-pointer text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-volt';
  });

  const hideReadBtn = document.getElementById('hideReadToggleBtn');
  if (hideReadBtn) {
    hideReadBtn.classList.toggle('hidden', hideQuick);
    hideReadBtn.className = `px-2.5 py-1 text-[11px] font-extrabold border transition cursor-pointer ${
      state.hideRead
        ? 'bg-signal text-obsidian border-signal'
        : 'bg-white dark:bg-carbon text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:border-signal'
    }`;
    hideReadBtn.textContent = state.hideRead ? 'المقروء مخفي ✓' : 'إخفاء المقروء';
  }
}

function getFilteredArticles() {
  const mutedSet = new Set((state.mutedSources || []).map((s) => s.toLowerCase()));
  let list = state.articles.filter((a) => !a.source || !mutedSet.has(a.source.toLowerCase()));

  if (!state.showBookmarksOnly) {
    if (state.activeCategory === 'all') {
      list = list.filter((a) => a.category !== 'reviews');
    } else if (state.activeCategory !== 'myradar' && state.activeCategory !== 'deals') {
      list = list.filter((a) => a.category === state.activeCategory);
    }
  }

  if (state.activeSubFilter !== 'all' && !state.showBookmarksOnly) {
    if (state.activeSubFilter.startsWith('platform:')) {
      const plat = state.activeSubFilter.split(':')[1];
      list = list.filter((a) => a.ratingPlatform === plat);
    } else {
      list = list.filter((a) => a.subCategory === state.activeSubFilter);
    }
  }

  if (state.showBookmarksOnly) {
    list = list.filter((a) => state.bookmarks.includes(a.id));
  } else if (state.hideRead && state.activeCategory !== 'reviews') {
    list = list.filter((a) => !isArticleRead(a.id));
  }

  const q = state.searchQuery.trim().toLowerCase();
  if (q) {
    list = list.filter(
      (a) =>
        (a.title || '').toLowerCase().includes(q) ||
        (a.cleanTitle || '').toLowerCase().includes(q) ||
        (a.originalTitle || '').toLowerCase().includes(q) ||
        (a.excerpt || '').toLowerCase().includes(q) ||
        (a.source || '').toLowerCase().includes(q) ||
        (a.tags || []).some((t) => t.toLowerCase().includes(q)) ||
        (a.clusterSources || []).some(
          (cs) =>
            (cs.source || '').toLowerCase().includes(q) ||
            (cs.title || '').toLowerCase().includes(q)
        )
    );
  }

  if (state.activeCategory === 'reviews' && !state.showBookmarksOnly) {
    const dir = state.reviewSortDir === 'asc' ? 1 : -1;
    if (state.reviewSortField === 'score') {
      list.sort((a, b) => {
        const diff = (getScorePercent(a) - getScorePercent(b)) * dir;
        if (diff !== 0) return diff;
        return new Date(b.publishedAt || b.date || 0).getTime() - new Date(a.publishedAt || a.date || 0).getTime();
      });
    } else {
      list.sort((a, b) => {
        const ta = new Date(a.publishedAt || a.date || 0).getTime();
        const tb = new Date(b.publishedAt || b.date || 0).getTime();
        return (ta - tb) * dir;
      });
    }
  } else if (state.sortBy === 'hot') {
    list.sort((a, b) => {
      const diff = getArticleHotScore(b) - getArticleHotScore(a);
      if (Math.abs(diff) > 0.001) return diff;
      const ta = new Date(a.latestPublishedAt || a.publishedAt || a.date || 0).getTime();
      const tb = new Date(b.latestPublishedAt || b.publishedAt || b.date || 0).getTime();
      return tb - ta;
    });
  } else if (state.sortBy === 'shared') {
    list.sort((a, b) => getShareCount(b) - getShareCount(a));
  } else if (state.sortBy === 'score') {
    list.sort((a, b) => getScorePercent(b) - getScorePercent(a));
  } else {
    list.sort((a, b) => {
      const ta = new Date(a.latestPublishedAt || a.publishedAt || a.date || 0).getTime();
      const tb = new Date(b.latestPublishedAt || b.publishedAt || b.date || 0).getTime();
      return tb - ta;
    });
  }

  return list;
}

function getFilteredReleases() {
  let list = Array.isArray(state.releases) ? [...state.releases] : [];

  if (state.releaseMediaFilter !== 'all') {
    list = list.filter((r) => r.mediaType === state.releaseMediaFilter);
  } else if (state.activeSubFilter === 'game-review') {
    list = list.filter((r) => r.mediaType === 'game');
  } else if (state.activeSubFilter === 'cinema-review') {
    list = list.filter((r) => r.mediaType === 'movie' || r.mediaType === 'tv');
  }

  const q = state.searchQuery.trim().toLowerCase();
  if (q) {
    list = list.filter(
      (r) =>
        (r.title || '').toLowerCase().includes(q) ||
        (r.summary || '').toLowerCase().includes(q) ||
        (r.source || '').toLowerCase().includes(q) ||
        (r.platforms || []).some((p) => p.toLowerCase().includes(q))
    );
  }

  list.sort((a, b) => String(a.releaseDate || '').localeCompare(String(b.releaseDate || '')));
  return list;
}

function getSubBadgeLabel(a) {
  if (a.category === 'entertainment') {
    const map = { cinema: 'سينما وأفلام', anime: 'أنمي', manga: 'مانجا', manhwa: 'مانهوا كورية' };
    return map[a.subCategory] || 'ترفيه';
  }
  if (a.category === 'ai3d') {
    return a.subCategory === '3d-printing' ? 'طباعة ثلاثية الأبعاد' : 'الذكاء الاصطناعي';
  }
  if (a.category === 'cars') {
    return a.subCategory === 'car-review' ? 'مراجعة سيارة' : 'أخبار السيارات';
  }
  if (a.category === 'reviews') {
    return a.mediaType === 'movie' ? 'تقييم فيلم' : 'تقييم لعبة';
  }
  return CATEGORY_META[a.category]?.label || '';
}

function renderTicker() {
  const ticker = document.getElementById('breakingTicker');
  if (!ticker) return;
  const mutedSet = new Set((state.mutedSources || []).map((s) => s.toLowerCase()));
  const newsOnly = state.articles.filter(
    (a) => a.category !== 'reviews' && (!a.source || !mutedSet.has(a.source.toLowerCase()))
  );
  const breaking = newsOnly.filter((a) => a.isBreaking);
  const items = breaking.length ? breaking : newsOnly.slice(0, 6);
  const htmlItems = items
    .map((a) => {
      const meta = CATEGORY_META[a.category] || CATEGORY_META.all;
      const score = formatScoreDisplay(a);
      return `
        <button type="button" data-open-article="${escapeHtml(a.id)}" class="inline-flex items-center gap-2 hover:text-volt transition whitespace-nowrap cursor-pointer">
          <span class="font-mono text-[11px] font-extrabold text-volt">[${escapeHtml(meta.label)}]</span>
          ${score ? `<span class="font-mono text-[11px] px-1.5 bg-volt/15 text-volt border border-volt/35">${escapeHtml(score)}</span>` : ''}
          <span>${formatBidiHtml(a.title)}</span>
          <span class="text-slate-600 mx-2">//</span>
        </button>
      `;
    })
    .join('');
  ticker.innerHTML = htmlItems + htmlItems;
}

function renderCategoryTabs() {
  const container = document.getElementById('categoryTabs');
  if (!container) return;
  const mutedSet = new Set((state.mutedSources || []).map((s) => s.toLowerCase()));
  const visibleArticles = state.articles.filter(
    (a) => !a.source || !mutedSet.has(a.source.toLowerCase())
  );
  const newsKeys = ['all', 'gaming', 'entertainment', 'pc', 'ai3d', 'cars'];
  const nonReviewCount = visibleArticles.filter((a) => a.category !== 'reviews').length;
  const unreadFollowedCount = getFollowedUnreadArticles(state).length;

  const buildTabBtn = (k, variant = 'default') => {
    const active = state.activeCategory === k && !state.showBookmarksOnly;
    let count = 0;
    if (k === 'all') count = nonReviewCount;
    else if (k === 'deals') count = state.deals.length;
    else if (k === 'myradar') count = unreadFollowedCount || state.followedTopics.length;
    else count = visibleArticles.filter((a) => a.category === k).length;

    const styles = {
      default: {
        active: 'bg-slate-950 text-volt border-slate-950 dark:bg-volt dark:text-obsidian dark:border-volt shadow-sm',
        inactive: 'bg-white dark:bg-carbon text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-800 hover:border-slate-950 dark:hover:border-volt',
        countActive: 'bg-volt/20 dark:bg-obsidian/15',
        countInactive: 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400',
      },
      reviews: {
        active: 'bg-amber-400 text-obsidian border-amber-400 shadow-sm',
        inactive: 'bg-amber-50/80 dark:bg-amber-400/10 text-amber-800 dark:text-amber-300 border-amber-400/60 dark:border-amber-400/40 hover:border-amber-400',
        countActive: 'bg-obsidian/15 text-obsidian',
        countInactive: 'bg-amber-200/70 dark:bg-amber-400/20 text-amber-900 dark:text-amber-200',
      },
      deals: {
        active: 'bg-emerald-500 text-obsidian border-emerald-400 shadow-sm',
        inactive: 'bg-emerald-50/80 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border-emerald-500/50 hover:border-emerald-400',
        countActive: 'bg-obsidian/15 text-obsidian',
        countInactive: 'bg-emerald-200/70 dark:bg-emerald-500/20 text-emerald-900 dark:text-emerald-200',
      },
      myradar: {
        active: 'bg-signal text-obsidian border-signal shadow-sm',
        inactive: 'bg-sky-50/80 dark:bg-signal/10 text-sky-900 dark:text-signal border-signal/50 hover:border-signal',
        countActive: 'bg-obsidian/15 text-obsidian',
        countInactive: 'bg-sky-200/70 dark:bg-signal/20 text-sky-900 dark:text-signal',
      },
    }[variant];

    const meta = CATEGORY_META[k];
    const badgeText =
      k === 'myradar' && unreadFollowedCount > 0 ? `${unreadFollowedCount} جديد` : count;

    return `
      <button type="button" data-cat="${k}" class="group/tab inline-flex items-center gap-1.5 pr-1 pl-2 sm:pr-1.5 sm:pl-2.5 py-1 text-xs sm:text-[13px] font-black border transition cursor-pointer m-chamfer-sm shrink-0 ${active ? styles.active : styles.inactive}">
        ${k === 'deals'
          ? '<span class="w-5 h-5 sm:w-6 sm:h-6 rounded-[4px] inline-flex items-center justify-center bg-[#0B0E15] text-emerald-400 font-mono text-[10px] font-black shrink-0">%</span>'
          : k === 'myradar'
            ? '<span class="w-5 h-5 sm:w-6 sm:h-6 rounded-[4px] inline-flex items-center justify-center bg-[#0B0E15] text-signal font-mono text-[10px] font-black shrink-0">◎</span>'
            : `<img src="${meta.icon}" alt="" aria-hidden="true" class="w-5 h-5 sm:w-6 sm:h-6 rounded-[4px] object-contain shrink-0 bg-[#0B0E15] ring-1 ${active ? 'ring-obsidian/35' : 'ring-slate-700/70'} transition-transform duration-200 group-hover/tab:scale-105" />`}
        <span>${meta.label}</span>
        ${k === 'deals' && count === 0 ? '<span class="text-[10px] font-mono px-1 opacity-80">SAR</span>' : `<span class="text-[10px] font-mono px-1 ${active ? styles.countActive : styles.countInactive}">${badgeText}</span>`}
      </button>
    `;
  };

  const newsTabsHtml = newsKeys.map((k) => buildTabBtn(k, 'default')).join('');
  const dividerHtml = '<span class="h-6 w-px bg-slate-300 dark:bg-slate-700 mx-1 shrink-0" aria-hidden="true"></span>';
  const specialTabsHtml =
    buildTabBtn('reviews', 'reviews') +
    buildTabBtn('deals', 'deals') +
    buildTabBtn('myradar', 'myradar');
  container.innerHTML = newsTabsHtml + dividerHtml + specialTabsHtml;

  const bmCountEl = document.getElementById('bookmarksCount');
  if (bmCountEl) bmCountEl.textContent = state.bookmarks.length;
  const bmBtn = document.getElementById('bookmarksFilterBtn');
  if (bmBtn) {
    if (state.showBookmarksOnly) {
      bmBtn.classList.add('border-volt', 'bg-obsidian', 'text-volt');
    } else {
      bmBtn.classList.remove('border-volt', 'bg-obsidian', 'text-volt');
    }
  }

  // Update mobile bottom dock active indicator + unread badge
  syncMobileDock(unreadFollowedCount);
  renderSubFilters();
}

function syncMobileDock(unreadFollowedCount = 0) {
  const dock = document.getElementById('mobileDock');
  if (!dock) return;
  dock.querySelectorAll('[data-dock-cat]').forEach((btn) => {
    const cat = btn.getAttribute('data-dock-cat');
    const isActive = !state.showBookmarksOnly && state.activeCategory === cat;
    btn.classList.toggle('is-active', isActive);
    btn.classList.toggle('text-volt', isActive);
    btn.classList.toggle('text-slate-400', !isActive);
  });
  const dot = document.getElementById('dockUnreadBadge');
  if (dot) {
    if (unreadFollowedCount > 0) {
      dot.textContent = unreadFollowedCount > 9 ? '9+' : String(unreadFollowedCount);
      dot.classList.remove('hidden');
    } else {
      dot.classList.add('hidden');
    }
  }
}

function renderSubFilters() {
  const bar = document.getElementById('subFilterBar');
  const inner = document.getElementById('subFilterInner');
  const defs = SUB_FILTERS[state.activeCategory];

  if (!defs || state.showBookmarksOnly) {
    bar.classList.add('hidden');
    inner.innerHTML = '';
    return;
  }

  bar.classList.remove('hidden');
  inner.innerHTML = `
    <span dir="ltr" class="font-mono text-[10px] font-bold text-slate-400 shrink-0">FILTER://</span>
    ${defs
      .map((f) => {
        const active = state.activeSubFilter === f.id;
        return `
          <button type="button" data-subfilter="${escapeHtml(f.id)}" class="px-2.5 py-1 text-xs font-extrabold border shrink-0 transition cursor-pointer ${
            active
              ? 'bg-crimson text-white border-crimson dark:bg-signal dark:text-obsidian dark:border-signal'
              : 'bg-white dark:bg-carbon text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-800 hover:border-signal'
          }">${escapeHtml(f.label)}</button>
        `;
      })
      .join('')}
  `;
}

function formatReviewsLiveCountdown() {
  const rem = Math.max(0, Math.ceil((state.nextReviewsRefreshAt - Date.now()) / 1000));
  const m = String(Math.floor(rem / 60)).padStart(2, '0');
  const s = String(rem % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function formatReviewsSyncAgo() {
  const ts = state.reviewsLastUpdatedAt || state.lastUpdatedAt;
  if (!ts) return 'متصل بالمصادر الحية';
  const sec = Math.max(0, Math.floor((Date.now() - new Date(ts).getTime()) / 1000));
  if (sec < 10) return 'محدث للتو';
  if (sec < 60) return `آخر تحديث منذ ${sec} ثانية`;
  const mins = Math.floor(sec / 60);
  return `آخر تحديث منذ ${mins === 1 ? 'دقيقة' : mins === 2 ? 'دقيقتين' : `${mins} دقائق`}`;
}

function renderRatingsBanner() {
  const banner = document.getElementById('ratingsOverviewBanner');
  if (state.activeCategory !== 'reviews' || state.showBookmarksOnly) {
    banner.classList.add('hidden');
    banner.innerHTML = '';
    return;
  }

  const reviews = state.articles.filter((a) => a.category === 'reviews');
  const totalReleases = (state.releases || []).length;
  const counts = {
    metacritic: reviews.filter((a) => a.ratingPlatform === 'metacritic').length,
    opencritic: reviews.filter((a) => a.ratingPlatform === 'opencritic').length,
    rottentomatoes: reviews.filter((a) => a.ratingPlatform === 'rottentomatoes').length,
    imdb: reviews.filter((a) => a.ratingPlatform === 'imdb').length,
  };

  const isActivePlat = (plat) => state.activeSubFilter === `platform:${plat}`;
  const viewBtnCls = (v) =>
    state.reviewsPageView === v
      ? 'bg-slate-950 text-volt border-slate-950 dark:bg-volt dark:text-obsidian dark:border-volt font-black'
      : 'bg-slate-100 dark:bg-[#080A0F] text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:border-volt font-bold';

  banner.classList.remove('hidden');
  banner.innerHTML = `
    <div class="bg-white dark:bg-carbon border border-slate-300 dark:border-volt/35 p-4 sm:p-5 m-chamfer space-y-4">
      <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div class="flex items-center gap-2 flex-wrap">
            <p dir="ltr" class="font-mono text-[11px] font-extrabold text-crimson dark:text-volt tracking-widest">TELEMETRY // REVIEWS &amp; RELEASE DATES</p>
            <span class="inline-flex items-center gap-1.5 px-2 py-0.5 text-[10px] font-black bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40">
              <span class="relative flex h-1.5 w-1.5">
                <span class="radar-pulse absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-90"></span>
                <span class="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-400"></span>
              </span>
              <span>محدث أولاً بأول</span>
            </span>
          </div>
          <h2 class="text-lg sm:text-xl font-black mt-1">أحدث التقييمات وجدول إصدارات الألعاب والأفلام</h2>
          <p class="text-xs text-slate-600 dark:text-slate-400 mt-1">يعرض أحدث التقييمات المنشورة حديثاً فقط من Metacritic و OpenCritic و Rotten Tomatoes و IMDb و IGN و GameSpot، مع جدول مواعيد إصدار الألعاب والأعمال الفنية.</p>
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0">
          <button type="button" data-toggle-platform="metacritic" class="text-right p-2.5 bg-slate-100 dark:bg-[#080A0F] border ${isActivePlat('metacritic') ? 'border-2 border-volt bg-volt/15 ring-2 ring-volt/30' : 'border-volt/50 hover:bg-volt/10'} transition cursor-pointer">
            <div dir="ltr" class="font-mono text-[10px] font-black text-slate-900 dark:text-volt">METACRITIC</div>
            <div class="font-mono text-lg font-black">${counts.metacritic}</div>
          </button>
          <button type="button" data-toggle-platform="opencritic" class="text-right p-2.5 bg-slate-100 dark:bg-[#080A0F] border ${isActivePlat('opencritic') ? 'border-2 border-signal bg-signal/15 ring-2 ring-signal/30' : 'border-signal/50 hover:bg-signal/10'} transition cursor-pointer">
            <div dir="ltr" class="font-mono text-[10px] font-black text-sky-700 dark:text-signal">OPENCRITIC</div>
            <div class="font-mono text-lg font-black">${counts.opencritic}</div>
          </button>
          <button type="button" data-toggle-platform="rottentomatoes" class="text-right p-2.5 bg-slate-100 dark:bg-[#080A0F] border ${isActivePlat('rottentomatoes') ? 'border-2 border-crimson bg-crimson/15 ring-2 ring-crimson/30' : 'border-crimson/50 hover:bg-crimson/10'} transition cursor-pointer">
            <div dir="ltr" class="font-mono text-[10px] font-black text-crimson">ROTTEN TOM.</div>
            <div class="font-mono text-lg font-black">${counts.rottentomatoes}</div>
          </button>
          <button type="button" data-toggle-platform="imdb" class="text-right p-2.5 bg-slate-100 dark:bg-[#080A0F] border ${isActivePlat('imdb') ? 'border-2 border-[#F5C518] bg-amber-400/15 ring-2 ring-amber-400/30' : 'border-amber-400/50 hover:bg-amber-400/10'} transition cursor-pointer">
            <div dir="ltr" class="font-mono text-[10px] font-black text-amber-600 dark:text-[#F5C518]">IMDb</div>
            <div class="font-mono text-lg font-black">${counts.imdb}</div>
          </button>
        </div>
      </div>

      <div class="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
        <div class="flex items-center gap-1.5 flex-wrap">
          <button type="button" data-reviews-view="both" class="px-3 py-1.5 text-xs border transition cursor-pointer m-chamfer-sm ${viewBtnCls('both')}">القائمتان معاً (تقييمات + إصدارات)</button>
          <button type="button" data-reviews-view="reviews" class="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border transition cursor-pointer m-chamfer-sm ${viewBtnCls('reviews')}">
            <span>أحدث التقييمات</span>
            <span class="font-mono text-[10px] opacity-80">(${reviews.length})</span>
          </button>
          <button type="button" data-reviews-view="releases" class="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border transition cursor-pointer m-chamfer-sm ${viewBtnCls('releases')}">
            <span>تواريخ الإصدارات</span>
            <span class="font-mono text-[10px] opacity-80">(${totalReleases})</span>
          </button>
        </div>

        <div class="flex items-center gap-2 flex-wrap">
          <span id="reviewsLiveAgoText" class="text-[11px] font-bold text-slate-500 dark:text-slate-400">${escapeHtml(formatReviewsSyncAgo())}</span>
          <span id="reviewsCountdownPill" dir="ltr" title="التحديث التلقائي التالي" class="font-mono text-[11px] px-2 py-0.5 bg-slate-100 dark:bg-[#080A0F] border border-slate-300 dark:border-volt/35 text-slate-800 dark:text-volt font-extrabold">${formatReviewsLiveCountdown()}</span>
          <button type="button" data-refresh-reviews-now class="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-black bg-slate-950 text-volt dark:bg-volt dark:text-obsidian hover:opacity-90 transition cursor-pointer m-chamfer-sm">
            <svg class="w-3.5 h-3.5 ${state.isRefreshingReviews ? 'animate-spin' : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg>
            <span>تحديث الآن</span>
          </button>
        </div>
      </div>
    </div>
  `;
}

function pickHeroArticle(filtered) {
  if (
    state.searchQuery.trim() ||
    state.showBookmarksOnly ||
    state.activeCategory === 'reviews' ||
    state.activeCategory === 'myradar' ||
    state.activeCategory === 'deals' ||
    filtered.length === 0
  ) {
    return null;
  }
  if (state.sortBy === 'hot') {
    return filtered.find((a) => a.image && a.image.startsWith('http')) || filtered[0];
  }
  return filtered.find((a) => a.isFeatured) || filtered[0];
}

function renderHero(filtered) {
  const heroSection = document.getElementById('heroSection');
  const hero = pickHeroArticle(filtered);
  if (!hero) {
    heroSection.innerHTML = '';
    return;
  }
  const meta = CATEGORY_META[hero.category] || CATEGORY_META.all;
  const isBookmarked = state.bookmarks.includes(hero.id);
  const isRead = isArticleRead(hero.id);
  const scoreDisplay = formatScoreDisplay(hero);
  const sourceCount = Math.max(1, hero.sourceCount || 1 + (hero.clusterSources?.length || 0));
  const extraSources = Array.isArray(hero.clusterSources) ? hero.clusterSources : [];

  heroSection.innerHTML = `
    <article class="relative overflow-hidden bg-white dark:bg-carbon border border-slate-300 dark:border-slate-800 shadow-2xl grid grid-cols-1 lg:grid-cols-12 m-chamfer ${isRead ? 'article-is-read' : ''}">
      <div class="lg:col-span-7 relative min-h-[240px] sm:min-h-[340px] overflow-hidden cursor-pointer bg-obsidian" data-open-article="${escapeHtml(hero.id)}">
        ${renderCardMediaHtml(hero)}
        <div class="absolute inset-0 bg-gradient-to-t from-obsidian via-obsidian/25 to-transparent pointer-events-none"></div>
        <div class="absolute top-4 right-4 flex items-center gap-2 flex-wrap">
          <span class="px-2.5 py-0.5 text-xs font-black border ${meta.badge}">${escapeHtml(meta.label)}</span>
          ${sourceCount >= 2 ? `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-black bg-signal text-obsidian border border-signal shadow">🔥 ${escapeHtml(formatSourceCountLabel(sourceCount))}</span>` : ''}
          ${hero.isBreaking ? '<span class="px-2.5 py-0.5 text-xs font-black bg-crimson text-white">عاجل</span>' : ''}
          ${hero.source ? `<span dir="ltr" class="font-mono px-2.5 py-0.5 text-[11px] font-bold bg-obsidian/85 text-volt border border-volt/40">${escapeClean(hero.source)}</span>` : ''}
          ${isRead ? '<span class="px-2 py-0.5 text-[10px] font-black bg-obsidian/80 text-slate-300 border border-slate-600">✓ مقروء</span>' : ''}
        </div>
        ${scoreDisplay ? `
          <div class="absolute bottom-4 left-4 bg-obsidian/95 border-2 border-volt px-3.5 py-2 text-center m-chamfer-sm">
            <div dir="ltr" class="font-mono text-2xl font-black text-volt leading-none">${escapeHtml(scoreDisplay)}</div>
            <div class="text-[10px] font-bold text-slate-300 mt-1">${escapeClean(hero.verdict || '')}</div>
          </div>
        ` : ''}
        <span class="absolute bottom-3 right-4 font-mono text-[10px] text-volt/80 tracking-widest">${state.sortBy === 'hot' ? 'HOT_SIGNAL // 01' : 'PRIORITY_SIGNAL // 01'}</span>
      </div>

      <div class="lg:col-span-5 p-5 sm:p-7 flex flex-col justify-between gap-4 border-t lg:border-t-0 lg:border-r border-slate-200 dark:border-slate-800">
        <div class="space-y-3">
          <div class="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-semibold">
            <span>${escapeClean(hero.latestDateLabel || hero.dateLabel)}${hero.readTime ? ` • ${escapeClean(hero.readTime)}` : ''}</span>
            <span class="font-mono text-[11px] text-crimson dark:text-signal">${escapeHtml(meta.code)}</span>
          </div>
          <h1 data-open-article="${escapeHtml(hero.id)}" class="article-title-text text-xl sm:text-2xl font-black leading-[1.45] hover:text-crimson dark:hover:text-volt transition cursor-pointer">${formatBidiHtml(hero.title)}</h1>
          <p class="text-sm sm:text-[15px] text-slate-600 dark:text-slate-300 leading-[1.8] line-clamp-3">${formatBidiHtml(hero.excerpt)}</p>
          ${extraSources.length > 0 ? `
            <div class="flex items-center gap-1.5 flex-wrap pt-1">
              <span class="text-[11px] font-black text-sky-700 dark:text-signal">تغطية موحدة من:</span>
              <span class="px-2 py-0.5 text-[10px] font-mono font-bold bg-slate-100 dark:bg-[#080A0F] border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200">${escapeClean(hero.source || '')}</span>
              ${extraSources.slice(0, 3).map((cs) => `<span class="px-2 py-0.5 text-[10px] font-mono font-bold bg-slate-100 dark:bg-[#080A0F] border border-signal/40 text-slate-700 dark:text-signal">${escapeClean(cs.source)}</span>`).join('')}
              ${extraSources.length > 3 ? `<span class="text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400">+${extraSources.length - 3}</span>` : ''}
            </div>
          ` : ''}
        </div>

        <div class="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <button type="button" data-share-x="${escapeHtml(hero.id)}" class="inline-flex items-center gap-1.5 px-3 py-2 bg-obsidian hover:bg-slate-800 border border-slate-700 text-white text-xs font-black transition cursor-pointer">
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
              <span>نشر على X</span>
            </button>
            <button type="button" data-share-wa="${escapeHtml(hero.id)}" class="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition cursor-pointer">
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M12.031 2c-5.516 0-9.969 4.453-9.969 9.969 0 1.766.469 3.484 1.344 5l-1.406 5.156 5.281-1.375c1.469.797 3.109 1.219 4.75 1.219 5.516 0 9.969-4.453 9.969-9.969S17.547 2 12.031 2zm5.813 14.125c-.25.703-1.438 1.344-2 1.422-.531.078-1.203.109-1.938-.125-.453-.141-1.031-.328-1.766-.656-3.094-1.344-5.109-4.469-5.266-4.672-.156-.203-1.266-1.688-1.266-3.219s.797-2.281 1.078-2.594c.281-.313.609-.391.813-.391.203 0 .406.016.578.016.188 0 .438-.078.688.516.25.609.859 2.094.938 2.25.078.156.125.344.016.547-.109.203-.156.344-.313.531-.156.188-.328.406-.469.547-.156.156-.328.328-.141.656.188.328.828 1.359 1.781 2.203 1.219 1.094 2.25 1.438 2.578 1.594.328.156.516.141.703-.078.188-.219.813-.938 1.031-1.266.219-.328.438-.266.734-.156.297.109 1.891.891 2.219 1.047.328.156.547.234.625.375.078.141.078.813-.172 1.516z"/></svg>
              <span>واتساب</span>
            </button>
          </div>
          <div class="flex items-center gap-1.5">
            <button type="button" data-bookmark="${escapeHtml(hero.id)}" title="حفظ الخبر" class="p-2 border border-slate-300 dark:border-slate-700 hover:border-volt transition cursor-pointer ${isBookmarked ? 'text-amber-500 dark:text-volt bg-volt/10' : 'text-slate-400'}">
              <svg class="w-4 h-4" viewBox="0 0 24 24" fill="${isBookmarked ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>
            </button>
            <button type="button" data-open-article="${escapeHtml(hero.id)}" class="px-3.5 py-2 bg-slate-950 text-volt dark:bg-volt dark:text-obsidian text-xs font-black transition cursor-pointer m-chamfer-sm">اقرأ الخبر</button>
          </div>
        </div>
      </div>
    </article>
  `;
}

function buildNewsCardHtml(a, { featuredBand = false } = {}) {
  const meta = CATEGORY_META[a.category] || CATEGORY_META.all;
  const isBookmarked = state.bookmarks.includes(a.id);
  const isRead = isArticleRead(a.id);
  const shares = getShareCount(a);
  const scoreDisplay = formatScoreDisplay(a);
  const scorePct = getScorePercent(a);
  const platInfo = a.ratingPlatform ? PLATFORM_STYLE[a.ratingPlatform] : null;
  const subLabel = getSubBadgeLabel(a);
  const sourceCount = Math.max(1, a.sourceCount || 1 + (a.clusterSources?.length || 0));
  const extraSourcesCount = Math.max(0, sourceCount - 1);
  const scoreBarColor = scorePct >= 80 ? 'bg-volt' : scorePct >= 65 ? 'bg-signal' : 'bg-crimson';

  return `
    <article class="group flex flex-col justify-between bg-white dark:bg-carbon border ${sourceCount >= 2 ? 'border-signal/60 dark:border-signal/45' : 'border-slate-300 dark:border-slate-800'} hover:border-slate-950 dark:hover:border-volt shadow-sm hover:shadow-xl hover:shadow-volt/5 transition-all duration-200 overflow-hidden ${isRead ? 'article-is-read' : ''}">
      <div>
        <div class="relative aspect-video overflow-hidden cursor-pointer bg-obsidian" data-open-article="${escapeHtml(a.id)}">
          ${renderCardMediaHtml(a)}
          <div class="absolute inset-0 bg-gradient-to-t from-obsidian/85 via-transparent to-transparent pointer-events-none"></div>

          <div class="absolute top-3 right-3 flex items-center gap-1.5 flex-wrap">
            <span class="px-2 py-0.5 text-[11px] font-black border ${meta.badge}">${escapeHtml(subLabel)}</span>
            ${platInfo ? `<span dir="ltr" class="font-mono px-2 py-0.5 text-[10px] font-black border ${platInfo.bg}">${escapeHtml(platInfo.label)}</span>` : ''}
            ${sourceCount >= 2 ? `<span title="خبر مغطى من ${sourceCount} مصادر — افتح الخبر لعرضها" class="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-black bg-signal text-obsidian border border-signal shadow">🔥 ${escapeHtml(formatSourceCountLabel(sourceCount))}</span>` : ''}
            ${a.isBreaking && !platInfo && sourceCount < 2 ? '<span class="px-2 py-0.5 text-[11px] font-black bg-crimson text-white">عاجل</span>' : ''}
            ${isRead ? '<span class="px-1.5 py-0.5 text-[10px] font-black bg-obsidian/85 text-slate-300 border border-slate-600">✓ مقروء</span>' : ''}
          </div>

          <button type="button" data-bookmark="${escapeHtml(a.id)}" title="حفظ الخبر" class="absolute top-3 left-3 p-1.5 bg-obsidian/80 border border-slate-700 hover:border-volt transition cursor-pointer ${isBookmarked ? 'text-volt' : 'text-slate-200'}">
            <svg class="w-4 h-4" viewBox="0 0 24 24" fill="${isBookmarked ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>
          </button>

          ${scoreDisplay ? `
            <div class="absolute bottom-3 left-3 bg-obsidian/95 border border-volt px-2.5 py-1 flex items-center gap-2 m-chamfer-sm">
              <span dir="ltr" class="font-mono text-lg font-black text-volt leading-none">${escapeHtml(scoreDisplay)}</span>
              ${a.verdict ? `<span class="text-[10px] font-bold text-slate-200">${escapeClean(a.verdict)}</span>` : ''}
            </div>
          ` : ''}
        </div>

        ${scoreDisplay ? `
          <div class="h-1 w-full bg-slate-200 dark:bg-slate-800">
            <div class="h-full ${scoreBarColor}" style="width: ${scorePct}%"></div>
          </div>
        ` : ''}

        <div class="${featuredBand ? 'p-5 space-y-3' : 'p-4 space-y-2.5'}">
          <div class="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 gap-2 font-semibold">
            <span class="truncate">${escapeClean(a.latestDateLabel || a.dateLabel)}${a.source ? ` • ${escapeClean(a.source)}` : ''}${extraSourcesCount > 0 ? ` <span class="text-sky-700 dark:text-signal font-black">(+${extraSourcesCount})</span>` : ''}</span>
            <span class="font-mono shrink-0">${a.readTime ? escapeClean(a.readTime) : `${shares} مشاركة`}</span>
          </div>
          <h3 data-open-article="${escapeHtml(a.id)}" class="article-title-text font-extrabold ${featuredBand ? 'text-base sm:text-lg' : 'text-[15.5px] sm:text-base'} leading-[1.52] line-clamp-2 group-hover:text-crimson dark:group-hover:text-volt transition cursor-pointer">${formatBidiHtml(a.title)}</h3>
          <p class="text-xs sm:text-[13.5px] text-slate-600 dark:text-slate-400 ${featuredBand ? 'line-clamp-3' : 'line-clamp-2'} leading-[1.78]">${formatBidiHtml(a.excerpt)}</p>
        </div>
      </div>

      <div class="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50 dark:bg-[#090B10]">
        <div class="flex items-center gap-1.5">
          <button type="button" data-share-x="${escapeHtml(a.id)}" title="نشر على X" class="inline-flex items-center gap-1 px-2.5 py-1.5 bg-obsidian hover:bg-slate-800 border border-slate-700 text-white text-xs font-black transition cursor-pointer">
            <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
            <span>X</span>
          </button>
          <button type="button" data-share-wa="${escapeHtml(a.id)}" title="نشر على واتساب" class="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition cursor-pointer">
            <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M12.031 2c-5.516 0-9.969 4.453-9.969 9.969 0 1.766.469 3.484 1.344 5l-1.406 5.156 5.281-1.375c1.469.797 3.109 1.219 4.75 1.219 5.516 0 9.969-4.453 9.969-9.969S17.547 2 12.031 2zm5.813 14.125c-.25.703-1.438 1.344-2 1.422-.531.078-1.203.109-1.938-.125-.453-.141-1.031-.328-1.766-.656-3.094-1.344-5.109-4.469-5.266-4.672-.156-.203-1.266-1.688-1.266-3.219s.797-2.281 1.078-2.594c.281-.313.609-.391.813-.391.203 0 .406.016.578.016.188 0 .438-.078.688.516.25.609.859 2.094.938 2.25.078.156.125.344.016.547-.109.203-.156.344-.313.531-.156.188-.328.406-.469.547-.156.156-.328.328-.141.656.188.328.828 1.359 1.781 2.203 1.219 1.094 2.25 1.438 2.578 1.594.328.156.516.141.703-.078.188-.219.813-.938 1.031-1.266.219-.328.438-.266.734-.156.297.109 1.891.891 2.219 1.047.328.156.547.234.625.375.078.141.078.813-.172 1.516z"/></svg>
            <span>واتساب</span>
          </button>
          <button type="button" data-copy-share="${escapeHtml(a.id)}" title="نسخ ملخص النشر" class="p-1.5 bg-slate-200 dark:bg-panel hover:bg-slate-300 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 transition cursor-pointer">
            <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
          </button>
        </div>
        <button type="button" data-open-article="${escapeHtml(a.id)}" class="text-xs font-black text-slate-900 dark:text-volt hover:text-crimson dark:hover:text-signal transition cursor-pointer">اقرأ الخبر ←</button>
      </div>
    </article>
  `;
}

function buildCompactRowHtml(a) {
  const meta = CATEGORY_META[a.category] || CATEGORY_META.all;
  const isBookmarked = state.bookmarks.includes(a.id);
  const isRead = isArticleRead(a.id);
  const sourceCount = Math.max(1, a.sourceCount || 1 + (a.clusterSources?.length || 0));

  return `
    <article class="group flex items-center gap-3 p-3 bg-white dark:bg-carbon border ${sourceCount >= 2 ? 'border-signal/50' : 'border-slate-300 dark:border-slate-800'} hover:border-volt transition ${isRead ? 'article-is-read' : ''}">
      <div class="relative w-24 h-16 shrink-0 overflow-hidden bg-obsidian border border-slate-300 dark:border-slate-700 cursor-pointer" data-open-article="${escapeHtml(a.id)}">
        ${renderCardMediaHtml(a, { compact: true })}
      </div>
      <div class="min-w-0 flex-1 space-y-1">
        <div class="flex items-center gap-1.5 flex-wrap text-[10px]">
          <span class="px-1.5 py-0.2 font-black border ${meta.badge}">${escapeHtml(getSubBadgeLabel(a))}</span>
          ${sourceCount >= 2 ? `<span class="px-1.5 py-0.2 font-black bg-signal text-obsidian">🔥 ${escapeHtml(formatSourceCountLabel(sourceCount))}</span>` : ''}
          ${isRead ? '<span class="px-1.5 py-0.2 font-bold bg-slate-200 dark:bg-slate-800 text-slate-500">✓ مقروء</span>' : ''}
          <span class="text-slate-500 dark:text-slate-400 font-semibold truncate">${escapeClean(a.latestDateLabel || a.dateLabel)} • ${escapeClean(a.source || '')}</span>
        </div>
        <h3 data-open-article="${escapeHtml(a.id)}" class="article-title-text font-extrabold text-sm leading-snug line-clamp-2 group-hover:text-crimson dark:group-hover:text-volt transition cursor-pointer">${formatBidiHtml(a.title)}</h3>
      </div>
      <button type="button" data-bookmark="${escapeHtml(a.id)}" title="حفظ" class="shrink-0 p-1.5 border border-slate-300 dark:border-slate-700 hover:border-volt transition cursor-pointer ${isBookmarked ? 'text-amber-500 dark:text-volt' : 'text-slate-400'}">
        <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="${isBookmarked ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>
      </button>
    </article>
  `;
}

function renderReviewsList(grid, reviews) {
  grid.className = 'flex flex-col gap-2.5';

  const sortArrow = (field) => {
    if (state.reviewSortField !== field) return '<span class="opacity-40 mr-1">⇅</span>';
    return `<span class="text-crimson dark:text-volt mr-1">${state.reviewSortDir === 'desc' ? '↓' : '↑'}</span>`;
  };

  const headerHtml = `
    <div class="hidden md:grid grid-cols-12 items-center gap-4 px-4 py-2 bg-slate-200/80 dark:bg-[#0A0D14] border border-slate-300 dark:border-slate-800 text-[11px] font-mono font-extrabold text-slate-600 dark:text-slate-400">
      <div class="col-span-1 text-center">#</div>
      <div class="col-span-6">
        <button type="button" data-review-sort="date" class="inline-flex items-center hover:text-slate-950 dark:hover:text-volt transition cursor-pointer">
          <span>العمل والتفاصيل (الأحدث نشراً)</span>${sortArrow('date')}
        </button>
      </div>
      <div class="col-span-2 text-center">
        <button type="button" data-review-sort="score" class="inline-flex items-center justify-center hover:text-slate-950 dark:hover:text-volt transition cursor-pointer">
          <span>حلقة التقييم</span>${sortArrow('score')}
        </button>
      </div>
      <div class="col-span-3 text-left">مشاركة وتفاصيل</div>
    </div>
    <div class="flex md:hidden items-center justify-between gap-2 px-3 py-1.5 bg-slate-200/70 dark:bg-[#0A0D14] border border-slate-300 dark:border-slate-800 text-[11px] font-extrabold text-slate-600 dark:text-slate-300">
      <span>ترتيب التقييمات:</span>
      <div class="flex items-center gap-1.5">
        <button type="button" data-review-sort="date" class="px-2 py-0.5 border ${state.reviewSortField === 'date' ? 'border-volt bg-obsidian text-volt' : 'border-slate-400 dark:border-slate-700'} cursor-pointer">الأحدث ${sortArrow('date')}</button>
        <button type="button" data-review-sort="score" class="px-2 py-0.5 border ${state.reviewSortField === 'score' ? 'border-volt bg-obsidian text-volt' : 'border-slate-400 dark:border-slate-700'} cursor-pointer">التقييم ${sortArrow('score')}</button>
      </div>
    </div>
  `;

  const rowsHtml = reviews
    .map((a, idx) => {
      const isBookmarked = state.bookmarks.includes(a.id);
      const isFreshlyArrived = state.freshlyArrivedReviewIds.has(a.id);
      const shares = getShareCount(a);
      const scoreDisplay = formatScoreDisplay(a);
      const scorePct = getScorePercent(a);
      const platInfo = a.ratingPlatform ? PLATFORM_STYLE[a.ratingPlatform] : null;
      const subLabel = getSubBadgeLabel(a);
      const rankNum = String(idx + 1).padStart(2, '0');

      return `
        <article class="group bg-white dark:bg-carbon border border-slate-300 dark:border-slate-800 hover:border-slate-950 dark:hover:border-volt ${isFreshlyArrived ? 'review-live-flash' : ''} transition-all duration-150 overflow-hidden">
          <div class="p-3 sm:p-3.5 md:grid md:grid-cols-12 md:items-center gap-3 sm:gap-4 flex flex-col">
            <div class="md:col-span-7 flex items-center gap-3 min-w-0">
              <div class="hidden md:flex w-10 shrink-0 items-center justify-center font-mono text-sm font-black ${idx < 3 ? 'text-crimson dark:text-volt' : 'text-slate-400 dark:text-slate-500'}">
                ${rankNum}
              </div>
              <div class="relative w-20 h-14 sm:w-24 sm:h-16 shrink-0 overflow-hidden bg-obsidian border border-slate-300 dark:border-slate-700 cursor-pointer" data-open-article="${escapeHtml(a.id)}">
                ${renderCardMediaHtml(a, { compact: true })}
                <span class="md:hidden absolute top-1 right-1 px-1 bg-obsidian/90 text-volt font-mono text-[10px] font-black">#${rankNum}</span>
              </div>
              <div class="min-w-0 flex-1 space-y-1">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="px-1.5 py-0.5 text-[10px] font-black border bg-amber-400 text-obsidian border-amber-300">${escapeHtml(subLabel)}</span>
                  ${platInfo ? `<span dir="ltr" class="font-mono px-1.5 py-0.5 text-[10px] font-black border ${platInfo.bg}">${escapeHtml(platInfo.label)}</span>` : ''}
                  ${isFreshlyArrived ? '<span class="px-1.5 py-0.5 text-[10px] font-black bg-volt text-obsidian animate-pulse">وصل الآن</span>' : a.isNewReview ? '<span class="px-1.5 py-0.5 text-[10px] font-black bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40">جديد</span>' : ''}
                  <span class="text-[11px] text-slate-500 dark:text-slate-400 font-semibold truncate">${escapeClean(a.dateLabel)}${a.reviewCount ? ` • ${escapeHtml(a.reviewCount)} مراجعة` : ''}</span>
                </div>
                <h3 data-open-article="${escapeHtml(a.id)}" class="font-extrabold text-sm sm:text-[15px] leading-snug line-clamp-1 group-hover:text-crimson dark:group-hover:text-volt transition cursor-pointer">${formatBidiHtml(a.title)}</h3>
                <p class="text-xs text-slate-600 dark:text-slate-400 line-clamp-1 leading-relaxed">${formatBidiHtml(a.excerpt)}</p>
              </div>
            </div>

            <div class="md:col-span-5 flex items-center justify-between md:grid md:grid-cols-5 gap-3 pt-2.5 md:pt-0 border-t md:border-t-0 border-slate-200 dark:border-slate-800">
              <div class="md:col-span-2 flex items-center md:justify-center">
                <button type="button" data-open-article="${escapeHtml(a.id)}" class="flex items-center gap-2.5 text-right cursor-pointer transition-transform hover:scale-[1.03]">
                  ${scoreDisplay ? `
                    ${buildScoreRingHtml(scoreDisplay, scorePct, { label: a.verdict || scoreDisplay })}
                    ${a.verdict ? `<span class="text-[11px] font-extrabold text-slate-700 dark:text-slate-300 max-w-[92px] leading-tight hidden sm:inline">${escapeClean(a.verdict)}</span>` : ''}
                  ` : `
                    <span class="inline-block px-2.5 py-1 text-xs font-mono font-bold bg-slate-100 dark:bg-[#080A0F] border border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400">مراجعة حديثة</span>
                  `}
                </button>
              </div>

              <div class="md:col-span-3 flex items-center justify-end gap-1.5 flex-wrap">
                <button type="button" data-bookmark="${escapeHtml(a.id)}" title="حفظ التقييم" class="p-1.5 bg-slate-100 dark:bg-panel border border-slate-300 dark:border-slate-700 hover:border-volt transition cursor-pointer ${isBookmarked ? 'text-amber-500 dark:text-volt' : 'text-slate-500 dark:text-slate-300'}">
                  <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="${isBookmarked ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>
                </button>
                <button type="button" data-share-x="${escapeHtml(a.id)}" title="نشر على X" class="inline-flex items-center gap-1 px-2 py-1.5 bg-obsidian hover:bg-slate-800 border border-slate-700 text-white text-xs font-black transition cursor-pointer">
                  <span>X</span>
                </button>
                <button type="button" data-share-wa="${escapeHtml(a.id)}" title="نشر على واتساب" class="inline-flex items-center gap-1 px-2 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition cursor-pointer">
                  <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M12.031 2c-5.516 0-9.969 4.453-9.969 9.969 0 1.766.469 3.484 1.344 5l-1.406 5.156 5.281-1.375c1.469.797 3.109 1.219 4.75 1.219 5.516 0 9.969-4.453 9.969-9.969S17.547 2 12.031 2zm5.813 14.125c-.25.703-1.438 1.344-2 1.422-.531.078-1.203.109-1.938-.125-.453-.141-1.031-.328-1.766-.656-3.094-1.344-5.109-4.469-5.266-4.672-.156-.203-1.266-1.688-1.266-3.219s.797-2.281 1.078-2.594c.281-.313.609-.391.813-.391.203 0 .406.016.578.016.188 0 .438-.078.688.516.25.609.859 2.094.938 2.25.078.156.125.344.016.547-.109.203-.156.344-.313.531-.156.188-.328.406-.469.547-.156.156-.328.328-.141.656.188.328.828 1.359 1.781 2.203 1.219 1.094 2.25 1.438 2.578 1.594.328.156.516.141.703-.078.188-.219.813-.938 1.031-1.266.219-.328.438-.266.734-.156.297.109 1.891.891 2.219 1.047.328.156.547.234.625.375.078.141.078.813-.172 1.516z"/></svg>
                </button>
                <button type="button" data-open-article="${escapeHtml(a.id)}" class="px-2.5 py-1.5 bg-slate-950 text-volt dark:bg-volt dark:text-obsidian text-xs font-black hover:opacity-90 transition cursor-pointer m-chamfer-sm" title="${shares} مشاركة">التفاصيل</button>
              </div>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  grid.innerHTML = headerHtml + rowsHtml;
}

function renderReleasesSection() {
  const section = document.getElementById('releasesSection');
  if (!section) return;

  const shouldShow =
    state.activeCategory === 'reviews' &&
    !state.showBookmarksOnly &&
    state.reviewsPageView !== 'reviews';

  if (!shouldShow) {
    section.classList.add('hidden');
    section.innerHTML = '';
    return;
  }

  const allReleases = Array.isArray(state.releases) ? state.releases : [];
  const filtered = getFilteredReleases();
  const countAll = allReleases.length;
  const countGames = allReleases.filter((r) => r.mediaType === 'game').length;
  const countMovies = allReleases.filter((r) => r.mediaType === 'movie').length;
  const countTv = allReleases.filter((r) => r.mediaType === 'tv').length;

  const chipCls = (id) =>
    state.releaseMediaFilter === id
      ? 'bg-crimson text-white border-crimson dark:bg-signal dark:text-obsidian dark:border-signal font-black'
      : 'bg-white dark:bg-carbon text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:border-signal font-bold';

  const rowsHtml =
    filtered.length === 0
      ? `<div class="text-center py-10 px-4 bg-white dark:bg-carbon border border-dashed border-slate-300 dark:border-slate-700 text-sm text-slate-500 dark:text-slate-400">${allReleases.length === 0 ? 'جاري تحميل جدول تواريخ الإصدارات القادمة...' : 'لا توجد إصدارات مطابقة للفلتر أو البحث الحالي.'}</div>`
      : filtered
          .map((rel) => {
            const isGame = rel.mediaType === 'game';
            const isTv = rel.mediaType === 'tv';
            const typeBadgeCls = isGame
              ? 'bg-volt text-obsidian border-volt'
              : isTv
                ? 'bg-synth/90 text-white border-synth'
                : 'bg-crimson text-white border-crimson';
            const isImminent = typeof rel.daysUntil === 'number' && rel.daysUntil <= 3;
            const earlyScoreText =
              rel.score !== null && rel.score !== undefined
                ? rel.scoreScale === '%'
                  ? `${rel.score}%`
                  : `${rel.score}/100`
                : '';

            return `
              <article class="group bg-white dark:bg-carbon border border-slate-300 dark:border-slate-800 hover:border-slate-950 dark:hover:border-signal transition-all duration-150 overflow-hidden">
                <div class="p-3 sm:p-3.5 md:grid md:grid-cols-12 md:items-center gap-3 sm:gap-4 flex flex-col">
                  <div class="md:col-span-2 flex md:flex-col items-center md:justify-center justify-between gap-2 bg-slate-100 dark:bg-[#080A0F] border ${isImminent ? 'border-volt' : 'border-slate-300 dark:border-slate-800'} px-3 py-2 text-center m-chamfer-sm">
                    <div class="flex md:flex-col items-baseline md:items-center gap-1.5 md:gap-0">
                      <span dir="ltr" class="font-mono text-xl sm:text-2xl font-black leading-none ${isImminent ? 'text-crimson dark:text-volt' : 'text-slate-900 dark:text-white'}">${escapeHtml(rel.dayNum || '--')}</span>
                      <span class="text-[11px] font-black text-slate-600 dark:text-slate-300">${escapeClean(rel.monthAr || '')} ${escapeHtml(rel.yearNum || '')}</span>
                    </div>
                    <span class="px-2 py-0.5 text-[10px] font-black ${isImminent ? 'bg-volt text-obsidian' : 'bg-signal/15 text-sky-800 dark:text-signal border border-signal/35'}">${escapeClean(rel.countdownLabel || 'قريباً')}</span>
                  </div>

                  <div class="md:col-span-7 flex items-center gap-3 min-w-0">
                    <div class="relative w-20 h-14 sm:w-24 sm:h-16 shrink-0 overflow-hidden bg-obsidian border border-slate-300 dark:border-slate-700">
                      ${renderCardMediaHtml({ ...rel, category: isGame ? 'gaming' : 'reviews' }, { compact: true })}
                    </div>
                    <div class="min-w-0 flex-1 space-y-1">
                      <div class="flex items-center gap-1.5 flex-wrap">
                        <span class="px-1.5 py-0.5 text-[10px] font-black border ${typeBadgeCls}">${escapeClean(rel.mediaLabel)}</span>
                        ${earlyScoreText ? `<span dir="ltr" class="font-mono px-1.5 py-0.5 text-[10px] font-black bg-obsidian text-volt border border-volt/50">تقييم مبكر: ${escapeHtml(earlyScoreText)}</span>` : ''}
                        ${(rel.platforms || []).slice(0, 3).map((p) => `<span class="px-1.5 py-0.5 text-[10px] font-bold bg-slate-100 dark:bg-panel border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300">${escapeClean(p)}</span>`).join('')}
                      </div>
                      <h3 class="font-extrabold text-sm sm:text-[15px] leading-snug line-clamp-1 text-slate-950 dark:text-white">${formatBidiHtml(rel.title)}</h3>
                      <p class="text-xs text-slate-600 dark:text-slate-400 line-clamp-1 leading-relaxed">${formatBidiHtml(rel.summary)}</p>
                    </div>
                  </div>

                  <div class="md:col-span-3 flex items-center justify-end gap-1.5 flex-wrap pt-2 md:pt-0 border-t md:border-t-0 border-slate-200 dark:border-slate-800">
                    <button type="button" data-share-release-x="${escapeHtml(rel.id)}" class="px-2 py-1.5 bg-obsidian hover:bg-slate-800 border border-slate-700 text-white text-xs font-black transition cursor-pointer">X</button>
                    <button type="button" data-share-release-wa="${escapeHtml(rel.id)}" class="px-2 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition cursor-pointer">واتساب</button>
                    ${rel.sourceUrl ? `<a href="${escapeHtml(rel.sourceUrl)}" target="_blank" rel="noopener noreferrer" class="px-2.5 py-1.5 bg-slate-950 text-signal dark:bg-signal/15 dark:text-signal border border-signal/50 hover:bg-signal hover:text-obsidian text-xs font-black transition m-chamfer-sm">المصدر</a>` : ''}
                  </div>
                </div>
              </article>
            `;
          })
          .join('');

  section.classList.remove('hidden');
  section.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-300 dark:border-slate-800 pb-3">
      <div class="flex items-center gap-2.5 flex-wrap">
        <span class="w-2.5 h-2.5 bg-signal inline-block"></span>
        <h2 class="text-lg sm:text-xl font-black tracking-tight">جدول تواريخ الإصدارات القادمة</h2>
        <span class="text-xs font-mono font-extrabold px-2 py-0.5 bg-signal text-obsidian">${filtered.length}</span>
      </div>
      <div class="flex items-center gap-1.5 flex-wrap">
        <button type="button" data-release-filter="all" class="px-2.5 py-1 text-xs border transition cursor-pointer ${chipCls('all')}">الكل (${countAll})</button>
        <button type="button" data-release-filter="game" class="px-2.5 py-1 text-xs border transition cursor-pointer ${chipCls('game')}">ألعاب (${countGames})</button>
        <button type="button" data-release-filter="movie" class="px-2.5 py-1 text-xs border transition cursor-pointer ${chipCls('movie')}">أفلام (${countMovies})</button>
        <button type="button" data-release-filter="tv" class="px-2.5 py-1 text-xs border transition cursor-pointer ${chipCls('tv')}">مسلسلات (${countTv})</button>
      </div>
    </div>
    <div class="flex flex-col gap-2.5">${rowsHtml}</div>
  `;
}

function renderGrid(filtered) {
  const grid = document.getElementById('newsGrid');
  const empty = document.getElementById('emptyState');
  const heading = document.getElementById('feedHeading');
  const countEl = document.getElementById('feedCount');
  const headerBar = document.getElementById('feedHeaderBar');
  const specialSection = document.getElementById('specialPageSection');

  // Handle dedicated full-page tabs: My Radar & SAR Game Deals
  if (!state.showBookmarksOnly && (state.activeCategory === 'myradar' || state.activeCategory === 'deals')) {
    if (headerBar) headerBar.classList.add('hidden');
    grid.innerHTML = '';
    empty.classList.add('hidden');
    if (specialSection) {
      specialSection.classList.remove('hidden');
      if (state.activeCategory === 'myradar') {
        renderMyRadarView(specialSection, state, {
          buildCardHtml: buildNewsCardHtml,
          buildCompactRowHtml,
        });
      } else {
        renderDealsView(specialSection, state);
      }
    }
    syncSortControls();
    return;
  }

  if (specialSection) {
    specialSection.classList.add('hidden');
    specialSection.innerHTML = '';
  }

  const hideReviewsList =
    state.activeCategory === 'reviews' &&
    !state.showBookmarksOnly &&
    state.reviewsPageView === 'releases';

  if (hideReviewsList) {
    if (headerBar) headerBar.classList.add('hidden');
    grid.innerHTML = '';
    empty.classList.add('hidden');
    return;
  }

  if (headerBar) headerBar.classList.remove('hidden');
  syncSortControls();

  if (state.showBookmarksOnly) {
    heading.textContent = 'الأخبار والتقييمات المحفوظة';
  } else if (state.activeCategory === 'reviews') {
    heading.textContent = 'أحدث التقييمات المنشورة حديثاً (ألعاب وأفلام)';
  } else if (state.activeCategory !== 'all') {
    heading.textContent =
      state.sortBy === 'hot'
        ? `الأهم في ${CATEGORY_META[state.activeCategory].label}`
        : `قسم ${CATEGORY_META[state.activeCategory].label}`;
  } else {
    heading.textContent = state.sortBy === 'hot' ? 'الأهم الآن على الرادار' : 'أحدث إشارات الرادار';
  }

  const hero = pickHeroArticle(filtered);
  const heroId = hero ? hero.id : null;
  const cards = filtered.filter((a) => a.id !== heroId);
  countEl.textContent = filtered.length;

  if (filtered.length === 0) {
    grid.innerHTML = '';
    if (state.activeCategory === 'reviews' && !state.showBookmarksOnly && getFilteredReleases().length > 0) {
      empty.classList.add('hidden');
      grid.className = '';
      grid.innerHTML = '<div class="text-center py-8 px-4 bg-white dark:bg-carbon border border-dashed border-slate-300 dark:border-slate-700 text-sm text-slate-500 dark:text-slate-400">لا توجد تقييمات حديثة مطابقة للفلتر الحالي.</div>';
    } else {
      empty.classList.remove('hidden');
    }
    return;
  }
  empty.classList.add('hidden');

  if (cards.length === 0) {
    grid.innerHTML = '';
    return;
  }

  if (state.activeCategory === 'reviews' && !state.showBookmarksOnly) {
    renderReviewsList(grid, cards);
    return;
  }

  // Use Editorial Banding on normal browsing views; flat 3-col grid on search/bookmarks
  if (!state.searchQuery.trim() && !state.showBookmarksOnly) {
    grid.className = '';
    grid.innerHTML = renderBandedFeedHtml(cards, {
      buildCardHtml: buildNewsCardHtml,
      buildCompactRowHtml,
    });
  } else {
    grid.className = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5';
    grid.innerHTML = cards.map((a) => buildNewsCardHtml(a)).join('');
  }
}

function applyReaderScaleClass() {
  const dialog = document.getElementById('articleModalDialog');
  if (!dialog) return;
  dialog.classList.remove('reader-scale-sm', 'reader-scale-md', 'reader-scale-lg');
  dialog.classList.add(`reader-scale-${state.readerScale || 'md'}`);
}

function openArticleModal(articleId) {
  const a = state.articles.find((item) => item.id === articleId);
  if (!a) return;
  state.selectedArticleId = articleId;
  const wasRead = isArticleRead(articleId);
  markArticleRead(articleId);
  if (!wasRead) {
    // Refresh badges & read styling in background without disrupting modal opening
    renderAll();
  }

  const meta = CATEGORY_META[a.category] || CATEGORY_META.all;
  const scoreDisplay = formatScoreDisplay(a);
  const scorePct = getScorePercent(a);
  const isBookmarked = state.bookmarks.includes(a.id);
  const modal = document.getElementById('articleModal');
  const dialog = document.getElementById('articleModalDialog');
  const content = document.getElementById('articleModalContent');

  const cleanTitle = sanitizeDisplayText(a.title);
  const cleanBody = (a.body || [])
    .map((p) => sanitizeDisplayText(p))
    .filter((p) => p.length >= 20);
  const cleanExcerpt = sanitizeDisplayText(a.excerpt);
  const displayParagraphs = cleanBody.length > 0 ? cleanBody : cleanExcerpt ? [cleanExcerpt] : [];

  const cleanKeyPoints = (a.keyPoints || [])
    .map((pt) => sanitizeDisplayText(pt))
    .filter(Boolean);
  const firstBodyPrefix = (displayParagraphs[0] || '').slice(0, 75);
  const showKeyPointsBox =
    cleanKeyPoints.length >= 2 ||
    (a.category === 'reviews' && cleanKeyPoints.length >= 1 && !cleanKeyPoints[0].startsWith(firstBodyPrefix));

  const currentTags = new Set((a.tags || []).map((t) => String(t).toLowerCase()));
  const related = state.articles
    .filter((item) => item.id !== a.id && item.category === a.category)
    .map((item) => {
      const sharedTags = (item.tags || []).reduce(
        (acc, t) => acc + (currentTags.has(String(t).toLowerCase()) ? 1 : 0),
        0
      );
      return { item, score: sharedTags * 3 + getArticleHotScore(item) };
    })
    .sort((x, y) => y.score - x.score)
    .slice(0, 3)
    .map((x) => x.item);

  const clusterSources = Array.isArray(a.clusterSources) ? a.clusterSources : [];
  const totalSources = Math.max(1, a.sourceCount || 1 + clusterSources.length);
  const articleTopics = Array.isArray(a.topics) ? a.topics : [];
  const followedKeys = new Set(state.followedTopics.map((f) => f.key));

  const scaleBtnCls = (sz) =>
    state.readerScale === sz
      ? 'bg-volt text-obsidian border-volt font-black'
      : 'bg-[#0D1017] text-slate-300 border-slate-700 hover:border-volt font-bold';

  content.innerHTML = `
    <div>
      <div class="sticky top-0 z-20 flex items-center justify-between gap-2 px-4 sm:px-6 py-2.5 bg-obsidian/95 backdrop-blur-md border-b border-slate-800 text-slate-100">
        <div class="flex items-center gap-2 min-w-0 flex-wrap">
          <span class="px-2 py-0.5 text-[11px] font-black border ${meta.badge}">${escapeHtml(getSubBadgeLabel(a))}</span>
          ${a.source ? `<span dir="ltr" class="font-mono px-2 py-0.5 text-[10px] font-bold bg-panel text-volt border border-volt/35 truncate max-w-[160px]">${escapeClean(a.source)}</span>` : ''}
          ${totalSources >= 2 ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-black bg-signal text-obsidian border border-signal">🔥 ${escapeHtml(formatSourceCountLabel(totalSources))}</span>` : ''}
          ${a.originalTitle ? '<span class="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">✓ مترجم للعربية</span>' : ''}
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <div class="inline-flex items-center border border-slate-700 overflow-hidden" title="حجم خط القراءة">
            <button type="button" data-reader-scale="sm" class="px-2 py-1 text-[11px] border-l border-slate-700 transition cursor-pointer ${scaleBtnCls('sm')}">أ-</button>
            <button type="button" data-reader-scale="md" class="px-2 py-1 text-[11px] border-l border-slate-700 transition cursor-pointer ${scaleBtnCls('md')}">أ</button>
            <button type="button" data-reader-scale="lg" class="px-2 py-1 text-[11px] transition cursor-pointer ${scaleBtnCls('lg')}">أ+</button>
          </div>
          <button type="button" data-bookmark="${escapeHtml(a.id)}" title="حفظ الخبر" class="p-1.5 border border-slate-700 hover:border-volt transition cursor-pointer ${isBookmarked ? 'text-volt bg-volt/10' : 'text-slate-300'}">
            <svg class="w-4 h-4" viewBox="0 0 24 24" fill="${isBookmarked ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>
          </button>
          <button type="button" data-close-article-modal aria-label="إغلاق" class="p-1.5 bg-panel border border-volt/50 text-volt hover:bg-volt hover:text-obsidian transition cursor-pointer">
            <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
        </div>
      </div>

      <div class="relative aspect-video w-full overflow-hidden bg-obsidian">
        ${renderCardMediaHtml(a)}
        <div class="absolute inset-0 bg-gradient-to-t from-obsidian/80 via-transparent to-transparent pointer-events-none"></div>
      </div>

      <div class="p-5 sm:p-8 space-y-6">
        <header class="space-y-3 border-b border-slate-200 dark:border-slate-800 pb-5">
          <div class="flex items-center gap-3 flex-wrap text-xs font-bold text-slate-500 dark:text-slate-400">
            <span>${escapeClean(a.latestDateLabel || a.dateLabel)}</span>
            <span>•</span>
            <span>وقت القراءة: ${escapeClean(a.readTime || 'دقيقتان')}</span>
            ${a.source ? `<span>•</span><span>المصدر الرئيسي: ${escapeClean(a.source)}</span>` : ''}
            ${totalSources >= 2 ? `<span>•</span><span class="text-sky-700 dark:text-signal font-black">مغطى من ${escapeHtml(formatSourceCountLabel(totalSources))}</span>` : ''}
          </div>
          <h2 class="text-xl sm:text-[26px] font-black text-slate-950 dark:text-white leading-[1.45]">${formatBidiHtml(cleanTitle)}</h2>
          ${articleTopics.length > 0 ? `
            <div class="flex items-center gap-1.5 flex-wrap pt-1">
              ${articleTopics
                .map((t) => {
                  const isF = followedKeys.has(t.key);
                  return `
                    <button type="button" data-toggle-follow="${escapeHtml(t.key)}" data-follow-label="${escapeHtml(t.label)}" data-follow-cat="${escapeHtml(t.category || a.category)}" class="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-extrabold border transition cursor-pointer ${
                      isF
                        ? 'bg-volt text-obsidian border-volt'
                        : 'bg-slate-100 dark:bg-panel text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:border-volt'
                    }">
                      <span>${isF ? '✓ في رادارك:' : '+ رصد:'}</span>
                      <span>${formatBidiHtml(t.label)}</span>
                    </button>
                  `;
                })
                .join('')}
            </div>
          ` : ''}
        </header>

        ${scoreDisplay ? `
          <div class="p-4 bg-obsidian border border-volt/45 text-white m-chamfer-sm flex items-center justify-between gap-4">
            <div class="space-y-1">
              <p dir="ltr" class="font-mono text-[10px] text-volt tracking-widest">VERIFIED SCORE // ${escapeClean(a.source || 'RATING')}</p>
              <p class="text-base sm:text-lg font-black">${escapeClean(a.verdict || 'تقييم معتمد')}</p>
              ${a.reviewCount ? `<p class="text-xs text-slate-400">بناءً على ${escapeHtml(a.reviewCount)} مراجعة نقدية معتمدة</p>` : ''}
            </div>
            ${buildScoreRingHtml(scoreDisplay, scorePct, { large: true, label: a.verdict || scoreDisplay })}
          </div>
        ` : ''}

        ${showKeyPointsBox ? `
          <div class="bg-slate-100/90 dark:bg-[#090B10] border-r-4 border-crimson dark:border-volt p-4 sm:p-5 space-y-2.5">
            <h4 class="text-xs sm:text-sm font-black tracking-wide text-slate-900 dark:text-volt">أبرز النقاط</h4>
            <ul class="space-y-2 text-sm text-slate-700 dark:text-slate-200 leading-[1.8] list-disc list-inside">
              ${cleanKeyPoints.map((pt) => `<li>${formatBidiHtml(pt)}</li>`).join('')}
            </ul>
          </div>
        ` : ''}

        <div class="arabic-editorial-prose space-y-5 text-slate-800 dark:text-slate-200">
          ${displayParagraphs
            .map((p, idx) =>
              idx === 0
                ? `<p class="font-semibold text-slate-950 dark:text-white">${formatBidiHtml(p)}</p>`
                : `<p class="text-slate-700 dark:text-slate-300">${formatBidiHtml(p)}</p>`
            )
            .join('')}
        </div>

        ${clusterSources.length > 0 ? `
          <section class="bg-slate-100/90 dark:bg-[#090B10] border border-signal/45 border-r-4 border-r-signal p-4 sm:p-5 space-y-3">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <p dir="ltr" class="font-mono text-[10px] font-extrabold text-sky-700 dark:text-signal tracking-widest">MULTI_SOURCE_CLUSTER // ${totalSources} SOURCES</p>
                <h4 class="text-sm font-black text-slate-900 dark:text-white mt-0.5">تغطية المصادر الأخرى لنفس الخبر (${clusterSources.length})</h4>
              </div>
              <span class="px-2 py-0.5 text-[10px] font-black bg-signal/15 text-sky-800 dark:text-signal border border-signal/40">تم دمج التكرار تلقائياً</span>
            </div>
            <div class="space-y-2">
              ${clusterSources
                .map(
                  (cs) => `
                    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 bg-white dark:bg-carbon border border-slate-200 dark:border-slate-800 hover:border-signal transition">
                      <div class="min-w-0 space-y-1">
                        <div class="flex items-center gap-2 flex-wrap">
                          <span dir="ltr" class="font-mono px-2 py-0.5 text-[10px] font-black bg-obsidian text-signal border border-signal/40">${escapeClean(cs.source)}</span>
                          ${cs.dateLabel ? `<span class="text-[11px] font-semibold text-slate-500 dark:text-slate-400">${escapeClean(cs.dateLabel)}</span>` : ''}
                        </div>
                        <p class="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-slate-100 leading-snug">${formatBidiHtml(cs.title)}</p>
                      </div>
                      ${cs.sourceUrl ? `
                        <a href="${escapeHtml(cs.sourceUrl)}" target="_blank" rel="noopener noreferrer" class="shrink-0 inline-flex items-center justify-center gap-1 px-3 py-1.5 bg-slate-950 text-signal dark:bg-signal/15 dark:text-signal border border-signal/50 hover:bg-signal hover:text-obsidian text-[11px] font-black transition">
                          <span>المصدر</span>
                          <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" x2="21" y1="14" y2="3"/></svg>
                        </a>
                      ` : ''}
                    </div>
                  `
                )
                .join('')}
            </div>
          </section>
        ` : ''}

        ${a.sourceUrl ? `
          <div class="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800">
            <a href="${escapeHtml(a.sourceUrl)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-2 px-4 py-2.5 bg-slate-950 text-volt dark:bg-volt dark:text-obsidian text-sm font-black hover:opacity-90 transition m-chamfer-sm">
              <span>قراءة التقرير الكامل من المصدر (${escapeClean(a.source || 'المصدر الرسمي')})</span>
              <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" x2="21" y1="14" y2="3"/></svg>
            </a>
            <div class="flex flex-wrap gap-1.5">
              ${(a.tags || []).slice(0, 4).map((t) => `<span class="px-2.5 py-1 bg-slate-100 dark:bg-panel border border-slate-300 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-300">#${escapeClean(t)}</span>`).join('')}
            </div>
          </div>
        ` : `
          <div class="flex flex-wrap gap-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
            ${(a.tags || []).slice(0, 4).map((t) => `<span class="px-2.5 py-1 bg-slate-100 dark:bg-panel border border-slate-300 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-300">#${escapeClean(t)}</span>`).join('')}
          </div>
        `}

        <div class="bg-slate-100 dark:bg-[#090B10] border border-slate-300 dark:border-slate-800 p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div>
            <p class="text-sm font-black">انشر الخبر فوراً عبر حساباتك</p>
            <p class="text-xs text-slate-500 dark:text-slate-400">جهّز التغريدة أو رسالة الواتساب بضغطة واحدة</p>
          </div>
          <div class="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button type="button" data-share-x="${escapeHtml(a.id)}" class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-obsidian hover:bg-slate-800 text-white text-xs font-black cursor-pointer">نشر على X</button>
            <button type="button" data-share-wa="${escapeHtml(a.id)}" class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black cursor-pointer">إرسال عبر واتساب</button>
            <button type="button" data-copy-share="${escapeHtml(a.id)}" class="px-3 py-2 bg-slate-200 dark:bg-panel border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer">نسخ</button>
          </div>
        </div>

        ${related.length > 0 ? `
          <section class="pt-2 space-y-3">
            <h4 class="text-xs font-black tracking-wide text-slate-500 dark:text-slate-400">مواد ذات صلة في نفس القسم</h4>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              ${related
                .map(
                  (rel) => `
                    <button type="button" data-open-article="${escapeHtml(rel.id)}" class="text-right p-3 bg-slate-50 dark:bg-[#090B10] border border-slate-200 dark:border-slate-800 hover:border-volt transition cursor-pointer space-y-1">
                      <div class="text-[10px] font-bold text-slate-500 dark:text-slate-400">${escapeClean(rel.latestDateLabel || rel.dateLabel)}</div>
                      <div class="text-xs font-extrabold leading-snug line-clamp-2 text-slate-900 dark:text-slate-100">${formatBidiHtml(rel.title)}</div>
                    </button>
                  `
                )
                .join('')}
            </div>
          </section>
        ` : ''}
      </div>
    </div>
  `;

  applyReaderScaleClass();
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  if (dialog) dialog.scrollTop = 0;
  document.body.style.overflow = 'hidden';
}

function closeArticleModal() {
  const modal = document.getElementById('articleModal');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
  document.body.style.overflow = '';
}

function openSourcesModal() {
  const modal = document.getElementById('sourcesModal');
  const content = document.getElementById('sourcesModalContent');
  if (!modal || !content) return;
  renderSourcesModalContent(content, state);
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  document.body.style.overflow = 'hidden';
}

function closeSourcesModal() {
  const modal = document.getElementById('sourcesModal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
  document.body.style.overflow = '';
}

function openShareModal(articleId, platform = 'x') {
  const a = state.articles.find((item) => item.id === articleId);
  if (!a) return;
  state.shareModalArticleId = articleId;
  state.sharePlatform = platform;

  const modal = document.getElementById('shareModal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  document.body.style.overflow = 'hidden';
  updateShareModalUI();
}

function closeShareModal() {
  const modal = document.getElementById('shareModal');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
  document.body.style.overflow = '';
}

function updateShareModalUI() {
  const a = state.articles.find((item) => item.id === state.shareModalArticleId);
  if (!a) return;

  const tabX = document.getElementById('shareTabX');
  const tabWA = document.getElementById('shareTabWA');
  const textArea = document.getElementById('shareTextArea');

  if (state.sharePlatform === 'x') {
    tabX.className = 'flex items-center justify-center gap-2 py-2 text-sm font-black bg-obsidian text-volt border border-volt/50 transition cursor-pointer';
    tabWA.className = 'flex items-center justify-center gap-2 py-2 text-sm font-bold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition cursor-pointer';
  } else {
    tabWA.className = 'flex items-center justify-center gap-2 py-2 text-sm font-black bg-emerald-600 text-white transition cursor-pointer';
    tabX.className = 'flex items-center justify-center gap-2 py-2 text-sm font-bold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition cursor-pointer';
  }

  textArea.value = buildDefaultShareText(a, state.sharePlatform);
  syncShareLinks();
}

function syncShareLinks() {
  const textArea = document.getElementById('shareTextArea');
  const charCount = document.getElementById('shareCharCount');
  const launchLink = document.getElementById('shareLaunchLink');
  const launchLabel = document.getElementById('shareLaunchLabel');
  const text = textArea.value;

  if (state.sharePlatform === 'x') {
    charCount.textContent = `${text.length} / 280`;
    charCount.className = text.length > 280 ? 'text-xs font-mono text-crimson font-bold' : 'text-xs font-mono text-slate-400';
    launchLink.href = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
    launchLink.className = 'flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 font-black text-sm bg-obsidian text-volt border border-volt hover:bg-volt hover:text-obsidian transition m-chamfer-sm';
    launchLabel.textContent = 'نشر على X الآن';
  } else {
    charCount.textContent = `${text.length} حرف`;
    charCount.className = 'text-xs font-mono text-emerald-500';
    launchLink.href = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
    launchLink.className = 'flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 font-black text-sm bg-emerald-600 hover:bg-emerald-500 text-white transition m-chamfer-sm';
    launchLabel.textContent = 'إرسال عبر واتساب الآن';
  }
}

function toggleBookmark(articleId) {
  const idx = state.bookmarks.indexOf(articleId);
  if (idx === -1) {
    state.bookmarks.push(articleId);
    showToast('تم حفظ الخبر في المحفوظات');
  } else {
    state.bookmarks.splice(idx, 1);
    showToast('تمت إزالة الخبر من المحفوظات');
  }
  safeSetStorage(STORAGE_KEYS.bookmarks, state.bookmarks);
  renderAll();
}

function exportArticlesJSON() {
  const dataStr = JSON.stringify(state.articles, null, 2);
  const blob = new Blob([dataStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'shinshadi-radar-news.json';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast('تم تصدير قاعدة الأخبار JSON');
}

function updateRefreshUI() {
  const countdownEl = document.getElementById('nextRefreshCountdown');
  const updatedEl = document.getElementById('lastUpdatedLabel');
  const iconEl = document.getElementById('refreshIcon');
  const healthEl = document.getElementById('sourcesHealthBadge');
  const clusterEl = document.getElementById('clusterStatsBadge');

  if (countdownEl) {
    const remainingSec = Math.max(0, Math.ceil((state.nextRefreshAt - Date.now()) / 1000));
    const mins = String(Math.floor(remainingSec / 60)).padStart(2, '0');
    const secs = String(remainingSec % 60).padStart(2, '0');
    countdownEl.textContent = `${mins}:${secs}`;
  }

  if (iconEl) {
    iconEl.classList.toggle('animate-spin', state.isRefreshing);
  }

  if (healthEl && state.sourcesTotal) {
    healthEl.textContent = `${state.sourcesOk}/${state.sourcesTotal} SOURCES ONLINE`;
  }

  if (clusterEl) {
    if (state.clusteredCount > 0) {
      clusterEl.textContent = `دُمج ${state.clusteredCount} خبر مكرر`;
      clusterEl.classList.remove('hidden');
    } else {
      clusterEl.classList.add('hidden');
    }
  }

  if (updatedEl) {
    if (state.isRefreshing) {
      updatedEl.textContent = 'جاري مزامنة الأخبار والتقييمات الحية...';
    } else if (state.lastUpdatedAt) {
      const timeStr = new Date(state.lastUpdatedAt).toLocaleTimeString('ar-SA', {
        hour: '2-digit',
        minute: '2-digit',
      });
      updatedEl.textContent = `آخر مزامنة: ${timeStr} • تحديث تلقائي كل 5 دقائق`;
    }
  }

  const revCountdown = document.getElementById('reviewsCountdownPill');
  if (revCountdown) revCountdown.textContent = formatReviewsLiveCountdown();
  const revAgo = document.getElementById('reviewsLiveAgoText');
  if (revAgo) {
    revAgo.textContent = state.isRefreshingReviews ? 'جاري التحديث...' : formatReviewsSyncAgo();
  }
}

async function refreshLiveNews({ manual = false, silent = false } = {}) {
  if (state.isRefreshing) return;
  state.isRefreshing = true;
  updateRefreshUI();

  try {
    const endpoint = manual ? `/api/news?fresh=1&_t=${Date.now()}` : '/api/news';
    const res = await fetch(endpoint, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = await res.json();

    if (Array.isArray(payload.articles) && payload.articles.length > 0) {
      const prevIds = new Set(state.articles.map((a) => a.id));
      const newCount = payload.articles.filter((a) => !prevIds.has(a.id)).length;

      state.articles = [...state.userArticles, ...payload.articles];
      if (Array.isArray(payload.releases)) {
        state.releases = payload.releases;
        safeSetStorage(STORAGE_KEYS.releases, state.releases);
      }
      if (Array.isArray(payload.trendingTopics)) {
        state.trendingTopics = payload.trendingTopics;
        safeSetStorage(STORAGE_KEYS.trendingTopics, state.trendingTopics);
      }
      if (Array.isArray(payload.sourcesStatus)) {
        state.sourcesStatus = payload.sourcesStatus;
        safeSetStorage(STORAGE_KEYS.sourcesStatus, state.sourcesStatus);
      }
      state.lastUpdatedAt = payload.updatedAt || new Date().toISOString();
      state.reviewsLastUpdatedAt = state.lastUpdatedAt;
      state.sourcesOk = payload.sourcesOk;
      state.sourcesTotal = payload.sourcesTotal;
      state.clusteredCount = Number(payload.clusteredCount || 0);
      state.multiSourceStories = Number(payload.multiSourceStories || 0);
      safeSetStorage(STORAGE_KEYS.articles, state.articles);
      renderAll();

      if (manual) {
        showToast(newCount > 0 ? `تم التحديث — ${newCount} خبر وتقييم جديد!` : 'جميع الأخبار والتقييمات محدثة ✓');
      } else if (!silent && prevIds.size > 0 && newCount > 0) {
        showToast(`تحديث تلقائي: ${newCount} مادة جديدة في الرادار`);
      }
    } else if (manual) {
      showToast('تعذر جلب تحديثات جديدة حالياً');
    }
  } catch (err) {
    console.warn('Live refresh failed:', err);
    if (manual) showToast('تعذر الاتصال بخدمة التحديث حالياً');
  } finally {
    state.isRefreshing = false;
    state.nextRefreshAt = Date.now() + AUTO_REFRESH_MS;
    state.nextReviewsRefreshAt = Date.now() + REVIEWS_LIVE_REFRESH_MS;
    updateRefreshUI();
  }
}

async function refreshLiveReviews({ manual = false, silent = false } = {}) {
  if (state.isRefreshingReviews || state.isRefreshing) return;
  state.isRefreshingReviews = true;
  updateRefreshUI();

  try {
    const endpoint = `/api/news?only=reviews${manual ? '&fresh=1' : ''}&_t=${Date.now()}`;
    const res = await fetch(endpoint, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = await res.json();

    if (Array.isArray(payload.articles) && payload.articles.length > 0) {
      const prevReviewsMap = new Map(
        state.articles.filter((a) => a.category === 'reviews').map((a) => [a.id, a])
      );
      const freshIds = [];
      for (const rev of payload.articles) {
        const old = prevReviewsMap.get(rev.id);
        if (!old || old.score !== rev.score || old.reviewCount !== rev.reviewCount) {
          freshIds.push(rev.id);
        }
      }

      const nonReviews = state.articles.filter((a) => a.category !== 'reviews');
      const userReviews = state.userArticles.filter((a) => a.category === 'reviews');
      state.articles = [...userReviews, ...payload.articles, ...nonReviews];
      if (Array.isArray(payload.releases)) {
        state.releases = payload.releases;
        safeSetStorage(STORAGE_KEYS.releases, state.releases);
      }
      state.reviewsLastUpdatedAt = payload.updatedAt || new Date().toISOString();
      safeSetStorage(STORAGE_KEYS.articles, state.articles);

      if (freshIds.length > 0 && prevReviewsMap.size > 0) {
        freshIds.forEach((id) => state.freshlyArrivedReviewIds.add(id));
        setTimeout(() => {
          freshIds.forEach((id) => state.freshlyArrivedReviewIds.delete(id));
          if (state.activeCategory === 'reviews') renderAll();
        }, 22000);
      }

      renderAll();

      if (manual) {
        showToast(freshIds.length > 0 ? `تم التحديث — ${freshIds.length} تقييم جديد أو محدث!` : 'أحدث التقييمات وتواريخ الإصدارات محدثة ✓');
      } else if (!silent && freshIds.length > 0 && prevReviewsMap.size > 0) {
        showToast(`تحديث حي: ${freshIds.length} تقييم جديد!`);
      }
    } else if (manual) {
      showToast('لا توجد تقييمات جديدة حالياً');
    }
  } catch (err) {
    console.warn('Live reviews refresh failed:', err);
    if (manual) showToast('تعذر تحديث التقييمات حالياً');
  } finally {
    state.isRefreshingReviews = false;
    state.nextReviewsRefreshAt = Date.now() + REVIEWS_LIVE_REFRESH_MS;
    updateRefreshUI();
  }
}

async function refreshLiveDeals({ manual = false } = {}) {
  if (state.isRefreshingDeals) return;
  if (!manual && state.deals.length > 0 && Date.now() - state.dealsUpdatedAt < DEALS_CACHE_TTL_MS) {
    return;
  }
  state.isRefreshingDeals = true;
  if (state.activeCategory === 'deals') renderAll();

  try {
    const endpoint = manual ? `/api/deals?fresh=1&_t=${Date.now()}` : '/api/deals';
    const res = await fetch(endpoint, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = await res.json();
    if (Array.isArray(payload.deals)) {
      state.deals = payload.deals;
      state.dealsUpdatedAt = Date.now();
      safeSetStorage(STORAGE_KEYS.deals, { updatedAt: state.dealsUpdatedAt, deals: state.deals });
      if (manual) showToast(`تم تحديث ${state.deals.length} عرض ألعاب بالريال السعودي ✓`);
    }
  } catch (err) {
    console.warn('Deals refresh failed:', err);
    if (manual) showToast('تعذر تحديث العروض حالياً');
  } finally {
    state.isRefreshingDeals = false;
    renderAll();
  }
}

function openReleaseShare(releaseId, platform) {
  const rel = (state.releases || []).find((r) => r.id === releaseId);
  if (!rel) return;
  const plats = (rel.platforms || []).length ? `\n🎮 المنصات: ${rel.platforms.join(' • ')}` : '';
  const scoreLine = rel.score ? `\n⭐ تقييم مبكر: ${rel.scoreScale === '%' ? `${rel.score}%` : `${rel.score}/100`}` : '';
  const url = rel.sourceUrl || 'https://shinshadi-radar.vercel.app/#category=reviews';
  const text =
    platform === 'x'
      ? `📅 موعد إصدار ${rel.mediaLabel}: ${rel.title}\n🗓️ ${rel.dateLabelAr} (${rel.countdownLabel})${plats}${scoreLine}\n\n#ShinShadi_Radar #إصدارات\n${url}`
      : `*📅 ShinShadi Radar | موعد إصدار ${rel.mediaLabel}*\n*${rel.title}*\n🗓️ التاريخ: ${rel.dateLabelAr} (${rel.countdownLabel})${plats}${scoreLine}\n\n${sanitizeDisplayText(rel.summary)}\n\n🔗 التفاصيل: ${url}`;

  const targetUrl =
    platform === 'x'
      ? `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
  window.open(targetUrl, '_blank', 'noopener,noreferrer');
}

function openDealShare(dealId, platform) {
  const d = (state.deals || []).find((x) => x.id === dealId);
  if (!d) return;
  const priceText = d.isFree ? 'مجاني الآن 🎁' : `${d.salePriceSar} ر.س بدلاً من ${d.normalPriceSar} ر.س (خصم ${d.savingsPct}%)`;
  const text =
    platform === 'x'
      ? `🔥 عرض ألعاب PC | ${d.title}\n💰 ${priceText}\n🛒 المتجر: ${d.storeName}\n\n#عروض_الألعاب #ShinShadi_Radar\n${d.dealUrl}`
      : `*🔥 ShinShadi Radar | عرض ألعاب*\n*${d.title}*\n💰 السعر: *${priceText}*\n🛒 المتجر: ${d.storeName}\n\n🔗 رابط العرض: ${d.dealUrl}`;

  const targetUrl =
    platform === 'x'
      ? `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
  window.open(targetUrl, '_blank', 'noopener,noreferrer');
}

function startAutoRefreshLoop() {
  updateRefreshUI();
  setInterval(() => {
    const now = Date.now();
    if (!state.isRefreshing && now >= state.nextRefreshAt) {
      refreshLiveNews({ manual: false, silent: false });
    } else if (
      state.activeCategory === 'reviews' &&
      !state.showBookmarksOnly &&
      !document.hidden &&
      !state.isRefreshingReviews &&
      !state.isRefreshing &&
      now >= state.nextReviewsRefreshAt
    ) {
      refreshLiveReviews({ manual: false, silent: false });
    } else {
      updateRefreshUI();
    }
  }, 1000);

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      if (!state.isRefreshing && Date.now() >= state.nextRefreshAt) {
        refreshLiveNews({ manual: false, silent: false });
      } else if (
        state.activeCategory === 'reviews' &&
        !state.isRefreshingReviews &&
        Date.now() >= state.nextReviewsRefreshAt
      ) {
        refreshLiveReviews({ manual: false, silent: false });
      }
    }
  });
}

function resetToDefaultData() {
  state.userArticles = [];
  state.articles = [...DEFAULT_ARTICLES];
  state.releases = [];
  state.bookmarks = [];
  state.readIds = [];
  state.mutedSources = [];
  state.followedTopics = [];
  state.hideRead = false;
  state.shareCounts = {};
  safeSetStorage(STORAGE_KEYS.userArticles, []);
  safeSetStorage(STORAGE_KEYS.articles, state.articles);
  safeSetStorage(STORAGE_KEYS.releases, []);
  safeSetStorage(STORAGE_KEYS.bookmarks, []);
  safeSetStorage(STORAGE_KEYS.readIds, []);
  safeSetStorage(STORAGE_KEYS.mutedSources, []);
  safeSetStorage(STORAGE_KEYS.followedTopics, []);
  safeSetStorage(STORAGE_KEYS.hideRead, false);
  safeSetStorage(STORAGE_KEYS.shares, {});
  renderAll();
  refreshLiveNews({ manual: true });
}

function renderAll() {
  const filtered = getFilteredArticles();
  renderTicker();
  renderCategoryTabs();
  renderRatingsBanner();
  renderHero(filtered);
  renderGrid(filtered);
  renderReleasesSection();
  updateRefreshUI();
}

function switchCategory(nextCat) {
  state.activeCategory = nextCat;
  state.activeSubFilter = 'all';
  state.releaseMediaFilter = 'all';
  state.showBookmarksOnly = false;
  if (nextCat === 'reviews') {
    state.reviewsPageView = 'both';
    state.reviewSortField = 'date';
    state.reviewSortDir = 'desc';
    state.nextReviewsRefreshAt = Date.now() + REVIEWS_LIVE_REFRESH_MS;
    const lastRevSync = state.reviewsLastUpdatedAt ? new Date(state.reviewsLastUpdatedAt).getTime() : 0;
    if (Date.now() - lastRevSync > 45000 || !state.releases.length) {
      refreshLiveReviews({ manual: false, silent: true });
    }
  } else if (nextCat === 'deals') {
    refreshLiveDeals({ manual: false });
  }
  renderAll();
}

function handleHashDeepLink() {
  const hash = window.location.hash || '';
  if (hash.startsWith('#article=')) {
    const id = decodeURIComponent(hash.slice('#article='.length));
    if (state.articles.some((a) => a.id === id)) {
      openArticleModal(id);
    }
  } else if (hash.startsWith('#category=')) {
    const cat = decodeURIComponent(hash.slice('#category='.length));
    if (CATEGORY_META[cat]) {
      switchCategory(cat);
    }
  }
}

// Live cross-tab localStorage sync
window.addEventListener('storage', (e) => {
  if (!e.key) return;
  if (e.key === STORAGE_KEYS.bookmarks) state.bookmarks = safeGetStorage(STORAGE_KEYS.bookmarks, []);
  else if (e.key === STORAGE_KEYS.readIds) state.readIds = safeGetStorage(STORAGE_KEYS.readIds, []);
  else if (e.key === STORAGE_KEYS.mutedSources) state.mutedSources = safeGetStorage(STORAGE_KEYS.mutedSources, []);
  else if (e.key === STORAGE_KEYS.followedTopics) state.followedTopics = safeGetStorage(STORAGE_KEYS.followedTopics, []);
  else if (e.key === STORAGE_KEYS.hideRead) state.hideRead = Boolean(safeGetStorage(STORAGE_KEYS.hideRead, false));
  else if (e.key === STORAGE_KEYS.theme) applyTheme(safeGetStorage(STORAGE_KEYS.theme, 'dark'));
  else return;
  renderAll();
});

document.addEventListener('DOMContentLoaded', () => {
  applyTheme(state.theme);
  renderAll();
  handleHashDeepLink();
  window.addEventListener('hashchange', handleHashDeepLink);
  startAutoRefreshLoop();
  refreshLiveNews({ manual: false, silent: true }).then(() => handleHashDeepLink());

  document.getElementById('manualRefreshBtn')?.addEventListener('click', () => {
    if (state.activeCategory === 'reviews') refreshLiveReviews({ manual: true });
    else if (state.activeCategory === 'deals') refreshLiveDeals({ manual: true });
    else refreshLiveNews({ manual: true });
  });

  document.getElementById('themeToggleBtn')?.addEventListener('click', () => {
    applyTheme(state.theme === 'dark' ? 'light' : 'dark');
  });

  document.getElementById('openSourcesBtn')?.addEventListener('click', openSourcesModal);

  document.getElementById('brandHomeBtn')?.addEventListener('click', () => {
    state.activeCategory = 'all';
    state.activeSubFilter = 'all';
    state.reviewsPageView = 'both';
    state.releaseMediaFilter = 'all';
    state.showBookmarksOnly = false;
    state.searchQuery = '';
    const searchEl = document.getElementById('searchInput');
    if (searchEl) searchEl.value = '';
    renderAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  document.getElementById('searchInput')?.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    if (state.activeCategory === 'myradar' && state.searchQuery.trim()) {
      state.activeCategory = 'all';
    }
    renderAll();
  });

  document.getElementById('sortSelect')?.addEventListener('change', (e) => {
    state.sortBy = e.target.value;
    safeSetStorage(STORAGE_KEYS.sortBy, state.sortBy);
    if (state.activeCategory === 'reviews') {
      state.reviewSortField = e.target.value === 'score' ? 'score' : 'date';
      state.reviewSortDir = 'desc';
    }
    renderAll();
  });

  document.getElementById('bookmarksFilterBtn')?.addEventListener('click', () => {
    state.showBookmarksOnly = !state.showBookmarksOnly;
    renderAll();
  });

  document.getElementById('hideReadToggleBtn')?.addEventListener('click', () => {
    state.hideRead = !state.hideRead;
    safeSetStorage(STORAGE_KEYS.hideRead, state.hideRead);
    renderAll();
  });

  document.getElementById('resetFiltersBtn')?.addEventListener('click', () => {
    state.activeCategory = 'all';
    state.activeSubFilter = 'all';
    state.reviewsPageView = 'both';
    state.releaseMediaFilter = 'all';
    state.showBookmarksOnly = false;
    state.hideRead = false;
    state.searchQuery = '';
    safeSetStorage(STORAGE_KEYS.hideRead, false);
    const searchEl = document.getElementById('searchInput');
    if (searchEl) searchEl.value = '';
    renderAll();
  });

  // Delegated submit for custom topic follow inside My Radar
  document.body.addEventListener('submit', (e) => {
    if (e.target.id === 'customTopicFollowForm') {
      e.preventDefault();
      const input = document.getElementById('customTopicInput');
      const val = (input?.value || '').trim();
      if (!val || val.length < 2) return;
      const key = `custom:${val.toLowerCase().replace(/\s+/g, '_')}`;
      toggleFollowTopic(key, val, 'gaming');
    }
  });

  document.body.addEventListener('click', (e) => {
    const quickSortBtn = e.target.closest('[data-quick-sort]');
    if (quickSortBtn) {
      const nextSort = quickSortBtn.getAttribute('data-quick-sort');
      if (nextSort && nextSort !== state.sortBy) {
        state.sortBy = nextSort;
        safeSetStorage(STORAGE_KEYS.sortBy, state.sortBy);
        renderAll();
      }
      return;
    }

    const openSourcesTrigger = e.target.closest('[data-open-sources-modal]');
    if (openSourcesTrigger) {
      openSourcesModal();
      return;
    }

    const closeSourcesTrigger = e.target.closest('[data-close-sources-modal]');
    if (closeSourcesTrigger) {
      closeSourcesModal();
      return;
    }

    const muteBtn = e.target.closest('[data-toggle-mute-source]');
    if (muteBtn) {
      toggleMuteSource(muteBtn.getAttribute('data-toggle-mute-source'));
      return;
    }

    const unmuteAllBtn = e.target.closest('[data-unmute-all-sources]');
    if (unmuteAllBtn) {
      state.mutedSources = [];
      safeSetStorage(STORAGE_KEYS.mutedSources, []);
      showToast('تمت إعادة إظهار جميع المصادر');
      renderAll();
      renderSourcesModalContent(document.getElementById('sourcesModalContent'), state);
      return;
    }

    const hideReadModalBtn = e.target.closest('[data-toggle-hide-read]');
    if (hideReadModalBtn) {
      state.hideRead = !state.hideRead;
      safeSetStorage(STORAGE_KEYS.hideRead, state.hideRead);
      renderAll();
      renderSourcesModalContent(document.getElementById('sourcesModalContent'), state);
      return;
    }

    const followBtn = e.target.closest('[data-toggle-follow]');
    if (followBtn) {
      e.stopPropagation();
      toggleFollowTopic(
        followBtn.getAttribute('data-toggle-follow'),
        followBtn.getAttribute('data-follow-label'),
        followBtn.getAttribute('data-follow-cat') || 'gaming'
      );
      if (state.selectedArticleId && !document.getElementById('articleModal').classList.contains('hidden')) {
        openArticleModal(state.selectedArticleId);
      }
      return;
    }

    const filterTopicBtn = e.target.closest('[data-filter-topic]');
    if (filterTopicBtn) {
      const term = filterTopicBtn.getAttribute('data-filter-topic') || '';
      state.activeCategory = 'all';
      state.showBookmarksOnly = false;
      state.searchQuery = term;
      const searchEl = document.getElementById('searchInput');
      if (searchEl) searchEl.value = term;
      renderAll();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const dealsFilterBtn = e.target.closest('[data-deals-filter]');
    if (dealsFilterBtn) {
      state.dealsFilter = dealsFilterBtn.getAttribute('data-deals-filter');
      renderAll();
      return;
    }

    const dealsSortBtn = e.target.closest('[data-deals-sort]');
    if (dealsSortBtn) {
      state.dealsSort = dealsSortBtn.getAttribute('data-deals-sort');
      renderAll();
      return;
    }

    const refreshDealsBtn = e.target.closest('[data-refresh-deals-now]');
    if (refreshDealsBtn) {
      refreshLiveDeals({ manual: true });
      return;
    }

    const shareDealX = e.target.closest('[data-share-deal-x]');
    if (shareDealX) {
      e.stopPropagation();
      openDealShare(shareDealX.getAttribute('data-share-deal-x'), 'x');
      return;
    }

    const shareDealWA = e.target.closest('[data-share-deal-wa]');
    if (shareDealWA) {
      e.stopPropagation();
      openDealShare(shareDealWA.getAttribute('data-share-deal-wa'), 'wa');
      return;
    }

    const dockCatBtn = e.target.closest('[data-dock-cat]');
    if (dockCatBtn) {
      switchCategory(dockCatBtn.getAttribute('data-dock-cat'));
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const closeArtBtn = e.target.closest('[data-close-article-modal]');
    if (closeArtBtn) {
      closeArticleModal();
      return;
    }

    const scaleBtn = e.target.closest('[data-reader-scale]');
    if (scaleBtn) {
      state.readerScale = scaleBtn.getAttribute('data-reader-scale');
      safeSetStorage(STORAGE_KEYS.readerScale, state.readerScale);
      if (state.selectedArticleId) openArticleModal(state.selectedArticleId);
      else applyReaderScaleClass();
      return;
    }

    const catBtn = e.target.closest('[data-cat]');
    if (catBtn) {
      switchCategory(catBtn.getAttribute('data-cat'));
      return;
    }

    const togglePlatBtn = e.target.closest('[data-toggle-platform]');
    if (togglePlatBtn) {
      const plat = togglePlatBtn.getAttribute('data-toggle-platform');
      const target = `platform:${plat}`;
      state.activeSubFilter = state.activeSubFilter === target ? 'all' : target;
      if (state.reviewsPageView === 'releases') state.reviewsPageView = 'both';
      state.showBookmarksOnly = false;
      renderAll();
      return;
    }

    const subBtn = e.target.closest('[data-subfilter]');
    if (subBtn) {
      const nextSub = subBtn.getAttribute('data-subfilter');
      state.activeSubFilter = nextSub !== 'all' && state.activeSubFilter === nextSub ? 'all' : nextSub;
      state.showBookmarksOnly = false;
      renderAll();
      return;
    }

    const revViewBtn = e.target.closest('[data-reviews-view]');
    if (revViewBtn) {
      state.reviewsPageView = revViewBtn.getAttribute('data-reviews-view');
      renderAll();
      return;
    }

    const relFilterBtn = e.target.closest('[data-release-filter]');
    if (relFilterBtn) {
      state.releaseMediaFilter = relFilterBtn.getAttribute('data-release-filter');
      renderAll();
      return;
    }

    const revSortBtn = e.target.closest('[data-review-sort]');
    if (revSortBtn) {
      const field = revSortBtn.getAttribute('data-review-sort');
      if (state.reviewSortField === field) {
        state.reviewSortDir = state.reviewSortDir === 'desc' ? 'asc' : 'desc';
      } else {
        state.reviewSortField = field;
        state.reviewSortDir = 'desc';
      }
      renderAll();
      return;
    }

    const refreshRevNowBtn = e.target.closest('[data-refresh-reviews-now]');
    if (refreshRevNowBtn) {
      refreshLiveReviews({ manual: true });
      return;
    }

    const shareRelX = e.target.closest('[data-share-release-x]');
    if (shareRelX) {
      e.stopPropagation();
      openReleaseShare(shareRelX.getAttribute('data-share-release-x'), 'x');
      return;
    }

    const shareRelWA = e.target.closest('[data-share-release-wa]');
    if (shareRelWA) {
      e.stopPropagation();
      openReleaseShare(shareRelWA.getAttribute('data-share-release-wa'), 'wa');
      return;
    }

    const bmBtn = e.target.closest('[data-bookmark]');
    if (bmBtn) {
      e.stopPropagation();
      const id = bmBtn.getAttribute('data-bookmark');
      toggleBookmark(id);
      if (state.selectedArticleId === id && !document.getElementById('articleModal').classList.contains('hidden')) {
        openArticleModal(id);
      }
      return;
    }

    const shareXBtn = e.target.closest('[data-share-x]');
    if (shareXBtn) {
      e.stopPropagation();
      openShareModal(shareXBtn.getAttribute('data-share-x'), 'x');
      return;
    }

    const shareWABtn = e.target.closest('[data-share-wa]');
    if (shareWABtn) {
      e.stopPropagation();
      openShareModal(shareWABtn.getAttribute('data-share-wa'), 'wa');
      return;
    }

    const copyBtn = e.target.closest('[data-copy-share]');
    if (copyBtn) {
      e.stopPropagation();
      const id = copyBtn.getAttribute('data-copy-share');
      const art = state.articles.find((item) => item.id === id);
      if (art) {
        copyTextToClipboard(buildDefaultShareText(art, 'wa'));
        incrementShareCount(id);
      }
      return;
    }

    const openArt = e.target.closest('[data-open-article]');
    if (openArt) {
      openArticleModal(openArt.getAttribute('data-open-article'));
    }
  });

  document.getElementById('articleModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'articleModal') closeArticleModal();
  });

  document.getElementById('sourcesModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'sourcesModal') closeSourcesModal();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
      e.preventDefault();
      document.getElementById('searchInput')?.focus();
      return;
    }
    if (e.key === 'Escape') {
      if (!document.getElementById('shareModal').classList.contains('hidden')) {
        closeShareModal();
      } else if (!document.getElementById('sourcesModal').classList.contains('hidden')) {
        closeSourcesModal();
      } else if (!document.getElementById('articleModal').classList.contains('hidden')) {
        closeArticleModal();
      } else if (!document.getElementById('publishModal').classList.contains('hidden')) {
        document.getElementById('publishModal').classList.add('hidden');
        document.getElementById('publishModal').classList.remove('flex');
      }
    }
  });

  document.getElementById('closeShareModalBtn')?.addEventListener('click', closeShareModal);
  document.getElementById('shareModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'shareModal') closeShareModal();
  });
  document.getElementById('shareTabX')?.addEventListener('click', () => {
    state.sharePlatform = 'x';
    updateShareModalUI();
  });
  document.getElementById('shareTabWA')?.addEventListener('click', () => {
    state.sharePlatform = 'wa';
    updateShareModalUI();
  });
  document.getElementById('shareTextArea')?.addEventListener('input', syncShareLinks);
  document.getElementById('shareCopyBtn')?.addEventListener('click', () => {
    copyTextToClipboard(document.getElementById('shareTextArea').value);
    if (state.shareModalArticleId) incrementShareCount(state.shareModalArticleId);
  });
  document.getElementById('shareLaunchLink')?.addEventListener('click', () => {
    if (state.shareModalArticleId) incrementShareCount(state.shareModalArticleId);
  });

  const pubModal = document.getElementById('publishModal');
  document.getElementById('openPublishBtn')?.addEventListener('click', () => {
    pubModal.classList.remove('hidden');
    pubModal.classList.add('flex');
  });
  const closePub = () => {
    pubModal.classList.add('hidden');
    pubModal.classList.remove('flex');
  };
  document.getElementById('closePublishModalBtn')?.addEventListener('click', closePub);
  document.getElementById('cancelPublishBtn')?.addEventListener('click', closePub);
  pubModal?.addEventListener('click', (e) => {
    if (e.target.id === 'publishModal') closePub();
  });

  document.getElementById('publishForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const cat = document.getElementById('newCat').value;
    const scoreRaw = document.getElementById('newScore').value.trim();
    const title = document.getElementById('newTitle').value.trim();
    const excerpt = document.getElementById('newExcerpt').value.trim();
    const bodyRaw = document.getElementById('newBody').value.trim();
    const tagsRaw = document.getElementById('newTags').value.trim();
    const isBreaking = document.getElementById('newBreaking').checked;

    if (!title || !excerpt || !bodyRaw) return;

    const scoreVal = scoreRaw !== '' && !Number.isNaN(parseFloat(scoreRaw)) ? parseFloat(scoreRaw) : null;
    const today = new Date().toISOString().slice(0, 10);
    const newArt = {
      id: 'art-' + Date.now(),
      category: cat,
      subCategory:
        cat === 'reviews' ? 'game-review' : cat === 'cars' ? 'car-news' : cat === 'ai3d' ? 'ai' : 'news',
      score: scoreVal,
      scoreScale: scoreVal !== null ? (scoreVal <= 10 ? '10' : '100') : null,
      verdict: scoreVal !== null ? 'تقييم ShinShadi' : null,
      isBreaking,
      isFeatured: false,
      date: today,
      publishedAt: new Date().toISOString(),
      dateLabel: 'اليوم',
      readTime: 'دقيقتان',
      title,
      excerpt,
      keyPoints: [excerpt],
      body: bodyRaw.split('\n').filter(Boolean),
      tags: tagsRaw ? tagsRaw.split(',').map((s) => s.trim().replace(/^#/, '')).filter(Boolean) : ['ShinShadi_Radar'],
      image: CATEGORY_IMAGES[cat] || CATEGORY_IMAGES.gaming,
      source: 'ShinShadi Radar',
      shares: 0,
    };

    state.userArticles.unshift(newArt);
    state.articles.unshift(newArt);
    safeSetStorage(STORAGE_KEYS.userArticles, state.userArticles);
    safeSetStorage(STORAGE_KEYS.articles, state.articles);
    e.target.reset();
    closePub();
    renderAll();
    showToast('تم نشر الخبر في ShinShadi Radar!');
  });

  document.getElementById('openDevToolsBtn')?.addEventListener('click', exportArticlesJSON);
  document.getElementById('footerExportBtn')?.addEventListener('click', exportArticlesJSON);
  document.getElementById('footerResetBtn')?.addEventListener('click', resetToDefaultData);

  // Floating Back-to-Top Button
  const backToTopBtn = document.getElementById('backToTopBtn');
  if (backToTopBtn) {
    let backToTopTicking = false;
    const updateBackToTopVisibility = () => {
      const y = window.scrollY || document.documentElement.scrollTop || 0;
      backToTopBtn.classList.toggle('is-visible', y > 360);
      backToTopTicking = false;
    };
    window.addEventListener(
      'scroll',
      () => {
        if (!backToTopTicking) {
          backToTopTicking = true;
          window.requestAnimationFrame(updateBackToTopVisibility);
        }
      },
      { passive: true }
    );
    updateBackToTopVisibility();

    backToTopBtn.addEventListener('click', () => {
      const reducedMotion =
        window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({
        top: 0,
        behavior: reducedMotion ? 'auto' : 'smooth',
      });
    });
  }
});
