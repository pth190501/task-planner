(function (root) {
  'use strict';

  const stopwords = new Set('man hinh trang chuc nang tinh screen page view the a cua va cho cac nguoi dung user'.split(' '));
  const synonyms = [
    ['dang nhap', 'login'], ['sign in', 'login'], ['signin', 'login'], ['login', 'login'],
    ['dang ky', 'register'], ['sign up', 'register'], ['signup', 'register'], ['register', 'register'],
    ['trang chu', 'home'], ['home', 'home'],
    ['cai dat', 'settings'], ['settings', 'settings'], ['setting', 'settings'],
    ['thong bao', 'notification'], ['notifications', 'notification'], ['notification', 'notification'],
    ['tim kiem', 'search'], ['search', 'search'],
    ['ho so', 'profile'], ['tai khoan', 'profile'], ['profile', 'profile'], ['account', 'profile'],
    ['thanh toan', 'payment'], ['payment', 'payment'], ['checkout', 'payment'],
    ['lich su', 'history'], ['history', 'history'],
    ['chi tiet', 'detail'], ['details', 'detail'], ['detail', 'detail'],
    ['danh sach', 'list'], ['list', 'list'],
    ['gio hang', 'cart'], ['cart', 'cart']
  ];

  function norm(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, 'd')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function canonicalText(value) {
    let text = norm(value);
    synonyms.forEach(([phrase, replacement]) => {
      text = text.replace(new RegExp(`(^| )${phrase}(?= |$)`, 'g'), `$1${replacement}`);
    });
    return text;
  }

  function tokens(value) {
    return canonicalText(value).split(' ').filter((token) => token && !stopwords.has(token));
  }

  function score(a, b) {
    const left = canonicalText(a);
    const right = canonicalText(b);
    const leftTokens = new Set(tokens(left));
    const rightTokens = new Set(tokens(right));
    const union = new Set([...leftTokens, ...rightTokens]);
    if (!union.size) return 0;
    let intersection = 0;
    leftTokens.forEach((token) => { if (rightTokens.has(token)) intersection += 1; });
    let result = intersection / union.size;
    const shorter = left.length <= right.length ? left : right;
    const longer = left.length <= right.length ? right : left;
    if (shorter.length >= 4 && longer.includes(shorter)) result = Math.max(result, 0.6);
    return result;
  }

  function pairScore(req, screen) {
    const names = [screen.title || screen.base, ...(Array.isArray(screen.states) ? screen.states.map((state) => `${screen.base} ${state}`) : [])];
    const title = String(req.title || '');
    const text = String(req.text || '').slice(0, 200);
    return names.reduce((best, name) => Math.max(best, score(title, name), 0.8 * score(text, name)), 0);
  }

  function run(reqs, screens, prevMatrix) {
    const requirements = Array.isArray(reqs) ? reqs : [];
    const figmaScreens = Array.isArray(screens) ? screens : [];
    const previous = Array.isArray(prevMatrix) ? prevMatrix : [];
    const reqIds = new Set(requirements.map((req) => req.id));
    const locked = new Map();
    previous.forEach((row) => {
      if ((row.by === 'manual' || row.by === 'ai') && reqIds.has(row.reqId)) {
        if (!locked.has(row.reqId)) locked.set(row.reqId, []);
        locked.get(row.reqId).push({ ...row });
      }
    });

    const pairs = [];
    requirements.forEach((req, reqIndex) => {
      if (locked.has(req.id)) return;
      figmaScreens.forEach((screen, screenIndex) => {
        const value = pairScore(req, screen);
        if (value >= 0.3) pairs.push({ req, reqIndex, screen, screenIndex, score: value });
      });
    });
    pairs.sort((a, b) => b.score - a.score || a.reqIndex - b.reqIndex || a.screenIndex - b.screenIndex);

    const localRows = new Map();
    const matchedScreens = new Set();
    pairs.forEach((pair) => {
      const matches = localRows.get(pair.req.id) || [];
      if (matches.length && pair.score < 0.99) return;
      const action = s => norm(s).match(/^(gui|xem|xoa|sua|them|tao|huy)\b/)?.[1];
      const a = action(pair.req.title);
      const b = action(pair.screen.title || pair.screen.base);
      if (a && b && a !== b) return;
      localRows.set(pair.req.id,matches);
      const rounded = Math.round(pair.score * 100) / 100;
      matches.push({
        reqId: pair.req.id,
        frameBase: pair.screen.base,
        status: pair.score >= 0.5 ? 'matched' : 'weak',
        score: rounded,
        note: '',
        by: 'local'
      });
      matchedScreens.add(pair.screenIndex);
    });

    const matrix = requirements.flatMap((req) => {
      if (locked.has(req.id)) return locked.get(req.id);
      if (localRows.has(req.id)) return localRows.get(req.id);
      return { reqId: req.id, frameBase: null, status: 'doc-only', score: 0, note: '', by: 'local' };
    });
    Array.from(locked.values()).flat().forEach((row) => {
      const screenIndex = figmaScreens.findIndex((screen) => screen.base === row.frameBase);
      if (screenIndex !== -1) matchedScreens.add(screenIndex);
    });
    figmaScreens.forEach((screen, index) => {
      if (!matchedScreens.has(index)) matrix.push({ reqId: null, frameBase: screen.base, status: 'figma-only', score: 0, note: '', by: 'local' });
    });

    const questions = [];
    const seenQuestions = new Set();
    const addQuestion = (question) => {
      if (question && !seenQuestions.has(question)) {
        seenQuestions.add(question);
        questions.push(question);
      }
    };
    let stateQuestions = 0;
    requirements.forEach((req) => {
      const row = matrix.find((item) => item.reqId === req.id);
      if (!row) return;
      if (row.status === 'doc-only') addQuestion(`"${req.title}" (${req.ref || 'không rõ nguồn'}) chưa có màn Figma — cần thiết kế UI hay chỉ xử lý logic?`);
      if (row.status === 'weak') addQuestion(`"${req.title}" có phải là màn "${row.frameBase}" trên Figma không?`);
      if (['matched', 'weak'].includes(row.status)) {
        const screen = figmaScreens.find((item) => item.base === row.frameBase);
        if (screen && (!Array.isArray(screen.states) || screen.states.length === 0) && stateQuestions < 5) {
          const question = `Màn "${screen.base}" chưa có trạng thái lỗi/trống/đang tải trên Figma — dùng mẫu chung hay cần thiết kế?`;
          if (!seenQuestions.has(question)) {
            addQuestion(question);
            stateQuestions += 1;
          }
        }
      }
    });
    matrix.filter((row) => row.status === 'figma-only').forEach((row) => {
      addQuestion(`Màn "${row.frameBase}" có trên Figma nhưng không thấy trong tài liệu — có thuộc phạm vi lần này không?`);
    });
    return { matrix, questions };
  }

  const api = { run, score };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TPCompare = api;
})(typeof self !== 'undefined' ? self : this);
