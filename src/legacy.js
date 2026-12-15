'use strict';
/*
 * Reprise des données de l'ancienne version (artifact claude.ai) :
 * entreprise, fiches du personnel et bulletins émis, avec leurs numéros d'origine.
 * L'import est idempotent : relancé, il ne crée pas de doublons.
 */
const { db, tx, now, json } = require('./db');
const { compute } = require('../public/js/calc.js');

const s = (v, max = 200) => (v == null ? '' : String(v)).slice(0, max);
const cleanList = a => (Array.isArray(a) ? a : []).slice(0, 30).map(x => {
  const o = { l: s(x && x.l, 120), m: Math.max(0, Math.round(parseFloat(x && x.m) || 0)) };
  if (x && x.part === 'pat') o.part = 'pat';
  return o;
});

function importLegacy(data, userId, { overwriteCompany = false } = {}) {
  if (!data || data.format !== 'genius-paie-artifact') throw Object.assign(new Error("Fichier non reconnu : ce n'est pas un export de l'ancienne version."), { status: 400 });
  const rep = { company: false, personsCreated: 0, personsSkipped: 0, bulletinsCreated: 0, bulletinsSkipped: 0, notes: [] };
  tx(() => {
    // Entreprise
    const hasCo = db.prepare('SELECT 1 FROM company WHERE id = 1').get();
    if (data.company && (!hasCo || overwriteCompany)) {
      const c = data.company, fields = {};
      ['emp_nom','emp_adresse','emp_tel','emp_mail','emp_rccm','emp_ncc','emp_cnps'].forEach(k => fields[k] = s(c.fields && c.fields[k]));
      const params = {}; Object.entries(c.params || {}).forEach(([k, v]) => { if (/^p_[a-z_]+$/.test(k) && isFinite(+v)) params[k] = +v; });
      const logo = typeof c.logo === 'string' && /^data:image\//.test(c.logo) && c.logo.length < 400000 ? c.logo : null;
      db.prepare(`INSERT INTO company(id,data,updated_at,updated_by) VALUES (1,?,?,?)
                  ON CONFLICT(id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at, updated_by=excluded.updated_by`)
        .run(JSON.stringify({ fields, extras: (c.extras || []).map(x => ({ l: s(x.l, 80), v: s(x.v) })), params, logo }), now(), userId);
      rep.company = true;
    }
    // Personnel (on garde les identifiants d'origine pour relier les bulletins)
    const usedMat = new Set(db.prepare('SELECT matricule FROM persons').all().map(r => r.matricule));
    const idMap = {}; // identifiant dans le fichier -> identifiant en base (fusion des doublons)
    (data.persons || []).forEach(p => {
      if (!p || !p.id) return;
      if (db.prepare('SELECT 1 FROM persons WHERE id = ?').get(p.id)) { idMap[p.id] = p.id; rep.personsSkipped++; return; }
      const mf = p.fields && p.fields.sal_matricule ? String(p.fields.sal_matricule) : '';
      const same = mf ? db.prepare('SELECT id, nom FROM persons WHERE matricule = ?').get(mf) : null;
      if (same && String(same.nom).trim().toLowerCase() === String(p.fields.sal_nom || '').trim().toLowerCase()) {
        idMap[p.id] = same.id; rep.personsSkipped++; return; // même personne déjà présente
      }
      const type = p.type === 'stagiaire' ? 'stagiaire' : 'salarie';
      const fields = {}; Object.entries(p.fields || {}).forEach(([k, v]) => { if (/^[a-z_]+$/.test(k)) fields[k] = s(v); });
      if (!fields.sal_nom) { rep.notes.push(`Fiche ${p.id} ignorée : nom manquant`); return; }
      if (!['Actif','Suspendu','Départ'].includes(fields.statut)) fields.statut = 'Actif';
      let mat = fields.sal_matricule || ('ANC-' + p.id.slice(0, 6).toUpperCase());
      if (usedMat.has(mat)) { let i = 2; while (usedMat.has(mat + '-' + i)) i++; rep.notes.push(`${fields.sal_nom} : matricule ${mat} déjà pris, remplacé par ${mat}-${i}`); mat = mat + '-' + i; }
      fields.sal_matricule = mat; usedMat.add(mat);
      const L = p.lists || {};
      const lists = type === 'stagiaire' ? { stg: cleanList(L.stg) } : { comp: cleanList(L.comp), ind: cleanList(L.ind) };
      const t = p.majLe && !isNaN(Date.parse(p.majLe)) ? new Date(p.majLe).toISOString() : now();
      db.prepare('INSERT INTO persons(id,type,matricule,nom,data,created_at,created_by,updated_at,updated_by) VALUES (?,?,?,?,?,?,?,?,?)')
        .run(p.id, type, mat, fields.sal_nom.trim(), JSON.stringify({ fields, lists }), t, userId, t, userId);
      rep.personsCreated++;
      idMap[p.id] = p.id;
    });
    // Bulletins émis (numéro, date et contenu d'origine)
    let maxSeq = 0;
    (data.bulletins || []).forEach(b => {
      if (!b || !b.id || !b.snapshot) return;
      maxSeq = Math.max(maxSeq, parseInt(b.seq, 10) || 0);
      let bid = s(b.id, 40), seq = parseInt(b.seq, 10) || null;
      const ex = db.prepare('SELECT id, emis_le, nom FROM bulletins WHERE id = ?').get(bid);
      if (ex && ex.emis_le === b.emisLe) { rep.bulletinsSkipped++; return; } // déjà repris
      if (ex) {
        // Même numéro émis par deux versions différentes (en ligne et sur un poste) : on garde les deux
        let i = 2; while (db.prepare('SELECT 1 FROM bulletins WHERE id = ?').get(bid + '-' + i)) i++;
        if (db.prepare('SELECT 1 FROM bulletins WHERE id = ? AND emis_le = ?').get(bid + '-' + (i - 1), b.emisLe)) { rep.bulletinsSkipped++; return; }
        rep.notes.push(`${bid} existe déjà (autre bulletin) : celui-ci est repris sous le n° ${bid}-${i}`);
        bid = bid + '-' + i; seq = null;
      }
      if (seq && db.prepare('SELECT 1 FROM bulletins WHERE seq = ?').get(seq)) seq = null;
      if (!seq) { seq = db.prepare("SELECT MAX(value, IFNULL((SELECT MAX(seq) FROM bulletins),0)) v FROM sequences WHERE name='bulletin'").get().v + 1; db.prepare("UPDATE sequences SET value = ? WHERE name = 'bulletin'").run(seq); }
      const sn = b.snapshot;
      const snap = { type: sn.type || b.type || 'salarie', p: sn.p || {}, lists: {}, m: Object.assign({}, sn.m || {}), co: sn.co || {} };
      Object.entries(sn.lists || {}).forEach(([k, v]) => snap.lists[k] = cleanList(v));
      if (snap.m.heures === undefined) snap.m.heures = '173.33';
      let r = compute(snap);
      if (Math.abs(r.net - (+b.net || 0)) > 1) {
        // Bulletin émis avec l'ancienne règle (CNPS sur le brut imposable) : on la fige dans le bulletin
        const old = compute(Object.assign({}, snap, { regle: 'assiette-bi' }));
        if (Math.abs(old.net - (+b.net || 0)) <= 1) { snap.regle = 'assiette-bi'; r = old; }
      }
      db.prepare(`INSERT INTO bulletins(id,seq,type,periode,person_id,nom,matricule,brut,net,cnps_sal,cnps_pat,impots_sal,impots_pat,snapshot,emis_le,emis_par)
                  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL)`)
        .run(bid, seq, snap.type, s(b.periode, 7), (b.personId && idMap[b.personId]) || b.personId || null, s(b.nom || (snap.p.sal_nom || '')).trim(),
             s(b.matricule || snap.p.sal_matricule || ''), r.brut, r.net, r.cnpsSal, r.cnpsPat, r.impotsSal, r.impotsPat,
             JSON.stringify(snap), b.emisLe || now());
      if (Math.abs(r.net - (+b.net || 0)) > 1) rep.notes.push(`${bid} : net recalculé ${r.net} (ancienne version : ${b.net})`);
      rep.bulletinsCreated++;
    });
    // La numérotation continue après le plus grand numéro repris
    const cur = db.prepare("SELECT value FROM sequences WHERE name = 'bulletin'").get().value;
    if (maxSeq > cur) db.prepare("UPDATE sequences SET value = ? WHERE name = 'bulletin'").run(maxSeq);
  });
  return rep;
}
module.exports = { importLegacy };
