/**
 * Link previews for /request/:id.
 *
 * WhatsApp, WhatsApp Status, and Instagram do not run the Plz app. They read
 * Open Graph tags from the first HTML response. This file answers those
 * crawlers with the current public request and lets everyone else through to
 * the static app, so opening the link still lands on the request.
 *
 * Plz refreshes this HTML on each crawl (about one minute of cache). WhatsApp
 * and Instagram keep their own copy for much longer. A changed title, description,
 * or photo shows up here immediately for the next fetch, and on those apps only
 * after they request the link again. Plz cannot force that refresh.
 */

const CRAWLER = /facebookexternalhit|Facebot|WhatsApp|Instagram|Twitterbot|LinkedInBot|Slackbot|TelegramBot|Discordbot|Pinterest/i;
const REQUEST_PATH = /^\/request\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/?$/i;

export const config = {
  matcher: '/request/:path*',
};

export default async function middleware(request) {
  const url = new URL(request.url);
  const match = url.pathname.match(REQUEST_PATH);
  const userAgent = request.headers.get('user-agent') || '';
  if (!match || !CRAWLER.test(userAgent)) return;

  const api = (process.env.EXPO_PUBLIC_API_BASE_URL || process.env.API_BASE_URL || '')
    .trim()
    .replace(/\/$/, '');
  if (!api) return;

  try {
    const preview = await fetch(`${api}/api/begs/${match[1]}/preview`, {
      headers: { Accept: 'text/html' },
    });
    const html = await preview.text();
    return new Response(html, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'public, max-age=60, must-revalidate',
      },
    });
  } catch {
    return;
  }
}
