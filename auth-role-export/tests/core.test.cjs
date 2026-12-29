'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const C = require('../core.js');

test('只读接口白名单：仅允许 5 个查询接口，拒绝修改类接口', () => {
  assert.deepEqual(C.ALLOWED_API_PATHS, [
    '/auth2/app/selectApp',
    '/auth2/role/listByPage',
    '/auth2/role/selectRoleDetail',
    '/auth2/role/selectUser',
    '/auth2/resource/resourceTreeListForRole'
  ]);
  C.ALLOWED_API_PATHS.forEach((apiPath) => {
    assert.equal(C.isAllowedApiPath(apiPath), true);
    assert.equal(C.assertAllowedApiPath(apiPath), apiPath);
  });
  const forbidden = [
    '/auth2/role/addRole',
    '/auth2/role/editRole',
    '/auth2/role/deleteRole',
    '/auth2/role/addUser',
    '/auth2/role/deleteUser',
    '/auth2/role/batchImportUser',
    '/auth2/user/editUser',
    '/auth2/user/addUser',
    '/auth2/user/deleteUser',
    '/auth2/user/addSamePermUser',
    '/auth2/user/changeStatus',
    '/auth2/resource/addMenuNode',
    '/auth2/resource/editButtonNode',
    '/auth2/resource/deleteNode',
    '/auth2/resource/batchAddDetail',
    '/auth2/resource/resourceTreeList'
  ];
  forbidden.forEach((apiPath) => {
    assert.equal(C.isAllowedApiPath(apiPath), false, apiPath + ' 不应在白名单内');
    assert.throws(() => C.assertAllowedApiPath(apiPath), /非只读白名单接口/);
  });
});

test('源码只读保护：content/core/inject 不含修改类接口路径，inject 白名单与 core 一致', () => {
  const root = path.join(__dirname, '..');
  const sourceFiles = ['core.js', 'inject.js', 'content.js'];
  const forbiddenPathPattern = /\/auth2\/(?:role\/(?:addRole|editRole|deleteRole|addUser|deleteUser|batchImportUser)|user\/(?:addUser|editUser|deleteUser|addSamePermUser|changeStatus)|resource\/(?:add\w+Node|edit\w+Node|deleteNode|batchAddDetail))/;
  sourceFiles.forEach((name) => {
    const text = fs.readFileSync(path.join(root, name), 'utf8');
    assert.equal(forbiddenPathPattern.test(text), false, name + ' 不应包含修改类接口路径');
  });
  const injectText = fs.readFileSync(path.join(root, 'inject.js'), 'utf8');
  C.ALLOWED_API_PATHS.forEach((apiPath) => {
    assert.ok(injectText.includes("'" + apiPath + "'"), 'inject.js 缺少白名单路径 ' + apiPath);
  });
});

test('API 基址推断：生产、-auth、-zt、环境前缀与未知域名', () => {
  assert.equal(C.inferApiBase('auth.joyintoy.cn'), 'https://api.joyintoy.cn');
  assert.equal(C.inferApiBase('zt.joyintoy.cn'), 'https://api.joyintoy.cn');
  assert.equal(C.inferApiBase('mdmdev-auth.joyintoy.cn'), 'https://mdmdev-api.joyintoy.cn');
  assert.equal(C.inferApiBase('mdmtest-auth.joyintoy.cn'), 'https://mdmtest-api.joyintoy.cn');
  assert.equal(C.inferApiBase('test-zt.joyintoy.cn'), 'https://test-api.joyintoy.cn');
  assert.equal(C.inferApiBase('uat-zt.joyintoy.cn'), 'https://uat-api.joyintoy.cn');
  assert.equal(C.inferApiBase('dev.joyintoy.cn'), 'https://dev-api.joyintoy.cn');
  assert.equal(C.inferApiBase('localhost'), '');
  assert.equal(C.inferApiBase('127.0.0.1'), '');
  assert.equal(C.inferApiBase('unknown.example.com'), '');
  assert.equal(C.inferApiBase(''), '');
});

