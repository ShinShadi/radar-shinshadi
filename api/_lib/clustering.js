// Bilingual (Arabic + English) Story Clustering & Hot Radar Scoring Engine
// Prevents duplicate news cards across sources (e.g., IGN + GameSpot + TrueGaming)
// while keeping rating platforms in `reviews` separate and guarding against sequel/model clashes.

const CLUSTER_WINDOW_HOURS = 72;
const CLUSTER_JOIN_THRESHOLD = 1.45;
const MIN_COMPLETE_LINK_SIM = 0.85;

// Specific canonical entities (games, specific hardware models, AI models, franchises, anime/films)
const SPECIFIC_ENTITY_PATTERNS = [
  ['gta_vi', /\b(?:grand\s+theft\s+auto\s*(?:vi|6)|gta\s*(?:vi|6))\b|جراند\s*ثيفت\s*اوتو\s*6/i],
  ['gta_v', /\b(?:grand\s+theft\s+auto\s*(?:v|5)|gta\s*(?:v|5))\b|جراند\s*ثيفت\s*اوتو\s*5/i],
  ['silksong', /\b(?:hollow\s+knight\s*:?\s*silksong|silksong)\b|سيلكسونج|سيلك\s*سونج/i],
  ['elden_ring', /\belden\s+ring\b|ايلدن\s*رينج|الدن\s*رينج/i],
  ['switch_2', /\b(?:nintendo\s+)?switch\s*2\b|سويتش\s*2/i],
  ['ps5_pro', /\b(?:playstation|ps)\s*5\s*pro\b/i],
  ['ps6', /\b(?:playstation|ps)\s*6\b/i],
  ['steam_deck', /\bsteam\s+deck\b|ستيم\s*ديك/i],
  ['xbox_game_pass', /\b(?:xbox\s+)?game\s+pass\b|جيم\s*باس/i],
  ['ps_plus', /\b(?:playstation|ps)\s+plus\b|بلايستيشن\s*بلس/i],
  ['resident_evil', /\bresident\s+evil\b|ريزدنت\s*ايفل/i],
  ['cyberpunk_2077', /\bcyberpunk\s*2077\b|سايبربانك\s*2077/i],
  ['half_life_3', /\bhalf[\s-]*life\s*3\b/i],
  ['witcher_4', /\b(?:the\s+)?witcher\s*4\b|ذا\s*ويتشر\s*4/i],
  ['elder_scrolls_6', /\belder\s+scrolls\s*(?:vi|6)\b/i],
  ['forza_horizon', /\bforza\s+horizon\b|فورزا\s*هورايزون/i],
  ['monster_hunter', /\bmonster\s+hunter\b|مونستر\s*هانتر/i],
  ['final_fantasy', /\bfinal\s+fantasy\b|فاينل\s*فانتسي/i],
  ['zelda', /\b(?:legend\s+of\s+)?zelda\b|زيلدا/i],
  ['call_of_duty', /\bcall\s+of\s+duty\b|\bcod\b|كول\s*اوف\s*ديوتي/i],
  ['battlefield', /\bbattlefield\b|باتلفيلد/i],
  ['assassins_creed', /\bassassin'?s\s+creed\b|اساسنز\s*كريد/i],
  ['path_of_exile_2', /\bpath\s+of\s+exile\s*2\b/i],
  ['world_of_warcraft', /\bworld\s+of\s+warcraft\b|\bwow\b/i],
  ['marathon_game', /\bmarathon\b|ماراثون/i],
  ['arc_raiders', /\barc\s+raiders\b/i],
  ['the_game_awards', /\bthe\s+game\s+awards\b/i],
  ['unreal_engine_5', /\bunreal\s+engine\s*5\b|\bue5\b/i],
  ['windows_11', /\bwindows\s*11\b|ويندوز\s*11/i],
  ['rtx_5090', /\brtx\s*5090\b/i],
  ['rtx_5080', /\brtx\s*5080\b/i],
  ['rtx_5070', /\brtx\s*5070(?:\s*ti)?\b/i],
  ['rtx_5060', /\brtx\s*5060(?:\s*ti)?\b/i],
  ['rx_9070', /\brx\s*9070(?:\s*xt)?\b/i],
  ['chatgpt', /\bchatgpt\b|شات\s*جي\s*بي\s*تي/i],
  ['gpt_5', /\bgpt[\s-]*5(?:\.\d+)?\b/i],
  ['claude_ai', /\bclaude(?:\s*\d(?:\.\d)?)?\b|كلود/i],
  ['gemini_ai', /\bgemini(?:\s*\d(?:\.\d)?)?\b|جيميني/i],
  ['deepseek', /\bdeepseek\b|ديب\s*سيك/i],
  ['midjourney', /\bmidjourney\b/i],
  ['sora_ai', /\bsora\b/i],
  ['grok_ai', /\bgrok(?:\s*\d)?\b/i],
  ['bambu_lab', /\bbambu\s*lab\b|بامبو\s*لاب/i],
  ['prusa', /\bprusa\b|بروسا/i],
  ['creality', /\bcreality\b|كرياليتي/i],
  ['elegoo', /\belegoo\b/i],
  ['anycubic', /\banycubic\b/i],
  ['one_piece', /\bone\s+piece\b|ون\s*بيس/i],
  ['jujutsu_kaisen', /\bjujutsu\s+kaisen\b|جوجوتسو\s*كايسن/i],
  ['demon_slayer', /\bdemon\s+slayer\b|قاتل\s*الشياطين/i],
  ['solo_leveling', /\bsolo\s+leveling\b|سولو\s*ليفيلنج/i],
  ['attack_on_titan', /\battack\s+on\s+titan\b|هجوم\s*العمالقه/i],
  ['chainsaw_man', /\bchainsaw\s+man\b/i],
  ['dragon_ball', /\bdragon\s+ball\b|دراغون\s*بول/i],
  ['dune_3', /\bdune\s*:?\s*part\s*(?:three|3)\b/i],
  ['avengers_doomsday', /\bavengers\s*:?\s*doomsday\b/i],
  ['spider_man', /\bspider[\s-]*man\b|سبايدر\s*مان/i],
  ['star_wars', /\bstar\s+wars\b|حرب\s*النجوم/i],
];

// Broad company / platform entities (weighted lower so two unrelated Sony/NVIDIA stories do not merge)
const BROAD_ENTITY_PATTERNS = [
  ['playstation', /\b(?:playstation|sony|ps5|ps4)\b|سوني/i],
  ['xbox', /\b(?:xbox|microsoft)\b|مايكروسوفت/i],
  ['nintendo', /\bnintendo\b|نينتندو/i],
  ['valve_steam', /\b(?:valve|steam)\b|ستيم/i],
  ['rockstar', /\brockstar(?:\s+games)?\b|روكستار/i],
  ['ubisoft', /\bubisoft\b|يوبيسوفت/i],
  ['ea_games', /\belectronic\s+arts\b|\bea\s+sports\b/i],
  ['capcom', /\bcapcom\b|كابكوم/i],
  ['fromsoftware', /\bfromsoftware\b|فروم\s*سوفتوير/i],
  ['nvidia', /\bnvidia\b|\bgeforce\b|انفيديا|نفيديا/i],
  ['amd', /\bamd\b|\bradeon\b|\bryzen\b/i],
  ['intel', /\bintel\b|انتل/i],
  ['openai', /\bopenai\b/i],
  ['anthropic', /\banthropic\b/i],
  ['google', /\bgoogle\b|جوجل|غوغل/i],
  ['apple', /\bapple\b|ابل/i],
  ['tesla', /\btesla\b|تسلا/i],
  ['porsche', /\bporsche\b|بورش/i],
  ['ferrari', /\bferrari\b|فيراري/i],
  ['lamborghini', /\blamborghini\b|لامبورغيني/i],
  ['bmw', /\bbmw\b|بي\s*ام\s*دبليو/i],
  ['mercedes', /\bmercedes(?:-benz)?\b|مرسيدس/i],
  ['toyota', /\btoyota\b|تويوتا/i],
  ['hyundai', /\bhyundai\b|هيونداي/i],
  ['ford', /\bford\b|فورد/i],
  ['byd', /\bbyd\b/i],
];

// Canonical event actions (bilingual) — strong signal when paired with a shared entity
const EVENT_PATTERNS = [
  ['delay', /\b(?:delay|delayed|delays|postpone|postponed|pushed\s+back)\b|تاجيل|توجل|موجل|يتاجل/i],
  ['release_date', /\b(?:release\s+date|launch\s+date|launches\s+on|releases\s+on|coming\s+in)\b|موعد\s*اطلاق|موعد\s*اصدار|تاريخ\s*الاصدار|ينطلق\s*في/i],
  ['price', /\b(?:price|pricing|msrp|cost|price\s+hike|price\s+cut|discount)\b|سعر|اسعار|تسعير|تخفيض|ارتفاع\s*سعر/i],
  ['leak', /\b(?:leak|leaked|leaks|rumor|rumour|insider\s+claims)\b|تسريب|تسريبات|شائعه|شائعات|مسرب/i],
  ['trailer', /\b(?:trailer|teaser|gameplay\s+reveal|first\s+trailer)\b|عرض\s*تشويقي|عرض\s*لعب|تريلر/i],
  ['cancel', /\b(?:cancel|canceled|cancelled|scrapped|shut\s+down|shutdown|discontinued)\b|الغاء|ملغاه|اغلاق|ايقاف\s*دعم/i],
  ['layoff', /\b(?:layoff|layoffs|job\s+cuts|studio\s+closure|closes\s+studio)\b|تسريح|فصل\s*موظفين|اغلاق\s*استوديو/i],
  ['acquire', /\b(?:acquire|acquires|acquisition|buyout|merger)\b|استحواذ|تستحوذ|صفقه\s*شراء/i],
  ['update', /\b(?:patch|update|hotfix|dlc|expansion|season\s+\d+)\b|تحديث\s*جديد|توسعه|اضافه\s*جديده/i],
  ['remake', /\b(?:remake|remaster|remastered)\b|ريميك|ريماستر|نسخه\s*محسنه/i],
  ['benchmark', /\b(?:benchmark|benchmarks|leaked\s+specs|specifications)\b|مواصفات|اختبار\s*اداء|بنشمارك/i],
  ['takedown', /\b(?:dmca|takedown|lawsuit|sued|copyright|ban|banned)\b|دعوي\s*قضائيه|حظر|حقوق\s*ملكيه/i],
  ['recall', /\b(?:recall|recalled|safety\s+issue)\b|استدعاء\s*سيارات|سحب\s*سيارات/i],
  ['free_offer', /\b(?:free\s+game|free\s+games|giveaway|free\s+to\s+claim)\b|لعبه\s*مجانيه|العاب\s*مجانيه|مجانا/i],
];

// Version/model family patterns to prevent false merges (e.g. GTA 5 vs GTA 6, RTX 5080 vs RTX 5090)
const VERSION_FAMILY_PATTERNS = [
  ['gta', /\b(?:grand\s+theft\s+auto|gta)\s*(vi|v|iv|iii|ii|[1-9])\b/gi],
  ['rtx', /\brtx\s*(\d{4}(?:\s*ti|\s*super)?)\b/gi],
  ['rx', /\brx\s*(\d{4}(?:\s*xt|\s*xtx)?)\b/gi],
  ['ps', /\b(?:playstation|ps)\s*([1-6](?:\s*pro)?)\b/gi],
  ['switch', /\bswitch\s*([1-3]|lite|oled)\b/gi],
  ['gpt', /\bgpt[\s-]*([3-9](?:\.\d+)?o?)\b/gi],
  ['claude', /\bclaude\s*([2-9](?:\.\d+)?)\b/gi],
  ['gemini', /\bgemini\s*([1-9](?:\.\d+)?)\b/gi],
  ['iphone', /\biphone\s*(\d{2}(?:\s*pro)?)\b/gi],
  ['windows', /\bwindows\s*(10|11|12)\b/gi],
  ['chapter', /\b(?:chapter|ch\.?)\s*(\d{1,4})\b|الفصل\s*(\d{1,4})/gi],
  ['episode', /\b(?:episode|ep\.?)\s*(\d{1,4})\b|الحلقه\s*(\d{1,4})/gi],
  ['season', /\bseason\s*(\d{1,2})\b|الموسم\s*(\d{1,2})/gi],
  ['resident_evil', /\bresident\s+evil\s*(ix|viii|vii|vi|v|iv|[1-9]|requiem)\b/gi],
  ['final_fantasy', /\bfinal\s+fantasy\s*(xvi|xv|xiv|xiii|xii|xi|x|ix|viii|vii|\d{1,2})\b/gi],
];

const ROMAN_TO_NUM = {
  i: '1',
  ii: '2',
  iii: '3',
  iv: '4',
  v: '5',
  vi: '6',
  vii: '7',
  viii: '8',
  ix: '9',
  x: '10',
  xi: '11',
  xii: '12',
  xiii: '13',
  xiv: '14',
  xv: '15',
  xvi: '16',
};

const ARABIC_STOPWORDS = new Set([
  'في', 'من', 'علي', 'الي', 'عن', 'مع', 'هذا', 'هذه', 'ذلك', 'تلك', 'التي', 'الذي', 'الذين',
  'بعد', 'قبل', 'حول', 'بين', 'خلال', 'منذ', 'حتي', 'كما', 'لكن', 'لان', 'اذا', 'عند', 'عبر',
  'كل', 'بعض', 'غير', 'دون', 'نحو', 'ضد', 'تحت', 'فوق', 'امام', 'قد', 'كان', 'كانت', 'يكون',
  'تكون', 'اصبح', 'اصبحت', 'بات', 'تم', 'يتم', 'تتم', 'هو', 'هي', 'هم', 'انه', 'انها', 'ان',
  'او', 'ثم', 'ايضا', 'فقط', 'جدا', 'اكثر', 'اقل', 'اول', 'اخر', 'جديد', 'جديده', 'رسميا',
  'رسمي', 'تقرير', 'تقارير', 'اخبار', 'خبر', 'لعبه', 'العاب', 'فيديو', 'فيلم', 'افلام', 'انمي',
  'مانجا', 'سياره', 'سيارات', 'اليوم', 'الان', 'قريبا', 'العالم', 'شركه', 'اعلان', 'تعلن', 'اعلنت',
  'كشف', 'يكشف', 'كشفت', 'تكشف', 'تفاصيل', 'معلومات', 'صوره', 'صور', 'عرض', 'مراجعه', 'تقييم',
  'حاسوب', 'كمبيوتر', 'مستخدم', 'مستخدمي', 'لاعبين', 'اللاعبين', 'عشاق', 'منصه', 'منصات', 'احدث',
  'افضل', 'اكبر', 'اشهر', 'جميع', 'كافه', 'بشكل', 'وفق', 'وفقا', 'بحسب', 'يشير', 'تشير', 'تؤكد',
  'يؤكد', 'يمكن', 'يمكنك', 'تتيح', 'يحصل', 'تحصل', 'يصل', 'تصل', 'يقدم', 'تقدم', 'تاتي', 'ياتي',
]);

const ENGLISH_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'are', 'was', 'were', 'has', 'have',
  'had', 'will', 'would', 'could', 'should', 'can', 'may', 'might', 'not', 'but', 'all', 'any',
  'its', 'our', 'your', 'you', 'they', 'their', 'them', 'his', 'her', 'she', 'who', 'what',
  'when', 'where', 'why', 'how', 'new', 'now', 'out', 'off', 'one', 'two', 'more', 'most',
  'over', 'into', 'onto', 'after', 'before', 'about', 'under', 'above', 'just', 'only', 'also',
  'very', 'much', 'many', 'some', 'such', 'than', 'then', 'here', 'there', 'still', 'even',
  'back', 'down', 'been', 'being', 'does', 'did', 'get', 'gets', 'got', 'make', 'makes', 'made',
  'take', 'takes', 'give', 'gives', 'say', 'says', 'said', 'report', 'reports', 'official',
  'officially', 'reveals', 'revealed', 'announces', 'announced', 'confirms', 'confirmed',
  'game', 'games', 'gaming', 'video', 'news', 'review', 'reviews', 'movie', 'film', 'anime',
  'manga', 'car', 'cars', 'first', 'look', 'full', 'big', 'huge', 'major', 'best', 'top',
  'players', 'fans', 'coming', 'release', 'releases', 'released', 'launch', 'launches', 'launched',
]);

