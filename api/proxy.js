// Vercel Edge Runtime CORS & Streaming HLS Proxy for Lampa Rezka.ag plugin
// Pinned to arn1 (Stockholm) to bypass HDRezka geo-blocks and browser CORS.
// Streams video segments directly without the 4.5 MB Node Serverless payload limit.

export const config = {
  runtime: 'edge',
  regions: ['arn1']
};

function makeCorsHeaders(extra) {
  const h = new Headers(extra || {});
  h.set('Access-Control-Allow-Origin', '*');
  h.set('Access-Control-Allow-Methods', 'GET, HEAD, POST, OPTIONS');
  h.set('Access-Control-Allow-Headers', 'Content-Type, X-Requested-With, Accept, Accept-Language, Range');
  h.set('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges, Content-Type');
  h.set('Access-Control-Max-Age', '86400');
  return h;
}

function isPrivateOrBlockedHost(hostname) {
  if (!hostname) return true;
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h === '::1' || h === '0.0.0.0') return true;
  if (h.endsWith('.local') || h.endsWith('.internal') || h.endsWith('.localhost')) return true;

  if (h.indexOf(':') !== -1) {
    if (h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80') || h.startsWith('::ffff:')) {
      return true;
    }
  }

  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = parseInt(ipv4[1], 10);
    const b = parseInt(ipv4[2], 10);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }

  return false;
}

function wrapHlsUrl(absUrl, originBase) {
  const isPlaylist = absUrl.toLowerCase().indexOf('.m3u8') !== -1;
  const route = isPlaylist ? '/api/hls/playlist.m3u8?url=' : '/api/hls/segment.ts?url=';
  return originBase + route + encodeURIComponent(absUrl);
}

function rewriteM3u8(text, baseUrl, originBase) {
  const lines = text.split(/\r?\n/);
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) {
      out.push(line);
      continue;
    }
    if (trimmed.charAt(0) === '#') {
      const rewrittenTag = line.replace(/URI="([^"]+)"/g, function (match, uri) {
        try {
          const abs = new URL(uri, baseUrl).toString();
          return 'URI="' + wrapHlsUrl(abs, originBase) + '"';
        } catch (e) {
          return match;
        }
      });
      out.push(rewrittenTag);
      continue;
    }
    try {
      const absUrl = new URL(trimmed, baseUrl).toString();
      out.push(wrapHlsUrl(absUrl, originBase));
    } catch (e) {
      out.push(line);
    }
  }
  return out.join('\n');
}

export default async function handler(req) {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: makeCorsHeaders() });
  }

  if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: makeCorsHeaders({ 'Content-Type': 'application/json; charset=utf-8' })
    });
  }

  const reqUrl = new URL(req.url);
  const target = (reqUrl.searchParams.get('url') || '').trim();
  if (!target) {
    return new Response(JSON.stringify({ error: 'Missing url query parameter' }), {
      status: 400,
      headers: makeCorsHeaders({ 'Content-Type': 'application/json; charset=utf-8' })
    });
  }

  let parsed;
  try {
    parsed = new URL(target);
  } catch (e) {
    return new Response(JSON.stringify({ error: 'Invalid target URL' }), {
      status: 400,
      headers: makeCorsHeaders({ 'Content-Type': 'application/json; charset=utf-8' })
    });
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return new Response(JSON.stringify({ error: 'Only http and https URLs are allowed' }), {
      status: 400,
      headers: makeCorsHeaders({ 'Content-Type': 'application/json; charset=utf-8' })
    });
  }

  if (isPrivateOrBlockedHost(parsed.hostname)) {
    return new Response(JSON.stringify({ error: 'Target host is not allowed' }), {
      status: 403,
      headers: makeCorsHeaders({ 'Content-Type': 'application/json; charset=utf-8' })
    });
  }

  const upstreamHeaders = new Headers({
    'User-Agent': 'Lampa/1.0',
    'Accept': '*/*',
    'Accept-Language': 'ru-RU,ru;q=0.9',
    'Referer': parsed.origin + '/',
    'Origin': parsed.origin
  });

  const rangeHeader = req.headers.get('range');
  if ((req.method === 'GET' || req.method === 'HEAD') && rangeHeader) {
    upstreamHeaders.set('Range', rangeHeader);
  }

  const fetchInit = {
    method: req.method,
    headers: upstreamHeaders,
    redirect: 'follow'
  };

  if (req.method === 'POST') {
    const bodyText = await req.text();
    fetchInit.body = bodyText;
    upstreamHeaders.set('Content-Type', 'application/x-www-form-urlencoded; charset=UTF-8');
    upstreamHeaders.set('X-Requested-With', 'XMLHttpRequest');
  }

  try {
    const upstream = await fetch(parsed.toString(), fetchInit);
    const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
    const isM3u8 =
      contentType.toLowerCase().indexOf('mpegurl') !== -1 ||
      parsed.pathname.toLowerCase().endsWith('.m3u8');

    if (upstream.status >= 400 || req.method === 'POST' || isM3u8) {
      console.log('[proxy]', req.method, upstream.status, parsed.hostname, parsed.pathname.slice(0, 60));
    }

    const respHeaders = makeCorsHeaders({
      'Content-Type': isM3u8 ? 'application/vnd.apple.mpegurl; charset=utf-8' : contentType,
      'Cache-Control': 'no-store'
    });

    const acceptRanges = upstream.headers.get('accept-ranges');
    const contentRange = upstream.headers.get('content-range');
    const contentLength = upstream.headers.get('content-length');
    if (acceptRanges) respHeaders.set('Accept-Ranges', acceptRanges);
    if (contentRange) respHeaders.set('Content-Range', contentRange);

    if (isM3u8 && upstream.ok && req.method !== 'HEAD') {
      const playlistText = await upstream.text();
      const proto = req.headers.get('x-forwarded-proto') || reqUrl.protocol.replace(':', '') || 'https';
      const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || reqUrl.host;
      const originBase = proto + '://' + host;
      const rewritten = rewriteM3u8(playlistText, upstream.url || parsed.toString(), originBase);
      return new Response(rewritten, { status: upstream.status, headers: respHeaders });
    }

    if (contentLength) respHeaders.set('Content-Length', contentLength);
    return new Response(upstream.body, {
      status: upstream.status,
      headers: respHeaders
    });
  } catch (err) {
    console.error('[proxy-err]', parsed.hostname, err && err.message ? err.message : String(err));
    return new Response(JSON.stringify({
      error: 'Upstream request failed',
      message: err && err.message ? err.message : String(err)
    }), {
      status: 502,
      headers: makeCorsHeaders({ 'Content-Type': 'application/json; charset=utf-8' })
    });
  }
}
