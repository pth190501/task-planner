(function (root) {
  'use strict';

  const genericHeadings = new Set([
    'muc luc', 'gioi thieu', 'tong quan', 'phu luc', 'lich su thay doi', 'thuat ngu',
    'table of contents', 'introduction', 'overview', 'revision history', 'glossary'
  ]);
  const titleColumns = ['chuc nang', 'man hinh', 'title', 'tinh nang', 'yeu cau', 'mo ta', 'feature', 'screen', 'function', 'user story'];

  function norm(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, 'd')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function stripNumberPrefix(value) {
    return value.replace(/^\s*\d+(?:\.\d+)*[.)]?\s+/, '').trim();
  }

  function headingFor(line) {
    const text = line.trim();
    if (/^#{1,6}\s*/.test(text)) return text.replace(/^#{1,6}\s*/, '').trim();
    if (text.length <= 120 && /^\d+(?:\.\d+)*[.)]?\s+\S/.test(text)) return stripNumberPrefix(text);
    if (/^(US|UC|FR|REQ|BR)[-_ ]?\d+/i.test(text)) return text;
    return null;
  }

  function sectionFrom(line, fileName) {
    let match = line.match(/^\[Trang\s+(\d+)\]$/i);
    if (match) return `${fileName} · trang ${match[1]}`;
    match = line.match(/^##\s*Sheet:\s*(.+)$/i);
    if (match) return `${fileName} · sheet ${match[1].trim()}`;
    match = line.match(/^\[Slide\s+(\d+)\]$/i);
    if (match) return `${fileName} · slide ${match[1]}`;
    return null;
  }

  function splitCells(line) {
    return line.split(' | ').map((cell) => cell.trim());
  }

  function titleColumn(headers) {
    const normalized = headers.map(norm);
    for (const preferred of titleColumns) {
      const index = normalized.findIndex((header) => header.includes(preferred));
      if (index !== -1) return index;
    }
    return -1;
  }

  function parseTable(lines, source, ref, output) {
    if (lines.length < 2) return;
    const headers = splitCells(lines[0]);
    const titleIndex = titleColumn(headers);
    if (titleIndex === -1) return;
    lines.slice(1).forEach((line) => {
      const cells = splitCells(line);
      const title = stripNumberPrefix(cells[titleIndex] || '').slice(0, 80);
      const text = headers.map((header, index) => `${header}: ${cells[index] || ''}`).join(' | ');
      output.push({ title, text, sourceId: source.id, ref });
    });
  }

  function parse(sources) {
    const collected = [];
    (Array.isArray(sources) ? sources : []).forEach((source) => {
      if (!source || typeof source.text !== 'string' || !source.text.trim()) return;
      const name = source.name || source.id || 'Tài liệu';
      const lines = source.text.replace(/\r\n?/g, '\n').split('\n');
      let ref = name;
      let current = null;
      const flush = () => {
        if (!current) return;
        collected.push({ ...current, text: current.lines.join('\n').trim() });
        current = null;
      };

      for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index].trim();
        const section = sectionFrom(line, name);
        if (section) {
          ref = section;
          continue;
        }
        if (!line) continue;
        if (line.includes(' | ')) {
          flush();
          const table = [];
          while (index < lines.length && lines[index].includes(' | ')) {
            table.push(lines[index].trim());
            index += 1;
          }
          index -= 1;
          parseTable(table, source, ref, collected);
          continue;
        }
        const heading = headingFor(line);
        if (heading !== null) {
          flush();
          if (!genericHeadings.has(norm(heading))) current = { title: stripNumberPrefix(heading).slice(0, 80), lines: [], sourceId: source.id, ref };
          continue;
        }
        if (current) current.lines.push(line);
      }
      flush();
    });

    const unique = [];
    const byTitle = new Map();
    collected.forEach((item) => {
      const title = String(item.title || '').trim().slice(0, 80);
      const text = String(item.text || '').trim();
      if (title.length < 3 || (title + text).length < 8) return;
      const key = norm(title);
      if (!key) return;
      const existing = byTitle.get(key);
      if (existing) {
        const refs = new Set(`${existing.ref}; ${item.ref}`.split('; ').filter(Boolean));
        existing.ref = Array.from(refs).join('; ');
      } else {
        const req = { title, text, sourceId: item.sourceId, ref: item.ref };
        byTitle.set(key, req);
        unique.push(req);
      }
    });

    return unique.map((req, index) => ({ id: `R${index + 1}`, ...req }));
  }

  const api = { parse, norm };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TPReq = api;
})(typeof self !== 'undefined' ? self : this);
