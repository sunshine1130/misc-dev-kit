/**
 * Dict Sync - 面板使用引导（Tour）
 *
 * 与 content.js 分离：这里只做步骤讲解和高亮，不参与采集/同步接口调用。
 * 使用 Shadow DOM 覆盖层，避免被页面或其它扩展样式影响。
 */
(function () {
  'use strict';

  var STEPS = [
    {
      target: '#ds-header',
      title: '先确认当前环境与只读状态',
      content: '面板头部显示扩展版本号、当前环境简称和只读徽标。dev / test / sit / uat 等环境默认可写；生产（如 zt.joyintoy.cn、auth.joyintoy.cn）及未知域名默认只读，只挡写操作，采集和查看照常可用。'
    },
    {
      target: '#ds-toolbar',
      title: '工具栏：全选、统计与同步入口',
      content: '「全选」控制所有采集项；中间显示已采集的字典类型数和字典值数；「📤 同步选中」把勾选内容同步到当前环境；「🗑 删除选中」只从本地采集数据移除勾选项；右边的「🎯 引导」和「❓」可随时再看本导览和帮助。'
    },
    {
      target: '#ds-capture',
      title: '① 在源环境一键采集',
      content: '在源环境（例如 dev）打开字典管理页，搜索你要同步的字典，然后点面板底部「📥 一键采集」。插件会拉取当前搜索结果中的字典类型及其字典值；可以多次搜索、多次采集，数据会自动合并并更新已有项。此时不会写入目标环境。'
    },
    {
      target: '#ds-list',
      title: '② 在列表勾选要同步的类型和值',
      content: '树形列表里每一行都可以单独勾选：点分组 checkbox 会整组切换，点单条 checkbox 只控制当前项。只想同步某几条值时，先取消分组，再勾选需要的值；字典类型与字典值各自独立，只勾值不会改动目标环境的字典类型，未勾选的类型/值不会产生任何写请求。'
    },
    {
      target: '#ds-sync-sel',
      title: '③ 切到目标环境，点「同步选中」',
      content: '切到目标环境（例如 test）的字典管理页，请先搜索一次，让插件识别该环境的 API 地址；打开面板后点「📤 同步选中」。插件按「先查后改」：目标已有该字典类型/值就更新，没有就新增；字典值按 value 精确匹配，不按 label 匹配。只有勾选的项才会发写请求。'
    },
    {
      target: '#ds-log-wrap',
      title: '④ 查看同步日志和结果',
      content: '执行后底部日志会记录新增、更新、跳过和失败；失败行标红并给出原因。日志区可以点击标题折叠/展开。不要只看「同步选中」点完没报错，展开日志确认哪些成功、哪些失败。'
    },
    {
      target: '#ds-actions',
      title: '「清除 / 删除选中」只清本地采集数据',
      content: '「🗑 删除选中」从当前本地采集列表移除勾选项；「🗑 清除」清空全部本地采集数据。它们都不会删除目标环境数据库里的字典。真正写入目标环境只有「同步选中」。'
    },
    {
      target: '#ds-write-lock',
      title: '生产只读与写入开关',
      content: '生产/预发/未知域名默认只读，头部会显示只读徽标，同步按钮置灰。确需写入时点头部的「开启写入」：先确认后果，再手动输入当前环境完整域名；只对当前环境、当前页面会话有效，刷新页面即恢复只读。'
    },
    {
      target: '#ds-toggle',
      title: '面板位置可以拖动，大小可以调整',
      content: '右下角 📋 圆形按钮可以拖动换位置；面板左下角斜纹手柄可以往左/往上拖，把面板拉宽拉高（字典多时特别有用），调整后的宽高会被记住。'
    },
    {
      target: '#ds-tour',
      title: '随时重看引导和详细帮助',
      content: '记不住时点「🎯 引导」随时重看本 Tour；点「❓」打开详细使用手册，里面有完整步骤、部分勾选规则、只读环境、常见问题和操作前检查清单。操作前先确认环境、源数据和勾选范围。'
    }
  ];

  var active = false;
  var index = 0;
  var host = null;
  var shadow = null;

  function isVisible(element) {
    if (!element) return false;
    var style = window.getComputedStyle(element);
    if (!style || style.display === 'none' || style.visibility === 'hidden') return false;
    return !!(element.getClientRects && element.getClientRects().length);
  }

  function getEl(id) {
    return shadow ? shadow.getElementById(id) : null;
  }

  function ensurePanelOpen() {
    var body = document.getElementById('ds-body');
    if (body && body.style.display === 'none') {
      var toggle = document.getElementById('ds-toggle');
      if (toggle) toggle.click();
    }
  }

  function findTarget(step) {
    var target = document.querySelector(step.target);
    if (target && isVisible(target)) return target;
    var fallback = document.getElementById('ds-body') || document.getElementById('dict-sync-panel');
    return fallback && isVisible(fallback) ? fallback : null;
  }

  function createHost() {
    host = document.createElement('div');
    host.id = 'dict-tour-root';
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483650;pointer-events:none;';
    shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = [
      '<style>',
      ':host{all:initial;}',
      '.ds-tour-root,.ds-tour-root *{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;}',
      '.ds-tour-blocker{position:fixed;inset:0;z-index:1;pointer-events:auto;background:transparent;}',
      '.ds-tour-blanket{position:fixed;inset:0;z-index:2;pointer-events:none;background:rgba(0,0,0,.45);display:none;}',
      '.ds-tour-ring{position:fixed;z-index:3;pointer-events:none;display:none;border:2px solid #7c6ff7;border-radius:7px;box-shadow:0 0 0 9999px rgba(0,0,0,.45),0 0 0 4px rgba(124,111,247,.24);transition:left .15s ease,top .15s ease,width .15s ease,height .15s ease;}',
      '.ds-tour-tip{position:fixed;z-index:4;display:none;visibility:hidden;width:350px;max-width:calc(100vw - 24px);padding:14px 16px 12px;border-radius:10px;background:#fff;color:#1f2329;font-size:13px;line-height:1.65;box-shadow:0 12px 38px rgba(0,0,0,.28);border:1px solid #e5e7eb;pointer-events:auto;}',
      '.ds-tour-head{display:flex;align-items:center;gap:8px;margin-bottom:7px;}',
      '.ds-tour-badge{display:inline-block;padding:1px 7px;border-radius:10px;background:#f4f2ff;color:#5b4fcf;font-size:11px;font-weight:600;white-space:nowrap;}',
      '.ds-tour-progress{margin-left:auto;color:#8c8c8c;font-size:12px;white-space:nowrap;}',
      '.ds-tour-close{border:none;background:transparent;color:#8c8c8c;font-size:20px;line-height:1;cursor:pointer;padding:0 2px;}',
      '.ds-tour-close:hover{color:#ff4d4f;}',
      '.ds-tour-title{font-size:15px;font-weight:700;margin-bottom:5px;color:#1f2329;}',
      '.ds-tour-content{color:#595959;font-size:13px;}',
      '.ds-tour-foot{display:flex;align-items:center;gap:8px;margin-top:13px;}',
      '.ds-tour-spacer{flex:1;}',
      '.ds-tour-btn{height:30px;padding:0 12px;border:1px solid #d9d9d9;border-radius:5px;background:#fff;color:#1f2329;font-size:12px;cursor:pointer;white-space:nowrap;}',
      '.ds-tour-btn:hover:not(:disabled){border-color:#7c6ff7;color:#5b4fcf;}',
      '.ds-tour-btn:disabled{opacity:.45;cursor:not-allowed;}',
      '.ds-tour-btn-primary{background:#7c6ff7;border-color:#7c6ff7;color:#fff;}',
      '.ds-tour-btn-primary:hover:not(:disabled){background:#9087ff;border-color:#9087ff;color:#fff;}',
      '.ds-tour-btn-link{border-color:transparent;color:#8c8c8c;padding:0 6px;}',
      '</style>',
      '<div class="ds-tour-root">',
      '  <div class="ds-tour-blocker" id="ds-tour-blocker"></div>',
      '  <div class="ds-tour-blanket" id="ds-tour-blanket"></div>',
      '  <div class="ds-tour-ring" id="ds-tour-ring"></div>',
      '  <div class="ds-tour-tip" id="ds-tour-tip" role="dialog" aria-modal="true" aria-live="polite">',
      '    <div class="ds-tour-head"><span class="ds-tour-badge">使用引导</span><span class="ds-tour-progress" id="ds-tour-progress"></span><button type="button" class="ds-tour-close" id="ds-tour-close" title="关闭引导" aria-label="关闭引导">×</button></div>',
      '    <div class="ds-tour-title" id="ds-tour-title"></div>',
      '    <div class="ds-tour-content" id="ds-tour-content"></div>',
      '    <div class="ds-tour-foot">',
      '      <button type="button" class="ds-tour-btn ds-tour-btn-link" id="ds-tour-skip">跳过引导</button>',
      '      <span class="ds-tour-spacer"></span>',
      '      <button type="button" class="ds-tour-btn" id="ds-tour-prev">上一步</button>',
      '      <button type="button" class="ds-tour-btn ds-tour-btn-primary" id="ds-tour-next">下一步</button>',
      '    </div>',
      '  </div>',
      '</div>'
    ].join('');

    getEl('ds-tour-close').addEventListener('click', function () { close(); });
    getEl('ds-tour-skip').addEventListener('click', function () { close(); });
    getEl('ds-tour-prev').addEventListener('click', function () {
      if (index > 0) { index -= 1; renderStep(); }
    });
    getEl('ds-tour-next').addEventListener('click', function () {
      if (index >= STEPS.length - 1) { close(); return; }
      index += 1; renderStep();
    });
    document.body.appendChild(host);
  }

  function positionTip(target) {
    var tip = getEl('ds-tour-tip');
    var ring = getEl('ds-tour-ring');
    var blanket = getEl('ds-tour-blanket');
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
        if (top + tipHeight > viewportHeight - 12) top = rect.top - tipHeight - 14;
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
    setTimeout(function () {
      if (!active) return;
      var progress = getEl('ds-tour-progress');
      var title = getEl('ds-tour-title');
      var content = getEl('ds-tour-content');
      var prev = getEl('ds-tour-prev');
      var next = getEl('ds-tour-next');
      if (!progress || !title || !content || !prev || !next) return;
      progress.textContent = (index + 1) + ' / ' + STEPS.length;
      title.textContent = step.title;
      content.textContent = step.content;
      prev.disabled = index === 0;
      next.textContent = index === STEPS.length - 1 ? '完成' : '下一步';
      positionTip(findTarget(step));
    }, 30);
  }

  function onKeyDown(event) {
    if (!active) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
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

  function close() {
    if (!active && !host) return;
    active = false;
    document.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('resize', onResize);
    if (host && host.parentNode) host.parentNode.removeChild(host);
    host = null;
    shadow = null;
  }

  function start() {
    if (active) return;
    active = true;
    index = 0;
    ensurePanelOpen();
    createHost();
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onResize);
    setTimeout(renderStep, 250);
  }

  window.DictSyncTour = {
    start: start,
    close: close
  };
})();
