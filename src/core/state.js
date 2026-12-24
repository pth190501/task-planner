(function (root) {
  'use strict';

  const STORAGE_KEY = 'taskPlannerV9:';
  const uid = () => crypto.randomUUID();
  const LEGACY_STORAGE_KEY = 'taskPlannerV7';
  const OLDEST_STORAGE_KEY = 'taskPlannerV6';
  const fields = ['project', 'deadline', 'team', 'sources', 'pasted', 'figmaUrl', 'figmaRaw', 'frames', 'reqs', 'matrix', 'questions', 'tasks', 'factors'];

  function defaultState() {
    return {
      version: 9, projectId: uid(), revision: 0, nextReq: 1, nextFile: 1, nextDesign: 1, archivedLinks: [], generatedQuestions: [],
      figmaSources: [], unassigned: [], agents: [], history: [], rules: [], cases: [], runs: [], ba: [],
      adjustments: {}, assignments: {}, calendar: {}, retired: [],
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
    if (!data || typeof data !== 'object' || Array.isArray(data) || ![6, 7, 8, 9].includes(data.version)) throw new Error('File không phải dữ liệu Task Planner V6/V7/V8/V9');
    const state = defaultState();
    if (data.version === 9) {
      for (const key of Object.keys(state)) {
        if (Array.isArray(state[key]) ? Array.isArray(data[key]) :
          data[key] != null && typeof data[key] === typeof state[key] && !Array.isArray(data[key])) state[key] = data[key];
      }
    }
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
    if (!state.figmaSources.length && (state.figmaUrl || state.figmaRaw)) {
      state.figmaSources.push({ id: 'F1', url: state.figmaUrl, raw: state.figmaRaw, label: 'Figma 1' });
    }
    if (!state.ba.length) state.ba = state.questions.map(text => ({ id: uid(), text, status: 'Mở' }));
    for (const a of state.agents) if (!Array.isArray(a?.sources)) throw Error('Agent thiếu phạm vi nguồn');
    for (const d of state.figmaSources) {
      if (!d?.id || (d.raw && typeof d.raw !== 'string')) throw Error('Nguồn thiết kế không hợp lệ');
    }
    state.nextFile = Math.max(state.nextFile,...state.sources.map(s => (Number(String(s.id).slice(1)) || 0)+1));
    state.nextDesign = Math.max(state.nextDesign,...state.figmaSources.map(s => (Number(String(s.id).slice(1)) || 0)+1));
    state.nextReq = Math.max(state.nextReq, ...state.reqs.map(r => (Number(String(r.id).slice(1)) || 0) + 1));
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
    if (current) return { ...current, migrated: current.version !== 9, invalid: false };
    const legacyV7 = parseStored(legacyV7Raw, 'v7', LEGACY_STORAGE_KEY);
    if (legacyV7) return { ...legacyV7, migrated: true, invalid: false };
    const legacyV6 = parseStored(legacyV6Raw, 'v6', OLDEST_STORAGE_KEY);
    if (legacyV6) return { ...legacyV6, migrated: true, invalid: false };
    return { state: defaultState(), source: 'default', sourceKey: null, migrated: false, invalid: Boolean(currentRaw || legacyV7Raw || legacyV6Raw) };
  }

  function migrate(storage) {
    const read = key => {
      try { return storage.getItem(key); } catch (_) { return null; }
    };
    const active = read(STORAGE_KEY + 'active');
    const loaded = load((active && read(STORAGE_KEY + active)) || read('taskPlannerV8'),
      read(LEGACY_STORAGE_KEY), read(OLDEST_STORAGE_KEY));
    return { ...loaded, storageKey: STORAGE_KEY + loaded.state.projectId,
      notice: loaded.invalid ? 'Không đọc được bản cũ, bản gốc vẫn được giữ.'
        : loaded.migrated ? 'Đã mở bản sao V9. Dữ liệu cũ vẫn được giữ.' : '' };
  }

  const api = { STORAGE_KEY, LEGACY_STORAGE_KEY, OLDEST_STORAGE_KEY, defaultState, normalize, load, migrate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TPState = api;
})(typeof self !== 'undefined' ? self : this);
