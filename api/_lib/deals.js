// Game Deals Radar in Saudi Riyals (SAR)
// Aggregates discounted PC games from CheapShark, normalizes editions via gameKey,
// picks the lowest SAR price across stores, and exposes store & price metadata.

export const USD_TO_SAR = 3.75;

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const FALLBACK_STORE_MAP = {
  '1': { id: '1', name: 'Steam', slug: 'steam' },
  '2': { id: '2', name: 'GamersGate', slug: 'gamersgate' },
  '3': { id: '3', name: 'GreenManGaming', slug: 'gmg' },
  '7': { id: '7', name: 'GOG', slug: 'gog' },
  '8': { id: '8', name: 'EA App', slug: 'ea' },
  '11': { id: '11', name: 'Humble Store', slug: 'humble' },
  '13': { id: '13', name: 'Ubisoft Store', slug: 'ubisoft' },
  '15': { id: '15', name: 'Fanatical', slug: 'fanatical' },
  '21': { id: '21', name: 'WinGameStore', slug: 'wingamestore' },
  '23': { id: '23', name: 'GameBillet', slug: 'gamebillet' },
  '25': { id: '25', name: 'Epic Games', slug: 'epic' },
  '27': { id: '27', name: 'Gamesplanet', slug: 'gamesplanet' },
  '35': { id: '35', name: 'DreamGame', slug: 'dreamgame' },
};

const EDITION_SUFFIX_RE =
  /\b(?:deluxe|ultimate|gold|goty|game\s+of\s+the\s+year|complete|definitive|standard|special|collectors?|collector's|digital|premium|anniversary|remastered|director'?s\s+cut|edition|bundle|pack)\b/gi;

export function normalizeGameDealKey(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/[™®©]/g, '')
    .replace(EDITION_SUFFIX_RE, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function usdToSar(usdValue) {
  const num = Number(usdValue);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num * USD_TO_SAR);
}

function ratingToArabic(pct) {
  const n = Number(pct);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n >= 90) return 'إشادة ساحقة';
  if (n >= 80) return 'إيجابي جداً';
  if (n >= 70) return 'إيجابي غالباً';
  if (n >= 55) return 'آراء متباينة';
  return 'مختلط';
}

export function deduplicateAndNormalizeDeals(rawDeals, storeMap = FALLBACK_STORE_MAP) {
  const byGame = new Map();

  for (const d of rawDeals || []) {
    if (!d?.title || !d?.dealID) continue;
    const saleUsd = parseFloat(d.salePrice);
    const normalUsd = parseFloat(d.normalPrice);
    if (!Number.isFinite(saleUsd) || !Number.isFinite(normalUsd) || normalUsd <= 0) continue;

    const savingsPct = Math.max(0, Math.min(100, Math.round(parseFloat(d.savings) || 0)));
    if (savingsPct < 15 && saleUsd > 0) continue;

    const storeInfo = storeMap[String(d.storeID)] || {
      id: String(d.storeID || 'other'),
      name: 'متجر ألعاب',
      slug: 'other',
    };
    const key = normalizeGameDealKey(d.title) || d.gameID || d.dealID;
    const steamPct = parseInt(d.steamRatingPercent, 10) || null;
    const metacritic = parseInt(d.metacriticScore, 10) || null;
    const dealRating = parseFloat(d.dealRating) || 0;

    // Upgrade Steam capsule thumbnails when steamAppID is available
    const image = d.steamAppID
      ? `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${d.steamAppID}/header.jpg`
      : d.thumb || './images/gaming.jpg';

    const candidate = {
      id: `deal-${d.dealID}`,
      gameKey: key,
      title: d.title.trim(),
      storeId: storeInfo.id,
      storeName: storeInfo.name,
      storeSlug: storeInfo.slug,
      salePriceUsd: Number(saleUsd.toFixed(2)),
      normalPriceUsd: Number(normalUsd.toFixed(2)),
      salePriceSar: usdToSar(saleUsd),
      normalPriceSar: Math.max(1, usdToSar(normalUsd)),
      savingsPct,
      isFree: saleUsd === 0,
      dealRating: Number(dealRating.toFixed(1)),
      steamRatingPercent: steamPct,
      steamRatingAr: ratingToArabic(steamPct),
      metacriticScore: metacritic && metacritic > 0 ? metacritic : null,
      image,
      fallbackImage: d.thumb || './images/gaming.jpg',
      dealUrl: `https://www.cheapshark.com/redirect?dealID=${encodeURIComponent(d.dealID)}`,
      storesCount: 1,
    };

    const existing = byGame.get(key);
    if (!existing) {
      byGame.set(key, candidate);
    } else {
      existing.storesCount += 1;
      // Keep the lowest sale price (or higher dealRating on tie)
      if (
        candidate.salePriceUsd < existing.salePriceUsd ||
        (candidate.salePriceUsd === existing.salePriceUsd && candidate.dealRating > existing.dealRating)
      ) {
        candidate.storesCount = existing.storesCount;
        byGame.set(key, candidate);
      }
    }
  }

  return Array.from(byGame.values())
    .sort((a, b) => {
      if (a.isFree !== b.isFree) return a.isFree ? -1 : 1;
      if (b.dealRating !== a.dealRating) return b.dealRating - a.dealRating;
      return b.savingsPct - a.savingsPct;
    })
    .slice(0, 36);
}

