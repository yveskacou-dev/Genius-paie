#!/usr/bin/env node
'use strict';
/*
 * Réinitialise le mot de passe d'un compte, en ligne de commande.
 *
 *   npm run reset-password                      -> premier administrateur, mot de passe GENIUS2026
 *   npm run reset-password -- <email>           -> ce compte, mot de passe GENIUS2026
 *   npm run reset-password -- <email> <mdp>     -> ce compte, ce mot de passe
 *
 * Les sessions ouvertes du compte sont fermées. À lancer depuis le dossier de l'application.
 */
try { require('node:fs').existsSync('.env') && process.loadEnvFile('.env'); } catch (_) {}
const { db, DB_PATH } = require('../src/db');
const { hashPassword } = require('../src/auth');
const { audit } = require('../src/audit');

const DEFAULT_PASSWORD = 'GENIUS2026';
const [email, password = DEFAULT_PASSWORD] = process.argv.slice(2);

if (password.length < 8) { console.error('Le mot de passe doit contenir au moins 8 caractères.'); process.exit(1); }

const user = email
  ? db.prepare('SELECT id, name, email FROM users WHERE email = ?').get(email.trim().toLowerCase())
  : db.prepare("SELECT id, name, email FROM users WHERE role = 'admin' ORDER BY id LIMIT 1").get();

if (!user) {
  console.error(email ? `Aucun compte avec l'e-mail ${email} (base : ${DB_PATH}).` : `Aucun administrateur dans la base ${DB_PATH}.`);
  process.exit(1);
}

db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(password), user.id);
const closed = db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id).changes;
audit(null, 'admin.reset_password_cli', { entity: 'user', entityId: user.id, user,
  summary: `Mot de passe réinitialisé en ligne de commande (${user.email})` });

console.log(`Mot de passe réinitialisé pour ${user.name} <${user.email}>`);
console.log(`Nouveau mot de passe : ${password}`);
console.log(`Sessions fermées : ${closed}`);
