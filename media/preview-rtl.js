// RTL / LTR toggle for the preview. The button follows the crossnote top
// bar (shown while the pointer is over the preview) without being a child
// of it: React replaces children it did not render.
(function () {
  'use strict';

  var root = window;
  var acquire = root.acquireVsCodeApi;
  var api = null;
  if (typeof acquire === 'function') {
    root.acquireVsCodeApi = function () {
      if (!api) {
        api = acquire();
      }
      return api;
    };
    api = root.acquireVsCodeApi();
  }

  var STORAGE_PREFIX = 'mpe.previewDirection:';
  var currentDirection = 'ltr';
  var topbarObserver = null;
  var syncScheduled = false;

  function readSourceUri() {
    try {
      var el = document.getElementById('crossnote-data');
      var cfg = JSON.parse((el && el.getAttribute('data-config')) || '{}');
      return cfg.sourceUri || '';
    } catch (e) {
      return '';
    }
  }

  function storageKey() {
    return STORAGE_PREFIX + (readSourceUri() || 'global');
  }

  function readStored() {
    try {
      var value = localStorage.getItem(storageKey());
      if (value === 'rtl' || value === 'ltr') {
        return value;
      }
    } catch (e) {
      /* storage can be unavailable in the webview */
    }
    return '';
  }

  function writeStored(direction) {
    try {
      localStorage.setItem(storageKey(), direction);
    } catch (e) {
      /* ignore */
    }
  }

  function hostDirection() {
    var meta = document.getElementById('mpe-preview-direction');
    var value = meta && meta.getAttribute('data-dir');
    if (value === 'rtl' || value === 'ltr') {
      return value;
    }
    return '';
  }

  function pinCodeDirection() {
    var nodes = document.querySelectorAll(
      '.crossnote.markdown-preview pre, .crossnote.markdown-preview code',
    );
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].getAttribute('dir') !== 'ltr') {
        nodes[i].setAttribute('dir', 'ltr');
      }
    }
  }

  function applyDirection(direction) {
    var value = direction === 'rtl' ? 'rtl' : 'ltr';
    currentDirection = value;
    document.documentElement.setAttribute('dir', value);
    if (document.body) {
      document.body.setAttribute('dir', value);
    }
    var preview = document.querySelector('.crossnote.markdown-preview');
    if (preview && preview.getAttribute('dir') !== value) {
      preview.setAttribute('dir', value);
    }
    pinCodeDirection();
    var button = document.getElementById('mpe-rtl-toggle');
    if (button) {
      var active = value === 'rtl';
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
      button.classList.toggle('mpe-rtl-toggle-active', active);
    }
    return value;
  }

  function notify(direction) {
    var uri = readSourceUri();
    if (!api || !uri) {
      return;
    }
    api.postMessage({
      command: 'setPreviewDirection',
      args: [uri, direction],
    });
  }

  function toggle() {
    var next = currentDirection === 'rtl' ? 'ltr' : 'rtl';
    applyDirection(next);
    writeStored(next);
    notify(next);
  }

  function topbarRow() {
    return document.querySelector('.topbar .flex');
  }

  function topbarHidden() {
    var topbar = document.querySelector('.topbar');
    if (!topbar) {
      return true;
    }
    if (document.body && document.body.hasAttribute('data-presentation-mode')) {
      return true;
    }
    return topbar.classList.contains('hidden');
  }

  function positionButton(button) {
    var row = topbarRow();
    if (!row) {
      return;
    }
    var rect = row.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      return;
    }
    button.style.top = rect.top + 'px';
    button.style.height = rect.height + 'px';
    button.style.right = window.innerWidth - rect.left + 4 + 'px';
  }

  function syncButton() {
    var button = document.getElementById('mpe-rtl-toggle');
    if (!button) {
      return;
    }
    var hidden = topbarHidden();
    button.style.display = hidden ? 'none' : 'flex';
    if (!hidden) {
      positionButton(button);
    }
  }

  function scheduleSync() {
    if (syncScheduled) {
      return;
    }
    syncScheduled = true;
    requestAnimationFrame(function () {
      syncScheduled = false;
      watchTopbar();
      syncButton();
      var preview = document.querySelector('.crossnote.markdown-preview');
      if (preview && preview.getAttribute('dir') !== currentDirection) {
        preview.setAttribute('dir', currentDirection);
      }
      pinCodeDirection();
    });
  }

  function watchTopbar() {
    var topbar = document.querySelector('.topbar');
    if (!topbar || topbarObserver) {
      return;
    }
    topbarObserver = new MutationObserver(scheduleSync);
    topbarObserver.observe(topbar, {
      attributes: true,
      attributeFilter: ['class', 'style'],
    });
  }

  function ensureButton() {
    if (document.getElementById('mpe-rtl-toggle')) {
      syncButton();
      return;
    }
    var button = document.createElement('button');
    button.id = 'mpe-rtl-toggle';
    button.type = 'button';
    button.className = 'fixed mpe-rtl-toggle';
    button.textContent = 'RTL';
    button.title = 'Toggle RTL / LTR layout';
    button.setAttribute('aria-label', 'Toggle RTL / LTR layout');
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      toggle();
    });
    document.body.appendChild(button);
    applyDirection(currentDirection);
    syncButton();
  }

  function start() {
    var initial = hostDirection() || readStored() || 'ltr';
    applyDirection(initial);
    writeStored(initial);
    notify(initial);
    ensureButton();
    watchTopbar();

    var observer = new MutationObserver(scheduleSync);
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
    window.addEventListener('resize', scheduleSync);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
