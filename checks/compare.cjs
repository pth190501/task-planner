const assert = require('node:assert/strict');
const TPCompare = require('../src/modules/comparison/compare.js');
const TPFigma = require('../src/modules/figma/figma.js');

const reqs = [
  { id: 'R1', title: 'Đăng nhập OTP', text: 'Người dùng đăng nhập bằng OTP.', ref: 'URD.pdf · trang 1' },
  { id: 'R2', title: 'Đổi gói cước', text: 'Chọn gói cước mới.', ref: 'URD.pdf · trang 2' },
  { id: 'R3', title: 'Trang chủ', text: 'Xem thông tin tổng quan.', ref: 'URD.pdf · trang 3' }
];
const screens = TPFigma.group(TPFigma.parse('Login\nHome\nOnboarding'));
const result = TPCompare.run(reqs, screens, []);
const rowFor = (reqId) => result.matrix.find((row) => row.reqId === reqId);
assert.equal(rowFor('R1').frameBase, 'Login');
assert.equal(rowFor('R1').status, 'matched');
assert.equal(rowFor('R3').frameBase, 'Home');
assert.equal(rowFor('R3').status, 'matched');
assert.equal(rowFor('R2').status, 'doc-only');
assert.ok(result.matrix.some((row) => row.status === 'figma-only' && row.frameBase === 'Onboarding'));
assert.equal(result.questions.filter((question) => question.includes('Đổi gói cước')).length, 1);

const locked = TPCompare.run(reqs, screens, [{ reqId: 'R2', frameBase: 'Onboarding', status: 'matched', score: 1, note: 'BA xác nhận', by: 'manual' }]);
assert.deepEqual(locked.matrix.find((row) => row.reqId === 'R2'), { reqId: 'R2', frameBase: 'Onboarding', status: 'matched', score: 1, note: 'BA xác nhận', by: 'manual' });
assert.equal(locked.matrix.filter((row) => row.status === 'figma-only' && row.frameBase === 'Onboarding').length, 0);
assert.ok(TPCompare.score('Đăng nhập OTP', 'Login') >= 0.5);
assert.equal(TPCompare.score('', ''), 0);

console.log('compare ok');
