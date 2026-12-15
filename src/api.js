'use strict';
const express = require('express');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { db, tx, now, json } = require('./db');
const A = require('./auth');
const { audit } = require('./audit');
const { sendMail, mailConfigured } = require('./mailer');
const { compute } = require('../public/js/calc.js');

const api = express.Router();
const fail = (res, code, msg) => res.status(code).json({ error: msg });
const str = (v, max = 300) => (v == null ? '' : String(v)).slice(0, max).trim();
const isPeriode = p => /^\d{4}-(0[1-9]|1[0-2])$/.test(p || '');
const MOIS = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
const moisLib = p => { const [y, m] = p.split('-').map(Number); return MOIS[m - 1] + ' ' + y; };
const fmt = n => Math.round(+n || 0).toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ');

// ---------- utilitaires de données ----------
const userName = id => { if (!id) return null; const u = db.prepare('SELECT name FROM users WHERE id = ?').get(id); return u ? u.name : null; };
function personOut(row) {
  const d = json(row.data, {});
  return { id: row.id, type: row.type, nom: row.nom, matricule: row.matricule, fields: d.fields || {}, lists: d.lists || {},
           createdAt: row.created_at, createdBy: userName(row.created_by), updatedAt: row.updated_at, updatedBy: userName(row.updated_by) };
}
function bulletinOut(row, withSnapshot) {
  const o = { id: row.id, seq: row.seq, type: row.type, periode: row.periode, personId: row.person_id, nom: row.nom, matricule: row.matricule,
              brut: row.brut, net: row.net, cnpsSal: row.cnps_sal, cnpsPat: row.cnps_pat, impotsSal: row.impots_sal, impotsPat: row.impots_pat,
              emisLe: row.emis_le, emisPar: row.emis_par_name || userName(row.emis_par) };
  if (withSnapshot) o.snapshot = json(row.snapshot, {});
  return o;
}
function getCompany() { const r = db.prepare('SELECT data, updated_at, updated_by FROM company WHERE id = 1').get(); return r ? Object.assign(json(r.data, {}), { updatedAt: r.updated_at, updatedBy: userName(r.updated_by) }) : null; }

const FIELD_KEYS = ['statut','sal_nom','sal_matricule','sal_cnps','sal_poste','sal_dept','sal_adresse','sal_tel','sal_mail','per_mode','per_banque',
  'sal_categorie','sal_contrat','sal_fin_contrat','sal_embauche','sal_situation','sal_enfants','cmu_pers','cg_ant','base',
  'stg_type','stg_debut','stg_fin','stg_ecole','stg_tuteur'];
function cleanList(a, max = 20) {
  return (Array.isArray(a) ? a : []).slice(0, max).map(x => {
    const o = { l: str(x && x.l, 120), m: Math.max(0, Math.round(parseFloat(x && x.m) || 0)) };
    if (x && (x.part === 'pat' || x.part === 'sal')) o.part = x.part;
    return o;
  });
}
function cleanPerson(body) {
  const type = body.type === 'stagiaire' ? 'stagiaire' : 'salarie';
  const f = body.fields || {}, fields = {};
  FIELD_KEYS.forEach(k => { if (f[k] != null) fields[k] = str(f[k], 200); });
  if (!['Actif','Suspendu','Départ'].includes(fields.statut)) fields.statut = 'Actif';
  const L = body.lists || {};
  const lists = type === 'stagiaire' ? { stg: cleanList(L.stg) } : { comp: cleanList(L.comp), ind: cleanList(L.ind) };
  return { type, fields, lists };
}
function validatePerson(p) {
  const F = p.fields;
  if (!F.sal_nom) return 'Le nom est obligatoire.';
  if (p.type === 'salarie' && ['CDD','Alternance'].includes(F.sal_contrat)) {
    if (!F.sal_fin_contrat) return `Indique la date de fin du contrat (${F.sal_contrat}).`;
    if (F.sal_embauche && F.sal_fin_contrat < F.sal_embauche) return "La fin du contrat précède la date d'embauche.";
  }
  if (p.type === 'stagiaire' && F.stg_debut && F.stg_fin && F.stg_fin < F.stg_debut) return 'La fin du stage précède son début.';
  return null;
}
function nextMatricule(type, extraUsed) {
  const pre = type === 'stagiaire' ? 'GG-S' : 'GG-', pad = type === 'stagiaire' ? 3 : 4;
  const used = new Set(db.prepare('SELECT matricule FROM persons WHERE matricule IS NOT NULL').all().map(r => r.matricule));
  (extraUsed || []).forEach(m => used.add(m));
  let n = db.prepare('SELECT COUNT(*) c FROM persons WHERE type = ?').get(type).c + 1, m;
  do { m = pre + String(n).padStart(pad, '0'); n++; } while (used.has(m));
  return m;
}
const newId = () => 'p' + crypto.randomBytes(8).toString('hex');

