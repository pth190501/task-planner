(function (root) {
  'use strict';

  // Hệ số mặc định cần leader hiệu chỉnh theo năng lực và quy trình của team.
  const DEFAULT_FACTORS = {
    base: {
      'screen-new': { S: 1, M: 2, L: 3.5 },
      'screen-update': { S: 0.5, M: 1, L: 2 },
      api: { S: 0.5, M: 1, L: 2 },
      logic: { S: 0.5, M: 1, L: 2 },
      sdk: { S: 2, M: 3, L: 5 }
    },
    perState: 0.25,
    riskBuffer: { Low: 0.1, Medium: 0.25, High: 0.5 },
    integrationRatio: 0.15,
    focusFactor: 0.7
  };

  const apiPattern = /(api|endpoint|service|request|response|tích hợp hệ thống|backend)/i;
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

  function taskComplexity(text) {
    const length = String(text || '').length;
    return length < 300 ? 'S' : length < 1000 ? 'M' : 'L';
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
    const sorted = (items) => (Array.isArray(items) ? items : []).map(String).sort();
    return JSON.stringify([task.type || '', task.title || '', sorted(task.reqIds), sorted(task.frameBases)]);
  }

  function specialtyMatches(specialty, type) {
    const words = new Set(String(specialty || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
    const wanted = type === 'screen-new' || type === 'screen-update' ? ['ui', 'uikit', 'swiftui', 'man']
      : type === 'api' ? ['api', 'network', 'backend']
        : type === 'sdk' ? ['sdk'] : [];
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
      .filter(({ task }) => !task.locked && task.type !== 'pending')
      .sort((a, b) => (Number(b.task.days) || 0) - (Number(a.task.days) || 0) || a.index - b.index);
    assignable.forEach(({ task }) => {
      const least = Math.min(...loads.values());
      const preferred = people.filter((person) => specialtyMatches(person.specialty, task.type) && loads.get(person.name) - least <= 1);
      const pool = preferred.length ? preferred : [...people];
      pool.sort((a, b) => loads.get(a.name) - loads.get(b.name));
      const owner = pool[0];
      task.owner = owner.name;
      loads.set(owner.name, loads.get(owner.name) + (Number(task.days) || 0));
    });
  }

  function build(reqs, screens, matrix, prevTasks, factors, team) {
    const requirements = Array.isArray(reqs) ? reqs : [];
    const figmaScreens = Array.isArray(screens) ? screens : [];
    const rows = Array.isArray(matrix) ? matrix : [];
    const previous = Array.isArray(prevTasks) ? prevTasks : [];
    const lockedTasks = previous.filter((task) => task && task.locked).map((task) => ({ ...task }));
    const lockedTitles = new Set(lockedTasks.map((task) => String(task.title || '').trim()));
    const reqById = new Map(requirements.map((req) => [req.id, req]));
    const drafts = [];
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

      const apiReqs = linkedRows.filter((row) => row.status === 'matched').map((row) => reqById.get(row.reqId)).filter((req) => req && apiPattern.test(String(req.text || '')));
      if (apiReqs.length) {
        const apiText = apiReqs.map((req) => req.text || '').join('\n');
        drafts.push(makeTask({ title: `API cho ${base}`, type: 'api', complexity: taskComplexity(apiText), reqIds: Array.from(new Set(apiReqs.map((req) => req.id))), frameBases: [base], text: apiText }, factors));
      }
    });

    rows.filter((row) => row.status === 'doc-only').forEach((row) => {
      const req = reqById.get(row.reqId);
      if (!req) return;
      const text = String(req.text || '');
      const type = apiPattern.test(text) ? 'api' : sdkPattern.test(text) ? 'sdk' : 'logic';
      drafts.push(makeTask({ title: req.title, type, complexity: taskComplexity(text), reqIds: [req.id], text }, factors));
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

    const fresh = drafts.filter((task) => !lockedTitles.has(String(task.title || '').trim()));
    const lockedIntegrations = lockedTasks.filter((task) => task.type === 'integration');
    const regularLocked = lockedTasks.filter((task) => task.type !== 'integration');
    const integrations = lockedIntegrations.length ? lockedIntegrations : [(() => {
      const total = [...regularLocked, ...fresh].reduce((sum, task) => sum + (Number(task.days) || 0), 0);
      const days = Math.max(1, round05(total * factorConfig(factors).integrationRatio));
      return {
        id: '', title: 'Ghép nối & kiểm thử', type: 'integration', complexity: 'S', reqIds: [], frameBases: [],
        owner: '', days, est: { o: days, m: days, p: days }, risk: 'Low', model: 'Haiku', effort: 'LOW',
        note: '', locked: false, statesCount: 0
      };
    })()];
    const integrationTitles = new Set(integrations.map((task) => task.title));
    const tasks = [...regularLocked, ...fresh.filter((task) => !integrationTitles.has(task.title)), ...integrations];
    const previousBySignature = new Map();
    previous.forEach((task) => {
      if (!task || !task.id) return;
      const key = taskSignature(task);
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
      integration.dependsOn = tasks.filter((task) => task.id !== integration.id && task.type !== 'pending').map((task) => task.id);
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

  function summary(tasks, deadline, team, today, factors) {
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
    let verdict = 'Chưa có hạn chót';
    if (utcDay(deadline)) {
      verdict = capacity >= total * 1.1 ? 'Kịp' : capacity >= total ? 'Sát' : `Không kịp — thiếu ${round05(total - capacity).toLocaleString('vi-VN')} ngày công`;
    }
    return { total, buffer: round05(rawBuffer), byOwner, workdaysLeft, capacity, verdict };
  }

  const api = { DEFAULT_FACTORS, build, estimate, summary, members, criticalPath };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TPEstimate = api;
})(typeof self !== 'undefined' ? self : this);
