import { fetchLiveGameDeals } from './_lib/deals.js';

export async function GET(request) {
  const url = new URL(request.url);
  const forceFresh = url.searchParams.get('fresh') === '1';

  try {
    const payload = await fetchLiveGameDeals();
    return Response.json(payload, {
      status: 200,
      headers: {
        'Cache-Control': forceFresh
          ? 'no-store'
          : 'public, s-maxage=3600, stale-while-revalidate=600',
        'Content-Type': 'application/json; charset=utf-8',
      },
    });
  } catch (error) {
    console.error('[api/deals] Failed to fetch deals:', error?.message || error);
    return Response.json(
      {
        updatedAt: new Date().toISOString(),
        currency: 'SAR',
        usdToSarRate: 3.75,
        count: 0,
        deals: [],
        error: 'Failed to fetch live game deals',
      },
      {
        status: 500,
        headers: { 'Cache-Control': 'no-store' },
      }
    );
  }
}
