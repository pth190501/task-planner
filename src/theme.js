(function () {
  'use strict';

  // Khoá không được bắt đầu bằng 'taskPlannerV9:', nếu không sẽ bị đọc nhầm thành dự án.
  const KEY = 'taskPlanner.theme';
  const root = document.documentElement;
  const dark = matchMedia('(prefers-color-scheme: dark)');
  let choice = '';
  try { choice = localStorage.getItem(KEY) || ''; } catch (_) {}

  function apply() {
    root.dataset.theme = choice || (dark.matches ? 'dark' : 'light');
    const color = getComputedStyle(root).getPropertyValue('--chrome').trim();
    if (color) document.querySelector('meta[name="theme-color"]').content = color;
  }

  function bubble(layer, style) {
    const node = document.createElement('span');
    node.className = 'bubble';
    Object.entries(style).forEach(([name, value]) => node.style.setProperty(name, value));
    layer.append(node);
    return node;
  }

  apply();
  dark.addEventListener('change', apply);

  document.addEventListener('DOMContentLoaded', () => {
    const select = document.getElementById('theme');
    select.value = choice;
    // Giá trị cũ không còn trong danh sách thì quay về "Theo hệ thống".
    if (select.selectedIndex < 0) { select.value = choice = ''; apply(); }
    select.addEventListener('change', () => {
      choice = select.value;
      try { localStorage.setItem(KEY, choice); } catch (_) {}
      apply();
    });

    const layer = document.getElementById('bubbles');
    const random = (min, max) => min + Math.random() * (max - min);
    [[6, 18, 56], [14, 52, 34], [31, 34, 26], [58, 8, 22], [72, 66, 44], [84, 30, 18], [93, 76, 60], [46, 88, 30]]
      .forEach(([left, top, size]) => bubble(layer, { left: left + '%', top: top + '%', width: size + 'px', height: size + 'px' }));

    document.getElementById('blowBubbles').addEventListener('click', () => {
      for (let i = 0; i < 18 && layer.childElementCount < 80; i += 1) {
        const size = random(14, 64) + 'px';
        const node = bubble(layer, { left: random(0, 96) + '%', width: size, height: size, 'animation-duration': random(3, 6) + 's' });
        node.classList.add('bubble-rise');
        node.addEventListener('animationend', () => node.remove());
      }
    });
  });
})();
