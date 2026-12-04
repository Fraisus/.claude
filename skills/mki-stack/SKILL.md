---
name: mki-stack
description: Rassemble les conventions de l'agence MKI pour ses sites clients WordPress et ses outils partagés, faits vérifiés sur ses dépôts. Dépôts Bitbucket de l'espace devmki ; branches recette, migration8, Branch-PHP8 ; outils outils-lp, mki_libs, mki_securisation, modulezero, module_slider, module_map, module_tabs, module_simulateurs, module_grilledeprix_1, workflowzero ; déploiement par Bitbucket Pipelines et git-ftp ; décisions de l'utilisateur sur les migrations. À charger dès qu'un travail touche un site client de l'agence MKI ou l'un de ces outils, quand il faut cloner ou retrouver un dépôt devmki, choisir une branche, migrer un site en PHP 8, monter un sous-module, préparer ou vérifier un déploiement git-ftp, lire un .git-ftp-ignore. Ne remplace ni migrating-php-versions (méthode de migration) ni finding-bitbucket-repos (recherche de dépôts) : il leur fournit les conventions de l'organisation.
---

# Conventions de l'agence MKI

Faits vérifiés le 2026-12-04. Branches, versions et emplacements se revérifient sur le dépôt avant de s'y fier.

## Dépôts

- Espace Bitbucket `devmki`.
- Un dépôt dont le nom diffère de celui du site se retrouve par le skill `finding-bitbucket-repos`, qui n'est pas propre à l'agence.

## Branches

- `recette` est la branche par défaut des sites et fait foi : c'est la référence dont part le déploiement.
- Le travail de migration PHP d'un site se pousse sur `migration8`, qui doit contenir `recette` (`git merge-base --is-ancestor origin/recette migration8` sort en 0).
- Les outils partagés portent leur migration sur `Branch-PHP8`.
- Exceptions : modulezero a pour branche par défaut `dev` ; module_map n'a que `master`.

## Outils partagés

- outils-lp : classes Utils, Immolead, Medias, Mandrill ; envois de leads et d'e-mails. Ses journaux s'écrivent relativement au script appelant, donc à côté de lui et non dans le dossier de l'outil.
- mki_libs : plugin qui embarque outils-lp et modulezero en sous-modules, et charge outils-lp en priorité par `mki_outils_lp_path()`.
- mki_securisation (v2) : protections pilotées par des options `securisation_mki_*` posées à l'activation. Depuis la correction du 2026-12-04, une option absente vaut protection active.
- Modules `module_*` : sous-modules sous `wp-content/themes/themezero/modules/` ; leur `dist/` construit est commité, le déploiement ne construit rien.
- workflowzero (gulp) : en subtree, sert à construire.

Une seule copie d'outils-lp par site, en sous-module sur `Branch-PHP8`, à l'un de ces emplacements : dans le thème ; dans `libs/outils-lp` quand le dossier est partagé avec du code du site ; via mki_libs quand le site l'a. Ses pages de test, `record-data.php` et `logs/` sont exclus du déploiement par `.git-ftp-ignore`.

## Déploiement

- Bitbucket Pipelines, en étapes manuelles (`custom`) : `git submodule update --init --recursive`, puis `git ftp push`.
- `.git-ftp-ignore` liste ce qui ne part pas. Journaux et cache sont gérés par le serveur et exclus.
- Un fichier exclu déjà présent sur le serveur n'est jamais effacé par le déploiement.
- Les copies de la production se font par Duplicator.

## Décisions de l'utilisateur

Elles répondent d'avance aux questions qu'une migration poserait sinon.

- Une migration PHP met les outils partagés à jour sur leur dernière version compatible.
- Rien n'est imposé aux clients ni à leurs utilisateurs : ni rotation de mots de passe, ni changement des clés de salage.
- Données de suivi, leads, e-mails et envois au CRM ne sont jamais modifiés par une migration.
- Plugins, CMS et CRM tiers ne sont jamais migrés par l'agence : seul son propre code l'est.
- Une faille ancienne se signale, elle ne se corrige pas dans la migration.
