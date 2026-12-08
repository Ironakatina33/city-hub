# City Assist — V1
Le site est servi par City Hub à /assist/. La version publique ne contient que 52 intitulés de fiches fictives à documenter. Les modifications de démonstration sont en mémoire et ne sont pas sauvegardées. Aucun code article, température de four ni procédure propre au magasin n'est fourni par défaut.

## Activer le mode partagé (Cloudflare)
Depuis ce dossier, avec Node et un compte Cloudflare autorisé :
1. `npx wrangler login`
2. `npx wrangler d1 create city-assist` ; recopier le binding DB, database_name et database_id donnés par Wrangler dans wrangler.toml.
3. `npx wrangler d1 execute city-assist --remote --file=schema.sql`
4. `npx wrangler secret put TEAM_CODE`, puis MANAGER_CODE et SESSION_SECRET. Choisir deux codes d'accès distincts et aléatoires de 12 caractères minimum (idéalement 20+) et une clé de session aléatoire de 32 caractères minimum. Ne pas les mettre dans GitHub.
5. Décommenter la route dans wrangler.toml et exécuter `npx wrangler deploy`. Vérifier que la route /assist/api/* est effectivement desservie par ce Worker et non le Worker City Hub.
6. Ouvrir https://city-ornano.fr/assist/ ; la connexion doit remplacer le mode démo. Se connecter avec le code gestionnaire. Les 52 sujets de départ sont créés comme brouillons.
7. Vérifier depuis un navigateur privé qu'aucune fiche interne n'est accessible sans code et que le rôle équipe ne peut pas modifier. Vérifier aussi la déconnexion et la persistance depuis un second appareil avant de documenter des informations réelles.

Les données sont dans D1, pas dans GitHub. Les codes d'accès sont des secrets serveur. Sessions signées, 12 h, cookie HttpOnly/Secure/SameSite Strict ; limite de tentatives de connexion par IP. Les codes sont partagés (pas de comptes individuels ni attribution fiable). Pour une utilisation officielle, obtenir l'accord du magasin et préférer à terme un accès nominatif via un système d'identité géré. Les données clients, mots de passe, codes de sécurité, informations confidentielles et photos d'écrans contenant de telles données sont interdits. Les codes article ne sont pas des codes d'accès.

Limites : 850 Ko pour l'ensemble de la documentation JSON ; photos à compresser (350 Ko max par fichier). 25 versions globales récentes, restauration en brouillon. Export JSON gestionnaire. Pas de cache hors ligne des fiches internes ni de stockage local du contenu interne. Les favoris et consultations récentes sont locaux. Les checklists sont temporaires. Pas de suppression dans cette version : repasser une fiche en brouillon la masque à l'équipe. Les guides sont validés manuellement. Aucun assistant IA ne génère des consignes.
