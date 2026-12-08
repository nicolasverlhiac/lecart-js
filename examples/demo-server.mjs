// Serveur de démonstration local, sans dépendance : sert le dépôt et simule l'API de checkout.
// Aucune session Stripe n'est créée : POST /create-checkout renvoie vers une page qui affiche
// la requête reçue, pour vérifier ce que LeCart enverrait à lecart-cloud.
//
// Usage : npm run build && node examples/demo-server.mjs
// puis ouvrir http://localhost:8787/examples/pickup-point.html

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, dirname, relative, sep, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 8787;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.map': 'application/json',
  '.json': 'application/json'
};

let lastCheckout = null;

function escapeHtml(text) {
  return text.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  if (url.pathname === '/create-checkout') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,X-API-Key');
    if (req.method === 'OPTIONS') return res.end();
    let body = '';
    for await (const chunk of req) body += chunk;
    try {
      lastCheckout = { headers: { 'x-api-key': req.headers['x-api-key'] }, body: JSON.parse(body || '{}') };
    } catch {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ error: 'Invalid JSON' }));
    }
    console.log('POST /create-checkout\n' + JSON.stringify(lastCheckout.body, null, 2));
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify({ url: '/__checkout-stub' }));
  }

  if (url.pathname === '/__checkout-stub') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    const json = escapeHtml(JSON.stringify(lastCheckout, null, 2) || 'null');
    return res.end(`<!DOCTYPE html><html lang="fr"><meta charset="utf-8"><title>Checkout simulé</title>
<body style="font-family:sans-serif;max-width:900px;margin:20px auto;padding:0 20px">
<h1>Checkout simulé</h1><p>Requête que LeCart aurait envoyée à <code>checkoutEndpoint</code> :</p>
<pre id="checkout-request" style="background:#f5f5f5;padding:15px;overflow:auto">${json}</pre>
<p><a href="/examples/pickup-point.html">Retour à la démo</a></p></body></html>`);
  }

  // Seuls dist/, examples/ et src/ sont servis, jamais .git, .claude, node_modules ni un fichier caché
  let path;
  try {
    path = normalize(join(ROOT, decodeURIComponent(url.pathname)));
  } catch {
    res.statusCode = 400;
    return res.end('Bad request');
  }
  const rel = relative(ROOT, path);
  const parts = rel.split(sep);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)
      || !['dist', 'examples', 'src'].includes(parts[0])
      || parts.some(part => part.startsWith('.'))) {
    res.statusCode = 403;
    return res.end('Forbidden');
  }
  try {
    const data = await readFile(path);
    res.setHeader('Content-Type', TYPES[extname(path)] || 'application/octet-stream');
    res.end(data);
  } catch {
    res.statusCode = 404;
    res.end('Not found');
  }
});

// Écoute sur la boucle locale seulement : la démo n'est pas exposée au réseau
server.listen(PORT, '127.0.0.1', () => {
  console.log(`LeCart demo: http://localhost:${PORT}/examples/pickup-point.html`);
});
