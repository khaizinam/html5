import http from 'node:http';
import { WebSocketServer } from 'ws';
import { SERVER_MAP_ID, SingleRoomManager } from './server/roomManager.js';

const PORT = Number(process.env.PORT || 8080);
const roomManager = new SingleRoomManager();

const httpServer = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(
    JSON.stringify({
      ok: true,
      service: 'polystrike-socket',
      sleeping: roomManager.isSleeping,
      room: roomManager.getPublicRoomState()
    })
  );
});

const wss = new WebSocketServer({ server: httpServer });

wss.on('connection', (ws) => {
  const client = roomManager.addClient(ws);

  ws.on('message', (data) => {
    roomManager.handleMessage(client, data);
  });

  ws.on('close', () => {
    roomManager.removeClient(client.id);
  });

  ws.on('error', () => {
    roomManager.removeClient(client.id);
  });
});

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`[Socket Server] Dang chay tai ws://localhost:${PORT} (toi da 5 nguoi, map ${SERVER_MAP_ID}, Tang Tien)`);
});
