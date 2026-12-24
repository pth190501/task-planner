const assert = require('node:assert/strict');
const TPExport = require('../src/modules/export/export.js');

const state = {
  version: 6,
  project: 'Mobile App',
  deadline: '2026-12-07',
  figmaUrl: 'https://www.figma.com/design/abc/Home',
  sources: [{ id: 'S1', name: 'URD.pdf', status: 'ok' }],
  reqs: [{ id: 'R1', title: 'Đăng nhập', text: 'Người dùng đăng nhập.', ref: 'URD.pdf · trang 1' }],
  frames: [{ id: 'F1', name: 'Login / Default', base: 'Login', page: 'Main', states: ['Default'], nodeCount: 1 }],
  matrix: [{ reqId: 'R1', frameBase: 'Login', status: 'matched', score: 0.8, note: '' }],
  questions: ['Có cần hỗ trợ đăng nhập bằng OTP không?'],
  tasks: [
    { id: 'T1', title: 'Màn Login', type: 'screen-new', complexity: 'S', owner: 'Hải', days: 1.5, risk: 'Low', model: 'Haiku', effort: 'LOW', est: { o: 0.7, m: 1, p: 1.6 }, reqIds: ['R1'], frameBases: ['Login'], dependsOn: [] },
    { id: 'T2', title: 'Ghép nối & kiểm thử', type: 'integration', complexity: 'S', owner: 'An', days: 1, risk: 'Low', model: 'Haiku', effort: 'LOW', est: { o: 1, m: 1, p: 1 }, reqIds: [], frameBases: [], dependsOn: ['T1'] },
    { id: 'T3', title: 'Chờ xác nhận: Home', type: 'pending', complexity: 'S', days: 0, reqIds: [], frameBases: ['Home'] }
  ]
};
const summary = { total: 2.5, buffer: 0.5, verdict: 'Kịp', byOwner: { Hải: 1.5, An: 1 } };
const schedule = { duration: 2.5, path: ['T1', 'T2'], items: [{ id: 'T1', slack: 0, critical: true }, { id: 'T2', slack: 0, critical: true }], error: '' };
const md = TPExport.markdown(state, summary, '2026-12-01', schedule);
assert.ok(md.includes('## Câu hỏi'));
assert.ok(md.includes('Ngày: 2026-12-01'));
assert.ok(md.includes('URD.pdf · trang 1'));
assert.ok(md.includes('Node F1'));
assert.ok(md.includes('O/M/P · PERT · Buffer'));
assert.ok(md.includes('PERT 1,05'));
assert.ok(md.includes('Đường găng: T1 → T2'));
assert.ok(md.includes('| T2 | Ghép nối & kiểm thử | T1 |'));
assert.equal(md.split('\n').filter((line) => line.startsWith('| T')).length, state.tasks.length);

const files = TPExport.handoffFiles(state, summary, '2026-12-01', schedule);
assert.ok(files['PLAN.md']);
assert.ok(files['LOG.md']);
assert.equal(Object.keys(files).filter((name) => /^TASK-T\d+\.md$/.test(name)).length, 2);
const planTaskRows = files['PLAN.md'].split('\n').filter((line) => /^\| T\d+ \|/.test(line));
assert.equal(planTaskRows.length, 2);
const taskIds = state.tasks.filter((task) => task.type !== 'pending').map((task) => task.id);
assert.equal(new Set(taskIds).size, taskIds.length);
const integrationRow = planTaskRows.find((line) => line.includes('Ghép nối & kiểm thử'));
const dependencies = integrationRow.split('|')[3].split(',').map((id) => id.trim()).filter(Boolean);
assert.ok(dependencies.length > 0 && dependencies.every((id) => taskIds.includes(id)));
assert.ok(files['TASK-T1.md'].includes('page: Main'));
assert.ok(files['TASK-T1.md'].includes('node: F1'));
assert.ok(files['TASK-T1.md'].includes('URD.pdf · trang 1'));
assert.ok(files['TASK-T2.md'].includes('## Phụ thuộc\n- T1'));
assert.ok(files['TASK-T1.md'].includes('PERT trung bình: 1,05'));
['Mục tiêu', 'Yêu cầu gốc', 'Màn Figma', 'Estimate', 'Được chạm', 'Dừng và ghi LOG', 'Xong khi'].forEach((section) => {
  assert.ok(files['TASK-T1.md'].includes(section));
});
assert.ok(Object.values(files).every((content) => !content.includes('figmaToken')));

const prompt = TPExport.aiPrompt(state);
assert.ok(prompt.includes('"matrix"'));
assert.ok(prompt.includes('R1'));
const manyReqs = Array.from({ length: 220 }, (_, index) => ({ id: 'R' + index, title: 'Requirement ' + index, ref: 'URD', text: 'x'.repeat(300) }));
const longPrompt = TPExport.aiPrompt({ ...state, reqs: manyReqs });
assert.deepEqual(JSON.parse(longPrompt).reqs,manyReqs);

const fence = String.fromCharCode(96).repeat(3);
const ai = TPExport.applyAi(state, fence + 'json\n{"matrix":[{"reqId":"R1","frameBase":"Login","status":"matched","note":"ổn"}],"tasks":[{"title":"Màn Login","type":"screen-new","complexity":"M","reqIds":["R1"],"frameBases":["Login"],"note":""}],"questions":["Xác nhận?"]}\n' + fence);
assert.equal(ai.matrix[0].by, 'ai');
assert.equal(ai.tasksPatch.length, 1);
const invalid = TPExport.applyAi(state, '{"matrix":[{"reqId":"R99","frameBase":"Login","status":"matched"}]}');
assert.ok(invalid.errors.some((error) => error.includes('R99')));
const invalidFrame = TPExport.applyAi(state, '{"matrix":[{"reqId":"R1","frameBase":"Missing","status":"matched"}]}');
assert.ok(invalidFrame.errors.some((error) => error.includes('Missing')));
assert.equal(TPExport.applyAi(state, 'abc').errors[0], 'Không đọc được JSON');

const safe = JSON.stringify(TPExport.safeState({ figmaToken: 'x', a: { token: 'y' } }));
assert.ok(!safe.includes('x') && !safe.includes('y'));
assert.deepEqual(TPExport.safeState(JSON.parse(JSON.stringify(state))), state);

const noIntegrationDeps = { ...state, tasks: state.tasks.map((task) => task.id === 'T2' ? { ...task, dependsOn: [] } : task) };
const customIntegrationFiles = TPExport.handoffFiles(noIntegrationDeps, summary, '2026-12-01', schedule);
assert.ok(customIntegrationFiles['PLAN.md'].includes('| T2 | Ghép nối & kiểm thử | — |'));
const legacyTasks = state.tasks.map(({ dependsOn, ...task }) => task);
const legacyFiles = TPExport.handoffFiles({ ...state, tasks: legacyTasks }, summary, '2026-12-01', schedule);
assert.ok(legacyFiles['PLAN.md'].includes('| T2 | Ghép nối & kiểm thử | T1 |'));

console.log('export ok');
