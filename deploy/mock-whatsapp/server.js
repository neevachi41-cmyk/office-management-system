const http = require('http');

const server = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/messages') {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      console.log('[MOCK WHATSAPP] Received:', body);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ messages: [{ id: `wamid.mock.${Date.now()}` }] }));
    });
    return;
  }
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ status: 'mock-whatsapp-ok' }));
});

server.listen(4010, () => {
  console.log('Mock WhatsApp server listening on port 4010');
});
