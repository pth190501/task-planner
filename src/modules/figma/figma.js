(function (root) {
  'use strict';

  const skippedPages = /(cover|archive|old|draft|playground|components?)/i;
  const allowedNodes = new Set(['FRAME', 'COMPONENT_SET', 'COMPONENT']);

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

  function splitName(name) {
    const parts = String(name || '').split(/\s*[\/|]\s*|\s+[-–—]\s+/).map((part) => part.trim()).filter(Boolean);
    return { base: parts[0] || '', states: parts.slice(1).length ? [parts.slice(1).join(' / ')] : [] };
  }

  function makeFrame(name, id, page, nodeCount, index) {
    const cleanName = String(name || '').trim();
    const { base, states } = splitName(cleanName);
    if (!cleanName || /^(frame|group|rectangle)\s*\d*$/i.test(base)) return null;
    return {
      id: id ? String(id) : `F${index}`,
      name: cleanName,
      base,
      page: String(page || ''),
      states,
      nodeCount: Math.max(0, Number(nodeCount) || 0)
    };
  }

  function countDescendants(node) {
    if (!node || !Array.isArray(node.children)) return 0;
    return node.children.reduce((count, child) => count + 1 + countDescendants(child), 0);
  }

  function fromRest(data) {
    const frames = [];
    const pages = data.document && Array.isArray(data.document.children) ? data.document.children : [];
    const add = (node, pageName, section = "") => {
      const frame = makeFrame(node.name, node.id, pageName, countDescendants(node), frames.length + 1);
      if (frame) {
        frame.section = section;
        frame.labels = [];
        const collect = item => {
          if (item.characters) frame.labels.push(item.characters);
          item.children?.forEach(collect);
        };
        collect(node);
        frames.push(frame);
      }
    };
    pages.forEach((page) => {
      if (page.type !== 'CANVAS' || skippedPages.test(String(page.name || ''))) return;
      (Array.isArray(page.children) ? page.children : []).forEach((child) => {
        if (allowedNodes.has(child.type)) add(child, page.name);
        else if (child.type === 'SECTION' && Array.isArray(child.children)) {
          child.children.filter((node) => node.type === 'FRAME').forEach((node) => add(node, page.name, child.name));
        }
      });
    });
    return frames;
  }

  function fromJsonList(data) {
    const items = Array.isArray(data) ? data : Array.isArray(data.frames) ? data.frames : [];
    const frames = [];
    items.forEach((item) => {
      if (typeof item === 'string') item = {name:item};
      if (!item || typeof item.name !== 'string') return;
      const frame = makeFrame(item.name, item.id, item.page, item.nodeCount, frames.length + 1);
      if (frame) frames.push({...frame,labels:Array.isArray(item.labels) ? item.labels.map(String) : [],section:item.section || ''});
    });
    return frames;
  }

  function decodeXml(value) {
    return value
      .replace(/&#x([\da-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
      .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  }

  function xmlAttribute(tag, name) {
    const match = tag.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(["'])(.*?)\\1`, 'i'));
    return match ? decodeXml(match[2]) : '';
  }

  function fromXml(raw) {
    const frames = [];
    const stack = [];
    const tags = raw.matchAll(/<\/?([a-z][\w:-]*)\b[^>]*>/gi);
    for (const match of tags) {
      const tag = match[1].toLowerCase();
      const text = match[0];
      if (text.startsWith('</')) {
        const index = stack.map((entry) => entry.tag).lastIndexOf(tag);
        if (index !== -1) stack.length = index;
        continue;
      }
      const parent = stack[stack.length - 1];
      const attributes = text;
      if (tag === 'frame' && parent && (parent.tag === 'canvas' || parent.tag === 'section')) {
        const frame = makeFrame(xmlAttribute(attributes, 'name'), xmlAttribute(attributes, 'id'), parent.page, 0, frames.length + 1);
        if (frame && !skippedPages.test(frame.page)) frames.push(frame);
      }
      const page = tag === 'canvas' ? xmlAttribute(attributes, 'name') : parent ? parent.page : '';
      if (!/\/\s*>$/.test(text)) stack.push({ tag, page });
    }
    return frames;
  }

  function parse(raw) {
    const text = String(raw || '').trim();
    if (!text) return [];
    if (text.startsWith('{') || text.startsWith('[')) {
      try {
        const data = JSON.parse(text);
        if (!Array.isArray(data) && data.document) return fromRest(data);
        return fromJsonList(data);
      } catch (_) {}
    }
    if (/<(?:frame|canvas)\b/i.test(text)) return fromXml(text);
    const frames = [];
    text.split(/\r?\n/).forEach((rawLine) => {
      const line = rawLine.trim();
      if (!line || line.startsWith('#') || line.startsWith('//')) return;
      const name = line.replace(/^[-*+•]\s+/, '').trim();
      if (/^https?:\/\//i.test(name)) throw new Error('Dán URL vào ô Link file Figma, không dùng làm tên màn.');
      const frame = makeFrame(name, '', '', 0, frames.length + 1);
      if (frame) frames.push(frame);
    });
    return frames;
  }

  function fileKey(value) {
    try {
      const url = new URL(value);
      if (url.hostname !== 'figma.com' && !url.hostname.endsWith('.figma.com')) return null;
      const parts = url.pathname.split('/').filter(Boolean);
      return ['design', 'file', 'proto'].includes(parts[0]) ? parts[1] || null : null;
    } catch (_) {
      return null;
    }
  }

  async function fetchFile(key, token) {
    const response = await fetch(`https://api.figma.com/v1/files/${encodeURIComponent(key)}?depth=3`, {
      method: 'GET',
      headers: { 'X-Figma-Token': token }
    });
    if (!response.ok) throw new Error(`Figma API trả lỗi ${response.status}`);
    return response.text();
  }

  function group(frames) {
    const grouped = new Map();
    (Array.isArray(frames) ? frames : []).forEach((frame) => {
      if (!frame || !frame.name) return;
      const split = splitName(frame.name);
      const base = String(frame.base || split.base).trim();
      const page = String(frame.page || '');
      const key = frame.screenId || `${norm(base)}\u0000${page}`;
      let item = grouped.get(key);
      if (!item) {
        item = { base, page, screenId: frame.screenId, title: frame.title, labels: frame.labels, names: [], states: [], nodeCount: 0 };
        grouped.set(key, item);
      }
      if (!item.names.includes(frame.name)) item.names.push(frame.name);
      const states = Array.isArray(frame.states) ? frame.states : split.states;
      states.map((state) => String(state || '').trim()).filter(Boolean).forEach((state) => {
        if (!item.states.includes(state)) item.states.push(state);
      });
      item.nodeCount = Math.max(item.nodeCount, Number(frame.nodeCount) || 0);
    });
    return Array.from(grouped.values());
  }

  const api = { parse, fileKey, fetchFile, group };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TPFigma = api;
})(typeof self !== 'undefined' ? self : this);
