import { CATEGORY_META, DEFAULT_FOLLOW_SUGGESTIONS, POSTER_THEMES } from './constants.js';
import {
  articleMatchesTopic,
  buildRadarWaveSvg,
  buildTacticalPosterHtml,
  escapeClean,
  escapeHtml,
  formatBidiHtml,
  formatSourceCountLabel,
} from './utils.js';

function buildTopicPulseBins(matchingArticles) {
  const bins = new Array(48).fill(0);
  const now = Date.now();
  for (const art of matchingArticles) {
    const timestamps = [
      art.publishedAt || art.date,
      ...(art.clusterSources || []).map((cs) => cs.publishedAt),
    ];
    for (const raw of timestamps) {
      const ts = new Date(raw || 0).getTime();
      if (!Number.isFinite(ts) || ts <= 0) continue;
      const ageH = Math.max(0, (now - ts) / 3600000);
      if (ageH < 48) {
        const idx = Math.max(0, Math.min(47, 47 - Math.floor(ageH)));
        bins[idx] += 1;
      }
    }
  }
  return bins;
}

export function getFollowedUnreadArticles(state) {
  if (!state.followedTopics.length) return [];
  const mutedSet = new Set(state.mutedSources.map((s) => s.toLowerCase()));
  const readSet = new Set(state.readIds);
  const matches = [];
  const seen = new Set();

  for (const art of state.articles) {
    if (art.category === 'reviews') continue;
    if (art.source && mutedSet.has(art.source.toLowerCase())) continue;
    if (readSet.has(art.id)) continue;
    if (seen.has(art.id)) continue;

    const matchedTopic = state.followedTopics.find((ft) =>
      articleMatchesTopic(art, ft.key, ft.label)
    );
    if (matchedTopic) {
      seen.add(art.id);
      matches.push({ art, topic: matchedTopic });
    }
  }

  return matches.sort((a, b) => {
    const ta = new Date(a.art.latestPublishedAt || a.art.publishedAt || 0).getTime();
    const tb = new Date(b.art.latestPublishedAt || b.art.publishedAt || 0).getTime();
    return tb - ta;
  });
}

