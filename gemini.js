/*
 * gemini.js — إعداد قراءة الفاتورة بالكاميرا (دفتر الشغل)
 * المفتاح بيتحقن من بيئة البناء زي activation.js. الملف ده مسلَّم بالـplaceholder.
 */
window.DAFTAR_GEMINI = {
  key: 'INJECT_GEMINI_KEY_AT_BUILD_TIME',
  model: 'gemini-3.5-flash-lite',
  endpoint: 'https://generativelanguage.googleapis.com/v1beta/models/',
  ready: function () {
    return typeof this.key === 'string' && this.key.length > 0 && this.key.indexOf('INJECT_') !== 0;
  }
};
