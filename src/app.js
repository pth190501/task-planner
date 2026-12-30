(async function () {
  'use strict';

  await TPStore.ready;

  const STORAGE_KEY = TPState.STORAGE_KEY;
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
    qc: 'QC',
    integration: 'Tích hợp',
    pending: 'Chờ xác nhận'
  };

  let stateStorageKey = STORAGE_KEY;

  let migrationNotice = '';

  function load() {
    let loaded;
    try {
      loaded = TPState.migrate(TPStore);
    } catch (_) {
      loaded = TPState.migrate(null);
    }
    stateStorageKey = loaded.storageKey;

    migrationNotice = loaded.notice;
    return loaded.state;
  }

  let state = load();
  let saveTimer;
  let recomputeTimer;
  let toastTimer;
  let activeFilter = 'all';
  const byId = (id) => document.getElementById(id);
  const toastElement = byId('toast');

  function showToast(message, label, action) {
    toastElement.textContent = message;
    if (action) {
      const node = appendText(toastElement, 'button', label, 'toast-action');
      node.type = 'button';
      node.onclick = () => { toastElement.hidden = true; action(); };
    }
    toastElement.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastElement.hidden = true; }, action ? 8000 : Math.max(1800, message.length * 60));
  }

  // Thay prompt/confirm của trình duyệt. Huỷ trả null; có ô nhập trả chuỗi, không thì trả true.
  function ask(message, { input = false, ok = 'Đồng ý' } = {}) {
    const dialog = byId('askDialog');
    if (dialog.open) return Promise.resolve(null);
    byId('askMessage').textContent = message;
    const box = byId('askInput');
    box.hidden = !input;
    box.value = '';
    byId('askOk').textContent = ok;
    dialog.returnValue = '';
    dialog.showModal();
    return new Promise((resolve) => dialog.addEventListener('close', () => {
      resolve(dialog.returnValue === 'ok' ? (input ? box.value : true) : null);
    }, { once: true }));
  }

  async function deleteProject() {
    const name = state.project || 'Chưa đặt tên';
    if (!await ask('Xoá dự án “' + name + '” khỏi máy này?', { ok: 'Xoá dự án' })) return;
    if (recomputeTimer) recomputeNow();
    const doomed = state;
    const key = stateStorageKey;
    let next;
    for (const other of TPStore.keys()) {
      if (next || !other.startsWith(STORAGE_KEY) || other === key || other === STORAGE_KEY + 'active') continue;
      try { next = TPState.normalize(JSON.parse(TPStore.getItem(other))); } catch (_) {}
    }
    next ||= TPState.defaultState();
    switchProject(next);
    if (state !== next) return;
    TPStore.removeItem(key);
    renderOverview();
    showToast('Đã xoá dự án “' + name + '”.', 'Hoàn tác', () => switchProject(doomed));
  }

  function persistNow() {
    clearTimeout(saveTimer);
    const serialized = JSON.stringify(state);
    try {
      TPStore.setItem(stateStorageKey, serialized);
    } catch (error) {
      showToast('Không lưu được, hãy xuất JSON trước khi chuyển dự án.');
      return false;
    }
    try {
      TPStore.setItem(STORAGE_KEY + 'active', state.projectId);
    } catch (_) { showToast('Không lưu được lựa chọn dự án.'); }
    return true;
  }

  function switchProject(next) {
    if (recomputeTimer) recomputeNow();
    if (!persistNow()) return;
    clearTimeout(recomputeTimer);
    state = next;
    selectedReq = undefined;
    agentId = undefined;
    undo = null;
    byId('search').value = '';
    byId('scope').value = '';
    setFigmaSummary(state.frames.length+' màn',false);
    designIndex = 0;
    state.figmaRaw = state.figmaSources[0]?.raw || '';
    state.figmaUrl = state.figmaSources[0]?.url || '';
    stateStorageKey = STORAGE_KEY + state.projectId;
    activeFilter = 'all';
    byId('aiResult').value = '';
    byId('figmaToken').value = '';
    showAiErrors([]);
    syncInputs();
    render();
    go(1, true);
    persistNow();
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
    byId('storageSummary').textContent = 'Dữ liệu dự án khoảng ' + format(bytes) + ' · lưu trên máy';
  }

  function syncInputs() {
    inputKeys.forEach((key) => { byId(key).value = state[key] ?? ''; });
  }

  function hasStepData(step) {
    if (step === 1) return state.sources.some((source) => source.status === 'ok') || Boolean(state.pasted.trim());
    if (step === 2) return state.reqs.length > 0;
    if (step === 3) return state.matrix.length > 0;
    if (step === 4) return state.cases.length > 0;
    if (step === 6) return false;
    return state.tasks.length > 0;
  }

  function go(step, moveFocus = false) {
    const next = Number(step);
    if (![1, 2, 3, 4, 5, 6].includes(next)) return;
    if (recomputeTimer) recomputeNow();
    if (next === 2) renderRequirements();
    if (next === 4) renderQuestions();
    if (next === 5) renderTasks();
    document.body.dataset.view = String(next);
    document.querySelectorAll('[data-panel]').forEach((panel) => {
      panel.hidden = Number(panel.dataset.panel) !== next;
    });
    document.querySelectorAll('[data-step]').forEach((button) => {
      if (Number(button.dataset.step) === next) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    });
    if (moveFocus) byId(`step${next}Title`).focus();
    try { sessionStorage.setItem('taskPlannerV9.step', String(next)); } catch (_) {}
  }

  function renderStepper() {
    let done = 0;
    document.querySelectorAll('[data-step]').forEach((button) => {
      const check = button.querySelector('.step-check');
      const has = hasStepData(Number(button.dataset.step));
      if (check) check.hidden = !has;
      if (has) done += 1;
    });
    // Bước 6 chỉ để xuất nên không tính vào tiến độ.
    byId('heroRing').style.setProperty('--p', done / 5);
    byId('heroCount').textContent = done + '/5';
    TPScenes.update({ steps: done, ...taskMood() });
  }

  // Khung cảnh của theme phản ứng theo tiến độ task.
  function taskMood() {
    const count = (progress) => state.tasks.filter((task) => task.progress === progress).length;
    return { project: state.projectId, total: state.tasks.length, done: count('Xong'), blocked: count('Bị chặn') };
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

  // File gốc chỉ giữ trong bộ nhớ tab, đủ để chạy OCR ngay sau khi thêm.
  const originals = new WeakMap();
  const recognizing = new WeakSet();

  async function recognize(source, node) {
    const project = state;
    recognizing.add(source);
    node.disabled = true;
    node.textContent = 'Đang tải bộ nhận dạng…';
    try {
      const pages = source.meta.unread;
      const texts = await TPIngest.ocrPdf(originals.get(source), pages, (done, total) => { node.textContent = 'Đang nhận dạng ' + done + '/' + total; });
      if (state !== project || !state.sources.includes(source)) return;
      for (const [page, text] of Object.entries(texts)) source.text = source.text.replace('[Trang ' + page + ']\n', () => '[Trang ' + page + ']\n' + text);
      source.meta.unread = pages.filter((page) => !texts[page]);
      if (Object.values(texts).some(Boolean)) {
        source.status = 'ok';
        source.warning = 'Một phần chữ do OCR đọc, hãy soát lại.';
      } else showToast('OCR không đọc được chữ nào.');
    } catch (_) {
      showToast('Không chạy được OCR. Kiểm tra mạng rồi thử lại.');
    } finally {
      recognizing.delete(source);
      if (state === project) recomputeNow();
    }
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
      const meta = source.meta || {};
      appendText(info, 'div', source.id + ' · Bảng ' + (meta.tables ?? '?') + ' · Ảnh ' + (meta.images ?? '?') + ' · ? chưa đo, ảnh chưa phân tích', 'muted');
      const links = new Set([...(meta.links || []), ...(source.text?.match(/https?:\/\/[^\s|]+/g) || [])]);
      if (links.size) appendText(info, 'p', [...links].join(' · '));
      field(info, 'Phiên bản', source.version || '', v => { source.version = v; save(); });
      const older = state.sources.filter(s => s !== source && s.text);
      if (older.length) {
        const diff = appendText(info, 'pre', '');
        field(info, 'So với nguồn', '', id => {
          const prev = older.find(s => s.id === id);
          if (!prev) { diff.textContent = ''; return; }
          const a = TPReq.parse([prev]), b = TPReq.parse([source]);
          diff.textContent = b.map(r => {
            const old = a.find(x => x.title === r.title && x.path === r.path);
            return !old ? '+ ' + r.title : old.text !== r.text ? '~ ' + r.title : '';
          }).concat(a.filter(r => !b.some(x => x.title === r.title && x.path === r.path)).map(r => '− ' + r.title)).filter(Boolean).join('\n') || 'Không đổi mục đã tách';
        }, ['', ...older.map(s => s.id)]);
      }
      if (source.warning) appendText(info,'p',source.warning,'error-text');
      if (originals.has(source) && source.meta?.unread?.length) {
        const busy = recognizing.has(source);
        const node = button(info, busy ? 'Đang nhận dạng…' : 'Nhận dạng chữ (OCR) · ' + source.meta.unread.length + ' trang', () => void recognize(source, node));
        node.disabled = busy;
      }
      row.append(info);
      const statusText = source.status === 'ok' ? '✓ Đã đọc' : source.status === 'needs-ocr' ? '⚠ PDF scan, chạy OCR hoặc dán tay' : source.status === 'loading' ? 'Đang đọc' : source.status === 'error' ? source.warning || 'Không đọc được' : source.warning || '';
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
        const project = state;
        const index = state.sources.indexOf(source);
        state.sources = state.sources.filter((itemSource) => itemSource.id !== source.id);
        recomputeNow();
        showToast('Đã xoá ' + (source.name || 'tài liệu') + '.', 'Hoàn tác', () => {
          if (state !== project) return;
          state.sources.splice(index, 0, source);
          recomputeNow();
        });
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

  function figmaNodeUrl(nodeId, sourceUrl) {
    if (!sourceUrl || !nodeId) return '';
    if (/^F\d+$/.test(String(nodeId))) return '';
    try {
      const url = new URL(sourceUrl);
      if (url.protocol !== 'https:' || !TPFigma.fileKey(url.href)) return '';
      url.searchParams.set('node-id', String(nodeId).replace(':', '-'));
      return url.href;
    } catch (_) {
      return '';
    }
  }

  function appendFigmaLink(parent, base) {
    const evidence = frameEvidence(base);
    const href = figmaNodeUrl(evidence.ids[0], state.frames.find(f => f.base === base)?.url || state.figmaUrl);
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
        const linked = state.matrix.filter(x => x.reqId === row.reqId);
        const available = screens.filter(s => !linked.some(x => x.frameBase === s.base));
        if (available.length && row.frameBase) button(frameCell, '+ Liên kết', () => {
          for (const link of linked) link.by = 'manual';
          const base = available[0].base;
          state.matrix.splice(index+1,0,{reqId:row.reqId,frameBase:base,by:'manual',status:'matched',score:1,note:''});
          recomputeNow();
          byId('matrix-frame-'+(index+1))?.focus();
        });
        if (state.matrix.filter(x => x.reqId === row.reqId).length > 1) button(frameCell, 'Bỏ liên kết', () => {
          state.matrix.splice(index,1);
          for (const link of state.matrix) if (link.reqId === row.reqId) link.by = 'manual';
          recomputeNow();
        });
        if (frame) {
          const evidence = frameEvidence(frame.base);
          const source = [evidence.pages.join(', '), evidence.ids.length ? `Node ${evidence.ids.join(', ')}` : '', evidence.states.length ? `State ${evidence.states.join(', ')}` : ''].filter(Boolean).join(' · ');
          if (source) appendText(frameCell, 'div', source, 'muted');
          appendFigmaLink(frameCell, frame.base);
        }
        select.addEventListener('change', () => {
          const current = state.matrix[index];
          if (select.value && state.matrix.some(x => x !== current && x.reqId === current.reqId && x.frameBase === select.value)) {
            select.value = current.frameBase || '';
            return showToast('Màn đã được liên kết.');
          }
          for (const link of state.matrix) if (link.reqId === current.reqId) link.by = 'manual';
          if (!select.value && linked.length > 1) {
            state.matrix.splice(index,1);
            recomputeNow();
            return;
          }
          delete current.screenId;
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
      appendText(noteCell,'div',row.difference || '', 'muted');
      const note = document.createElement('input');
      note.className = 'matrix-note';
      note.type = 'text';
      note.value = row.note || '';
      const noteLabel = `Ghi chú cho ${requirement ? requirement.title : row.frameBase || 'màn Figma'}`;
      addLabeledControl(noteCell, note, `matrix-note-${index}`, noteLabel);
      note.placeholder = 'Ghi chú';
      appendText(noteCell, 'div', matchExplanation(requirement, row, frame), 'muted');
      note.addEventListener('change', () => {
        if (row.reqId) for (const link of state.matrix) if (link.reqId === row.reqId) link.by = 'manual';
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
    button(list,'+ Câu hỏi',async () => {
      const project = state;
      const text = await ask('Câu hỏi BA', {input:true});
      if (!text || state !== project) return;
      state.questions.push(text);
      recomputeNow();
    });
    for (const q of state.ba) {
      const card = appendText(list,'details','','record');
      appendText(card,'summary',q.status+' · '+q.text);
      const update = (key,v) => {
        q[key] = v;
        if (['answer','status'].includes(key)) {
          for (const r of state.rules) if (!q.reqId || r.reqId === q.reqId) r.review = true;
          for (const c of state.cases) if (!q.reqId || c.reqId === q.reqId) c.review = true;
          for (const t of state.tasks) if (!q.reqId || t.reqIds?.includes(q.reqId)) t.review = true;
        }
        state.revision++;
        save(); renderOverview(); renderAgents();
        card.querySelector('summary').textContent = q.status+' · '+q.text;
      };
      field(card,'Yêu cầu',q.reqId,v => update('reqId',v),['',...state.reqs.map(r => r.id)]);
      field(card,'Task bị chặn',q.taskId,v => { update('taskId',v); renderTaskSummary(); },['',...state.tasks.map(t => t.id)]);
      const ruleOptions = state.rules.filter(r => !r.stale && (!q.reqId || !r.reqId || r.reqId === q.reqId));
      const ruleSelect = field(card,'Quy tắc liên quan',q.ruleId,v => update('ruleId',v),['',...ruleOptions.map(r => r.id)]);
      ruleOptions.forEach((r,i) => { ruleSelect.options[i+1].textContent = r.condition; });
      field(card,'Người trả lời',q.owner,v => update('owner',v));
      field(card,'Hạn',q.due,v => update('due',v),'date');
      field(card,'Trả lời',q.answer,v => update('answer',v),'area');
      field(card,'Trạng thái',q.status,v => { update('status',v); renderTaskSummary(); },['Mở','Đang xử lý','Đã trả lời']);
      button(card,'Áp dụng phản hồi vào quy tắc',async () => {
        const rule = state.rules.find(r => r.id === q.ruleId && !r.stale);
        if (!rule || !q.answer?.trim()) return showToast('Chọn quy tắc và nhập câu trả lời.');
        const project = state;
        if (!await ask('Cập nhật kết quả của “'+rule.condition+'” và case đang chờ BA?')) return;
        if (state !== project || !state.rules.includes(rule) || !state.ba.includes(q)) return showToast('Dữ liệu đã đổi, hãy thử lại.');
        rule.by = 'manual';
        rule.outcome = q.answer;
        rule.review = false;
        q.status = 'Đã trả lời';
        for (const c of state.cases.filter(c => c.ruleId === rule.id)) {
          if (!c.edited && (/Chờ BA|Cần xác nhận/i.test(c.expected) || c.key === 'normal')) c.expected = q.answer;
          c.review = true;
        }
        recomputeNow();
      });
    }
    const quality = byId('quality');
    quality.replaceChildren();
    appendText(quality,'h2','Độ phủ · '+state.cases.length+' test case');
    const coverage = appendText(quality,'details','','record');
    appendText(coverage,'summary','Quy tắc ↔ test case');
    for (const row of TPQuality.coverage(state)) appendText(coverage,'p',[row.reqId,row.condition,row.cases].join(' · '));
    button(quality,'+ Test case',() => {
      state.cases.push({id:'TC'+(state.cases.length+1),title:'Case mới',ruleId:'',review:true});
      recomputeNow();
    });
    for (const c of state.cases) {
      const card = appendText(quality,'details','','record');
      const header = () => c.id+' · '+c.title+' · '+(c.data || '')+(c.review ? ' ⚠ Rà lại' : '');
      const label = appendText(card,'summary',header());
      const link = field(card,'Quy tắc',c.ruleId,v => {
        c.ruleId = v;
        c.reqId = state.rules.find(r => r.id === v)?.reqId || '';
        save();
      },['', ...state.rules.filter(r => !r.stale).map(r => r.id)]);
      for (const o of link.options) {
        const r = state.rules.find(x => x.id === o.value);
        if (r) o.textContent = [r.reqId,r.condition,r.outcome].join(' · ');
      }
      for (const [key,name] of Object.entries({title:'Tên',precondition:'Điều kiện',data:'Dữ liệu',steps:'Các bước',expected:'Mong đợi'})) {
        field(card,name,c[key],v => { c[key] = v; c.edited = true; label.textContent = header(); save(); },'area');
      }
      if (c.sample) button(card,'Sao chép dữ liệu mẫu',() => copyText(c.sample));
      button(card,'Đã rà soát',() => { c.review = false; label.textContent = header(); save(); });
      const run = appendText(card,'div','','tools');
      const platform = field(run,'Nền tảng','',() => {});
      const status = field(run,'Kết quả','Đạt',() => {},['Đạt','Lỗi','Chờ BA','Bị chặn']);
      const issue = field(run,'Lỗi / ghi chú','',() => {});
      button(run,'Ghi lần chạy',() => {
        if (!platform.value.trim()) return showToast('Nhập nền tảng.');
        state.runs.push({runId:crypto.randomUUID(),caseId:c.id,platform:platform.value,status:status.value,
          issue:issue.value,time:new Date().toISOString()});
        renderQuestions(); save();
      });
      for (const r of state.runs.filter(x => x.caseId === c.id)) appendText(card,'p',[r.time,r.platform,r.status,r.issue].join(' · '));
    }
  }

  function todayISO() {
    const date = new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  function estimateSummary() {
    return TPEstimate.summary(state.tasks, state.deadline, state.team, todayISO(), state.factors, state.calendar, state.ba);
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
      const total = state.tasks.filter((item) => item !== task && !['pending','qc'].includes(item.type)).reduce((sum, item) => sum + (Number(item.days) || 0), 0);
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
    else if (schedule.path.length) summary.textContent = `Đường găng: ${schedule.path.join(' → ')} · ${schedule.duration.toLocaleString('vi-VN')} ngày công. Xem lịch theo người bên dưới.`;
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

  function renderCalendar() {
    const box = byId('calendar');
    box.replaceChildren();
    const set = (key,v) => { state.calendar[key] = v; save(); renderTaskSummary(); };
    field(box,'Ngày nghỉ chung · YYYY-MM-DD, cách nhau bằng dấu phẩy',state.calendar.holidays,v => set('holidays',v));
    field(box,'Nghỉ riêng · mỗi dòng ghi Tên YYYY-MM-DD',state.calendar.leave,v => set('leave',v),'area');
    field(box,'Ngày nhận build sớm nhất',state.calendar.build,v => set('build',v),'date');
    for (const name of TPEstimate.members(state.team)) {
      const key = 'capacity:'+name;
      const input = field(box,name+' · công/ngày',state.calendar[key] ?? state.factors.focusFactor ?? 0.7,
        v => set(key,Number(v)),'number');
      input.step = '0.05'; input.min = '0.05'; input.max = '1';
    }
  }

  function renderGantt(summary) {
    const panel = byId('gantt');
    panel.replaceChildren();
    const likely = summary.scenarios[1];
    appendText(panel,'p',summary.scenarios.map((s,i) => ['Sớm','Dự kiến','Muộn'][i]+' · '+(s.finishDate || '—')).join('   /   '));
    if (likely.error) return appendText(panel,'p',likely.error,'error-text');
    if (!likely.rows.length) return;
    appendText(panel,'p','Bắt đầu từ ngày làm việc tiếp theo · Bàn giao phụ thuộc vào ngày sau · Kết thúc cuối cùng '+likely.drivers.join(', '));
    renderTimeline(panel, likely.rows.slice().sort((a,b) => a.owner.localeCompare(b.owner) || a.startDate.localeCompare(b.startDate)), likely.finishDate);
  }

  // Timeline: tên bên trái đứng yên, trục ngày bên phải cuộn ngang; đường nối là phụ thuộc.
  function renderTimeline(panel, rows, finishDate) {
    const DAY = 86400000, ROW = 34;
    const first = Math.min(...rows.map(r => Date.parse(r.startDate)));
    const span = 1 + Math.round((Date.parse(finishDate) - first) / DAY);
    const offset = (date) => Math.round((Date.parse(date) - first) / DAY);
    const percent = (days) => days / span * 100 + '%';
    const critical = new Set(TPEstimate.criticalPath(state.tasks).items.filter(item => item.critical).map(item => String(item.id)));

    const legend = appendText(panel,'p','','muted');
    appendText(legend,'i','','gantt-key').setAttribute('aria-hidden','true');
    legend.append('Đường găng · Đường nối: phụ thuộc · Vạch dọc: hôm nay');
    const chart = appendText(panel,'div','','gantt');
    const names = appendText(chart,'ul','','gantt-names');
    const scroll = appendText(chart,'div','','gantt-scroll');
    scroll.tabIndex = 0;
    scroll.setAttribute('aria-label','Trục thời gian, cuộn ngang');
    const body = appendText(scroll,'div','','gantt-body');
    body.style.minWidth = span * 20 + 'px';
    const axis = appendText(body,'div','','gantt-axis');
    for (let i = 0; i < span; i += 1) {
      const date = new Date(first + i * DAY);
      if (i && date.getUTCDay() !== 1) continue;
      appendText(axis,'span',date.getUTCDate() + '/' + (date.getUTCMonth() + 1)).style.left = percent(i);
    }
    const lanes = appendText(body,'div','','gantt-lanes');
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('aria-hidden','true');
    svg.setAttribute('height', rows.length * ROW);
    lanes.append(svg);
    const position = new Map(rows.map((row, index) => [String(row.id), index]));

    rows.forEach((row, index) => {
      const id = String(row.id);
      const name = appendText(names,'li','');
      appendText(name,'span',id + ' · ' + row.title);
      appendText(name,'small',row.owner);
      appendText(name,'span',row.startDate + ' đến ' + row.finishDate + (critical.has(id) ? ', thuộc đường găng' : ''),'visually-hidden');
      name.title = id + ' · ' + row.title + ' · ' + row.owner + ' · ' + row.startDate + ' → ' + row.finishDate;

      const lane = appendText(lanes,'div','','gantt-lane' + (critical.has(id) ? ' is-critical' : ''));
      lane.title = name.title;
      const range = appendText(lane,'span','','gantt-range');
      range.style.left = percent(offset(row.startDate));
      range.style.width = percent(offset(row.finishDate) - offset(row.startDate) + 1);
      for (const day of row.days) {
        const slot = appendText(lane,'span','','gantt-day');
        slot.style.left = percent(offset(day));
        slot.style.width = percent(1);
      }

      const task = state.tasks.find(item => String(item.id) === id);
      for (const dependency of task?.dependsOn || []) {
        const from = position.get(String(dependency));
        if (from === undefined) continue;
        const line = document.createElementNS('http://www.w3.org/2000/svg','line');
        line.setAttribute('x1', percent(offset(rows[from].finishDate) + 1));
        line.setAttribute('y1', from * ROW + ROW / 2);
        line.setAttribute('x2', percent(offset(row.startDate)));
        line.setAttribute('y2', index * ROW + ROW / 2);
        line.dataset.from = String(dependency);
        line.dataset.to = id;
        svg.append(line);
      }
      // Rê chuột vào một task thì làm nổi các đường phụ thuộc của nó.
      for (const node of [name, lane]) {
        node.onmouseenter = () => svg.querySelectorAll('line').forEach(line => line.classList.toggle('is-active', line.dataset.from === id || line.dataset.to === id));
        node.onmouseleave = () => svg.querySelectorAll('line').forEach(line => line.classList.remove('is-active'));
      }
    });

    const today = offset(todayISO());
    if (today >= 0 && today < span) appendText(lanes,'span','','gantt-today').style.left = percent(today);
  }

  function renderTaskSummary(schedule = TPEstimate.criticalPath(state.tasks)) {
    const summary = estimateSummary();
    TPScenes.update({ ...taskMood(), late: summary.verdict.startsWith('Không kịp') });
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
    renderGantt(summary);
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
    renderCalendar();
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
      appendText(content,'p',task.basis || task.by || 'Thủ công','muted');
      const progress = (key,v) => { task[key] = v; task.locked = true; save(); renderTaskSummary(); };
      field(content,'Tiến độ',task.progress || 'Chưa làm',v => progress('progress',v),['Chưa làm','Đang làm','Bị chặn','Xong']);
      field(content,'Hoàn thành (%)',task.percent || 0,v => progress('percent',Math.max(0,Math.min(100,Number(v)))),'number');
      field(content,'Ngày có thể bắt đầu / gỡ chặn',task.available,v => progress('available',v),'date');
      field(content,'Công thực tế',task.actualEffort,v => { task.actualEffort = Math.max(0,Number(v)); task.locked = true; save(); },'number');
      if (task.review) button(content,'Xác nhận lại estimate',() => { task.review = false; renderTasks(); save(); });
      const taskSchedule = appendText(content, 'p', '', 'muted task-schedule-summary');
      taskSchedule.dataset.taskSlack = '';
      if (task.type === 'pending') {
        field(content,'Chờ từ ngày',task.waitStart,v => progress('waitStart',v),'date');
        field(content,'Dự kiến phản hồi',task.waitEnd,v => progress('waitEnd',v),'date');
      }
      field(content,'Agent hỗ trợ',task.agent,v => { task.agent = v; task.locked = true; save(); },['',...state.agents.map(a => a.name)]);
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
        const linked = affected.map((item) => item.id);
        const index = state.tasks.indexOf(task);
        const project = state;
        affected.forEach((item) => { item.dependsOn = item.dependsOn.filter((id) => id !== task.id); });
        state.tasks = state.tasks.filter((item) => item.id !== task.id);
        renderTasks();
        renderStepper();
        save();
        const note = linked.length ? ` Đã gỡ phụ thuộc khỏi ${linked.length} task.` : '';
        showToast(`Đã xoá ${task.id}.${note}`, 'Hoàn tác', () => {
          if (state !== project || state.tasks.some((item) => item.id === task.id)) return showToast('Không hoàn tác được vì danh sách task đã đổi.');
          state.tasks.splice(index, 0, task);
          for (const item of state.tasks) if (linked.includes(item.id)) item.dependsOn = [...new Set([...(item.dependsOn || []), task.id])];
          renderTasks();
          renderStepper();
          save();
        });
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
          task.dependsOn = state.tasks.filter((item) => item.id !== task.id && !['pending','qc'].includes(item.type)).map((item) => item.id);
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
      noOwner.textContent = task.type === 'pending' ? '—' : '⚠ Thiếu người';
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

  function button(parent, text, click) {
    const node = appendText(parent, 'button', text, 'button');
    node.type = 'button';
    node.addEventListener('click', click);
    return node;
  }

  function field(parent, label, value, change, type = 'text') {
    const wrap = appendText(parent, 'label', label);
    const input = document.createElement(Array.isArray(type) ? 'select' : type === 'area' ? 'textarea' : 'input');
    if (Array.isArray(type)) type.forEach(item => input.add(new Option(item || '—', item)));
    else if (type !== 'area') input.type = type;
    input.value = value ?? '';
    input.addEventListener('change', () => change(input.value));
    wrap.append(input);
    return input;
  }

  let selectedReq;
  let sorted = false;
  function renderRequirements() {
    const list = byId('requirements');
    const detail = byId('detail');
    list.replaceChildren();
    detail.replaceChildren();
    const rows = state.reqs.filter(r => TPReq.norm(r.title + ' ' + r.text).includes(TPReq.norm(byId('search').value))
      && (!byId('scope').value || byId('scope').value === (r.excluded ? 'out' : 'in')));
    if (sorted) rows.sort((a,b) => a.title.localeCompare(b.title, 'vi'));
    const req = rows.find(r => r.id === selectedReq) || rows[0];
    for (const r of rows) {
      const node = button(list, r.id + ' · ' + r.title + (r.review ? ' ⚠' : ''), () => { selectedReq = r.id; renderRequirements(); });
      node.setAttribute('aria-pressed', String(r === req));
    }
    byId('unassigned').replaceChildren();
    for (const r of state.retired) {
      appendText(byId('unassigned'),'p','Không còn trong nguồn · '+r.id+' '+r.title+' · '+r.ref);
    }
    for (const item of state.unassigned) {
      appendText(byId('unassigned'), 'p', (item.excluded ? 'Ngoài phạm vi' : 'Chưa gán') + ' · ' + item.ref + ' — ' + item.text);
    }
    for (const item of state.unassigned.filter(item => !item.excluded)) {
      button(byId('unassigned'),'Tạo yêu cầu từ '+item.ref,async () => {
        const project = state;
        const title = await ask('Tên yêu cầu', {input:true});
        if (!title || state !== project) return;
        state.adjustments['R'+state.nextReq++] = {custom:true,title,text:item.text,sourceId:item.sourceId,ref:item.ref};
        recomputeNow();
      });
    }
    if (!req) return appendText(list, 'p', 'Chưa có yêu cầu phù hợp.');
    appendText(detail, 'strong', [req.path, req.title].filter(Boolean).join(' › '));
    appendText(detail, 'p', req.ref, 'muted');
    appendText(detail, 'pre', req.text);
    const patch = state.adjustments[req.id] || {};
    const update = changes => { state.adjustments[req.id] = {...patch,...changes}; recomputeNow(); };
    field(detail,'Tên yêu cầu',req.title,v => update({title:v}));
    field(detail,'Nội dung hiệu chỉnh',req.text,v => update({text:v}),'area');
    button(detail,req.excluded ? 'Đưa vào phạm vi' : 'Loại khỏi phạm vi',() => update({excluded:!req.excluded}));
    button(detail,'Đã rà soát',() => { req.review = false; save(); render(); });
    field(detail,'Gộp vào ID',patch.merge,v => update({merge:v}),['',...state.reqs.filter(r => r !== req && !r.excluded && !r.custom).map(r => r.id)]);
    button(detail,'Tách từ dòng đã chọn',async () => {
      const part = window.getSelection().toString().trim() || await ask('Đoạn cần tách nguyên văn', {input:true});
      if (!part || !req.text.includes(part) || part === req.text) return;
      const title = await ask('Tên yêu cầu mới', {input:true});
      if (!title || !state.reqs.includes(req)) return;
      const id = 'R'+state.nextReq++;
      state.adjustments[id] = {custom:true,title,text:part,sourceId:req.sourceId,ref:req.ref};
      update({text:req.text.replace(part,'').trim()});
    });
    appendText(detail,'h2','Quy tắc & luồng');
    const rules = state.rules.filter(r => !r.stale && (r.reqId === req.id || (!r.reqId && (!r.sourceId || r.sourceId === req.sourceId))));
    appendText(detail,'pre',req.title+'\n'+rules.map(r => '  ├ '+r.condition+' → '+r.outcome).join('\n'));
    for (const r of rules) {
      const card = appendText(detail,'details','','record');
      appendText(card,'summary',r.kind+' · '+r.condition+' · '+r.by+(r.review ? ' ⚠' : ''));
      for (const [key,label] of Object.entries({kind:'Loại',condition:'Điều kiện / trường / endpoint',outcome:'Kết quả / thông báo / ánh xạ',ref:'Nguồn'})) {
        field(card,label,r[key],v => {
          r[key] = v;
          r.by = 'manual';
          state.cases.filter(c => c.ruleId === r.id).forEach(c => c.review = true);
          recomputeNow();
        }, key === 'kind' ? ['Trường','CTA','Quyền','Nhánh','API','Lỗi','Quy tắc'] : 'text');
      }
      const extra = {
        'API':{method:'Phương thức',endpoint:'Endpoint',request:'Tham số',response:'Trường trả về',mapping:'Trường API → giao diện',timeout:'Timeout',provider:'Phụ thuộc'},
        'Trường':{dataType:'Kiểu',required:'Bắt buộc',minimum:'Tối thiểu',maximum:'Tối đa',format:'Định dạng',defaultValue:'Mặc định',validationError:'Thông báo lỗi'},
        'CTA':{enabled:'Điều kiện bật',disabled:'Điều kiện mờ',action:'Hành động'},
        'Lỗi':{endpoint:'Endpoint liên quan'}
      }[r.kind] || {};
      for (const [key,name] of Object.entries(extra)) {
        field(card,name,r[key],v => {
          r[key] = v;
          r.by = 'manual';
          if (r.kind === 'Trường') r.outcome = Object.entries(extra).filter(([k]) => r[k]).map(([k,label]) => label+' = '+r[k]).join(', ');
          for (const c of state.cases.filter(c => c.ruleId === r.id)) c.review = true;
          recomputeNow();
        });
      }
      button(card,'Xác nhận', () => { r.review = false; save(); render(); });
    }
    button(detail,'+ Quy tắc',() => {
      state.rules.push({id:crypto.randomUUID(),reqId:req.id,kind:'Quy tắc',condition:'Điều kiện',outcome:'Chờ BA',ref:req.ref,by:'manual'});
      recomputeNow();
    });
  }

  function renderOverview() {
    const panel = byId('overview');
    panel.replaceChildren();
    for (const [n, label, step] of [[state.reqs.length,'Yêu cầu',2],[state.frames.length,'Màn',3],
      [state.ba.filter(q => q.status !== 'Đã trả lời').length,'BA đang mở',4],[state.cases.length,'Test case',4],
      [state.reqs.filter(r => r.review).length + state.retired.length,'Cần rà soát',2]]) {
      const card = button(panel, '', () => go(step,true));
      appendText(card, 'b', n);
      appendText(card, 'i', '·');
      appendText(card, 'span', label);
    }
    byId('bannerTitle').textContent = state.project || 'Chưa đặt tên';
    const projects = byId('projects');
    projects.replaceChildren(new Option(state.project || 'Chưa đặt tên',state.projectId));
    try {
      for (const key of TPStore.keys()) {
        if (!key.startsWith(STORAGE_KEY) || key === stateStorageKey || key === STORAGE_KEY + 'active') continue;
        const project = JSON.parse(TPStore.getItem(key));
        if (project?.projectId) projects.add(new Option(project.project || 'Chưa đặt tên',project.projectId));
      }
    } catch (_) { showToast('Không đọc được danh sách dự án.'); }
  }

  function render() {
    renderOverview();
    renderRequirements();
    renderStepper();
    renderDesigns();
    renderAgents();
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

  let designIndex = 0;
  function syncDesign() {
    const d = state.figmaSources[designIndex];
    if (d) Object.assign(d, { url: state.figmaUrl, raw: state.figmaRaw });
  }

  function selectDesign(index) {
    designIndex = index;
    const d = state.figmaSources[index];
    state.figmaUrl = d?.url || '';
    state.figmaRaw = d?.raw || '';
    syncInputs();
    renderDesigns();
  }

  function renderDesigns() {
    byId('macPages').hidden = true;
    const menu = byId('designs');
    menu.replaceChildren();
    const fields = byId('designFields');
    fields.replaceChildren();
    if (!state.figmaSources.length) state.figmaSources.push({ id:'F'+state.nextDesign++, label:'Figma 1', raw:state.figmaRaw, url:state.figmaUrl });
    state.figmaSources.forEach((d,i) => menu.add(new Option(d.label || d.id, i)));
    menu.value = String(designIndex);
    const d = state.figmaSources[designIndex];
    for (const [key,label] of Object.entries({label:'Tên',platform:'Nền tảng',version:'Phiên bản',page:'Page',section:'Section',node:'Node ID'})) {
      field(fields,label,d[key],v => { d[key] = v.trim(); recomputeNow(); });
    }
    menu.onchange = () => { syncDesign(); selectDesign(Number(menu.value)); save(); };
    byId('newDesign').onclick = () => {
      syncDesign();
      const n = state.nextDesign++;
      state.figmaSources.push({id:'F'+n,label:'Figma '+n});
      selectDesign(state.figmaSources.length-1);
      save();
    };
    byId('removeDesign').onclick = async () => {
      const project = state;
      if (!await ask('Bỏ nguồn Figma này khỏi dự án?') || state !== project) return;
      state.figmaSources.splice(designIndex,1);
      selectDesign(0);
      recomputeNow();
    };
  }

  function collectFrames() {
    syncDesign();
    const errors = [];
    const frames = state.figmaSources.flatMap(d => {
      try {
        const raw = (d.raw || '').trim();
        if (!raw) return [];
        if (/^[{[]/.test(raw)) JSON.parse(raw);
        const parsed = TPFigma.parse(raw).filter(f => (!d.page || f.page === d.page) && (!d.section || f.section === d.section)
          && (!d.node || f.id === d.node.replace('-',':')));
        if (!parsed.length) throw new Error('Không tìm thấy màn trong phạm vi đã chọn');
        return parsed.map(f => {
          const screenId = JSON.stringify([d.id,f.page,/^F\d+$/.test(f.id) ? f.name : f.id]);
          const base = f.base + ' · ' + d.id + ' / ' + (f.page || '—') + ' / ' + (/^F\d+$/.test(f.id) ? f.name : f.id);
          return { ...f, title:f.base, base, screenId, sourceId:d.id, url:d.url, platform:d.platform };
        });
      } catch (error) {
        errors.push(d.label + ' · ' + error.message);
        return state.frames.filter(f => f.sourceId === d.id || (!f.sourceId && d.id === 'F1'));
      }
    });
    for (const row of state.matrix.concat(state.archivedLinks)) {
      const matches = frames.filter(f => row.screenId ? f.screenId === row.screenId : f.title === row.frameBase || f.base === row.frameBase);
      if (matches.length === 1 && matches[0].base === row.frameBase) continue;
      if (matches.length === 1) {
        for (const task of state.tasks) {
          if (task.frameBases?.includes(row.frameBase)) {
            task.frameBases = task.frameBases.map(base => base === row.frameBase ? matches[0].base : base);
            for (const prefix of ['Màn ','API cho ','Chờ xác nhận: ']) {
              if (task.title === prefix+row.frameBase) task.title = prefix+matches[0].base;
            }
          }
        }
        row.frameBase = matches[0].base;
      }
      else if (row.frameBase && row.by !== 'local') errors.push('Rà lại liên kết ' + row.frameBase);
    }
    state.frames = frames;
    setFigmaSummary([frames.length + ' màn', ...errors].join(' · '), !!errors.length);
  }

  function recomputeNow() {
    clearTimeout(recomputeTimer);
    recomputeTimer = null;
    state.revision++;
    const retainedQuestions = state.questions.filter(q => !state.generatedQuestions.includes(q));
    const sources = state.sources.filter((source) => source.status === 'ok' && source.text).map((source) => ({ id: source.id, name: source.name, text: source.text }));
    if (state.pasted.trim()) sources.push({ id: 'P', name: 'Nội dung dán', text: state.pasted });
    state.unassigned = [];
    const prior = state.reqs.concat(state.retired).filter(r => !r.custom);
    const used = new Set();
    state.reqs = TPReq.parse(sources, state.unassigned).map(req => {
      const candidates = prior.filter(old => old.sourceId === req.sourceId && !used.has(old.id));
      const matches = candidates.filter(old => TPReq.norm(old.originalTitle || old.title) === TPReq.norm(req.title) && (!old.path || old.path === req.path));
      const same = matches.length ? matches : candidates.filter(old => old.text === req.text && req.text);
      const old = same.length === 1 ? same[0] : same.find(r => r.originalTitle === req.title && r.path === req.path);
      req.id = old?.id || 'R' + state.nextReq++;
      used.add(req.id);
      req.review = same.length > 1 || Boolean(old && ((old.originalText ?? old.text) !== req.text || old.review));
      req.originalText = req.text;
      req.originalTitle = req.title;
      const patch = state.adjustments[req.id];
      if (patch) {
        req.title = patch.title || req.title;
        req.text = patch.text ?? req.text;
        req.excluded = Boolean(patch.excluded || patch.merge);
        if (patch.text != null) req.parts = [{text:req.text,ref:req.ref}];
      }
      return req;
    });
    state.retired = prior.filter(old => !used.has(old.id) && !old.custom);
    for (const [id,patch] of Object.entries(state.adjustments)) {
      if (patch.custom) state.reqs.push({...patch,id,excluded:Boolean(patch.excluded || patch.merge)});
    }
    for (const r of state.reqs) {
      const target = state.reqs.find(x => x.id === state.adjustments[r.id]?.merge);
      if (target && !target.excluded) {
        target.sourceIds = [...new Set([...(target.sourceIds || [target.sourceId]),r.sourceId])];
        target.text += '\n'+r.text;
        target.ref += '; '+r.ref;
        target.parts.push(...(r.parts || [{text:r.text,ref:r.ref}]));
      }
    }
    state.unassigned = state.unassigned.filter(item => !state.reqs.some(r => r.custom && r.ref === item.ref && r.text === item.text));
    const included = state.reqs.filter(r => !r.excluded);
    const analysis = TPReq.analyze(included,state.unassigned,state.rules);
    state.rules = analysis.rules;

    collectFrames();
    const screens = TPFigma.group(state.frames);
    const activeIds = new Set(included.map(r => r.id));
    const allLinks = state.matrix.concat(state.archivedLinks);
    state.archivedLinks = allLinks.filter(row => row.reqId && !activeIds.has(row.reqId) && ['manual','ai'].includes(row.by));
    const result = TPCompare.run(included, screens, allLinks);
    const priorRows = state.matrix;
    state.matrix = result.matrix.map((row) => {
      if (row.reqId !== null) return row;
      const previous = priorRows.find((item) => item.reqId === null && item.frameBase === row.frameBase && ['manual', 'ai'].includes(item.by));
      return previous ? { ...row, score: previous.score ?? row.score, note: previous.note || row.note, by: previous.by } : row;
    });
    for (const row of state.matrix) {
      const screen = state.frames.find(f => f.base === row.frameBase);
      if (screen) row.screenId = screen.screenId;
      else if (row.frameBase && row.reqId) row.status = 'weak';
    }
    state.generatedQuestions = [...result.questions,...analysis.questions];
    state.questions = [...new Set([...state.generatedQuestions,...retainedQuestions])];
    state.ba = state.ba.filter(q => state.questions.includes(q.text) || q.answer || q.taskId || q.owner || q.due || q.status !== 'Mở');
    for (const row of state.matrix) {
      const f = state.frames.find(f => f.base === row.frameBase);
      const req = included.find(r => r.id === row.reqId);
      const terms = req?.text?.match(/["“][^"”]+["”]/g) || [];
      row.difference = !f?.labels?.length || !terms.length ? 'Chưa đủ dữ liệu so chữ' :
        terms.filter(t => !f.labels.includes(t.slice(1,-1))).map(t => 'Không thấy '+t).join(', ') || 'Có đủ chuỗi đã trích';
    }
    for (const row of state.matrix) {
      const r = included.find(req => req.id === row.reqId);
      const f = state.frames.find(frame => frame.base === row.frameBase);
      if (!r || !f) continue;
      const states = TPReq.norm([...(f.states || []),...(f.labels || [])].join(' '));
      for (const [pattern,label,alias] of [[/lỗi/i,'lỗi',/loi|error/],[/đang tải/i,'đang tải',/dang tai|loading/],[/trống/i,'trống',/trong|empty/]]) {
        if (pattern.test(r.text) && !alias.test(states)) row.difference += ' · Cần xác nhận trạng thái '+label;
      }
    }
    TPQuality.derive(state);
    state.tasks = TPEstimate.build(included, screens, state.matrix, state.tasks, state.factors, state.team, state);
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

  async function addFiles(fileList) {
    const project = state;
    for (const file of Array.from(fileList || [])) {
      if (state !== project) return;
      const source = {
        id: 'S'+state.nextFile++,
        name: file.name,
        size: file.size,
        kind: fileKind(file),
        text: '',
        meta: {},
        status: 'loading',
        warning: ''
      };
      state.sources.push(source);
      originals.set(source, file);
      render();
      if (file.size > 30 * 1024 * 1024) {
        source.status = 'error';
        source.warning = 'File quá lớn (>30MB)';
        recomputeNow();
        continue;
      }
      try {
        const result = await TPIngest.readFile(file);
        if (state !== project) return;
        Object.assign(source, result);
      } catch (error) {
        if (state !== project) return;
        source.status = 'error';
        source.warning = String(error && error.message || 'Không đọc được file').slice(0, 120);
      }
      recomputeNow();
    }
  }

  async function loadSample(button) {
    button.disabled = true;
    try {
      const originalProject = state;
      const paths = ['./samples/URD-mau.md', './samples/figma-danh-sach.txt'];
      const responses = await Promise.all(paths.map((path) => fetch(path)));
      if (responses.some((response) => !response.ok)) throw new Error('Không tải được file mẫu');
      const [urdText, figmaText] = await Promise.all(responses.map((response) => response.text()));
      const sampleFile = new File([urdText], 'URD-mau.md', { type: 'text/markdown' });

      if (state !== originalProject) return;
      const sample = TPState.defaultState();
      switchProject(sample);
      if (state !== sample) return;
      state.project = 'Dự án mẫu';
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
        if (key.startsWith('figma')) syncDesign();
        renderStepper();
        save();
        if (key === 'deadline') renderTaskSummary();
        if (['pasted', 'figmaUrl', 'figmaRaw', 'team'].includes(key)) scheduleRecompute();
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

  async function exportZip(button) {
    const slug = projectSlug();
    const originalProject = state;
    button.disabled = true;
    try {
      const JSZip = await TPIngest.loadZip();
      if (!JSZip) throw new Error('Không tải được JSZip');
      if (originalProject !== state) return;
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

  async function readMacFigma() {
    const button = byId('macFigma');
    const menu = byId('macPages');
    const target = state.figmaSources[designIndex];
    const url = state.figmaUrl.trim();
    const fileKey = TPFigma.fileKey(url);
    if (!fileKey) return setFigmaSummary('Nhập link Figma hợp lệ.',true);
    const fromUrl = new URL(url).searchParams.get('node-id');
    const nodeId = (target.node || fromUrl || (!menu.hidden && menu.value) || '').replace('-',':');
    const project = state;
    if (!await ask('Đọc '+(nodeId || 'danh sách trang')+' qua Codex và tài khoản Figma trên Mac?')) return;
    if (state !== project || state.figmaSources[designIndex] !== target) return;
    const rawBefore = state.figmaRaw;
    button.disabled = true;
    setFigmaSummary('Đang đọc Figma qua Codex…',false);
    try {
      const result = await TPMac.request('figma',{fileKey,nodeId});
      if (state.figmaSources[designIndex] !== target || state.figmaUrl.trim() !== url || rawBefore !== state.figmaRaw) return;
      if (result.pages) {
        menu.replaceChildren(new Option('Chọn trang…',''));
        for (const page of result.pages) menu.add(new Option(page.name,page.id));
        menu.hidden = false;
        setFigmaSummary('Chọn trang rồi bấm Đọc qua Codex + Figma lần nữa.',false);
        return;
      }
      const frames = TPMac.frames(result.xml,menu.hidden ? '' : menu.selectedOptions[0]?.text);
      const raw = JSON.stringify(frames);
      if (!TPFigma.parse(raw).length) throw Error('Không nhận được tên màn. Hãy chọn frame cụ thể.');
      if (target.node && !frames.some(f => f.id === nodeId)) target.node = '';
      state.figmaRaw = raw;
      byId('figmaRaw').value = raw;
      recomputeNow();
    } catch (e) { setFigmaSummary(e.message,true); }
    finally { button.disabled = false; }
  }

  async function fetchFigma() {
    const button = byId('figmaFetch');
    const url = state.figmaUrl.trim();
    const figmaToken = byId('figmaToken').value.trim();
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
      const target = state.figmaSources[designIndex];
      const raw = await TPFigma.fetchFile(key, figmaToken);
      if (target !== state.figmaSources[designIndex] || state.figmaUrl.trim() !== url) return;
      state.figmaRaw = raw;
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

  let agentId;
  let undo;
  function renderAgents() {
    const box = byId('agents');
    box.replaceChildren();
    byId('review').replaceChildren();
    byId('chunks').replaceChildren();
    byId('connection').replaceChildren();
    button(box,'+ Agent', () => {
      const a = {id:crypto.randomUUID(),name:'Agent '+(state.agents.length+1),role:'BA',mode:'manual',sources:[]};
      state.agents.push(a);
      agentId = a.id;
      renderAgents();
      save();
    });
    for (const name of TPMac.installed) {
      if (state.agents.some(a => a.mode === 'mac' && a.provider === name)) continue;
      button(box,'+ '+name, () => {
        const a = {id:crypto.randomUUID(),name,provider:name,role:'BA',mode:'mac',sources:[]};
        state.agents.push(a);
        agentId = a.id;
        renderAgents();
        save();
      });
    }
    byId('copyAiPrompt').onclick = () => showToast('Chọn agent trước.');
    const agent = state.agents.find(a => a.id === agentId) || state.agents[0];
    if (!agent) return appendText(box,'p','Thêm agent và chọn nguồn để tạo prompt.');
    agentId = agent.id;
    const menu = appendText(box,'div','','tools');
    for (const a of state.agents) button(menu,(a === agent ? '✓ ' : '') + a.name, () => { agentId = a.id; renderAgents(); });
    const fields = appendText(box,'div','','tools');
    for (const [key,label] of Object.entries({name:'Tên',provider:'Provider',model:'Model',effort:'Effort',role:'Vai trò',skill:'Skill / chỉ dẫn',job:'Công việc'})) {
      const kind = key === 'skill' ? 'area' : agent.mode !== 'mac' ? 'text' :
        key === 'provider' ? ['Claude','Codex','Antigravity'] :
        key === 'effort' ? ['','low','medium','high'] : 'text';
      const control = field(fields,label,agent[key],v => { agent[key] = v.trim(); state.revision++; save(); renderAgents(); },kind);
      if (key === 'model') control.placeholder = 'Mặc định CLI';
    }
    const assignments = appendText(box,'div','','tools');
    const owners = ['',...TPEstimate.members(state.team),...state.agents.map(a => 'AI · '+a.name)];
    document.querySelectorAll('[data-step]').forEach(b => {
      const step = b.dataset.step;
      field(assignments,'Phụ trách '+b.textContent.replace('✓',''),state.assignments[step],v => { state.assignments[step] = v; save(); },owners);
    });
    appendText(box,'strong','Nguồn cho phép đọc');
    const inputs = appendText(box,'div','','tools');
    for (const s of [...state.sources,{id:'P',name:'Nội dung dán'},...state.figmaSources]) {
      const label = appendText(inputs,'label',s.id+' · '+(s.name || s.label));
      const input = appendText(label,'input','');
      input.type = 'checkbox';
      input.checked = agent.sources.includes(s.id);
      input.onchange = () => {
        agent.sources = input.checked ? [...agent.sources,s.id] : agent.sources.filter(id => id !== s.id);
        state.revision++; save(); renderAgents();
      };
    }
    const parts = TPAgents.chunks(state,agent);
    const preview = appendText(byId('chunks'),'details','');
    appendText(preview,'summary','Xem dữ liệu · '+parts.length+' phần');
    const content = appendText(preview,'pre',parts[0] || '');
    field(box,'Phần','1',v => { content.textContent = parts[Number(v)-1]; },parts.map((_,i) => String(i+1)));
    byId('copyAiPrompt').onclick = () => content.textContent ? copyText(content.textContent) : showToast('Hãy chọn nguồn có dữ liệu.');
    renderConnection(agent,content,parts);
    for (const entry of state.history.slice(-5)) appendText(box,'p',entry.time+' · '+entry.name+' · '+entry.action,'muted');
    if (undo?.project === state.projectId) button(box,'Hoàn tác AI gần nhất', () => {
      if (JSON.stringify(state) !== undo.after) return showToast('Có thay đổi mới. Giữ nguyên để tránh mất dữ liệu.');
      const revision = state.revision;
      state = JSON.parse(undo.before);
      state.revision = revision+1;
      state.history.push({time:new Date().toISOString(),name:agent.name,action:'Hoàn tác'});
      undo = null;
      render(); save();
    });
  }

  function renderMacRun(box,agent,parts) {
    if (!TPMac.installed.includes(agent.provider)) return appendText(box,'p','Kết nối Mac và chọn CLI đã cài.');
    const progress = appendText(box,'p',parts.length ? 'Sẵn sàng · '+parts.length+' phần' : 'Chọn nguồn có nội dung ở trên.','muted');
    let controller;
    const send = button(box,'Chạy '+agent.provider,async () => {
      const before = state;
      const revision = state.revision;
      if (!parts.length || !await ask('Gửi '+parts.length+' phần từ '+agent.sources.join(', ')+' đến '+agent.provider+' bằng tài khoản CLI trên Mac? Có thể tiêu hao hạn mức.')) return;
      if (before !== state || revision !== state.revision || !box.contains(send)) return;
      controller = new AbortController();
      send.disabled = true;
      stop.hidden = false;
      byId('review').replaceChildren();
      showAiErrors([]);
      const combined = [];
      const warnings = [];
      try {
        for (const [index,prompt] of parts.entries()) {
          progress.textContent = agent.provider+' · đang xử lý '+(index+1)+' / '+parts.length;
          const result = await TPMac.request('analyze',{provider:agent.provider,model:agent.model,effort:agent.effort,prompt},controller.signal);
          if (before !== state || revision !== state.revision || !box.contains(send)) return;
          if (result.chunkIndex !== index+1) throw Error('Phản hồi sai thứ tự.');
          combined.push(...TPAgents.review(state,agent,JSON.stringify(result),warnings));
        }
        const unique = [...new Map(combined.map(p=>[JSON.stringify(p),p])).values()];
        progress.textContent = 'Đã nhận '+unique.length+' đề xuất · xem và chọn bên dưới';
        if (unique.length) applyAiResult(unique);
        if (warnings.length) showAiErrors([...new Set(warnings)]);
      } catch(e) {
        progress.textContent = controller.signal.aborted ? 'Đã hủy' : 'Không thể hoàn tất';
        if (!controller.signal.aborted) showAiErrors([e.message]);
      } finally { send.disabled = !parts.length; stop.hidden = true; }
    });
    send.disabled = !parts.length;
    send.classList.add('button-primary');
    const stop = button(box,'Hủy',()=>controller?.abort());
    stop.hidden = true;
  }

  function renderConnection(agent, content, parts) {
    const box = byId('connection');
    field(box,'Cách nhận kết quả',agent.mode || 'manual',v => { agent.mode = v; save(); renderAgents(); },['manual','mac','api','local']);
    if (agent.mode === 'mac') return renderMacRun(box,agent,parts);
    if (!['api','local'].includes(agent.mode)) return;
    const endpoint = field(box,'Endpoint trung gian, không nhập khóa hoặc query string','',() => {},'url');
    let controller;
    const send = button(box,'Gửi phần đang chọn',async () => {
      if (!content.textContent) return showToast('Chưa có nội dung.');
      const before = state;
      try {
        const url = new URL(endpoint.value);
        const loopback = ['localhost','127.0.0.1','[::1]'].includes(url.hostname);
        if (url.username || url.password || url.search || url.hash ||
            (agent.mode === 'local' ? !loopback || !['http:','https:'].includes(url.protocol) : url.protocol !== 'https:')) {
          throw Error('API cần HTTPS. Local chỉ hỗ trợ loopback. Không dùng thông tin xác thực trong URL.');
        }
        if (!await ask('Gửi phần đã xem đến '+url.href+'? Nguồn được phép: '+agent.sources.join(', '))) return;
        if (before !== state || !box.contains(send)) return;
        controller = new AbortController();
        send.disabled = true;
        const response = await fetch(url, {method:'POST',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
          signal:controller.signal,headers:{'Content-Type':'application/json'},
          body:JSON.stringify({provider:agent.provider,model:agent.model,effort:agent.effort,prompt:content.textContent})});
        if (!response.ok) throw Error('HTTP '+response.status);
        const result = await response.text();
        if (before !== state || !box.contains(send)) return;
        byId('aiResult').value = result;
        applyAiResult();
      } catch(e) { showAiErrors([e.message+' · Có thể chuyển về manual.']); }
      finally { send.disabled = false; }
    });
    button(box,'Hủy gửi', () => controller?.abort());
  }

  function applyAiResult(accepted) {
    const agent = state.agents.find(a => a.id === agentId);
    const panel = byId('review');
    panel.replaceChildren();
    if (!agent) return showAiErrors(['Chọn agent trước.']);
    try {
      const proposals = Array.isArray(accepted) ? accepted : TPAgents.review(state,agent,byId('aiResult').value);
      showAiErrors([]);
      const snapshot = JSON.stringify(state);
      for (const p of proposals) {
        const old = p.key === 'matrix' ? state.matrix.filter(r => r.reqId === p.item.reqId) : [];
        const label = appendText(panel,'label',(old.length ? JSON.stringify(old)+' → ' : '+ ')+p.key+' '+JSON.stringify(p.item));
        p.check = appendText(label,'input','');
        p.check.type = 'checkbox';
      }
      button(panel,'Áp dụng mục đã chọn', () => {
        if (JSON.stringify(state) !== snapshot) return showToast('Dữ liệu đã đổi, xem lại đề xuất.');
        const chosen = proposals.filter(p => p.check.checked);
        if (!chosen.length) return showToast('Chưa chọn đề xuất.');
        for (const {key,item} of chosen) {
          if (key === 'questions') state.questions.push(item);
          if (key === 'matrix') {
            state.matrix = state.matrix.filter(m => m.reqId !== item.reqId || (m.by === 'ai' && m.frameBase !== item.frameBase));
            state.matrix.push({reqId:item.reqId,frameBase:item.frameBase,status:item.status,note:String(item.note || ''),by:'ai'});
          }
          if (key === 'rules') state.rules.push({id:crypto.randomUUID(),reqId:item.reqId,kind:item.kind,condition:item.condition,outcome:item.outcome,ref:item.ref,by:'ai'});
          if (key === 'tasks') {
            const task = {id:nextTaskId(),title:item.title,type:item.type,complexity:item.complexity,reqIds:item.reqIds,
              frameBases:item.frameBases,by:'ai',locked:false,owner:'',risk:'Low',dependsOn:[],note:''};
            updateTaskEstimate(task);
            state.tasks.push(task);
          }
        }
        state.history.push({time:new Date().toISOString(),name:agent.name,action:'Áp dụng '+chosen.length+' mục'});
        recomputeNow();
        undo = {project:state.projectId,before:snapshot,after:JSON.stringify(state)};
        renderAgents();
      });
    } catch (e) { showAiErrors([e.message]); }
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
    document.addEventListener('click',event => {
      if (recomputeTimer && event.target.closest('#exportMd,#exportZip,#exportJson,#backup,#excel,#flow,#jira,#exportJira,[data-export]')) recomputeNow();
    },true);
    byId('projects').onchange = e => {
      try { switchProject(TPState.normalize(JSON.parse(TPStore.getItem(STORAGE_KEY + e.target.value)))); }
      catch (_) { showToast('Không đọc được dự án.'); }
      renderOverview();
    };
    byId('search').oninput = byId('scope').onchange = renderRequirements;
    byId('sort').onclick = () => { sorted = !sorted; renderRequirements(); };
    byId('backup').onclick = exportJson;
    byId('flow').onclick = () => download(projectSlug()+'.mmd',TPExport.flow(state),'text/plain;charset=utf-8');
    byId('jira').onclick = () => download(projectSlug()+'-jira.csv',TPExport.jira(state),'text/csv;charset=utf-8');
    byId('exportJira').onclick = () => byId('jira').click();
    byId('excel').onclick = async () => {
      try {
        const originalProject = state;
        await TPIngest.loadWorkbook();
        if (state !== originalProject) return;
        const data = TPExport.workbook(state,estimateSummary(),window.XLSX);
        download(projectSlug()+'.xlsx',data,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      } catch (e) { showToast(e.message); }
    };
    byId('project').onchange = renderOverview;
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

    byId('deleteProject').addEventListener('click', () => void deleteProject());
    // Menu Xuất tự đóng khi bấm ra ngoài hoặc chọn xong một mục.
    document.addEventListener('click', (event) => {
      const menu = byId('exportMenu');
      if (menu.open && (!menu.contains(event.target) || event.target.closest('button'))) menu.open = false;
    });

    byId('newProject').addEventListener('click', () => {
      switchProject(TPState.defaultState());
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
        const next = TPState.normalize(TPExport.safeState(imported));
        next.projectId = crypto.randomUUID();
        switchProject(next);
      } catch (_) {
        showToast('File không phải dữ liệu Task Planner V6/V7/V8/V9');
      } finally {
        event.target.value = '';
      }
    });

    byId('macFigma').onclick = readMacFigma;
    byId('figmaUrl').addEventListener('input',() => { byId('macPages').hidden = true; });
    byId('unpairMac').onclick = async () => {
      if (recomputeTimer) recomputeNow();
      if (!persistNow()) return;
      try { await TPMac.request('disconnect'); } catch (_) { showToast('Bridge không phản hồi.'); }
      location.reload();
    };
    byId('figmaFetch').addEventListener('click', () => void fetchFigma());
    byId('copyQuestions').addEventListener('click', () => void copyText(state.questions.join('\n')));

    byId('applyAi').addEventListener('click', applyAiResult);
    byId('addTask').addEventListener('click', addTask);
    byId('regenTasks').addEventListener('click', recomputeNow);
    document.querySelectorAll('[data-export]').forEach((button) => button.addEventListener('click', () => {
      if (button.dataset.export === 'md') exportMarkdown();
      if (button.dataset.export === 'zip') void exportZip(button);
    }));
  }

  TPStore.onError = () => showToast('Không lưu được, hãy xuất JSON để giữ dữ liệu.');
  navigator.storage?.persist?.().catch(() => {});
  selectDesign(0);
  render();
  save();
  window.addEventListener('pagehide', () => { if (recomputeTimer) recomputeNow(); persistNow(); });
  bindInputs();
  bindEvents();
  TPMac.connect().then(renderAgents);
  try {
    const savedStep = Number(sessionStorage.getItem('taskPlannerV9.step')) || [0,1,3,5][Number(sessionStorage.getItem('taskPlannerV6.step'))];
    const initialStep = [1, 2, 3, 4, 5, 6].includes(savedStep) ? savedStep : 1;
    if (initialStep === 1) {
      go(1);
    } else go(initialStep);
  } catch (_) {
    go(1);
  }
  if (migrationNotice) showToast(migrationNotice);
  if ('serviceWorker' in navigator) {
    // Trang đã có service worker mà bị thay nghĩa là vừa có bản mới; lần cài đầu thì không báo.
    const updating = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (updating) showToast('Đã có bản mới của Task Planner.', 'Tải lại', () => location.reload());
    }, { once: true });
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
})();
