# Paie GENIUS GROUPS · Skills Factory

Application web de gestion de la paie : fiches du personnel (salariés et stagiaires), bulletins numérotés conformes à la Côte d'Ivoire, historique, tableau de bord CNPS / impôts, comptes utilisateurs et journal d'activité.

- **Serveur** : Node.js 22 + Express
- **Base de données** : SQLite (module natif `node:sqlite`), créée automatiquement au premier démarrage — rien à installer
- **Interface** : HTML/CSS/JS sans framework, servie par le même serveur
- **E-mails** : SMTP (Postmark ou tout autre fournisseur) via Nodemailer

---

## 0. Sous Windows, sans ligne de commande

- **Lancer la paie.bat** : double-clic. La première fois, il installe ce qu'il faut (connexion Internet requise), puis démarre le serveur dans une fenêtre réduite et ouvre le générateur dans le navigateur. Si le générateur tourne déjà, il ouvre simplement le navigateur.
- **Creer le raccourci sur le Bureau.bat** : ajoute une icône « Paie GENIUS GROUPS » sur le Bureau, avec le logo.
- **Arreter la paie.bat** : arrête le serveur.

Node.js (version LTS, nodejs.org) doit être installé une fois sur le poste.

Dans **VS Code** : *Fichier › Ouvrir l'espace de travail* et choisis `genius-paie.code-workspace` (ou ouvre simplement le dossier). Lance l'application avec **F5** (configuration « Lancer la paie ») : le navigateur s'ouvre tout seul. Les tâches *Installer les dépendances* et *Démarrer la paie* sont dans *Terminal › Exécuter la tâche*.

## 1. Démarrage rapide (poste de développement)

```bash
cp .env.example .env        # puis ajuste les valeurs
npm install
npm start                   # http://localhost:3000
```

Node.js **22.13 ou plus récent** est requis (`node --version`).

Au premier lancement, l'application affiche l'écran **« Créer le compte administrateur »**. Ce premier compte crée ensuite les comptes des collaborateurs dans **Comptes**.

## 2. Mise en production (Docker / Coolify)

```bash
docker compose up -d --build
```

Avec **Coolify** : crée une ressource « Dockerfile » ou « Docker Compose » pointant sur le dépôt GitHub, puis :

1. Ajoute un **volume persistant** monté sur `/app/data` (c'est là que vit la base `paie.db`). Sans volume, les données sont perdues à chaque redéploiement.
2. Renseigne les variables d'environnement (voir ci-dessous), dont `COOKIE_SECURE=true` puisque l'application est servie en HTTPS.
3. Expose le port `3000` derrière ton domaine (ex. `paie.geniusgroups.ci`).

## 3. Variables d'environnement

| Variable | Rôle | Défaut |
|---|---|---|
| `PORT` | Port HTTP | `3000` |
| `DB_PATH` | Fichier SQLite | `./data/paie.db` |
| `APP_URL` | URL publique, citée dans les e-mails | — |
| `COOKIE_SECURE` | `true` en HTTPS | `false` |
| `SESSION_DAYS` | Durée d'une session | `14` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | Serveur d'envoi des e-mails | — |
| `MAIL_FROM` | Expéditeur des e-mails | `SMTP_USER` |

**Postmark** : `SMTP_HOST=smtp.postmarkapp.com`, `SMTP_PORT=587`, `SMTP_USER` et `SMTP_PASS` = le *Server API token*, `MAIL_FROM` = une adresse d'un domaine vérifié.

Sans SMTP, l'application fonctionne mais les codes d'autorisation sont **écrits dans les journaux du serveur** (`docker logs genius-paie`) au lieu d'être envoyés.

## 4. Comptes, rôles et droits

- **Administrateur** : accès à tout, y compris Comptes (création, désactivation, réinitialisation de mot de passe), Journal, Tableau de bord, Entreprise, paiements et suppression directe des bulletins.
- **Compte simple** : personnel (créer, modifier, importer), préparation et émission des bulletins, consultation des bulletins émis. L'entreprise est visible en lecture seule.

L'administrateur peut **déléguer** à un compte simple une ou plusieurs options qui lui sont réservées (Comptes › Modifier) :

| Droit | Donne accès à |
|---|---|
| Tableau de bord | Totaux mensuels brut, net, CNPS, impôts, graphe 6 mois |
| Paiements | Marquer les montants versés à la CNPS et aux impôts |
| Entreprise | Modifier les coordonnées, le logo et les paramètres CNPS |
| Journal | Consulter le journal d'activité |
| Suppression directe | Supprimer un bulletin sans code |
| Suppression de fiches | Supprimer une fiche du personnel |

La gestion des comptes reste réservée aux administrateurs. Un compte n'est jamais supprimé, seulement désactivé, pour que le journal reste lisible. Il reste toujours au moins un administrateur actif.

## 5. Suppression d'un bulletin avec code

1. Un compte simple clique sur **Supprimer** dans *Émis* et choisit un administrateur.
2. Le serveur génère un code à 6 chiffres, valable **15 minutes**, et l'envoie par e-mail à cet administrateur.
3. L'administrateur communique le code ; le collaborateur le saisit et le bulletin est supprimé.
4. Cinq codes erronés bloquent la demande. Chaque étape est inscrite au journal (demande, code erroné, suppression autorisée par X).

Le numéro d'un bulletin supprimé n'est jamais réattribué.

## 6. Journal d'activité

Chaque action est enregistrée avec son auteur, sa date et son détail : connexions et échecs de connexion, création / modification / suppression / import de fiches, émission et suppression de bulletins, modifications de l'entreprise, paiements, gestion des comptes, sauvegardes.

## 7. Calculs

Le calcul d'un bulletin est dans `public/js/calc.js`, partagé entre le navigateur et le serveur. À l'émission, **le serveur recalcule le bulletin** avec la fiche et les paramètres de l'entreprise enregistrés en base : les totaux stockés (brut, net, CNPS et impôts, parts salariale et patronale) ne dépendent pas du navigateur.

- Cotisations CNPS : assiette = **salaire brut total**, plafonnée uniquement si le brut la dépasse (retraite, PF / maternité, accident du travail).
- Impôts : assiette = **brut imposable** ; ITS et impôts supplémentaires saisis manuellement, chaque impôt supplémentaire étant classé en part salariale ou patronale.
- La CMU est comptée avec la CNPS dans les totaux.
- Les heures travaillées (ou heures de présence pour un stagiaire) sont saisies sur chaque bulletin.

Les taux et plafonds se règlent dans **Entreprise › Paramètres CNPS**. Fais-les valider par le cabinet comptable.

## 8. Sauvegardes

- Depuis l'application : **Comptes › Télécharger une sauvegarde** (copie cohérente de la base, même en cours d'utilisation).
- Côté serveur : copie du volume `/app/data`.

