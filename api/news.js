import { getCache, metric } from '@vercel/functions';
import crypto from 'node:crypto';
import { clusterAndScoreArticles } from './_lib/clustering.js';

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const RSS_FEEDS = [
  // 1. ألعاب فيديو — 10 مصادر
  { category: 'gaming', subCategory: 'news', source: 'IGN', url: 'https://feeds.feedburner.com/ign/games-all', limit: 4 },
  { category: 'gaming', subCategory: 'news', source: 'GameSpot', url: 'https://www.gamespot.com/feeds/game-news/', limit: 4 },
  { category: 'gaming', subCategory: 'news', source: 'VGC', url: 'https://www.videogameschronicle.com/feed/', limit: 3 },
  { category: 'gaming', subCategory: 'news', source: 'Eurogamer', url: 'https://www.eurogamer.net/feed', limit: 3 },
  { category: 'gaming', subCategory: 'news', source: 'TrueGaming', url: 'https://www.true-gaming.net/home/feed/', limit: 4 },
  { category: 'gaming', subCategory: 'news', source: 'VGA4A', url: 'https://vga4a.com/feed/', limit: 3 },
  { category: 'gaming', subCategory: 'news', source: 'IGN الشرق الأوسط', url: 'https://me.ign.com/ar/feed.xml', limit: 4 },
  { category: 'gaming', subCategory: 'news', source: 'Insider Gaming', url: 'https://insider-gaming.com/feed/', limit: 3 },
  { category: 'gaming', subCategory: 'news', source: 'Gematsu', url: 'https://www.gematsu.com/feed', limit: 3 },
  { category: 'gaming', subCategory: 'news', source: 'GamesRadar+', url: 'https://www.gamesradar.com/feeds.xml', limit: 3 },

  // 2. تقييمات (تُضاف إلى Metacritic ألعاب/أفلام + OpenCritic + Rotten Tomatoes + IMDb — أحدث التقييمات فقط)
  { category: 'reviews', subCategory: 'game-review', ratingPlatform: 'ign', source: 'IGN Reviews', url: 'https://feeds.feedburner.com/ign/reviews', limit: 6 },
  { category: 'reviews', subCategory: 'game-review', ratingPlatform: 'gamespot', source: 'GameSpot Reviews', url: 'https://www.gamespot.com/feeds/reviews/', limit: 6 },

  // 3. ترفيه — 7 مصادر (سينما + أنمي + مانجا + مانهوا كورية)
  { category: 'entertainment', subCategory: 'anime', source: 'Crunchyroll العربية', url: 'https://cr-news-api-service.prd.crunchyrollsvc.com/v1/ar-SA/rss', limit: 5 },
  { category: 'entertainment', subCategory: 'anime', source: 'Anime Corner', url: 'https://animecorner.me/feed/', limit: 4 },
  { category: 'entertainment', subCategory: 'manga', source: 'أخبار المانجا', url: 'https://news.google.com/rss/search?q=manga+new+chapter+OR+volume+release&hl=en-US&gl=US&ceid=US:en', limit: 4 },
  { category: 'entertainment', subCategory: 'manhwa', source: 'مانهوا كورية', url: 'https://news.google.com/rss/search?q=manhwa+OR+webtoon+korean+comics&hl=en-US&gl=US&ceid=US:en', limit: 5 },
  { category: 'entertainment', subCategory: 'manga', source: 'CBR Anime & Manga', url: 'https://www.cbr.com/feed/category/anime-news/', limit: 3 },
  { category: 'entertainment', subCategory: 'cinema', source: 'IGN Movies', url: 'https://feeds.feedburner.com/ign/movies-all', limit: 4 },
  { category: 'entertainment', subCategory: 'cinema', source: 'Variety Cinema', url: 'https://variety.com/v/film/feed/', limit: 4 },

  // 4. PC — 9 مصادر (هاردوير وألعاب الـ PC)
  { category: 'pc', subCategory: 'hardware', source: "Tom's Hardware", url: 'https://www.tomshardware.com/feeds/all', limit: 5 },
  { category: 'pc', subCategory: 'pc-gaming', source: 'PC Gamer', url: 'https://www.pcgamer.com/rss/', limit: 4 },
  { category: 'pc', subCategory: 'hardware', source: 'عرب هاردوير', url: 'https://arabhardware.net/feed/', limit: 5 },
  { category: 'pc', subCategory: 'hardware', source: 'VideoCardz', url: 'https://videocardz.com/rss-feed', limit: 4 },
  { category: 'pc', subCategory: 'hardware', source: 'TechPowerUp', url: 'https://www.techpowerup.com/rss/news', limit: 3 },
  { category: 'pc', subCategory: 'pc-gaming', source: 'Rock Paper Shotgun', url: 'https://www.rockpapershotgun.com/feed', limit: 3 },
  { category: 'pc', subCategory: 'pc-gaming', source: 'PCGamesN', url: 'https://www.pcgamesn.com/mainrss.xml', limit: 3 },
  { category: 'pc', subCategory: 'pc-gaming', source: 'DSOGaming', url: 'https://www.dsogaming.com/feed/', limit: 3 },
  { category: 'pc', subCategory: 'hardware', source: 'TechSpot', url: 'https://www.techspot.com/backend.xml', limit: 3 },

  // 5. الذكاء الاصطناعي والطباعة ثلاثية الأبعاد (AI & 3D Printing) — 9 مصادر متخصصة
  { category: 'ai3d', subCategory: 'ai', source: 'عالم التقنية (AI)', url: 'https://www.tech-wd.com/wd/tag/%d8%a7%d9%84%d8%b0%d9%83%d8%a7%d8%a1-%d8%a7%d9%84%d8%a7%d8%b5%d8%b7%d9%86%d8%a7%d8%b9%d9%8a/feed/', limit: 5 },
  { category: 'ai3d', subCategory: 'ai', source: 'TechCrunch AI', url: 'https://techcrunch.com/category/artificial-intelligence/feed/', limit: 4 },
  { category: 'ai3d', subCategory: 'ai', source: 'The Verge AI', url: 'https://www.theverge.com/rss/ai-artificial-intelligence/index.xml', limit: 4 },
  { category: 'ai3d', subCategory: 'ai', source: 'Ars Technica AI', url: 'https://arstechnica.com/ai/feed/', limit: 3 },
  { category: 'ai3d', subCategory: 'ai', source: 'أخبار AI عربية', url: 'https://news.google.com/rss/search?q=%D8%A7%D9%84%D8%B0%D9%83%D8%A7%D8%A1+%D8%A7%D9%84%D8%A7%D8%B5%D8%B7%D9%86%D8%A7%D8%B9%D9%8A+OR+OpenAI+OR+Gemini+OR+Claude&hl=ar&gl=SA&ceid=SA:ar', limit: 4 },
  { category: 'ai3d', subCategory: '3d-printing', source: '3D Printing Industry', url: 'https://3dprintingindustry.com/feed/', limit: 4 },
  { category: 'ai3d', subCategory: '3d-printing', source: '3D Natives', url: 'https://www.3dnatives.com/en/feed/', limit: 4 },
  { category: 'ai3d', subCategory: '3d-printing', source: '3DPrint.com', url: 'https://3dprint.com/feed/', limit: 4 },
  { category: 'ai3d', subCategory: '3d-printing', source: 'أخبار الطباعة 3D', url: 'https://news.google.com/rss/search?q=%223D+printing%22+OR+%223D+printer%22+OR+%22Bambu+Lab%22+OR+Prusa+OR+Creality&hl=en-US&gl=US&ceid=US:en', limit: 4 },

  // 6. سيارات — 5 مصادر (أخبار ومراجعات)
  { category: 'cars', subCategory: 'car-news', source: 'عرب جي تي', url: 'https://arabgt.com/feed/', limit: 5 },
  { category: 'cars', subCategory: 'car-news', source: 'المربع نت', url: 'https://www.almuraba.net/feed/', limit: 5 },
  { category: 'cars', subCategory: 'car-news', source: 'Motor1 News', url: 'https://www.motor1.com/rss/news/all/', limit: 4 },
  { category: 'cars', subCategory: 'car-review', source: 'Motor1 Reviews', url: 'https://www.motor1.com/rss/reviews/all/', limit: 4 },
  { category: 'cars', subCategory: 'car-review', source: 'Car and Driver', url: 'https://www.caranddriver.com/rss/all.xml/', limit: 4 },
];

const FALLBACK_IMAGES = {
  gaming: './images/gaming.jpg',
  reviews: './images/reviews.jpg',
  entertainment: './images/anime.jpg',
  pc: './images/pc.jpg',
  ai3d: './images/ai.jpg',
  cars: './images/cars.jpg',
};

const CATEGORY_AR_NAMES = {
  gaming: 'ألعاب الفيديو',
  reviews: 'التقييمات والمراجعات',
  entertainment: 'الترفيه والسينما والأنمي',
  pc: 'الحاسوب والهاردوير (PC)',
  ai3d: 'الذكاء الاصطناعي والطباعة ثلاثية الأبعاد',
  cars: 'عالم السيارات',
};

const SUBCATEGORY_AR_NAMES = {
  news: 'أخبار الألعاب',
  'game-review': 'تقييمات الألعاب',
  'cinema-review': 'تقييمات السينما والأفلام',
  anime: 'عالم الأنمي',
  manga: 'المانجا اليابانية',
  manhwa: 'المانهوا الكورية',
  cinema: 'السينما والأفلام',
  hardware: 'هاردوير الحاسوب',
  'pc-gaming': 'ألعاب الـ PC',
  ai: 'الذكاء الاصطناعي',
  '3d-printing': 'الطباعة ثلاثية الأبعاد',
  'car-news': 'أخبار السيارات',
  'car-review': 'مراجعات وتجارب السيارات',
};

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ensp: ' ',
  emsp: ' ',
  thinsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  laquo: '«',
  raquo: '»',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  bull: '•',
  middot: '·',
  copy: '©',
  reg: '®',
  trade: '™',
  times: '×',
  deg: '°',
  euro: '€',
  pound: '£',
};

function decodeEntitiesOnce(str) {
  if (!str) return '';
  return str
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&([a-zA-Z]+);/g, (match, name) => NAMED_ENTITIES[name.toLowerCase()] ?? match);
}

// Iteratively decode double/triple-encoded RSS HTML entities (e.g. &amp;lt;a href=...&amp;gt;)
function decodeEntitiesDeep(str) {
  if (!str) return '';
  let out = String(str);
  for (let pass = 0; pass < 3; pass += 1) {
    const next = decodeEntitiesOnce(out);
    if (next === out) break;
    out = next;
  }
  return out;
}

function unwrapCdata(str) {
  if (!str) return '';
  return str.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim();
}

