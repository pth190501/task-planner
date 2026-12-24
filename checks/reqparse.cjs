const assert = require('node:assert/strict');
const TPReq = require('../src/modules/requirements/reqparse.js');

const pdfReqs = TPReq.parse([{
  id: 'S1',
  name: 'URD.pdf',
  text: '[Trang 1]\n1. Đăng nhập\nNgười dùng đăng nhập bằng OTP.\n[Trang 2]\n2. Đổi gói cước\nNgười dùng chọn gói mới.'
}]);
assert.equal(pdfReqs.length, 2);
assert.equal(pdfReqs[0].title, 'Đăng nhập');
assert.match(pdfReqs[0].ref, /trang 1/);
assert.match(pdfReqs[1].ref, /trang 2/);

const sheetReqs = TPReq.parse([{
  id: 'S2',
  name: 'TaskList.xlsx',
  text: '## Sheet: Task\nSTT | Chức năng | Mô tả\n1 | Đăng nhập OTP | Xác thực người dùng\n2 | Lịch sử | Xem giao dịch'
}]);
assert.deepEqual(sheetReqs.map((req) => req.title), ['Đăng nhập OTP', 'Lịch sử']);

const duplicateReqs = TPReq.parse([
  { id: 'S3', name: 'A.md', text: '# Mục lục\n## Đăng nhập\nNhập số điện thoại và OTP.' },
  { id: 'S4', name: 'B.md', text: '# Đăng nhập\nXác nhận OTP rồi tiếp tục.' }
]);
assert.equal(duplicateReqs.length, 2);
assert.deepEqual(duplicateReqs.map(r=>r.sourceId), ['S3','S4']);
assert.match(duplicateReqs[0].ref, /A\.md/);
assert.match(duplicateReqs[1].ref, /B\.md/);
const merged = TPReq.parse([{id:'S5',text:'1. Gửi\nNhập OTP\n2. Gửi\nGiới hạn 3 lần'}]);
assert.equal(merged.length,1);
assert.equal(merged[0].text,'Nhập OTP\nGiới hạn 3 lần');
assert.equal(merged[0].parts.length,2);
assert.equal(TPReq.norm('Đăng Nhập  OTP!'), 'dang nhap otp');

console.log('reqparse ok');
