(function () {
  'use strict';

  const STORAGE_KEY = TPState.STORAGE_KEY;
  const LEGACY_STORAGE_KEY = TPState.LEGACY_STORAGE_KEY;
  const OLDEST_STORAGE_KEY = TPState.OLDEST_STORAGE_KEY;
  const figmaTokenKey = 'taskPlannerV6.figmaToken';
  const inputKeys = ['project', 'pasted', 'figmaUrl', 'figmaRaw', 'deadline', 'team'];
  const statusLabels = {
    matched: 'Khớp',
    weak: 'Cần xác nhận',
    'doc-only': 'Thiếu Figma',
    'figma-only': 'Chưa có trong tài liệu'
  };
  const typeLabels = {
    'screen-new': 'Màn mới',
    'screen-update': 'Cập nhật màn',
    api: 'API',
    logic: 'Logic',
    sdk: 'SDK',
    integration: 'Tích hợp',
    pending: 'Chờ xác nhận'
  };

  let stateStorageKey = STORAGE_KEY;
  let stateStorageFallbackKeys = [];
  let migrationNotice = '';

  function load() {
    let loaded;
    try {
      loaded = TPState.migrate(localStorage);
    } catch (_) {
      loaded = TPState.migrate(null);
    }
    stateStorageKey = loaded.storageKey;
    stateStorageFallbackKeys = loaded.fallbackKeys || [];
    migrationNotice = loaded.notice;
    return loaded.state;
  }

  let state = load();
  let saveTimer;
  let recomputeTimer;
  let toastTimer;
  let zipPromise;
  let activeFilter = 'all';
  const byId = (id) => document.getElementById(id);
  const toastElement = byId('toast');

  function showToast(message) {
    toastElement.textContent = message;
    toastElement.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastElement.hidden = true; }, 1800);
  }

  function persistNow() {
    clearTimeout(saveTimer);
    const serialized = JSON.stringify(state);
    try {
      localStorage.setItem(stateStorageKey, serialized);
    } catch (error) {
      const quota = error && (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED');
      const fallbackKey = stateStorageFallbackKeys[0];
      if (quota && fallbackKey && fallbackKey !== stateStorageKey) {
        try {
          localStorage.setItem(fallbackKey, serialized);
          if (localStorage.getItem(fallbackKey) !== serialized) throw new Error('Storage fallback readback mismatch');
          localStorage.removeItem(stateStorageKey);
          stateStorageKey = fallbackKey;
          stateStorageFallbackKeys = stateStorageFallbackKeys.slice(1);
          const fallbackVersion = fallbackKey === LEGACY_STORAGE_KEY ? 'V7' : fallbackKey === OLDEST_STORAGE_KEY ? 'V6' : 'cũ';
          migrationNotice = `Bộ nhớ đầy; project V8 được lưu lại trên khóa ${fallbackVersion} để giữ thay đổi mới.`;
          updateStorageSummary();
          showToast(migrationNotice);
          return;
        } catch (_) {}
      }
      showToast(quota ? 'Không đủ dung lượng lưu dự án; hãy xuất JSON hoặc bớt tài liệu.' : 'Không lưu được dự án trên máy này.');
    }
  }

  function save() {
    clearTimeout(saveTimer);
    updateStorageSummary();
    saveTimer = setTimeout(persistNow, 300);
  }

  function updateStorageSummary() {
    const format = (bytes) => bytes >= 1024 * 1024
      ? `${(bytes / (1024 * 1024)).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} MB`
      : `${(bytes / 1024).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} KB`;
    const bytes = new Blob([JSON.stringify(state)]).size;
    let backupBytes = 0;
    let backupVersion = '';
    try {
      const backupKey = stateStorageFallbackKeys[0];
      const backup = backupKey && localStorage.getItem(backupKey);
      if (backup) {
        backupBytes = new Blob([backup]).size;
        backupVersion = backupKey === LEGACY_STORAGE_KEY ? 'V7' : backupKey === OLDEST_STORAGE_KEY ? 'V6' : 'cũ';
      }
    } catch (_) {}
    byId('storageSummary').textContent = `Dữ liệu dự án khoảng ${format(bytes)}${backupBytes ? ` · khóa ${backupVersion} dự phòng ${format(backupBytes)}` : ''} · lưu trên máy`;
  }

  function syncInputs() {
    inputKeys.forEach((key) => { byId(key).value = state[key] ?? ''; });
  }

  function hasStepData(step) {
    if (step === 1) return state.sources.some((source) => source.status === 'ok') || Boolean(state.pasted.trim());
    if (step === 2) return state.matrix.length > 0;
    return state.tasks.length > 0;
  }

  function go(step, moveFocus = false) {
    const next = Number(step);
    if (![1, 2, 3].includes(next)) return;
    if (next > 1) recomputeNow();
    document.querySelectorAll('[data-panel]').forEach((panel) => {
      panel.hidden = Number(panel.dataset.panel) !== next;
    });
    document.querySelectorAll('[data-step]').forEach((button) => {
      if (Number(button.dataset.step) === next) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    });
    if (moveFocus) byId(`step${next}Title`).focus();
    try { sessionStorage.setItem('taskPlannerV6.step', String(next)); } catch (_) {}
  }

  function renderStepper() {
    document.querySelectorAll('[data-step]').forEach((button) => {
      const check = button.querySelector('.step-check');
      if (check) check.hidden = !hasStepData(Number(button.dataset.step));
    });
  }

  function appendText(parent, tag, text, className) {
    const element = document.createElement(tag);
    element.textContent = text;
    if (className) element.className = className;
    parent.append(element);
    return element;
  }

  function addLabeledControl(parent, control, id, labelText) {
    control.id = id;
    const label = appendText(parent, 'label', labelText, 'visually-hidden');
    label.htmlFor = id;
    parent.append(control);
  }

  function renderFiles() {
    const list = byId('fileList');
    list.replaceChildren();
    if (!state.sources.length) {
      appendText(list, 'li', 'Chưa có tài liệu. Thả file hoặc chọn file để bắt đầu.', 'empty-state muted');
      return;
    }
    state.sources.forEach((source) => {
      const item = document.createElement('li');
      const row = document.createElement('div');
      row.className = 'file-row';
      appendText(row, 'span', source.kind === 'xlsx' ? '▦' : source.kind === 'pptx' ? '▤' : '▧', 'file-kind');
      const info = document.createElement('div');
      info.className = 'file-info';
      appendText(info, 'div', source.name || 'Tài liệu', 'file-name');
      const details = [];
      if (source.meta && source.meta.pages) details.push(`${source.meta.pages} trang`);
      if (source.meta && source.meta.sheets) details.push(`${source.meta.sheets} sheet`);
      if (source.meta && source.meta.slides) details.push(`${source.meta.slides} slide`);
      if (details.length) appendText(info, 'div', details.join(' · '), 'file-meta');
      row.append(info);
      const statusText = source.status === 'ok' ? '✓ Đã đọc' : source.status === 'needs-ocr' ? '⚠ PDF scan, dán nội dung tay' : source.status === 'loading' ? 'Đang đọc' : source.status === 'error' ? source.warning || 'Không đọc được' : source.warning || '';
      const status = appendText(row, 'span', statusText, 'file-status');
      status.dataset.status = source.status || '';
      const actions = document.createElement('div');
      actions.className = 'footer-actions';
      const disclosure = document.createElement('details');
      const summary = appendText(disclosure, 'summary', 'Xem', 'button button-secondary');
      summary.tabIndex = 0;
      const preview = document.createElement('pre');
      preview.className = 'file-preview';
      preview.textContent = String(source.text || source.warning || 'Chưa có nội dung để xem.').slice(0, 2000);
      disclosure.append(preview);
      actions.append(disclosure);
      const remove = document.createElement('button');
      remove.className = 'button button-secondary';
      remove.type = 'button';
      remove.textContent = '✕';
      remove.setAttribute('aria-label', `Xóa ${source.name || 'tài liệu'}`);
      remove.addEventListener('click', () => {
        state.sources = state.sources.filter((itemSource) => itemSource.id !== source.id);
        recomputeNow();
      });
      actions.append(remove);
      row.append(actions);
      item.append(row);
      list.append(item);
    });
  }

  function renderFilters() {
    const counts = { all: state.matrix.length, matched: 0, weak: 0, 'doc-only': 0, 'figma-only': 0 };
    state.matrix.forEach((row) => { if (Object.hasOwn(counts, row.status)) counts[row.status] += 1; });
    document.querySelectorAll('[data-count]').forEach((label) => {
      label.textContent = String(counts[label.dataset.count] || 0);
    });
    document.querySelectorAll('[data-filter]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.filter === activeFilter));
    });
  }

  function frameEvidence(base) {
    const frames = state.frames.filter((frame) => frame.base === base);
    return {
      pages: Array.from(new Set(frames.map((frame) => frame.page).filter(Boolean))),
      ids: Array.from(new Set(frames.map((frame) => frame.id).filter(Boolean))),
      states: Array.from(new Set(frames.flatMap((frame) => frame.states || []).filter(Boolean)))
    };
  }

  function figmaNodeUrl(nodeId) {
    if (!state.figmaUrl || !nodeId) return '';
    if (/^F\d+$/.test(String(nodeId))) return '';
    try {
      const url = new URL(state.figmaUrl);
      if (!TPFigma.fileKey(url.href)) return '';
      url.searchParams.set('node-id', String(nodeId).replace(':', '-'));
      return url.href;
    } catch (_) {
      return '';
    }
  }

  function appendFigmaLink(parent, base) {
    const evidence = frameEvidence(base);
    const href = figmaNodeUrl(evidence.ids[0]);
    if (!href) return;
    const link = appendText(parent, 'a', 'Mở trên Figma', 'muted');
    link.href = href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }

  function matchExplanation(req, row, screen) {
    const by = row.by === 'manual' ? 'Sửa tay' : row.by === 'ai' ? 'AI' : 'Đối chiếu cục bộ';
    if (!req) return `${by} · màn chưa có yêu cầu liên kết · điểm ${Number(row.score || 0).toFixed(2)}`;
    if (!screen) return `${by} · yêu cầu chưa có màn liên kết · điểm ${Number(row.score || 0).toFixed(2)}`;
    const names = [screen.base, ...screen.states.map((value) => `${screen.base} ${value}`)];
    let titleScore = 0;
    let textScore = 0;
    names.forEach((name) => {
      titleScore = Math.max(titleScore, TPCompare.score(req.title, name));
      textScore = Math.max(textScore, 0.8 * TPCompare.score(String(req.text || '').slice(0, 200), name));
    });
    const title = TPReq.norm(req.title);
    const target = TPReq.norm(screen.base);
    const basis = by !== 'Đối chiếu cục bộ' ? by
      : title.includes(target) || target.includes(title) ? 'Khớp chuỗi tên'
        : titleScore || textScore ? 'Khớp từ khóa/từ đồng nghĩa' : 'Không có tín hiệu khớp';
    return `${basis} · tên ${titleScore.toFixed(2)} · nội dung ×0,8 ${textScore.toFixed(2)} · tổng ${Number(row.score || 0).toFixed(2)}`;
  }

  function renderMatrix() {
    const body = byId('matrixBody');
    body.replaceChildren();
    const rows = state.matrix.map((row, index) => ({ row, index }))
      .filter(({ row }) => activeFilter === 'all' || row.status === activeFilter);
    if (!rows.length) {
      const tr = document.createElement('tr');
      const cell = appendText(tr, 'td', state.matrix.length ? 'Không có dòng nào trong trạng thái này.' : 'Chưa có dữ liệu đối chiếu. Hãy thêm tài liệu và danh sách màn ở bước 1.', 'empty-row');
      cell.colSpan = 4;
      body.append(tr);
      renderFilters();
      return;
    }
    const screens = TPFigma.group(state.frames);
    rows.forEach(({ row, index }) => {
      const requirement = state.reqs.find((req) => req.id === row.reqId);
      const frame = screens.find((item) => item.base === row.frameBase);
      const tr = document.createElement('tr');
      const reqCell = document.createElement('td');
      appendText(reqCell, 'strong', requirement ? `${requirement.id} ${requirement.title}` : '—');
      if (requirement && requirement.ref) appendText(reqCell, 'div', requirement.ref, 'muted');
      const frameCell = document.createElement('td');
      if (row.reqId !== null) {
        const select = document.createElement('select');
        select.className = 'matrix-select';
        select.setAttribute('aria-label', `Màn Figma cho ${requirement ? requirement.title : row.reqId}`);
        const empty = document.createElement('option');
        empty.value = '';
        empty.textContent = '— chọn màn —';
        select.append(empty);
        if (row.frameBase && !screens.some((screen) => screen.base === row.frameBase)) {
          const stale = document.createElement('option');
          stale.value = row.frameBase;
          stale.textContent = row.frameBase;
          select.append(stale);
        }
        screens.forEach((screen) => {
          const option = document.createElement('option');
          option.value = screen.base;
          option.textContent = screen.base + (screen.states.length ? ' / ' + screen.states.join(', ') : '');
          select.append(option);
        });
        select.value = row.frameBase || '';
        const selectLabel = `Màn Figma cho ${requirement ? requirement.title : row.reqId}`;
        addLabeledControl(frameCell, select, `matrix-frame-${index}`, selectLabel);
        if (frame) {
          const evidence = frameEvidence(frame.base);
          const source = [evidence.pages.join(', '), evidence.ids.length ? `Node ${evidence.ids.join(', ')}` : '', evidence.states.length ? `State ${evidence.states.join(', ')}` : ''].filter(Boolean).join(' · ');
          if (source) appendText(frameCell, 'div', source, 'muted');
          appendFigmaLink(frameCell, frame.base);
        }
        select.addEventListener('change', () => {
          const current = state.matrix[index];
          current.frameBase = select.value || null;
          current.status = select.value ? 'matched' : 'doc-only';
          current.score = select.value ? 1 : 0;
          current.by = 'manual';
          recomputeNow();
        });
      } else {
        frameCell.textContent = frame ? frame.names.join(', ') : row.frameBase || '—';
        if (frame) {
          const evidence = frameEvidence(frame.base);
          appendText(frameCell, 'div', [evidence.pages.join(', '), evidence.ids.length ? `Node ${evidence.ids.join(', ')}` : ''].filter(Boolean).join(' · '), 'muted');
          appendFigmaLink(frameCell, frame.base);
        }
      }
      const statusCell = document.createElement('td');
      const status = appendText(statusCell, 'span', statusLabels[row.status] || row.status || '—', 'status-label');
      status.dataset.status = row.status || '';
      const noteCell = document.createElement('td');
      const note = document.createElement('input');
      note.className = 'matrix-note';
      note.type = 'text';
      note.value = row.note || '';
      const noteLabel = `Ghi chú cho ${requirement ? requirement.title : row.frameBase || 'màn Figma'}`;
      addLabeledControl(noteCell, note, `matrix-note-${index}`, noteLabel);
      note.placeholder = 'Ghi chú';
      appendText(noteCell, 'div', matchExplanation(requirement, row, frame), 'muted');
      note.addEventListener('change', () => {
        state.matrix[index].note = note.value;
        state.matrix[index].by = 'manual';
        recomputeNow();
      });
      tr.append(reqCell, frameCell, statusCell, noteCell);
      body.append(tr);
    });
    renderFilters();
  }

  function renderQuestions() {
    const list = byId('questionList');
    list.replaceChildren();
    if (!state.questions.length) {
      appendText(list, 'li', 'Chưa có câu hỏi. Hãy đối chiếu yêu cầu với danh sách màn Figma.');
      return;
    }
    state.questions.forEach((question) => appendText(list, 'li', question));
  }

  function todayISO() {
    const date = new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  function estimateSummary() {
    return TPEstimate.summary(state.tasks, state.deadline, state.team, todayISO(), state.factors);
  }

  function taskText(task) {
    const reqs = state.reqs.filter((req) => (task.reqIds || []).includes(req.id));
    const sourceText = reqs.map((req) => `${req.title} (${req.ref || 'không rõ nguồn'})\n${req.text || ''}`).join('\n\n');
    const frames = (task.frameBases || []).map((base) => {
      const screen = TPFigma.group(state.frames).find((item) => item.base === base);
      return screen ? `${base}${screen.states.length ? ` — ${screen.states.join(', ')}` : ''}` : base;
    });
    const est = task.est || {};
    const estimates = ['o', 'm', 'p'].map((key) => Number(est[key]));
    const hasEstimate = task.type !== 'pending' && estimates.every(Number.isFinite);
    const format = (value) => Number(value).toLocaleString('vi-VN', { maximumFractionDigits: 2 });
    const pert = hasEstimate ? (estimates[0] + 4 * estimates[1] + estimates[2]) / 6 : 0;
    const buffer = hasEstimate ? (Number(task.days) || 0) - pert : 0;
    const estimateText = task.type === 'pending' ? 'Chờ xác nhận — chưa tính estimate.'
      : hasEstimate ? `O/M/P: ${estimates.map(format).join('/')} · PERT: ${format(pert)} · Buffer: ${buffer >= 0 ? '+' : ''}${format(buffer)} · Rủi ro: ${task.risk || '—'}`
        : 'Chưa có estimate.';
    return [sourceText, frames.length ? `Màn: ${frames.join(', ')}` : '', estimateText, `Model/Effort: ${task.model || '—'}/${task.effort || '—'}`, task.note || ''].filter(Boolean).join('\n\n') || 'Chưa có ghi chú.';
  }

  function updateTaskEstimate(task) {
    if (task.type === 'pending') {
      task.days = 0;
      task.est = { o: 0, m: 0, p: 0 };
      task.owner = '';
      task.risk = 'Low';
      task.model = 'Haiku';
      task.effort = 'LOW';
      return;
    }
    if (task.type === 'integration') {
      const config = state.factors || {};
      const candidate = Number(config.integrationRatio);
      const ratio = Number.isFinite(candidate) && candidate >= 0 ? candidate : TPEstimate.DEFAULT_FACTORS.integrationRatio;
      const total = state.tasks.filter((item) => item !== task && item.type !== 'pending').reduce((sum, item) => sum + (Number(item.days) || 0), 0);
      task.days = Math.max(1, Math.round(total * ratio * 2) / 2);
      task.est = { o: task.days, m: task.days, p: task.days };
      task.risk = 'Low';
      task.model = 'Haiku';
      task.effort = 'LOW';
      return;
    }
    const linkedText = state.reqs.filter((req) => (task.reqIds || []).includes(req.id)).map((req) => `${req.title}\n${req.text || ''}`).join('\n');
    const risk = task.type === 'sdk' || task.complexity === 'L' ? 'High'
      : /(thanh toán|payment|otp|đăng nhập|login|bảo mật|token|tiền)/i.test(linkedText) ? 'Medium' : 'Low';
    task.risk = risk;
    const states = TPFigma.group(state.frames).filter((screen) => (task.frameBases || []).includes(screen.base)).reduce((sum, screen) => sum + screen.states.length, 0);
    task.statesCount = ['screen-new', 'screen-update'].includes(task.type) ? states : 0;
    const estimate = TPEstimate.estimate(task, state.factors);
    task.days = estimate.days;
    task.est = { o: estimate.o, m: estimate.m, p: estimate.p };
    task.model = risk === 'High' ? 'Opus' : risk === 'Medium' ? 'Sonnet' : 'Haiku';
    task.effort = risk === 'High' ? 'HIGH' : risk === 'Medium' ? 'MEDIUM' : 'LOW';
  }

  function taskDisplayTitle(task, schedule) {
    const name = task.title || task.id || 'Task';
    const pathItem = schedule && schedule.items.find((item) => item.id === task.id);
    return `${task.id ? `${task.id} · ` : ''}${name}${task.locked ? ' · đã sửa tay' : ''}${pathItem && pathItem.critical ? ' · Đường găng' : ''}`;
  }

  function renderTaskSchedule(schedule) {
    const summary = byId('criticalPathSummary');
    if (!state.tasks.length) summary.textContent = 'Chưa có task để tính đường găng.';
    else if (schedule.error) summary.textContent = `Không tính được đường găng: ${schedule.error}`;
    else if (schedule.path.length) summary.textContent = `Đường găng: ${schedule.path.join(' → ')} · ${schedule.duration.toLocaleString('vi-VN')} ngày công; chưa cân bằng tải theo người.`;
    else summary.textContent = 'Chưa có task đủ điều kiện tính đường găng.';

    const metrics = new Map(schedule.items.map((item) => [item.id, item]));
    document.querySelectorAll('#taskBody tr[data-task-id]').forEach((row) => {
      const task = state.tasks.find((item) => String(item.id) === row.dataset.taskId);
      if (!task) return;
      const title = row.querySelector('[data-task-summary]');
      const slack = row.querySelector('[data-task-slack]');
      const item = metrics.get(String(task.id));
      if (title) title.textContent = taskDisplayTitle(task, schedule);
      if (!slack) return;
      slack.textContent = task.type === 'pending' ? 'Chờ xác nhận — chưa tính CPM.'
        : schedule.error ? `Chưa tính slack: ${schedule.error}`
          : item ? item.critical ? 'Đường găng · Slack 0 ngày công' : `Slack ${item.slack.toLocaleString('vi-VN')} ngày công`
            : 'Chưa có dữ liệu lịch.';
    });
  }

  function renderTaskSummary(schedule = TPEstimate.criticalPath(state.tasks)) {
    const summary = estimateSummary();
    const people = TPEstimate.members(state.team).length;
    const buffer = `${summary.buffer >= 0 ? '+' : ''}${summary.buffer.toLocaleString('vi-VN')}`;
    const deadline = state.deadline ? `${state.deadline.slice(8, 10)}/${state.deadline.slice(5, 7)}` : '';
    byId('taskSummary').textContent = state.tasks.length
      ? `Tổng: ${summary.total.toLocaleString('vi-VN')} ngày công · Buffer ${buffer}${deadline ? ` · Hạn chót ${deadline}: ${summary.verdict} (còn ${summary.workdaysLeft} ngày làm việc, ${people} người)` : ` · ${summary.verdict}`}`
      : 'Chưa có task để ước lượng.';
    const owners = Object.entries(summary.byOwner);
    byId('ownerSummary').textContent = owners.length
      ? `Theo người: ${owners.map(([name, days]) => `${name} ${days.toLocaleString('vi-VN')} ngày`).join(' · ')}`
      : 'Chưa có phân công.';
    renderTaskSchedule(schedule);
  }

  function renderTaskDependencies(task, parent, titleElement) {
    if (task.type === 'pending') return;
    const dependencyDetails = document.createElement('details');
    dependencyDetails.className = 'task-dependencies';
    const selected = new Set(Array.isArray(task.dependsOn) ? task.dependsOn.map(String) : []);
    const dependencySummary = appendText(dependencyDetails, 'summary', `Phụ thuộc (${selected.size})`);
    appendText(dependencyDetails, 'p', 'Chọn các task cần hoàn thành trước. Task chờ xác nhận không tham gia CPM.', 'muted');
    const options = document.createElement('fieldset');
    options.className = 'dependency-list';
    appendText(options, 'legend', 'Task tiên quyết');
    const candidates = state.tasks.filter((other) => other.id && other.id !== task.id && other.type !== 'pending');
    const candidateIds = new Set(candidates.map((other) => String(other.id)));
    const stale = Array.from(selected).filter((id) => !candidateIds.has(id)).map((id) => {
      const oldTask = state.tasks.find((item) => String(item.id) === id);
      const reason = !oldTask ? 'task không còn tồn tại' : oldTask.id === task.id ? 'không thể phụ thuộc chính mình' : 'task chờ xác nhận';
      return { id, title: `${oldTask ? oldTask.title : 'Task'} — ${reason}`, unavailable: true };
    });
    const optionsToShow = candidates.map((other) => ({ id: String(other.id), title: other.title, unavailable: false })).concat(stale);
    if (!optionsToShow.length) appendText(options, 'p', 'Chưa có task khác để liên kết.', 'muted');
    optionsToShow.forEach((other) => {
      const label = document.createElement('label');
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.value = other.id;
      checkbox.checked = selected.has(String(other.id));
      checkbox.disabled = other.unavailable && !checkbox.checked;
      checkbox.id = `task-dependency-${task.id}-${other.id}`;
      checkbox.setAttribute('aria-label', `${other.id} — ${other.title}`);
      appendText(label, 'span', `${other.id} — ${other.title}`);
      label.prepend(checkbox);
      label.htmlFor = checkbox.id;
      checkbox.addEventListener('change', () => {
        const previous = Array.isArray(task.dependsOn) ? task.dependsOn.slice() : [];
        const next = Array.from(options.querySelectorAll('input:checked')).map((input) => input.value);
        task.dependsOn = next;
        const schedule = TPEstimate.criticalPath(state.tasks);
        if (schedule.error && next.length > previous.length) {
          task.dependsOn = previous;
          checkbox.checked = previous.includes(other.id);
          dependencySummary.textContent = `Phụ thuộc (${previous.length})`;
          showToast(schedule.error);
          return;
        }
        task.locked = true;
        dependencySummary.textContent = `Phụ thuộc (${next.length})`;
        titleElement.textContent = taskDisplayTitle(task, schedule);
        renderTaskSummary(schedule);
        save();
      });
      options.append(label);
    });
    dependencyDetails.append(options);
    parent.append(dependencyDetails);
  }

  function renderTasks() {
    const body = byId('taskBody');
    body.replaceChildren();
    const schedule = TPEstimate.criticalPath(state.tasks);
    renderTaskSummary(schedule);
    if (!state.tasks.length) {
      const row = document.createElement('tr');
      const cell = appendText(row, 'td', 'Chưa có task. Hoàn tất bước đối chiếu trước.', 'empty-row');
      cell.colSpan = 6;
      body.append(row);
      renderFactors();
      return;
    }
    const members = TPEstimate.members(state.team);
    state.tasks.forEach((task) => {
      const row = document.createElement('tr');
      row.dataset.taskId = String(task.id || '');
      const titleCell = document.createElement('td');
      const details = document.createElement('details');
      const summary = appendText(details, 'summary', taskDisplayTitle(task, schedule), 'task-details-summary');
      summary.dataset.taskSummary = '';
      const content = document.createElement('div');
      content.className = 'task-detail-content';
      const titleInputId = `task-title-${task.id}`;
      const titleLabel = appendText(content, 'label', `Tên task ${task.id || ''}`);
      titleLabel.htmlFor = titleInputId;
      const titleInput = document.createElement('input');
      titleInput.className = 'task-title-input';
      titleInput.id = titleInputId;
      titleInput.type = 'text';
      titleInput.value = task.title || '';
      titleInput.setAttribute('aria-label', `Tên task ${task.id || ''}`);
      titleLabel.append(titleInput);
      appendText(content, 'p', taskText(task));
      const taskSchedule = appendText(content, 'p', '', 'muted task-schedule-summary');
      taskSchedule.dataset.taskSlack = '';
      renderTaskDependencies(task, content, summary);
      details.append(content);
      titleInput.addEventListener('input', () => {
        task.title = titleInput.value;
        task.locked = true;
        summary.textContent = taskDisplayTitle(task);
        renderStepper();
        renderTaskSummary();
        save();
      });
      titleCell.append(details);
      const remove = document.createElement('button');
      remove.className = 'button button-secondary task-delete';
      remove.type = 'button';
      remove.textContent = '✕';
      remove.setAttribute('aria-label', `Xóa task ${task.title || task.id}`);
      remove.addEventListener('click', () => {
        const affected = state.tasks.filter((item) => item.id !== task.id && Array.isArray(item.dependsOn) && item.dependsOn.includes(task.id));
        affected.forEach((item) => { item.dependsOn = item.dependsOn.filter((id) => id !== task.id); });
        state.tasks = state.tasks.filter((item) => item.id !== task.id);
        renderTasks();
        renderStepper();
        save();
        if (affected.length) showToast(`Đã gỡ phụ thuộc tới ${task.id} khỏi ${affected.length} task.`);
      });
      titleCell.append(remove);
      row.append(titleCell);

      const typeCell = document.createElement('td');
      const typeSelect = document.createElement('select');
      typeSelect.className = 'task-edit';
      const typeLabel = `Loại task ${task.title || task.id}`;
      Object.entries(typeLabels).forEach(([type, label]) => {
        const option = document.createElement('option');
        option.value = type;
        option.textContent = label;
        typeSelect.append(option);
      });
      typeSelect.value = task.type;
      typeSelect.addEventListener('change', () => {
        const previousType = task.type;
        task.type = typeSelect.value;
        if (task.type === 'pending') {
          const affected = state.tasks.filter((item) => item.id !== task.id && Array.isArray(item.dependsOn) && item.dependsOn.includes(task.id));
          affected.forEach((item) => { item.dependsOn = item.dependsOn.filter((id) => id !== task.id); });
          task.dependsOn = [];
          if (affected.length) showToast(`Đã gỡ phụ thuộc tới ${task.id}; task đang chờ xác nhận không tham gia CPM.`);
        } else if (task.type === 'integration' && previousType !== 'integration' && !(task.dependsOn || []).length) {
          task.dependsOn = state.tasks.filter((item) => item.id !== task.id && item.type !== 'pending').map((item) => item.id);
        }
        task.locked = true;
        if (!task.daysEdited || task.type === 'pending') updateTaskEstimate(task);
        renderTasks();
        save();
      });
      addLabeledControl(typeCell, typeSelect, `task-type-${task.id}`, typeLabel);
      row.append(typeCell);

      const complexityCell = document.createElement('td');
      const complexitySelect = document.createElement('select');
      complexitySelect.className = 'task-edit';
      const complexityLabel = `Cỡ task ${task.title || task.id}`;
      ['S', 'M', 'L'].forEach((complexity) => {
        const option = document.createElement('option');
        option.value = complexity;
        option.textContent = complexity;
        complexitySelect.append(option);
      });
      complexitySelect.value = task.complexity || 'S';
      complexitySelect.addEventListener('change', () => {
        task.complexity = complexitySelect.value;
        task.locked = true;
        if (!task.daysEdited) updateTaskEstimate(task);
        renderTasks();
        save();
      });
      addLabeledControl(complexityCell, complexitySelect, `task-complexity-${task.id}`, complexityLabel);
      row.append(complexityCell);

      const ownerCell = document.createElement('td');
      const ownerSelect = document.createElement('select');
      ownerSelect.className = 'task-edit';
      const ownerLabel = `Người làm task ${task.title || task.id}`;
      const noOwner = document.createElement('option');
      noOwner.value = '';
      noOwner.textContent = '—';
      ownerSelect.append(noOwner);
      const ownerNames = members.slice();
      if (task.owner && !ownerNames.includes(task.owner)) ownerNames.push(task.owner);
      ownerNames.forEach((owner) => {
        const option = document.createElement('option');
        option.value = owner;
        option.textContent = owner;
        ownerSelect.append(option);
      });
      ownerSelect.value = task.owner || '';
      ownerSelect.addEventListener('change', () => {
        task.owner = ownerSelect.value;
        task.locked = true;
        summary.textContent = taskDisplayTitle(task);
        renderTaskSummary();
        save();
      });
      addLabeledControl(ownerCell, ownerSelect, `task-owner-${task.id}`, ownerLabel);
      row.append(ownerCell);

      const daysCell = document.createElement('td');
      const daysInput = document.createElement('input');
      daysInput.className = 'task-edit';
      daysInput.type = 'number';
      daysInput.min = '0';
      daysInput.step = '0.5';
      daysInput.value = Number(task.days) || 0;
      const daysLabel = `Ngày công cho ${task.title || task.id}`;
      daysInput.addEventListener('input', () => {
        task.days = Number(daysInput.value) || 0;
        task.daysEdited = true;
        task.locked = true;
        summary.textContent = taskDisplayTitle(task);
        renderTaskSummary();
        save();
      });
      addLabeledControl(daysCell, daysInput, `task-days-${task.id}`, daysLabel);
      row.append(daysCell);

      const sourcesCell = document.createElement('td');
      const reqNames = (task.reqIds || []).map((id) => state.reqs.find((req) => req.id === id)).filter(Boolean).map((req) => req.id);
      const frameBases = Array.isArray(task.frameBases) ? task.frameBases : [];
      sourcesCell.textContent = reqNames.concat(frameBases).join(' · ') || '—';
      row.append(sourcesCell);
      body.append(row);
    });
    renderTaskSchedule(schedule);
    renderFactors();
  }

  function factorValue(path, fallback) {
    const current = path.split('.').reduce((object, key) => object && object[key], state.factors || {});
    return current === undefined || current === '' ? fallback : current;
  }

  function renderFactors() {
    const box = byId('factorsBox');
    box.replaceChildren();
    const defaults = TPEstimate.DEFAULT_FACTORS;
    const addFactor = (parent, labelText, path, fallback) => {
      const row = document.createElement('div');
      row.className = 'factor-row';
      const id = `factor-${path.replace(/[^a-z0-9]+/gi, '-')}`;
      const label = appendText(row, 'label', labelText);
      label.htmlFor = id;
      const input = document.createElement('input');
      input.id = id;
      input.type = 'number';
      input.min = '0';
      input.step = '0.05';
      input.value = factorValue(path, fallback);
      input.dataset.factorPath = path;
      parent.append(row);
      row.append(input);
    };
    const addGroup = (title) => {
      const group = document.createElement('fieldset');
      group.className = 'factor-group';
      appendText(group, 'legend', title);
      box.append(group);
      return group;
    };
    const baseGroup = addGroup('Ngày công cơ bản');
    Object.entries(defaults.base).forEach(([type, sizes]) => {
      Object.entries(sizes).forEach(([size, amount]) => addFactor(baseGroup, `${type} · ${size}`, `base.${type}.${size}`, amount));
    });
    addFactor(addGroup('Hệ số khác'), 'Mỗi trạng thái Figma', 'perState', defaults.perState);
    const riskGroup = addGroup('Buffer theo rủi ro');
    Object.entries(defaults.riskBuffer).forEach(([risk, amount]) => addFactor(riskGroup, risk, `riskBuffer.${risk}`, amount));
    const otherGroup = addGroup('Tích hợp và năng lực');
    addFactor(otherGroup, 'Tỷ lệ task tích hợp', 'integrationRatio', defaults.integrationRatio);
    addFactor(otherGroup, 'Ngày công / ngày làm việc', 'focusFactor', defaults.focusFactor);
    const restore = document.createElement('button');
    restore.className = 'button button-secondary';
    restore.type = 'button';
    restore.textContent = 'Khôi phục mặc định';
    restore.addEventListener('click', () => {
      state.factors = JSON.parse(JSON.stringify(defaults));
      recomputeNow();
    });
    box.append(restore);
    box.querySelectorAll('[data-factor-path]').forEach((input) => input.addEventListener('change', () => {
      const path = input.dataset.factorPath.split('.');
      let target = state.factors;
      path.slice(0, -1).forEach((key) => { target[key] = target[key] || {}; target = target[key]; });
      target[path[path.length - 1]] = Number(input.value) || 0;
      recomputeNow();
    }));
  }

  function render() {
    renderStepper();
    renderFiles();
    renderMatrix();
    renderQuestions();
    renderTasks();
  }

  function setFigmaSummary(message, isError) {
    const summary = byId('figmaSummary');
    summary.textContent = message;
    summary.className = isError ? 'error-text' : 'muted';
  }

  function parseFrames() {
    const raw = state.figmaRaw.trim();
    if (!raw) return [];
    if (raw.startsWith('{') || raw.startsWith('[')) {
      try { JSON.parse(raw); } catch (_) { throw new Error('JSON Figma không hợp lệ'); }
    }
    const frames = TPFigma.parse(raw);
    if (!frames.length) throw new Error('Không tìm thấy màn trong dữ liệu Figma');
    return frames;
  }

  function recomputeNow() {
    clearTimeout(recomputeTimer);
    const oldLocalQuestions = TPCompare.run(state.reqs, TPFigma.group(state.frames), state.matrix).questions;
    const retainedQuestions = state.questions.filter((question) => !oldLocalQuestions.includes(question));
    const sources = state.sources.filter((source) => source.status === 'ok' && source.text).map((source) => ({ id: source.id, name: source.name, text: source.text }));
    if (state.pasted.trim()) sources.push({ id: 'P', name: 'Nội dung dán', text: state.pasted });
    state.reqs = TPReq.parse(sources);

    let frames = [];
    let figmaError = '';
    try { frames = parseFrames(); } catch (error) { figmaError = error.message || 'Không đọc được danh sách Figma'; }
    state.frames = frames;
    const screens = TPFigma.group(frames);
    if (figmaError) setFigmaSummary(figmaError, true);
    else if (!state.figmaRaw.trim()) setFigmaSummary('Chưa có danh sách màn Figma.', false);
    else {
      const stateCount = screens.reduce((count, screen) => count + screen.states.length, 0);
      setFigmaSummary(`Đã nhận ${frames.length} màn (${screens.length} màn gốc, ${stateCount} trạng thái)`, false);
    }

    const result = TPCompare.run(state.reqs, screens, state.matrix);
    const priorRows = state.matrix;
    state.matrix = result.matrix.map((row) => {
      if (row.reqId !== null) return row;
      const previous = priorRows.find((item) => item.reqId === null && item.frameBase === row.frameBase && ['manual', 'ai'].includes(item.by));
      return previous ? { ...row, score: previous.score ?? row.score, note: previous.note || row.note, by: previous.by } : row;
    });
    state.questions = Array.from(new Set([...result.questions, ...retainedQuestions]));
    state.tasks = TPEstimate.build(state.reqs, screens, state.matrix, state.tasks, state.factors, state.team);
    render();
    save();
  }

  function scheduleRecompute() {
    clearTimeout(recomputeTimer);
    recomputeTimer = setTimeout(recomputeNow, 400);
  }

  function safeFilename(value) {
    return String(value || 'du-an').trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, '-') || 'du-an';
  }

  function fileKind(file) {
    const extension = String(file.name || '').split('.').pop().toLowerCase();
    if (extension === 'pdf') return 'pdf';
    if (extension === 'docx') return 'docx';
    if (['xlsx', 'xls', 'csv'].includes(extension)) return 'xlsx';
    if (['pptx', 'ppt'].includes(extension)) return 'pptx';
    return 'text';
  }

  function nextSourceNumber() {
    return state.sources.reduce((highest, source) => {
      const match = String(source.id || '').match(/^S(\d+)$/);
      return match ? Math.max(highest, Number(match[1])) : highest;
    }, 0) + 1;
  }

  async function addFiles(fileList) {
    for (const file of Array.from(fileList || [])) {
      if (state.sources.some((source) => source.name === file.name && Number(source.size) === file.size)) {
        showToast('Đã có file này');
        continue;
      }
      const source = {
        id: `S${nextSourceNumber()}`,
        name: file.name,
        size: file.size,
        kind: fileKind(file),
        text: '',
        meta: {},
        status: 'loading',
        warning: ''
      };
      state.sources.push(source);
      render();
      if (file.size > 30 * 1024 * 1024) {
        source.status = 'error';
        source.warning = 'File quá lớn (>30MB)';
        recomputeNow();
        continue;
      }
      try {
        const result = await TPIngest.readFile(file);
        Object.assign(source, result);
      } catch (error) {
        source.status = 'error';
        source.warning = String(error && error.message || 'Không đọc được file').slice(0, 120);
      }
      recomputeNow();
    }
  }

  async function loadSample(button) {
    const hasEditedTasks = state.tasks.some((task) => task.type !== 'integration' || task.locked || task.daysEdited || task.owner || task.note || task.title !== 'Ghép nối & kiểm thử');
    const hasInputs = state.sources.length || state.pasted.trim() || state.figmaUrl.trim() || state.figmaRaw.trim() || state.reqs.length || state.matrix.length || hasEditedTasks;
    if (hasInputs && !confirm('Thay dữ liệu đầu vào, đối chiếu và task hiện tại bằng bộ mẫu? Tên dự án, hạn chót, nhóm và hệ số estimate sẽ được giữ lại.')) return;
    button.disabled = true;
    try {
      const paths = ['./samples/URD-mau.md', './samples/figma-danh-sach.txt'];
      const responses = await Promise.all(paths.map((path) => fetch(path)));
      if (responses.some((response) => !response.ok)) throw new Error('Không tải được file mẫu');
      const [urdText, figmaText] = await Promise.all(responses.map((response) => response.text()));
      const sampleFile = new File([urdText], 'URD-mau.md', { type: 'text/markdown' });

      state.sources = [];
      state.pasted = '';
      state.figmaUrl = '';
      state.figmaRaw = figmaText;
      state.frames = [];
      state.reqs = [];
      state.matrix = [];
      state.questions = [];
      state.tasks = [];
      activeFilter = 'all';
      byId('fileInput').value = '';
      byId('aiResult').value = '';
      syncInputs();
      showAiErrors([]);
      await addFiles([sampleFile]);
      go(2, true);
      showToast('Đã nạp bộ mẫu. Bạn có thể sửa dữ liệu trước khi tiếp tục.');
    } catch (_) {
      showToast('Không tải được bộ mẫu; dự án hiện tại vẫn được giữ.');
    } finally {
      button.disabled = false;
    }
  }

  function download(filename, content, type) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  function bindInputs() {
    inputKeys.forEach((key) => {
      const input = byId(key);
      input.value = state[key] ?? '';
      input.addEventListener('input', () => {
        state[key] = input.value;
        renderStepper();
        save();
        if (['pasted', 'figmaRaw', 'team', 'deadline'].includes(key)) scheduleRecompute();
      });
    });
  }

  async function copyText(text) {
    try {
      if (!navigator.clipboard) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(text);
      showToast('Đã sao chép');
    } catch (_) {
      const field = document.createElement('textarea');
      field.className = 'visually-hidden';
      field.value = text;
      document.body.append(field);
      field.select();
      let copied = false;
      try { copied = document.execCommand('copy'); } catch (_) {}
      field.remove();
      showToast(copied ? 'Đã sao chép' : 'Không thể sao chép');
    }
  }

  function exportMarkdown() {
    const slug = safeFilename(state.project);
    download(slug + '.md', TPExport.markdown(state, estimateSummary(), todayISO(), TPEstimate.criticalPath(state.tasks)), 'text/markdown;charset=utf-8');
  }

  function exportJson() {
    const slug = safeFilename(state.project);
    download(slug + '.json', JSON.stringify(TPExport.safeState(state), null, 2), 'application/json');
  }

  function projectSlug() {
    return TPReq.norm(state.project || 'du an').replace(/\s+/g, '-') || 'du-an';
  }

  function loadZip() {
    if (window.JSZip) return Promise.resolve(window.JSZip);
    if (zipPromise) return zipPromise;
    zipPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
      script.async = true;
      script.onload = () => window.JSZip ? resolve(window.JSZip) : reject(new Error('Không tải được JSZip'));
      script.onerror = () => reject(new Error('Không tải được JSZip'));
      document.head.append(script);
    }).catch((error) => {
      zipPromise = null;
      throw error;
    });
    return zipPromise;
  }

  async function exportZip(button) {
    const slug = projectSlug();
    button.disabled = true;
    try {
      const JSZip = await loadZip();
      const zip = new JSZip();
      const folder = zip.folder(slug);
      const files = TPExport.handoffFiles(state, estimateSummary(), todayISO(), TPEstimate.criticalPath(state.tasks));
      Object.entries(files).forEach(([name, content]) => folder.file(name, content));
      const blob = await zip.generateAsync({ type: 'blob' });
      download(slug + '-handoff.zip', blob, 'application/zip');
    } catch (_) {
      showToast('Không thể tạo file Handoff .zip');
    } finally {
      button.disabled = false;
    }
  }

  async function fetchFigma() {
    const button = byId('figmaFetch');
    const url = state.figmaUrl.trim();
    let figmaToken = '';
    try { figmaToken = localStorage.getItem(figmaTokenKey) || ''; } catch (_) {}
    if (!figmaToken) figmaToken = byId('figmaToken').value.trim();
    if (!url || !figmaToken) {
      setFigmaSummary('Nhập link file Figma và token trước khi tải.', true);
      return;
    }
    const key = TPFigma.fileKey(url);
    if (!key) {
      setFigmaSummary('Link file Figma không hợp lệ.', true);
      return;
    }
    button.disabled = true;
    setFigmaSummary('Đang tải danh sách màn Figma…', false);
    try {
      state.figmaRaw = await TPFigma.fetchFile(key, figmaToken);
      byId('figmaRaw').value = state.figmaRaw;
      recomputeNow();
    } catch (error) {
      const status = String(error && error.message || '').match(/\b(403|404)\b/);
      const message = status && status[1] === '403' ? 'Token không hợp lệ hoặc không có quyền với file này'
        : status && status[1] === '404' ? 'Không tìm thấy file'
          : status ? `Figma trả lỗi ${status[1]}` : 'Không kết nối được Figma';
      setFigmaSummary(message, true);
    } finally {
      button.disabled = false;
    }
  }

  function showAiErrors(errors) {
    const box = byId('aiErrors');
    box.replaceChildren();
    box.hidden = !errors.length;
    if (!errors.length) return;
    const list = document.createElement('ul');
    errors.forEach((error) => appendText(list, 'li', error));
    box.append(list);
  }

  function nextTaskId() {
    return 'T' + (state.tasks.reduce((highest, task) => {
      const match = String(task.id || '').match(/^T(\d+)$/);
      return match ? Math.max(highest, Number(match[1])) : highest;
    }, 0) + 1);
  }

  function applyAiResult() {
    const result = TPExport.applyAi(state, byId('aiResult').value);
    showAiErrors(result.errors);
    if (result.errors.length && !result.matrix.length && !result.tasksPatch.length && !result.questions.length) return;
    const screens = TPFigma.group(state.frames);
    const previousLocalQuestions = TPCompare.run(state.reqs, screens, state.matrix).questions;
    const retainedQuestions = state.questions.filter((question) => !previousLocalQuestions.includes(question));
    const manualReqIds = new Set(state.matrix.filter((row) => row.by === 'manual' && row.reqId !== null).map((row) => row.reqId));
    const aiRows = result.matrix.filter((row) => row.reqId === null || !manualReqIds.has(row.reqId));
    const aiReqIds = new Set(aiRows.filter((row) => row.reqId !== null).map((row) => row.reqId));
    const aiFigmaBases = new Set(aiRows.filter((row) => row.reqId === null).map((row) => row.frameBase));
    state.matrix = state.matrix.filter((row) => {
      if (row.by === 'manual') return true;
      if (row.reqId !== null) return !aiReqIds.has(row.reqId);
      return !aiFigmaBases.has(row.frameBase);
    }).concat(aiRows);
    const aiLocalQuestions = TPCompare.run(state.reqs, screens, state.matrix).questions;
    state.questions = Array.from(new Set(aiLocalQuestions.concat(retainedQuestions, result.questions)));
    const titles = new Set(state.tasks.filter((task) => task.locked).map((task) => task.title));
    result.tasksPatch.forEach((patch) => {
      if (!patch.title || titles.has(patch.title)) return;
      titles.add(patch.title);
      state.tasks = state.tasks.filter((task) => task.locked || task.title !== patch.title);
      const reqIds = patch.reqIds.filter((id) => state.reqs.some((req) => req.id === id));
      const frameBases = patch.frameBases.filter((base) => state.frames.some((frame) => frame.base === base));
      const task = { ...patch, id: nextTaskId(), reqIds, frameBases, dependsOn: [], owner: '', risk: 'Low', locked: true, daysEdited: false };
      updateTaskEstimate(task);
      task.locked = true;
      state.tasks.push(task);
    });
    recomputeNow();
    showAiErrors(result.errors);
    showToast(result.errors.length ? 'Đã áp dụng phần hợp lệ; xem lỗi bên dưới' : 'Đã áp dụng kết quả AI');
  }

  function addTask() {
    const task = {
      id: nextTaskId(), title: 'Task mới', type: 'logic', complexity: 'S', reqIds: [], frameBases: [], dependsOn: [],
      owner: '', days: 0, est: { o: 0, m: 0, p: 0 }, risk: 'Low', model: 'Haiku', effort: 'LOW',
      note: '', locked: true, daysEdited: false, statesCount: 0
    };
    updateTaskEstimate(task);
    task.locked = true;
    state.tasks.push(task);
    renderTasks();
    renderStepper();
    save();
  }

  function bindEvents() {
    document.querySelectorAll('[data-step]').forEach((button) => button.addEventListener('click', () => go(button.dataset.step, true)));
    document.querySelectorAll('[data-go]').forEach((button) => button.addEventListener('click', () => go(button.dataset.go, true)));
    document.querySelectorAll('[data-filter]').forEach((button) => button.addEventListener('click', () => {
      activeFilter = button.dataset.filter;
      renderMatrix();
    }));

    const dropZone = byId('dropZone');
    const fileInput = byId('fileInput');
    fileInput.addEventListener('change', () => {
      void addFiles(fileInput.files);
      fileInput.value = '';
    });
    dropZone.addEventListener('dragover', (event) => {
      event.preventDefault();
      dropZone.classList.add('is-over');
    });
    dropZone.addEventListener('dragleave', (event) => {
      if (!dropZone.contains(event.relatedTarget)) dropZone.classList.remove('is-over');
    });
    dropZone.addEventListener('drop', (event) => {
      event.preventDefault();
      dropZone.classList.remove('is-over');
      void addFiles(event.dataTransfer.files);
    });

    byId('loadSample').addEventListener('click', (event) => void loadSample(event.currentTarget));

    byId('newProject').addEventListener('click', () => {
      if (!confirm('Xoá dự án hiện tại và bắt đầu mới?')) return;
      state = TPState.defaultState();
      activeFilter = 'all';
      fileInput.value = '';
      byId('aiResult').value = '';
      showAiErrors([]);
      syncInputs();
      recomputeNow();
      go(1, true);
      persistNow();
    });

    byId('exportMd').addEventListener('click', exportMarkdown);
    byId('exportJson').addEventListener('click', exportJson);
    byId('exportZip').addEventListener('click', (event) => void exportZip(event.currentTarget));
    byId('importJson').addEventListener('click', () => byId('importFile').click());
    byId('importFile').addEventListener('change', async (event) => {
      const file = event.target.files && event.target.files[0];
      if (!file) return;
      try {
        const imported = JSON.parse(await file.text());
        state = TPState.normalize(imported);
        syncInputs();
        showAiErrors([]);
        recomputeNow();
      } catch (_) {
        alert('File không phải dữ liệu Task Planner V6/V7/V8');
      } finally {
        event.target.value = '';
      }
    });

    const tokenInput = byId('figmaToken');
    try { tokenInput.value = localStorage.getItem(figmaTokenKey) || ''; } catch (_) {}
    tokenInput.addEventListener('input', () => {
      try { localStorage.setItem(figmaTokenKey, tokenInput.value); } catch (_) {}
    });

    byId('figmaFetch').addEventListener('click', () => void fetchFigma());
    byId('copyQuestions').addEventListener('click', () => void copyText(state.questions.join('\n')));
    byId('copyAiPrompt').addEventListener('click', () => void copyText(TPExport.aiPrompt(state)));
    byId('applyAi').addEventListener('click', applyAiResult);
    byId('addTask').addEventListener('click', addTask);
    byId('regenTasks').addEventListener('click', recomputeNow);
    document.querySelectorAll('[data-export]').forEach((button) => button.addEventListener('click', () => {
      if (button.dataset.export === 'md') exportMarkdown();
      if (button.dataset.export === 'zip') void exportZip(button);
    }));
  }

  bindInputs();
  bindEvents();
  try {
    const savedStep = Number(sessionStorage.getItem('taskPlannerV6.step'));
    const initialStep = [1, 2, 3].includes(savedStep) ? savedStep : 1;
    if (initialStep === 1) {
      recomputeNow();
      go(1);
    } else go(initialStep);
  } catch (_) {
    recomputeNow();
    go(1);
  }
  if (migrationNotice) showToast(migrationNotice);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
})();
