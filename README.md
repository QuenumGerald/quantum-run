# Quantum Run · Code Lab

Parcours de programmation autour de code open source. Le premier parcours utilise des fonctions de `include/linux/list.h` du noyau Linux v6.12, dont la source et la licence GPL-2.0 sont indiquées dans l’interface.

## Démarrage

Prérequis : Node.js 18 ou plus récent et Docker pour exécuter les exercices C.

```sh
npm ci
docker pull gcc:14
npm run build
GMI_API_KEY=... npm start
```

L’application est accessible sur `http://localhost:3000`. `GMI_MODEL` permet de choisir le modèle GMI. Sans clé, les trois exercices intégrés restent disponibles, mais les fonctions de correction et de conversation IA nécessitent GMI.

L’exécution lance un conteneur Docker sans réseau, avec des limites de ressources et sans accès en écriture au système de fichiers de l’hôte. Les trois exercices intégrés sont compilés et exécutés avec des tests. Les variantes générées sont compilées ; leur correction est effectuée par le mentor IA.

Les profils utilisent le système de synchronisation hérité de Quantum Run. Les données sont enregistrées dans `data_users.json` sur un serveur classique et dans `/tmp` sur les environnements éphémères. Ce système hérité par nom ou code de synchronisation n’est pas une authentification sécurisée et son stockage temporaire ne garantit pas la conservation des données après redémarrage.