// Strip all unwanted URLs, broken HTML fragments, Google News tokens, and RSS CTA clutter
function stripUnwantedLinksAndClutter(text) {
  if (!text) return '';
  let out = decodeEntitiesDeep(String(text));

  // Remove complete or broken HTML/XML tags (including Arabic-translated broken tags like <أ href=...>)
  out = out
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/?[a-zA-Z\u0600-\u06FF][^>]{0,600}>/g, ' ')
    // Broken/truncated opening tag without closing '>'
    .replace(/<[a-zA-Z\u0600-\u06FF]+\s+(?:href|src|class|style|width|height|alt|target|rel)\s*=[\s\S]*$/gi, ' ');

  // Convert Markdown links [label](url) -> keep label if meaningful, drop URL
  out = out.replace(/\[([^\]]+)\]\((?:https?:\/\/|www\.)[^)]+\)/gi, (_, label) => {
    const clean = label.trim();
    if (/^(?:https?:\/\/|www\.|read more|click here|link|source|here|اقرأ المزيد|اضغط هنا|المصدر)/i.test(clean)) {
      return '';
    }
    return clean;
  });

  // Strip angle-bracketed URLs, bare URLs, www links, and Google News base64 strings
  out = out
    .replace(/<\s*(?:https?:\/\/|www\.)[^>]+>/gi, ' ')
    .replace(/\bhttps?:\/\/[^\s"'<>)\]]+/gi, ' ')
    .replace(/\bwww\.[a-z0-9.-]+\.[a-z]{2,}[^\s"'<>)\]]*/gi, ' ')
    .replace(/\b(?:news\.google\.com|bit\.ly|t\.co|amzn\.to|tinyurl\.com|buff\.ly|ow\.ly)\/\S+/gi, ' ')
    .replace(/\bCBMi[A-Za-z0-9_-]{16,}(?:\?oc=\d+)?/g, ' ')
    // Strip leftover HTML attributes that sometimes survive broken RSS snippets
    .replace(/\b(?:target|rel|href|src|hspace|vspace|align|width|height)\s*=\s*["'][^"']*["']/gi, ' ')
    .replace(/\b(?:target|rel)\s*=\s*_blank\b/gi, ' ')
    .replace(/\?oc=\d+\b/gi, ' ')
    .replace(/\butm_[a-z_]+=[^\s&]+/gi, ' ');

  // Remove common English & Arabic RSS boilerplate, affiliate disclosures, and "read more" tails
  const boilerplatePatterns = [
    /ظهرت المقالة[\s\S]*?أولاً على[\s\S]*$/i,
    /التدوينة[\s\S]*?ظهرت أولاً على[\s\S]*$/i,
    /المقال[\s\S]*?ظهر أولاً على[\s\S]*$/i,
    /The post[\s\S]*?appeared first on[\s\S]*$/i,
    /This article originally appeared on[\s\S]*$/i,
    /Originally published (?:on|at)[\s\S]*$/i,
    /(?:^|[\s.،!؟])(?:اقرأ المقال كاملاً?|قراءة المقال كاملاً?|اقرأ المزيد(?:\s+هنا)?|تابع القراءة(?:\s+هنا)?|اضغط هنا(?:\s+للمزيد)?|للمزيد من التفاصيل\s*[:.]?\s*)$/gi,
    /(?:^|[\s.!?;])(?:Read more|Read the full (?:article|story|review|post)|Read full (?:article|story)|Continue reading|View (?:the )?full (?:article|story)|Click here(?: to [^.]+)?|Learn more here|Full story(?: here)?|See more at[^.]+)\s*[.…→»]*\s*$/gi,
    /(?:Subscribe to our newsletter|Sign up for (?:our|the) newsletter|Follow us on (?:X|Twitter|Facebook|Instagram|YouTube|Google News)|Join our Discord)[^.!?]*[.!?]?/gi,
    /(?:Image credit|Photo credit|Featured image|Credit|Source)\s*:\s*[^.\n]+(?:\.|$)/gi,
    /(?:Disclosure|Affiliate disclosure|Editor's note)\s*:[\s\S]*$/gi,
    /\(\s*(?:via|source|link|image|photo)\s*[:.]?\s*\)/gi,
    /\[\s*(?:…|\.\.\.|link|image|video|source)\s*\]/gi,
    /\[…\]|\[\.\.\.\]/g,
  ];

  // If RSS source itself truncated the snippet with [...] or […], remove marker and any broken trailing fragment
  const hadEllipsisTruncation = /(?:\[…\]|\[\.\.\.\]|…\s*$|\.\.\.\s*$)/.test(out);

  for (const re of boilerplatePatterns) {
    out = out.replace(re, ' ');
  }

  out = out
    .replace(/\u200f|\u200e|\u00a0/g, ' ')
    .replace(/\(\s*\)|\[\s*\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (hadEllipsisTruncation && out.length > 90) {
    // If there is a complete sentence ending near the end followed by a dangling fragment (< 65 chars without terminal punctuation), trim to the complete sentence
    const m = out.match(/^([\s\S]{70,}[.!?؟]["»”]?)\s+([^.!?؟]{1,65})$/);
    if (m) {
      out = m[1].trim();
    }
  }

  return out;
}

function stripHtml(html) {
  if (!html) return '';
  // Decode entities FIRST so XML-escaped HTML like &lt;a href="..."&gt; and &lt;img ... /&gt; gets stripped cleanly
  const decoded = decodeEntitiesDeep(html);
  const noTags = decoded
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<figure[\s\S]*?<\/figure>/gi, ' ')
    .replace(/<figcaption[\s\S]*?<\/figcaption>/gi, ' ')
    .replace(/<form[\s\S]*?<\/form>/gi, ' ')
    .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(?:p|div|li|h[1-6]|blockquote|tr)>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');

  return stripUnwantedLinksAndClutter(noTags);
}

// Trim text cleanly at sentence or word boundary — never cut mid-word or leave dangling Arabic particles
function trimCleanly(text, maxChars) {
  if (!text) return '';
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) return clean;

  const slice = clean.slice(0, maxChars);

  // Prefer ending on a complete sentence between 52% and 100% of maxChars
  const minSentenceIdx = Math.floor(maxChars * 0.52);
  let bestSentenceEnd = -1;
  const sentenceRe = /[.!?؟](?=\s|$)/g;
  let m;
  while ((m = sentenceRe.exec(slice)) !== null) {
    const idx = m.index;
    // Skip decimal numbers like 9.97 or abbreviations like U.S. or v1.2
    const prev = slice[idx - 1] || '';
    const next = slice[idx + 1] || '';
    if (m[0] === '.' && /\d/.test(prev) && /\d/.test(clean[idx + 1] || '')) continue;
    if (m[0] === '.' && idx >= 2 && /[A-Z]/.test(prev) && slice[idx - 2] === '.') continue;
    if (idx >= minSentenceIdx && (!next || /\s/.test(next))) {
      bestSentenceEnd = idx + 1;
    }
  }
  if (bestSentenceEnd > 0) {
    return slice.slice(0, bestSentenceEnd).trim();
  }

  // Otherwise break cleanly on a comma/semicolon or whitespace
  let cut = slice;
  const lastSpace = cut.lastIndexOf(' ');
  if (lastSpace > maxChars * 0.5) {
    cut = cut.slice(0, lastSpace);
  }

  // Strip dangling prepositions, conjunctions, or incomplete Arabic/English words at the end
  cut = cut
    .replace(/[\s،؛:,\-–—]+$/g, '')
    .replace(/\s+(?:وفقًا\s+لـ|وفقا\s+لـ|بحسب|ال|و|ب|لـ|بـ|في|من|على|إلى|عن|مع|أن|إن|التي|الذي|الذين|حيث|عندما|بينما|كما|ثم|أو|لكن|لأن|the|a|an|to|of|in|for|with|by|on|at|and|or|as|but|from|into|that|this)$/i, '')
    .replace(/[\s،؛:,\-–—]+$/g, '')
    .trim();

  if (!cut) return clean.slice(0, maxChars).trim();
  return /[.!?؟…]$/.test(cut) ? cut : `${cut}…`;
}

function extractTag(block, tagName) {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = block.match(re);
  return m ? unwrapCdata(m[1]) : '';
}

function extractAllTags(block, tagName) {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'gi');
  const results = [];
  let m;
  while ((m = re.exec(block)) !== null) {
    const clean = stripHtml(unwrapCdata(m[1]));
    if (clean) results.push(clean);
  }
  return results;
}

function isUsableImageUrl(url) {
  if (!url || !/^https?:\/\//i.test(url)) return false;
  const lower = url.toLowerCase();
  if (
    lower.includes('gravatar.com') ||
    lower.includes('s.w.org/images/core/emoji') ||
    lower.includes('pixel') ||
    lower.includes('1x1') ||
    lower.includes('favicon') ||
    lower.includes('news.google.com') ||
    lower.includes('doubleclick.net') ||
    lower.includes('feedburner.com/~ff') ||
    lower.endsWith('.svg') ||
    lower.endsWith('.gif')
  ) {
    return false;
  }
  return true;
}

function upgradeImageUrl(url) {
  let out = decodeEntitiesDeep(url).replace(/^http:\/\//i, 'https://').trim();
  // Upgrade GameSpot low-res thumbnails (?w=300 -> ?w=800)
  if (/gamespot\.com\/wp-content\/uploads\//i.test(out)) {
    out = out.replace(/([?&])w=\d+/i, '$1w=800');
  }
  return out;
}

function extractImage(block, htmlBody, fallback) {
  const mediaPatterns = [
    /<media:content[^>]+url=["']([^"']+)["'][^>]*>/i,
    /<media:thumbnail[^>]+url=["']([^"']+)["'][^>]*>/i,
    /<media:thumbnail[^>]*>\s*(https?:\/\/[^<\s]+)\s*<\/media:thumbnail>/i,
    /<enclosure[^>]+type=["']image\/[^"']+["'][^>]+url=["']([^"']+)["'][^>]*>/i,
    /<enclosure[^>]+url=["']([^"']+)["'][^>]+type=["']image\/[^"']+["'][^>]*>/i,
    /<enclosure[^>]+url=["']([^"']+\.(?:jpg|jpeg|png|webp)(?:\?[^"']*)?)["'][^>]*>/i,
  ];

  for (const re of mediaPatterns) {
    const m = block.match(re);
    if (m && isUsableImageUrl(m[1])) {
      return upgradeImageUrl(m[1]);
    }
  }

  if (htmlBody) {
    // Decode entities first so XML-escaped &lt;img src="..."&gt; (e.g. IGN ME) is extracted properly
    const decodedBody = decodeEntitiesDeep(htmlBody);
    const imgMatches = decodedBody.matchAll(/<img[^>]+(?:data-lazy-src|data-src|src)=["']([^"']+)["'][^>]*>/gi);
    for (const m of imgMatches) {
      if (isUsableImageUrl(m[1])) {
        return upgradeImageUrl(m[1]);
      }
    }
  }

  return fallback;
}

function normalizeForComparison(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function isRedundantWithTitle(text, title, sourceName) {
  const normText = normalizeForComparison(text);
  const normTitle = normalizeForComparison(title);
  if (!normText || normText.length < 18) return true;
  if (normText === normTitle) return true;
  const normSource = normalizeForComparison(sourceName);
  if (normSource && (normText === `${normTitle} ${normSource}` || normText === `${normSource} ${normTitle}`)) {
    return true;
  }
  if (normTitle.length > 20 && normText.startsWith(normTitle) && normText.length <= normTitle.length + normSource.length + 12) {
    return true;
  }
  return false;
}

function buildCleanEditorialFallback(title, category, subCategory, sourceName) {
  const subAr = SUBCATEGORY_AR_NAMES[subCategory] || CATEGORY_AR_NAMES[category] || 'الأخبار التقنية والترفيهية';
  const srcPart = sourceName ? ` نقلاً عن ${sourceName}` : '';
  return `تغطية إخبارية حديثة ضمن قسم ${subAr}${srcPart}، تتناول آخر المستجدات حول: «${title}». يمكنك الاطلاع على التقرير الكامل والتفاصيل الإضافية عبر زر المصدر الرسمي أدناه.`;
}

function extractParagraphs(htmlBody, descriptionHtml, title, sourceName) {
  const decodedContent = decodeEntitiesDeep(htmlBody || '');
  const decodedDesc = decodeEntitiesDeep(descriptionHtml || '');
  const sourceHtml = decodedContent.length > decodedDesc.length ? decodedContent : decodedDesc;

  const cleanedHtml = sourceHtml
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<figure[\s\S]*?<\/figure>/gi, '')
    .replace(/<aside[\s\S]*?<\/aside>/gi, '')
    .replace(/<form[\s\S]*?<\/form>/gi, '')
    .replace(/<section[^>]+data-transform=["'](?:poll|mobile-ad-break|divider|commerce)["'][^>]*>[\s\S]*?<\/section>/gi, '');

  const rawParts = cleanedHtml
    .split(/<\/p>|<\/div>|<\/li>|<br\s*\/?>\s*<br\s*\/?>|\n{2,}/i)
    .map((p) => stripHtml(p))
    .map((p) => trimCleanly(p, 650))
    .filter((p) => {
      if (p.length < 35) return false;
      if (isRedundantWithTitle(p, title, sourceName)) return false;
      // Drop pure release-date/promo one-liners like "X is in theaters on Dec. 23."
      if (/^(?:watch|click|subscribe|follow|sign up|buy now|check out|get it)/i.test(p) && p.length < 95) return false;
      return true;
    });

  const unique = [];
  const seenNorm = new Set();
  for (const p of rawParts) {
    const norm = normalizeForComparison(p).slice(0, 80);
    if (seenNorm.has(norm)) continue;
    seenNorm.add(norm);
    unique.push(p);
    if (unique.length >= 4) break;
  }

  if (unique.length === 0) {
    const plain = stripHtml(decodedDesc || decodedContent);
    if (plain.length >= 35 && !isRedundantWithTitle(plain, title, sourceName)) {
      unique.push(trimCleanly(plain, 650));
    }
  }

  return unique;
}

function buildExcerpt(paragraphs, descriptionHtml, title, sourceName) {
  const base = stripHtml(descriptionHtml);
  const candidate =
    base.length >= 35 && !isRedundantWithTitle(base, title, sourceName)
      ? base
      : paragraphs[0] || '';
  if (!candidate) return '';
  return trimCleanly(candidate, 215);
}

function formatArabicDateLabel(dateObj) {
  try {
    const now = new Date();
    const diffMs = now.getTime() - dateObj.getTime();
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin >= 0 && diffMin < 60) {
      if (diffMin <= 1) return 'الآن';
      if (diffMin === 2) return 'منذ دقيقتين';
      if (diffMin <= 10) return `منذ ${diffMin} دقائق`;
      return `منذ ${diffMin} دقيقة`;
    }
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours >= 1 && diffHours < 24) {
      if (diffHours === 1) return 'منذ ساعة';
      if (diffHours === 2) return 'منذ ساعتين';
      if (diffHours <= 10) return `منذ ${diffHours} ساعات`;
      return `منذ ${diffHours} ساعة`;
    }
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays >= 1 && diffDays <= 7) {
      if (diffDays === 1) return 'منذ يوم';
      if (diffDays === 2) return 'منذ يومين';
      return `منذ ${diffDays} أيام`;
    }
    return new Intl.DateTimeFormat('ar-SA', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(dateObj);
  } catch {
    return dateObj.toISOString().slice(0, 10);
  }
}

function estimateReadTime(paragraphs) {
  const words = paragraphs.join(' ').split(/\s+/).filter(Boolean).length;
  const mins = Math.max(1, Math.min(8, Math.ceil(words / 170)));
  if (mins === 1) return 'دقيقة واحدة';
  if (mins === 2) return 'دقيقتان';
  return `${mins} دقائق`;
}

function makeStableId(prefix, key) {
  const hash = crypto.createHash('sha1').update(`${prefix}:${key}`).digest('hex').slice(0, 12);
  return `${prefix}-${hash}`;
}

function getLanguageStats(text) {
  if (!text) return { ar: 0, lat: 0 };
  const ar = (text.match(/[\u0600-\u06FF]/g) || []).length;
  const lat = (text.match(/[A-Za-z]/g) || []).length;
  return { ar, lat };
}

function isAlreadyArabic(text) {
  if (!text) return true;
  if (/^(?:تقييم\s+(?:Metacritic|OpenCritic|Rotten Tomatoes|IMDb):|مراجعة\s+(?:فيلم|لعبة)\s+)/.test(text.trim())) {
    return true;
  }
  const { ar, lat } = getLanguageStats(text);
  if (ar === 0 && lat === 0) return true;
  return ar >= 6 && ar >= lat * 0.55;
}

function isPurelyUntranslatedEnglish(text) {
  if (!text) return false;
  const { ar, lat } = getLanguageStats(text);
  return lat >= 22 && ar < 4;
}

// Well-known titles, brands, and technical names protected from literal mistranslation
const PROTECTED_PROPER_TERMS = [
  'Metaphor: ReFantazio',
  'Hollow Knight: Silksong',
  'Grand Theft Auto VI',
  'Grand Theft Auto 6',
  'Grand Theft Auto',
  'Star Wars: Knights of the Old Republic',
  'Star Wars KOTOR',
  'Star Wars',
  'World of Warcraft',
  'Resident Evil',
  'Cyberpunk 2077',
  'Cyberpunk: Edgerunners',
  'Elden Ring',
  'The Legend of Zelda',
  'Nintendo Switch 2',
  'Nintendo Switch',
  'PlayStation 5 Pro',
  'PlayStation 5',
  'PlayStation',
  'Xbox Series X|S',
  'Xbox Series X',
  'Xbox Game Pass',
  'Xbox',
  'Unreal Engine 5',
  'Unreal Engine',
  'Steam Deck',
  'GeForce RTX',
  'RTX Spark',
  'Radeon RX',
  'HyperX Omen',
  'Bambu Lab',
  'Creality',
  'Prusa',
  'Elegoo',
  'Anycubic',
  'NVIDIA',
  'OpenAI',
  'ChatGPT',
  'DeepSeek',
  'Midjourney',
  'Windows 11 Pro',
  'Windows 11',
  'The Game Awards',
  'Night City',
  'One Piece',
  'Dune: Part Three',
  'Avengers: Doomsday',
  'Dragon Quest Monsters',
  'Warhammer 40,000',
  'Rayman Legends',
  'Attack on Titan',
  'Forza Horizon',
  'Path of Exile 2',
  'Football Manager',
  'Atomic Heart',
  'Arc Raiders',
  'Petit Planet',
  'Thief: The Dark Project',
  'Hyper-V',
  'BitLocker',
  'Windows Sandbox',
  'Alibaba Cloud',
  'Google Cloud',
];

// Common English words that appear capitalized in Title-Case headlines and should be lowercased
// before MT so Google Translate translates them instead of treating them as proper nouns
const TITLE_CASE_COMMON_WORDS = new Set([
  'Leaked', 'Gaming', 'Laptop', 'Laptops', 'Desktop', 'Train', 'Trend', 'Joins', 'With', 'New',
  'Official', 'Officially', 'Reveals', 'Revealed', 'Announces', 'Announced', 'Confirms', 'Confirmed',
  'Releases', 'Released', 'Release', 'Launch', 'Launches', 'Launched', 'Update', 'Updates', 'Updated',
  'Patch', 'Review', 'Reviews', 'Trailer', 'Teaser', 'Gameplay', 'First', 'Look', 'Shows', 'Says',
  'Gets', 'Brings', 'Sets', 'Remastered', 'Remake', 'Edition', 'Version', 'Chapter', 'Volume',
  'Episode', 'Season', 'Movie', 'Film', 'Game', 'Games', 'Players', 'Fans', 'Best', 'Top', 'Free',
  'Deal', 'Deals', 'Save', 'Off', 'Only', 'Now', 'Coming', 'Delayed', 'Canceled', 'Cancelled',
  'Drops', 'Hits', 'Breaks', 'Reaches', 'Adds', 'Removes', 'Fixes', 'Improves', 'Supports',
  'Features', 'Includes', 'Teases', 'Reports', 'Claims', 'Warns', 'Explains', 'Shares', 'Details',
  'Everything', 'Need', 'Know', 'Before', 'After', 'Why', 'How', 'What', 'When', 'Where', 'Here',
  'More', 'Full', 'Big', 'Huge', 'Major', 'Massive', 'Secret', 'Hidden', 'Ultimate', 'Complete',
  'Exclusive', 'Early', 'Access', 'Beta', 'Demo', 'Date', 'Price', 'Specs', 'Preview', 'Guide',
  'Tips', 'Tricks', 'Mod', 'Mods', 'Expansion', 'Sequel', 'Prequel', 'Port', 'Console', 'Handheld',
  'Processor', 'Graphics', 'Card', 'Memory', 'Storage', 'Driver', 'Drivers', 'Benchmark',
  'Performance', 'Test', 'Tested', 'Printer', 'Printers', 'Printing', 'Filament', 'Resin', 'Model',
  'Models', 'Agent', 'Agents', 'Tool', 'Tools', 'App', 'Apps', 'Platform', 'Service', 'System',
  'Electric', 'Hybrid', 'Sedan', 'Coupe', 'Truck', 'Engine', 'Horsepower', 'Interior', 'Exterior',
  'Design', 'Concept', 'Production', 'Drive', 'Road', 'Life', 'Tech', 'Manga', 'Anime', 'Manhwa',
  'Rewritten', 'From', 'Scratch', 'For', 'Voiced', 'Protagonists', 'Your', 'Needs', 'Into', 'Over',
  'Under', 'Into', 'About', 'Against', 'Between', 'Through', 'During', 'Without', 'Within',
  'Faithfully', 'Restores', 'One', 'Stealth', 'Genre', 'Universe', 'Potential', 'Open', 'Worlds',
  'Impossibly', 'High', 'Masterpiece', 'Ageless', 'Whispered', 'Day', 'Filming', 'Beautiful', 'Way',
  'Cheap', 'Upgrade', 'Should', 'Have', 'Done', 'Stranger', 'Keeps', 'Hijacking', 'Remotely',
  'Starts', 'Rogue', 'Christmas', 'Prints', 'Factory', 'Reset', 'Fails', 'Stop', 'Leading', 'Quiet',
  'Hours', 'Boom', 'Numbers', 'Admitted', 'Answers', 'Cutting', 'Clicks', 'Websites', 'Then', 'Deleted', 'Post',
]);

// Pre-condition English text before machine translation so proper titles stay intact & idioms translate naturally
function prepareTextForTranslation(text, { isTitle = false } = {}) {
  if (!text) return { prepared: '', tokens: [] };
  let out = stripUnwantedLinksAndClutter(text);

  // Normalize English idioms that MT translates literally into awkward Arabic
  out = out
    .replace(/\bfull-fat\b/gi, 'full-featured')
    .replace(/\bvoiced protagonists?\b/gi, 'protagonists with voice acting')
    .replace(/\bRedditor\b/gi, 'Reddit user')
    .replace(/\bRedditors\b/gi, 'Reddit users')
    .replace(/\bPC case\b/gi, 'PC chassis')
    .replace(/\bGPU, CPU, and case\b/gi, 'GPU, CPU, and computer chassis')
    .replace(/\bGPU, CPU and case\b/gi, 'GPU, CPU, and computer chassis')
    .replace(/\bGaming Laptop Train\b/gi, 'gaming laptop trend')
    .replace(/\bon the (\w[\w\s-]{1,28}) train\b/gi, 'in the $1 trend')
    .replace(/\bSets The Bar\b/gi, 'sets the standard')
    .replace(/\bimpossibly high\b/gi, 'at an unprecedented level');

  // Protect known proper nouns/titles using opaque tokens Google Translate won't alter
  const tokens = [];
  for (const term of PROTECTED_PROPER_TERMS) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<![A-Za-z0-9])${escaped}(?![A-Za-z0-9])`, 'g');
    if (re.test(out)) {
      const token = `ZXQ${tokens.length}ZX`;
      tokens.push({ token, value: term });
      out = out.replace(re, token);
    }
  }

  // For English Title-Case headlines, decapitalize common words (except the very first word)
  // so Google Translate translates them naturally instead of leaving them untranslated
  if (isTitle) {
    const words = out.split(' ');
    for (let i = 1; i < words.length; i += 1) {
      const w = words[i];
      const m = w.match(/^([^A-Za-z]*)([A-Z][a-z]+)([^A-Za-z]*)$/);
      if (m && TITLE_CASE_COMMON_WORDS.has(m[2])) {
        words[i] = `${m[1]}${m[2].toLowerCase()}${m[3]}`;
      }
    }
    out = words.join(' ');
  }

  return { prepared: out, tokens };
}

function restoreProtectedTokens(text, tokens) {
  if (!text || !tokens?.length) return text || '';
  let out = text;
  for (const { token, value } of tokens) {
    const re = new RegExp(token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    out = out.replace(re, value);
  }
  return out;
}

// Editorial Arabic polisher: converts robotic/literal phrasing into fluent Arabic tech/gaming journalism
function polishArabicJournalism(text, { isTitle = false } = {}) {
  if (!text) return '';
  let out = stripUnwantedLinksAndClutter(text);

  // Domain-specific journalistic phrasing refinements (non-literal Arabic terminology)
  const replacements = [
    [/^\s*(?:\(PR\)|\[PR\]|PR:)\s*/i, ''],
    [/كمبيوتر محمول كامل الدسم/g, 'حاسوب محمول متكامل'],
    [/كمبيوتر محمول للألعاب/g, 'حاسوب محمول للألعاب'],
    [/الكمبيوتر المحمول الجديد المخصص للألعاب/g, 'الحاسوب المحمول الجديد للألعاب'],
    [/أجهزة الكمبيوتر المحمول المخصصة للألعاب/g, 'الحواسيب المحمولة المخصصة للألعاب'],
    [/الكمبيوتر المحمول/g, 'الحاسوب المحمول'],
    [/كمبيوتر محمول/g, 'حاسوب محمول'],
    [/للكمبيوتر الشخصي/g, 'للحاسوب (PC)'],
    [/الكمبيوتر الشخصي/g, 'الحاسوب (PC)'],
    [/أجهزة الكمبيوتر الشخصية/g, 'أجهزة الـ PC'],
    [/كمبيوتر شخصي/g, 'حاسوب PC'],
    [/جهاز الكمبيوتر الجديد المخصص للألعاب/g, 'حاسوب الألعاب الجديد'],
    [/جهاز الكمبيوتر الخاص بالألعاب/g, 'حاسوب الألعاب'],
    [/جهاز الكمبيوتر/g, 'الحاسوب'],
    [/لبطاقة الرسومات/g, 'لبطاقة الرسوميات'],
    [/بطاقة الرسومات/g, 'بطاقة الرسوميات'],
    [/بطاقات الرسومات/g, 'بطاقات الرسوميات'],
    [/كارت الشاشة/g, 'بطاقة الرسوميات'],
    [/لوحدة معالجة الرسومات/g, 'لمعالج الرسوميات (GPU)'],
    [/وحدة معالجة الرسومات/g, 'معالج الرسوميات (GPU)'],
    [/لوحدة المعالجة المركزية/g, 'للمعالج (CPU)'],
    [/وحدة المعالجة المركزية/g, 'المعالج (CPU)'],
    [/ذاكرة وصول عشوائي \(RAM\)/g, 'ذاكرة عشوائية (RAM)'],
    [/ذاكرة الوصول العشوائي/g, 'الذاكرة العشوائية (RAM)'],
    [/تتبع الأشعة/g, 'تتبع الأشعة (Ray Tracing)'],
    [/مقطع دعائي/g, 'عرض تشويقي'],
    [/مقاطع دعائية/g, 'عروض تشويقية'],
    [/مقطورة جديدة/g, 'عرض تشويقي جديد'],
    [/مقطورة/g, 'عرض تشويقي'],
    [/تاريخ الإصدار/g, 'موعد الإطلاق'],
    [/طبعة جديدة من/g, 'نسخة ريميك (Remake) من'],
    [/الأبطال الذين تم التعبير عنهم/g, 'الشخصيات ذات الأداء الصوتي'],
    [/الأبطال الذين يقومون بالتمثيل الصوتي/g, 'الشخصيات ذات الأداء الصوتي'],
    [/يقول موقع Redditor إن/g, 'أشار أحد مستخدمي Reddit إلى أن'],
    [/موقع Redditor/g, 'أحد مستخدمي Reddit'],
    [/مستخدم موقع Reddit/g, 'أحد مستخدمي Reddit'],
    [/تلقى مشجعو/g, 'تلقى عشاق'],
    [/ما يمكن أن يتوقعه المشجعون/g, 'ما يمكن أن يتوقعه العشاق'],
    [/المشجعون/g, 'العشاق'],
    [/مشجعو/g, 'عشاق'],
    [/الرسوم المتحركة اليابانية/g, 'الأنمي'],
    [/القصص المصورة الكورية/g, 'المانهوا الكورية'],
    [/الكاريكاتير الكوري/g, 'المانهوا الكورية'],
    [/القصص المصورة اليابانية/g, 'المانجا'],
    [/مانغا/g, 'مانجا'],
    [/المانغا/g, 'المانجا'],
    [/سيارة رياضية متعددة الاستخدامات/g, 'سيارة SUV'],
    [/سيارات رياضية متعددة الاستخدامات/g, 'سيارات SUV'],
    [/تصحيح جديد/g, 'تحديث جديد'],
    [/إطلاق نار من منظور الشخص الأول/g, 'تصويب من منظور الشخص الأول'],
    [/لعب الأدوار/g, 'تقمص الأدوار (RPG)'],
    [/بلاي ستيشن/g, 'PlayStation'],
    [/بلايستيشن/g, 'PlayStation'],
    [/إكس بوكس/g, 'Xbox'],
    [/اكسبوكس/g, 'Xbox'],
    [/نينتندو سويتش/g, 'Nintendo Switch'],
    [/نينتندو/g, 'Nintendo'],
    [/نفيديا/g, 'NVIDIA'],
    [/إنفيديا/g, 'NVIDIA'],
    [/انفيديا/g, 'NVIDIA'],
    [/إيه إم دي/g, 'AMD'],
    [/إنتل/g, 'Intel'],
    [/ستيم/g, 'Steam'],
    [/ميتاكريتيك/g, 'Metacritic'],
    [/أوبن كريتيك/g, 'OpenCritic'],
    [/روتن توماتوز/g, 'Rotten Tomatoes'],
    [/أوبن إيه آي/g, 'OpenAI'],
    [/الذكاء الصطناعي/g, 'الذكاء الاصطناعي'],
    [/طباعة ثلاثية الابعاد/g, 'الطباعة ثلاثية الأبعاد'],
    [/طابعة ثلاثية الابعاد/g, 'طابعة ثلاثية الأبعاد'],
    [/طابعات ثلاثية الابعاد/g, 'طابعات ثلاثية الأبعاد'],
    [/الطباعة 3D/g, 'الطباعة ثلاثية الأبعاد'],
    [/لالمعالج/g, 'للمعالج'],
    [/لالحاسوب/g, 'للحاسوب'],
    [/يقول التقرير أن/g, 'وفقاً لتقرير جديد،'],
    [/تم الإعلان عن أن/g, 'أُعلن رسمياً أن'],
    [/قد يكون لدى/g, 'قد يحصل'],
    [/من المقرر أن يتم إصداره/g, 'المقرر إطلاقه'],
    [/أصبح الآن متاحاً/g, 'أصبح متاحاً الآن'],
    [/، والمزيد\b/g, ' وغيرها'],
    [/ والمزيد\b/g, ' وغيرها'],
    [/\s+([،؛:؟!.,])/g, '$1'],
    [/([،؛])\s*/g, '$1 '],
    [/\s{2,}/g, ' '],
  ];

  for (const [pattern, rep] of replacements) {
    out = out.replace(pattern, rep);
  }

  // Remove any leftover dangling incomplete endings
  out = out
    .replace(/\s+(?:وفقًا لـ|وفقا لـ|بحسب|ال|ب|و)$/g, '')
    .replace(/\[\[\[SS_SPLIT\]\]\]|⟦S⟧/gi, '')
    .trim();

  if (isTitle) {
    out = out
      .replace(/^مراجعة:\s*/i, 'مراجعة: ')
      .replace(/\s*\.\s*$/, '')
      .trim();
  }

  return out;
}

// Tier 1: LLM Editorial Arabic Rewrite via Vercel AI Gateway (when configured & funded)
async function rewriteBatchWithAIGateway(items) {
  const token = process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN;
  if (!token) return null;

  const payloadItems = items.map((a, idx) => ({
    i: idx,
    c: a.category,
    t: a.title,
    e: a.excerpt,
    b: (a.body || []).slice(0, 3),
  }));

  const response = await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'google/gemini-2.5-flash-lite',
      temperature: 0.25,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'أنت رئيس تحرير أخبار عربي محترف في منصة ShinShadi Radar (ألعاب فيديو، تقييمات، ترفيه وسينما وأنمي، PC، ذكاء اصطناعي وطباعة ثلاثية الأبعاد، سيارات). أعد صياغة كل خبر بلغة عربية صحفية سليمة وجذابة وسلسة وخالية تماماً من الأخطاء والترجمة الحرفية والروابط ووسوم HTML والعبارات الترويجية مثل "اقرأ المزيد". حافظ على أسماء الألعاب والأفلام والبطاقات والنماذج والشركات العالمية بصيغتها الرسمية (مثل PlayStation, NVIDIA, RTX, Steam, OpenAI, Claude, Gemini, Bambu Lab, Prusa, GTA VI). أعد JSON بالصيغة: {"items":[{"i":0,"t":"عنوان عربي صحفي متقن","e":"ملخص صحفي متكامل بجمل تامة","b":["فقرة عربية كاملة 1","فقرة عربية كاملة 2"]}]} بنفس عدد العناصر وترتيبها.',
        },
        {
          role: 'user',
          content: JSON.stringify(payloadItems),
        },
      ],
    }),
  });

  if (!response.ok) return null;
  const json = await response.json();
  const content = json?.choices?.[0]?.message?.content;
  if (!content) return null;

  const parsed = JSON.parse(content);
  if (!Array.isArray(parsed?.items)) return null;

  const resultMap = new Map();
  for (const row of parsed.items) {
    if (typeof row?.i === 'number' && row.t) {
      resultMap.set(row.i, {
        title: polishArabicJournalism(row.t, { isTitle: true }),
        excerpt: polishArabicJournalism(row.e || row.t),
        body: Array.isArray(row.b) && row.b.length ? row.b.map((p) => polishArabicJournalism(p)).filter(Boolean) : null,
      });
    }
  }
  return resultMap.size > 0 ? resultMap : null;
}

// Secondary zero-key fallback translator (alternate Google endpoint) for any failed/untranslated items
async function translateSingleFallback(text) {
  if (!text) return '';
  try {
    const res = await fetch(
      'https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=ar',
      {
        method: 'POST',
        signal: AbortSignal.timeout(5000),
        headers: {
          'User-Agent': BROWSER_UA,
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        },
        body: new URLSearchParams({ q: text }).toString(),
      }
    );
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && typeof data[0] === 'string') return data[0].trim();
      if (Array.isArray(data?.[0]) && typeof data[0][0] === 'string') return data[0][0].trim();
    }
  } catch {
    // Fallback below
  }

  try {
    const res2 = await fetch(
      `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=ar&dt=t`,
      {
        method: 'POST',
        signal: AbortSignal.timeout(5000),
        headers: {
          'User-Agent': BROWSER_UA,
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        },
        body: new URLSearchParams({ q: text }).toString(),
      }
    );
    if (res2.ok) {
      const d2 = await res2.json();
      if (Array.isArray(d2?.[0])) {
        return d2[0].map((s) => s?.[0] || '').join('').trim();
      }
    }
  } catch {
    // Ignore
  }
  return '';
}

// Tier 2: Fast Chunked POST Neural Translation + Fallback Retry (zero keys, no URL length truncation)
async function translateTextsViaGoogle(entries) {
  if (!entries.length) return [];

  const SEP = '\n[[[SS_SPLIT]]]\n';
  const MAX_CHUNK_CHARS = 1200;
  const chunks = [];
  let current = [];
  let currentLen = 0;

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    const t = String(entry.prepared || '').replace(/\[\[\[SS_SPLIT\]\]\]/gi, ' ').trim();
    const addLen = t.length + SEP.length;
    if (current.length > 0 && currentLen + addLen > MAX_CHUNK_CHARS) {
      chunks.push(current);
      current = [];
      currentLen = 0;
    }
    current.push({ index: i, text: t, tokens: entry.tokens });
    currentLen += addLen;
  }
  if (current.length > 0) chunks.push(current);

  const output = new Array(entries.length).fill('');

  // Run chunks in controlled parallel waves of 10 using POST (avoids URL length limits)
  for (let w = 0; w < chunks.length; w += 10) {
    const wave = chunks.slice(w, w + 10);
    await Promise.all(
      wave.map(async (chunk) => {
        const joined = chunk.map((c) => c.text).join(SEP);
        try {
          const res = await fetch(
            'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=ar&dt=t',
            {
              method: 'POST',
              signal: AbortSignal.timeout(6500),
              headers: {
                'User-Agent': BROWSER_UA,
                'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
              },
              body: new URLSearchParams({ q: joined }).toString(),
            }
          );
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = await res.json();
          const fullTranslated = Array.isArray(data?.[0])
            ? data[0].map((seg) => seg?.[0] || '').join('')
            : '';
          const parts = fullTranslated.split(/\s*\[\[\[\s*SS_SPLIT\s*\]\]\]\s*/i);
          if (parts.length === chunk.length) {
            chunk.forEach((c, idx) => {
              output[c.index] = restoreProtectedTokens(parts[idx].trim(), c.tokens);
            });
          } else {
            // Separator got altered: translate items in this chunk individually
            await Promise.all(
              chunk.map(async (c) => {
                const tr = await translateSingleFallback(c.text);
                output[c.index] = restoreProtectedTokens(tr || c.text, c.tokens);
              })
            );
          }
        } catch {
          // Chunk failed: retry each item with secondary fallback
          await Promise.all(
            chunk.map(async (c) => {
              const tr = await translateSingleFallback(c.text);
              output[c.index] = restoreProtectedTokens(tr || c.text, c.tokens);
            })
          );
        }
      })
    );
  }

  return output;
}

const TAG_TRANSLATION_MAP = {
  news: 'أخبار',
  gaming: 'ألعاب',
  games: 'ألعاب',
  video_games: 'ألعاب_فيديو',
  pc: 'PC',
  pc_gaming: 'ألعاب_PC',
  hardware: 'هاردوير',
  gpu: 'بطاقات_رسوميات',
  cpu: 'معالجات',
  reviews: 'تقييمات',
  review: 'مراجعة',
  movies: 'أفلام',
  film: 'سينما',
  cinema: 'سينما',
  anime: 'أنمي',
  manga: 'مانجا',
  manhwa: 'مانهوا',
  ai: 'ذكاء_اصطناعي',
  artificial_intelligence: 'ذكاء_اصطناعي',
  '3d_printing': 'طباعة_3D',
  '3d_printers': 'طابعات_3D',
  cars: 'سيارات',
  automotive: 'سيارات',
  electric_vehicles: 'سيارات_كهربائية',
  action: 'أكشن',
  drama: 'دراما',
  comedy: 'كوميديا',
  sci_fi: 'خيال_علمي',
  'sci-fi': 'خيال_علمي',
  science_fiction: 'خيال_علمي',
  adventure: 'مغامرات',
  thriller: 'إثارة',
  horror: 'رعب',
  animation: 'أنيميشن',
  fantasy: 'فانتازيا',
  crime: 'جريمة',
  biography: 'سيرة_ذاتية',
  family: 'عائلي',
  mystery: 'غموض',
  romance: 'رومانسي',
  documentary: 'وثائقي',
};

function cleanAndLocalizeTags(rawTags) {
  const out = [];
  const seen = new Set();
  for (const tag of rawTags || []) {
    let clean = stripUnwantedLinksAndClutter(tag)
      .replace(/^#/, '')
      .replace(/\s+/g, '_')
      .replace(/[^\p{L}\p{N}_-]+/gu, '')
      .slice(0, 26);
    if (!clean || clean.length < 2) continue;
    const mapped = TAG_TRANSLATION_MAP[clean.toLowerCase()];
    if (mapped) clean = mapped;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 4) break;
  }
  return out;
}

// Build non-redundant, crisp bullet takeaways (only distinct points, never repeating the exact same text)
function buildDistinctKeyPoints(body, excerpt) {
  const points = [];
  const seen = new Set();

  const addCandidate = (raw) => {
    const clean = trimCleanly(polishArabicJournalism(raw), 165);
    if (!clean || clean.length < 25) return;
    const norm = normalizeForComparison(clean).slice(0, 60);
    if (seen.has(norm)) return;
    seen.add(norm);
    points.push(clean);
  };

  if (Array.isArray(body) && body.length > 0) {
    for (const para of body.slice(0, 3)) {
      // Take the first complete sentence of each paragraph for clean bullet points
      const firstSentenceMatch = para.match(/^[^.!?؟]{30,175}[.!?؟]/);
      addCandidate(firstSentenceMatch ? firstSentenceMatch[0] : para);
    }
  }

  if (points.length === 0 && excerpt) {
    addCandidate(excerpt);
  }

  return points.slice(0, 3);
}

// Final strict quality gate: ensure every article is clean Arabic, zero links/HTML, well-formatted
function finalizeAndValidateArticle(art) {
  art.title = polishArabicJournalism(art.title, { isTitle: true });
  art.excerpt = polishArabicJournalism(art.excerpt || '');

  // Clean every body paragraph and drop any untranslated English paragraphs or redundant title stubs
  const cleanedBody = [];
  const seenBody = new Set();
  for (const p of art.body || []) {
    const polished = polishArabicJournalism(p);
    if (!polished || polished.length < 28) continue;
    if (isPurelyUntranslatedEnglish(polished)) continue;
    if (isRedundantWithTitle(polished, art.title, art.source)) continue;
    const norm = normalizeForComparison(polished).slice(0, 70);
    if (seenBody.has(norm)) continue;
    seenBody.add(norm);
    cleanedBody.push(trimCleanly(polished, 650));
  }

  if (cleanedBody.length === 0) {
    if (art.excerpt && art.excerpt.length >= 30 && !isPurelyUntranslatedEnglish(art.excerpt) && !isRedundantWithTitle(art.excerpt, art.title, art.source)) {
      cleanedBody.push(art.excerpt);
    } else {
      const fallbackLead = buildCleanEditorialFallback(art.title, art.category, art.subCategory, art.source);
      cleanedBody.push(fallbackLead);
    }
  }

  art.body = cleanedBody;

  if (!art.excerpt || art.excerpt.length < 28 || isPurelyUntranslatedEnglish(art.excerpt) || isRedundantWithTitle(art.excerpt, art.title, art.source)) {
    art.excerpt = trimCleanly(cleanedBody[0], 215);
  } else {
    art.excerpt = trimCleanly(art.excerpt, 215);
  }

  // Keep custom review keyPoints if already clean Arabic; otherwise build distinct editorial takeaways
  const hasCleanCustomKeyPoints =
    art.category === 'reviews' &&
    Array.isArray(art.keyPoints) &&
    art.keyPoints.length >= 2 &&
    art.keyPoints.every((kp) => isAlreadyArabic(kp) && !/https?:\/\/|<[^>]+>/i.test(kp));

  if (hasCleanCustomKeyPoints) {
    art.keyPoints = art.keyPoints.map((kp) => polishArabicJournalism(kp)).filter(Boolean);
  } else {
    art.keyPoints = buildDistinctKeyPoints(art.body, art.excerpt);
  }

  art.tags = cleanAndLocalizeTags(art.tags);
  art.readTime = art.category === 'reviews' && art.score !== null ? art.readTime || 'ملخص تقييم' : estimateReadTime(art.body);

  return art;
}

async function ensureAllArabic(articles) {
  let cache = null;
  try {
    cache = getCache({ namespace: 'shinshadi-ar-v3' });
  } catch {
    cache = null;
  }

  const toTranslate = [];
  let cachedHits = 0;

  // Check cache + identify any article with non-Arabic title, excerpt, or body paragraphs
  await Promise.all(
    articles.map(async (art) => {
      const titleAr = isAlreadyArabic(art.title);
      const excerptAr = !art.excerpt || isAlreadyArabic(art.excerpt);
      const bodyAr = (art.body || []).every((p) => isAlreadyArabic(p));
      if (titleAr && excerptAr && bodyAr) {
        finalizeAndValidateArticle(art);
        return;
      }

      if (cache) {
        try {
          const hit = await cache.get(art.id);
          if (hit && hit.title && isAlreadyArabic(hit.title)) {
            art.originalTitle = art.title;
            art.title = hit.title;
            art.excerpt = hit.excerpt || art.excerpt;
            art.body = Array.isArray(hit.body) && hit.body.length ? hit.body : art.body;
            art.keyPoints = Array.isArray(hit.keyPoints) && hit.keyPoints.length ? hit.keyPoints : art.keyPoints;
            finalizeAndValidateArticle(art);
            cachedHits += 1;
            return;
          }
        } catch {
          // Ignore runtime cache errors outside Vercel runtime
        }
      }

      toTranslate.push(art);
    })
  );

  if (toTranslate.length === 0) {
    return { translatedCount: 0, cachedHits, mode: 'cache-only' };
  }

  let aiSucceeded = false;
  const remainingForFallback = [];

  // Attempt Tier 1: AI Gateway editorial rewriting in batches of 18
  if (process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN) {
    try {
      const firstBatch = toTranslate.slice(0, 18);
      const firstMap = await rewriteBatchWithAIGateway(firstBatch);
      if (firstMap && firstMap.size > 0) {
        aiSucceeded = true;
        const applyMap = (batch, map) => {
          batch.forEach((art, idx) => {
            const tr = map.get(idx);
            if (tr && tr.title && isAlreadyArabic(tr.title)) {
              art.originalTitle = art.title;
              art.title = tr.title;
              art.excerpt = tr.excerpt || art.excerpt;
              if (tr.body && tr.body.length) art.body = tr.body;
              finalizeAndValidateArticle(art);
            } else {
              remainingForFallback.push(art);
            }
          });
        };
        applyMap(firstBatch, firstMap);

        const restBatches = [];
        for (let i = 18; i < toTranslate.length; i += 18) {
          restBatches.push(toTranslate.slice(i, i + 18));
        }
        await Promise.all(
          restBatches.map(async (batch) => {
            const m = await rewriteBatchWithAIGateway(batch).catch(() => null);
            if (m) applyMap(batch, m);
            else remainingForFallback.push(...batch);
          })
        );
      } else {
        remainingForFallback.push(...toTranslate);
      }
    } catch {
      remainingForFallback.push(...toTranslate);
    }
  } else {
    remainingForFallback.push(...toTranslate);
  }

  // Tier 2: Fast Chunked POST Neural Translation + Proper-Noun Protection + In-Place Body Preservation
  if (remainingForFallback.length > 0) {
    const flatEntries = [];
    const pointers = [];

    for (const art of remainingForFallback) {
      const p = { art, titleIdx: -1, excerptIdx: -1, bodySlots: [] };

      if (!isAlreadyArabic(art.title)) {
        p.titleIdx = flatEntries.length;
        flatEntries.push(prepareTextForTranslation(art.title, { isTitle: true }));
      }

      // Skip translating excerpt separately if it's already a prefix of body[0] (saves latency & keeps them aligned)
      const firstBody = (art.body || [])[0] || '';
      const excerptCoveredByBody =
        firstBody &&
        art.excerpt &&
        normalizeForComparison(firstBody).startsWith(normalizeForComparison(art.excerpt).slice(0, 60));

      if (art.excerpt && !isAlreadyArabic(art.excerpt) && !excerptCoveredByBody) {
        p.excerptIdx = flatEntries.length;
        flatEntries.push(prepareTextForTranslation(trimCleanly(art.excerpt, 240), { isTitle: false }));
      }

      // Preserve already-Arabic paragraphs IN PLACE and translate up to 2 rich English paragraphs (up to 560 chars each)
      const bodySlice = (art.body || []).slice(0, 3);
      let translatedBodyCount = 0;
      for (const para of bodySlice) {
        if (isAlreadyArabic(para)) {
          p.bodySlots.push({ type: 'keep', text: para });
        } else if (translatedBodyCount < 2) {
          const idx = flatEntries.length;
          flatEntries.push(prepareTextForTranslation(trimCleanly(para, 560), { isTitle: false }));
          p.bodySlots.push({ type: 'tr', idx });
          translatedBodyCount += 1;
        }
      }

      pointers.push(p);
    }

    const translated = await translateTextsViaGoogle(flatEntries);

    for (const p of pointers) {
      const art = p.art;
      if (p.titleIdx >= 0 && translated[p.titleIdx]) {
        art.originalTitle = art.title;
        art.title = polishArabicJournalism(translated[p.titleIdx], { isTitle: true });
      }
      if (p.excerptIdx >= 0 && translated[p.excerptIdx]) {
        art.excerpt = polishArabicJournalism(translated[p.excerptIdx]);
      } else if (art.excerpt && !isAlreadyArabic(art.excerpt)) {
        // Excerpt was covered by body[0] — will be cleanly derived from translated body[0] in finalizeAndValidateArticle
        art.excerpt = '';
      }

      const rebuiltBody = [];
      for (const slot of p.bodySlots) {
        if (slot.type === 'keep') {
          rebuiltBody.push(polishArabicJournalism(slot.text));
        } else if (translated[slot.idx]) {
          rebuiltBody.push(polishArabicJournalism(translated[slot.idx]));
        }
      }
      if (rebuiltBody.length > 0) {
        art.body = rebuiltBody;
      }

      finalizeAndValidateArticle(art);
    }
  }

  // Final verification retry for any title that somehow still came back untranslated
  const stubbornTitles = toTranslate.filter((a) => isPurelyUntranslatedEnglish(a.title));
  if (stubbornTitles.length > 0) {
    await Promise.all(
      stubbornTitles.slice(0, 12).map(async (art) => {
        const prep = prepareTextForTranslation(art.originalTitle || art.title, { isTitle: true });
        const tr = await translateSingleFallback(prep.prepared);
        if (tr) {
          art.title = polishArabicJournalism(restoreProtectedTokens(tr, prep.tokens), { isTitle: true });
          finalizeAndValidateArticle(art);
        }
      })
    );
  }

  // Persist newly verified Arabic translations to Vercel Runtime Cache for 24 hours
  if (cache) {
    await Promise.allSettled(
      toTranslate.map((art) =>
        isAlreadyArabic(art.title)
          ? cache.set(
              art.id,
              {
                title: art.title,
                excerpt: art.excerpt,
                body: art.body,
                keyPoints: art.keyPoints,
              },
              { ttl: 86400, tags: ['ar-translations'] }
            )
          : Promise.resolve()
      )
    );
  }

  return {
    translatedCount: toTranslate.length,
    cachedHits,
    mode: aiSucceeded ? 'ai-gateway' : 'editorial-nmt',
  };
}

function detectEntertainmentSubCategory(feed, title, tags) {
  const hay = `${title} ${tags.join(' ')}`.toLowerCase();
  if (/manhwa|webtoon|مانهوا|ويبتون|كوري|korean comic/.test(hay)) return 'manhwa';
  if (/manga|مانجا|shonen jump|kodansha|viz media|chapter \d/.test(hay)) return 'manga';
  if (feed.subCategory === 'cinema' || /movie|film|box office|trailer|cinema|فيلم|سينما/.test(hay)) return 'cinema';
  return feed.subCategory || 'anime';
}

const THREE_D_PRINTING_RE =
  /\b(3d\s*print(?:er|ers|ing|ed)?|bambu\s*lab|prusa|creality|elegoo|anycubic|voron|bambulab|filament|resin\s*printer|fdm\s*printer|sla\s*printer|additive\s+manufacturing|extruder|hotend|slicer)\b|طباعة\s*ثلاثية|طابعة\s*ثلاثية|طابعات\s*ثلاثية|الطباعة\s*ثلاثية/;

const AI_TOPIC_RE =
  /\b(openai|chatgpt|gpt-?[45o]|claude\s*\d?|anthropic|gemini\s*(?:ai|pro|flash|ultra|\d)|deepseek|midjourney|sora|llama\s*\d|mistral|grok|artificial\s+intelligence|generative\s+ai|ai\s+model|ai\s+agent|large\s+language\s+model|llm|perplexity|hugging\s*face)\b|الذكاء\s*الاصطناعي|ذكاء\s*اصطناعي/;

function resolveCategoryAndSubCategory(feed, title, excerpt, tags, link = '') {
  const hay = `${title} ${tags.join(' ')}`.toLowerCase();
  const fullHay = `${title} ${excerpt} ${tags.join(' ')}`.toLowerCase();

  if (feed.category === 'reviews') {
    const isCinemaReview =
      /\/movies\/|\/tv\/|-movie-review|-film-review/i.test(link) ||
      /\b(movie|film|season|episode|series|theaters|theatrical|cinema|box office|directed by|starring|screenplay)\b/i.test(fullHay);
    return {
      category: 'reviews',
      subCategory: isCinemaReview ? 'cinema-review' : 'game-review',
    };
  }

  if (feed.category === 'ai3d') {
    if (THREE_D_PRINTING_RE.test(fullHay)) {
      return { category: 'ai3d', subCategory: '3d-printing' };
    }
    if (AI_TOPIC_RE.test(fullHay)) {
      return { category: 'ai3d', subCategory: 'ai' };
    }
    return { category: 'ai3d', subCategory: feed.subCategory || 'ai' };
  }

  // Separate AI & 3D Printing out of PC and other non-review sections into dedicated ai3d section
  if (THREE_D_PRINTING_RE.test(hay)) {
    return { category: 'ai3d', subCategory: '3d-printing' };
  }
  if (feed.category === 'pc' && AI_TOPIC_RE.test(hay)) {
    return { category: 'ai3d', subCategory: 'ai' };
  }

  if (feed.category === 'entertainment') {
    return { category: 'entertainment', subCategory: detectEntertainmentSubCategory(feed, title, tags) };
  }

  return { category: feed.category, subCategory: feed.subCategory };
}

// Filter out re-indexed retro/archive reviews from IGN/GameSpot (e.g. 2003-2024 re-indexed archive pages)
function isLegacyArchiveReview(title, image, dateObj, feed) {
  if (/\b(?:xbox\s*360|ps3|ps2|playstation\s*[23]|wii\s*u?|nintendo\s*ds|3ds|psp|ps\s*vita|gamecube|game\s*boy)\b/i.test(title)) {
    return true;
  }
  if (image && /\/(?:200\d|201\d|202[0-4])\/\d{2}\//i.test(image)) {
    return true;
  }
  if (feed?.ratingPlatform === 'ign') {
    // Real recent IGN reviews always carry modern assets-prd.ignimgs.com/<recent-year> imagery;
    // mass-reindexed archive reviews have no image or legacy media.ignimgs.com / oyster.ignimgs.com URLs
    if (!image || !image.startsWith('http')) return true;
    if (/media\.ignimgs\.com|oyster\.ignimgs\.com|assets1\.ignimgs\.com/i.test(image)) return true;
  }
  const ageDays = (Date.now() - dateObj.getTime()) / (1000 * 60 * 60 * 24);
  if (ageDays > 30) {
    return true;
  }
  return false;
}

// Preserve proper game/movie title cleanly for "<Title> Review" headlines so MT doesn't translate the work's name
function formatReviewTitleIfSimple(rawTitle, subCategory) {
  const m = rawTitle.match(/^(.+?)\s+Review(?:\s*[:–-]\s*(.*))?$/i);
  if (!m) return rawTitle;
  const workName = m[1].trim();
  const suffix = (m[2] || '').trim();
  // Only rewrite concise "<WorkName> Review" patterns so proper names like "Artificial" stay intact
  if (workName.length >= 2 && workName.length <= 65 && !suffix) {
    const mediaLabel = subCategory === 'cinema-review' ? 'فيلم' : 'لعبة';
    return `مراجعة ${mediaLabel} ${workName}`;
  }
  return rawTitle;
}

function parseRssItems(xml, feed) {
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  const items = [];

  for (const block of blocks) {
    if (items.length >= feed.limit) break;

    const rawTitle = extractTag(block, 'title');
    let title = stripHtml(rawTitle);
    if (!title || title.length < 8) continue;

    let sourceName = feed.source;
    const gnSource = extractTag(block, 'source');
    if (gnSource) {
      sourceName = stripHtml(gnSource) || feed.source;
      title = title.replace(new RegExp(`\\s*-\\s*${sourceName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`), '').trim();
    }

    let link = '';
    const rawLinkTag = extractTag(block, 'link');
    if (rawLinkTag && /^https?:\/\//i.test(rawLinkTag.trim())) {
      link = decodeEntitiesDeep(rawLinkTag.trim());
    } else {
      const atomLink = block.match(/<link[^>]+href=["']([^"']+)["'][^>]*>/i);
      if (atomLink) link = decodeEntitiesDeep(atomLink[1]).trim();
    }

    const rawDate =
      extractTag(block, 'pubDate') ||
      extractTag(block, 'published') ||
      extractTag(block, 'updated') ||
      extractTag(block, 'dc:date');

    let dateObj = rawDate ? new Date(rawDate) : new Date();
    if (Number.isNaN(dateObj.getTime())) dateObj = new Date();

    const descriptionHtml = extractTag(block, 'description') || extractTag(block, 'summary');
    const contentHtml = extractTag(block, 'content:encoded') || extractTag(block, 'content');

    const rawCategories = extractAllTags(block, 'category')
      .map((t) => t.replace(/^#/, '').replace(/\s+/g, '_').slice(0, 26))
      .filter((t) => t.length >= 2 && t.length <= 26);

    const paragraphs = extractParagraphs(contentHtml, descriptionHtml, title, sourceName);
    const excerpt = buildExcerpt(paragraphs, descriptionHtml, title, sourceName);

    const resolved = resolveCategoryAndSubCategory(feed, title, excerpt, rawCategories, link);
    const category = resolved.category;
    const subCategory = resolved.subCategory;
    const image = extractImage(block, `${contentHtml}\n${descriptionHtml}`, FALLBACK_IMAGES[category] || FALLBACK_IMAGES.gaming);

    // For reviews RSS, strictly keep ONLY fresh recent reviews (drop retro/archive re-uploads)
    if (category === 'reviews' && isLegacyArchiveReview(title, image, dateObj, feed)) {
      continue;
    }

    if (category === 'reviews' && !isAlreadyArabic(title)) {
      title = formatReviewTitleIfSimple(title, subCategory);
    }

    const tags = Array.from(new Set([...rawCategories.slice(0, 3), sourceName.replace(/\s+/g, '_')]));
    if (subCategory === 'manhwa' && !tags.includes('مانهوا')) tags.unshift('مانهوا');
    if (subCategory === 'manga' && !tags.includes('مانجا')) tags.unshift('مانجا');
    if (subCategory === 'car-review' && !tags.includes('مراجعة_سيارات')) tags.unshift('مراجعة_سيارات');
    if (subCategory === '3d-printing' && !tags.includes('طباعة_3D')) tags.unshift('طباعة_3D');
    if (subCategory === 'ai' && !tags.includes('ذكاء_اصطناعي')) tags.unshift('ذكاء_اصطناعي');

    let score = null;
    let scoreScale = null;
    let verdict = null;
    if (category === 'reviews') {
      const m10 = `${title} ${excerpt}`.match(/(?<!\d\/)\b([1-9](?:\.\d)?|10)\s*\/\s*10\b/);
      if (m10) {
        score = parseFloat(m10[1]);
        scoreScale = '10';
        verdict = score >= 8 ? 'ممتاز' : score >= 6.5 ? 'جيد جداً' : 'متوسط';
      }
    }

    const ageDays = Math.max(0, (Date.now() - dateObj.getTime()) / (1000 * 60 * 60 * 24));

    items.push({
      id: makeStableId(`live-${category}`, link || title),
      category,
      subCategory,
      ratingPlatform: feed.ratingPlatform || null,
      score,
      scoreScale,
      verdict,
      reviewCount: null,
      mediaType: category === 'reviews' ? (subCategory === 'cinema-review' ? 'movie' : 'game') : null,
      isBreaking: false,
      isFeatured: false,
      isNewReview: category === 'reviews' && ageDays <= 14,
      date: dateObj.toISOString().slice(0, 10),
      publishedAt: dateObj.toISOString(),
      dateLabel: formatArabicDateLabel(dateObj),
      readTime: estimateReadTime(paragraphs),
      title,
      excerpt,
      keyPoints: [],
      body: paragraphs,
      tags,
      image,
      fallbackImage: FALLBACK_IMAGES[category] || FALLBACK_IMAGES.gaming,
      source: sourceName,
      sourceUrl: /^https?:\/\//i.test(link) ? link : '',
      shares: 0,
      isLive: true,
    });
  }

  return items;
}

async function fetchRssFeed(feed) {
  const response = await fetch(feed.url, {
    signal: AbortSignal.timeout(5500),
    headers: {
      'User-Agent': BROWSER_UA,
      Accept: 'application/rss+xml, application/xml, text/xml, application/atom+xml;q=0.9, */*;q=0.8',
    },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${feed.source}`);
  const xml = await response.text();
  return parseRssItems(xml, feed);
}

function sentimentToArabic(sentiment, score) {
  const s = (sentiment || '').toLowerCase();
  if (s.includes('unfavorable') || s.includes('negative') || s.includes('dislike') || score < 50) {
    return 'مراجعات سلبية';
  }
  if (s.includes('universal') || score >= 85) return 'إشادة عالمية';
  if (s.includes('mixed') || (score >= 50 && score < 70)) return 'آراء متباينة';
  if (s.includes('favorable') || score >= 70) return 'مراجعات إيجابية';
  return 'تقييم نقدي';
}

// Metacritic: strictly fetch NEWLY PUBLISHED scored releases (last 30 days + embargo-lifted releases up to +5 days ahead)
async function fetchMetacritic(productType) {
  const currentYear = new Date().getUTCFullYear();
  const minYear = currentYear - 1;
  const maxYear = currentYear + 1;
  const url = `https://backend.metacritic.com/finder/metacritic/web?sortBy=-releaseDate&productType=${productType}&releaseYearMin=${minYear}&releaseYearMax=${maxYear}&metaScoreMin=1&limit=24`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(5500),
    headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`Metacritic ${productType} HTTP ${res.status}`);
  const json = await res.json();
  const items = json?.data?.items || [];
  const isGame = productType === 'games';
  const nowMs = Date.now();
  const strictCutoffMs = nowMs - 30 * 24 * 60 * 60 * 1000; // Strict 30-day fresh window
  const fallbackCutoffMs = nowMs - 45 * 24 * 60 * 60 * 1000;

  const scored = items
    .filter((i) => i?.title && typeof i?.criticScoreSummary?.score === 'number' && i.criticScoreSummary.score > 0)
    .map((item) => {
      const dateStr = item.releaseDate || `${item.premiereYear || currentYear}-01-01`;
      const d = new Date(`${dateStr}T12:00:00Z`);
      const validDate = Number.isNaN(d.getTime()) ? new Date() : d;
      return { item, dateStr, validDate };
    })
    // Allow up to +5 days ahead because reviews often publish 1-4 days before launch day
    .filter(({ validDate }) => validDate.getTime() <= nowMs + 5 * 86400000)
    .sort((a, b) => b.validDate.getTime() - a.validDate.getTime());

  const strictFresh = scored.filter(({ validDate }) => validDate.getTime() >= strictCutoffMs);
  const fallbackFresh = scored.filter(({ validDate }) => validDate.getTime() >= fallbackCutoffMs);
  const selected = (strictFresh.length >= 3 ? strictFresh : fallbackFresh.length ? fallbackFresh : scored.slice(0, 4)).slice(0, 8);

  return selected.map(({ item, dateStr, validDate }) => {
    const score = item.criticScoreSummary.score;
    const reviews = item.criticScoreSummary.reviewCount || null;
    const verdict = sentimentToArabic(item.criticScoreSummary.sentiment, score);
    const bucket = item.image?.bucketPath;
    const image = bucket
      ? `https://www.metacritic.com/a/img/catalog${bucket}`
      : FALLBACK_IMAGES.reviews;
    const link = `https://www.metacritic.com/${isGame ? 'game' : 'movie'}/${item.slug}/`;
    const rawDesc = item.description ? stripHtml(item.description) : '';
    const arSummary = `حصل ${isGame ? 'عنوان اللعبة' : 'فيلم'} «${item.title}» على تقييم ${score} من 100 على منصة Metacritic بتصنيف «${verdict}»${reviews ? ` استناداً إلى ${reviews} مراجعة نقدية معتمدة` : ''}.`;
    const isUpcomingScored = validDate.getTime() > nowMs + 12 * 3600000;
    const isToday = Math.abs(nowMs - validDate.getTime()) <= 36 * 3600000;
    const effectivePublished = isUpcomingScored ? new Date(nowMs - 60000) : validDate;
    const ageDays = Math.max(0, (nowMs - effectivePublished.getTime()) / 86400000);

    return {
      id: makeStableId(`mc-${productType}`, item.slug || item.title),
      category: 'reviews',
      subCategory: isGame ? 'game-review' : 'cinema-review',
      ratingPlatform: 'metacritic',
      score,
      scoreScale: '100',
      verdict,
      reviewCount: reviews,
      mediaType: isGame ? 'game' : 'movie',
      isBreaking: false,
      isFeatured: false,
      isNewReview: isToday || isUpcomingScored || ageDays <= 10,
      date: dateStr.slice(0, 10),
      publishedAt: effectivePublished.toISOString(),
      dateLabel: isUpcomingScored
        ? 'تقييم جديد اليوم • Metacritic'
        : isToday
          ? 'صدر وتُقيّم اليوم • Metacritic'
          : `${formatArabicDateLabel(validDate)} • Metacritic`,
      readTime: 'ملخص تقييم',
      title: `تقييم Metacritic: ${item.title} يحصد ${score}/100 (${verdict})`,
      cleanTitle: item.title,
      excerpt: arSummary,
      keyPoints: [
        `الدرجة الرسمية على Metacritic: ${score} من 100 (${verdict}).`,
        reviews ? `عدد مراجعات النقاد المعتمدة: ${reviews} مراجعة.` : `التصنيف: ${isGame ? 'لعبة فيديو' : 'فيلم سينمائي'}.`,
        `تاريخ الإصدار: ${dateStr}`,
      ],
      body: rawDesc && rawDesc.length >= 30 ? [arSummary, rawDesc] : [arSummary],
      tags: ['Metacritic', isGame ? 'تقييم_ألعاب' : 'تقييم_أفلام', 'أحدث_التقييمات'],
      image,
      fallbackImage: isGame ? FALLBACK_IMAGES.gaming : FALLBACK_IMAGES.reviews,
      source: 'Metacritic',
      sourceUrl: link,
      shares: 0,
      isLive: true,
    };
  });
}

// OpenCritic: strictly reviewed-today FIRST + recently-released within last 30 days ONLY
async function fetchOpenCritic() {
  const res = await fetch('https://opencritic.com/', {
    signal: AbortSignal.timeout(6000),
    headers: { 'User-Agent': BROWSER_UA, 'Accept-Language': 'en-US,en;q=0.9' },
  });
  if (!res.ok) throw new Error(`OpenCritic HTTP ${res.status}`);
  const html = await res.text();
  const stateMatch = html.match(/<script[^>]*id="serverApp-state"[^>]*>([\s\S]*?)<\/script>/i);
  if (!stateMatch) throw new Error('OpenCritic state missing');

  const raw = stateMatch[1]
    .replace(/&q;/g, '"')
    .replace(/&s;/g, "'")
    .replace(/&a;/g, '&')
    .replace(/&l;/g, '<')
    .replace(/&g;/g, '>');
  const parsed = JSON.parse(raw);

  const nowMs = Date.now();
  const strictCutoffMs = nowMs - 30 * 24 * 60 * 60 * 1000; // Strict 30-day window
  const pool = [];

  for (const key of ['game/reviewed-today', 'game/recently-released']) {
    const entry = parsed[key];
    const arr = Array.isArray(entry) ? entry : Array.isArray(entry?.b) ? entry.b : [];
    for (const g of arr) {
      if (!g?.name || typeof g?.topCriticScore !== 'number' || g.topCriticScore <= 0) continue;
      const d = g.firstReleaseDate ? new Date(g.firstReleaseDate) : null;
      if (!d || Number.isNaN(d.getTime())) continue;
      const isReviewedToday = key === 'game/reviewed-today';
      // Reviewed-today must still be a recent game (not a 2021 archive re-review); recently-released strictly <= 30 days
      if (!isReviewedToday && d.getTime() < strictCutoffMs) continue;
      if (isReviewedToday && d.getTime() < nowMs - 60 * 86400000) continue;
      pool.push({ g, releaseDate: d, isReviewedToday });
    }
  }

  const byId = new Map();
  for (const row of pool) {
    const prev = byId.get(row.g.id);
    if (!prev || row.isReviewedToday) byId.set(row.g.id, row);
  }

  const sorted = Array.from(byId.values())
    .sort((a, b) => {
      if (a.isReviewedToday !== b.isReviewedToday) return a.isReviewedToday ? -1 : 1;
      return b.releaseDate.getTime() - a.releaseDate.getTime();
    })
    .slice(0, 8);

  return sorted.map(({ g, releaseDate, isReviewedToday }, idx) => {
    const score = Math.round(g.topCriticScore);
    const tierMap = { Mighty: 'استثنائي (Mighty)', Strong: 'قوي (Strong)', Fair: 'جيد (Fair)', Weak: 'ضعيف (Weak)' };
    const verdict = tierMap[g.tier] || (score >= 84 ? 'استثنائي (Mighty)' : score >= 75 ? 'قوي (Strong)' : 'متباين');
    const slug = g.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const link = `https://opencritic.com/game/${g.id}/${slug}`;
    const imgRaw = g.images?.banner?.og || g.images?.box?.og || g.images?.banner?.sm || '';
    const image = imgRaw ? (imgRaw.startsWith('http') ? imgRaw : `https://img.opencritic.com/${imgRaw}`) : FALLBACK_IMAGES.gaming;
    const platforms = (g.Platforms || []).map((p) => p.shortName || p.name).filter(Boolean).slice(0, 4);
    const effectiveDate = isReviewedToday ? new Date(nowMs - (idx + 1) * 180000) : releaseDate;
    const ageDays = Math.max(0, (nowMs - effectiveDate.getTime()) / 86400000);

    return {
      id: makeStableId('oc', String(g.id)),
      category: 'reviews',
      subCategory: 'game-review',
      ratingPlatform: 'opencritic',
      score,
      scoreScale: '100',
      verdict,
      reviewCount: g.numReviews || null,
      mediaType: 'game',
      isBreaking: false,
      isFeatured: false,
      isNewReview: isReviewedToday || ageDays <= 10,
      date: releaseDate.toISOString().slice(0, 10),
      publishedAt: effectiveDate.toISOString(),
      dateLabel: isReviewedToday ? 'تقييم جديد اليوم • OpenCritic' : `${formatArabicDateLabel(releaseDate)} • OpenCritic`,
      readTime: 'ملخص تقييم',
      title: `تقييم OpenCritic: لعبة ${g.name} تسجل ${score}/100`,
      cleanTitle: g.name,
      excerpt: `حققت لعبة «${g.name}» متوسط تقييم ${score}/100 بتصنيف «${verdict}» على منصة OpenCritic${platforms.length ? ` لمنصات: ${platforms.join(' / ')}` : ''}.`,
      keyPoints: [
        `متوسط تقييم النقاد على OpenCritic: ${score} من 100.`,
        `التصنيف الرسمي: ${verdict}.`,
        platforms.length ? `المنصات المتوفرة: ${platforms.join(' • ')}.` : `تاريخ الإصدار: ${releaseDate.toISOString().slice(0, 10)}.`,
      ],
      body: [
        `حصدت لعبة «${g.name}» متوسط تقييم بلغ ${score}/100 بتصنيف «${verdict}» ضمن أحدث التقييمات المنشورة على OpenCritic.`,
        platforms.length
          ? `تتوفر اللعبة على المنصات التالية: ${platforms.join('، ')}. يمكنك استعراض كافة مراجعات النقاد التفصيلية عبر الصفحة الرسمية.`
          : 'يمكنك متابعة آراء النقاد التفصيلية عبر صفحة اللعبة الرسمية على OpenCritic.',
      ],
      tags: ['OpenCritic', 'تقييم_ألعاب', ...platforms.slice(0, 2)],
      image,
      fallbackImage: FALLBACK_IMAGES.gaming,
      source: 'OpenCritic',
      sourceUrl: link,
      shares: 0,
      isLive: true,
    };
  });
}

// Rotten Tomatoes: strictly latest theatrical releases (sorted by newest, filtering out classic re-releases)
async function fetchRottenTomatoes() {
  const res = await fetch('https://www.rottentomatoes.com/browse/movies_in_theaters/sort:newest', {
    signal: AbortSignal.timeout(6000),
    headers: { 'User-Agent': BROWSER_UA, 'Accept-Language': 'en-US,en;q=0.9' },
  });
  if (!res.ok) throw new Error(`RottenTomatoes HTTP ${res.status}`);
  const html = await res.text();
  const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i);
  if (!ldMatch) throw new Error('RottenTomatoes JSON-LD missing');

  const parsed = JSON.parse(ldMatch[1]);
  const rawList = parsed?.itemListElement?.itemListElement || parsed?.itemListElement || [];
  const currentYear = new Date().getUTCFullYear();
  const minAllowedYear = new Date().getUTCMonth() <= 2 ? currentYear - 1 : currentYear;

  const latestOnly = rawList.filter((m) => {
    if (!m?.name || !m?.aggregateRating?.ratingValue) return false;
    const yr = parseInt(String(m.dateCreated || '').slice(0, 4), 10);
    if (!Number.isFinite(yr) || yr < minAllowedYear) return false;
    return true;
  });

  const nowMs = Date.now();
  return latestOnly.slice(0, 8).map((m, idx) => {
    const score = parseInt(m.aggregateRating.ratingValue, 10);
    const reviews = m.aggregateRating.reviewCount || null;
    const verdict = score >= 75 ? 'إشادة نقدية (Fresh 🍅)' : score >= 60 ? 'إيجابي (Fresh 🍅)' : 'متباين (Rotten)';
    const year = String(m.dateCreated || currentYear).slice(0, 4);
    const approxDate = new Date(nowMs - (idx + 1) * 3 * 3600000);

    return {
      id: makeStableId('rt', m.url || m.name),
      category: 'reviews',
      subCategory: 'cinema-review',
      ratingPlatform: 'rottentomatoes',
      score,
      scoreScale: '%',
      verdict,
      reviewCount: reviews,
      mediaType: 'movie',
      isBreaking: false,
      isFeatured: false,
      isNewReview: true,
      date: approxDate.toISOString().slice(0, 10),
      publishedAt: approxDate.toISOString(),
      dateLabel: `في السينما الآن • Rotten Tomatoes ${year}`,
      readTime: 'تقييم سينما',
      title: `تقييم Rotten Tomatoes: فيلم ${m.name} ينال ${score}% من النقاد`,
      cleanTitle: m.name,
      excerpt: `سجّل الفيلم السينمائي الحديث «${m.name}» نسبة ${score}% على مؤشر Tomatometer بتصنيف «${verdict}»${reviews ? ` بناءً على ${reviews} مراجعة نقدية` : ''}.`,
      keyPoints: [
        `مؤشر Rotten Tomatoes (Tomatometer): ${score}% (${verdict}).`,
        reviews ? `مبني على ${reviews} مراجعة نقدية معتمدة.` : 'من أحدث أفلام شباك التذاكر الحالية.',
        `سنة العرض: ${year}.`,
      ],
      body: [
        `حصد فيلم «${m.name}» تقييماً بلغ ${score}% على موقع Rotten Tomatoes بتصنيف «${verdict}» ضمن أحدث أفلام دور العرض السينمائي.`,
        reviews
          ? `استندت النتيجة إلى ${reviews} مراجعة من نقاد السينما المعتمدين، ويمكنك قراءة ملخص آراء النقاد عبر الصفحة الرسمية.`
          : 'يمكنك متابعة آراء النقاد والجمهور وتفاصيل العرض عبر صفحة الفيلم الرسمية.',
      ],
      tags: ['RottenTomatoes', 'تقييم_أفلام', 'سينما'],
      image: m.image || FALLBACK_IMAGES.reviews,
      fallbackImage: FALLBACK_IMAGES.reviews,
      source: 'Rotten Tomatoes',
      sourceUrl: m.url || 'https://www.rottentomatoes.com/',
      shares: 0,
      isLive: true,
    };
  });
}

// IMDb: strictly recent releases (within last 45 days; fallback 60 days — zero old archive titles)
async function fetchIMDbRatings() {
  const res = await fetch('https://v3-cinemeta.strem.io/catalog/movie/top.json', {
    signal: AbortSignal.timeout(5500),
    headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`IMDb catalog HTTP ${res.status}`);
  const json = await res.json();
  const metas = json?.metas || [];
  const nowMs = Date.now();
  const currentYear = new Date().getUTCFullYear();
  const minYear = new Date().getUTCMonth() <= 2 ? currentYear - 1 : currentYear;
  const cutoff45Ms = nowMs - 45 * 86400000;
  const cutoff65Ms = nowMs - 65 * 86400000;

  const candidates = metas
    .filter((m) => {
      if (!m?.id?.startsWith('tt') || !m?.name || !m?.imdbRating) return false;
      if (parseFloat(m.imdbRating) <= 0) return false;
      const yr = parseInt(String(m.releaseInfo || '').slice(0, 4), 10);
      return Number.isFinite(yr) && yr >= minYear;
    })
    .map((m) => {
      const d = m.released ? new Date(m.released) : new Date(`${String(m.releaseInfo || currentYear).slice(0, 4)}-06-01`);
      const validDate = Number.isNaN(d.getTime()) ? new Date() : d;
      return { m, validDate };
    })
    .filter(({ validDate }) => validDate.getTime() <= nowMs + 5 * 86400000)
    .sort((a, b) => b.validDate.getTime() - a.validDate.getTime());

  const strict45 = candidates.filter(({ validDate }) => validDate.getTime() >= cutoff45Ms);
  const strict65 = candidates.filter(({ validDate }) => validDate.getTime() >= cutoff65Ms);
  const selected = (strict45.length >= 2 ? strict45 : strict65).slice(0, 5);

  return selected.map(({ m, validDate }) => {
    const score = parseFloat(m.imdbRating);
    const verdict = score >= 8.0 ? 'تقييم مرتفع جداً ★' : score >= 7.0 ? 'تقييم قوي ★' : 'تقييم جيد ★';
    const genres = cleanAndLocalizeTags(Array.isArray(m.genres) ? m.genres.slice(0, 3) : []);
    const year = String(m.releaseInfo || currentYear).slice(0, 4);
    const rawDesc = m.description ? stripHtml(m.description) : '';
    const arSummary = `يتصدر الفيلم الحديث «${m.name}» قائمة أحدث الأعمال المقيّمة على IMDb بتقييم ${score} من 10 (${verdict}).`;
    const ageDays = Math.max(0, (nowMs - validDate.getTime()) / 86400000);

    return {
      id: makeStableId('imdb', m.id),
      category: 'reviews',
      subCategory: 'cinema-review',
      ratingPlatform: 'imdb',
      score,
      scoreScale: '10',
      verdict,
      reviewCount: null,
      mediaType: 'movie',
      isBreaking: false,
      isFeatured: false,
      isNewReview: ageDays <= 21,
      date: validDate.toISOString().slice(0, 10),
      publishedAt: validDate.toISOString(),
      dateLabel: `${formatArabicDateLabel(validDate)} • IMDb`,
      readTime: 'تقييم سينما',
      title: `تقييم IMDb: فيلم ${m.name} يحقق ${score}/10`,
      cleanTitle: m.name,
      excerpt: arSummary,
      keyPoints: [
        `تقييم الجمهور العالمي على IMDb: ${score} من 10 (${verdict}).`,
        genres.length ? `التصنيف السينمائي: ${genres.join(' • ')}.` : `سنة العرض: ${year}.`,
        `تاريخ الإصدار: ${validDate.toISOString().slice(0, 10)}.`,
      ],
      body: rawDesc && rawDesc.length >= 30 ? [arSummary, rawDesc] : [arSummary],
      tags: ['IMDb', 'تقييم_أفلام', ...genres.slice(0, 2)],
      image: m.background || m.poster || FALLBACK_IMAGES.reviews,
      fallbackImage: FALLBACK_IMAGES.reviews,
      source: 'IMDb',
      sourceUrl: `https://www.imdb.com/title/${m.id}/`,
      shares: 0,
      isLive: true,
    };
  });
}

// ===== LIVE UPCOMING RELEASE DATES CALENDAR (Video Games + Movies + TV Works) =====

function formatReleaseDateMeta(dateStr) {
  const cleanStr = String(dateStr || '').slice(0, 10);
  const d = new Date(`${cleanStr}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) {
    return {
      releaseDate: cleanStr,
      dayNum: '--',
      monthAr: '',
      yearNum: '',
      dateLabelAr: cleanStr,
      countdownLabel: 'قريباً',
      daysUntil: 999,
    };
  }

  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const targetUtc = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const daysUntil = Math.round((targetUtc - todayUtc) / 86400000);

  let countdownLabel = '';
  if (daysUntil < 0) {
    const ago = Math.abs(daysUntil);
    countdownLabel = ago === 1 ? 'صدر أمس' : ago === 2 ? 'صدر منذ يومين' : `صدر منذ ${ago} أيام`;
  } else if (daysUntil === 0) {
    countdownLabel = 'يصدر اليوم 🔥';
  } else if (daysUntil === 1) {
    countdownLabel = 'يصدر غداً 🔥';
  } else if (daysUntil === 2) {
    countdownLabel = 'بعد يومين';
  } else if (daysUntil <= 10) {
    countdownLabel = `بعد ${daysUntil} أيام`;
  } else if (daysUntil <= 30) {
    countdownLabel = `بعد ${daysUntil} يوماً`;
  } else {
    const months = Math.max(1, Math.round(daysUntil / 30));
    countdownLabel = months === 1 ? 'بعد شهر تقريباً' : months === 2 ? 'بعد شهرين تقريباً' : `بعد ${months} أشهر`;
  }

  let dayNum = String(d.getUTCDate());
  let monthAr = '';
  let yearNum = String(d.getUTCFullYear());
  let dateLabelAr = cleanStr;
  try {
    monthAr = new Intl.DateTimeFormat('ar-SA', { month: 'short', timeZone: 'UTC' }).format(d);
    dateLabelAr = new Intl.DateTimeFormat('ar-SA', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(d);
  } catch {
    // Keep ISO fallback
  }

  return { releaseDate: cleanStr, dayNum, monthAr, yearNum, dateLabelAr, countdownLabel, daysUntil };
}

// 1. Upcoming Video Games from Metacritic (PS5, Switch 2, Xbox Series X & multiplatform PC)
async function fetchMetacriticUpcomingGames() {
  const url =
    'https://backend.metacritic.com/finder/metacritic/web?sortBy=releaseDate&productType=games&releaseType=coming-soon&gamePlatformIds=1500000128,1500000154,1500000129&limit=24';
  const res = await fetch(url, {
    signal: AbortSignal.timeout(5500),
    headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`Metacritic upcoming games HTTP ${res.status}`);
  const json = await res.json();
  const items = json?.data?.items || [];
  const todayStr = new Date().toISOString().slice(0, 10);

  return items
    .filter((i) => i?.title && i?.releaseDate && i.releaseDate >= todayStr && i.releaseDate <= '2028-12-31')
    .slice(0, 14)
    .map((item) => {
      const meta = formatReleaseDateMeta(item.releaseDate);
      const platforms = (item.platforms || []).map((p) => p.name).filter(Boolean).slice(0, 4);
      const bucket = item.image?.bucketPath;
      const image = bucket ? `https://www.metacritic.com/a/img/catalog${bucket}` : FALLBACK_IMAGES.gaming;
      const score = typeof item.criticScoreSummary?.score === 'number' && item.criticScoreSummary.score > 0 ? item.criticScoreSummary.score : null;
      const rawDesc = item.description ? stripHtml(item.description) : '';
      return {
        id: makeStableId('rel-mc-game', item.slug || item.title),
        mediaType: 'game',
        mediaLabel: 'لعبة فيديو',
        title: item.title,
        releaseDate: meta.releaseDate,
        dayNum: meta.dayNum,
        monthAr: meta.monthAr,
        yearNum: meta.yearNum,
        dateLabelAr: meta.dateLabelAr,
        countdownLabel: meta.countdownLabel,
        daysUntil: meta.daysUntil,
        platforms,
        score,
        scoreScale: score ? '100' : null,
        summary: rawDesc ? trimCleanly(rawDesc, 220) : `إصدار لعبة «${item.title}» بتاريخ ${meta.dateLabelAr}${platforms.length ? ` على منصات ${platforms.join('، ')}` : ''}.`,
        needsTranslation: Boolean(rawDesc && !isAlreadyArabic(rawDesc)),
        image,
        fallbackImage: FALLBACK_IMAGES.gaming,
        source: 'Metacritic',
        sourceUrl: `https://www.metacritic.com/game/${item.slug}/`,
      };
    });
}

// 2. Upcoming Marquee Games from OpenCritic
async function fetchOpenCriticUpcomingGames() {
  const res = await fetch('https://opencritic.com/', {
    signal: AbortSignal.timeout(5500),
    headers: { 'User-Agent': BROWSER_UA, 'Accept-Language': 'en-US,en;q=0.9' },
  });
  if (!res.ok) throw new Error(`OpenCritic upcoming HTTP ${res.status}`);
  const html = await res.text();
  const stateMatch = html.match(/<script[^>]*id="serverApp-state"[^>]*>([\s\S]*?)<\/script>/i);
  if (!stateMatch) return [];

  const raw = stateMatch[1]
    .replace(/&q;/g, '"')
    .replace(/&s;/g, "'")
    .replace(/&a;/g, '&')
    .replace(/&l;/g, '<')
    .replace(/&g;/g, '>');
  const parsed = JSON.parse(raw);
  const entry = parsed['game/upcoming'];
  const arr = Array.isArray(entry) ? entry : Array.isArray(entry?.b) ? entry.b : [];
  const todayStr = new Date().toISOString().slice(0, 10);

  return arr
    .filter((g) => g?.name && g?.firstReleaseDate && g.firstReleaseDate.slice(0, 10) >= todayStr)
    .slice(0, 8)
    .map((g) => {
      const dateStr = g.firstReleaseDate.slice(0, 10);
      const meta = formatReleaseDateMeta(dateStr);
      const platforms = (g.Platforms || []).map((p) => p.shortName || p.name).filter(Boolean).slice(0, 4);
      const imgRaw = g.images?.banner?.og || g.images?.box?.og || g.images?.banner?.sm || '';
      const image = imgRaw ? (imgRaw.startsWith('http') ? imgRaw : `https://img.opencritic.com/${imgRaw}`) : FALLBACK_IMAGES.gaming;
      const slug = g.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const score = typeof g.topCriticScore === 'number' && g.topCriticScore > 0 ? Math.round(g.topCriticScore) : null;

      return {
        id: makeStableId('rel-oc-game', String(g.id)),
        mediaType: 'game',
        mediaLabel: 'لعبة فيديو',
        title: g.name,
        releaseDate: meta.releaseDate,
        dayNum: meta.dayNum,
        monthAr: meta.monthAr,
        yearNum: meta.yearNum,
        dateLabelAr: meta.dateLabelAr,
        countdownLabel: meta.countdownLabel,
        daysUntil: meta.daysUntil,
        platforms,
        score,
        scoreScale: score ? '100' : null,
        summary: `موعد إطلاق لعبة «${g.name}» الرسمي في ${meta.dateLabelAr}${platforms.length ? ` لمنصات ${platforms.join('، ')}` : ''}.`,
        needsTranslation: false,
        image,
        fallbackImage: FALLBACK_IMAGES.gaming,
        source: 'OpenCritic',
        sourceUrl: `https://opencritic.com/game/${g.id}/${slug}`,
      };
    });
}

// 3. Upcoming Movies & TV Works from Metacritic
async function fetchMetacriticUpcomingMedia(productType) {
  const isTv = productType === 'tv';
  const url = `https://backend.metacritic.com/finder/metacritic/web?sortBy=releaseDate&productType=${productType}&releaseType=coming-soon&limit=25`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(5500),
    headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`Metacritic upcoming ${productType} HTTP ${res.status}`);
  const json = await res.json();
  const items = json?.data?.items || [];
  const todayStr = new Date().toISOString().slice(0, 10);

  // Prioritize scored or well-described titles with official artwork
  const filtered = items
    .filter((i) => i?.title && i?.releaseDate && i.releaseDate >= todayStr && (i.image?.bucketPath || i.description))
    .sort((a, b) => {
      const aHasScore = typeof a.criticScoreSummary?.score === 'number' ? 1 : 0;
      const bHasScore = typeof b.criticScoreSummary?.score === 'number' ? 1 : 0;
      if (a.releaseDate === b.releaseDate && aHasScore !== bHasScore) return bHasScore - aHasScore;
      return a.releaseDate.localeCompare(b.releaseDate);
    })
    .slice(0, isTv ? 6 : 10);

  return filtered.map((item) => {
    const meta = formatReleaseDateMeta(item.releaseDate);
    const bucket = item.image?.bucketPath;
    const image = bucket ? `https://www.metacritic.com/a/img/catalog${bucket}` : FALLBACK_IMAGES.reviews;
    const score = typeof item.criticScoreSummary?.score === 'number' && item.criticScoreSummary.score > 0 ? item.criticScoreSummary.score : null;
    const rawDesc = item.description ? stripHtml(item.description) : '';
    return {
      id: makeStableId(`rel-mc-${productType}`, item.slug || item.title),
      mediaType: isTv ? 'tv' : 'movie',
      mediaLabel: isTv ? 'مسلسل / عمل فني' : 'فيلم سينمائي',
      title: item.title,
      releaseDate: meta.releaseDate,
      dayNum: meta.dayNum,
      monthAr: meta.monthAr,
      yearNum: meta.yearNum,
      dateLabelAr: meta.dateLabelAr,
      countdownLabel: meta.countdownLabel,
      daysUntil: meta.daysUntil,
      platforms: isTv ? ['بث تلفزيوني / منصات'] : ['دور السينما'],
      score,
      scoreScale: score ? '100' : null,
      summary: rawDesc ? trimCleanly(rawDesc, 220) : `موعد عرض ${isTv ? 'مسلسل' : 'فيلم'} «${item.title}» بتاريخ ${meta.dateLabelAr}.`,
      needsTranslation: Boolean(rawDesc && !isAlreadyArabic(rawDesc)),
      image,
      fallbackImage: FALLBACK_IMAGES.reviews,
      source: 'Metacritic',
      sourceUrl: `https://www.metacritic.com/${isTv ? 'tv' : 'movie'}/${item.slug}/`,
    };
  });
}

// 4. Upcoming Theatrical Movies from Rotten Tomatoes (brand-new Opens only — skips Re-releasing classics)
async function fetchRottenTomatoesUpcomingMovies() {
  const res = await fetch('https://www.rottentomatoes.com/browse/movies_coming_soon/', {
    signal: AbortSignal.timeout(6000),
    headers: { 'User-Agent': BROWSER_UA, 'Accept-Language': 'en-US,en;q=0.9' },
  });
  if (!res.ok) throw new Error(`RottenTomatoes upcoming HTTP ${res.status}`);
  const html = await res.text();
  const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i);
  const ldList = ldMatch ? (JSON.parse(ldMatch[1])?.itemListElement?.itemListElement || []) : [];
  const metaByUrl = new Map(ldList.map((x) => [x.url, x]));

  const cardMatches = [
    ...html.matchAll(
      /href="(\/m\/[^"]+)"[\s\S]{0,1200}?data-qa="discovery-media-list-item-title"[^>]*>\s*([^<]+?)\s*<[\s\S]{0,400}?data-qa="discovery-media-list-item-start-date"[^>]*>\s*([^<]+?)\s*</gi
    ),
  ];

  const todayStr = new Date().toISOString().slice(0, 10);
  const results = [];

  for (const m of cardMatches) {
    if (results.length >= 10) break;
    const href = m[1];
    const title = decodeEntitiesDeep(m[2]).trim();
    const rawDateText = decodeEntitiesDeep(m[3]).trim();
    // Strictly keep brand-new releases ("Opens Dec 30, 2026"), skip classic re-releases
    const opensMatch = rawDateText.match(/^Opens\s+([A-Za-z]+\s+\d{1,2},\s+\d{4})$/i);
    if (!opensMatch) continue;

    const parsedDate = new Date(opensMatch[1]);
    if (Number.isNaN(parsedDate.getTime())) continue;
    const dateStr = parsedDate.toISOString().slice(0, 10);
    if (dateStr < todayStr) continue;

    const fullUrl = `https://www.rottentomatoes.com${href}`;
    const ldInfo = metaByUrl.get(fullUrl);
    const score = ldInfo?.aggregateRating?.ratingValue ? parseInt(ldInfo.aggregateRating.ratingValue, 10) : null;
    const meta = formatReleaseDateMeta(dateStr);

    results.push({
      id: makeStableId('rel-rt-movie', href),
      mediaType: 'movie',
      mediaLabel: 'فيلم سينمائي',
      title,
      releaseDate: meta.releaseDate,
      dayNum: meta.dayNum,
      monthAr: meta.monthAr,
      yearNum: meta.yearNum,
      dateLabelAr: meta.dateLabelAr,
      countdownLabel: meta.countdownLabel,
      daysUntil: meta.daysUntil,
      platforms: ['دور السينما'],
      score,
      scoreScale: score ? '%' : null,
      summary: `يفتتح الفيلم السينمائي «${title}» عروضه الرسمية في دور السينما بتاريخ ${meta.dateLabelAr}.`,
      needsTranslation: false,
      image: ldInfo?.image || FALLBACK_IMAGES.reviews,
      fallbackImage: FALLBACK_IMAGES.reviews,
      source: 'Rotten Tomatoes',
      sourceUrl: fullUrl,
    });
  }

  return results;
}

