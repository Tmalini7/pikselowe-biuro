import { GENERAL_PROJECT, type Store } from '../store';
import { errorText, formatDate, h } from './dom';

function dialog(titleId: string, title: string, ...children: Node[]) {
  const el = h('dialog', { 'aria-labelledby': titleId },
    h('header', {}, h('h2', { id: titleId }, title),
      h('button', { type: 'button', class: 'btn btn-quiet', 'aria-label': 'Zamknij', onclick: () => el.close() }, '✕')),
    ...children);
  document.body.append(el);
  return el;
}

export function createProjectDialogs(store: Store) {
  const name = h('input', { type: 'text', id: 'np-title', maxLength: 60, required: true, placeholder: 'np. Sklep z kubkami', autocomplete: 'off' });
  const idea = h('textarea', { id: 'np-idea', rows: 6, required: true, placeholder: 'Co ma powstać i dla kogo?' });
  const error = h('p', { class: 'error-text', role: 'alert' });
  const create = h('button', { type: 'submit', class: 'btn btn-primary' }, 'Utwórz i przekaż Szefowi');
  const form = h('form', { noValidate: true },
    h('label', { for: 'np-title' }, 'Nazwa'), name,
    h('label', { for: 'np-idea' }, 'Pomysł'), idea, error,
    h('div', { class: 'request-actions' }, create));
  const newDialog = dialog('np-heading', 'Nowy projekt', form);
  let created = false;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = name.value.trim();
    const text = idea.value.trim();
    name.setAttribute('aria-invalid', String(!title));
    idea.setAttribute('aria-invalid', String(!text));
    if (!title || !text) {
      error.textContent = 'Wpisz nazwę i pomysł.';
      (title ? idea : name).focus();
      return;
    }
    create.disabled = true;
    create.textContent = 'Tworzę…';
    error.textContent = '';
    try {
      // a failed send keeps the text in the chat composer, so the project is not created twice
      await store.startProject(title, text);
      created = true;
      name.value = '';
      idea.value = '';
      newDialog.close();
      // otherwise focus returns to the opener and Enter would reopen the dialog
      document.querySelector<HTMLElement>('.composer textarea')?.focus();
    } catch (err) {
      error.textContent = `Nie udało się utworzyć projektu: ${errorText(err)}`;
    }
    create.disabled = false;
    create.textContent = 'Utwórz i przekaż Szefowi';
  });

  const list = h('ul', { class: 'project-list' });
  const listDialog = dialog('pl-heading', 'Projekty i rozmowy', list);
  const expanded = new Set<string>();

  async function fillChats(projectId: string, box: HTMLElement, toggle: HTMLElement): Promise<void> {
    box.replaceChildren(h('p', { class: 'muted' }, 'Wczytuję rozmowy…'));
    try {
      const chats = (await store.api.listChats(projectId)).sort((a, b) => b.updatedAt - a.updatedAt);
      chats.forEach((c) => store.chatIndex.set(c.id, c));
      toggle.textContent = `Rozmowy (${chats.length})`;
      box.replaceChildren(chats.length
        ? h('ul', { class: 'cards' }, ...chats.map((c) => h('li', {}, h('button', { type: 'button', class: 'card', onclick: async () => {
          listDialog.close();
          await store.selectProject(projectId);
          await store.openChat(c.id);
        } }, h('strong', {}, c.title || 'Rozmowa'), h('span', {}, `${store.agentName(c.agentId)} · ${formatDate(c.updatedAt)}${c.busyElsewhere ? ' · zajęta gdzie indziej, tylko do odczytu' : ''}`)))))
        : h('p', { class: 'muted' }, 'Brak rozmów w tym projekcie.'));
    } catch (err) {
      box.replaceChildren(h('p', { class: 'error-text', role: 'alert' }, `Nie udało się wczytać: ${errorText(err)}`),
        h('button', { type: 'button', class: 'btn', onclick: () => void fillChats(projectId, box, toggle) }, 'Spróbuj ponownie'));
    }
  }

  function renderList(): void {
    const projects = [...store.projects].sort((a, b) => b.updatedAt - a.updatedAt);
    if (!projects.some((p) => p.id === GENERAL_PROJECT)) projects.push({ id: GENERAL_PROJECT, title: 'Ogólne', path: '', updatedAt: 0, chatCount: 0 });
    list.replaceChildren(...projects.map((p) => {
      const current = p.id === store.projectId;
      const box = h('div', { class: 'project-chats', hidden: !expanded.has(p.id) });
      const toggle = h('button', { type: 'button', class: 'btn', 'aria-expanded': String(expanded.has(p.id)) }, `Rozmowy (${p.chatCount})`);
      toggle.addEventListener('click', () => {
        const open = box.hidden;
        box.hidden = !open;
        toggle.setAttribute('aria-expanded', String(open));
        if (open) { expanded.add(p.id); void fillChats(p.id, box, toggle); }
        else expanded.delete(p.id);
      });
      if (expanded.has(p.id)) void fillChats(p.id, box, toggle);
      const folderError = h('span', { class: 'error-text', role: 'alert' });
      return h('li', { class: current ? 'current' : '' },
        h('div', { class: 'project-row' },
          h('div', {}, h('strong', {}, p.title),
            h('span', { class: 'muted' }, current ? 'tu jesteś' : p.updatedAt ? formatDate(p.updatedAt) : '')),
          toggle,
          p.path && h('button', { type: 'button', class: 'btn btn-quiet', onclick: () => {
            store.api.openProjectFolder(p.id).catch((err) => { folderError.textContent = errorText(err); });
          } }, 'Folder'),
          !current && h('button', { type: 'button', class: 'btn btn-primary', onclick: () => { listDialog.close(); void store.selectProject(p.id); } }, 'Przejdź'),
        ), folderError, box);
    }));
  }

  return {
    openNew(): void {
      if (created) { error.textContent = ''; created = false; }
      newDialog.showModal();
      name.focus();
    },
    openList(): void {
      expanded.add(store.projectId);
      renderList();
      listDialog.showModal();
    },
  };
}
