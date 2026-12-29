(function () {
  'use strict';
  try {
    var el = document.getElementById('popup-version');
    if (el) el.textContent = 'v' + chrome.runtime.getManifest().version;
  } catch (e) { /* 非扩展环境忽略 */ }
})();
