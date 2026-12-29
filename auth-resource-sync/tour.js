/**
 * Auth Resource Sync - 面板使用引导（Tour）
 *
 * 为什么单独一个文件：tour 只负责"讲清楚怎么用"，不参与接口调用/同步逻辑；
 * 与 content.js 分开，改动互不影响，也方便以后单独维护引导文案。
 *
 * 交互原则：
 *   - 从面板里的「🎯 引导」按钮启动；
 *   - 使用 Shadow DOM 覆盖层，避免被页面/其他插件样式影响；
 *   - 按步骤切换资源同步 / 用户权限同步页签，只高亮讲解，不替用户点采集/执行；
 *   - 支持上一步/下一步/跳过，Esc 关闭，关闭后恢复进入引导前的页签。
 */
(function () {
  'use strict';

  var STEPS = [
    {
      tab: 'res',
      target: '.as-tabs',
      title: '先选对页签：两个功能怎么分工',
      content: '📦 资源同步：搬运目录/菜单/按钮/字段/数据资源，适合把一个功能模块从源环境搬到目标环境。👤 用户权限同步：复制某个账号的「应用 + 角色」，适合同环境照抄或跨环境给账号配一样权限。下面按顺序分别讲解。'
    },
    {
      tab: 'res',
      target: '#as-res-toolbar',
      title: '资源同步 ①：采集源环境和目标环境',
      content: '在源环境打开应用的「资源管理」，点「采集源数据」；再切到目标环境的同一应用页面，点「采集目标数据」。appId 一般留空自动检测；检测不到时可手动填写。采集成功后左右两棵树会显示节点数量。'
    },
    {
      tab: 'res',
      target: '#as-dev-tree',
      title: '资源同步 ②：在源数据树勾选要同步的节点',
      content: '在左侧「源数据」里搜索/展开，勾选要搬过去的节点。勾父节点会连带所有子孙（源节点会变蓝/选中）。如果只想改已有节点的配置，请用单点模式，不要整树勾选。'
    },
    {
      tab: 'res',
      target: '#as-test-tree',
      title: '资源同步 ③：在目标数据树选父节点',
      content: '右侧「目标数据」是要写入的位置。点选一个目录/菜单作为目标父节点，底部会显示选中的路径；按钮、字段不能作为父节点。没有选中目标父节点时，尽量先采集目标数据，否则可能会挂到根目录。'
    },
    {
      tab: 'res',
      target: '#as-queue-header',
      title: '资源同步 ④：批量还是单点？',
      content: '批量模式：把整棵子树搬到目标环境，适合新模块整体迁移。单点模式：把源环境某一个节点的配置覆盖到目标环境对应节点，类型必须一致，子节点不会跟着更新。点右上角「批量 / 单点」切换。'
    },
    {
      tab: 'res',
      target: '#as-queue-actions',
      title: '资源同步 ⑤：加入队列 → 执行队列',
      content: '批量模式勾好源节点、选好目标父节点后点「加入批量队列」；单点模式在源树只勾一个节点、目标树点选对应节点后点「更新到选中节点」。核对右侧队列后点「执行队列」。队列里可以逐条展开或删除。'
    },
    {
      tab: 'res',
      target: '#as-panel-header',
      title: '执行前的安全提示',
      content: '面板头部会显示当前环境和只读徽标：dev/test/sit/uat 默认可写；生产、预发和未知域名默认只读，只挡住写入，采集/预览仍可用。需要写入生产时必须点「开启写入」并完成两步确认，且只对当前页面会话有效，刷新即恢复只读。'
    },
    {
      tab: 'user',
      target: '#as-user-toolbar',
      title: '用户权限同步 ①：自动判定同步方式',
      content: '不需要手选方式：两个快照来自同一环境时按 ID 直连；来自不同环境时按应用编码 + 角色编码映射。刷新页面或切换环境后，面板会按实际采集到的环境自动判断。'
    },
    {
      tab: 'user',
      target: '#as-user-body',
      title: '用户权限同步 ②：先采源账号，再采目标账号',
      content: '在源环境输入源账号（模板账号）→ 点「采集源账号」；切到目标环境（或同环境）输入目标账号（要被修改的账号）→ 点「采集目标账号」。输入框旁边的环境徽标能区分同名账号。改了输入框后必须重新采集，预览会作废。'
    },
    {
      tab: 'user',
      target: '#as-user-preview',
      title: '用户权限同步 ③：核对差异预览',
      content: '两个账号都采集后自动算出差异：绿色 ✚ 新增、红色 ✖ 移除（最需要核对）、⚠ 无法映射（会被跳过）。同一环境按 ID 比较；跨环境按编码匹配，找不到编码不会猜。没有差异时执行按钮会置灰。'
    },
    {
      tab: 'user',
      target: '#as-user-actions',
      title: '用户权限同步 ④：执行、撤销与清空',
      content: '确认差异后点「执行同步」，按提示二次确认。执行后会自动回读校验，只改应用与角色，不动基础信息/数据权限/字段权限。成功后可用「撤销上次同步」恢复最近一次（若账号已被别人改动会拒绝撤销）。「清空」只清本地采集数据，不会改线上账号。'
    },
    {
      tab: 'user',
      target: '#as-tour-btn',
      title: '随时重看引导和详细帮助',
      content: '记不住可以先点任意页面的「🎯 引导」重看本 Tour；点旁边的「❓」打开详细帮助手册，里面有完整步骤、两个页签的区别、常见问题和安全边界。操作前建议先看差异预览，再执行。'
    }
  ];

  var active = false;
  var index = 0;
  var initialTab = 'res';
  var host = null;
  var shadow = null;

  function isVisible(element) {
    if (!element) return false;
    var style = window.getComputedStyle(element);
    if (!style || style.display === 'none' || style.visibility === 'hidden') return false;
    return !!(element.getClientRects && element.getClientRects().length);
  }

  function clickById(id) {
    var el = document.getElementById(id);
    if (el) el.click();
  }

  function getActiveTab() {
    var userTab = document.getElementById('as-tab-user');
    return userTab && userTab.classList.contains('as-tab-active') ? 'user' : 'res';
  }

  function switchTab(tab) {
    var id = tab === 'user' ? 'as-tab-user' : 'as-tab-res';
    var button = document.getElementById(id);
    if (button && !button.classList.contains('as-tab-active')) button.click();
  }

  function ensurePanelOpen() {
    var body = document.getElementById('as-body');
    if (body && body.style.display === 'none') {
      clickById('as-toggle');
    }
  }

  function getTipElement(id) {
    return shadow ? shadow.getElementById(id) : null;
  }

  function findTarget(step) {
    var target = document.querySelector(step.target);
    if (target && isVisible(target)) return target;
    var fallback = document.getElementById('as-body') || document.getElementById('as-panel-header');
    return fallback && isVisible(fallback) ? fallback : null;
  }

  function createHost() {
    host = document.createElement('div');
    host.id = 'as-tour-root';
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483650;pointer-events:none;';
    shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = [
      '<style>',
      ':host{all:initial;}',
      '.as-tour-root,.as-tour-root *{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;}',
      '.as-tour-blocker{position:fixed;inset:0;z-index:1;pointer-events:auto;background:transparent;}',
      '.as-tour-blanket{position:fixed;inset:0;z-index:2;pointer-events:none;background:rgba(0,0,0,.45);display:none;}',
      '.as-tour-ring{position:fixed;z-index:3;pointer-events:none;display:none;border:2px solid #1890ff;border-radius:7px;box-shadow:0 0 0 9999px rgba(0,0,0,.45),0 0 0 4px rgba(24,144,255,.22);transition:left .15s ease,top .15s ease,width .15s ease,height .15s ease;}',
      '.as-tour-tip{position:fixed;z-index:4;display:none;visibility:hidden;width:350px;max-width:calc(100vw - 24px);padding:14px 16px 12px;border-radius:10px;background:#fff;color:#1f2329;font-size:13px;line-height:1.65;box-shadow:0 12px 38px rgba(0,0,0,.28);border:1px solid #e5e7eb;pointer-events:auto;}',
      '.as-tour-head{display:flex;align-items:center;gap:8px;margin-bottom:7px;}',
      '.as-tour-badge{display:inline-block;padding:1px 7px;border-radius:10px;background:#e6f4ff;color:#1677ff;font-size:11px;font-weight:600;white-space:nowrap;}',
      '.as-tour-progress{margin-left:auto;color:#8c8c8c;font-size:12px;white-space:nowrap;}',
      '.as-tour-close{border:none;background:transparent;color:#8c8c8c;font-size:20px;line-height:1;cursor:pointer;padding:0 2px;}',
      '.as-tour-close:hover{color:#ff4d4f;}',
      '.as-tour-title{font-size:15px;font-weight:700;margin-bottom:5px;color:#1f2329;}',
      '.as-tour-content{color:#595959;font-size:13px;}',
      '.as-tour-foot{display:flex;align-items:center;gap:8px;margin-top:13px;}',
      '.as-tour-spacer{flex:1;}',
      '.as-tour-btn{height:30px;padding:0 12px;border:1px solid #d9d9d9;border-radius:5px;background:#fff;color:#1f2329;font-size:12px;cursor:pointer;white-space:nowrap;}',
      '.as-tour-btn:hover:not(:disabled){border-color:#4096ff;color:#1677ff;}',
      '.as-tour-btn:disabled{opacity:.45;cursor:not-allowed;}',
      '.as-tour-btn-primary{background:#1677ff;border-color:#1677ff;color:#fff;}',
      '.as-tour-btn-primary:hover:not(:disabled){background:#4096ff;border-color:#4096ff;color:#fff;}',
      '.as-tour-btn-link{border-color:transparent;color:#8c8c8c;padding:0 6px;}',
      '</style>',
      '<div class="as-tour-root">',
      '  <div class="as-tour-blocker" id="as-tour-blocker"></div>',
      '  <div class="as-tour-blanket" id="as-tour-blanket"></div>',
      '  <div class="as-tour-ring" id="as-tour-ring"></div>',
      '  <div class="as-tour-tip" id="as-tour-tip" role="dialog" aria-modal="true" aria-live="polite">',
      '    <div class="as-tour-head"><span class="as-tour-badge">使用引导</span><span class="as-tour-progress" id="as-tour-progress"></span><button type="button" class="as-tour-close" id="as-tour-close" title="关闭引导" aria-label="关闭引导">×</button></div>',
      '    <div class="as-tour-title" id="as-tour-title"></div>',
      '    <div class="as-tour-content" id="as-tour-content"></div>',
      '    <div class="as-tour-foot">',
      '      <button type="button" class="as-tour-btn as-tour-btn-link" id="as-tour-skip">跳过引导</button>',
      '      <span class="as-tour-spacer"></span>',
      '      <button type="button" class="as-tour-btn" id="as-tour-prev">上一步</button>',
      '      <button type="button" class="as-tour-btn as-tour-btn-primary" id="as-tour-next">下一步</button>',
      '    </div>',
      '  </div>',
      '</div>'
    ].join('');

    shadow.getElementById('as-tour-close').addEventListener('click', function () { close(true); });
    shadow.getElementById('as-tour-skip').addEventListener('click', function () { close(true); });
    shadow.getElementById('as-tour-prev').addEventListener('click', function () {
      if (index > 0) { index -= 1; renderStep(); }
    });
    shadow.getElementById('as-tour-next').addEventListener('click', function () {
      if (index >= STEPS.length - 1) { close(true); return; }
      index += 1; renderStep();
    });
    document.body.appendChild(host);
  }

  function positionTip(target) {
    var tip = getTipElement('as-tour-tip');
    var ring = getTipElement('as-tour-ring');
    var blanket = getTipElement('as-tour-blanket');
    if (!tip || !ring || !blanket) return;

    tip.style.display = 'block';
    tip.style.visibility = 'hidden';
    var tipWidth = tip.offsetWidth;
    var tipHeight = tip.offsetHeight;
    var viewportWidth = window.innerWidth;
    var viewportHeight = window.innerHeight;
    var left;
    var top;

    if (target) {
      try { target.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { /* ignore */ }
      var rect = target.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        var padding = 4;
        ring.style.display = 'block';
        ring.style.left = Math.max(0, rect.left - padding) + 'px';
        ring.style.top = Math.max(0, rect.top - padding) + 'px';
        ring.style.width = Math.max(0, rect.width + padding * 2) + 'px';
        ring.style.height = Math.max(0, rect.height + padding * 2) + 'px';
        blanket.style.display = 'none';

        left = rect.left + rect.width / 2 - tipWidth / 2;
        left = Math.max(12, Math.min(left, viewportWidth - tipWidth - 12));
        top = rect.bottom + 14;
        if (top + tipHeight > viewportHeight - 12) {
          top = rect.top - tipHeight - 14;
        }
        if (top < 12) top = 12;
      } else {
        ring.style.display = 'none';
        blanket.style.display = 'block';
        left = (viewportWidth - tipWidth) / 2;
        top = (viewportHeight - tipHeight) / 2;
      }
    } else {
      ring.style.display = 'none';
      blanket.style.display = 'block';
      left = (viewportWidth - tipWidth) / 2;
      top = (viewportHeight - tipHeight) / 2;
    }

    tip.style.left = Math.max(12, Math.min(left, viewportWidth - tipWidth - 12)) + 'px';
    tip.style.top = Math.max(12, Math.min(top, viewportHeight - tipHeight - 12)) + 'px';
    tip.style.visibility = 'visible';
  }

  function renderStep() {
    if (!active) return;
    var step = STEPS[index];
    if (step.tab) switchTab(step.tab);

    setTimeout(function () {
      if (!active) return;
      var progress = getTipElement('as-tour-progress');
      var title = getTipElement('as-tour-title');
      var content = getTipElement('as-tour-content');
      var prev = getTipElement('as-tour-prev');
      var next = getTipElement('as-tour-next');
      if (!progress || !title || !content || !prev || !next) return;
      progress.textContent = (index + 1) + ' / ' + STEPS.length;
      title.textContent = step.title;
      content.textContent = step.content;
      prev.disabled = index === 0;
      next.textContent = index === STEPS.length - 1 ? '完成' : '下一步';
      positionTip(findTarget(step));
    }, step.tab ? 100 : 0);
  }

  function onKeyDown(event) {
    if (!active) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
    } else if (event.key === 'ArrowRight' && index < STEPS.length - 1) {
      event.preventDefault();
      index += 1;
      renderStep();
    } else if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      index -= 1;
      renderStep();
    }
  }

  function onResize() {
    if (!active) return;
    positionTip(findTarget(STEPS[index]));
  }

  function close(restoreTab) {
    if (!active && !host) return;
    active = false;
    document.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('resize', onResize);
    if (host && host.parentNode) host.parentNode.removeChild(host);
    host = null;
    shadow = null;
    if (restoreTab) switchTab(initialTab);
  }

  function start() {
    if (active) return;
    active = true;
    index = 0;
    initialTab = getActiveTab();
    ensurePanelOpen();
    createHost();
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onResize);
    setTimeout(renderStep, 300);
  }

  window.AuthResourceTour = {
    start: start,
    close: function () { close(true); }
  };
})();