// ---------- sécurité : origine des requêtes d'écriture ----------
api.use((req, res, next) => {
  if (['POST','PUT','PATCH','DELETE'].includes(req.method)) {
    const origin = req.headers.origin;
    if (origin) { try { if (new URL(origin).host !== req.headers.host) return fail(res, 403, 'Origine refusée.'); } catch (_) { return fail(res, 403, 'Origine refusée.'); } }
  }
  next();
});

// ---------- authentification ----------
const loginFails = new Map(); // clé ip|email -> {n, until}
function tooMany(key) { const r = loginFails.get(key); return r && r.n >= 5 && r.until > Date.now(); }
function noteFail(key) { const r = loginFails.get(key) || { n: 0, until: 0 }; r.n = r.until < Date.now() ? 1 : r.n + 1; r.until = Date.now() + 15 * 60e3; loginFails.set(key, r); }

api.get('/status', (req, res) => {
  const n = db.prepare('SELECT COUNT(*) c FROM users').get().c;
  res.json({ needsSetup: n === 0, user: req.user || null });
});

api.post('/setup', (req, res) => {
  const name = str(req.body.name, 120), email = str(req.body.email, 200).toLowerCase(), pw = String(req.body.password || '');
  if (!name || !/^\S+@\S+\.\S+$/.test(email)) return fail(res, 400, 'Nom et e-mail valides requis.');
  if (pw.length < 8) return fail(res, 400, 'Le mot de passe doit contenir au moins 8 caractères.');
  let user;
  try {
    user = tx(() => {
      if (db.prepare('SELECT COUNT(*) c FROM users').get().c > 0) throw Object.assign(new Error('Déjà configuré.'), { status: 409 });
      const r = db.prepare("INSERT INTO users(name,email,password_hash,role,permissions,created_at) VALUES (?,?,?,'admin','[]',?)").run(name, email, A.hashPassword(pw), now());
      return db.prepare('SELECT * FROM users WHERE id = ?').get(r.lastInsertRowid);
    });
  } catch (e) { return fail(res, e.status || 500, e.message); }
  const pu = A.publicUser(user);
  const { token, exp } = A.createSession(user.id, req); A.setCookie(res, token, exp);
  audit(req, 'setup', { entity: 'user', entityId: user.id, summary: `Compte administrateur initial créé (${email})`, user: pu });
  // Données initiales : reprise automatique de l'ancienne version si le fichier est présent
  let seeded = null;
  const seedFile = path.resolve(process.env.SEED_FILE || path.join(__dirname, '..', 'reprise-paie-genius.json'));
  if (fs.existsSync(seedFile)) {
    try {
      seeded = require('./legacy').importLegacy(JSON.parse(fs.readFileSync(seedFile, 'utf8')), user.id, { overwriteCompany: true });
      audit(req, 'admin.import_legacy', { summary: `Données initiales chargées : ${seeded.personsCreated} fiche(s), ${seeded.bulletinsCreated} bulletin(s), entreprise`, details: seeded, user: pu });
    } catch (e) { console.error('Données initiales non chargées :', e.message); }
  }
  res.json({ user: pu, seeded });
});

api.post('/login', (req, res) => {
  const email = str(req.body.email, 200).toLowerCase(), pw = String(req.body.password || '');
  const key = (req.ip || '') + '|' + email;
  if (tooMany(key)) return fail(res, 429, 'Trop de tentatives. Réessaie dans 15 minutes.');
  const u = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!u || !u.active || !A.verifyPassword(pw, u.password_hash)) {
    noteFail(key);
    audit(req, 'auth.login_failed', { entity: 'user', entityId: u ? u.id : null, summary: `Échec de connexion pour ${email}` });
    return fail(res, 401, u && !u.active ? 'Ce compte est désactivé.' : 'E-mail ou mot de passe incorrect.');
  }
  loginFails.delete(key);
  db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(now(), u.id);
  const pu = A.publicUser(u);
  const { token, exp } = A.createSession(u.id, req); A.setCookie(res, token, exp);
  audit(req, 'auth.login', { entity: 'user', entityId: u.id, summary: 'Connexion', user: pu });
  res.json({ user: pu });
});

api.post('/logout', (req, res) => {
  if (req.sessionHash) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.sessionHash);
  if (req.user) audit(req, 'auth.logout', { entity: 'user', entityId: req.user.id, summary: 'Déconnexion' });
  res.clearCookie(A.COOKIE, { path: '/' });
  res.json({ ok: true });
});

// Tout ce qui suit exige une session
api.use(A.requireAuth);

api.post('/me/password', (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!A.verifyPassword(String(req.body.current || ''), u.password_hash)) return fail(res, 400, 'Mot de passe actuel incorrect.');
  const next = String(req.body.next || '');
  if (next.length < 8) return fail(res, 400, 'Le nouveau mot de passe doit contenir au moins 8 caractères.');
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(A.hashPassword(next), u.id);
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').run(u.id, req.sessionHash);
  audit(req, 'user.password', { entity: 'user', entityId: u.id, summary: 'Mot de passe modifié' });
  res.json({ ok: true });
});

