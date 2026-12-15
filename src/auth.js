'use strict';
const crypto = require('node:crypto');
const { db, now, json } = require('./db');

const SESSION_DAYS = Math.max(1, parseInt(process.env.SESSION_DAYS || '14', 10));
const COOKIE = 'gp_session';

/** Permissions réservées à l'admin, délégables à certains comptes simples. */
const PERMISSIONS = {
  dashboard:      'Tableau de bord (totaux CNPS, impôts, graphe)',
  payments:       'Marquer les paiements CNPS et impôts',
  company:        "Modifier l'entreprise et les paramètres CNPS",
  audit:          "Consulter le journal d'activité",
  delete_direct:  'Supprimer un bulletin sans code admin',
  persons_delete: 'Supprimer une fiche du personnel'
};

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}
function verifyPassword(pw, stored) {
  const [alg, s, k] = String(stored || '').split('$');
  if (alg !== 'scrypt' || !s || !k) return false;
  const key = crypto.scryptSync(pw, Buffer.from(s, 'base64'), 64, { N: 16384, r: 8, p: 1 });
  const ref = Buffer.from(k, 'base64');
  return ref.length === key.length && crypto.timingSafeEqual(ref, key);
}
const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');

function createSession(userId, req) {
  const token = crypto.randomBytes(32).toString('base64url');
  const exp = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  db.prepare('INSERT INTO sessions(token_hash,user_id,created_at,expires_at,ip,user_agent) VALUES (?,?,?,?,?,?)')
    .run(sha256(token), userId, now(), exp, req.ip || null, String(req.headers['user-agent'] || '').slice(0, 300));
  return { token, exp };
}
function setCookie(res, token, exp) {
  const secure = String(process.env.COOKIE_SECURE || '').toLowerCase() === 'true';
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure, expires: new Date(exp), path: '/' });
}
function readCookie(req) {
  const raw = req.headers.cookie || '';
  const m = raw.split(/;\s*/).find(c => c.startsWith(COOKIE + '='));
  return m ? decodeURIComponent(m.slice(COOKIE.length + 1)) : null;
}

function publicUser(u) {
  if (!u) return null;
  const perms = u.role === 'admin' ? Object.keys(PERMISSIONS) : json(u.permissions, []).filter(p => PERMISSIONS[p]);
  return { id: u.id, name: u.name, email: u.email, role: u.role, active: !!u.active, permissions: perms,
           createdAt: u.created_at, lastLoginAt: u.last_login_at };
}

/** Middleware : charge l'utilisateur de la session (req.user) si le cookie est valide. */
function loadUser(req, _res, next) {
  const tok = readCookie(req);
  if (tok) {
    const row = db.prepare(`SELECT u.*, s.expires_at AS s_exp, s.token_hash AS s_hash FROM sessions s JOIN users u ON u.id = s.user_id
                            WHERE s.token_hash = ?`).get(sha256(tok));
    if (row && row.s_exp > now() && row.active) {
      req.user = publicUser(row); req.sessionHash = row.s_hash;
    } else if (row) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(row.s_hash);
    }
  }
  next();
}
const requireAuth = (req, res, next) => req.user ? next() : res.status(401).json({ error: 'Connexion requise.' });
const requireAdmin = (req, res, next) => req.user && req.user.role === 'admin' ? next() : res.status(403).json({ error: 'Réservé aux administrateurs.' });
const can = (user, perm) => !!user && (user.role === 'admin' || user.permissions.includes(perm));
const requirePerm = perm => (req, res, next) => can(req.user, perm) ? next() : res.status(403).json({ error: 'Autorisation insuffisante.' });

module.exports = { PERMISSIONS, COOKIE, hashPassword, verifyPassword, sha256, createSession, setCookie, loadUser,
                   requireAuth, requireAdmin, requirePerm, can, publicUser };
