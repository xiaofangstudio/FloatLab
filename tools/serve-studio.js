const http = require('http');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', 'app', 'studio');
const port = Number(process.argv[2] || 8765);
const types = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.wasm': 'application/wasm',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.mp3': 'audio/mpeg',
    '.cur': 'application/octet-stream'
};

http.createServer((request, response) => {
    let target = decodeURIComponent((request.url || '/').split('?')[0]);
    if (target === '/' || target === '') target = '/index.html';
    const full = path.resolve(root, '.' + target);
    if (!full.startsWith(root + path.sep) && full !== root) {
        response.writeHead(403);
        response.end('Forbidden');
        return;
    }
    fs.readFile(full, (error, data) => {
        if (error) {
            response.writeHead(404);
            response.end('Not found');
            return;
        }
        response.writeHead(200, {
            'Content-Type': types[path.extname(full).toLowerCase()] || 'application/octet-stream',
            'Cache-Control': 'no-cache'
        });
        response.end(data);
    });
}).listen(port, '127.0.0.1', () => {
    console.log(`studio server http://127.0.0.1:${port}/`);
});
