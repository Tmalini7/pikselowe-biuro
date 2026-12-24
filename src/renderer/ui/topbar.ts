import { drawText, textWidth } from '../scene/font';
import type { Store } from '../store';
import { h } from './dom';

export function pixelText(text: string, color: string, scale = 2): HTMLCanvasElement {
  const canvas = h('canvas', { class: 'pixel-text', width: textWidth(text) + 1, height: 12, role: 'img', 'aria-label': text });
  drawText(canvas.getContext('2d')!, text, 0, 2, color);
  canvas.style.width = `${canvas.width * scale}px`;
  canvas.style.height = `${canvas.height * scale}px`;
  return canvas;
}

export function createTopbar(store: Store, open: { projects(): void; newProject(): void; settings(): void }): HTMLElement {
  const projectName = h('strong');
  const waiting = h('button', { type: 'button', class: 'btn btn-amber', onclick: () => { store.requestsMinimized = false; store.emit(); } });
  const health = h('span', { class: 'health' });
  const bar = h('header', { class: 'topbar' },
    h('h1', { class: 'brand' }, pixelText('Pikselowe biuro', '#ffc15a')),
    h('button', { type: 'button', class: 'btn project-switch', 'aria-haspopup': 'dialog', onclick: open.projects },
      h('span', { class: 'muted' }, 'Projekt: '), projectName, h('span', { 'aria-hidden': 'true' }, ' ▾')),
    h('button', { type: 'button', class: 'btn btn-primary', onclick: open.newProject }, 'Nowy projekt'),
    h('span', { class: 'spacer' }),
    waiting,
    health,
    h('button', { type: 'button', class: 'btn btn-quiet', 'aria-haspopup': 'dialog', onclick: open.settings }, 'Ustawienia'),
  );
  store.subscribe(() => {
    projectName.textContent = store.projectTitle();
    const count = store.requests.length;
    waiting.hidden = !count;
    const few = count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 12 || count % 100 > 14);
    waiting.textContent = `${count} ${few ? 'czekają' : 'czeka'} na Ciebie`;
    const h_ = store.health;
    health.textContent = !h_ ? 'Sprawdzam Claude Code…' : h_.ok ? `Claude Code ${h_.claudeVersion ?? ''}`.trim() : 'Claude Code niedostępny';
    health.dataset.ok = String(h_?.ok ?? '');
  });
  return bar;
}
