(function (root) {
  'use strict';

  const STORAGE_KEY = 'taskPlannerV8';
  const LEGACY_STORAGE_KEY = 'taskPlannerV7';
  const OLDEST_STORAGE_KEY = 'taskPlannerV6';
  const fields = ['project', 'deadline', 'team', 'sources', 'pasted', 'figmaUrl', 'figmaRaw', 'frames', 'reqs', 'matrix', 'questions', 'tasks', 'factors'];

  function defaultState() {
    return {
      version: 8,
      project: '',
      deadline: '',
      team: '',
      sources: [],
      pasted: '',
      figmaUrl: '',
      figmaRaw: '',
      frames: [],
      reqs: [],
      matrix: [],
      questions: [],
      tasks: [],
      factors: {}
    };
  }

  function normalize(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data) || ![6, 7, 8].includes(data.version)) throw new Error('File không phải dữ liệu Task Planner V6/V7/V8');
    const state = defaultState();
    fields.forEach((key) => {
      if (Object.prototype.hasOwnProperty.call(data, key)) state[key] = data[key];
    });
    ['project', 'deadline', 'team', 'pasted', 'figmaUrl', 'figmaRaw'].forEach((key) => {
      if (typeof state[key] !== 'string') state[key] = '';
    });
    ['sources', 'frames', 'reqs', 'matrix', 'tasks'].forEach((key) => {
      state[key] = Array.isArray(state[key]) ? state[key].filter((item) => item && typeof item === 'object' && !Array.isArray(item)) : [];
    });
    state.questions = Array.isArray(state.questions) ? state.questions.filter((item) => typeof item === 'string') : [];
    if (!state.factors || typeof state.factors !== 'object' || Array.isArray(state.factors)) state.factors = {};
    return state;
  }

  function parseStored(raw, source, sourceKey) {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      return { state: normalize(parsed), version: parsed.version, source, sourceKey };
    } catch (_) {
      return null;
    }
  }

  function load(currentRaw, legacyV7Raw, legacyV6Raw) {
    const current = parseStored(currentRaw, 'current', STORAGE_KEY);
    if (current) return { ...current, migrated: current.version !== 8, invalid: false };
    const legacyV7 = parseStored(legacyV7Raw, 'v7', LEGACY_STORAGE_KEY);
    if (legacyV7) return { ...legacyV7, migrated: true, invalid: false };
    const legacyV6 = parseStored(legacyV6Raw, 'v6', OLDEST_STORAGE_KEY);
    if (legacyV6) return { ...legacyV6, migrated: true, invalid: false };
    return { state: defaultState(), source: 'default', sourceKey: null, migrated: false, invalid: Boolean(currentRaw || legacyV7Raw || legacyV6Raw) };
  }

  function migrate(storage) {
    let currentRaw = null;
    let legacyV7Raw = null;
    let legacyV6Raw = null;
    try {
      currentRaw = storage.getItem(STORAGE_KEY);
      legacyV7Raw = storage.getItem(LEGACY_STORAGE_KEY);
      legacyV6Raw = storage.getItem(OLDEST_STORAGE_KEY);
    } catch (_) {}
    const loaded = load(currentRaw, legacyV7Raw, legacyV6Raw);
    let storageKey = loaded.sourceKey || STORAGE_KEY;
    let fallbackKeys = [LEGACY_STORAGE_KEY, OLDEST_STORAGE_KEY].filter((key) => {
      const raw = key === LEGACY_STORAGE_KEY ? legacyV7Raw : legacyV6Raw;
      return Boolean(parseStored(raw, 'backup', key));
    });
    let notice = '';
    if (loaded.migrated) {
      const serialized = JSON.stringify(loaded.state);
      try {
        storage.setItem(STORAGE_KEY, serialized);
        if (storage.getItem(STORAGE_KEY) !== serialized) throw new Error('V8 readback mismatch');
        storageKey = STORAGE_KEY;
        notice = loaded.version === 8
          ? 'Đã khôi phục project V8 về khóa chính; bản ở khóa cũ được giữ làm dự phòng.'
          : `Đã nâng project V${loaded.version} lên V8; bản V${loaded.version} được giữ làm dự phòng.`;
      } catch (_) {
        storageKey = loaded.sourceKey || STORAGE_KEY;
        fallbackKeys = fallbackKeys.filter((key) => key !== storageKey);
        notice = `Không thể tạo bản V8 riêng; dữ liệu V${loaded.version} vẫn mở tại khóa cũ.`;
      }
    }
    if (loaded.invalid) notice = 'Không đọc được state cũ; dữ liệu gốc chưa bị xóa.';
    if (storageKey !== STORAGE_KEY && !fallbackKeys.includes(storageKey)) fallbackKeys.unshift(storageKey);
    return { ...loaded, storageKey, fallbackKeys: fallbackKeys.filter((key) => key !== storageKey), notice };
  }

  const api = { STORAGE_KEY, LEGACY_STORAGE_KEY, OLDEST_STORAGE_KEY, defaultState, normalize, load, migrate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TPState = api;
})(typeof self !== 'undefined' ? self : this);
