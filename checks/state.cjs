const assert = require('node:assert/strict');
const TPState = require('../src/core/state.js');
const TPExport = require('../src/modules/export/export.js');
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
assert.equal(migratedV6.version, 9);
assert.equal(migratedV6.project, 'Mobile App');
assert.equal(migratedV6.sources[0].size, 8);
assert.equal(migratedV6.matrix[0].by, 'manual');
assert.equal(migratedV6.tasks[0].locked, true);
assert.equal(migratedV6.factors.perState, 0.5);
assert.equal(migratedV6.figmaToken, undefined);
assert.equal(TPState.normalize(v7).version, 9);
const v7WithDependencies = { ...v7, tasks: [{ ...v7.tasks[0], dependsOn: ['T2'] }] };
assert.deepEqual(TPState.normalize(v7WithDependencies).tasks[0].dependsOn, ['T2']);
assert.equal(TPExport.safeState(migratedV6).version, 9);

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
assert.equal(copied.storageKey, STORAGE_KEY+copied.state.projectId);
assert.equal(copied.state.version,9);
assert.equal(copiedStorage.getItem(LEGACY_STORAGE_KEY), v7Raw);
assert.equal(copiedStorage.getItem(OLDEST_STORAGE_KEY), v6Raw);
assert.match(copied.notice,/giữ/);
const v8Raw = JSON.stringify({...v7WithDependencies,version:8});
const storage = fakeStorage({taskPlannerV8:v8Raw,[LEGACY_STORAGE_KEY]:v7Raw});
const recovered = TPState.migrate(storage);
assert.equal(recovered.version,8);
assert.equal(recovered.state.version,9);
assert.deepEqual(recovered.state.tasks,v7WithDependencies.tasks);
assert.equal(recovered.state.figmaSources[0].raw,v6.figmaRaw);
assert.equal(recovered.state.ba[0].text,v6.questions[0]);
assert.equal(storage.getItem('taskPlannerV8'),v8Raw);
const current = TPState.load(JSON.stringify(recovered.state),v7Raw,v6Raw);
assert.equal(current.migrated,false);
assert.equal(current.state.projectId,recovered.state.projectId);
assert.deepEqual(current.state.tasks,recovered.state.tasks);

const fallback = TPState.load('{invalid v8', v7Raw, v6Raw);
assert.equal(fallback.source, 'v7');
assert.equal(fallback.migrated, true);
assert.equal(fallback.state.project, 'Mobile App');

const empty = TPState.load('bad current', 'bad v7', 'bad v6');
assert.equal(empty.state.version, 9);
assert.equal(empty.invalid, true);
assert.equal(empty.state.sources.length, 0);
assert.throws(() => TPState.normalize({ version: 5 }));

console.log('state ok');
