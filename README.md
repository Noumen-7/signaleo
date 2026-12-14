# Signal'eo

Plateforme web de signalement **anonyme** du harcèlement scolaire.  
Stack : **Next.js** · **NestJS** · **Prisma** · **PostgreSQL**.

```
signaleo/
  apps/api/     API NestJS (port 3001)
  apps/web/     Interface Next.js (port 3000)
  .env          Configuration locale (ne pas committer)
```

## Prérequis

- Node.js ≥ 20
- PostgreSQL accessible sur `localhost:5432`

## Lancement

```powershell
# À la racine du projet
# Config : Copy-Item .env.example .env  puis adapter DATABASE_URL, secrets…
npm install
npm run db:deploy
npm run db:seed
npm run dev
```

- Web : http://localhost:3000  
- API : http://localhost:3001  

## Comptes initiaux (seed)

| Rôle | E-mail | Mot de passe |
|------|--------|--------------|
| Responsable | `responsable@ecole.local` | `SignalEo2026!` |
| Administrateur | `nomena7nomcdi@gmail.com` | `hesoyam` |

Connexion sur `/responsable/login` : **e-mail + mot de passe** (minimum 12 caractères).

**Comptes :** inscription uniquement sur `/responsable/login` (déconnecté). Une fois connecté, on ne crée plus de compte. L’**admin** valide / désactive / réactive avec confirmation — **sans voir le mot de passe**. Admin et responsable voient les dossiers.

## Fonctionnalités

- Dépôt anonyme (sans compte) et code de suivi unique  
- Suivi + messagerie (élève ou parent via le même code)  
- **Comptes parents** : l’admin génère un code d’invitation (usage unique, valable jusqu’à la fin de l’année scolaire) ; le parent crée son compte avec ce code. L’origine « Parent » est déterminée côté serveur depuis la session parent — un élève ne peut plus se faire passer pour un parent. Le personnel voit « Parent vérifié · Parent #XXXX » ; l’identité réelle n’est accessible qu’à l’admin (mot de passe + audit `REVEAL_PARENT_IDENTITY`). Un parent peut déposer, suivre ses signalements et rattacher celui de son enfant via le code de suivi.
- **Notifications parent** : temps réel in-app (SSE) dès qu’un message ou un changement de statut arrive ; Web Push système si HTTPS/localhost + permission (clés `VAPID_*`). Sur `http://IP-LAN`, seul le toast in-app fonctionne.
- **PWA installable** : `manifest.webmanifest` + service worker ; sur Android Chrome, « Installer l’app » / Ajouter à l’écran d’accueil. Toujours le même code web (facile à faire évoluer en V2).
- **HTTPS rapide (dev)** : l’API passe par le proxy Next `/backend` (même origine). Tunnel : `npm run dev:tunnel` → URL `https://….loca.lt` (install PWA OK sur le téléphone ; 1re visite : page localtunnel, souvent mot de passe = IP publique du PC). Alt. Cloudflare : `npm run dev:tunnel:cf`. Alt. locale : `npm run dev:web:https`.
- Pièce jointe image optionnelle (JPEG / PNG / WebP, max. 10 Mo)  
- Responsable : dossiers, filtres, urgents, traitement, notes
- Admin technique : validation / désactivation des comptes (avec confirmation) + journal d’audit (aucun dossier)
- Chiffrement des contenus sensibles ; session personnel jusqu’à déconnexion ou expiration du jeton (8 h)  

## Pages

| URL | Description |
|-----|-------------|
| `/` | Accueil |
| `/deposer` | Formulaire de signalement |
| `/suivi` | Suivi par code |
| `/responsable/login` | Connexion |
| `/responsable` | Tableau de bord (responsable) |
| `/responsable/[id]` | Détail d’un dossier |
| `/responsable/comptes` | Validation des comptes (admin uniquement) |
| `/responsable/parents` | Invitations et comptes parents (admin uniquement) |
| `/parent/login` | Connexion / création de compte parent (code d’invitation) |
| `/parent` | Espace parent : mes signalements, rattacher un dossier |

## Sécurité (production)

- Servir l’application en **HTTPS**  
- Ne pas journaliser les adresses IP  
- Ne jamais committer `.env`  