test('角色分页响应提取：list/records/rows/数组，缺失 total 为 null', () => {
  assert.deepEqual(C.extractRolePage({ list: [{ id: 1 }], total: 3 }), { rows: [{ id: 1 }], total: 3 });
  assert.equal(C.extractRolePage({ rows: [{ id: 2 }], total: '5' }).total, 5);
  assert.equal(C.extractRolePage({ records: [{ id: 3 }] }).total, null);
  assert.deepEqual(C.extractRolePage([{ id: 4 }]), { rows: [{ id: 4 }], total: null });
  assert.deepEqual(C.extractRolePage(null), { rows: [], total: null });
  assert.deepEqual(C.extractRolePage({ list: null, total: 'abc' }), { rows: [], total: null });
});

test('角色去重：按字符串 ID 保留首次出现顺序', () => {
  const list = [{ id: 1, name: 'a' }, { id: '1', name: 'dup' }, { id: 2, name: 'b' }];
  assert.deepEqual(C.dedupeById(list).map((x) => x.name), ['a', 'b']);
  assert.deepEqual(C.dedupeById(null), []);
});

test('资源树扁平化：菜单/按钮、type=4 字段明细并入、type=5 明细不并入', () => {
  const tree = [
    {
      id: 100,
      name: 'SKU管理',
      type: 2,
      path: '/sku',
      perms: 'sku:manage',
      children: [
        { id: 101, name: '新增', type: 3, perms: 'sku:add', children: [] },
        {
          id: 102,
          name: '字段',
          type: 4,
          children: [],
          resourceDetailList: [
            { id: 201, name: '适用年龄', code: 'applicableAge' }
          ]
        },
        {
          id: 103,
          name: '数据',
          type: 5,
          children: [],
          resourceDetailList: [
            { id: 301, name: '数据项', code: 'dataItem' }
          ]
        }
      ]
    }
  ];
  const list = C.flattenResources(tree);
  const item = (id) => list.find((x) => String(x.id) === String(id));
  assert.equal(list.length, 5);
  assert.equal(item(100).typeName, '菜单');
  assert.equal(item(100).path, 'SKU管理');
  assert.equal(item(100).isFieldDetail, false);
  assert.equal(item(101).typeName, '按钮');
  assert.equal(item(101).path, 'SKU管理 / 新增');
  assert.equal(item(102).typeName, '字段');
  assert.equal(item(201).isFieldDetail, true);
  assert.equal(item(201).parentType, 4);
  assert.equal(item(201).typeName, '字段明细');
  assert.equal(item(201).path, 'SKU管理 / 字段 / 适用年龄');
  assert.ok(item(201).searchText.includes('适用年龄'));
  assert.ok(item(201).searchText.includes('applicableage'));
  assert.equal(item(301), undefined, 'type=5 的明细不应并入字段反查');
});

test('资源搜索与类型筛选：名称/编码/权限字符/路由/pageKey 与字段类型', () => {
  const list = C.flattenResources([
    {
      id: 1,
      name: 'SKU管理',
      type: 2,
      path: '/sku',
      pageKey: 'sku:page',
      children: [
        { id: 2, name: '新增', type: 3, perms: 'sku:add', children: [] },
        { id: 3, name: '字段', type: 4, children: [], resourceDetailList: [{ id: 4, name: '适用年龄', code: 'age' }] }
      ]
    }
  ]);
  assert.deepEqual(C.filterResources(list, 'SKU:ADD', 'all').map((x) => x.id), [2]);
  assert.deepEqual(C.filterResources(list, 'sku:page', 'all').map((x) => x.id), [1]);
  assert.deepEqual(C.filterResources(list, '/sku', 'all').map((x) => x.id), [1]);
  assert.deepEqual(C.filterResources(list, '适用', '4').map((x) => x.id), [4]);
  assert.deepEqual(C.filterResources(list, '', '4').map((x) => x.id), [3, 4]);
  assert.deepEqual(C.filterResources(list, '', '3').map((x) => x.id), [2]);
  assert.deepEqual(C.filterResources(list, '', 'all').map((x) => x.id), [1, 2, 3, 4]);
});

test('字段权限状态归一化：1/0、布尔、isVisible/isEditable、缺失为 null', () => {
  assert.deepEqual(C.normalizeFieldAuth({ visible: 1, editable: 0 }), { visible: true, editable: false });
  assert.deepEqual(C.normalizeFieldAuth({ visible: true, editable: false }), { visible: true, editable: false });
  assert.deepEqual(C.normalizeFieldAuth({ isVisible: 1, isEditable: 0 }), { visible: true, editable: false });
  assert.deepEqual(C.normalizeFieldAuth({}), { visible: null, editable: null });
  assert.deepEqual(C.normalizeFieldAuth({ visible: null, editable: null }), { visible: null, editable: null });
  assert.deepEqual(C.normalizeFieldAuth(null), { visible: null, editable: null });
  assert.equal(C.displayFieldState(true), '是');
  assert.equal(C.displayFieldState(false), '否');
  assert.equal(C.displayFieldState(null), '未返回');
});

