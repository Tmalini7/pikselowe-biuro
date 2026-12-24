// Development-only stand-in for window.office. Never part of a production build.
// URL switches: ?health=missing|login  ?empty  ?demo  ?fast
// Words in a message pick the scenario: "zgoda", "pytanie", "zleć", "błąd", "nie wyślij", "długo".
import type {
  AgentInfo, ChatInfo, ChatItem, Health, OfficeApi, OfficeEvent, ProjectInfo,
} from '../shared/contract';

const params = new URLSearchParams(location.search);
const SPEED = params.has('fast') ? 0.15 : 1;

const AGENTS: [string, string, string][] = [
  ['orchestrator', 'Szef Wiktor', 'Przyjmuje cel, dzieli go na zadania i zleca je specjalistom.'],
  ['prompt-engineer', 'Pola', 'Zamienia luźną prośbę w gotowe prompty.'],
  ['researcher', 'Radek', 'Sprawdza fakty, rynek, dokumentację i narzędzia.'],
  ['frontend-designer', 'Fila', 'Projektuje i koduje interfejsy i strony.'],
  ['software-engineer', 'Szymon', 'Pisze backend, integracje, skrypty i automatyzacje.'],
  ['qa-debugger', 'Kuba', 'Szuka przyczyn błędów i sprawdza pracę innych.'],
  ['game-dev', 'Gosia', 'Tworzy gry i prototypy.'],
  ['video-producer', 'Wojtek', 'Robi filmy, rolki i montaż.'],
  ['music-producer', 'Mela', 'Tworzy muzykę, efekty i miks.'],
  ['marketer', 'Marta', 'Tworzy ofertę, teksty i kampanie.'],
  ['shopify-operator', 'Sonia', 'Buduje i prowadzi sklepy Shopify.'],
  ['sales-prospector', 'Sławek', 'Szuka firm i przygotowuje szkice ofert.'],
  ['legal-advisor', 'Leon', 'Sprawdza zgodność z prawem i przygotowuje dokumenty.'],
];

