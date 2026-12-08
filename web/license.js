/* 激活码（卡密）校验：纯前端、离线、同步
 * 卡密格式：QB1-XXXXX-XXXXX-...
 *   解码后 = base32( payload + "." + sig )
 *   payload = 包集合|到期日   例：cab|20271231
 *   sig     = HMAC-SHA256(payload, SECRET) 的前 12 位十六进制
 * 说明：对称密钥内嵌在前端，能挡住普通用户改库名，挡不住逆向；
 *      真要防，把题库包加密、密钥随卡密下发（见 docs/卡密与闭源方案.md）。
 */
(function (global) {
  'use strict';

  var SECRET = 'qbank-hmac-2026-12-08-9f3a7c';
  var FREE = ['python'];                 // 免费题库
  var PACK_CODE = { p: 'python', c: 'computer', a: 'ai', b: 'computer_basic' };
  var CODE_OF = { python: 'p', computer: 'c', ai: 'a', computer_basic: 'b' };
  var LS = 'cps.shuati.license';

  /* ---------- SHA-256 / HMAC ---------- */
  var K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function sha256(bytes) {
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var l = bytes.length;
    var withPad = [];
    var i;
    for (i = 0; i < l; i++) withPad.push(bytes[i]);
    withPad.push(0x80);
    while (withPad.length % 64 !== 56) withPad.push(0);
    var bitsHi = Math.floor(l / 536870912);
    var bitsLo = (l * 8) >>> 0;
    withPad.push((bitsHi >>> 24) & 255, (bitsHi >>> 16) & 255, (bitsHi >>> 8) & 255, bitsHi & 255);
    withPad.push((bitsLo >>> 24) & 255, (bitsLo >>> 16) & 255, (bitsLo >>> 8) & 255, bitsLo & 255);

    var w = new Array(64);
    for (var off = 0; off < withPad.length; off += 64) {
      for (i = 0; i < 16; i++) {
        w[i] = (withPad[off + i * 4] << 24) | (withPad[off + i * 4 + 1] << 16) |
               (withPad[off + i * 4 + 2] << 8) | withPad[off + i * 4 + 3];
      }
      for (i = 16; i < 64; i++) {
        var s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        var s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (i = 0; i < 64; i++) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ (~e & g);
        var t1 = (h + S1 + ch + K[i] + w[i]) | 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0;
        d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    var out = [];
    for (i = 0; i < 8; i++) {
      out.push((H[i] >>> 24) & 255, (H[i] >>> 16) & 255, (H[i] >>> 8) & 255, H[i] & 255);
    }
    return out;
  }

  function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }

  function utf8(s) {
    var out = [];
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
  }

  function hmacHex(msg) {
    var key = utf8(SECRET);
    if (key.length > 64) key = sha256(key);
    while (key.length < 64) key.push(0);
    var o = [], i = [], p = utf8(msg);
    for (var k = 0; k < 64; k++) { o.push(key[k] ^ 0x5c); i.push(key[k] ^ 0x36); }
    var inner = sha256(i.concat(p));
    var outer = sha256(o.concat(inner));
    var hex = '';
    for (k = 0; k < outer.length; k++) hex += ('0' + outer[k].toString(16)).slice(-2);
    return hex;
  }

  /* ---------- base32 ---------- */
  var B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

  function b32enc(str) {
    var bytes = utf8(str);
    var out = '', buf = 0, bits = 0;
    for (var i = 0; i < bytes.length; i++) {
      buf = (buf << 8) | bytes[i];
      bits += 8;
      while (bits >= 5) { out += B32[(buf >>> (bits - 5)) & 31]; bits -= 5; }
      buf &= (1 << bits) - 1;
    }
    if (bits > 0) out += B32[(buf << (5 - bits)) & 31];
    return out;
  }

  function b32dec(s) {
    var out = [], buf = 0, bits = 0, str = '';
    for (var i = 0; i < s.length; i++) {
      var idx = B32.indexOf(s.charAt(i));
      if (idx < 0) continue;
      buf = (buf << 5) | idx;
      bits += 5;
      if (bits >= 8) {
        out.push((buf >>> (bits - 8)) & 255);
        bits -= 8;
        buf &= (1 << bits) - 1;
      }
    }
    for (var j = 0; j < out.length; j++) str += String.fromCharCode(out[j]);
    return str;
  }

  /* ---------- 对外 ---------- */
  function normalize(code) {
    return String(code || '').toUpperCase().replace(/[\s\-_]/g, '').replace(/^QB1/, '').replace(/[^A-Z2-7]/g, '');
  }

  // 返回 { ok, packs, exp, error }
  function verify(code) {
    var body = normalize(code);
    if (!body) return { ok: false, error: '卡密为空' };
    var raw;
    try { raw = b32dec(body); } catch (e) { return { ok: false, error: '卡密格式不正确' }; }
    var dot = raw.lastIndexOf('.');
    if (dot < 1) return { ok: false, error: '卡密格式不正确' };
    var payload = raw.slice(0, dot), sig = raw.slice(dot + 1);
    var expect = hmacHex(payload).slice(0, 12);
    if (sig.toLowerCase() !== expect) return { ok: false, error: '卡密无效' };
    var parts = payload.split('|');
    var exp = parts[1] || '29991231';
    if (Number(exp) < Number(today())) return { ok: false, error: '卡密已过期（' + exp + '）' };
    var packs = [];
    (parts[0] || '').split('').forEach(function (ch) {
      if (PACK_CODE[ch]) packs.push(PACK_CODE[ch]);
    });
    if (!packs.length) return { ok: false, error: '卡密没有可用题库' };
    return { ok: true, packs: packs, exp: exp };
  }

  function today() {
    var d = new Date();
    return d.getFullYear() +
      ('0' + (d.getMonth() + 1)).slice(-2) +
      ('0' + d.getDate()).slice(-2);
  }

  function load() {
    try { return JSON.parse(localStorage.getItem(LS) || '{}'); } catch (e) { return {}; }
  }
  function save(obj) {
    try { localStorage.setItem(LS, JSON.stringify(obj)); } catch (e) { }
  }
  function activate(code) {
    var r = verify(code);
    if (!r.ok) return r;
    var cur = load();
    var packs = {};
    (cur.packs || []).forEach(function (p) { packs[p] = 1; });
    r.packs.forEach(function (p) { packs[p] = 1; });
    save({ packs: Object.keys(packs), exp: r.exp, code: String(code).toUpperCase(), ts: Date.now() });
    return r;
  }
  function unlocked() {
    var cur = load();
    var exp = cur.exp || '29991231';
    if (Number(exp) < Number(today())) return FREE.slice();
    return FREE.concat(cur.packs || []);
  }
  function isUnlocked(key) { return unlocked().indexOf(key) >= 0; }
  function reset() { save({}); }

  global.License = {
    verify: verify,
    activate: activate,
    isUnlocked: isUnlocked,
    unlocked: unlocked,
    reset: reset,
    info: function () { var c = load(); return { packs: c.packs || [], exp: c.exp || '', code: c.code || '' }; },
    FREE: FREE
  };
})(window);