export function normalizeArabicText(str) {
  return String(str || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

function stemArabicToken(word) {
  let w = word;
  if (w.length >= 6 && /^(?:وال|بال|كال|فال)/.test(w)) {
    w = w.slice(3);
  } else if (w.length >= 5 && /^(?:ال|لل)/.test(w)) {
    w = w.slice(2);
  } else if (w.length >= 5 && /^[وبكفل]/.test(w) && !ARABIC_STOPWORDS.has(w)) {
    // Only strip single-letter clitic when remainder stays meaningful
    const rest = w.slice(1);
    if (rest.length >= 4 && rest.startsWith('ال')) {
      w = rest.slice(2);
    }
  }
  return w;
}

function tokenizeArabic(text) {
  const norm = normalizeArabicText(text);
  const raw = norm.match(/[\u0600-\u06FF]{2,}/g) || [];
  const tokens = new Set();
  for (const r of raw) {
    const stemmed = stemArabicToken(r);
    if (stemmed.length < 3) continue;
    if (ARABIC_STOPWORDS.has(r) || ARABIC_STOPWORDS.has(stemmed)) continue;
    tokens.add(stemmed);
  }
  return tokens;
}

function tokenizeLatin(text) {
  const lower = String(text || '').toLowerCase();
  const raw = lower.match(/[a-z0-9]+(?:['’-][a-z0-9]+)?/g) || [];
  const tokens = new Set();
  for (const r of raw) {
    const clean = r.replace(/['’]s$/i, '').replace(/[^a-z0-9]/g, '');
    if (clean.length < 2) continue;
    if (/^\d+$/.test(clean) && clean.length < 4 && !/^[2-9]$/.test(clean)) continue;
    if (ENGLISH_STOPWORDS.has(clean)) continue;
    tokens.add(clean);
  }
  return tokens;
}

function extractDynamicProperEntities(englishText) {
  if (!englishText) return [];
  const found = [];
  // Multi-word capitalized titles like "Hollow Knight", "Resident Evil Requiem", "Bambu Lab H2D"
  const re = /\b([A-Z][A-Za-z0-9']*(?:\s+(?:of|the|for|in|to|and|&|:)?\s*[A-Z][A-Za-z0-9']*){1,3})\b/g;
  let m;
  while ((m = re.exec(englishText)) !== null) {
    const phrase = m[1].trim();
    const words = phrase.split(/\s+/).filter((w) => !ENGLISH_STOPWORDS.has(w.toLowerCase()));
    if (words.length >= 2) {
      const slug = words.join('_').toLowerCase().replace(/[^a-z0-9_]/g, '');
      if (slug.length >= 6) found.push(`dyn:${slug}`);
    }
  }
  return found;
}

function extractVersionSignatures(combinedText) {
  const map = new Map();
  for (const [family, pattern] of VERSION_FAMILY_PATTERNS) {
    pattern.lastIndex = 0;
    let m;
    while ((m = pattern.exec(combinedText)) !== null) {
      const rawVal = (m[1] || m[2] || '').trim().toLowerCase().replace(/\s+/g, '');
      if (!rawVal) continue;
      const normalized = ROMAN_TO_NUM[rawVal] || rawVal;
      if (!map.has(family)) map.set(family, new Set());
      map.get(family).add(normalized);
    }
  }
  return map;
}

function hasVersionClash(versA, versB) {
  for (const [family, setA] of versA.entries()) {
    const setB = versB.get(family);
    if (!setB || setB.size === 0) continue;
    // Check if there is NO intersection between version numbers of the same family
    let overlap = false;
    for (const v of setA) {
      if (setB.has(v)) {
        overlap = true;
        break;
      }
    }
    if (!overlap) return true;
  }
  return false;
}

export function extractClusterProfile(art) {
  const arTitle = String(art.title || '');
  const origTitle = String(art.originalTitle || '');
  const arExcerpt = String(art.excerpt || '').slice(0, 180);
  const combinedTitle = `${arTitle} ${origTitle}`.trim();
  const normCombined = normalizeArabicText(combinedTitle);
  const normWithExcerpt = normalizeArabicText(`${combinedTitle} ${arExcerpt}`);

  const specificEntities = new Set();
  let strippedAr = normalizeArabicText(arTitle);
  let strippedEn = `${origTitle} ${arTitle}`;

  for (const [key, re] of SPECIFIC_ENTITY_PATTERNS) {
    if (re.test(normCombined)) {
      specificEntities.add(key);
      const gRe = new RegExp(re.source, 'gi');
      strippedAr = strippedAr.replace(gRe, ' ');
      strippedEn = strippedEn.replace(gRe, ' ');
    }
  }
  for (const dyn of extractDynamicProperEntities(origTitle || arTitle)) {
    specificEntities.add(dyn);
  }

  const broadEntities = new Set();
  for (const [key, re] of BROAD_ENTITY_PATTERNS) {
    if (re.test(normCombined)) {
      broadEntities.add(key);
      const gRe = new RegExp(re.source, 'gi');
      strippedAr = strippedAr.replace(gRe, ' ');
      strippedEn = strippedEn.replace(gRe, ' ');
    }
  }

  const events = new Set();
  for (const [key, re] of EVENT_PATTERNS) {
    if (re.test(normWithExcerpt)) events.add(key);
  }

  const arTokens = tokenizeArabic(arTitle);
  const enTokens = tokenizeLatin(`${origTitle} ${arTitle}`);
  const nonEntityArTokens = tokenizeArabic(strippedAr);
  const nonEntityEnTokens = tokenizeLatin(strippedEn);
  const versions = extractVersionSignatures(normCombined);
  const ts = new Date(art.publishedAt || art.date || Date.now()).getTime();

  return {
    art,
    ts: Number.isFinite(ts) ? ts : Date.now(),
    category: art.category || 'gaming',
    subCategory: art.subCategory || '',
    sourceNorm: String(art.source || '').trim().toLowerCase(),
    specificEntities,
    broadEntities,
    events,
    arTokens,
    enTokens,
    nonEntityArTokens,
    nonEntityEnTokens,
    versions,
  };
}

function buildIdfMaps(profiles) {
  const n = Math.max(profiles.length, 20);
  const arDf = new Map();
  const enDf = new Map();

  for (const p of profiles) {
    for (const t of p.arTokens) arDf.set(t, (arDf.get(t) || 0) + 1);
    for (const t of p.enTokens) enDf.set(t, (enDf.get(t) || 0) + 1);
  }

  const arIdf = new Map();
  for (const [t, df] of arDf.entries()) {
    arIdf.set(t, Math.log((n + 1) / (df + 1)) + 1);
  }
  const enIdf = new Map();
  for (const [t, df] of enDf.entries()) {
    enIdf.set(t, Math.log((n + 1) / (df + 1)) + 1);
  }

  return { arIdf, enIdf };
}

function weightedCosine(setA, setB, idfMap) {
  if (!setA.size || !setB.size) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const t of setA) {
    const w = idfMap.get(t) || 1;
    normA += w * w;
    if (setB.has(t)) dot += w * w;
  }
  if (dot === 0) return 0;
  for (const t of setB) {
    const w = idfMap.get(t) || 1;
    normB += w * w;
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function countIntersection(setA, setB) {
  if (!setA.size || !setB.size) return 0;
  let count = 0;
  const [small, big] = setA.size <= setB.size ? [setA, setB] : [setB, setA];
  for (const item of small) {
    if (big.has(item)) count += 1;
  }
  return count;
}

function categoriesCompatible(a, b) {
  if (a.category === b.category) return { ok: true, cross: false };
  // Allow pc-gaming <-> gaming stories to cluster when clearly covering the same game announcement
  const pair = new Set([a.category, b.category]);
  if (pair.has('gaming') && pair.has('pc')) {
    if (a.subCategory === 'pc-gaming' || b.subCategory === 'pc-gaming') {
      return { ok: true, cross: true };
    }
  }
  return { ok: false, cross: true };
}

export function computePairSimilarity(a, b, idfMaps) {
  const compat = categoriesCompatible(a, b);
  if (!compat.ok) return -10;

  const ageDiffHours = Math.abs(a.ts - b.ts) / 3600000;
  if (ageDiffHours > CLUSTER_WINDOW_HOURS) return -10;

  // Hard guard against sequel/model clashes (GTA 5 vs GTA 6, RTX 5080 vs RTX 5090, Ch 1140 vs Ch 1141)
  if (hasVersionClash(a.versions, b.versions)) return -4.5;

  const arCos = weightedCosine(a.arTokens, b.arTokens, idfMaps.arIdf);
  const enCos =
    a.enTokens.size >= 2 && b.enTokens.size >= 2
      ? weightedCosine(a.enTokens, b.enTokens, idfMaps.enIdf)
      : 0;
  const bestTokenSim = Math.max(arCos, enCos);

  const nonEntArCos = weightedCosine(a.nonEntityArTokens, b.nonEntityArTokens, idfMaps.arIdf);
  const nonEntEnCos = weightedCosine(a.nonEntityEnTokens, b.nonEntityEnTokens, idfMaps.enIdf);
  const nonEntitySim = Math.max(nonEntArCos, nonEntEnCos);
  const dualLangBonus =
    nonEntArCos > 0.15 && nonEntEnCos > 0.15 ? Math.min(nonEntArCos, nonEntEnCos) * 1.1 : 0;

  const sharedSpecific = countIntersection(a.specificEntities, b.specificEntities);
  const sharedBroad = countIntersection(a.broadEntities, b.broadEntities);
  const sharedEvents = countIntersection(a.events, b.events);
  const hasAnySharedEntity = sharedSpecific > 0 || sharedBroad > 0;

  // Quick prune when there is neither text similarity nor specific entity match
  if (bestTokenSim < 0.14 && sharedSpecific === 0) return -5;

  // Crucial guard: sharing an entity (even a 4-word game title like "Grand Theft Auto VI")
  // MUST be backed by either a shared event action OR shared non-entity angle words.
  if (hasAnySharedEntity && sharedEvents === 0 && nonEntitySim < 0.24) {
    return -2.2 + nonEntitySim * 2;
  }

  // If both articles clearly describe DIFFERENT event types (e.g. "delay" vs "trailer") with no overlap
  const conflictingEvents =
    a.events.size > 0 && b.events.size > 0 && sharedEvents === 0 && nonEntitySim < 0.35;

  let score = -1.65;
  score += nonEntitySim * 3.4;
  score += bestTokenSim * 1.4;
  score += dualLangBonus;
  score += Math.min(sharedSpecific, 2) * 1.15;
  score += Math.min(sharedBroad, 2) * 0.3;

  // Event overlap only counts when grounded by a shared entity or meaningful non-entity overlap
  if (hasAnySharedEntity || nonEntitySim >= 0.22) {
    score += Math.min(sharedEvents, 2) * 1.1;
  }

  if (conflictingEvents) {
    score -= 1.5;
  }

  // Mild time decay for wider gaps
  score -= 0.25 * Math.log2(1 + ageDiffHours / 6);

  // Two articles from the exact same publisher require much stronger similarity to merge
  if (a.sourceNorm && a.sourceNorm === b.sourceNorm) {
    score -= 1.25;
  }

  if (compat.cross) {
    score -= 0.45;
  }

  // Penalize pairs with zero entity alignment unless non-entity token similarity is strong
  if (!hasAnySharedEntity && nonEntitySim < 0.48) {
    score -= 0.85;
  }

  return Number(score.toFixed(3));
}

function hasExternalImage(art) {
  return Boolean(art?.image && /^https?:\/\//i.test(art.image));
}

function isFallbackEditorialBody(art) {
  const first = (art?.body && art.body[0]) || '';
  return first.startsWith('تغطية إخبارية حديثة ضمن قسم');
}

function selectClusterLead(clusterIndices, profiles, simMatrix) {
  let bestIdx = clusterIndices[0];
  let bestScore = -Infinity;

  for (const idx of clusterIndices) {
    const art = profiles[idx].art;
    let leadScore = 0;

    if (hasExternalImage(art)) leadScore += 10;
    if (!isFallbackEditorialBody(art)) leadScore += 4;
    leadScore += Math.min(3, (art.body || []).length) * 1.2;
    leadScore += Math.min(400, (art.body || []).join(' ').length) / 140;

    // Slight preference for native Arabic sources when richness is comparable
    if (!art.originalTitle) leadScore += 1.2;

    // Centrality: average similarity to other members in the cluster
    if (clusterIndices.length > 1) {
      let sumSim = 0;
      for (const other of clusterIndices) {
        if (other !== idx) sumSim += simMatrix.get(`${Math.min(idx, other)}:${Math.max(idx, other)}`) || 0;
      }
      leadScore += (sumSim / (clusterIndices.length - 1)) * 1.5;
    }

    // Small recency tiebreaker (newer preferred)
    leadScore += profiles[idx].ts / 1e14;

    if (leadScore > bestScore) {
      bestScore = leadScore;
      bestIdx = idx;
    }
  }

  return bestIdx;
}

/**
 * Compute Hot Radar Score combining rapid freshness decay (10h half-life)
 * with multi-source editorial consensus (36h half-life per unique source).
 */
export function computeHotScore(article, memberTimestamps = null, nowMs = Date.now()) {
  const primaryTs = new Date(article.latestPublishedAt || article.publishedAt || article.date || nowMs).getTime();
  const timestamps = Array.isArray(memberTimestamps) && memberTimestamps.length > 0
    ? memberTimestamps
    : [Number.isFinite(primaryTs) ? primaryTs : nowMs];

  const latestTs = Math.max(...timestamps);
  const ageLatestHours = Math.max(0, (nowMs - latestTs) / 3600000);

  // Freshness component: 10-hour half-life
  const freshness = 1.5 * Math.pow(0.5, ageLatestHours / 10);

  // Multi-source consensus component: 36-hour half-life per unique covering source (diminishing after 6)
  const sortedNewest = [...timestamps].sort((a, b) => b - a);
  let consensus = 0;
  sortedNewest.forEach((ts, idx) => {
    const ageH = Math.max(0, (nowMs - ts) / 3600000);
    const weight = idx < 6 ? 1 : 0.4;
    consensus += weight * Math.pow(0.5, ageH / 36);
  });

  const sourceCount = Math.max(1, article.sourceCount || timestamps.length);
  const multiSourceBoost = sourceCount >= 2 ? 0.35 + Math.min(0.45, (sourceCount - 2) * 0.15) : 0;
  const mediaBoost = hasExternalImage(article) ? 0.15 : -0.15;

  return Number((freshness + consensus + multiSourceBoost + mediaBoost).toFixed(3));
}

/**
 * Cluster duplicate/overlapping news stories across sources using complete-linkage
 * agglomerative clustering, while keeping `reviews` articles unmerged so rating
 * platforms remain individually filterable.
 */
export function clusterAndScoreArticles(articles, nowMs = Date.now()) {
  const newsArticles = [];
  const reviewArticles = [];

  for (const art of articles) {
    if (art.category === 'reviews') {
      reviewArticles.push(art);
    } else {
      newsArticles.push(art);
    }
  }

  // Score reviews cleanly without merging across platforms
  const scoredReviews = reviewArticles.map((rev) => ({
    ...rev,
    clusterSize: 1,
    sourceCount: 1,
    clusterSources: [],
    hotScore: computeHotScore(rev, null, nowMs),
  }));

  if (newsArticles.length <= 1) {
    const singleNews = newsArticles.map((art) => {
      const p = extractClusterProfile(art);
      return {
        ...art,
        clusterSize: 1,
        sourceCount: 1,
        clusterSources: [],
        topics: collectTopicsForMembers([0], [p], art.category),
        hotScore: computeHotScore(art, null, nowMs),
      };
    });
    return {
      articles: [...singleNews, ...scoredReviews],
      trendingTopics: extractTrendingTopics(singleNews, nowMs),
      stats: {
        inputNewsCount: newsArticles.length,
        outputNewsCount: singleNews.length,
        clusteredCount: 0,
        multiSourceStories: 0,
      },
    };
  }

  const profiles = newsArticles.map((art) => extractClusterProfile(art));
  const idfMaps = buildIdfMaps(profiles);

  // Pairwise similarity lookup + candidate pair list
  const simMatrix = new Map();
  const candidatePairs = [];

  for (let i = 0; i < profiles.length; i += 1) {
    for (let j = i + 1; j < profiles.length; j += 1) {
      const sim = computePairSimilarity(profiles[i], profiles[j], idfMaps);
      if (sim >= MIN_COMPLETE_LINK_SIM) {
        const key = `${i}:${j}`;
        simMatrix.set(key, sim);
        if (sim >= CLUSTER_JOIN_THRESHOLD) {
          candidatePairs.push({ i, j, sim });
        }
      }
    }
  }

  // Sort strongest candidate pairs first for greedy complete-linkage agglomerative merging
  candidatePairs.sort((a, b) => b.sim - a.sim);

  const clusterOf = profiles.map((_, idx) => idx);
  const clusters = new Map(profiles.map((_, idx) => [idx, [idx]]));

  for (const { i, j } of candidatePairs) {
    const cA = clusterOf[i];
    const cB = clusterOf[j];
    if (cA === cB) continue;

    const membersA = clusters.get(cA);
    const membersB = clusters.get(cB);
    if (!membersA || !membersB) continue;

    // Complete-linkage check: every cross-cluster pair must meet MIN_COMPLETE_LINK_SIM
    // and average cross-cluster similarity must meet CLUSTER_JOIN_THRESHOLD
    let valid = true;
    let sumCross = 0;
    let countCross = 0;

    for (const aIdx of membersA) {
      for (const bIdx of membersB) {
        const key = `${Math.min(aIdx, bIdx)}:${Math.max(aIdx, bIdx)}`;
        const pairSim = simMatrix.get(key);
        if (pairSim === undefined || pairSim < MIN_COMPLETE_LINK_SIM) {
          valid = false;
          break;
        }
        sumCross += pairSim;
        countCross += 1;
      }
      if (!valid) break;
    }

    if (!valid || countCross === 0 || sumCross / countCross < CLUSTER_JOIN_THRESHOLD) {
      continue;
    }

    // Merge cB into cA
    const merged = [...membersA, ...membersB];
    clusters.set(cA, merged);
    clusters.delete(cB);
    for (const idx of membersB) {
      clusterOf[idx] = cA;
    }
  }

  const mergedNews = [];
  let multiSourceStories = 0;

  for (const memberIndices of clusters.values()) {
    const leadIdx = selectClusterLead(memberIndices, profiles, simMatrix);
    const leadArt = { ...profiles[leadIdx].art };

    // Collect secondary sources (deduplicated by normalized source name, excluding lead's own source)
    const leadSourceNorm = profiles[leadIdx].sourceNorm;
    const secondaryBySource = new Map();
    const uniqueSourceTimestamps = new Map();
    uniqueSourceTimestamps.set(leadSourceNorm || `lead-${leadIdx}`, profiles[leadIdx].ts);

    const mergedTags = new Set(leadArt.tags || []);
    let latestTs = profiles[leadIdx].ts;
    let latestIso = leadArt.publishedAt;
    let latestDateLabel = leadArt.dateLabel;

    for (const idx of memberIndices) {
      const p = profiles[idx];
      const art = p.art;
      if (p.ts > latestTs) {
        latestTs = p.ts;
        latestIso = art.publishedAt;
        latestDateLabel = art.dateLabel;
      }
      for (const t of art.tags || []) {
        if (mergedTags.size < 5) mergedTags.add(t);
      }

      const srcKey = p.sourceNorm || `src-${idx}`;
      const existingTs = uniqueSourceTimestamps.get(srcKey);
      if (existingTs === undefined || p.ts > existingTs) {
        uniqueSourceTimestamps.set(srcKey, p.ts);
      }

      if (idx === leadIdx) continue;
      if (srcKey === leadSourceNorm) continue;

      const prevSec = secondaryBySource.get(srcKey);
      if (!prevSec || p.ts > prevSec._ts) {
        secondaryBySource.set(srcKey, {
          id: art.id,
          source: art.source || 'مصدر آخر',
          sourceUrl: art.sourceUrl || '',
          title: art.title,
          dateLabel: art.dateLabel || '',
          publishedAt: art.publishedAt,
          _ts: p.ts,
        });
      }
    }

    const clusterSources = Array.from(secondaryBySource.values())
      .sort((a, b) => b._ts - a._ts)
      .map(({ _ts, ...rest }) => rest);

    const sourceCount = 1 + clusterSources.length;
    if (sourceCount >= 2) multiSourceStories += 1;

    leadArt.clusterSize = memberIndices.length;
    leadArt.sourceCount = sourceCount;
    leadArt.clusterSources = clusterSources;
    leadArt.latestPublishedAt = latestIso || leadArt.publishedAt;
    if (sourceCount >= 2 && latestDateLabel) {
      leadArt.latestDateLabel = latestDateLabel;
    }
    leadArt.tags = Array.from(mergedTags).slice(0, 4);
    leadArt.topics = collectTopicsForMembers(memberIndices, profiles, leadArt.category);
    leadArt.hotScore = computeHotScore(
      leadArt,
      Array.from(uniqueSourceTimestamps.values()),
      nowMs
    );

    mergedNews.push(leadArt);
  }

  // Sort combined output newest-first by latestPublishedAt (frontend can switch between hot & newest)
  const combined = [...mergedNews, ...scoredReviews].sort((a, b) => {
    const ta = new Date(a.latestPublishedAt || a.publishedAt || a.date || 0).getTime();
    const tb = new Date(b.latestPublishedAt || b.publishedAt || b.date || 0).getTime();
    return tb - ta;
  });

  const trendingTopics = extractTrendingTopics(mergedNews, nowMs);

  return {
    articles: combined,
    trendingTopics,
    stats: {
      inputNewsCount: newsArticles.length,
      outputNewsCount: mergedNews.length,
      clusteredCount: Math.max(0, newsArticles.length - mergedNews.length),
      multiSourceStories,
    },
  };
}

const ENTITY_METADATA = {
  gta_vi: { label: 'GTA VI', category: 'gaming', weight: 1.0 },
  gta_v: { label: 'GTA V', category: 'gaming', weight: 0.75 },
  silksong: { label: 'Hollow Knight: Silksong', category: 'gaming', weight: 1.0 },
  elden_ring: { label: 'Elden Ring', category: 'gaming', weight: 0.95 },
  switch_2: { label: 'Nintendo Switch 2', category: 'gaming', weight: 0.95 },
  ps5_pro: { label: 'PlayStation 5 Pro', category: 'gaming', weight: 0.9 },
  ps6: { label: 'PlayStation 6', category: 'gaming', weight: 0.9 },
  steam_deck: { label: 'Steam Deck', category: 'pc', weight: 0.85 },
  xbox_game_pass: { label: 'Xbox Game Pass', category: 'gaming', weight: 0.8 },
  ps_plus: { label: 'PlayStation Plus', category: 'gaming', weight: 0.8 },
  resident_evil: { label: 'Resident Evil', category: 'gaming', weight: 0.95 },
  cyberpunk_2077: { label: 'Cyberpunk 2077', category: 'gaming', weight: 0.9 },
  half_life_3: { label: 'Half-Life 3', category: 'gaming', weight: 1.0 },
  witcher_4: { label: 'The Witcher 4', category: 'gaming', weight: 0.95 },
  elder_scrolls_6: { label: 'Elder Scrolls VI', category: 'gaming', weight: 0.95 },
  forza_horizon: { label: 'Forza Horizon', category: 'gaming', weight: 0.85 },
  monster_hunter: { label: 'Monster Hunter', category: 'gaming', weight: 0.9 },
  final_fantasy: { label: 'Final Fantasy', category: 'gaming', weight: 0.9 },
  zelda: { label: 'The Legend of Zelda', category: 'gaming', weight: 0.95 },
  call_of_duty: { label: 'Call of Duty', category: 'gaming', weight: 0.85 },
  battlefield: { label: 'Battlefield', category: 'gaming', weight: 0.85 },
  assassins_creed: { label: "Assassin's Creed", category: 'gaming', weight: 0.85 },
  path_of_exile_2: { label: 'Path of Exile 2', category: 'gaming', weight: 0.85 },
  world_of_warcraft: { label: 'World of Warcraft', category: 'gaming', weight: 0.8 },
  marathon_game: { label: 'Marathon', category: 'gaming', weight: 0.9 },
  arc_raiders: { label: 'Arc Raiders', category: 'gaming', weight: 0.85 },
  the_game_awards: { label: 'The Game Awards', category: 'gaming', weight: 0.7 },
  unreal_engine_5: { label: 'Unreal Engine 5', category: 'pc', weight: 0.8 },
  windows_11: { label: 'Windows 11', category: 'pc', weight: 0.75 },
  rtx_5090: { label: 'NVIDIA RTX 5090', category: 'pc', weight: 0.95 },
  rtx_5080: { label: 'NVIDIA RTX 5080', category: 'pc', weight: 0.9 },
  rtx_5070: { label: 'NVIDIA RTX 5070', category: 'pc', weight: 0.9 },
  rtx_5060: { label: 'NVIDIA RTX 5060', category: 'pc', weight: 0.85 },
  rx_9070: { label: 'AMD RX 9070', category: 'pc', weight: 0.9 },
  chatgpt: { label: 'ChatGPT', category: 'ai3d', weight: 0.9 },
  gpt_5: { label: 'GPT-5', category: 'ai3d', weight: 0.95 },
  claude_ai: { label: 'Claude AI', category: 'ai3d', weight: 0.95 },
  gemini_ai: { label: 'Gemini AI', category: 'ai3d', weight: 0.95 },
  deepseek: { label: 'DeepSeek', category: 'ai3d', weight: 0.9 },
  midjourney: { label: 'Midjourney', category: 'ai3d', weight: 0.85 },
  sora_ai: { label: 'Sora AI', category: 'ai3d', weight: 0.85 },
  grok_ai: { label: 'Grok AI', category: 'ai3d', weight: 0.8 },
  bambu_lab: { label: 'Bambu Lab', category: 'ai3d', weight: 0.95 },
  prusa: { label: 'Prusa 3D', category: 'ai3d', weight: 0.85 },
  creality: { label: 'Creality 3D', category: 'ai3d', weight: 0.85 },
  elegoo: { label: 'Elegoo 3D', category: 'ai3d', weight: 0.8 },
  anycubic: { label: 'Anycubic 3D', category: 'ai3d', weight: 0.8 },
  one_piece: { label: 'One Piece', category: 'entertainment', weight: 0.95 },
  jujutsu_kaisen: { label: 'Jujutsu Kaisen', category: 'entertainment', weight: 0.9 },
  demon_slayer: { label: 'Demon Slayer', category: 'entertainment', weight: 0.9 },
  solo_leveling: { label: 'Solo Leveling', category: 'entertainment', weight: 0.95 },
  attack_on_titan: { label: 'Attack on Titan', category: 'entertainment', weight: 0.85 },
  chainsaw_man: { label: 'Chainsaw Man', category: 'entertainment', weight: 0.85 },
  dragon_ball: { label: 'Dragon Ball', category: 'entertainment', weight: 0.85 },
  dune_3: { label: 'Dune: Part Three', category: 'entertainment', weight: 0.9 },
  avengers_doomsday: { label: 'Avengers: Doomsday', category: 'entertainment', weight: 0.9 },
  spider_man: { label: 'Spider-Man', category: 'entertainment', weight: 0.85 },
  star_wars: { label: 'Star Wars', category: 'entertainment', weight: 0.85 },
  playstation: { label: 'PlayStation', category: 'gaming', weight: 0.65 },
  xbox: { label: 'Xbox', category: 'gaming', weight: 0.65 },
  nintendo: { label: 'Nintendo', category: 'gaming', weight: 0.65 },
  valve_steam: { label: 'Steam & Valve', category: 'pc', weight: 0.65 },
  rockstar: { label: 'Rockstar Games', category: 'gaming', weight: 0.65 },
  ubisoft: { label: 'Ubisoft', category: 'gaming', weight: 0.6 },
  capcom: { label: 'Capcom', category: 'gaming', weight: 0.65 },
  fromsoftware: { label: 'FromSoftware', category: 'gaming', weight: 0.7 },
  nvidia: { label: 'NVIDIA', category: 'pc', weight: 0.65 },
  amd: { label: 'AMD', category: 'pc', weight: 0.65 },
  intel: { label: 'Intel', category: 'pc', weight: 0.6 },
  openai: { label: 'OpenAI', category: 'ai3d', weight: 0.7 },
  anthropic: { label: 'Anthropic', category: 'ai3d', weight: 0.7 },
  google: { label: 'Google AI', category: 'ai3d', weight: 0.6 },
  tesla: { label: 'Tesla', category: 'cars', weight: 0.75 },
  porsche: { label: 'Porsche', category: 'cars', weight: 0.75 },
  ferrari: { label: 'Ferrari', category: 'cars', weight: 0.75 },
  lamborghini: { label: 'Lamborghini', category: 'cars', weight: 0.75 },
  bmw: { label: 'BMW', category: 'cars', weight: 0.7 },
  mercedes: { label: 'Mercedes-Benz', category: 'cars', weight: 0.7 },
  toyota: { label: 'Toyota', category: 'cars', weight: 0.7 },
  hyundai: { label: 'Hyundai', category: 'cars', weight: 0.7 },
  ford: { label: 'Ford', category: 'cars', weight: 0.65 },
  byd: { label: 'BYD', category: 'cars', weight: 0.75 },
};

function collectTopicsForMembers(memberIndices, profiles, fallbackCategory) {
  const seen = new Set();
  const out = [];
  for (const idx of memberIndices) {
    const p = profiles[idx];
    for (const key of [...p.specificEntities, ...p.broadEntities]) {
      if (key.startsWith('dyn:') || seen.has(key)) continue;
      const meta = ENTITY_METADATA[key];
      if (!meta) continue;
      seen.add(key);
      out.push({ key, label: meta.label, category: meta.category || fallbackCategory });
      if (out.length >= 4) return out;
    }
  }
  return out;
}

/**
 * Compute trending topics across all 6 verticals using 24-hour half-life freshness decay,
 * diminishing per-source repetition weight (0.5^i), and 48-hour hourly pulse bins.
 */
export function extractTrendingTopics(clusteredNews, nowMs = Date.now()) {
  const bucketMap = new Map();

  for (const art of clusteredNews || []) {
    if (art.category === 'reviews') continue;
    const topics = Array.isArray(art.topics) && art.topics.length > 0
      ? art.topics
      : collectTopicsForMembers([0], [extractClusterProfile(art)], art.category);
    if (!topics.length) continue;

    // Collect timestamps + unique sources across this clustered story
    const storyEvents = [
      {
        source: String(art.source || '').toLowerCase(),
        ts: new Date(art.publishedAt || art.date || nowMs).getTime(),
      },
      ...(art.clusterSources || []).map((cs) => ({
        source: String(cs.source || '').toLowerCase(),
        ts: new Date(cs.publishedAt || art.publishedAt || nowMs).getTime(),
      })),
    ].filter((e) => Number.isFinite(e.ts));

    for (const t of topics) {
      let entry = bucketMap.get(t.key);
      if (!entry) {
        entry = {
          key: t.key,
          label: t.label,
          category: t.category || art.category,
          weight: ENTITY_METADATA[t.key]?.weight || 0.7,
          articleCount: 0,
          sources: new Set(),
          sourceHits: new Map(),
          pulseBins: new Array(48).fill(0),
          score: 0,
          latestTs: 0,
        };
        bucketMap.set(t.key, entry);
      }

      entry.articleCount += 1;
      for (const ev of storyEvents) {
        if (ev.source) entry.sources.add(ev.source);
        if (ev.ts > entry.latestTs) entry.latestTs = ev.ts;

        const ageHours = Math.max(0, (nowMs - ev.ts) / 3600000);
        if (ageHours < 48) {
          const binIdx = Math.max(0, Math.min(47, 47 - Math.floor(ageHours)));
          entry.pulseBins[binIdx] += 1;
        }

        const prevHits = entry.sourceHits.get(ev.source) || 0;
        entry.sourceHits.set(ev.source, prevHits + 1);
        const repFactor = Math.pow(0.5, prevHits);
        const decay = Math.pow(0.5, ageHours / 24);
        entry.score += entry.weight * decay * repFactor;
      }
    }
  }

  return Array.from(bucketMap.values())
    .map((entry) => ({
      key: entry.key,
      label: entry.label,
      category: entry.category,
      count: entry.articleCount,
      sourceCount: Math.max(1, entry.sources.size),
      score: Number(entry.score.toFixed(3)),
      pulseBins: entry.pulseBins,
      latestPublishedAt: entry.latestTs ? new Date(entry.latestTs).toISOString() : new Date(nowMs).toISOString(),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 14);
}

