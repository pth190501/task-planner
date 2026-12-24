(function (root) {
  'use strict';

  // Hệ số mặc định cần leader hiệu chỉnh theo năng lực và quy trình của team.
  const DEFAULT_FACTORS = {
    base: {
      'screen-new': { S: 1, M: 2, L: 3.5 },
      'screen-update': { S: 0.5, M: 1, L: 2 },
      api: { S: 0.5, M: 1, L: 2 },
      qc: { S: 0.5, M: 1, L: 2 },
      logic: { S: 0.5, M: 1, L: 2 },
      sdk: { S: 2, M: 3, L: 5 }
    },
    perState: 0.25,
    riskBuffer: { Low: 0.1, Medium: 0.25, High: 0.5 },
    integrationRatio: 0.15,
    focusFactor: 0.7
  };

  const apiPattern = /(\b(?:GET|POST|PATCH|PUT|DELETE)\s+\/|api|endpoint|service|request|response|tích hợp hệ thống|backend)/i;
  const sdkPattern = /(sdk|thư viện|third.?party|ekyc|payment gateway|firebase)/i;
  const updatePattern = /(sửa|cập nhật|chỉnh|update|thay đổi|bổ sung)/i;
  const sensitivePattern = /(thanh toán|payment|otp|đăng nhập|login|bảo mật|token|tiền)/i;

  function round05(value) {
    return Math.round((Number(value) || 0) * 2) / 2;
  }

  function numberOr(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? number : fallback;
  }

  function factorConfig(factors) {
    const input = factors && typeof factors === 'object' ? factors : {};
    const base = {};
    Object.entries(DEFAULT_FACTORS.base).forEach(([type, sizes]) => {
      base[type] = { ...sizes, ...(input.base && input.base[type] || {}) };
    });
    Object.entries(input.base || {}).forEach(([type, sizes]) => {
      if (!base[type] && sizes && typeof sizes === 'object') base[type] = { ...sizes };
    });
    const riskBuffer = {};
    Object.entries(DEFAULT_FACTORS.riskBuffer).forEach(([risk, value]) => {
      riskBuffer[risk] = numberOr(input.riskBuffer && input.riskBuffer[risk], value);
    });
    return {
      base,
      perState: numberOr(input.perState, DEFAULT_FACTORS.perState),
      riskBuffer,
      integrationRatio: numberOr(input.integrationRatio, DEFAULT_FACTORS.integrationRatio),
      focusFactor: numberOr(input.focusFactor, DEFAULT_FACTORS.focusFactor)
    };
  }

  function estimate(task, factors) {
    const config = factorConfig(factors);
    const typeBase = config.base[task.type] || {};
    const fallback = DEFAULT_FACTORS.base[task.type] && DEFAULT_FACTORS.base[task.type][task.complexity] || 0;
    const base = numberOr(typeBase[task.complexity], fallback);
    const screen = task.type === 'screen-new' || task.type === 'screen-update';
    const statesCount = screen ? numberOr(task.statesCount, 0) : 0;
    const m = base + config.perState * statesCount;
    const risk = numberOr(config.riskBuffer[task.risk], config.riskBuffer.Low);
    const o = m * 0.7;
    const p = m * (1.5 + risk);
    const days = round05(((o + 4 * m + p) / 6) * (1 + risk));
    return { o, m, p, days };
  }

  function taskComplexity(count) {
    return count <= 3 ? 'S' : count <= 8 ? 'M' : 'L';
  }

  function screenComplexity(screen, reqIds) {
    const size = (Array.isArray(screen.states) ? screen.states.length : 0) + reqIds.length;
    const nodes = Number(screen.nodeCount) || 0;
    if (size <= 2 && nodes < 150) return 'S';
    if (size <= 5 && nodes < 400) return 'M';
    return 'L';
  }

  function riskFor(type, complexity, text) {
    if (type === 'sdk' || complexity === 'L') return 'High';
    if (sensitivePattern.test(String(text || ''))) return 'Medium';
    return 'Low';
  }

  function advice(risk) {
    if (risk === 'High') return { model: 'Opus', effort: 'HIGH' };
    if (risk === 'Medium') return { model: 'Sonnet', effort: 'MEDIUM' };
    return { model: 'Haiku', effort: 'LOW' };
  }

  function makeTask({ title, type, complexity, reqIds = [], frameBases = [], statesCount = 0, text = '' }, factors) {
    const risk = riskFor(type, complexity, text);
    const task = {
      id: '', title, type, complexity, reqIds, frameBases, dependsOn: [], owner: '', days: 0,
      est: { o: 0, m: 0, p: 0 }, risk, ...advice(risk),
      note: '', locked: false, statesCount
    };
    const result = estimate(task, factors);
    task.days = result.days;
    task.est = { o: result.o, m: result.m, p: result.p };
    return task;
  }

  function teamDetails(team) {
    const lines = Array.isArray(team) ? team : String(team || '').split(/\r?\n/);
    const found = new Set();
    return lines.map((line) => {
      const parts = String(line || '').trim().split(/\s+-\s+/);
      const name = parts.shift().trim();
      const specialty = parts.join(' - ').trim();
      if (!name || found.has(name)) return null;
      found.add(name);
      return { name, specialty };
    }).filter(Boolean);
  }

  function members(team) {
    return teamDetails(team).map((member) => member.name);
  }

  function taskSignature(task) {
    if (task.type === 'api' && task.reqIds?.length === 1 && !task.locked) return JSON.stringify(['api',task.reqIds[0]]);
    const sorted = (items) => (Array.isArray(items) ? items : []).map(String).sort();
    return JSON.stringify([task.type || '', task.title || '', sorted(task.reqIds), sorted(task.frameBases)]);
  }

  function specialtyMatches(specialty, type) {
    const words = new Set(String(specialty || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
    const tester = ['qa','qc','test','tester'].some(word => words.has(word));
    if (type === 'qc') return tester;
    if (tester) return false;
    if (!specialty || ['dev','developer','fullstack'].some(word => words.has(word))) return true;
    const wanted = type === 'api' ? ['api','network','backend']
      : type === 'sdk' ? ['sdk','ios','android'] : type === 'integration' ? ['ui','ios','android','uikit','swiftui','backend','web','api']
      : ['ui','uikit','swiftui','ios','android','web','frontend','logic'];
    return wanted.some((word) => words.has(word));
  }

  function assignOwners(tasks, lockedTasks, team) {
    const people = teamDetails(team);
    if (!people.length) return;
    const loads = new Map(people.map((person) => [person.name, 0]));
    lockedTasks.forEach((task) => {
      if (task.type !== 'pending' && loads.has(task.owner)) loads.set(task.owner, loads.get(task.owner) + (Number(task.days) || 0));
    });
    const assignable = tasks.map((task, index) => ({ task, index }))
      .filter(({ task }) => !lockedTasks.includes(task) && task.type !== 'pending')
      .sort((a, b) => (Number(b.task.days) || 0) - (Number(a.task.days) || 0) || a.index - b.index);
    assignable.forEach(({ task }) => {
      const pool = people.filter(person => specialtyMatches(person.specialty,task.type));
      if (!pool.length) { task.owner = ''; return; }
      pool.sort((a, b) => loads.get(a.name) - loads.get(b.name));
      const owner = pool[0];
      task.owner = owner.name;
      loads.set(owner.name, loads.get(owner.name) + (Number(task.days) || 0));
    });
  }

  function build(reqs, screens, matrix, prevTasks, factors, team, context = {}) {
    const requirements = Array.isArray(reqs) ? reqs : [];
    const figmaScreens = Array.isArray(screens) ? screens : [];
    const rows = Array.isArray(matrix) ? matrix : [];
    const previous = Array.isArray(prevTasks) ? prevTasks : [];
    const lockedTasks = previous.filter((task) => task && (task.locked || task.daysEdited || task.by === "ai")).map((task) => ({ ...task }));
    const lockedTitles = new Set(lockedTasks.map(task => String(task.title || '').trim()));
    const reqById = new Map(requirements.map((req) => [req.id, req]));
    const drafts = [];
    const rules = (context.rules || []).filter(r => !r.stale);
    const workload = ids => rules.filter(r => r.reqId ? ids.includes(r.reqId)
      : !r.sourceId || ids.some(id => reqById.get(id)?.sourceId === r.sourceId)).length;
    const apiByReq = new Map();

    const seenBases = new Set();

    figmaScreens.forEach((screen) => {
      const base = String(screen.base || '').trim();
      if (!base || seenBases.has(base)) return;
      const linkedRows = rows.filter((row) => ['matched', 'weak'].includes(row.status) && row.frameBase === base);
      if (!linkedRows.length) return;
      seenBases.add(base);
      const reqIds = Array.from(new Set(linkedRows.map((row) => row.reqId).filter((id) => reqById.has(id))));
      const linkedReqs = reqIds.map((id) => reqById.get(id));
      const text = linkedReqs.map((req) => String(req.text || '')).join('\n');
      const type = updatePattern.test(text) ? 'screen-update' : 'screen-new';
      const complexity = screenComplexity(screen, reqIds);
      drafts.push(makeTask({ title: `Màn ${base}`, type, complexity, reqIds, frameBases: [base], statesCount: Array.isArray(screen.states) ? screen.states.length : 0, text }, factors));

      for (const req of linkedReqs) {
        if (!apiPattern.test(req.text || '')) continue;
        if (!apiByReq.has(req.id)) apiByReq.set(req.id,new Set());
        apiByReq.get(req.id).add(base);
      }
    });

    for (const [id,bases] of apiByReq) {
      const req = reqById.get(id);
      drafts.push(makeTask({title:'API cho '+req.title+' · '+id,type:'api',complexity:taskComplexity(workload([id])),
        reqIds:[id],frameBases:[...bases],text:req.text},factors));
    }

    rows.filter((row) => row.status === 'doc-only').forEach((row) => {
      const req = reqById.get(row.reqId);
      if (!req) return;
      const text = String(req.text || '');
      const type = apiPattern.test(text) ? 'api' : sdkPattern.test(text) ? 'sdk' : 'logic';
      drafts.push(makeTask({ title: req.title, type, complexity: taskComplexity(workload([req.id])), reqIds: [req.id], text }, factors));
    });

    rows.filter((row) => row.status === 'figma-only').forEach((row) => {
      const base = String(row.frameBase || '').trim();
      if (!base) return;
      drafts.push({
        id: '', title: `Chờ xác nhận: ${base}`, type: 'pending', complexity: 'S', reqIds: [], frameBases: [base],
        dependsOn: [], owner: '', days: 0, est: { o: 0, m: 0, p: 0 }, risk: 'Low', model: 'Haiku', effort: 'LOW',
        note: '', locked: false, statesCount: 0
      });
    });

    for (const draft of drafts) {
      const count = workload(draft.reqIds);
      draft.basis = count + ' quy tắc / trường / nhánh / API · ' + draft.statesCount + ' trạng thái';
      if (draft.type.startsWith('screen') && count > 3) {
        draft.complexity = draft.complexity === 'L' ? 'L' : taskComplexity(count);
        draft.risk = riskFor(draft.type,draft.complexity,draft.reqIds.map(id => reqById.get(id)?.text).join(' '));
        const {o,m,p,days} = estimate(draft,factors);
        Object.assign(draft,{days,est:{o,m,p},...advice(draft.risk)});
      }
    }
    const cases = (context.cases || []).filter(c => rules.some(r => r.id === c.ruleId));
    if (cases.length) {
      const platforms = [...new Set((context.frames || []).map(f => f.platform).filter(Boolean))];
      const phases = [['study','Đọc tài liệu QC'],['design','Soạn test case'],['data','Chuẩn bị dữ liệu'],
        ...(platforms.length ? platforms : ['Chung']).map(platform => ['run','Thực thi · '+platform]),
        ['retest','Retest'],['regression','Regression'],['report','Báo cáo QC']];
      for (const [phase,title] of phases) {
        const task = makeTask({title,type:'qc',complexity:taskComplexity(cases.length),
          reqIds:[...new Set(cases.map(c => c.reqId).filter(Boolean))]},factors);
        drafts.push({...task,phase,basis:cases.length+' test case',caseIds:cases.map(c => c.id)});
      }
    }
    const fresh = drafts.filter(task => !lockedTitles.has(task.title.trim()) &&
      !lockedTasks.some(old => old.type === task.type && (task.type === 'api'
        ? task.reqIds.some(id => old.reqIds?.includes(id))
        : task.frameBases.length && old.frameBases?.some(base => task.frameBases.includes(base)))));
    const lockedIntegrations = lockedTasks.filter((task) => task.type === 'integration');
    const regularLocked = lockedTasks.filter((task) => task.type !== 'integration');
    const dev = [...regularLocked,...fresh].filter(t => !['pending','qc'].includes(t.type));
    const integrations = lockedIntegrations.length ? lockedIntegrations : !dev.length ? [] : [(() => {
      const total = dev.reduce((sum, task) => sum + (Number(task.days) || 0), 0);
      const days = Math.max(1, round05(total * factorConfig(factors).integrationRatio));
      return {
        id: '', title: 'Tích hợp & bàn giao build', type: 'integration', complexity: 'S', reqIds: [], frameBases: [],
        owner: '', days, est: { o: days, m: days, p: days }, risk: 'Low', model: 'Haiku', effort: 'LOW',
        note: '', locked: false, statesCount: 0
      };
    })()];
    const integrationTitles = new Set(integrations.map((task) => task.title));
    const tasks = [...regularLocked, ...fresh.filter((task) => !integrationTitles.has(task.title)), ...integrations];
    const previousBySignature = new Map();
    previous.forEach((task) => {
      if (!task || !task.id) return;
      const key = taskSignature(task.type === 'integration' && task.title === 'Ghép nối & kiểm thử'
        ? {...task,title:'Tích hợp & bàn giao build'} : task);
      if (!previousBySignature.has(key)) previousBySignature.set(key, task);
    });
    const reservedIds = new Set(previous.map((task) => task && task.id).filter(Boolean).map(String));
    const assignedIds = new Set(lockedTasks.map((task) => String(task.id || '')).filter(Boolean));
    let nextId = previous.reduce((highest, task) => {
      const match = String(task.id || '').match(/^T(\d+)$/);
      return match ? Math.max(highest, Number(match[1])) : highest;
    }, 0) + 1;
    tasks.forEach((task) => {
      if (task.locked && task.id) return;
      const previousTask = previousBySignature.get(taskSignature(task));
      if (previousTask && previousTask.id && !assignedIds.has(String(previousTask.id))) {
        task.id = String(previousTask.id);
        task.review = previousTask.review || Boolean(task.reqIds?.some(id => reqById.get(id)?.review));
        if (Array.isArray(previousTask.dependsOn)) task.dependsOn = previousTask.dependsOn.slice();
        assignedIds.add(task.id);
        return;
      }
      while (reservedIds.has(`T${nextId}`) || assignedIds.has(`T${nextId}`)) nextId += 1;
      task.id = `T${nextId}`;
      reservedIds.add(task.id);
      assignedIds.add(task.id);
      nextId += 1;
    });
    const integration = tasks.find((task) => task.type === 'integration');
    if (integration && (!integration.locked || !Array.isArray(integration.dependsOn))) {
      integration.dependsOn = dev.map(t => t.id);
    }
    const before = {design:['study'],data:['design'],run:['data'],retest:['run'],regression:['retest'],report:['regression']};
    for (const task of tasks) {
      if (lockedTasks.includes(task)) {
        if (task.reqIds?.some(id => !reqById.has(id) || reqById.get(id).review)) task.review = true;
        continue;
      }
      if (task.phase) {
        task.dependsOn = tasks.filter(t => before[task.phase]?.includes(t.phase) ||
          (task.phase === 'run' && t.type === 'integration')).map(t => t.id);
      } else if (task.type.startsWith('screen')) {
        const auto = tasks.filter(t => t.type === 'api' && t.reqIds?.some(id => task.reqIds.includes(id))).map(t => t.id);
        const previousAuto = previousBySignature.get(taskSignature(task))?.autoDependencies || [];
        task.dependsOn = [...new Set([...task.dependsOn.filter(id => !previousAuto.includes(id)), ...auto])];
        task.autoDependencies = auto;
      }
    }
    assignOwners(tasks, lockedTasks, team);
    return tasks;
  }

  function criticalPath(tasks) {
    const allTasks = Array.isArray(tasks) ? tasks.filter((task) => task && typeof task === 'object') : [];
    const allById = new Map();
    for (const task of allTasks) {
      const id = String(task.id || '');
      if (!id) return { duration: 0, path: [], items: [], error: 'Task chưa có ID' };
      if (allById.has(id)) return { duration: 0, path: [], items: [], error: `Trùng ID task ${id}` };
      allById.set(id, task);
    }
    const nodes = allTasks.filter((task) => task.type !== 'pending');
    const byId = new Map(nodes.map((task) => [String(task.id), task]));
    const dependencies = new Map();
    const successors = new Map(nodes.map((task) => [String(task.id), []]));
    const indegree = new Map(nodes.map((task) => [String(task.id), 0]));
    for (const task of nodes) {
      const id = String(task.id);
      const deps = Array.from(new Set((Array.isArray(task.dependsOn) ? task.dependsOn : []).map(String)));
      for (const dependencyId of deps) {
        if (dependencyId === id) return { duration: 0, path: [], items: [], error: `Task ${id} không thể phụ thuộc vào chính nó` };
        const dependency = allById.get(dependencyId);
        if (!dependency) return { duration: 0, path: [], items: [], error: `Không tìm thấy task phụ thuộc ${dependencyId}` };
        if (dependency.type === 'pending') return { duration: 0, path: [], items: [], error: `Không thể phụ thuộc vào task chờ xác nhận ${dependencyId}` };
        successors.get(dependencyId).push(id);
        indegree.set(id, indegree.get(id) + 1);
      }
      dependencies.set(id, deps);
    }

    const queue = nodes.filter((task) => indegree.get(String(task.id)) === 0).map((task) => String(task.id));
    const order = [];
    for (let index = 0; index < queue.length; index += 1) {
      const id = queue[index];
      order.push(id);
      successors.get(id).forEach((next) => {
        indegree.set(next, indegree.get(next) - 1);
        if (indegree.get(next) === 0) queue.push(next);
      });
    }
    if (order.length !== nodes.length) return { duration: 0, path: [], items: [], error: 'Có vòng lặp trong quan hệ phụ thuộc' };

    const durationFor = (task) => {
      const days = Number(task.days);
      return Number.isFinite(days) ? Math.max(0, days) : 0;
    };
    const earliestStart = new Map();
    const earliestFinish = new Map();
    const predecessor = new Map();
    order.forEach((id) => {
      let start = 0;
      let previousId = null;
      dependencies.get(id).forEach((dependencyId) => {
        const finish = earliestFinish.get(dependencyId) || 0;
        if (finish > start) {
          start = finish;
          previousId = dependencyId;
        }
      });
      earliestStart.set(id, start);
      earliestFinish.set(id, start + durationFor(byId.get(id)));
      if (previousId) predecessor.set(id, previousId);
    });
    const duration = Math.max(0, ...earliestFinish.values());
    const latestStart = new Map();
    const latestFinish = new Map();
    order.slice().reverse().forEach((id) => {
      const nextTasks = successors.get(id);
      const finish = nextTasks.length ? Math.min(...nextTasks.map((next) => latestStart.get(next))) : duration;
      latestFinish.set(id, finish);
      latestStart.set(id, finish - durationFor(byId.get(id)));
    });
    const endId = order.find((id) => earliestFinish.get(id) === duration);
    const path = [];
    for (let id = endId; id; id = predecessor.get(id)) path.unshift(id);
    const items = nodes.map((task) => {
      const id = String(task.id);
      const slack = Math.max(0, Math.round((latestStart.get(id) - earliestStart.get(id)) * 100) / 100);
      return {
        id,
        earliestStart: earliestStart.get(id),
        earliestFinish: earliestFinish.get(id),
        latestStart: latestStart.get(id),
        latestFinish: latestFinish.get(id),
        slack,
        critical: slack < 0.01
      };
    });
    return { duration, path, items, error: '' };
  }

  function utcDay(value) {
    const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    return date.toISOString().slice(0, 10) === value ? date : null;
  }

  function workdaysBetween(today, deadline) {
    const start = utcDay(today);
    const end = utcDay(deadline);
    if (!start || !end || end < start) return 0;
    const first = start.getTime() + 86400000;
    let days = 0;
    for (let time = first; time <= end.getTime(); time += 86400000) {
      const weekday = new Date(time).getUTCDay();
      if (weekday !== 0 && weekday !== 6) days += 1;
    }
    return days;
  }

  function schedule(tasks, team, today, config, calendar, ba, scenario) {
    const start = utcDay(today);
    const people = teamDetails(team);
    const blocked = message => ({error:message,rows:[]});
    if (!start || !config.focusFactor) return blocked('Thiếu ngày hoặc năng lực');
    const rows = [];
    const pending = new Map();
    const done = new Set();
    const holidays = new Set((calendar.holidays || '').split(/[\s,]+/));
    const off = new Set((calendar.leave || '').split('\n').map(v => v.trim()));
    for (const t of tasks) {
      if (t.type === 'pending') continue;
      if (t.progress === 'Xong') { done.add(t.id); continue; }
      const person = people.find(p => p.name === t.owner);
      if (!person || !specialtyMatches(person.specialty,t.type)) return blocked(t.id+' thiếu người đúng vai trò');
      const capacity = Number(calendar['capacity:'+person.name] ?? config.focusFactor);
      if (!(capacity > 0 && capacity <= 1)) return blocked('Năng lực cần lớn hơn 0 và tối đa 1');
      if (t.progress === 'Bị chặn' && !utcDay(t.available)) return blocked(t.id+' chưa có ngày gỡ chặn');
      const question = ba.find(q => q.taskId === t.id && q.status !== 'Đã trả lời');
      if (question) return blocked(t.id+' chờ BA · '+question.text);
      const estimate = t.daysEdited || !t.est ? t.days : scenario === 'o' ? Math.min(t.days,t.est.o)
        : scenario === 'p' ? Math.max(t.days,t.est.p) : t.days;
      const remaining = Number(estimate)*(1-Math.min(100,Math.max(0,Number(t.percent)||0))/100);
      if (!Number.isFinite(remaining) || remaining < 0) return blocked(t.id+' thiếu estimate');
      pending.set(t.id,{t,remaining,capacity,row:{id:t.id,title:t.title,owner:t.owner,days:[]}});
    }
    let finishDate = today;
    for (let i=1; pending.size && i<=3650; i++) {
      const date = new Date(start.getTime()+i*86400000);
      const day = date.toISOString().slice(0,10);
      if ([0,6].includes(date.getUTCDay()) || holidays.has(day)) continue;
      const used = new Map();
      const finished = [];
      for (const entry of pending.values()) {
        const {t,row,capacity} = entry;
        if ((t.dependsOn || []).some(id => !done.has(id)) || day < (t.available || '') ||
          (t.phase === 'run' && day < (calendar.build || '')) || off.has(t.owner+' '+day)) continue;
        const spent = used.get(t.owner) || 0;
        if (spent >= capacity-1e-8) continue;
        const amount = Math.min(capacity-spent,entry.remaining);
        used.set(t.owner,spent+amount);
        entry.remaining -= amount;
        row.startDate ||= day;
        row.days.push(day);
        if (entry.remaining < 1e-8) {
          row.finishDate = day;
          finishDate = day;
          rows.push(row);
          finished.push(t.id);
        }
      }
      for (const id of finished) { pending.delete(id); done.add(id); }
    }
    if (pending.size) return blocked('Không xếp xong trong 10 năm');
    return {finishDate,rows,drivers:rows.filter(r => r.finishDate === finishDate).map(r => r.id)};
  }

  function summary(tasks, deadline, team, today, factors, calendar = {}, ba = []) {
    const items = Array.isArray(tasks) ? tasks : [];
    const byOwner = {};
    let total = 0;
    let rawBuffer = 0;
    items.forEach((task) => {
      if (task.type === 'pending') return;
      const days = Number(task.days) || 0;
      total += days;
      if (task.owner) byOwner[task.owner] = (byOwner[task.owner] || 0) + days;
      const est = task.est || {};
      const hasEst = ['o', 'm', 'p'].every((key) => Number.isFinite(Number(est[key])));
      const pert = hasEst ? (Number(est.o) + 4 * Number(est.m) + Number(est.p)) / 6 : days;
      rawBuffer += days - pert;
    });
    const workdaysLeft = workdaysBetween(today, deadline);
    const config = factorConfig(factors);
    const capacity = workdaysLeft * members(team).length * config.focusFactor;
    const path = criticalPath(items);
    const scenarios = ['o','m','p'].map(mode => path.error ? {error:path.error,rows:[]} :
      schedule(items,team,today,config,calendar,ba,mode));
    const likely = scenarios[1];
    const finishDate = likely.finishDate;
    const remainingPath = criticalPath(items.map(t => ({...t,days:t.progress === 'Xong' ? 0 :
      (Number(t.days)||0)*(1-(Number(t.percent)||0)/100)})));
    let verdict = 'Chưa có hạn chót';
    if (path.error) verdict = 'Chưa xác định — '+path.error;
    else if (!items.some(t => t.type !== 'pending')) verdict = 'Chưa có task để xếp lịch';
    else if (utcDay(deadline) && remainingPath.duration > workdaysLeft) verdict = 'Không kịp — đường găng vượt số ngày còn lại';
    else if (likely.error) verdict = 'Chưa xác định — '+likely.error;
    else if (utcDay(deadline)) verdict = finishDate > deadline ? 'Không kịp' : finishDate === deadline ? 'Sát' : 'Kịp';
    if (finishDate && items.length) verdict += ' · dự kiến ' + finishDate;
    return { total, buffer: round05(rawBuffer), byOwner, workdaysLeft, capacity, verdict, finishDate, scenarios };
  }

  const api = { DEFAULT_FACTORS, build, estimate, summary, members, criticalPath };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TPEstimate = api;
})(typeof self !== 'undefined' ? self : this);
