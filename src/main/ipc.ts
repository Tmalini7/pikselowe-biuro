// Validation of everything that arrives from the renderer.
import type { Engine } from './engine';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function text(value: unknown, max: number, name: string): string {
  if (typeof value !== 'string' || value.length > max) throw new Error(`Nieprawidłowe dane: ${name}.`);
  return value;
}

function uuid(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw new Error('Nieprawidłowy identyfikator.');
  return value;
}

function answers(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Nieprawidłowe odpowiedzi.');
  return Object.fromEntries(Object.entries(value).map(([key, answer]) => [key, text(answer, 10_000, 'odpowiedź')]));
}

export function handlers(current: () => Engine | undefined) {
  const engine = () => {
    const value = current();
    if (!value) throw new Error('Najpierw wybierz folder z agentami.');
    return value;
  };
  return {
    listAgents: () => engine().listAgents(),
    listPending: () => engine().listPending(),
    renameAgent: (id: unknown, name: unknown) => engine().renameAgent(text(id, 100, 'agent'), text(name, 200, 'imię')),
    listProjects: () => engine().listProjects(),
    createProject: (title: unknown, idea: unknown) =>
      engine().createProject(text(title, 200, 'nazwa'), text(idea, 20_000, 'pomysł')),
    listChats: (projectId: unknown) => engine().listChats(text(projectId, 100, 'projekt')),
    loadChat: (chatId: unknown) => engine().loadChat(uuid(chatId)),
    send: (input: unknown) => {
      const data = (input ?? {}) as Record<string, unknown>;
      return engine().send({
        chatId: data.chatId === null ? null : uuid(data.chatId),
        projectId: text(data.projectId, 100, 'projekt'),
        agentId: text(data.agentId, 100, 'agent'),
        text: text(data.text, 200_000, 'wiadomość'),
      });
    },
    stop: (chatId: unknown) => engine().stop(uuid(chatId)),
    answerPermission: (id: unknown, allow: unknown, reason: unknown) =>
      engine().broker.answerPermission(uuid(id), allow === true, reason == null ? undefined : text(reason, 5_000, 'powód')),
    answerQuestion: (id: unknown, value: unknown) => engine().broker.answerQuestion(uuid(id), answers(value)),
  };
}
