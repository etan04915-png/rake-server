// The Rake — çok oyunculu aktarma sunucusu (bağımlılık yok). Kullanım:  node rake_server.js [port]
// Oyunda ÇOK OYUNCULU > SUNUCU alanına  ws://BİLGİSAYAR_IP:8080  yaz. Sunucu mesajları aynı odadaki herkese iletir.
const http = require('http'), crypto = require('crypto');
const PORT = +process.argv[2] || 8080;
const rooms = new Map();   // oda -> Set(socket)
const server = http.createServer((q, s) => { s.writeHead(200, { 'Content-Type': 'text/plain' }); s.end('The Rake relay\n'); });
server.on('upgrade', (req, sock) => {
  const key = req.headers['sec-websocket-key'];
  if (!key) return sock.destroy();
  const acc = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + acc + '\r\n\r\n');
  sock.room = null; let buf = Buffer.alloc(0);
  sock.on('data', d => {
    buf = Buffer.concat([buf, d]);
    for (;;) {
      if (buf.length < 2) return;
      const op = buf[0] & 15, masked = !!(buf[1] & 128); let len = buf[1] & 127, off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
      const mk = masked ? 4 : 0;
      if (buf.length < off + mk + len) return;
      let payload = buf.slice(off + mk, off + mk + len);
      if (masked) { const m = buf.slice(off, off + 4); payload = Buffer.from(payload.map((b, i) => b ^ m[i & 3])); }
      buf = buf.slice(off + mk + len);
      if (op === 8) { sock.end(); return; }
      if (op === 9) { sock.write(frame(payload, 10)); continue; }
      if (op !== 1) continue;
      let msg; try { msg = JSON.parse(payload.toString()); } catch (e) { continue; }
      if (msg.t === 'room') { sock.room = String(msg.r); if (!rooms.has(sock.room)) rooms.set(sock.room, new Set()); rooms.get(sock.room).add(sock); continue; }
      if (!sock.room || String(msg.r) !== sock.room) continue;
      const out = frame(Buffer.from(JSON.stringify(msg)), 1);
      for (const o of rooms.get(sock.room)) if (o !== sock && !o.destroyed) o.write(out);
    }
  });
  const gone = () => { if (sock.room && rooms.has(sock.room)) { rooms.get(sock.room).delete(sock); if (!rooms.get(sock.room).size) rooms.delete(sock.room); } };
  sock.on('close', gone); sock.on('error', gone);
});
function frame(p, op) {
  const n = p.length; let h;
  if (n < 126) h = Buffer.from([128 | op, n]);
  else if (n < 65536) { h = Buffer.alloc(4); h[0] = 128 | op; h[1] = 126; h.writeUInt16BE(n, 2); }
  else { h = Buffer.alloc(10); h[0] = 128 | op; h[1] = 127; h.writeBigUInt64BE(BigInt(n), 2); }
  return Buffer.concat([h, p]);
}
server.listen(PORT, () => console.log('The Rake sunucusu: ws://localhost:' + PORT));