export async function fetchLiveGameDeals() {
  const [storesRes, dealsRes, freeRes] = await Promise.allSettled([
    fetch('https://www.cheapshark.com/api/1.0/stores', {
      signal: AbortSignal.timeout(5000),
      headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' },
    }),
    fetch(
      'https://www.cheapshark.com/api/1.0/deals?pageSize=60&sortBy=Deal%20Rating&onSale=1&lowerPrice=0&upperPrice=50&metacritic=65',
      {
        signal: AbortSignal.timeout(6000),
        headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' },
      }
    ),
    fetch(
      'https://www.cheapshark.com/api/1.0/deals?pageSize=12&sortBy=Savings&onSale=1&upperPrice=0',
      {
        signal: AbortSignal.timeout(5000),
        headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' },
      }
    ),
  ]);

  const storeMap = { ...FALLBACK_STORE_MAP };
  if (storesRes.status === 'fulfilled' && storesRes.value.ok) {
    try {
      const storesJson = await storesRes.value.json();
      for (const s of storesJson || []) {
        if (s?.storeID && s?.storeName) {
          const cleanSlug = s.storeName.toLowerCase().replace(/[^a-z0-9]+/g, '');
          storeMap[String(s.storeID)] = {
            id: String(s.storeID),
            name: s.storeName,
            slug: cleanSlug.includes('epic')
              ? 'epic'
              : cleanSlug.includes('steam')
                ? 'steam'
                : cleanSlug.includes('gog')
                  ? 'gog'
                  : cleanSlug.includes('humble')
                    ? 'humble'
                    : cleanSlug,
          };
        }
      }
    } catch {
      // Keep fallback store names
    }
  }

  const rawDeals = [];
  if (freeRes.status === 'fulfilled' && freeRes.value.ok) {
    try {
      const freeJson = await freeRes.value.json();
      if (Array.isArray(freeJson)) rawDeals.push(...freeJson);
    } catch {
      // Ignore
    }
  }
  if (dealsRes.status === 'fulfilled' && dealsRes.value.ok) {
    try {
      const dealsJson = await dealsRes.value.json();
      if (Array.isArray(dealsJson)) rawDeals.push(...dealsJson);
    } catch {
      // Ignore
    }
  }

  const deals = deduplicateAndNormalizeDeals(rawDeals, storeMap);
  return {
    updatedAt: new Date().toISOString(),
    currency: 'SAR',
    usdToSarRate: USD_TO_SAR,
    count: deals.length,
    deals,
  };
}
