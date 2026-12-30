(function () {
  'use strict';

  // Khoá không được bắt đầu bằng 'taskPlannerV9:', nếu không sẽ bị đọc nhầm thành dự án.
  const KEY = 'taskPlanner.theme';
  const SIZE_KEY = 'taskPlanner.textSize';
  const MOTION_KEY = 'taskPlanner.motion';

  const GROUPS = [
    ['Cơ bản', { '': 'Theo hệ thống', light: 'Sáng', dark: 'Tối', oled: 'Đen OLED', paper: 'Kem giấy', midnight: 'Nửa đêm' }],
    ['Dễ đọc', { contrast: 'Tương phản cao', colorblind: 'Mù màu', 'colorblind-dark': 'Mù màu (tối)', 'solarized-light': 'Solarized' }],
    ['Rực rỡ', { aurora: 'Cực quang', sunset: 'Hoàng hôn', cyber: 'Neon Cyber', synthwave: 'Synthwave', glass: 'Pha lê' }],
    ['Hình vẽ', { cloud: 'Mây bong bóng', space: 'Vũ trụ tí hon', whale: 'Cá voi xanh', frog: 'Vườn ếch', balloon: 'Khinh khí cầu', mooncat: 'Mèo trăng' }],
    ['Hồng & ngọt ngào', { sakura: 'Anh đào', peach: 'Đào sữa', valentine: 'Valentine', 'rose-night': 'Hồng đêm', cupcake: 'Cupcake', 'rose-pine-dawn': 'Rosé Pine Dawn', 'catppuccin-latte': 'Catppuccin Latte' }],
    ['Thiên nhiên', { mint: 'Bạc hà', matcha: 'Matcha', forest: 'Rừng đêm', ocean: 'Đại dương', lavender: 'Oải hương', lemonade: 'Lemonade' }],
    ['Dân lập trình', { 'catppuccin-mocha': 'Catppuccin Mocha', dracula: 'Dracula', 'tokyo-night': 'Tokyo Night', gruvbox: 'Gruvbox', nord: 'Nord', coffee: 'Coffee', caramellatte: 'Caramel Latte' }]
  ];
  const IDS = new Set(GROUPS.flatMap(([, themes]) => Object.keys(themes)));

  const EFFECTS = [
    ['bubble', 'Phun bong bóng', ['cloud', 'whale', 'ocean', 'glass']],
    ['balloon', 'Thả bóng bay', ['balloon']],
    ['petal', 'Rắc cánh hoa', ['sakura', 'peach', 'cupcake']],
    ['heart', 'Thả tim', ['valentine', 'rose-night']],
    ['star', 'Mưa sao', ['space', 'mooncat', 'aurora', 'midnight', 'synthwave', 'cyber', 'dracula', 'tokyo-night', 'oled']],
    ['firefly', 'Gọi đom đóm', ['frog', 'forest', 'matcha', 'sunset']]
  ];

  const root = document.documentElement;
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const read = (key) => { try { return localStorage.getItem(key) || ''; } catch (_) { return ''; } };
  const write = (key, value) => { try { localStorage.setItem(key, value); } catch (_) {} };

  let choice = read(KEY);
  // Giá trị cũ không còn trong danh sách thì quay về "Theo hệ thống".
  if (!IDS.has(choice)) choice = '';
  let size = read(SIZE_KEY);
  let motion = read(MOTION_KEY);
  let effect;

  const moving = () => root.dataset.motion === 'on';

  function apply() {
    root.dataset.theme = choice || (dark.matches ? 'dark' : 'light');
    root.dataset.scene = window.TPScenes?.has(root.dataset.theme) ? '1' : '';
    root.dataset.size = size;
    root.dataset.motion = motion || (reduced.matches ? 'off' : 'on');
    const color = getComputedStyle(root).getPropertyValue('--chrome').trim();
    if (color) document.querySelector('meta[name="theme-color"]').content = color;
    scatter();
  }

  const random = (min, max) => min + Math.random() * (max - min);

  const SIZES = { firefly: [4, 8], bubble: [14, 52], balloon: [16, 34] };

  function particle(layer, rising) {
    const node = document.createElement('span');
    // Ở theme có hình, bong bóng và bóng bay trôi chậm từ đáy lên thay vì lắc tại chỗ.
    const drifting = !rising && root.dataset.scene === '1' && (effect[0] === 'bubble' || effect[0] === 'balloon');
    node.className = 'particle particle-' + effect[0] + (rising ? ' particle-rise' : '') + (drifting ? ' particle-drift' : '');
    node.style.setProperty('--size', random(...(SIZES[effect[0]] || [12, 40])) + 'px');
    node.style.left = random(0, 96) + '%';
    if (!rising && !drifting) node.style.top = random(4, 92) + '%';
    node.style.animationDuration = (drifting ? random(16, 30) : random(3, 7)) + 's';
    node.style.animationDelay = rising ? random(0, .6) + 's' : -random(0, drifting ? 30 : 6) + 's';
    layer.append(node);
    return node;
  }

  // Hạt trang trí theo theme; chạy lại mỗi lần đổi theme.
  function scatter() {
    const layer = document.getElementById('bubbles');
    if (!layer) return;
    window.TPScenes?.show(root.dataset.theme);
    layer.replaceChildren();
    effect = moving() ? EFFECTS.find((item) => item[2].includes(root.dataset.theme)) : undefined;
    const button = document.getElementById('effectBurst');
    button.hidden = !effect;
    if (!effect) return;
    button.textContent = effect[1];
    for (let i = 0; i < 12; i += 1) particle(layer);
  }

  function markPressed() {
    document.querySelectorAll('.theme-card').forEach((card) => card.setAttribute('aria-pressed', String(card.dataset.value === choice)));
  }

  // Đổi theme bằng vòng tròn lan ra từ chỗ bấm, nếu trình duyệt có View Transitions.
  function choose(value, source) {
    choice = value;
    write(KEY, choice);
    const run = () => { apply(); markPressed(); };
    if (!document.startViewTransition || !moving()) return run();
    const box = source.getBoundingClientRect();
    root.style.setProperty('--vx', box.left + box.width / 2 + 'px');
    root.style.setProperty('--vy', box.top + box.height / 2 + 'px');
    document.startViewTransition(run);
  }

  function buildGrid(grid) {
    for (const [title, themes] of GROUPS) {
      const section = document.createElement('section');
      section.className = 'theme-group';
      const heading = document.createElement('h3');
      heading.textContent = title;
      const list = document.createElement('div');
      list.className = 'theme-list';
      for (const [id, name] of Object.entries(themes)) {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'theme-card';
        card.dataset.value = id;
        if (id) card.dataset.theme = id;
        const preview = document.createElement('span');
        preview.className = 'theme-preview';
        preview.setAttribute('aria-hidden', 'true');
        if (window.TPScenes?.has(id)) {
          preview.classList.add('theme-art');
          preview.innerHTML = TPScenes.thumb(id);
        } else preview.append(document.createElement('i'), document.createElement('i'), document.createElement('i'));
        const label = document.createElement('span');
        label.textContent = name;
        card.append(preview, label);
        card.addEventListener('click', () => choose(id, card));
        list.append(card);
      }
      section.append(heading, list);
      grid.append(section);
    }
    markPressed();
  }

  apply();
  dark.addEventListener('change', apply);
  reduced.addEventListener('change', apply);

  document.addEventListener('DOMContentLoaded', () => {
    const byId = (id) => document.getElementById(id);
    const dialog = byId('themeDialog');
    const grid = byId('themeGrid');
    buildGrid(grid);
    scatter();

    byId('openThemes').addEventListener('click', () => dialog.showModal());
    byId('closeThemes').addEventListener('click', () => dialog.close());
    // Bấm ra ngoài bảng thì đóng.
    dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });

    byId('themeTone').addEventListener('click', (event) => {
      const tone = event.target.dataset.tone;
      if (tone === undefined) return;
      byId('themeTone').querySelectorAll('button').forEach((button) => button.setAttribute('aria-pressed', String(button === event.target)));
      grid.querySelectorAll('.theme-card').forEach((card) => {
        card.hidden = Boolean(tone) && (!card.dataset.value || getComputedStyle(card).colorScheme !== tone);
      });
    });

    byId('randomTheme').addEventListener('click', (event) => {
      const cards = [...grid.querySelectorAll('.theme-card:not([hidden])')]
        .filter((card) => card.dataset.value && card.dataset.value !== choice);
      const card = cards[Math.floor(Math.random() * cards.length)];
      if (card) choose(card.dataset.value, event.currentTarget);
    });

    const textSize = byId('textSize');
    textSize.value = size;
    textSize.addEventListener('change', () => { size = textSize.value; write(SIZE_KEY, size); apply(); });

    const motionBox = byId('motion');
    motionBox.checked = moving();
    motionBox.addEventListener('change', () => { motion = motionBox.checked ? 'on' : 'off'; write(MOTION_KEY, motion); apply(); });

    byId('effectBurst').addEventListener('click', () => {
      const layer = byId('bubbles');
      for (let i = 0; i < 18 && layer.childElementCount < 80; i += 1) {
        const node = particle(layer, true);
        node.addEventListener('animationend', () => node.remove());
      }
    });
  });
})();
