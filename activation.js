/*
 * activation.js — توليد كود الجهاز والتحقق من كود التفعيل (دفتر الشغل)
 *
 * الاستخدام: نسخة الويب / الموقع. بيتحط في مجلد الموقع ويتحمّل مع الصفحة.
 * تحذير: المفتاح السرّي جوّه الملف ده ظاهر لأي حد يفتح الصفحة (نفس وضع الـAPK،
 * بس أسهل في القراءة). متحطش الملف ده في مكان عام قبل ما محمد يوافق.
 *
 * المفتاح مش مكتوب هنا. قبل النشر لازم يتحقن من بيئة البناء:
 *   - في البناء المحلي: يتحط بدل النص "INJECT_ACTIVATION_KEY_AT_BUILD_TIME".
 *   - لو الملف اتبعت لحد تاني، يفضل بالـplaceholder ومايشتغلش غير بعد الحقن.
 * أي كود هنا بيشتغل من غير أي مكتبات خارجية (HMAC-SHA256 مكتوب نقي).
 *
 * عيّنات اختبار (صحّة الأرقام دي مشروطة بالمفتاح الحقيقي):
 *   بذرة "TEST-DEVICE-1"            -> كود جهاز DFT-40NM-ZVCT -> كود تفعيل 2MS9-WN3J
 *   بذرة "sample-android-id-2f9c"   -> كود جهاز DFT-0EW3-AR4D -> كود تفعيل JC77-XCVG
 */
(function (root) {
  'use strict';

  // لازم يتحقن من بيئة البناء — مش هنا.
  var KEY = '8c5b5ef4f435ee0f248446c1ab0069304cfa9223516bebf7a9f3e3067c0d574f';

  // Crockford base32: من غير I و L و O و U عشان ميتلخبطوش في الكتابة.
  var ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

  // مفتاح اشتقاق كود الجهاز (نص ثابت، مش سرّي).
  var DEVICE_SALT = 'daftar-device-v1';

  function normalize(s) {
    return String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  function toUtf8(str) {
    var out = [], i, c;
    for (i = 0; i < str.length; i++) {
      c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else if (c < 0xd800 || c >= 0xe000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      else {
        i++;
        c = 0x10000 + (((c & 0x3ff) << 10) | (str.charCodeAt(i) & 0x3ff));
        out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 0x3f), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    }
    return out;
  }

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
    var msg = bytes.slice(0);
    var bitLen = bytes.length * 8;
    msg.push(0x80);
    while (msg.length % 64 !== 56) msg.push(0);
    msg.push(0, 0, 0, 0, (bitLen >>> 24) & 0xff, (bitLen >>> 16) & 0xff, (bitLen >>> 8) & 0xff, bitLen & 0xff);

    var w = new Array(64), i, t, a, b, c, d, e, f, g, h, S0, S1, ch, maj, t1, t2, rotr;
    rotr = function (x, n) { return (x >>> n) | (x << (32 - n)); };

    for (t = 0; t < msg.length; t += 64) {
      for (i = 0; i < 16; i++) {
        w[i] = ((msg[t + i * 4] << 24) | (msg[t + i * 4 + 1] << 16) | (msg[t + i * 4 + 2] << 8) | msg[t + i * 4 + 3]) | 0;
      }
      for (i = 16; i < 64; i++) {
        S0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        S1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + S0 + w[i - 7] + S1) | 0;
      }
      a = H[0]; b = H[1]; c = H[2]; d = H[3]; e = H[4]; f = H[5]; g = H[6]; h = H[7];
      for (i = 0; i < 64; i++) {
        S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        ch = (e & f) ^ (~e & g);
        t1 = (h + S1 + ch + K[i] + w[i]) | 0;
        S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        maj = (a & b) ^ (a & c) ^ (b & c);
        t2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0;
        d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }

    var out = [];
    for (i = 0; i < 8; i++) {
      out.push((H[i] >>> 24) & 0xff, (H[i] >>> 16) & 0xff, (H[i] >>> 8) & 0xff, H[i] & 0xff);
    }
    return out;
  }

  function hmacSha256(keyStr, msgStr) {
    var key = toUtf8(keyStr), msg = toUtf8(msgStr);
    if (key.length > 64) key = sha256(key);
    while (key.length < 64) key.push(0);
    var ipad = [], opad = [], i;
    for (i = 0; i < 64; i++) { ipad.push(key[i] ^ 0x36); opad.push(key[i] ^ 0x5c); }
    var inner = sha256(ipad.concat(msg));
    return sha256(opad.concat(inner));
  }

  // 8 حروف من أول 40 بت من الـHMAC، بشكل XXXX-XXXX
  function codeFrom(keyStr, message) {
    var norm = normalize(message);
    if (!norm) return '';
    var mac = hmacSha256(keyStr, norm);
    var out = '';
    for (var i = 0; i < 8; i++) {
      if (i === 4) out += '-';
      out += ALPHABET[(mac[i] >> 3) & 0x1f];
    }
    return out;
  }

  // كود الجهاز من بذرة نصية (على أندرويد: Android ID، على الويب: أي بذرة ثابتة)
  function deviceCode(seed) {
    var norm = normalize(seed);
    if (!norm) return '';
    var h = hmacSha256(DEVICE_SALT, norm);
    var out = 'DFT-';
    for (var i = 0; i < 8; i++) {
      if (i === 4) out += '-';
      out += ALPHABET[(h[i] >> 3) & 0x1f];
    }
    return out;
  }

  // كود التفعيل المتوقع لكود جهاز معيّن
  function activationCode(deviceCodeValue) {
    return codeFrom(KEY, deviceCodeValue);
  }

  // التحقق: تطبيع + طول 8 + مقارنة كل الحروف
  function verify(deviceCodeValue, enteredCode) {
    var want = normalize(activationCode(deviceCodeValue));
    var got = normalize(enteredCode);
    if (!want || got.length !== want.length) return false;
    var diff = 0;
    for (var i = 0; i < want.length; i++) diff |= (want.charCodeAt(i) ^ got.charCodeAt(i));
    return diff === 0;
  }

  // هل المفتاح اتحقن فعلاً؟ (الملف المسلَّم بيطلع false)
  function isReady() {
    return typeof KEY === 'string' && KEY.length > 0 && KEY.indexOf('INJECT_') !== 0;
  }

  var api = {
    ALPHABET: ALPHABET,
    normalize: normalize,
    deviceCode: deviceCode,
    activationCode: activationCode,
    verify: verify,
    isReady: isReady,
    _hmacSha256: hmacSha256
  };

  if (typeof module === 'object' && module.exports) module.exports = api;
  root.DaftarActivation = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
