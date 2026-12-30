const TPMac = (() => {
  'use strict';
  const base = location.origin === 'http://127.0.0.1:18937' ? 'http://127.0.0.1:19432/' : 'http://127.0.0.1:19431/';
  let key = '';
  let installed = [];
  const code = location.hash.match(/^#pair=([a-f0-9]{64})$/)?.[1];
  if (code) history.replaceState(null,'',location.pathname+location.search);

  async function request(route,body,signal) {
    const response = await fetch(base+route,{
      method:'POST',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
      headers:{Authorization:'Bearer '+(route === 'pair' ? code : key),'Content-Type':'application/json'},
      body:JSON.stringify(body || {}),signal
    });
    const result = await response.json();
    if (!response.ok) throw Error(result.error || 'Bridge không nhận yêu cầu.');
    return result;
  }

  async function connect() {
    const link = document.getElementById('pairMac');
    link.href = base;
    if (!code) return;
    const label = document.getElementById('macStatus');
    // Mở sẵn mục chứa trạng thái để người vừa ghép nối thấy kết quả.
    label.closest('details').open = true;
    label.textContent = 'Đang kết nối Mac…';
    try {
      const result = await request('pair');
      key = result.key;
      installed = result.installed;
      label.textContent = 'Mac · '+installed.join(' / ');
      link.textContent = 'Kết nối lại';
      document.getElementById('unpairMac').hidden = false;
      document.getElementById('macFigma').hidden = !installed.includes('Codex');
    } catch (e) {
      label.textContent = e.message+' · Kiểm tra quyền mạng cục bộ rồi ghép nối lại.';
    }
  }

  function frames(xml,page) {
    const tree = new DOMParser().parseFromString(xml,'application/xml');
    if (tree.querySelector('parsererror')) throw Error('Metadata chưa đầy đủ. Hãy chọn node nhỏ hơn.');
    const root = tree.documentElement;
    const nodes = ['canvas','section','document'].includes(root.localName)
      ? [...root.querySelectorAll('frame, component, instance, component-set')].filter(n =>
        !n.parentElement.closest('frame, component, instance, component-set'))
      : [root];
    const result = nodes.map(node => ({
      id:node.getAttribute('id'),name:node.getAttribute('name'),
      page:page || (root.localName === 'canvas' ? root.getAttribute('name') : ''),
      section:node.closest('section')?.getAttribute('name') || '',
      nodeCount:node.querySelectorAll('*').length,
      labels:[...node.querySelectorAll('text')].map(t => t.getAttribute('characters') || t.getAttribute('name')).filter(Boolean)
    })).filter(f => f.id && f.name);
    if (!result.length) throw Error('Không có frame trong trang này. Chọn trang hoặc node khác.');
    return result;
  }
  return {connect,request,frames,get installed(){ return installed; }};
})();
