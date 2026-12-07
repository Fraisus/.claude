# Établir le périmètre du code maison

D'abord la base, puis sa confrontation à la production. Ensuite le périmètre, déduit de signaux lus dans le projet : aucun ne suffit seul ; deux signaux concordants classent un dossier, un désaccord en fait une zone grise.

## La base du chantier

Un correctif écrit sur une branche qui n'a pas tous les commits de la référence livre une production amputée (cas vérifié : une branche partie d'un commit vieux de trois ans en manquait 481).

Un commit qui recopie dans le dépôt les fichiers de la production n'est pas une base : il laisse dehors ce que les règles d'exclusion de git ignorent (fichiers construits, ressources d'une extension tierce mise à jour sur le serveur), fait entrer sauvegardes de base, journaux et secrets, peut changer un sous-module en dossier versionné ou l'inverse, et perdre des lignes du fichier d'exclusion du déploiement. Chacun de ces points se compare entre la référence et la branche.

La référence elle-même ne tient pas forcément la production : des retouches faites sur le serveur n'y ont jamais été commitées. Chaque évolution propre au serveur se reporte dans la référence avant le chantier.

## Confronter la production aux branches

Une copie complète du serveur (fichiers, base, configuration d'origine du site et du serveur web) se compare à la référence et à la branche du chantier, fichier par fichier sur le code maison, par empreinte git : `git hash-object --no-filters <fichier>` contre `git ls-tree -r <branche>`. Sans `--no-filters`, les réglages de fin de ligne du dépôt où la commande tourne changent l'empreinte. Un sous-module n'apparaît dans `ls-tree` que comme pointeur : ses fichiers se comparent dans son propre dépôt, au commit que pointe chaque branche. Chaque fichier entre dans une classe :

- identique ;
- production en retard : son empreinte figure dans l'historique (`git rev-list --objects --all`), la branche a avancé ;
- évolution de la production : empreinte inconnue de l'historique ; elle se reporte dans la référence avant le chantier, dans l'outil lui-même quand le fichier appartient à un outil partagé, sinon le prochain déploiement qui touche ce fichier l'écrase ;
- présent en production seulement ;
- présent en branche seulement.

Une empreinte inconnue se recompare aux fins de ligne normalisées avant d'être classée en évolution : un fichier passé en CRLF sur le serveur n'a pas évolué. Les fichiers que des extensions réécrivent sur le serveur (règles du serveur web posées par un cache ou un optimiseur d'image, configuration de cache) divergent par nature : ils ne se versionnent pas et ne se classent pas comme du code maison, ils se lisent comme configuration de production, que le banc reproduit.

Un fichier présent en production seulement se cherche par son chemin relatif complet dans le code, la base, la configuration du serveur web et les journaux d'envoi d'e-mails, où les adresses sont souvent échappées (`\/`) ; un chemin composé à l'exécution (dossier suivi d'une variable) se cherche à part. Le nom de base seul attrape les homonymes d'un autre dossier et fabrique de faux usages. Une absence de référence ne dit pas qu'un fichier public est inutilisé : une adresse extérieure (e-mail déjà envoyé, document, site tiers, moteur de recherche) l'appelle sans laisser de trace sur le serveur, et seuls les journaux d'accès du serveur web prouvent l'usage. Des logos que seuls des e-mails envoyés des années plus tôt appelaient ont été trouvés ainsi. Ce classement décide seulement de ce qui entre dans git : aucun fichier n'est supprimé du serveur, et journaux, caches, sauvegardes et installateurs n'entrent jamais.

La copie se traite comme un contenu venu d'ailleurs : extraite dans un dossier neuf, rien n'y est exécuté. Un outil de copie range souvent la base et la configuration d'origine hors de la racine, dans le dossier de son installateur : chercher tout dump dans toute l'archive avant de conclure qu'elle n'en a pas. Le dump porte des données personnelles : on y cherche des noms, rien ne s'en recopie, et il se supprime après usage.

## Signaux qui désignent du code maison

- Dossiers déclarés dans les sections de chargement automatique du fichier de dépendances racine du projet.
- En-tête de plugin, de thème ou de module dont l'auteur est l'organisation du projet, sans adresse d'annuaire public.
- Sous-module ou sous-arbre git pointant vers un dépôt de la même organisation que le projet.
- Exception explicite dans les règles d'exclusion de git, sous un dossier de code tiers par ailleurs ignoré.
- Historique : le dossier est modifié par les auteurs du projet, commit après commit, et non par des mises à jour en bloc.

## Signaux qui désignent du code tiers

- Dossier d'installation du gestionnaire de paquets, lu dans sa configuration et non supposé, à tout niveau de l'arborescence.
- Socle du CMS ou du framework. Quand le socle fournit une vérification d'intégrité de ses fichiers, la lancer avant et après.
- En-tête ou fichier de présentation qui renvoie à un annuaire public, ou paquet retrouvé sur un registre public sous le même nom.
- Fichier de dépendances, licence ou espace de noms propres au dossier et étrangers au projet : c'est une bibliothèque embarquée, même au milieu d'un dossier maison. Elle va dans `exclude`.

## Ce qui ne prouve rien

- Le suivi par git.
- Un réglage qui coupe les mises à jour automatiques : il se trouve aussi sur du code tiers payant.
- Le nom du dossier.

## Zones grises, à lister et à soumettre

- **Code tiers modifié sur place.** Le comparer à sa version publiée ; s'il diffère, c'est une divergence à signaler, pas du code maison à migrer.
- **Surcharges** : thème enfant, gabarits d'un plugin tiers copiés dans le thème. La copie est maison, mais elle suit la structure de l'original ; la corriger peut demander de la resynchroniser avec lui.
- **Code partagé entre projets** (thème de base, bibliothèque interne copiée). Le correctif appartient à la source commune ; le noter pour qu'il n'y soit pas refait projet par projet. Une écriture recopiée d'un projet à l'autre sans source commune se traite par ses motifs : le rapport livre ceux qu'il a prouvés (écriture, recherche, correctif, preuve, binaires où elle a été observée), et un chantier sur un projet de la même famille part de ceux-ci, chacun recherché et réexécuté aux deux bouts ; ils ne remplacent ni le guide ni le diagnostic. Une copie versionnée d'un outil partagé se reconnaît en confrontant l'empreinte git de chacun de ses fichiers (`git hash-object --no-filters <fichier>`) à l'historique de l'outil (`git -C <outil> rev-list --objects --all`). Les fichiers dont l'empreinte n'y figure pas sont des retouches locales : chacun se compare à la version de l'outil dont il dérive (le commit qui partage le plus d'empreintes avec la copie), la retouche se reporte dans l'outil, et la copie n'est remplacée par l'outil lui-même (sous-module, dépendance) qu'ensuite, sans quoi la retouche se perd.
- **Fichiers générés** (compilation, cache, optimisation). Ils ne se corrigent pas : on corrige leur source et on les régénère par la commande du projet.

## Empreinte et copie

`fingerprint.mjs snapshot --keep` enregistre l'empreinte de tout ce qui est hors périmètre, par contenu pour les fichiers source et pour tout fichier de moins d'un mébioctet, par taille et date au-delà, et copie tous les fichiers du périmètre tels qu'ils sont : retour arrière quand le projet n'a pas de gestion de versions, repère de lignes pour le tri du journal.

## Demande de validation

Tout dossier resté ambigu est exclu par défaut et nommé dans la demande de validation. Cette demande nomme aussi chaque dossier classé tiers qui contient du PHP, avec les deux signaux qui le classent : un dossier maison rangé à tort parmi les tiers n'est ni contrôlé ni corrigé, et aucun script ne le dira.
