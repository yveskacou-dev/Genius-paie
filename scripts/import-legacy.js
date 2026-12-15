#!/usr/bin/env node
'use strict';
/*
 * Reprise en ligne de commande :  node scripts/import-legacy.js reprise-paie-genius.json
 * (à lancer une fois le compte administrateur créé ; l'import est rattaché au premier admin)
 */
try { require('node:fs').existsSync('.env') && process.loadEnvFile('.env'); } catch (_) {}
const fs = require('node:fs');
const { db } = require('../src/db');
const { importLegacy } = require('../src/legacy');
const { audit } = require('../src/audit');

const file = process.argv[2];
if (!file) { console.error('Usage : node scripts/import-legacy.js <fichier.json>'); process.exit(1); }
const admin = db.prepare("SELECT id, name FROM users WHERE role = 'admin' AND active = 1 ORDER BY id LIMIT 1").get();
if (!admin) { console.error("Crée d'abord le compte administrateur (ouvre l'application une première fois)."); process.exit(1); }
const rep = importLegacy(JSON.parse(fs.readFileSync(file, 'utf8')), admin.id, { overwriteCompany: process.argv.includes('--entreprise') });
audit(null, 'admin.import_legacy', { user: admin, summary: `Reprise (ligne de commande) : ${rep.personsCreated} fiche(s), ${rep.bulletinsCreated} bulletin(s)`, details: rep });
console.log(`Entreprise : ${rep.company ? 'reprise' : 'conservée'}`);
console.log(`Personnel : ${rep.personsCreated} créée(s), ${rep.personsSkipped} déjà présente(s)`);
console.log(`Bulletins : ${rep.bulletinsCreated} repris, ${rep.bulletinsSkipped} déjà présent(s)`);
rep.notes.forEach(n => console.log(' - ' + n));
