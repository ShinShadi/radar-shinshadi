import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clusterAndScoreArticles,
  computeHotScore,
  extractClusterProfile,
  computePairSimilarity,
} from '../api/_lib/clustering.js';

const NOW = new Date('2026-12-24T12:00:00Z').getTime();
const hoursAgo = (h) => new Date(NOW - h * 3600000).toISOString();

function makeArt(overrides) {
  return {
    id: `art-${Math.random().toString(36).slice(2, 8)}`,
    category: 'gaming',
    subCategory: 'news',
    source: 'IGN',
    sourceUrl: 'https://example.com/news',
    publishedAt: hoursAgo(2),
    dateLabel: 'منذ ساعتين',
    title: 'عنوان تجريبي',
    originalTitle: '',
    excerpt: 'ملخص تجريبي للخبر',
    body: ['فقرة عربية مفصلة عن الخبر وتفاصيله التقنية والصحفية المهمة.'],
    tags: ['ألعاب'],
    image: 'https://example.com/img.jpg',
    ...overrides,
  };
}

test('merges duplicate English + translated Arabic stories across multiple gaming sources', () => {
  const articles = [
    makeArt({
      id: 'ign-1',
      source: 'IGN',
      publishedAt: hoursAgo(3),
      title: 'تأجيل Grand Theft Auto VI رسمياً إلى خريف 2027',
      originalTitle: 'Grand Theft Auto VI Officially Delayed to Fall 2027',
      image: 'https://cdn.ign.com/gta6.jpg',
    }),
    makeArt({
      id: 'gs-1',
      source: 'GameSpot',
      publishedAt: hoursAgo(2.5),
      title: 'روكستار تؤجل موعد إطلاق GTA VI إلى خريف 2027',
      originalTitle: 'Rockstar Delays GTA 6 Release Date to Fall 2027',
      image: './images/gaming.jpg',
    }),
    makeArt({
      id: 'tg-1',
      source: 'TrueGaming',
      publishedAt: hoursAgo(2),
      title: 'رسمياً: تأجيل لعبة GTA 6 إلى خريف 2027',
      originalTitle: '',
      image: 'https://true-gaming.net/gta6.jpg',
      body: [
        'أعلنت شركة Rockstar Games بشكل رسمي تأجيل موعد إطلاق لعبتها المنتظرة GTA VI إلى خريف عام 2027.',
        'وأكدت الشركة أن التأجيل يهدف إلى ضمان أعلى مستوى من الجودة التقنية.',
      ],
    }),
  ];

  const { articles: out, stats } = clusterAndScoreArticles(articles, NOW);
  assert.equal(out.length, 1, 'All 3 overlapping GTA VI delay stories should merge into 1 cluster');
  assert.equal(stats.clusteredCount, 2);
  assert.equal(stats.multiSourceStories, 1);
  assert.equal(out[0].sourceCount, 3);
  assert.equal(out[0].clusterSources.length, 2);
  // Native Arabic TrueGaming with rich 2-paragraph body + external image should be picked as lead
  assert.equal(out[0].source, 'TrueGaming');
});

test('does NOT merge different news stories about the same game', () => {
  const articles = [
    makeArt({
      id: 'gta-delay',
      source: 'IGN',
      publishedAt: hoursAgo(2),
      title: 'تأجيل Grand Theft Auto VI رسمياً إلى خريف 2027',
      originalTitle: 'Grand Theft Auto VI Officially Delayed to Fall 2027',
    }),
    makeArt({
      id: 'gta-trailer',
      source: 'Eurogamer',
      publishedAt: hoursAgo(1),
      title: 'العرض التشويقي للعبة Grand Theft Auto VI يحطم الرقم القياسي على يوتيوب',
      originalTitle: 'Grand Theft Auto VI Trailer Breaks YouTube Viewership Record',
    }),
  ];

  const { articles: out } = clusterAndScoreArticles(articles, NOW);
  assert.equal(out.length, 2, 'Delay news and YouTube trailer record news must stay separate');
});

