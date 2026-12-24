import type { OfficeApi } from '../shared/contract';
import { OfficeScene } from './scene/office-scene';
import { Store } from './store';
import './styles.css';
import { createChatPanel } from './ui/chat';
import { h } from './ui/dom';
import { createProjectDialogs } from './ui/projects';
import { createRequestTray } from './ui/requests';
import { AI_NOTE, askConsent, openSettings, showFirstRun } from './ui/setup';
import { createSidebar } from './ui/sidebar';
import { createTopbar } from './ui/topbar';

const root = document.getElementById('app')!;

async function resolveApi(): Promise<OfficeApi | null> {
  if (window.office) return window.office;
  // Vite drops this branch, and with it the mock, from production builds.
  if (import.meta.env.DEV) return (await import('./mock')).createMockOffice();
  return null;
}

async function start(): Promise<void> {
  const api = await resolveApi();
  if (!api) {
    root.replaceChildren(h('p', { class: 'boot', role: 'alert' }, 'Nie udało się połączyć z silnikiem aplikacji. Zamknij i uruchom ją ponownie.'));
    return;
  }
  const setup = await api.setup();
  if (setup.step === 'folder' || setup.step === 'agents') return showFirstRun(api, root, setup);
  const store = new Store(api);
  const live = h('div', { class: 'sr-only', role: 'status', 'aria-live': 'polite' });
  store.announce = (text) => { live.textContent = text; };
  const dialogs = createProjectDialogs(store);

  const officeHost = h('div', { class: 'office' });
  const notice = h('div', { class: 'office-notice', hidden: true });
  const stageWrap = h('main', { class: 'stage-wrap', 'aria-label': 'Biuro' }, officeHost, notice);
  const scene = new OfficeScene(officeHost, (id) => void store.selectAgent(id));
  store.onHandoff = (from, to) => scene.handoff(from, to);

  root.replaceChildren(
    createTopbar(store, { projects: dialogs.openList, newProject: dialogs.openNew, settings: () => void openSettings(api) }),
    createSidebar(store),
    stageWrap,
    h('aside', { class: 'panel' }, createRequestTray(store), createChatPanel(store)),
    h('p', { class: 'ai-note' }, AI_NOTE),
    live,
  );

  let noticeKey = '';
  store.subscribe(() => {
    scene.setAgents(store.agents.map((info) => ({ info, ...store.presenceOf(info.id) })), store.agentId);
    const health = store.health;
    const key = store.loading ? 'loading' : store.fatal ?? (health && !health.ok ? `health:${health.message}` : !store.agents.length ? 'noagents' : '');
    if (key === noticeKey) return;
    noticeKey = key;
    notice.hidden = !key;
    if (!key) return;
    if (key === 'loading') notice.replaceChildren(h('p', {}, 'Otwieram biuro…'));
    else if (store.fatal) {
      notice.replaceChildren(h('h2', {}, 'Nie udało się otworzyć biura'), h('p', {}, store.fatal),
        h('button', { type: 'button', class: 'btn btn-primary', onclick: () => void store.init() }, 'Spróbuj ponownie'));
    } else if (health && !health.ok) {
      const retry = h('button', { type: 'button', class: 'btn btn-primary' }, 'Sprawdź ponownie');
      // reloading also asks for consent if it is still missing
      retry.addEventListener('click', () => location.reload());
      const heading = health.loggedIn === false ? 'Skonfiguruj Claude Code' : health.claudeVersion ? 'Claude Code nie odpowiada' : 'Brakuje Claude Code';
      const link = health.helpUrl && h('a', { href: health.helpUrl, target: '_blank', rel: 'noreferrer' }, 'Oficjalna instrukcja');
      notice.replaceChildren(h('h2', {}, heading), h('p', {}, health.message ?? 'Sprawdź, czy Claude Code działa w terminalu.'), ...(link ? [link] : []), retry);
    } else notice.replaceChildren(h('h2', {}, 'Biuro jest puste'), h('p', {}, 'Nie znalazłem agentów w folderze .claude/agents.'));
  });

  // Escape closes the conversation, unless a field or dialog is using it
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !store.agentId) return;
    const target = e.target as HTMLElement;
    if (target.closest('dialog, form, select, .requests')) return;
    store.closeAgent();
  });

  if (import.meta.env.DEV) (window as unknown as { officeDebug: unknown }).officeDebug = { scene, store };
  await store.init();
  // only once Claude Code works; until then the office shows what to do
  if (setup.step === 'consent' && store.health?.ok) askConsent(api, setup);
}

void start();
