// EduShop Shared Static & Live Cross-Device Sync Server (Computer <-> Phone)
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT_DIR = __dirname;
const DATA_FILE = path.join(ROOT_DIR, 'store_data.json');
const PORTS = [8088, 8099];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp'
};

let storeState = {
  version: 0,
  updatedAt: null,
  data: {}
};

function loadStoreFromDisk() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && parsed.data) {
        storeState = parsed;
      }
    }
  } catch (e) {
    console.warn('Could not load store_data.json:', e.message);
  }
}

function saveStoreToDisk() {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(storeState, null, 2), 'utf8');
  } catch (e) {
    console.warn('Could not save store_data.json:', e.message);
  }
}

loadStoreFromDisk();

function handleRequest(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);

  // Shared Sync API: GET /api/sync
  if (urlPath === '/api/sync' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    });
    return res.end(JSON.stringify(storeState));
  }

  // Shared Sync API: POST /api/sync
  if (urlPath === '/api/sync' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 15 * 1024 * 1024) {
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        const payload = JSON.parse(body || '{}');
        let changed = false;
        if (payload && payload.updates && typeof payload.updates === 'object') {
          for (const [k, v] of Object.entries(payload.updates)) {
            if (typeof k === 'string' && k.startsWith('edushop_') && typeof v === 'string') {
              if (storeState.data[k] !== v) {
                storeState.data[k] = v;
                changed = true;
              }
            }
          }
        }
        if (changed) {
          storeState.version = (storeState.version || 0) + 1;
          storeState.updatedAt = new Date().toISOString();
          saveStoreToDisk();
        }
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store'
        });
        res.end(JSON.stringify({ ok: true, version: storeState.version, updatedAt: storeState.updatedAt }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: err.message }));
      }
    });
    return;
  }

  // Static files
  let rel = urlPath.replace(/^\/+/, '');
  if (!rel) rel = 'user.html';
  const fullPath = path.resolve(ROOT_DIR, rel);
  if (!fullPath.startsWith(ROOT_DIR)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  fs.readFile(fullPath, (err, data) => {
    if (err) {
      res.writeHead(404);
      return res.end('Not Found');
    }
    const ext = path.extname(fullPath).toLowerCase();
    const isCode = ext === '.html' || ext === '.js' || ext === '.css' || ext === '.json';
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': isCode ? 'no-cache, no-store, must-revalidate' : 'public, max-age=3600'
    });
    res.end(data);
  });
}

PORTS.forEach(port => {
  const srv = http.createServer(handleRequest);
  srv.on('error', err => console.warn(`Port ${port} notice:`, err.message));
  srv.listen(port, '0.0.0.0', () => {
    console.log(`EduShop Live Sync Server listening on http://0.0.0.0:${port}`);
  });
});