async function fetchUpcomingReleases() {
  const tasks = [
    fetchMetacriticUpcomingGames(),
    fetchOpenCriticUpcomingGames(),
    fetchMetacriticUpcomingMedia('movies'),
    fetchRottenTomatoesUpcomingMovies(),
    fetchMetacriticUpcomingMedia('tv'),
  ];
  const settled = await Promise.allSettled(tasks);
  const raw = [];
  for (const s of settled) {
    if (s.status === 'fulfilled' && Array.isArray(s.value)) {
      raw.push(...s.value);
    }
  }

  // Deduplicate by normalized title + mediaType, preferring scored / better artwork entries
  const byKey = new Map();
  for (const item of raw) {
    const key = `${item.mediaType}:${normalizeForComparison(item.title)}`;
    const prev = byKey.get(key);
    if (!prev || (!prev.score && item.score) || (prev.image.startsWith('./') && item.image.startsWith('http'))) {
      byKey.set(key, item);
    }
  }

  const releases = Array.from(byKey.values())
    .sort((a, b) => a.releaseDate.localeCompare(b.releaseDate))
    .slice(0, 32);

  // Translate any English release descriptions cleanly to Arabic
  const toTr = [];
  releases.forEach((rel, idx) => {
    if (rel.needsTranslation && rel.summary && !isAlreadyArabic(rel.summary)) {
      toTr.push({ idx, prep: prepareTextForTranslation(rel.summary, { isTitle: false }) });
    }
  });

  if (toTr.length > 0) {
    const translated = await translateTextsViaGoogle(toTr.map((x) => x.prep));
    toTr.forEach((row, i) => {
      if (translated[i]) {
        const clean = polishArabicJournalism(translated[i]);
        if (clean && !isPurelyUntranslatedEnglish(clean)) {
          releases[row.idx].summary = trimCleanly(clean, 210);
        }
      }
    });
  }

  // Strip internal flag and guarantee zero untranslated English descriptions
  for (const rel of releases) {
    delete rel.needsTranslation;
    if (isPurelyUntranslatedEnglish(rel.summary)) {
      rel.summary = `موعد إصدار ${rel.mediaLabel} «${rel.title}» بتاريخ ${rel.dateLabelAr}.`;
    } else {
      rel.summary = polishArabicJournalism(rel.summary);
    }
  }

  return releases;
}