Pour restaurer : arrête l'application, remplace `paie.db` dans le volume par la sauvegarde, redémarre.

## 9. Reprendre les données de la version artifact

**Les données de l'ancienne version sont déjà incluses** dans `reprise-paie-genius.json` : 25 fiches du personnel (10 salariés, 15 stagiaires), les 18 bulletins émis en octobre 2026 avec leurs numéros d'origine, et les informations de l'entreprise. Elles sont chargées **automatiquement** à la création du compte administrateur, au premier démarrage. Pour démarrer sans elles, supprime ce fichier avant le premier lancement.

Les données d'essai de la page en ligne (2 fiches, 3 bulletins) sont conservées à part dans `scripts/reprise-page-en-ligne-essai.json`, au cas où.

Pour les recharger plus tard ou importer un autre export :

Le fichier **reprise-paie-genius.json** contient l'export de l'ancienne version : informations de l'entreprise, fiches du personnel et bulletins émis.

- **Depuis l'application** (administrateur) : *Comptes › Reprise de l'ancienne version*, choisis le fichier, puis *Importer*.
- **En ligne de commande** : `node scripts/import-legacy.js reprise-paie-genius.json` (ajoute `--entreprise` pour remplacer les informations de l'entreprise déjà saisies).

Les bulletins gardent leur numéro, leur date d'émission et leur contenu d'origine. Ceux émis avant le passage des cotisations CNPS au brut total conservent l'ancienne règle de calcul, pour rester identiques au document imprimé. La numérotation reprend après le dernier numéro importé. L'import peut être relancé sans créer de doublons.

### Bulletins émis depuis le fichier HTML sur un poste

Quand le générateur HTML est ouvert directement sur un ordinateur, il enregistre ses données dans le navigateur de ce poste. Pour les récupérer : ouvre `scripts/export-donnees-paie.html` dans le **même navigateur**, sur le même ordinateur, télécharge le fichier `reprise-paie-navigateur.json`, puis importe-le dans *Comptes › Reprise de l'ancienne version*.

La reprise fusionne les sources : une personne déjà présente (même matricule et même nom) n'est pas recréée, et si deux bulletins différents portent le même numéro, le second est repris avec le suffixe `-2` pour que rien ne soit perdu.

## 10. Organisation du code

```
server.js              Démarrage, en-têtes de sécurité, fichiers statiques
src/db.js              Connexion SQLite et schéma (migrations)
src/auth.js            Mots de passe (scrypt), sessions, rôles et droits
src/api.js             Routes /api (personnel, bulletins, paiements, comptes, journal…)
src/audit.js           Écriture du journal d'activité
src/mailer.js          Envoi des e-mails (SMTP)
src/legacy.js          Reprise des données de l'ancienne version
scripts/import-legacy.js  Reprise en ligne de commande
public/index.html      Interface
public/css/app.css     Styles (thème jour / nuit, mise en page A4 du bulletin)
public/js/calc.js      Calcul de paie partagé navigateur / serveur
public/js/app.js       Application (vues, formulaires, tableau de bord)
public/vendor/         SheetJS pour l'import / export Excel
```

## 11. Sécurité

- Mots de passe hachés avec scrypt, jamais stockés en clair.
- Session dans un cookie `HttpOnly`, `SameSite=Lax` et `Secure` en HTTPS. Seule une empreinte de la session est stockée en base.
- Limitation des tentatives de connexion (5 échecs par 15 minutes).
- Contrôle de l'origine des requêtes d'écriture et Content-Security-Policy stricte.
- Les droits sont vérifiés côté serveur pour chaque action, pas seulement dans l'interface.
