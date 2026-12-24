import type { ChatItem } from '../../shared/contract';
import { renderMarkdown } from '../markdown';
import type { Store } from '../store';
import { STATUS_LABEL, clear, errorText, formatDate, h } from './dom';
import { portrait } from './sidebar';
import { pixelText } from './topbar';

const PAGE = 80;
type Tool = Extract<ChatItem, { kind: 'tool' }>;
type Block = { key: string; signature: string; build(): HTMLElement };

const TOOL_MARK = { running: '…', ok: '✓', error: '✕' } as const;
const TOOL_WORD = { running: 'w toku', ok: 'gotowe', error: 'błąd' } as const;

function toolLine(tool: Tool): HTMLElement {
  return h('li', { class: 'tool', 'data-state': tool.state } as never,
    h('span', { class: 'tool-mark', 'aria-hidden': 'true' }, TOOL_MARK[tool.state]),
    h('span', { class: 'tool-label', title: tool.label }, tool.label),
    h('span', { class: 'sr-only' }, `, ${TOOL_WORD[tool.state]}`));
}

export function createChatPanel(store: Store): HTMLElement {
  const panel = h('section', { class: 'panel-body', 'aria-label': 'Rozmowa' });
  const openGroups = new Map<string, boolean>();
  let view = '';
  let limit = PAGE;

  // parts of the open conversation, rebuilt when the selected agent changes
  let title: HTMLElement, state: HTMLElement, header: HTMLElement;
  let chatSelect: HTMLSelectElement, log: HTMLElement, more: HTMLButtonElement, jump: HTMLButtonElement;
  let banner: HTMLElement, input: HTMLTextAreaElement, sendButton: HTMLButtonElement, stopButton: HTMLButtonElement;
  let composer: HTMLElement, readonly: HTMLElement, sendError: HTMLElement, hint: HTMLElement;
  const rendered = new Map<string, { el: HTMLElement; signature: string }>();
  let renderedChat = '';
  let selectKey = '';
  let bannerKey = '';

  const atBottom = () => log.scrollHeight - log.scrollTop - log.clientHeight < 60;
  const scrollDown = () => { log.scrollTop = log.scrollHeight; jump.hidden = true; };

  function startRename(): void {
    const agent = store.agent(store.agentId);
    if (!agent) return;
    const field = h('input', { type: 'text', value: agent.displayName, maxLength: 30, 'aria-label': 'Nowe imię' });
    const error = h('span', { class: 'error-text', role: 'alert' });
    const form = h('form', { class: 'rename' }, field,
      h('button', { type: 'submit', class: 'btn btn-primary' }, 'Zapisz'),
      h('button', { type: 'button', class: 'btn', onclick: () => cancel() }, 'Anuluj'), error);
    const cancel = () => { form.remove(); header.hidden = false; header.querySelector<HTMLButtonElement>('.rename-open')?.focus(); };
    form.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); cancel(); } });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = field.value.trim();
      if (!name) { error.textContent = 'Imię nie może być puste.'; return; }
      try {
        await store.rename(agent.id, name);
        cancel();
      } catch (err) {
        error.textContent = `Nie udało się zapisać: ${errorText(err)}`;
      }
    });
    header.hidden = true;
    header.after(form);
    field.focus();
    field.select();
  }

  function buildConversation(agentId: string): void {
    clear(panel);
    rendered.clear();
    renderedChat = '';
    selectKey = '';
    bannerKey = '';
    title = h('h2');
    state = h('p', { class: 'state' });
    header = h('header', { class: 'chat-head' }, portrait(agentId, 3), h('div', { class: 'chat-who' }, title, state),
      h('button', { type: 'button', class: 'btn btn-quiet rename-open', onclick: startRename }, 'Zmień imię'),
      h('button', { type: 'button', class: 'btn btn-quiet', 'aria-label': 'Zamknij rozmowę', onclick: () => store.closeAgent() }, '✕'));
    chatSelect = h('select', { 'aria-label': 'Wybierz rozmowę', onchange: () => void store.openChat(chatSelect.value || null) });
    const toolbar = h('div', { class: 'chat-toolbar' }, chatSelect,
      h('button', { type: 'button', class: 'btn', onclick: () => { void store.openChat(null).then(() => input.focus()); } }, 'Nowa rozmowa'));
    banner = h('div', { class: 'banner' });
    more = h('button', { type: 'button', class: 'btn btn-quiet more', onclick: () => {
      const height = log.scrollHeight;
      limit += PAGE;
      renderLog();
      log.scrollTop += log.scrollHeight - height;
    } }, 'Pokaż wcześniejsze');
    log = h('div', { class: 'log', role: 'log', tabIndex: 0, 'aria-label': 'Historia rozmowy', 'aria-live': 'off' });
    log.addEventListener('scroll', () => { if (atBottom()) jump.hidden = true; });
    jump = h('button', { type: 'button', class: 'btn jump', hidden: true, onclick: scrollDown }, '↓ Nowe wiadomości');
    input = h('textarea', { rows: 3, 'aria-describedby': 'composer-hint' });
    input.addEventListener('input', () => { store.draft = input.value; syncButtons(); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); void store.send(); }
    });
    sendError = h('p', { class: 'error-text', role: 'alert' });
    sendButton = h('button', { type: 'button', class: 'btn btn-primary', onclick: () => void store.send() });
    stopButton = h('button', { type: 'button', class: 'btn btn-danger', onclick: async () => {
      stopButton.disabled = true;
      stopButton.textContent = 'Zatrzymuję…';
      try { if (store.chatId) await store.stop(store.chatId); } catch { /* shown in the banner */ }
      stopButton.disabled = false;
      stopButton.textContent = 'Zatrzymaj';
    } }, 'Zatrzymaj');
    hint = h('span', { class: 'hint', id: 'composer-hint' }, 'Enter wysyła, Shift+Enter robi nową linię');
    composer = h('div', { class: 'composer' }, sendError, input, h('div', { class: 'composer-row' }, hint, stopButton, sendButton));
    readonly = h('p', { class: 'readonly' }, 'Ta rozmowa jest otwarta w innym programie (np. w terminalu Claude Code), więc tutaj możesz ją tylko czytać. Zamknij ją tam albo zacznij nową rozmowę.');
    panel.append(header, toolbar, banner, h('div', { class: 'log-wrap' }, log, jump), composer, readonly);
    panel.dataset.view = 'chat';
  }

  function syncButtons(): void {
    const running = store.isRunning(store.chatId);
    const blocked = store.health?.ok === false;
    stopButton.hidden = !running;
    sendButton.disabled = !input.value.trim() || store.isSending || running || blocked;
    sendButton.textContent = store.isSending ? 'Wysyłam…' : store.sendError ? 'Spróbuj ponownie' : 'Wyślij';
    sendButton.setAttribute('aria-busy', String(store.isSending));
    input.readOnly = store.isSending;
    hint.textContent = blocked ? 'Wysyłanie wróci, gdy Claude Code będzie dostępny.' : running ? 'Poczekaj na odpowiedź albo zatrzymaj' : 'Enter wysyła, Shift+Enter robi nową linię';
  }

  function blocks(items: ChatItem[]): Block[] {
    const out: Block[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i]!;
      if (item.kind === 'tool') {
        const group: Tool[] = [item];
        while (items[i + 1]?.kind === 'tool' && (items[i + 1] as Tool).agentId === item.agentId) group.push(items[++i] as Tool);
        out.push({
          key: `tools:${item.id}`,
          signature: group.map((t) => `${t.state}${t.label}`).join('|') + store.agentName(item.agentId),
          build: () => {
            if (group.length < 3) return h('ul', { class: 'tools' }, ...group.map(toolLine));
            const running = group.some((t) => t.state === 'running');
            const failed = group.filter((t) => t.state === 'error').length;
            const details = h('details', { class: 'tools', open: openGroups.get(item.id) ?? false },
              h('summary', {}, `Czynności: ${group.length}${failed ? `, błędy: ${failed}` : ''}${running ? ' (w toku)' : ''} · ${group.at(-1)!.label}`),
              h('ul', {}, ...group.map(toolLine)));
            details.addEventListener('toggle', () => openGroups.set(item.id, details.open));
            return details;
          },
        });
        continue;
      }
      const who = item.kind === 'user' ? 'Ty' : item.kind === 'agent' ? store.agentName(item.agentId) : '';
      out.push({
        key: item.id,
        signature: `${who}:${item.text}`,
        build: () => {
          if (item.kind === 'notice') return h('p', { class: 'notice' }, item.text);
          return h('article', { class: `msg msg-${item.kind}` },
            h('header', {}, h('strong', {}, who), h('time', {}, formatDate(item.at))),
            h('div', { class: 'msg-body' }, item.kind === 'agent' ? renderMarkdown(item.text) : item.text));
        },
      });
    }
    return out;
  }

  function renderLog(): void {
    const chatId = store.chatId;
    const agent = store.agent(store.agentId)!;
    const switched = renderedChat !== (chatId ?? 'new');
    if (switched) { clear(log); rendered.clear(); renderedChat = chatId ?? 'new'; limit = PAGE; }
    const stick = switched || atBottom();

    const items = store.itemsOf(chatId);
    const visible = items.slice(-limit);
    const wanted: HTMLElement[] = [];
    if (items.length > visible.length) wanted.push(more);
    let changed = false;
    if (store.chatLoading) wanted.push(cached('loading', 'l', () => h('p', { class: 'empty' }, 'Wczytuję rozmowę…')));
    else if (store.chatError) {
      wanted.push(cached('error', store.chatError, () => h('div', { class: 'empty', role: 'alert' }, h('p', {}, store.chatError!),
        h('button', { type: 'button', class: 'btn', onclick: () => void store.openChat(store.chatId) }, 'Spróbuj ponownie'))));
    }
    if (!store.chatLoading && !visible.length && !store.chatError) {
      wanted.push(cached('empty', agent.displayName + agent.role, () => h('div', { class: 'empty' },
        h('p', {}, `${agent.displayName} czeka na pierwsze zadanie w projekcie „${store.projectTitle()}”.`),
        h('p', { class: 'muted' }, agent.role))));
    }
    for (const block of blocks(visible)) wanted.push(cached(block.key, block.signature, block.build));
    if (store.isRunning(chatId) && visible.at(-1)?.kind !== 'agent') {
      wanted.push(cached('typing', 't', () => h('p', { class: 'typing' }, 'Trwa praca', h('span', { 'aria-hidden': 'true' }, '…'))));
    }

    wanted.forEach((el, i) => { if (log.children[i] !== el) { log.insertBefore(el, log.children[i] ?? null); changed = true; } });
    while (log.children.length > wanted.length) log.lastElementChild!.remove();
    if (stick) scrollDown();
    else if (changed) jump.hidden = false;

    function cached(key: string, signature: string, build: () => HTMLElement): HTMLElement {
      let entry = rendered.get(key);
      if (!entry || entry.signature !== signature) {
        const el = build();
        entry?.el.replaceWith(el);
        entry = { el, signature };
        rendered.set(key, entry);
        changed = true;
      }
      return entry.el;
    }
  }

  function renderConversation(): void {
    const agent = store.agent(store.agentId)!;
    const presence = store.presenceOf(agent.id);
    if (title.dataset.name !== agent.displayName) {
      title.dataset.name = agent.displayName;
      title.replaceChildren(pixelText(agent.displayName, '#fdf7ff', 2));
      input.setAttribute('aria-label', `Wiadomość: ${agent.displayName}`);
      input.placeholder = `Napisz: ${agent.displayName}…`;
    }
    state.textContent = `${STATUS_LABEL[presence.status]}${presence.activity && presence.status !== 'done' ? `: ${presence.activity}` : ''} · ${agent.id}`;
    state.dataset.status = presence.status;

    const own = store.chats.filter((c) => c.agentId === agent.id);
    const key = own.map((c) => `${c.id}${c.title}${c.busyElsewhere}`).join('|') + store.chatId;
    if (key !== selectKey) {
      selectKey = key;
      const options = own.map((c) => h('option', { value: c.id }, `${c.title || 'Rozmowa'} · ${formatDate(c.updatedAt)}${c.busyElsewhere ? ' (zajęta gdzie indziej)' : ''}`));
      const current = store.chatId ? own.some((c) => c.id === store.chatId) : false;
      if (store.chatId && !current) options.unshift(h('option', { value: store.chatId }, store.chatIndex.get(store.chatId)?.title ?? 'Bieżąca rozmowa'));
      if (!store.chatId) options.unshift(h('option', { value: '' }, 'Nowa rozmowa'));
      chatSelect.replaceChildren(...options);
      chatSelect.value = store.chatId ?? '';
    }

    // the agent may be working for someone else's conversation
    const elsewhere = presence.chatId && presence.chatId !== store.chatId ? store.chatIndex.get(presence.chatId) : undefined;
    const nextBanner = elsewhere ? `${elsewhere.id}:${store.agentName(elsewhere.agentId)}` : '';
    if (nextBanner !== bannerKey) {
      bannerKey = nextBanner;
      banner.replaceChildren(...(elsewhere ? [
        h('span', {}, elsewhere.agentId === agent.id ? 'Trwa praca w innej rozmowie.' : `Pracuje w rozmowie, którą prowadzi ${store.agentName(elsewhere.agentId)}.`),
        h('button', { type: 'button', class: 'btn', onclick: async () => {
          await store.selectProject(elsewhere.projectId);
          await store.openChat(elsewhere.id);
        } }, 'Pokaż'),
      ] : []));
    }
    banner.hidden = !elsewhere;

    renderLog();

    const busy = store.chatId ? store.chatIndex.get(store.chatId)?.busyElsewhere === true : false;
    composer.hidden = busy;
    readonly.hidden = !busy;
    if (input.dataset.key !== store.composerKey || (!store.isSending && input.value !== store.draft)) {
      input.dataset.key = store.composerKey;
      input.value = store.draft;
    }
    sendError.textContent = store.sendError ? `Nie udało się wysłać: ${store.sendError}. Twój tekst został w polu.` : '';
    sendError.hidden = !store.sendError;
    syncButtons();
  }

  let overviewKey = '';
  function renderOverview(): void {
    const active = store.agents.map((a) => ({ a, p: store.presenceOf(a.id) })).filter(({ p }) => p.status !== 'idle');
    const boss = store.agent('orchestrator') ?? store.agents[0];
    const key = JSON.stringify([store.projectId, store.projectTitle(), active.map(({ a, p }) => [a.displayName, p.status, p.activity]), store.chats.slice(0, 8).map((c) => [c.id, c.title, c.busyElsewhere]), boss?.displayName]);
    if (panel.dataset.view === 'overview' && key === overviewKey) return;
    overviewKey = key;
    panel.dataset.view = 'overview';
    panel.replaceChildren(h('div', { class: 'overview' },
      h('h2', {}, store.projectTitle()),
      h('p', { class: 'muted' }, 'Kliknij postać w biurze albo na liście, żeby porozmawiać.'),
      boss && h('button', { type: 'button', class: 'btn btn-primary', onclick: () => void store.selectAgent(boss.id) }, `Napisz: ${boss.displayName}`),
      h('h3', {}, 'Teraz w biurze'),
      active.length
        ? h('ul', { class: 'cards' }, ...active.map(({ a, p }) => h('li', {}, h('button', { type: 'button', class: 'card', 'data-status': p.status, onclick: () => void store.selectAgent(a.id) } as never,
          h('strong', {}, a.displayName), h('span', {}, `${STATUS_LABEL[p.status]}${p.activity ? `: ${p.activity}` : ''}`)))))
        : h('p', { class: 'muted' }, 'Spokój. Nikt teraz nie pracuje.'),
      h('h3', {}, 'Ostatnie rozmowy'),
      store.chats.length
        ? h('ul', { class: 'cards' }, ...store.chats.slice(0, 8).map((c) => h('li', {}, h('button', { type: 'button', class: 'card', onclick: () => void store.openChat(c.id) },
          h('strong', {}, c.title || 'Rozmowa'), h('span', {}, `${store.agentName(c.agentId)} · ${formatDate(c.updatedAt)}${c.busyElsewhere ? ' · tylko do odczytu' : ''}`)))))
        : h('p', { class: 'muted' }, 'W tym projekcie nie ma jeszcze rozmów.'),
    ));
  }

  store.subscribe(() => {
    const agent = store.agent(store.agentId);
    if (!agent) { view = ''; renderOverview(); return; }
    if (view !== agent.id || panel.dataset.view !== 'chat') {
      view = agent.id;
      buildConversation(agent.id);
    }
    renderConversation();
  });
  return panel;
}