// ---------- chargement initial ----------
api.get('/bootstrap', (req, res) => {
  res.json({
    me: req.user,
    company: getCompany(),
    persons: db.prepare('SELECT * FROM persons ORDER BY nom COLLATE NOCASE').all().map(personOut),
    drafts: db.prepare('SELECT * FROM drafts').all().map(r => ({ id: r.person_id, personId: r.person_id, periode: r.periode, data: json(r.data, {}),
                                                              majLe: r.updated_at, updatedBy: userName(r.updated_by) })),
    bulletins: db.prepare('SELECT b.*, u.name AS emis_par_name FROM bulletins b LEFT JOIN users u ON u.id = b.emis_par ORDER BY b.emis_le DESC').all().map(r => bulletinOut(r)),
    admins: db.prepare("SELECT id, name FROM users WHERE role = 'admin' AND active = 1 ORDER BY name").all(),
    permissionsCatalog: A.PERMISSIONS,
    mailConfigured
  });
});

// ---------- entreprise ----------
api.put('/company', A.requirePerm('company'), (req, res) => {
  const b = req.body || {};
  const fields = {}; ['emp_nom','emp_adresse','emp_tel','emp_mail','emp_rccm','emp_ncc','emp_cnps'].forEach(k => fields[k] = str(b.fields && b.fields[k], 200));
  const extras = (Array.isArray(b.extras) ? b.extras : []).slice(0, 12).map(x => ({ l: str(x.l, 80), v: str(x.v, 200) })).filter(x => x.l || x.v);
  const params = {}; Object.entries(b.params || {}).forEach(([k, v]) => { if (/^p_[a-z_]+$/.test(k) && isFinite(parseFloat(v))) params[k] = parseFloat(v); });
  let logo = null;
  if (typeof b.logo === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(b.logo)) { if (b.logo.length > 400000) return fail(res, 400, 'Logo trop lourd (300 Ko max).'); logo = b.logo; }
  const data = { fields, extras, params, logo };
  const prev = getCompany();
  db.prepare(`INSERT INTO company(id,data,updated_at,updated_by) VALUES (1,?,?,?)
              ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, updated_by = excluded.updated_by`)
    .run(JSON.stringify(data), now(), req.user.id);
  const changed = [];
  if (prev) {
    Object.keys(fields).forEach(k => { if ((prev.fields || {})[k] !== fields[k]) changed.push(k.replace('emp_', '')); });
    Object.keys(params).forEach(k => { if ((prev.params || {})[k] !== params[k]) changed.push(k); });
    if (JSON.stringify(prev.extras || []) !== JSON.stringify(extras)) changed.push('éléments complémentaires');
    if ((prev.logo || null) !== logo) changed.push('logo');
  }
  audit(req, 'company.update', { entity: 'company', entityId: 1, summary: changed.length ? 'Modifié : ' + changed.join(', ') : 'Informations enregistrées' });
  res.json({ company: getCompany() });
});

// ---------- personnel ----------
api.post('/persons', (req, res) => {
  const p = cleanPerson(req.body || {}); const err = validatePerson(p); if (err) return fail(res, 400, err);
  if (!p.fields.sal_matricule) p.fields.sal_matricule = nextMatricule(p.type);
  if (db.prepare('SELECT 1 FROM persons WHERE matricule = ?').get(p.fields.sal_matricule)) return fail(res, 409, 'Ce matricule est déjà utilisé.');
  const id = newId(), t = now();
  db.prepare('INSERT INTO persons(id,type,matricule,nom,data,created_at,created_by,updated_at,updated_by) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(id, p.type, p.fields.sal_matricule, p.fields.sal_nom, JSON.stringify({ fields: p.fields, lists: p.lists }), t, req.user.id, t, req.user.id);
  audit(req, 'person.create', { entity: 'person', entityId: id, summary: `${p.fields.sal_nom} (${p.fields.sal_matricule}) — ${p.type === 'stagiaire' ? 'stagiaire' : 'salarié'}` });
  res.json({ person: personOut(db.prepare('SELECT * FROM persons WHERE id = ?').get(id)) });
});

api.put('/persons/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM persons WHERE id = ?').get(req.params.id); if (!row) return fail(res, 404, 'Fiche introuvable.');
  const p = cleanPerson(req.body || {}); const err = validatePerson(p); if (err) return fail(res, 400, err);
  if (!p.fields.sal_matricule) p.fields.sal_matricule = row.matricule || nextMatricule(p.type);
  if (db.prepare('SELECT 1 FROM persons WHERE matricule = ? AND id <> ?').get(p.fields.sal_matricule, row.id)) return fail(res, 409, 'Ce matricule est déjà utilisé.');
  const before = json(row.data, {}).fields || {};
  db.prepare('UPDATE persons SET type=?, matricule=?, nom=?, data=?, updated_at=?, updated_by=? WHERE id=?')
    .run(p.type, p.fields.sal_matricule, p.fields.sal_nom, JSON.stringify({ fields: p.fields, lists: p.lists }), now(), req.user.id, row.id);
  const changed = Object.keys(p.fields).filter(k => (before[k] || '') !== (p.fields[k] || ''));
  const st = before.statut !== p.fields.statut ? ` · statut ${before.statut || 'Actif'} → ${p.fields.statut}` : '';
  audit(req, 'person.update', { entity: 'person', entityId: row.id, summary: `${p.fields.sal_nom} (${p.fields.sal_matricule})${st}`, details: { champs: changed } });
  res.json({ person: personOut(db.prepare('SELECT * FROM persons WHERE id = ?').get(row.id)) });
});

