import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(process.cwd(), '..');
const BACKEND_SRC = path.join(ROOT, 'backend', 'src');
const MOBILE_LIB = path.join(ROOT, 'mobile_app', 'lib');
const ANDROID_MANIFEST = path.join(ROOT, 'mobile_app', 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
const ANDROID_NET_CFG = path.join(ROOT, 'mobile_app', 'android', 'app', 'src', 'main', 'res', 'xml', 'network_security_config.xml');

function walkFiles(dir, exts) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, exts));
    } else if (exts.some((e) => entry.name.endsWith(e))) {
      results.push(full);
    }
  }
  return results;
}

// ==========================================
// 1. SAST - Static Application Security Testing
// ==========================================
const backendFiles = walkFiles(BACKEND_SRC, ['.js']);
const mobileFiles = walkFiles(MOBILE_LIB, ['.dart']);
const sastFindings = [];

for (const file of backendFiles) {
  const rel = path.relative(ROOT, file);
  const content = fs.readFileSync(file, 'utf8');
  if (/\beval\s*\(|new\s+Function\s*\(/.test(content)) {
    sastFindings.push({ severity: 'HIGH', file: rel, rule: 'NO_DYNAMIC_EVAL', msg: 'Dynamic code execution detected' });
  }
  if (/child_process/.test(content) && /\bexec\s*\(/.test(content)) {
    sastFindings.push({ severity: 'HIGH', file: rel, rule: 'NO_SHELL_EXEC', msg: 'Unsafe shell exec detected' });
  }
  if (/db\.prepare\(\s*`[^`]*\$\{req\./.test(content)) {
    sastFindings.push({ severity: 'CRITICAL', file: rel, rule: 'SQLI_INTERPOLATION', msg: 'Direct req interpolation in SQL' });
  }
  if (/password_hash\s*:\s*['"][^$]/i.test(content)) {
    sastFindings.push({ severity: 'HIGH', file: rel, rule: 'PLAINTEXT_PASSWORD', msg: 'Plaintext password detected' });
  }
}

for (const file of mobileFiles) {
  const rel = path.relative(ROOT, file);
  const content = fs.readFileSync(file, 'utf8').replace(/\/\/.*$/gm, '');
  if (/SharedPreferences/.test(content) && /(token|password|secret)/i.test(content)) {
    sastFindings.push({ severity: 'HIGH', file: rel, rule: 'MASVS_STORAGE_1', msg: 'Sensitive token/password stored in SharedPreferences' });
  }
  if (/badCertificateCallback\s*=\s*\([^)]*\)\s*=>\s*true/.test(content)) {
    sastFindings.push({ severity: 'CRITICAL', file: rel, rule: 'MASVS_NETWORK_1', msg: 'Trust-all SSL certificate callback detected' });
  }
}

const manifestText = fs.existsSync(ANDROID_MANIFEST) ? fs.readFileSync(ANDROID_MANIFEST, 'utf8') : '';
const netCfgText = fs.existsSync(ANDROID_NET_CFG) ? fs.readFileSync(ANDROID_NET_CFG, 'utf8') : '';

const androidChecks = {
  allowBackupDisabled: manifestText.includes('android:allowBackup="false"'),
  cleartextDisabledGlobally: manifestText.includes('android:usesCleartextTraffic="false"'),
  networkSecurityConfigAttached: manifestText.includes('android:networkSecurityConfig="@xml/network_security_config"'),
  noUserCaInBaseConfig: !netCfgText.includes('src="user"'),
  strictPinningEmptyRoots: fs.readFileSync(path.join(MOBILE_LIB, 'core', 'network', 'http_client_io.dart'), 'utf8').includes('SecurityContext(withTrustedRoots: false)'),
};

for (const [k, ok] of Object.entries(androidChecks)) {
  if (!ok) {
    sastFindings.push({ severity: 'HIGH', file: 'mobile_app/android', rule: k, msg: `Android/Mobile security check failed: ${k}` });
  }
}

// ==========================================
// 2. DAST - Dynamic Active Security Testing (Isolated Server)
// ==========================================
process.env.NODE_ENV = 'test';
process.env.DB_PATH = ':memory:';
process.env.AUTH_RATE_LIMIT_MAX = '100';

const { getDb, closeDb } = require('../src/db/database');
const { createApp } = require('../src/app');
const { attachRealtimeServer } = require('../src/realtime/realtimeHub');

getDb();
const app = createApp();
const server = http.createServer(app);
const wss = attachRealtimeServer(server);

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}`;

async function api(urlPath, { method = 'GET', token = null, body = null, headers = {} } = {}) {
  const start = performance.now();
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const ms = performance.now() - start;
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, headers: res.headers, json, ms };
}

try {
  const clientLogin = await api('/api/v1/auth/login', { method: 'POST', body: { email: 'user@darb.local', password: 'User@12345' } });
  const provLogin = await api('/api/v1/auth/login', { method: 'POST', body: { email: 'khaled@darb.local', password: 'User@12345' } });
  const saraLogin = await api('/api/v1/auth/login', { method: 'POST', body: { email: 'sara@darb.local', password: 'User@12345' } });

  const clientToken = clientLogin.json.data.accessToken;
  const clientRefresh = clientLogin.json.data.refreshToken;
  const provToken = provLogin.json.data.accessToken;
  const saraToken = saraLogin.json.data.accessToken;

  // DAST A: Security Headers & CORS
  const health = await api('/health');
  const corsEvil = await api('/api/v1/categories', { headers: { Origin: 'https://evil-attacker.test' } });

  // DAST B: Input Validation (10 payloads)
  const attackPayloads = [
    { name: 'SQLi UNION SELECT', path: '/api/v1/auth/me', method: 'PUT', token: clientToken, body: { bio: "' UNION SELECT * FROM users --" } },
    { name: 'SQLi Boolean OR 1=1', path: '/api/v1/auth/me', method: 'PUT', token: clientToken, body: { bio: "' OR '1'='1" } },
    { name: 'SQLi WAITFOR DELAY', path: '/api/v1/auth/me', method: 'PUT', token: clientToken, body: { bio: "WAITFOR DELAY '0:0:5'" } },
    { name: 'SQLi SLEEP()', path: '/api/v1/auth/me', method: 'PUT', token: clientToken, body: { bio: 'test SLEEP(5)' } },
    { name: 'XSS Script Tag', path: '/api/v1/auth/me', method: 'PUT', token: clientToken, body: { bio: '<script>alert(1)</script>' } },
    { name: 'XSS Iframe srcdoc', path: '/api/v1/auth/me', method: 'PUT', token: clientToken, body: { bio: '<iframe srcdoc="x">' } },
    { name: 'XSS Data HTML', path: '/api/v1/auth/me', method: 'PUT', token: clientToken, body: { bio: 'data:text/html,<script>1</script>' } },
    { name: 'Command Injection', path: '/api/v1/auth/me', method: 'PUT', token: clientToken, body: { bio: 'hello ; rm -rf /' } },
    { name: 'Path Traversal Query', path: '/api/v1/services?q=../../etc/passwd', method: 'GET', token: clientToken },
    { name: 'EXE Magic-Byte Spoof as PNG', path: '/api/v1/media/upload', method: 'POST', token: clientToken, body: { purpose: 'portfolio', originalName: 'evil.png', base64Data: Buffer.from('MZNotAPngFile').toString('base64') } },
  ];
  const dastInput = [];
  for (const a of attackPayloads) {
    const r = await api(a.path, { method: a.method, token: a.token, body: a.body });
    dastInput.push({ name: a.name, status: r.status, pass: r.status === 400 });
  }

  // DAST C: Access Control (IDOR/BOLA/RBAC/WS Auth/Token Reuse)
  const cats = await api('/api/v1/categories');
  const catId = cats.json.data[0].id;
  const reqRes = await api('/api/v1/requests', {
    method: 'POST',
    token: clientToken,
    body: { categoryId: catId, title: 'طلب اختبار اختراق', details: 'تفاصيل', deliveryMode: 'remote', currency: 'YER', preferredDate: '2026-12-25' },
  });
  const reqId = reqRes.json.data.id;
  const offerRes = await api(`/api/v1/requests/${reqId}/offers`, {
    method: 'POST',
    token: provToken,
    body: { price: 5000, currency: 'YER', durationLabel: 'يوم', message: 'عرض اختبار' },
  });
  await api(`/api/v1/requests/${reqId}/offers/${offerRes.json.data.id}/accept`, { method: 'POST', token: clientToken });

  const pngB64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const upMedia = await api('/api/v1/media/upload', { method: 'POST', token: clientToken, body: { purpose: 'request_attachment', originalName: 'doc.png', base64Data: pngB64 } });
  const mediaId = upMedia.json.data.id;
  await api(`/api/v1/requests/${reqId}/messages`, { method: 'POST', token: clientToken, body: { msgType: 'image', content: 'doc.png', mediaFileId: mediaId } });

  const svcs = await api('/api/v1/services');
  const khaledSvcId = svcs.json.data.find((s) => s.providerId === provLogin.json.data.user.id)?.id;

  // Test WebSocket rejection without token
  const wsRejectedNoToken = await new Promise((resolve) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    ws.onopen = () => { ws.close(); resolve(false); };
    ws.onerror = () => resolve(true);
    ws.onclose = () => resolve(true);
  });

  // Test Refresh Token Rotation & Reuse Detection
  const rot1 = await api('/api/v1/auth/refresh', { method: 'POST', body: { refreshToken: clientRefresh } });
  const reuseAttempt = await api('/api/v1/auth/refresh', { method: 'POST', body: { refreshToken: clientRefresh } });

  // Test Brute-Force Account Lockout (5 wrong attempts -> 423)
  for (let i = 0; i < 5; i++) {
    await api('/api/v1/auth/login', { method: 'POST', body: { email: 'tech@darb.local', password: 'Wrong!Password9' } });
  }
  const lockoutRes = await api('/api/v1/auth/login', { method: 'POST', body: { email: 'tech@darb.local', password: 'User@12345' } });

  const dastAccess = [
    { name: 'Unauthenticated /auth/me', status: (await api('/api/v1/auth/me')).status, pass: true },
    { name: 'RBAC Client -> /admin/users', status: (await api('/api/v1/admin/users', { token: clientToken })).status, pass: true },
    { name: 'IDOR Chat Read by Outsider', status: (await api(`/api/v1/requests/${reqId}/messages`, { token: saraToken })).status, pass: true },
    { name: 'IDOR Private Media Download', status: (await api(`/api/v1/media/${mediaId}`, { token: saraToken })).status, pass: true },
    { name: 'BOLA Edit Competitor Service', status: (await api(`/api/v1/services/${khaledSvcId}`, { method: 'PUT', token: saraToken, body: { categoryId: catId, title: 'hack', description: 'unauthorized edit attempt', deliveryMode: 'remote', price: 1, currency: 'YER' } })).status, pass: true },
    { name: 'WebSocket Unauthenticated Upgrade Rejected', status: wsRejectedNoToken ? 401 : 200, pass: wsRejectedNoToken },
    { name: 'Refresh Token Reuse Attack Blocked', status: reuseAttempt.status, pass: rot1.status === 200 && reuseAttempt.status === 401 },
    { name: 'Brute-Force Account Lockout (5 fails -> 423)', status: lockoutRes.status, pass: lockoutRes.status === 423 },
  ].map((item) => ({
    ...item,
    pass: item.pass && [401, 403, 423].includes(item.status),
  }));

  // DAST D: Performance Benchmark (50 calls)
  const freshToken = rot1.json?.data?.accessToken || clientToken;
  const eps = ['/health', '/api/v1/categories', '/api/v1/services', '/api/v1/auth/me', '/api/v1/requests/my'];
  const times = [];
  let ok2xx = 0;
  for (let i = 0; i < 50; i++) {
    const ep = eps[i % eps.length];
    const r = await api(ep, { token: ep.includes('auth') || ep.includes('requests') ? freshToken : null });
    times.push(r.ms);
    if (r.status >= 200 && r.status < 300) ok2xx++;
  }
  const avgMs = Number((times.reduce((a, b) => a + b, 0) / times.length).toFixed(2));
  const maxMs = Number(Math.max(...times).toFixed(2));

  const report = {
    sast: {
      backendFilesScanned: backendFiles.length,
      mobileFilesScanned: mobileFiles.length,
      androidChecks,
      findingsCount: sastFindings.length,
      findings: sastFindings,
    },
    dast: {
      headers: {
        xPoweredByHidden: health.headers.get('x-powered-by') === null,
        xContentTypeOptions: health.headers.get('x-content-type-options'),
        xFrameOptions: health.headers.get('x-frame-options'),
        cspPresent: Boolean(health.headers.get('content-security-policy')),
      },
      corsBlocked: corsEvil.status === 403,
      inputValidationPass: `${dastInput.filter((x) => x.pass).length}/${dastInput.length}`,
      inputDetails: dastInput,
      accessControlPass: `${dastAccess.filter((x) => x.pass).length}/${dastAccess.length}`,
      accessDetails: dastAccess,
      performance: { samples: 50, avgMs, maxMs, rsr: `${((ok2xx / 50) * 100).toFixed(1)}%` },
    },
  };

  console.log(JSON.stringify(report, null, 2));
  if (sastFindings.length > 0 || dastInput.some((x) => !x.pass) || dastAccess.some((x) => !x.pass) || !report.dast.corsBlocked) {
    process.exitCode = 1;
  }
} finally {
  try { wss.close(); } catch {}
  await new Promise((r) => server.close(r));
  try { getDb().close(); } catch {}
}
