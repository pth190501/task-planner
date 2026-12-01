const assert = require('node:assert/strict');
const TPState = require('../state.js');
const TPExport = require('../export.js');
const { STORAGE_KEY, LEGACY_STORAGE_KEY } = TPState;

const v6 = {
  version: 6,
  project: 'Mobile App',
  deadline: '2026-12-07',
  team: 'Hai - UIKit',
  sources: [{ id: 'S1', name: 'URD.md', text: 'Yêu cầu', status: 'ok', size: 8 }],
  pasted: '',
  figmaUrl: 'https://www.figma.com/design/abc/App',
  figmaRaw: '[\"Login\"]',
  frames: [{ id: 'F1', name: 'Login', base: 'Login', page: 'App', states: [], nodeCount: 0 }],
  reqs: [{ id: 'R1', title: 'Đăng nhập', text: 'Dùng OTP', sourceId: 'S1', ref: 'URD.md' }],
  matrix: [{ reqId: 'R1', frameBase: 'Login', status: 'matched', score: 1, note: '', by: 'manual' }],
  questions: ['Xác nhận OTP'],
  tasks: [{ id: 'T1', title: 'Màn Login', type: 'screen-new', complexity: 'S', reqIds: ['R1'], frameBases: ['Login'], owner: 'Hai', days: 1, locked: true }],
  factors: { perState: 0.5 },
  figmaToken: 'must-not-enter-state'
};
const legacyRaw = JSON.stringify(v6);
const migrated = TPState.load(null, legacyRaw);
assert.equal(migrated.migrated, true);
assert.equal(migrated.source, 'legacy');
assert.equal(migrated.state.version, 7);
assert.equal(migrated.state.project, 'Mobile App');
assert.equal(migrated.state.sources[0].size, 8);
assert.equal(migrated.state.matrix[0].by, 'manual');
assert.equal(migrated.state.tasks[0].locked, true);
assert.equal(migrated.state.factors.perState, 0.5);
assert.equal(migrated.state.figmaToken, undefined);
assert.equal(TPExport.safeState(migrated.state).version, 7);
assert.equal(legacyRaw, JSON.stringify(v6));

function fakeStorage(initial, rejectCurrentWrite = false) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) {
      if (rejectCurrentWrite && key === STORAGE_KEY) throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' });
      values.set(key, String(value));
    }
  };
}

const copiedStorage = fakeStorage({ [LEGACY_STORAGE_KEY]: legacyRaw });
const copied = TPState.migrate(copiedStorage);
assert.equal(copied.storageKey, STORAGE_KEY);
assert.equal(JSON.parse(copiedStorage.getItem(STORAGE_KEY)).version, 7);
assert.equal(copiedStorage.getItem(LEGACY_STORAGE_KEY), legacyRaw);
assert.match(copied.notice, /bản V6 được giữ làm dự phòng/);

const quotaStorage = fakeStorage({ [LEGACY_STORAGE_KEY]: legacyRaw }, true);
const quotaFallback = TPState.migrate(quotaStorage);
assert.equal(quotaFallback.storageKey, LEGACY_STORAGE_KEY);
assert.equal(quotaFallback.state.version, 7);
assert.equal(quotaStorage.getItem(LEGACY_STORAGE_KEY), legacyRaw);
assert.match(quotaFallback.notice, /vẫn mở tại vị trí cũ/);

const v7Raw = JSON.stringify(migrated.state);
const current = TPState.load(v7Raw, legacyRaw);
assert.equal(current.source, 'current');
assert.equal(current.migrated, false);
assert.equal(current.state.version, 7);
assert.equal(current.state.sources[0].name, 'URD.md');

const fallback = TPState.load('{invalid v7', legacyRaw);
assert.equal(fallback.source, 'legacy');
assert.equal(fallback.migrated, true);
assert.equal(fallback.state.project, 'Mobile App');

const empty = TPState.load('bad current', 'bad legacy');
assert.equal(empty.state.version, 7);
assert.equal(empty.invalid, true);
assert.equal(empty.state.sources.length, 0);
assert.throws(() => TPState.normalize({ version: 5 }));

console.log('state ok');
