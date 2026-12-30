(function (root) {
  'use strict';

  const statusLabels = { matched: 'Khớp', weak: 'Cần xác nhận', 'doc-only': 'Thiếu Figma', 'figma-only': 'Chưa có trong tài liệu' };
  const taskTypes = new Set(['screen-new', 'screen-update', 'api', 'logic', 'sdk']);
  const complexities = new Set(['S', 'M', 'L']);
  const matrixStatuses = new Set(['matched', 'weak', 'doc-only', 'figma-only']);

  function value(item) {
    return item === null || item === undefined || item === '' ? '—' : String(item);
  }

  function number(item) {
    const parsed = Number(item);
    return Number.isFinite(parsed) ? parsed.toLocaleString('vi-VN') : '—';
  }

  function taskEstimate(task) {
    if (task.type === 'pending') return 'Chờ xác nhận';
    const est = task.est || {};
    const values = ['o', 'm', 'p'].map((key) => Number(est[key]));
    if (!values.every(Number.isFinite)) return '—';
    const pert = (values[0] + 4 * values[1] + values[2]) / 6;
    const buffer = (Number(task.days) || 0) - pert;
    const format = (value) => Number(value).toLocaleString('vi-VN', { maximumFractionDigits: 2 });
    return values.map(format).join('/') + ' · PERT ' + format(pert) + ' · Buffer ' + (buffer >= 0 ? '+' : '') + format(buffer);
  }

  function taskDependencies(task, tasks) {
    if (Array.isArray(task.dependsOn)) return Array.from(new Set(task.dependsOn.map(String).filter(Boolean)));
    return task.type === 'integration' ? tasks.filter((item) => item.id !== task.id && item.type !== 'pending').map((item) => String(item.id)) : [];
  }

  function taskSchedule(task, schedule) {
    if (task.type === 'pending') return 'Chờ xác nhận';
    if (!schedule) return '—';
    if (schedule.error) return 'Không tính được: ' + schedule.error;
    const item = schedule.items.find((entry) => entry.id === task.id);
    return item ? item.critical ? 'Đường găng · Slack 0' : 'Slack ' + number(item.slack) : '—';
  }

  function scheduleSummary(schedule) {
    if (!schedule) return '';
    if (schedule.error) return 'Không tính được đường găng: ' + schedule.error;
    return schedule.path.length ? schedule.path.join(' → ') + ' · ' + number(schedule.duration) + ' ngày công' : 'Chưa có task đủ điều kiện';
  }

  function cell(item) {
    return String(item === null || item === undefined ? '' : item).replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
  }

  function reqList(state) {
    return Array.isArray(state && state.reqs) ? state.reqs : [];
  }

  function designLinks(state) {
    return (state.figmaSources || [{url:state.figmaUrl}]).filter(d => d.url)
      .map(d => '- '+(d.label || 'Figma')+' '+(d.platform || '')+' '+d.url);
  }

  function flow(state) {
    const clean = s => String(s || 'Chờ BA').replace(/[^\p{L}\p{N} .,!?_-]/gu,' ');
    const lines = ['flowchart TD'];
    (state.rules || []).filter(r => !r.stale).forEach((r,i) => {
      const req = state.reqs.find(q => q.id === r.reqId);
      const parent = 'R'+(req ? state.reqs.indexOf(req) : 'Context');
      lines.push('  '+parent+'["'+clean(req?.title || 'Điều kiện chung')+'"] --> C'+i+'{"'+clean(r.condition)+'"}');
      lines.push('  C'+i+' --> O'+i+'["'+clean(r.outcome)+'"]');
    });
    return lines.join('\n');
  }

  function report(state,summary) {
    const scenarios = summary.scenarios || [];
    return {
      'Tổng quan':[{project:state.project,deadline:state.deadline,verdict:summary.verdict,total:summary.total,
        early:scenarios[0]?.finishDate,likely:summary.finishDate,late:scenarios[2]?.finishDate}],
      'Yêu cầu':state.reqs.map(({id,title,text,ref,excluded}) => ({id,title,text,ref,excluded:!!excluded})),
      'Chưa gán':state.unassigned,
      'Quy tắc':state.rules,
      'API và lỗi':state.rules.filter(r => ['API','Lỗi'].includes(r.kind)),
      'Figma':state.matrix.map(row => {
        const f = state.frames.find(x => x.base === row.frameBase);
        return {...row,url:f?.url,node:f?.id,page:f?.page,platform:f?.platform,states:f?.states};
      }),
      'BA':state.ba,
      'Test case':state.cases,
      'Độ phủ':TPQuality.coverage(state),
      'Lần chạy':state.runs,
      'Kế hoạch':state.tasks.map(t => ({...t,...t.est,est:undefined,blockedBy:state.ba.filter(q => q.taskId === t.id && q.status !== 'Đã trả lời').map(q => q.id)})),
      'Lịch':scenarios.flatMap((s,i) => s.rows.map(r => ({scenario:['Sớm','Dự kiến','Muộn'][i],...r})))
    };
  }

  // CSV để nhập vào Jira. Original Estimate của Jira tính bằng giây, ở đây 1 ngày công = 8 giờ.
  function jira(state) {
    const reqById = new Map(reqList(state).map((req) => [req.id, req]));
    const quote = (item) => {
      let text = String(item ?? '');
      // Ô mở đầu bằng = + - @ có thể bị Excel chạy như công thức.
      if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
      return '"' + text.replace(/"/g, '""') + '"';
    };
    const rows = [['Issue Type', 'Summary', 'Description', 'Priority', 'Assignee', 'Original Estimate', 'Labels']];
    const tasks = Array.isArray(state.tasks) ? state.tasks : [];
    for (const task of tasks.filter((item) => item.type !== 'pending')) {
      const reqs = (task.reqIds || []).map((id) => reqById.get(id)).filter(Boolean);
      const description = [
        ...reqs.map((req) => req.title + ' (' + (req.ref || 'không rõ nguồn') + ')\n' + (req.text || '')),
        (task.frameBases || []).length ? 'Màn: ' + task.frameBases.join(', ') : '',
        (task.dependsOn || []).length ? 'Phụ thuộc: ' + task.dependsOn.join(', ') : '',
        task.note || ''
      ].filter(Boolean).join('\n\n');
      rows.push(['Task', task.id + ' · ' + task.title, description, ['High', 'Medium', 'Low'].includes(task.risk) ? task.risk : 'Medium',
        task.owner || '', Math.round((Number(task.days) || 0) * 8 * 3600), task.type]);
    }
    return rows.map((row) => row.map(quote).join(',')).join('\r\n');
  }

  function workbook(state,summary,xlsx) {
    const book = xlsx.utils.book_new();
    for (const [name,rows] of Object.entries(report(state,summary))) {
      const fields = [...new Set(rows.flatMap(row => Object.keys(row)))].filter(k => k !== 'key');
      const values = [fields.length ? fields : ['Chưa có dữ liệu']];
      for (const row of rows) {
        const cells = fields.map(k => Array.isArray(row[k]) ? row[k].join(', ') : row[k] ?? '');
        if (cells.some(v => String(v).length > 32767)) throw Error('Ô quá dài trong '+name+'. Hãy xuất thêm JSON.');
        values.push(cells);
      }
      const sheet = xlsx.utils.aoa_to_sheet(values);
      sheet['!cols'] = fields.map(k => ({wch:['text','steps','expected','condition','outcome','title','ref'].includes(k) ? 55 : 22}));
      if (sheet['!ref']) sheet['!autofilter'] = {ref:sheet['!ref']};
      xlsx.utils.book_append_sheet(book,sheet,name);
    }
    return xlsx.write(book,{type:'array',bookType:'xlsx'});
  }

  function markdown(state, summary, today, schedule) {
    const reqs = reqList(state);
    const reqById = new Map(reqs.map((req) => [req.id, req]));
    const sources = Array.isArray(state.sources) ? state.sources : [];
    const matrix = Array.isArray(state.matrix) ? state.matrix : [];
    const questions = state.ba?.length ? state.ba.filter(q => q.status !== 'Đã trả lời').map(q => q.text)
      : Array.isArray(state.questions) ? state.questions : [];
    const tasks = Array.isArray(state.tasks) ? state.tasks : [];
    const lines = [
      '# ' + value(state.project || 'Task Planner'),
      '',
      'Ngày: ' + cell(today || '—') + ' · Hạn chót: ' + cell(state.deadline || 'Chưa có'),
      '',
      '## Nguồn',
      ...(sources.length ? sources.map((source) => '- ' + cell(source.name) + ' — ' + cell(statusLabels[source.status] || source.warning || source.status)) : ['- Chưa có tài liệu']),
      ...designLinks(state),
      '',
      '## Đối chiếu',
      '| Yêu cầu | Nguồn | Màn | Figma page/node/state | Trạng thái | Cách/điểm | Ghi chú |',
      '|---|---|---|---|---|---|---|',
      ...matrix.map((row) => {
        const req = reqById.get(row.reqId);
        const frame = row.frameBase ? framesFor(state, row.frameBase) : { pages: [], ids: [], states: [] };
        const evidence = [frame.pages.join(', '), frame.ids.length ? 'Node ' + frame.ids.join(', ') : '', frame.states.join(', ')].filter(Boolean).join(' · ');
        const by = row.by === 'manual' ? 'Sửa tay' : row.by === 'ai' ? 'AI' : 'Cục bộ';
        const score = Number.isFinite(Number(row.score)) ? Number(row.score).toFixed(2) : '—';
        return '| ' + cell(req ? req.title : '—') + ' | ' + cell(req ? req.ref : '—') + ' | ' + cell(row.frameBase) + ' | ' + cell(evidence) + ' | ' + cell(statusLabels[row.status] || row.status) + ' | ' + cell(by + ' · ' + score) + ' | ' + cell(row.note) + ' |';
      }),
      '',
      '## Câu hỏi',
      ...(questions.length ? questions.map((question, index) => (index + 1) + '. ' + String(question).replace(/\r?\n/g, ' ')) : ['Chưa có câu hỏi.']),
      '',
      '## Task',
      '- Đường găng: ' + cell(scheduleSummary(schedule) || 'Chưa tính'),
      '| ID | Task | Phụ thuộc | Loại | Cỡ | Người | Ngày | O/M/P · PERT · Buffer | Đường găng / Slack | Rủi ro | Model/Effort | Nguồn |',
      '|---|---|---|---:|---|---:|---:|---|---|---|---|---|',
      ...(tasks.length ? tasks.map((task) => {
        const reqNames = (task.reqIds || []).map((id) => reqById.get(id)).filter(Boolean).map((req) => req.title);
        const sourcesForTask = reqNames.concat(task.frameBases || []).join(', ');
        const dependencies = taskDependencies(task, tasks).join(', ') || '—';
        return '| ' + cell(task.id) + ' | ' + cell(task.title) + ' | ' + cell(dependencies) + ' | ' + cell(task.type) + ' | ' + cell(task.complexity) + ' | ' + cell(task.owner) + ' | ' + cell(number(task.days)) + ' | ' + cell(taskEstimate(task)) + ' | ' + cell(taskSchedule(task, schedule)) + ' | ' + cell(task.risk) + ' | ' + cell((task.model || '') + '/' + (task.effort || '')) + ' | ' + cell(sourcesForTask) + ' |';
      }) : ['| — | Chưa có task | — | — | — | — | — | — | — | — | — | — |']),
      '',
      '## Tổng kết',
      '- Tổng: ' + number(summary && summary.total) + ' ngày công',
      '- Buffer: ' + number(summary && summary.buffer) + ' ngày',
      '- Kết luận: ' + value(summary && summary.verdict),
      '- Theo người:',
      ...Object.entries(summary && summary.byOwner || {}).map(([owner, days]) => '  - ' + cell(owner) + ': ' + number(days) + ' ngày')
    ];
    if (state.version === 9) {
      lines.push('', '## Phân tích', ...state.reqs.map(r => '### '+r.id+' · '+r.title+' · '+r.ref+'\n\n'+r.text),
        '', '## Điều kiện và kết quả','| Yêu cầu | Loại | Điều kiện | Kết quả | Nguồn |','|---|---|---|---|---|',
        ...state.rules.filter(r => !r.stale).map(r => '| '+[r.reqId,r.kind,r.condition,r.outcome,r.ref].map(cell).join(' | ')+' |'),
        '', '~~~mermaid',flow(state),'~~~','','## Phản hồi BA',
        ...state.ba.map(q => '- '+[q.text,q.status,q.answer,q.owner,q.due].filter(Boolean).join(' · ')),
        '', '## Lịch theo người', ...(summary.scenarios?.[1]?.rows || []).map(r => '- '+r.owner+' · '+r.id+' · '+r.startDate+' → '+r.finishDate));
    }
    return lines.join('\n');
  }

  function splitName(name) {
    const parts = String(name || '').split(/\s*[\/|]\s*|\s+[-–—]\s+/).map((part) => part.trim()).filter(Boolean);
    return { base: parts[0] || '', states: parts.slice(1).length ? [parts.slice(1).join(' / ')] : [] };
  }

  function framesFor(state, base) {
    const frames = Array.isArray(state.frames) ? state.frames : [];
    const names = [];
    const states = [];
    const pages = [];
    const ids = [];
    frames.forEach((frame) => {
      const split = splitName(frame.name);
      if (String(frame.base || split.base) !== base) return;
      if (frame.name && !names.includes(frame.name)) names.push(frame.name);
      if (frame.page && !pages.includes(frame.page)) pages.push(frame.page);
      if (frame.id && !ids.includes(frame.id)) ids.push(frame.id);
      (Array.isArray(frame.states) ? frame.states : split.states).forEach((item) => {
        if (item && !states.includes(item)) states.push(item);
      });
    });
    return { names, states, pages, ids };
  }

  function handoffFiles(state, summary, today, schedule) {
    const reqById = new Map(reqList(state).map((req) => [req.id, req]));
    const tasks = Array.isArray(state.tasks) ? state.tasks : [];
    const implementationTasks = tasks.filter((task) => task.type !== 'pending');
    const pendingTasks = tasks.filter((task) => task.type === 'pending');
    const references = (Array.isArray(state.sources) ? state.sources : []).map((source) => '- ' + (source.name || 'Tài liệu') + ' (' + (statusLabels[source.status] || source.status || '—') + ')');
    references.push(...designLinks(state));
    const questions = state.ba?.length ? state.ba.filter(q => q.status !== 'Đã trả lời').map(q => q.text)
      : Array.isArray(state.questions) ? state.questions : [];
    const plan = [
      '# PLAN — ' + value(state.project || 'Task Planner'),
      '',
      '## Mục tiêu',
      value(state.project || 'Chia yêu cầu thành task có estimate.'),
      '',
      '## Nguồn tham chiếu',
      ...(references.length ? references : ['- Chưa có nguồn tham chiếu']),
      '',
      '## Câu hỏi còn mở',
      ...(questions.length ? questions.map((question) => '- ' + question) : ['- Không có']),
      '',
      '## Task',
      '| ID | Task | Phụ thuộc | Người làm | Model/Effort | Ngày | Trạng thái ⬜ TODO |',
      '|---|---|---|---|---|---:|---|',
      ...implementationTasks.map((task) => {
        const dependencies = taskDependencies(task, implementationTasks).join(', ') || '—';
        return '| ' + cell(task.id) + ' | ' + cell(task.title) + ' | ' + cell(dependencies) + ' | ' + cell(task.owner) + ' | ' + cell((task.model || '') + '/' + (task.effort || '')) + ' | ' + cell(number(task.days)) + ' | ⬜ TODO |';
      }),
      '',
      '## Chờ xác nhận',
      ...(pendingTasks.length ? pendingTasks.map((task) => '- ' + cell(task.title)) : ['- Không có']),
      '',
      '## Estimate tổng (' + cell(today || '—') + ')',
      '- ' + number(summary && summary.total) + ' ngày công · ' + value(summary && summary.verdict),
      '- Đường găng: ' + value(scheduleSummary(schedule) || 'Chưa tính')
    ].join('\n');

    const files = { 'PLAN.md': plan };
    if (state.version === 9) {
      files['ANALYSIS.md'] = markdown(state,summary,today,schedule);
      files['FLOW.mmd'] = flow(state);
    }
    implementationTasks.forEach((task, index) => {
      const id = String(task.id || 'T' + (index + 1));
      const linkedReqs = (task.reqIds || []).map((reqId) => reqById.get(reqId)).filter(Boolean);
      const linkedFrames = (task.frameBases || []).map((base) => ({ base, ...framesFor(state, base) }));
      const taskLines = [
        '# TASK-' + id + ' — ' + value(task.title),
        '',
        '## Mục tiêu',
        value(task.title),
        '',
        '## Yêu cầu gốc',
        ...(linkedReqs.length ? linkedReqs.map((req) => '### ' + req.id + ' ' + req.title + ' (' + (req.ref || 'không rõ nguồn') + ')\n\n' + (String(req.text || '') || 'Chưa có mô tả.')) : ['Không có yêu cầu liên kết trực tiếp.']),
        '',
        '## Màn Figma',
        ...(linkedFrames.length ? linkedFrames.map((frame) => '- ' + frame.base + (frame.states.length ? ' — trạng thái: ' + frame.states.join(', ') : '') + (frame.names.length ? ' (' + frame.names.join(', ') + ')' : '') + (frame.pages.length ? ' · page: ' + frame.pages.join(', ') : '') + (frame.ids.length ? ' · node: ' + frame.ids.join(', ') : '')) : ['- Không có màn liên kết']),
        ...designLinks(state),
        '',
        '## Phụ thuộc',
        ...(taskDependencies(task, implementationTasks).length ? taskDependencies(task, implementationTasks).map((dependencyId) => {
          const dependency = tasks.find((item) => item.id === dependencyId);
          return '- ' + dependencyId + (dependency ? ' — ' + value(dependency.title) : ' — task không còn tồn tại');
        }) : ['- Không có']),
        '',
        '## Đường găng / Slack',
        '- ' + taskSchedule(task, schedule),
        '',
        '## Estimate',
        '- O/M/P: ' + number(task.est && task.est.o) + '/' + number(task.est && task.est.m) + '/' + number(task.est && task.est.p),
        '- PERT trung bình: ' + (task.type === 'pending' ? 'Chưa tính' : task.est ? number((Number(task.est.o) + 4 * Number(task.est.m) + Number(task.est.p)) / 6) : '—') + ' · Buffer: ' + (task.type === 'pending' ? '—' : number((Number(task.days) || 0) - ((Number(task.est && task.est.o) + 4 * Number(task.est && task.est.m) + Number(task.est && task.est.p)) / 6))),
        '- Ngày: ' + number(task.days) + ' · Rủi ro: ' + value(task.risk) + ' · Model/Effort: ' + value(task.model) + '/' + value(task.effort),
        '',
        '## Được chạm',
        '- Phạm vi nghiệp vụ · ' + [task.title,...(task.reqIds || []),...(task.frameBases || [])].join(' · '),
        '- Agent hỗ trợ · '+value(task.agent),
        '- File nguồn cần xác nhận trong repository đích.',
        '',
        '## Dừng và ghi LOG nếu',
        'Gặp yêu cầu thiếu nguồn, mâu thuẫn hoặc không thể kiểm tra theo kế hoạch.',
        '',
        '## Xong khi',
        '- [ ] Hoàn tất '+task.title+' và ghi kết quả vào LOG.md.',
        ...(state.rules || []).filter(r => !r.stale && (!r.reqId || task.reqIds?.includes(r.reqId))).map(r => '- [ ] '+r.condition+' → '+r.outcome+' ('+r.ref+')'),
        ...(task.caseIds || []).map(id => '- [ ] Ghi nhận '+id)
      ];
      files['TASK-' + id.replace(/[^a-zA-Z0-9_-]/g,'_') + '.md'] = taskLines.join('\n');
    });
    files['LOG.md'] = [
      '# LOG — ' + value(state.project || 'Task Planner'),
      '',
      'Chỉ THÊM vào cuối. Mỗi task một mục.',
      '',
      '## <YYYY-MM-DD HH:mm> · <agent> · <task> · <✅ DONE | ⚠️ NEED REVIEW | ⛔ BLOCKED>',
      '- Đã sửa: <file>',
      '- Commit: <hash hoặc "chưa">',
      '- Kết quả kiểm tra:',
      '  | # | Lệnh | Kết quả thực tế |',
      '  |---|---|---|',
      '- Chưa chắc / bỏ qua: <hoặc "không">'
    ].join('\n');
    return files;
  }

  function screensFor(state) {
    const screens = new Map();
    (Array.isArray(state.frames) ? state.frames : []).forEach((frame) => {
      const split = splitName(frame.name);
      const base = String(frame.base || split.base);
      if (!base) return;
      const key = base + '\u0000' + String(frame.page || '');
      if (!screens.has(key)) screens.set(key, { base, states: [] });
      const item = screens.get(key);
      (Array.isArray(frame.states) ? frame.states : split.states).forEach((entry) => {
        if (entry && !item.states.includes(entry)) item.states.push(entry);
      });
    });
    return Array.from(screens.values());
  }

  function aiPrompt(state) {
    return JSON.stringify({reqs:reqList(state),screens:screensFor(state),matrix:state.matrix});
  }

  function extractJson(text) {
    const source = String(text || '');
    const marker = String.fromCharCode(96).repeat(3);
    const fences = new RegExp(marker + '(?:json)?\\s*([\\s\\S]*?)' + marker, 'gi');
    for (const fence of source.matchAll(fences)) {
      try { return JSON.parse(fence[1].trim()); } catch (_) {}
    }
    for (let start = 0; start < source.length; start += 1) {
      if (source[start] !== '{' && source[start] !== '[') continue;
      const stack = [];
      let inString = false;
      let escaped = false;
      for (let index = start; index < source.length; index += 1) {
        const char = source[index];
        if (inString) {
          if (escaped) escaped = false;
          else if (char === '\\') escaped = true;
          else if (char === '"') inString = false;
          continue;
        }
        if (char === '"') { inString = true; continue; }
        if (char === '{' || char === '[') stack.push(char);
        if (char === '}' || char === ']') {
          const opening = stack.pop();
          if ((opening === '{' && char !== '}') || (opening === '[' && char !== ']')) break;
          if (!stack.length) {
            try { return JSON.parse(source.slice(start, index + 1)); } catch (_) { break; }
          }
        }
      }
    }
    throw new Error('invalid JSON');
  }

  function applyAi(state, jsonText) {
    let data;
    try {
      data = extractJson(jsonText);
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('invalid JSON shape');
    } catch (_) {
      return { matrix: [], questions: [], tasksPatch: [], errors: ['Không đọc được JSON'] };
    }
    const reqIds = new Set(reqList(state).map((req) => req.id));
    const frameBases = new Set(screensFor(state).map((screen) => screen.base));
    const errors = [];
    const matrix = [];
    (Array.isArray(data.matrix) ? data.matrix : []).forEach((row) => {
      if (!row || typeof row !== 'object' || !matrixStatuses.has(row.status)) return;
      const reqId = row.reqId ?? null;
      const frameBase = row.frameBase ?? null;
      if (reqId !== null && !reqIds.has(reqId)) {
        errors.push('Bỏ dòng matrix: reqId ' + reqId + ' không tồn tại');
        return;
      }
      if (frameBase !== null && !frameBases.has(frameBase)) {
        errors.push('Bỏ dòng matrix: màn ' + frameBase + ' không tồn tại');
        return;
      }
      matrix.push({ reqId, frameBase, status: row.status, score: Number(row.score) || 0, note: String(row.note || ''), by: 'ai' });
    });
    const questions = Array.from(new Set((Array.isArray(data.questions) ? data.questions : []).filter((question) => typeof question === 'string')));
    const tasksPatch = (Array.isArray(data.tasks) ? data.tasks : [])
      .filter((task) => task && taskTypes.has(task.type) && complexities.has(task.complexity))
      .map((task) => ({
        title: String(task.title || ''),
        type: task.type,
        complexity: task.complexity,
        reqIds: Array.isArray(task.reqIds) ? task.reqIds.filter((id) => typeof id === 'string') : [],
        frameBases: Array.isArray(task.frameBases) ? task.frameBases.filter((base) => typeof base === 'string') : [],
        note: String(task.note || '')
      }));
    return { matrix, questions, tasksPatch, errors };
  }

  function safeState(state) {
    const copy = JSON.parse(JSON.stringify(state || {}));
    const stripTokens = (item) => {
      if (Array.isArray(item)) item.forEach(stripTokens);
      else if (item && typeof item === 'object') {
        Object.keys(item).forEach((key) => {
          if (/token|api.?key|secret|password|authorization/i.test(key)) delete item[key];
          else stripTokens(item[key]);
        });
      }
    };
    stripTokens(copy);
    return copy;
  }

  const api = { jira, workbook, flow, markdown, handoffFiles, aiPrompt, applyAi, safeState };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TPExport = api;
})(typeof self !== 'undefined' ? self : this);
