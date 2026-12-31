// Online counterpart of the relay in serve.py: used only when Chess.com refuses the
// visitor's browser, and only forwards player game lists.
export async function GET(request) {
  const path = decodeURIComponent(request.url).match(/\/?(pub\/player\/[\w-]+\/games\/(?:archives|\d{4}\/\d{2}))(?:$|[?&])/)?.[1];
  if (!path) return Response.json({ error: 'Not found' }, { status: 404 });
  try {
    const upstream = await fetch(`https://api.chess.com/${path}`, {
      headers: { 'User-Agent': 'chess-blunder-trainer/0.1' },
      signal: AbortSignal.timeout(30_000),
    });
    if (!upstream.ok) return Response.json({}, { status: upstream.status });
    return new Response(upstream.body, {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, s-maxage=600' },
    });
  } catch (error) {
    console.error('chess.com request failed', error);
    return Response.json({}, { status: 502 });
  }
}
