import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import express from 'express';
import { Server } from 'socket.io';
import { registerSocketHandlers } from './socket.js';
import { RoomManager } from './rooms/RoomManager.js';
import { modes } from './modes/index.js';

const PORT = Number(process.env.PORT) || 3000;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(__dirname, '../../client/dist');

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  // 개발 중엔 Vite(5173)가 프록시하므로 CORS 불필요. 클라이언트를 따로 호스팅하면 CLIENT_ORIGIN 지정.
  cors: process.env.CLIENT_ORIGIN ? { origin: process.env.CLIENT_ORIGIN.split(',') } : undefined,
});

const manager = new RoomManager({
  defaultModeId: modes.keys().next().value,
  onRoomChange: (room) => broadcastRoom(io, room),
});

app.get('/healthz', (_req, res) => res.json({ ok: true, rooms: manager.rooms.size }));

if (existsSync(clientDist)) {
  app.use(express.static(clientDist));
  // SPA: /ABCD 같은 방 링크도 index.html 로
  app.get(/^\/(?!socket\.io).*/, (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
}

registerSocketHandlers(io, manager);
setInterval(() => manager.sweep(), 10_000).unref();

httpServer.listen(PORT, () => {
  console.log(`web_mafia server on http://localhost:${PORT} (modes: ${[...modes.keys()].join(', ')})`);
});

function broadcastRoom(io, room) {
  for (const p of room.players) {
    io.to(`player:${room.code}:${p.id}`).emit('room:state', room.stateFor(p.id));
  }
}
