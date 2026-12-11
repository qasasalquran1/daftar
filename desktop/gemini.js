/*
 * gemini.js — إعداد قراءة الفاتورة بالكاميرا (دفتر الشغل)
 * البرنامج بينادي على Cloudflare Worker، والمفتاح محفوظ جوه الـWorker بس.
 */
window.DAFTAR_GEMINI = {
  worker: 'https://daftar-scan.chatdemo-adam.workers.dev',
  ready: function () {
    return typeof this.worker === 'string' && this.worker.length > 8 && this.worker.indexOf('INJECT_') !== 0;
  }
};