export async function GET(request) {
  const startedAt = performance.now();
  const url = new URL(request.url);
  const forceFresh = url.searchParams.get('fresh') === '1';
  const onlyMode = url.searchParams.get('only') || '';
  const reviewsOnly = onlyMode === 'reviews';

  try {
    const selectedFeeds = reviewsOnly
      ? RSS_FEEDS.filter((f) => f.category === 'reviews')
      : RSS_FEEDS;

    const tasks = [
      ...selectedFeeds.map((f) => ({
        name: f.source,
        category: f.category,
        subCategory: f.subCategory,
        isArabic: /[\u0600-\u06FF]|true-gaming|vga4a|arabhardware|arabgt|almuraba|tech-wd/i.test(`${f.source} ${f.url}`),
        run: () => fetchRssFeed(f),
      })),
      { name: 'Metacritic Games', category: 'reviews', subCategory: 'game-review', isArabic: false, run: () => fetchMetacritic('games') },
      { name: 'Metacritic Movies', category: 'reviews', subCategory: 'cinema-review', isArabic: false, run: () => fetchMetacritic('movies') },
      { name: 'OpenCritic', category: 'reviews', subCategory: 'game-review', isArabic: false, run: () => fetchOpenCritic() },
      { name: 'Rotten Tomatoes', category: 'reviews', subCategory: 'cinema-review', isArabic: false, run: () => fetchRottenTomatoes() },
      { name: 'IMDb', category: 'reviews', subCategory: 'cinema-review', isArabic: false, run: () => fetchIMDbRatings() },
    ];

    const [settled, releases] = await Promise.all([
      Promise.allSettled(tasks.map((t) => t.run())),
      fetchUpcomingReleases().catch((err) => {
        console.error('[api/news] Upcoming releases failed:', err?.message || err);
        return [];
      }),
    ]);

    let sourcesOk = 0;
    const collected = [];
    const sourcesStatus = [];

    settled.forEach((res, idx) => {
      const t = tasks[idx];
      if (res.status === 'fulfilled') {
        sourcesOk += 1;
        collected.push(...res.value);
        sourcesStatus.push({
          name: t.name,
          category: t.category,
          subCategory: t.subCategory || '',
          ok: true,
          count: res.value.length,
          isArabic: Boolean(t.isArabic),
        });
      } else {
        console.error(`[api/news] Failed source ${t.name}:`, res.reason?.message || res.reason);
        sourcesStatus.push({
          name: t.name,
          category: t.category,
          subCategory: t.subCategory || '',
          ok: false,
          count: 0,
          isArabic: Boolean(t.isArabic),
        });
      }
    });

    // Deduplicate
    const seen = new Set();
    const articles = [];
    for (const item of collected) {
      const key = item.sourceUrl ? `${item.ratingPlatform || item.category}:${item.sourceUrl}` : item.title.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      articles.push(item);
    }

    // Sort newest first strictly by publishedAt
    articles.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());

    // Translate, polish, sanitize, and verify every article is clean Arabic
    const trStats = await ensureAllArabic(articles);

    // Final quality gate: never expose an untranslated English headline to readers
    const verifiedArticles = articles.filter((art) => {
      if (!art.title || art.title.length < 5) return false;
      if (isPurelyUntranslatedEnglish(art.title)) return false;
      return true;
    });

    // Cluster overlapping/duplicate news across sources and compute Hot Radar Score + Trending Topics
    const {
      articles: clusteredArticles,
      trendingTopics,
      stats: clusterStats,
    } = clusterAndScoreArticles(verifiedArticles);

    if (!reviewsOnly) {
      const newsByHot = clusteredArticles
        .filter((a) => a.category !== 'reviews')
        .sort((a, b) => (b.hotScore || 0) - (a.hotScore || 0));

      // Mark featured: highest-hotScore gaming article with external image, falling back to top hot news
      const featuredArticle =
        newsByHot.find((a) => a.category === 'gaming' && a.image && a.image.startsWith('http')) ||
        newsByHot.find((a) => a.image && a.image.startsWith('http')) ||
        newsByHot[0];
      if (featuredArticle) {
        featuredArticle.isFeatured = true;
      }

      // Mark breaking across news categories prioritized by Hot Radar Score (keep reviews completely separate)
      const breakingPerCat = {};
      let breakingTotal = 0;
      for (const art of newsByHot) {
        const count = breakingPerCat[art.category] || 0;
        if (count < 2 && breakingTotal < 12) {
          art.isBreaking = true;
          breakingPerCat[art.category] = count + 1;
          breakingTotal += 1;
        }
      }
    }

    const outcome =
      sourcesOk === tasks.length ? 'success' : sourcesOk > 0 ? 'partial' : 'error';

    metric('news.refresh', 1, { outcome });
    metric('news.article_count', clusteredArticles.length);
    metric('news.clustered_count', clusterStats.clusteredCount);
    metric('news.translated_count', trStats.translatedCount);
    metric('news.duration_ms', Math.round(performance.now() - startedAt));

    return Response.json(
      {
        updatedAt: new Date().toISOString(),
        refreshIntervalMs: reviewsOnly ? 60000 : 300000,
        only: reviewsOnly ? 'reviews' : 'all',
        sourcesOk,
        sourcesTotal: tasks.length,
        sourcesStatus,
        clusteredCount: clusterStats.clusteredCount,
        multiSourceStories: clusterStats.multiSourceStories,
        trendingTopics: trendingTopics || [],
        translationMode: trStats.mode,
        translatedCount: trStats.translatedCount,
        cachedTranslations: trStats.cachedHits,
        articles: clusteredArticles,
        releases,
      },
      {
        status: 200,
        headers: {
          'Cache-Control': forceFresh
            ? 'no-store'
            : reviewsOnly
              ? 'public, s-maxage=60, stale-while-revalidate=30'
              : 'public, s-maxage=300, stale-while-revalidate=60',
          'Content-Type': 'application/json; charset=utf-8',
        },
      }
    );
  } catch (error) {
    console.error('[api/news] Unexpected error:', error);
    metric('news.refresh', 1, { outcome: 'error' });
    metric('news.duration_ms', Math.round(performance.now() - startedAt));

    return Response.json(
      {
        updatedAt: new Date().toISOString(),
        refreshIntervalMs: 300000,
        sourcesOk: 0,
        sourcesTotal: RSS_FEEDS.length + 5,
        articles: [],
        releases: [],
        error: 'Failed to fetch live feeds',
      },
      {
        status: 500,
        headers: { 'Cache-Control': 'no-store' },
      }
    );
  }
}
