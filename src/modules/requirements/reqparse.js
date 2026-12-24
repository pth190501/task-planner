(function (root) {
  'use strict';

  const genericHeadings = new Set([
    'muc luc', 'gioi thieu', 'tong quan', 'phu luc', 'lich su thay doi', 'lich su chinh sua tai lieu', 'tai lieu tham khao', 'thuat ngu',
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

  function parse(sources, unassigned = []) {
    const unique = new Map();
    for (const source of sources || []) {
      if (!source?.text) continue;
      const name = source.name || source.id;
      let ref = name;
      let current;
      let excluded = false;
      const parents = [];
      const lines = source.text.replace(/\r\n?/g, '\n').split('\n');
      const append = (title, text, at, path = '') => {
        const key = JSON.stringify([source.id, path, norm(title)]);
        if (!unique.has(key)) unique.set(key, { title, path, sourceId: source.id, parts: [] });
        unique.get(key).parts.push({ ref: at, text });
      };
      const flush = () => {
        if (!current) return;
        const text = current.lines.join('\n');
        if (text && current.title && !excluded) append(current.title, text, current.ref, current.path);
        else if (text || current.title) unassigned.push({ sourceId: source.id, ref: current.ref, text: [current.title, text].filter(Boolean).join('\n'), excluded });
        current = null;
      };
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;
        const section = sectionFrom(line, name);
        if (section) {
          ref = section;
          if (current) current.nextRef = ref;
          continue;
        }
        const at = ref + ' · dòng ' + (i + 1);
        const heading = headingFor(line);
        if (heading !== null && !line.includes('|')) {
          flush();
          const title = stripNumberPrefix(heading);
          const depth = line.match(/^#+/)?.[0].length || line.match(/^\d+(?:\.\d+)*/)?.[0].split('.').length || 1;
          parents.length = depth - 1;
          current = { title, ref: at, path: parents.filter(Boolean).join(' › '), lines: [] };
          parents.push(title);
          excluded = genericHeadings.has(norm(title));
          continue;
        }
        if (current?.nextRef) {
          current.ref += '; ' + current.nextRef;
          delete current.nextRef;
        }
        if (line.includes('|') && !excluded) {
          const table = [];
          while (i < lines.length && lines[i].includes('|')) table.push(lines[i++].trim().replace(/^\||\|$/g, '').replace(/\s*\|\s*/g, ' | '));
          i--;
          const rows = [];
          parseTable(table.filter(row => !/^[-: |]+$/.test(row)), source, at, rows);
          if (rows.length && rows.every(row => row.title)) {
            for (const row of rows) append(row.title, row.text, at, current?.title);
            continue;
          }
          if (!current) current = { ref: at, lines: [] };
          current.lines.push(...table);
          continue;
        }
        if (!current) current = { ref: at, lines: [] };
        current.lines.push(line);
      }
      flush();
    }
    return Array.from(unique.values(), (req, index) => ({
      ...req, id: 'R' + (index + 1), text: req.parts.map(part => part.text).join('\n'),
      ref: req.parts.map(part => part.ref).join('; ')
    }));
  }

  function analyze(reqs, unassigned, previous) {
    const rules = [];
    const questions = [];
    const add = (req,kind,condition,outcome,ref,fields = {}) => {
      const key = JSON.stringify([req?.id || [fields.sourceId,ref],kind,condition,outcome]);
      const old = previous.find(r => r.key === key);
      const existing = rules.find(r => r.key === key);
      if (existing) return existing;
      const rule = {id:old?.id || crypto.randomUUID(),key,reqId:req?.id || '',kind,condition,outcome,
        ref,by:'local',...fields,...(old?.by === 'manual' ? old : {}),review:old?.review || false,stale:false};
      rules.push(rule);
      return rule;
    };
    const context = unassigned.filter(s => !s.excluded);
    for (const s of context) {
      for (const line of s.text.split('\n')) {
        if (/chỉ .*khi|điều kiện|bắt buộc/i.test(line)) add(null,'Quyền','Điều kiện vào màn',line,s.ref,{sourceId:s.sourceId});
      }
    }
    for (const req of reqs) {
      const parts = req.parts || [{ref:req.ref,text:req.text}];
      for (const part of parts) {
        let headers, endpoint;
        for (const line of part.text.split('\n').map(x => x.trim()).filter(Boolean)) {
          const cells = splitCells(line);
          if (cells.length > 1 && !headers) { headers = cells; continue; }
          if (cells.length > 1) {
            const fieldNames = {'bat buoc':'required','toi da':'maximum','toi thieu':'minimum','loai':'dataType','kieu':'dataType','dinh dang':'format','mac dinh':'defaultValue','thong bao loi':'validationError'};
            const fields = {};
            headers.forEach((name,i) => { if (Object.hasOwn(fieldNames,norm(name))) fields[fieldNames[norm(name)]] = cells[i]; });
            if (fields.maximum && !fields.validationError) questions.push(req.id+' · '+cells[0]+' vượt '+fields.maximum+' thì chặn nhập hay báo lỗi gì?');
            add(req,'Trường',cells[0],cells.slice(1).map((v,i) => headers[i+1]+' = '+v).join(', '),part.ref,fields);
            continue;
          }
          headers = null;
          const api = line.match(/\b(GET|POST|PUT|PATCH|DELETE)\s+(\S+)/i);
          const property = line.match(/^(request|response|tham số|timeout|thời gian chờ|bên thứ ba|mapping|phụ thuộc)\s*[:：]\s*(.+)$/i);
          if (property && endpoint) {
            const key = {request:'request',response:'response','tham so':'request',timeout:'timeout','thoi gian cho':'timeout','ben thu ba':'provider',mapping:'mapping','phu thuoc':'provider'}[norm(property[1])];
            if (endpoint.by !== 'manual') endpoint[key] = [endpoint[key],property[2]].filter(Boolean).join('\n');
            continue;
          }
          const event = line.match(/^(back|quay lại|thoát giữa chừng|mở lại app|mất mạng|hết phiên|api lỗi|quá thời gian|thành công|yes|no|popup)\s*[:：→]\s*(.+)$/i);
          const error = line.match(/\b[A-Z]{1,5}\d{2,}\b/);
          const branch = line.match(/^nếu (.+?) thì (.+?)(?:,?\s+ngược lại (.+))?$/i);
          if (branch) {
            add(req,'Nhánh',branch[1],branch[2],part.ref);
            if (branch[3]) add(req,'Nhánh','Ngược lại · '+branch[1],branch[3],part.ref);
            else questions.push(req.id+' · Nếu không thỏa “'+branch[1]+'” thì xử lý thế nào?');
            if (/chưa đăng nhập/i.test(branch[1]) && context.some(s => s.sourceId === req.sourceId && /chỉ .*khi .*đăng nhập/i.test(s.text))) {
              questions.push(req.id+' · Mâu thuẫn đăng nhập: chặn lúc mở màn hay chuyển đăng nhập khi nhấn gửi?');
            }
          } else if (api) endpoint = add(req,'API',api[0],line,part.ref,{method:api[1].toUpperCase(),endpoint:api[2]});
          else if (event) add(req,'Nhánh',event[1],event[2],part.ref);
          else if (error) add(req,'Lỗi',error[0],line,part.ref,{endpoint:endpoint?.endpoint});
          else if (/tối đa|giới hạn|không quá/i.test(line)) {
            add(req,'Quy tắc',line,'Chờ BA xác nhận khi vượt giới hạn',part.ref);
            questions.push(req.id+' · '+line+' Vượt giới hạn thì hiển thị gì?');
          } else if (/quyền|vai trò|thuê bao|chỉ .*khi/i.test(line)) add(req,'Quyền','Điều kiện',line,part.ref);
          else if (/nhấn|bấm|click/i.test(line)) {
            const action = line.match(/(?:nhấn|bấm|click)\s+(.+?)\.?$/i)?.[1];
            add(req,'CTA',line,'Cần xác nhận kết quả',part.ref,{action});
            if (!/thành công/i.test(req.text)) questions.push(req.id+' · Sau khi '+(action || 'thao tác')+' thành công, hiển thị gì và đi tới màn nào?');
          }
          else if (/api|request|response/i.test(line)) add(req,'API','Chưa rõ endpoint',line,part.ref);
          else if (/bắt buộc|định dạng|ký tự/i.test(line)) add(req,'Trường',req.title,line,part.ref);
          else if (/^(hiện |hiển thị |chuyển |mở )/i.test(line)) add(req,'Nhánh',req.title,line,part.ref);
        }
      }
    }
    for (const r of previous) {
      if (!rules.some(x => x.id === r.id)) rules.push({...r,stale: r.by === 'local' || Boolean(r.reqId && !reqs.some(req => req.id === r.reqId))});
    }
    return {rules,questions};
  }

  const api = { parse, norm, analyze };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TPReq = api;
})(typeof self !== 'undefined' ? self : this);
