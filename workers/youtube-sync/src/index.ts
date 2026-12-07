export interface Env {
  YOUTUBE_CACHE: KVNamespace;
  YOUTUBE_CHANNEL_ID: string;
  YOUTUBE_API_KEY?: string;
}

export interface YouTubeVideoItem {
  videoId: string;
  title: string;
  description: string;
  publishedAt: string;
  thumbUrl: string;
  watchUrl: string;
}

export interface YouTubeSnapshot {
  channelId: string;
  channelTitle: string;
  subscriberCount: string | null;
  videoCount: string | null;
  syncedAt: string;
  source: 'api-v3' | 'atom-rss';
  stale: boolean;
  items: YouTubeVideoItem[];
}

const KV_KEY = 'youtube:latest';
const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

/**
 * 定时抓取 YouTube Data API v3（无 API Key 时降级 Atom RSS）并写入 KV；
 * 异常时保留旧快照并标 stale: true，绝不覆写为空白。
 */
async function syncYouTube(env: Env): Promise<YouTubeSnapshot> {
  const channelId = env.YOUTUBE_CHANNEL_ID || 'UCgoG_ne2liQ1KRdGjuwxhRg';
  const existing = await env.YOUTUBE_CACHE.get<YouTubeSnapshot>(KV_KEY, 'json');

  try {
    const fresh = env.YOUTUBE_API_KEY
      ? await fetchViaApiV3(channelId, env.YOUTUBE_API_KEY)
      : await fetchViaAtomRss(channelId);

    await env.YOUTUBE_CACHE.put(KV_KEY, JSON.stringify(fresh));
    return fresh;
  } catch (err) {
    if (existing) {
      const staleSnapshot: YouTubeSnapshot = {
        ...existing,
        stale: true,
      };
      await env.YOUTUBE_CACHE.put(KV_KEY, JSON.stringify(staleSnapshot));
      return staleSnapshot;
    }
    throw err;
  }
}

async function fetchViaApiV3(channelId: string, apiKey: string): Promise<YouTubeSnapshot> {
  const channelUrl = new URL('https://www.googleapis.com/youtube/v3/channels');
  channelUrl.searchParams.set('part', 'snippet,statistics,contentDetails');
  channelUrl.searchParams.set('id', channelId);
  channelUrl.searchParams.set('key', apiKey);

  const chRes = await fetch(channelUrl.toString());
  if (!chRes.ok) {
    throw new Error(`YouTube channels API failed: ${chRes.status}`);
  }
  const chJson = (await chRes.json()) as {
    items?: Array<{
      snippet?: { title?: string };
      statistics?: { subscriberCount?: string; videoCount?: string };
      contentDetails?: { relatedPlaylists?: { uploads?: string } };
    }>;
  };
  const ch = chJson.items?.[0];
  const uploadsPlaylistId = ch?.contentDetails?.relatedPlaylists?.uploads;
  if (!uploadsPlaylistId) {
    throw new Error('Missing uploads playlist id');
  }

  const playlistUrl = new URL('https://www.googleapis.com/youtube/v3/playlistItems');
  playlistUrl.searchParams.set('part', 'snippet,contentDetails');
  playlistUrl.searchParams.set('playlistId', uploadsPlaylistId);
  playlistUrl.searchParams.set('maxResults', '12');
  playlistUrl.searchParams.set('key', apiKey);

  const plRes = await fetch(playlistUrl.toString());
  if (!plRes.ok) {
    throw new Error(`YouTube playlistItems API failed: ${plRes.status}`);
  }
  const plJson = (await plRes.json()) as {
    items?: Array<{
      snippet?: {
        title?: string;
        description?: string;
        publishedAt?: string;
        resourceId?: { videoId?: string };
      };
      contentDetails?: { videoId?: string };
    }>;
  };

  const items: YouTubeVideoItem[] = (plJson.items ?? [])
    .map((entry) => {
      const videoId = entry.contentDetails?.videoId || entry.snippet?.resourceId?.videoId || '';
      if (!VIDEO_ID_RE.test(videoId)) return null;
      return {
        videoId,
        title: entry.snippet?.title ?? '未命名视频',
        description: (entry.snippet?.description ?? '').slice(0, 180),
        publishedAt: entry.snippet?.publishedAt ?? '',
        thumbUrl: `/api/yt-thumb/${videoId}`,
        watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
      };
    })
    .filter((v): v is YouTubeVideoItem => v !== null);

  return {
    channelId,
    channelTitle: ch?.snippet?.title ?? '零号造物局 ZERO MAKER',
    subscriberCount: ch?.statistics?.subscriberCount ?? null,
    videoCount: ch?.statistics?.videoCount ?? null,
    syncedAt: new Date().toISOString(),
    source: 'api-v3',
    stale: false,
    items,
  };
}

