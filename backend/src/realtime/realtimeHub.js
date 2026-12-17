const { WebSocketServer, WebSocket } = require('ws');
const { URL } = require('node:url');
const { verifyAccessToken } = require('../security/jwt');
const { getDb } = require('../db/database');

const userSockets = new Map();

function addSocket(userId, ws) {
  const key = Number(userId);
  if (!userSockets.has(key)) {
    userSockets.set(key, new Set());
  }
  userSockets.get(key).add(ws);
}

function removeSocket(userId, ws) {
  const key = Number(userId);
  const set = userSockets.get(key);
  if (!set) return;
  set.delete(ws);
  if (set.size === 0) {
    userSockets.delete(key);
  }
}

/**
 * Push a JSON event to all active WebSocket connections belonging to userId.
 * Safe no-op when no sockets are connected (e.g. unit tests or offline user).
 */
function pushToUser(userId, payload) {
  const set = userSockets.get(Number(userId));
  if (!set || set.size === 0) return 0;
  const serialized = JSON.stringify(payload);
  let sent = 0;
  for (const ws of set) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(serialized);
      sent += 1;
    }
  }
  return sent;
}

function pushToUsers(userIds, payload) {
  const unique = new Set(userIds.filter((id) => id != null).map((id) => Number(id)));
  let total = 0;
  for (const id of unique) {
    total += pushToUser(id, payload);
  }
  return total;
}

function getOnlineConnectionCount() {
  let count = 0;
  for (const set of userSockets.values()) count += set.size;
  return count;
}

function extractTokenFromUpgrade(req) {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  try {
    const parsed = new URL(req.url, 'http://localhost');
    return parsed.searchParams.get('token') || '';
  } catch {
    return '';
  }
}

function attachRealtimeServer(httpServer) {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (req, socket, head) => {
    let pathname = '';
    try {
      pathname = new URL(req.url, 'http://localhost').pathname;
    } catch {
      socket.destroy();
      return;
    }
    if (pathname !== '/ws') {
      socket.destroy();
      return;
    }

    const token = extractTokenFromUpgrade(req);
    if (!token) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    let user = null;
    try {
      const payload = verifyAccessToken(token);
      const db = getDb();
      user = db
        .prepare('SELECT id, is_active FROM users WHERE id = ?')
        .get(Number(payload.sub));
      if (!user || !user.is_active) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }
    } catch {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      const userId = Number(user.id);
      addSocket(userId, ws);
      ws.isAlive = true;

      ws.send(JSON.stringify({ type: 'connected', userId }));

      ws.on('pong', () => {
        ws.isAlive = true;
      });

      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(String(raw));
          if (msg && msg.type === 'ping') {
            ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
          }
        } catch {
          // Ignore non-JSON frames
        }
      });

      ws.on('close', () => removeSocket(userId, ws));
      ws.on('error', () => removeSocket(userId, ws));
    });
  });

  const interval = setInterval(() => {
    for (const set of userSockets.values()) {
      for (const ws of set) {
        if (ws.isAlive === false) {
          ws.terminate();
          continue;
        }
        ws.isAlive = false;
        ws.ping();
      }
    }
  }, 30000);
  interval.unref();

  return wss;
}

module.exports = {
  attachRealtimeServer,
  pushToUser,
  pushToUsers,
  getOnlineConnectionCount,
};
