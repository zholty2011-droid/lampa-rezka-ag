// Vercel CORS & Self-Healing Streaming HLS/MP4 Proxy for Lampa Rezka.ag plugin
// Pinned to arn1 (Stockholm) to bypass HDRezka geo-blocks and browser CORS.
// Automatically heals IP-bound stream.voidboost.one 403/404s across container rotations.

export const config = {
  runtime: 'edge',
  regions: ['arn1']
};

const QUALITY_ORDER = ['1080p Ultra', '1080p', '720p', '480p', '360p'];
const TRASH_LIST = ['$$!!@$$@^!@#$$@', '@@@@@!##!^^^', '####^!!##!@@', '^^^!@##!!##', '$$#!!@#!@##'];
const CACHE_TTL_MS = 15 * 60 * 1000;
const containerStreamCache = new Map();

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

function resolveHlsUrl(ref, baseUrl) {
  const r = String(ref || '').trim();
  if (/^https?:\/\//i.test(r)) return r;
  if (r.indexOf('//') === 0) return new URL(baseUrl).protocol + r;
  if (r.charAt(0) === '/') return new URL(baseUrl).origin + r;
  const clean = String(baseUrl).split('#')[0].split('?')[0];
  return clean.slice(0, clean.lastIndexOf('/') + 1) + r.replace(/^\.\//, '');
}

function stripTags(str) {
  return String(str || '').replace(/<[^>]*>/g, '');
}

function clearTrash(data) {
  if (!data || typeof data !== 'string') return '';
  if (data.indexOf('#h') !== 0) return data;
  let cleaned = data.slice(2).replace(/\/\/\/_\/\//g, '');
  for (let i = 0; i < TRASH_LIST.length; i++) {
    const b64 = btoa(TRASH_LIST[i]);
    cleaned = cleaned.split(b64).join('');
  }
  try {
    return atob(cleaned);
  } catch (e) {
    return '';
  }
}

function parseStreams(rawUrl) {
  const map = {};
  const qualities = [];
  const decoded = clearTrash(rawUrl);
  if (!decoded) return { map, qualities };
  const parts = decoded.split(',');
  for (let i = 0; i < parts.length; i++) {
    const chunk = parts[i].trim();
    const m = chunk.match(/^\[([^\]]+)\](.+)$/);
    if (!m) continue;
    const label = stripTags(m[1]).trim();
    const variants = m[2].trim().split(/\s+or\s+/i);
    let hls = '';
    let mp4 = '';
    let fallback = '';
    for (let j = 0; j < variants.length; j++) {
      const u = variants[j].trim();
      if (!u) continue;
      if (!fallback) fallback = u;
      if (u.indexOf('.m3u8') !== -1 || u.indexOf(':hls:') !== -1) {
        if (!hls) hls = u;
      } else if (u.indexOf('.mp4') !== -1) {
        if (!mp4) mp4 = u;
      }
    }
    const primary = hls || mp4 || fallback;
    if (primary) {
      map[label] = { quality: label, hls, mp4, url: primary };
      if (qualities.indexOf(label) === -1) qualities.push(label);
    }
  }
  return { map, qualities };
}

function pickStream(parsed, preferredQuality) {
  if (!parsed || !parsed.map) return null;
  const pref = preferredQuality || '1080p';
  if (parsed.map[pref]) return parsed.map[pref];
  let idx = QUALITY_ORDER.indexOf(pref);
  if (idx < 0) idx = 1;
  for (let i = idx; i < QUALITY_ORDER.length; i++) {
    if (parsed.map[QUALITY_ORDER[i]]) return parsed.map[QUALITY_ORDER[i]];
  }
  for (let i = idx - 1; i >= 0; i--) {
    if (parsed.map[QUALITY_ORDER[i]]) return parsed.map[QUALITY_ORDER[i]];
  }
  return parsed.qualities.length ? parsed.map[parsed.qualities[0]] : null;
}

function getCacheKey(meta) {
  return [meta.mirror, meta.id, meta.tr, meta.act, meta.s, meta.e, meta.q].join('|');
}

function getCached(key) {
  const entry = containerStreamCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > CACHE_TTL_MS) {
    containerStreamCache.delete(key);
    return null;
  }
  return entry;
}

function setCached(key, val) {
  if (containerStreamCache.size > 200) {
    const firstKey = containerStreamCache.keys().next().value;
    if (firstKey) containerStreamCache.delete(firstKey);
  }
  containerStreamCache.set(key, Object.assign({ ts: Date.now() }, val));
}

function readMeta(searchParams) {
  const mirror = (searchParams.get('mirror') || 'https://rezka.ag').trim().replace(/\/+$/, '');
  const id = (searchParams.get('id') || '').trim();
  const tr = (searchParams.get('tr') || '').trim();
  const act = (searchParams.get('act') || 'get_movie').trim();
  const s = (searchParams.get('s') || '').trim();
  const e = (searchParams.get('e') || '').trim();
  const q = (searchParams.get('q') || '1080p').trim();
  const cam = (searchParams.get('cam') || '0').trim();
  const ads = (searchParams.get('ads') || '0').trim();
  const dir = (searchParams.get('dir') || '0').trim();
  const seg = (searchParams.get('seg') || '').trim();
  const ref = (searchParams.get('ref') || '').trim();
  return { mirror, id, tr, act, s, e, q, cam, ads, dir, seg, ref };
}

function buildMetaQuery(meta, segName) {
  const p = new URLSearchParams();
  p.set('mirror', meta.mirror);
  p.set('id', meta.id);
  p.set('tr', meta.tr);
  p.set('act', meta.act);
  if (meta.s) p.set('s', meta.s);
  if (meta.e) p.set('e', meta.e);
  p.set('q', meta.q);
  if (meta.cam && meta.cam !== '0') p.set('cam', meta.cam);
  if (meta.ads && meta.ads !== '0') p.set('ads', meta.ads);
  if (meta.dir && meta.dir !== '0') p.set('dir', meta.dir);
  if (meta.ref) p.set('ref', meta.ref);
  if (segName) p.set('seg', segName);
  return p.toString();
}

async function resolveContainerStream(meta, forceRefresh) {
  const key = getCacheKey(meta);
  if (!forceRefresh) {
    const hit = getCached(key);
    if (hit && (hit.m3u8Url || hit.mp4Url)) return hit;
  }

  let mirrorUrl;
  try {
    mirrorUrl = new URL(meta.mirror);
  } catch (e) {
    throw new Error('Invalid mirror URL');
  }
  if (isPrivateOrBlockedHost(mirrorUrl.hostname)) {
    throw new Error('Blocked mirror host');
  }

  const form = new URLSearchParams();
  form.set('id', meta.id);
  form.set('translator_id', meta.tr);
  form.set('action', meta.act);
  if (meta.act === 'get_stream') {
    form.set('season', meta.s);
    form.set('episode', meta.e);
  } else {
    form.set('is_camrip', meta.cam || '0');
    form.set('is_ads', meta.ads || '0');
    form.set('is_director', meta.dir || '0');
  }

  const ajaxUrl = mirrorUrl.origin + '/ajax/get_cdn_series/';
  const res = await fetch(ajaxUrl, {
    method: 'POST',
    headers: {
      'User-Agent': 'Lampa/1.0',
      'Accept': '*/*',
      'Accept-Language': 'ru-RU,ru;q=0.9',
      'Referer': mirrorUrl.origin + '/',
      'Origin': mirrorUrl.origin,
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      'X-Requested-With': 'XMLHttpRequest'
    },
    body: form.toString(),
    redirect: 'follow'
  });

  if (!res.ok) {
    throw new Error('AJAX HTTP ' + res.status);
  }
  const json = await res.json();
  if (!json || !json.success || !json.url) {
    throw new Error('Stream unavailable from rezka');
  }

  const parsed = parseStreams(json.url);
  const picked = pickStream(parsed, meta.q);
  if (!picked) {
    throw new Error('No playable quality found');
  }

  const entry = {
    m3u8Url: picked.hls || picked.url || '',
    mp4Url: picked.mp4 || '',
    segBaseUrl: ''
  };
  setCached(key, entry);
  return entry;
}

function wrapHlsUrl(absUrl, originBase, meta, rawLine) {
  const isPlaylist = absUrl.toLowerCase().indexOf('.m3u8') !== -1;
  const route = isPlaylist ? '/api/hls/playlist.m3u8?url=' : '/api/hls/segment.ts?url=';
  let out = originBase + route + encodeURIComponent(absUrl);
  if (meta && !isPlaylist) {
    if (meta.id) {
      const segName = (rawLine || '').trim().replace(/^\.\//, '');
      out += '&' + buildMetaQuery(meta, segName);
    } else if (meta.ref) {
      out += '&ref=' + encodeURIComponent(meta.ref);
    }
  }
  return out;
}

function rewriteM3u8(text, baseUrl, originBase, meta) {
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
          const abs = resolveHlsUrl(uri, baseUrl);
          return 'URI="' + wrapHlsUrl(abs, originBase, meta, uri) + '"';
        } catch (e) {
          return match;
        }
      });
      out.push(rewrittenTag);
      continue;
    }
    try {
      const absUrl = resolveHlsUrl(trimmed, baseUrl);
      out.push(wrapHlsUrl(absUrl, originBase, meta, trimmed));
    } catch (e) {
      out.push(line);
    }
  }
  return out.join('\n');
}

