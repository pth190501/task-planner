const assert = require('node:assert/strict');
const parser = require('../src/modules/requirements/reqparse.js');
const quality = require('../src/modules/quality/quality.js');
const agents = require('../src/modules/agents/agents.js');
const { flow } = require('../src/modules/export/export.js');
const { defaultState } = require('../src/core/state.js');
const text = [
  "Màn Góp ý chỉ mở khi đã đăng nhập.",
  "1. Lịch sử chỉnh sửa tài liệu",
  "Ngày | Người sửa | Nội dung",
  "01/12 | A | Tạo mới",
  "2. Gửi góp ý",
  "Khách nhập nội dung góp ý rồi nhấn Gửi.",
  "Trường | Bắt buộc | Tối đa",
  "Nội dung | Có | 500 ký tự",
  "Số điện thoại | Không | 10 số",
  "Nếu chưa đăng nhập thì chuyển màn Đăng nhập, ngược lại gửi góp ý.",
  "Mã lỗi E01 thì hiện \"Gửi thất bại\".",
  "3. Xem góp ý",
  "Hiện danh sách góp ý đã gửi.",
  "4. Gửi góp ý",
  "Mỗi ngày tối đa 3 lần gửi.",
  "5. Tài liệu tham khảo",
].join('\n');
const s = defaultState();
s.sources = [{id:'S1',name:'QC',text}];
s.reqs = parser.parse(s.sources,s.unassigned);
assert.deepEqual(s.reqs.map(r=>r.title),['Gửi góp ý','Xem góp ý']);
assert.equal(s.reqs[0].parts.length,2);
Object.assign(s,parser.analyze(s.reqs,s.unassigned,[]));
for (const pattern of [/chỉ mở khi/, /500 ký tự/, /10 số/, /E01/, /3 lần/]) {
  assert(s.rules.some(r => r.ref && pattern.test(r.condition+r.outcome)));
}
assert(s.questions.some(q => /Mâu thuẫn đăng nhập/.test(q)));
assert.match(flow(s),/E01/);
assert.match(flow(s),/3 lần/);
quality.derive(s);
assert(s.rules.every(r => s.cases.some(c => c.ruleId === r.id)));
for (const n of [499,500,501]) assert(s.cases.some(c => c.sample.length === n));
assert(s.cases.some(c => c.sample.length === 501 && /Chờ BA/.test(c.expected)));
const count = s.cases.length;
quality.derive(s);
assert.equal(s.cases.length,count);
s.sources[0].text = text.repeat(200);
s.sources.push({id:'S2',text:'Không chia sẻ'});
const agent = {id:'A1',sources:['S1'],role:'QC'};
const chunks = agents.chunks(s,agent).map(JSON.parse);
assert(chunks.length > 1);
const rows = chunks.flatMap(c => c.rows);
assert(rows.every(r => r.sourceId === 'S1'));
assert.equal(rows.filter(r=>!r.reqId).map(r=>r.text).join(''),s.sources[0].text);
assert.throws(()=>agents.review(s,agent,JSON.stringify({...chunks[0].schema, revision:-1})),/phiên bản/);
console.log('QC acceptance ok');
const compare = require('../src/modules/comparison/compare.js');
const matrix = compare.run(s.reqs,[{base:'Gửi góp ý'}],[]).matrix;
assert.equal(matrix.find(m=>m.reqId==='R2')?.status,'doc-only');
