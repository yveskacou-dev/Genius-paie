'use strict';
/*
 * Base de données SQLite (module natif node:sqlite, aucune dépendance à compiler).
 * Le fichier est créé automatiquement au premier démarrage ; le schéma est migré
 * à chaque lancement via PRAGMA user_version.
 */
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = path.resolve(process.env.DB_PATH || './data/paie.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

const MIGRATIONS = [
  // v1 — schéma initial
  `
  CREATE TABLE users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT    NOT NULL,
    email         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT    NOT NULL,
    role          TEXT    NOT NULL DEFAULT 'user' CHECK (role IN ('admin','user')),
    permissions   TEXT    NOT NULL DEFAULT '[]',
    active        INTEGER NOT NULL DEFAULT 1,
    created_at    TEXT    NOT NULL,
    created_by    INTEGER,
    last_login_at TEXT
  );
  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    ip         TEXT,
    user_agent TEXT
  );
  CREATE INDEX idx_sessions_user ON sessions(user_id);

  CREATE TABLE company (
    id         INTEGER PRIMARY KEY CHECK (id = 1),
    data       TEXT NOT NULL,
    updated_at TEXT,
    updated_by INTEGER REFERENCES users(id)
  );

  CREATE TABLE persons (
    id         TEXT PRIMARY KEY,
    type       TEXT NOT NULL CHECK (type IN ('salarie','stagiaire')),
    matricule  TEXT UNIQUE,
    nom        TEXT NOT NULL,
    data       TEXT NOT NULL,
    created_at TEXT NOT NULL,
    created_by INTEGER REFERENCES users(id),
    updated_at TEXT NOT NULL,
    updated_by INTEGER REFERENCES users(id)
  );

  CREATE TABLE drafts (
    person_id  TEXT PRIMARY KEY REFERENCES persons(id) ON DELETE CASCADE,
    periode    TEXT,
    data       TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    updated_by INTEGER REFERENCES users(id)
  );

  CREATE TABLE sequences (name TEXT PRIMARY KEY, value INTEGER NOT NULL);
  INSERT INTO sequences(name, value) VALUES ('bulletin', 0);

  CREATE TABLE bulletins (
    id          TEXT PRIMARY KEY,
    seq         INTEGER NOT NULL UNIQUE,
    type        TEXT NOT NULL,
    periode     TEXT NOT NULL,
    person_id   TEXT,
    nom         TEXT NOT NULL,
    matricule   TEXT,
    brut        INTEGER NOT NULL DEFAULT 0,
    net         INTEGER NOT NULL DEFAULT 0,
    cnps_sal    INTEGER NOT NULL DEFAULT 0,
    cnps_pat    INTEGER NOT NULL DEFAULT 0,
    impots_sal  INTEGER NOT NULL DEFAULT 0,
    impots_pat  INTEGER NOT NULL DEFAULT 0,
    snapshot    TEXT NOT NULL,
    emis_le     TEXT NOT NULL,
    emis_par    INTEGER REFERENCES users(id)
  );
  CREATE INDEX idx_bulletins_periode ON bulletins(periode);
  CREATE INDEX idx_bulletins_person ON bulletins(person_id);

  CREATE TABLE payments (
    periode    TEXT NOT NULL,
    kind       TEXT NOT NULL CHECK (kind IN ('cnps','impots')),
    amount     INTEGER NOT NULL DEFAULT 0,
    paid_at    TEXT,
    reference  TEXT,
    note       TEXT,
    updated_at TEXT NOT NULL,
    updated_by INTEGER REFERENCES users(id),
    PRIMARY KEY (periode, kind)
  );

  CREATE TABLE delete_requests (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    bulletin_id  TEXT NOT NULL,
    requested_by INTEGER NOT NULL REFERENCES users(id),
    admin_id     INTEGER NOT NULL REFERENCES users(id),
    code_hash    TEXT NOT NULL,
    attempts     INTEGER NOT NULL DEFAULT 0,
    status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','used','expired','blocked')),
    created_at   TEXT NOT NULL,
    expires_at   TEXT NOT NULL,
    used_at      TEXT
  );

  CREATE TABLE audit_log (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    at        TEXT NOT NULL,
    user_id   INTEGER,
    user_name TEXT,
    action    TEXT NOT NULL,
    entity    TEXT,
    entity_id TEXT,
    summary   TEXT,
    details   TEXT,
    ip        TEXT
  );
  CREATE INDEX idx_audit_at ON audit_log(at);
  CREATE INDEX idx_audit_user ON audit_log(user_id);
  `
];

function migrate() {
  const current = db.prepare('PRAGMA user_version').get().user_version;
  for (let v = current; v < MIGRATIONS.length; v++) {
    db.exec('BEGIN');
    try {
      db.exec(MIGRATIONS[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  }
}
migrate();

/** Exécute fn dans une transaction d'écriture exclusive (BEGIN IMMEDIATE). */
function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { try { db.exec('ROLLBACK'); } catch (_) {} throw e; }
}

const now = () => new Date().toISOString();
const json = (s, d) => { try { return s ? JSON.parse(s) : d; } catch (_) { return d; } };

module.exports = { db, tx, now, json, DB_PATH };
