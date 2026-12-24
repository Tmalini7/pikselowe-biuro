import type { AgentStatus } from '../../shared/contract';

export const STATUS_LABEL: Record<AgentStatus, string> = {
  idle: 'bezczynny',
  thinking: 'myśli',
  working: 'pracuje',
  waiting: 'czeka na Ciebie',
  done: 'skończył',
  error: 'błąd',
};

type Props = Record<string, unknown>;
type Child = Node | string | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value as EventListener);
    else if (key === 'class') el.className = String(value);
    else if (key.startsWith('aria-') || key.startsWith('data-') || key === 'role' || key === 'for') el.setAttribute(key, String(value));
    else (el as unknown as Props)[key] = value;
  }
  el.append(...children.filter((c): c is Node | string => c !== null && c !== undefined && c !== false));
  return el;
}

export const clear = (el: Element) => el.replaceChildren();

export function formatDate(at: number): string {
  const date = new Date(at);
  const today = new Date();
  const time = date.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
  if (date.toDateString() === today.toDateString()) return `dziś ${time}`;
  return date.toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' }) + `, ${time}`;
}

export const errorText = (error: unknown): string =>
  (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
