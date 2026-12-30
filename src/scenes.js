// Khung cảnh cho các theme có hình: nhân vật ở khối đầu trang và dải cảnh đáy trang.
// Tất cả là SVG tĩnh viết sẵn ở đây, chuyển động nằm trong styles/scenes.css.
// .lv[data-n]  hiện dần theo số bước đã có dữ liệu (0–5)
// .calm/.worry đổi khi có task "Bị chặn" hoặc lịch không kịp hạn
// .lift        bay cao theo tỉ lệ task "Xong"
// .look        nhìn theo con trỏ
(function (root) {
  'use strict';

  const circle = (x, y, r, fill, extra = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"${extra}/>`;
  const line = (d, color, width = 3) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const level = (n, body) => `<g class="lv" data-n="${n}">${body}</g>`;
  // Lớp ngoài giữ vị trí, lớp trong chuyển động, để CSS transform không đè lên toạ độ.
  const move = (name, body, delay = 0) => `<g class="${name}"${delay ? ` style="animation-delay:${delay}s"` : ''}>${body}</g>`;
  const spot = (x, y, body) => `<g transform="translate(${x} ${y})">${body}</g>`;
  const star = (x, y, r, fill) => spot(x, y, move('twinkle', `<path d="M0 ${-r}Q0 0 ${r} 0Q0 0 0 ${r}Q0 0 ${-r} 0Q0 0 0 ${-r}" fill="${fill}"/>`, -((x + y) % 30) / 10));

  function face(x, y, gap, ink, size = 4) {
    const eye = (cx) => `<circle cx="${cx}" cy="${y}" r="${size}" fill="${ink}"/><circle cx="${cx + size / 3}" cy="${y - size / 3}" r="${size / 3}" fill="#fff"/>`;
    return move('look', move('blink', eye(x - gap) + eye(x + gap)))
      + `<g class="calm">${line(`M${x - 8} ${y + 8}q8 8 16 0`, ink, 2.6)}</g>`
      + `<g class="worry">${line(`M${x - 7} ${y + 13}q7 -7 14 0`, ink, 2.6)}</g>`;
  }

  // Sóng và dãy mây lặp đúng chu kỳ để trượt ngang vô tận không thấy mối nối.
  const PERIOD = 240;
  const wave = (y, height, fill) => `<path d="M0 ${y}q60 ${-height} 120 0t120 0${' t120 0 t120 0'.repeat(5)}V170H0z" fill="${fill}"/>`;
  const puffs = (y, radius, fill) => Array.from({ length: 24 }, (_, i) => circle(i * 60, y + [0, 10, -8, 6][i % 4], radius + [0, -6, 8, -3][i % 4], fill)).join('')
    + `<rect x="-60" y="${y}" width="1520" height="${170 - y}" fill="${fill}"/>`;
  const land = (body) => `<svg viewBox="0 0 1200 160" preserveAspectRatio="xMidYMax slice">${body}</svg>`;
  const art = (body) => `<svg viewBox="0 0 240 150">${body}</svg>`;

  const balloon = (color, stripe, r) => `${line(`M${-r * .5} ${r}L-4 ${r * 1.55}M${r * .5} ${r}L4 ${r * 1.55}`, '#8a5a44', 1.5)}<ellipse rx="${r}" ry="${r * 1.14}" fill="${color}"/><ellipse rx="${r * .4}" ry="${r * 1.14}" fill="${stripe}"/><rect x="-6" y="${r * 1.55}" width="12" height="9" rx="2" fill="#8a5a44"/>`;
  const fish = (color) => `<path d="M0 0q12-11 26 0-14 11-26 0l-10 8v-16z" fill="${color}"/>${circle(18, -2, 1.8, '#12263f')}`;
  const flower = (petal) => [[0, -6], [6, -1], [4, 6], [-4, 6], [-6, -1]].map(([x, y]) => circle(x, y, 4.5, petal)).join('') + circle(0, 0, 3.5, '#f2b92f');

  const SCENES = {
    cloud: {
      art: art(
        ['#f59ab0', '#ffd27a', '#a8e0a0', '#b9a7ee'].map((color, i) => level(i + 1, line(`M${14 + i * 7} 132a${82 - i * 7} ${82 - i * 7} 0 0 1 ${164 - i * 14} 0`, color, 7))).join('')
        + level(5, spot(204, 34, move('spin', circle(0, 0, 15, '#ffd36b') + Array.from({ length: 8 }, (_, i) => `<path d="M0-21v-7" stroke="#ffd36b" stroke-width="3.5" stroke-linecap="round" transform="rotate(${i * 45})"/>`).join(''))))
        + move('bob', `<g fill="#fff">${circle(108, 92, 27, '#fff')}${circle(142, 74, 35, '#fff')}${circle(178, 92, 28, '#fff')}<rect x="84" y="92" width="120" height="36" rx="18"/></g>`
          + circle(120, 108, 6.5, '#f8b6c8') + circle(166, 108, 6.5, '#f8b6c8') + face(143, 95, 15, '#3b2c52'))
        + spot(40, 108, move('drift-small', `<g fill="#fdeef3">${circle(0, 8, 12, '#fdeef3')}${circle(16, 0, 16, '#fdeef3')}${circle(32, 8, 11, '#fdeef3')}<rect x="-10" y="8" width="52" height="12" rx="6"/></g>`))
        + [[30, 40, 14], [66, 18, 8], [222, 96, 10]].map(([x, y, r], i) => spot(x, y, move('bob-fast', circle(0, 0, r, '#ffffff', ' fill-opacity=".35" stroke="#fff" stroke-width="1.5"') + circle(-r / 3, -r / 3, r / 5, '#fff'), -i))).join('')),
      land: land(move('slide-slow', puffs(112, 34, '#ffffff'), 0) + move('slide', puffs(140, 30, '#fbd9e6')))
    },

    space: {
      art: art(
        [[30, 30, 6], [92, 118, 4], [112, 24, 7], [216, 30, 5], [224, 122, 6]].map(([x, y, r], i) => level(i + 1, star(x, y, r + 2, '#fcd34d'))).join('')
        + star(70, 66, 3, '#fff') + star(196, 104, 3, '#fff') + star(150, 14, 3, '#fff')
        + spot(218, 16, move('shoot', line('M0 0l26-13', '#fff', 2)))
        + move('bob', circle(158, 78, 38, '#b39dfb') + `<ellipse cx="158" cy="90" rx="62" ry="13" fill="none" stroke="#fcd34d" stroke-width="5"/>` + `<path d="M121 80a38 38 0 0 1 74 0z" fill="#b39dfb"/>` + face(158, 68, 13, '#201c4e'))
        + spot(52, 108, `<g class="lift">${move('bob-fast', `<g transform="rotate(14)">${move('flame', `<path d="M-7 22l7 22 7-22z" fill="#fcd34d"/>`)}<path d="M0-34c14 12 16 36 10 52h-20c-6-16-4-40 10-52z" fill="#f4f1ff"/>${circle(0, -9, 7, '#5eead4')}<path d="M-10 8l-12 18 14-5zM10 8l12 18-14-5z" fill="#f87171"/></g>`)}</g>`)),
      land: land(`<path d="M0 170V112q180-52 390-12t420-16 390 6v80z" fill="#2c2770"/><path d="M0 170v-34q260-34 520-6t680-12v52z" fill="#3b348a"/>`
        + [[120, 148, 26], [470, 150, 18], [720, 142, 32], [1040, 146, 22]].map(([x, y, r]) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r / 3}" fill="#2c2770"/>`).join('')
        + spot(-80, 46, move('cross', move('bob-fast', `<ellipse cy="-6" rx="13" ry="10" fill="#5eead4"/><ellipse rx="34" ry="9" fill="#8b7ee8"/>` + [-18, 0, 18].map((x) => circle(x, 1, 2.5, '#fcd34d')).join('')))))
    },

    whale: {
      art: art(
        [[20, 118, '#ff9a62'], [42, 26, '#f472b6'], [212, 118, '#ffd36b'], [204, 38, '#8b7ee8'], [96, 14, '#5eead4']].map(([x, y, color], i) => level(i + 1, spot(x, y, move('swim', fish(color), -i)))).join('')
        + move('bob', spot(196, 92, move('wag', `<path d="M-8 0c10-2 16-14 26-20-2 16 0 26 12 30-14 8-26 4-38 0z" fill="#3f74ae"/>`))
          + `<path d="M50 90c8-42 70-52 112-36 22 8 34 26 40 44-20 34-116 44-142 20-10-8-12-18-10-28z" fill="#3f74ae"/><path d="M56 110q44 26 104 8-26 28-70 20-24-4-34-28z" fill="#dbeafe"/>`
          + spot(108, 50, move('spout', line('M0 0q-4-20-20-18M0 0q4-22 20-20M0 0v-30', '#2d9fc4', 4)))
          + face(94, 88, 14, '#12263f'))
        + wave(132, 16, '#8fd3e3').replace('<path', '<path class="slide-art"')),
      land: land(move('slide-slow', wave(108, 34, '#c4ecf3')) + spot(880, 104, move('rock', `<path d="M-30 6h60l-12 16h-36z" fill="#ff9a62"/><path d="M0 4v-46l26 36z" fill="#fff"/><path d="M-4 4v-36l-20 30z" fill="#ffd36b"/>`)) + move('slide', wave(132, 28, '#a9e0ec')) + move('slide-back', wave(150, 20, '#97d6e5')))
    },

    frog: {
      art: art(
        [[28, 126], [56, 138], [186, 134], [214, 120], [206, 62]].map(([x, y], i) => level(i + 1, spot(x, y, move('sway', flower(['#fff', '#f9a8c4', '#fff', '#c4b0ff', '#ffb457'][i]), -i)))).join('')
        + `<ellipse cx="120" cy="132" rx="62" ry="11" fill="#5f9e47"/>`
        + move('hop', `<ellipse cx="120" cy="96" rx="42" ry="36" fill="#4d9d55"/>` + circle(96, 62, 17, '#4d9d55') + circle(144, 62, 17, '#4d9d55') + circle(96, 60, 11, '#fff') + circle(144, 60, 11, '#fff')
          + move('look', move('blink', circle(96, 61, 5.5, '#173404') + circle(144, 61, 5.5, '#173404') + circle(98, 59, 1.8, '#fff') + circle(146, 59, 1.8, '#fff')))
          + move('breathe', `<ellipse cx="120" cy="110" rx="25" ry="18" fill="#d9efb4"/>`)
          + circle(88, 92, 7, '#f59ab0', ' opacity=".6"') + circle(152, 92, 7, '#f59ab0', ' opacity=".6"')
          + `<g class="calm">${line('M103 84q17 14 34 0', '#173404')}</g><g class="worry">${line('M106 90q14 -10 28 0', '#173404')}</g>`
          + `<ellipse cx="92" cy="128" rx="17" ry="7" fill="#3f8a48"/><ellipse cx="148" cy="128" rx="17" ry="7" fill="#3f8a48"/>`)
        + spot(44, 46, move('flutter', move('flap', `<ellipse cx="-7" rx="8" ry="10" fill="#ffb457"/><ellipse cx="7" rx="8" ry="10" fill="#ffb457"/>`) + `<rect x="-1.5" y="-9" width="3" height="18" rx="1.5" fill="#5b3a1e"/>`))),
      land: land(`<path d="M0 170V118q200-60 420-12t440-22 340 4v82z" fill="#d6ecb2"/><path d="M0 170v-32q240-34 520-4t680-16v52z" fill="#bfe092"/>`
        + Array.from({ length: 40 }, (_, i) => spot(i * 31 + 8, 160, move('sway', line(`M0 0q${i % 2 ? 7 : -7} -12 ${i % 3 - 1} -${18 + i % 4 * 5}`, '#93c862', 4), -i % 5))).join('')
        + [[150, 128], [610, 144], [980, 126]].map(([x, y], i) => spot(x, y, line('M0 0v22', '#7cb95a', 3) + move('sway', flower(['#fff', '#f9a8c4', '#ffd36b'][i]), -i))).join('')
        + [[330, 130, '#e8695c'], [800, 138, '#c4b0ff']].map(([x, y, cap]) => spot(x, y, `<rect x="-7" width="14" height="24" rx="6" fill="#fbf0dc"/><path d="M-24 3a24 21 0 0 1 48 0z" fill="${cap}"/>` + circle(-8, -8, 4, '#fff') + circle(9, -11, 3, '#fff'))).join(''))
    },

    balloon: {
      art: art(
        spot(120, 140, circle(0, 0, 34, '#ffb457'))
        + [[34, 52, '#5b8def', '#bfe3ff', 16], [206, 40, '#4bb39a', '#c9f0e4', 17], [62, 100, '#c78cbf', '#f2d4ee', 11], [200, 106, '#f2c14e', '#fff0c2', 12], [72, 24, '#e8695c', '#ffd0c8', 8]]
          .map(([x, y, color, stripe, r], i) => level(i + 1, spot(x, y, move('bob', balloon(color, stripe, r), -i * .7)))).join('')
        + spot(128, 70, `<g class="lift">${move('bob', balloon('#e8695c', '#ffd36b', 36) + face(0, -8, 13, '#43281a'))}</g>`)
        + [[20, 18], [44, 10]].map(([x, y], i) => spot(x, y, move('drift-small', move('flap', line('M-8 0q4-6 8 0q4-6 8 0', '#8a5a44', 2)), -i * 2))).join('')),
      land: land(move('slide-slow', Array.from({ length: 8 }, (_, i) => `<g fill="#fff">${circle(i * PERIOD + 40, 92, 18, '#fff')}${circle(i * PERIOD + 62, 82, 24, '#fff')}${circle(i * PERIOD + 86, 94, 16, '#fff')}<rect x="${i * PERIOD + 22}" y="92" width="80" height="18" rx="9"/></g>`).join(''))
        + `<path d="M0 170v-54q220-52 460-8t440-14 300 10v66z" fill="#f6d3e4"/><path d="M0 170v-26q260-36 560-2t640-14v42z" fill="#e4cdf2"/>`
        + spot(900, 112, `<path d="M-13 44l7-44h12l7 44z" fill="#fff4e6"/>` + move('spin', [0, 90, 180, 270].map((turn) => `<rect x="-4" y="-34" width="8" height="30" rx="3" fill="#e8956c" transform="rotate(${turn})"/>`).join('') + circle(0, 0, 5, '#8a5a44'))))
    },

    mooncat: {
      art: art(
        [[26, 30, 6], [70, 108, 5], [66, 20, 4], [214, 118, 6], [32, 78, 5]].map(([x, y, r], i) => level(i + 1, star(x, y, r + 2, '#ffe9a6'))).join('')
        + star(108, 40, 3, '#fff') + star(222, 26, 3, '#fff')
        + `<path d="M140 12a64 64 0 1 0 70 98 54 54 0 0 1-70-98z" fill="#ffdd85"/>`
        + move('breathe', spot(196, 108, move('wag', line('M0 0q30 6 18-24', '#c3bce8', 8))) + `<ellipse cx="160" cy="106" rx="42" ry="22" fill="#c3bce8"/>`)
        + circle(128, 94, 22, '#c3bce8') + `<path d="M108 84l2-24 17 13zM134 72l17-12 1 24z" fill="#c3bce8"/>` + circle(116, 102, 4, '#f59ab0', ' opacity=".6"') + circle(142, 102, 4, '#f59ab0', ' opacity=".6"')
        + `<g class="calm">${line('M114 94q5 5 10 0M134 94q5 5 10 0M125 105q4 3 8 0', '#2b2452', 2.4)}</g>`
        + `<g class="worry">${move('look', move('blink', circle(119, 93, 4.5, '#2b2452') + circle(139, 93, 4.5, '#2b2452') + circle(121, 91, 1.5, '#fff') + circle(141, 91, 1.5, '#fff')))}${line('M124 108q5 -5 10 0', '#2b2452', 2.4)}</g>`
        + `<g class="calm">` + [[98, 66, 5], [84, 46, 7], [68, 22, 9]].map(([x, y, s], i) => spot(x, y, move('snore', line(`M0 0h${s}l${-s} ${s}h${s}`, '#c3bce8', 2.4), -i * 1.3))).join('') + `</g>`),
      land: land(move('slide-slow', puffs(132, 32, '#2f2862'))
        + [[60, 70, 92], [170, 52, 108], [380, 80, 100], [690, 60, 84], [910, 90, 104], [1080, 56, 94]].map(([x, width, y], i) => `<path d="M${x} 170V${y}l${width / 2}-22 ${width / 2} 22v${170 - y}z" fill="#3d3470"/>`
          + [0, 1].map((n) => spot(x + width * (.2 + n * .4), y + 14, move('glow', `<rect width="10" height="12" rx="2" fill="#ffd266"/>`, -(i + n * 3) % 6))).join('')).join(''))
    }
  };

  const state = { steps: 0, done: 0, total: 0, blocked: 0, late: false, project: null };
  let shown = '';

  const moving = () => document.documentElement.dataset.motion === 'on';

  function burst() {
    const button = document.getElementById('effectBurst');
    if (button && !button.hidden) button.click();
  }

  function refresh() {
    const box = document.getElementById('heroArt');
    if (!box) return;
    box.dataset.worry = state.blocked > 0 || state.late ? '1' : '';
    box.style.setProperty('--ratio', state.total ? state.done / state.total : 0);
    box.querySelectorAll('.lv').forEach((item) => item.classList.toggle('on', Number(item.dataset.n) <= state.steps));
  }

  root.TPScenes = {
    has: (id) => Object.hasOwn(SCENES, id),
    thumb: (id) => SCENES[id].art,
    show(theme) {
      const id = Object.hasOwn(SCENES, theme) ? theme : '';
      const box = document.getElementById('heroArt');
      const strip = document.getElementById('scenery');
      if (!box || !strip || id === shown) return;
      shown = id;
      box.innerHTML = id ? SCENES[id].art : '';
      strip.innerHTML = id ? SCENES[id].land : '';
      refresh();
    },
    update(values) {
      // Ăn mừng khi vừa có thêm task xong; đổi dự án thì không tính.
      const cheer = values.done > state.done && values.project === state.project;
      Object.assign(state, values);
      refresh();
      if (cheer) burst();
    }
  };

  if (typeof document === 'undefined') return;

  let frame = 0;
  document.addEventListener('pointermove', (event) => {
    if (frame || !shown || !moving()) return;
    const { clientX, clientY } = event;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const box = document.getElementById('heroArt');
      const rect = box.getBoundingClientRect();
      if (rect.width) {
        const clamp = (value) => Math.max(-1, Math.min(1, value));
        box.style.setProperty('--lx', clamp((clientX - rect.left - rect.width / 2) / 300));
        box.style.setProperty('--ly', clamp((clientY - rect.top - rect.height / 2) / 300));
      }
      // Rê chuột trúng bong bóng thì nó vỡ rồi hiện lại chỗ khác.
      document.querySelectorAll('#bubbles .particle-bubble:not(.pop)').forEach((node) => {
        const r = node.getBoundingClientRect();
        if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
          // Giữ đúng vị trí đang bay trong lúc vỡ.
          node.style.translate = getComputedStyle(node).translate;
          node.classList.add('pop');
          node.addEventListener('animationend', () => {
            node.classList.remove('pop');
            node.style.translate = '';
            node.style.left = Math.random() * 96 + '%';
            node.style.animationDelay = '0s';
          }, { once: true });
        }
      });
    });
  }, { passive: true });

  document.addEventListener('click', (event) => {
    const box = event.target.closest?.('#heroArt');
    if (!box || !shown) return;
    box.classList.remove('boing');
    void box.offsetWidth;
    box.classList.add('boing');
    burst();
  });
})(typeof self !== 'undefined' ? self : this);