test('权限索引：显式授权、字段可见/可编辑、ID 数字与字符串兼容', () => {
  const index = C.createPermissionIndex();
  C.addRoleDetailToIndex(index, 1, {
    allPermission: 0,
    roleResourceList: [
      { resourceId: 201, visible: 1, editable: 0 },
      { resourceId: 101 }
    ]
  });
  C.addRoleDetailToIndex(index, '2', {
    allPermission: 0,
    roleResourceList: [
      { resourceId: '201', isVisible: 1, isEditable: 1 }
    ]
  });
  const roles = [
    { id: 1, roleCode: 'viewer', roleName: '查看员', associatedUser: 2 },
    { id: '2', roleCode: 'editor', roleName: '编辑员', associatedUser: 0 }
  ];
  const buttonRows = C.matchRolesForResource(roles, index, 101, false);
  assert.equal(buttonRows.length, 1);
  assert.equal(buttonRows[0].role.roleCode, 'viewer');
  assert.equal(buttonRows[0].basis, '显式授权');
  assert.equal('visible' in buttonRows[0], false);

  const fieldRows = C.matchRolesForResource(roles, index, 201, true);
  assert.deepEqual(fieldRows.map((x) => x.role.roleCode), ['viewer', 'editor']);
  assert.equal(fieldRows[0].visible, '是');
  assert.equal(fieldRows[0].editable, '否');
  assert.equal(fieldRows[1].visible, '是');
  assert.equal(fieldRows[1].editable, '是');
});

test('权限索引：allPermission 全命中，字段列显示全部权限', () => {
  const index = C.createPermissionIndex();
  C.addRoleDetailToIndex(index, 10, { allPermission: 1, roleResourceList: [] });
  const roles = [{ id: 10, roleCode: 'admin', roleName: '管理员' }];
  const rows = C.matchRolesForResource(roles, index, 999, true);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].basis, '全部权限');
  assert.equal(rows[0].visible, '全部权限');
  assert.equal(rows[0].editable, '全部权限');
  assert.equal(index.allPermission.has('10'), true);
});

test('权限索引：角色详情缺 roleResourceList 或获取失败不计为无权限，标记失败', () => {
  const index = C.createPermissionIndex();
  C.addRoleDetailToIndex(index, 1, { allPermission: 0 });
  C.markRoleFailed(index, 2, '网络失败');
  assert.equal(index.failed.get('1'), '角色详情未返回 roleResourceList');
  assert.equal(index.failed.get('2'), '网络失败');
  const rows = C.matchRolesForResource(
    [{ id: 1, roleCode: 'a' }, { id: 2, roleCode: 'b' }],
    index,
    201,
    true
  );
  assert.deepEqual(rows, []);
  assert.equal(index.failed.size, 2);
});

test('权限索引：字段状态缺失显示未返回，不默认成否', () => {
  const index = C.createPermissionIndex();
  C.addRoleDetailToIndex(index, 1, { allPermission: 0, roleResourceList: [{ resourceId: 201 }] });
  const rows = C.matchRolesForResource([{ id: 1, roleCode: 'a' }], index, 201, true);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].visible, '未返回');
  assert.equal(rows[0].editable, '未返回');
});

