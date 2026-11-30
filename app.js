(function () {
  'use strict';

  const STORAGE_KEY = 'taskPlannerV6';
  const TOKEN_KEY = 'taskPlannerV6.figmaToken';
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

  function defaultState() {
    return {
      version: 6,
      project: '',
      deadline: '',
      team: '',
      sources: [],
      pasted: '',
      figmaUrl: '',
      figmaRaw: '',
      frames: [],
      reqs: [],
      matrix: [],
      questions: [],
      tasks: [],
      factors: {}
    };
  }

  function normalizeState(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data) || data.version !== 6) throw new Error('invalid project');
    const normalized = defaultState();
    Object.keys(normalized).forEach((key) => {
      if (Object.prototype.hasOwnProperty.call(data, key)) normalized[key] = data[key];
    });
    ['project', 'deadline', 'team', 'pasted', 'figmaUrl', 'figmaRaw'].forEach((key) => {
      if (typeof normalized[key] !== 'string') normalized[key] = '';
    });
    ['sources', 'frames', 'reqs', 'matrix', 'tasks'].forEach((key) => {
      normalized[key] = Array.isArray(normalized[key])
        ? normalized[key].filter((item) => item && typeof item === 'object' && !Array.isArray(item))
        : [];
    });
    normalized.questions = Array.isArray(normalized.questions)
      ? normalized.questions.filter((item) => typeof item === 'string')
      : [];
    if (!normalized.factors || typeof normalized.factors !== 'object' || Array.isArray(normalized.factors)) normalized.factors = {};
    return normalized;
  }

  function load() {
    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
      return normalizeState(stored);
    } catch (_) {
      return defaultState();
    }
  }

  let state = load();
  let saveTimer;
  let toastTimer;
  let activeFilter = 'all';
  const byId = (id) => document.getElementById(id);
  const toastElement = byId('toast');

  function showToast(message) {
    toastElement.textContent = message;
    toastElement.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastElement.hidden = true; }, 1800);
  }

  function todo(name) {
    showToast(name ? `${name}: Chưa làm` : 'Chưa làm');
  }

  function persistNow() {
    clearTimeout(saveTimer);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {
      showToast('Không lưu được dự án');
    }
  }

  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(persistNow, 300);
  }

  function syncInputs() {
    inputKeys.forEach((key) => { byId(key).value = state[key] ?? ''; });
  }

  function hasStepData(step) {
    if (step === 1) return state.sources.length > 0 || Boolean(state.pasted.trim()) || Boolean(state.figmaRaw.trim());
    if (step === 2) return state.matrix.length > 0;
    return state.tasks.length > 0;
  }

  function go(step) {
    const next = Number(step);
    if (![1, 2, 3].includes(next)) return;
    document.querySelectorAll('[data-panel]').forEach((panel) => {
      panel.hidden = Number(panel.dataset.panel) !== next;
    });
    document.querySelectorAll('[data-step]').forEach((button) => {
      if (Number(button.dataset.step) === next) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    });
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
        render();
        save();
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

  function renderMatrix() {
    const body = byId('matrixBody');
    body.replaceChildren();
    const rows = activeFilter === 'all' ? state.matrix : state.matrix.filter((row) => row.status === activeFilter);
    if (!rows.length) {
      const tr = document.createElement('tr');
      const cell = appendText(tr, 'td', state.matrix.length ? 'Không có dòng nào trong trạng thái này.' : 'Chưa có dữ liệu đối chiếu. Hãy thêm tài liệu và danh sách màn ở bước 1.', 'empty-row');
      cell.colSpan = 4;
      body.append(tr);
      renderFilters();
      return;
    }
    rows.forEach((row) => {
      const requirement = state.reqs.find((req) => req.id === row.reqId);
      const frame = state.frames.find((item) => item.base === row.frameBase);
      const tr = document.createElement('tr');
      const reqCell = document.createElement('td');
      appendText(reqCell, 'strong', requirement ? `${requirement.id} ${requirement.title}` : '—');
      if (requirement && requirement.ref) appendText(reqCell, 'div', requirement.ref, 'muted');
      const frameCell = document.createElement('td');
      frameCell.textContent = frame ? frame.name : row.frameBase || '—';
      const statusCell = document.createElement('td');
      const status = appendText(statusCell, 'span', statusLabels[row.status] || row.status || '—', 'status-label');
      status.dataset.status = row.status || '';
      const noteCell = document.createElement('td');
      noteCell.textContent = row.note || '';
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

  function renderTasks() {
    const body = byId('taskBody');
    body.replaceChildren();
    if (!state.tasks.length) {
      const row = document.createElement('tr');
      const cell = appendText(row, 'td', 'Chưa có task. Hoàn tất bước đối chiếu trước.', 'empty-row');
      cell.colSpan = 6;
      body.append(row);
      byId('taskSummary').textContent = 'Chưa có task để ước lượng.';
      byId('ownerSummary').textContent = 'Chưa có phân công.';
      renderFactors();
      return;
    }
    const owners = new Map();
    let total = 0;
    state.tasks.forEach((task) => {
      const row = document.createElement('tr');
      const titleCell = document.createElement('td');
      const details = document.createElement('details');
      appendText(details, 'summary', task.title || task.id || 'Task');
      const description = [task.note, task.model && `Model: ${task.model}`, task.effort && `Effort: ${task.effort}`].filter(Boolean).join('\n');
      appendText(details, 'p', description || 'Chưa có ghi chú.');
      titleCell.append(details);
      row.append(titleCell);
      appendText(row, 'td', typeLabels[task.type] || task.type || '—');
      appendText(row, 'td', task.complexity || '—');
      appendText(row, 'td', task.owner || '—');
      appendText(row, 'td', Number.isFinite(Number(task.days)) ? Number(task.days).toLocaleString('vi-VN') : '—');
      const reqIds = Array.isArray(task.reqIds) ? task.reqIds.join(', ') : '';
      const frameBases = Array.isArray(task.frameBases) ? task.frameBases.join(', ') : '';
      appendText(row, 'td', [reqIds, frameBases].filter(Boolean).join(' · ') || '—');
      body.append(row);
      const days = Number(task.days) || 0;
      total += days;
      if (task.owner) owners.set(task.owner, (owners.get(task.owner) || 0) + days);
    });
    byId('taskSummary').textContent = `Tổng: ${total.toLocaleString('vi-VN')} ngày công · ${state.tasks.length} task`;
    byId('ownerSummary').textContent = owners.size ? `Theo người: ${Array.from(owners, ([name, days]) => `${name} ${days.toLocaleString('vi-VN')} ngày`).join(' · ')}` : 'Chưa có phân công.';
    renderFactors();
  }

  function renderFactors() {
    const box = byId('factorsBox');
    box.replaceChildren();
    const entries = Object.entries(state.factors || {});
    if (!entries.length) {
      box.textContent = 'Chưa có hệ số estimate.';
      return;
    }
    entries.forEach(([key, value]) => appendText(box, 'p', `${key}: ${value}`));
  }

  function render() {
    renderStepper();
    renderFiles();
    renderMatrix();
    renderQuestions();
    renderTasks();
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
        render();
        save();
        continue;
      }
      try {
        const result = await TPIngest.readFile(file);
        Object.assign(source, result);
      } catch (error) {
        source.status = 'error';
        source.warning = String(error && error.message || 'Không đọc được file').slice(0, 120);
      }
      render();
      save();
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
      });
    });
  }

  function bindEvents() {
    document.querySelectorAll('[data-step]').forEach((button) => button.addEventListener('click', () => go(button.dataset.step)));
    document.querySelectorAll('[data-go]').forEach((button) => button.addEventListener('click', () => go(button.dataset.go)));
    document.querySelectorAll('[data-filter]').forEach((button) => button.addEventListener('click', () => {
      activeFilter = button.dataset.filter;
      renderMatrix();
    }));

    const dropZone = byId('dropZone');
    const fileInput = byId('fileInput');
    fileInput.addEventListener('change', () => {
      addFiles(fileInput.files);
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
      addFiles(event.dataTransfer.files);
    });

    byId('newProject').addEventListener('click', () => {
      if (!confirm('Xoá dự án hiện tại và bắt đầu mới?')) return;
      state = defaultState();
      activeFilter = 'all';
      syncInputs();
      render();
      go(1);
      persistNow();
    });

    byId('exportJson').addEventListener('click', () => {
      download(`${safeFilename(state.project)}.json`, JSON.stringify(state, null, 2), 'application/json');
    });
    byId('importJson').addEventListener('click', () => byId('importFile').click());
    byId('importFile').addEventListener('change', async (event) => {
      const file = event.target.files && event.target.files[0];
      if (!file) return;
      try {
        const imported = JSON.parse(await file.text());
        state = normalizeState(imported);
        syncInputs();
        render();
        save();
      } catch (_) {
        alert('File không phải dữ liệu Task Planner V6');
      } finally {
        event.target.value = '';
      }
    });

    const tokenInput = byId('figmaToken');
    try { tokenInput.value = localStorage.getItem(TOKEN_KEY) || ''; } catch (_) {}
    tokenInput.addEventListener('input', () => {
      try { localStorage.setItem(TOKEN_KEY, tokenInput.value); } catch (_) {}
    });

    byId('figmaFetch').addEventListener('click', () => todo('Đọc trực tiếp từ Figma'));
    byId('exportMd').addEventListener('click', () => todo('Xuất Markdown'));
    byId('exportZip').addEventListener('click', () => todo('Xuất Handoff .zip'));
    byId('copyQuestions').addEventListener('click', () => todo('Sao chép câu hỏi'));
    byId('copyAiPrompt').addEventListener('click', () => todo('Sao chép prompt AI'));
    byId('applyAi').addEventListener('click', () => todo('Áp dụng kết quả AI'));
    byId('addTask').addEventListener('click', () => todo('Thêm task'));
    byId('regenTasks').addEventListener('click', () => todo('Chia lại task'));
    document.querySelectorAll('[data-export]').forEach((button) => button.addEventListener('click', () => todo('Xuất ' + button.dataset.export)));
  }

  bindInputs();
  bindEvents();
  render();
  try {
    const savedStep = Number(sessionStorage.getItem('taskPlannerV6.step'));
    go([1, 2, 3].includes(savedStep) ? savedStep : 1);
  } catch (_) {
    go(1);
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
})();
