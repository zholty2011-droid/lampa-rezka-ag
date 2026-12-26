(function () {
  'use strict';

  if (typeof window !== 'undefined' && window.plugin_filmlord_ready) return;
  if (typeof window !== 'undefined') window.plugin_filmlord_ready = true;

  var PLUGIN_ID = 'filmlord';
  var PLUGIN_NAME = 'FilmLord';
  var PLUGIN_VERSION = '1.2.1';

  var BASE = 'https://filmlord.tv';
  var STORAGE_QUALITY = 'filmlord_quality';
  var STORAGE_MODE = 'filmlord_player_mode';

  var QUALITY_ORDER = ['2160p', '1080p', '720p', '480p', '360p'];

  var CATEGORIES = [
    { id: 'latest', title: 'Главная', path: '/' },
    { id: 'movie', title: 'Фильмы', path: '/movie/' },
    { id: 'tv', title: 'Сериалы', path: '/tv-series/' },
    { id: 'cartoon', title: 'Мультфильмы', path: '/cartoon/' },
    { id: 'anime', title: 'Аниме', path: '/anime/' }
  ];

  var ICON =
    '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">' +
    '<circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.8"/>' +
    '<path d="M10 8.5L16 12L10 15.5V8.5Z" fill="currentColor"/>' +
    '</svg>';

  function clean(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function decodeHtml(value) {
    return String(value || '')
      .replace(/&amp;/gi, '&').replace(/&quot;/gi, '"')
      .replace(/&#39;|&#039;|&apos;/gi, "'")
      .replace(/&nbsp;/gi, ' ').replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>').replace(/&laquo;/gi, '«')
      .replace(/&raquo;/gi, '»').replace(/&mdash;/gi, '—')
      .replace(/&ndash;/gi, '–').replace(/&#(\d+);/g, function (_, n) {
        return String.fromCharCode(parseInt(n, 10) || 32);
      });
  }

  function stripTags(value) {
    return decodeHtml(String(value || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
  }

  function absoluteUrl(value, baseUrl) {
    if (!value) return '';
    var url = String(value).trim();
    if (/^(?:data:|blob:|javascript:|#)/i.test(url)) return '';
    if (/^https?:\/\//i.test(url)) return url;
    if (url.indexOf('//') === 0) return 'https:' + url;
    var origin = BASE;
    var match = String(baseUrl || '').match(/^(https?:\/\/[^\/]+)/i);
    if (match) origin = match[1];
    return origin + (url.charAt(0) === '/' ? '' : '/') + url;
  }

  function getQuality() {
    var q = String(Lampa.Storage.get(STORAGE_QUALITY, '1080p') || '1080p');
    return q;
  }

  function setQuality(q) {
    Lampa.Storage.set(STORAGE_QUALITY, q);
  }

  function getPlayerMode() {
    var mode = String(Lampa.Storage.get(STORAGE_MODE, 'auto') || 'auto');
    return mode === 'native' || mode === 'hlsjs' || mode === 'mp4' ? mode : 'auto';
  }

  function isAndroid() {
    return Lampa.Platform && typeof Lampa.Platform.is === 'function' && Lampa.Platform.is('android');
  }

  function sendRequest(network, url, success, failure, body, params) {
    var method = isAndroid() && typeof network.native === 'function' ? 'native' : 'silent';
    network[method](url, success, failure, body, params || { dataType: 'text' });
  }

  function requestText(network, url, success, failure, body, headers) {
    // Standalone mode: contact FilmLord directly. No relay server is involved.
    sendRequest(network, url, function (data) {
      var text = typeof data === 'string' ? data : '';
      if (!text) {
        failure('Пустой ответ сайта');
        return;
      }
      success(text);
    }, function (error, exception) {
      var message = network.errorDecode ? network.errorDecode(error, exception) : 'Ошибка сети';
      failure(message, error);
    }, body || false, {
      dataType: 'text',
      headers: headers || undefined
    });
  }

  function buildCatalogUrl(category, page) {
    var path = category && category.path ? category.path : '/';
    if (path.charAt(0) !== '/') path = '/' + path;
    path = path.replace(/\/+$/, '');
    var p = parseInt(page, 10) || 1;
    return BASE + (p > 1 ? (path || '') + '/page/' + p + '/' : (path || '') + '/');
  }

  function buildSearchUrl(query, page) {
    var url = BASE + '/?do=search&subaction=search&story=' + encodeURIComponent(query || '');
    var p = parseInt(page, 10) || 1;
    if (p > 1) url += '&search_start=' + ((p - 1) * 20);
    return url;
  }

  function imageFrom(img, baseUrl) {
    if (!img) return '';
    var value = img.getAttribute('data-src') ||
      img.getAttribute('data-original') ||
      img.getAttribute('data-lazy-src') ||
      img.getAttribute('data-original-src') ||
      img.getAttribute('src');
    if (!value && img.getAttribute('srcset')) {
      value = img.getAttribute('srcset').split(',')[0].trim().split(/\s+/)[0];
    }
    return absoluteUrl(value, baseUrl);
  }

  function extractPagination(doc, baseUrl, currentPage) {
    var links = doc.querySelectorAll('a[href]');
    var next = '';
    var maxPage = currentPage || 1;
    var current = currentPage || 1;

    for (var i = 0; i < links.length; i++) {
      var anchor = links[i];
      var href = absoluteUrl(anchor.getAttribute('href'), baseUrl);
      if (!href || !/^https?:\/\/(?:www\.)?filmlord\.tv\//i.test(href)) continue;

      var text = clean(anchor.textContent).toLowerCase().replace(/ё/g, 'е');
      var match = href.match(/\/page\/(\d+)\/?(?:[?#].*)?$/);
      if (match) {
        var number = parseInt(match[1], 10);
        if (number > maxPage) maxPage = number;
        if (number === current + 1) next = href;
      }

      if (/загрузить еще|следующая|далее|next/i.test(text) && href !== baseUrl) {
        next = href;
      }
    }

    return {
      nextUrl: next,
      currentPage: current,
      totalPages: maxPage,
      hasNext: !!next || maxPage > current
    };
  }
  function parseCatalogHtml(html, baseUrl, currentPage) {
    var doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
    var links = doc.querySelectorAll('a[href]');
    var items = [];
    var seen = {};
    var posters = {};

    function isFilmUrl(href) {
      return /^https?:\/\/(?:www\.)?filmlord\.tv\/[^?#]+\.html(?:[?#].*)?$/i.test(href);
    }

    // FilmLord can place the poster and title in two different anchors to the same URL.
    for (var p = 0; p < links.length; p++) {
      var posterLink = links[p];
      var posterHref = absoluteUrl(posterLink.getAttribute('href'), baseUrl);
      if (!isFilmUrl(posterHref)) continue;

      var posterImage = posterLink.querySelector('img');
      if (posterImage) {
        var posterValue = imageFrom(posterImage, baseUrl);
        if (posterValue && !posters[posterHref]) posters[posterHref] = posterValue;
      }
    }

    for (var i = 0; i < links.length; i++) {
      var anchor = links[i];
      var href = absoluteUrl(anchor.getAttribute('href'), baseUrl);
      if (!isFilmUrl(href) || seen[href]) continue;

      var image = anchor.querySelector('img');
      var poster = image ? imageFrom(image, baseUrl) : (posters[href] || '');
      var title = clean(anchor.getAttribute('title') || anchor.textContent);
      var node = anchor.parentElement;
      var depth = 0;

      while ((!poster || !title) && node && node !== doc.body && depth < 6) {
        var detailLinks = node.querySelectorAll('a[href]');
        var detailCount = 0;
        for (var d = 0; d < detailLinks.length; d++) {
          var detailHref = absoluteUrl(detailLinks[d].getAttribute('href'), baseUrl);
          if (isFilmUrl(detailHref)) detailCount++;
        }
        // Do not climb out of a card into a grid containing multiple movies.
        if (detailCount > 1) break;

        if (!poster) {
          var nearbyImage = node.querySelector('img');
          if (nearbyImage) poster = imageFrom(nearbyImage, baseUrl);
        }
        if (!title) {
          var titleNode = node.querySelector('h2,h3,h4,.title,.name,[itemprop="name"]');
          if (titleNode) title = clean(titleNode.textContent);
        }
        if (poster && title) break;

        node = node.parentElement;
        depth++;
      }

      if (!title && image) title = clean(image.getAttribute('alt') || image.getAttribute('title'));
      if (!title) title = clean(anchor.textContent);
      if (!title) continue;

      var contextNode = node || anchor.parentElement || anchor;
      var context = clean(contextNode.textContent);
      if (context.length > 420) context = clean(anchor.parentElement && anchor.parentElement.textContent);

      var yearMatch = context.match(/\b(?:19|20)\d{2}\b/);
      var ratingMatch = context.match(/\b([0-9]\.[0-9]{1,2})\b/);
      seen[href] = true;
      items.push({
        url: href,
        title: title,
        poster: poster || posters[href] || '',
        year: yearMatch ? yearMatch[0] : '',
        rating: ratingMatch ? ratingMatch[1] : '',
        info: context
      });
    }

    var paging = extractPagination(doc, baseUrl, currentPage || 1);
    return { items: items, paging: paging, document: doc };
  }
  function findTextByLabel(doc, label) {
    // Use leaf-like metadata elements; broad DIVs often include the whole page.
    var nodes = doc.querySelectorAll('li,p,span,td,strong,b');
    for (var i = 0; i < nodes.length; i++) {
      var t = clean(nodes[i].textContent);
      if (t.toLowerCase().indexOf(label.toLowerCase()) === 0 && t.length < 280) return t;
    }
    return '';
  }

  function safeDescriptionText(node) {
    if (!node) return '';
    var text = clean(node.textContent);
    if (text.length < 30 || text.length > 2600) return '';
    if (/(комментарии|топ комментаторов|минимальная длина комментария|подобрать с фильтром|войти|главная меню случайное поиск аккаунт)/i.test(text)) return '';
    return text;
  }

  function extractDescription(doc) {
    // FilmLord uses a heading "Про что фильм/сериал ..." followed by the synopsis.
    var headings = doc.querySelectorAll('h2,h3,h4');
    for (var i = 0; i < headings.length; i++) {
      var headingText = clean(headings[i].textContent);
      if (!/про что (?:фильм|сериал|мультфильм|аниме)/i.test(headingText)) continue;

      var parent = headings[i].parentElement;
      var candidate = headings[i].nextElementSibling;
      var steps = 0;

      while (candidate && steps < 4) {
        if (/^H[1-6]$/i.test(candidate.tagName)) break;
        var found = safeDescriptionText(candidate);
        if (found) return found;
        candidate = candidate.nextElementSibling;
        steps++;
      }

      // Some templates wrap the heading and paragraph in a small content block.
      if (parent && parent.children && parent.children.length <= 8) {
        var seenHeading = false;
        for (var p = 0; p < parent.children.length; p++) {
          var child = parent.children[p];
          if (child === headings[i]) {
            seenHeading = true;
            continue;
          }
          if (seenHeading) {
            var parentText = safeDescriptionText(child);
            if (parentText) return parentText;
          }
        }
      }
    }

    // Only specific synopsis containers are permitted as fallback.
    var selectors = [
      '.b-post__description_text',
      '.film-description__text',
      '.full-text__text',
      '.fullstory__text',
      '.shortstory__text',
      '.description__text',
      '.full-text',
      '.fullstory'
    ];

    for (var s = 0; s < selectors.length; s++) {
      var nodes = doc.querySelectorAll(selectors[s]);
      for (var n = 0; n < nodes.length; n++) {
        var text = safeDescriptionText(nodes[n]);
        if (text) return text;
      }
    }

    var meta = doc.querySelector('meta[name="description"],meta[property="og:description"]');
    var metaText = meta ? safeDescriptionText({ textContent: meta.getAttribute('content') }) : '';
    return metaText;
  }

  function extractPlayerTargets(doc, pageUrl) {
    var targets = [];
    var nodes = doc.querySelectorAll(
      'a,button,input,[onclick],[data-player],[data-player-id],[data-id],' +
      '[data-iframe],[data-embed],[data-src],[data-url],[data-href]'
    );

    function addTarget(url, label, id, click) {
      var resolved = url ? absoluteUrl(url, pageUrl) : '';
      if (resolved && !/^https?:\/\//i.test(resolved)) resolved = '';
      if (resolved && /^(?:javascript:|data:|blob:|about:)/i.test(resolved)) resolved = '';

      var key = (resolved || '') + '|' + (id || '') + '|' + (label || '');
      for (var i = 0; i < targets.length; i++) {
        if (targets[i].key === key) return;
      }

      targets.push({
        key: key,
        url: resolved,
        label: label || 'Плеер',
        id: id || '',
        click: click || ''
      });
    }

    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      var label = clean(node.textContent || node.getAttribute('value') || node.getAttribute('aria-label') || node.getAttribute('title'));
      var click = node.getAttribute('onclick') || '';
      var dataPlayer = node.getAttribute('data-player') || '';
      var dataId = node.getAttribute('data-player-id') || node.getAttribute('data-id') || node.id || '';
      var relevant = /смотреть онлайн|запасной плеер|плеер|трейлер/i.test(label) ||
        /player|video|iframe|embed|xfplayer|alloha|turbo/i.test(click + ' ' + dataPlayer + ' ' + dataId);

      if (!relevant) continue;

      var before = targets.length;
      var candidates = [
        node.getAttribute('href'),
        node.getAttribute('data-src'),
        node.getAttribute('data-url'),
        node.getAttribute('data-href'),
        node.getAttribute('data-iframe'),
        node.getAttribute('data-embed'),
        node.getAttribute('data-player')
      ];

      for (var c = 0; c < candidates.length; c++) {
        if (candidates[c]) addTarget(candidates[c], label, dataId, click);
      }

      // Inline click handlers can contain the player URL or an AJAX endpoint.
      var urlRe = /(?:https?:)?\/\/[^\s"'<>]+|\/[a-z0-9_./?=&%-]*(?:player|video|embed|iframe)[a-z0-9_./?=&%-]*/ig;
      var match;
      while ((match = urlRe.exec(click)) !== null) {
        addTarget(match[0], label, dataId, click);
      }

      // Keep button metadata even if the actual player URL is produced after an AJAX call.
      if (targets.length === before) addTarget('', label, dataId, click);
    }

    return targets;
  }
  function getMetaContent(doc, selector) {
    var el = doc.querySelector(selector);
    return el ? clean(el.getAttribute('content')) : '';
  }

  function extractBalancedObject(source, startAt) {
    var start = source.indexOf('{', startAt);
    if (start < 0) return '';
    var depth = 0;
    var quote = '';
    var escaped = false;
    for (var i = start; i < source.length; i++) {
      var ch = source.charAt(i);
      if (quote) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === quote) quote = '';
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        continue;
      }
      if (ch === '{') depth++;
      if (ch === '}') {
        depth--;
        if (depth === 0) return source.slice(start, i + 1);
      }
    }
    return '';
  }

  function decodeJsString(value) {
    return String(value || '')
      .replace(/\\\//g, '/')
      .replace(/\\u0026/gi, '&')
      .replace(/\\x26/gi, '&')
      .replace(/\\n/g, '')
      .replace(/\\r/g, '')
      .replace(/\\'/g, "'")
      .replace(/\\"/g, '"')
      .replace(/&amp;/gi, '&')
      .trim();
  }

  function extractFileProperties(source) {
    var values = [];
    var text = String(source || '');
    var re = /(?:["']?(?:file|files|sources|source|src|video_url|stream_url|playlist|hls)["']?)\s*[:=]\s*(["'])([\s\S]*?)\1/ig;
    var m;

    while ((m = re.exec(text)) !== null) {
      var val = decodeJsString(m[2]);
      if (val && values.indexOf(val) < 0) values.push(val);
    }

    var htmlRe = /\b(?:data-file|data-src|data-video|data-url|data-player|data-setup|data-config)\s*=\s*(["'])([\s\S]*?)\1/ig;
    while ((m = htmlRe.exec(text)) !== null) {
      var attr = decodeJsString(decodeHtml(m[2]));
      if (!attr) continue;

      try {
        var obj = JSON.parse(attr);
        if (obj && typeof obj === 'object') {
          ['file', 'src', 'url', 'sources', 'playlist', 'hls'].forEach(function (key) {
            var value = obj[key];
            if (typeof value === 'string' && values.indexOf(value) < 0) values.push(value);
            if (Array.isArray(value)) {
              value.forEach(function (entry) {
                if (typeof entry === 'string' && values.indexOf(entry) < 0) values.push(entry);
                else if (entry && typeof entry === 'object') {
                  var nested = entry.file || entry.src || entry.url;
                  if (typeof nested === 'string' && values.indexOf(nested) < 0) values.push(nested);
                }
              });
            }
          });
        }
      } catch (e) {
        if (/(?:m3u8|mp4|\.m3u|\.mp4|\[\s*\d{3,4}p\s*\])/i.test(attr) && values.indexOf(attr) < 0) {
          values.push(attr);
        }
      }
    }

    return values;
  }

  // PlayerJS #h stream decoder; self-contained and ES5-compatible for TV WebViews.
  var FL_B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

  function flBase64EncodeAscii(value) {
    var out = '';
    var i = 0;
    while (i < value.length) {
      var c1 = value.charCodeAt(i++) & 255;
      if (i === value.length) {
        out += FL_B64_CHARS.charAt(c1 >> 2);
        out += FL_B64_CHARS.charAt((c1 & 3) << 4) + '==';
        break;
      }
      var c2 = value.charCodeAt(i++) & 255;
      if (i === value.length) {
        out += FL_B64_CHARS.charAt(c1 >> 2);
        out += FL_B64_CHARS.charAt(((c1 & 3) << 4) | ((c2 & 240) >> 4));
        out += FL_B64_CHARS.charAt((c2 & 15) << 2) + '=';
        break;
      }
      var c3 = value.charCodeAt(i++) & 255;
      out += FL_B64_CHARS.charAt(c1 >> 2);
      out += FL_B64_CHARS.charAt(((c1 & 3) << 4) | ((c2 & 240) >> 4));
      out += FL_B64_CHARS.charAt(((c2 & 15) << 2) | ((c3 & 192) >> 6));
      out += FL_B64_CHARS.charAt(c3 & 63);
    }
    return out;
  }

  function flBase64DecodeUtf8(value) {
    var input = String(value || '').replace(/[^A-Za-z0-9+/=]/g, '');
    var bytes = [];
    var i = 0;
    while (i < input.length) {
      var e1 = FL_B64_CHARS.indexOf(input.charAt(i++));
      var e2 = FL_B64_CHARS.indexOf(input.charAt(i++));
      var e3 = i < input.length ? FL_B64_CHARS.indexOf(input.charAt(i++)) : -1;
      var e4 = i < input.length ? FL_B64_CHARS.indexOf(input.charAt(i++)) : -1;
      if (e1 < 0 || e2 < 0) break;
      bytes.push((e1 << 2) | (e2 >> 4));
      if (e3 >= 0) bytes.push(((e2 & 15) << 4) | (e3 >> 2));
      if (e4 >= 0 && e3 >= 0) bytes.push(((e3 & 3) << 6) | e4);
    }

    var out = '';
    var j = 0;
    while (j < bytes.length) {
      var b1 = bytes[j++];
      if (b1 < 128) {
        out += String.fromCharCode(b1);
      } else if (b1 >= 192 && b1 < 224 && j < bytes.length) {
        var b2 = bytes[j++];
        out += String.fromCharCode(((b1 & 31) << 6) | (b2 & 63));
      } else if (b1 >= 224 && b1 < 240 && j + 1 < bytes.length) {
        var b2b = bytes[j++];
        var b3 = bytes[j++];
        out += String.fromCharCode(((b1 & 15) << 12) | ((b2b & 63) << 6) | (b3 & 63));
      } else if (b1 >= 240 && j + 2 < bytes.length) {
        var b2c = bytes[j++];
        var b3c = bytes[j++];
        var b4 = bytes[j++];
        var cp = ((b1 & 7) << 18) | ((b2c & 63) << 12) | ((b3c & 63) << 6) | (b4 & 63);
        cp -= 0x10000;
        out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 1023));
      }
    }
    return out;
  }

  var FL_PLAYER_TRASH_TOKENS = (function () {
    var symbols = ['@', '#', '!', '^', '$'];
    var tokens = [];
    var i, j, k;
    for (i = 0; i < symbols.length; i++) {
      for (j = 0; j < symbols.length; j++) {
        for (k = 0; k < symbols.length; k++) {
          tokens.push(flBase64EncodeAscii(symbols[i] + symbols[j] + symbols[k]));
        }
      }
    }
    for (i = 0; i < symbols.length; i++) {
      for (j = 0; j < symbols.length; j++) {
        tokens.push(flBase64EncodeAscii(symbols[i] + symbols[j]));
      }
    }
    return tokens;
  })();

  function clearPlayerTrash(data) {
    if (!data || typeof data !== 'string') return '';
    var raw = data.trim();
    if (raw.indexOf('#h') !== 0) return raw;
    var body = raw.slice(2).replace(/\/\/_\/\//g, '');
    for (var i = 0; i < FL_PLAYER_TRASH_TOKENS.length; i++) {
      if (body.indexOf(FL_PLAYER_TRASH_TOKENS[i]) !== -1) {
        body = body.split(FL_PLAYER_TRASH_TOKENS[i]).join('');
      }
    }
    return flBase64DecodeUtf8(body);
  }

  function normalizeStreamUrl(url, baseUrl) {
    var u = String(url || '').trim();
    if (!u) return '';
    u = decodeJsString(u);
    if (/^(?:https?:)?\/\//i.test(u)) return absoluteUrl(u, baseUrl);
    if (/^(?:blob:|data:|javascript:)/i.test(u)) return '';
    if (u.charAt(0) === '/') return absoluteUrl(u, baseUrl);
    return absoluteUrl(u, baseUrl);
  }

  function parsePlayerFile(raw, baseUrl) {
    var result = { map: {}, qualities: [], decoded: '' };
    var value = clearPlayerTrash(decodeJsString(raw));
    result.decoded = value;
    if (!value) return result;

    var chunks = value.split(/,(?=\s*\[[^\]]+\])/);
    for (var i = 0; i < chunks.length; i++) {
      var chunk = chunks[i].trim();
      if (!chunk) continue;

      var match = chunk.match(/^\[([^\]]+)\]\s*([\s\S]+)$/);
      var quality = match ? stripTags(match[1]).trim() : '';
      var body = match ? match[2].trim() : chunk;
      var variants = body.split(/\s+or\s+/i);
      var hls = '';
      var mp4 = '';
      var fallback = '';
      var urls = [];

      for (var j = 0; j < variants.length; j++) {
        var rawVariant = variants[j].trim();
        if (!rawVariant) continue;

        // Some PlayerJS builds append :hls: to the manifest URL.
        var candidateRaw = rawVariant.replace(/:hls:$/i, '');
        var candidate = normalizeStreamUrl(candidateRaw, baseUrl);
        if (!candidate) continue;

        var isHls = /\.m3u8(?:[?#]|$)/i.test(candidate) || /:hls:/i.test(rawVariant);
        var isMp4 = /\.(?:mp4|m4v)(?:[?#]|$)/i.test(candidate);
        var hasQuality = !!match && /(?:2160|1440|1080|720|576|540|480|360)p|4k|uhd|hd/i.test(quality);
        var mediaSuffix = /\.(?:m3u8|mp4|m4v|mpd|webm|flv|ts)(?:[?#]|$)/i.test(candidate);
        if (!isHls && !isMp4 && !mediaSuffix && !hasQuality) continue;

        if (urls.indexOf(candidate) < 0) urls.push(candidate);
        if (!fallback) fallback = candidate;
        if (isHls && !hls) hls = candidate;
        if (isMp4 && !mp4) mp4 = candidate;
      }

      if (!fallback) continue;

      if (!quality) {
        var guessed = fallback.match(/(?:^|[^0-9])(2160|1440|1080|720|576|540|480|360)p?(?:[^0-9]|$)/i);
        quality = guessed ? guessed[1] + 'p' : (hls ? 'HLS' : 'Auto');
      }

      var primary = hls || mp4 || fallback;
      result.map[quality] = {
        quality: quality,
        url: primary,
        urls: urls,
        hls: hls,
        mp4: mp4
      };
      if (result.qualities.indexOf(quality) < 0) result.qualities.push(quality);
    }

    result.qualities.sort(function (a, b) {
      var ia = QUALITY_ORDER.indexOf(a);
      var ib = QUALITY_ORDER.indexOf(b);
      if (ia < 0) ia = 99;
      if (ib < 0) ib = 99;
      return ia - ib;
    });
    return result;
  }
  function extractPlayerData(html, doc, pageUrl) {
    var allValues = [];

    function addValues(values) {
      for (var i = 0; i < values.length; i++) {
        if (allValues.indexOf(values[i]) < 0) allValues.push(values[i]);
      }
    }

    var scripts = doc ? doc.querySelectorAll('script:not([src])') : [];
    for (var i = 0; i < scripts.length; i++) {
      var scriptText = scripts[i].textContent || '';
      if (/player|video|file|source|hls|m3u8/i.test(scriptText)) {
        addValues(extractFileProperties(scriptText));
      }
    }

    addValues(extractFileProperties(html));

    var combined = { map: {}, qualities: [] };
    for (var k = 0; k < allValues.length; k++) {
      var parsed = parsePlayerFile(allValues[k], pageUrl);
      for (var q = 0; q < parsed.qualities.length; q++) {
        var label = parsed.qualities[q];
        if (!combined.map[label]) {
          combined.map[label] = parsed.map[label];
          combined.qualities.push(label);
        }
      }
    }

    if (doc) {
      var media = doc.querySelectorAll(
        'video[src],video source[src],source[src],source[data-src],' +
        '[data-file],[data-src],[data-video],[data-url],[data-player],[data-setup],[data-config]'
      );

      for (var m = 0; m < media.length; m++) {
        var element = media[m];
        var candidates = [
          element.getAttribute('src'),
          element.getAttribute('data-src'),
          element.getAttribute('data-file'),
          element.getAttribute('data-video'),
          element.getAttribute('data-url')
        ];

        for (var c = 0; c < candidates.length; c++) {
          var rawCandidate = candidates[c];
          if (!rawCandidate) continue;
          var decodedCandidate = decodeJsString(rawCandidate);

          if (decodedCandidate.charAt(0) === '{' || decodedCandidate.charAt(0) === '[') {
            addValues(extractFileProperties('data-setup="' + decodedCandidate.replace(/"/g, '&quot;') + '"'));
            continue;
          }

          var src = normalizeStreamUrl(decodedCandidate, pageUrl);
          if (!src || !/\.(?:m3u8|mp4|mpd|webm)(?:[?#]|$)/i.test(src)) continue;

          var guessed = src.match(/(?:^|[^0-9])(2160|1080|720|480|360)p?(?:[^0-9]|$)/i);
          var label = guessed ? guessed[1] + 'p' : 'Auto';
          if (!combined.map[label]) {
            combined.map[label] = {
              quality: label,
              url: src,
              urls: [src],
              hls: /\.m3u8(?:[?#]|$)/i.test(src) ? src : '',
              mp4: /\.mp4(?:[?#]|$)/i.test(src) ? src : ''
            };
            combined.qualities.push(label);
          }
        }
      }
    }

    combined.qualities.sort(function (a, b) {
      var ia = QUALITY_ORDER.indexOf(a);
      var ib = QUALITY_ORDER.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });

    return combined;
  }

  function extractIframes(doc, pageUrl) {
    var out = [];
    if (!doc) return out;
    var nodes = doc.querySelectorAll(
      'iframe[src],iframe[data-src],iframe[data-embed],iframe[data-url],' +
      'embed[src],object[data], [data-iframe], [data-player-url]'
    );
    for (var i = 0; i < nodes.length; i++) {
      var value = nodes[i].getAttribute('src') || nodes[i].getAttribute('data-src') ||
        nodes[i].getAttribute('data-embed') || nodes[i].getAttribute('data-url') ||
        nodes[i].getAttribute('data') || nodes[i].getAttribute('data-iframe') ||
        nodes[i].getAttribute('data-player-url');
      var url = absoluteUrl(value, pageUrl);
      if (url && out.indexOf(url) < 0) out.push(url);
    }
    return out;
  }

  function extractScriptUrls(doc, pageUrl) {
    var out = [];
    if (!doc) return out;
    var nodes = doc.querySelectorAll('script[src]');
    var fallback = [];

    for (var i = 0; i < nodes.length; i++) {
      var raw = nodes[i].getAttribute('src') || '';
      var url = absoluteUrl(raw, pageUrl);
      if (!url || out.indexOf(url) >= 0 || fallback.indexOf(url) >= 0) continue;
      if (/(?:doubleclick|googlesyndication|analytics|metrika|counter|ads?\.|banner)/i.test(url)) continue;

      if (/(player|video|film|main|app|engine)/i.test(raw)) out.push(url);
      else if (/^https:\/\/(?:www\.)?filmlord\.tv\//i.test(url)) fallback.push(url);
    }

    for (var j = 0; j < fallback.length && out.length < 10; j++) out.push(fallback[j]);
    return out.slice(0, 10);
  }

  function getBestStream(streams, preferred) {
    if (!streams || !streams.qualities || !streams.qualities.length) return null;
    var pref = preferred || getQuality();
    if (streams.map[pref]) return streams.map[pref];
    var idx = QUALITY_ORDER.indexOf(pref);
    if (idx < 0) idx = 0;
    for (var i = idx; i < QUALITY_ORDER.length; i++) {
      if (streams.map[QUALITY_ORDER[i]]) return streams.map[QUALITY_ORDER[i]];
    }
    for (var j = 0; j < streams.qualities.length; j++) {
      if (streams.map[streams.qualities[j]]) return streams.map[streams.qualities[j]];
    }
    return null;
  }

  function proxyMediaUrl(url, pageUrl) {
    // Direct native playback; media URL is not rewritten through a server.
    return normalizeStreamUrl(url, pageUrl);
  }

  function openSettings(onChange) {
    var qualities = QUALITY_ORDER.map(function (q) {
      return { title: q, selected: q === getQuality(), value: q };
    });

    Lampa.Select.show({
      title: 'Качество FilmLord',
      items: qualities,
      onSelect: function (selected) {
        setQuality(selected.value);
        if (onChange) onChange();
        Lampa.Controller.toggle('content');
      },
      onBack: function () { Lampa.Controller.toggle('content'); }
    });
  }

  var CSS =
    '.fl-wrap{padding:1.2em 1.5em 2.5em;}' +
    '.fl-cats,.fl-bar{display:flex;flex-wrap:wrap;align-items:center;margin-bottom:1em;}' +
    '.fl-cats>* ,.fl-bar>*{margin:0 .55em .55em 0;}' +
    '.fl-btn{padding:.55em 1.05em;border-radius:.5em;background:rgba(255,255,255,.1);color:#fff;font-size:1.02em;cursor:pointer;}' +
    '.fl-btn.active{background:rgba(0,160,100,.42);border:1px solid rgba(255,255,255,.35);}' +
    '.fl-btn.focus{background:#fff;color:#000;transform:scale(1.02);}' +
    '.fl-status{margin-left:auto;opacity:.72;font-size:.9em;}' +
    '.fl-grid{display:flex;flex-wrap:wrap;margin:-.55em;}' +
    '.fl-card{width:20%;padding:.55em;box-sizing:border-box;cursor:pointer;}' +
    '@media(max-width:1200px){.fl-card{width:25%;}}@media(max-width:800px){.fl-card{width:33.333%;}}' +
    '.fl-card-inner{border-radius:.55em;overflow:hidden;background:rgba(255,255,255,.06);}' +
    '.fl-poster{position:relative;padding-bottom:145%;background:rgba(255,255,255,.08);overflow:hidden;}' +
    '.fl-poster img{position:absolute;width:100%;height:100%;object-fit:cover;}' +
    '.fl-card-meta{padding:.6em .7em .8em;}' +
    '.fl-card-title{font-size:1em;font-weight:600;line-height:1.25;max-height:2.5em;overflow:hidden;}' +
    '.fl-card-sub{font-size:.82em;opacity:.72;margin-top:.3em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' +
    '.fl-more{margin-top:1.3em;display:flex;justify-content:center;}' +
    '.fl-empty{padding:2em 1em;text-align:center;opacity:.82;line-height:1.45;}' +
    '.fl-header{display:flex;align-items:flex-start;margin-bottom:1.3em;}' +
    '.fl-header-poster{width:11em;flex-shrink:0;margin-right:1.35em;border-radius:.55em;overflow:hidden;}' +
    '.fl-header-poster img{width:100%;display:block;}' +
    '.fl-header-info{flex:1;min-width:0;}' +
    '.fl-title{font-size:1.6em;font-weight:700;line-height:1.2;}' +
    '.fl-meta{opacity:.82;line-height:1.5;margin-top:.6em;white-space:pre-line;}' +
    '.fl-description{line-height:1.45;opacity:.9;margin-top:.8em;}' +
    '.fl-streams{display:flex;flex-wrap:wrap;margin-top:1.2em;}' +
    '.fl-streams>*{margin:0 .6em .6em 0;}' +
    '.fl-version{font-size:.8em;opacity:.55;margin-top:.5em;}';

  function injectStyles() {
    if ($('#filmlord-styles').length) return;
    $('head').append('<style id="filmlord-styles">' + CSS + '</style>');
  }

  function setLoader(object, state) {
    if (object && object.activity && typeof object.activity.loader === 'function') {
      object.activity.loader(state);
    }
  }

  function setFocus(scroll, element, lastFocused) {
    if (element && scroll && scroll.update) scroll.update(element, true);
    if (Lampa.Controller && scroll && scroll.render) {
      Lampa.Controller.collectionSet(scroll.render());
      Lampa.Controller.collectionFocus(lastFocused || false, scroll.render());
    }
  }

  var Navigator = window.Navigator || Lampa.Navigator || {
    canmove: function () { return false; },
    move: function () {}
  };

  function FilmLordCatalogComponent(object) {
    var network = new Lampa.Reguest();
    var scroll = new Lampa.Scroll({ mask: true, over: true });
    var wrap = $('<div class="fl-wrap"></div>');
    var cats = $('<div class="fl-cats"></div>');
    var bar = $('<div class="fl-bar"></div>');
    var grid = $('<div class="fl-grid"></div>');
    var more = $('<div class="fl-more"></div>');
    var empty = $('<div class="fl-empty" style="display:none;"></div>');

    var activeCategory = CATEGORIES[0];
    var searchQuery = '';
    var currentPage = 1;
    var totalPages = 1;
    var hasNext = false;
    var nextPageUrl = '';
    var loading = false;
    var destroyed = false;
    var lastFocused = null;
    var seen = {};

    wrap.append(cats, bar, empty, grid, more);
    scroll.append(wrap);
    if (scroll.minus) scroll.minus();

    function setFocusCollection() {
      if (!Lampa.Controller) return;
      Lampa.Controller.collectionSet(scroll.render());
      Lampa.Controller.collectionFocus(lastFocused || false, scroll.render());
    }

    function setCategories() {
      cats.empty();
      CATEGORIES.forEach(function (category) {
        var btn = $('<div class="fl-btn selector' + (activeCategory.id === category.id && !searchQuery ? ' active' : '') + '">' + escapeHtml(category.title) + '</div>');
        btn.on('hover:focus', function (e) {
          lastFocused = e.target;
          setFocus(scroll, btn, lastFocused);
        });
        btn.on('hover:enter', function () {
          activeCategory = category;
          searchQuery = '';
          loadCatalog(1, false);
        });
        cats.append(btn);
      });
    }

    function setBar() {
      bar.empty();

      var search = $('<div class="fl-btn selector">Поиск</div>');
      search.on('hover:focus', function (e) {
        lastFocused = e.target;
        setFocus(scroll, search, lastFocused);
      });
      search.on('hover:enter', function () {
        Lampa.Input.edit({ title: 'Поиск на FilmLord', value: searchQuery, free: true, nosave: true },
          function (value) {
            var q = String(value || '').trim();
            if (!q) {
              Lampa.Controller.toggle('content');
              return;
            }
            searchQuery = q;
            loadSearch(q, 1, false);
          });
      });
      bar.append(search);

      if (searchQuery) {
        var clear = $('<div class="fl-btn selector">Сбросить поиск</div>');
        clear.on('hover:focus', function (e) {
          lastFocused = e.target;
          setFocus(scroll, clear, lastFocused);
        });
        clear.on('hover:enter', function () {
          searchQuery = '';
          loadCatalog(1, false);
        });
        bar.append(clear);
      }

      var settings = $('<div class="fl-btn selector">Настройки</div>');
      settings.on('hover:focus', function (e) {
        lastFocused = e.target;
        setFocus(scroll, settings, lastFocused);
      });
      settings.on('hover:enter', function () {
        openSettings(function () {
          setBar();
          Lampa.Controller.toggle('content');
        });
      });
      bar.append(settings);

      if (hasNext && !loading) {
        var nextTop = $('<div class="fl-btn selector">Следующая страница ' + (currentPage + 1) + '</div>');
        nextTop.on('hover:focus', function (e) {
          lastFocused = e.target;
          setFocus(scroll, nextTop, lastFocused);
        });
        nextTop.on('hover:enter', function () {
          if (searchQuery) loadSearch(searchQuery, currentPage + 1, true);
          else loadCatalog(currentPage + 1, true);
        });
        bar.append(nextTop);
      }

      var status = PLUGIN_NAME + ' ' + PLUGIN_VERSION + ' · ' + (searchQuery ?
        'Поиск: «' + searchQuery + '» · стр. ' + currentPage :
        activeCategory.title + ' · стр. ' + currentPage + (totalPages > 1 ? ' / ' + totalPages : ''));
      bar.append($('<div class="fl-status">' + escapeHtml(status) + '</div>'));
    }

    function appendCards(items) {
      for (var i = 0; i < items.length; i++) {
        (function (item) {
          if (seen[item.url]) return;
          seen[item.url] = true;
          var card = $(
            '<div class="fl-card selector"><div class="fl-card-inner">' +
              '<div class="fl-poster">' + (item.poster ? '<img src="' + escapeHtml(item.poster) + '" alt="">' : '') + '</div>' +
              '<div class="fl-card-meta"><div class="fl-card-title">' + escapeHtml(item.title) + '</div>' +
              '<div class="fl-card-sub">' + escapeHtml(item.year || item.info || '') + '</div></div>' +
            '</div></div>'
          );
          card.on('hover:focus', function (e) {
            lastFocused = e.target;
            setFocus(scroll, card, lastFocused);
          });
          card.on('hover:enter', function () {
            Lampa.Activity.push({
              url: item.url,
              title: item.title,
              component: 'filmlord_detail',
              filmLordUrl: item.url,
              item: item,
              page: 1
            });
          });
          grid.append(card);
        })(items[i]);
      }
    }

    function renderMore() {
      more.empty();
      if (!hasNext) return;
      var btn = $('<div class="fl-btn selector">Загрузить ещё (стр. ' + (currentPage + 1) + ')</div>');
      btn.on('hover:focus', function (e) {
        lastFocused = e.target;
        setFocus(scroll, btn, lastFocused);
      });
      btn.on('hover:enter', function () {
        if (searchQuery) loadSearch(searchQuery, currentPage + 1, true);
        else loadCatalog(currentPage + 1, true);
      });
      more.append(btn);
    }

    function applyPageResult(html, page, append, baseUrl) {
      var parsed = parseCatalogHtml(html, baseUrl, page);
      currentPage = page;
      totalPages = Math.max(parsed.paging.totalPages || page, page);

      if (!append) {
        grid.empty();
        seen = {};
        lastFocused = null;
      }

      if (!parsed.items.length) {
        hasNext = false;
        nextPageUrl = '';
        if (!append) {
          empty.text('FilmLord: сервер вернул страницу без карточек. URL: ' + baseUrl).show();
        } else {
          grid.append($('<div class="fl-empty"></div>').text('На странице ' + page + ' новых карточек не найдено.'));
        }
      } else {
        empty.hide();
        appendCards(parsed.items);

        if (parsed.paging.nextUrl) {
          nextPageUrl = parsed.paging.nextUrl;
        } else if (page < 200) {
          nextPageUrl = searchQuery ? buildSearchUrl(searchQuery, page + 1) :
            buildCatalogUrl(activeCategory, page + 1);
        } else {
          nextPageUrl = '';
        }
        hasNext = !!nextPageUrl;
      }

      setCategories();
      setBar();
      renderMore();
      setFocusCollection();
    }
    function loadCatalog(page, append) {
      if (loading || destroyed) return;
      loading = true;
      setLoader(object, true);
      empty.hide();
      if (!append) nextPageUrl = '';
      var url = append && nextPageUrl ? nextPageUrl : buildCatalogUrl(activeCategory, page);
      requestText(network, url, function (html) {
        if (destroyed) return;
        loading = false;
        setLoader(object, false);
        applyPageResult(html, page, append, url);
      }, function (message) {
        if (destroyed) return;
        loading = false;
        setLoader(object, false);
        hasNext = false;
        nextPageUrl = '';
        if (!append) {
          grid.empty();
          empty.text('Не удалось загрузить каталог FilmLord: ' + message).show();
        } else {
          grid.append($('<div class="fl-empty"></div>').text('Не удалось загрузить следующую страницу: ' + message));
        }
        setBar();
        renderMore();
        Lampa.Noty.show(PLUGIN_NAME + ': ' + message);
        setFocusCollection();
      });
    }

    function loadSearch(query, page, append) {
      if (loading || destroyed) return;
      loading = true;
      setLoader(object, true);
      empty.hide();
      if (!append) nextPageUrl = '';
      var url = append && nextPageUrl ? nextPageUrl : buildSearchUrl(query, page);
      requestText(network, url, function (html) {
        if (destroyed) return;
        loading = false;
        setLoader(object, false);
        applyPageResult(html, page, append, url);
      }, function (message) {
        if (destroyed) return;
        loading = false;
        setLoader(object, false);
        empty.text('Ошибка поиска FilmLord: ' + message).show();
        setFocusCollection();
      });
    }

    this.create = function () {
      setCategories();
      setBar();
      loadCatalog(1, false);
      return this.render();
    };

    this.start = function () {
      Lampa.Controller.add('content', {
        toggle: setFocusCollection,
        left: function () {
          if (Navigator.canmove('left')) Navigator.move('left');
          else Lampa.Controller.toggle('menu');
        },
        right: function () { Navigator.move('right'); },
        up: function () {
          if (Navigator.canmove('up')) Navigator.move('up');
          else Lampa.Controller.toggle('head');
        },
        down: function () { Navigator.move('down'); },
        back: function () { Lampa.Activity.backward(); }
      });
      Lampa.Controller.toggle('content');
    };

    this.stop = function () {};
    this.pause = function () {};
    this.render = function () { return scroll.render(); };
    this.destroy = function () {
      destroyed = true;
      network.clear();
      scroll.destroy();
      wrap.remove();
    };
  }

  function FilmLordDetailComponent(object) {
    var network = new Lampa.Reguest();
    var scroll = new Lampa.Scroll({ mask: true, over: true });
    var wrap = $('<div class="fl-wrap"></div>');
    var bar = $('<div class="fl-bar"></div>');
    var header = $('<div></div>');
    var streamsBox = $('<div class="fl-streams"></div>');
    var empty = $('<div class="fl-empty" style="display:none;"></div>');
    var item = object.item || {};
    var detail = null;
    var streams = { map: {}, qualities: [] };
    var frames = [];
    var playerTargets = [];
    var destroyed = false;
    var lastFocused = null;

    wrap.append(bar, header, streamsBox, empty);
    scroll.append(wrap);
    if (scroll.minus) scroll.minus();

    function focus(element) {
      lastFocused = element && element[0] ? element[0] : element;
      if (element) setFocus(scroll, element, lastFocused);
    }

    function playerOptions(streamData) {
      var options = {};
      for (var i = 0; i < streamData.qualities.length; i++) {
        var quality = streamData.qualities[i];
        var entry = streamData.map[quality];
        if (entry && entry.url) options[quality] = proxyMediaUrl(entry.url, detail.url);
      }
      return options;
    }

    function launchStream(entry, forcedTitle) {
      if (!entry || !entry.url) {
        Lampa.Noty.show('FilmLord: прямой поток не найден в конфигурации PlayerJS.');
        return;
      }
      var mode = getPlayerMode();
      var url = proxyMediaUrl(entry.url, detail.url);
      var playObject = {
        title: forcedTitle || detail.title,
        url: url,
        quality: playerOptions(streams),
        headers: { Referer: detail.url || BASE + '/' }
      };
      if (entry.hls || url.indexOf('.m3u8') !== -1 || url.indexOf(':hls:') !== -1) {
        playObject.hls_manifest_timeout = 25000;
        if (mode === 'native') playObject.hls_type = 'native';
        if (mode === 'hlsjs') playObject.hls_type = 'hlsjs';
      }
      if (Lampa.Player && typeof Lampa.Player.play === 'function') {
        Lampa.Player.play(playObject);
        if (Lampa.Player.playlist) Lampa.Player.playlist([playObject]);
      } else {
        Lampa.Noty.show('Нативный плеер Lampa недоступен.');
      }
    }

    function renderBar() {
      bar.empty();
      var qualityBtn = $('<div class="fl-btn selector">Качество: ' + escapeHtml(getQuality()) + '</div>');
      qualityBtn.on('hover:focus', function () { focus(qualityBtn); });
      qualityBtn.on('hover:enter', function () {
        var items = streams.qualities.map(function (q) {
          return { title: q, value: q, selected: q === getQuality() };
        });
        if (!items.length) {
          Lampa.Noty.show('FilmLord: список качества не получен из PlayerJS.');
          return;
        }
        Lampa.Select.show({
          title: 'Качество FilmLord',
          items: items,
          onSelect: function (selected) {
            setQuality(selected.value);
            renderBar();
            Lampa.Controller.toggle('content');
          },
          onBack: function () { Lampa.Controller.toggle('content'); }
        });
      });
      bar.append(qualityBtn);

      var settings = $('<div class="fl-btn selector">Настройки</div>');
      settings.on('hover:focus', function () { focus(settings); });
      settings.on('hover:enter', function () {
        openSettings(function () {
          renderBar();
          Lampa.Controller.toggle('content');
        });
      });
      bar.append(settings);
    }

    function renderHeader() {
      var html =
        '<div class="fl-header">' +
          '<div class="fl-header-poster">' + (detail.poster ? '<img src="' + escapeHtml(detail.poster) + '" alt="">' : '') + '</div>' +
          '<div class="fl-header-info">' +
            '<div class="fl-title">' + escapeHtml(detail.title || item.title || 'FilmLord') + '</div>' +
            '<div class="fl-version">FilmLord ' + PLUGIN_VERSION + '</div>' +
            '<div class="fl-meta">' + escapeHtml(detail.info || '') + '</div>' +
          '</div>' +
        '</div>' +
        (detail.description ? '<div class="fl-description">' + escapeHtml(detail.description) + '</div>' : '');
      header.empty().append($(html));
    }

    function completeDetail(html, pageUrl) {
      var doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
      var titleNode = doc.querySelector('h1');
      var title = clean(titleNode && titleNode.textContent) || item.title || '';
      var poster = getMetaContent(doc, 'meta[property="og:image"]') ||
        getMetaContent(doc, 'meta[name="twitter:image"]');
      if (!poster) {
        var image = doc.querySelector('.full-poster img,.poster img,.film-poster img,.shortstory img,article img');
        poster = imageFrom(image, pageUrl);
      } else {
        poster = absoluteUrl(poster, pageUrl);
      }

      var description = extractDescription(doc);
      var labels = [
        findTextByLabel(doc, 'Год:'),
        findTextByLabel(doc, 'Жанр:'),
        findTextByLabel(doc, 'Страна:'),
        findTextByLabel(doc, 'Качество:'),
        findTextByLabel(doc, 'Перевод:'),
        findTextByLabel(doc, 'Режиссер:'),
        findTextByLabel(doc, 'Актёры:')
      ].filter(Boolean);

      detail = {
        url: pageUrl,
        title: title,
        poster: poster || item.poster || '',
        description: description,
        info: labels.join('\n')
      };

      streams = extractPlayerData(html, doc, pageUrl);
      frames = extractIframes(doc, pageUrl);
      playerTargets = extractPlayerTargets(doc, pageUrl);
      renderHeader();
      renderBar();

      if (streams.qualities.length) {
        empty.text('Найдено источников качества: ' + streams.qualities.join(', ')).show();
        renderStreamButtons();
        return;
      }

      empty.text('FilmLord ' + PLUGIN_VERSION + ': в странице не найдено поле file PlayerJS или прямой MP4/M3U8. Проверяю встроенный плеер…').show();
      scanEmbeddedFrames(html, doc, pageUrl);
    }

    function renderStreamButtons() {
      streamsBox.empty();
      var qualities = streams.qualities;
      var chosen = streams.map[getQuality()] || getBestStream(streams, getQuality());
      if (chosen) {
        var play = $('<div class="fl-btn selector active">Смотреть в Lampa · ' + escapeHtml(chosen.quality) + '</div>');
        play.on('hover:focus', function () { focus(play); });
        play.on('hover:enter', function () { launchStream(chosen); });
        streamsBox.append(play);
      }

      var qualityMenu = $('<div class="fl-btn selector">Выбрать качество</div>');
      qualityMenu.on('hover:focus', function () { focus(qualityMenu); });
      qualityMenu.on('hover:enter', function () {
        var items = qualities.map(function (q) {
          return { title: q, value: q, selected: q === getQuality() };
        });
        Lampa.Select.show({
          title: 'Доступные качества FilmLord',
          items: items,
          onSelect: function (selection) {
            setQuality(selection.value);
            var entry = streams.map[selection.value];
            renderStreamButtons();
            if (entry) launchStream(entry);
          },
          onBack: function () { Lampa.Controller.toggle('content'); }
        });
      });
      streamsBox.append(qualityMenu);
    }

    function scanEmbeddedFrames(html, doc, pageUrl) {
      var queue = extractIframes(doc, pageUrl);
      var scripts = extractScriptUrls(doc, pageUrl);
      var buttonTargets = playerTargets.map(function (target) { return target.url; }).filter(Boolean);
      var jobs = [];
      var seen = {};
      queue.concat(scripts, buttonTargets).forEach(function (url) {
        if (!seen[url]) {
          seen[url] = true;
          jobs.push(url);
        }
      });

      var index = 0;
      function next() {
        if (destroyed || index >= jobs.length || index >= 10) {
          var controls = playerTargets.slice(0, 4).map(function (target) {
            var description = target.label;
            if (target.id) description += ' [id=' + target.id + ']';
            if (target.click) description += ' [onclick=' + target.click.replace(/\s+/g, ' ').slice(0, 140) + ']';
            if (target.url) description += ' [url=' + target.url.slice(0, 90) + ']';
            return description;
          }).join(' | ');

          empty.text(
            'FilmLord ' + PLUGIN_VERSION + ': проверено ресурсов: ' + jobs.length +
            ', кнопок плеера: ' + playerTargets.length +
            '. Прямой MP4/M3U8 пока не обнаружен.' +
            (controls ? ' Кнопки: ' + controls : ' Кнопки плеера в HTML не распознаны.') +
            ' Динамический запуск требует отдельного AJAX-обработчика.'
          ).show();
          return;
        }

        var target = jobs[index++];
        requestText(network, target, function (text) {
          if (destroyed) return;
          var nestedDoc = new DOMParser().parseFromString(String(text || ''), 'text/html');
          var found = extractPlayerData(text, nestedDoc, target);
          if (found.qualities.length) {
            streams = found;
            empty.hide();
            renderStreamButtons();
            renderBar();
            return;
          }

          var nestedFrames = extractIframes(nestedDoc, target);
          nestedFrames.forEach(function (url) {
            if (jobs.indexOf(url) < 0) jobs.push(url);
          });
          next();
        }, function () {
          next();
        });
      }
      if (jobs.length) next();
      else {
        var controlInfo = playerTargets.slice(0, 4).map(function (target) {
          return target.label + (target.id ? ' [id=' + target.id + ']' : '') +
            (target.click ? ' [onclick=' + target.click.replace(/\s+/g, ' ').slice(0, 140) + ']' : '') +
            (target.url ? ' [url=' + target.url.slice(0, 90) + ']' : '');
        }).join(' | ');

        empty.text(
          'FilmLord ' + PLUGIN_VERSION + ': iframe в HTML не найден. ' +
          (controlInfo ? 'Найдены кнопки: ' + controlInfo + '. ' : 'Кнопки плеера не распознаны. ') +
          'Плеер может создаваться отдельным AJAX-запросом.'
        ).show();
      }
    }

    function loadDetail() {
      setLoader(object, true);
      requestText(network, object.filmLordUrl || item.url, function (html) {
        if (destroyed) return;
        setLoader(object, false);
        completeDetail(html, object.filmLordUrl || item.url);
      }, function (message) {
        if (destroyed) return;
        setLoader(object, false);
        empty.text('Не удалось загрузить страницу FilmLord: ' + message).show();
        renderBar();
      });
    }

    this.create = function () {
      loadDetail();
      return this.render();
    };
    this.start = function () {
      Lampa.Controller.add('content', {
        toggle: function () {
          Lampa.Controller.collectionSet(scroll.render());
          Lampa.Controller.collectionFocus(lastFocused || false, scroll.render());
        },
        left: function () {
          if (Navigator.canmove('left')) Navigator.move('left');
          else Lampa.Controller.toggle('menu');
        },
        right: function () { Navigator.move('right'); },
        up: function () {
          if (Navigator.canmove('up')) Navigator.move('up');
          else Lampa.Controller.toggle('head');
        },
        down: function () { Navigator.move('down'); },
        back: function () { Lampa.Activity.backward(); }
      });
      Lampa.Controller.toggle('content');
    };
    this.stop = function () {};
    this.pause = function () {};
    this.render = function () { return scroll.render(); };
    this.destroy = function () {
      destroyed = true;
      network.clear();
      scroll.destroy();
      wrap.remove();
    };
  }

  function registerManifest() {
    if (!Lampa.Manifest) return;
    Lampa.Manifest.plugins = {
      type: 'video',
      version: PLUGIN_VERSION,
      name: PLUGIN_NAME,
      description: 'Каталог FilmLord: фильмы, сериалы, мультфильмы, аниме и воспроизведение совместимых потоков',
      component: 'filmlord_catalog',
      onContextMenu: function () {
        return { title: 'Открыть FilmLord' };
      },
      onContextLauch: function () {
        Lampa.Activity.push({ url: '', title: PLUGIN_NAME, component: 'filmlord_catalog', page: 1 });
      }
    };
  }

  function addMenuItem() {
    var menuList = $('.menu .menu__list').eq(0);
    if (!menuList.length) return;
    if (menuList.find('.menu__item[data-action="' + PLUGIN_ID + '"]').length) return;

    var item = $(
      '<li class="menu__item selector" data-action="' + PLUGIN_ID + '">' +
        '<div class="menu__ico">' + ICON + '</div>' +
        '<div class="menu__text">' + PLUGIN_NAME + '</div>' +
      '</li>'
    );
    item.on('hover:enter', function () {
      Lampa.Activity.push({ url: '', title: PLUGIN_NAME, component: 'filmlord_catalog', page: 1 });
    });
    menuList.append(item);
  }

  function bindFullCardButton() {
    if (!Lampa.Listener || !Lampa.Listener.follow) return;
    Lampa.Listener.follow('full', function (event) {
      if (event.type !== 'complite' || !event.data || !event.data.movie) return;
      var render = event.object && event.object.activity && typeof event.object.activity.render === 'function' ?
        event.object.activity.render() : null;
      if (!render || !render.length || render.find('.view--filmlord').length) return;

      var container = render.find('.full-start-new__buttons');
      if (!container.length) container = render.find('.full-start__buttons');
      if (!container.length) return;

      var movie = event.data.movie;
      var button = $(
        '<div class="full-start__button selector view--filmlord">' +
          ICON + '<span>' + PLUGIN_NAME + '</span>' +
        '</div>'
      );
      button.on('hover:enter', function () {
        Lampa.Activity.push({
          url: '',
          title: (movie.title || movie.name || PLUGIN_NAME) + ' — ' + PLUGIN_NAME,
          component: 'filmlord_detail',
          movie: movie,
          page: 1
        });
      });
      container.append(button);
    });
  }

  function startPlugin() {
    if (!window.Lampa || !Lampa.Component || !Lampa.Activity) return;
    injectStyles();

    Lampa.Component.add('filmlord_catalog', FilmLordCatalogComponent);
    Lampa.Component.add('filmlord_detail', FilmLordDetailComponent);
    registerManifest();
    addMenuItem();
    bindFullCardButton();

    if (Lampa.Listener && Lampa.Listener.follow) {
      Lampa.Listener.follow('menu', function (event) {
        if (event && event.type === 'start' && event.body) {
          var body = $(event.body);
          var list = body.find('.menu__list').eq(0);
          if (list.length && !list.find('[data-action="' + PLUGIN_ID + '"]').length) {
            var btn = $(
              '<li class="menu__item selector" data-action="' + PLUGIN_ID + '">' +
                '<div class="menu__ico">' + ICON + '</div>' +
                '<div class="menu__text">' + PLUGIN_NAME + '</div>' +
              '</li>'
            );
            btn.on('hover:enter', function () {
              Lampa.Activity.push({ url: '', title: PLUGIN_NAME, component: 'filmlord_catalog', page: 1 });
            });
            list.append(btn);
          }
        }
      });
    }

    console.log('[FilmLord] loaded', PLUGIN_VERSION);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      PLUGIN_VERSION: PLUGIN_VERSION,
      parsePlayerFile: parsePlayerFile,
      clearPlayerTrash: clearPlayerTrash,
      base64EncodeAscii: flBase64EncodeAscii,
      parseCatalogHtml: parseCatalogHtml,
      extractPagination: extractPagination,
      extractPlayerData: extractPlayerData,
      buildCatalogUrl: buildCatalogUrl
    };
  }

  if (typeof window === 'undefined' || typeof Lampa === 'undefined' || typeof $ === 'undefined') return;

  if (window.appready) startPlugin();
  else if (Lampa.Listener && Lampa.Listener.follow) {
    Lampa.Listener.follow('app', function (event) {
      if (event.type === 'ready') startPlugin();
    });
  }
})();