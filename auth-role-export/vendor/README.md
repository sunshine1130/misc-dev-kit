# Vendored dependencies

## xlsx-js-style

- File: `xlsx.min.js`
- Version: `1.2.0`
- License: Apache-2.0 (see `LICENSE.xlsx-js-style`)
- Source: npm package `xlsx-js-style@1.2.0`, `dist/xlsx.min.js`
- Purpose: generate the local `.xlsx` workbook（角色信息 / 关联人员 / 角色权限），并给表头设置背景色和加粗字体。

该文件随扩展本地加载，不发起网络请求。升级时需同时更新本说明、许可证文件，并复跑
`tests/core.test.cjs` 与本地浏览器 UI 验证。

## Icons

`icons/` 下的图标为 Auth Role Export 自行生成的紫色导出图标（与同步插件图标区分），仅作为新扩展的独立图标文件使用。
