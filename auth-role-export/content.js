/**
 * Auth Role Export - Content Script
 *
 * 独立于 auth-resource-sync：只读导出角色及关联人员，反查菜单/按钮/字段权限。
 * 只调用 core.js 中的 5 个只读接口白名单；任何写入/同步/导入能力都不在本扩展内。
 */
(function () {
  'use strict';

  var CORE = window.AuthRoleExportCore;
  if (!CORE) {
    console.error('[Auth Role Export] core.js 未加载，扩展不启动');
    return;
  }

  var CONTENT_SOURCE = 'auth-role-export-content';
  var INJECT_SOURCE = 'auth-role-export-inject';
  var REQUEST_TIMEOUT = 35000;
  var TYPE_FILTER_ALL = 'all';

  var PANEL_HTML = [
    '<div class="are-root">',
    '  <button class="are-launcher" id="are-launcher" type="button" title="打开角色导出与权限反查">',
    '    <svg viewBox="0 0 24 24" aria-hidden="true">',
    '      <rect x="3" y="4" width="11" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2"></rect>',
    '      <path d="M6 8h5M6 12h5M6 16h3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"></path>',
    '      <path d="M16 12h5m0 0l-2.5-2.5M21 12l-2.5 2.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path>',
    '    </svg>',
    '    <span>角色导出</span>',
    '  </button>',
    '  <div class="are-overlay" id="are-overlay" hidden>',
    '    <div class="are-modal" role="dialog" aria-modal="true" aria-label="角色导出与权限反查">',
    '      <div class="are-header">',
    '        <div class="are-title">角色导出与权限反查<span class="are-version" id="are-version"></span></div>',
    '        <div class="are-header-right">',
    '          <span class="are-env" id="are-env-host" title=""></span>',
    '          <button class="are-btn are-btn-small" id="are-refresh" type="button">刷新数据</button>',
    '          <button class="are-close" id="are-close" type="button" title="关闭">×</button>',
    '        </div>',
    '      </div>',
    '      <div class="are-toolbar">',
    '        <label class="are-field-label" for="are-app-select">应用</label>',
    '        <select class="are-select" id="are-app-select"></select>',
    '        <span class="are-api-base" id="are-api-base"></span>',
    '      </div>',
    '      <div class="are-tabs">',
    '        <button class="are-tab are-tab-active" id="are-tab-role" type="button">角色导出</button>',
    '        <button class="are-tab" id="are-tab-res" type="button">菜单/按钮/字段反查</button>',
    '      </div>',
    '      <div class="are-pane" id="are-pane-role">',
    '        <div class="are-row are-role-toolbar">',
    '          <input class="are-input" id="are-role-search" type="text" placeholder="按角色编码或名称搜索" />',
    '          <span class="are-selected" id="are-selected-count">已选 0 个角色</span>',
    '          <button class="are-btn" id="are-clear-selection" type="button">清空选择</button>',
    '          <button class="are-btn are-btn-primary" id="are-export" type="button">导出 Excel（已选 0 个角色）</button>',
    '          <button class="are-btn" id="are-export-html" type="button">导出 HTML（树形）</button>',
    '        </div>',
    '        <div class="are-status" id="are-role-status" role="status"></div>',
    '        <div class="are-table-wrap">',
    '          <table class="are-table" id="are-role-table">',
    '            <thead>',
    '              <tr>',
    '                <th class="are-check-cell"><input id="are-role-select-all" type="checkbox" title="全选当前筛选" aria-label="全选当前筛选" /></th>',
    '                <th>角色编码</th>',
    '                <th>角色名称</th>',
    '                <th>关联用户数</th>',
    '                <th>更新时间/更新人</th>',
    '              </tr>',
    '            </thead>',
    '            <tbody id="are-role-tbody"></tbody>',
    '          </table>',
    '        </div>',
    '      </div>',
    '      <div class="are-pane" id="are-pane-res" hidden>',
    '        <div class="are-row">',
    '          <input class="are-input" id="are-res-search" type="text" placeholder="名称/编码/权限字符/路由/pageKey" />',
    '          <select class="are-select are-select-small" id="are-res-type" aria-label="资源类型筛选">',
    '            <option value="all">全部类型</option>',
    '            <option value="1">目录</option>',
    '            <option value="2">菜单</option>',
    '            <option value="3">按钮</option>',
    '            <option value="4">字段</option>',
    '            <option value="5">数据</option>',
    '          </select>',
    '          <button class="are-btn are-btn-primary" id="are-query" type="button">查询角色权限</button>',
    '        </div>',
    '        <div class="are-res-layout">',
    '          <div class="are-res-list-wrap">',
    '            <div class="are-res-list" id="are-res-list"></div>',
    '          </div>',
    '          <div class="are-res-result">',
    '            <div class="are-target-info" id="are-target-info">请先选择应用与资源节点</div>',
    '            <div class="are-status" id="are-query-status" role="status"></div>',
    '            <div class="are-summary" id="are-query-summary"></div>',
    '            <div class="are-table-wrap">',
    '              <table class="are-table" id="are-result-table">',
    '                <thead id="are-result-head"></thead>',
    '                <tbody id="are-result-tbody"></tbody>',
    '              </table>',
    '            </div>',
    '          </div>',
    '        </div>',
    '      </div>',
    '    </div>',
    '  </div>',
    '</div>'
  ].join('\n');

  var hostEl = null;
  var shadow = null;
  var els = {};
  var isPanelOpen = false;
  var isAuthPage = false;
  var _lastUrl = '';
  var injectScriptPromise = null;
  var _apiBaseOrigin = '';
  var _apiBaseHost = '';
  var _reqIdCounter = 0;

  var state = {
    apps: [],
    appsLoaded: false,
    appsLoading: false,
    appsError: '',
    appId: '',
    roles: [],
    rolesLoadedForApp: '',
    rolesLoading: false,
    rolesError: '',
    resources: [],
    resourcesLoadedForApp: '',
    resourcesLoading: false,
    resourcesError: '',
    roleSearch: '',
    resSearch: '',
    resType: TYPE_FILTER_ALL,
    selectedRoleIds: new Set(),
    selectedResource: null,
    permissionCache: null,
    queryResult: null,
    activeTab: 'role',
    exporting: false,
    querying: false,
    generation: 0,
    querySeq: 0,
    apiBase: ''
  };

  // ==================== 页面激活 ====================

  function checkAuthPage() {
    var url = window.location.href;
    if (url === _lastUrl) return isAuthPage;
    _lastUrl = url;
    isAuthPage = /\/MF_auth\//.test(url);
    return isAuthPage;
  }

  function ensureInjected() {
    if (injectScriptPromise) return injectScriptPromise;
    injectScriptPromise = new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.id = 'auth-role-export-inject';
      script.src = chrome.runtime.getURL('inject.js');
      script.onload = function () {
        script.remove();
        resolve();
      };
      script.onerror = function () {
        script.remove();
        injectScriptPromise = null;
        reject(new Error('页面注入脚本加载失败，请刷新页面后重试'));
      };
      (document.head || document.documentElement).appendChild(script);
    });
    return injectScriptPromise;
  }

  function startUrlWatcher() {
    var lastChecked = window.location.href;
    setInterval(function () {
      var current = window.location.href;
      if (current === lastChecked) return;
      lastChecked = current;
      var was = isAuthPage;
      var now = checkAuthPage();
      if (!was && now) {
        ensureInjected().catch(function () {});
        mountPanel();
      } else if (was && !now) {
        unmountPanel();
      }
    }, 800);
  }

  function init() {
    if (checkAuthPage()) {
      ensureInjected().catch(function () {});
      mountPanel();
    }
    startUrlWatcher();
  }

  // ==================== 弹窗挂载 ====================

  function $(id) {
    return shadow ? shadow.getElementById(id) : null;
  }

  function mountPanel() {
    if (hostEl) return;
    hostEl = document.createElement('div');
    hostEl.id = 'auth-role-export-root';
    hostEl.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483645;';
    shadow = hostEl.attachShadow({ mode: 'open' });

    var link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = chrome.runtime.getURL('content.css');
    shadow.appendChild(link);

    var wrap = document.createElement('div');
    wrap.innerHTML = PANEL_HTML;
    shadow.appendChild(wrap);

    els = {
      launcher: $('are-launcher'),
      overlay: $('are-overlay'),
      version: $('are-version'),
      envHost: $('are-env-host'),
      refresh: $('are-refresh'),
      close: $('are-close'),
      appSelect: $('are-app-select'),
      apiBase: $('are-api-base'),
      tabRole: $('are-tab-role'),
      tabRes: $('are-tab-res'),
      paneRole: $('are-pane-role'),
      paneRes: $('are-pane-res'),
      roleSearch: $('are-role-search'),
      selectedCount: $('are-selected-count'),
      clearSelection: $('are-clear-selection'),
      exportBtn: $('are-export'),
      exportHtmlBtn: $('are-export-html'),
      roleStatus: $('are-role-status'),
      selectAll: $('are-role-select-all'),
      roleTbody: $('are-role-tbody'),
      resSearch: $('are-res-search'),
      resType: $('are-res-type'),
      queryBtn: $('are-query'),
      resList: $('are-res-list'),
      targetInfo: $('are-target-info'),
      queryStatus: $('are-query-status'),
      querySummary: $('are-query-summary'),
      resultHead: $('are-result-head'),
      resultTbody: $('are-result-tbody')
    };

    (document.body || document.documentElement).appendChild(hostEl);
    bindEvents();
    setVersion();
    updateEnvMeta();
    renderAll();
  }

  function unmountPanel() {
    if (hostEl && hostEl.parentNode) hostEl.parentNode.removeChild(hostEl);
    hostEl = null;
    shadow = null;
    els = {};
    isPanelOpen = false;
    state.generation += 1;
    resetAllData();
  }

  function setVersion() {
    try {
      if (els.version) els.version.textContent = 'v' + chrome.runtime.getManifest().version;
    } catch (e) { /* 非扩展环境忽略 */ }
  }

  function updateEnvMeta() {
    if (!els || !els.envHost) return;
    els.envHost.textContent = window.location.hostname;
    els.envHost.title = window.location.href;
    if (els.apiBase) els.apiBase.textContent = state.apiBase ? 'API: ' + state.apiBase : '';
  }

  function bindEvents() {
    els.launcher.addEventListener('click', openModal);
    els.close.addEventListener('click', closeModal);
    els.overlay.addEventListener('click', function (event) {
      if (event.target === els.overlay) closeModal();
    });
    els.refresh.addEventListener('click', handleRefresh);
    els.appSelect.addEventListener('change', onAppChange);
    els.tabRole.addEventListener('click', function () { switchTab('role'); });
    els.tabRes.addEventListener('click', function () { switchTab('res'); });
    els.roleSearch.addEventListener('input', function () {
      state.roleSearch = els.roleSearch.value;
      renderRoleTable();
      updateRoleToolbar();
    });
    els.selectAll.addEventListener('change', onSelectAllChange);
    els.clearSelection.addEventListener('click', clearSelection);
    els.exportBtn.addEventListener('click', handleExport);
    els.exportHtmlBtn.addEventListener('click', handleExportHtml);
    els.resSearch.addEventListener('input', function () {
      state.resSearch = els.resSearch.value;
      renderResourceList();
    });
    els.resType.addEventListener('change', function () {
      state.resType = els.resType.value;
      renderResourceList();
    });
    els.queryBtn.addEventListener('click', handleQuery);
  }

  function openModal() {
    if (!hostEl) return;
    isPanelOpen = true;
    els.overlay.hidden = false;
    els.launcher.style.display = 'none';
    updateEnvMeta();
    if (!state.appsLoaded && !state.appsLoading) {
      var gen = ++state.generation;
      loadAppsInternal(gen, '');
    }
  }

  function closeModal() {
    if (!hostEl) return;
    isPanelOpen = false;
    els.overlay.hidden = true;
    els.launcher.style.display = '';
    state.generation += 1;
    resetAllData();
    renderAll();
  }

  // ==================== 状态与通用工具 ====================

  function newStaleError() {
    var error = new Error('操作已取消');
    error.stale = true;
    return error;
  }

  function apiError(kind, message) {
    var error = new Error(message);
    error.kind = kind;
    return error;
  }

  function setRoleStatus(text, type) {
    setStatusElement(els.roleStatus, text, type);
  }

  function setQueryStatus(text, type) {
    setStatusElement(els.queryStatus, text, type);
  }

  function setStatusElement(element, text, type) {
    if (!element) return;
    element.textContent = text || '';
    element.className = 'are-status' + (type ? ' are-status-' + type : '');
  }

  function clearScopedData() {
    state.roles = [];
    state.rolesLoadedForApp = '';
    state.rolesLoading = false;
    state.rolesError = '';
    state.resources = [];
    state.resourcesLoadedForApp = '';
    state.resourcesLoading = false;
    state.resourcesError = '';
    state.permissionCache = null;
    state.queryResult = null;
    state.selectedRoleIds = new Set();
    state.selectedResource = null;
    state.roleSearch = '';
    state.resSearch = '';
    state.resType = TYPE_FILTER_ALL;
    state.exporting = false;
    state.querying = false;
    state.querySeq += 1;
    if (els.roleStatus) setRoleStatus('', '');
    if (els.queryStatus) setQueryStatus('', '');
  }

  function resetAllData() {
    state.apps = [];
    state.appsLoaded = false;
    state.appsLoading = false;
    state.appsError = '';
    state.appId = '';
    clearScopedData();
  }

  function refreshBusyState() {
    updateRoleToolbar();
    updateQueryButton();
  }

  function renderAll() {
    if (!shadow) return;
    renderAppSelect();
    if (els.roleSearch) els.roleSearch.value = state.roleSearch;
    if (els.resSearch) els.resSearch.value = state.resSearch;
    if (els.resType) els.resType.value = state.resType;
    renderTabs();
    renderRoleTable();
    updateRoleToolbar();
    renderResourceList();
    renderTargetInfo();
    renderResult();
    updateQueryButton();
  }

  function renderTabs() {
    var isRole = state.activeTab === 'role';
    if (els.tabRole) els.tabRole.classList.toggle('are-tab-active', isRole);
    if (els.tabRes) els.tabRes.classList.toggle('are-tab-active', !isRole);
    if (els.paneRole) els.paneRole.hidden = !isRole;
    if (els.paneRes) els.paneRes.hidden = isRole;
  }

  function switchTab(tab) {
    if (state.activeTab === tab) return;
    state.activeTab = tab;
    renderTabs();
    if (tab === 'res' && state.appId &&
        state.resourcesLoadedForApp !== String(state.appId) &&
        !state.resourcesLoading) {
      loadResourcesInternal(state.generation);
    }
  }

  // ==================== 与 inject.js 通信 ====================

  async function sendToInject(message) {
    await ensureInjected();
    return new Promise(function (resolve, reject) {
      var requestId = 'are_' + (++_reqIdCounter) + '_' + Date.now();
      message.requestId = requestId;
      message.source = CONTENT_SOURCE;
      var timer = setTimeout(function () {
        window.removeEventListener('message', handler);
        reject(new Error('页面脚本响应超时，请刷新页面后重试'));
      }, REQUEST_TIMEOUT);

      function handler(event) {
        if (event.source !== window) return;
        var data = event.data;
        if (!data || data.source !== INJECT_SOURCE || data.requestId !== requestId) return;
        clearTimeout(timer);
        window.removeEventListener('message', handler);
        resolve(data);
      }

      window.addEventListener('message', handler);
      window.postMessage(message, '*');
    });
  }

  function getToken() {
    try {
      var token = localStorage.getItem('Admin-Token');
      return token ? 'Bearer ' + token : '';
    } catch (e) {
      return '';
    }
  }

  async function getApiBaseOrigin() {
    var host = window.location.hostname;
    if (_apiBaseOrigin && _apiBaseHost === host) return _apiBaseOrigin;

    var origin = '';
    try {
      var response = await sendToInject({ type: 'GET_API_ORIGIN' });
      if (response && response.origin) origin = String(response.origin);
    } catch (e) { /* 下面走兜底推导/报错 */ }

    if (!origin && (host === 'localhost' || host === '127.0.0.1')) {
      origin = window.location.origin;
    }
    if (!origin) origin = CORE.inferApiBase(host);
    if (!origin) {
      throw apiError('API_BASE', '无法识别当前环境的 API 地址，请刷新页面后重试');
    }

    _apiBaseOrigin = String(origin).replace(/\/+$/, '');
    _apiBaseHost = host;
    state.apiBase = _apiBaseOrigin;
    updateEnvMeta();
    return _apiBaseOrigin;
  }

  async function apiCall(path, data) {
    CORE.assertAllowedApiPath(path);
    var apiBase = await getApiBaseOrigin();
    var token = getToken();
    if (!token) {
      throw apiError('AUTH', '未登录或登录已过期，请重新登录当前环境后再试');
    }

    var response = await sendToInject({
      type: 'CALL_READ_API',
      path: path,
      apiBase: apiBase,
      data: data || {},
      token: token
    });

    if (!response) throw apiError('NETWORK', '接口无响应');
    if (response.httpStatus === 401 || response.httpStatus === 403) {
      throw apiError(
        response.httpStatus === 401 ? 'AUTH' : 'FORBIDDEN',
        response.httpStatus === 401
          ? '当前环境登录已失效，请重新登录后刷新页面'
          : '当前账号无权限访问该接口/应用，请确认是否应用管理员'
      );
    }
    if (!response.transportOk) {
      throw apiError('NETWORK', response.error || '请求失败');
    }
    var result = response.result;
    if (!result || typeof result !== 'object') {
      throw apiError('FORMAT', '接口返回格式异常');
    }
    if (result.code !== 200) {
      if (result.code === 401 || result.code === 403) {
        throw apiError(
          result.code === 401 ? 'AUTH' : 'FORBIDDEN',
          result.msg || (result.code === 401 ? '当前环境登录已失效，请重新登录' : '当前账号无权限')
        );
      }
      throw apiError('BIZ', result.msg || ('接口返回 code=' + result.code));
    }
    if (response.httpStatus >= 400) {
      throw apiError('NETWORK', result.msg || ('接口请求失败（HTTP ' + response.httpStatus + '）'));
    }
    return result.data;
  }

  // ==================== 应用与角色加载 ====================

  function getSelectedApp() {
    if (!state.appId) return null;
    for (var i = 0; i < state.apps.length; i++) {
      if (String(state.apps[i].id) === String(state.appId)) return state.apps[i];
    }
    return null;
  }

  function renderAppSelect() {
    if (!els.appSelect) return;
    var select = els.appSelect;
    select.innerHTML = '';
    var placeholder = document.createElement('option');
    placeholder.value = '';
    if (state.appsLoading) placeholder.textContent = '加载应用中...';
    else if (state.appsError) placeholder.textContent = '应用加载失败';
    else if (!state.apps.length) placeholder.textContent = '暂无可用应用';
    else placeholder.textContent = '请选择应用';
    select.appendChild(placeholder);

    state.apps.forEach(function (app) {
      var option = document.createElement('option');
      option.value = String(app.id);
      option.textContent = (app.appCode || '') + (app.appName ? ' (' + app.appName + ')' : '');
      if (String(app.id) === String(state.appId)) option.selected = true;
      select.appendChild(option);
    });
    select.disabled = state.appsLoading || !state.apps.length;
  }

  async function loadAppsInternal(gen, preferredAppId) {
    state.appsLoading = true;
    state.appsError = '';
    renderAppSelect();
    try {
      var data = await apiCall('/auth2/app/selectApp', {});
      if (gen !== state.generation) return;
      var apps = Array.isArray(data) ? data : [];
      state.apps = apps.filter(function (app) {
        return app && app.id !== undefined && app.id !== null;
      });
      state.appsLoaded = true;
      var wanted = String(preferredAppId || '');
      var exists = state.apps.some(function (app) { return String(app.id) === wanted; });
      state.appId = wanted && exists ? wanted : '';
      renderAppSelect();
    } catch (e) {
      if (gen !== state.generation || e.stale) return;
      state.apps = [];
      state.appsLoaded = true;
      state.appsError = e.message;
      setRoleStatus('应用加载失败：' + e.message, 'error');
      setQueryStatus('应用加载失败：' + e.message, 'error');
      renderAppSelect();
    } finally {
      if (gen === state.generation) {
        state.appsLoading = false;
        renderAppSelect();
        updateQueryButton();
        updateRoleToolbar();
      }
    }
  }

  function onAppChange() {
    var appId = els.appSelect ? els.appSelect.value : '';
    var gen = ++state.generation;
    state.appId = appId;
    clearScopedData();
    renderAll();
    if (!appId) return;
    loadRolesInternal(gen);
    if (state.activeTab === 'res') loadResourcesInternal(gen);
  }

  async function handleRefresh() {
    if (!isPanelOpen) return;
    var appId = state.appId;
    var gen = ++state.generation;
    clearScopedData();
    state.apps = [];
    state.appsLoaded = false;
    state.appsLoading = false;
    state.appsError = '';
    state.appId = appId;
    renderAll();
    setRoleStatus('正在刷新数据...', 'info');
    await loadAppsInternal(gen, appId);
    if (gen !== state.generation) return;
    if (!state.appId) return;
    loadRolesInternal(gen);
    if (state.activeTab === 'res') loadResourcesInternal(gen);
  }

  async function loadAllRoles(appId, gen) {
    var pageSize = 100;
    var pageNum = 1;
    var all = [];
    while (pageNum <= 200) {
      if (gen !== state.generation) throw newStaleError();
      var pageData = await apiCall('/auth2/role/listByPage', {
        pageNum: pageNum,
        pageSize: pageSize,
        appId: appId,
        roleCode: '',
        roleName: '',
        userName: '',
        nickName: ''
      });
      if (gen !== state.generation) throw newStaleError();
      var page = CORE.extractRolePage(pageData);
      var rows = page.rows || [];
      all = all.concat(rows);
      if (!rows.length) break;
      if (page.total !== null && all.length >= page.total) break;
      if (page.total === null && rows.length < pageSize) break;
      pageNum += 1;
      if (pageNum > 200) throw new Error('角色数量异常，分页超过上限');
    }
    return CORE.dedupeById(all);
  }

  async function loadRolesInternal(gen) {
    var app = getSelectedApp();
    if (!app) return;
    state.rolesLoading = true;
    state.rolesError = '';
    setRoleStatus('正在加载角色...', 'info');
    renderRoleTable();
    updateRoleToolbar();
    try {
      var roles = await loadAllRoles(app.id, gen);
      if (gen !== state.generation) return;
      state.roles = roles;
      state.rolesLoadedForApp = String(app.id);
      var existing = {};
      roles.forEach(function (role) {
        if (role && role.id !== undefined && role.id !== null) existing[String(role.id)] = true;
      });
      var nextSelection = new Set();
      state.selectedRoleIds.forEach(function (id) {
        if (existing[id]) nextSelection.add(id);
      });
      state.selectedRoleIds = nextSelection;
      setRoleStatus(roles.length ? '已加载 ' + roles.length + ' 个角色' : '该应用下暂无角色', roles.length ? 'success' : 'info');
    } catch (e) {
      if (gen !== state.generation || e.stale) return;
      state.roles = [];
      state.rolesLoadedForApp = '';
      state.rolesError = e.message;
      setRoleStatus('角色加载失败：' + e.message, 'error');
    } finally {
      if (gen === state.generation) {
        state.rolesLoading = false;
        renderRoleTable();
        updateRoleToolbar();
        updateQueryButton();
      }
    }
  }

  // ==================== 角色导出 ====================

  function getFilteredRoles() {
    var kw = String(state.roleSearch || '').trim().toLowerCase();
    if (!kw) return state.roles.slice();
    return state.roles.filter(function (role) {
      return (String(role.roleCode || '') + '\n' + String(role.roleName || '')).toLowerCase().indexOf(kw) !== -1;
    });
  }

  function addEmptyRow(tbody, text, colspan, className) {
    var tr = document.createElement('tr');
    var td = document.createElement('td');
    td.colSpan = colspan;
    td.className = 'are-empty' + (className ? ' ' + className : '');
    td.textContent = text;
    tr.appendChild(td);
    tbody.appendChild(tr);
  }

  function updateSelectAllState() {
    if (!els.selectAll) return;
    var filtered = getFilteredRoles();
    var selectedCount = 0;
    filtered.forEach(function (role) {
      if (state.selectedRoleIds.has(String(role.id))) selectedCount++;
    });
    els.selectAll.checked = filtered.length > 0 && selectedCount === filtered.length;
    els.selectAll.indeterminate = selectedCount > 0 && selectedCount < filtered.length;
    els.selectAll.disabled = !state.appId || state.rolesLoading || !!state.rolesError || filtered.length === 0;
  }

  function renderRoleTable() {
    if (!els.roleTbody) return;
    els.roleTbody.innerHTML = '';
    if (!state.appId) {
      addEmptyRow(els.roleTbody, '请先选择应用', 5);
      updateSelectAllState();
      return;
    }
    if (state.rolesLoading) {
      addEmptyRow(els.roleTbody, '正在加载角色...', 5);
      updateSelectAllState();
      return;
    }
    if (state.rolesError) {
      addEmptyRow(els.roleTbody, '角色加载失败：' + state.rolesError, 5, 'are-empty-error');
      updateSelectAllState();
      return;
    }
    if (!state.roles.length) {
      addEmptyRow(els.roleTbody, '该应用下暂无角色', 5);
      updateSelectAllState();
      return;
    }
    var filtered = getFilteredRoles();
    if (!filtered.length) {
      addEmptyRow(els.roleTbody, '没有匹配的角色', 5);
      updateSelectAllState();
      return;
    }

    var fragment = document.createDocumentFragment();
    filtered.forEach(function (role) {
      var roleId = String(role.id);
      var tr = document.createElement('tr');
      var checkCell = document.createElement('td');
      checkCell.className = 'are-check-cell';
      var checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = state.selectedRoleIds.has(roleId);
      checkbox.setAttribute('aria-label', '选择角色 ' + (role.roleCode || roleId));
      checkbox.setAttribute('data-role-id', roleId);
      checkbox.addEventListener('change', function () {
        if (checkbox.checked) state.selectedRoleIds.add(roleId);
        else state.selectedRoleIds.delete(roleId);
        updateSelectAllState();
        updateRoleToolbar();
      });
      checkCell.appendChild(checkbox);
      tr.appendChild(checkCell);

      [role.roleCode, role.roleName].forEach(function (value) {
        var td = document.createElement('td');
        td.textContent = value === undefined || value === null ? '' : String(value);
        tr.appendChild(td);
      });
      var countCell = document.createElement('td');
      countCell.textContent = role.associatedUser === undefined || role.associatedUser === null ? '' : String(role.associatedUser);
      tr.appendChild(countCell);
      var updateCell = document.createElement('td');
      var updateParts = [];
      if (role.updateTime) updateParts.push(role.updateTime);
      if (role.updateUserName) updateParts.push(role.updateUserName);
      updateCell.textContent = updateParts.join(' / ');
      tr.appendChild(updateCell);
      fragment.appendChild(tr);
    });
    els.roleTbody.appendChild(fragment);
    updateSelectAllState();
  }

  function updateRoleToolbar() {
    var count = state.selectedRoleIds.size;
    if (els.selectedCount) els.selectedCount.textContent = '已选 ' + count + ' 个角色';
    if (els.clearSelection) els.clearSelection.disabled = count === 0 || state.exporting;
    if (els.exportBtn) {
      els.exportBtn.disabled = !state.appId || count === 0 || state.exporting || state.rolesLoading;
      els.exportBtn.textContent = state.exporting ? '正在导出...' : ('导出 Excel（已选 ' + count + ' 个角色）');
    }
    if (els.exportHtmlBtn) {
      els.exportHtmlBtn.disabled = !state.appId || count === 0 || state.exporting || state.rolesLoading;
      els.exportHtmlBtn.textContent = state.exporting ? '处理中...' : '导出 HTML（树形）';
    }
  }

  function onSelectAllChange() {
    if (!els.selectAll) return;
    var checked = els.selectAll.checked;
    getFilteredRoles().forEach(function (role) {
      var roleId = String(role.id);
      if (checked) state.selectedRoleIds.add(roleId);
      else state.selectedRoleIds.delete(roleId);
    });
    renderRoleTable();
    updateRoleToolbar();
  }

  function clearSelection() {
    state.selectedRoleIds = new Set();
    renderRoleTable();
    updateRoleToolbar();
  }

  async function runWithConcurrency(items, limit, worker) {
    var list = Array.isArray(items) ? items : [];
    if (!list.length) return;
    var nextIndex = 0;
    var workerCount = Math.min(Math.max(1, limit || 1), list.length);
    var workers = [];
    for (var i = 0; i < workerCount; i++) {
      workers.push((async function () {
        while (true) {
          var current = nextIndex++;
          if (current >= list.length) return;
          await worker(list[current], current);
        }
      })());
    }
    await Promise.all(workers);
  }

  function applyHeaderStyle(sheet, columnCount) {
    for (var c = 0; c < columnCount; c++) {
      var address = XLSX.utils.encode_cell({ r: 0, c: c });
      if (!sheet[address]) sheet[address] = { t: 's', v: '' };
      sheet[address].s = {
        font: { bold: true, color: { rgb: 'FFFFFF' }, name: 'Microsoft YaHei', sz: 11 },
        fill: { patternType: 'solid', fgColor: { rgb: '722ED1' } },
        alignment: { vertical: 'center', horizontal: 'left', wrapText: true },
        border: {
          top: { style: 'thin', color: { rgb: '5B21B6' } },
          bottom: { style: 'thin', color: { rgb: '5B21B6' } },
          left: { style: 'thin', color: { rgb: '5B21B6' } },
          right: { style: 'thin', color: { rgb: '5B21B6' } }
        }
      };
    }
    sheet['!rows'] = sheet['!rows'] || [];
    sheet['!rows'][0] = { hpt: 24 };
  }

  function applyFieldStateStyle(sheet, rowCount, visibleColumn, editableColumn) {
    if (visibleColumn < 0 && editableColumn < 0) return;
    [visibleColumn, editableColumn].forEach(function (column) {
      if (column < 0) return;
      for (var row = 1; row < rowCount; row++) {
        var address = XLSX.utils.encode_cell({ r: row, c: column });
        var cell = sheet[address];
        if (!cell || cell.v === undefined || cell.v === null || cell.v === '') continue;
        cell.s = {
          font: { color: { rgb: 'FF0000' }, bold: true }
        };
      }
    });
  }

  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  function writeWorkbook(roleRows, userRows, permissionRows, filename) {
    if (typeof XLSX === 'undefined' || !XLSX || !XLSX.utils) {
      throw new Error('Excel 组件未加载');
    }
    var workbook = XLSX.utils.book_new();
    var roleSheet = XLSX.utils.aoa_to_sheet(roleRows);
    roleSheet['!cols'] = [14, 18, 12, 18, 20, 12, 20, 14, 20, 14].map(function (width) { return { wch: width }; });
    applyHeaderStyle(roleSheet, roleRows[0].length);
    var userSheet = XLSX.utils.aoa_to_sheet(userRows);
    userSheet['!cols'] = [14, 18, 12, 18, 20, 14, 18, 16, 14].map(function (width) { return { wch: width }; });
    applyHeaderStyle(userSheet, userRows[0].length);
    var permissionSheet = XLSX.utils.aoa_to_sheet(permissionRows);
    permissionSheet['!cols'] = [14, 18, 12, 18, 20, 14, 14, 22, 24, 20, 12, 14, 30, 18, 36, 14].map(function (width) { return { wch: width }; });
    applyHeaderStyle(permissionSheet, permissionRows[0].length);
    applyFieldStateStyle(
      permissionSheet,
      permissionRows.length,
      permissionRows[0].indexOf('可见'),
      permissionRows[0].indexOf('可编辑')
    );
    XLSX.utils.book_append_sheet(workbook, roleSheet, '角色信息');
    XLSX.utils.book_append_sheet(workbook, userSheet, '关联人员');
    XLSX.utils.book_append_sheet(workbook, permissionSheet, '角色权限');

    var output = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    var blob = new Blob([output], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    downloadBlob(blob, filename);
  }

  function getMapValue(map, id) {
    if (!map) return undefined;
    var key = String(id);
    if (typeof map.get === 'function') return map.get(key);
    return map[key];
  }

  async function collectExportData(app, roles, gen) {
    var usersByRoleId = new Map();
    var detailsByRoleId = new Map();
    var resourceList = [];
    var resourceTree = [];
    var resourceTreeError = null;
    var failed = [];
    var completed = 0;
    var resourceTreePromise = apiCall('/auth2/resource/resourceTreeListForRole', { appId: app.id })
      .then(function (data) {
        if (!Array.isArray(data)) throw new Error('资源树返回格式异常');
        resourceTree = data;
        resourceList = CORE.flattenResources(data);
      })
      .catch(function (e) {
        if (gen !== state.generation) return;
        resourceTreeError = e;
      });

    await runWithConcurrency(roles, 5, async function (role) {
      if (gen !== state.generation) return;
      try {
        var detail = await apiCall('/auth2/role/selectRoleDetail', { id: role.id });
        if (gen !== state.generation) return;
        if (!detail || typeof detail !== 'object') throw new Error('角色详情为空');
        var isAll = detail.allPermission === 1 || detail.allPermission === true;
        if (!isAll && !Array.isArray(detail.roleResourceList)) {
          throw new Error('角色详情未返回 roleResourceList');
        }
        detailsByRoleId.set(String(role.id), detail);

        var data = await apiCall('/auth2/role/selectUser', { id: role.id, nickNameList: [] });
        if (gen !== state.generation) return;
        if (!Array.isArray(data)) throw new Error('关联用户返回格式异常');
        usersByRoleId.set(String(role.id), data);
      } catch (e) {
        if (gen !== state.generation) return;
        failed.push({ role: role, message: e.message });
      }
      completed++;
      if (gen === state.generation) {
        setRoleStatus('正在获取角色权限与关联用户 ' + completed + '/' + roles.length, 'info');
      }
    });
    await resourceTreePromise;
    if (gen !== state.generation) return null;
    return {
      usersByRoleId: usersByRoleId,
      detailsByRoleId: detailsByRoleId,
      resourceList: resourceList,
      resourceTree: resourceTree,
      resourceTreeError: resourceTreeError,
      failed: failed
    };
  }

  function exportErrorOf(data) {
    if (!data) return '';
    if (data.failed.length) {
      return '导出失败：以下角色权限或关联用户获取失败：' + data.failed.map(function (item) {
        return (item.role.roleCode || item.role.roleName || item.role.id) + '（' + item.message + '）';
      }).join('；');
    }
    if (data.resourceTreeError) {
      return '导出失败：资源树获取失败：' + data.resourceTreeError.message;
    }
    return '';
  }

  function selectedRolesForExport() {
    return state.roles.filter(function (role) {
      return state.selectedRoleIds.has(String(role.id));
    });
  }

  async function handleExport() {
    if (state.exporting) return;
    var app = getSelectedApp();
    var roles = selectedRolesForExport();
    if (!app || !roles.length) return;

    var gen = state.generation;
    state.exporting = true;
    updateRoleToolbar();
    setRoleStatus('正在获取角色权限与关联用户 0/' + roles.length, 'info');
    try {
      var data = await collectExportData(app, roles, gen);
      if (gen !== state.generation || !data) return;
      var errorText = exportErrorOf(data);
      if (errorText) {
        setRoleStatus(errorText, 'error');
        return;
      }
      var roleRows = CORE.buildRoleSheetData(app, roles, data.usersByRoleId);
      var userRows = CORE.buildUserSheetData(app, roles, data.usersByRoleId);
      var permissionRows = CORE.buildRolePermissionSheetData(app, roles, data.detailsByRoleId, data.resourceList);
      var filename = CORE.buildExportFileName(window.location.hostname, app.appCode, new Date());
      writeWorkbook(roleRows, userRows, permissionRows, filename);
      setRoleStatus('已导出 ' + roles.length + ' 个角色、' + (userRows.length - 1) + ' 条角色-人员关系、' + (permissionRows.length - 1) + ' 条角色权限', 'success');
    } catch (e) {
      if (gen !== state.generation || e.stale) return;
      setRoleStatus('导出失败：' + e.message, 'error');
    } finally {
      if (gen === state.generation) {
        state.exporting = false;
        updateRoleToolbar();
      }
    }
  }

  async function handleExportHtml() {
    if (state.exporting) return;
    var app = getSelectedApp();
    var roles = selectedRolesForExport();
    if (!app || !roles.length) return;

    var gen = state.generation;
    state.exporting = true;
    updateRoleToolbar();
    setRoleStatus('正在获取角色权限与关联用户 0/' + roles.length, 'info');
    try {
      var data = await collectExportData(app, roles, gen);
      if (gen !== state.generation || !data) return;
      var errorText = exportErrorOf(data);
      if (errorText) {
        setRoleStatus(errorText, 'error');
        return;
      }
      var roleTrees = CORE.buildRolePermissionTree(roles, data.detailsByRoleId, data.resourceTree);
      var html = buildRoleHtmlExport(app, roles, data, roleTrees);
      var filename = CORE.buildHtmlExportFileName(window.location.hostname, app.appCode, new Date());
      downloadBlob(new Blob([html], { type: 'text/html;charset=utf-8' }), filename);
      var permissionCount = roleTrees.reduce(function (sum, item) {
        return sum + (item.permissionCount || 0) + (item.unresolved ? item.unresolved.length : 0);
      }, 0);
      setRoleStatus('已导出 HTML：' + roles.length + ' 个角色、' + permissionCount + ' 条角色权限', 'success');
    } catch (e) {
      if (gen !== state.generation || e.stale) return;
      setRoleStatus('导出失败：' + e.message, 'error');
    } finally {
      if (gen === state.generation) {
        state.exporting = false;
        updateRoleToolbar();
      }
    }
  }

  function escapeHtml(value) {
    return String(value === undefined || value === null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }

  function permissionTypeClass(node) {
    if (node.isFieldDetail) return 'field-detail';
    var map = { '目录': 'dir', '菜单': 'menu', '按钮': 'button', '字段': 'field', '数据': 'data' };
    return map[node.typeName] || 'unknown';
  }

  function renderFieldStateValue(value) {
    var text = value || '未返回';
    if (text === '是') return '<span class="state-yes">是</span>';
    if (text === '否') return '<span class="state-no">否</span>';
    return escapeHtml(text);
  }

  function renderPermissionTreeNode(node) {
    var badge = '<span class="badge badge-' + permissionTypeClass(node) + '">' + escapeHtml(node.typeName || '节点') + '</span>';
    var name = '<span class="node-name">' + escapeHtml(node.name || ('ID ' + node.id)) + '</span>';
    var metaParts = [];
    if (node.perms) metaParts.push('权限字符：' + escapeHtml(node.perms));
    if (node.code) metaParts.push('编码：' + escapeHtml(node.code));
    if (node.pageKey) metaParts.push('pageKey：' + escapeHtml(node.pageKey));
    if (node.path) metaParts.push('路由：' + escapeHtml(node.path));
    var tags = [];
    if (node.granted) tags.push('<span class="tag tag-granted">' + escapeHtml(node.basis || '已授权') + '</span>');
    else tags.push('<span class="tag tag-context">上级路径</span>');
    if (node.isFieldDetail && node.granted) {
      tags.push('<span class="tag tag-visible">可见：' + renderFieldStateValue(node.visible) + '</span>');
      tags.push('<span class="tag tag-editable">可编辑：' + renderFieldStateValue(node.editable) + '</span>');
    }
    var meta = metaParts.length ? '<span class="node-meta">' + metaParts.join('；') + '</span>' : '';
    var line = '<div class="node-line">' + badge + name + meta + tags.join('') + '</div>';
    var children = node.children || [];
    if (!children.length) {
      return '<div class="tree-node leaf' + (node.granted ? '' : ' context') + '">' + line + '</div>';
    }
    return '<details class="tree-node' + (node.granted ? '' : ' context') + '" open><summary>' + line + '</summary><div class="tree-children">' +
      children.map(renderPermissionTreeNode).join('') + '</div></details>';
  }

  function buildRoleHtmlExport(app, roles, data, roleTrees) {
    var host = window.location.hostname;
    var exportedAt = new Date().toLocaleString('zh-CN', { hour12: false });
    var totalUsers = 0;
    roles.forEach(function (role) {
      var users = getMapValue(data.usersByRoleId, role.id);
      totalUsers += Array.isArray(users) ? users.length : 0;
    });
    var sidebar = roleTrees.map(function (treeItem, index) {
      var role = treeItem.role;
      var status = !treeItem.hasDetail ? '详情失败' : treeItem.allPermission ? '全部权限' : (treeItem.permissionCount ? '显式授权' : '未配置权限');
      return '<a href="#" class="role-link' + (index === 0 ? ' active' : '') + '" data-index="' + index + '">' +
        '<span class="role-link-name">' + escapeHtml(role.roleName || role.roleCode || role.id) + '</span>' +
        '<span class="role-link-code">' + escapeHtml(role.roleCode || '') + '</span>' +
        '<span class="role-link-status">' + escapeHtml(status) + '</span></a>';
    }).join('');

    var sections = roleTrees.map(function (treeItem, index) {
      var role = treeItem.role;
      var users = getMapValue(data.usersByRoleId, role.id);
      users = Array.isArray(users) ? users : [];
      var userRows = users.map(function (user) {
        var info = user || {};
        var userId = info.userId !== undefined && info.userId !== null ? info.userId : info.id;
        return '<tr><td>' + escapeHtml(userId) + '</td><td>' + escapeHtml(info.userName) + '</td><td>' +
          escapeHtml(info.nickName) + '</td><td>' + escapeHtml(info.userTypeName) + '</td></tr>';
      }).join('');
      var userTable = users.length
        ? '<div class="table-wrap"><table><thead><tr><th>用户ID</th><th>用户账号</th><th>用户名称</th><th>用户类型</th></tr></thead><tbody>' + userRows + '</tbody></table></div>'
        : '<div class="empty">无关联人员</div>';

      var statusLabel = !treeItem.hasDetail
        ? '角色详情未返回'
        : treeItem.allPermission
          ? '全部权限（无需单独配置）'
          : (treeItem.permissionCount ? '显式授权（共 ' + treeItem.permissionCount + ' 个节点）' : '未配置任何权限');
      var treeHtml;
      if (!treeItem.hasDetail) {
        treeHtml = '<div class="empty error">角色详情获取失败，无法展示权限树。</div>';
      } else if (!treeItem.tree.length) {
        treeHtml = '<div class="empty">' + (treeItem.allPermission ? '资源树为空，该角色为全部权限。' : '该角色未配置任何权限。') + '</div>';
      } else {
        var note = treeItem.allPermission
          ? '该角色为全部权限，以下展示资源树中的全部菜单 / 按钮 / 字段节点（共 ' + treeItem.permissionCount + ' 个）。'
          : '展示已授权节点及上级路径；标记「上级路径」的节点未直接授权，仅用于表达层级。';
        treeHtml = '<div class="tree-note">' + escapeHtml(note) + '</div>' +
          '<div class="tree-actions"><button type="button" class="toggle-all" data-open="1">收起全部</button></div>' +
          '<div class="tree-root">' + treeItem.tree.map(renderPermissionTreeNode).join('') + '</div>';
      }
      var unresolved = '';
      if (treeItem.unresolved && treeItem.unresolved.length) {
        unresolved = '<div class="unresolved"><h4>资源树中未找到的资源ID</h4><ul>' + treeItem.unresolved.map(function (item) {
          return '<li>' + escapeHtml(item.resourceId) + '</li>';
        }).join('') + '</ul></div>';
      }
      return '<section class="role-section' + (index === 0 ? ' active' : '') + '" data-index="' + index + '">' +
        '<div class="role-head"><h2>' + escapeHtml(role.roleName || role.roleCode || role.id) + '</h2>' +
        '<div class="role-meta">应用：' + escapeHtml(app.appCode) + ' / ' + escapeHtml(app.appName) +
        ' ｜ 角色编码：' + escapeHtml(role.roleCode) + ' ｜ 角色ID：' + escapeHtml(role.id) +
        ' ｜ 状态：' + escapeHtml(statusLabel) + '</div></div>' +
        '<h3>关联人员（' + users.length + '）</h3>' + userTable +
        '<h3>权限树</h3>' + treeHtml + unresolved + '</section>';
    }).join('');

    return [
      '<!DOCTYPE html>',
      '<html lang="zh-CN">',
      '<head>',
      '<meta charset="UTF-8">',
      '<meta name="viewport" content="width=device-width, initial-scale=1.0">',
      '<title>角色权限树 - ' + escapeHtml(app.appCode) + '</title>',
      '<style>',
      '*{box-sizing:border-box}',
      'body{margin:0;background:#f5f7fa;color:#1f2329;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;font-size:14px;line-height:1.6}',
      '.app-shell{display:flex;min-height:100vh}',
      '.sidebar{width:250px;flex:0 0 250px;background:#1f2b3a;color:#fff;padding:18px 12px;position:sticky;top:0;align-self:flex-start;height:100vh;overflow:auto}',
      '.sidebar h1{font-size:16px;margin:0 8px 6px;color:#fff}',
      '.sidebar .sub{font-size:12px;color:#b8c4d3;margin:0 8px 14px;word-break:break-all}',
      '.role-link{display:flex;flex-wrap:wrap;gap:2px 8px;align-items:baseline;padding:9px 10px;border-radius:6px;color:#dce5ef;text-decoration:none;margin-bottom:4px;border-left:3px solid transparent}',
      '.role-link:hover{background:rgba(255,255,255,.08)}',
      '.role-link.active{background:rgba(114,46,209,.45);border-left-color:#b37feb;color:#fff}',
      '.role-link-name{font-weight:700;word-break:break-all}',
      '.role-link-code{font-size:12px;color:#b8c4d3}',
      '.role-link-status{width:100%;font-size:11px;color:#9fb3c8}',
      '.main{flex:1;min-width:0;padding:22px 26px}',
      '.page-head{margin-bottom:18px}',
      '.page-head h1{margin:0 0 6px;font-size:20px}',
      '.page-meta{font-size:12px;color:#6b7785;word-break:break-all}',
      '.role-section{display:none;background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:18px 20px;margin-bottom:18px}',
      '.role-section.active{display:block}',
      '.role-head{border-bottom:1px solid #eef0f3;padding-bottom:12px;margin-bottom:14px}',
      '.role-head h2{margin:0 0 4px;font-size:18px}',
      '.role-meta{font-size:12px;color:#6b7785;word-break:break-all}',
      'h3{font-size:14px;margin:16px 0 8px;color:#303a45}',
      '.table-wrap{overflow:auto}',
      'table{width:100%;border-collapse:collapse;font-size:13px}',
      'th,td{border:1px solid #e5e7eb;padding:7px 9px;text-align:left;white-space:nowrap}',
      'th{background:#f7f5fb;color:#4a2a82;font-weight:700}',
      '.empty{padding:18px 12px;color:#8c98a4;text-align:center;background:#fafafa;border-radius:6px}',
      '.empty.error{color:#cf1322;background:#fff2f0}',
      '.tree-note{font-size:12px;color:#6b7785;margin-bottom:8px}',
      '.tree-actions{margin-bottom:8px}',
      '.toggle-all{height:26px;padding:0 10px;border:1px solid #d9d9d9;border-radius:4px;background:#fff;cursor:pointer}',
      '.tree-root{border:1px solid #eef0f3;border-radius:8px;padding:8px 10px;background:#fcfbff}',
      '.tree-node{margin:3px 0}',
      '.tree-node summary{cursor:pointer}',
      '.tree-node summary::-webkit-details-marker{color:#722ed1}',
      '.tree-node.leaf{padding-left:18px}',
      '.tree-node.context > summary, .tree-node.context.leaf{color:#8c98a4}',
      '.tree-children{margin-left:18px;padding-left:10px;border-left:1px dashed #d8d0e8}',
      '.node-line{display:flex;flex-wrap:wrap;align-items:baseline;gap:5px 8px;padding:4px 6px;border-radius:4px}',
      '.node-line:hover{background:#f5efff}',
      '.node-name{font-weight:600}',
      '.node-meta{font-size:12px;color:#7a8694;word-break:break-all}',
      '.badge{display:inline-block;padding:1px 6px;border-radius:3px;font-size:11px;white-space:nowrap}',
      '.badge-dir{background:#fff7e6;color:#d46b08}',
      '.badge-menu{background:#e6f4ff;color:#1677ff}',
      '.badge-button{background:#f6ffed;color:#389e0d}',
      '.badge-field,.badge-field-detail{background:#f9f0ff;color:#722ed1}',
      '.badge-data{background:#e6fffb;color:#08979c}',
      '.badge-unknown{background:#f5f5f5;color:#8c8c8c}',
      '.tag{display:inline-block;padding:1px 6px;border-radius:3px;font-size:11px;white-space:nowrap}',
      '.tag-granted{background:#f6ffed;color:#389e0d;border:1px solid #b7eb8f}',
      '.tag-context{background:#f5f5f5;color:#8c8c8c;border:1px solid #d9d9d9}',
      '.tag-visible{background:#fffbe6;color:#ad6800;border:1px solid #ffe58f}',
      '.tag-editable{background:#f9f0ff;color:#722ed1;border:1px solid #d3adf7}',
      '.state-yes{color:#ff0000;font-weight:700}',
      '.state-no{color:#000000}',
      '.unresolved{margin-top:14px;padding:10px 12px;border-radius:6px;background:#fffbe6;border:1px solid #ffe58f}',
      '.unresolved h4{margin:0 0 6px;font-size:13px}',
      '.unresolved ul{margin:0;padding-left:18px}',
      '.footer-note{margin-top:16px;font-size:12px;color:#8c98a4;text-align:center}',
      '@media(max-width:800px){.app-shell{display:block}.sidebar{width:100%;height:auto;position:static;display:flex;flex-wrap:wrap;gap:4px}.sidebar h1,.sidebar .sub{width:100%}.role-link{flex:1 1 180px}.main{padding:14px}}',
      '</style>',
      '</head>',
      '<body>',
      '<div class="app-shell">',
      '<aside class="sidebar">',
      '<h1>角色权限树</h1>',
      '<div class="sub">' + escapeHtml(host) + '<br>' + escapeHtml(app.appCode) + ' / ' + escapeHtml(app.appName) + '</div>',
      sidebar,
      '</aside>',
      '<main class="main">',
      '<div class="page-head"><h1>角色权限导出（树形）</h1>',
      '<div class="page-meta">导出时间：' + escapeHtml(exportedAt) + ' ｜ 角色：' + roles.length + ' 个 ｜ 关联人员：' + totalUsers + ' 条 ｜ 只读导出</div></div>',
      sections,
      '<div class="footer-note">本文件由 Auth Role Export 在浏览器本地生成；仅包含查询接口返回的数据，不修改任何权限。</div>',
      '</main>',
      '</div>',
      '<script>',
      '(function(){',
      '  function activate(index){',
      '    var links=document.querySelectorAll(".role-link");',
      '    var sections=document.querySelectorAll(".role-section");',
      '    for(var i=0;i<links.length;i++){ links[i].classList.toggle("active", links[i].getAttribute("data-index") === index); }',
      '    for(var j=0;j<sections.length;j++){ sections[j].classList.toggle("active", sections[j].getAttribute("data-index") === index); }',
      '  }',
      '  var roleLinks=document.querySelectorAll(".role-link");',
      '  for(var i=0;i<roleLinks.length;i++){',
      '    roleLinks[i].addEventListener("click", function(event){',
      '      event.preventDefault();',
      '      activate(this.getAttribute("data-index"));',
      '    });',
      '  }',
      '  var toggleButtons=document.querySelectorAll(".toggle-all");',
      '  for(var k=0;k<toggleButtons.length;k++){',
      '    toggleButtons[k].addEventListener("click", function(){',
      '      var section=this.closest(".role-section");',
      '      var open=this.getAttribute("data-open") !== "1";',
      '      var nodes=section ? section.querySelectorAll("details") : [];',
      '      for(var n=0;n<nodes.length;n++){ nodes[n].open=open; }',
      '      this.setAttribute("data-open", open ? "1" : "0");',
      '      this.textContent=open ? "收起全部" : "展开全部";',
      '    });',
      '  }',
      '})();',
      '</script>',
      '</body>',
      '</html>'
    ].join('\n');
  }

  // ==================== 资源权限反查 ====================

  async function loadResourcesInternal(gen) {
    var app = getSelectedApp();
    if (!app) return;
    state.resourcesLoading = true;
    state.resourcesError = '';
    setQueryStatus('正在加载资源树...', 'info');
    renderResourceList();
    updateQueryButton();
    try {
      var data = await apiCall('/auth2/resource/resourceTreeListForRole', { appId: app.id });
      if (gen !== state.generation) return;
      if (!Array.isArray(data)) throw new Error('资源树返回格式异常');
      state.resources = CORE.flattenResources(data);
      state.resourcesLoadedForApp = String(app.id);
      setQueryStatus(state.resources.length ? '' : '该应用暂无资源节点', state.resources.length ? '' : 'info');
    } catch (e) {
      if (gen !== state.generation || e.stale) return;
      state.resources = [];
      state.resourcesLoadedForApp = '';
      state.resourcesError = e.message;
      setQueryStatus('资源树加载失败：' + e.message, 'error');
    } finally {
      if (gen === state.generation) {
        state.resourcesLoading = false;
        renderResourceList();
        renderTargetInfo();
        updateQueryButton();
      }
    }
  }

  function renderResourceList() {
    if (!els.resList) return;
    els.resList.innerHTML = '';

    function empty(text) {
      var div = document.createElement('div');
      div.className = 'are-res-empty';
      div.textContent = text;
      els.resList.appendChild(div);
    }

    if (!state.appId) {
      empty('请先选择应用');
      return;
    }
    if (state.resourcesLoading && !state.resources.length) {
      empty('正在加载资源树...');
      return;
    }
    if (state.resourcesError) {
      empty('资源树加载失败：' + state.resourcesError);
      return;
    }
    if (state.resourcesLoadedForApp !== String(state.appId)) {
      empty('正在加载资源树...');
      return;
    }
    if (!state.resources.length) {
      empty('该应用暂无资源节点');
      return;
    }

    var list = CORE.filterResources(state.resources, state.resSearch, state.resType);
    if (!list.length) {
      empty('没有匹配的资源节点');
      return;
    }

    var fragment = document.createDocumentFragment();
    list.forEach(function (item) {
      var label = document.createElement('label');
      label.className = 'are-resource-row';
      label.setAttribute('data-resource-id', String(item.id));
      if (item.isFieldDetail) label.setAttribute('data-field-detail', 'true');

      var radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'are-resource';
      radio.disabled = state.querying;
      radio.checked = !!state.selectedResource && String(state.selectedResource.id) === String(item.id);
      radio.addEventListener('change', function () {
        if (!radio.checked) return;
        selectResource(item);
      });
      label.appendChild(radio);

      var badge = document.createElement('span');
      badge.className = 'are-type-badge';
      badge.textContent = item.typeName;
      label.appendChild(badge);

      var name = document.createElement('span');
      name.className = 'are-res-name';
      name.textContent = item.node && item.node.name ? String(item.node.name) : ('id=' + item.id);
      label.appendChild(name);

      if (item.path) {
        var path = document.createElement('span');
        path.className = 'are-res-path';
        path.textContent = item.path;
        label.appendChild(path);
      }
      var metaParts = [];
      if (item.node && item.node.perms) metaParts.push('权限字符：' + item.node.perms);
      if (item.node && item.node.pageKey) metaParts.push('pageKey：' + item.node.pageKey);
      if (item.node && item.node.code) metaParts.push('编码：' + item.node.code);
      if (metaParts.length) {
        var meta = document.createElement('span');
        meta.className = 'are-res-meta';
        meta.textContent = metaParts.join('；');
        label.appendChild(meta);
      }
      fragment.appendChild(label);
    });
    els.resList.appendChild(fragment);
  }

  function selectResource(item) {
    state.selectedResource = item;
    state.queryResult = null;
    renderTargetInfo();
    renderResult();
    renderResourceList();
    updateQueryButton();
  }

  function renderTargetInfo() {
    if (!els.targetInfo) return;
    if (!state.selectedResource) {
      els.targetInfo.textContent = '请先选择应用与资源节点';
      return;
    }
    var item = state.selectedResource;
    var node = item.node || {};
    var parts = ['目标：' + item.typeName + '「' + (node.name || '') + '」'];
    if (item.path) parts.push('路径：' + item.path);
    var extra = [];
    if (node.perms) extra.push('权限字符：' + node.perms);
    if (node.pageKey) extra.push('pageKey：' + node.pageKey);
    if (node.path) extra.push('路由：' + node.path);
    if (extra.length) parts.push(extra.join('；'));
    els.targetInfo.textContent = parts.join('  ');
  }

  function updateQueryButton() {
    if (!els.queryBtn) return;
    var app = getSelectedApp();
    var rolesReady = !!app && !!state.rolesLoadedForApp &&
      String(state.rolesLoadedForApp) === String(app.id) && !state.rolesLoading;
    var resourcesReady = !!app && !!state.resourcesLoadedForApp &&
      String(state.resourcesLoadedForApp) === String(app.id) && !state.resourcesLoading;
    var canQuery = !!app && !!state.selectedResource && !state.querying && rolesReady && resourcesReady;
    els.queryBtn.disabled = !canQuery;
    els.queryBtn.textContent = state.querying ? '查询中...' : '查询角色权限';
  }

  async function ensurePermissionIndex(app, gen) {
    if (state.permissionCache && String(state.permissionCache.appId) === String(app.id)) {
      return state.permissionCache;
    }
    var index = CORE.createPermissionIndex();
    var roles = state.roles.slice();
    var total = roles.length;
    var completed = 0;
    await runWithConcurrency(roles, 5, async function (role) {
      if (gen !== state.generation) return;
      try {
        var detail = await apiCall('/auth2/role/selectRoleDetail', { id: role.id });
        if (gen !== state.generation) return;
        CORE.addRoleDetailToIndex(index, role.id, detail);
      } catch (e) {
        if (gen !== state.generation) return;
        CORE.markRoleFailed(index, role.id, e.message);
      }
      completed++;
      if (gen === state.generation) {
        setQueryStatus('正在加载角色权限 ' + completed + '/' + total, 'info');
      }
    });
    if (gen !== state.generation) throw newStaleError();
    state.permissionCache = { appId: String(app.id), index: index, loadedAt: Date.now() };
    return state.permissionCache;
  }

  async function handleQuery() {
    if (state.querying) return;
    var app = getSelectedApp();
    var item = state.selectedResource;
    if (!app || !item) return;
    if (state.rolesLoadedForApp !== String(app.id)) {
      setQueryStatus('角色列表尚未加载完成，请稍候或点击刷新数据', 'warn');
      return;
    }

    var gen = state.generation;
    var seq = ++state.querySeq;
    state.querying = true;
    state.queryResult = null;
    renderResourceList();
    updateQueryButton();
    renderResult();
    setQueryStatus('正在加载角色权限...', 'info');

    try {
      var cache = await ensurePermissionIndex(app, gen);
      if (gen !== state.generation || seq !== state.querySeq) return;
      var index = cache.index;
      var rows = CORE.matchRolesForResource(state.roles, index, item.id, item.isFieldDetail);
      var failedLabels = [];
      state.roles.forEach(function (role) {
        if (index.failed.has(String(role.id))) {
          failedLabels.push(role.roleCode || role.roleName || String(role.id));
        }
      });
      state.queryResult = {
        item: item,
        rows: rows,
        totalRoles: state.roles.length,
        failedCount: index.failed.size,
        failedRoleLabels: failedLabels
      };
      renderResult();
      if (index.failed.size > 0) {
        setQueryStatus('部分角色详情获取失败，结果可能不完整', 'warn');
      } else {
        setQueryStatus('', '');
      }
    } catch (e) {
      if (gen !== state.generation || e.stale) return;
      state.queryResult = null;
      renderResult();
      setQueryStatus('查询失败：' + e.message, 'error');
    } finally {
      if (seq === state.querySeq) {
        state.querying = false;
        if (shadow) {
          renderResourceList();
          updateQueryButton();
        }
      }
    }
  }

  function renderResult() {
    if (!els.resultHead || !els.resultTbody) return;
    els.resultHead.innerHTML = '';
    els.resultTbody.innerHTML = '';
    if (els.querySummary) {
      els.querySummary.textContent = '';
      els.querySummary.className = 'are-summary';
    }

    var result = state.queryResult;
    if (!result) return;
    var isFieldDetail = !!result.item.isFieldDetail;
    var headers = ['角色编码', '角色名称', '命中依据']
      .concat(isFieldDetail ? ['可见', '可编辑'] : [])
      .concat(['关联用户数']);
    var headRow = document.createElement('tr');
    headers.forEach(function (title) {
      var th = document.createElement('th');
      th.textContent = title;
      headRow.appendChild(th);
    });
    els.resultHead.appendChild(headRow);

    if (!result.rows.length) {
      var message = '没有角色拥有该权限';
      if (result.failedCount >= result.totalRoles && result.totalRoles > 0) {
        message = '所有角色详情获取失败，无法判断权限归属，请稍后重试';
      } else if (result.failedCount > 0) {
        message = '已成功获取详情的角色中未命中，另有 ' + result.failedCount + ' 个角色详情获取失败';
      }
      addEmptyRow(els.resultTbody, message, headers.length, result.failedCount > 0 ? 'are-empty-error' : '');
      if (els.querySummary) {
        els.querySummary.textContent = '命中 0 个角色 / 共 ' + result.totalRoles + ' 个角色（详情失败 ' + result.failedCount + '）';
        els.querySummary.className = 'are-summary' + (result.failedCount > 0 ? ' are-warning' : '');
      }
      return;
    }

    var fragment = document.createDocumentFragment();
    result.rows.forEach(function (row) {
      var tr = document.createElement('tr');
      var cells = [row.role.roleCode, row.role.roleName, row.basis];
      if (isFieldDetail) cells.push(row.visible, row.editable);
      cells.push(row.role.associatedUser === undefined || row.role.associatedUser === null ? '' : String(row.role.associatedUser));
      cells.forEach(function (value) {
        var td = document.createElement('td');
        td.textContent = value === undefined || value === null ? '' : String(value);
        tr.appendChild(td);
      });
      fragment.appendChild(tr);
    });
    els.resultTbody.appendChild(fragment);

    if (els.querySummary) {
      var summary = '命中 ' + result.rows.length + ' 个角色 / 共 ' + result.totalRoles + ' 个角色（详情失败 ' + result.failedCount + '）';
      if (result.failedCount > 0) {
        summary += '：' + result.failedRoleLabels.join('、');
      }
      els.querySummary.textContent = summary;
      els.querySummary.className = 'are-summary' + (result.failedCount > 0 ? ' are-warning' : '');
    }
  }

  // ==================== 启动 ====================

  init();
})();
