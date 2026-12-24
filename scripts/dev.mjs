// Starts the Vite dev server, bundles main/preload and opens Electron against it.
import { spawn } from 'node:child_process';
import { createServer } from 'vite';
import electron from 'electron';

await import('./build.mjs');
const server = await createServer();
await server.listen();
const env = { ...process.env, VITE_DEV_SERVER_URL: server.resolvedUrls.local[0] };
const app = spawn(electron, ['.', ...process.argv.slice(2)], { stdio: 'inherit', env });
app.on('exit', async (code) => {
  await server.close();
  process.exit(code ?? 0);
});
