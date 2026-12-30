// Bảng lệnh ⌘K / Ctrl+K. Mỗi lệnh chỉ bấm hộ một nút đã có nên không lặp lại logic của app.
(function () {
  'use strict';

  const byId = (id) => document.getElementById(id);
  const dialog = byId('palette');
  const input = byId('paletteInput');
  const list = byId('paletteList');
  let shown = [];
  let active = 0;

  const press = (id) => () => byId(id).click();

  function commands(query) {
    const steps = [...document.querySelectorAll('[data-step]')].map((button) => ({
      group: 'Đi tới',
      name: button.childNodes[1].textContent.trim(),
      run: () => button.click()
    }));
    const projects = [...byId('projects').options].filter((option) => !option.selected).map((option) => ({
      group: 'Dự án',
      name: 'Mở ' + option.text,
      run: () => {
        byId('projects').value = option.value;
        byId('projects').dispatchEvent(new Event('change'));
      }
    }));
    // Theme chỉ hiện khi đã gõ, để danh sách ban đầu không dài quá.
    const themes = query ? [...document.querySelectorAll('.theme-card')].map((card) => ({
      group: 'Giao diện',
      name: card.textContent,
      run: () => card.click()
    })) : [];
    return [
      ...steps,
      { group: 'Dự án', name: 'Dự án mới', run: press('newProject') },
      { group: 'Dự án', name: 'Dùng bộ mẫu', run: press('loadSample') },
      { group: 'Dự án', name: 'Xoá dự án này', run: press('deleteProject') },
      { group: 'Xuất', name: 'Markdown', run: press('exportMd') },
      { group: 'Xuất', name: 'Handoff ZIP', run: press('exportZip') },
      { group: 'Xuất', name: 'Excel', run: press('excel') },
      { group: 'Xuất', name: 'CSV cho Jira', run: press('jira') },
      { group: 'Xuất', name: 'Mermaid', run: press('flow') },
      { group: 'Xuất', name: 'Backup JSON', run: press('backup') },
      { group: 'Xuất', name: 'Nhập dữ liệu JSON', run: press('importJson') },
      { group: 'Giao diện', name: 'Đổi giao diện', run: press('openThemes') },
      ...projects,
      ...themes
    ];
  }

  function highlight(index) {
    if (!shown.length) return input.removeAttribute('aria-activedescendant');
    active = (index + shown.length) % shown.length;
    [...list.children].forEach((item, i) => item.setAttribute('aria-selected', String(i === active)));
    input.setAttribute('aria-activedescendant', list.children[active].id);
    list.children[active].scrollIntoView({ block: 'nearest' });
  }

  function run(command) {
    dialog.close();
    command.run();
  }

  function draw() {
    const query = TPReq.norm(input.value);
    shown = commands(query).filter((command) => TPReq.norm(command.group + ' ' + command.name).includes(query));
    list.replaceChildren(...shown.map((command, i) => {
      const item = document.createElement('li');
      item.id = 'command-' + i;
      item.setAttribute('role', 'option');
      const name = document.createElement('span');
      name.textContent = command.name;
      const group = document.createElement('small');
      group.textContent = command.group;
      item.append(name, group);
      item.addEventListener('click', () => run(command));
      return item;
    }));
    byId('paletteEmpty').hidden = shown.length > 0;
    highlight(0);
  }

  function open() {
    // Không chồng lên hộp thoại khác đang mở.
    if (document.querySelector('dialog[open]')) return;
    input.value = '';
    dialog.showModal();
    draw();
  }

  byId('openPalette').addEventListener('click', open);
  document.addEventListener('keydown', (event) => {
    if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return;
    event.preventDefault();
    if (dialog.open) dialog.close();
    else open();
  });
  input.addEventListener('input', draw);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      highlight(active + (event.key === 'ArrowDown' ? 1 : -1));
    } else if (event.key === 'Enter' && shown[active]) {
      event.preventDefault();
      run(shown[active]);
    }
  });
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
})();
