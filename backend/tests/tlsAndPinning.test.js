const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const https = require('node:https');
const crypto = require('node:crypto');

process.env.NODE_ENV = 'test';
process.env.DB_PATH = ':memory:';
process.env.ENABLE_TLS = 'true';

const { getDb } = require('../src/db/database');
const { createApp } = require('../src/app');

describe('Section 3.4.3 - Live HTTPS TLS 1.3, HSTS & Certificate Pinning Verification', () => {
  let server;
  let port;
  let expectedSha1;
  let serverCertPem;

  before(async () => {
    getDb();
    const certPath = path.resolve(__dirname, '../certs/server.cert');
    const keyPath = path.resolve(__dirname, '../certs/server.key');
    const cert = fs.readFileSync(certPath);
    const key = fs.readFileSync(keyPath);
    serverCertPem = cert;
    expectedSha1 = new crypto.X509Certificate(cert).fingerprint.replaceAll(':', '').toLowerCase();

    const app = createApp();
    server = https.createServer({ key, cert, minVersion: 'TLSv1.3' }, app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    port = server.address().port;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  function pinnedHttpsGet(urlPath, pinnedSha1Hex, extraTlsOpts = {}) {
    return new Promise((resolve, reject) => {
      const req = https.request(
        {
          hostname: '127.0.0.1',
          port,
          path: urlPath,
          method: 'GET',
          ca: serverCertPem,
          rejectUnauthorized: true,
          ...extraTlsOpts,
          checkServerIdentity: (_host, peerCert) => {
            const actual = String(peerCert.fingerprint || '').replaceAll(':', '').toLowerCase();
            if (actual !== pinnedSha1Hex.toLowerCase()) {
              return new Error('CERTIFICATE_PIN_MISMATCH');
            }
            return undefined;
          },
        },
        (res) => {
          const protocol = res.socket.getProtocol();
          let body = '';
          res.on('data', (chunk) => { body += chunk; });
          res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, protocol, body }));
        }
      );
      req.on('error', reject);
      req.end();
    });
  }

  it('1. Enforces TLSv1.3 protocol, HSTS header, and accepts matching SHA-1 Certificate Pin', async () => {
    const res = await pinnedHttpsGet('/health', expectedSha1);
    assert.equal(res.status, 200);
    assert.equal(res.protocol, 'TLSv1.3');
    assert.ok(String(res.headers['strict-transport-security'] || '').includes('max-age=31536000'));
  });

  it('2. Rejects MitM / Rogue Proxy Certificate when SHA-1 Pin does not match', async () => {
    const fakeMitmPin = '0'.repeat(40);
    await assert.rejects(
      () => pinnedHttpsGet('/health', fakeMitmPin),
      /CERTIFICATE_PIN_MISMATCH/
    );
  });

  it('3. Rejects downgraded TLSv1.2 connections (minVersion = TLSv1.3)', async () => {
    await assert.rejects(
      () => pinnedHttpsGet('/health', expectedSha1, { maxVersion: 'TLSv1.2' }),
      /protocol|alert|ECONNRESET|socket hang up|unsupported/i
    );
  });
});
