import { drawCharacter, lookFor } from '../scene/characters';
import type { Store } from '../store';
import { STATUS_LABEL, h } from './dom';

export function portrait(agentId: string, scale: number): HTMLCanvasElement {
  const canvas = h('canvas', { class: 'portrait', width: 16, height: 18, 'aria-hidden': 'true' });
  drawCharacter(canvas.getContext('2d')!, lookFor(agentId), 0, 2);
  canvas.style.width = `${16 * scale}px`;
  canvas.style.height = `${18 * scale}px`;
  return canvas;
}

export function createSidebar(store: Store): HTMLElement {
  const list = h('ul');
  const nav = h('nav', { class: 'sidebar', 'aria-label': 'Zespół' }, h('h2', {}, 'Zespół'), list);
  const rows = new Map<string, { button: HTMLButtonElement; name: HTMLElement; state: HTMLElement }>();

  store.subscribe(() => {
    for (const agent of store.agents) {
      let row = rows.get(agent.id);
      if (!row) {
        const name = h('span', { class: 'agent-name' });
        const state = h('span', { class: 'agent-state' });
        const button = h('button', { type: 'button', class: 'agent-row', onclick: () => void store.selectAgent(agent.id) },
          portrait(agent.id, 2), h('span', { class: 'dot', 'aria-hidden': 'true' }), h('span', { class: 'agent-text' }, name, state));
        list.append(h('li', {}, button));
        row = { button, name, state };
        rows.set(agent.id, row);
      }
      const p = store.presenceOf(agent.id);
      const state = p.activity && (p.status === 'working' || p.status === 'waiting') ? `${STATUS_LABEL[p.status]}: ${p.activity}` : STATUS_LABEL[p.status];
      row.name.textContent = agent.displayName;
      row.state.textContent = state;
      row.button.dataset.status = p.status;
      row.button.title = `${agent.displayName} (${agent.id}): ${state}\n${agent.role}`;
      row.button.setAttribute('aria-label', `${agent.displayName}, ${agent.id}, ${state}`);
      row.button.setAttribute('aria-current', String(store.agentId === agent.id));
    }
  });
  return nav;
}
