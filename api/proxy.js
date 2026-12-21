// Vercel Serverless CORS Proxy for Lampa Rezka.ag plugin
// Forwards GET/POST requests to rezka.ag (and mirrors) with clean headers
// to bypass browser CORS restrictions (e.g. Hisense VIDAA) and avoid Anubis PoW.

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Requested-With, Accept, Accept-Language');
  res.setHeader('Access-Control-Max-Age', '86400');
}

function isPrivateOrBlockedHost(hostname) {
  if (!hostname) return true;
  var h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h === '::1' || h === '0.0.0.0') return true;
  if (h.endsWith('.local') || h.endsWith('.internal') || h.endsWith('.localhost')) return true;

  // IPv6 private / link-local
  if (h.indexOf(':') !== -1) {
    if (h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80') || h.startsWith('::ffff:')) {
      return true;
    }
  }

  // IPv4 private / loopback / link-local
  var ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    var a = parseInt(ipv4[1], 10);
    var b = parseInt(ipv4[2], 10);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }

  return false;
}

async function readPostBody(req) {
  if (typeof req.body === 'string') {
    return req.body;
  }
  if (Buffer.isBuffer(req.body)) {
    return req.body.toString('utf8');
  }
  if (req.body && typeof req.body === 'object') {
    var params = new URLSearchParams();
    for (var key of Object.keys(req.body)) {
      var val = req.body[key];
      if (Array.isArray(val)) {
        for (var v of val) params.append(key, String(v));
      } else if (val !== undefined && val !== null) {
        params.append(key, String(val));
      }
    }
    return params.toString();
  }

  return await new Promise(function (resolve, reject) {
    var chunks = [];
    req.on('data', function (chunk) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    req.on('end', function () {
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', reject);
  });
}

function extractTargetUrl(req) {
  if (req.query && typeof req.query.url === 'string') {
    return req.query.url;
  }
  try {
    var full = new URL(req.url || '/', 'https://localhost');
    return full.searchParams.get('url') || '';
  } catch (e) {
    return '';
  }
}

module.exports = async function handler(req, res) {
  setCorsHeaders(res);

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'GET' && req.method !== 'POST') {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }

  var target = extractTargetUrl(req).trim();
  if (!target) {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'Missing url query parameter' }));
    return;
  }

  var parsed;
  try {
    parsed = new URL(target);
  } catch (e) {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'Invalid target URL' }));
    return;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'Only http and https URLs are allowed' }));
    return;
  }

  if (isPrivateOrBlockedHost(parsed.hostname)) {
    res.statusCode = 403;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'Target host is not allowed' }));
    return;
  }

  var upstreamHeaders = {
    'User-Agent': 'Lampa/1.0',
    'Accept': '*/*',
    'Accept-Language': 'ru-RU,ru;q=0.9',
    'Referer': parsed.origin + '/',
    'Origin': parsed.origin
  };

  var fetchOptions = {
    method: req.method,
    headers: upstreamHeaders,
    redirect: 'follow'
  };

  if (req.method === 'POST') {
    try {
      var body = await readPostBody(req);
      fetchOptions.body = body;
      upstreamHeaders['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8';
      upstreamHeaders['X-Requested-With'] = 'XMLHttpRequest';
    } catch (e) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Failed to read request body' }));
      return;
    }
  }

  try {
    var upstream = await fetch(parsed.toString(), fetchOptions);
    var contentType = upstream.headers.get('content-type') || 'text/html; charset=utf-8';
    var arrayBuf = await upstream.arrayBuffer();
    var buf = Buffer.from(arrayBuf);

    setCorsHeaders(res);
    res.statusCode = upstream.status;
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'no-store');
    res.end(buf);
  } catch (err) {
    setCorsHeaders(res);
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({
      error: 'Upstream request failed',
      message: err && err.message ? err.message : String(err)
    }));
  }
};