async function fetchViaAtomRss(channelId: string): Promise<YouTubeSnapshot> {
  const feedUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`;
  const res = await fetch(feedUrl);
  if (!res.ok) {
    throw new Error(`YouTube RSS failed: ${res.status}`);
  }
  const xml = await res.text();
  const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].slice(0, 12);

  const items: YouTubeVideoItem[] = entries
    .map((match) => {
      const block = match[1];
      const videoId = extractTag(block, 'yt:videoId');
      if (!VIDEO_ID_RE.test(videoId)) return null;
      return {
        videoId,
        title: decodeXml(extractTag(block, 'title')) || '未命名视频',
        description: decodeXml(extractTag(block, 'media:description')).slice(0, 180),
        publishedAt: extractTag(block, 'published'),
        thumbUrl: `/api/yt-thumb/${videoId}`,
        watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
      };
    })
    .filter((v): v is YouTubeVideoItem => v !== null);

  return {
    channelId,
    channelTitle: decodeXml(extractTag(xml, 'title')) || '零号造物局 ZERO MAKER',
    subscriberCount: null,
    videoCount: null,
    syncedAt: new Date().toISOString(),
    source: 'atom-rss',
    stale: false,
    items,
  };
}

function extractTag(source: string, tag: string): string {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = source.match(new RegExp(`<${escaped}[^>]*>([\\s\\S]*?)<\\/${escaped}>`));
  return m ? m[1].trim() : '';
}

function decodeXml(value: string): string {
  return value
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'");
}

async function handleThumbProxy(request: Request, videoId: string, ctx: ExecutionContext): Promise<Response> {
  if (!VIDEO_ID_RE.test(videoId)) {
    return new Response('Invalid videoId', { status: 400 });
  }

  const cache = caches.default;
  const cacheKey = new Request(request.url, { method: 'GET' });
  const cached = await cache.match(cacheKey);
  if (cached) {
    return cached;
  }

  const candidates = [
    `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`,
    `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  ];

  for (const upstreamUrl of candidates) {
    const res = await fetch(upstreamUrl);
    if (res.ok) {
      const headers = new Headers(res.headers);
      headers.set('Cache-Control', 'public, max-age=604800, s-maxage=604800');
      headers.set('Access-Control-Allow-Origin', '*');
      const proxied = new Response(res.body, { status: 200, headers });
      ctx.waitUntil(cache.put(cacheKey, proxied.clone()));
      return proxied;
    }
  }

  return new Response('Thumbnail not found', { status: 404 });
}

export default {
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(syncYouTube(env));
  },

  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/youtube') {
      let snapshot = await env.YOUTUBE_CACHE.get<YouTubeSnapshot>(KV_KEY, 'json');
      if (!snapshot) {
        try {
          snapshot = await syncYouTube(env);
        } catch {
          return Response.json(
            {
              channelId: env.YOUTUBE_CHANNEL_ID || 'UCgoG_ne2liQ1KRdGjuwxhRg',
              channelTitle: '零号造物局 ZERO MAKER',
              subscriberCount: null,
              videoCount: null,
              syncedAt: null,
              source: 'atom-rss',
              stale: true,
              items: [],
            },
            { status: 503, headers: { 'Access-Control-Allow-Origin': '*' } }
          );
        }
      }

      return Response.json(snapshot, {
        headers: {
          'Cache-Control': 'public, max-age=300',
          'Access-Control-Allow-Origin': '*',
        },
      });
    }

    const thumbMatch = url.pathname.match(/^\/api\/yt-thumb\/([a-zA-Z0-9_-]{11})$/);
    if (thumbMatch) {
      return handleThumbProxy(request, thumbMatch[1], ctx);
    }

    return new Response('Not Found', { status: 404 });
  },
};
