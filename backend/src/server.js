const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const env = require('./config/env');
const { getDb } = require('./db/database');
const { createApp } = require('./app');
const { attachRealtimeServer } = require('./realtime/realtimeHub');
const { startAutomatedBackupScheduler } = require('./db/backup');

// Initialize SQLite database & schema before accepting traffic
getDb();
startAutomatedBackupScheduler(12);
const app = createApp();

if (env.enableTls) {
  const key = fs.readFileSync(env.tlsKeyPath);
  const cert = fs.readFileSync(env.tlsCertPath);
  const server = https.createServer(
    {
      key,
      cert,
      minVersion: 'TLSv1.3',
    },
    app
  );
  attachRealtimeServer(server);
  server.listen(env.port, '0.0.0.0', () => {
    console.log(`Secure Marketplace API running over HTTPS (TLS 1.3) on port ${env.port}`);
  });
} else {
  const server = http.createServer(app);
  attachRealtimeServer(server);
  server.listen(env.port, '0.0.0.0', () => {
    console.log(`Secure Marketplace API running over HTTP (dev mode) on port ${env.port}`);
  });
}
