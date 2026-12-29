/**
 * Auth Field Quick Uncheck - Content Script
 *
 * 只做一件事：在 auth-web 角色编辑弹窗的字段分组旁注入「取消可编辑」按钮，
 * 点击后通过真实点击字段明细的「可编辑」复选框，让页面自己的 Vue 逻辑更新状态。
 *
 * 边界：
 *   - 不发起任何网络请求，不调用写接口，不读取 token；
 *   - 不直接改 Vue 状态，只点击页面已有的复选框；
 *   - 不自动点击「确定」保存，保存由用户手动确认；
 *   - 只处理当前展开且存在直属字段明细的字段分组，不能影响其他节点。
 */
(function () {
  'use strict';

  var MODAL_TITLE_RE = /(编辑角色信息|添加角色信息)/;
  var TREE_CONTAINER_SELECTOR = '.role-tree-box';
  var TREE_ROW_SELECTOR = '.ant-tree-treenode';
  var FIELD_BOX_SELECTOR = '.checkbox-visible-editable';
  var HOST_CLASS = 'afqu-group-action-host';
  var BUTTON_CLASS = 'afqu-btn';
  var MSG_CLASS = 'afqu-msg';
  var SCAN_DELAY = 80;

  var scanTimer = null;
  var runningKeys = Object.create(null);

  function sleep(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function isElementVisible(element) {
    if (!element) return false;
    if (element.getAttribute && element.getAttribute('aria-hidden') === 'true') return false;
    var style = window.getComputedStyle(element);
    if (!style || style.display === 'none' || style.visibility === 'hidden') return false;
    return !!(element.getClientRects && element.getClientRects().length);
  }

  function getModalTitle(modal) {
    var title = modal.querySelector('.ant-modal-title');
    return title ? String(title.textContent || '').trim() : '';
  }

  function getActiveRoleTrees() {
    var roots = [];
    var modals = document.querySelectorAll('.ant-modal');
    for (var i = 0; i < modals.length; i++) {
      var modal = modals[i];
      if (!isElementVisible(modal)) continue;
      var title = getModalTitle(modal);
      if (title && !MODAL_TITLE_RE.test(title)) continue;
      var tree = modal.querySelector(TREE_CONTAINER_SELECTOR);
      if (tree && isElementVisible(tree)) roots.push(tree);
    }
    return roots;
  }

  function getVisibleRows(tree) {
    var rows = tree.querySelectorAll(TREE_ROW_SELECTOR);
    var result = [];
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      if (row.getAttribute('aria-hidden') === 'true') continue;
      if (!isElementVisible(row)) continue;
      result.push(row);
    }
    return result;
  }

  function getRowLevel(row) {
    return row.querySelectorAll('.ant-tree-indent-unit').length;
  }

  function getRowTitleText(row) {
    var title = row.querySelector('.ant-tree-title');
    if (!title) return '';
    var target = title.querySelector('._title') || title;
    var clone = target.cloneNode(true);
    var hosts = clone.querySelectorAll('.' + HOST_CLASS);
    for (var i = 0; i < hosts.length; i++) hosts[i].remove();
    return String(clone.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function hasFieldCheckbox(row) {
    return !!row.querySelector(FIELD_BOX_SELECTOR);
  }

  /**
   * 解析扁平 AntD 树：
   *   1. 用 .ant-tree-indent-unit 数量计算每一行层级；
   *   2. 按节点顺序维护祖先栈，算出每个节点的路径；
   *   3. 只把“直接下级行含字段复选框”的节点认定为字段分组。
   * 这样菜单祖先即使后代里有字段明细，也不会被误判成字段分组。
   */
  function analyzeTree(tree) {
    var rowElements = getVisibleRows(tree);
    var info = rowElements.map(function (row, index) {
      return {
        row: row,
        index: index,
        level: getRowLevel(row),
        title: getRowTitleText(row),
        hasField: hasFieldCheckbox(row)
      };
    });

    var pathByIndex = [];
    var stack = [];
    info.forEach(function (item, index) {
      while (stack.length && stack[stack.length - 1].level >= item.level) stack.pop();
      var path = stack.map(function (entry) { return entry.title; }).concat([item.title]);
      pathByIndex[index] = path;
      stack.push({ level: item.level, title: item.title });
    });

    var candidates = [];
    var candidateByKey = Object.create(null);
    var pathCounts = Object.create(null);

    info.forEach(function (item, index) {
      var level = item.level;
      var directFieldRows = [];
      for (var j = index + 1; j < info.length; j++) {
        if (info[j].level <= level) break;
        if (info[j].level === level + 1 && info[j].hasField) {
          directFieldRows.push(info[j]);
        }
      }
      if (!directFieldRows.length) return;

      var path = pathByIndex[index];
      var pathKey = path.join('\u0001');
      var occurrence = pathCounts[pathKey] || 0;
      pathCounts[pathKey] = occurrence + 1;
      var key = pathKey + '::' + occurrence;
      var descriptor = {
        key: key,
        path: path,
        level: level,
        title: item.title,
        occurrence: occurrence
      };
      var candidate = {
        descriptor: descriptor,
        row: item.row,
        directFieldRows: directFieldRows
      };
      candidates.push(candidate);
      candidateByKey[key] = candidate;
    });

    return {
      rows: info,
      candidates: candidates,
      candidateByKey: candidateByKey
    };
  }

  function findGroup(tree, descriptor) {
    if (!tree || !tree.isConnected) return null;
    var snapshot = analyzeTree(tree);
    return snapshot.candidateByKey[descriptor.key] || null;
  }

  function getEditableControl(fieldRow) {
    var wrappers = fieldRow.querySelectorAll(FIELD_BOX_SELECTOR + ' .ant-checkbox-wrapper');
    for (var i = 0; i < wrappers.length; i++) {
      var wrapper = wrappers[i];
      var text = String(wrapper.textContent || '').replace(/\s+/g, '');
      // 精确匹配「可编辑」，不能点到「可见」
      if (text !== '可编辑') continue;
      var input = wrapper.querySelector('input[type="checkbox"]');
      if (!input) continue;
      return { wrapper: wrapper, input: input };
    }
    return null;
  }

  function isCheckboxChecked(input) {
    if (!input) return false;
    if (input.checked) return true;
    var box = input.closest ? input.closest('.ant-checkbox') : null;
    return !!(box && box.classList && box.classList.contains('ant-checkbox-checked'));
  }

  function setMessage(element, text, isError) {
    if (!element) return;
    element.textContent = text || '';
    element.className = MSG_CLASS + (isError ? ' ' + MSG_CLASS + '-error' : '');
  }

  async function runUncheck(tree, descriptor, button, messageElement) {
    if (runningKeys[descriptor.key]) return;
    runningKeys[descriptor.key] = true;
    if (button) button.disabled = true;
    setMessage(messageElement, '', false);

    try {
      var initialGroup = findGroup(tree, descriptor);
      if (!initialGroup) {
        throw new Error('字段分组未展开或已变化，请重新展开后重试');
      }
      var initialFieldCount = initialGroup.directFieldRows.length;
      var clicked = 0;
      var maxClicks = Math.max(1, initialFieldCount) + 5;

      while (clicked < maxClicks) {
        var group = findGroup(tree, descriptor);
        if (!group) throw new Error('字段分组已变化，已停止操作');
        var target = null;
        for (var i = 0; i < group.directFieldRows.length; i++) {
          var control = getEditableControl(group.directFieldRows[i].row);
          if (control && !control.input.disabled && isCheckboxChecked(control.input)) {
            target = control;
            break;
          }
        }
        if (!target) break;

        // 真实点击 AntD 复选框 label，让页面 onFieldAuthChange 自己更新 fieldAuthMap 和树状态。
        // 不能直接改 input.checked 或 Vue 内部状态，否则保存载荷与界面可能不一致。
        target.wrapper.click();
        clicked += 1;
        await sleep(50);
      }

      var finalGroup = findGroup(tree, descriptor);
      if (!finalGroup) throw new Error('字段分组已变化，无法确认操作结果');

      var remaining = 0;
      for (var j = 0; j < finalGroup.directFieldRows.length; j++) {
        var finalControl = getEditableControl(finalGroup.directFieldRows[j].row);
        if (finalControl && isCheckboxChecked(finalControl.input)) remaining += 1;
      }

      if (remaining > 0) {
        setMessage(messageElement, '仍有 ' + remaining + ' 个字段未取消，请重试', true);
      } else if (clicked === 0) {
        setMessage(messageElement, '没有已勾选的可编辑字段', false);
      } else {
        setMessage(messageElement, '已取消 ' + clicked + ' 个可编辑字段', false);
      }
    } catch (e) {
      if (messageElement && messageElement.isConnected) {
        setMessage(messageElement, e && e.message ? e.message : '操作失败', true);
      }
    } finally {
      runningKeys[descriptor.key] = false;
      if (button && button.isConnected) button.disabled = false;
    }
  }

  function createButtonHost(tree, descriptor) {
    var host = document.createElement('span');
    host.className = HOST_CLASS;
    host.setAttribute('data-afqu-key', descriptor.key);
    host.style.cssText = 'display:inline-flex;align-items:center;flex:0 0 auto;margin-left:8px;vertical-align:middle;';
    host.title = '只取消本分组字段的「可编辑」，「可见」保持不变；保存请自行点弹窗的确定';

    // 在冒泡阶段阻止按钮事件冒泡到树节点，避免误触发树节点选中/展开。
    // 注意不能在 host 上做 capture 阶段拦截，否则事件到不了 Shadow DOM 里的按钮。
    ['click', 'mousedown', 'pointerdown', 'keydown'].forEach(function (eventName) {
      host.addEventListener(eventName, function (event) { event.stopPropagation(); }, false);
    });

    var shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = [
      '<style>',
      '.afqu-wrap{display:inline-flex;align-items:center;gap:6px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;}',
      '.afqu-btn{height:22px;padding:0 8px;border:1px solid #ffbb96;border-radius:4px;background:#fff7e6;color:#ad4e00;font-size:12px;line-height:20px;cursor:pointer;white-space:nowrap;}',
      '.afqu-btn:hover:not(:disabled){border-color:#fa8c16;background:#fff2e8;color:#d4380d;}',
      '.afqu-btn:disabled{opacity:.6;cursor:not-allowed;}',
      '.afqu-msg{font-size:12px;color:#389e0d;white-space:nowrap;}',
      '.afqu-msg-error{color:#cf1322;}',
      '</style>',
      '<span class="afqu-wrap"><button type="button" class="afqu-btn">取消可编辑</button><span class="afqu-msg"></span></span>'
    ].join('');

    var button = shadow.querySelector('.' + BUTTON_CLASS);
    var message = shadow.querySelector('.' + MSG_CLASS);
    button.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      runUncheck(tree, descriptor, button, message);
    });
    return host;
  }

  function scanTree(tree) {
    if (!tree || !tree.isConnected) return;
    var snapshot = analyzeTree(tree);
    var candidateByKey = snapshot.candidateByKey;

    // 清理不再是字段分组的节点上遗留的按钮（例如字段分组被折叠、或页面重渲染换了节点）。
    var existingHosts = tree.querySelectorAll('.' + HOST_CLASS);
    for (var i = existingHosts.length - 1; i >= 0; i--) {
      var host = existingHosts[i];
      var row = host.closest ? host.closest(TREE_ROW_SELECTOR) : null;
      var key = host.getAttribute('data-afqu-key');
      var candidate = candidateByKey[key];
      if (!row || !candidate || candidate.row !== row) {
        host.remove();
      }
    }

    snapshot.candidates.forEach(function (candidate) {
      var row = candidate.row;
      var existing = row.querySelector('.' + HOST_CLASS);
      if (existing) {
        if (existing.getAttribute('data-afqu-key') === candidate.descriptor.key) return;
        existing.remove();
      }
      var titleBox = row.querySelector('.ant-tree-title ._title') ||
        row.querySelector('.ant-tree-title > .flex') ||
        row.querySelector('.ant-tree-title');
      if (!titleBox) return;
      titleBox.appendChild(createButtonHost(tree, candidate.descriptor));
    });
  }

  function scanAll() {
    var trees = getActiveRoleTrees();
    trees.forEach(function (tree) { scanTree(tree); });
  }

  function scheduleScan() {
    if (scanTimer) return;
    scanTimer = setTimeout(function () {
      scanTimer = null;
      scanAll();
    }, SCAN_DELAY);
  }

  function init() {
    if (!document.body) return;
    scanAll();
    var observer = new MutationObserver(function () { scheduleScan(); });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'aria-hidden']
    });
    // 兜底：个别弹窗打开流程不触发 body 子节点变化时，低频扫描一次。
    setTimeout(scanAll, 600);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
