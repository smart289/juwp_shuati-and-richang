/* 刷题 Web 应用（无框架、无构建、可离线）
 * 数据：data/index.js + data/bank-*.js（由 tools/build-shuati-data.js 生成）
 * 存储：localStorage
 */
(function () {
  'use strict';

  /* 数据加载：
   *  - 正式运行：只加载 data/index.js（<1 KB），各题库在进入时按需加载 data/bank-<key>.js
   *  - 测试/单文件兜底：window.__BANKS__ 存在时直接用整包
   */
  var BUNDLE = window.__BANKS__ || null;
  var INDEX = window.__BANK_INDEX__ || (BUNDLE ? {
    generatedAt: BUNDLE.generatedAt,
    total: BUNDLE.total,
    banks: (BUNDLE.banks || []).map(function (b) {
      return { key: b.key, name: b.name, count: b.questions.length, papers: b.papers ? b.papers.list.length : 0 };
    })
  } : { total: 0, banks: [] });
  var CATALOG = INDEX.banks || [];
  var DATA = { total: INDEX.total || 0, generatedAt: INDEX.generatedAt || '' };
  var BANK_MAP = {};
  var PENDING = {};
  if (BUNDLE) (BUNDLE.banks || []).forEach(function (b) { BANK_MAP[b.key] = b; });

  window.__BANK_PACK__ = function (key, bank) { BANK_MAP[key] = bank; };

  function catOf(key) {
    for (var i = 0; i < CATALOG.length; i++) if (CATALOG[i].key === key) return CATALOG[i];
    return null;
  }
  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }
  function skeleton(key) {
    var c = catOf(key) || { name: '加载中' };
    app.innerHTML = '<div class="appbar"><div class="titles"><h1>' + esc(c.name) + '</h1>' +
      '<div class="sub">正在加载题库…</div></div></div>' +
      '<div class="content"><div class="skl"></div><div class="skl"></div><div class="skl"></div></div>';
    if (!PENDING[key]) {
      PENDING[key] = true;
      loadScript('data/bank-' + key + '.js').then(function () { PENDING[key] = false; render(); },
        function () { PENDING[key] = false; });
    }
  }
  function needBank(key) {
    if (BANK_MAP[key]) return true;
    skeleton(key);
    return false;
  }


  function prefetchAllBanks() {
    var cur = currentKey();
    var keys = CATALOG.map(function (c) { return c.key; });
    keys.sort(function (a, b) { return (a === cur ? -1 : 0) - (b === cur ? -1 : 0); });
    keys.forEach(function (k, i) { setTimeout(function () { prefetchBank(k); }, i * 350); });
  }

  // 后台预取题库：进首页或题库页时先把 bank-*.js 拉好，点进练习就不用等
  function prefetchBank(key) {
    key = key || currentKey();
    if (!key || BANK_MAP[key] || PENDING[key]) return;
    PENDING[key] = true;
    loadScript('data/bank-' + key + '.js').then(function () {
      PENDING[key] = false;
      try { if (app.querySelector('.skl')) render(); } catch (e) { }
    }, function () {
      PENDING[key] = false;
      try { if (app.querySelector('.skl')) render(); } catch (e) { }
    });
  }

  /* ---------- 顶部安全区：浏览器沉浸式/独立窗口下避开状态栏 ---------- */
  function syncTopInset() {
    try {
      var el = document.documentElement;
      if (el.dataset && el.dataset.env === 'app') return;   // App 内由 Kotlin 注入真实值
      var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
                       window.navigator.standalone === true;
      var immersive = window.innerHeight >= (screen.height - 4);   // 浏览器把工具栏收起
      var top = standalone ? 44 : (immersive ? 32 : 0);
      el.style.setProperty('--app-top', top + 'px');
    } catch (e) { }
  }
  syncTopInset();
  window.addEventListener('resize', syncTopInset);
  window.addEventListener('orientationchange', syncTopInset);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', syncTopInset);
  /* ---------------- 存储 ---------------- */
  var LS_KEY = 'cps.shuati.v1';
  var ST = loadStore();
  try { migrateProgress(); } catch (e) { }

  function loadStore() {
    var base = { progress: {}, wrong: {}, fav: {}, exams: [], sessions: [], recent: [], hard: {}, notes: {}, master: {}, settings: { instant: true } };
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (!raw) return base;
      var obj = JSON.parse(raw);
      for (var k in base) if (obj[k] === undefined) obj[k] = base[k];
      return obj;
    } catch (e) { return base; }
  }
  function save() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(ST)); } catch (e) { /* 配额满时忽略 */ }
  }
  function prog(key) {
    if (!ST.progress[key]) ST.progress[key] = { n: 0, c: 0, kp: {} };
    var p = ST.progress[key];
    if (!p.kp) p.kp = {};
    return p;
  }

  /* ---------------- 工具 ---------------- */
  function $(sel) { return document.querySelector(sel); }
  var OP_SRC = {}, OP_LOADING = {};
  window.__OP_PACK__ = function (key, map) { OP_SRC[key] = map; };
  function opSrcOf(key) { return OP_SRC[key] || null; }
  function ensureOpSrc(key, done) {
    if (OP_SRC[key]) return OP_SRC[key];
    if (OP_LOADING[key]) return null;
    OP_LOADING[key] = true;
    var s = document.createElement('script');
    s.src = 'data/op-' + key + '.js';
    s.onload = function () { OP_LOADING[key] = false; if (done) done(); };
    s.onerror = function () { OP_LOADING[key] = false; if (done) done(); };
    document.head.appendChild(s);
    return null;
  }
  var PY_RUNTIME = null, PY_LOADING = null;
  // 老 WebView（Chromium < 84）不支持 flex 的 gap，用 class 降级
  function flexGapSupported() {
    try {
      var d = document.createElement('div');
      d.style.cssText = 'display:flex;gap:10px;position:absolute;visibility:hidden';
      d.appendChild(document.createElement('i'));
      d.appendChild(document.createElement('i'));
      document.body.appendChild(d);
      var gap = d.scrollWidth >= 10;   // 两个 0 宽子项 + 10px 间距
      document.body.removeChild(d);
      return gap;
    } catch (e) { return true; }
  }
  try { if (document.documentElement && !flexGapSupported()) document.documentElement.className += ' no-flexgap'; } catch (e) { }

  function loadPyRuntime() {
    if (PY_RUNTIME) return Promise.resolve(PY_RUNTIME);
    if (PY_LOADING) return PY_LOADING;
    // 先找本地副本的 vendor；热更后 vendor 丢了就退回 APK 内置的 assets/shuati/vendor
    var bases = ['vendor/pyodide/', '/assets/shuati/vendor/pyodide/'];
    PY_LOADING = new Promise(function (resolve, reject) {
      var idx = 0;
      function attempt() {
        if (idx >= bases.length) { reject(new Error('无法加载 Python 运行环境')); return; }
        var base = bases[idx++];
        function boot() {
          try {
            Promise.resolve(window.loadPyodide({ indexURL: base })).then(resolve, function () { attempt(); });
          } catch (e) { attempt(); }
        }
        if (window.loadPyodide) return boot();
        var sc = document.createElement('script');
        sc.src = base + 'pyodide.js';
        sc.onload = boot;
        sc.onerror = function () { attempt(); };
        document.head.appendChild(sc);
      }
      attempt();
    }).then(function (py) { PY_RUNTIME = py; return py; })
      .catch(function (e) { PY_LOADING = null; throw e; });
    return PY_LOADING;
  }
  // 操作题页面一打开就后台预热 Pyodide，读完题/写完代码再点「运行」就不用再等
  function warmPython() {
    if (PY_RUNTIME || PY_LOADING) return;
    loadPyRuntime().catch(function () { });
  }
  function runPythonCode(code, outEl, btn) {
    var old = btn.textContent;
    btn.textContent = '运行中…';
    btn.disabled = true;
    outEl.classList.remove('hide');
    outEl.textContent = '正在启动 Python 环境（首次约 10 秒）…';
    loadPyRuntime().then(function (py) {
      var buf = [];
      py.setStdout({ batched: function (s) { buf.push(s); } });
      py.setStderr({ batched: function (s) { buf.push(s); } });
      return py.runPythonAsync(code).then(function (v) {
        if (v !== undefined) buf.push(String(v));
      }).catch(function (err) {
        buf.push(String(err && err.message ? err.message : err));
      }).then(function () {
        outEl.textContent = buf.length ? buf.join('\n') : '（没有输出）';
        btn.textContent = old;
        btn.disabled = false;
      });
    }).catch(function (err) {
      var hint = location.protocol === 'file:'
        ? '（本地文件方式打开时浏览器不允许加载运行库，请用本地服务打开，或在 App 内使用）'
        : '（可检查 vendor/pyodide 是否完整）';
      outEl.textContent = '运行环境不可用：' + (err && err.message ? err.message : err) + hint;
      btn.textContent = old;
      btn.disabled = false;
    });
  }
  /* 题干悬浮小窗：写代码时能一直看到题目 */
  var STEM_EL = null;
  function toggleStemFloat(q) {
    if (STEM_EL && STEM_EL.parentNode) {
      STEM_EL.parentNode.removeChild(STEM_EL);
      STEM_EL = null;
      return;
    }
    var el = document.createElement('div');
    el.className = 'stem-float';
    el.innerHTML =
      '<div class="sf-head"><b>题干</b>' +
        '<button class="sf-x" id="sfClose">×</button></div>' +
      '<div class="sf-body">' + esc(q.stem || '') +
        (q.image ? '<img src="' + esc(q.image) + '" alt="题图" loading="lazy">' : '') + '</div>';
    document.body.appendChild(el);
    STEM_EL = el;

    // 右下角手柄：对角拖动缩放
    var grip = document.createElement('div');
    grip.className = 'sf-grip-resize';
    el.appendChild(grip);
    (function enableResize() {
      var resizing = false, startX = 0, startW = 0;
      function down(e) {
        e.preventDefault(); e.stopPropagation();
        resizing = true;
        startX = (e.touches ? e.touches[0].clientX : e.clientX);
        startW = el.offsetWidth;
      }
      function move(e) {
        if (!resizing) return;
        e.preventDefault();
        var x = (e.touches ? e.touches[0].clientX : e.clientX);
        var max = Math.min(360, window.innerWidth - 24);
        el.style.width = Math.max(200, Math.min(max, startW + (x - startX))) + 'px';
      }
      function up() { resizing = false; }
      grip.addEventListener('mousedown', down);
      grip.addEventListener('touchstart', down, { passive: false });
      document.addEventListener('mousemove', move);
      document.addEventListener('touchmove', move, { passive: false });
      document.addEventListener('mouseup', up);
      document.addEventListener('touchend', up);
    })();

    // 默认贴右侧中部
    el.style.left = (window.innerWidth - el.offsetWidth - 12) + 'px';
    el.style.top = Math.max(80, window.innerHeight * 0.28) + 'px';

    var closeBtn = el.querySelector('#sfClose');
    closeBtn.addEventListener('touchstart', function (e) { e.stopPropagation(); }, { passive: true });
    closeBtn.addEventListener('mousedown', function (e) { e.stopPropagation(); });
    closeBtn.addEventListener('click', function () {
      if (el.parentNode) el.parentNode.removeChild(el);
      STEM_EL = null;
    });

    var drag = null;
    function startDrag(e) {
      var p = e.touches ? e.touches[0] : e;
      drag = { x: p.clientX, y: p.clientY, left: el.offsetLeft, top: el.offsetTop };
      e.preventDefault();
    }
    function moveDrag(e) {
      if (!drag) return;
      var p = e.touches ? e.touches[0] : e;
      var nx = drag.left + (p.clientX - drag.x);
      var ny = drag.top + (p.clientY - drag.y);
      nx = Math.max(6, Math.min(nx, window.innerWidth - el.offsetWidth - 6));
      ny = Math.max(6, Math.min(ny, window.innerHeight - el.offsetHeight - 6));
      el.style.left = nx + 'px';
      el.style.top = ny + 'px';
    }
    function endDrag() { drag = null; }

    var head = el.querySelector('.sf-head');
    head.addEventListener('mousedown', startDrag);
    head.addEventListener('touchstart', startDrag, { passive: false });
    document.addEventListener('mousemove', moveDrag);
    document.addEventListener('touchmove', moveDrag, { passive: false });
    document.addEventListener('mouseup', endDrag);
    document.addEventListener('touchend', endDrag);
  }

  // 操作题里“空”的写法很多：______、______(1)______、__(1)__、__1__、___1___，以及单独一行的 ... / ……
  var OP_BLANK_RE = /_{2,}\s*[（(]\s*\d+\s*[)）]\s*_{1,}|_{2,}\s*\d+\s*_{1,}|_{3,}/g;
  var OP_DOTLINE_RE = /^\s*(?:\.{3,}|…+)\s*$/;
  var OP_WHOLE_BLANK_RE = /^(\s*)(_+)\s*(?:#.*)?$/;
  function opIsNote(ln) { return /^\s*#/.test(ln) && /[\u4e00-\u9fa5]/.test(ln); }
  function opFoundMarker(ln) { return /^\/\*+found\*+\/$/i.test(String(ln).trim()); }
  // 判断 C 操作题的作答方式：
  // - 已有下划线/__1__/整行空：沿用原逻辑
  // - 改错题（/*****found*****/ 下一行是要改的代码）：把下一行变成可编辑框
  // - 编程题（函数花括号里是空的）：在花括号里放一个多行作答框
  function opTplLayout(tpl) {
    var lines = String(tpl).replace(/\r\n/g, '\n').split('\n');
    var hasBlanks = lines.some(function (ln) {
      if (opIsNote(ln)) return false;
      return OP_DOTLINE_RE.test(ln) || OP_WHOLE_BLANK_RE.test(ln) || !!String(ln).match(OP_BLANK_RE);
    });
    var foundEdit = {};
    var body = null;
    if (!hasBlanks) {
      var anyFound = false;
      for (var i = 0; i < lines.length; i++) {
        if (opFoundMarker(lines[i]) && i + 1 < lines.length && !opFoundMarker(lines[i + 1])) {
          foundEdit[i + 1] = true;
          anyFound = true;
          i++;
        }
      }
      if (!anyFound) {
        for (var o = 0; o < lines.length && !body; o++) {
          var tt = lines[o].trim();
          if (!(tt === '{' || /\{\s*$/.test(tt))) continue;
          for (var k = o + 1; k < Math.min(lines.length, o + 25); k++) {
            if (/^\}\s*;?\s*$/.test(lines[k].trim())) {
              var inner = lines.slice(o + 1, k).join('\n')
                .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '').trim();
              if (!inner) body = { open: o, close: k };
              break;
            }
          }
        }
      }
    }
    return { lines: lines, hasBlanks: hasBlanks, foundEdit: foundEdit, body: body };
  }

  // 操作题：源码里的横线 → 输入框（保留行号）
  function opEditLines(tpl, vals) {
    vals = vals || {};
    var layout = opTplLayout(tpl);
    var lines = layout.lines;
    if (!layout.hasBlanks) {
      var out = [];
      for (var li = 0; li < lines.length; li++) {
        var raw = lines[li];
        if (layout.body && li > layout.body.open && li < layout.body.close) continue;
        if (layout.foundEdit[li]) {
          var fk = li + ':0';
          var fv = Object.prototype.hasOwnProperty.call(vals, fk) ? vals[fk] : raw.trim();
          out.push('<div class="cl"><span class="cl-n">' + (li + 1) + '</span><span class="cl-t">' +
            '<textarea class="code-blank code-blank-multi code-fix" data-key="' + fk + '" rows="2" ' +
            'placeholder="修改这一行代码" autocomplete="off" spellcheck="false">' + esc(fv) + '</textarea></span></div>');
          continue;
        }
        out.push('<div class="cl"><span class="cl-n">' + (li + 1) + '</span><span class="cl-t">' +
          (esc(raw) || '&nbsp;') + '</span></div>');
        if (layout.body && li === layout.body.open) {
          var bv = Object.prototype.hasOwnProperty.call(vals, 'body') ? vals.body : '';
          out.push('<div class="cl"><span class="cl-n">' + (li + 2) + '</span><span class="cl-t">' +
            '<textarea class="code-blank code-blank-multi code-body" data-key="body" rows="5" ' +
            'placeholder="在这里填写函数体代码（可多行）" autocomplete="off" spellcheck="false">' +
            esc(bv) + '</textarea></span></div>');
        }
      }
      return out.join('');
    }
    return lines.map(function (ln, i) {
      var seq = 0;
      // 中文说明注释里的 “# 请在______处…” 是说明，不是答题空，不能变成输入框
      var isNote = opIsNote(ln);
      if (!isNote && OP_DOTLINE_RE.test(ln)) {
        // 单独一行的 ... / …… 是整段代码的填空，用多行文本框
        var dkey = i + ':0';
        var dv = vals[dkey] || '';
        return '<div class="cl"><span class="cl-n">' + (i + 1) + '</span><span class="cl-t">' +
          '<textarea class="code-blank code-blank-multi" data-key="' + dkey + '" rows="3" ' +
          'placeholder="点这里填写代码（可多行）" autocomplete="off" spellcheck="false">' +
          esc(dv) + '</textarea></span></div>';
      }
      if (!isNote) {
        var wm = ln.match(OP_WHOLE_BLANK_RE);
        if (wm) {
          var wkey = i + ':0';
          var wv = vals[wkey] || '';
          return '<div class="cl"><span class="cl-n">' + (i + 1) + '</span><span class="cl-t">' +
            '<textarea class="code-blank code-blank-multi" data-key="' + wkey + '" rows="3" ' +
            'placeholder="点这里填写代码（可多行）" autocomplete="off" spellcheck="false">' +
            esc(wv) + '</textarea></span></div>';
        }
      }
      var html = String(ln).replace(OP_BLANK_RE, function (m) {
        if (isNote) return m;
        var key = i + ':' + seq;
        var v = vals[key] || '';
        var w = Math.max(80, Math.min(360, m.length * 8));
        seq++;
        return '<input class="code-blank" data-key="' + key + '" style="width:' + w + 'px" value="' +
          esc(v) + '" autocomplete="off" spellcheck="false">';
      });
      if (!html.trim()) html = '&nbsp;';
      return '<div class="cl"><span class="cl-n">' + (i + 1) + '</span><span class="cl-t">' + html + '</span></div>';
    }).join('');
  }
  // 返回还没填的空输入框数量（含下标），用于运行/判分前拦截，避免把 pass 塞进表达式报语法错
  function opMissingBlanks() {
    var miss = [];
    Array.prototype.forEach.call(document.querySelectorAll('.code-blank'), function (el) {
      if (!String(el.value || '').trim()) miss.push(el);
    });
    return miss;
  }
  function opBuildCode() {
    var map = {};
    Array.prototype.forEach.call(document.querySelectorAll('.code-blank'), function (el) {
      map[el.getAttribute('data-key')] = el.value;
    });
    var tpl = window.__OP_TPL || '';
    var layout = opTplLayout(tpl);
    if (!layout.hasBlanks) {
      var out = [];
      for (var li = 0; li < layout.lines.length; li++) {
        var raw = layout.lines[li];
        if (layout.body && li > layout.body.open && li < layout.body.close) continue;
        if (layout.foundEdit[li]) {
          var lead = (raw.match(/^\s*/) || [''])[0];
          var fv = map[li + ':0'];
          var val = fv == null ? raw.trim() : String(fv).replace(/\r\n/g, '\n');
          if (val !== '') {
            out.push(val.split('\n').map(function (l) { return lead + l; }).join('\n'));
          }
          continue;
        }
        out.push(raw);
        if (layout.body && li === layout.body.open) {
          var bv = map.body;
          if (bv != null && String(bv).trim() !== '') out.push(String(bv).replace(/\r\n/g, '\n'));
        }
      }
      return out.join('\n');
    }
    return layout.lines.map(function (ln, i) {
      var seq = 0;
      var isNote = opIsNote(ln);
      if (isNote) return ln;
      if (OP_DOTLINE_RE.test(ln)) {
        var lead = (ln.match(/^\s*/) || [''])[0];
        var dv = map[i + ':0'];
        var body = (dv == null || String(dv).trim() === '') ? 'pass' : String(dv).replace(/\r\n/g, '\n');
        return body.split('\n').map(function (l) { return lead + l; }).join('\n');
      }
      var wm2 = ln.match(OP_WHOLE_BLANK_RE);
      if (wm2) {
        var lead2 = wm2[1];
        var wv2 = map[i + ':0'];
        var body2 = (wv2 == null || String(wv2).trim() === '') ? 'pass' : String(wv2).replace(/\r\n/g, '\n');
        return body2.split('\n').map(function (l) { return lead2 + l; }).join('\n');
      }
      return String(ln).replace(OP_BLANK_RE, function () {
        var key = i + ':' + seq; seq++;
        var v = map[key];
        return (v == null || v === '') ? 'pass' : v;
      });
    }).join('\n');
  }

  function judgeOpCode(code, meta, outEl, btn) {
    var tests = (meta && meta.tests) || [];
    if (!outEl) return;
    outEl.classList.remove('hide');
    if (!tests.length) { outEl.textContent = '这道题没有采分点，先自己对照参考代码'; return; }
    var old = btn.textContent;
    btn.textContent = '判分中…'; btn.disabled = true;
    outEl.textContent = '正在运行…';
    loadPyRuntime().then(function (py) {
      var buf = [];
      py.setStdout({ batched: function (t) { buf.push(t); } });
      py.setStderr({ batched: function (t) { buf.push(t); } });
      return py.runPythonAsync(code).then(function () {
        var got = buf.join('').replace(/\s+/g, ' ').trim();
        var pass = 0;
        tests.forEach(function (t) {
          var want = String(t.expected == null ? '' : t.expected).replace(/\s+/g, ' ').trim();
          if (want && got.indexOf(want) >= 0) pass++;
        });
        outEl.textContent = '判分：通过 ' + pass + ' / ' + tests.length + '\n\n输出：\n' + (got || '(无输出)');
        btn.textContent = old; btn.disabled = false;
      }).catch(function (e) {
        outEl.textContent = '代码报错：' + (e && e.message ? e.message : e);
        btn.textContent = old; btn.disabled = false;
      });
    }).catch(function (e) {
      outEl.textContent = '运行环境不可用：' + (e && e.message ? e.message : e);
      btn.textContent = old; btn.disabled = false;
    });
  }

  function codeLines(text) {
    var lines = String(text == null ? '' : text).replace(/\r\n/g, '\n').split('\n');
    return '<div class="code-lines">' + lines.map(function (ln, i) {
      return '<div class="cl"><span class="cl-n">' + (i + 1) + '</span><span class="cl-t">' +
        (esc(ln) || '&nbsp;') + '</span></div>';
    }).join('') + '</div>';
  }

  /* 参考答案：把填进空位的那几行标出来 */
  function codeLinesFilled(refText, tplText) {
    var ref = String(refText == null ? '' : refText).replace(/\r\n/g, '\n').split('\n');
    var tpl = String(tplText == null ? '' : tplText).replace(/\r\n/g, '\n').split('\n');
    var fixed = {};
    tpl.forEach(function (ln) {
      var t = ln.trim();
      if (t && !/_{3,}/.test(t)) fixed[t] = 1;
    });
    return '<div class="code-lines">' + ref.map(function (ln, k) {
      var t = ln.trim();
      var isFill = t && !fixed[t];
      return '<div class="cl' + (isFill ? ' fill' : '') + '"><span class="cl-n">' + (k + 1) +
        '</span><span class="cl-t">' + (esc(ln) || '&nbsp;') + '</span></div>';
    }).join('') + '</div>';
  }
  /* 复制：同步 execCommand 优先（保留点击手势，免授权），失败再走 Clipboard API */
  function copyText(text, done) {
    text = String(text == null ? '' : text);
    var ok = false;
    var ta = null;
    try {
      ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;padding:0;border:0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, text.length);
      ok = document.execCommand('copy');
    } catch (e) { ok = false; }
    if (ta && ta.parentNode) ta.parentNode.removeChild(ta);

    if (ok) { if (done) done(true); return; }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        if (done) done(true);
      }).catch(function () {
        toast('复制被浏览器拒绝，可长按代码选中复制');
        if (done) done(false);
      });
    } else {
      toast('复制被浏览器拒绝，可长按代码选中复制');
      if (done) done(false);
    }
  }

  var toastTimer = null;
  function toast(msg) {
    var el = document.getElementById('toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }
  /* 长按（触屏 / 鼠标）绑定 */
  function onLongPress(el, fn) {
    var timer = null;
    function start(e) {
      if (e && e.type === 'mousedown' && e.button !== 0) return;
      el.classList.add('pressing');
      clearTimeout(timer);
      timer = setTimeout(function () {
        timer = null;
        el.classList.remove('pressing');
        if (navigator.vibrate) { try { navigator.vibrate(15); } catch (err) {} }
        fn();
      }, 550);
    }
    function stop() {
      clearTimeout(timer); timer = null;
      el.classList.remove('pressing');
    }
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchend', stop);
    el.addEventListener('touchmove', stop, { passive: true });
    el.addEventListener('touchcancel', stop);
    el.addEventListener('mousedown', start);
    el.addEventListener('mouseup', stop);
    el.addEventListener('mouseleave', stop);
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function norm(s) {
    return String(s == null ? '' : s).replace(/[\s\u3000]+/g, '').replace(/[，。；：、""''（）()]/g, '').toLowerCase();
  }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  /* 内联图标（线性，风格对齐 JUWPHub 的 Material 图标） */
  var ICON_MAP = {
    back: 'ic-tabler-arrow-left-outline',
    book: 'ic-tabler-book-outline',
    chart: 'ic-tabler-chart-bar-outline',
    chartPie: 'ic-tabler-chart-pie-outline',
    flame: 'ic-tabler-flame-outline',
    bookmark: 'ic-tabler-bookmark-outline',
    clipboard: 'ic-tabler-clipboard-check-outline',
    dice: 'ic-tabler-arrows-shuffle-outline',
    brain: 'ic-tabler-brain-outline',
    star: 'ic-tabler-star-outline',
    timer: 'ic-tabler-clock-outline',
    search: 'ic-tabler-search-outline',
    trash: 'ic-tabler-trash-outline',
    check: 'ic-tabler-check-outline',
    wrong: 'ic-tabler-circle-x-outline',
    list: 'ic-tabler-menu-outline',
    play: 'ic-tabler-player-play-outline',
    pencil: 'ic-tabler-pencil-outline',
    flag: 'ic-tabler-star-outline',
    chevron: 'ic-tabler-chevron-right-outline',
    home: 'ic-tabler-home-outline',
    user: 'ic-tabler-user-outline',
    moon: 'ic-tabler-moon-outline',
    tSingle: 'ic-tabler-circle-check-outline',
    tFill: 'ic-tabler-pencil-outline',
    tJudge: 'ic-tabler-list-check-outline',
    tOp: 'ic-tabler-code-outline',
    text: 'ic-tabler-book-outline'
  };
  function icon(name, size) {
    var s = size || 22;
    var id = ICON_MAP[name];
    if (!id) return '';
    return '<svg class="ic" width="' + s + '" height="' + s + '" aria-hidden="true"><use href="#' + id + '"></use></svg>';
  }
  function fmtClock(sec) {
    sec = Math.max(0, Math.floor(sec));
    return pad(Math.floor(sec / 60)) + ':' + pad(sec % 60);
  }
  function fmtDate(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function pct(a, b) {
    if (!b) return 0;
    var v = (a / b) * 100;
    if (v > 0 && v < 1) return Math.round(v * 10) / 10;  // 0.4 而不是 0
    return Math.round(v);
  }

  /* ---------------- 判分 ---------------- */
  // 填空题空位数：编号空 / 管道分隔答案 / 分号多空（与题干空数匹配时）
  function fillBlankCount(q) {
    var stem = String(q.stem || ''), ans = String(q.answer || '');
    var nums = stem.match(/_{2,}\s*(\d+)\s*_{1,}/g);
    if (nums && nums.length) {
      var set = {};
      nums.forEach(function (m) { var d = String(m).replace(/[^0-9]/g, ''); set[d] = 1; });
      var numbered = Object.keys(set).length;
      // 个别题的编号标记少了下划线，但答案用竖线分隔多个空：以多为准
      var piped = ans.split(/[|｜]/).filter(function (x) { return String(x).trim(); }).length;
      return Math.max(1, Math.min(6, Math.max(numbered, piped)));
    }
    var pipe = ans.split(/[|｜]/).filter(function (x) { return String(x).trim(); });
    if (pipe.length > 1) return Math.max(1, Math.min(6, pipe.length));
    var semi = ans.split(/[;；]/).filter(function (x) { return String(x).trim(); });
    if (semi.length > 1) {
      var marks = 0;
      var re = /(^|[^A-Za-z0-9_])_{2,}(?![A-Za-z0-9_])/g, mm;
      while ((mm = re.exec(stem))) marks++;
      marks += (stem.match(/（\s*）/g) || []).length;
      if (marks >= semi.length) return Math.max(1, Math.min(6, semi.length));
    }
    return 1;
  }

  function judge(q, picked) {
    var ans = String(q.answer || '').trim();
    if (q.type === 'single' || q.type === 'judge') return String(picked || '').trim() === ans;
    if (q.type === 'fill') {
      var want = String(ans).split(/[|｜;；]/).map(norm).filter(Boolean);
      var got = String(picked || '').split(/[;；|｜]/).map(norm).filter(Boolean);
      if (!got.length) return false;
      var n = fillBlankCount(q);
      if (n <= 1) {
        // 单空：分号/竖线可能是“任一答案都算对”的备选
        if (norm(ans) === norm(picked)) return true;
        return want.indexOf(got[0]) >= 0 || want.indexOf(norm(picked)) >= 0;
      }
      if (got.length !== n || want.length !== n) return norm(ans) === norm(picked);
      return want.every(function (w, i) { return w === got[i]; });
    }
    return false; // operation 只能自评
  }

  // 旧存档迁移：把“答题次数”换算成“做过的不同题目”
  // 依据：recent（最近 200 次作答，含 bank/id/ok）+ 错题本（答错过，己订正视为对）
  function migrateProgress() {
    if (!ST.progress) return;
    var changed = false;

    (ST.recent || []).forEach(function (r) {
      if (!r || !r.bank || r.id == null) return;
      var p = ST.progress[r.bank];
      if (!p) return;
      if (!p.done) { p.done = {}; }
      p.done[r.id] = r.ok ? 1 : 0;      // 后出现的覆盖先出现的
      changed = true;
    });

    Object.keys(ST.progress).forEach(function (k) {
      var p = ST.progress[k];
      var wrongs = (ST.wrong || {})[k] || {};
      if (p.done) {
        var ids = Object.keys(p.done);
        var n = ids.length;
        var c = ids.filter(function (id) { return p.done[id] === 1; }).length;
        if (p.n !== n || p.c !== c) { p.n = n; p.c = c; changed = true; }
      } else if (p.n > 0) {
        // 没有任何可重建依据：先按旧次数展示，标记为估算
        p.est = true;
        Object.keys(wrongs).forEach(function (id) {
          if (!p.done) p.done = {};
          p.done[id] = wrongRec(wrongs, id).fixed ? 1 : 0;
        });
        if (p.done) {
          var ids2 = Object.keys(p.done);
          p.n = ids2.length;
          p.c = ids2.filter(function (id) { return p.done[id] === 1; }).length;
        }
        changed = true;
      }
    });
    if (changed) save();
  }

  function recordAnswer(key, q, correct) {
    var p = prog(key);
    if (p.est) delete p.est;
    if (!p.done) p.done = {};
    p.done[q.id] = correct ? 1 : 0;                  // 同一题重做，只更新“最近一次”
    var ids = Object.keys(p.done);
    p.n = ids.length;                                 // 已练 = 做过的不同题目数
    p.c = ids.filter(function (id) { return p.done[id] === 1; }).length;
    var kp = q.kp || '未分类';
    if (!p.kp[kp]) p.kp[kp] = { n: 0, c: 0, done: {} };
    if (!p.kp[kp].done) p.kp[kp].done = {};
    p.kp[kp].done[q.id] = correct ? 1 : 0;
    var kids = Object.keys(p.kp[kp].done);
    p.kp[kp].n = kids.length;
    p.kp[kp].c = kids.filter(function (id) { return p.kp[kp].done[id] === 1; }).length;
    if (!correct && (q.type === 'single' || q.type === 'judge' || q.type === 'fill')) {
      if (!ST.wrong[key]) ST.wrong[key] = {};
      var w = ST.wrong[key][q.id] || { n: 0, ts: 0, fixed: false };
      w.n++; w.ts = Date.now(); w.fixed = false;
      ST.wrong[key][q.id] = w;
    }
    if (correct && ST.wrong[key] && ST.wrong[key][q.id]) {
      ST.wrong[key][q.id].fixed = true;
      ST.wrong[key][q.id].ts = Date.now();
    }
    if (!ST.recent) ST.recent = [];
    ST.recent.push({ bank: key, id: q.id, ok: !!correct, ts: Date.now() });
    if (ST.recent.length > 500) ST.recent = ST.recent.slice(-500);
    save();
  }

  /* ---------------- 路由 ---------------- */
  var app = document.getElementById('app');
  var timerId = null;

  window.addEventListener('hashchange', render);
  function go(hash) {
    if (location.hash === hash) { render(); return; }
    location.hash = hash;
  }
  function parse() {
    var raw = (location.hash || '#/').replace(/^#\/?/, '');
    var qi = raw.indexOf('?');
    var path = qi >= 0 ? raw.slice(0, qi) : raw;
    var params = {};
    if (qi >= 0) {
      raw.slice(qi + 1).split('&').forEach(function (kv) {
        var p = kv.split('=');
        params[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || '');
      });
    }
    return { parts: path.split('/').filter(Boolean), params: params };
  }

  var CUR_HASH = '#/';
  var PREV_HASH = '';
  function render() {
    PREV_HASH = CUR_HASH;
    CUR_HASH = location.hash || '#/';
    if (timerId) { clearInterval(timerId); timerId = null; }
    // 切页时清掉没关的弹层，避免残留遮罩拦截点击
    Array.prototype.forEach.call(document.querySelectorAll('.sheet-mask, .qlist-overlay'), function (n) {
      if (n.parentNode) n.parentNode.removeChild(n);
    });
    var r = parse();
    var p = r.parts, q = r.params;
    // 离开答题页就丢弃本轮会话，避免下次进入沿用旧题型
    if (p[0] !== 'practice' && SESSION) SESSION = null;
    // 切页先收起输入框与键盘，避免手机上第一次点击被吃掉
    if (document.activeElement && document.activeElement.blur && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) {
      document.activeElement.blur();
    }
    window.scrollTo(0, 0);

    if (p.length === 0) return viewTab('home');
    if (p[0] === 'tab') return viewTab(p[1] || 'home', q.key);
    if (p[0] === 'bank' && p[1]) return viewTab('practice', p[1]);
    if (p[0] === 'practice') return viewPractice(q);
    if (p[0] === 'study') return viewStudy(q);
    if (p[0] === 'update') return viewUpdate();
    if (p[0] === 'exam' && p[1]) return viewExamIntro(p[1], q);
    if (p[0] === 'examrun') return viewExamRun(q);
    if (p[0] === 'examresult') return viewExamResult();
    if (p[0] === 'wrong') return viewWrong(q.key);
    if (p[0] === 'fav') return viewFav(q.key);
    if (p[0] === 'exams') return viewExams(q.key);
    if (p[0] === 'examrec') return viewExamRecDetail(q);
    if (p[0] === 'examreview') return viewExamReview(q);
    if (p[0] === 'stats') return viewStats(q.key);
    if (p[0] === 'hard') return viewHard(q.key);
    if (p[0] === 'search') return viewSearch(q.key || currentKey(), q.q || '', q.from || '');
    go('#/');
  }

  /* 返回目标：优先回来源标签页，否则回兜底页 */
  function backTarget(fallback) {
    if (PREV_HASH && PREV_HASH !== CUR_HASH && PREV_HASH.indexOf('#/tab/') === 0) return PREV_HASH;
    return fallback;
  }

  // 原生返回：Tab 根 → 退出（回侧栏）；二级页 → 回上一级
  window.__onBack = function () {
    var h = location.hash || '';
    var isTab = !h || h === '#/' || h.indexOf('#/tab/') === 0;
    if (isTab) return 'exit';
    if (history.length > 1) return 'back';
    go(backTarget('#/tab/home'));
    return 'handled';
  };

  // 原生返回键 / 右滑手势：先按页面层级退，退到 Tab 根再交回原生
  window.__navBack = function () {
    var h = location.hash || '';
    if (!h || h === '#/' || h.indexOf('#/tab/') === 0) return 'false';
    go(backTarget('#/tab/home'));
    return 'true';
  };


  function topbar(title, back) {
    var target = (PREV_HASH && PREV_HASH !== CUR_HASH && PREV_HASH.indexOf('#/') === 0) ? PREV_HASH : back;
    return '<div class="appbar compact">' +
      (target ? '<button class="icon-btn" id="topBack" data-go="' + esc(target) + '">' + icon('back', 22) + '</button>' : '') +
      '<div class="titles"><h1>' + esc(title) + '</h1></div></div>';
  }
  // 继续卡：长按或左滑删除（与记录页同一份数据）
  function bindContDelete() {
    Array.prototype.forEach.call(document.querySelectorAll('.cont-row[data-cont]'), function (el) {
      if (el.dataset.delBound) return;
      el.dataset.delBound = '1';
      function delCont() {
        var bankKey = el.getAttribute('data-cont');
        askConfirm('删除这条继续记录？', '删除', function () {
          ST.sessions = (ST.sessions || []).filter(function (x) { return x.bank !== bankKey; });
          save(); toast('已删除'); render();
        });
      }
      el.addEventListener('click', function (e) {
        if (el.dataset.deleted === '1') { e.preventDefault(); e.stopPropagation(); el.dataset.deleted = ''; }
      }, true);
      onLongPress(el, function () { el.dataset.deleted = '1'; delCont(); });
      Array.prototype.forEach.call(el.querySelectorAll('[data-del-cont]'), function (btn) {
        btn.addEventListener('click', function (e) {
          e.preventDefault(); e.stopPropagation();
          el.dataset.deleted = '1';
          delCont();
        });
      });
      var x0 = 0, y0 = 0, done = false;
      el.addEventListener('touchstart', function (e) {
        if (!e.touches || !e.touches.length) return;
        x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; done = false;
      }, { passive: true });
      el.addEventListener('touchmove', function (e) {
        if (done || !e.touches || !e.touches.length) return;
        var dx = e.touches[0].clientX - x0;
        var dy = Math.abs(e.touches[0].clientY - y0);
        if (dx < -48 && dy < 40) { done = true; el.dataset.deleted = '1'; delCont(); }
      }, { passive: true });
    });
  }

  function bindGo() {
    var tb = document.getElementById('topBack');
    if (tb && !tb.dataset.bound2) {
      tb.dataset.bound2 = '1';
      tb.addEventListener('click', function (e) {
        e.preventDefault();
        go(tb.getAttribute('data-go') || backTarget('#/tab/home'));
      });
    }
    bindContDelete();
    Array.prototype.forEach.call(document.querySelectorAll('[data-go]'), function (el) {
      el.addEventListener('click', function () { go(el.getAttribute('data-go')); });
    });
  }

  /* ---------------- 底栏四个标签 / 题库 / 专项练习 / 模拟考试 / 练习记录 ---------------- */
  var TYPE_LABEL = { single: '单选', fill: '填空', judge: '判断', operation: '操作' };
  var TYPE_META = [
    { key: 'single', label: '单选', color: '#5B7FD0' },
    { key: 'fill', label: '填空', color: '#8A6FD1' },
    { key: 'judge', label: '判断', color: '#3E9C7A' },
    { key: 'operation', label: '操作', color: '#C7803A' }
  ];

  var CACHE = {};
  function bankCache(b) {
    if (CACHE[b.key]) return CACHE[b.key];
    var types = { single: 0, fill: 0, judge: 0, operation: 0 };
    var kp = {};
    b.questions.forEach(function (q) {
      if (types[q.type] !== undefined) types[q.type]++;
      var k = q.kp || '未分类';
      if (!kp[k]) kp[k] = { total: 0, t: { single: 0, fill: 0, judge: 0, operation: 0 } };
      kp[k].total++;
      if (kp[k].t[q.type] !== undefined) kp[k].t[q.type]++;
    });
    CACHE[b.key] = { types: types, kp: kp, ids: {}, pos: {} };
    b.questions.forEach(function (q, i) { CACHE[b.key].ids[q.id] = q; CACHE[b.key].pos[q.id] = i; });
    return CACHE[b.key];
  }
  function weakKps(key) {
    var p = (ST.progress[key] || {}).kp || {};
    var arr = Object.keys(p).map(function (k) {
      var s = p[k];
      return { k: k, n: s.n || 0, c: s.c || 0, rate: s.n ? Math.round(s.c / s.n * 100) : 100 };
    }).filter(function (x) { return x.n >= 5 && x.rate < 80; });
    arr.sort(function (a, b) { return a.rate - b.rate; });
    return arr.slice(0, 3);
  }
  /* ---------------- 四个标签页 ---------------- */
  var TYPE_LABEL = { single: '单选', fill: '填空', judge: '判断', operation: '操作' };
  var TYPE_META = [
    { key: 'single', label: '单选题', short: '单选', color: '#3B5AA8', bg: '#EAF0FD' },
    { key: 'fill', label: '填空题', short: '填空', color: '#6A43B8', bg: '#F0EAFB' },
    { key: 'judge', label: '判断题', short: '判断', color: '#2F6B47', bg: '#E6F4EC' },
    { key: 'operation', label: '操作题', short: '操作', color: '#8A4A32', bg: '#FBEAE3' }
  ];

  function typeCounts(b) {
    var c = { single: 0, fill: 0, judge: 0, operation: 0 };
    b.questions.forEach(function (q) { if (c[q.type] !== undefined) c[q.type]++; });
    return c;
  }
  function currentKey() { return ST.current || (CATALOG[0] && CATALOG[0].key); }
  function licensed(key) {
    if (typeof window === 'undefined' || !window.License) return true;   // 没加载卡密模块时不拦
    try { return window.License.isUnlocked(key); } catch (e) { return true; }
  }


  function ensure(key) {
    key = key || currentKey();
    if (BANK_MAP[key]) return BANK_MAP[key];
    skeleton(key);
    return null;
  }

  function tabBar(active) {
    var items = [
      { k: 'home', label: '首页', go: '#/tab/home', icon: 'home' },
      { k: 'practice', label: '练习', go: '#/tab/practice', icon: 'play' },
      { k: 'exam', label: '考试', go: '#/tab/exam', icon: 'timer' },
      { k: 'me', label: '我的', go: '#/tab/me', icon: 'user' }
    ];
    return '<div class="tabbar">' + items.map(function (it) {
      return '<div class="tabitem' + (it.k === active ? ' active' : '') + '" data-go="' + it.go + '">' +
        '<span class="ti">' + icon(it.icon, 20) + '</span><span>' + it.label + '</span></div>';
    }).join('') + '</div>';
  }

  function viewTab(tab, key) {
    tab = tab || 'home';
    if (tab === 'practice') return tabPractice(key);
    if (tab === 'exam') return tabExam(key);
    if (tab === 'records') return tabRecords();
    if (tab === 'me') return tabMe();
    if (tab === 'banks') return tabBanks();
    return tabHome();
  }

  /* ---------- 首页 ---------- */
  function daySeed() {
    var d = new Date();
    return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  }
  function seededShuffle(arr, seed) {
    var a = arr.slice(), s = seed;
    for (var i = a.length - 1; i > 0; i--) {
      s = (s * 9301 + 49297) % 233280;
      var j = Math.floor((s / 233280) * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  // 今日已练 = 今天做过的不同题目数（同一题做多次只算一道）
  function todayCount(bankKey) {
    var today = new Date().toDateString();
    var seen = {};
    (ST.recent || []).forEach(function (r) {
      if (bankKey && r.bank !== bankKey) return;
      if (new Date(r.ts).toDateString() !== today) return;
      seen[r.bank + ':' + r.id] = 1;
    });
    return Object.keys(seen).length;
  }
  function streakDays() {
    var days = {};
    (ST.recent || []).forEach(function (r) { days[new Date(r.ts).toDateString()] = 1; });
    var n = 0, d = new Date();
    for (;;) {
      if (!days[d.toDateString()]) break;
      n++;
      d.setDate(d.getDate() - 1);
    }
    return n;
  }
  function ring(pct, size) {
    var r = (size - 8) / 2, c = 2 * Math.PI * r;
    var off = c * (1 - Math.min(1, pct));
    return '<svg class="ring" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '">' +
      '<circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" stroke="#E7E9F3" stroke-width="6"/>' +
      '<circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" stroke="var(--primary)" stroke-width="6"' +
      ' stroke-linecap="round" stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '"' +
      ' transform="rotate(-90 ' + size / 2 + ' ' + size / 2 + ')"/></svg>';
  }


  function tabHome() {
    var key = currentKey();
    var bank = BANK_MAP[key];
    var goal = Number((ST.settings && ST.settings.goal) || 30);
    var today = todayCount(key);
    var pct = Math.min(1, today / goal);
    var p = (ST.progress[key] || { n: 0, c: 0 });
    var wrongN = Object.keys(ST.wrong[key] || {}).filter(function (id) { return !wrongRec(ST.wrong[key], id).fixed; }).length;
    var favN = Object.keys(ST.fav[key] || {}).length;
    var streak = streakDays();
    var weak = weakKps(key);
    var due = dueCount(key);

    var cont = (ST.sessions || []).filter(function (s) { return s.idx > 0 && s.idx < s.len; })
      .sort(function (x, y) { return y.ts - x.ts; })[0];
    var contHtml = cont
      ? '<div class="cont-row" data-cont="' + cont.bank + '" data-go="#/practice?key=' + cont.bank + '&mode=' + cont.mode +
        (cont.tp ? '&tp=' + encodeURIComponent(cont.tp) : '') +
        (cont.kp ? '&kp=' + encodeURIComponent(cont.kp) : '') + '">' +
        '<span class="tag-blue">继续</span><div class="grow">' +
        '<div class="cr-title">' + sessionMain(cont) + '</div>' +
        '<div class="cr-sub">' + (sessionSub(cont) ? sessionSub(cont) + ' · ' : '') + '上次练到 ' + cont.idx + ' / ' + cont.len + '</div></div>' +
        '<button class="cr-del" data-del-cont="' + cont.bank + '" aria-label="删除记录">' + icon('trash', 15) + '</button>' + '</div>'
      : '';

    app.innerHTML =
      '<div class="appbar home-head"><div class="home-date">' + fmtDate(Date.now()) + '　连续 ' + streak + ' 天</div>' +
      '<button class="icon-btn" data-go="#/search?key=' + key + '&from=home">' + icon('search', 22) + '</button></div>' +
      '<div class="content">' +
        '<div class="card today-card">' +
          '<div class="ring-wrap" id="goalBtn">' + ring(pct, 92) +
            '<div class="ring-num"><b>' + today + '</b><span>/ ' + goal + ' 题</span></div>' +
          '</div>' +
          '<div class="today-main">' +
            '<div class="tm-title">' + (today >= goal ? '今日目标已完成' : '今日还差 ' + (goal - today) + ' 题') + '</div>' +
            '<div class="tm-sub">累计 ' + p.n + ' 题　正确率 ' + (p.n ? Math.round(p.c / p.n * 100) + '%' : '—') + '</div>' +
            '<button class="btn primary tm-btn" data-go="#/practice?key=' + key + '&mode=daily">开始今日一练</button>' +
          '</div>' +
        '</div>' +
        (due > 0 ? '<div class="review-card" data-go="#/practice?key=' + key + '&mode=review">' +
          '<span class="rv-i">' + icon('check', 18) + '</span>' +
          '<span class="rv-main"><b>今日待复习 ' + due + ' 题</b><i>做错的题会在 1 / 3 / 7 / 15 天后回来</i></span>' +
          '<span class="rv-go">开始</span></div>' : '') +
        contHtml +
        '<div class="quick6">' +
          '<button data-go="#/practice?key=' + key + '&mode=seq"><span class="q4i">' + icon('book', 20) + '</span>顺序练习</button>' +
          '<button data-go="#/practice?key=' + key + '&mode=freq"><span class="q4i">' + icon('chart', 20) + '</span>高频刷题</button>' +
          '<button data-go="#/practice?key=' + key + '&mode=random"><span class="q4i">' + icon('dice', 20) + '</span>随机练习</button>' +
          '<button data-go="#/study?key=' + key + '"><span class="q4i">' + icon('brain', 20) + '</span>背题模式</button>' +
        '</div>' +
        '<div class="section-title"><span>题库</span><button class="link-chip" data-go="#/tab/banks">切换' + icon('chevron', 14) + '</button></div>' +
        '<div class="home-bank" data-go="#/tab/banks">' +
          '<div class="hb-name">' + esc((catOf(key) || {}).name || '未选择题库') + '</div>' +
          '<div class="hb-meta">' + (catOf(key) || {}).count + ' 题　' + ((catOf(key) || {}).papers || 0) + ' 套卷</div>' +
        '</div>' +
        (weak.length ? '<div class="weak-line" data-go="#/practice?key=' + key + '&mode=seq&kp=' + encodeURIComponent(weak[0].k) + '">' +
          '<span class="wl-tag">薄弱</span><span class="wl-name">' + esc(weak[0].k) + '</span>' +
          '<span class="wl-rate">' + weak[0].rate + '%</span><span class="wl-go">去练 ›</span></div>' : '') +
        '<div class="section-title"><span>我的题库数据</span></div>' +
        '<div class="statline home-stats">' +
          '<div class="stat" data-go="#/wrong?key=' + key + '"><b>' + wrongN + '</b><span>错题</span></div>' +
          '<div class="stat" data-go="#/fav?key=' + key + '"><b>' + favN + '</b><span>收藏</span></div>' +
          '<div class="stat"><b>' + (p.n ? Math.round(p.c / p.n * 100) + '%' : '—') + '</b><span>正确率</span></div>' +
          '<div class="stat" data-go="#/tab/records"><b>' + (ST.sessions || []).filter(function (s) { return s.bank === key && s.idx > 0 && s.idx < s.len; }).length + '</b><span>进行中</span></div>' +
        '</div>' +

      '</div>' + tabBar('home');
    bindGo();
    Array.prototype.forEach.call(document.querySelectorAll('[data-rec]'), function (el) {
      el.addEventListener('click', function () { go('#/examrec?i=' + el.getAttribute('data-rec')); });
    });
    setTimeout(function () { prefetchBank(key); }, 250);
  }

  /* 单条考试记录详情 */
  var REC_ONLY_WRONG = false;
  /* ---------- 我的 ---------- */
  function tabMe() {
    var key = currentKey();
    var p = (ST.progress[key] || { n: 0, c: 0 });
    var hardN = Object.keys(ST.hard[key] || {}).length;
    var noteN = Object.keys(ST.notes[key] || {}).length;
    var favN = Object.keys(ST.fav[key] || {}).length;
    var masterN = Object.keys(ST.master[key] || {}).length;
    var wrongN = Object.keys(ST.wrong[key] || {}).filter(function (id) { return !wrongRec(ST.wrong[key], id).fixed; }).length;
    var exams = (ST.exams || []).filter(function (e) { return e.bank === key; });
    var best = exams.length ? Math.max.apply(null, exams.map(function (e) { return e.score; })) : 0;
    var night = !!ST.settings.night;

    function numRow(label, value, go, iconName) {
      return '<button class="me-row" data-go="' + go + '">' +
        '<span class="me-i">' + icon(iconName, 18) + '</span>' +
        '<span class="me-label">' + label + '</span>' +
        '<span class="me-num">' + value + '</span>' + '</button>';
    }

    app.innerHTML = '<div class="appbar"><div class="titles"><h1>我的</h1></div></div>' +
      '<div class="content">' +
        '<div class="card rows me-rows">' +
          numRow('做题', p.n, '#/stats?key=' + key, 'chart') +
          numRow('正确率', (p.n ? Math.round(p.c / p.n * 100) : 0) + '%', '#/stats?key=' + key, 'chart') +
          numRow('最高分', best, '#/exams?key=' + key, 'timer') +
          numRow('错题', wrongN, '#/wrong?key=' + key, 'wrong') +
          numRow('收藏', favN, '#/fav?key=' + key, 'star') +
          numRow('标记与笔记', hardN + noteN + masterN, '#/hard?key=' + key, 'book') +
          numRow('考试', exams.length, '#/exams?key=' + key, 'timer') +
        '</div>' +
        '<div class="section-title"><span>设置</span></div>' +
        '<div class="card rows me-rows">' +
          '<div class="me-row" id="goalRow"><span class="me-i">' + icon('chart', 18) + '</span>' +
            '<span class="me-label">每日目标</span>' +
            '<span class="me-num">' + Number((ST.settings && ST.settings.goal) || 30) + ' 题</span>' + '</div>' +
          '<div class="me-row"><span class="me-i">' + icon('moon', 18) + '</span>' +
            '<span class="me-label">夜间</span>' +
            '<button class="switch' + (night ? ' on' : '') + '" id="nightBtn" aria-label="夜间模式"></button></div>' +
          '<div class="me-row danger" id="resetBankRow"><span class="me-i">' + icon('trash', 18) + '</span>' +
            '<span class="me-label">重置当前题库</span>' +
            '<span class="me-num">清零本库进度</span></div>' +
          (window.QuizNative ? '<div class="me-row" id="updateRow"><span class="me-i">' + icon('list', 18) + '</span>' +
            '<span class="me-label">检查更新</span><span class="me-num">安装包 / 题库</span></div>' : '') +
          
        '</div>' +
      '</div>' + tabBar('me');

    bindGo();
    var gr = $('#goalRow');
    if (gr) gr.addEventListener('click', function () { openGoalSheet(); });
    var rb = document.getElementById('resetBankRow');
    if (rb) rb.addEventListener('click', function () {
      var nm = (catOf(key) || {}).name || '当前题库';
      askConfirm('把「' + nm + '」的进度、错题、收藏、标记、考试记录全部清零？', '清零', function () {
        try {
          delete ST.progress[key]; delete ST.wrong[key]; delete ST.fav[key];
          delete ST.hard[key]; delete ST.notes[key]; delete ST.master[key];
          ST.sessions = (ST.sessions || []).filter(function (x) { return x.bank !== key; });
          ST.exams = (ST.exams || []).filter(function (x) { return x.bank !== key; });
          ST.recent = (ST.recent || []).filter(function (x) { return x.bank !== key; });
          save(); toast('已清零'); render();
        } catch (e) { toast('清零失败：' + e.message); }
      });
    });
    var updateRow = document.getElementById('updateRow');
    if (updateRow) updateRow.addEventListener('click', function () { go('#/update'); });
    $('#nightBtn').addEventListener('click', function () {
      ST.settings.night = !ST.settings.night; save(); applyTheme(); tabMe();
    });
  }

  function viewUpdate() {
    if (!window.QuizNative || !window.QuizNative.getVersion) { go('#/tab/me'); return; }
    var cur = { versionName: '', versionCode: 0 };
    try { cur = JSON.parse(window.QuizNative.getVersion() || '{}') || cur; } catch (e) { }
    function onPage() { return (location.hash || '').indexOf('#/update') === 0; }
    function shell(html) {
      app.innerHTML = '<div class="qhead">' +
        '<button class="back" data-go="#/tab/me">' + icon('back', 24) + '</button>' +
        '<div class="qtitle"><div class="qname">检查更新</div><div class="qmeta">刷题·校园助手 独立版</div></div>' +
        '</div><div class="content">' + html + '</div>';
      bindGo();
    }
    function info(html) {
      return '<div class="card" style="padding:22px 18px;text-align:center">' + html + '</div>';
    }
    function loading(txt) { shell(info('<div style="font-size:15px;color:var(--muted);padding:16px 0">' + txt + '</div>')); }

    window.__updateProgress = function (pct, text) {
      var bar = document.getElementById('upBar'); var t = document.getElementById('upText');
      if (bar) bar.style.width = Math.max(0, Math.min(100, Number(pct) || 0)) + '%';
      if (t && text) t.textContent = text;
    };
    window.__updateInstall = function () {
      var t = document.getElementById('upText'); var b = document.getElementById('upBar');
      if (b) b.style.width = '100%';
      if (t) t.textContent = '下载完成，正在打开系统安装界面…';
    };
    window.__updateError = function (msg) {
      if (!onPage()) return;
      shell(info('<div style="font-size:16px;font-weight:600;margin-bottom:8px">更新失败</div>' +
        '<div style="color:var(--muted);font-size:13px;line-height:1.6">' + esc(String(msg || '下载没有完成')) + '</div>') +
        '<button class="btn primary block" id="upBackMe" style="margin-top:14px">返回我的</button>');
      var b = document.getElementById('upBackMe');
      if (b) b.addEventListener('click', function () { go('#/tab/me'); });
    };

    loading('正在检查更新…');
    function fetchJson(u, timeoutMs) {
      return new Promise(function (resolve, reject) {
        var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        var done = false;
        var tid = setTimeout(function () {
          if (done) return;
          done = true;
          if (ctrl) ctrl.abort();
          reject(new Error('timeout'));
        }, timeoutMs || 7000);
        fetch(u, { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined }).then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        }).then(function (j) {
          if (done) return;
          done = true; clearTimeout(tid); resolve(j);
        }, function (e) {
          if (done) return;
          done = true; clearTimeout(tid); reject(e);
        });
      });
    }
    var urls = ['https://smart289.github.io/juwp_shuati-and-richang/apk/version.json',
      'https://cdn.jsdelivr.net/gh/smart289/juwp_shuati-and-richang@main/apk/version.json'];
    var p = fetchJson(urls[0], 7000).catch(function () { return fetchJson(urls[1], 7000); });
    p.then(function (m) {
      if (!onPage()) return;
      if (!m || !m.versionCode || !m.sources || !m.sources.length) { window.__updateError('更新清单格式不对'); return; }
      if (Number(m.versionCode) <= Number(cur.versionCode || 0)) {
        shell(info('<div style="margin:6px 0 10px;color:var(--primary)">' + icon('check', 42) + '</div>' +
          '<div style="font-size:20px;font-weight:700">已是最新版本</div>' +
          '<div style="color:var(--muted);font-size:13px;margin-top:6px">当前版本 v' + esc(cur.versionName || m.versionName) + '</div>' +
          '<div style="color:var(--muted);font-size:12px;margin-top:14px;line-height:1.7">题库和页面都会随安装包一起更新；<br>做题记录、错题、收藏都保存在本机。</div>') +
          '<button class="btn primary block" id="upBackHome" style="margin-top:14px">回到首页</button>');
        var bh = document.getElementById('upBackHome');
        if (bh) bh.addEventListener('click', function () { go('#/tab/home'); });
        return;
      }
      var mb = m.size ? (Number(m.size) / 1048576).toFixed(1) + ' MB' : '';
      var btns = (m.sources || []).map(function (s, i) {
        return '<button class="btn ' + (i === 0 ? 'primary ' : '') + 'block upSource" data-src="' + i + '" style="margin-top:10px">' +
          '从' + esc(s.name || '下载源') + '下载安装</button>';
      }).join('');
      shell('<div class="card" style="padding:20px 18px">' +
          '<div style="font-size:12px;color:var(--muted);letter-spacing:.5px">发现新版本</div>' +
          '<div style="font-size:26px;font-weight:800;margin:2px 0 4px">v' + esc(m.versionName) + '</div>' +
          '<div style="font-size:12px;color:var(--muted)">当前版本 v' + esc(cur.versionName || '') + (mb ? ' · 安装包 ' + esc(mb) : '') + '</div>' +
          '<div style="font-size:13px;line-height:1.7;margin-top:12px;white-space:pre-wrap">' + esc(m.notes || '') + '</div>' +
        '</div>' +
        '<div class="card" style="padding:18px">' + btns +
          '<div style="font-size:12px;color:var(--muted);line-height:1.7;margin-top:12px">安装记录 / 错题 / 收藏都会保留。<br>一个源慢或失败时，可以换另一个源再试。</div>' +
        '</div>');
      Array.prototype.forEach.call(document.querySelectorAll('.upSource'), function (el) {
        el.addEventListener('click', function () {
          var s = (m.sources || [])[Number(el.getAttribute('data-src'))];
          if (!s) return;
          shell('<div class="card" style="padding:24px 18px;text-align:center">' +
            '<div style="font-size:17px;font-weight:700;margin-bottom:16px">正在下载 v' + esc(m.versionName) + '</div>' +
            '<div style="height:8px;background:#E5E9F2;border-radius:5px;overflow:hidden"><i id="upBar" style="display:block;height:100%;width:0%;background:var(--primary);transition:width .2s"></i></div>' +
            '<div id="upText" style="font-size:12px;color:var(--muted);margin-top:12px;line-height:1.6">正在连接 ' + esc(s.name) + '…</div>' +
            '<div style="font-size:12px;color:var(--muted);margin-top:14px">下载完成后会自动打开系统安装界面，<br>按提示确认即可，做题记录不会丢。</div>' +
          '</div>');
          var urls = [];
          function pushSrc(src) { if (!src) return; if (src.url) urls.push(String(src.url)); (src.fallbacks || []).forEach(function (x) { if (x) urls.push(String(x)); }); }
          pushSrc(s);
          (m.sources || []).forEach(function (o) { if (o !== s) pushSrc(o); });
          urls = urls.filter(function (v, i) { return v && urls.indexOf(v) === i; });
          try {
            if (window.QuizNative.startUpdateFallback) window.QuizNative.startUpdateFallback(JSON.stringify(urls), String(m.sha256 || ''), String(m.versionName || ''));
            else window.QuizNative.startUpdate(String(s.url || ''), String(m.sha256 || ''), String(m.versionName || ''));
          }
          catch (e) { window.__updateError('无法调用系统更新：' + (e && e.message ? e.message : e)); }
        });
      });
    }).catch(function () {
      if (!onPage()) return;
      shell(info('<div style="font-size:16px;font-weight:600">检查更新失败</div>' +
        '<div style="color:var(--muted);font-size:13px;line-height:1.7;margin-top:6px">连不上更新服务器，请检查网络后重试。</div>') +
        '<button class="btn primary block" id="upRetry" style="margin-top:14px">重试</button>');
      var br = document.getElementById('upRetry');
      if (br) br.addEventListener('click', function () { viewUpdate(); });
    });
  }

  function applyTheme() {
    var el = document.documentElement;
    if (!el || !el.setAttribute) return;
    var night = !!(ST.settings && ST.settings.night);
    el.setAttribute('data-theme', night ? 'dark' : 'light');
  }

  /* ---------- 题库 ---------- */
  function tabBanks() {
    var cur = currentKey();
    var rows = CATALOG.map(function (c) {
      var p = ST.progress[c.key] || { n: 0, c: 0 };
      var rate = p.n ? Math.round(p.c / p.n * 100) : 0;
      var active = c.key === cur;
      var locked = false;   // 暂时不做题库门禁
      return '<button class="pick' + (active ? ' active' : '') + (locked ? ' locked' : '') +
        '" data-pick="' + c.key + '"' + (locked ? ' data-lock="1"' : '') + '>' +
        '<span class="pick-body">' +
          '<span class="pick-name">' + esc(c.name) + '</span>' +
          '<span class="pick-meta">' + c.count + ' 题' + (c.papers ? ' · ' + c.papers + ' 套卷' : '') +
          (p.n ? '　正确率 ' + rate + '%' : '') + '</span>' +
          (active && p.n ? '<span class="pick-bar"><i style="width:' + rate + '%"></i></span>' : '') +
        '</span>' +
        (active ? '<span class="pick-mark">' + icon('check', 18) + '</span>' : '') +
        (locked ? '<span class="pick-mark lock">' + icon('bookmark', 16) + '</span>' : '') +
        '</button>';
    }).join('');

    app.innerHTML = '<div class="appbar"><div class="titles"><h1>题库</h1>' +
      '<div class="sub">' + CATALOG.length + ' 套 · ' + DATA.total + ' 题 · 929 套试卷</div></div></div>' +
      '<div class="content">' +
        '<div class="card picker">' + rows + '</div>' +
      '</div>' + tabBar('banks');
    bindGo();
    Array.prototype.forEach.call(document.querySelectorAll('[data-pick]'), function (el) {
      el.addEventListener('click', function () {
        var kk = el.getAttribute('data-pick');
        ST.current = kk;
        save();
        go('#/tab/practice');
      });
    });
    // 题库页：后台预取所有题库（当前题库优先）
    setTimeout(prefetchAllBanks, 300);
  }

  /* ---------- 专项练习 ---------- */
  function tabPractice(key) {
    key = key || currentKey();
    var b = BANK_MAP[key];
    var cat = catOf(key);
    var hasSummary = !!(cat && cat.types && cat.kps);
    if (!b && !hasSummary) { b = ensure(key); if (!b) return; }
    var name = b ? b.name : (cat && cat.name) || '';
    var total, counts, kpMap;
    if (b) {
      total = b.questions.length;
      counts = bankCache(b).types;
      kpMap = bankCache(b).kp;
    } else {
      total = cat.count || 0;
      counts = cat.types || {};
      kpMap = cat.kps || {};
      prefetchBank(key);   // 页面先用摘要画出来，完整题库在后台加载
    }
    ST.current = key; save();

    var p = ST.progress[key] || { n: 0, c: 0, kp: {} };
    var donePct = Math.round(p.n / total * 100);
    var rate = p.n ? Math.round(p.c / p.n * 100) : 0;
    var wrongN = Object.keys(ST.wrong[key] || {}).filter(function (id) { return !wrongRec(ST.wrong[key], id).fixed; }).length;
    var favN = Object.keys(ST.fav[key] || {}).length;
    var hardN = Object.keys(ST.hard[key] || {}).length;
    var noteN = Object.keys(ST.notes[key] || {}).length;
    var masterN = Object.keys(ST.master[key] || {}).length;

    // 题型分布条
    var TYPE_COLOR = { single: '#3D5AB8', fill: '#7B8FDC', judge: '#B4C0EC', operation: '#DCE2F6' };
    var typeBar = TYPE_META.filter(function (t) { return counts[t.key] > 0; }).map(function (t) {
      return '<i style="width:' + (counts[t.key] / total * 100).toFixed(2) + '%;background:' + TYPE_COLOR[t.key] + '"></i>';
    }).join('');
    var TYPE_ICON = { single: 'tSingle', fill: 'tFill', judge: 'tJudge', operation: 'tOp' };
    var typeItems = TYPE_META.map(function (t) {
      var n = counts[t.key] || 0;
      var go = n ? ' data-go="#/practice?key=' + key + '&mode=type&tp=' + t.key + '"' : '';
      return '<button class="tp' + (n ? '' : ' off') + '"' + go + '>' +
        '<span class="tp-i">' + icon(TYPE_ICON[t.key], 18) + '</span>' +
        '<span class="tp-n">' + esc(t.short) + '</span>' +
        '<b>' + n + '</b></button>';
    }).join('');

    // 模块
    var mods = Object.keys(kpMap).sort(function (x, y) { return kpMap[y].total - kpMap[x].total; }).map(function (k) {
      var d = kpMap[k];
      return '<button class="mrow" data-mod="' + esc(k) + '">' +
        '<span class="mname">' + esc(k) + '</span>' +
        '<span class="mcount">' + d.total + '</span></button>';
    }).join('');

    var weak = weakKps(key);
    var cont = (ST.sessions || []).filter(function (s) { return s.bank === key && s.idx > 0 && s.idx < s.len; })
      .sort(function (x, y) { return y.ts - x.ts; })[0];

    app.innerHTML =
      '<div class="appbar"><div class="titles"><h1>' + esc(name) + '</h1></div>' +
      '<button class="icon-btn" data-go="#/search?key=' + key + '&from=practice">' + icon('search', 22) + '</button></div>' +
      '<div class="content">' +
        '<div class="card ov">' +
          '<div class="ov-top"><div class="ov-num"><i class="ov-cap">已练</i>' + (p.est ? '≈' : '') + p.n + '<span>/ ' + total + ' 题</span></div>' +
            '<div class="ov-rate"><b>' + (p.n ? rate + '%' : '—') + '</b><span>正确率</span></div></div>' +
          '<div class="ov-bar"><i style="width:' + Math.max(2, donePct) + '%"></i></div>' +
          '<div class="ov-types">' + typeItems + '</div>' +
        '</div>' +
        (weak.length ? '<div class="weak-line" data-go="#/practice?key=' + key + '&mode=seq&kp=' + encodeURIComponent(weak[0].k) + '">' +
          '<span class="wl-tag">薄弱</span><span class="wl-name">' + esc(weak[0].k) + '</span>' +
          '<span class="wl-rate">' + weak[0].rate + '%</span><span class="wl-go">去练 ›</span></div>' : '') +
        (cont ? '<div class="cont-row" data-cont="' + key + '" data-go="#/practice?key=' + key + '&mode=' + cont.mode +
          (cont.tp ? '&tp=' + encodeURIComponent(cont.tp) : '') +
          (cont.kp ? '&kp=' + encodeURIComponent(cont.kp) : '') + '">' +
          '<span class="tag-blue">继续</span><div class="grow">' +
          '<div class="cr-title">' + sessionMain(cont) + '</div>' +
          '<div class="cr-sub">' + (sessionSub(cont) ? sessionSub(cont) + ' · ' : '') + '上次练到 ' + cont.idx + ' / ' + cont.len + '</div></div>' +
        '<button class="cr-del" data-del-cont="' + cont.bank + '" aria-label="删除记录">' + icon('trash', 15) + '</button>' + '</div>' : '') +
        '<div class="quick4 util">' +
          '<button data-go="#/wrong?key=' + key + '"><span class="q4i">' + icon('wrong', 20) + '</span>错题' + (wrongN ? '<em>' + wrongN + '</em>' : '') + '</button>' +
          '<button data-go="#/fav?key=' + key + '"><span class="q4i">' + icon('star', 20) + '</span>收藏' + (favN ? '<em>' + favN + '</em>' : '') + '</button>' +
          '<button data-go="#/hard?key=' + key + '"><span class="q4i">' + icon('book', 20) + '</span>标记' + ((hardN + noteN + masterN) ? '<em>' + (hardN + noteN + masterN) + '</em>' : '') + '</button>' +
          '<button data-go="#/stats?key=' + key + '"><span class="q4i">' + icon('chart', 20) + '</span>统计</button>' +
          
        '</div>' +
        '<div class="section-title"><span>模块</span><span class="more">' + Object.keys(kpMap).length + '</span></div>' +
        '<div class="card rows mlist">' + mods + '</div>' +
      '</div>' + tabBar('practice');

    bindGo();
    Array.prototype.forEach.call(document.querySelectorAll('[data-mod]'), function (el) {
      el.addEventListener('click', function () { openModuleSheet(key, el.getAttribute('data-mod')); });
    });
  }

  /* 选练习方式 */
  function openModuleSheet(key, kp) {
    var b = BANK_MAP[key];
    var kpMap = b ? bankCache(b).kp : ((catOf(key) || {}).kps || {});
    var d = kpMap[kp] || { total: 0, t: {} };
    var parts = [];
    ['single', 'fill', 'judge', 'operation'].forEach(function (t) {
      if (d.t[t]) parts.push(TYPE_LABEL[t] + ' ' + d.t[t]);
    });
    var ov = document.createElement('div');
    ov.className = 'sheet-mask';
    ov.innerHTML = '<div class="sheet">' +
      '<div class="sheet-head"><b>' + esc(kp) + '</b><span class="muted">' + d.total + ' 题</span></div>' +
      '<div class="muted" style="margin-top:-4px">' + parts.join(' · ') + '</div>' +
      '<div class="mod-acts">' +
        '<button class="mod-act" data-mode="seq">' + icon('book', 20) + '<b>顺序</b><i>从头过一遍</i></button>' +
        '<button class="mod-act" data-mode="random">' + icon('dice', 20) + '<b>随机</b><i>打乱抽题</i></button>' +
        '<button class="mod-act" data-mode="study">' + icon('brain', 20) + '<b>背题</b><i>答案同屏</i></button>' +
      '</div>' +
      '<div class="sheet-foot"><button class="btn" id="modClose">取消</button></div>' +
      '</div>';
    document.body.appendChild(ov);
    function close() { if (ov.parentNode) ov.parentNode.removeChild(ov); }
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    ov.querySelector('#modClose').addEventListener('click', close);
    Array.prototype.forEach.call(ov.querySelectorAll('[data-mode]'), function (el) {
      el.addEventListener('click', function () {
        var mode = el.getAttribute('data-mode');
        close();
        if (mode === 'study') go('#/study?key=' + key + '&kp=' + encodeURIComponent(kp));
        else go('#/practice?key=' + key + '&mode=' + mode + '&kp=' + encodeURIComponent(kp));
      });
    });
  }

  /* ---------- 模拟考试 ---------- */
  function tabExam(key) {
    var b = ensure(key);
    if (!b) return;
    if (!b.papers) {
      app.innerHTML = '<div class="appbar"><div class="titles"><h1>模拟考试</h1></div></div>' +
        '<div class="content"><div class="empty">这套题库暂无模拟试卷</div></div>' + tabBar('exam');
      bindGo(); return;
    }
    var pj = b.papers;
    var total = pj.list.length;
    var mine = (ST.exams || []).filter(function (e) { return e.bank === b.key; });
    var best = {};
    mine.forEach(function (e) {
      var p = e.paper || 1;
      var v = e.max ? Math.round(e.score / e.max * 100) : 0;
      if (!(p in best) || v > best[p]) best[p] = v;
    });
    var doneN = Object.keys(best).length;
    var donePct = total ? Math.round(doneN / total * 100) : 0;
    var last = mine.slice(-1)[0];
    var bestScore = mine.length ? Math.max.apply(null, mine.map(function (e) { return e.max ? Math.round(e.score / e.max * 100) : 0; })) : 0;

    // 地图预览：最近 24 套
    var cells = '';
    for (var i = 1; i <= Math.min(24, total); i++) {
      var sc = best[i];
      var cls = sc == null ? '' : (sc >= 80 ? ' hi' : sc >= 60 ? ' mid' : ' low');
      cells += '<button class="pm-cell' + cls + '" data-paper="' + (i - 1) + '">' + i + '</button>';
    }

    var recent = mine.slice(-3).reverse().map(function (e) {
      var pctv = e.max ? Math.round(e.score / e.max * 100) : 0;
      var idx = ST.exams.indexOf(e);
      return '<button class="er-row" data-rec="' + idx + '">' +
        '<span class="er-score">' + e.score + '<i>/' + e.max + '</i></span>' +
        '<span class="er-mid"><b>第 ' + (e.paper || 1) + ' 套</b><em>' + fmtDate(e.at) + '</em></span>' +
        '<span class="er-pct' + (pctv >= 80 ? ' hi' : pctv >= 60 ? ' mid' : ' low') + '">' + pctv + '%</span>' +
        '</button>';
    }).join('');

    app.innerHTML = '<div class="appbar"><div class="titles"><h1>模拟考试</h1>' +
      '<div class="sub">' + esc(b.name) + '</div></div></div>' +
      '<div class="content">' +
        '<div class="exam-hero">' +
          '<div class="eh-kicker">仿真计时 · ' + Math.round(pj.durationSeconds / 60) + ' 分钟 · 满分 ' + pj.totalScore + '</div>' +
          '<div class="eh-title">' + pj.list[0].length + ' 题一套，共 ' + total + ' 套</div>' +
          '<div class="eh-pills">' +
            '<span>已考 ' + mine.length + ' 次</span>' +
            '<span>最高 ' + bestScore + '%</span>' +
            '<span>完成 ' + donePct + '%</span>' +
          '</div>' +
          '<div class="eh-bar"><i style="width:' + Math.max(2, donePct) + '%"></i></div>' +
          '<div class="eh-acts">' +
            '<button class="btn eh-primary" id="autoExam">随机抽卷</button>' +
            '<button class="btn eh-ghost" id="pickExam">指定套卷</button>' +
            '<button class="btn eh-ghost" id="openIntro">须知</button>' +
          '</div>' +
        '</div>' +

        '<div class="section-title"><span>套卷地图</span>' +
          '<button class="link-chip" id="morePapers">全部 ' + total + ' 套' + icon('chevron', 14) + '</button></div>' +
        '<div class="card ex-map">' +
          '<div class="pm-legend"><span><i class="dot"></i>未做</span>' +
            '<span><i class="dot low"></i>0-60</span><span><i class="dot mid"></i>60-79</span>' +
            '<span><i class="dot hi"></i>80+</span></div>' +
          '<div class="pm-grid compact">' + cells + '</div>' +
        '</div>' +

        (recent
          ? '<div class="card er-card"><div class="card-title">最近成绩</div>' + recent + '</div>'
          : '') +
      '</div>' + tabBar('exam');

    bindGo();
    $('#autoExam').addEventListener('click', function () {
      startExam(b.key, Math.floor(Math.random() * total));
    });
    $('#openIntro').addEventListener('click', function () { go('#/exam/' + b.key); });
    $('#pickExam').addEventListener('click', function () { openPaperPicker(b.key, false); });
    $('#morePapers').addEventListener('click', function () { go('#/exam/' + b.key); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-paper]'), function (el) {
      el.addEventListener('click', function () { startExam(b.key, Number(el.getAttribute('data-paper'))); });
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-rec]'), function (el) {
      el.addEventListener('click', function () { go('#/examrec?i=' + el.getAttribute('data-rec')); });
    });
  }

  /* 选卷：auto=true 时只在弹层里确认，否则直接点号开始 */
  function openPaperPicker(key, auto) {
    var b = BANK_MAP[key];
    if (!b || !b.papers) return;
    var pj = b.papers;
    var total = pj.list.length;
    var cells = [];
    for (var i = 0; i < total; i++) {
      cells.push('<button class="paper-cell" data-paper="' + i + '">' + (i + 1) + '</button>');
    }
    var ov = document.createElement('div');
    ov.className = 'sheet-mask';
    ov.innerHTML = '<div class="sheet">' +
      '<div class="sheet-head"><b>选择试卷</b><span class="muted">共 ' + total + ' 套 · 每套 ' + pj.list[0].length + ' 题</span></div>' +
      (auto ? '<button class="btn primary block" id="randGo">随机抽一套</button>' : '') +
      '<div class="paper-grid">' + cells.join('') + '</div>' +
      '<div class="sheet-foot"><button class="btn" id="sheetClose">取消</button></div>' +
      '</div>';
    document.body.appendChild(ov);
    function close() { if (ov.parentNode) ov.parentNode.removeChild(ov); }
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    ov.querySelector('#sheetClose').addEventListener('click', close);
    var rnd = ov.querySelector('#randGo');
    if (rnd) rnd.addEventListener('click', function () { close(); startExam(key, Math.floor(Math.random() * total)); });
    Array.prototype.forEach.call(ov.querySelectorAll('[data-paper]'), function (el) {
      el.addEventListener('click', function () {
        close();
        startExam(key, Number(el.getAttribute('data-paper')));
      });
    });
  }

  /* ---------- 练习记录（只保留未完成） ---------- */
  function tabRecords() {
    var sess = (ST.sessions || []).slice().sort(function (x, y) { return y.ts - x.ts; });
    var rows = sess.length ? sess.map(function (s, i) {
      var bk = catOf(s.bank);
      if (!bk) return '';
      var title = sessionMain(s);
      return '<div class="rec-row">' +
        '<div class="grow"><div class="rec-title">' + title + '</div>' +
        '<div class="muted">' + (sessionSub(s) ? sessionSub(s) + ' · ' : '') + s.idx + '/' + s.len + ' · ' + fmtDate(s.ts) + '</div></div>' +
        '<div class="rec-go" data-go="#/practice?key=' + s.bank + '&mode=' + s.mode +
        (s.tp ? '&tp=' + encodeURIComponent(s.tp) : '') +
        (s.kp ? '&kp=' + encodeURIComponent(s.kp) : '') + '">继续</div>' +
        '<button class="rec-del" data-del="' + i + '">' + icon('trash', 18) + '</button>' +
        '</div>';
    }).join('') : '<div class="empty">暂无练习记录</div>';

    app.innerHTML = '<div class="appbar compact"><button class="icon-btn" data-go="' + backTarget('#/tab/home') + '">' + icon('back', 22) + '</button>' +
      '<div class="titles"><h1>练习记录</h1>' +
      '<div class="sub">仅保存在本机 · ' + sess.length + ' 条</div></div>' +
      (sess.length ? '<button class="text-btn" id="clearAll">清空</button>' : '') + '</div>' +
      '<div class="content">' +
        '<div class="card" style="padding:0">' + rows + '</div>' +
        (sess.length ? '<div class="lp-hint">长按一条记录可删除</div>' : '') +
      '</div>' + tabBar('records');
    bindGo();

    Array.prototype.forEach.call(document.querySelectorAll('[data-del]'), function (el) {
      el.addEventListener('click', function (e) {
        e.stopPropagation();
        var i = Number(el.getAttribute('data-del'));
        var sorted = ST.sessions.slice().sort(function (x, y) { return y.ts - x.ts; });
        var target = sorted[i];
        ST.sessions = ST.sessions.filter(function (s) { return s !== target; });
        save(); tabRecords();
      });
    });
    Array.prototype.forEach.call(document.querySelectorAll('.rec-row'), function (row) {
      onLongPress(row, function () {
        var del = row.querySelector('[data-del]');
        if (!del) return;
        askConfirm('删除这条练习记录？', '删除', function () { del.click(); });
      });
    });
    var clear = $('#clearAll');
    if (clear) clear.addEventListener('click', function () {
      askConfirm('清空全部练习记录？不影响做题统计。', '清空', function () {
        ST.sessions = []; save(); tabRecords();
      });
    });
  }

  /* ---------------- 练习 ---------------- */
  var SESSION = null;
  var GROUP = 100;

  function byId(b, id) {
    var q = bankCache(b).ids[id];
    return q || null;
  }
  function posOf(b, id) {
    var p = bankCache(b).pos[id];
    return typeof p === 'number' ? p : -1;
  }
  function allIds(key) { return BANK_MAP[key].questions.map(function (q) { return q.id; }); }

  // 会话的“主标题”：有模块就以模块为主，否则用模式
  function sessionMain(s) { return s.kp ? esc(s.kp) : modeTitle(s.mode, s.tp); }
  function sessionSub(s) { return s.kp ? modeTitle(s.mode, s.tp) : ''; }

  function modeTitle(mode, tp) {
    if (mode === 'type') {
      for (var i = 0; i < TYPE_META.length; i++) if (TYPE_META[i].key === tp) return TYPE_META[i].label + '练习';
      return '题型练习';
    }
    return mode === 'freq' ? '高频刷题' : mode === 'random' ? '随机练习'
      : mode === 'wrong' ? '错题练习' : mode === 'review' ? '今日复习'
      : mode === 'fav' ? '收藏练习' : '顺序练习';
  }

  function touchSession(s) {
    if (!ST.sessions) ST.sessions = [];
    var rec = null;
    for (var i = 0; i < ST.sessions.length; i++) {
      var x = ST.sessions[i];
      if (x.bank === s.key && x.mode === s.mode && (x.kp || '') === (s.kp || '') && (x.tp || '') === (s.tp || '')) { rec = x; break; }
    }
    if (!rec) { rec = { bank: s.key, mode: s.mode, kp: s.kp || '', tp: s.tp || '', idx: 0, len: s.list.length, ts: Date.now() }; ST.sessions.push(rec); }
    rec.idx = s.idx + 1; rec.len = s.list.length; rec.ts = Date.now();
    if (ST.sessions.length > 20) ST.sessions = ST.sessions.slice(-20);
    save();
  }

  function buildList(key, mode, kp, tp, wf) {
    var b = BANK_MAP[key];
    var all = b.questions;
    var pick = function (arr) { return arr.map(function (q) { return q.id; }); };
    if (mode === 'random') return shuffle(pick(all));
    if (mode === 'daily') return seededShuffle(pick(all), daySeed()).slice(0, 10);
    if (mode === 'type') return pick(all.filter(function (q) { return q.type === tp; }));
    if (mode === 'freq') {
      var list = all.filter(function (q) { return !kp || (q.kp || '未分类') === kp; });
      list.sort(function (x, y) { return (y.freq || 0) - (x.freq || 0); });
      return pick(list);
    }
    if (kp) return pick(all.filter(function (q) { return (q.kp || '未分类') === kp; }));
    if (mode === 'wrong') {
      wf = wf || 'open';
      return Object.keys(ST.wrong[key] || {}).filter(function (id) {
        var r = wrongRec(ST.wrong[key], id);
        if (wf === 'all') return true;
        if (wf === 'done') return !!r.fixed;
        return !r.fixed;
      }).map(Number).filter(function (id) { return byId(b, id); });
    }
    if (mode === 'review') {
      var now = Date.now();
      return Object.keys(ST.wrong[key] || {}).filter(function (id) {
        var r = wrongRec(ST.wrong[key], id);
        return !r.fixed && reviewDue(r) <= now;
      }).map(Number).filter(function (id) { return byId(b, id); });
    }
    if (mode === 'fav') return Object.keys(ST.fav[key] || {}).map(Number).filter(function (id) { return byId(b, id); });
    return pick(all);
  }

  function emptyView(msg, back, picksHtml) {
    var picks = picksHtml ? '<div class="empty-picks">' + picksHtml + '</div>' : '';
    app.innerHTML = topbar('提示', back) + '<div class="empty">' + esc(msg) + picks + '</div>';
    bindGo();
    Array.prototype.forEach.call(document.querySelectorAll('[data-rec]'), function (el) {
      el.addEventListener('click', function () { go('#/examrec?i=' + el.getAttribute('data-rec')); });
    });
  }

  /* 单条考试记录详情 */
  function viewPractice(params) {
    var key = params.key;
    var mode = params.mode || 'seq';
    var kp = params.kp || '';
    var tp = params.tp || (params.mode === 'type' ? 'single' : '');
    var wf = params.wf || 'open';
    if (!ensure(key)) return;
    if (!SESSION || SESSION.key !== key || SESSION.mode !== mode || SESSION.kp !== kp || SESSION.tp !== tp || SESSION.wf !== wf || SESSION.finished) {
      var list = buildList(key, mode, kp, tp, wf);
      if (!list.length) {
        var emptyMsg = mode === 'wrong' ? '还没有错题，去练几轮吧'
          : mode === 'review' ? '今天没有要复习的题，明天再来'
          : mode === 'fav' ? '还没有收藏的题'
          : mode === 'type' ? ((BANK_MAP[key] || {}).name || '当前题库') + ' 还没有' +
              (TYPE_LABEL[tp] || '该题型') + '题'
          : kp ? '这个模块暂时没有题'
          : '这里暂时没有题';
        var altPicks = '';
        if (mode === 'type' && BANK_MAP[key]) {
          var counts = {};
          BANK_MAP[key].questions.forEach(function (q) { counts[q.type] = (counts[q.type] || 0) + 1; });
          altPicks = TYPE_META.filter(function (x) {
            return x.key !== tp && (counts[x.key] || 0) > 0;
          }).map(function (x) {
            return '<button data-go="#/practice?key=' + key + '&mode=type&tp=' + x.key + '">' +
              x.label + ' ' + counts[x.key] + '</button>';
          }).join('');
        }
        return emptyView(emptyMsg, '#/tab/practice', altPicks);
      }
      var idx = 0;
      if (mode === 'seq' && !kp && ST.last && typeof ST.last[key] === 'number') idx = Math.min(ST.last[key], list.length - 1);
      if (params.at) idx = Math.max(0, Math.min(Number(params.at) - 1, list.length - 1));
      SESSION = {
        key: key, mode: mode, kp: kp, tp: tp, wf: wf, list: list, idx: idx,
        picked: {}, judged: {}, showExp: {}, correct: 0, answered: 0,
        startedAt: Date.now(), finished: false, listOpen: false
      };
    }
    drawQuestion();
  }

  function persistPos(s) {
    if (s.mode !== 'seq' || s.kp) return;
    if (!ST.last) ST.last = {};
    ST.last[s.key] = s.idx;
    save();
  }

  function goNext() {
    var s = SESSION;
    if (s.idx + 1 >= s.list.length) {
      if (s.mode !== 'random') return drawSummary();
      s.list = s.list.concat(shuffle(allIds(s.key)));
    }
    s.idx++;
    persistPos(s);
    drawQuestion();
  }
  function goPrev() {
    var s = SESSION;
    if (s.idx <= 0) return;
    s.idx--;
    persistPos(s);
    drawQuestion();
  }

  /* 重开：同一个地址改 hash 不会触发 hashchange，这里手动重绘 */
  function reopenPractice(s) {
    var target = '#/practice?key=' + s.key + '&mode=' + s.mode +
      (s.kp ? '&kp=' + encodeURIComponent(s.kp) : '') + (s.tp ? '&tp=' + s.tp : '');
    // 顺序练习的「上次位置」也要清掉，否则重开会跳回原处
    if (s.mode === 'seq' && !s.kp && ST.last) { ST.last[s.key] = 0; save(); }
    SESSION = null;
    if (location.hash === target) render();
    else go(target);
  }

  function toggleMaster(key, q, cb) {
    if (!ST.master[key]) ST.master[key] = {};
    if (ST.master[key][q.id]) delete ST.master[key][q.id];
    else ST.master[key][q.id] = Date.now();
    save();
    if (cb) cb();
  }

  function openNoteSheet(key, q, onDone) {
    var cur = (ST.notes[key] || {})[q.id] || '';
    var ov = document.createElement('div');
    ov.className = 'sheet-mask';
    ov.innerHTML = '<div class="sheet note-sheet">' +
      '<div class="sheet-head"><b>记笔记</b></div>' +
      '<textarea id="noteText" placeholder="写点提示，留空保存即删除">' + esc(cur) + '</textarea>' +
      '<div class="sheet-foot"><button class="btn" id="noteCancel">取消</button>' +
      '<button class="btn primary" id="noteSave">保存</button></div></div>';
    document.body.appendChild(ov);
    var ta = ov.querySelector('#noteText');
    setTimeout(function () { ta.focus(); }, 50);
    function close() { if (ov.parentNode) ov.parentNode.removeChild(ov); }
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    ov.querySelector('#noteCancel').addEventListener('click', close);
    ov.querySelector('#noteSave').addEventListener('click', function () {
      if (!ST.notes[key]) ST.notes[key] = {};
      var txt = String(ta.value || '').trim();
      if (txt) ST.notes[key][q.id] = txt; else delete ST.notes[key][q.id];
      save();
      close();
      if (onDone) onDone();
    });
  }

  function openQList(s) {
    var total = s.list.length;
    var start = Math.floor(s.idx / GROUP) * GROUP;
    var end = Math.min(start + GROUP, total);
    var cells = '';
    for (var i = start; i < end; i++) {
      var qid = s.list[i];
      var cls = 'qcell' + (i === s.idx ? ' cur' : '') + (s.judged[qid] ? ' done' : '');
      cells += '<div class="' + cls + '" data-jump="' + i + '">' + (i + 1) + '</div>';
    }
    var ov = document.createElement('div');
    ov.className = 'qlist-overlay';
    ov.innerHTML = '<div class="qlist-sheet">' +
      '<div class="qlist-head"><b>题目列表</b><span class="muted">共 ' + total + ' 题</span>' +
      '<span class="qlist-close" id="qlClose">关闭</span></div>' +
      '<div class="qlist-grid">' + cells + '</div>' +
      '<div class="qlist-foot"><button class="mini" id="qlPrev"' + (start === 0 ? ' disabled' : '') + '>上一组</button>' +
      '<span class="muted">' + (start + 1) + '–' + end + '</span>' +
      '<button class="mini" id="qlNext"' + (end >= total ? ' disabled' : '') + '>下一组</button></div>' +
      '</div>';
    document.body.appendChild(ov);
    function close() { if (ov.parentNode) ov.parentNode.removeChild(ov); }
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    ov.querySelector('#qlClose').addEventListener('click', close);
    var pg = ov.querySelector('#qlPrev');
    var ng = ov.querySelector('#qlNext');
    if (start === 0) pg.disabled = true;
    if (end >= total) ng.disabled = true;
    pg.addEventListener('click', function () { close(); s.idx = Math.max(0, s.idx - GROUP); drawQuestion(); });
    ng.addEventListener('click', function () { close(); s.idx = Math.min(total - 1, s.idx + GROUP); drawQuestion(); });
    Array.prototype.forEach.call(ov.querySelectorAll('[data-jump]'), function (el) {
      el.addEventListener('click', function () {
        close();
        s.idx = Number(el.getAttribute('data-jump'));
        persistPos(s);
        drawQuestion();
      });
    });
  }

  function listPanel(s) {
    var total = s.list.length;
    var start = Math.floor(s.idx / GROUP) * GROUP;
    var end = Math.min(start + GROUP, total);
    var cells = '';
    for (var i = start; i < end; i++) {
      var qid = s.list[i];
      var cls = 'qcell' + (i === s.idx ? ' cur' : '') + (s.judged[qid] ? ' done' : '');
      cells += '<div class="' + cls + '" data-jump="' + i + '">' + (i + 1) + '</div>';
    }
    return '<div class="card" style="padding:12px">' +
      '<div class="row between" style="margin-bottom:8px"><span class="muted">' + (start + 1) + '–' + end + ' / 共 ' + total + '</span>' +
      '<span class="muted"><button class="mini" id="prevGroup"' + (start === 0 ? ' disabled' : '') + '>上一组</button> ' +
      '<button class="mini" id="nextGroup"' + (end >= total ? ' disabled' : '') + '>下一组</button></span></div>' +
      '<div class="qlist-grid">' + cells + '</div></div>';
  }

  // 键盘弹出：补底部空间 + 把输入框顶上来 + 悬浮题干收顶部
  function keepInputVisible(el) {
    if (!el) return;
    setTimeout(function () {
      var vv = window.visualViewport;
      var kb = vv ? Math.max(0, Math.round(window.innerHeight - vv.height)) : 0;
      if (kb > 60) {
        document.documentElement.style.paddingBottom = (kb + 28) + 'px';
        if (typeof STEM_EL !== 'undefined' && STEM_EL) {
          STEM_EL.style.top = '8px';
          STEM_EL.style.maxHeight = '30vh';
          STEM_EL.style.width = Math.min(STEM_EL.offsetWidth, 300) + 'px';
        }
      }
      // 先按 visualViewport 算；若拿不到（App 内常见），按键盘占 42% 屏高估算
      try {
        var vv2 = window.visualViewport;
        var kb2 = vv2 ? Math.max(0, window.innerHeight - vv2.height) : 0;
        if (kb2 < 80) kb2 = Math.round(window.innerHeight * 0.42);
        var visibleBottom = window.innerHeight - kb2;
        var r = el.getBoundingClientRect();
        var delta = Math.round(r.bottom - (visibleBottom - 90));
        if (delta > 0) window.scrollBy(0, delta);
      } catch (e) { }
    }, 320);
  }
  function dropKbPadding() { document.documentElement.style.paddingBottom = ''; }
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', function () {
      var a = document.activeElement;
      var vvx = window.visualViewport;
      var kb3 = vvx ? Math.max(0, Math.round(window.innerHeight - vvx.height)) : 0;
      document.documentElement.style.setProperty('--kb', kb3 + 'px');
      if (a && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT')) keepInputVisible(a);
      else if (kb3 < 80) dropKbPadding();
    });
  }
  document.addEventListener('blur', function (e) {
    var t = e.target;
    if (t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT')) setTimeout(dropKbPadding, 80);
  }, true);

  function drawQuestion() {
    var s = SESSION;
    if (!s) return go('#/');
    touchSession(s);
    var b = BANK_MAP[s.key];
    var q = byId(b, s.list[s.idx]);
    if (!q) return goNext();

    var judged = !!s.judged[q.id];
    var selfOk = s.selfGrade ? s.selfGrade[q.id] : undefined;
    var picked = s.picked[q.id] || '';
    var opts = Object.keys(q.options || {}).sort();
    var optsHtml = '';
    if (q.type === 'single' || q.type === 'judge') {
      optsHtml = opts.map(function (k) {
        var cls = 'opt';
        if (judged) {
          if (k === q.answer) cls += ' right';
          else if (k === picked) cls += ' wrong';
        } else if (k === picked) cls += ' sel';
        return '<div class="' + cls + '" data-pick="' + k + '"><div class="k">' + k + '</div><div class="t">' + esc(q.options[k]) + '</div></div>';
      }).join('');
    } else {
      if (q.type === 'fill') {
        var blanksN = fillBlankCount(q);
        blanksN = Math.max(1, Math.min(6, blanksN));
        var vals = String(picked || '').split(/[;；]/);
        var one = '';
        for (var bi = 0; bi < blanksN; bi++) {
          one += '<div class="blank-row"><div class="blank-label">第 ' + (bi + 1) + ' 空</div>' +
            '<textarea class="blank-input" data-blank="' + bi + '" rows="2" autocomplete="off" ' +
            'placeholder="请输入第 ' + (bi + 1) + ' 空答案">' + esc(vals[bi] || '') + '</textarea></div>';
        }
        optsHtml = '<div class="blank-list" data-blank-count="' + blanksN + '">' + one + '</div>';
      } else {
        var pyFile = (String(q.stem || '').match(/PY\d+\.py/i) || [])[0] || '';
        var opSrc = ensureOpSrc(s.key, function () { drawQuestion(); });
        var meta = opSrc && opSrc[q.id] ? opSrc[q.id] : null;
        var tpl = meta && meta.tpl ? meta.tpl : '';
        var refCode = (meta && meta.ref) || q.answer || '';
        var tests = (meta && meta.tests) || [];
        optsHtml =
          '<div class="card op-card">' +
            '<div class="op-h"><b>原题源码</b>' + (pyFile ? '<code>' + esc(pyFile) + '</code>' : '') +
              '<button class="src-act" id="copySrc">复制</button>' +
              '<button class="src-act" id="stemFloatBtn">悬浮题干</button>' +
              '</div>' +
            (tpl
              ? '<div class="code-edit" id="codeEdit">' + opEditLines(tpl, s.code && s.code[q.id]) + '</div>' +
                '<div class="code-tip">' + (s.key === 'computer'
                  ? 'C 语言操作题：在代码框里直接修改/填写；写完点底部「提交答案」对照参考答案自评'
                  : '点横线处直接写代码，可多行；写完点「运行」') + '</div>'
              : '<div class="src-empty">正在载入原题源码…</div>') +
            '<div class="op-h2"><b>作答</b><span class="op-acts">' +
              (s.key === 'computer' ? '' :
                '<button class="src-act run" id="runSrc">运行</button>' +
                '<button class="src-act" id="judgeSrc">判分</button>') +
              '<button class="src-act" id="resetSrc">重置</button></span></div>' +
            '<pre class="run-out hide" id="runOut"></pre>' +
          '</div>' +
          (meta
            ? '<div class="card op-answer">' +
                '<details class="op-fold"><summary>参考代码</summary>' + codeLines(refCode) + '</details>' +
                (tests.length
                  ? '<details class="op-fold" open><summary>代码采分点（' + tests.length + '）</summary>' +
                    tests.map(function (t) {
                      return '<div class="tc"><span class="tc-i">' +
                        (t.input ? '输入 ' + esc(t.input) : '运行结果') + '</span>' +
                        '<span class="tc-e">' + esc(t.expected) + '</span></div>';
                    }).join('') + '</details>'
                  : '') +
              '</div>'
            : '');
      }
    }

    var feedback = '';
    if (judged) {
      var right = judge(q, picked);
      var ansText = (q.type === 'single' || q.type === 'judge')
        ? (q.answer + (q.options[q.answer] ? '. ' + q.options[q.answer] : ''))
        : q.answer;
      var showExp = (s.showExp[q.id] === undefined) ? (judged && !right) : !!s.showExp[q.id];
      var isOp = q.type === 'operation';
      var fbCls = isOp ? (selfOk === true ? 'ok' : selfOk === false ? 'bad' : '') : (right ? 'ok' : 'bad');
      var fbTitle = isOp ? (selfOk === true ? '自评：做对了' : selfOk === false ? '自评：做错了' : '对照参考代码自评') : (right ? '回答正确' : '回答错误');
      feedback = '<div class="feedback ' + fbCls + '">' +
        '<div class="fb-head"><span class="fb-title">' + fbTitle + '</span>' +
        (q.explanation ? '<button class="link-btn" id="expBtn">' + (showExp ? '收起解析' : '查看解析') + '</button>' : '') + '</div>' +
        (isOp
          ? '<div class="fb-row"><span>你的作答：</span>' + (String(picked).trim() ? codeLines(picked) : '（还没写代码）') + '</div>'
          : '<div class="fb-row"><span>你的答案：</span>' + esc(String(picked) || '（空）') + '</div>') +
        (q.type === 'operation'
          ? '<div class="fb-row"><span>参考答案</span>' + codeLines(ansText) + '</div>' +
            '<div class="self-grade"><span>自评：</span>' +
            '<button class="btn small' + (selfOk === true ? ' primary' : '') + '" data-self="1">做对了</button>' +
            '<button class="btn small' + (selfOk === false ? ' primary' : '') + '" data-self="0">做错了</button>' +
            '<button class="btn small" id="redoOp">重新作答</button></div>'
          : '<div class="fb-row"><span>正确答案：</span><b>' + esc(ansText) + '</b></div>') +
        '</div>' +
        (showExp && q.explanation ? '<div class="card exp-card"><div class="card-title">题目解析</div><div class="rexp">' + esc(q.explanation) + '</div></div>' : '');
    }

    var harded = ST.hard[s.key] && ST.hard[s.key][q.id];
    var noted = ST.notes[s.key] && ST.notes[s.key][q.id];
    var mastered = ST.master[s.key] && ST.master[s.key][q.id];
    var counter = s.mode === 'random' ? ('第 ' + (s.idx + 1) + ' 题') : ('第 ' + (s.idx + 1) + ' / ' + s.list.length + ' 题');

    app.innerHTML =
      '<div class="qhead">' +
        '<button class="back" data-go="' + backTarget('#/tab/practice') + '">' + icon('back', 24) + '</button>' +
        '<div class="qtitle"><div class="qname">' + sessionMain(s) + '</div>' +
        '<div class="qmeta">' + esc(b.name) + (sessionSub(s) ? ' · ' + sessionSub(s) : '') + '</div></div>' +
        '<button class="pstar' + (ST.fav[s.key] && ST.fav[s.key][q.id] ? ' on' : '') + '" id="favBtn">' + icon('star', 22) + '</button>' +
      '</div>' +
      '<div class="content">' +
        '<div class="infobar"><span>' + counter + '</span><span class="muted">已答 ' + s.answered + ' 题</span></div>' +
        '<div class="qtags">' +
          '<span class="pill">' + esc(q.label) + '</span>' +
          (q.kp ? '<span class="pill soft">' + esc(q.kp) + '</span>' : '') +
          (q.freq ? '<span class="pill amber">出现 ' + q.freq + ' 套卷</span>' : '') +
        '</div>' +
        '<div class="card qcard"><div class="stem' + (q.type === 'operation' ? ' clamp' : '') + '">' + esc(q.stem) +
          (q.image ? '<img src="' + esc(q.image) + '" alt="题图" loading="lazy">' : '') + '</div>' +
          (q.type === 'operation' ? '<button class="stem-more" id="stemMore">展开题干</button>' : '') + '</div>' +
        optsHtml + feedback +
        '<div class="act-row">' +
          '<button class="act' + (harded ? ' on' : '') + '" id="hardBtn">' + (harded ? '已标难题' : '标为难题') + '</button>' +
          '<button class="act' + (mastered ? ' on' : '') + '" id="masterBtn">' + (mastered ? '已会' : '标已会') + '</button>' +
          '<button class="act' + (noted ? ' on' : '') + '" id="noteBtn">' + (noted ? '有笔记' : '记笔记') + '</button>' +
          '<button class="act" id="listBtn">题目列表</button>' +
        '</div>' +
        '<div class="row-actions"><button class="btn-line" id="restartBtn">重开本轮（清进度）</button></div>' +
      '</div>' +
      '<div class="footer-bar"><div class="nav-row">' +
        '<button class="btn" id="prevBtn"' + (s.idx === 0 ? ' disabled' : '') + '>上一题</button>' +
        (judged ? '' : '<button class="btn primary" id="submitBtn">提交答案</button>') +
        '<button class="btn' + (judged ? ' primary' : '') + '" id="nextBtn">下一题</button>' +
      '</div></div>';

    Array.prototype.forEach.call(document.querySelectorAll('[data-pick]'), function (el) {
      el.addEventListener('click', function () {
        if (s.judged[q.id]) return;
        s.picked[q.id] = el.getAttribute('data-pick');
        submitCurrent();
      });
    });

    // 填空：把每个空拼起来存回 s.picked，提交答案时才拿得到
    Array.prototype.forEach.call(document.querySelectorAll('.blank-input'), function (elB) {
      elB.addEventListener('input', function () {
        var arr = [];
        Array.prototype.forEach.call(document.querySelectorAll('.blank-input'), function (x) {
          arr.push(String(x.value || '').trim());
        });
        s.picked[q.id] = arr.some(function (x) { return x; }) ? arr.join('；') : '';
      });
    });
    if (meta && meta.tpl) window.__OP_TPL = meta.tpl;
    if (q.type === 'operation' && s.key !== 'computer') {
      // 页面一打开就在后台预热 Python；用户读题/写代码的时间和加载时间重叠
      setTimeout(warmPython, 500);
    }
    Array.prototype.forEach.call(document.querySelectorAll('.code-blank'), function (el3) {
      el3.addEventListener('input', function () {
        if (!s.code) s.code = {};
        if (!s.code[q.id]) s.code[q.id] = {};
        s.code[q.id][el3.getAttribute('data-key')] = el3.value;
        save();
      });
      el3.addEventListener('focus', function () { keepInputVisible(el3); if (q.type === 'operation' && s.key !== 'computer') warmPython(); });
    });
    var runBtn = $('#runSrc');
    if (runBtn) runBtn.addEventListener('click', function () {
      var missRun = opMissingBlanks();
      if (missRun.length) {
        toast('还有 ' + missRun.length + ' 个空没填，请填完再运行');
        missRun[0].focus();
        return;
      }
      runPythonCode(opBuildCode(), $('#runOut'), runBtn);
    });
    var judgeBtn = $('#judgeSrc');
    if (judgeBtn) judgeBtn.addEventListener('click', function () {
      var missJudge = opMissingBlanks();
      if (missJudge.length) {
        toast('还有 ' + missJudge.length + ' 个空没填，请填完再判分');
        missJudge[0].focus();
        return;
      }
      var meta0 = (function () { var m0 = ensureOpSrc(s.key, null); return m0 ? m0[q.id] : null; })();
      judgeOpCode(opBuildCode(), meta0, $('#runOut'), judgeBtn);
    });
    var resetBtn = $('#resetSrc');
    if (resetBtn) resetBtn.addEventListener('click', function () {
      if (s.code) delete s.code[q.id];
      save();
      if (s.key === 'computer' && q.type === 'operation') {
        drawQuestion();
        toast('已重置');
        return;
      }
      Array.prototype.forEach.call(document.querySelectorAll('.code-blank'), function (el) { el.value = ''; });
      var out0 = $('#runOut');
      if (out0) { out0.classList.add('hide'); out0.textContent = ''; }
      toast('已重置');
    });
    var copyBtn = $('#copySrc');
    if (copyBtn) copyBtn.addEventListener('click', function () {
      copyText(tpl || (meta && meta.ref) || '', function (ok) {
        copyBtn.textContent = ok ? '已复制' : '手动复制';
        setTimeout(function () { copyBtn.textContent = '复制'; }, 1400);
      });
    });
    var sfBtn = $('#stemFloatBtn');
    if (sfBtn) sfBtn.addEventListener('click', function () { toggleStemFloat(q); });
    var clearBtn = $('#clearSrc');
    if (clearBtn) clearBtn.addEventListener('click', function () {
      var ta = $('#fillInput');
      if (ta) { ta.value = ''; s.picked[q.id] = ''; }
    });
    $('#prevBtn').addEventListener('click', goPrev);
    $('#nextBtn').addEventListener('click', function () { goNext(); });
    var subBtn = $('#submitBtn');
    if (subBtn) subBtn.addEventListener('click', function () { submitCurrent(); });
    $('#favBtn').addEventListener('click', function () {
      if (!ST.fav[s.key]) ST.fav[s.key] = {};
      if (ST.fav[s.key][q.id]) delete ST.fav[s.key][q.id]; else ST.fav[s.key][q.id] = Date.now();
      save(); drawQuestion();
    });
    var expBtn = $('#expBtn');
    if (expBtn) expBtn.addEventListener('click', function () {
      s.showExp[q.id] = !showExp;
      drawQuestion();
      if (!showExp) {
        // 解析在参考答案下面，展开后自动滚过去，不然屏幕上看不到变化
        var exCard = document.querySelector('.exp-card');
        if (exCard) exCard.scrollIntoView({ block: 'start' });
      }
    });

    $('#hardBtn').addEventListener('click', function () {
      if (!ST.hard[s.key]) ST.hard[s.key] = {};
      if (ST.hard[s.key][q.id]) delete ST.hard[s.key][q.id]; else ST.hard[s.key][q.id] = Date.now();
      save(); drawQuestion();
    });
    $('#masterBtn').addEventListener('click', function () { toggleMaster(s.key, q); drawQuestion(); });
    $('#noteBtn').addEventListener('click', function () { openNoteSheet(s.key, q, drawQuestion); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-self]'), function (el) {
      el.addEventListener('click', function () {
        var ok = el.getAttribute('data-self') === '1';
        s.selfGrade = s.selfGrade || {};
        var prev = s.selfGrade[q.id];
        if (prev === ok) return;
        s.selfGrade[q.id] = ok;
        if (prev === true) s.correct--;
        if (ok) s.correct++;
        if (prev === undefined) recordAnswer(s.key, q, ok);
        drawQuestion();
      });
    });
    var redoOpBtn = document.getElementById('redoOp');
    if (redoOpBtn) redoOpBtn.addEventListener('click', function () {
      // 取消本次提交：清掉判定和自评，回到可修改、可重新提交答案的状态
      if (s.selfGrade) delete s.selfGrade[q.id];
      if (s.judged) delete s.judged[q.id];
      s.answered = Math.max(0, (s.answered || 0) - 1);
      s.correct = Math.max(0, (s.correct || 0) - (selfOk === true ? 1 : 0));
      drawQuestion();
    });
    $('#listBtn').addEventListener('click', function () { openQList(s); });
    $('#restartBtn').addEventListener('click', function () { reopenPractice(s); });
    var pg = $('#prevGroup'); if (pg) pg.addEventListener('click', function () { s.idx = Math.max(0, s.idx - GROUP); drawQuestion(); });
    var ng = $('#nextGroup'); if (ng) ng.addEventListener('click', function () { s.idx = Math.min(s.list.length - 1, s.idx + GROUP); drawQuestion(); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-jump]'), function (el) {
      el.addEventListener('click', function () { s.idx = Number(el.getAttribute('data-jump')); persistPos(s); drawQuestion(); });
    });
    bindGo();
    // 所有输入框获得焦点都滚动到键盘上方
    Array.prototype.forEach.call(document.querySelectorAll('.blank-input, textarea, input[type="text"], input[type="number"]'), function (elK) {
      if (elK.dataset.kb2) return;
      elK.dataset.kb2 = '1';
      elK.addEventListener('focus', function () { keepInputVisible(elK); });
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-rec]'), function (el) {
      el.addEventListener('click', function () { go('#/examrec?i=' + el.getAttribute('data-rec')); });
    });
  }

  /* 单条考试记录详情 */
  function submitCurrent() {
    var s = SESSION;
    var q = byId(BANK_MAP[s.key], s.list[s.idx]);
    if (s.judged[q.id]) return;
    var blanks = document.querySelectorAll('.blank-input');
    var input = document.getElementById('fillInput');
    if (blanks.length) {
      var arr = [];
      Array.prototype.forEach.call(blanks, function (x) { arr.push(String(x.value || '').trim()); });
      s.picked[q.id] = arr.some(function (x) { return x; }) ? arr.join('；') : '';
      Array.prototype.forEach.call(blanks, function (x) { if (x.blur) x.blur(); });
    } else if (input) {
      s.picked[q.id] = input.value;
      if (input.blur) input.blur();
    }
    // 操作题没有自动判分：点「提交答案」直接进入参考答案 + 自评
    if (q.type === 'operation') {
      s.picked[q.id] = opBuildCode();
      s.judged[q.id] = true;
      s.answered++;
      s.selfGrade = s.selfGrade || {};
      drawQuestion();
      return;
    }
    var picked = s.picked[q.id] || '';
    if (!String(picked).trim()) { toast('请先填写答案'); return; }
    var ok = judge(q, picked);
    s.judged[q.id] = true;
    s.answered++;
    if (q.type === 'operation') {
      // 操作题不给自动判定，等用户对照参考代码自评
      s.selfGrade = s.selfGrade || {};
      drawQuestion();
      return;
    }
    if (ok) s.correct++;
    recordAnswer(s.key, q, ok);
    drawQuestion();
  }

  function drawSummary() {
    var s = SESSION;
    var rate = pct(s.correct, s.answered);
    s.finished = true;
    if (s.mode === 'seq' && !s.kp && ST.last) { ST.last[s.key] = 0; save(); }
    app.innerHTML = '<div class="qhead"><button class="back" data-go="' + backTarget('#/tab/practice') + '">' + icon('back', 24) + '</button>' +
      '<div class="qtitle"><div class="qname">本轮完成</div></div></div>' +
      '<div class="content"><div class="card" style="text-align:center;padding:28px">' +
      '<div style="font-size:40px;font-weight:600;color:var(--primary)">' + rate + '%</div>' +
      '<div class="muted" style="margin-top:4px">答对 ' + s.correct + ' / ' + s.answered + ' 题（共 ' + s.list.length + ' 题）</div>' +
      '</div><div class="actions"><button class="btn block" data-go="#/wrong?key=' + s.key + '">查看错题</button>' +
      '<button class="btn primary" id="againBtn">再练一轮</button>' +
      '<button class="btn" data-go="' + backTarget('#/tab/practice') + '">返回题库</button></div></div>';
    bindGo();
    $('#againBtn').addEventListener('click', function () { reopenPractice(s); });
  }

  /* ---------------- 背题 ---------------- */
  var STUDY = null;
  var EXAM = null;
  function viewStudy(params) {
    var key = params.key;
    var kp = params.kp || '';
    if (!ensure(key)) return;
    var b = BANK_MAP[key];
    if (!STUDY || STUDY.key !== key || STUDY.kp !== kp) STUDY = { key: key, kp: kp, idx: 0 };
    var list = kp ? b.questions.filter(function (q) { return (q.kp || '未分类') === kp; }) : b.questions;
    if (!list.length) return emptyView('这里暂时没有题', '#/tab/practice');
    if (STUDY.idx >= list.length) STUDY.idx = 0;
    var q = list[STUDY.idx];
    var opts = Object.keys(q.options || {}).sort().map(function (k) {
      var cls = 'opt' + (k === q.answer ? ' right' : '');
      return '<div class="' + cls + '"><div class="k">' + k + '</div><div class="t">' + esc(q.options[k]) + '</div></div>';
    }).join('');

    app.innerHTML = '<div class="qhead"><button class="back" data-go="' + backTarget('#/tab/practice') + '">' + icon('back', 24) + '</button>' +
      '<div class="qtitle"><div class="qname">背题 · ' + esc(kp || b.name) + '</div>' +
      '<div class="qmeta">' + (STUDY.idx + 1) + ' / ' + list.length + '</div></div></div>' +
      '<div class="content"><div class="card"><div class="stem">' + esc(q.stem) +
      (q.image ? '<img src="' + esc(q.image) + '" alt="题图">' : '') + '</div></div>' +
      opts +
      '<div class="card"><div class="r-sub">答案</div>' +
      '<div class="answer-line">' + esc(q.answer) + '</div>' +
      (q.explanation ? '<div class="rexp">' + esc(q.explanation) + '</div>' : '') + '</div></div>' +
      '<div class="footer-bar"><div class="nav-row">' +
      '<button class="btn" id="prevBtn"' + (STUDY.idx === 0 ? ' disabled' : '') + '>上一题</button>' +
      '<button class="btn primary" id="nextBtn">下一题</button></div></div>';

    $('#prevBtn').addEventListener('click', function () { STUDY.idx = Math.max(0, STUDY.idx - 1); render(); });
    $('#nextBtn').addEventListener('click', function () { STUDY.idx = Math.min(list.length - 1, STUDY.idx + 1); render(); });
    bindGo();
    Array.prototype.forEach.call(document.querySelectorAll('[data-rec]'), function (el) {
      el.addEventListener('click', function () { go('#/examrec?i=' + el.getAttribute('data-rec')); });
    });
  }

  /* 单条考试记录详情 */
  var EXAM_PAGE = 0;
  function viewExamIntro(key, params) {
    var b = ensure(key);
    if (!b) return;
    if (!b.papers) return go('#/tab/exam');
    var pj = b.papers;
    var total = pj.list.length;
    var perPage = 50;
    var pages = Math.ceil(total / perPage);

    // 每套的最好成绩
    var best = {};
    (ST.exams || []).forEach(function (e) {
      if (e.bank !== key) return;
      var p = e.paper || 1;
      var pctv = e.max ? Math.round(e.score / e.max * 100) : 0;
      if (!(p in best) || pctv > best[p]) best[p] = pctv;
    });
    var done = Object.keys(best).length;

    var secs = (pj.sections || []).map(function (s) {
      var sub = s.count * (s.score || 0);
      return '<div class="st-row"><span>' + esc(s.label) + '</span><span>' + s.count + ' 道</span>' +
        '<span>' + (s.score || 0) + ' 分/题</span><span>' + (sub || '自评') + '</span></div>';
    }).join('');
    var sumCount = (pj.sections || []).reduce(function (a, s) { return a + s.count; }, 0);

    var startNo = EXAM_PAGE * perPage + 1;
    var endNo = Math.min(startNo + perPage - 1, total);
    var cells = '';
    for (var i = startNo; i <= endNo; i++) {
      var sc = best[i];
      var cls = sc == null ? '' : (sc >= 80 ? ' hi' : sc >= 60 ? ' mid' : ' low');
      cells += '<button class="pm-cell' + cls + '" data-paper="' + (i - 1) + '">' + i + '</button>';
    }
    var pager = '';
    for (var p = 0; p < pages; p++) {
      pager += '<button class="pm-page' + (p === EXAM_PAGE ? ' on' : '') + '" data-page="' + p + '">' +
        (p * perPage + 1) + '-' + Math.min((p + 1) * perPage, total) + '</button>';
    }

    var pickMode = !!(params && params.pick);
    app.innerHTML =
      '<div class="appbar compact"><button class="link-chip" data-go="' + backTarget('#/tab/exam') + '">' +
        icon('back', 16) + '返回</button><div class="titles"><h1>模拟考试</h1>' +
        '<div class="sub">' + esc(b.name) + '</div></div></div>' +
      '<div class="content">' +
        '<div class="ex-hero">' +
          '<div class="ex-kicker">' + total + ' 套固定卷 · 随机抽 1 套</div>' +
          '<div class="ex-title">' + sumCount + ' 题 · ' + Math.round(pj.durationSeconds / 60) + ' 分钟 · ' + pj.totalScore + ' 分</div>' +
          '<div class="ex-actions">' +
            '<button class="btn primary" id="randPaper">开始随机抽卷</button>' +
            '<button class="btn" id="pickPaper">指定套卷</button>' +
          '</div>' +
        '</div>' +
        '<div class="ex-stats">' +
          '<div><b>' + (ST.exams || []).filter(function (e) { return e.bank === key; }).length + '</b><span>考试次数</span></div>' +
          '<div><b>' + done + '</b><span>已做套卷</span></div>' +
          '<div><b>' + (total ? Math.round(done / total * 100) : 0) + '%</b><span>完成率</span></div>' +
        '</div>' +
        '<div class="card ex-card">' +
          '<div class="card-title">试卷结构</div>' +
          '<div class="st-head"><span>题型</span><span>每套卷子</span><span>分值</span><span>小计</span></div>' +
          secs +
          '<div class="st-row st-sum"><span>合计</span><span>' + sumCount + ' 道</span><span></span>' +
            '<span>' + pj.totalScore + ' 分</span></div>' +
        '</div>' +
        '<div class="section-title"><span>套卷地图</span>' +
          '<span class="more">' + total + ' 套</span></div>' +
        '<div class="card ex-map">' +
          '<div class="pm-legend"><span><i class="dot"></i>未做</span><span><i class="dot low"></i>0-60</span>' +
            '<span><i class="dot mid"></i>60-79</span><span><i class="dot hi"></i>80+</span></div>' +
          '<div class="pm-grid">' + cells + '</div>' +
          '<div class="pm-pager">' + pager + '</div>' +
          (pickMode ? '<div class="pm-open"><input type="number" id="paperNo" min="1" max="' + total + '" placeholder="输入 1-' + total + '">' +
            '<button class="btn primary small" id="openPaper">打开套卷</button></div>' : '') +
        '</div>' +
      '</div>' +
      '<div class="footer-bar"><div class="nav-row">' +
        '<button class="btn" data-go="' + backTarget('#/tab/exam') + '">返回</button>' +
        '<button class="btn primary" id="randPaperB">随机抽卷</button></div></div>';

    bindGo();
    bindGo();
    var rp = $('#randPaper'); if (rp) rp.addEventListener('click', function () {
      startExam(key, Math.floor(Math.random() * total));
    });
    var rpb = $('#randPaperB'); if (rpb) rpb.addEventListener('click', function () {
      startExam(key, Math.floor(Math.random() * total));
    });
    var pp = $('#pickPaper'); if (pp) pp.addEventListener('click', function () { viewExamIntro(key, { pick: 1 }); });
    var op = $('#openPaper'); if (op) op.addEventListener('click', function () {
      var n = parseInt($('#paperNo').value, 10);
      if (n >= 1 && n <= total) startExam(key, n - 1);
      else toast('请输入 1–' + total);
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-paper]'), function (el) {
      el.addEventListener('click', function () { startExam(key, Number(el.getAttribute('data-paper'))); });
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-page]'), function (el) {
      el.addEventListener('click', function () { EXAM_PAGE = Number(el.getAttribute('data-page')); viewExamIntro(key, {}); });
    });
  }


  function startExam(key, index) {
    var b = BANK_MAP[key];
    var pj = b.papers;
    var slots = pj.list[index].map(function (slot) {
      if (byId(b, slot[0])) return slot;
      // 题库里没有这道题：用同分值的单选题补位，保证题量与分值不变
      var pool = b.questions.filter(function (q) { return q.type === 'single'; });
      var pick = pool[Math.floor(Math.random() * pool.length)] || b.questions[0];
      return [pick.id, slot[1], slot[2], slot[3]];
    });
    EXAM = {
      key: key, index: index, slots: slots, answers: {},
      startedAt: Date.now(), duration: pj.durationSeconds, submitted: false, idx: 0,
    };
    go('#/examrun');
  }

  function viewExamRun(params) {
    if ((!EXAM || EXAM.submitted) && params && params.key && !BANK_MAP[params.key]) return skeleton(params.key);
    if ((!EXAM || EXAM.submitted) && params && params.key && BANK_MAP[params.key] && BANK_MAP[params.key].papers) {
      startExam(params.key, Math.max(0, Math.min(Number(params.paper || 1) - 1, BANK_MAP[params.key].papers.list.length - 1)));
    }
    if (!EXAM || EXAM.submitted) return go('#/');
    var b = BANK_MAP[EXAM.key];
    var slot = EXAM.slots[EXAM.idx];
    var q = byId(b, slot[0]);
    if (!q) { EXAM.idx = Math.min(EXAM.idx + 1, EXAM.slots.length - 1); return render(); }
    var picked = EXAM.answers[EXAM.idx] || '';
    var objective = q.type === 'single' || q.type === 'judge';
    var opts = Object.keys(q.options || {}).sort().map(function (k) {
      var cls = 'opt';
      if (EXAM.showAnswer) { if (k === q.answer) cls += ' right'; }
      else if (k === picked) cls += ' sel';
      return '<div class="' + cls + '" data-pick="' + k + '"><div class="k">' + k + '</div><div class="t">' +
        esc(q.options[k]) + '</div></div>';
    }).join('');
    if (q.type === 'fill') {
      var kn = fillBlankCount(q);
      var kvals = String(picked || '').split(/[;；]/);
      var kone = '';
      for (var ki = 0; ki < kn; ki++) {
        kone += '<div class="blank-row"><div class="blank-label">第 ' + (ki + 1) + ' 空</div>' +
          '<textarea class="blank-input" data-exam-blank="' + ki + '" rows="2" autocomplete="off" ' +
          'placeholder="请输入第 ' + (ki + 1) + ' 空答案">' + esc(kvals[ki] || '') + '</textarea></div>';
      }
      opts = '<div class="op-h2"><b>你的作答</b></div>' +
        '<div class="blank-list" data-blank-count="' + kn + '">' + kone + '</div>';
    } else if (!objective) {
      var opMeta = null;
      if (q.type === 'operation') {
        var opAll = ensureOpSrc(EXAM.key, function () { render(); });
        opMeta = opAll && opAll[q.id] ? opAll[q.id] : null;
      }
      var tplHtml = (opMeta && opMeta.tpl)
        ? '<div class="op-card" style="margin-bottom:10px">' +
            '<div class="op-h"><b>原题源码</b>' +
            (opMeta.file ? '<code>' + esc(opMeta.file) + '</code>' : '') +
            '<button class="src-act" id="examCopySrc">复制</button>' +
            '<button class="src-act" id="examStemFloat">悬浮题干</button>' +
            '</div>' +
            codeLines(opMeta.tpl).replace(/_{3,}/g, function (m) { return '<span class="blank">' + m + '</span>'; }) +
          '</div>'
        : '';
      opts = tplHtml + '<div class="op-h2"><b>你的作答</b>' + (EXAM.key === 'computer' ? '' : '<button class="src-act run" id="examRunSrc">运行</button>') + '</div>' +
        '<textarea rows="4" id="fillInput" placeholder="填写答案" autocomplete="off">' + esc(picked) + '</textarea>' +
        '<pre class="run-out hide" id="runOut"></pre>';
    }

    var answered = Object.keys(EXAM.answers).filter(function (k) {
      return String(EXAM.answers[k] || '').trim();
    }).length;
    var harded = ST.hard[EXAM.key] && ST.hard[EXAM.key][q.id];
    var noted = ST.notes[EXAM.key] && ST.notes[EXAM.key][q.id];
    var mastered = ST.master[EXAM.key] && ST.master[EXAM.key][q.id];

    app.innerHTML =
      '<div class="qhead">' +
        '<button class="back" data-go="' + backTarget('#/tab/exam') + '">' + icon('back', 24) + '</button>' +
        '<div class="qtitle"><div class="qname">模拟考试</div><div class="qmeta">第 ' + (EXAM.index + 1) + ' 套</div></div>' +
        '<span class="timer" id="clock">--:--</span>' +
      '</div>' +
      '<div class="content">' +
        '<div class="infobar"><span>第 ' + (EXAM.idx + 1) + ' / ' + EXAM.slots.length + ' 题</span>' +
          '<span class="muted">已答 ' + answered + ' 题</span></div>' +
        '<div class="qtags">' +
          '<span class="pill">' + esc(q.label) + '</span>' +
          '<span class="pill amber">' + (slot[1] || 0) + ' 分</span>' +
            '</div>' +
        '<div class="card qcard"><div class="stem' + (q.type === 'operation' ? ' clamp' : '') + '">' + esc(q.stem) +
          (q.image ? '<img src="' + esc(q.image) + '" alt="题图" loading="lazy">' : '') + '</div>' +
          (q.type === 'operation' ? '<button class="stem-more" id="stemMore">展开题干</button>' : '') + '</div>' +
        opts +
        '<div class="act-row">' +
          '<button class="act' + (harded ? ' on' : '') + '" id="hardBtn">' + (harded ? '已标难题' : '标为难题') + '</button>' +
          '<button class="act' + (mastered ? ' on' : '') + '" id="masterBtn">' + (mastered ? '已会' : '标已会') + '</button>' +
          '<button class="act' + (noted ? ' on' : '') + '" id="noteBtn">' + (noted ? '有笔记' : '记笔记') + '</button>' +
          '<button class="act" id="cardBtn">题卡 ' + (EXAM.idx + 1) + '/' + EXAM.slots.length + '</button>' +
        '</div>' +
        '<button class="btn-warn block" id="showAnsBtn" style="margin:10px 0 4px">' +
          (EXAM.showAnswer ? '收起答案' : '查看答案') + '</button>' +
        (EXAM.showAnswer
          ? '<div class="card"><div class="card-head"><span class="card-title">' +
            (q.type === 'operation' ? '参考代码' : '正确答案') + '</span>' +
            '<button class="src-act" id="copyAns">复制答案</button></div><div class="rexp">' +
            (q.type === 'operation'
              ? codeLines(q.answer || '')
              : esc(String(q.answer)) + (q.explanation ? '\n\n' + esc(q.explanation) : '')) + '</div>' +
            (q.type === 'operation'
              ? '<div class="self-score">自评分 <input type="number" id="selfScore" min="0" max="' +
                (EXAM.slots[EXAM.idx][1] || 0) + '" value="' + (EXAM.selfScores && EXAM.selfScores[EXAM.idx] != null ? EXAM.selfScores[EXAM.idx] : '') +
                '"> / ' + (EXAM.slots[EXAM.idx][1] || 0) + ' 分</div>'
              : '') + '</div>'
          : '') +
      '</div>' +
      '<div class="footer-bar">' +
        '<div class="nav-row" style="margin-bottom:8px">' +
          '<button class="btn" id="prevBtn"' + (EXAM.idx === 0 ? ' disabled' : '') + '>上一题</button>' +
          '<button class="btn" id="nextBtn">下一题</button>' +
        '</div>' +
        '<div class="nav-row">' +
          '<button class="btn small" id="resampleBtn">重抽试卷</button>' +
          '<button class="btn small" id="pickPaperBtn">指定套卷</button>' +
          '<button class="btn primary small" id="submitBtn">交卷</button>' +
        '</div>' +
      '</div>';

    function openExamCard() {
      var cells = EXAM.slots.map(function (slot, i) {
        var answered = String(EXAM.answers[i] || '').trim();
        var cls = 'qcell' + (answered ? ' done' : '') + (i === EXAM.idx ? ' cur' : '');
        return '<button class="' + cls + '" data-jump2="' + i + '">' + (i + 1) + '</button>';
      }).join('');
      var ov = document.createElement('div');
      ov.className = 'qlist-overlay';
      ov.innerHTML = '<div class="qlist-sheet">' +
        '<div class="qlist-head"><b>答题卡</b><span class="muted">已答 ' +
          Object.keys(EXAM.answers).filter(function (k) { return String(EXAM.answers[k] || '').trim(); }).length +
          ' / ' + EXAM.slots.length + '</span><span class="qlist-close" id="qcClose">关闭</span></div>' +
        '<div class="qlist-grid">' + cells + '</div>' +
        '<div class="qlist-foot">' +
        '<button class="btn primary small" id="qcSubmit">交卷</button></div>' +
        '</div>';
      document.body.appendChild(ov);
      function close() { if (ov.parentNode) ov.parentNode.removeChild(ov); }
      ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
      ov.querySelector('#qcClose').addEventListener('click', close);
      ov.querySelector('#qcSubmit').addEventListener('click', function () { close(); confirmSubmit(); });
      Array.prototype.forEach.call(ov.querySelectorAll('[data-jump2]'), function (el) {
        el.addEventListener('click', function () {
          saveInput();
          EXAM.idx = Number(el.getAttribute('data-jump2'));
          close();
          render();
        });
      });
    }

    function examCard() {
      var cells = EXAM.slots.map(function (s, i) {
        var cls = 'qcell' + (String(EXAM.answers[i] || '').trim() ? ' done' : '') + (i === EXAM.idx ? ' cur' : '');
        return '<div class="' + cls + '" data-jump="' + i + '">' + (i + 1) + '</div>';
      }).join('');
      return '<div class="card" style="padding:12px"><div class="qlist-grid">' + cells + '</div></div>';
    }

    Array.prototype.forEach.call(document.querySelectorAll('[data-pick]'), function (el) {
      el.addEventListener('click', function () {
        if (EXAM.showAnswer) return;
        EXAM.answers[EXAM.idx] = el.getAttribute('data-pick');
        render();
      });
    });
    var input = document.getElementById('fillInput');
    var eblanks = document.querySelectorAll('.blank-input');
    Array.prototype.forEach.call(eblanks, function (eb) {
      eb.addEventListener('input', function () {
        var arr = [];
        Array.prototype.forEach.call(eblanks, function (x) { arr.push(String(x.value || '').trim()); });
        EXAM.answers[EXAM.idx] = arr.some(function (x) { return x; }) ? arr.join('；') : '';
      });
      eb.addEventListener('focus', function () { keepInputVisible(eb); });
    });
    function saveInput() {
      if (eblanks.length) {
        var arr = [];
        Array.prototype.forEach.call(eblanks, function (x) { arr.push(String(x.value || '').trim()); });
        EXAM.answers[EXAM.idx] = arr.some(function (x) { return x; }) ? arr.join('；') : '';
      } else if (input) EXAM.answers[EXAM.idx] = input.value;
    }
    if (input) input.addEventListener('input', function () { EXAM.answers[EXAM.idx] = input.value; });

    $('#prevBtn').addEventListener('click', function () { saveInput(); EXAM.idx = Math.max(0, EXAM.idx - 1); EXAM.showAnswer = false; render(); });
    $('#nextBtn').addEventListener('click', function () { saveInput(); if (EXAM.idx + 1 >= EXAM.slots.length) return; EXAM.idx++; EXAM.showAnswer = false; render(); });
    $('#cardBtn').addEventListener('click', function () { saveInput(); openExamCard(); });
    $('#showAnsBtn').addEventListener('click', function () { saveInput(); EXAM.showAnswer = !EXAM.showAnswer; render(); });
    $('#hardBtn').addEventListener('click', function () {
      if (!ST.hard[EXAM.key]) ST.hard[EXAM.key] = {};
      if (ST.hard[EXAM.key][q.id]) delete ST.hard[EXAM.key][q.id]; else ST.hard[EXAM.key][q.id] = Date.now();
      save(); render();
    });
    $('#masterBtn').addEventListener('click', function () { toggleMaster(EXAM.key, q, render); });
    $('#noteBtn').addEventListener('click', function () { openNoteSheet(EXAM.key, q, render); });
    $('#resampleBtn').addEventListener('click', function () {
      askConfirm('重抽一套新试卷？当前作答会丢弃。', '重抽', function () {
        startExam(EXAM.key, Math.floor(Math.random() * b.papers.list.length));
      });
    });
    $('#pickPaperBtn').addEventListener('click', function () {
      var n = parseInt(prompt('输入套卷号 1–' + b.papers.list.length, String(EXAM.index + 1)) || '', 10);
      if (n >= 1 && n <= b.papers.list.length) startExam(EXAM.key, n - 1);
    });
    var copyAns = $('#copyAns');
    if (copyAns) copyAns.addEventListener('click', function () {
      copyText(String(q.answer || ''), function (ok) {
        copyAns.textContent = ok ? '已复制' : '手动复制';
        setTimeout(function () { copyAns.textContent = '复制答案'; }, 1400);
      });
    });
    // 考试操作题也预热 Python 环境
    if (q.type === 'operation' && EXAM.key !== 'computer') setTimeout(warmPython, 500);
    var examRun = $('#examRunSrc');
    if (examRun) examRun.addEventListener('click', function () {
      var ta = $('#fillInput');
      runPythonCode(ta ? ta.value : '', $('#runOut'), examRun);
    });
    var exCopy = $('#examCopySrc');
    if (exCopy) exCopy.addEventListener('click', function () {
      copyText((opMeta && opMeta.tpl) || '', function (ok) {
        exCopy.textContent = ok ? '已复制' : '手动复制';
        setTimeout(function () { exCopy.textContent = '复制'; }, 1400);
      });
    });
    var exSf = $('#examStemFloat');
    if (exSf) exSf.addEventListener('click', function () { toggleStemFloat(q); });
    var ss = $('#selfScore');
    if (ss) ss.addEventListener('input', function () {
      EXAM.selfScores = EXAM.selfScores || {};
      var v = Number(ss.value);
      var max = EXAM.slots[EXAM.idx][1] || 0;
      EXAM.selfScores[EXAM.idx] = (isNaN(v) ? 0 : Math.max(0, Math.min(max, v)));
    });
    $('#submitBtn').addEventListener('click', confirmSubmit);
    Array.prototype.forEach.call(document.querySelectorAll('[data-jump]'), function (el) {
      el.addEventListener('click', function () { saveInput(); EXAM.idx = Number(el.getAttribute('data-jump')); EXAM.cardOpen = false; render(); });
    });

    bindGo();
    updateClock();
    timerId = setInterval(function () {
      updateClock();
      if (remain() <= 0) { clearInterval(timerId); timerId = null; submitExam(true); }
    }, 1000);
  }

  function remain() { return EXAM ? EXAM.duration - Math.floor((Date.now() - EXAM.startedAt) / 1000) : 0; }
  function updateClock() { var el = document.getElementById('clock'); if (el) el.textContent = fmtClock(remain()); }

  function confirmSubmit() {
    var unanswered = EXAM.slots.length - Object.keys(EXAM.answers).filter(function (k) {
      return String(EXAM.answers[k] || '').trim();
    }).length;
    if (!unanswered) { submitExam(false); return; }
    askConfirm('还有 ' + unanswered + ' 题未作答，确定交卷？', '交卷', function () { submitExam(false); });
  }

  /* 自带确认弹层（WebView 里 window.confirm 常被禁用） */
  function askConfirm(message, okText, onOk) {
    var ov = document.createElement('div');
    ov.className = 'sheet-mask';
    ov.innerHTML = '<div class="sheet confirm-sheet">' +
      '<div class="confirm-msg">' + esc(message) + '</div>' +
      '<div class="sheet-foot"><button class="btn" id="cfNo">继续作答</button>' +
      '<button class="btn primary" id="cfYes">' + esc(okText || '确定') + '</button></div></div>';
    document.body.appendChild(ov);
    function close() { if (ov.parentNode) ov.parentNode.removeChild(ov); }
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    ov.querySelector('#cfNo').addEventListener('click', close);
    ov.querySelector('#cfYes').addEventListener('click', function () { close(); if (onOk) onOk(); });
  }

  function submitExam(auto) {
    if (!EXAM || EXAM.submitted) return;
    EXAM.submitted = true;
    EXAM.submitAt = Date.now();
    EXAM.auto = !!auto;
    go('#/examresult');
  }

  function buildExamRecord() {
    var b = BANK_MAP[EXAM.key];
    var score = 0, maxScore = 0, rightN = 0, autoN = 0, items = [];
    EXAM.slots.forEach(function (slot, i) {
      var q = byId(b, slot[0]);
      if (!q) return;
      var point = slot[1] || 0;
      var picked = EXAM.answers[i] || '';
      var objective = q.type === 'single' || q.type === 'judge' || q.type === 'fill';
      if (!objective) {
        var selfP = (EXAM.selfScores && EXAM.selfScores[i]) || 0;
        score += selfP; maxScore += point;
        items.push({ id: q.id, point: point, picked: String(picked), ok: null, self: selfP, type: q.type });
        return;
      }
      autoN++;
      maxScore += point;
      var ok = judge(q, picked);
      if (ok) { score += point; rightN++; }
      items.push({ id: q.id, point: point, picked: String(picked), ok: ok, self: 0, type: q.type });
    });
    var used = Math.round((EXAM.submitAt - EXAM.startedAt) / 1000);
    var rec = {
      bank: EXAM.key, score: score, max: maxScore, at: EXAM.submitAt, used: used,
      right: rightN, autoN: autoN, paper: (EXAM.index || 0) + 1, items: items,
    };
    if (!EXAM.recorded) {
      ST.exams.push(rec);
      if (ST.exams.length > 50) ST.exams = ST.exams.slice(-50);
      if (!ST.wrong[EXAM.key]) ST.wrong[EXAM.key] = {};
      items.forEach(function (it) {
        if (it.ok !== false || !String(it.picked).trim()) return;
        var w = ST.wrong[EXAM.key][it.id] || { n: 0, ts: 0, fixed: false };
        w.n++; w.ts = Date.now(); w.fixed = false;
        ST.wrong[EXAM.key][it.id] = w;
      });
      EXAM.recorded = true;
      save();
    }
    EXAM.record = rec;
    return rec;
  }

  function viewExamResult() {
    if (!EXAM || !EXAM.submitted) return go('#/');
    var rec = EXAM.record || buildExamRecord();
    var b = BANK_MAP[rec.bank];
    var pct = rec.max ? Math.round(rec.score / rec.max * 100) : 0;
    var wrongN = (rec.items || []).filter(function (it) { return it.ok === false; }).length;
    var selfN = (rec.items || []).filter(function (it) { return it.ok === null; }).length;

    app.innerHTML = topbar('交卷结果', '#/tab/exam') +
      '<div class="content">' +
        '<div class="card result-card">' +
          '<div class="result-score">' + rec.score + ' <span>/ ' + rec.max + '</span></div>' +
          '<div class="result-sub">' + esc(b ? b.name : '') + '　第 ' + (rec.paper || 1) + ' 套</div>' +
          '<div class="result-meta"><span>正确率 <b>' + pct + '%</b></span>' +
            '<span>对 <b>' + rec.right + '</b></span><span>错 <b>' + wrongN + '</b></span>' +
            '<span>自评 <b>' + selfN + '</b></span></div>' +
        '</div>' +
        '<div class="actions">' +
          '<button class="btn primary" id="goReview">逐题复盘</button>' +
          '<button class="btn" data-go="#/wrong?key=' + rec.bank + '">错题本</button>' +
          '<button class="btn" data-go="#/exams?key=' + rec.bank + '">考试记录</button>' +
          '<button class="btn" data-go="#/exam/' + rec.bank + '">再考一次</button>' +
        '</div>' +
      '</div>';
    bindGo();
    $('#goReview').addEventListener('click', function () {
      REVIEW_REC = rec; REVIEW_IDX = 0;
      go('#/examreview');
    });
  }

  /* ---------------- 逐题复盘（复用考试题面） ---------------- */
  var REVIEW_REC = null;
  var REVIEW_IDX = 0;

  function viewExamReview(params) {
    if (!REVIEW_REC) {
      var idx = Number(params.rec);
      REVIEW_REC = isNaN(idx) ? null : (ST.exams || [])[idx];
      if (!REVIEW_REC) return go('#/tab/me');
      REVIEW_IDX = Number(params.i) || 0;
    }
    var rec = REVIEW_REC;
    var b = ensure(rec.bank);
    if (!b) return;
    var items = rec.items || [];
    if (!items.length) return go('#/tab/me');
    var it = items[REVIEW_IDX];
    var q = byId(b, it.id);
    if (!q) return go('#/tab/me');
    var op = q.type === 'operation';
    var point = it.point || 0;

    var opts = Object.keys(q.options || {}).sort().map(function (k) {
      var isRight = String(q.answer || '').toUpperCase().indexOf(k) >= 0;
      var isMine = String(it.picked || '').toUpperCase() === k;
      return '<div class="opt' + (isRight ? ' right' : '') + (isMine && !isRight ? ' wrong' : '') + '">' +
        '<div class="k">' + k + '</div><div class="t">' + esc(q.options[k]) + '</div></div>';
    }).join('');

    var badge = it.ok === false ? '<span class="pill bad">答错</span>'
      : it.ok === null ? '<span class="pill amber">自评 ' + (it.self || 0) + '/' + point + ' 分</span>'
      : '<span class="pill ok">答对</span>';

    app.innerHTML =
      '<div class="qhead"><button class="back" data-go="#/examresult">' + icon('back', 24) + '</button>' +
        '<div class="qtitle"><div class="qname">逐题复盘</div>' +
        '<div class="qmeta">第 ' + (rec.paper || 1) + ' 套 · ' + rec.score + '/' + rec.max + ' 分</div></div></div>' +
      '<div class="content">' +
        '<div class="infobar"><span>第 ' + (REVIEW_IDX + 1) + ' / ' + items.length + ' 题</span>' +
          '<span class="muted">错 ' + items.filter(function (x) { return x.ok === false; }).length + ' 题</span></div>' +
        '<div class="qtags">' + badge +
          '<span class="pill soft">' + esc(q.label) + '</span>' +
          '<span class="pill soft">' + point + ' 分</span>' +
          '<span class="pill soft">' + esc(q.kp || '未分类') + '</span></div>' +
        '<div class="card qcard"><div class="stem">' + esc(q.stem || '') +
          (q.image ? '<img src="' + esc(q.image) + '" alt="题图" loading="lazy">' : '') + '</div></div>' +
        (op
          ? '<div class="ri-line">你的代码</div><pre class="code">' + esc(String(it.picked || '（空）')) + '</pre>' +
            (function () {
              var src = ensureOpSrc(rec.bank, function () { render(); });
              var meta = src && src[q.id];
              var refText = String((meta && meta.ref) || q.answer || '');
              var tplText = (meta && meta.tpl) || '';
              var tests = (meta && meta.tests) || [];
              return '<div class="card"><div class="card-title">参考答案</div>' +
                  (tplText ? codeLinesFilled(refText, tplText) : codeLines(refText)) + '</div>' +
                (tests.length
                  ? '<div class="card"><div class="card-title">代码采分点（' + tests.length + '）</div>' +
                      tests.map(function (t) {
                        return '<div class="tc"><span class="tc-i">' +
                          (t.input ? '输入 ' + esc(t.input) : '运行结果') + '</span>' +
                          '<span class="tc-e">' + esc(t.expected) + '</span></div>';
                      }).join('') + '</div>'
                  : '');
            })()
          : opts +
            '<div class="card">' +
              '<div class="fb-row"><span class="fb-blank">' + esc(String(it.picked) || '') + '</span></div>' +
              '<div class="fb-row">正确答案 <b>' + esc(String(q.answer)) + '</b></div>' +
            '</div>') +
        (q.explanation ? '<div class="card"><div class="card-title">解析</div><div class="rexp">' + esc(q.explanation) + '</div></div>' : '') +
      '</div>' +
      '<div class="footer-bar"><div class="nav-row">' +
        '<button class="btn" id="rvPrev"' + (REVIEW_IDX === 0 ? ' disabled' : '') + '>上一题</button>' +
        '<button class="btn" id="rvCard">题卡 ' + (REVIEW_IDX + 1) + '/' + items.length + '</button>' +
        '<button class="btn" id="rvNext"' + (REVIEW_IDX >= items.length - 1 ? ' disabled' : '') + '>下一题</button>' +
      '</div></div>';

    $('#rvPrev').addEventListener('click', function () {
      if (REVIEW_IDX > 0) { REVIEW_IDX--; render(); }
    });
    $('#rvNext').addEventListener('click', function () {
      if (REVIEW_IDX < items.length - 1) { REVIEW_IDX++; render(); }
    });
    $('#rvCard').addEventListener('click', function () {
      var cells = items.map(function (x, i) {
        var cls = 'qcell ' + (x.ok === true ? 'ok' : x.ok === false ? 'bad' : 'self') +
          (i === REVIEW_IDX ? ' cur' : '');
        return '<button class="' + cls + '" data-rjump="' + i + '">' + (i + 1) + '</button>';
      }).join('');
      var ov = document.createElement('div');
      ov.className = 'qlist-overlay';
      ov.innerHTML = '<div class="qlist-sheet">' +
        '<div class="qlist-head"><b>题卡</b><span class="muted">对 ' +
          items.filter(function (x) { return x.ok === true; }).length + ' · 错 ' +
          items.filter(function (x) { return x.ok === false; }).length + '</span>' +
          '<span class="qlist-close" id="rjClose">关闭</span></div>' +
        '<div class="qlist-grid">' + cells + '</div>' +
        '</div>';
      document.body.appendChild(ov);
      function close() { if (ov.parentNode) ov.parentNode.removeChild(ov); }
      ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
      ov.querySelector('#rjClose').addEventListener('click', close);
      Array.prototype.forEach.call(ov.querySelectorAll('[data-rjump]'), function (el) {
        el.addEventListener('click', function () {
          REVIEW_IDX = Number(el.getAttribute('data-rjump'));
          close();
          render();
        });
      });
    });
    bindGo();
  }

  /* 单条考试记录详情 */
  /* ---------------- 错题 / 收藏 / 统计 ---------------- */
  var HARD_TAB = 'hard';
  var HARD_OPEN = {};
  var HARD_LIMIT = 100;
  function viewHard(key) {
    var b = ensure(key);
    if (!b) return;
    var ids = function (map) { return Object.keys(map || {}).map(Number).filter(function (id) { return byId(b, id); }); };
    var hardIds = ids(ST.hard[b.key]);
    var noteIds = ids(ST.notes[b.key]);
    var masterIds = ids(ST.master[b.key]);

    var shownAll = HARD_TAB === 'note' ? noteIds : HARD_TAB === 'master' ? masterIds : hardIds;
    var shown = shownAll.slice(0, HARD_LIMIT);
    var seg = [['hard', '难题', hardIds.length], ['note', '笔记', noteIds.length], ['master', '已会', masterIds.length]]
      .map(function (t) {
        return '<button class="seg-item' + (HARD_TAB === t[0] ? ' on' : '') + '" data-tab="' + t[0] + '">' +
          t[1] + '<b>' + t[2] + '</b></button>';
      }).join('');

    var rows = (function () {
      var groups = {};
      var order = [];
      shown.forEach(function (id) {
        var q = byId(b, id);
        if (!q) return;
        var g = q.kp || '未分类';
        if (!groups[g]) { groups[g] = []; order.push(g); }
        groups[g].push(q);
      });
      order.sort(function (x, y) { return groups[y].length - groups[x].length; });
      return order.map(function (g) {
        var list = groups[g];
        var open = !!HARD_OPEN[g];
        var head = '<button class="mk-head" data-mk="' + esc(g) + '">' +
          '<span class="mk-name">' + esc(g) + '</span>' +
          '<span class="mk-count">' + list.length + '</span>' +
          '<span class="mk-arrow">›</span></button>';
        var items = list.map(function (q) {
          var note = (ST.notes[b.key] || {})[q.id];
          var when = HARD_TAB === 'note' ? (ST.notes[b.key] || {})[q.id]
            : HARD_TAB === 'master' ? (ST.master[b.key] || {})[q.id] : (ST.hard[b.key] || {})[q.id];
          var ts = typeof when === 'number' ? fmtDate(when) : '';
          var tag = HARD_TAB === 'note' ? '笔记' : HARD_TAB === 'master' ? '已会' : '难题';
          return '<button class="mk-item" data-open="' + q.id + '">' +
            '<span class="mk-top"><span class="mk-type">' + esc(q.label || '题目') + '</span>' +
              '<span class="mk-tag">' + tag + (ts ? ' · ' + ts : '') + '</span></span>' +
            '<span class="mk-stem">' + esc(String(q.stem || '').replace(/\s+/g, ' ').slice(0, 72)) + '</span>' +
            (note ? '<span class="mk-note">' + esc(String(note).slice(0, 40)) + '</span>' : '') +
            '</button>';
        }).join('');
        return '<section class="mk-card' + (open ? ' open' : '') + '">' + head +
          '<div class="mk-body">' + items + '</div></section>';
      }).join('');
    })();

    app.innerHTML = topbar('难题与笔记', backTarget('#/tab/practice')) +
      '<div class="content">' +
        '<div class="seg" style="margin:4px 0 12px">' + seg + '</div>' +
        (rows ? '<div class="mk-list">' + rows + '</div>' +
          (shownAll.length > HARD_LIMIT
            ? '<div class="actions"><button class="btn" id="moreHard">显示更多（还有 ' +
              (shownAll.length - HARD_LIMIT) + ' 题）</button></div>'
            : '')
          : '<div class="empty">' + (HARD_TAB === 'note' ? '暂无笔记' : HARD_TAB === 'master' ? '暂无已会'
            : '暂无难题') + '</div>') +
      '</div>';

    bindGo();
    Array.prototype.forEach.call(document.querySelectorAll('[data-tab]'), function (el) {
      el.addEventListener('click', function () { HARD_TAB = el.getAttribute('data-tab'); HARD_LIMIT = 100; viewHard(key); });
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-mk]'), function (el) {
      el.addEventListener('click', function () {
        var g = el.getAttribute('data-mk');
        var card = el.parentNode;
        HARD_OPEN[g] = !HARD_OPEN[g];
        card.classList.toggle('open', !!HARD_OPEN[g]);
      });
    });
    var mh = $('#moreHard');
    if (mh) mh.addEventListener('click', function () { HARD_LIMIT += 100; viewHard(key); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-open]'), function (el) {
      el.addEventListener('click', function () { openQuestionSheet(key, Number(el.getAttribute('data-open')), viewHard); });
    });
  }

  /* 通用题目详情弹层：看题、答案、解析、笔记，需要时才跳去原题 */
  function openQuestionSheet(key, id, onBack) {
    var b = BANK_MAP[key];
    if (!b) return;
    var q = byId(b, id);
    if (!q) return;
    var note = (ST.notes[key] || {})[id] || '';
    var hard = !!(ST.hard[key] || {})[id];
    var master = !!(ST.master[key] || {})[id];

    var opts = Object.keys(q.options || {}).sort().map(function (k) {
      var right = String(q.answer || '').toUpperCase().indexOf(k) >= 0;
      return '<div class="opt' + (right ? ' right' : '') + '"><div class="k">' + k + '</div><div class="t">' +
        esc(q.options[k]) + '</div></div>';
    }).join('');

    var ov = document.createElement('div');
    ov.className = 'sheet-mask';
    ov.innerHTML = '<div class="sheet detail-sheet">' +
      '<div class="sheet-head"><b>' + esc(q.label || '题目') + '</b>' +
      '<span class="muted">' + esc(q.kp || '未分类') + '</span></div>' +
      '<div class="detail-body">' +
        '<div class="stem">' + esc(q.stem || '') + '</div>' +
        (q.image ? '<img src="' + esc(q.image) + '" alt="题图">' : '') +
        opts +
        '<div class="answer-line">答案 ' + esc(q.answer || '—') + '</div>' +
        (q.explanation ? '<div class="rexp">' + esc(q.explanation) + '</div>' : '') +
        (note ? '<div class="note-box"><b>我的笔记</b><div>' + esc(note) + '</div></div>' : '') +
      '</div>' +
      '<div class="sheet-foot">' +
        '<button class="btn" id="qsNote">' + (note ? '改笔记' : '记笔记') + '</button>' +
        '<button class="btn primary" id="qsGo">去原题</button>' +
      '</div></div>';
    document.body.appendChild(ov);

    function close() { if (ov.parentNode) ov.parentNode.removeChild(ov); }
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    ov.querySelector('#qsGo').addEventListener('click', function () {
      close();
      var idx = posOf(b, id);
      go('#/practice?key=' + key + '&mode=seq&at=' + (idx + 1));
    });
    ov.querySelector('#qsNote').addEventListener('click', function () {
      close();
      openNoteSheet(key, q, onBack);
    });
  }

  function wrongRec(book, id) {
    var r = book && book[id];
    if (typeof r === 'number') return { n: 1, ts: r, fixed: false };
    if (!r || typeof r !== 'object') return { n: 0, ts: 0, fixed: false };
    return { n: r.n || 0, ts: r.ts || 0, fixed: !!r.fixed };
  }

  var REVIEW_DAYS = [0, 1, 3, 7, 15, 30];
  function reviewDue(rec) {
    var n = Math.min(rec.n || 0, REVIEW_DAYS.length - 1);
    var days = REVIEW_DAYS[n] || 0;
    return (rec.ts || 0) + days * 86400000;
  }
  function dueCount(key) {
    var book = ST.wrong[key] || {};
    var now = Date.now();
    return Object.keys(book).filter(function (id) {
      var r = wrongRec(book, id);
      return !r.fixed && reviewDue(r) <= now;
    }).length;
  }

  var WRONG_FILTER = 'open';
  var WRONG_LIMIT = 100;
  function viewWrong(key) {
    var b = ensure(key);
    if (!b) return;
    var book = ST.wrong[key] || {};
    var all = Object.keys(book).map(Number).filter(function (id) { return byId(b, id); });
    var open = all.filter(function (id) { return !wrongRec(book, id).fixed; });
    var done = all.filter(function (id) { return wrongRec(book, id).fixed; });
    var shownAll = WRONG_FILTER === 'open' ? open : WRONG_FILTER === 'done' ? done : all;
    var shown = shownAll.slice(0, WRONG_LIMIT);

    var seg = [['all', '全部', all.length], ['open', '未订正', open.length], ['done', '已订正', done.length]]
      .map(function (s) {
        return '<button class="seg-item' + (WRONG_FILTER === s[0] ? ' on' : '') + '" data-filter="' + s[0] + '">' +
          s[1] + '<b>' + s[2] + '</b></button>';
      }).join('');

    var groups = {};
    shown.forEach(function (id) {
      var q = byId(b, id);
      var k = q.kp || '未分类';
      (groups[k] = groups[k] || []).push(id);
    });
    var groupHtml = Object.keys(groups).sort(function (x, y) { return groups[y].length - groups[x].length; }).map(function (k) {
      var rows = groups[k].sort(function (x, y) { return wrongRec(book, y).n - wrongRec(book, x).n; }).map(function (id) {
        var q = byId(b, id);
        var w = wrongRec(book, id);
        return '<button class="wrong-row" data-detail="' + id + '">' +
          '<span class="wr-head"><span class="wr-type">' + esc(q.label || '题目') + '</span>' +
          '<span class="wr-badge' + (w.fixed ? ' done' : '') + '">' + (w.fixed ? '已订正' : '未订正') + '</span></span>' +
          '<span class="wr-stem">' + esc((q.stem || '').replace(/\s+/g, ' ').slice(0, 64)) + '</span>' +
          '<span class="wr-meta">错 ' + w.n + ' 次 · ' + fmtDate(w.ts) + '</span>' +
          '</button>';
      }).join('');
      return '<div class="group-head"><span>' + esc(k) + '</span><span class="muted">' + groups[k].length + ' 题</span></div>' +
        '<div class="card rows wrong-list">' + rows + '</div>';
    }).join('');

    app.innerHTML =
      '<div class="appbar compact">' +
        '<button class="icon-btn" data-go="' + backTarget('#/tab/me') + '">' + icon('back', 22) + '</button>' +
        '<div class="titles"><h1>错题本</h1><div class="sub">' + esc(b.name) + '</div></div>' +
      '</div>' +
      '<div class="content">' +
        '<div class="wr-sum"><b>' + all.length + '</b> 道错题 · 未订正 <b>' + open.length + '</b> · 已订正 ' + done.length + '</div>' +
        '<div class="seg">' + seg + '</div>' +
        (shown.length ? groupHtml +
          (shownAll.length > WRONG_LIMIT
            ? '<div class="actions"><button class="btn" id="moreWrong">显示更多（还有 ' +
              (shownAll.length - WRONG_LIMIT) + ' 题）</button></div>'
            : '')
          : '<div class="empty">' + (WRONG_FILTER === 'done' ? '暂无已订正' : '暂无错题') + '</div>') +
      '</div>' +
      '<div class="footer-bar"><div class="nav-row">' +
        '<button class="btn" id="expBtn">导出 CSV</button>' +
        '<button class="btn primary" id="redoWrong">错题重刷</button>' +
      '</div></div>';

    bindGo();
    Array.prototype.forEach.call(document.querySelectorAll('[data-filter]'), function (el) {
      el.addEventListener('click', function () { WRONG_FILTER = el.getAttribute('data-filter'); WRONG_LIMIT = 100; viewWrong(key); });
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-detail]'), function (el) {
      el.addEventListener('click', function () { openWrongDetail(key, Number(el.getAttribute('data-detail'))); });
    });
    var rw = $('#redoWrong');
    if (rw) rw.addEventListener('click', function () {
      var all = Object.keys(ST.wrong[key] || {}).length;
      var openN = Object.keys(ST.wrong[key] || {}).filter(function (id) { return !wrongRec(ST.wrong[key], id).fixed; }).length;
      var doneN = all - openN;
      var ov = document.createElement('div');
      ov.className = 'sheet-mask';
      ov.innerHTML = '<div class="sheet"><div class="sheet-head"><b>错题重刷</b><span class="muted">共 ' + all + ' 题</span></div>' +
        '<div class="redo-list">' +
          (openN ? '<button class="redo-item" data-wf="open"><b>未订正</b><em>' + openN + ' 题</em></button>' : '') +
          '<button class="redo-item" data-wf="all"><b>全部错题</b><em>' + all + ' 题</em></button>' +
          (doneN ? '<button class="redo-item" data-wf="done"><b>已订正</b><em>' + doneN + ' 题</em></button>' : '') +
        '</div>' +
        '<div class="sheet-foot"><button class="btn" id="redoClose">取消</button></div></div>';
      document.body.appendChild(ov);
      function close() { if (ov.parentNode) ov.parentNode.removeChild(ov); }
      ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
      ov.querySelector('#redoClose').addEventListener('click', close);
      Array.prototype.forEach.call(ov.querySelectorAll('[data-wf]'), function (el) {
        el.addEventListener('click', function () {
          close();
          go('#/practice?key=' + key + '&mode=wrong&wf=' + el.getAttribute('data-wf'));
        });
      });
    });
    $('#expBtn').addEventListener('click', function () { exportWrong(key); });
    var mw = $('#moreWrong');
    if (mw) mw.addEventListener('click', function () { WRONG_LIMIT += 100; viewWrong(key); });
  }

  function openWrongDetail(key, id) {
    var b = BANK_MAP[key];
    if (!b) return;
    var q = byId(b, id);
    if (!q) return;
    var w = wrongRec(ST.wrong[key], id);

    var opts = Object.keys(q.options || {}).sort().map(function (k) {
      var right = (q.answer || '').toUpperCase().indexOf(k) >= 0;
      return '<div class="opt' + (right ? ' right' : '') + '"><div class="k">' + k + '</div><div class="t">' +
        esc(q.options[k]) + '</div></div>';
    }).join('');

    var ov = document.createElement('div');
    ov.className = 'sheet-mask';
    ov.innerHTML = '<div class="sheet detail-sheet">' +
      '<div class="sheet-head"><b>' + esc(q.label || '题目') + '</b><span class="muted">错 ' + w.n + ' 次</span></div>' +
      '<div class="detail-body">' +
        '<div class="stem">' + esc(q.stem || '') + '</div>' +
        (q.image ? '<img src="' + esc(q.image) + '" alt="题图">' : '') +
        opts +
        '<div class="answer-line">答案 ' + esc(q.answer || '—') + '</div>' +
        (q.explanation ? '<div class="rexp">' + esc(q.explanation) + '</div>' : '') +
      '</div>' +
      '<div class="sheet-foot">' +
        '<button class="btn" id="closeBtn">关闭</button>' +
        '<button class="btn primary" id="fixBtn">' + (w.fixed ? '标记为未订正' : '标记为已订正') + '</button>' +
      '</div></div>';
    document.body.appendChild(ov);

    function close() { if (ov.parentNode) ov.parentNode.removeChild(ov); }
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    ov.querySelector('#closeBtn').addEventListener('click', close);
    ov.querySelector('#fixBtn').addEventListener('click', function () {
      var rec = (ST.wrong[key] || {})[id];
      if (rec) { rec.fixed = !rec.fixed; save(); }
      close();
      viewWrong(key);
    });
  }

  function viewFav(key) {
    var b = ensure(key);
    if (!b) return;
    var idsAll = Object.keys(ST.fav[key] || {});
    var ids = idsAll.slice(0, 100);
    var html = ids.length ? ids.map(function (id) {
      var q = byId(b, Number(id));
      if (!q) return '';
      return '<div class="list-item" data-open-fav="' + q.id + '"><div style="flex:1"><div class="muted"># ' + q.id + ' · ' + esc(q.kp || '') + '</div>' +
        '<div style="margin-top:4px">' + esc((q.stem || '').slice(0, 70)) + '</div></div>' +
        '<button class="ghost-btn" data-unfav="' + q.id + '">取消</button></div>';
    }).join('') : '<div class="empty">暂无收藏</div>';

    app.innerHTML = topbar('收藏 · ' + b.name, backTarget('#/tab/practice')) + '<div class="card">' + html + '</div>' +
      (ids.length ? '<div class="actions"><button class="btn primary block" data-go="#/practice?key=' + key + '&mode=fav">练习收藏题</button></div>' : '') +
      (idsAll.length > 100 ? '<div class="actions"><button class="btn" data-go="#/fav?key=' + key + '">还有 ' + (idsAll.length - 100) + ' 题（先练前面这些）</button></div>' : '');
    bindGo();
    Array.prototype.forEach.call(document.querySelectorAll('[data-unfav]'), function (el) {
      el.addEventListener('click', function (e) {
        e.stopPropagation();
        delete ST.fav[key][el.getAttribute('data-unfav')];
        save(); viewFav(key);
      });
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-open-fav]'), function (el) {
      el.addEventListener('click', function () {
        var id = Number(el.getAttribute('data-open-fav'));
        var idx = posOf(b, id);
        go('#/practice?key=' + key + '&mode=seq&at=' + (idx + 1));
      });
    });
  }

  function viewExams(key) {
    var b = ensure(key);
    if (!b) return;
    var list = (ST.exams || []).filter(function (e) { return e.bank === key; }).slice().reverse();
    var rows = list.map(function (e) {
      var pct = e.max ? Math.round(e.score / e.max * 100) : 0;
      var idx = ST.exams.indexOf(e);
      return '<button class="row exam-rec" data-rec="' + idx + '"><div class="grow">' +
        '<div class="r-title">' + e.score + ' / ' + e.max + ' 分' + (pct >= 90 ? ' · 通过' : '') + '</div>' +
        '<div class="r-sub">' + fmtDate(e.at) + '　用时 ' + Math.round((e.used || 0) / 60) + ' 分钟 · 第 ' + (e.paper || 1) + ' 套' +
        (e.items ? ' · ' + e.items.length + ' 题' : '') + '</div>' +
        '</div><span class="wr-badge' + (pct >= 90 ? ' done' : '') + '">' + pct + '%</span></button>';
    }).join('');
    app.innerHTML = topbar('考试记录', backTarget('#/tab/me')) +
      '<div class="content">' +
      (rows ? '<div class="card rows">' + rows + '</div>' : '<div class="empty">暂无考试记录</div>') +
      (rows ? '<div class="lp-hint">长按一条记录可删除</div>' : '') +
      '</div>';
    bindGo();
    Array.prototype.forEach.call(document.querySelectorAll('[data-rec]'), function (el) {
      el.addEventListener('click', function () { go('#/examrec?i=' + el.getAttribute('data-rec')); });
    });
  }

  /* 单条考试记录详情 */
  function viewStats(key) {
    var b = ensure(key);
    if (!b) return;
    var p = ST.progress[key] || { n: 0, c: 0, kp: {} };
    var rows = Object.keys(p.kp || {}).sort(function (x, y) {
      return (p.kp[y].n || 0) - (p.kp[x].n || 0);
    }).map(function (k) {
      var s = p.kp[k];
      var rate = pct(s.c, s.n);
      return '<div class="stat-row"><span>' + esc(k) + '</span><span>' + s.n + ' 题　' + rate + '%</span></div>' +
        '<div class="bar" style="margin-bottom:10px"><i style="width:' + rate + '%"></i></div>';
    }).join('') || '<div class="empty">暂无做题记录</div>';

    var exams = ST.exams.filter(function (e) { return e.bank === key; }).slice(-10).reverse().map(function (e) {
      return '<div class="stat-row"><span>' + fmtDate(e.at) + '</span><span>' + e.score + '/' + e.max + ' · 对 ' + e.right + '/' + e.autoN + '</span></div>';
    }).join('') || '<div class="muted">暂无考试记录</div>';

    app.innerHTML = topbar('学习统计 · ' + b.name, backTarget('#/tab/practice')) +
      '<div class="card"><div class="row between"><b>总体</b><span>' + p.n + ' 题　' + pct(p.c, p.n) + '%</span></div>' +
      '<div class="progress"><i style="width:' + (p.n ? Math.max(1, pct(p.n, b.questions.length)) : 0) + '%"></i></div>' +
      '<div class="muted" style="margin-top:6px">进度 ' + pct(p.n, b.questions.length) + '%（' + p.n + '/' + b.questions.length + '）</div></div>' +
      '<div class="card"><b>各模块</b>' + rows + '</div>' +
      '<div class="card"><b>最近模拟考</b>' + exams + '</div>';
    bindGo();
    Array.prototype.forEach.call(document.querySelectorAll('[data-rec]'), function (el) {
      el.addEventListener('click', function () { go('#/examrec?i=' + el.getAttribute('data-rec')); });
      onLongPress(el, function () {
        var ri = Number(el.getAttribute('data-rec'));
        askConfirm('删除这条考试记录？', '删除', function () {
          ST.exams.splice(ri, 1); save(); render();
        });
      });
    });
  }

  /* 单条考试记录详情 */
  function viewExamRec(params) {
    var idx = Number(params.i);
    var rec = (ST.exams || [])[idx];
    if (!rec) return go('#/tab/me');
    var b = ensure(rec.bank);
    if (!b) return;
    var pct = rec.max ? Math.round(rec.score / rec.max * 100) : 0;
    var items = rec.items || [];
    var rows = items.map(function (it, i) {
      var q = byId(b, it.id);
      if (!q) return '';
      var right = it.ok === true;
      var op = it.type === 'operation';
      var head = op ? '自评 ' + (it.self || 0) + '/' + it.point + ' 分' : (right ? '答对' : '答错');
      return '<div class="res-item"><div class="muted">第 ' + (i + 1) + ' 题　' + esc(q.label) + ' · ' + head + '</div>' +
        '<div style="margin-top:4px">' + esc((q.stem || '').slice(0, 60)) + '</div>' +
        '<div class="muted" style="margin-top:4px">你答：' + esc(String(it.picked).slice(0, 40) || '（空）') +
        '　正确：' + esc(String(q.answer).slice(0, 40)) + '</div>' +
        (q.explanation ? '<details class="op-fold"><summary>解析</summary><div class="rexp">' + esc(q.explanation) + '</div></details>' : '') +
        '</div>';
    }).join('');

    app.innerHTML = topbar('考试详情', '#/exams?key=' + rec.bank) +
      '<div class="content">' +
        '<div class="card" style="text-align:center">' +
          '<div class="result-score">' + rec.score + ' / ' + rec.max + '</div>' +
          '<div class="result-sub">' + fmtDate(rec.at) + '　第 ' + (rec.paper || 1) + ' 套 · 用时 ' +
            Math.round((rec.used || 0) / 60) + ' 分钟 · 正确率 ' + pct + '%</div>' +
        '</div>' +
        (items.length ? '<div class="section-title"><span>逐题</span><span class="more">' + items.length + ' 题</span></div>' +
          '<div class="card res-list">' + rows + '</div>'
          : '<div class="empty">这条记录没有逐题明细<br><span class="muted">（旧版本记录的）</span></div>') +
      '</div>';
    bindGo();
  }

  function openGoalSheet() {
    var cur = Number((ST.settings && ST.settings.goal) || 30);
    var presets = [10, 20, 30, 50, 100];
    var ov = document.createElement('div');
    ov.className = 'sheet-mask';
    ov.innerHTML = '<div class="sheet">' +
      '<div class="sheet-head"><b>每日目标</b><span class="muted">当前 ' + cur + ' 题</span></div>' +
      '<div class="goal-presets">' + presets.map(function (p) {
        return '<button class="goal-p' + (p === cur ? ' on' : '') + '" data-goal="' + p + '">' + p + '</button>';
      }).join('') + '</div>' +
      '<div class="goal-custom">自定义 <input type="number" id="goalInput" min="5" max="500" value="' + cur + '"> 题 / 天</div>' +
      '<div class="sheet-foot"><button class="btn" id="goalCancel">取消</button>' +
      '<button class="btn primary" id="goalSave">保存</button></div></div>';
    document.body.appendChild(ov);
    function close() { if (ov.parentNode) ov.parentNode.removeChild(ov); }
    function apply(v) {
      v = Math.max(5, Math.min(500, Number(v) || 30));
      ST.settings.goal = v; save(); close(); render();
    }
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    ov.querySelector('#goalCancel').addEventListener('click', close);
    ov.querySelector('#goalSave').addEventListener('click', function () {
      apply(ov.querySelector('#goalInput').value);
    });
    Array.prototype.forEach.call(ov.querySelectorAll('[data-goal]'), function (el) {
      el.addEventListener('click', function () { apply(el.getAttribute('data-goal')); });
    });
  }

  /* ---------------- 搜索 ---------------- */
  var SEARCH_SCOPE = 'bank';
  var SEARCH_TYPE = '';
  var SEARCH_KEYS = null;

  function searchHay(q) {
    var parts = [q.stem || '', q.kp || '', q.answer || '', q.explanation || ''];
    Object.keys(q.options || {}).forEach(function (k) { parts.push(q.options[k]); });
    return parts.join('\n').toLowerCase();
  }
  function hl(text, terms) {
    var out = esc(text);
    terms.forEach(function (t) {
      if (!t) return;
      try {
        out = out.replace(new RegExp('(' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi'), '<mark>$1</mark>');
      } catch (e) {}
    });
    return out;
  }

  function viewSearch(key, query, from) {
    var b = ensure(key);
    if (!b) return;
    var qs = String(query || '').trim();
    var terms = qs.toLowerCase().split(/\s+/).filter(Boolean);
    SEARCH_KEYS = terms;
    var backTo = from === 'practice' ? '#/tab/practice' : '#/tab/home';

    // 跨题库时需要把其它库拉进来
    var loadingOther = false;
    var banks = SEARCH_SCOPE === 'all'
      ? CATALOG.map(function (c) { return c.key; })
      : [key];
    banks.forEach(function (k) {
      if (!BANK_MAP[k] && !PENDING[k]) {
        loadingOther = true;
        loadScript('data/bank-' + k + '.js').then(function () { render(); }, function () {});
      }
    });

    var hits = [];
    if (terms.length) {
      banks.forEach(function (k) {
        var bank = BANK_MAP[k];
        if (!bank) return;
        bank.questions.forEach(function (q) {
          if (SEARCH_TYPE && q.type !== SEARCH_TYPE) return;
          var hay = searchHay(q);
          var ok = terms.every(function (t) { return hay.indexOf(t) >= 0; });
          if (!ok) return;
          var score = 0;
          var stemLow = (q.stem || '').toLowerCase();
          terms.forEach(function (t) {
            if (stemLow.indexOf(t) >= 0) score += 3;
            if ((q.kp || '').toLowerCase().indexOf(t) >= 0) score += 2;
          });
          hits.push({ q: q, bank: k, bankName: (catOf(k) || {}).name || k, score: score });
        });
      });
      hits.sort(function (x, y) { return y.score - x.score; });
    }
    var totalHits = hits.length;
    var shown = hits.slice(0, 60);

    var typeChips = [['', '全部'], ['single', '单选'], ['fill', '填空'], ['judge', '判断'], ['operation', '操作']]
      .map(function (t) {
        return '<button class="seg-item' + (SEARCH_TYPE === t[0] ? ' on' : '') + '" data-st="' + t[0] + '">' + t[1] + '</button>';
      }).join('');
    var curName = '当前题库';
    var scopeChips = [['bank', curName], ['all', '全部题库']]
      .map(function (t) {
        return '<button class="seg-item' + (SEARCH_SCOPE === t[0] ? ' on' : '') + '" data-sc="' + t[0] + '">' + t[1] + '</button>';
      }).join('');

    var list = shown.map(function (h) {
      var q = h.q;
      return '<button class="hit" data-hit-bank="' + h.bank + '" data-hit-id="' + q.id + '">' +
        '<div class="hit-top"><span class="wr-type">' + esc(q.label || '题目') + '</span>' +
          '<span class="hit-kp">' + hl(q.kp || '未分类', terms) + '</span>' +
          (SEARCH_SCOPE === 'all' ? '<span class="hit-bank">' + esc(h.bankName) + '</span>' : '') + '</div>' +
        '<div class="hit-stem">' + hl(String(q.stem || '').replace(/\s+/g, ' ').slice(0, 90), terms) + '</div>' +
        '</button>';
    }).join('');

    app.innerHTML = topbar('搜索', backTo) +
      '<div class="content">' +
        '<div class="search-box">' + icon('search', 20) +
          '<input type="text" id="q" value="' + esc(qs) + '" placeholder="题干 / 选项 / 答案 / 解析 / 知识点">' +
          '<button class="search-go" id="searchGo">搜索</button></div>' +
        '<div class="seg" style="margin-top:12px">' + scopeChips + '</div>' +
        '<div class="seg search-types">' + typeChips + '</div>' +
        (loadingOther ? '<div class="muted" style="margin:10px 2px">正在加载其它题库…</div>' : '') +
        (qs
          ? (totalHits
              ? '<div class="search-meta">' + totalHits + ' 条结果' +
                (totalHits > shown.length ? '（显示前 ' + shown.length + ' 条）' : '') + '</div>' +
                '<div class="card hit-list">' + list + '</div>'
              : '<div class="empty">没有匹配的题目</div>')
          : '') +
      '</div>';

    var input = $('#q');
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') go('#/search?key=' + key + '&q=' + encodeURIComponent(input.value) + '&from=' + (from || ''));
    });
    $('#searchGo').addEventListener('click', function () {
      go('#/search?key=' + key + '&q=' + encodeURIComponent(input.value) + '&from=' + (from || ''));
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-st]'), function (el) {
      el.addEventListener('click', function () { SEARCH_TYPE = el.getAttribute('data-st'); render(); });
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-sc]'), function (el) {
      el.addEventListener('click', function () { SEARCH_SCOPE = el.getAttribute('data-sc'); render(); });
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-hit-id]'), function (el) {
      el.addEventListener('click', function () {
        var bk = el.getAttribute('data-hit-bank');
        var id = Number(el.getAttribute('data-hit-id'));
        var bank = BANK_MAP[bk];
        var idx = bank ? bank.questions.findIndex(function (x) { return x.id === id; }) : -1;
        if (idx >= 0) go('#/practice?key=' + bk + '&mode=seq&at=' + (idx + 1));
      });
    });
    bindGo();
  }

  /* ---------------- 导出 ---------------- */
  function exportWrong(key) {
    var b = BANK_MAP[key];
    var ids = Object.keys(ST.wrong[key] || {});
    if (!ids.length) return alert('没有错题');
    var lines = ['题号,模块,题型,题干,正确答案,解析,错误次数'];
    ids.forEach(function (id) {
      var q = byId(b, Number(id));
      if (!q) return;
      var cell = function (s) { return '"' + String(s == null ? '' : s).replace(/"/g, '""').replace(/\r?\n/g, ' ') + '"'; };
      lines.push([q.id, cell(q.kp), cell(q.label), cell(q.stem), cell(q.answer), cell(q.explanation), ST.wrong[key][id].n].join(','));
    });
    var csv = lines.join('\r\n');
    var copied = false;
    try {
      var ta = document.createElement('textarea');
      ta.value = csv;
      ta.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.appendChild(ta);
      ta.focus(); ta.select();
      copied = document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (e) { copied = false; }
    if (copied) { toast('CSV 已复制，可粘贴到 Excel / 微信'); return; }
    var blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '错题_' + b.name + '_' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
  }

  /* ---------------- 考试记录详情（逐题明细） ---------------- */
  var REC_ONLY_WRONG = false;
  function viewExamRecDetail(params) {
    var i = Number(params.i);
    var rec = (ST.exams || [])[i];
    if (!rec) return go('#/tab/me');
    REVIEW_REC = rec; REVIEW_IDX = 0;
    go('#/examreview');
  }

  function examDetailSheet(key, q, it) {
    var b = BANK_MAP[key];
    if (!b || !q) return;
    var op = q.type === 'operation';
    var opts = Object.keys(q.options || {}).sort().map(function (k) {
      var isRight = String(q.answer || '').toUpperCase().indexOf(k) >= 0;
      var isMine = String(it.picked || '').toUpperCase() === k;
      return '<div class="rec-opt' + (isRight ? ' right' : '') + (isMine && !isRight ? ' wrong' : '') + '">' +
        '<span class="k">' + k + '</span><span class="t">' + esc(q.options[k]) + '</span>' +
        (isMine ? '<span class="me">你选</span>' : '') + '</div>';
    }).join('');
    var ov = document.createElement('div');
    ov.className = 'sheet-mask';
    ov.innerHTML = '<div class="sheet detail-sheet">' +
      '<div class="sheet-head"><b>' + esc(q.label) + '</b><span class="muted">' + (it.point || 0) + ' 分</span></div>' +
      '<div class="detail-body">' +
        '<div class="stem">' + esc(q.stem || '') + '</div>' +
        (q.image ? '<img src="' + esc(q.image) + '" alt="题图">' : '') +
        (op
          ? '<div class="ri-line">你的代码</div><pre class="code">' + esc(String(it.picked || '（空）')) + '</pre>' +
            '<div class="ri-line">参考答案</div>' + codeLines(String(q.answer || ''))
          : opts) +
        (whiteSafe()) +
        '<div class="answer-line">答案 ' + esc(String(q.answer || '—')) + '</div>' +
        (q.explanation ? '<div class="rexp">' + esc(q.explanation) + '</div>' : '') +
      '</div>' +
      '<div class="sheet-foot"><button class="btn primary" id="rvClose">关闭</button></div></div>';
    document.body.appendChild(ov);
    function close() { if (ov.parentNode) ov.parentNode.removeChild(ov); }
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    ov.querySelector('#rvClose').addEventListener('click', close);
  }
  function whiteSafe() { return ''; }

  var REVIEW_FILTER = 'all';
  function renderExamReview(rec, backHash) {
    var b = ensure(rec.bank);
    if (!b) return;
    var items = rec.items || [];
    var pct = rec.max ? Math.round(rec.score / rec.max * 100) : 0;
    var wrongN = items.filter(function (it) { return it.ok === false; }).length;
    var selfN = items.filter(function (it) { return it.ok === null; }).length;
    var rightN = items.filter(function (it) { return it.ok === true; }).length;

    var shown = items.filter(function (it) {
      if (REVIEW_FILTER === 'wrong') return it.ok === false;
      if (REVIEW_FILTER === 'self') return it.ok === null;
      return true;
    });

    var rows = shown.map(function (it) {
      var q = byId(b, it.id);
      if (!q) return '';
      var no = items.indexOf(it) + 1;
      var tag = it.ok === false ? '<span class="rv-tag bad">错误</span>'
        : it.ok === null ? '<span class="rv-tag warn">自评</span>'
        : '<span class="rv-tag ok">正确</span>';
      return '<button class="rv-row" data-rv="' + no + '">' +
        '<span class="rv-no">' + no + '</span>' + tag +
        '<span class="rv-point">' + (it.point || 0) + ' 分</span>' +
        '<span class="rv-stem">' + esc(String(q.stem || '').replace(/\s+/g, ' ').slice(0, 56)) + '</span>' +
        '</button>';
    }).join('');

    app.innerHTML = topbar('模拟考试 · 复盘', backHash || '#/tab/exam') +
      '<div class="content">' +
        '<div class="card result-card">' +
          '<div class="result-score">' + rec.score + ' <span>/ ' + rec.max + '</span></div>' +
          '<div class="result-sub">' + fmtDate(rec.at) + '　第 ' + (rec.paper || 1) + ' 套 · 用时 ' +
            Math.round((rec.used || 0) / 60) + ' 分钟</div>' +
          '<div class="result-meta"><span>正确率 <b>' + pct + '%</b></span>' +
            '<span>对 <b>' + rightN + '</b></span><span>错 <b>' + wrongN + '</b></span>' +
            '<span>自评 <b>' + selfN + '</b></span></div>' +
        '</div>' +
        (items.length
          ? '<div class="seg" style="margin-top:14px">' +
              '<button class="seg-item' + (REVIEW_FILTER === 'all' ? ' on' : '') + '" data-rf="all">全部 ' + items.length + '</button>' +
              '<button class="seg-item' + (REVIEW_FILTER === 'wrong' ? ' on' : '') + '" data-rf="wrong">错题 ' + wrongN + '</button>' +
              '<button class="seg-item' + (REVIEW_FILTER === 'self' ? ' on' : '') + '" data-rf="self">自评 ' + selfN + '</button>' +
            '</div>' +
            '<div class="card rows rv-list">' + (rows || '<div class="empty">这一类没有题目</div>') + '</div>'
          : '<div class="empty">这条记录没有逐题明细<br><span class="muted">旧版本交卷的记录没有存明细</span></div>') +
      '</div>';
    bindGo();
    Array.prototype.forEach.call(document.querySelectorAll('[data-rf]'), function (el) {
      el.addEventListener('click', function () {
        REVIEW_FILTER = el.getAttribute('data-rf');
        renderExamReview(rec, backHash);
      });
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-rv]'), function (el) {
      el.addEventListener('click', function () {
        var no = Number(el.getAttribute('data-rv'));
        var it = items[no - 1];
        examDetailSheet(rec.bank, byId(b, it.id), it);
      });
    });
  }

  /* ---------------- 启动 ---------------- */
  /* 记录长按删除（事件委托：练习记录 + 考试记录） */
  (function () {
    var timer = null;
    var cur = null;
    function isRow(el) { return el && el.classList && (el.classList.contains('exam-rec') || el.classList.contains('rec-row')); }
    function start(e) {
      var p = e.touches ? e.touches[0] : e;
      var el = e.target && e.target.closest ? e.target.closest('.exam-rec, .rec-row') : null;
      if (!el) return;
      cur = el;
      el.classList.add('pressing');
      clearTimeout(timer);
      timer = setTimeout(function () {
        timer = null;
        el.classList.remove('pressing');
        firedAt = Date.now();
        if (navigator.vibrate) { try { navigator.vibrate(15); } catch (err) {} }
        if (el.classList.contains('exam-rec')) {
          var idx = Number(el.getAttribute('data-rec'));
          askConfirm('删除这条考试记录？', '删除', function () {
            ST.exams.splice(idx, 1);
            save();
            render();
          });
        } else {
          var del = el.querySelector('[data-del]');
          if (!del) return;
          askConfirm('删除这条练习记录？', '删除', function () { del.click(); });
        }
      }, 550);
    }
    function stop() {
      clearTimeout(timer); timer = null;
      if (cur) cur.classList.remove('pressing');
      cur = null;
    }
    document.addEventListener('touchstart', start, { passive: true });
    document.addEventListener('touchend', stop);
    document.addEventListener('touchmove', stop, { passive: true });
    document.addEventListener('touchcancel', stop);
    document.addEventListener('mousedown', start);
    document.addEventListener('mouseup', stop);

    /* 长按触发后，屏蔽随之而来的点击（否则会跳进详情页） */
    var firedAt = 0;
    var origFire = null;
    document.addEventListener('click', function (e) {
      if (Date.now() - firedAt >= 900) return;
      var t = e.target;
      if (!t || !t.closest) return;
      if (t.closest('[data-del]')) return;        // 删除按钮照常
      if (t.closest('.sheet-mask, .confirm-sheet, .btn')) return; // 弹层按钮照常
      var row = t.closest('.exam-rec, .rec-row');
      if (!row) return;
      e.preventDefault();
      e.stopPropagation();
    }, true);
    /* 长按期间禁用系统菜单/选中 */
    document.addEventListener('contextmenu', function (e) {
      var row = e.target && e.target.closest ? e.target.closest('.exam-rec, .rec-row') : null;
      if (row) e.preventDefault();
    });
  })();

  /* 首页进度环点一下改目标（事件委托，避免各页面重复绑定） */
  document.addEventListener('click', function (e) {
    var hit = e.target && e.target.closest ? e.target.closest('#goalBtn') : null;
    if (hit) openGoalSheet();
  });
  /* 操作题题干折叠：随时能把题目收起来看代码 */
  document.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('.stem-more') : null;
    if (!btn) return;
    var stem = btn.parentNode.querySelector('.stem');
    if (!stem) return;
    var open = stem.classList.toggle('open');
    stem.classList.toggle('clamp', !open);
    btn.textContent = open ? '收起题干' : '展开题干';
  });

  applyTheme();
  if (!CATALOG.length) {
    document.getElementById('app').innerHTML = '<div class="empty">题库数据未加载：请确认 data/index.js 存在</div>';
    return;
  }
  render();

  // 首屏之后空闲时预取当前题库和其余题库（统一走 prefetchBank，骨架屏不会卡死）
  setTimeout(function () { prefetchBank(currentKey()); }, 300);
  setTimeout(prefetchAllBanks, 2000);
})();
