/*
 * gemini.js — إعداد قراءة الفاتورة بالكاميرا (دفتر الشغل)
 * البرنامج بينادي على Cloudflare Worker، والمفتاح محفوظ جوه الـWorker بس.
 */
window.DAFTAR_GEMINI = {
  worker: 'INJECT_SCAN_WORKER_URL',
  ready: function () {
    return typeof this.worker === 'string' && this.worker.length > 8 && this.worker.indexOf('INJECT_') !== 0;
  }
};
