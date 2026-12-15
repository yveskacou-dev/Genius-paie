'use strict';
/*
 * Paie GENIUS GROUPS · Skills Factory
 * Serveur Express : API JSON (/api) + interface web (dossier public/).
 */
try { process.loadEnvFile && require('node:fs').existsSync('.env') && process.loadEnvFile('.env'); } catch (_) {}
const path = require('node:path');
const express = require('express');
const { loadUser } = require('./src/auth');
const api = require('./src/api');
require('./src/db');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // derrière Coolify / Traefik / Cloudflare

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
    "font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
  next();
});
app.use(express.json({ limit: '4mb' }));
app.use(loadUser);
app.use('/api', api);
app.use('/api', (req, res) => res.status(404).json({ error: 'Route inconnue.' }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h', index: 'index.html' }));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.use((err, req, res, _next) => {
  console.error(err);
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Données trop volumineuses.' });
  res.status(500).json({ error: 'Erreur serveur.' });
});

const PORT = parseInt(process.env.PORT || '3000', 10);
app.listen(PORT, () => console.log(`Paie GENIUS GROUPS — http://localhost:${PORT}`));
