// Serve a pasta como a Vercel serviria, com os mesmos cabeçalhos do vercel.json (CSP inclusa).
// Uso: node testes/servidor-local.mjs [porta]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const PORTA = Number(process.argv[2] || 4173);
const config = JSON.parse(await readFile(join(RAIZ, 'vercel.json'), 'utf8'));
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };

createServer(async (req, res) => {
  const caminho = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const arquivo = normalize(join(RAIZ, caminho === '/' ? 'index.html' : caminho));
  if (!arquivo.startsWith(RAIZ) || arquivo.includes(`${RAIZ}testes`)) { res.writeHead(404).end(); return; }
  for (const regra of config.headers) {
    const re = new RegExp(`^${regra.source.replace('(.*)', '.*')}$`);
    if (re.test(caminho)) for (const h of regra.headers) res.setHeader(h.key, h.value);
  }
  try {
    const corpo = await readFile(arquivo);
    res.writeHead(200, { 'Content-Type': TIPOS[extname(arquivo)] || 'application/octet-stream' }).end(corpo);
  } catch {
    res.writeHead(404).end('não achei');
  }
}).listen(PORTA, '127.0.0.1', () => console.log(`http://localhost:${PORTA}/`));