test('blocks sequel and hardware model clashes (RTX 5080 vs 5090, GTA 5 vs GTA 6)', () => {
  const articles = [
    makeArt({
      id: 'rtx-5080',
      category: 'pc',
      subCategory: 'hardware',
      source: "Tom's Hardware",
      title: 'تسريب اختبارات أداء بطاقة RTX 5080 الجديدة من NVIDIA',
      originalTitle: 'NVIDIA RTX 5080 Benchmark Specs Leaked Online',
    }),
    makeArt({
      id: 'rtx-5090',
      category: 'pc',
      subCategory: 'hardware',
      source: 'VideoCardz',
      title: 'تسريب اختبارات أداء بطاقة RTX 5090 الجديدة من NVIDIA',
      originalTitle: 'NVIDIA RTX 5090 Benchmark Specs Leaked Online',
    }),
    makeArt({
      id: 'gta-5',
      category: 'gaming',
      source: 'IGN',
      title: 'تحديث جديد للعبة GTA 5 يضيف مهام سرية',
      originalTitle: 'GTA 5 New Update Adds Secret Missions',
    }),
    makeArt({
      id: 'gta-6',
      category: 'gaming',
      source: 'GameSpot',
      title: 'تحديث جديد حول لعبة GTA 6 يكشف تفاصيل الخريطة',
      originalTitle: 'GTA 6 New Update Reveals Map Details',
    }),
  ];

  const { articles: out } = clusterAndScoreArticles(articles, NOW);
  assert.equal(out.length, 4, 'Version/model clashes must never merge');
});

test('keeps rating platforms in reviews completely separate', () => {
  const reviews = [
    makeArt({
      id: 'mc-1',
      category: 'reviews',
      subCategory: 'game-review',
      ratingPlatform: 'metacritic',
      source: 'Metacritic',
      title: 'تقييم Metacritic: Hollow Knight: Silksong يحصد 95/100',
      score: 95,
    }),
    makeArt({
      id: 'oc-1',
      category: 'reviews',
      subCategory: 'game-review',
      ratingPlatform: 'opencritic',
      source: 'OpenCritic',
      title: 'تقييم OpenCritic: لعبة Hollow Knight: Silksong تسجل 94/100',
      score: 94,
    }),
  ];

  const { articles: out, stats } = clusterAndScoreArticles(reviews, NOW);
  assert.equal(out.length, 2, 'Reviews across platforms must remain separate');
  assert.equal(stats.clusteredCount, 0);
});

test('hotScore ranks a 3-source 4-hour-old major story above a 1-source 30-minute minor story', () => {
  const majorHot = computeHotScore(
    {
      sourceCount: 3,
      image: 'https://cdn.example.com/major.jpg',
      latestPublishedAt: hoursAgo(4),
    },
    [NOW - 4 * 3600000, NOW - 4.5 * 3600000, NOW - 5 * 3600000],
    NOW
  );

  const minorFresh = computeHotScore(
    {
      sourceCount: 1,
      image: 'https://cdn.example.com/minor.jpg',
      latestPublishedAt: hoursAgo(0.5),
    },
    [NOW - 0.5 * 3600000],
    NOW
  );

  const staleOld = computeHotScore(
    {
      sourceCount: 3,
      image: 'https://cdn.example.com/old.jpg',
      latestPublishedAt: hoursAgo(72),
    },
    [NOW - 72 * 3600000, NOW - 73 * 3600000, NOW - 74 * 3600000],
    NOW
  );

  assert.ok(majorHot > minorFresh, `Expected majorHot (${majorHot}) > minorFresh (${minorFresh})`);
  assert.ok(minorFresh > staleOld, `Expected minorFresh (${minorFresh}) > staleOld (${staleOld})`);
});

test('respects 72-hour window boundary and prevents merging stale stories', () => {
  const a = extractClusterProfile(
    makeArt({
      source: 'IGN',
      publishedAt: hoursAgo(1),
      title: 'تأجيل Hollow Knight: Silksong رسمياً',
      originalTitle: 'Hollow Knight Silksong Officially Delayed',
    })
  );
  const b = extractClusterProfile(
    makeArt({
      source: 'GameSpot',
      publishedAt: hoursAgo(90),
      title: 'تأجيل Hollow Knight: Silksong رسمياً',
      originalTitle: 'Hollow Knight Silksong Officially Delayed',
    })
  );

  const sim = computePairSimilarity(a, b, { arIdf: new Map(), enIdf: new Map() });
  assert.ok(sim < 0, 'Articles more than 72 hours apart must not merge');
});