test('导出行构造：角色信息与关联人员，0 用户、缺失值、多角色同用户', () => {
  const app = { appCode: 'sku', appName: 'SKU系统' };
  const roles = [
    { id: 1, roleCode: 'admin', roleName: '管理员', associatedUser: 2, createTime: '2026-01-01', createUserName: 'u1', updateTime: '', updateUserName: '' },
    { id: 2, roleCode: 'empty', roleName: '空角色', associatedUser: 0 },
    { id: 3, roleCode: 'viewer', roleName: '查看员', associatedUser: 1 }
  ];
  const users = new Map([
    ['1', [{ userId: 100, userName: 'zhangsan', nickName: '张三', userTypeName: '内部用户' }, { userId: 101, userName: 'lisi', nickName: '李四' }]],
    ['2', []],
    ['3', [{ userId: 100, userName: 'zhangsan', nickName: '张三', userTypeName: '内部用户' }]]
  ]);
  const roleRows = C.buildRoleSheetData(app, roles, users);
  assert.deepEqual(roleRows[0], C.ROLE_HEADERS);
  assert.equal(roleRows.length, 4);
  assert.deepEqual(roleRows[1], ['sku', 'SKU系统', '1', 'admin', '管理员', 2, '2026-01-01', 'u1', '', '']);
  assert.equal(roleRows[2][5], 0);
  assert.deepEqual(roleRows[2].slice(6), ['', '', '', '']);
  assert.equal(typeof roleRows[1][2], 'string', '角色ID必须是字符串');

  const userRows = C.buildUserSheetData(app, roles, users);
  assert.deepEqual(userRows[0], C.USER_HEADERS);
  assert.equal(userRows.length, 4, '2+0+1 条关系 + 表头');
  assert.deepEqual(userRows[1], ['sku', 'SKU系统', '1', 'admin', '管理员', '100', 'zhangsan', '张三', '内部用户']);
  assert.equal(userRows[2][8], '');
  assert.deepEqual(userRows[3], ['sku', 'SKU系统', '3', 'viewer', '查看员', '100', 'zhangsan', '张三', '内部用户']);
});

test('导出文件名：本地时间格式与非法字符清洗', () => {
  const date = new Date(2026, 11, 29, 14, 30, 5);
  assert.equal(C.buildExportFileName('mdmtest-auth.joyintoy.cn', 'sku', date), 'mdmtest-auth.joyintoy.cn_roles_sku_20261229-143005.xlsx');
  assert.equal(C.buildHtmlExportFileName('mdmtest-auth.joyintoy.cn', 'sku', date), 'mdmtest-auth.joyintoy.cn_roles_sku_20261229-143005.html');
  assert.equal(C.buildExportFileName('host/a b', 'app:1?', date), 'host_a_b_roles_app_1_20261229-143005.xlsx');
  assert.equal(C.buildExportFileName('', '', date), 'unknown_roles_unknown_20261229-143005.xlsx');
});

test('角色权限 Sheet：菜单/按钮/字段明细，allPermission 与未配置权限明确区分', () => {
  const app = { appCode: 'sku', appName: 'SKU系统' };
  const roles = [
    { id: 1, roleCode: 'admin', roleName: '管理员' },
    { id: 2, roleCode: 'editor', roleName: '编辑员' },
    { id: 3, roleCode: 'empty', roleName: '空角色' },
    { id: 4, roleCode: 'broken', roleName: '异常角色' }
  ];
  const resourceTree = C.flattenResources([
    {
      id: 100, name: 'SKU管理', type: 2, perms: 'sku:manage', path: '/sku', pageKey: 'sku:manage',
      children: [
        { id: 101, name: '新增', type: 3, perms: 'sku:add', children: [] },
        { id: 102, name: '字段', type: 4, children: [], resourceDetailList: [{ id: 201, name: '适用年龄', code: 'applicableAge' }] }
      ]
    }
  ]);
  const details = new Map([
    ['1', { allPermission: 1, roleResourceList: [] }],
    ['2', {
      allPermission: 0,
      roleResourceList: [
        { resourceId: 100 },
        { resourceId: 101 },
        { resourceId: 201, visible: 1, editable: 0 },
        { resourceId: 999 }
      ]
    }],
    ['3', { allPermission: 0, roleResourceList: [] }]
  ]);
  const rows = C.buildRolePermissionSheetData(app, roles, details, resourceTree);
  assert.deepEqual(rows[0], C.PERMISSION_HEADERS);
  assert.deepEqual(rows[0].slice(9, 12), ['权限编码', '可见', '可编辑'], '可见/可编辑应紧跟权限编码');
  assert.equal(rows.length, 1 + 4 + 4 + 1 + 1);

  const adminRows = rows.filter((r) => r[3] === 'admin');
  assert.equal(adminRows.length, 4, '全权限角色应展开资源树的 4 个节点');
  const adminMenu = adminRows.find((r) => r[6] === '菜单');
  assert.equal(adminMenu[7], 'SKU管理');
  assert.equal(adminMenu[15], '全部权限');
  const adminField = adminRows.find((r) => r[6] === '字段明细');
  assert.equal(adminField[7], '适用年龄');
  assert.equal(adminField[10], '全部权限');
  assert.equal(adminField[11], '全部权限');
  assert.equal(adminField[15], '全部权限');

  const editorRows = rows.filter((r) => r[3] === 'editor');
  assert.equal(editorRows.length, 4);
  assert.deepEqual(editorRows[0].slice(5, 16), ['100', '菜单', 'SKU管理', 'sku:manage', '', '', '', '/sku', 'sku:manage', 'SKU管理', '显式授权']);
  assert.deepEqual(editorRows[1].slice(5, 16), ['101', '按钮', '新增', 'sku:add', '', '', '', '', '', 'SKU管理 / 新增', '显式授权']);
  assert.deepEqual(editorRows[2].slice(5, 16), ['201', '字段明细', '适用年龄', '', 'applicableAge', '是', '否', '', '', 'SKU管理 / 字段 / 适用年龄', '显式授权']);
  assert.equal(editorRows[3][5], '999');
  assert.equal(editorRows[3][6], '未知');
  assert.equal(editorRows[3][7], '资源未在权限树中找到');

  const emptyRow = rows.find((r) => r[3] === 'empty');
  assert.equal(emptyRow[6], '无');
  assert.equal(emptyRow[7], '未配置任何权限');
  assert.equal(emptyRow[15], '未配置');

  const brokenRow = rows.find((r) => r[3] === 'broken');
  assert.equal(brokenRow[6], '获取失败');
  assert.equal(brokenRow[7], '角色详情未返回');
});

