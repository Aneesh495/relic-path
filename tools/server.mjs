import {createServer} from 'node:http';
import {open} from 'node:fs/promises';
import {extname, resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {sourceIdentity} from './common.mjs';

const types = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8',
  '.mjs':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.webp':'image/webp'};
const contentPolicy = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; worker-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'";
function fail(message) {
  console.error(`Relic Path server: ${message}`);
  process.exit(1);
}

let values;
try {
  ({values} = parseArgs({options:{port:{type:'string', default:'4173'}}}));
} catch (error) {
  fail(error.message);
}
const port = Number(values.port);
if (!/^\d+$/.test(values.port.trim()) || !Number.isInteger(port) || port < 1 || port > 65535) fail(`Invalid loopback port: ${JSON.stringify(values.port)} (expected an integer from 1 to 65535)`);
const root = resolve(import.meta.dirname,'..');
const source = sourceIdentity();
const reply = (response, code, type, body) => response.writeHead(code,{'content-type':type}).end(body);
const server = createServer({requestTimeout:5000, headersTimeout:5000},async (request,response) => {
  response.setHeader('content-security-policy',contentPolicy);
  response.setHeader('x-content-type-options','nosniff');
  response.setHeader('cache-control','no-store');
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.setHeader('allow','GET, HEAD');
    return reply(response,405,'text/plain','Method unavailable');
  }
  const url = request.url ?? '';
  if (url === '/build.json') return reply(response,200,types['.json'],request.method === 'GET' ? JSON.stringify({source}) : '');
  let relative;
  if (url === '/') relative = 'public/index.html';
  else if (/^\/(style\.css|catalog\.json|art\/[a-z][a-z0-9-]*\.webp)$/.test(url)) relative = 'public' + url;
  else if (/^\/src\/[a-z][a-z0-9-]*\.mjs$/.test(url)) relative = url.slice(1);
  else return reply(response,404,'text/plain','Not found');
  try {
    const file = await open(resolve(root,relative));
    const metadata = await file.stat();
    response.writeHead(200,{'content-type':types[extname(relative)],'content-length':metadata.size});
    if (request.method === 'HEAD') {
      await file.close();
      return response.end();
    }
    const stream = file.createReadStream();
    response.on('close',() => stream.destroy());
    stream.on('error',() => response.destroy());
    stream.pipe(response);
  } catch {
    if (response.headersSent) response.destroy();
    else reply(response,404,'text/plain','Not found');
  }
});
server.maxConnections = 32;
server.listen(port,'127.0.0.1',() => console.log(`Relic Path at http://127.0.0.1:${port}/`));
for (const signal of ['SIGINT','SIGTERM']) process.once(signal,() => server.close());
