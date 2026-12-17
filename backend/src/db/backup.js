const fs = require('node:fs');
const path = require('node:path');
const { getDb } = require('./database');
const env = require('../config/env');

const BACKUP_DIR = path.resolve(__dirname, '../../data/backups');
const MAX_BACKUPS_TO_KEEP = 14;

function ensureBackupDir() {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

function pruneOldBackups() {
  ensureBackupDir();
  const files = fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => f.startsWith('darb-backup-') && f.endsWith('.db'))
    .sort()
    .reverse();

  for (const oldFile of files.slice(MAX_BACKUPS_TO_KEEP)) {
    try {
      fs.unlinkSync(path.join(BACKUP_DIR, oldFile));
    } catch {
      // Ignore concurrent cleanup
    }
  }
}

/**
 * Creates an atomic SQLite snapshot using VACUUM INTO while WAL writes remain active.
 */
function createDatabaseBackup(label = 'auto') {
  const db = getDb();
  ensureBackupDir();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safeLabel = String(label || 'manual').replace(/[^a-zA-Z0-9_-]/g, '');
  const fileName = `darb-backup-${stamp}-${safeLabel}.db`;
  const destPath = path.join(BACKUP_DIR, fileName);
  const escapedPath = destPath.replace(/\\/g, '/').replace(/'/g, "''");

  db.exec(`VACUUM INTO '${escapedPath}'`);
  pruneOldBackups();

  const stat = fs.statSync(destPath);
  return {
    fileName,
    sizeBytes: stat.size,
    createdAt: stat.mtime.toISOString(),
  };
}

function listDatabaseBackups() {
  ensureBackupDir();
  return fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => f.startsWith('darb-backup-') && f.endsWith('.db'))
    .map((fileName) => {
      const stat = fs.statSync(path.join(BACKUP_DIR, fileName));
      return {
        fileName,
        sizeBytes: stat.size,
        createdAt: stat.mtime.toISOString(),
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function startAutomatedBackupScheduler(intervalHours = 12) {
  if (env.nodeEnv === 'test') return null;
  try {
    createDatabaseBackup('startup');
  } catch (err) {
    console.warn('Initial SQLite backup skipped:', err.message);
  }
  const timer = setInterval(() => {
    try {
      createDatabaseBackup('scheduled');
    } catch (err) {
      console.error('Scheduled SQLite backup failed:', err.message);
    }
  }, intervalHours * 60 * 60 * 1000);
  timer.unref();
  return timer;
}

module.exports = {
  BACKUP_DIR,
  createDatabaseBackup,
  listDatabaseBackups,
  startAutomatedBackupScheduler,
};