test('HTML 树形权限：显式授权保留上级路径、字段带状态；allPermission 展开全树', () => {
  const tree = [
    {
      id: 100, name: 'SKU管理', type: 2, perms: 'sku:manage', children: [
        { id: 101, name: '新增', type: 3, perms: 'sku:add', children: [] },
        {
          id: 102, name: '字段', type: 4, children: [],
          resourceDetailList: [{ id: 201, name: '适用年龄', code: 'applicableAge' }]
        }
      ]
    }
  ];
  const roles = [
    { id: 1, roleCode: 'editor', roleName: '编辑员' },
    { id: 2, roleCode: 'admin', roleName: '管理员' },
    { id: 3, roleCode: 'empty', roleName: '空角色' }
  ];
  const details = new Map([
    ['1', {
      allPermission: 0,
      roleResourceList: [{ resourceId: 201, visible: 1, editable: 0 }, { resourceId: 999 }]
    }],
    ['2', { allPermission: 1, roleResourceList: [] }],
    ['3', { allPermission: 0, roleResourceList: [] }]
  ]);
  const result = C.buildRolePermissionTree(roles, details, tree);
  const editor = result.find((x) => x.role.id === 1);
  assert.equal(editor.allPermission, false);
  assert.equal(editor.tree.length, 1);
  assert.equal(editor.tree[0].name, 'SKU管理');
  assert.equal(editor.tree[0].granted, false, '未直接授权的菜单应作为上级路径');
  assert.equal(editor.tree[0].basis, '');
  const fieldGroup = editor.tree[0].children.find((x) => x.name === '字段');
  assert.equal(fieldGroup.granted, false);
  const field = fieldGroup.children.find((x) => x.name === '适用年龄');
  assert.equal(field.granted, true);
  assert.equal(field.isFieldDetail, true);
  assert.equal(field.visible, '是');
  assert.equal(field.editable, '否');
  assert.equal(editor.tree[0].children.some((x) => x.name === '新增'), false, '未授权且无授权子节点的分支应隐藏');
  assert.equal(editor.unresolved.length, 1);
  assert.equal(editor.unresolved[0].resourceId, 999);
  assert.equal(editor.permissionCount, 1);

  const admin = result.find((x) => x.role.id === 2);
  assert.equal(admin.allPermission, true);
  assert.equal(admin.tree.length, 1);
  assert.equal(admin.permissionCount, 4, '全权限角色展开 菜单+按钮+字段+字段明细');
  const adminField = admin.tree[0].children.find((x) => x.name === '字段').children.find((x) => x.name === '适用年龄');
  assert.equal(adminField.visible, '全部权限');
  assert.equal(adminField.editable, '全部权限');
  assert.equal(adminField.basis, '全部权限');

  const empty = result.find((x) => x.role.id === 3);
  assert.equal(empty.tree.length, 0);
  assert.equal(empty.permissionCount, 0);
});
