(function (root) {
  'use strict';

  const scripts = new Map();
  const pdfUrl = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
  const pdfWorkerUrl = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  const mammothUrl = 'https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js';
  const xlsxUrl = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
  const jszipUrl = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';

  function loadScript(url) {
    if (scripts.has(url)) return scripts.get(url);
    const promise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = url;
      script.async = true;
      script.onload = resolve;
      script.onerror = () => reject(new Error('Không tải được thư viện đọc file'));
      document.head.append(script);
    }).catch((error) => {
      scripts.delete(url);
      throw error;
    });
    scripts.set(url, promise);
    return promise;
  }

  function extensionOf(name) {
    const match = String(name || '').toLowerCase().match(/\.([^.]+)$/);
    return match ? match[1] : '';
  }

  function kindOf(extension) {
    if (['pdf', 'docx', 'xlsx', 'xls', 'csv', 'pptx', 'ppt'].includes(extension)) {
      if (extension === 'xls' || extension === 'csv') return 'xlsx';
      if (extension === 'ppt') return 'pptx';
      return extension;
    }
    return 'text';
  }

  function htmlNodeText(node) {
    if (node.nodeType === 3) return node.nodeValue || '';
    if (node.nodeType !== 1) return '';
    const tag = node.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag)) {
      const text = Array.from(node.childNodes).map(htmlNodeText).join('').replace(/\s+/g, ' ').trim();
      return text ? `${'#'.repeat(Number(tag[1]))} ${text}\n` : '';
    }
    if (tag === 'br') return '\n';
    if (tag === 'li') {
      const children = Array.from(node.childNodes);
      const content = children
        .filter((child) => child.nodeType !== 1 || !['ul', 'ol'].includes(child.tagName.toLowerCase()))
        .map(htmlNodeText).join('').replace(/\s+/g, ' ').trim();
      const nested = children
        .filter((child) => child.nodeType === 1 && ['ul', 'ol'].includes(child.tagName.toLowerCase()))
        .map(htmlNodeText).join('');
      return `${content ? `- ${content}\n` : ''}${nested}`;
    }
    if (tag === 'tr') {
      const cells = Array.from(node.children)
        .filter((cell) => ['td', 'th'].includes(cell.tagName.toLowerCase()))
        .map((cell) => cell.textContent.replace(/\s+/g, ' ').trim());
      return cells.length ? `${cells.join(' | ')}\n` : '';
    }
    const content = Array.from(node.childNodes).map(htmlNodeText).join('');
    return ['p', 'div', 'ul', 'ol', 'table', 'section'].includes(tag) && content && !content.endsWith('\n')
      ? `${content}\n`
      : content;
  }

  function htmlToText(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return htmlNodeText(doc.body).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  async function readPdf(file, onProgress) {
    await loadScript(pdfUrl);
    const pdfjs = root.pdfjsLib;
    if (!pdfjs) throw new Error('Không tìm thấy pdf.js');
    pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
    const pdf = await task.promise;
    const pageCount = pdf.numPages;
    const pages = [];
    const unread = [];
    const links = new Set();
    let images = 0;
    const imageOps = new Set(['paintImageXObject','paintInlineImageXObject','paintImageMaskXObject','paintImageXObjectRepeat'].map(key => pdfjs.OPS[key]));
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      let pageText = '';
      content.items.forEach((item) => {
        pageText += item.str || '';
        pageText += item.hasEOL ? '\n' : ' ';
      });
      pageText = pageText.trim();
      if (!pageText) unread.push(pageNumber);
      const ops = await page.getOperatorList();
      images += ops.fnArray.filter(op => imageOps.has(op)).length;
      for (const note of await page.getAnnotations()) if (note.url) links.add(note.url);
      pages.push(`[Trang ${pageNumber}]\n${pageText}`);
      if (typeof onProgress === 'function') onProgress({ loaded: pageNumber, total: pageCount });
    }
    if (typeof pdf.destroy === 'function') await pdf.destroy();
    const needsOcr = pageCount > 0 && unread.length === pageCount;
    return {
      kind: 'pdf',
      text: pages.join('\n\n'),
      meta: { pages: pageCount, images, links:[...links], unread },
      status: needsOcr ? 'needs-ocr' : 'ok',
      warning: unread.length ? 'Trang chưa đọc được chữ: '+unread.join(', ')+'. Cần kiểm tra ảnh hoặc OCR.' : ''
    };
  }

  async function readDocx(file) {
    await loadScript(mammothUrl);
    if (!root.mammoth) throw new Error('Không tìm thấy mammoth');
    const result = await root.mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
    const doc = new DOMParser().parseFromString(result.value || '', 'text/html');
    const meta = { tables: doc.querySelectorAll('table').length, images: doc.images.length,
      links: Array.from(doc.links, link => link.getAttribute('href')) };
    return { kind: 'docx', text: htmlToText(result.value || ''), meta, status: 'ok', warning: '' };
  }

  async function readWorkbook(file) {
    await loadScript(xlsxUrl);
    if (!root.XLSX) throw new Error('Không tìm thấy SheetJS');
    const workbook = root.XLSX.read(await file.arrayBuffer());
    const sheets = workbook.SheetNames.map((name) => {
      const rows = root.XLSX.utils.sheet_to_json(workbook.Sheets[name], {header:1,raw:false,defval:'',blankrows:false})
        .map(cells => cells.map(cell => String(cell).replace(/\r?\n/g,' ')).join(' | '));
      return `## Sheet: ${name}${rows.length ? `\n${rows.join('\n')}` : ''}`;
    });
    return { kind: 'xlsx', text: sheets.join('\n\n'), meta: { sheets: workbook.SheetNames.length }, status: 'ok', warning: '' };
  }

  async function readPptx(file) {
    await loadScript(jszipUrl);
    if (!root.JSZip) throw new Error('Không tìm thấy JSZip');
    const zip = await root.JSZip.loadAsync(await file.arrayBuffer());
    const slides = Object.keys(zip.files).map((path) => {
      const match = path.match(/^ppt\/slides\/slide(\d+)\.xml$/);
      return match ? { path, number: Number(match[1]) } : null;
    }).filter(Boolean).sort((a, b) => a.number - b.number);
    const contents = await Promise.all(slides.map(async (slide) => {
      const xmlText = await zip.file(slide.path).async('string');
      const xml = new DOMParser().parseFromString(xmlText, 'application/xml');
      const ns = 'http://schemas.openxmlformats.org/drawingml/2006/main';
      const text = Array.from(xml.getElementsByTagNameNS(ns,'p'), para =>
        Array.from(para.getElementsByTagNameNS(ns,'t'), node => node.textContent || '').join('')
      ).filter(Boolean).join('\n');
      return `[Slide ${slide.number}]${text ? `\n${text}` : ''}`;
    }));
    return { kind: 'pptx', text: contents.join('\n\n'), meta: { slides: slides.length, images:Object.keys(zip.files).filter(path => /^ppt\/media\/.*\.(png|jpe?g|gif|svg|webp)$/i.test(path)).length }, status: 'ok', warning: '' };
  }

  async function readPlainText(file, extension) {
    const text = await file.text();
    if (extension !== 'html' && extension !== 'htm') return { kind: 'text', text, meta: {}, status: 'ok', warning: '' };
    const doc = new DOMParser().parseFromString(text, 'text/html');
    doc.querySelectorAll('script, style, noscript').forEach((node) => node.remove());
    return { kind: 'text', text: doc.body.textContent.trim(), meta: {}, status: 'ok', warning: '' };
  }

  async function readFile(file, onProgress) {
    const extension = extensionOf(file && file.name);
    const kind = kindOf(extension);
    try {
      if (extension === 'doc' || extension === 'ppt') {
        return { kind, text: '', meta: {}, status: 'error', warning: 'Định dạng cũ, hãy lưu lại thành .docx/.pptx' };
      }
      if (!['pdf', 'docx', 'xlsx', 'xls', 'csv', 'pptx', 'md', 'txt', 'json', 'html', 'htm'].includes(extension)) {
        return { kind, text: '', meta: {}, status: 'error', warning: 'Chưa hỗ trợ định dạng này' };
      }
      if (extension === 'pdf') return await readPdf(file, onProgress);
      if (extension === 'docx') return await readDocx(file);
      if (['xlsx', 'xls', 'csv'].includes(extension)) return await readWorkbook(file);
      if (extension === 'pptx') return await readPptx(file);
      return await readPlainText(file, extension);
    } catch (error) {
      const warning = String(error && error.message || error || 'Không đọc được file').replace(/\s+/g, ' ').slice(0, 120);
      return { kind, text: '', meta: {}, status: 'error', warning };
    }
  }

  root.TPIngest = { readFile, loadWorkbook: () => loadScript(xlsxUrl) };
})(typeof self !== 'undefined' ? self : this);
