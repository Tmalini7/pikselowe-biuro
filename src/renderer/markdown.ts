// Minimal Markdown renderer. Builds DOM nodes only; model output is never parsed as HTML.
import { h } from './ui/dom';

const INLINE = /(`[^`\n]+`)|(\*\*[^\n]+?\*\*)|(\[[^\]\n]+\]\([^)\s]+\))|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?])|(\*[^*\s][^*\n]*\*)/g;

function link(href: string, label: string): Node {
  if (!/^https?:\/\//i.test(href)) return document.createTextNode(`${label} (${href})`);
  const a = h('a', { href, target: '_blank', rel: 'noopener noreferrer', title: href }, label);
  // show the real target when the label hides it
  return label === href ? a : h('span', {}, a, h('span', { class: 'link-target' }, ` (${new URL(href, 'https://x').host})`));
}

function inline(text: string): Node[] {
  const nodes: Node[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    const [whole, code, bold, mdLink, url, italic] = match;
    if (match.index > last) nodes.push(document.createTextNode(text.slice(last, match.index)));
    if (code) nodes.push(h('code', {}, code.slice(1, -1)));
    else if (bold) nodes.push(h('strong', {}, ...inline(bold.slice(2, -2))));
    else if (mdLink) {
      const parts = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(mdLink)!;
      nodes.push(link(parts[2]!, parts[1]!));
    } else if (url) nodes.push(link(url, url));
    else if (italic) nodes.push(h('em', {}, italic.slice(1, -1)));
    last = match.index + whole.length;
  }
  if (last < text.length) nodes.push(document.createTextNode(text.slice(last)));
  return nodes;
}

const BLOCK_START = /^(```|#{1,6}\s|\s*[-*+]\s|\s*\d+[.)]\s|>\s?|\|)/;

export function renderMarkdown(source: string): DocumentFragment {
  const out = document.createDocumentFragment();
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.trim()) { i++; continue; }
    if (line.startsWith('```')) {
      const body: string[] = [];
      for (i++; i < lines.length && !lines[i]!.startsWith('```'); i++) body.push(lines[i]!);
      i++;
      out.append(h('pre', { tabIndex: 0 }, h('code', {}, body.join('\n'))));
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      out.append(h(heading[1]!.length < 3 ? 'h3' : 'h4', {}, ...inline(heading[2]!)));
      i++;
      continue;
    }
    const list = /^\s*([-*+]|\d+[.)])\s+/.exec(line);
    if (list) {
      const ordered = /\d/.test(list[1]!);
      const marker = ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*+]\s+/;
      const el = h(ordered ? 'ol' : 'ul');
      while (i < lines.length && marker.test(lines[i]!)) el.append(h('li', {}, ...inline(lines[i++]!.replace(marker, ''))));
      out.append(el);
      continue;
    }
    if (line.startsWith('>')) {
      const body: string[] = [];
      while (i < lines.length && lines[i]!.startsWith('>')) body.push(lines[i++]!.replace(/^>\s?/, ''));
      out.append(h('blockquote', {}, ...inline(body.join(' '))));
      continue;
    }
    if (line.startsWith('|')) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i]!.startsWith('|')) {
        const cells = lines[i++]!.replace(/^\||\|\s*$/g, '').split('|').map((c) => c.trim());
        if (!cells.every((c) => /^:?-+:?$/.test(c))) rows.push(cells);
      }
      out.append(h('div', { class: 'table-wrap', tabIndex: 0 }, h('table', {},
        ...rows.map((row, n) => h('tr', {}, ...row.map((c) => h(n === 0 ? 'th' : 'td', {}, ...inline(c))))))));
      continue;
    }
    const para: string[] = [line];
    for (i++; i < lines.length && lines[i]!.trim() && !BLOCK_START.test(lines[i]!); i++) para.push(lines[i]!);
    const p = h('p');
    para.forEach((l, n) => { if (n) p.append(h('br')); p.append(...inline(l)); });
    out.append(p);
  }
  return out;
}