function safeReferer(value, fallbackOrigin) {
  if (!value) return fallbackOrigin + '/';
  try {
    const ref = new URL(value);
    const host = ref.hostname.toLowerCase();
    // Permit only FilmLord origins here; arbitrary Referer overrides are rejected.
    if (ref.protocol === 'https:' &&
        (host === 'filmlord.tv' || host.endsWith('.filmlord.tv'))) {
      return ref.origin + '/';
    }
  } catch (e) {}
  return fallbackOrigin + '/';
}

function buildUpstreamHeaders(parsedUrl, rangeHeader, refererOverride) {
  const referer = safeReferer(refererOverride, parsedUrl.origin);
  let origin = parsedUrl.origin;
  try { origin = new URL(referer).origin; } catch (e) {}
  const h = new Headers({
    'User-Agent': 'Lampa/1.0',
    'Accept': '*/*',
    'Accept-Language': 'ru-RU,ru;q=0.9',
    'Referer': referer,
    'Origin': origin
  });
  if (rangeHeader) h.set('Range', rangeHeader);
  return h;
}

async function handleAtomicPlay(req, reqUrl, originBase) {
  const meta = readMeta(reqUrl.searchParams);
  if (!meta.id || !meta.tr) {
    return new Response(JSON.stringify({ error: 'Missing id or tr' }), {
      status: 400,
      headers: makeCorsHeaders({ 'Content-Type': 'application/json; charset=utf-8' })
    });
  }

  try {
    let entry = await resolveContainerStream(meta, false);
    if (!entry.m3u8Url) {
      return new Response(JSON.stringify({ error: 'No HLS stream available' }), {
        status: 404,
        headers: makeCorsHeaders({ 'Content-Type': 'application/json; charset=utf-8' })
      });
    }

    let m3u8Parsed = new URL(entry.m3u8Url);
    let upstream = await fetch(m3u8Parsed.toString(), {
      method: req.method === 'HEAD' ? 'HEAD' : 'GET',
      headers: buildUpstreamHeaders(m3u8Parsed, null, meta.ref),
      redirect: 'follow'
    });

    if ((upstream.status === 403 || upstream.status === 404) && !reqUrl.searchParams.get('noretry')) {
      console.log('[play-heal]', meta.id, meta.tr, meta.q, 'status', upstream.status, '-> refreshing');
      entry = await resolveContainerStream(meta, true);
      m3u8Parsed = new URL(entry.m3u8Url);
      upstream = await fetch(m3u8Parsed.toString(), {
        method: req.method === 'HEAD' ? 'HEAD' : 'GET',
        headers: buildUpstreamHeaders(m3u8Parsed, null, meta.ref),
        redirect: 'follow'
      });
    }

    if (upstream.ok) {
      const resolvedBase = upstream.url || m3u8Parsed.toString();
      entry.segBaseUrl = resolvedBase;
      setCached(getCacheKey(meta), entry);
    }

    console.log('[play]', req.method, upstream.status, meta.id, meta.tr, meta.q);

    const respHeaders = makeCorsHeaders({
      'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8',
      'Cache-Control': 'no-store'
    });

    if (req.method === 'HEAD' || !upstream.ok) {
      return new Response(req.method === 'HEAD' ? null : upstream.body, {
        status: upstream.status,
        headers: respHeaders
      });
    }

    const playlistText = await upstream.text();
    const rewritten = rewriteM3u8(playlistText, upstream.url || m3u8Parsed.toString(), originBase, meta);
    return new Response(rewritten, { status: upstream.status, headers: respHeaders });
  } catch (err) {
    console.error('[play-err]', meta.id, err && err.message ? err.message : String(err));
    return new Response(JSON.stringify({ error: err && err.message ? err.message : String(err) }), {
      status: 502,
      headers: makeCorsHeaders({ 'Content-Type': 'application/json; charset=utf-8' })
    });
  }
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
  const proto = req.headers.get('x-forwarded-proto') || reqUrl.protocol.replace(':', '') || 'https';
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || reqUrl.host;
  const originBase = proto + '://' + host;

  // Atomic self-healing HLS playlist endpoint
  if (reqUrl.pathname.indexOf('/api/hls/play.m3u8') !== -1 || (reqUrl.searchParams.get('id') && !reqUrl.searchParams.get('url'))) {
    return handleAtomicPlay(req, reqUrl, originBase);
  }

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

  const meta = readMeta(reqUrl.searchParams);
  const hasSelfHeal = !!(meta.id && meta.tr && (meta.seg || reqUrl.pathname.indexOf('/api/hls/video.mp4') !== -1));
  const rangeHeader = (req.method === 'GET' || req.method === 'HEAD') ? req.headers.get('range') : null;

  // If THIS container already cached a fresh IP-bound base URL for this stream, use it directly!
  let effectiveParsed = parsed;
  if (hasSelfHeal && req.method !== 'POST') {
    const cached = getCached(getCacheKey(meta));
    if (cached) {
      try {
        if (meta.seg && cached.segBaseUrl) {
          effectiveParsed = new URL(resolveHlsUrl(meta.seg, cached.segBaseUrl));
        } else if (!meta.seg && cached.mp4Url && reqUrl.pathname.indexOf('/api/hls/video.mp4') !== -1) {
          effectiveParsed = new URL(cached.mp4Url);
        }
      } catch (e) {
        effectiveParsed = parsed;
      }
    }
  }

  const upstreamHeaders = buildUpstreamHeaders(effectiveParsed, rangeHeader, meta.ref);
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
    let upstream = await fetch(effectiveParsed.toString(), fetchInit);

    // Self-heal on 403/404 when a different container IP rotated in mid-playback!
    if ((upstream.status === 403 || upstream.status === 404) && hasSelfHeal && req.method !== 'POST') {
      try {
        console.log('[seg-heal]', meta.id, meta.tr, meta.q, meta.seg || 'mp4', 'got', upstream.status);
        const fresh = await resolveContainerStream(meta, true);
        let healedUrl = '';
        if (meta.seg && fresh.m3u8Url) {
          const m3u8Res = await fetch(fresh.m3u8Url, {
            method: 'GET',
            headers: buildUpstreamHeaders(new URL(fresh.m3u8Url), null, meta.ref),
            redirect: 'follow'
          });
          const resolvedBase = m3u8Res.url || fresh.m3u8Url;
          fresh.segBaseUrl = resolvedBase;
          setCached(getCacheKey(meta), fresh);
          healedUrl = resolveHlsUrl(meta.seg, resolvedBase);
        } else if (fresh.mp4Url) {
          healedUrl = fresh.mp4Url;
        }
        if (healedUrl) {
          const healedParsed = new URL(healedUrl);
          upstream = await fetch(healedParsed.toString(), {
            method: req.method,
            headers: buildUpstreamHeaders(healedParsed, rangeHeader, meta.ref),
            redirect: 'follow'
          });
          effectiveParsed = healedParsed;
          console.log('[seg-healed]', upstream.status, meta.id, meta.seg || 'mp4');
        }
      } catch (healErr) {
        console.error('[seg-heal-err]', healErr && healErr.message ? healErr.message : String(healErr));
      }
    }

    const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
    const isM3u8 =
      contentType.toLowerCase().indexOf('mpegurl') !== -1 ||
      effectiveParsed.pathname.toLowerCase().endsWith('.m3u8');

    if (upstream.status >= 400 || req.method === 'POST' || isM3u8) {
      console.log('[proxy]', req.method, upstream.status, effectiveParsed.hostname, effectiveParsed.pathname.slice(0, 60));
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
      const rewritten = rewriteM3u8(playlistText, upstream.url || effectiveParsed.toString(), originBase, (meta.id || meta.ref) ? meta : null);
      return new Response(rewritten, { status: upstream.status, headers: respHeaders });
    }

    if (contentLength) respHeaders.set('Content-Length', contentLength);
    return new Response(req.method === 'HEAD' ? null : upstream.body, {
      status: upstream.status,
      headers: respHeaders
    });
  } catch (err) {
    console.error('[proxy-err]', effectiveParsed.hostname, err && err.message ? err.message : String(err));
    return new Response(JSON.stringify({
      error: 'Upstream request failed',
      message: err && err.message ? err.message : String(err)
    }), {
      status: 502,
      headers: makeCorsHeaders({ 'Content-Type': 'application/json; charset=utf-8' })
    });
  }
}
