---
name: mki-stack
description: Rassemble ce qui ne se lit pas dans un dépôt de l'agence MKI pour ses sites clients WordPress et ses outils partagés : liens entre les outils (outils-lp, mki_libs, mki_securisation, modulezero, module_slider, module_map, module_tabs, module_simulateurs, module_grilledeprix_1, workflowzero) et décisions de l'utilisateur sur les migrations, avec l'endroit où se lit le reste. À charger dès qu'un travail touche un site client de l'agence MKI ou l'un de ces outils : migrer un site en PHP, monter ou remplacer un sous-module, choisir une branche, préparer un déploiement, retrouver un dépôt. Ne remplace ni migrating-php-versions (méthode de migration) ni finding-bitbucket-repos (recherche de dépôts) : il leur fournit les conventions de l'organisation.
---

# Conventions de l'agence MKI

## Liens entre les outils partagés

- mki_libs est un plugin qui embarque outils-lp et modulezero en sous-modules, et charge outils-lp en priorité par `mki_outils_lp_path()` : un site qui a mki_libs prend outils-lp par lui.
- Un site n'a qu'un seul outils-lp, en sous-module (dans le thème, dans un dossier à lui quand le chemin est partagé avec du code du site, ou par mki_libs) ; une copie versionnée se remplace par le sous-module après report de ses retouches locales.
- outils-lp écrit ses journaux relativement au script appelant : changer l'emplacement de l'outil ne déplace pas les journaux.
- Les modules `module_*` sont des sous-modules du thème, sous son dossier `modules/` ; leur `dist/` construit est commité.
- mki_securisation pilote ses protections par des options posées à son activation : un site mis à jour par simple dépôt de fichiers ne passe pas par l'activation.

## Décisions de l'utilisateur

- Une migration PHP met les outils partagés à jour sur leur dernière version compatible, et non sur la version figée en production.
- Rien n'est imposé aux clients ni à leurs utilisateurs : ni rotation de mots de passe, ni changement des clés de salage.
- Données de suivi, leads, e-mails et envois au CRM ne sont jamais modifiés par une migration.
- Plugins, CMS et CRM tiers ne sont jamais migrés par l'agence : seul son propre code l'est.
- Une faille ancienne se signale, elle ne se corrige pas dans la migration.
- Les pages de test, `record-data.php` et `logs/` d'outils-lp ne sont pas déployés sur les sites.

## Où se lit le reste

- Dépôts : le skill `finding-bitbucket-repos` (un nom de dépôt diffère souvent de celui du site).
- Branche de référence d'un dépôt : `git remote show origin` (branche par défaut), confirmée par la branche que vise le déploiement ; branches d'un chantier : celles que l'utilisateur nomme.
- Déploiement : `bitbucket-pipelines.yml` et `.git-ftp-ignore` du dépôt.
