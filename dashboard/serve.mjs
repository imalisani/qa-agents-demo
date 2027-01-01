import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const files = new Map([
  ['/dashboard/', ['index.html', 'text/html']],
  ['/dashboard/dashboard.css', ['dashboard.css', 'text/css']],
  ['/dashboard/assets/view.js', ['assets/view.js', 'text/javascript']],
  ['/dashboard/assets/model.js', ['assets/model.js', 'text/javascript']],
  ['/dashboard/snapshot.json', ['snapshot.json', 'application/json']],
]);
const root = new URL('../test-results/quality-dashboard/site/dashboard/', import.meta.url);
const server = createServer(async (request, response) => {
  const path = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
  const file = files.get(path);
  if (!file || !['GET', 'HEAD'].includes(request.method ?? '')) {
    response.writeHead(404).end();
    return;
  }
  try {
    const body = await readFile(new URL(file[0], root));
    response.writeHead(200, { 'content-type': file[1] + '; charset=utf-8', 'cache-control': 'no-store',
      'x-content-type-options': 'nosniff' }).end(request.method === 'HEAD' ? undefined : body);
  } catch {
    response.writeHead(503).end();
  }
});
server.listen(4179, '127.0.0.1');