api.delete('/persons/:id', A.requirePerm('persons_delete'), (req, res) => {
  const row = db.prepare('SELECT * FROM persons WHERE id = ?').get(req.params.id); if (!row) return fail(res, 404, 'Fiche introuvable.');
  db.prepare('DELETE FROM persons WHERE id = ?').run(row.id);
  audit(req, 'person.delete', { entity: 'person', entityId: row.id, summary: `${row.nom} (${row.matricule})` });
  res.json({ ok: true });
});

api.post('/persons/import', (req, res) => {
  const items = Array.isArray(req.body.items) ? req.body.items.slice(0, 2000) : [];
  if (!items.length) return fail(res, 400, 'Aucune ligne à importer.');
  let created = 0, updated = 0; const errors = [];
  tx(() => {
    const assigned = [];
    items.forEach((it, i) => {
      const p = cleanPerson(it); const err = validatePerson(p);
      if (err && !/fin du contrat/.test(err)) { errors.push({ index: i, error: err }); return; }
      const t = now();
      const ex = it.id ? db.prepare('SELECT * FROM persons WHERE id = ?').get(it.id)
               : (p.fields.sal_matricule ? db.prepare('SELECT * FROM persons WHERE matricule = ?').get(p.fields.sal_matricule) : null);
      if (ex) {
        db.prepare('UPDATE persons SET type=?, matricule=?, nom=?, data=?, updated_at=?, updated_by=? WHERE id=?')
          .run(p.type, p.fields.sal_matricule || ex.matricule, p.fields.sal_nom, JSON.stringify({ fields: p.fields, lists: p.lists }), t, req.user.id, ex.id);
        updated++;
      } else {
        if (!p.fields.sal_matricule) { p.fields.sal_matricule = nextMatricule(p.type, assigned); }
        assigned.push(p.fields.sal_matricule);
        db.prepare('INSERT INTO persons(id,type,matricule,nom,data,created_at,created_by,updated_at,updated_by) VALUES (?,?,?,?,?,?,?,?,?)')
          .run(newId(), p.type, p.fields.sal_matricule, p.fields.sal_nom, JSON.stringify({ fields: p.fields, lists: p.lists }), t, req.user.id, t, req.user.id);
        created++;
      }
    });
  });
  audit(req, 'person.import', { entity: 'person', summary: `Import Excel « ${str(req.body.fileName, 120)} » : ${created} créée(s), ${updated} mise(s) à jour${errors.length ? ', ' + errors.length + ' rejetée(s)' : ''}` });
  res.json({ created, updated, errors });
});

// ---------- brouillons ----------
api.put('/drafts/:personId', (req, res) => {
  if (!db.prepare('SELECT 1 FROM persons WHERE id = ?').get(req.params.personId)) return fail(res, 404, 'Fiche introuvable.');
  const d = req.body.data || {};
  const data = { lists: { comp: cleanList(d.lists && d.lists.comp), ind: cleanList(d.lists && d.lists.ind), stg: cleanList(d.lists && d.lists.stg), imp: cleanList(d.lists && d.lists.imp) },
                 m: Object.fromEntries(Object.entries(d.m || {}).slice(0, 30).map(([k, v]) => [str(k, 30), str(v, 120)])),
                 p: { base: str(d.p && d.p.base, 20) } };
  const periode = isPeriode(data.m.per_mois) ? data.m.per_mois : null;
  db.prepare(`INSERT INTO drafts(person_id,periode,data,updated_at,updated_by) VALUES (?,?,?,?,?)
              ON CONFLICT(person_id) DO UPDATE SET periode=excluded.periode, data=excluded.data, updated_at=excluded.updated_at, updated_by=excluded.updated_by`)
    .run(req.params.personId, periode, JSON.stringify(data), now(), req.user.id);
  res.json({ ok: true });
});
api.delete('/drafts/:personId', (req, res) => { db.prepare('DELETE FROM drafts WHERE person_id = ?').run(req.params.personId); res.json({ ok: true }); });

// ---------- bulletins ----------
api.get('/bulletins/:id', (req, res) => {
  const row = db.prepare('SELECT b.*, u.name AS emis_par_name FROM bulletins b LEFT JOIN users u ON u.id = b.emis_par WHERE b.id = ?').get(req.params.id);
  if (!row) return fail(res, 404, 'Bulletin introuvable.');
  res.json({ bulletin: bulletinOut(row, true) });
});

