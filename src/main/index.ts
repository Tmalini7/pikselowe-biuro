import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, session, shell } from 'electron';
import { homedir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { query } from '@anthropic-ai/claude-agent-sdk';
import type { OfficeEvent } from '../shared/contract';
import { authStatus, checkHealth, claudeEnv, findClaude } from './claude';
import { Engine } from './engine';
import { handlers } from './ipc';
import { claudeDir } from './history';
import { isWebLink } from './links';
import { Setup } from './setup';
import { createStarterAgents } from './starter';
import { Store } from './store';

const DEV_URL = app.isPackaged ? undefined : process.env.VITE_DEV_SERVER_URL;
const APP_ORIGIN = 'app://office';
const rendererDir = join(import.meta.dirname, '..', 'renderer');
const preload = join(import.meta.dirname, '..', 'preload', 'index.cjs');

const CSP = [
  "default-src 'self'",
  DEV_URL ? "script-src 'self' 'unsafe-inline'" : "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  DEV_URL ? "connect-src 'self' ws://localhost:*" : "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

let window: BrowserWindow | undefined;

async function serveRenderer(request: Request): Promise<Response> {
  const path = decodeURIComponent(new URL(request.url).pathname);
  const file = resolve(rendererDir, `.${path === '/' ? '/index.html' : path}`);
  if (!request.url.startsWith(`${APP_ORIGIN}/`) || !file.startsWith(rendererDir + sep)) {
    return new Response('', { status: 404 });
  }
  const response = await net.fetch(pathToFileURL(file).toString());
  const headers = new Headers(response.headers);
  headers.set('Content-Security-Policy', CSP);
  return new Response(response.body, { status: response.status, headers });
}

function createWindow(): void {
  window = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 640,
    useContentSize: true,
    title: 'Pikselowe biuro',
    backgroundColor: '#171427',
    webPreferences: { preload, contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  window.on('closed', () => (window = undefined));
  void window.loadURL(DEV_URL ?? `${APP_ORIGIN}/`);
}

function isOwnPage(url: string): boolean {
  return url.startsWith(DEV_URL ?? `${APP_ORIGIN}/`);
}

app.on('web-contents-created', (_event, contents) => {
  // Links from agents open in the user's browser, never in the app.
  contents.setWindowOpenHandler(({ url }) => {
    if (isWebLink(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  contents.on('will-navigate', (event, url) => {
    if (!isOwnPage(url)) event.preventDefault();
  });
  contents.on('will-attach-webview', (event) => event.preventDefault());
});

async function main(): Promise<void> {
  if (!app.requestSingleInstanceLock()) return app.quit();
  app.on('second-instance', () => window?.focus());
  await app.whenReady();
  Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, done) => done(false));
  protocol.handle('app', serveRenderer);
  if (DEV_URL) {
    session.defaultSession.webRequest.onHeadersReceived((details, done) =>
      done({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [CSP] } }),
    );
  }

  const claudePath = findClaude();
  const setup = new Setup({
    file: join(app.getPath('userData'), 'config.json'),
    env: process.env,
    home: homedir(),
    claudeHome: claudeDir(),
    managedSettings: join(process.env.ProgramFiles ?? 'C:\\Program Files', 'ClaudeCode', 'managed-settings.json'),
    authStatus: (repo) => authStatus(claudePath, repo),
  });
  const store = new Store(join(app.getPath('userData'), 'office.json'));
  let engine: Engine | undefined;
  const openFolder = () => {
    const repo = setup.repo();
    engine = repo
      ? new Engine({
          repo,
          claudePath,
          env: claudeEnv(),
          store,
          query,
          authorize: () => setup.authorize(),
          emit: (event: OfficeEvent) => window?.webContents.send('office:event', event),
          canAsk: () => !!window && !window.webContents.isDestroyed(),
        })
      : undefined;
  };
  openFolder();

  const api = {
    // also opens a folder that only became available after the start, e.g. on a reconnected drive
    ...handlers(() => {
      if (!engine) openFolder();
      return engine;
    }),
    setup: () => setup.state(),
    chooseFolder: async () => {
      if (window) {
        const picked = await dialog.showOpenDialog(window, {
          title: 'Folder z agentami',
          properties: ['openDirectory', 'createDirectory'],
        });
        if (!picked.canceled && picked.filePaths[0]) {
          await engine?.stopAll();
          setup.setRepo(picked.filePaths[0]);
          openFolder();
        }
      }
      return setup.state();
    },
    createStarterAgents: () => {
      const repo = setup.repo();
      if (repo) createStarterAgents(repo);
      return setup.state();
    },
    confirmUse: (paid: unknown) => {
      if (!Array.isArray(paid) || paid.length > 30 || !paid.every((name) => typeof name === 'string' && name.length <= 60)) {
        throw new Error('Nieprawidłowe dane.');
      }
      setup.confirm(paid);
      return setup.state();
    },
    revokeUse: async () => {
      setup.revoke();
      await engine?.stopAll();
      return setup.state();
    },
    health: () => checkHealth(claudePath, setup.repo() ?? homedir()),
    openProjectFolder: async (projectId: unknown) => {
      if (!engine) return;
      const error = await shell.openPath(engine.projectPath(String(projectId)));
      if (error) throw new Error(error);
    },
  };
  for (const [name, handler] of Object.entries(api)) {
    ipcMain.handle(`office:${name}`, (event, ...args: unknown[]) => {
      const frame = event.senderFrame;
      if (!window || event.sender !== window.webContents || !frame || !isOwnPage(frame.url)) {
        throw new Error('Niedozwolone źródło.');
      }
      return (handler as (...values: unknown[]) => unknown)(...args);
    });
  }

  // Closing the window or quitting denies everything still open and ends the Claude processes.
  let stopped = false;
  app.on('before-quit', (event) => {
    if (stopped) return;
    event.preventDefault();
    void Promise.resolve(engine?.stopAll()).finally(() => {
      stopped = true;
      app.quit();
    });
  });
  app.on('window-all-closed', () => app.quit());
  createWindow();
}

void main();
