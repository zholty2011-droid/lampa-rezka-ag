(function () {
  'use strict';

  if (typeof window !== 'undefined' && window.plugin_rezka_ag_ready) {
    return;
  }
  if (typeof window !== 'undefined') {
    window.plugin_rezka_ag_ready = true;
  }

  var PLUGIN_ID = 'rezka_ag';
  var PLUGIN_NAME = 'Rezka.ag';
  var PLUGIN_VERSION = '1.3.1';

  var STORAGE_QUALITY_KEY = 'rezka_ag_quality';
  var STORAGE_MIRROR_KEY = 'rezka_ag_mirror';
  var STORAGE_PROXY_KEY = 'rezka_ag_proxy';
  var STORAGE_PLAYER_MODE_KEY = 'rezka_ag_player_mode';

  var DEFAULT_MIRROR = 'https://rezka.ag';
  var DEFAULT_PROXY = 'https://lampa-rezka-ag.vercel.app/api/proxy?url=';
  var PROXY_DISABLED_VALUE = '__off__';
  var MIRROR_PRESETS = [
    'https://rezka.ag',
    'https://hdrezka.ag',
    'https://hdrezka.me'
  ];

  var QUALITY_ORDER = ['1080p Ultra', '1080p', '720p', '480p', '360p'];

  var CATEGORIES = [
    { id: 'new', title: 'Новинки', path: '/' },
    { id: 'films', title: 'Фильмы', path: '/films/' },
    { id: 'series', title: 'Сериалы', path: '/series/' },
    { id: 'cartoons', title: 'Мультфильмы', path: '/cartoons/' },
    { id: 'animation', title: 'Аниме', path: '/animation/' }
  ];

  var ICON_SVG =
    '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">' +
    '<rect x="3" y="4" width="18" height="16" rx="2.5" stroke="currentColor" stroke-width="1.8"/>' +
    '<path d="M10 8.5L16 12L10 15.5V8.5Z" fill="currentColor"/>' +
    '</svg>';

  // ---------------------------------------------------------------------------
  // Pure helpers (shared between plugin runtime and automated tests)
  // ---------------------------------------------------------------------------

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function decodeHtmlEntities(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&nbsp;/gi, ' ')
      .replace(/&quot;/gi, '"')
      .replace(/&#039;|&#39;|&apos;/gi, "'")
      .replace(/&laquo;/gi, '«')
      .replace(/&raquo;/gi, '»')
      .replace(/&mdash;/gi, '—')
      .replace(/&ndash;/gi, '–')
      .replace(/&hellip;/gi, '…')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&amp;/gi, '&')
      .replace(/&#(\d+);/g, function (_, num) {
        var code = parseInt(num, 10);
        return isNaN(code) ? '' : String.fromCharCode(code);
      })
      .replace(/&#x([0-9a-f]+);/gi, function (_, hex) {
        var code = parseInt(hex, 16);
        return isNaN(code) ? '' : String.fromCharCode(code);
      });
  }

  function stripTags(html) {
    if (!html) return '';
    return decodeHtmlEntities(String(html).replace(/<[^>]*>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim();
  }

  function normalizeText(str) {
    if (!str) return '';
    return String(str)
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[^a-z0-9а-я]+/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function normalizeMirrorUrl(url) {
    var u = String(url || '').trim();
    if (!u) return DEFAULT_MIRROR;
    if (u.indexOf('http://') !== 0 && u.indexOf('https://') !== 0) {
      u = 'https://' + u;
    }
    return u.replace(/\/+$/, '');
  }

  function resolveUrl(url, baseUrl) {
    if (!url) return '';
    var u = String(url).trim();
    var base = normalizeMirrorUrl(baseUrl || DEFAULT_MIRROR);
    if (u.indexOf('http://') === 0 || u.indexOf('https://') === 0) {
      return u;
    }
    if (u.indexOf('//') === 0) {
      return 'https:' + u;
    }
    if (u.charAt(0) !== '/') {
      u = '/' + u;
    }
    return base + u;
  }

  function applyProxyUrl(url, proxyPrefix) {
    var p = String(proxyPrefix || '').trim();
    if (!p) return url;
    var last = p.charAt(p.length - 1);
    if (last === '?' || last === '=') {
      return p + encodeURIComponent(url);
    }
    if (last !== '/') {
      return p + '/' + url;
    }
    return p + url;
  }

  // Strict ES5 base64 encode/decode (works on old TV WebViews & Node)
  var B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

  function base64EncodeAscii(str) {
    var out = '';
    var i = 0;
    var len = str.length;
    while (i < len) {
      var c1 = str.charCodeAt(i++) & 0xff;
      if (i === len) {
        out += B64_CHARS.charAt(c1 >> 2);
        out += B64_CHARS.charAt((c1 & 0x3) << 4);
        out += '==';
        break;
      }
      var c2 = str.charCodeAt(i++) & 0xff;
      if (i === len) {
        out += B64_CHARS.charAt(c1 >> 2);
        out += B64_CHARS.charAt(((c1 & 0x3) << 4) | ((c2 & 0xf0) >> 4));
        out += B64_CHARS.charAt((c2 & 0xf) << 2);
        out += '=';
        break;
      }
      var c3 = str.charCodeAt(i++) & 0xff;
      out += B64_CHARS.charAt(c1 >> 2);
      out += B64_CHARS.charAt(((c1 & 0x3) << 4) | ((c2 & 0xf0) >> 4));
      out += B64_CHARS.charAt(((c2 & 0xf) << 2) | ((c3 & 0xc0) >> 6));
      out += B64_CHARS.charAt(c3 & 0x3f);
    }
    return out;
  }

  function base64DecodeUtf8(input) {
    var str = String(input || '').replace(/[^A-Za-z0-9+/=]/g, '');
    if (!str) return '';
    var bytes = [];
    var i = 0;
    var len = str.length;
    while (i < len) {
      var e1 = B64_CHARS.indexOf(str.charAt(i++));
      var e2 = B64_CHARS.indexOf(str.charAt(i++));
      var e3 = i < len ? B64_CHARS.indexOf(str.charAt(i++)) : -1;
      var e4 = i < len ? B64_CHARS.indexOf(str.charAt(i++)) : -1;
      if (e1 < 0 || e2 < 0) break;
      bytes.push((e1 << 2) | (e2 >> 4));
      if (e3 >= 0) {
        bytes.push(((e2 & 15) << 4) | (e3 >> 2));
      }
      if (e4 >= 0) {
        bytes.push(((e3 & 3) << 6) | e4);
      }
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
        out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
      }
    }
    return out;
  }

  // Build HDRezka trash token table (2-char and 3-char combinations of @#!^$)
  var TRASH_TOKENS = (function () {
    var symbols = ['@', '#', '!', '^', '$'];
    var list = [];
    var i, j, k;
    for (i = 0; i < symbols.length; i++) {
      for (j = 0; j < symbols.length; j++) {
        for (k = 0; k < symbols.length; k++) {
          list.push(base64EncodeAscii(symbols[i] + symbols[j] + symbols[k]));
        }
      }
    }
    for (i = 0; i < symbols.length; i++) {
      for (j = 0; j < symbols.length; j++) {
        list.push(base64EncodeAscii(symbols[i] + symbols[j]));
      }
    }
    return list;
  })();

  function clearTrash(data) {
    if (!data || typeof data !== 'string') return '';
    var raw = data.trim();
    if (raw.indexOf('#h') !== 0) {
      return raw;
    }
    var body = raw.slice(2).replace(/\/\/_\/\//g, '');
    for (var i = 0; i < TRASH_TOKENS.length; i++) {
      if (body.indexOf(TRASH_TOKENS[i]) !== -1) {
        body = body.split(TRASH_TOKENS[i]).join('');
      }
    }
    return base64DecodeUtf8(body);
  }

  function isPremiumChunk(chunk) {
    return /^\s*\[[^\]]*pjs-prem-quality/.test(chunk);
  }

  function parseStreams(rawUrl) {
    var result = {
      map: {},
      qualities: [],
      decoded: ''
    };
    if (!rawUrl || typeof rawUrl !== 'string') return result;

    var decoded = clearTrash(rawUrl);
    result.decoded = decoded;
    if (!decoded) return result;

    var parts = decoded.split(',');
    var hasFree = false;
    var k;
    for (k = 0; k < parts.length; k++) {
      if (/^\s*\[[^\]]+\]/.test(parts[k]) && !isPremiumChunk(parts[k])) hasFree = true;
    }
    for (var i = 0; i < parts.length; i++) {
      var chunk = parts[i].trim();
      if (!chunk) continue;
      var m = chunk.match(/^\[([^\]]+)\](.+)$/);
      if (!m) continue;
      // Premium-only qualities return a one-minute promo clip, and the player may pick them by itself
      if (hasFree && isPremiumChunk(chunk)) continue;
      var label = stripTags(m[1]).trim();
      var urlsPart = m[2].trim();
      var variants = urlsPart.split(/\s+or\s+/i);
      var hls = '';
      var mp4 = '';
      var fallback = '';
      for (var j = 0; j < variants.length; j++) {
        var u = variants[j].trim();
        if (!u) continue;
        if (!fallback) fallback = u;
        if (u.indexOf('.m3u8') !== -1 || u.indexOf(':hls:') !== -1) {
          if (!hls) hls = u;
        } else if (u.indexOf('.mp4') !== -1) {
          if (!mp4) mp4 = u;
        }
      }
      var primary = hls || mp4 || fallback;
      if (primary) {
        result.map[label] = {
          quality: label,
          hls: hls,
          mp4: mp4,
          url: primary
        };
        if (result.qualities.indexOf(label) === -1) {
          result.qualities.push(label);
        }
      }
    }

    result.qualities.sort(function (a, b) {
      var ia = QUALITY_ORDER.indexOf(a);
      var ib = QUALITY_ORDER.indexOf(b);
      if (ia === -1) ia = 99;
      if (ib === -1) ib = 99;
      return ia - ib;
    });

    return result;
  }

  function pickStream(parsedStreams, preferredQuality) {
    if (!parsedStreams || !parsedStreams.map) return null;
    var map = parsedStreams.map;
    var pref = preferredQuality || QUALITY_ORDER[0];
    if (map[pref]) return map[pref];

    var startIdx = QUALITY_ORDER.indexOf(pref);
    if (startIdx < 0) startIdx = 0;

    var i;
    for (i = startIdx; i < QUALITY_ORDER.length; i++) {
      if (map[QUALITY_ORDER[i]]) return map[QUALITY_ORDER[i]];
    }
    for (i = 0; i < QUALITY_ORDER.length; i++) {
      if (map[QUALITY_ORDER[i]]) return map[QUALITY_ORDER[i]];
    }
    if (parsedStreams.qualities && parsedStreams.qualities.length) {
      return map[parsedStreams.qualities[0]];
    }
    return null;
  }

  function parseSubtitles(rawSubtitle) {
    var list = [];
    if (!rawSubtitle || typeof rawSubtitle !== 'string') return list;
    var parts = rawSubtitle.split(',');
    for (var i = 0; i < parts.length; i++) {
      var chunk = parts[i].trim();
      if (!chunk) continue;
      var m = chunk.match(/^\[([^\]]+)\](.+)$/);
      if (!m) continue;
      var label = m[1].trim();
      var url = m[2].trim();
      if (url && (url.indexOf('http://') === 0 || url.indexOf('https://') === 0)) {
        list.push({ label: label, url: url });
      }
    }
    return list;
  }

  function extractAttr(tag, attrName) {
    if (!tag) return '';
    var re = new RegExp(attrName + '\\s*=\\s*"([^"]*)"', 'i');
    var m = tag.match(re);
    if (m) return decodeHtmlEntities(m[1]);
    var re2 = new RegExp(attrName + "\\s*=\\s*'([^']*)'", 'i');
    var m2 = tag.match(re2);
    return m2 ? decodeHtmlEntities(m2[1]) : '';
  }

  function parseCatalogHtml(html, baseUrl) {
    var items = [];
    var currentPage = 1;
    var totalPages = 1;
    var hasNext = false;

    if (!html || typeof html !== 'string') {
      return { items: items, currentPage: currentPage, totalPages: totalPages, hasNext: hasNext };
    }

    var base = normalizeMirrorUrl(baseUrl || DEFAULT_MIRROR);
    var marker = '<div class="b-content__inline_item"';
    var pos = html.indexOf(marker);
    var seenIds = {};

    while (pos !== -1) {
      var nextPos = html.indexOf(marker, pos + marker.length);
      var block = nextPos !== -1 ? html.slice(pos, nextPos) : html.slice(pos, pos + 2500);
      var endContainer = block.indexOf('<div class="b-navigation">');
      if (endContainer !== -1) block = block.slice(0, endContainer);

      var openTagEnd = block.indexOf('>');
      var openTag = openTagEnd !== -1 ? block.slice(0, openTagEnd + 1) : '';
      var id = extractAttr(openTag, 'data-id');
      var rawUrl = extractAttr(openTag, 'data-url');

      if (!rawUrl) {
        var hrefMatch = block.match(/<a[^>]+href="([^"]+)"/i);
        if (hrefMatch) rawUrl = decodeHtmlEntities(hrefMatch[1]);
      }

      var linkIdx = block.indexOf('<div class="b-content__inline_item-link">');
      var linkBlock = linkIdx !== -1 ? block.slice(linkIdx) : block;
      var titleMatch = linkBlock.match(/<a[^>]*>([\s\S]*?)<\/a>/i);
      var title = titleMatch ? stripTags(titleMatch[1]) : '';

      var infoMatch = linkBlock.match(/<div>([\s\S]*?)<\/div>/i);
      var info = infoMatch ? stripTags(infoMatch[1]) : '';

      var imgMatch = block.match(/<img[^>]+src="([^"]+)"/i);
      var poster = imgMatch ? resolveUrl(decodeHtmlEntities(imgMatch[1]), base) : '';

      var entityMatch = block.match(/<i class="entity">([\s\S]*?)<\/i>/i);
      var entity = entityMatch ? stripTags(entityMatch[1]) : '';

      var statusMatch = block.match(/<span class="info">([\s\S]*?)<\/span>/i);
      var status = statusMatch ? stripTags(statusMatch[1]) : '';

      var yearMatch = info.match(/(19\d{2}|20\d{2})/) || String(rawUrl || '').match(/-(19\d{2}|20\d{2})(?:-|\.)/);
      var year = yearMatch ? parseInt(yearMatch[1], 10) : null;

      var fullUrl = resolveUrl(rawUrl, base);
      var dedupKey = id || fullUrl;

      if (title && fullUrl && !seenIds[dedupKey]) {
        seenIds[dedupKey] = true;
        items.push({
          id: id || '',
          url: fullUrl,
          title: title,
          poster: poster,
          info: info,
          year: year,
          entity: entity,
          status: status
        });
      }

      pos = nextPos;
    }

    var navMatch = html.match(/<div class="b-navigation">([\s\S]*?)<\/div>/i);
    if (navMatch) {
      var navHtml = navMatch[1];
      var curMatch = navHtml.match(/<span>(\d+)<\/span>/i);
      if (curMatch) {
        currentPage = parseInt(curMatch[1], 10) || 1;
      }
      var pageRe = /\/page\/(\d+)\//g;
      var pm;
      while ((pm = pageRe.exec(navHtml)) !== null) {
        var pn = parseInt(pm[1], 10);
        if (pn > totalPages) totalPages = pn;
      }
      if (currentPage > totalPages) totalPages = currentPage;
      hasNext = navHtml.indexOf('b-navigation__next') !== -1 &&
        navHtml.indexOf('<span class="no-page"><span class="b-navigation__next') === -1;
      if (!hasNext && currentPage < totalPages) {
        hasNext = true;
      }
    }

    return {
      items: items,
      currentPage: currentPage,
      totalPages: totalPages,
      hasNext: hasNext
    };
  }

  function parseQuickSearchHtml(html, baseUrl) {
    var items = [];
    if (!html || typeof html !== 'string') return items;
    var base = normalizeMirrorUrl(baseUrl || DEFAULT_MIRROR);
    var liRe = /<li>\s*<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>\s*<\/li>/gi;
    var m;
    while ((m = liRe.exec(html)) !== null) {
      var href = resolveUrl(decodeHtmlEntities(m[1]), base);
      var inner = m[2];
      var entyMatch = inner.match(/<span class="enty">([\s\S]*?)<\/span>/i);
      var title = entyMatch ? stripTags(entyMatch[1]) : stripTags(inner);
      var cleanAll = stripTags(inner);
      var yearMatch = cleanAll.match(/(19\d{2}|20\d{2})/);
      var idMatch = href.match(/\/(\d+)-/);
      if (title && href) {
        items.push({
          id: idMatch ? idMatch[1] : '',
          url: href,
          title: title,
          poster: '',
          info: cleanAll,
          year: yearMatch ? parseInt(yearMatch[1], 10) : null,
          entity: '',
          status: ''
        });
      }
    }
    return items;
  }

  function parseSeasonsAndEpisodesHtml(seasonsHtml, episodesHtml) {
    var seasons = [];
    var episodesBySeason = {};
    var i, m;

    if (seasonsHtml) {
      var sRe = /<(?:li|a)[^>]*class="[^"]*b-simple_season__item[^"]*"[^>]*>([\s\S]*?)<\/(?:li|a)>/gi;
      while ((m = sRe.exec(seasonsHtml)) !== null) {
        var tag = m[0];
        var sid = extractAttr(tag, 'data-tab_id');
        var label = stripTags(m[1]);
        if (sid) {
          seasons.push({
            id: String(sid),
            title: label || ('Сезон ' + sid),
            active: tag.indexOf('active') !== -1
          });
        }
      }
    }

    if (episodesHtml) {
      var eRe = /<(?:li|a)[^>]*class="[^"]*b-simple_episode__item[^"]*"[^>]*>([\s\S]*?)<\/(?:li|a)>/gi;
      while ((m = eRe.exec(episodesHtml)) !== null) {
        var etag = m[0];
        var seasonId = extractAttr(etag, 'data-season_id');
        var epId = extractAttr(etag, 'data-episode_id');
        var epTitle = stripTags(m[1]);
        if (seasonId && epId) {
          var sKey = String(seasonId);
          if (!episodesBySeason[sKey]) episodesBySeason[sKey] = [];
          episodesBySeason[sKey].push({
            season: sKey,
            episode: String(epId),
            title: epTitle || ('Серия ' + epId)
          });
        }
      }
    }

    if (!seasons.length) {
      var keys = [];
      for (var k in episodesBySeason) {
        if (Object.prototype.hasOwnProperty.call(episodesBySeason, k)) {
          keys.push(k);
        }
      }
      keys.sort(function (a, b) {
        return (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0);
      });
      for (i = 0; i < keys.length; i++) {
        seasons.push({
          id: keys[i],
          title: 'Сезон ' + keys[i],
          active: i === 0
        });
      }
    }

    return {
      seasons: seasons,
      episodesBySeason: episodesBySeason
    };
  }

  function extractInitCdnJson(callStr) {
    if (!callStr) return null;
    var firstBrace = callStr.indexOf('{');
    var lastBrace = callStr.lastIndexOf('}');
    if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) return null;
    var jsonStr = callStr.slice(firstBrace, lastBrace + 1);
    try {
      return JSON.parse(jsonStr);
    } catch (e) {
      return null;
    }
  }

  function parseDetailPageHtml(html, pageUrl, baseUrl) {
    var base = normalizeMirrorUrl(baseUrl || DEFAULT_MIRROR);
    var detail = {
      id: '',
      url: resolveUrl(pageUrl || '', base),
      title: '',
      original: '',
      poster: '',
      description: '',
      year: null,
      favs: '',
      isSeries: false,
      restricted: false,
      translators: [],
      defaultTranslatorId: '',
      initialStreams: null,
      initialSubtitles: [],
      seasons: [],
      episodesBySeason: {}
    };

    if (!html || typeof html !== 'string') return detail;

    detail.restricted = html.indexOf('b-player__restricted') !== -1;

    var titleMatch = html.match(/<div class="b-post__title">[\s\S]*?<h1[^>]*>([\s\S]*?)<\/h1>/i);
    if (titleMatch) detail.title = stripTags(titleMatch[1]);

    var origMatch = html.match(/<div class="b-post__origtitle"[^>]*>([\s\S]*?)<\/div>/i);
    if (origMatch) detail.original = stripTags(origMatch[1]);

    var descMatch = html.match(/<div class="b-post__description_text">([\s\S]*?)<\/div>/i);
    if (descMatch) detail.description = stripTags(descMatch[1]);

    var posterBox = html.match(/<div class="b-sidecover">([\s\S]*?)<\/div>/i);
    if (posterBox) {
      var pImg = posterBox[1].match(/<img[^>]+src="([^"]+)"/i);
      if (pImg) detail.poster = resolveUrl(decodeHtmlEntities(pImg[1]), base);
    }

    var favsMatch = html.match(/id="ctrl_favs"[^>]*value="([^"]+)"/i) ||
      html.match(/value="([^"]+)"[^>]*id="ctrl_favs"/i);
    if (favsMatch) detail.favs = decodeHtmlEntities(favsMatch[1]);

    var yearTableMatch = html.match(/Дата выхода[\s\S]{0,250}?(19\d{2}|20\d{2})/i);
    if (yearTableMatch) {
      detail.year = parseInt(yearTableMatch[1], 10);
    } else if (pageUrl) {
      var yUrl = String(pageUrl).match(/-(19\d{2}|20\d{2})(?:-|\.html)/);
      if (yUrl) detail.year = parseInt(yUrl[1], 10);
    }

    var trUl = html.match(/<ul[^>]+id="translators-list"[^>]*>([\s\S]*?)<\/ul>/i);
    if (trUl) {
      var trRe = /<(?:li|a)[^>]*data-translator_id="(\d+)"[^>]*>([\s\S]*?)<\/(?:li|a)>/gi;
      var tm;
      var seenTr = {};
      while ((tm = trRe.exec(trUl[1])) !== null) {
        var trTag = tm[0];
        var trId = tm[1];
        if (seenTr[trId]) continue;
        seenTr[trId] = true;
        var trName = extractAttr(trTag, 'title') || stripTags(tm[2]);
        detail.translators.push({
          id: String(trId),
          name: trName || ('Озвучка #' + trId),
          is_camrip: extractAttr(trTag, 'data-camrip') || '0',
          is_ads: extractAttr(trTag, 'data-ads') || '0',
          is_director: extractAttr(trTag, 'data-director') || '0',
          active: trTag.indexOf('active') !== -1
        });
      }
    }

    var seriesInit = html.match(/sof\.tv\.initCDNSeriesEvents\(([\s\S]*?)\);/);
    var movieInit = html.match(/sof\.tv\.initCDNMoviesEvents\(([\s\S]*?)\);/);

    if (seriesInit) {
      detail.isSeries = true;
      var sArgs = seriesInit[1].match(/^\s*(\d+)\s*,\s*(\d+)/);
      if (sArgs) {
        detail.id = sArgs[1];
        detail.defaultTranslatorId = sArgs[2];
      }
      var sJson = extractInitCdnJson(seriesInit[1]);
      if (sJson) {
        if (sJson.url && typeof sJson.url === 'string') {
          detail.initialStreams = parseStreams(sJson.url);
        }
        if (sJson.subtitle && typeof sJson.subtitle === 'string') {
          detail.initialSubtitles = parseSubtitles(sJson.subtitle);
        }
      }
    } else if (movieInit) {
      detail.isSeries = false;
      var mArgs = movieInit[1].match(/^\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
      if (mArgs) {
        detail.id = mArgs[1];
        detail.defaultTranslatorId = mArgs[2];
      }
      var mJson = extractInitCdnJson(movieInit[1]);
      if (mJson) {
        if (mJson.url && typeof mJson.url === 'string') {
          detail.initialStreams = parseStreams(mJson.url);
        }
        if (mJson.subtitle && typeof mJson.subtitle === 'string') {
          detail.initialSubtitles = parseSubtitles(mJson.subtitle);
        }
      }
    }

    if (!detail.id && pageUrl) {
      var idFromUrl = String(pageUrl).match(/\/(\d+)-/);
      if (idFromUrl) detail.id = idFromUrl[1];
    }

    if (!detail.translators.length && detail.defaultTranslatorId) {
      detail.translators.push({
        id: String(detail.defaultTranslatorId),
        name: 'Оригинальная / По умолчанию',
        is_camrip: '0',
        is_ads: '0',
        is_director: '0',
        active: true
      });
    } else if (!detail.defaultTranslatorId && detail.translators.length) {
      detail.defaultTranslatorId = detail.translators[0].id;
    }

    var seasonsBlock = html.match(/<ul[^>]+id="simple-seasons-tabs"[^>]*>([\s\S]*?)<\/ul>/i);
    var episodesBlock = html.match(/<div[^>]+id="simple-episodes-tabs"[^>]*>([\s\S]*?)<\/div>/i);
    if (seasonsBlock || episodesBlock) {
      detail.isSeries = true;
      var parsedSE = parseSeasonsAndEpisodesHtml(
        seasonsBlock ? seasonsBlock[1] : '',
        episodesBlock ? episodesBlock[1] : ''
      );
      detail.seasons = parsedSE.seasons;
      detail.episodesBySeason = parsedSE.episodesBySeason;
    }

    return detail;
  }

  function rankSearchMatches(items, query, year, originalTitle) {
    if (!items || !items.length) return [];
    var qNorm = normalizeText(query);
    var origNorm = normalizeText(originalTitle);
    var targetYear = year ? parseInt(year, 10) : null;

    var scored = [];
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      var score = 0;
      var tNorm = normalizeText(item.title);
      var iNorm = normalizeText(item.info);

      var queries = [];
      if (qNorm) queries.push(qNorm);
      if (origNorm && origNorm !== qNorm) queries.push(origNorm);

      for (var q = 0; q < queries.length; q++) {
        var needle = queries[q];
        if (!needle) continue;
        if (tNorm === needle) {
          score += 100;
        } else if (tNorm.indexOf(needle) === 0) {
          score += 60;
        } else if (tNorm.indexOf(needle) !== -1 || needle.indexOf(tNorm) !== -1) {
          score += 35;
        } else if (iNorm.indexOf(needle) !== -1) {
          score += 20;
        } else {
          var tokens = needle.split(' ');
          var matched = 0;
          for (var tk = 0; tk < tokens.length; tk++) {
            if (tokens[tk].length >= 2 && (tNorm.indexOf(tokens[tk]) !== -1 || iNorm.indexOf(tokens[tk]) !== -1)) {
              matched++;
            }
          }
          if (tokens.length) {
            score += Math.round((matched / tokens.length) * 40);
          }
        }
      }

      if (targetYear && item.year) {
        if (item.year === targetYear) score += 25;
        else if (Math.abs(item.year - targetYear) === 1) score += 10;
      }

      scored.push({ item: item, score: score, index: i });
    }

    scored.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return a.index - b.index;
    });

    var out = [];
    for (var j = 0; j < scored.length; j++) {
      out.push(scored[j].item);
    }
    return out;
  }

  function buildCatalogPageUrl(baseUrl, categoryPath, page) {
    var base = normalizeMirrorUrl(baseUrl || DEFAULT_MIRROR);
    var path = categoryPath || '/';
    if (path.charAt(0) !== '/') path = '/' + path;
    if (path.charAt(path.length - 1) !== '/') path += '/';
    var p = page && page > 1 ? parseInt(page, 10) : 1;
    if (p > 1) {
      return base + path + 'page/' + p + '/';
    }
    return base + path;
  }

  function buildSearchPageUrl(baseUrl, query, page) {
    var base = normalizeMirrorUrl(baseUrl || DEFAULT_MIRROR);
    var url = base + '/search/?do=search&subaction=search&q=' + encodeURIComponent(query || '');
    if (page && page > 1) {
      url += '&page=' + encodeURIComponent(page);
    }
    return url;
  }

  function buildQuickSearchUrl(baseUrl, query) {
    var base = normalizeMirrorUrl(baseUrl || DEFAULT_MIRROR);
    return base + '/engine/ajax/search.php?q=' + encodeURIComponent(query || '');
  }

  function buildAjaxCdnUrl(baseUrl) {
    var base = normalizeMirrorUrl(baseUrl || DEFAULT_MIRROR);
    return base + '/ajax/get_cdn_series/?t=' + (new Date().getTime());
  }

  function encodeFormData(obj) {
    var pairs = [];
    for (var key in obj) {
      if (Object.prototype.hasOwnProperty.call(obj, key) && obj[key] !== undefined && obj[key] !== null) {
        pairs.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(obj[key])));
      }
    }
    return pairs.join('&');
  }

  // Export pure helpers for Node automated verification
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      PLUGIN_ID: PLUGIN_ID,
      PLUGIN_NAME: PLUGIN_NAME,
      PLUGIN_VERSION: PLUGIN_VERSION,
      DEFAULT_MIRROR: DEFAULT_MIRROR,
      MIRROR_PRESETS: MIRROR_PRESETS,
      QUALITY_ORDER: QUALITY_ORDER,
      CATEGORIES: CATEGORIES,
      escapeHtml: escapeHtml,
      decodeHtmlEntities: decodeHtmlEntities,
      stripTags: stripTags,
      normalizeText: normalizeText,
      normalizeMirrorUrl: normalizeMirrorUrl,
      resolveUrl: resolveUrl,
      applyProxyUrl: applyProxyUrl,
      base64EncodeAscii: base64EncodeAscii,
      base64DecodeUtf8: base64DecodeUtf8,
      clearTrash: clearTrash,
      parseStreams: parseStreams,
      pickStream: pickStream,
      parseSubtitles: parseSubtitles,
      parseCatalogHtml: parseCatalogHtml,
      parseQuickSearchHtml: parseQuickSearchHtml,
      parseSeasonsAndEpisodesHtml: parseSeasonsAndEpisodesHtml,
      parseDetailPageHtml: parseDetailPageHtml,
      rankSearchMatches: rankSearchMatches,
      buildCatalogPageUrl: buildCatalogPageUrl,
      buildSearchPageUrl: buildSearchPageUrl,
      buildQuickSearchUrl: buildQuickSearchUrl,
      buildAjaxCdnUrl: buildAjaxCdnUrl,
      encodeFormData: encodeFormData
    };
  }

  // Stop here when loaded outside Lampa (e.g. Node test runner)
  if (typeof window === 'undefined' || typeof Lampa === 'undefined' || typeof $ === 'undefined') {
    return;
  }

  // ---------------------------------------------------------------------------
  // Lampa Storage & Settings Helpers
  // ---------------------------------------------------------------------------

  function getPreferredQuality() {
    var saved = Lampa.Storage.get(STORAGE_QUALITY_KEY, '1080p');
    if (QUALITY_ORDER.indexOf(saved) === -1) return QUALITY_ORDER[0];
    return saved;
  }

  function setPreferredQuality(q) {
    if (QUALITY_ORDER.indexOf(q) !== -1) {
      Lampa.Storage.set(STORAGE_QUALITY_KEY, q);
    }
  }

  function getMirror() {
    var saved = Lampa.Storage.get(STORAGE_MIRROR_KEY, DEFAULT_MIRROR);
    return normalizeMirrorUrl(saved || DEFAULT_MIRROR);
  }

  function setMirror(url) {
    Lampa.Storage.set(STORAGE_MIRROR_KEY, normalizeMirrorUrl(url || DEFAULT_MIRROR));
  }

  function getProxy() {
    var saved = Lampa.Storage.get(STORAGE_PROXY_KEY, '');
    if (saved === PROXY_DISABLED_VALUE) return '';
    var trimmed = String(saved || '').trim();
    return trimmed || DEFAULT_PROXY;
  }

  // A proxy in the home network shares its public IP with the TV, so the TV can load video directly
  function isLanProxy(proxy) {
    return /^https?:\/\/(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(String(proxy || ''));
  }

  function setProxy(url) {
    var trimmed = String(url || '').trim();
    if (!trimmed) {
      Lampa.Storage.set(STORAGE_PROXY_KEY, PROXY_DISABLED_VALUE);
    } else {
      Lampa.Storage.set(STORAGE_PROXY_KEY, trimmed);
    }
  }

  function resetProxyToDefault() {
    Lampa.Storage.set(STORAGE_PROXY_KEY, '');
  }

  function getPlayerMode() {
    var m = String(Lampa.Storage.get(STORAGE_PLAYER_MODE_KEY, 'auto') || 'auto');
    if (m !== 'auto' && m !== 'native' && m !== 'hlsjs' && m !== 'mp4') return 'auto';
    return m;
  }

  function setPlayerMode(mode) {
    Lampa.Storage.set(STORAGE_PLAYER_MODE_KEY, mode || 'auto');
  }

  function getPlayerModeLabel(mode) {
    var m = mode || getPlayerMode();
    if (m === 'native') return 'HLS (Нативный плеер ТВ)';
    if (m === 'hlsjs') return 'HLS (hls.js)';
    if (m === 'mp4') return 'MP4 (Прямой файл)';
    return 'Авто (Lampa)';
  }

  function openQualityPicker(onPicked) {
    var current = getPreferredQuality();
    var items = [];
    for (var i = 0; i < QUALITY_ORDER.length; i++) {
      items.push({
        title: QUALITY_ORDER[i],
        quality: QUALITY_ORDER[i],
        selected: QUALITY_ORDER[i] === current
      });
    }
    Lampa.Select.show({
      title: 'Качество по умолчанию',
      items: items,
      onSelect: function (item) {
        setPreferredQuality(item.quality);
        Lampa.Noty.show('Качество ' + PLUGIN_NAME + ': ' + item.quality);
        if (onPicked) onPicked(item.quality);
      },
      onBack: function () {
        Lampa.Controller.toggle('content');
      }
    });
  }

  function openSettingsMenu(onChanged) {
    var currentMirror = getMirror();
    var currentProxy = getProxy();
    var items = [
      {
        title: 'Зеркало: ' + currentMirror,
        subtitle: 'Выбрать из списка или ввести своё',
        action: 'mirror'
      },
      {
        title: 'CORS-прокси: ' + (currentProxy ? (isLanProxy(currentProxy) ? 'Домашний' : currentProxy === DEFAULT_PROXY ? 'Встроенный (Vercel)' : currentProxy) : 'Выключен (нативный режим)'),
        subtitle: 'Включён по умолчанию для браузеров ТВ (Hisense VIDAA и др.)',
        action: 'proxy'
      },
      {
        title: 'Режим плеера: ' + getPlayerModeLabel(),
        subtitle: 'Если пропадает видео или тормозит — переключите между Авто / Нативный / hls.js / MP4',
        action: 'player_mode'
      },
      {
        title: 'Качество: ' + getPreferredQuality(),
        subtitle: 'Предпочитаемое разрешение потока',
        action: 'quality'
      }
    ];

    Lampa.Select.show({
      title: 'Настройки ' + PLUGIN_NAME,
      items: items,
      onSelect: function (item) {
        if (item.action === 'mirror') {
          var mItems = [];
          for (var i = 0; i < MIRROR_PRESETS.length; i++) {
            mItems.push({
              title: MIRROR_PRESETS[i],
              url: MIRROR_PRESETS[i],
              selected: MIRROR_PRESETS[i] === currentMirror
            });
          }
          mItems.push({
            title: 'Ввести свой адрес зеркала…',
            custom: true
          });
          Lampa.Select.show({
            title: 'Выбор зеркала ' + PLUGIN_NAME,
            items: mItems,
            onSelect: function (mItem) {
              if (mItem.custom) {
                Lampa.Input.edit(
                  { title: 'Адрес зеркала (например https://rezka.ag)', value: currentMirror, free: true, nosave: true },
                  function (val) {
                    var cleaned = String(val || '').trim();
                    if (cleaned) {
                      setMirror(cleaned);
                      Lampa.Noty.show('Зеркало сохранено: ' + getMirror());
                      if (onChanged) onChanged();
                    }
                    Lampa.Controller.toggle('content');
                  }
                );
              } else {
                setMirror(mItem.url);
                Lampa.Noty.show('Зеркало: ' + getMirror());
                if (onChanged) onChanged();
                Lampa.Controller.toggle('content');
              }
            },
            onBack: function () {
              Lampa.Controller.toggle('content');
            }
          });
        } else if (item.action === 'proxy') {
          var pItems = [
            {
              title: 'По умолчанию (' + (isLanProxy(DEFAULT_PROXY) ? 'домашний' : 'Vercel') + ' прокси)',
              subtitle: DEFAULT_PROXY,
              mode: 'default',
              selected: currentProxy === DEFAULT_PROXY
            },
            {
              title: 'Выключить (нативный режим)',
              subtitle: 'Прямые запросы без прокси (для Android-приложения)',
              mode: 'off',
              selected: !currentProxy
            },
            {
              title: 'Ввести свой CORS-прокси…',
              mode: 'custom',
              selected: !!currentProxy && currentProxy !== DEFAULT_PROXY
            }
          ];
          Lampa.Select.show({
            title: 'CORS-прокси ' + PLUGIN_NAME,
            items: pItems,
            onSelect: function (pItem) {
              if (pItem.mode === 'default') {
                resetProxyToDefault();
                Lampa.Noty.show('Включён прокси по умолчанию');
                if (onChanged) onChanged();
                Lampa.Controller.toggle('content');
              } else if (pItem.mode === 'off') {
                setProxy('');
                Lampa.Noty.show('CORS-прокси выключен');
                if (onChanged) onChanged();
                Lampa.Controller.toggle('content');
              } else {
                Lampa.Input.edit(
                  {
                    title: 'URL CORS-прокси (например https://.../api/proxy?url=)',
                    value: currentProxy,
                    free: true,
                    nosave: true
                  },
                  function (val) {
                    var cleaned = String(val || '').trim();
                    if (cleaned) {
                      setProxy(cleaned);
                      Lampa.Noty.show('CORS-прокси сохранён');
                      if (onChanged) onChanged();
                    }
                    Lampa.Controller.toggle('content');
                  }
                );
              }
            },
            onBack: function () {
              Lampa.Controller.toggle('content');
            }
          });
        } else if (item.action === 'player_mode') {
          var curMode = getPlayerMode();
          Lampa.Select.show({
            title: 'Режим плеера ' + PLUGIN_NAME,
            items: [
              { title: 'Авто (Lampa)', subtitle: 'Рекомендуется для ТВ (аппаратный HLS)', mode: 'auto', selected: curMode === 'auto' },
              { title: 'HLS (Нативный плеер ТВ)', subtitle: 'Принудительно встроенный декодер ТВ', mode: 'native', selected: curMode === 'native' },
              { title: 'HLS (hls.js)', subtitle: 'Программный HLS-плеер браузера', mode: 'hlsjs', selected: curMode === 'hlsjs' },
              { title: 'MP4 (Прямой файл)', subtitle: 'Если HLS нестабилен на конкретном ТВ', mode: 'mp4', selected: curMode === 'mp4' }
            ],
            onSelect: function (pm) {
              setPlayerMode(pm.mode);
              Lampa.Noty.show('Режим плеера: ' + getPlayerModeLabel(pm.mode));
              if (onChanged) onChanged();
              Lampa.Controller.toggle('content');
            },
            onBack: function () {
              Lampa.Controller.toggle('content');
            }
          });
        } else if (item.action === 'quality') {
          openQualityPicker(function () {
            if (onChanged) onChanged();
            Lampa.Controller.toggle('content');
          });
        }
      },
      onBack: function () {
        Lampa.Controller.toggle('content');
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Network Layer (Lampa.Reguest with optional CORS proxy)
  // ---------------------------------------------------------------------------

  function isAnubisHtml(text) {
    return typeof text === 'string' && text.indexOf('anubis_challenge') !== -1;
  }

  // On Android the WebView blocks cross-origin requests, so use Lampa's native channel
  function sendRequest(network, url, onSuccess, onError, body, params) {
    var isAndroid = Lampa.Platform && typeof Lampa.Platform.is === 'function' && Lampa.Platform.is('android');
    var method = isAndroid && typeof network['native'] === 'function' ? 'native' : 'silent';
    network[method](url, onSuccess, onError, body, params);
  }

  function requestText(network, url, onSuccess, onError) {
    var finalUrl = applyProxyUrl(url, getProxy());
    sendRequest(
      network,
      finalUrl,
      function (data) {
        var text = typeof data === 'string' ? data : '';
        if (isAnubisHtml(text)) {
          onError('Защита Anubis на rezka.ag. На Android/TV включите нативную сеть Lampa, в браузере укажите CORS-прокси или другое зеркало в настройках.');
          return;
        }
        onSuccess(text);
      },
      function (a, c) {
        var msg = network.errorDecode ? network.errorDecode(a, c) : 'Ошибка сети';
        onError(msg);
      },
      false,
      {
        dataType: 'text'
      }
    );
  }

  function postAjaxCdn(network, params, onSuccess, onError) {
    var mirror = getMirror();
    var rawUrl = buildAjaxCdnUrl(mirror);
    var finalUrl = applyProxyUrl(rawUrl, getProxy());
    var body = encodeFormData(params);

    sendRequest(
      network,
      finalUrl,
      function (data) {
        if (typeof data === 'string') {
          if (isAnubisHtml(data)) {
            onError('Защита Anubis на rezka.ag. Попробуйте другое зеркало или CORS-прокси.');
            return;
          }
          try {
            data = JSON.parse(data);
          } catch (e) {
            onError('Некорректный ответ сервера rezka.ag');
            return;
          }
        }
        if (!data || typeof data !== 'object') {
          onError('Пустой ответ сервера rezka.ag');
          return;
        }
        onSuccess(data);
      },
      function (a, c) {
        var msg = network.errorDecode ? network.errorDecode(a, c) : 'Ошибка AJAX-запроса';
        onError(msg);
      },
      body,
      {
        dataType: 'text',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'X-Requested-With': 'XMLHttpRequest'
        }
      }
    );
  }

  // ---------------------------------------------------------------------------
  // Styles
  // ---------------------------------------------------------------------------

  function injectStyles() {
    if ($('#rezka-ag-plugin-styles').length) return;
    var css =
      '.rzk-wrap{padding:1.2em 1.5em 2.5em;}' +
      '.rzk-bar{display:flex;flex-wrap:wrap;align-items:center;margin-bottom:1em;}' +
      '.rzk-bar>*{margin:0 0.65em 0.65em 0;}' +
      '.rzk-cats{display:flex;flex-wrap:wrap;align-items:center;margin-bottom:1.1em;}' +
      '.rzk-cats>*{margin:0 0.55em 0.55em 0;}' +
      '.rzk-btn{padding:0.55em 1.05em;border-radius:0.5em;background:rgba(255,255,255,0.1);color:#fff;font-size:1.05em;cursor:pointer;transition:transform 0.15s,background 0.15s;}' +
      '.rzk-btn.active{background:rgba(229,9,20,0.45);border:1px solid rgba(255,255,255,0.35);}' +
      '.rzk-btn.focus{background:#fff;color:#000;transform:scale(1.03);}' +
      '.rzk-bar>.rzk-status{margin-left:auto;margin-right:0;opacity:0.75;font-size:0.95em;}' +
      '.rzk-grid{display:flex;flex-wrap:wrap;margin:-0.6em;}' +
      '.rzk-card{width:20%;padding:0.6em;box-sizing:border-box;cursor:pointer;}' +
      '@media (max-width:1200px){.rzk-card{width:25%;}}' +
      '@media (max-width:800px){.rzk-card{width:33.333%;}}' +
      '.rzk-card-inner{border-radius:0.6em;overflow:hidden;background:rgba(255,255,255,0.06);transition:transform 0.18s,box-shadow 0.18s;}' +
      '.rzk-card.focus .rzk-card-inner{transform:scale(1.04);box-shadow:0 0 0 0.2em #fff;}' +
      '.rzk-poster-box{position:relative;padding-bottom:145%;background:rgba(255,255,255,0.08);overflow:hidden;}' +
      '.rzk-poster-box img{position:absolute;top:0;left:0;width:100%;height:100%;object-fit:cover;}' +
      '.rzk-badge{position:absolute;top:0.5em;right:0.5em;padding:0.2em 0.5em;border-radius:0.35em;background:rgba(0,0,0,0.78);color:#fff;font-size:0.8em;}' +
      '.rzk-badge-left{right:auto;left:0.5em;background:rgba(210,35,42,0.88);}' +
      '.rzk-card-meta{padding:0.65em 0.7em 0.8em;}' +
      '.rzk-card-title{font-size:1.0em;font-weight:600;line-height:1.25;max-height:2.5em;overflow:hidden;}' +
      '.rzk-card-sub{font-size:0.82em;opacity:0.7;margin-top:0.3em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' +
      '.rzk-more-wrap{margin-top:1.4em;display:flex;justify-content:center;}' +
      '.rzk-empty{padding:2.5em 1em;text-align:center;opacity:0.8;font-size:1.15em;}' +
      '.rzk-header{display:flex;margin-bottom:1.4em;align-items:flex-start;}' +
      '.rzk-header-poster{margin-right:1.4em;width:11em;flex-shrink:0;border-radius:0.6em;overflow:hidden;background:rgba(255,255,255,0.08);}' +
      '.rzk-header-poster img{width:100%;display:block;}' +
      '.rzk-header-info{flex:1;min-width:0;}' +
      '.rzk-header-title{font-size:1.7em;font-weight:700;line-height:1.2;}' +
      '.rzk-header-orig{font-size:1.05em;opacity:0.72;margin-top:0.25em;}' +
      '.rzk-header-tags{display:flex;flex-wrap:wrap;margin-top:0.65em;}' +
      '.rzk-header-tags>*{margin:0 0.5em 0.5em 0;}' +
      '.rzk-tag{padding:0.25em 0.65em;border-radius:0.35em;background:rgba(255,255,255,0.12);font-size:0.9em;}' +
      '.rzk-header-desc{margin-top:0.8em;line-height:1.45;opacity:0.88;font-size:0.98em;max-height:7.5em;overflow:hidden;}' +
      '.rzk-seasons{display:flex;flex-wrap:wrap;margin-bottom:1em;}' +
      '.rzk-seasons>*{margin:0 0.55em 0.55em 0;}' +
      '.rzk-episodes{display:flex;flex-direction:column;}' +
      '.rzk-episodes>*{margin-bottom:0.55em;}' +
      '.rzk-ep{display:flex;align-items:center;justify-content:space-between;padding:0.85em 1.1em;border-radius:0.55em;background:rgba(255,255,255,0.08);cursor:pointer;transition:background 0.15s,transform 0.15s;}' +
      '.rzk-ep.focus{background:#fff;color:#000;transform:scale(1.01);}' +
      '.rzk-ep-main{flex:1;min-width:0;}' +
      '.rzk-ep-title{font-size:1.08em;font-weight:600;}' +
      '.rzk-ep-sub{font-size:0.86em;opacity:0.72;margin-top:0.2em;}' +
      '.rzk-ep-right{display:flex;align-items:center;flex-shrink:0;}' +
      '.rzk-ep-right>*{margin-left:0.6em;}' +
      '.rzk-ep-time{margin-top:0.45em;}';

    $('head').append('<style id="rezka-ag-plugin-styles">' + css + '</style>');
  }

  // ---------------------------------------------------------------------------
  // Catalog Component (Sidebar Menu -> Rezka.ag)
  // ---------------------------------------------------------------------------

  function RezkaCatalogComponent(object) {
    var network = new Lampa.Reguest();
    var scroll = new Lampa.Scroll({ mask: true, over: true });
    var wrap = $('<div class="rzk-wrap"></div>');
    var catsBar = $('<div class="rzk-cats"></div>');
    var bar = $('<div class="rzk-bar"></div>');
    var grid = $('<div class="rzk-grid"></div>');
    var moreWrap = $('<div class="rzk-more-wrap"></div>');
    var emptyBox = $('<div class="rzk-empty" style="display:none;"></div>');

    var activeCategory = CATEGORIES[0];
    var currentPage = 1;
    var totalPages = 1;
    var hasNext = false;
    var searchQuery = '';
    var loading = false;
    var destroyed = false;
    var lastFocused = null;

    wrap.append(catsBar);
    wrap.append(bar);
    wrap.append(emptyBox);
    wrap.append(grid);
    wrap.append(moreWrap);
    scroll.append(wrap);
    // Limit the scroll area to the screen, otherwise the list never scrolls
    scroll.minus();

    function setFocusCollection() {
      Lampa.Controller.collectionSet(scroll.render());
      Lampa.Controller.collectionFocus(lastFocused || false, scroll.render());
    }

    function setLoader(state) {
      if (object && object.activity && typeof object.activity.loader === 'function') {
        object.activity.loader(state);
      }
    }

    function renderCategories() {
      catsBar.empty();
      for (var i = 0; i < CATEGORIES.length; i++) {
        (function (cat) {
          var cls = 'rzk-btn selector' + (!searchQuery && activeCategory.id === cat.id ? ' active' : '');
          var btn = $('<div class="' + cls + '">' + escapeHtml(cat.title) + '</div>');
          btn.on('hover:focus', function (e) {
            lastFocused = e.target;
            scroll.update(btn, true);
          });
          btn.on('hover:enter', function () {
            searchQuery = '';
            activeCategory = cat;
            loadCatalog(1, false);
          });
          catsBar.append(btn);
        })(CATEGORIES[i]);
      }
    }

    function renderBar() {
      bar.empty();

      var searchBtn = $('<div class="rzk-btn selector">Поиск</div>');
      searchBtn.on('hover:focus', function (e) {
        lastFocused = e.target;
        scroll.update(searchBtn, true);
      });
      searchBtn.on('hover:enter', function () {
        Lampa.Input.edit(
          { title: 'Поиск на ' + PLUGIN_NAME, value: searchQuery, free: true, nosave: true },
          function (value) {
            var q = String(value || '').trim();
            if (!q) {
              Lampa.Controller.toggle('content');
              return;
            }
            searchQuery = q;
            loadSearch(q, 1, false);
          }
        );
      });
      bar.append(searchBtn);

      if (searchQuery) {
        var clearBtn = $('<div class="rzk-btn selector">Сбросить поиск</div>');
        clearBtn.on('hover:focus', function (e) {
          lastFocused = e.target;
          scroll.update(clearBtn, true);
        });
        clearBtn.on('hover:enter', function () {
          searchQuery = '';
          loadCatalog(1, false);
        });
        bar.append(clearBtn);
      }

      var qualBtn = $('<div class="rzk-btn selector">Качество: ' + escapeHtml(getPreferredQuality()) + '</div>');
      qualBtn.on('hover:focus', function (e) {
        lastFocused = e.target;
        scroll.update(qualBtn, true);
      });
      qualBtn.on('hover:enter', function () {
        openQualityPicker(function () {
          renderBar();
          Lampa.Controller.toggle('content');
        });
      });
      bar.append(qualBtn);

      var cfgBtn = $('<div class="rzk-btn selector">Настройки</div>');
      cfgBtn.on('hover:focus', function (e) {
        lastFocused = e.target;
        scroll.update(cfgBtn, true);
      });
      cfgBtn.on('hover:enter', function () {
        openSettingsMenu(function () {
          renderBar();
          if (searchQuery) loadSearch(searchQuery, 1, false);
          else loadCatalog(1, false);
        });
      });
      bar.append(cfgBtn);

      var statusText = searchQuery
        ? 'Поиск: «' + searchQuery + '» • стр. ' + currentPage
        : activeCategory.title + ' • стр. ' + currentPage + (totalPages > 1 ? ' / ' + totalPages : '');
      bar.append($('<div class="rzk-status">' + escapeHtml(statusText) + '</div>'));
    }

    function appendCards(items) {
      for (var i = 0; i < items.length; i++) {
        (function (item) {
          var badgeRight = item.year ? '<div class="rzk-badge">' + escapeHtml(item.year) + '</div>' : '';
          var badgeLeft = item.entity ? '<div class="rzk-badge rzk-badge-left">' + escapeHtml(item.entity) + '</div>' : '';
          var sub = item.status || item.info || '';

          var card = $(
            '<div class="rzk-card selector">' +
              '<div class="rzk-card-inner">' +
                '<div class="rzk-poster-box">' +
                  (item.poster ? '<img src="' + escapeHtml(item.poster) + '" alt="" />' : '') +
                  badgeLeft +
                  badgeRight +
                '</div>' +
                '<div class="rzk-card-meta">' +
                  '<div class="rzk-card-title">' + escapeHtml(item.title) + '</div>' +
                  '<div class="rzk-card-sub">' + escapeHtml(sub) + '</div>' +
                '</div>' +
              '</div>' +
            '</div>'
          );

          card.on('hover:focus', function (e) {
            lastFocused = e.target;
            scroll.update(card, true);
          });

          card.on('hover:enter', function () {
            Lampa.Activity.push({
              url: '',
              title: item.title || PLUGIN_NAME,
              component: 'rezka_ag_detail',
              rezka_url: item.url,
              rezka_preview: item,
              page: 1
            });
          });

          grid.append(card);
        })(items[i]);
      }
    }

    function renderMoreButton() {
      moreWrap.empty();
      if (!hasNext) return;

      var moreBtn = $('<div class="rzk-btn selector">Загрузить ещё (стр. ' + (currentPage + 1) + ')</div>');
      moreBtn.on('hover:focus', function (e) {
        lastFocused = e.target;
        scroll.update(moreBtn, true);
      });
      moreBtn.on('hover:enter', function () {
        if (searchQuery) {
          loadSearch(searchQuery, currentPage + 1, true);
        } else {
          loadCatalog(currentPage + 1, true);
        }
      });
      moreWrap.append(moreBtn);
    }

    function loadCatalog(page, append) {
      if (loading || destroyed) return;
      loading = true;
      setLoader(true);
      emptyBox.hide();

      var mirror = getMirror();
      var url = buildCatalogPageUrl(mirror, activeCategory.path, page);

      requestText(
        network,
        url,
        function (html) {
          if (destroyed) return;
          loading = false;
          setLoader(false);

          var parsed = parseCatalogHtml(html, mirror);
          currentPage = page;
          totalPages = parsed.totalPages || page;
          hasNext = parsed.hasNext;

          if (!append) {
            grid.empty();
            lastFocused = null;
          }

          renderCategories();
          renderBar();

          if (!parsed.items.length && !append) {
            emptyBox.text('Каталог пуст или не удалось разобрать страницу ' + mirror).show();
          } else {
            appendCards(parsed.items);
          }

          renderMoreButton();
          setFocusCollection();
        },
        function (errMsg) {
          if (destroyed) return;
          loading = false;
          setLoader(false);
          renderCategories();
          renderBar();
          if (!append) {
            grid.empty();
            emptyBox.text('Не удалось загрузить каталог: ' + errMsg).show();
          }
          Lampa.Noty.show(PLUGIN_NAME + ': ' + errMsg);
          setFocusCollection();
        }
      );
    }

    function loadSearch(query, page, append) {
      if (loading || destroyed) return;
      loading = true;
      setLoader(true);
      emptyBox.hide();

      var mirror = getMirror();
      var url = buildSearchPageUrl(mirror, query, page);

      requestText(
        network,
        url,
        function (html) {
          if (destroyed) return;
          loading = false;
          setLoader(false);

          var parsed = parseCatalogHtml(html, mirror);
          currentPage = page;
          totalPages = parsed.totalPages || page;
          hasNext = parsed.hasNext;

          if (!append) {
            grid.empty();
            lastFocused = null;
          }

          renderCategories();
          renderBar();

          if (!parsed.items.length && !append) {
            emptyBox.text('По запросу «' + query + '» ничего не найдено.').show();
          } else {
            appendCards(parsed.items);
          }

          renderMoreButton();
          setFocusCollection();
        },
        function (errMsg) {
          if (destroyed) return;
          loading = false;
          setLoader(false);
          renderCategories();
          renderBar();
          if (!append) {
            grid.empty();
            emptyBox.text('Ошибка поиска: ' + errMsg).show();
          }
          Lampa.Noty.show(PLUGIN_NAME + ': ' + errMsg);
          setFocusCollection();
        }
      );
    }

    this.create = function () {
      renderCategories();
      renderBar();
      loadCatalog(1, false);
      return this.render();
    };

    this.start = function () {
      Lampa.Controller.add('content', {
        toggle: function () {
          setFocusCollection();
        },
        left: function () {
          if (Navigator.canmove('left')) Navigator.move('left');
          else Lampa.Controller.toggle('menu');
        },
        right: function () {
          Navigator.move('right');
        },
        up: function () {
          if (Navigator.canmove('up')) Navigator.move('up');
          else Lampa.Controller.toggle('head');
        },
        down: function () {
          Navigator.move('down');
        },
        back: function () {
          Lampa.Activity.backward();
        }
      });

      Lampa.Controller.toggle('content');
    };

    this.pause = function () {};
    this.stop = function () {};

    this.render = function () {
      return scroll.render();
    };

    this.destroy = function () {
      destroyed = true;
      network.clear();
      scroll.destroy();
      wrap.remove();
    };
  }

  // ---------------------------------------------------------------------------
  // Detail & Player Component (Movies & Series, Translators, Seasons, Subtitles)
  // ---------------------------------------------------------------------------

  function RezkaDetailComponent(object) {
    var network = new Lampa.Reguest();
    var scroll = new Lampa.Scroll({ mask: true, over: true });
    var wrap = $('<div class="rzk-wrap"></div>');
    var bar = $('<div class="rzk-bar"></div>');
    var headerBox = $('<div></div>');
    var seasonsBox = $('<div class="rzk-seasons"></div>');
    var episodesBox = $('<div class="rzk-episodes"></div>');
    var emptyBox = $('<div class="rzk-empty" style="display:none;"></div>');

    var detail = null;
    var activeTranslator = null;
    var activeSeasonId = '';
    var searchCandidates = [];
    var destroyed = false;
    var lastFocused = null;
    var streamCache = {};

    wrap.append(bar);
    wrap.append(headerBox);
    wrap.append(seasonsBox);
    wrap.append(episodesBox);
    wrap.append(emptyBox);
    scroll.append(wrap);
    // Limit the scroll area to the screen, otherwise the list never scrolls
    scroll.minus();

    function setFocusCollection() {
      Lampa.Controller.collectionSet(scroll.render());
      Lampa.Controller.collectionFocus(lastFocused || false, scroll.render());
    }

    function setLoader(state) {
      if (object && object.activity && typeof object.activity.loader === 'function') {
        object.activity.loader(state);
      }
    }

    function getTimelineHash(seasonId, episodeId) {
      var idPart = detail ? detail.id : '0';
      var trPart = activeTranslator ? activeTranslator.id : '0';
      var key = PLUGIN_ID + '_' + idPart + '_' + trPart + '_' + (seasonId || 'movie') + '_' + (episodeId || '1');
      if (Lampa.Utils && typeof Lampa.Utils.hash === 'function') {
        return Lampa.Utils.hash(key);
      }
      return key;
    }

    function showRestrictedNotice() {
      Lampa.Noty.show('Видео недоступно в текущем регионе (ограничение rezka.ag). Попробуйте VPN или другое зеркало в настройках.');
    }

    function renderBar() {
      bar.empty();

      if (detail && detail.translators && detail.translators.length > 1) {
        var trTitle = activeTranslator ? activeTranslator.name : 'Выбрать';
        var trBtn = $('<div class="rzk-btn selector">Озвучка: ' + escapeHtml(trTitle) + '</div>');
        trBtn.on('hover:focus', function (e) {
          lastFocused = e.target;
          scroll.update(trBtn, true);
        });
        trBtn.on('hover:enter', function () {
          openTranslatorPicker();
        });
        bar.append(trBtn);
      }

      var qualBtn = $('<div class="rzk-btn selector">Качество: ' + escapeHtml(getPreferredQuality()) + '</div>');
      qualBtn.on('hover:focus', function (e) {
        lastFocused = e.target;
        scroll.update(qualBtn, true);
      });
      qualBtn.on('hover:enter', function () {
        openQualityPicker(function () {
          renderBar();
          Lampa.Controller.toggle('content');
        });
      });
      bar.append(qualBtn);

      if (searchCandidates.length > 1) {
        var altBtn = $('<div class="rzk-btn selector">Другие совпадения (' + searchCandidates.length + ')</div>');
        altBtn.on('hover:focus', function (e) {
          lastFocused = e.target;
          scroll.update(altBtn, true);
        });
        altBtn.on('hover:enter', function () {
          var items = [];
          for (var i = 0; i < searchCandidates.length; i++) {
            var c = searchCandidates[i];
            items.push({
              title: c.title + (c.year ? ' (' + c.year + ')' : ''),
              subtitle: c.info || c.entity || '',
              candidate: c,
              selected: detail && detail.url === c.url
            });
          }
          Lampa.Select.show({
            title: 'Выберите релиз на ' + PLUGIN_NAME,
            items: items,
            onSelect: function (sel) {
              loadDetailPage(sel.candidate.url);
            },
            onBack: function () {
              Lampa.Controller.toggle('content');
            }
          });
        });
        bar.append(altBtn);
      }

      var manualBtn = $('<div class="rzk-btn selector">Поиск вручную</div>');
      manualBtn.on('hover:focus', function (e) {
        lastFocused = e.target;
        scroll.update(manualBtn, true);
      });
      manualBtn.on('hover:enter', function () {
        var defVal = (detail && detail.title) || (object.movie && (object.movie.title || object.movie.name)) || '';
        Lampa.Input.edit(
          { title: 'Поиск на ' + PLUGIN_NAME, value: defVal, free: true, nosave: true },
          function (val) {
            var q = String(val || '').trim();
            if (!q) {
              Lampa.Controller.toggle('content');
              return;
            }
            searchAndOpen(q, null, '');
          }
        );
      });
      bar.append(manualBtn);
    }

    function openTranslatorPicker() {
      if (!detail || !detail.translators.length) return;
      var items = [];
      for (var i = 0; i < detail.translators.length; i++) {
        var tr = detail.translators[i];
        items.push({
          title: tr.name,
          translator: tr,
          selected: activeTranslator && activeTranslator.id === tr.id
        });
      }
      Lampa.Select.show({
        title: 'Выбор озвучки',
        items: items,
        onSelect: function (sel) {
          activeTranslator = sel.translator;
          renderBar();
          if (detail.isSeries) {
            fetchTranslatorEpisodes(activeTranslator);
          } else {
            renderMovieControls();
            Lampa.Controller.toggle('content');
          }
        },
        onBack: function () {
          Lampa.Controller.toggle('content');
        }
      });
    }

    function renderHeader() {
      headerBox.empty();
      if (!detail) return;

      var tags = [];
      if (detail.year) tags.push(String(detail.year));
      tags.push(detail.isSeries ? 'Сериал' : 'Фильм');
      if (activeTranslator && activeTranslator.name) tags.push(activeTranslator.name);
      if (detail.restricted) tags.push('Ограничение по региону');

      var tagsHtml = '';
      for (var i = 0; i < tags.length; i++) {
        tagsHtml += '<div class="rzk-tag">' + escapeHtml(tags[i]) + '</div>';
      }

      var html =
        '<div class="rzk-header">' +
          '<div class="rzk-header-poster">' +
            (detail.poster ? '<img src="' + escapeHtml(detail.poster) + '" alt="" />' : '') +
          '</div>' +
          '<div class="rzk-header-info">' +
            '<div class="rzk-header-title">' + escapeHtml(detail.title || 'Без названия') + '</div>' +
            (detail.original ? '<div class="rzk-header-orig">' + escapeHtml(detail.original) + '</div>' : '') +
            '<div class="rzk-header-tags">' + tagsHtml + '</div>' +
            (detail.description ? '<div class="rzk-header-desc">' + escapeHtml(detail.description) + '</div>' : '') +
          '</div>' +
        '</div>';

      headerBox.append($(html));
    }

    function buildMetaParams(meta, qualityLabel) {
      if (!meta || !meta.id) return '';
      var parts = [
        'mirror=' + encodeURIComponent(meta.mirror || getMirror()),
        'id=' + encodeURIComponent(meta.id),
        'tr=' + encodeURIComponent(meta.tr || ''),
        'act=' + encodeURIComponent(meta.act || 'get_movie'),
        'q=' + encodeURIComponent(qualityLabel || getPreferredQuality())
      ];
      if (meta.s) parts.push('s=' + encodeURIComponent(meta.s));
      if (meta.e) parts.push('e=' + encodeURIComponent(meta.e));
      if (meta.cam && meta.cam !== '0') parts.push('cam=' + encodeURIComponent(meta.cam));
      if (meta.ads && meta.ads !== '0') parts.push('ads=' + encodeURIComponent(meta.ads));
      if (meta.dir && meta.dir !== '0') parts.push('dir=' + encodeURIComponent(meta.dir));
      return parts.join('&');
    }

    function proxyMediaUrl(url, meta, qualityLabel, forceMp4) {
      if (!url) return url;
      var proxy = getProxy();
      if (!proxy || isLanProxy(proxy)) return url;
      var isVercelProxy = proxy.indexOf('/api/proxy?url=') !== -1;
      var isHls = !forceMp4 && (url.indexOf('.m3u8') !== -1 || url.indexOf(':hls:') !== -1);
      var isMp4 = forceMp4 || (!isHls && url.indexOf('.mp4') !== -1);
      var isSub = url.indexOf('.vtt') !== -1 || url.indexOf('.srt') !== -1;

      if (isHls) {
        if (isVercelProxy && meta && meta.id) {
          return proxy.replace('/api/proxy?url=', '/api/hls/play.m3u8?') + buildMetaParams(meta, qualityLabel);
        }
        if (isVercelProxy) {
          return proxy.replace('/api/proxy?url=', '/api/hls/playlist.m3u8?url=') + encodeURIComponent(url);
        }
        return applyProxyUrl(url, proxy);
      }
      if (isMp4) {
        if (isVercelProxy) {
          var mp4Base = proxy.replace('/api/proxy?url=', '/api/hls/video.mp4?url=') + encodeURIComponent(url);
          if (meta && meta.id) mp4Base += '&' + buildMetaParams(meta, qualityLabel);
          return mp4Base;
        }
        return applyProxyUrl(url, proxy);
      }
      if (isSub) {
        if (isVercelProxy) {
          return proxy.replace('/api/proxy?url=', '/api/sub/subs.vtt?url=') + encodeURIComponent(url);
        }
        return applyProxyUrl(url, proxy);
      }
      return url;
    }

    function proxySubtitlesList(subs) {
      if (!subs || !subs.length) return subs;
      var out = [];
      for (var i = 0; i < subs.length; i++) {
        out.push({
          label: subs[i].label,
          url: proxyMediaUrl(subs[i].url, null, null, false)
        });
      }
      return out;
    }

    function pickUrlForMode(entry) {
      if (!entry) return '';
      var mode = getPlayerMode();
      if (mode === 'mp4' && entry.mp4) return entry.mp4;
      return entry.hls || entry.url || entry.mp4 || '';
    }

    function applyPlayerModeOptions(playObj) {
      var mode = getPlayerMode();
      playObj.hls_manifest_timeout = 20000;
      if (mode === 'hlsjs') {
        playObj.hls_type = 'hlsjs';
      } else if (mode === 'native') {
        playObj.hls_type = 'native';
      }
      return playObj;
    }

    function buildQualityMapForPlayer(parsedStreams, meta) {
      var qMap = {};
      var mode = getPlayerMode();
      var forceMp4 = mode === 'mp4';
      if (!parsedStreams || !parsedStreams.qualities) return qMap;
      for (var i = 0; i < parsedStreams.qualities.length; i++) {
        var q = parsedStreams.qualities[i];
        var entry = parsedStreams.map[q];
        if (entry) {
          var raw = pickUrlForMode(entry);
          if (raw) {
            qMap[q] = proxyMediaUrl(raw, meta, q, forceMp4 && !!entry.mp4);
          }
        }
      }
      return qMap;
    }

    function launchPlayer(title, parsedStreams, subtitles, timelineHash, forcedQuality, playlistItems, meta) {
      var chosen = pickStream(parsedStreams, forcedQuality || getPreferredQuality());
      if (!chosen || !chosen.url) {
        if (detail && detail.restricted) {
          showRestrictedNotice();
        } else {
          Lampa.Noty.show('Не удалось получить ссылку на видеопоток.');
        }
        return;
      }

      var mode = getPlayerMode();
      var forceMp4 = mode === 'mp4' && !!chosen.mp4;
      var rawUrl = pickUrlForMode(chosen);

      var playObj = applyPlayerModeOptions({
        title: title,
        url: proxyMediaUrl(rawUrl, meta, chosen.quality, forceMp4),
        quality: buildQualityMapForPlayer(parsedStreams, meta),
        timeline: Lampa.Timeline ? Lampa.Timeline.view(timelineHash) : undefined
      });

      if (subtitles && subtitles.length) {
        playObj.subtitles = proxySubtitlesList(subtitles);
      }

      Lampa.Player.play(playObj);
      if (playlistItems && playlistItems.length) {
        Lampa.Player.playlist(playlistItems);
      } else {
        Lampa.Player.playlist([playObj]);
      }
    }

    function openStreamQualityMenu(title, parsedStreams, subtitles, timelineHash, playlistItems, meta) {
      if (!parsedStreams || !parsedStreams.qualities.length) {
        showRestrictedNotice();
        return;
      }
      var items = [];
      for (var i = 0; i < parsedStreams.qualities.length; i++) {
        var q = parsedStreams.qualities[i];
        var entry = parsedStreams.map[q];
        if (!entry) continue;
        if (entry.hls) {
          items.push({ title: q + ' (HLS)', url: entry.hls, quality: q, isMp4: false });
        }
        if (entry.mp4) {
          items.push({ title: q + ' (MP4)', url: entry.mp4, quality: q, isMp4: true });
        }
        if (!entry.hls && !entry.mp4 && entry.url) {
          items.push({ title: q, url: entry.url, quality: q, isMp4: false });
        }
      }
      Lampa.Select.show({
        title: 'Выбор качества',
        items: items,
        onSelect: function (sel) {
          var playObj = applyPlayerModeOptions({
            title: title,
            url: proxyMediaUrl(sel.url, meta, sel.quality, !!sel.isMp4),
            quality: buildQualityMapForPlayer(parsedStreams, meta),
            timeline: Lampa.Timeline ? Lampa.Timeline.view(timelineHash) : undefined
          });
          if (subtitles && subtitles.length) {
            playObj.subtitles = proxySubtitlesList(subtitles);
          }
          Lampa.Player.play(playObj);
          Lampa.Player.playlist(playlistItems && playlistItems.length ? playlistItems : [playObj]);
        },
        onBack: function () {
          Lampa.Controller.toggle('content');
        }
      });
    }

    function fetchMovieStream(translator, onDone) {
      if (!detail) return;
      var trId = translator ? translator.id : detail.defaultTranslatorId;
      var cacheKey = 'movie_' + detail.id + '_' + trId;

      if (streamCache[cacheKey]) {
        onDone(streamCache[cacheKey]);
        return;
      }

      var movieMeta = {
        mirror: getMirror(),
        id: detail.id,
        tr: trId,
        act: 'get_movie',
        cam: translator ? translator.is_camrip : '0',
        ads: translator ? translator.is_ads : '0',
        dir: translator ? translator.is_director : '0',
        s: '',
        e: ''
      };

      if (trId === detail.defaultTranslatorId && detail.initialStreams && detail.initialStreams.qualities.length) {
        var inlineData = {
          streams: detail.initialStreams,
          subtitles: detail.initialSubtitles || [],
          meta: movieMeta
        };
        streamCache[cacheKey] = inlineData;
        onDone(inlineData);
        return;
      }

      setLoader(true);
      postAjaxCdn(
        network,
        {
          id: detail.id,
          translator_id: trId,
          is_camrip: translator ? translator.is_camrip : '0',
          is_ads: translator ? translator.is_ads : '0',
          is_director: translator ? translator.is_director : '0',
          favs: detail.favs || '',
          action: 'get_movie'
        },
        function (res) {
          if (destroyed) return;
          setLoader(false);
          if (!res.success || !res.url) {
            showRestrictedNotice();
            return;
          }
          var data = {
            streams: parseStreams(res.url),
            subtitles: parseSubtitles(res.subtitle),
            meta: movieMeta
          };
          streamCache[cacheKey] = data;
          onDone(data);
        },
        function (errMsg) {
          if (destroyed) return;
          setLoader(false);
          Lampa.Noty.show(PLUGIN_NAME + ': ' + errMsg);
        }
      );
    }

    function fetchEpisodeStream(translator, seasonId, episodeId, onDone) {
      if (!detail) return;
      var trId = translator ? translator.id : detail.defaultTranslatorId;
      var cacheKey = 'ep_' + detail.id + '_' + trId + '_' + seasonId + '_' + episodeId;

      if (streamCache[cacheKey]) {
        onDone(streamCache[cacheKey]);
        return;
      }

      setLoader(true);
      postAjaxCdn(
        network,
        {
          id: detail.id,
          translator_id: trId,
          season: seasonId,
          episode: episodeId,
          favs: detail.favs || '',
          action: 'get_stream'
        },
        function (res) {
          if (destroyed) return;
          setLoader(false);
          if (!res.success || !res.url) {
            showRestrictedNotice();
            return;
          }
          var data = {
            streams: parseStreams(res.url),
            subtitles: parseSubtitles(res.subtitle),
            meta: {
              mirror: getMirror(),
              id: detail.id,
              tr: trId,
              act: 'get_stream',
              cam: '0',
              ads: '0',
              dir: '0',
              s: String(seasonId),
              e: String(episodeId)
            }
          };
          streamCache[cacheKey] = data;
          onDone(data);
        },
        function (errMsg) {
          if (destroyed) return;
          setLoader(false);
          Lampa.Noty.show(PLUGIN_NAME + ': ' + errMsg);
        }
      );
    }

    function fetchTranslatorEpisodes(translator) {
      if (!detail || !translator) return;
      setLoader(true);
      postAjaxCdn(
        network,
        {
          id: detail.id,
          translator_id: translator.id,
          favs: detail.favs || '',
          action: 'get_episodes'
        },
        function (res) {
          if (destroyed) return;
          setLoader(false);
          if (res && res.success && (res.seasons || res.episodes)) {
            var parsed = parseSeasonsAndEpisodesHtml(res.seasons || '', res.episodes || '');
            detail.seasons = parsed.seasons;
            detail.episodesBySeason = parsed.episodesBySeason;
            activeSeasonId = detail.seasons.length ? detail.seasons[0].id : '';
          }
          renderHeader();
          renderSeriesControls();
          setFocusCollection();
        },
        function (errMsg) {
          if (destroyed) return;
          setLoader(false);
          Lampa.Noty.show(PLUGIN_NAME + ': ' + errMsg);
          renderSeriesControls();
          setFocusCollection();
        }
      );
    }

    function renderMovieControls() {
      seasonsBox.empty();
      episodesBox.empty();
      if (!detail) return;

      var hash = getTimelineHash('movie', '1');
      var trLabel = activeTranslator ? activeTranslator.name : 'По умолчанию';

      var playRow = $(
        '<div class="rzk-ep selector">' +
          '<div class="rzk-ep-main">' +
            '<div class="rzk-ep-title">Смотреть: ' + escapeHtml(detail.title) + '</div>' +
            '<div class="rzk-ep-sub">Озвучка: ' + escapeHtml(trLabel) + ' • Долгое нажатие — выбор качества</div>' +
            '<div class="rzk-ep-time"></div>' +
          '</div>' +
          '<div class="rzk-ep-right">' +
            '<div class="rzk-tag">' + escapeHtml(getPreferredQuality()) + '</div>' +
          '</div>' +
        '</div>'
      );

      if (Lampa.Timeline && typeof Lampa.Timeline.render === 'function') {
        playRow.find('.rzk-ep-time').append(Lampa.Timeline.render(Lampa.Timeline.view(hash)));
      }

      playRow.on('hover:focus', function (e) {
        lastFocused = e.target;
        scroll.update(playRow, true);
      });

      playRow.on('hover:enter', function () {
        fetchMovieStream(activeTranslator, function (data) {
          launchPlayer(detail.title, data.streams, data.subtitles, hash, null, null, data.meta);
        });
      });

      playRow.on('hover:long', function () {
        fetchMovieStream(activeTranslator, function (data) {
          openStreamQualityMenu(detail.title, data.streams, data.subtitles, hash, null, data.meta);
        });
      });

      episodesBox.append(playRow);
    }

    function renderSeriesControls() {
      seasonsBox.empty();
      episodesBox.empty();
      if (!detail) return;

      if (!detail.seasons.length) {
        emptyBox.text('Серии для выбранной озвучки не найдены.').show();
        return;
      }
      emptyBox.hide();

      if (!activeSeasonId) {
        activeSeasonId = detail.seasons[0].id;
      }

      for (var s = 0; s < detail.seasons.length; s++) {
        (function (season) {
          var cls = 'rzk-btn selector' + (season.id === activeSeasonId ? ' active' : '');
          var btn = $('<div class="' + cls + '">' + escapeHtml(season.title) + '</div>');
          btn.on('hover:focus', function (e) {
            lastFocused = e.target;
            scroll.update(btn, true);
          });
          btn.on('hover:enter', function () {
            activeSeasonId = season.id;
            renderSeriesControls();
            setFocusCollection();
          });
          seasonsBox.append(btn);
        })(detail.seasons[s]);
      }

      var eps = detail.episodesBySeason[activeSeasonId] || [];
      if (!eps.length) {
        emptyBox.text('В этом сезоне пока нет серий.').show();
        return;
      }

      for (var i = 0; i < eps.length; i++) {
        (function (ep, epIndex) {
          var hash = getTimelineHash(ep.season, ep.episode);
          var fullTitle = detail.title + ' — S' + ep.season + 'E' + ep.episode + ' (' + ep.title + ')';

          var row = $(
            '<div class="rzk-ep selector">' +
              '<div class="rzk-ep-main">' +
                '<div class="rzk-ep-title">' + escapeHtml(ep.title) + '</div>' +
                '<div class="rzk-ep-sub">Сезон ' + escapeHtml(ep.season) + ', серия ' + escapeHtml(ep.episode) + ' • Долгое нажатие — выбор качества</div>' +
                '<div class="rzk-ep-time"></div>' +
              '</div>' +
              '<div class="rzk-ep-right">' +
                '<div class="rzk-tag">' + escapeHtml(getPreferredQuality()) + '</div>' +
              '</div>' +
            '</div>'
          );

          if (Lampa.Timeline && typeof Lampa.Timeline.render === 'function') {
            row.find('.rzk-ep-time').append(Lampa.Timeline.render(Lampa.Timeline.view(hash)));
          }

          row.on('hover:focus', function (e) {
            lastFocused = e.target;
            scroll.update(row, true);
          });

          function buildSeasonPlaylist(currentPlayObj) {
            var playlist = [];
            for (var p = 0; p < eps.length; p++) {
              (function (pEp, pIdx) {
                var pHash = getTimelineHash(pEp.season, pEp.episode);
                var pTitle = detail.title + ' — S' + pEp.season + 'E' + pEp.episode + ' (' + pEp.title + ')';
                if (pIdx === epIndex) {
                  playlist.push(currentPlayObj);
                } else {
                  playlist.push({
                    title: pTitle,
                    timeline: Lampa.Timeline ? Lampa.Timeline.view(pHash) : undefined,
                    url: function (call) {
                      fetchEpisodeStream(activeTranslator, pEp.season, pEp.episode, function (d) {
                        var picked = pickStream(d.streams, getPreferredQuality());
                        if (picked && picked.url) {
                          var modeP = getPlayerMode();
                          var forceMp4P = modeP === 'mp4' && !!picked.mp4;
                          call(proxyMediaUrl(pickUrlForMode(picked), d.meta, picked.quality, forceMp4P));
                        } else {
                          call('');
                        }
                      });
                    }
                  });
                }
              })(eps[p], p);
            }
            return playlist;
          }

          row.on('hover:enter', function () {
            fetchEpisodeStream(activeTranslator, ep.season, ep.episode, function (data) {
              var chosen = pickStream(data.streams, getPreferredQuality());
              if (!chosen || !chosen.url) {
                showRestrictedNotice();
                return;
              }
              var modeE = getPlayerMode();
              var forceMp4E = modeE === 'mp4' && !!chosen.mp4;
              var curObj = applyPlayerModeOptions({
                title: fullTitle,
                url: proxyMediaUrl(pickUrlForMode(chosen), data.meta, chosen.quality, forceMp4E),
                quality: buildQualityMapForPlayer(data.streams, data.meta),
                timeline: Lampa.Timeline ? Lampa.Timeline.view(hash) : undefined
              });
              if (data.subtitles && data.subtitles.length) {
                curObj.subtitles = proxySubtitlesList(data.subtitles);
              }
              var pl = buildSeasonPlaylist(curObj);
              Lampa.Player.play(curObj);
              Lampa.Player.playlist(pl);
            });
          });

          row.on('hover:long', function () {
            fetchEpisodeStream(activeTranslator, ep.season, ep.episode, function (data) {
              openStreamQualityMenu(fullTitle, data.streams, data.subtitles, hash, null, data.meta);
            });
          });

          episodesBox.append(row);
        })(eps[i], i);
      }
    }

    function loadDetailPage(pageUrl) {
      if (destroyed) return;
      setLoader(true);
      emptyBox.hide();
      headerBox.empty();
      seasonsBox.empty();
      episodesBox.empty();
      streamCache = {};

      var mirror = getMirror();
      requestText(
        network,
        pageUrl,
        function (html) {
          if (destroyed) return;
          setLoader(false);

          detail = parseDetailPageHtml(html, pageUrl, mirror);
          activeTranslator = null;
          for (var i = 0; i < detail.translators.length; i++) {
            if (detail.translators[i].id === detail.defaultTranslatorId || detail.translators[i].active) {
              activeTranslator = detail.translators[i];
              break;
            }
          }
          if (!activeTranslator && detail.translators.length) {
            activeTranslator = detail.translators[0];
          }

          activeSeasonId = detail.seasons.length ? detail.seasons[0].id : '';
          lastFocused = null;

          renderBar();
          renderHeader();

          if (detail.isSeries) {
            renderSeriesControls();
          } else {
            renderMovieControls();
          }

          setFocusCollection();
        },
        function (errMsg) {
          if (destroyed) return;
          setLoader(false);
          renderBar();
          emptyBox.text('Не удалось загрузить страницу релиза: ' + errMsg).show();
          Lampa.Noty.show(PLUGIN_NAME + ': ' + errMsg);
          setFocusCollection();
        }
      );
    }

    function searchAndOpen(query, year, originalTitle) {
      if (destroyed) return;
      setLoader(true);
      emptyBox.hide();
      headerBox.empty();
      seasonsBox.empty();
      episodesBox.empty();

      var mirror = getMirror();
      var url = buildSearchPageUrl(mirror, query, 1);

      requestText(
        network,
        url,
        function (html) {
          if (destroyed) return;
          var parsed = parseCatalogHtml(html, mirror);
          var ranked = rankSearchMatches(parsed.items, query, year, originalTitle);
          if (ranked.length) {
            searchCandidates = ranked;
            loadDetailPage(ranked[0].url);
          } else if (originalTitle && normalizeText(originalTitle) !== normalizeText(query)) {
            searchAndOpen(originalTitle, year, '');
          } else {
            setLoader(false);
            renderBar();
            emptyBox.text('На ' + PLUGIN_NAME + ' ничего не найдено по запросу «' + query + '». Попробуйте «Поиск вручную».').show();
            setFocusCollection();
          }
        },
        function (errMsg) {
          if (destroyed) return;
          setLoader(false);
          renderBar();
          emptyBox.text('Ошибка поиска: ' + errMsg).show();
          Lampa.Noty.show(PLUGIN_NAME + ': ' + errMsg);
          setFocusCollection();
        }
      );
    }

    this.create = function () {
      if (object.rezka_url) {
        loadDetailPage(object.rezka_url);
      } else if (object.movie) {
        var m = object.movie;
        var title = m.title || m.name || m.original_title || m.original_name || '';
        var orig = m.original_title || m.original_name || '';
        var dateStr = m.release_date || m.first_air_date || '';
        var year = dateStr ? parseInt(String(dateStr).slice(0, 4), 10) : null;
        if (title) {
          searchAndOpen(title, year, orig);
        } else {
          emptyBox.text('Не удалось определить название для поиска.').show();
          renderBar();
        }
      } else {
        emptyBox.text('Не указан релиз для просмотра.').show();
        renderBar();
      }
      return this.render();
    };

    this.start = function () {
      Lampa.Controller.add('content', {
        toggle: function () {
          setFocusCollection();
        },
        left: function () {
          if (Navigator.canmove('left')) Navigator.move('left');
          else Lampa.Controller.toggle('menu');
        },
        right: function () {
          Navigator.move('right');
        },
        up: function () {
          if (Navigator.canmove('up')) Navigator.move('up');
          else Lampa.Controller.toggle('head');
        },
        down: function () {
          Navigator.move('down');
        },
        back: function () {
          Lampa.Activity.backward();
        }
      });

      Lampa.Controller.toggle('content');
    };

    this.pause = function () {};
    this.stop = function () {};

    this.render = function () {
      return scroll.render();
    };

    this.destroy = function () {
      destroyed = true;
      network.clear();
      scroll.destroy();
      wrap.remove();
    };
  }

  // ---------------------------------------------------------------------------
  // Registration: Manifest, Components, Sidebar Menu, Full Card Button
  // ---------------------------------------------------------------------------

  function registerManifest() {
    if (!Lampa.Manifest) return;
    var manifest = {
      type: 'video',
      version: PLUGIN_VERSION,
      name: PLUGIN_NAME,
      description: 'Просмотр фильмов, сериалов, мультфильмов и аниме с rezka.ag (HDRezka)',
      component: 'rezka_ag_catalog'
    };

    if (Object.prototype.toString.call(Lampa.Manifest.plugins) === '[object Array]') {
      Lampa.Manifest.plugins.push(manifest);
    } else if (Lampa.Manifest.plugins && typeof Lampa.Manifest.plugins === 'object') {
      Lampa.Manifest.plugins = [Lampa.Manifest.plugins, manifest];
    } else {
      Lampa.Manifest.plugins = manifest;
    }
  }

  function addSidebarMenuItem() {
    var menuList = $('.menu .menu__list').eq(0);
    if (!menuList.length) return;
    if (menuList.find('.menu__item[data-action="' + PLUGIN_ID + '"]').length) return;

    var item = $(
      '<li class="menu__item selector" data-action="' + PLUGIN_ID + '">' +
        '<div class="menu__ico">' + ICON_SVG + '</div>' +
        '<div class="menu__text">' + PLUGIN_NAME + '</div>' +
      '</li>'
    );

    item.on('hover:enter', function () {
      Lampa.Activity.push({
        url: '',
        title: PLUGIN_NAME,
        component: 'rezka_ag_catalog',
        page: 1
      });
    });

    menuList.append(item);
  }

  function bindFullCardButton() {
    Lampa.Listener.follow('full', function (e) {
      if (e.type !== 'complite') return;
      if (!e.data || !e.data.movie) return;

      var render = e.object && e.object.activity && typeof e.object.activity.render === 'function'
        ? e.object.activity.render()
        : null;
      if (!render || !render.length) return;

      if (render.find('.view--' + PLUGIN_ID).length) return;

      var container = render.find('.full-start-new__buttons');
      if (!container.length) container = render.find('.full-start__buttons');
      if (!container.length) return;

      var btn = $(
        '<div class="full-start__button selector view--' + PLUGIN_ID + '">' +
          ICON_SVG +
          '<span>' + PLUGIN_NAME + '</span>' +
        '</div>'
      );

      btn.on('hover:enter', function () {
        Lampa.Activity.push({
          url: '',
          title: (e.data.movie.title || e.data.movie.name || PLUGIN_NAME) + ' — ' + PLUGIN_NAME,
          component: 'rezka_ag_detail',
          movie: e.data.movie,
          page: 1
        });
      });

      container.append(btn);
    });
  }

  function startPlugin() {
    injectStyles();
    registerManifest();

    Lampa.Component.add('rezka_ag_catalog', RezkaCatalogComponent);
    Lampa.Component.add('rezka_ag_detail', RezkaDetailComponent);

    addSidebarMenuItem();
    bindFullCardButton();
  }

  if (window.appready) {
    startPlugin();
  } else {
    Lampa.Listener.follow('app', function (e) {
      if (e.type === 'ready') {
        startPlugin();
      }
    });
  }
})();