export function renderMyRadarView(container, state, { buildCardHtml, buildCompactRowHtml }) {
  const followed = state.followedTopics || [];
  const readSet = new Set(state.readIds || []);
  const mutedSet = new Set((state.mutedSources || []).map((s) => s.toLowerCase()));
  const activeNews = state.articles.filter(
    (a) => a.category !== 'reviews' && (!a.source || !mutedSet.has(a.source.toLowerCase()))
  );

  const unreadItems = getFollowedUnreadArticles(state);
  const savedArticles = state.articles.filter((a) => state.bookmarks.includes(a.id));

  // Merge live trending topics with curated defaults, excluding already followed keys
  const followedKeys = new Set(followed.map((f) => f.key));
  const liveTrending = Array.isArray(state.trendingTopics) ? state.trendingTopics : [];
  const trendingByKey = new Map(liveTrending.map((t) => [t.key, t]));
  const suggestions = [];
  const seenSug = new Set();

  for (const item of [...liveTrending, ...DEFAULT_FOLLOW_SUGGESTIONS]) {
    if (followedKeys.has(item.key) || seenSug.has(item.key)) continue;
    seenSug.add(item.key);
    suggestions.push(item);
    if (suggestions.length >= 10) break;
  }

  const followedCardsHtml = followed.length
    ? `
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        ${followed
          .map((ft) => {
            const matching = activeNews.filter((a) => articleMatchesTopic(a, ft.key, ft.label));
            const unreadCount = matching.filter((a) => !readSet.has(a.id)).length;
            const uniqueSources = new Set();
            matching.forEach((a) => {
              if (a.source) uniqueSources.add(a.source);
              (a.clusterSources || []).forEach((cs) => cs.source && uniqueSources.add(cs.source));
            });
            const liveMeta = trendingByKey.get(ft.key);
            const pulseBins =
              liveMeta && Array.isArray(liveMeta.pulseBins) && liveMeta.pulseBins.some((v) => v > 0)
                ? liveMeta.pulseBins
                : buildTopicPulseBins(matching);
            const cat = ft.category || liveMeta?.category || 'gaming';
            const theme = POSTER_THEMES[cat] || POSTER_THEMES.gaming;
            const catMeta = CATEGORY_META[cat] || CATEGORY_META.gaming;

            return `
              <article class="tactical-poster border border-slate-300 dark:border-slate-800 hover:border-volt transition overflow-hidden flex flex-col justify-between min-h-[195px] p-4 m-chamfer-sm"
                style="--poster-from:${theme.from};--poster-to:${theme.to};--poster-glow:${theme.glow};">
                <div class="relative z-10 flex items-start justify-between gap-2">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="px-2 py-0.5 text-[10px] font-black border ${catMeta.badge}">${escapeHtml(catMeta.label)}</span>
                    ${unreadCount > 0 ? `<span class="px-2 py-0.5 text-[10px] font-black bg-volt text-obsidian">جديد: ${unreadCount}</span>` : ''}
                  </div>
                  <button type="button" data-toggle-follow="${escapeHtml(ft.key)}" data-follow-label="${escapeHtml(ft.label)}" data-follow-cat="${escapeHtml(cat)}" title="إلغاء رصد الموضوع" class="px-2 py-0.5 text-[10px] font-bold bg-obsidian/70 text-slate-300 hover:text-crimson border border-slate-700 hover:border-crimson transition cursor-pointer">
                    إلغاء ×
                  </button>
                </div>

                <div class="relative z-10 my-3 space-y-1 cursor-pointer" data-filter-topic="${escapeHtml(ft.label)}">
                  <h3 class="text-xl font-black text-white leading-tight hover:text-volt transition">${formatBidiHtml(ft.label)}</h3>
                  <p class="text-xs font-bold text-slate-300">الأخبار: ${matching.length} • المصادر: ${uniqueSources.size || 0}</p>
                </div>

                <div class="relative z-10 pt-2 border-t border-white/10 space-y-1">
                  <div class="flex items-center justify-between text-[10px] font-mono text-slate-400">
                    <span>48H_RADAR_PULSE</span>
                    <button type="button" data-filter-topic="${escapeHtml(ft.label)}" class="text-volt hover:underline font-sans font-bold cursor-pointer">عرض الأخبار ←</button>
                  </div>
                  ${buildRadarWaveSvg(pulseBins, theme.accent)}
                </div>
              </article>
            `;
          })
          .join('')}
      </div>
    `
    : `
      <div class="text-center py-10 px-4 bg-white dark:bg-carbon border border-dashed border-slate-300 dark:border-slate-700 space-y-2">
        <p class="font-mono text-xs text-crimson dark:text-volt">NO_TRACKED_SIGNALS</p>
        <p class="text-base font-black text-slate-900 dark:text-white">لا ترصد أي موضوع بعد</p>
        <p class="text-xs sm:text-sm text-slate-500 dark:text-slate-400">اختر من المواضيع الساخنة أدناه أو أضف أي لعبة أو شركة أو تقنية لتصلك أخبارها الجديدة هنا تلقائياً.</p>
      </div>
    `;

  container.innerHTML = `
    <div class="space-y-8">
      <!-- My Radar Tactical Header -->
      <section class="bg-white dark:bg-carbon border border-slate-300 dark:border-volt/40 p-5 sm:p-6 m-chamfer">
        <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div class="space-y-1.5">
            <p dir="ltr" class="font-mono text-[11px] font-extrabold text-crimson dark:text-volt tracking-widest">PERSONAL_RADAR // ZERO_ACCOUNT</p>
            <h1 class="text-2xl sm:text-3xl font-black text-slate-950 dark:text-white">راداري الشخصي</h1>
            <p class="text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300">
              الأخبار المحفوظة: <span class="font-mono text-slate-950 dark:text-volt">${savedArticles.length}</span>
              <span class="mx-1.5 opacity-50">•</span>
              المواضيع المرصودة: <span class="font-mono text-slate-950 dark:text-volt">${followed.length}</span>
              <span class="mx-1.5 opacity-50">•</span>
              إشارات غير مقروءة: <span class="font-mono text-crimson dark:text-signal">${unreadItems.length}</span>
            </p>
            <p class="text-xs text-slate-500 dark:text-slate-400">كل شيء محفوظ على جهازك فقط بلا تسجيل حساب، ويتزامن لحظياً بين تبويبات المتصفح.</p>
          </div>
          <div class="flex items-center gap-2 flex-wrap shrink-0">
            <button type="button" data-open-sources-modal class="inline-flex items-center gap-2 px-4 py-2.5 bg-slate-950 text-volt dark:bg-volt dark:text-obsidian font-black text-xs sm:text-sm hover:opacity-90 transition cursor-pointer m-chamfer-sm">
              <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="18" y2="18"/><circle cx="9" cy="6" r="2" fill="currentColor"/><circle cx="15" cy="12" r="2" fill="currentColor"/><circle cx="10" cy="18" r="2" fill="currentColor"/></svg>
              <span>المصادر والإعدادات${state.mutedSources.length ? ` (${state.mutedSources.length} مكتوم)` : ''}</span>
            </button>
          </div>
        </div>
      </section>

      <!-- Followed Topics Section -->
      <section class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-300 dark:border-slate-800 pb-2.5">
          <div class="flex items-center gap-2">
            <span class="w-2.5 h-2.5 bg-volt inline-block"></span>
            <h2 class="text-lg font-black">مواضيع ترصدها</h2>
            <span class="text-xs font-mono font-extrabold px-2 py-0.5 bg-slate-950 text-volt dark:bg-volt dark:text-obsidian">${followed.length}</span>
          </div>
          <form id="customTopicFollowForm" class="flex items-center gap-1.5 w-full sm:w-auto">
            <input id="customTopicInput" type="text" maxlength="40" placeholder="أضف موضوعاً للرصد (مثلاً: Elden Ring، Tesla)..." class="flex-1 sm:w-64 h-9 bg-white dark:bg-[#090B10] border border-slate-300 dark:border-slate-700 focus:border-volt px-3 text-xs font-bold focus:outline-none" />
            <button type="submit" class="h-9 px-3 bg-slate-950 text-volt dark:bg-volt dark:text-obsidian text-xs font-black hover:opacity-90 transition cursor-pointer m-chamfer-sm shrink-0">+ رصد</button>
          </form>
        </div>

        ${followedCardsHtml}

        <!-- Trending Suggestions -->
        ${suggestions.length ? `
          <div class="pt-2 space-y-2">
            <p class="text-xs font-extrabold text-slate-600 dark:text-slate-400">مواضيع مشتعلة الآن — اضغط للرصد الفوري:</p>
            <div class="flex items-center gap-2 flex-wrap">
              ${suggestions
                .map((s) => {
                  const catMeta = CATEGORY_META[s.category] || CATEGORY_META.gaming;
                  return `
                    <button type="button" data-toggle-follow="${escapeHtml(s.key)}" data-follow-label="${escapeHtml(s.label)}" data-follow-cat="${escapeHtml(s.category || 'gaming')}" class="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-carbon border border-slate-300 dark:border-slate-700 hover:border-volt hover:text-slate-950 dark:hover:text-volt text-xs font-extrabold transition cursor-pointer">
                      <span class="text-crimson dark:text-volt font-black">+</span>
                      <span>${formatBidiHtml(s.label)}</span>
                      <span class="text-[10px] font-mono text-slate-400">(${escapeHtml(catMeta.code)})</span>
                    </button>
                  `;
                })
                .join('')}
            </div>
          </div>
        ` : ''}
      </section>

      <!-- Unread From Followed Topics -->
      ${unreadItems.length > 0 ? `
        <section class="space-y-4">
          <div class="flex items-center justify-between gap-3 border-b border-slate-300 dark:border-slate-800 pb-2.5">
            <div class="flex items-center gap-2">
              <span class="w-2.5 h-2.5 bg-signal inline-block"></span>
              <h2 class="text-lg font-black">إشارات جديدة لمواضيعك</h2>
              <span class="text-xs font-mono font-extrabold px-2 py-0.5 bg-signal text-obsidian">${unreadItems.length}</span>
            </div>
            <span class="text-[11px] font-bold text-slate-500 dark:text-slate-400">تختفي تلقائياً بعد القراءة</span>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
            ${unreadItems
              .slice(0, 10)
              .map(({ art }) => buildCompactRowHtml(art))
              .join('')}
          </div>
        </section>
      ` : ''}

      <!-- Saved Stories -->
      <section class="space-y-4">
        <div class="flex items-center justify-between gap-3 border-b border-slate-300 dark:border-slate-800 pb-2.5">
          <div class="flex items-center gap-2">
            <span class="w-2.5 h-2.5 bg-amber-400 inline-block"></span>
            <h2 class="text-lg font-black">الأخبار المحفوظة</h2>
            <span class="text-xs font-mono font-extrabold px-2 py-0.5 bg-amber-400 text-obsidian">${savedArticles.length}</span>
          </div>
        </div>
        ${savedArticles.length
          ? `<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">${savedArticles.map((a) => buildCardHtml(a)).join('')}</div>`
          : `<div class="text-center py-8 px-4 bg-white dark:bg-carbon border border-dashed border-slate-300 dark:border-slate-700 text-xs sm:text-sm text-slate-500 dark:text-slate-400">اضغط على أيقونة الحفظ في أي خبر أو تقييم للعودة إليه هنا لاحقاً.</div>`
        }
      </section>
    </div>
  `;
}

export function renderDealsView(container, state) {
  const allDeals = Array.isArray(state.deals) ? state.deals : [];
  const filter = state.dealsFilter || 'all';
  const sort = state.dealsSort || 'rating';
  const q = (state.searchQuery || '').trim().toLowerCase();

  let list = [...allDeals];
  if (filter === 'free') {
    list = list.filter((d) => d.isFree);
  } else if (filter === 'under20') {
    list = list.filter((d) => d.salePriceSar <= 20);
  } else if (filter !== 'all') {
    list = list.filter((d) => d.storeSlug === filter);
  }

  if (q) {
    list = list.filter(
      (d) =>
        (d.title || '').toLowerCase().includes(q) ||
        (d.storeName || '').toLowerCase().includes(q)
    );
  }

  if (sort === 'savings') {
    list.sort((a, b) => b.savingsPct - a.savingsPct || a.salePriceSar - b.salePriceSar);
  } else if (sort === 'cheapest') {
    list.sort((a, b) => a.salePriceSar - b.salePriceSar || b.savingsPct - a.savingsPct);
  } else {
    list.sort((a, b) => {
      if (a.isFree !== b.isFree) return a.isFree ? -1 : 1;
      return (b.dealRating || 0) - (a.dealRating || 0);
    });
  }

  const freeCount = allDeals.filter((d) => d.isFree).length;
  const under20Count = allDeals.filter((d) => d.salePriceSar <= 20).length;
  const chipCls = (id) =>
    filter === id
      ? 'bg-slate-950 text-volt border-slate-950 dark:bg-volt dark:text-obsidian dark:border-volt font-black'
      : 'bg-white dark:bg-carbon text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:border-volt font-bold';
  const sortCls = (id) =>
    sort === id
      ? 'bg-signal text-obsidian border-signal font-black'
      : 'bg-white dark:bg-carbon text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:border-signal font-bold';

  container.innerHTML = `
    <div class="space-y-6">
      <!-- Deals Header Banner -->
      <section class="bg-white dark:bg-carbon border border-slate-300 dark:border-emerald-400/40 p-4 sm:p-5 m-chamfer space-y-4">
        <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div class="space-y-1">
            <div class="flex items-center gap-2 flex-wrap">
              <span dir="ltr" class="font-mono text-[11px] font-extrabold text-emerald-700 dark:text-emerald-400 tracking-widest">DEALS_RADAR // SAR PRICING</span>
              <span class="px-2 py-0.5 text-[10px] font-black bg-volt text-obsidian">أسعار محولة للريال السعودي</span>
            </div>
            <h1 class="text-xl sm:text-2xl font-black text-slate-950 dark:text-white">رادار عروض وتخفيضات ألعاب الـ PC بالريال السعودي</h1>
            <p class="text-xs text-slate-600 dark:text-slate-400">يقارن تلقائياً بين Steam و Epic Games و GOG و Humble و Fanatical لاختيار أرخص سعر لكل لعبة (بسعر صرف 3.75 ر.س للدولار).</p>
          </div>
          <button type="button" data-refresh-deals-now class="shrink-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-slate-950 text-volt dark:bg-volt dark:text-obsidian text-xs font-black hover:opacity-90 transition cursor-pointer m-chamfer-sm">
            <svg class="w-3.5 h-3.5 ${state.isRefreshingDeals ? 'animate-spin' : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg>
            <span>${state.isRefreshingDeals ? 'جاري التحديث...' : 'تحديث العروض'}</span>
          </button>
        </div>

        <div class="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
          <div class="flex items-center gap-1.5 flex-wrap">
            <button type="button" data-deals-filter="all" class="px-2.5 py-1 text-xs border transition cursor-pointer ${chipCls('all')}">الكل (${allDeals.length})</button>
            <button type="button" data-deals-filter="free" class="px-2.5 py-1 text-xs border transition cursor-pointer ${chipCls('free')}">مجاني الآن (${freeCount})</button>
            <button type="button" data-deals-filter="under20" class="px-2.5 py-1 text-xs border transition cursor-pointer ${chipCls('under20')}">تحت 20 ر.س (${under20Count})</button>
            <button type="button" data-deals-filter="steam" class="px-2.5 py-1 text-xs border transition cursor-pointer ${chipCls('steam')}">Steam</button>
            <button type="button" data-deals-filter="epic" class="px-2.5 py-1 text-xs border transition cursor-pointer ${chipCls('epic')}">Epic Games</button>
            <button type="button" data-deals-filter="gog" class="px-2.5 py-1 text-xs border transition cursor-pointer ${chipCls('gog')}">GOG</button>
            <button type="button" data-deals-filter="humble" class="px-2.5 py-1 text-xs border transition cursor-pointer ${chipCls('humble')}">Humble</button>
          </div>
          <div class="flex items-center gap-1.5">
            <button type="button" data-deals-sort="rating" class="px-2.5 py-1 text-[11px] border transition cursor-pointer ${sortCls('rating')}">أفضل صفقة</button>
            <button type="button" data-deals-sort="savings" class="px-2.5 py-1 text-[11px] border transition cursor-pointer ${sortCls('savings')}">أعلى خصم %</button>
            <button type="button" data-deals-sort="cheapest" class="px-2.5 py-1 text-[11px] border transition cursor-pointer ${sortCls('cheapest')}">الأرخص بالريال</button>
          </div>
        </div>
      </section>

      ${list.length === 0
        ? `
          <div class="text-center py-14 px-4 bg-white dark:bg-carbon border border-dashed border-slate-300 dark:border-slate-700 space-y-2">
            <p class="font-mono text-xs text-crimson dark:text-volt">DEALS_FEED</p>
            <p class="text-sm font-bold text-slate-600 dark:text-slate-300">${state.isRefreshingDeals ? 'جاري جلب أحدث تخفيضات الألعاب وتحويلها للريال السعودي...' : 'لا توجد عروض مطابقة للفلتر الحالي.'}</p>
          </div>
        `
        : `
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            ${list
              .map((d) => {
                const discountCls = d.isFree
                  ? 'bg-volt text-obsidian border-volt'
                  : d.savingsPct >= 70
                    ? 'bg-crimson text-white border-crimson'
                    : 'bg-emerald-500 text-obsidian border-emerald-400';

                return `
                  <article class="group flex flex-col justify-between bg-white dark:bg-carbon border border-slate-300 dark:border-slate-800 hover:border-volt shadow-sm transition overflow-hidden">
                    <div>
                      <div class="relative aspect-video overflow-hidden bg-obsidian">
                        <img src="${escapeHtml(d.image)}" alt="${escapeClean(d.title)}" loading="lazy" onerror="this.onerror=null;this.src='${escapeHtml(d.fallbackImage || './images/gaming.jpg')}'" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                        <div class="absolute inset-0 bg-gradient-to-t from-obsidian/90 via-transparent to-transparent"></div>
                        <div class="absolute top-3 right-3 flex items-center gap-1.5 flex-wrap">
                          <span dir="ltr" class="font-mono px-2 py-0.5 text-xs font-black border ${discountCls}">${d.isFree ? 'FREE 100%' : `-${d.savingsPct}%`}</span>
                          <span dir="ltr" class="font-mono px-2 py-0.5 text-[10px] font-black bg-obsidian/90 text-signal border border-signal/40">${escapeClean(d.storeName)}</span>
                        </div>
                        ${d.metacriticScore ? `
                          <div class="absolute bottom-3 left-3 bg-obsidian/95 border border-volt px-2 py-0.5 font-mono text-xs font-black text-volt">MC ${d.metacriticScore}</div>
                        ` : ''}
                      </div>

                      <div class="p-4 space-y-2.5">
                        <h3 class="font-extrabold text-[15px] leading-snug line-clamp-2 text-slate-950 dark:text-white">${formatBidiHtml(d.title)}</h3>
                        <div class="flex items-baseline justify-between gap-2 pt-1">
                          <div class="flex items-baseline gap-2">
                            <span class="text-xl font-black text-emerald-700 dark:text-volt">${d.isFree ? 'مجاني' : `${d.salePriceSar} ر.س`}</span>
                            <span class="text-xs font-bold text-slate-400 line-through">${d.normalPriceSar} ر.س</span>
                          </div>
                          ${d.steamRatingPercent ? `<span class="text-[11px] font-bold text-slate-500 dark:text-slate-300">★ ${d.steamRatingPercent}%</span>` : ''}
                        </div>
                      </div>
                    </div>

                    <div class="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50 dark:bg-[#090B10]">
                      <div class="flex items-center gap-1.5">
                        <button type="button" data-share-deal-x="${escapeHtml(d.id)}" title="مشاركة العرض على X" class="px-2 py-1.5 bg-obsidian hover:bg-slate-800 border border-slate-700 text-white text-xs font-black transition cursor-pointer">X</button>
                        <button type="button" data-share-deal-wa="${escapeHtml(d.id)}" title="مشاركة العرض على واتساب" class="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition cursor-pointer">واتساب</button>
                      </div>
                      <a href="${escapeHtml(d.dealUrl)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-950 text-volt dark:bg-volt dark:text-obsidian text-xs font-black hover:opacity-90 transition m-chamfer-sm">
                        <span>احصل على العرض</span>
                        <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" x2="21" y1="14" y2="3"/></svg>
                      </a>
                    </div>
                  </article>
                `;
              })
              .join('')}
          </div>
        `
      }
    </div>
  `;
}

export function renderSourcesModalContent(container, state) {
  const mutedSet = new Set((state.mutedSources || []).map((s) => s.toLowerCase()));
  const statusList =
    Array.isArray(state.sourcesStatus) && state.sourcesStatus.length > 0
      ? state.sourcesStatus
      : Array.from(
          new Map(
            state.articles
              .filter((a) => a.source)
              .map((a) => [
                a.source,
                {
                  name: a.source,
                  category: a.category,
                  ok: true,
                  count: state.articles.filter((x) => x.source === a.source).length,
                  isArabic: /[\u0600-\u06FF]/.test(a.source),
                },
              ])
          ).values()
        );

  const groupOrder = ['gaming', 'reviews', 'entertainment', 'pc', 'ai3d', 'cars'];
  const grouped = groupOrder
    .map((cat) => ({
      cat,
      label: CATEGORY_META[cat]?.label || cat,
      items: statusList.filter((s) => s.category === cat),
    }))
    .filter((g) => g.items.length > 0);

  container.innerHTML = `
    <div class="sticky top-0 z-20 flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090B10]">
      <div>
        <p dir="ltr" class="font-mono text-[10px] font-bold text-crimson dark:text-volt tracking-widest">RADAR_CONFIG // SOURCES &amp; FILTERS</p>
        <h3 class="font-black text-base text-slate-950 dark:text-white">المصادر والإعدادات (${statusList.length} مصدر)</h3>
      </div>
      <button type="button" data-close-sources-modal aria-label="إغلاق" class="p-1.5 bg-slate-200 dark:bg-panel border border-slate-300 dark:border-volt/40 text-slate-700 dark:text-volt hover:bg-volt hover:text-obsidian transition cursor-pointer">
        <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
    </div>

    <div class="p-5 space-y-5">
      <!-- Global Reading Preference -->
      <div class="p-3.5 bg-slate-100 dark:bg-[#080A0F] border border-slate-300 dark:border-slate-800 flex items-center justify-between gap-3">
        <div>
          <p class="text-sm font-black text-slate-950 dark:text-white">إخفاء الأخبار المقروءة تلقائياً</p>
          <p class="text-xs text-slate-500 dark:text-slate-400">يخفي المواد التي فتحتها سابقاً من القائمة الرئيسية (${state.readIds.length} مقروء).</p>
        </div>
        <button type="button" data-toggle-hide-read class="px-3 py-1.5 text-xs font-black border transition cursor-pointer ${state.hideRead ? 'bg-volt text-obsidian border-volt' : 'bg-white dark:bg-carbon text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'}">
          ${state.hideRead ? 'مفعّل ✓' : 'معطّل'}
        </button>
      </div>

      ${state.mutedSources.length > 0 ? `
        <div class="flex items-center justify-between gap-3 p-3 bg-crimson/10 border border-crimson/40">
          <span class="text-xs font-bold text-crimson">تم كتم ${state.mutedSources.length} مصدر حالياً.</span>
          <button type="button" data-unmute-all-sources class="px-3 py-1 bg-crimson text-white text-xs font-black cursor-pointer">إظهار كل المصادر</button>
        </div>
      ` : ''}

      <!-- Grouped Sources List -->
      <div class="space-y-5">
        ${grouped
          .map(
            (g) => `
              <div class="space-y-2.5">
                <div class="flex items-center gap-2">
                  <span class="w-2 h-2 bg-volt"></span>
                  <h4 class="text-xs font-black text-slate-700 dark:text-volt">${escapeHtml(g.label)} (${g.items.length})</h4>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  ${g.items
                    .map((src) => {
                      const isMuted = mutedSet.has(src.name.toLowerCase());
                      return `
                        <div class="flex items-center justify-between gap-2 p-2.5 bg-white dark:bg-[#080A0F] border ${isMuted ? 'border-slate-300 dark:border-slate-800 opacity-60' : 'border-slate-300 dark:border-slate-800 hover:border-volt/50'} transition">
                          <div class="min-w-0">
                            <div class="flex items-center gap-1.5 flex-wrap">
                              <span class="text-xs font-extrabold text-slate-900 dark:text-slate-100 truncate">${formatBidiHtml(src.name)}</span>
                              ${src.isArabic ? '<span class="px-1.5 py-0.2 text-[9px] font-black bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35">عربي</span>' : ''}
                            </div>
                            <p class="text-[10px] font-semibold mt-0.5 ${src.ok ? 'text-slate-500 dark:text-slate-400' : 'text-crimson'}">
                              ${src.ok ? `متصل • ${src.count} مادة` : 'تعذّر الوصول إليه الآن'}
                            </p>
                          </div>
                          <button type="button" data-toggle-mute-source="${escapeHtml(src.name)}" class="shrink-0 px-2.5 py-1 text-[10px] font-black border transition cursor-pointer ${
                            isMuted
                              ? 'bg-slate-200 dark:bg-panel text-slate-600 dark:text-slate-400 border-slate-400 dark:border-slate-700'
                              : 'bg-slate-950 text-volt dark:bg-volt/15 dark:text-volt border-volt/40'
                          }">
                            ${isMuted ? 'مكتوم' : 'نشط'}
                          </button>
                        </div>
                      `;
                    })
                    .join('')}
                </div>
              </div>
            `
          )
          .join('')}
      </div>
    </div>
  `;
}

// Editorial Banding layout: breaks monotonous 3-col grids into visual bands
export function renderBandedFeedHtml(cards, { buildCardHtml, buildCompactRowHtml }) {
  // Use clean 3-col grid if few cards
  if (cards.length < 7) {
    return `<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">${cards.map((a) => buildCardHtml(a)).join('')}</div>`;
  }

  const duo = cards.slice(0, 2);
  const compactSignals = cards.slice(2, 6);
  const rest = cards.slice(6);

  return `
    <div class="space-y-6">
      <!-- Band 1: Featured Duo (2-Column Highlight) -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
        ${duo.map((a) => buildCardHtml(a, { featuredBand: true })).join('')}
      </div>

      <!-- Band 2: Compact Tactical Signals Strip -->
      <div class="space-y-2.5">
        <div class="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
          <span dir="ltr" class="font-bold text-crimson dark:text-signal">QUICK_SIGNALS // RAPID_SCAN</span>
          <span class="font-sans font-bold">مسح سريع للإشارات</span>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          ${compactSignals.map((a) => buildCompactRowHtml(a)).join('')}
        </div>
      </div>

      <!-- Band 3: Standard 3-Column Radar Grid -->
      ${rest.length > 0 ? `
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          ${rest.map((a) => buildCardHtml(a)).join('')}
        </div>
      ` : ''}
    </div>
  `;
}

export function renderCardMediaHtml(a, { compact = false } = {}) {
  const hasRealImg = Boolean(a.image && /^https?:\/\//i.test(a.image));
  if (!hasRealImg) {
    return buildTacticalPosterHtml(a.title, a.category, a.source, { compact });
  }
  const fallbackPoster = buildTacticalPosterHtml(a.title, a.category, a.source, { compact });
  return `
    <img src="${escapeHtml(a.image)}" alt="${escapeClean(a.title)}" loading="lazy"
      onerror="this.style.display='none'; if (this.nextElementSibling) this.nextElementSibling.classList.remove('hidden');"
      class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
    <div class="hidden w-full h-full">${fallbackPoster}</div>
  `;
}
