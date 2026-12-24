import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { OfficeApi, OfficeEvent } from '../shared/contract';

const call = (name: string, ...args: unknown[]) => ipcRenderer.invoke(`office:${name}`, ...args);

const api: OfficeApi = {
  setup: () => call('setup'),
  chooseFolder: () => call('chooseFolder'),
  createStarterAgents: () => call('createStarterAgents'),
  confirmUse: (paid) => call('confirmUse', paid),
  revokeUse: () => call('revokeUse'),
  health: () => call('health'),
  listAgents: () => call('listAgents'),
  renameAgent: (agentId, displayName) => call('renameAgent', agentId, displayName),
  listProjects: () => call('listProjects'),
  createProject: (title, idea) => call('createProject', title, idea),
  listChats: (projectId) => call('listChats', projectId),
  loadChat: (chatId) => call('loadChat', chatId),
  send: (input) => call('send', input),
  stop: (chatId) => call('stop', chatId),
  answerPermission: (requestId, allow, reason) => call('answerPermission', requestId, allow, reason),
  answerQuestion: (requestId, answers) => call('answerQuestion', requestId, answers),
  openProjectFolder: (projectId) => call('openProjectFolder', projectId),
  listPending: () => call('listPending'),
  onEvent: (listener) => {
    const handle = (_event: IpcRendererEvent, data: OfficeEvent) => listener(data);
    ipcRenderer.on('office:event', handle);
    return () => void ipcRenderer.removeListener('office:event', handle);
  },
};

contextBridge.exposeInMainWorld('office', api);
