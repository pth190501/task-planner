const assert = require('node:assert/strict');
const TPState = require('../state.js');
const TPExport = require('../export.js');
const { STORAGE_KEY, LEGACY_STORAGE_KEY, OLDEST_STORAGE_KEY } = TPState;

const v6 = {
  version: 6,
  project: 'Mobile App',
  deadline: '2026-12-07',
  team: 'Hai - UIKit',
  sources: [{ id: 'S1', name: 'URD.md', text: 'Yêu cầu', status: 'ok', size: 8 }],
  pasted: '',
  figmaUrl: 'https://www.figma.com/design/abc/App',
  figmaRaw: '["Login"]',
  frames: [{ id: 'F1', name: 'Login', base: 'Login', page: 'App', states: [], nodeCount: 0 }],
  reqs: [{ id: 'R1', title: 'Đăng nhập', text: 'Dùng OTP', sourceId: 'S1', ref: 'URD.md' }],
  matrix: [{ reqId: 'R1', frameBase: 'Login', status: 'matched', score: 1, note: '', by: 'manual' }],
  questions: ['Xác nhận OTP'],
  tasks: [{ id: 'T1', title: 'Màn Login', type: 'screen-new', complexity: 'S', reqIds: ['R1'], frameBases: ['Login'], owner: 'Hai', days: 1, locked: true }],
  factors: { perState: 0.5 },
  figmaToken: 'must-not-enter-state'
};
const v6Raw = JSON.stringify(v6);
const v7 = { ...v6, version: 7 };
const v7Raw = JSON.stringify(v7);
const migratedV6 = TPState.normalize(v6);
assert.equal(migratedV6.version, 8);
assert.equal(migratedV6.project, 'Mobile App');
assert.equal(migratedV6.sources[0].size, 8);
assert.equal(migratedV6.matrix[0].by, 'manual');
assert.equal(migratedV6.tasks[0].locked, true);
assert.equal(migratedV6.factors.perState, 0.5);
assert.equal(migratedV6.figmaToken, undefined);
assert.equal(TPState.normalize(v7).version, 8);
const v7WithDependencies = { ...v7, tasks: [{ ...v7.tasks[0], dependsOn: ['T2'] }] };
assert.deepEqual(TPState.normalize(v7WithDependencies).tasks[0].dependsOn, ['T2']);
assert.equal(TPExport.safeState(migratedV6).version, 8);

function fakeStorage(initial, rejectCurrentWrite = false) {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) {
      if (rejectCurrentWrite && key === STORAGE_KEY) throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' });
      values.set(key, String(value));
    }
  };
}

const copiedStorage = fakeStorage({ [LEGACY_STORAGE_KEY]: v7Raw, [OLDEST_STORAGE_KEY]: v6Raw });
const copied = TPState.migrate(copiedStorage);
assert.equal(copied.storageKey, STORAGE_KEY);
assert.equal(JSON.parse(copiedStorage.getItem(STORAGE_KEY)).version, 8);
assert.equal(copiedStorage.getItem(LEGACY_STORAGE_KEY), v7Raw);
assert.equal(copiedStorage.getItem(OLDEST_STORAGE_KEY), v6Raw);
assert.match(copied.notice, /bản V7 được giữ làm dự phòng/);

const v8LegacyRaw = JSON.stringify(migratedV6);
const recoveredStorage = fakeStorage({ [LEGACY_STORAGE_KEY]: v8LegacyRaw });
const recovered = TPState.migrate(recoveredStorage);
assert.equal(recovered.storageKey, STORAGE_KEY);
assert.equal(JSON.parse(recoveredStorage.getItem(STORAGE_KEY)).version, 8);
assert.equal(recoveredStorage.getItem(LEGACY_STORAGE_KEY), v8LegacyRaw);
assert.match(recovered.notice, /khôi phục project V8/);

const quotaStorage = fakeStorage({ [LEGACY_STORAGE_KEY]: v7Raw, [OLDEST_STORAGE_KEY]: v6Raw }, true);
const quotaFallback = TPState.migrate(quotaStorage);
assert.equal(quotaFallback.storageKey, LEGACY_STORAGE_KEY);
assert.equal(quotaFallback.state.version, 8);
assert.equal(quotaStorage.getItem(LEGACY_STORAGE_KEY), v7Raw);

const v8Raw = JSON.stringify(migratedV6);
const current = TPState.load(v8Raw, v7Raw, v6Raw);
assert.equal(current.source, 'current');
assert.equal(current.migrated, false);
assert.equal(current.state.version, 8);
assert.equal(current.state.sources[0].name, 'URD.md');

const fallback = TPState.load('{invalid v8', v7Raw, v6Raw);
assert.equal(fallback.source, 'v7');
assert.equal(fallback.migrated, true);
assert.equal(fallback.state.project, 'Mobile App');

const empty = TPState.load('bad current', 'bad v7', 'bad v6');
assert.equal(empty.state.version, 8);
assert.equal(empty.invalid, true);
assert.equal(empty.state.sources.length, 0);
assert.throws(() => TPState.normalize({ version: 5 }));

console.log('state ok');
