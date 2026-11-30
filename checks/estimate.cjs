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

console.log('estimate ok');