api.post('/bulletins', (req, res) => {
  const prow = db.prepare('SELECT * FROM persons WHERE id = ?').get(req.body.personId); if (!prow) return fail(res, 404, 'Fiche introuvable.');
  const person = personOut(prow), d = req.body.data || {};
  const m = Object.fromEntries(Object.entries(d.m || {}).slice(0, 30).map(([k, v]) => [str(k, 30), str(v, 120)]));
  if (!isPeriode(m.per_mois)) return fail(res, 400, 'Mois de paie invalide.');
  const minD = person.type === 'stagiaire' ? person.fields.stg_debut : person.fields.sal_embauche;
  if (minD && m.per_mois < minD.slice(0, 7)) return fail(res, 400, person.type === 'stagiaire' ? 'Le mois de paie précède le début du stage.' : "Le mois de paie précède la date d'embauche.");
  const co = getCompany() || {};
  const p = Object.assign({}, person.fields);
  if (person.type === 'salarie' && d.p && d.p.base !== undefined && d.p.base !== '') p.base = String(Math.max(0, parseFloat(d.p.base) || 0));
  const lists = person.type === 'stagiaire' ? { stg: cleanList(d.lists && d.lists.stg) }
              : { comp: cleanList(d.lists && d.lists.comp), ind: cleanList(d.lists && d.lists.ind), imp: cleanList(d.lists && d.lists.imp) };
  const snapshot = { type: person.type, p, lists, m, co: { fields: co.fields || {}, extras: co.extras || [], params: co.params || {} } };
  const r = compute(snapshot);
  const result = tx(() => {
    const already = db.prepare('SELECT id FROM bulletins WHERE person_id = ? AND periode = ?').get(person.id, m.per_mois);
    const seq = db.prepare("SELECT value FROM sequences WHERE name = 'bulletin'").get().value + 1;
    db.prepare("UPDATE sequences SET value = ? WHERE name = 'bulletin'").run(seq);
    const id = `GG-${person.type === 'stagiaire' ? 'BS' : 'BP'}-${m.per_mois.replace('-', '')}-${String(seq).padStart(5, '0')}`;
    db.prepare(`INSERT INTO bulletins(id,seq,type,periode,person_id,nom,matricule,brut,net,cnps_sal,cnps_pat,impots_sal,impots_pat,snapshot,emis_le,emis_par)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(id, seq, person.type, m.per_mois, person.id, person.nom, person.matricule, r.brut, r.net, r.cnpsSal, r.cnpsPat, r.impotsSal, r.impotsPat,
           JSON.stringify(snapshot), now(), req.user.id);
    db.prepare('DELETE FROM drafts WHERE person_id = ?').run(person.id);
    if (person.type === 'salarie' && !already) {
      const fields = Object.assign({}, person.fields, { cg_ant: String(r.cgSolde) });
      db.prepare('UPDATE persons SET data = ? WHERE id = ?').run(JSON.stringify({ fields, lists: person.lists }), person.id);
    }
    return { id, already: already ? already.id : null };
  });
  audit(req, 'bulletin.issue', { entity: 'bulletin', entityId: result.id,
    summary: `${result.id} — ${person.nom}, ${moisLib(m.per_mois)}, net ${fmt(r.net)} FCFA${result.already ? ' (déjà un bulletin : ' + result.already + ')' : ''}` });
  const row = db.prepare('SELECT b.*, u.name AS emis_par_name FROM bulletins b LEFT JOIN users u ON u.id = b.emis_par WHERE b.id = ?').get(result.id);
  res.json({ bulletin: bulletinOut(row, true) });
});

function deleteBulletin(req, row, how) {
  db.prepare('DELETE FROM bulletins WHERE id = ?').run(row.id);
  audit(req, 'bulletin.delete', { entity: 'bulletin', entityId: row.id, summary: `${row.id} — ${row.nom}, ${moisLib(row.periode)} · ${how}` });
}
api.delete('/bulletins/:id', A.requirePerm('delete_direct'), (req, res) => {
  const row = db.prepare('SELECT * FROM bulletins WHERE id = ?').get(req.params.id); if (!row) return fail(res, 404, 'Bulletin introuvable.');
  deleteBulletin(req, row, req.user.role === 'admin' ? 'suppression par un administrateur' : 'suppression directe (autorisation déléguée)');
  res.json({ ok: true });
});

// Demande de suppression avec code envoyé à un administrateur
api.post('/bulletins/:id/delete-requests', async (req, res) => {
  const row = db.prepare('SELECT * FROM bulletins WHERE id = ?').get(req.params.id); if (!row) return fail(res, 404, 'Bulletin introuvable.');
  const admin = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'admin' AND active = 1").get(parseInt(req.body.adminId, 10));
  if (!admin) return fail(res, 400, 'Choisis un administrateur.');
  const recent = db.prepare("SELECT COUNT(*) c FROM delete_requests WHERE requested_by = ? AND created_at > ?").get(req.user.id, new Date(Date.now() - 10 * 60e3).toISOString()).c;
  if (recent >= 5) return fail(res, 429, 'Trop de demandes récentes. Réessaie dans quelques minutes.');
  const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
  const exp = new Date(Date.now() + 15 * 60e3).toISOString();
  db.prepare("UPDATE delete_requests SET status = 'expired' WHERE bulletin_id = ? AND requested_by = ? AND status = 'pending'").run(row.id, req.user.id);
  const r = db.prepare('INSERT INTO delete_requests(bulletin_id,requested_by,admin_id,code_hash,created_at,expires_at) VALUES (?,?,?,?,?,?)')
    .run(row.id, req.user.id, admin.id, A.sha256(row.id + ':' + code), now(), exp);
  const text = `Bonjour ${admin.name},\n\n${req.user.name} (${req.user.email}) demande la suppression du bulletin ${row.id}\n` +
               `(${row.nom}, ${moisLib(row.periode)}, net ${fmt(row.net)} FCFA).\n\n` +
               `Si tu autorises cette suppression, communique-lui ce code : ${code}\n` +
               `Il est valable 15 minutes. Sinon, ignore simplement ce message.\n\n${process.env.APP_URL || ''}\n— Paie GENIUS GROUPS`;
  let mail;
  try { mail = await sendMail({ to: admin.email, subject: `Code d'autorisation — suppression du bulletin ${row.id}`, text }); }
  catch (e) { console.error('Envoi e-mail impossible :', e.message); return fail(res, 502, "L'e-mail n'a pas pu être envoyé. Vérifie la configuration SMTP."); }
  audit(req, 'bulletin.delete_request', { entity: 'bulletin', entityId: row.id, summary: `${row.id} — code envoyé à ${admin.name}` });
  res.json({ requestId: r.lastInsertRowid, admin: admin.name, expiresAt: exp, sent: mail.sent, dev: mail.dev });
});

api.post('/delete-requests/:rid/confirm', (req, res) => {
  const dr = db.prepare('SELECT * FROM delete_requests WHERE id = ?').get(parseInt(req.params.rid, 10));
  if (!dr || dr.requested_by !== req.user.id) return fail(res, 404, 'Demande introuvable.');
  if (dr.status !== 'pending') return fail(res, 400, 'Cette demande n\'est plus valable. Fais une nouvelle demande.');
  if (dr.expires_at < now()) { db.prepare("UPDATE delete_requests SET status='expired' WHERE id = ?").run(dr.id); return fail(res, 400, 'Code expiré. Fais une nouvelle demande.'); }
  const code = String(req.body.code || '').replace(/\D/g, '');
  const ok = code.length === 6 && crypto.timingSafeEqual(Buffer.from(A.sha256(dr.bulletin_id + ':' + code)), Buffer.from(dr.code_hash));
  if (!ok) {
    const attempts = dr.attempts + 1;
    db.prepare('UPDATE delete_requests SET attempts = ?, status = ? WHERE id = ?').run(attempts, attempts >= 5 ? 'blocked' : 'pending', dr.id);
    audit(req, 'bulletin.delete_code_failed', { entity: 'bulletin', entityId: dr.bulletin_id, summary: `Code erroné (${attempts}/5)` });
    return fail(res, 400, attempts >= 5 ? 'Trop de codes erronés : demande bloquée.' : `Code incorrect (${5 - attempts} essai(s) restant(s)).`);
  }
  const row = db.prepare('SELECT * FROM bulletins WHERE id = ?').get(dr.bulletin_id);
  db.prepare("UPDATE delete_requests SET status='used', used_at=? WHERE id = ?").run(now(), dr.id);
  if (!row) return fail(res, 404, 'Bulletin déjà supprimé.');
  deleteBulletin(req, row, `autorisée par ${userName(dr.admin_id)} (code)`);
  res.json({ ok: true });
});

// ---------- statistiques et paiements ----------
const canFinance = (req, res, next) => (A.can(req.user, 'dashboard') || A.can(req.user, 'payments')) ? next() : fail(res, 403, 'Autorisation insuffisante.');
api.get('/stats', canFinance, (req, res) => {
  const months = db.prepare(`SELECT periode, COUNT(*) n, SUM(type='salarie') n_sal, SUM(type='stagiaire') n_stg,
      SUM(brut) brut, SUM(net) net, SUM(cnps_sal) cnps_sal, SUM(cnps_pat) cnps_pat, SUM(impots_sal) impots_sal, SUM(impots_pat) impots_pat
      FROM bulletins GROUP BY periode ORDER BY periode DESC`).all();
  const pays = db.prepare('SELECT * FROM payments').all();
  const byKey = {}; pays.forEach(p => byKey[p.periode + '|' + p.kind] = { amount: p.amount, paidAt: p.paid_at, reference: p.reference, note: p.note, updatedAt: p.updated_at, updatedBy: userName(p.updated_by) });
  const periodes = new Set(months.map(m => m.periode)); pays.forEach(p => periodes.add(p.periode));
  const out = [...periodes].sort().reverse().map(per => {
    const m = months.find(x => x.periode === per) || { n: 0, n_sal: 0, n_stg: 0, brut: 0, net: 0, cnps_sal: 0, cnps_pat: 0, impots_sal: 0, impots_pat: 0 };
    return { periode: per, n: m.n, nSal: m.n_sal || 0, nStg: m.n_stg || 0, brut: m.brut || 0, net: m.net || 0,
             cnpsSal: m.cnps_sal || 0, cnpsPat: m.cnps_pat || 0, impotsSal: m.impots_sal || 0, impotsPat: m.impots_pat || 0,
             paidCnps: byKey[per + '|cnps'] || null, paidImpots: byKey[per + '|impots'] || null };
  });
  res.json({ months: out });
});

api.put('/payments/:periode/:kind', A.requirePerm('payments'), (req, res) => {
  const { periode, kind } = req.params;
  if (!isPeriode(periode) || !['cnps','impots'].includes(kind)) return fail(res, 400, 'Paramètres invalides.');
  const amount = Math.max(0, Math.round(parseFloat(req.body.amount) || 0));
  const paidAt = /^\d{4}-\d{2}-\d{2}$/.test(req.body.paidAt || '') ? req.body.paidAt : null;
  db.prepare(`INSERT INTO payments(periode,kind,amount,paid_at,reference,note,updated_at,updated_by) VALUES (?,?,?,?,?,?,?,?)
              ON CONFLICT(periode,kind) DO UPDATE SET amount=excluded.amount, paid_at=excluded.paid_at, reference=excluded.reference, note=excluded.note,
              updated_at=excluded.updated_at, updated_by=excluded.updated_by`)
    .run(periode, kind, amount, paidAt, str(req.body.reference, 120), str(req.body.note, 300), now(), req.user.id);
  audit(req, 'payment.update', { entity: 'payment', entityId: periode + '/' + kind,
    summary: `${kind === 'cnps' ? 'CNPS' : 'Impôts'} ${moisLib(periode)} : ${fmt(amount)} FCFA payés${paidAt ? ' le ' + paidAt.split('-').reverse().join('/') : ''}${req.body.reference ? ' (réf. ' + str(req.body.reference, 120) + ')' : ''}` });
  res.json({ ok: true });
});
api.delete('/payments/:periode/:kind', A.requirePerm('payments'), (req, res) => {
  const r = db.prepare('DELETE FROM payments WHERE periode = ? AND kind = ?').run(req.params.periode, req.params.kind);
  if (r.changes) audit(req, 'payment.delete', { entity: 'payment', entityId: req.params.periode + '/' + req.params.kind, summary: `Paiement ${req.params.kind === 'cnps' ? 'CNPS' : 'impôts'} ${isPeriode(req.params.periode) ? moisLib(req.params.periode) : ''} annulé` });
  res.json({ ok: true });
});

// ---------- journal d'activité ----------
api.get('/audit', A.requirePerm('audit'), (req, res) => {
  const where = [], args = [];
  if (req.query.before) { where.push('id < ?'); args.push(parseInt(req.query.before, 10)); }
  if (req.query.user) { where.push('user_id = ?'); args.push(parseInt(req.query.user, 10)); }
  if (req.query.action) { where.push('action LIKE ?'); args.push(str(req.query.action, 40) + '%'); }
  if (req.query.q) { where.push('(summary LIKE ? OR entity_id LIKE ? OR user_name LIKE ?)'); const q = '%' + str(req.query.q, 80) + '%'; args.push(q, q, q); }
  if (req.query.from) { where.push('at >= ?'); args.push(str(req.query.from, 10)); }
  if (req.query.to) { where.push('at < ?'); args.push(str(req.query.to, 10) + 'T99'); }
  const limit = Math.min(200, parseInt(req.query.limit || '50', 10) || 50);
  const rows = db.prepare(`SELECT * FROM audit_log ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC LIMIT ${limit}`).all(...args);
  res.json({ entries: rows.map(r => ({ id: r.id, at: r.at, userId: r.user_id, userName: r.user_name, action: r.action, entity: r.entity, entityId: r.entity_id,
                                       summary: r.summary, details: json(r.details, null), ip: r.ip })),
             users: db.prepare('SELECT id, name FROM users ORDER BY name').all() });
});

// ---------- comptes (administrateurs) ----------
api.get('/users', A.requireAdmin, (req, res) => {
  res.json({ users: db.prepare('SELECT * FROM users ORDER BY role, name').all().map(A.publicUser), catalog: A.PERMISSIONS });
});
function cleanPerms(p) { return (Array.isArray(p) ? p : []).filter(x => A.PERMISSIONS[x]); }
api.post('/users', A.requireAdmin, (req, res) => {
  const name = str(req.body.name, 120), email = str(req.body.email, 200).toLowerCase(), pw = String(req.body.password || '');
  const role = req.body.role === 'admin' ? 'admin' : 'user';
  if (!name || !/^\S+@\S+\.\S+$/.test(email)) return fail(res, 400, 'Nom et e-mail valides requis.');
  if (pw.length < 8) return fail(res, 400, 'Le mot de passe doit contenir au moins 8 caractères.');
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) return fail(res, 409, 'Un compte existe déjà avec cet e-mail.');
  const perms = role === 'admin' ? [] : cleanPerms(req.body.permissions);
  const r = db.prepare('INSERT INTO users(name,email,password_hash,role,permissions,created_at,created_by) VALUES (?,?,?,?,?,?,?)')
    .run(name, email, A.hashPassword(pw), role, JSON.stringify(perms), now(), req.user.id);
  audit(req, 'user.create', { entity: 'user', entityId: r.lastInsertRowid, summary: `${name} (${email}) — ${role === 'admin' ? 'administrateur' : 'compte simple'}${perms.length ? ' · droits : ' + perms.map(p => A.PERMISSIONS[p]).join(', ') : ''}` });
  res.json({ user: A.publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(r.lastInsertRowid)) });
});
api.put('/users/:id', A.requireAdmin, (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(parseInt(req.params.id, 10)); if (!u) return fail(res, 404, 'Compte introuvable.');
  const b = req.body || {};
  const name = b.name != null ? str(b.name, 120) : u.name;
  const email = b.email != null ? str(b.email, 200).toLowerCase() : u.email;
  const role = b.role ? (b.role === 'admin' ? 'admin' : 'user') : u.role;
  const active = b.active != null ? (b.active ? 1 : 0) : u.active;
  const perms = role === 'admin' ? [] : (b.permissions ? cleanPerms(b.permissions) : json(u.permissions, []));
  if (!name || !/^\S+@\S+\.\S+$/.test(email)) return fail(res, 400, 'Nom et e-mail valides requis.');
  if (db.prepare('SELECT 1 FROM users WHERE email = ? AND id <> ?').get(email, u.id)) return fail(res, 409, 'Un compte existe déjà avec cet e-mail.');
  if (u.role === 'admin' && (role !== 'admin' || !active)) {
    const others = db.prepare("SELECT COUNT(*) c FROM users WHERE role='admin' AND active=1 AND id <> ?").get(u.id).c;
    if (!others) return fail(res, 400, 'Il doit rester au moins un administrateur actif.');
  }
  if (b.password) { if (String(b.password).length < 8) return fail(res, 400, 'Le mot de passe doit contenir au moins 8 caractères.'); }
  db.prepare('UPDATE users SET name=?, email=?, role=?, active=?, permissions=? WHERE id=?').run(name, email, role, active, JSON.stringify(perms), u.id);
  if (b.password) { db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(A.hashPassword(String(b.password)), u.id); db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id); }
  if (!active) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);
  const ch = [];
  if (name !== u.name) ch.push('nom'); if (email !== u.email) ch.push('e-mail');
  if (role !== u.role) ch.push(role === 'admin' ? 'promu administrateur' : 'passé en compte simple');
  if (active !== u.active) ch.push(active ? 'réactivé' : 'désactivé');
  if (JSON.stringify(perms) !== JSON.stringify(json(u.permissions, []))) ch.push('droits : ' + (perms.length ? perms.map(p => A.PERMISSIONS[p]).join(', ') : 'aucun'));
  if (b.password) ch.push('mot de passe réinitialisé');
  audit(req, 'user.update', { entity: 'user', entityId: u.id, summary: `${name} — ${ch.join(' · ') || 'aucun changement'}` });
  res.json({ user: A.publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(u.id)) });
});

// ---------- reprise de l'ancienne version ----------
api.post('/admin/import-legacy', A.requireAdmin, (req, res) => {
  let rep;
  try { rep = require('./legacy').importLegacy(req.body.data, req.user.id, { overwriteCompany: !!req.body.overwriteCompany }); }
  catch (e) { return fail(res, e.status || 500, e.message); }
  audit(req, 'admin.import_legacy', { summary: `Reprise de l'ancienne version : ${rep.personsCreated} fiche(s), ${rep.bulletinsCreated} bulletin(s)${rep.company ? ', entreprise' : ''}`, details: rep });
  res.json(rep);
});

// ---------- sauvegarde ----------
api.get('/admin/backup', A.requireAdmin, (req, res) => {
  const file = path.join(os.tmpdir(), `paie-backup-${Date.now()}.db`);
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  audit(req, 'admin.backup', { summary: 'Sauvegarde de la base téléchargée' });
  res.download(file, `paie-genius-${new Date().toISOString().slice(0, 10)}.db`, () => fs.unlink(file, () => {}));
});

module.exports = api;
