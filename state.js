(function (root) {
  'use strict';

  const STORAGE_KEY = 'taskPlannerV7';
  const LEGACY_STORAGE_KEY = 'taskPlannerV6';
  const fields = ['project', 'deadline', 'team', 'sources', 'pasted', 'figmaUrl', 'figmaRaw', 'frames', 'reqs', 'matrix', 'questions', 'tasks', 'factors'];

  function defaultState() {
    return {
      version: 7,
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
    if (!data || typeof data !== 'object' || Array.isArray(data) || ![6, 7].includes(data.version)) throw new Error('File không phải dữ liệu Task Planner V6/V7');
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

  function parseStored(raw, source) {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      return { state: normalize(parsed), version: parsed.version, source };
    } catch (_) {
      return null;
    }
  }

  function load(currentRaw, legacyRaw) {
    const current = parseStored(currentRaw, 'current');
    if (current && current.version === 7) return { ...current, migrated: false, invalid: false };
    if (current && current.version === 6) return { ...current, migrated: true, invalid: false };
    const legacy = parseStored(legacyRaw, 'legacy');
    if (legacy) return { ...legacy, migrated: legacy.version === 6, invalid: false };
    return { state: defaultState(), source: 'default', migrated: false, invalid: Boolean(currentRaw || legacyRaw) };
  }

  function migrate(storage) {
    let currentRaw = null;
    let legacyRaw = null;
    try {
      currentRaw = storage.getItem(STORAGE_KEY);
      legacyRaw = storage.getItem(LEGACY_STORAGE_KEY);
    } catch (_) {}
    const loaded = load(currentRaw, legacyRaw);
    let storageKey = loaded.source === 'legacy' ? LEGACY_STORAGE_KEY : STORAGE_KEY;
    let notice = '';
    if (loaded.migrated) {
      const serialized = JSON.stringify(loaded.state);
      try {
        storage.setItem(STORAGE_KEY, serialized);
        if (storage.getItem(STORAGE_KEY) !== serialized) throw new Error('V7 readback mismatch');
        storageKey = STORAGE_KEY;
        notice = 'Đã nâng project V6 lên V7; bản V6 được giữ làm dự phòng.';
      } catch (_) {
        storageKey = loaded.source === 'legacy' ? LEGACY_STORAGE_KEY : STORAGE_KEY;
        notice = 'Không thể tạo bản V7 riêng; dữ liệu V6 vẫn mở tại vị trí cũ.';
      }
    }
    if (loaded.invalid) notice = 'Không đọc được state cũ; dữ liệu gốc chưa bị xóa.';
    return { ...loaded, storageKey, notice };
  }

  const api = { STORAGE_KEY, LEGACY_STORAGE_KEY, defaultState, normalize, load, migrate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TPState = api;
})(typeof self !== 'undefined' ? self : this);
