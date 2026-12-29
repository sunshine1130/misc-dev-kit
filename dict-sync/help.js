(function () {
  'use strict';
  try {
    var version = 'v' + chrome.runtime.getManifest().version;
    ['help-version', 'help-version-footer'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.textContent = version;
    });
  } catch (e) { /* 非扩展环境忽略 */ }
})();
