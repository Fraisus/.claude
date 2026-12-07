---
name: mki-stack
description: Rassemble ce qui ne se lit pas dans un dépôt de l'agence MKI pour ses sites clients WordPress et ses outils partagés : liens entre les outils (outils-lp, mki_libs, mki_securisation, modulezero, module_slider, module_map, module_tabs, module_simulateurs, module_grilledeprix_1, workflowzero) et décisions de l'utilisateur sur les migrations, avec l'endroit où se lit le reste. À charger dès qu'un travail touche un site client de l'agence MKI ou l'un de ces outils : migrer un site en PHP, monter ou remplacer un sous-module, choisir une branche, préparer un déploiement ou une bascule de serveur, lire une copie de la production, retrouver un dépôt. Ne remplace ni migrating-php-versions (méthode de migration) ni finding-bitbucket-repos (recherche de dépôts) : il leur fournit les conventions de l'organisation.
---

# Conventions de l'agence MKI

## Liens entre les outils partagés

- mki_libs est un plugin qui embarque outils-lp et modulezero en sous-modules, et charge outils-lp en priorité par `mki_outils_lp_path()` : un site qui a mki_libs prend outils-lp par lui.
- Un site n'a qu'un seul outils-lp, en sous-module (dans le thème, dans un dossier à lui quand le chemin est partagé avec du code du site, ou par mki_libs) ; une copie versionnée se remplace par le sous-module après report de ses retouches locales.
- outils-lp écrit ses journaux relativement au script appelant : changer l'emplacement de l'outil ne déplace pas les journaux.
- Les modules `module_*` sont des sous-modules du thème, sous son dossier `modules/` ; leur `dist/` construit est commité.
- mki_securisation pilote ses protections par des options posées à son activation : un site mis à jour par simple dépôt de fichiers ne passe pas par l'activation.

## Décisions de l'utilisateur

- Branches d'une migration PHP : la référence garde la version de PHP du serveur actuel et reçoit ses correctifs urgents ; la branche de migration part d'elle en mode rétrocompatible, plancher à la version du serveur actuel, reçoit par fusion chaque évolution de la référence, et s'y fusionne en fin de chantier.
- Bascule sur le nouveau serveur : copie locale rafraîchie depuis la production juste avant, clone complet du site installé sur le nouveau serveur, puis `git ftp catchup`. Le code tiers (plugins, mu-plugins tiers) passe par ce clone et reste hors du dépôt ; les plugins maison restent versionnés.
- Une migration PHP met les outils partagés à jour sur leur dernière version compatible, et non sur la version figée en production.
- Rien n'est imposé aux clients ni à leurs utilisateurs : ni rotation de mots de passe, ni changement des clés de salage.
- Données de suivi, leads, e-mails et envois au CRM ne sont jamais modifiés par une migration.
- Commentaires WordPress des visiteurs : aucun site client ne les exploite. Le thème supprime la fonction (filtres `comments_open` et `pings_open`, menus retirés, aucun gabarit de commentaires), et la base est vidée de ses commentaires après chaque copie de la production.
- Plugins, CMS et CRM tiers ne sont jamais migrés par l'agence : seul son propre code l'est.
- Une faille ancienne se signale, elle ne se corrige pas dans la migration.
- Les pages de test, `record-data.php` et `logs/` d'outils-lp ne sont pas déployés sur les sites.

## Où se lit le reste

- Dépôts : le skill `finding-bitbucket-repos` (un nom de dépôt diffère souvent de celui du site).
- Branche de référence d'un dépôt : `git remote show origin` (branche par défaut), confirmée par la branche que vise le déploiement ; branches d'un chantier : celles que l'utilisateur nomme.
- Déploiement : `bitbucket-pipelines.yml` et `.git-ftp-ignore` du dépôt.
- Motifs prouvés d'une migration PHP : dans le rapport versionné du site migré, sur sa branche de migration, exclu du déploiement par `.git-ftp-ignore` ; les sites déjà migrés se trouvent par cette branche (`finding-bitbucket-repos`).
- Copie de la production : archive Duplicator Pro ; le dump SQL et les copies d'origine de `wp-config.php` et `.htaccess` sont sous `dup-installer/dup_descriptors_*/` (`db_dumps/`, `orig_files/`), pas à la racine.