export function createMockOffice(): OfficeApi {
  const listeners = new Set<(event: OfficeEvent) => void>();
  const emit = (event: OfficeEvent) => listeners.forEach((l) => l(event));
  const agents: AgentInfo[] = AGENTS.map(([id, displayName, role]) => ({ id, displayName, role }));
  const history = new Map<string, ChatItem[]>();
  const chats: ChatInfo[] = [];
  const projects: ProjectInfo[] = [];
  const stopped = new Set<string>();
  const answers = new Map<string, (value: unknown) => void>();
  const requestChat = new Map<string, string>();
  let seq = 0;
  const nextId = (prefix: string) => `${prefix}-${++seq}`;
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms * SPEED));
  const now = Date.now();
  const HOUR = 3_600_000;

  const addChat = (projectId: string, agentId: string, title: string, age: number, items: ChatItem[], busyElsewhere = false) => {
    const id = nextId('chat');
    chats.push({ id, projectId, agentId, title, updatedAt: now - age, busyElsewhere });
    history.set(id, items);
    return id;
  };

  if (!params.has('empty')) {
    projects.push(
      { id: 'sklep-z-kubkami', title: 'Sklep z kubkami (dane testowe)', path: 'projects/sklep-z-kubkami', updatedAt: now - 2 * HOUR, chatCount: 0 },
      { id: 'gra-o-zabie', title: 'Gra o żabie (dane testowe)', path: 'projects/gra-o-zabie', updatedAt: now - 50 * HOUR, chatCount: 0 },
    );
    const said = (agentId: string, text: string, age: number): ChatItem => ({ kind: 'agent', id: nextId('a'), agentId, text, at: now - age });
    const asked = (text: string, age: number): ChatItem => ({ kind: 'user', id: nextId('u'), text, at: now - age });
    const long: ChatItem[] = [];
    for (let i = 1; i <= 130; i++) long.push(asked(`Poprawka numer ${i}`, 60 * HOUR - i * 1000), said('game-dev', `Zrobione, poprawka ${i}. Zażółć gęślą jaźń.`, 60 * HOUR - i * 900));
    addChat('gra-o-zabie', 'game-dev', 'Skakanie po liściach (długa historia)', 50 * HOUR, long);
    addChat('gra-o-zabie', 'music-producer', 'Kumkanie w tle', 52 * HOUR, [asked('Zrób cichy podkład ze stawem.', 52 * HOUR), said('music-producer', 'Mam szkic: **świerszcze**, woda i delikatna marimba, 90 BPM.', 52 * HOUR)]);
    addChat('gra-o-zabie', 'qa-debugger', 'Żaba wpada pod podłogę', 55 * HOUR, [asked('Żaba znika pod ziemią po skoku.', 55 * HOUR), said('qa-debugger', 'Ta rozmowa trwa w terminalu.', 55 * HOUR)], true);
    addChat('sklep-z-kubkami', 'orchestrator', 'Plan sklepu', 2 * HOUR, [
      asked('Chcę mały sklep z ręcznie malowanymi kubkami.', 2 * HOUR),
      { kind: 'tool', id: nextId('t'), agentId: 'orchestrator', label: 'Read CLAUDE.md', state: 'ok', at: now - 2 * HOUR },
      { kind: 'tool', id: nextId('t'), agentId: 'orchestrator', label: 'Glob projects/**', state: 'ok', at: now - 2 * HOUR },
      { kind: 'tool', id: nextId('t'), agentId: 'orchestrator', label: 'Read LIMITS.md', state: 'ok', at: now - 2 * HOUR },
      said('orchestrator', '## Plan\n\n1. Radek sprawdza ceny konkurencji.\n2. Fila robi **stronę główną**.\n3. Leon przegląda regulamin.\n\n| Etap | Kto |\n| --- | --- |\n| Badanie | Radek |\n| Strona | Fila |\n\n```\nnpm run dev\n```\nSzczegóły: [dokumentacja](https://shopify.dev/docs). Tekst <b>nie jest</b> traktowany jak HTML. Ceny: [DO UZUPEŁNIENIA].', 2 * HOUR),
    ]);
  }

  class Stopped extends Error {}
  const check = (chatId: string) => { if (stopped.has(chatId)) throw new Stopped(); };
  const status = (chatId: string, agentId: string, value: 'idle' | 'thinking' | 'working' | 'waiting' | 'done' | 'error', activity?: string) =>
    emit({ type: 'status', chatId, agentId, status: value, activity });
  const push = (chatId: string, item: ChatItem) => {
    const items = history.get(chatId)!;
    const at = items.findIndex((i) => i.id === item.id);
    if (at < 0) items.push(item); else items[at] = item;
    emit({ type: 'item', chatId, item });
  };
  const notice = (chatId: string, text: string) => push(chatId, { kind: 'notice', id: nextId('n'), text, at: Date.now() });

  async function tool(chatId: string, agentId: string, label: string, activity: string, ms = 900, state: 'ok' | 'error' = 'ok') {
    const item: ChatItem = { kind: 'tool', id: nextId('t'), agentId, label, state: 'running', at: Date.now() };
    status(chatId, agentId, 'working', activity);
    push(chatId, item);
    await wait(ms);
    check(chatId);
    push(chatId, { ...item, state });
  }

  async function reply(chatId: string, agentId: string, text: string) {
    status(chatId, agentId, 'working', 'pisze odpowiedź');
    const itemId = nextId('a');
    let full = '';
    for (const piece of text.match(/\S+\s*/g) ?? []) {
      await wait(45);
      check(chatId);
      full += piece;
      emit({ type: 'delta', chatId, itemId, agentId, text: piece });
    }
    history.get(chatId)!.push({ kind: 'agent', id: itemId, agentId, text: full, at: Date.now() });
  }

  async function permission(chatId: string, agentId: string, toolName: string, summary: string, detail: string): Promise<boolean> {
    const id = nextId('perm');
    status(chatId, agentId, 'waiting', summary);
    requestChat.set(id, chatId);
    const allowed = new Promise<unknown>((resolve) => answers.set(id, resolve));
    emit({ type: 'permission', request: { id, chatId, agentId, toolName, summary, detail } });
    const result = await allowed;
    check(chatId);
    notice(chatId, result ? `Zezwolono: ${summary}` : `Odmówiono: ${summary}`);
    return result === true;
  }

  async function question(chatId: string, agentId: string): Promise<void> {
    const id = nextId('q');
    status(chatId, agentId, 'waiting', 'ma pytanie');
    requestChat.set(id, chatId);
    const answered = new Promise<unknown>((resolve) => answers.set(id, resolve));
    emit({ type: 'question', request: { id, chatId, agentId, questions: [
      { header: 'Styl', question: 'Jaki styl ma mieć strona?', multiSelect: false, options: [{ label: 'Ciepły', description: 'Drewno, beże, ręczne litery' }, { label: 'Minimalistyczny', description: 'Dużo bieli i duże zdjęcia' }] },
      { header: 'Sekcje', question: 'Które sekcje dodać?', multiSelect: true, options: [{ label: 'O mnie', description: 'Kto maluje kubki' }, { label: 'Pytania i odpowiedzi', description: 'Wysyłka i zwroty' }, { label: 'Galeria', description: 'Zdjęcia prac' }] },
    ] } });
    const result = (await answered) as Record<string, string>;
    check(chatId);
    notice(chatId, `Twoje odpowiedzi: ${Object.values(result).join('; ')}`);
  }

  const install = (who: string) => [
    'command: npm create vite@latest sklep -- --template vanilla-ts',
    'cwd: C:\\Przyklad\\projects\\sklep',
    `description: ${who} przygotowuje szkielet strony (dane testowe)`,
  ].join('\n');

  async function delegate(chatId: string, from: string, to: string, summary: string, work: () => Promise<void>) {
    emit({ type: 'handoff', chatId, fromAgentId: from, toAgentId: to, summary });
    notice(chatId, `Zlecenie dla: ${agents.find((a) => a.id === to)!.displayName}. ${summary}`);
    status(chatId, to, 'thinking');
    await wait(1600);
    check(chatId);
    await work();
    status(chatId, to, 'done');
  }

  async function run(chatId: string, agentId: string, text: string) {
    const words = text.toLowerCase();
    stopped.delete(chatId);
    status(chatId, agentId, 'thinking');
    await wait(1100);
    check(chatId);
    if (words.includes('błąd')) {
      await tool(chatId, agentId, 'Bash npm test', 'uruchamia testy', 900, 'error');
      status(chatId, agentId, 'error');
      emit({ type: 'turnEnd', chatId, error: 'Testy nie przeszły (dane testowe).' });
      return;
    }
    if (words.startsWith('nowy projekt') || words.includes('zleć')) {
      await tool(chatId, agentId, 'Read CLAUDE.md', 'czyta zasady');
      await delegate(chatId, agentId, 'researcher', 'Sprawdź podobne pomysły.', async () => {
        await tool(chatId, 'researcher', 'WebSearch podobne projekty', 'szuka w sieci', 3500);
      });
      await delegate(chatId, agentId, 'frontend-designer', 'Przygotuj szkielet strony.', async () => {
        const ok = await permission(chatId, 'frontend-designer', 'Bash', 'Uruchomić polecenie tworzące projekt', install('Fila'));
        if (ok) await tool(chatId, 'frontend-designer', 'Bash npm create vite@latest', 'tworzy szkielet', 3000);
      });
      await reply(chatId, agentId, 'Gotowe. Radek zebrał przykłady, a Fila zajęła się szkieletem. Liczby i opinie: **[DO UZUPEŁNIENIA]**.');
    } else if (words.includes('zgod')) {
      await tool(chatId, agentId, 'Glob projects/**', 'przegląda pliki');
      const ok = await permission(chatId, agentId, 'Bash', 'Uruchomić polecenie w terminalu', install('Agent'));
      await reply(chatId, agentId, ok ? 'Dziękuję, polecenie wykonane.' : 'Rozumiem, niczego nie uruchamiam.');
    } else if (words.includes('pytani')) {
      await question(chatId, agentId);
      await reply(chatId, agentId, 'Świetnie, robię zgodnie z odpowiedziami.');
    } else if (words.includes('długo')) {
      for (let i = 1; i <= 40; i++) await tool(chatId, agentId, `Read plik-${i}.ts`, `czyta plik ${i} z 40`, 1200);
      await reply(chatId, agentId, 'Przeczytałem wszystko.');
    } else {
      await tool(chatId, agentId, 'Read CLAUDE.md', 'czyta zasady');
      await tool(chatId, agentId, 'Grep "cena" projects/', 'szuka w plikach', 1400);
      await reply(chatId, agentId, `To jest **odpowiedź testowa**. Silnik nie jest podłączony.\n\n- napisz „zgoda”, żeby zobaczyć prośbę o pozwolenie\n- napisz „pytanie” albo „zleć”\n- zażółć gęślą jaźń`);
    }
    status(chatId, agentId, 'done');
    emit({ type: 'turnEnd', chatId });
  }

  const start = (chatId: string, agentId: string, text: string) => {
    run(chatId, agentId, text).catch((error) => {
      if (!(error instanceof Stopped)) throw error;
      notice(chatId, 'Zatrzymano na Twoją prośbę.');
      for (const a of agents) status(chatId, a.id, 'idle');
      emit({ type: 'turnEnd', chatId });
    });
  };

  if (params.has('demo')) {
    const chat = (agentId: string, title: string) => addChat('sklep-z-kubkami', agentId, title, 1000, []);
    setTimeout(() => {
      const [a, b, c, d, e, f] = [chat('software-engineer', 'Koszyk'), chat('game-dev', 'Prototyp'), chat('marketer', 'Opisy'), chat('video-producer', 'Rolka'), chat('legal-advisor', 'Regulamin'), chat('researcher', 'Ceny')];
      status(a, 'software-engineer', 'working', 'pisze obsługę koszyka');
      status(b, 'game-dev', 'thinking');
      status(c, 'marketer', 'done');
      status(d, 'video-producer', 'error');
      status(e, 'legal-advisor', 'working', 'czyta regulamin');
      emit({ type: 'handoff', chatId: f, fromAgentId: 'orchestrator', toAgentId: 'music-producer', summary: 'Zrób dżingiel.' });
      void permission(chat('frontend-designer', 'Szkielet strony'), 'frontend-designer', 'Bash', 'Uruchomić polecenie tworzące projekt', install('Fila'));
      void permission(chat('shopify-operator', 'Produkty'), 'shopify-operator', 'mcp__shopify__graphql_mutation', 'Dodać produkt w sklepie', JSON.stringify({ title: 'Kubek w łąkę', status: 'DRAFT', price: '[DO UZUPEŁNIENIA]' }, null, 2));
    }, 400);
  }

  const health = params.get('health');

  const ready = async () => ({ step: 'ready' as const, folder: 'C:\\Przyklad', folderLocked: false, paid: [] });

  return {
    setup: ready,
    chooseFolder: ready,
    createStarterAgents: ready,
    confirmUse: ready,
    revokeUse: ready,
    health: async (): Promise<Health> => {
      await wait(150);
      if (health === 'missing') return { ok: false, message: 'Nie znalazłem programu claude. Zainstaluj Claude Code i sprawdź ponownie.' };
      if (health === 'login') return { ok: false, claudeVersion: '0.0 test', loggedIn: false, message: 'Otwórz terminal, wpisz claude i zaloguj się.' };
      return { ok: true, claudeVersion: '(dane testowe)', loggedIn: true };
    },
    listAgents: async () => agents.map((a) => ({ ...a })),
    renameAgent: async (id, name) => { agents.find((a) => a.id === id)!.displayName = name; },
    listProjects: async () => projects.map((p) => ({ ...p, chatCount: chats.filter((c) => c.projectId === p.id).length })),
    createProject: async (title) => {
      await wait(500);
      const id = title.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || nextId('projekt');
      if (projects.some((p) => p.id === id)) throw new Error('Projekt o tej nazwie już istnieje.');
      const project = { id, title, path: `projects/${id}`, updatedAt: Date.now(), chatCount: 0 };
      projects.push(project);
      emit({ type: 'projectsChanged' });
      return project;
    },
    listChats: async (projectId) => chats.filter((c) => c.projectId === projectId).map((c) => ({ ...c })),
    loadChat: async (chatId) => { await wait(250); return [...(history.get(chatId) ?? [])]; },
    send: async ({ chatId, projectId, agentId, text }) => {
      await wait(250);
      if (text.toLowerCase().includes('nie wyślij')) throw new Error('Brak odpowiedzi silnika (dane testowe)');
      let id = chatId;
      if (!id) {
        id = nextId('chat');
        chats.push({ id, projectId, agentId, title: text.split('\n')[0]!.slice(0, 60), updatedAt: Date.now(), busyElsewhere: false });
        history.set(id, []);
      }
      push(id, { kind: 'user', id: nextId('u'), text, at: Date.now() });
      start(id, agentId, text);
      return { chatId: id };
    },
    stop: async (chatId) => {
      stopped.add(chatId);
      for (const [requestId, owner] of requestChat) {
        if (owner === chatId && answers.has(requestId)) {
          answers.get(requestId)!(false);
          answers.delete(requestId);
          emit({ type: 'requestClosed', requestId });
        }
      }
    },
    answerPermission: async (requestId, allow) => { await wait(200); answers.get(requestId)?.(allow); answers.delete(requestId); },
    answerQuestion: async (requestId, value) => { await wait(200); answers.get(requestId)?.(value); answers.delete(requestId); },
    openProjectFolder: async () => { throw new Error('Otwieranie folderu działa tylko w aplikacji.'); },
    listPending: async () => [],
    onEvent: (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
  };
}
