const assert = require('node:assert/strict');
const TPEstimate = require('../estimate.js');
const TPCompare = require('../compare.js');
const TPFigma = require('../figma.js');

const reqs = [
  { id: 'R1', title: 'Đăng nhập OTP', text: 'Người dùng đăng nhập bằng OTP.', ref: 'URD.pdf · trang 1' },
  { id: 'R2', title: 'Đổi gói cước', text: 'Chọn gói cước mới.', ref: 'URD.pdf · trang 2' },
  { id: 'R3', title: 'Trang chủ', text: 'Xem thông tin tổng quan.', ref: 'URD.pdf · trang 3' }
];
const screens = TPFigma.group(TPFigma.parse('Login\nHome\nOnboarding'));
const matrix = TPCompare.run(reqs, screens, []).matrix;
const tasks = TPEstimate.build(reqs, screens, matrix, [], TPEstimate.DEFAULT_FACTORS, 'An - API\nHải - UIKit');
assert.ok(tasks.some((task) => task.title === 'Màn Login'));
assert.ok(tasks.some((task) => task.title === 'Màn Home'));
assert.equal(tasks.filter((task) => task.title === 'Đổi gói cước' && task.type === 'logic').length, 1);
assert.ok(tasks.some((task) => task.title === 'Chờ xác nhận: Onboarding' && task.type === 'pending'));
assert.equal(tasks.at(-1).type, 'integration');

const estimate = TPEstimate.estimate({ type: 'screen-new', complexity: 'M', risk: 'Low', statesCount: 0 }, TPEstimate.DEFAULT_FACTORS);
assert.equal(estimate.days * 2 % 1, 0);
assert.ok(estimate.days >= 2 && estimate.days <= 3);

const lockedTask = { id: 'T40', title: 'Màn Login', type: 'screen-new', complexity: 'S', reqIds: ['R1'], frameBases: ['Login'], owner: 'Hải', days: 7.5, est: { o: 7, m: 8, p: 9 }, risk: 'Low', model: 'Haiku', effort: 'LOW', note: 'giữ', locked: true };
const rebuilt = TPEstimate.build(reqs, screens, matrix, [lockedTask], TPEstimate.DEFAULT_FACTORS, 'An - API\nHải - UIKit');
const kept = rebuilt.find((task) => task.id === 'T40');
assert.equal(kept.title, 'Màn Login');
assert.equal(kept.days, 7.5);
assert.equal(rebuilt.filter((task) => task.title === 'Màn Login').length, 1);

assert.equal(TPEstimate.summary(tasks, '2026-12-07', 'An\nHải', '2026-12-01').workdaysLeft, 4);
assert.equal(TPEstimate.summary(tasks, '2026-12-07', 'An\nHải', '2026-12-01', { focusFactor: 0.5 }).capacity, 4);
const loads = TPEstimate.members('An - API\nHải - UIKit').map((owner) => tasks.filter((task) => task.owner === owner && task.type !== 'pending').reduce((sum, task) => sum + task.days, 0));
const largest = Math.max(...tasks.filter((task) => task.type !== 'pending').map((task) => task.days));
assert.ok(Math.abs(loads[0] - loads[1]) <= largest);

const schedule = TPEstimate.criticalPath([
  { id: 'T1', days: 2, dependsOn: [] },
  { id: 'T2', days: 3, dependsOn: ['T1'] },
  { id: 'T3', days: 4, dependsOn: ['T1'] },
  { id: 'T4', days: 1, dependsOn: ['T2', 'T3'] },
  { id: 'T5', days: 0, type: 'pending', dependsOn: [] }
]);
assert.equal(schedule.error, '');
assert.equal(schedule.duration, 7);
assert.deepEqual(schedule.path, ['T1', 'T3', 'T4']);
assert.deepEqual(schedule.items.map((item) => [item.id, item.slack]), [['T1', 0], ['T2', 1], ['T3', 0], ['T4', 0]]);
assert.equal(TPEstimate.criticalPath([{ id: 'T1', days: 'Infinity', dependsOn: [] }]).duration, 0);
assert.match(TPEstimate.criticalPath([{ id: 'T1', days: 1, dependsOn: ['T1'] }]).error, /chính nó/);
assert.match(TPEstimate.criticalPath([{ id: 'T1', days: 1, dependsOn: ['T2'] }, { id: 'T2', days: 1, dependsOn: ['T1'] }]).error, /vòng lặp/i);
assert.match(TPEstimate.criticalPath([{ id: 'T1', days: 1, dependsOn: ['T99'] }]).error, /T99/);
assert.match(TPEstimate.criticalPath([{ id: 'T1', days: 1, dependsOn: ['T2'] }, { id: 'T2', days: 0, type: 'pending' }]).error, /chờ xác nhận/i);

const integration = tasks.find((task) => task.type === 'integration');
assert.deepEqual(integration.dependsOn, tasks.filter((task) => task.type !== 'integration' && task.type !== 'pending').map((task) => task.id));
const addedReqs = reqs.concat({ id: 'R0', title: 'Đăng ký', text: 'Tạo tài khoản.' });
const addedScreens = [{ base: 'Account', states: [], nodeCount: 10 }, ...screens];
const addedMatrix = [{ reqId: 'R0', frameBase: 'Account', status: 'matched', score: 1, note: '', by: 'local' }, ...matrix];
const rebuiltWithNewTask = TPEstimate.build(addedReqs, addedScreens, addedMatrix, tasks, TPEstimate.DEFAULT_FACTORS, 'An - API\nHải - UIKit');
assert.equal(rebuiltWithNewTask.find((task) => task.title === 'Màn Login').id, tasks.find((task) => task.title === 'Màn Login').id);
const linkedPrevious = tasks.map((task) => task.title === 'Màn Home' ? { ...task, dependsOn: ['T1'] } : task);
const rebuiltLink = TPEstimate.build(addedReqs, addedScreens, addedMatrix, linkedPrevious, TPEstimate.DEFAULT_FACTORS, 'An - API\nHải - UIKit');
assert.deepEqual(rebuiltLink.find((task) => task.title === 'Màn Home').dependsOn, ['T1']);

console.log('estimate ok');
