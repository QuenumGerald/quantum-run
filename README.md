# OpenRun · Code Lab

Application d’entraînement au code fondée sur des projets open source. Le premier parcours étudie six fonctions de listes chaînées du noyau Linux v6.12, en C. Chaque étape comporte un court cours, un exercice à compléter, un indice, une solution et un lien vers la source.

L’éditeur exécute des tests C dans un conteneur Docker isolé. Un exercice réussi rapporte des points et prépare la suite. Le mentor GMI explique le code et répond aux questions. La progression se conserve dans le navigateur ou se synchronise avec un profil et son code personnel.

## Démarrage

Prérequis : Node.js 18 ou plus récent et Docker en cours d’exécution.

```sh
npm ci
docker pull gcc:14
cp .env.example .env
# Renseigner GMI_API_KEY dans .env
npm run build
npm start
```

L’application est accessible sur `http://localhost:3000`. Pour développer l’interface, démarrer également `npm run dev`, puis ouvrir le port indiqué par Vite.

`GMI_MODEL` choisit le modèle du mentor. `GMI_GENERATION_MODEL` choisit celui qui produit les exercices. Sans clé GMI, le parcours et la génération de variantes intégrées restent disponibles. Les appels au mentor nécessitent une clé.

## Génération et exécution

Le parcours propose six thèmes et ne limite pas le nombre d’exercices : après une réussite, un nouveau défi est préparé automatiquement, et le bouton de génération permet d’en demander d’autres. GMI peut créer de nouvelles fonctions de manipulation de listes à partir du code Linux, en tenant compte des exercices récents.

GMI produit un énoncé, un code de départ, une solution et des tests. Avant de proposer l’exercice, le serveur vérifie que la solution passe ses tests et que le code initial échoue. Si GMI est indisponible ou que la vérification échoue après une nouvelle tentative, l’application prépare une variante du parcours intégré, susceptible de revenir plusieurs fois. Les exercices générés et leurs tests sont sauvegardés sur le serveur pour rester utilisables après son redémarrage.

Le code est compilé et exécuté dans un conteneur sans réseau, sans accès en écriture au système de fichiers de l’hôte, avec un utilisateur non privilégié et des limites de temps et de ressources. Les conteneurs nécessitent un serveur ayant accès à Docker et à l’image `gcc:14`. Les environnements serverless sans Docker ne peuvent pas exécuter les exercices.

Les anciennes variantes enregistrées par une version précédente restent accessibles. Quand elles ne possèdent pas de tests, leur compilation et le retour du mentor restent disponibles.

## Profils et données

Un nouveau profil reçoit un code de synchronisation aléatoire : il est nécessaire pour retrouver le profil sur un autre appareil. Les anciens codes de Quantum Run restent utilisables. Le serveur stocke un condensat du code de synchronisation, pas le code en clair. Ce système convient à un usage personnel ; il ne remplace pas un service complet de gestion de comptes.

Par défaut, les profils sont enregistrés dans `data/users.json` et les exercices générés dans `data/data_exercises.json`. Lors du premier accès, les anciens profils de `data_users.json` sont repris sans modifier ce fichier. `QUANTUM_USERS_FILE` et `QUANTUM_EXERCISES_FILE` permettent de les placer sur un volume persistant. En environnement éphémère, configurer un stockage persistant pour conserver les profils et les exercices générés.

Le fichier `data_users.json` hérité contient des données de profils et figure dans l’historique Git d’origine. Avant toute publication du dépôt, préparer un dépôt distinct sans ces données ni cet historique.

## Vérification

```sh
npm test
```

Les tests couvrent les profils, la génération, le mentor et l’exécution des six étapes et de leurs variantes. Les tests d’exécution nécessitent Docker et `gcc:14`. Ils sont signalés comme ignorés lorsque l’image n’est pas disponible.

Les extraits du noyau sont adaptés de [`include/linux/list.h`](https://github.com/torvalds/linux/blob/v6.12/include/linux/list.h), sous licence GPL-2.0. Le texte de la licence figure dans `licenses/linux-GPL-2.0.txt`.

## Déploiement Vercel

Le projet utilise un stockage Vercel Blob privé pour les comptes et les exercices générés et Vercel Sandbox pour compiler et exécuter le code C dans une microVM sans accès réseau. Associer un store Blob privé au projet, activer les jetons OIDC et définir `GMI_API_KEY`, `GMI_MODEL`, `GMI_GENERATION_MODEL` et `OPENRUN_SANDBOX_SNAPSHOT` dans les variables du projet. Le snapshot doit contenir GCC et être disponible en région `cdg1`. Les ressources Vercel et les appels GMI sont soumis aux quotas et à la facturation des services.
