/**
 * Auth Role Export - 纯函数核心
 *
 * 为什么不把逻辑直接写在 content.js：
 *   接口白名单、字段权限匹配、导出行组装都可以脱离 DOM / Chrome 在 Node 里单测；
 *   尤其是"只读接口白名单"和 allPermission / 字段 visible-editable 判定，
 *   一旦改错会导出错误结果或发出越界请求，必须用单测锁住。
 *
 * 文档对应：`.local-docs/角色权限导出与反查-技术方案.md` 7.1、8.3、8.4、9。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.AuthRoleExportCore = api;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // 唯一允许调用的查询接口，必须与 inject.js 中的白名单保持一致。
  // 这些接口在 auth 里都是 POST，但业务语义是只读；白名单是唯一授权来源。
  var ALLOWED_API_PATHS = [
    '/auth2/app/selectApp',
    '/auth2/role/listByPage',
    '/auth2/role/selectRoleDetail',
    '/auth2/role/selectUser',
    '/auth2/resource/resourceTreeListForRole'
  ];

  var TYPE_NAMES = {
    1: '目录',
    2: '菜单',
    3: '按钮',
    4: '字段',
    5: '数据'
  };

  function isAllowedApiPath(path) {
    return ALLOWED_API_PATHS.indexOf(path) !== -1;
  }

  function assertAllowedApiPath(path) {
    if (!isAllowedApiPath(path)) {
      throw new Error('禁止调用非只读白名单接口：' + path);
    }
    return path;
  }

  /**
   * 从宿主推导 auth API 基址（仅在无法截获真实请求 origin 时兜底）。
   *
   * 注意生产环境：auth.joyintoy.cn / zt.joyintoy.cn 的 API 是 api.joyintoy.cn，
   * 不能按 xxx-auth → xxx-api 的通用规则推成不存在的 auth-api.joyintoy.cn。
   */
  function inferApiBase(hostname) {
    var host = String(hostname || '').trim().toLowerCase();
    if (!host) return '';

    if (host === 'auth.joyintoy.cn' || host === 'zt.joyintoy.cn') {
      return 'https://api.joyintoy.cn';
    }

    var parts = host.split('.');
    if (parts.length < 3) return '';
    var first = parts[0];

    if (first === 'dev' || first === 'test' || first === 'uat' || first === 'stg' || first === 'sit') {
      parts[0] = first + '-api';
      return 'https://' + parts.join('.');
    }
    if (/-auth$/.test(first)) {
      parts[0] = first.replace(/-auth$/, '-api');
      return 'https://' + parts.join('.');
    }
    if (/-zt$/.test(first)) {
      parts[0] = first.replace(/-zt$/, '-api');
      return 'https://' + parts.join('.');
    }
    return '';
  }

  /** 从角色分页响应中提取列表与 total；兼容 list/records/rows 与数组直接返回。 */
  function extractRolePage(data) {
    var rows = [];
    if (Array.isArray(data)) {
      rows = data;
    } else if (data && typeof data === 'object') {
      if (Array.isArray(data.list)) rows = data.list;
      else if (Array.isArray(data.records)) rows = data.records;
      else if (Array.isArray(data.rows)) rows = data.rows;
    }
    var total = null;
    if (data && !Array.isArray(data) && data.total !== undefined && data.total !== null && data.total !== '') {
      var parsedTotal = Number(data.total);
      if (Number.isFinite(parsedTotal)) total = parsedTotal;
    }
    return { rows: rows, total: total };
  }

  /** 按 id 去重并保持接口原顺序；防止后端分页边界重复导致导出重复角色/人员行。 */
  function dedupeById(list) {
    var seen = Object.create(null);
    var out = [];
    (Array.isArray(list) ? list : []).forEach(function (item, index) {
      var key = item && item.id !== undefined && item.id !== null ? String(item.id) : '__idx_' + index;
      if (!seen[key]) {
        seen[key] = true;
        out.push(item);
      }
    });
    return out;
  }

  function buildSearchText(node) {
    return [node.name, node.code, node.perms, node.path, node.pageKey]
      .filter(function (value) { return value !== undefined && value !== null; })
      .map(String)
      .join('\n')
      .toLowerCase();
  }

  /**
   * 资源树扁平化。
   *
   * 字段权限的特殊点：具体字段（如 SKU 管理 / 适用年龄）在 type=4 节点的
   * resourceDetailList 中；页面角色编辑弹窗会给明细补 parentType=4 后并入权限树。
   * 这里必须做同样合并，否则搜不到字段，也就查不出字段权限属于哪些角色。
   * 只并入 type=4 的明细，不把 type=5 数据权限明细混入本期字段反查。
   */
  function flattenResources(tree) {
    var result = [];

    function walk(nodes, parentPath) {
      if (!Array.isArray(nodes)) return;
      nodes.forEach(function (node) {
        if (!node || typeof node !== 'object') return;
        var nodeName = node.name !== undefined && node.name !== null ? String(node.name) : '';
        var path = parentPath.concat([nodeName]);
        var isFieldDetail = node.parentType === 4 || node.__isFieldDetail === true;
        var cleanPath = path.filter(function (part) { return part !== ''; }).join(' / ');
        result.push({
          node: node,
          id: node.id,
          type: node.type,
          parentType: node.parentType,
          isFieldDetail: isFieldDetail,
          typeName: isFieldDetail ? '字段明细' : (TYPE_NAMES[node.type] || '未知'),
          path: cleanPath,
          searchText: buildSearchText(node)
        });

        if (Array.isArray(node.children)) {
          walk(node.children, path);
        }
        if (node.type === 4 && Array.isArray(node.resourceDetailList)) {
          var details = node.resourceDetailList.map(function (detail) {
            return Object.assign({}, detail, { parentType: 4, __isFieldDetail: true });
          });
          walk(details, path);
        }
      });
    }

    walk(tree, []);
    return result;
  }

  /** 资源搜索与类型筛选；typeFilter='4' 时同时匹配字段分组节点和字段明细。 */
  function filterResources(list, keyword, typeFilter) {
    var kw = String(keyword || '').trim().toLowerCase();
    var type = typeFilter === undefined || typeFilter === null || typeFilter === '' ? 'all' : String(typeFilter);
    return (Array.isArray(list) ? list : []).filter(function (item) {
      if (!item) return false;
      if (type !== 'all') {
        if (type === '4') {
          if (!(item.isFieldDetail || String(item.type) === '4')) return false;
        } else if (String(item.type) !== type) {
          return false;
        }
      }
      if (!kw) return true;
      return String(item.searchText || '').indexOf(kw) !== -1;
    });
  }

  /**
   * 字段权限状态归一化。
   * 返回的 null 表示接口没有返回该项，界面展示为「未返回」，不能当成“否”。
   * 与页面 EditRoleDialog 的回显逻辑一致，兼容 visible/isVisible、editable/isEditable。
   */
  function normalizeFieldAuth(item) {
    var source = item || {};
    var hasVisible = (source.visible !== undefined && source.visible !== null) ||
      (source.isVisible !== undefined && source.isVisible !== null);
    var hasEditable = (source.editable !== undefined && source.editable !== null) ||
      (source.isEditable !== undefined && source.isEditable !== null);
    return {
      visible: hasVisible
        ? (source.visible === true || source.visible === 1 || source.isVisible === true || source.isVisible === 1)
        : null,
      editable: hasEditable
        ? (source.editable === true || source.editable === 1 || source.isEditable === true || source.isEditable === 1)
        : null
    };
  }

  function createPermissionIndex() {
    return {
      explicitByResource: new Map(),
      allPermission: new Set(),
      failed: new Map()
    };
  }

  function markRoleFailed(index, roleId, message) {
    index.failed.set(String(roleId), String(message || '角色详情获取失败'));
  }

  /**
   * 把单个角色详情写入权限索引。
   * 一个 resourceId 可能被多个角色拥有，因此 explicitByResource 是
   * resourceId -> (roleId -> 字段可见/可编辑状态) 的两层 Map。
   */
  function addRoleDetailToIndex(index, roleId, detail) {
    var id = String(roleId);
    if (!detail || typeof detail !== 'object') {
      markRoleFailed(index, id, '角色详情为空');
      return;
    }
    var isAll = detail.allPermission === 1 || detail.allPermission === true;
    if (isAll) index.allPermission.add(id);

    if (Array.isArray(detail.roleResourceList)) {
      detail.roleResourceList.forEach(function (item) {
        if (!item || item.resourceId === undefined || item.resourceId === null) return;
        var key = String(item.resourceId);
        var roleMap = index.explicitByResource.get(key);
        if (!roleMap) {
          roleMap = new Map();
          index.explicitByResource.set(key, roleMap);
        }
        roleMap.set(id, normalizeFieldAuth(item));
      });
    } else if (!isAll) {
      // 缺 roleResourceList 不能当成“没有权限”，否则会把获取异常的角色误报成未命中。
      markRoleFailed(index, id, '角色详情未返回 roleResourceList');
    }
  }

  function displayFieldState(value) {
    if (value === null || value === undefined) return '未返回';
    return value ? '是' : '否';
  }

  /**
   * 匹配拥有目标节点的角色。
   * - allPermission=1：全部权限角色直接命中；
   * - 其余角色：roleResourceList 是否包含目标 resourceId（索引里已按 resourceId 建表）；
   * - 字段明细：额外展示 visible/editable，缺失为「未返回」。
   */
  function matchRolesForResource(roles, index, resourceId, isFieldDetail) {
    var key = String(resourceId);
    var explicit = index && index.explicitByResource ? index.explicitByResource.get(key) : null;
    var rows = [];
    (Array.isArray(roles) ? roles : []).forEach(function (role) {
      if (!role || role.id === undefined || role.id === null) return;
      var roleId = String(role.id);
      var isAll = index && index.allPermission ? index.allPermission.has(roleId) : false;
      var fieldState = explicit ? explicit.get(roleId) : null;
      if (!isAll && !fieldState) return;

      var row = {
        role: role,
        basis: isAll ? '全部权限' : '显式授权'
      };
      if (isFieldDetail) {
        row.visible = isAll ? '全部权限' : displayFieldState(fieldState ? fieldState.visible : null);
        row.editable = isAll ? '全部权限' : displayFieldState(fieldState ? fieldState.editable : null);
      }
      rows.push(row);
    });
    return rows;
  }

  var ROLE_HEADERS = ['应用编码', '应用名称', '角色ID', '角色编码', '角色名称', '关联用户数', '创建时间', '创建人', '更新时间', '更新人'];
  var USER_HEADERS = ['应用编码', '应用名称', '角色ID', '角色编码', '角色名称', '用户ID', '用户账号', '用户名称', '用户类型'];
  var PERMISSION_HEADERS = [
    '应用编码', '应用名称', '角色ID', '角色编码', '角色名称',
    '资源ID', '权限类型', '权限名称', '权限字符', '权限编码',
    '可见', '可编辑', '路由地址', '页面key', '父级路径', '权限依据'
  ];

  function text(value) {
    return value === undefined || value === null ? '' : String(value);
  }

  function usersOf(usersByRoleId, roleId) {
    if (!usersByRoleId) return [];
    var key = String(roleId);
    var value;
    if (typeof usersByRoleId.get === 'function') value = usersByRoleId.get(key);
    else value = usersByRoleId[key];
    return Array.isArray(value) ? value : [];
  }

  function mapValue(map, roleId) {
    if (!map) return undefined;
    var key = String(roleId);
    if (typeof map.get === 'function') return map.get(key);
    return map[key];
  }

  /** 角色信息 Sheet：一行一个角色；用户数取导出时实时拉取的 selectUser 数量，保证和人员 Sheet 对得上。 */
  function buildRoleSheetData(app, roles, usersByRoleId) {
    var rows = [ROLE_HEADERS.slice()];
    (Array.isArray(roles) ? roles : []).forEach(function (role) {
      var users = usersOf(usersByRoleId, role.id);
      rows.push([
        text(app && app.appCode),
        text(app && app.appName),
        text(role.id),
        text(role.roleCode),
        text(role.roleName),
        users.length,
        text(role.createTime),
        text(role.createUserName),
        text(role.updateTime),
        text(role.updateUserName)
      ]);
    });
    return rows;
  }

  /** 关联人员 Sheet：一行一条角色-人员关系，同一用户属于多个角色会出现多行。 */
  function buildUserSheetData(app, roles, usersByRoleId) {
    var rows = [USER_HEADERS.slice()];
    (Array.isArray(roles) ? roles : []).forEach(function (role) {
      usersOf(usersByRoleId, role.id).forEach(function (user) {
        var userId = user && user.userId !== undefined && user.userId !== null ? user.userId : (user && user.id);
        rows.push([
          text(app && app.appCode),
          text(app && app.appName),
          text(role.id),
          text(role.roleCode),
          text(role.roleName),
          text(userId),
          text(user && user.userName),
          text(user && user.nickName),
          text(user && user.userTypeName)
        ]);
      });
    });
    return rows;
  }

  /**
   * 角色权限 Sheet：一行一条角色-资源权限（菜单/按钮/字段/字段明细/目录/数据）。
   *
   * 为什么不是只导出 roleResourceList 里的原始 ID：
   *   导出的目的是让人看懂"这个角色有哪些菜单、按钮、字段权限"，必须用资源树把
   *   ID 还原成名称/类型/权限字符/父级路径；字段明细还要带上可见/可编辑状态。
   *   资源树里找不到的节点保留 ID 并标记为未知，不能静默丢掉。
   *
   * allPermission=1 的角色按资源树展开全部菜单/按钮/字段明细（每行标记「全部权限」），
   * 这样按类型筛选也能看到具体资源；资源树为空时才退回一行「全部权限（无需单独配置）」。
   * 显式授权但 roleResourceList 为空（如真实环境的 testPMS）输出一行「未配置任何权限」，
   * 让导出结果能明确区分"没有权限"和"角色没有被导出"。
   */
  function buildRolePermissionSheetData(app, roles, detailsByRoleId, resourceList) {
    var rows = [PERMISSION_HEADERS.slice()];
    var resourceMap = new Map();
    (Array.isArray(resourceList) ? resourceList : []).forEach(function (item) {
      if (item && item.id !== undefined && item.id !== null) {
        resourceMap.set(String(item.id), item);
      }
    });

    (Array.isArray(roles) ? roles : []).forEach(function (role) {
      var base = [
        text(app && app.appCode),
        text(app && app.appName),
        text(role.id),
        text(role.roleCode),
        text(role.roleName)
      ];
      var detail = mapValue(detailsByRoleId, role.id);
      if (!detail || typeof detail !== 'object') {
        rows.push(base.concat(['', '获取失败', '角色详情未返回', '', '', '', '', '', '', '', '']));
        return;
      }
      var isAll = detail.allPermission === 1 || detail.allPermission === true;
      if (isAll) {
        // 全权限角色需要真正展开菜单/按钮/字段，而不是只给一行汇总；
        // 否则用户按类型筛选时看不到具体资源。每行都标「全部权限」，
        // 与显式授权行区分。若资源树为空才退回一行汇总。
        if (!resourceList.length) {
          rows.push(base.concat([
            '', '全部权限', '全部权限（无需单独配置）',
            '', '', '全部权限', '全部权限', '', '', '', '全部权限'
          ]));
          return;
        }
        resourceList.forEach(function (item) {
          var node = item.node || {};
          rows.push(base.concat([
            text(item.id),
            item.typeName || '未知',
            text(node.name),
            text(node.perms),
            text(node.code),
            item.isFieldDetail ? '全部权限' : '',
            item.isFieldDetail ? '全部权限' : '',
            text(node.path),
            text(node.pageKey),
            item.path || '',
            '全部权限'
          ]));
        });
        return;
      }

      var list = Array.isArray(detail.roleResourceList) ? detail.roleResourceList : [];
      if (!list.length) {
        rows.push(base.concat(['', '无', '未配置任何权限', '', '', '', '', '', '', '', '未配置']));
        return;
      }

      list.forEach(function (entry) {
        var id = entry && entry.resourceId !== undefined && entry.resourceId !== null
          ? String(entry.resourceId)
          : '';
        var item = resourceMap.get(id);
        if (!item) {
          rows.push(base.concat([id, '未知', '资源未在权限树中找到', '', '', '', '', '', '', '', '显式授权']));
          return;
        }
        var node = item.node || {};
        var fieldAuth = normalizeFieldAuth(entry);
        rows.push(base.concat([
          id,
          item.typeName || '未知',
          text(node.name),
          text(node.perms),
          text(node.code),
          item.isFieldDetail ? displayFieldState(fieldAuth.visible) : '',
          item.isFieldDetail ? displayFieldState(fieldAuth.editable) : '',
          text(node.path),
          text(node.pageKey),
          item.path || '',
          '显式授权'
        ]));
      });
    });
    return rows;
  }

  function normalizeResourceTree(tree) {
    return (Array.isArray(tree) ? tree : []).map(function (node) {
      if (!node || typeof node !== 'object') return null;
      var children = [];
      if (Array.isArray(node.children)) {
        children = children.concat(normalizeResourceTree(node.children));
      }
      if (node.type === 4 && Array.isArray(node.resourceDetailList)) {
        children = children.concat(node.resourceDetailList.map(function (detail) {
          return {
            id: detail.id,
            name: detail.name,
            type: undefined,
            typeName: '字段明细',
            perms: detail.perms,
            code: detail.code,
            path: detail.path,
            pageKey: detail.pageKey,
            isFieldDetail: true,
            parentType: 4,
            children: []
          };
        }));
      }
      return {
        id: node.id,
        name: node.name,
        type: node.type,
        typeName: TYPE_NAMES[node.type] || '未知',
        perms: node.perms,
        code: node.code,
        path: node.path,
        pageKey: node.pageKey,
        status: node.status,
        isFieldDetail: false,
        children: children.filter(Boolean)
      };
    }).filter(Boolean);
  }

  function cloneAllPermissionNode(node) {
    return {
      id: node.id,
      name: node.name,
      typeName: node.typeName,
      perms: node.perms,
      code: node.code,
      path: node.path,
      pageKey: node.pageKey,
      isFieldDetail: node.isFieldDetail,
      granted: true,
      basis: '全部权限',
      visible: node.isFieldDetail ? '全部权限' : '',
      editable: node.isFieldDetail ? '全部权限' : '',
      children: (node.children || []).map(cloneAllPermissionNode)
    };
  }

  function countTreeNodes(nodes, grantedOnly) {
    var count = 0;
    (Array.isArray(nodes) ? nodes : []).forEach(function (node) {
      if (!grantedOnly || node.granted) count++;
      count += countTreeNodes(node.children || [], grantedOnly);
    });
    return count;
  }

  function collectTreeIds(nodes, map) {
    (Array.isArray(nodes) ? nodes : []).forEach(function (node) {
      if (node && node.id !== undefined && node.id !== null) map[String(node.id)] = true;
      collectTreeIds(node.children || [], map);
    });
  }

  /**
   * 构建 HTML 树形导出使用的角色权限树。
   *
   * 显式授权角色：只保留"已授权节点 + 为了看清层级必须带上的上级路径"；
   * 上级路径节点标记 granted=false（HTML 中显示为"上级路径"），避免看起来像直接授权。
   * allPermission 角色：展开整棵资源树并标记全部权限。
   * 字段明细：带可见/可编辑显示值；字段分组本身不虚构状态。
   */
  function buildRolePermissionTree(roles, detailsByRoleId, resourceTree) {
    var normalized = normalizeResourceTree(resourceTree);
    var treeIds = {};
    collectTreeIds(normalized, treeIds);

    return (Array.isArray(roles) ? roles : []).map(function (role) {
      var detail = mapValue(detailsByRoleId, role.id);
      var result = {
        role: role,
        hasDetail: !!(detail && typeof detail === 'object'),
        allPermission: false,
        tree: [],
        unresolved: [],
        permissionCount: 0
      };
      if (!result.hasDetail) return result;

      var isAll = detail.allPermission === 1 || detail.allPermission === true;
      result.allPermission = isAll;
      if (isAll) {
        result.tree = normalized.map(cloneAllPermissionNode);
        result.permissionCount = countTreeNodes(result.tree, false);
        return result;
      }

      var entries = new Map();
      (Array.isArray(detail.roleResourceList) ? detail.roleResourceList : []).forEach(function (entry) {
        if (entry && entry.resourceId !== undefined && entry.resourceId !== null) {
          entries.set(String(entry.resourceId), entry);
        }
      });

      function buildNode(node) {
        var id = String(node.id);
        var entry = entries.get(id);
        var children = [];
        (node.children || []).forEach(function (child) {
          var built = buildNode(child);
          if (built) children.push(built);
        });
        if (!entry && !children.length) return null;
        var auth = entry ? normalizeFieldAuth(entry) : null;
        return {
          id: node.id,
          name: node.name,
          type: node.type,
          typeName: node.typeName,
          perms: node.perms,
          code: node.code,
          path: node.path,
          pageKey: node.pageKey,
          isFieldDetail: node.isFieldDetail,
          granted: !!entry,
          basis: entry ? '显式授权' : '',
          visible: node.isFieldDetail && entry ? displayFieldState(auth.visible) : '',
          editable: node.isFieldDetail && entry ? displayFieldState(auth.editable) : '',
          children: children
        };
      }

      normalized.forEach(function (node) {
        var built = buildNode(node);
        if (built) result.tree.push(built);
      });
      entries.forEach(function (entry, id) {
        if (!treeIds[id]) {
          result.unresolved.push({
            resourceId: entry.resourceId,
            visible: displayFieldState(normalizeFieldAuth(entry).visible),
            editable: displayFieldState(normalizeFieldAuth(entry).editable)
          });
        }
      });
      result.permissionCount = countTreeNodes(result.tree, true);
      return result;
    });
  }

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function formatLocalTimestamp(date) {
    var d = date instanceof Date ? date : new Date();
    return String(d.getFullYear()) + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' +
      pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds());
  }

  function safeNamePart(value) {
    var result = String(value === undefined || value === null ? '' : value)
      .trim()
      .replace(/[\\/:*?"<>|\s]+/g, '_')
      .replace(/^_+|_+$/g, '');
    return result || 'unknown';
  }

  function buildExportFileName(host, appCode, date) {
    return safeNamePart(host) + '_roles_' + safeNamePart(appCode) + '_' + formatLocalTimestamp(date) + '.xlsx';
  }

  function buildHtmlExportFileName(host, appCode, date) {
    return safeNamePart(host) + '_roles_' + safeNamePart(appCode) + '_' + formatLocalTimestamp(date) + '.html';
  }

  return {
    ALLOWED_API_PATHS: ALLOWED_API_PATHS,
    TYPE_NAMES: TYPE_NAMES,
    ROLE_HEADERS: ROLE_HEADERS,
    USER_HEADERS: USER_HEADERS,
    PERMISSION_HEADERS: PERMISSION_HEADERS,
    isAllowedApiPath: isAllowedApiPath,
    assertAllowedApiPath: assertAllowedApiPath,
    inferApiBase: inferApiBase,
    extractRolePage: extractRolePage,
    dedupeById: dedupeById,
    flattenResources: flattenResources,
    filterResources: filterResources,
    normalizeFieldAuth: normalizeFieldAuth,
    createPermissionIndex: createPermissionIndex,
    markRoleFailed: markRoleFailed,
    addRoleDetailToIndex: addRoleDetailToIndex,
    displayFieldState: displayFieldState,
    matchRolesForResource: matchRolesForResource,
    buildRoleSheetData: buildRoleSheetData,
    buildUserSheetData: buildUserSheetData,
    buildRolePermissionSheetData: buildRolePermissionSheetData,
    normalizeResourceTree: normalizeResourceTree,
    buildRolePermissionTree: buildRolePermissionTree,
    buildExportFileName: buildExportFileName,
    buildHtmlExportFileName: buildHtmlExportFileName
  };
});
