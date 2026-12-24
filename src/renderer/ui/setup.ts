// First start (folder, starter team), consent before the first message, and the settings dialog.
import type { OfficeApi, SetupState } from '../../shared/contract';
import { errorText, h } from './dom';

export const AI_NOTE = 'Postacie w biurze to agenci AI (Claude), a nie ludzie. Mogą się mylić, więc sprawdzaj ważne informacje.';
const TRUST = 'Wybieraj tylko foldery, którym ufasz. Claude Code używa zapisanych w nich ustawień, reguł i hooków, także takich, które same uruchamiają polecenia.';

/** A button that reports a failure next to itself instead of losing it. */
function action(label: string, className: string, error: HTMLElement, run: () => Promise<void>): HTMLButtonElement {
  const button = h('button', { type: 'button', class: `btn ${className}` }, label);
  button.addEventListener('click', async () => {
    button.disabled = true;
    error.textContent = '';
    try {
      await run();
    } catch (err) {
      error.textContent = `Nie udało się: ${errorText(err)}`;
    }
    button.disabled = false;
  });
  return button;
}

/** Full screen shown until there is a folder with agents. */
export function showFirstRun(api: OfficeApi, root: HTMLElement, state: SetupState): void {
  const error = h('p', { class: 'error-text', role: 'alert' });
  const next = async (result: Promise<SetupState>) => {
    const value = await result;
    if (value.step === 'folder' || value.step === 'agents') showFirstRun(api, root, value);
    else location.reload();
  };
  const choose = action('Wybierz folder', state.step === 'folder' ? 'btn-primary' : '', error, () => next(api.chooseFolder()));
  const content =
    state.step === 'folder'
      ? [
          h('h1', {}, 'Pikselowe biuro'),
          h('p', {}, 'Wybierz folder, w którym będą pracować agenci. Projekty powstaną w jego podfolderze projects.'),
          h('p', { class: 'muted' }, TRUST),
          error,
          choose,
        ]
      : [
          h('h1', {}, 'W tym folderze nie ma jeszcze agentów'),
          h('p', { class: 'path' }, state.folder ?? ''),
          h('p', {}, 'Mogę utworzyć zestaw startowy 13 agentów w .claude/agents. Niczego nie nadpiszę, a pliki możesz potem zmieniać.'),
          h('p', { class: 'muted' }, TRUST),
          error,
          h('div', { class: 'request-actions' }, choose, action('Utwórz zestaw startowy', 'btn-primary', error, () => next(api.createStarterAgents()))),
        ];
  root.replaceChildren(h('main', { class: 'first-run' }, h('div', { class: 'card-box' }, ...content), h('p', { class: 'ai-note' }, AI_NOTE)));
}

function dialog(titleId: string, title: string, ...children: Node[]): HTMLDialogElement {
  const element = h('dialog', { 'aria-labelledby': titleId }, h('header', {}, h('h2', { id: titleId }, title)), h('div', { class: 'dialog-body' }, ...children));
  element.addEventListener('close', () => element.remove());
  document.body.append(element);
  element.showModal();
  return element;
}

/** Asks before Claude Code is started for the first time; nothing is sent without it. */
export function askConsent(api: OfficeApi, state: SetupState): void {
  const error = h('p', { class: 'error-text', role: 'alert' });
  const paid = state.paid.length > 0;
  const cancel = h('button', { type: 'button', class: 'btn', autofocus: true, onclick: () => element.close() }, 'Anuluj');
  const accept = action('Rozumiem, używaj', 'btn-amber', error, async () => {
    await api.confirmUse(state.paid);
    element.close();
  });
  const element = dialog(
    'consent-heading',
    paid ? 'Wykryto klucz API. Rozmowy będą płatne według zużycia' : 'Twoja konfiguracja Claude Code',
    h('p', {}, paid
      ? `Wykryta konfiguracja: ${state.paid.join(', ')}. Koszty rozlicza z Tobą bezpośrednio dostawca.`
      : 'Aplikacja użyje konfiguracji Claude Code, którą ustawiłeś sam. Od niej zależą koszty i limity.'),
    h('p', { class: 'muted' }, 'Aplikacja nie odczytuje ani nie zapisuje kluczy i haseł. Decyzję możesz cofnąć w Ustawieniach.'),
    error,
    h('div', { class: 'request-actions' }, cancel, accept),
  );
}

export async function openSettings(api: OfficeApi): Promise<void> {
  const state = await api.setup();
  const error = h('p', { class: 'error-text', role: 'alert' });
  const change = action('Zmień folder', '', error, async () => {
    const value = await api.chooseFolder();
    if (value.folder !== state.folder) location.reload();
  });
  change.disabled = state.folderLocked;
  const element = dialog(
    'settings-heading',
    'Ustawienia',
    h('h3', {}, 'Folder z agentami'),
    h('p', { class: 'path' }, state.folder ?? ''),
    h('p', { class: 'muted' }, state.folderLocked ? 'Folder ustawia zmienna OFFICE_REPO.' : TRUST),
    change,
    h('h3', {}, 'Uwierzytelnianie'),
    h('p', {}, state.paid.length ? `Płatne według zużycia: ${state.paid.join(', ')}.` : 'Twoja konfiguracja Claude Code.'),
    h('p', { class: 'muted' }, state.step === 'ready' ? 'Użycie potwierdzone.' : 'Użycie niepotwierdzone: wiadomości nie są wysyłane.'),
    state.step === 'ready'
      ? action('Cofnij potwierdzenie', 'btn-danger', error, async () => {
          await api.revokeUse();
          element.close();
        })
      : h('button', { type: 'button', class: 'btn btn-primary', onclick: () => { element.close(); askConsent(api, state); } }, 'Potwierdź'),
    error,
    h('p', { class: 'muted' }, AI_NOTE),
    h('button', { type: 'button', class: 'btn', onclick: () => element.close() }, 'Zamknij'),
  );
}
