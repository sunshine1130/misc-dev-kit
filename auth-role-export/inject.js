/**
 * Auth Role Export - 页面主世界代理（只读）
 *
 * 本脚本只做两件事：
 *   1. 记录页面实际 /auth2 请求的 origin（API 基址的唯一可靠来源）；
 *   2. 代理 content.js 的白名单只读请求，规避页面跨域限制。
 *
 * 只读白名单是硬约束：只接受 5 个查询路径，不接受任意 path/method，
 * 也不提供通用代理。任何不在白名单内的路径直接拒绝，不发出网络请求。
 */
(function () {
  'use strict';

  var CONTENT_SOURCE = 'auth-role-export-content';
  var INJECT_SOURCE = 'auth-role-export-inject';

  // 与 core.js 的 ALLOWED_API_PATHS 保持一致；inject.js 独立再校验一次。
  var ALLOWED_API_PATHS = [
    '/auth2/app/selectApp',
    '/auth2/role/listByPage',
    '/auth2/role/selectRoleDetail',
    '/auth2/role/selectUser',
    '/auth2/resource/resourceTreeListForRole'
  ];

  var cachedOrigin = '';

  function isAllowedPath(path) {
    return typeof path === 'string' && ALLOWED_API_PATHS.indexOf(path) !== -1;
  }

  function isAllowedApiBase(apiBase) {
    try {
      var parsed = new URL(String(apiBase));
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
      var host = parsed.hostname.toLowerCase();
      if (host === 'localhost' || host === '127.0.0.1') return true;
      return /\.joyintoy\.cn$/.test(host);
    } catch (e) {
      return false;
    }
  }

  function recordAuth2Url(url) {
    if (!url) return;
    try {
      var full = new URL(String(url), window.location.href);
      if (full.pathname.indexOf('/auth2/') === 0) {
        cachedOrigin = full.origin;
      }
    } catch (e) { /* ignore malformed URL */ }
  }

  function scanPerformanceEntries() {
    try {
      var entries = performance.getEntriesByType('resource') || [];
      entries.forEach(function (entry) {
        if (entry && entry.name) recordAuth2Url(entry.name);
      });
    } catch (e) { /* ignore */ }
  }

  // 轻量记录：只观察请求 URL，不解析响应，不改变页面请求结果。
  try {
    var originalOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url) {
      recordAuth2Url(url);
      return originalOpen.apply(this, arguments);
    };
  } catch (e) { /* ignore */ }

  try {
    var originalFetch = window.fetch;
    if (typeof originalFetch === 'function') {
      window.fetch = function (input) {
        try {
          var url = typeof input === 'string' ? input : (input && input.url ? input.url : '');
          recordAuth2Url(url);
        } catch (e) { /* ignore */ }
        return originalFetch.apply(this, arguments);
      };
    }
  } catch (e) { /* ignore */ }

  function postResult(requestId, payload) {
    window.postMessage(Object.assign({
      source: INJECT_SOURCE,
      type: 'CALL_READ_API_RESULT',
      requestId: requestId
    }, payload), '*');
  }

  function proxyReadApi(msg) {
    var requestId = msg.requestId;
    var path = msg.path;
    var apiBase = msg.apiBase;

    if (!isAllowedPath(path)) {
      postResult(requestId, { transportOk: false, error: '拒绝调用非白名单接口：' + String(path) });
      return;
    }
    if (!isAllowedApiBase(apiBase)) {
      postResult(requestId, { transportOk: false, error: 'API 地址不在允许范围：' + String(apiBase) });
      return;
    }

    var xhr = new XMLHttpRequest();
    xhr.open('POST', String(apiBase).replace(/\/+$/, '') + path, true);
    xhr.setRequestHeader('Content-Type', 'application/json');
    if (msg.token) xhr.setRequestHeader('Authorization', msg.token);
    xhr.setRequestHeader('Language', localStorage.getItem('lang') || 'zh-CN');
    try {
      xhr.setRequestHeader('Timezone', Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai');
    } catch (e) {
      xhr.setRequestHeader('Timezone', 'Asia/Shanghai');
    }

    xhr.onload = function () {
      var parsed = null;
      var parseError = '';
      try {
        parsed = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch (e) {
        parseError = '接口返回格式异常';
      }
      if (parseError && xhr.status >= 400) {
        parseError = '接口请求失败（HTTP ' + xhr.status + '）';
      }
      postResult(requestId, {
        transportOk: !parseError,
        httpStatus: xhr.status,
        result: parsed,
        error: parseError
      });
    };
    xhr.onerror = function () {
      postResult(requestId, { transportOk: false, error: '网络请求失败' });
    };
    xhr.ontimeout = function () {
      postResult(requestId, { transportOk: false, error: '请求超时（30 秒）' });
    };
    xhr.timeout = 30000;
    try {
      xhr.send(JSON.stringify(msg.data || {}));
    } catch (e) {
      postResult(requestId, { transportOk: false, error: '请求发送失败：' + e.message });
    }
  }

  window.addEventListener('message', function (event) {
    if (event.source !== window) return;
    var msg = event.data;
    if (!msg || msg.source !== CONTENT_SOURCE) return;

    if (msg.type === 'GET_API_ORIGIN') {
      scanPerformanceEntries();
      window.postMessage({
        source: INJECT_SOURCE,
        type: 'API_ORIGIN_RESULT',
        requestId: msg.requestId,
        origin: cachedOrigin || ''
      }, '*');
      return;
    }

    if (msg.type === 'CALL_READ_API') {
      proxyReadApi(msg);
    }
  });
})();
