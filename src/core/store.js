(function (root) {
  'use strict';

  // localStorage vẫn là chỗ lưu chính (ghi đồng bộ, kịp cả lúc đóng tab).
  // Khoá nào vượt hạn mức (~5 MB) thì chuyển hẳn sang IndexedDB và ở lại đó, nên bản trong IndexedDB luôn là bản mới nhất.
  const over = new Map();
  let db;

  const run = (mode, action) => new Promise((resolve, reject) => {
    const tx = db.transaction('kv', mode);
    const request = action(tx.objectStore('kv'));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });

  async function open() {
    try {
      db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('taskPlanner', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('kv');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const [keys, values] = await Promise.all([run('readonly', (s) => s.getAllKeys()), run('readonly', (s) => s.getAll())]);
      keys.forEach((key, i) => over.set(key, values[i]));
    } catch (_) {
      db = null;
    }
  }

  const api = {
    ready: open(),
    onError: () => {},
    getItem: (key) => (over.has(key) ? over.get(key) : localStorage.getItem(key)),
    setItem(key, value) {
      if (!over.has(key)) {
        try { return localStorage.setItem(key, value); } catch (error) { if (!db) throw error; }
      }
      over.set(key, value);
      // Chỉ xoá bản localStorage sau khi IndexedDB đã ghi xong, để lúc nào cũng còn một bản.
      run('readwrite', (s) => s.put(value, key)).then(() => localStorage.removeItem(key)).catch(() => api.onError());
    },
    removeItem(key) {
      localStorage.removeItem(key);
      if (over.delete(key)) run('readwrite', (s) => s.delete(key)).catch(() => api.onError());
    },
    keys: () => [...new Set([...Object.keys(localStorage), ...over.keys()])]
  };

  root.TPStore = api;
})(self);
