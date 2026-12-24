const TPQuality = (() => {
  function derive(state) {
    for (const text of state.questions) {
      if (state.ba.some(q => q.text === text)) continue;
      const req = state.reqs.find(r => text.startsWith(r.id+' ·') || text.includes('"'+r.title+'"'));
      state.ba.push({id:crypto.randomUUID(),text,status:'Mở',reqId:req?.id || ''});
    }
    for (const rule of state.rules.filter(r => !r.stale)) {
      const title = state.reqs.find(r => r.id === rule.reqId)?.title || 'màn liên quan';
      const add = (key,data,expected,sample = '') => {
        const old = state.cases.find(c => c.ruleId === rule.id && c.key === key);
        if (old) return;
        state.cases.push({id:'TC'+(state.cases.length+1),ruleId:rule.id,reqId:rule.reqId,key,
          title:rule.kind+' · '+rule.condition,precondition:rule.condition,data,sample,
          steps: rule.kind === 'Trường' ? '1. Mở '+title+'\n2. '+(key==='empty'?'Để trống':'Nhập '+data+' vào')+' trường '+rule.condition+'\n3. Kiểm tra giá trị và phản hồi khi gửi.'
            : rule.kind === 'Lỗi' ? '1. Chuẩn bị dữ liệu hợp lệ.\n2. Giả lập phản hồi '+rule.condition+'.\n3. Thực hiện '+title+' và kiểm tra thông báo.'
            : '1. Chuẩn bị '+data+'.\n2. Thực hiện '+title+'.\n3. Đối chiếu kết quả.',expected});
      };
      const max = (rule.condition+' '+rule.outcome+' Tối đa '+(rule.maximum || '')).match(/tối đa\s*=?\s*(\d+)\s*(ký tự|số|lần)/i);
      if (max) {
        const n = Number(max[1]);
        for (const x of [Math.max(0,n-1),n,n+1]) {
          const sample = x <= 10000 && !/lần/i.test(max[2]) ? (/số/i.test(max[2]) ? '1' : 'a').repeat(x) : '';
          add('boundary'+x,x+' '+max[2],x > n ? 'Chờ BA · cách xử lý vượt giới hạn' : 'Trong giới hạn '+n+' '+max[2],sample);
        }
      } else add('normal',rule.condition,rule.outcome);
      if (/bắt buộc\s*=\s*có/i.test(rule.outcome)) add('empty','Để trống','Không chấp nhận giá trị trống, xác nhận thông báo với BA');
    }
    for (const c of state.cases) {
      if (!state.rules.some(r => r.id === c.ruleId && !r.stale)) c.review = true;
    }
  }

  function coverage(state) {
    const active = state.rules.filter(r => !r.stale);
    const rows = active.map(r => ({ruleId:r.id,reqId:r.reqId,condition:r.condition,
      cases:state.cases.filter(c => c.ruleId === r.id).map(c => c.id).join(', ') || 'Thiếu case'}));
    for (const c of state.cases) {
      if (!active.some(r => r.id === c.ruleId)) rows.push({ruleId:c.ruleId,cases:c.id,condition:'Thiếu quy tắc'});
    }
    return rows;
  }
  return {derive,coverage};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = TPQuality;
