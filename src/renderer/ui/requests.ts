import type { PendingRequest, Store } from '../store';
import { errorText, h } from './dom';
import { createScrollGate } from './scroll-gate';
import { portrait } from './sidebar';

/** invisible and direction-changing characters could disguise what a command does */
const visible = (text: string) =>
  // eslint-disable-next-line no-control-regex -- control characters are exactly what is being searched for
  text.replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g,
    (c) => `⟨U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}⟩`);

/** A second click or a held key must not answer the next request in the queue. */
const ARM_MS = 600;

export function createRequestTray(store: Store): HTMLElement {
  const tray = h('section', { class: 'requests', hidden: true, 'aria-label': 'Prośby o zgodę i pytania' });
  let shown = '';
  let position: HTMLElement;
  let queue: HTMLElement;
  let observer: ResizeObserver | undefined;

  function build(pending: PendingRequest): void {
    const { request } = pending;
    const chat = store.chatIndex.get(request.chatId);
    const armedAt = performance.now() + ARM_MS;
    const error = h('p', { class: 'error-text', role: 'alert' });
    const buttons: HTMLButtonElement[] = [];
    observer?.disconnect();
    // disables what must stay disabled after a failed answer re-enables the buttons
    let restore = () => {};

    const act = async (button: HTMLButtonElement, busyLabel: string, run: () => Promise<void>) => {
      if (performance.now() < armedAt) return;
      const label = button.textContent;
      buttons.forEach((b) => (b.disabled = true));
      button.textContent = busyLabel;
      error.textContent = '';
      try {
        await run();
      } catch (err) {
        error.textContent = `Nie udało się: ${errorText(err)}`;
        buttons.forEach((b) => (b.disabled = false));
        button.textContent = label;
        restore();
      }
    };
    const button = (label: string, className: string, busyLabel: string, run: () => Promise<void>) => {
      const el = h('button', { type: 'button', class: `btn ${className}` }, label);
      el.addEventListener('click', () => void act(el, busyLabel, run));
      el.addEventListener('keydown', (e) => { if (e.repeat) e.preventDefault(); });
      buttons.push(el);
      return el;
    };

    const heading = h('h2', { tabIndex: -1 }, pending.kind === 'permission' ? `${store.agentName(request.agentId)} prosi o zgodę` : `${store.agentName(request.agentId)} pyta`);
    position = h('span', { class: 'queue-position' });
    queue = h('p', { class: 'queue muted' });
    const head = h('header', {}, portrait(request.agentId, 3),
      h('div', {}, heading, h('p', { class: 'muted' }, chat ? `${store.projectTitle(chat.projectId)} · ${chat.title}` : request.agentId)),
      position,
      h('button', { type: 'button', class: 'btn btn-quiet', onclick: () => { store.requestsMinimized = true; store.emit(); } }, 'Odłóż'));

    let body: HTMLElement;
    let footer: HTMLElement;
    if (pending.kind === 'permission') {
      const r = pending.request;
      const reason = h('input', { type: 'text', 'aria-label': 'Powód odmowy (opcjonalnie)', placeholder: 'Powód odmowy (opcjonalnie)' });
      const detail = h('pre', { tabIndex: 0, 'aria-label': 'Pełna treść działania' }, visible(r.detail));
      body = h('div', { class: 'request-body' },
        h('p', { class: 'summary' }, visible(r.summary)),
        h('p', { class: 'muted' }, `Narzędzie: ${r.toolName}. Pełna treść działania:`),
        detail);
      const hint = h('p', { class: 'muted', id: `hint-${r.id}` }, 'Przewiń do końca, żeby zezwolić');
      const deny = button('Odmów', 'btn-danger', 'Odmawiam…', () => store.answerPermission(r.id, false, reason.value.trim() || undefined));
      const allow = button('Zezwól', 'btn-amber', 'Zezwalam…', () => store.answerPermission(r.id, true));
      allow.setAttribute('aria-describedby', hint.id);
      const gate = createScrollGate([body, detail]);
      restore = () => {
        const seen = gate.check();
        // while an answer is on its way, every button stays disabled
        if (!deny.disabled) allow.disabled = !seen;
        hint.hidden = seen;
        // a part that does not fit must be reachable by keyboard
        if (body.scrollHeight > body.clientHeight) body.tabIndex = 0;
      };
      allow.disabled = true;
      body.addEventListener('scroll', () => restore());
      detail.addEventListener('scroll', () => restore());
      // runs once the tray is laid out, and again when the window or a minimized tray changes size
      observer = new ResizeObserver(() => restore());
      observer.observe(body);
      observer.observe(detail);
      footer = h('footer', {}, reason, hint, error, h('div', { class: 'request-actions' }, deny, allow));
    } else {
      const r = pending.request;
      const readers: (() => string)[] = [];
      const validate = () => { submit.disabled = readers.some((read) => !read()); };
      body = h('div', { class: 'request-body' }, ...r.questions.map((q, qi) => {
        const name = `q-${r.id}-${qi}`;
        const type = q.multiSelect ? 'checkbox' : 'radio';
        const boxes = q.options.map((o) => h('input', { type, name, value: o.label }));
        const own = h('input', { type: 'text', 'aria-label': `Własna odpowiedź: ${q.question}`, placeholder: 'Własna odpowiedź…' });
        readers.push(() => {
          const picked = boxes.filter((b) => b.checked).map((b) => b.value);
          const custom = own.value.trim();
          if (custom) picked.push(custom);
          return picked.join(', ');
        });
        // with a single choice, typing replaces the picked option and picking clears the text
        own.addEventListener('input', () => { if (!q.multiSelect && own.value) boxes.forEach((b) => (b.checked = false)); validate(); });
        boxes.forEach((b) => b.addEventListener('change', () => { if (!q.multiSelect) own.value = ''; validate(); }));
        return h('fieldset', {},
          h('legend', {}, h('span', { class: 'chip' }, q.header), ' ', q.question),
          q.multiSelect && h('p', { class: 'muted' }, 'Możesz zaznaczyć kilka.'),
          ...q.options.map((o, i) => h('label', { class: 'option' }, boxes[i]!, h('span', {}, h('strong', {}, o.label), h('span', { class: 'muted' }, o.description)))),
          own);
      }));
      const submit = button('Odpowiedz', 'btn-primary', 'Wysyłam…', () =>
        store.answerQuestion(r.id, Object.fromEntries(r.questions.map((q, i) => [q.question, readers[i]!()]))));
      submit.disabled = true;
      const stop = button('Zatrzymaj agenta', 'btn-danger', 'Zatrzymuję…', () => store.stop(r.chatId));
      footer = h('footer', {}, error, h('div', { class: 'request-actions' }, stop, submit));
    }
    tray.dataset.kind = pending.kind;
    tray.replaceChildren(head, queue, body, footer);
  }

  store.subscribe(() => {
    const first = store.requests[0];
    tray.hidden = !first || store.requestsMinimized;
    if (!first) { shown = ''; tray.replaceChildren(); return; }
    if (first.request.id !== shown) {
      const hadFocus = tray.contains(document.activeElement);
      shown = first.request.id;
      build(first);
      // never leave focus on an approve button: move it to the heading of the new request
      if (hadFocus) tray.querySelector('h2')!.focus();
    }
    const n = store.requests.length;
    position.textContent = n > 1 ? `1 z ${n}` : '';
    queue.textContent = n > 1 ? `W kolejce: ${store.requests.slice(1).map((r) => store.agentName(r.request.agentId)).join(', ')}` : '';
    queue.hidden = n < 2;
  });
  return tray;
}
