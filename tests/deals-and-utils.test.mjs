import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clusterAndScoreArticles,
  extractTrendingTopics,
} from '../api/_lib/clustering.js';
import {
  deduplicateAndNormalizeDeals,
  normalizeGameDealKey,
  usdToSar,
} from '../api/_lib/deals.js';
import {
  buildRadarWaveSvg,
  buildScoreRingHtml,
  formatBidiHtml,
} from '../assets/js/utils.js';

const NOW = new Date('2026-12-24T12:00:00Z').getTime();
const hoursAgo = (h) => new Date(NOW - h * 3600000).toISOString();

test('extractTrendingTopics computes 48h pulseBins and ranks multi-source topics across verticals', () => {
  const raw = [
    {
      id: 'a1',
      category: 'gaming',
      source: 'IGN',
      publishedAt: hoursAgo(2),
      title: 'تأجيل Grand Theft Auto VI رسمياً إلى 2027',
      originalTitle: 'Grand Theft Auto VI Officially Delayed to 2027',
    },
    {
      id: 'a2',
      category: 'gaming',
      source: 'TrueGaming',
      publishedAt: hoursAgo(3),
      title: 'روكستار تؤجل GTA VI إلى 2027',
      originalTitle: '',
    },
    {
      id: 'a3',
      category: 'ai3d',
      source: '3DPrint.com',
      publishedAt: hoursAgo(5),
      title: 'Bambu Lab تكشف عن تحديث جديد لطابعات الطباعة ثلاثية الأبعاد',
      originalTitle: 'Bambu Lab Announces New 3D Printer Update',
    },
  ];

  const { articles, trendingTopics } = clusterAndScoreArticles(raw, NOW);
  assert.ok(Array.isArray(trendingTopics) && trendingTopics.length >= 2);
  const gta = trendingTopics.find((t) => t.key === 'gta_vi');
  assert.ok(gta, 'GTA VI should appear in trendingTopics');
  assert.equal(gta.pulseBins.length, 48);
  assert.ok(gta.pulseBins.reduce((s, n) => s + n, 0) >= 2, 'pulseBins should record recent hourly hits');
  const bambu = trendingTopics.find((t) => t.key === 'bambu_lab');
  assert.ok(bambu, 'Bambu Lab should appear in trendingTopics across ai3d vertical');
  assert.ok(gta.score > bambu.score, 'Multi-source GTA VI should rank above single-source topic');
  assert.ok(articles.some((a) => Array.isArray(a.topics) && a.topics.length > 0));
});

test('SAR game deals normalizer strips editions, converts USD->SAR, and keeps lowest price', () => {
  assert.equal(usdToSar(10), 38);
  assert.equal(normalizeGameDealKey('Cyberpunk 2077: Ultimate Edition'), 'cyberpunk 2077');
  assert.equal(normalizeGameDealKey('Cyberpunk 2077'), 'cyberpunk 2077');

  const deals = deduplicateAndNormalizeDeals([
    {
      dealID: 'd1',
      title: 'Cyberpunk 2077: Ultimate Edition',
      storeID: '1',
      salePrice: '29.99',
      normalPrice: '59.99',
      savings: '50.0',
      dealRating: '8.4',
      steamRatingPercent: '86',
      metacriticScore: '86',
    },
    {
      dealID: 'd2',
      title: 'Cyberpunk 2077',
      storeID: '7',
      salePrice: '19.99',
      normalPrice: '59.99',
      savings: '66.7',
      dealRating: '9.2',
      steamRatingPercent: '86',
      metacriticScore: '86',
    },
    {
      dealID: 'd3',
      title: 'Hollow Knight',
      storeID: '25',
      salePrice: '0.00',
      normalPrice: '14.99',
      savings: '100',
      dealRating: '10.0',
      steamRatingPercent: '97',
      metacriticScore: '90',
    },
  ]);

  assert.equal(deals.length, 2, 'Duplicate Cyberpunk editions should collapse into 1 cheapest deal');
  assert.equal(deals[0].isFree, true, 'Free games should sort first');
  assert.equal(deals[0].salePriceSar, 0);
  const cp = deals.find((d) => d.gameKey === 'cyberpunk 2077');
  assert.equal(cp.storeName, 'GOG');
  assert.equal(cp.salePriceSar, 75);
  assert.equal(cp.storesCount, 2);
});

test('Bidi formatter, 48h ECG wave SVG, and conic score ring generate valid safe markup', () => {
  const bidi = formatBidiHtml('تأجيل Grand Theft Auto VI على PS5 Pro!');
  assert.ok(bidi.includes('<bdi dir="ltr" class="bidi-en">Grand Theft Auto VI</bdi>'));
  assert.ok(bidi.includes('<bdi dir="ltr" class="bidi-en">PS5 Pro</bdi>'));

  const wave = buildRadarWaveSvg(new Array(48).fill(0).map((_, i) => (i === 46 ? 3 : 0)));
  assert.ok(wave.includes('<svg') && wave.includes('viewBox="0 0 480 44"'));

  const ring = buildScoreRingHtml('92/100', 92, { large: true });
  assert.ok(ring.includes('score-ring-lg') && ring.includes('--pct:92%') && ring.includes('#CCFF00'));
});
