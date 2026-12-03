# Lire les faits d'une version et chercher un correctif

Ce skill ne porte aucune liste de changements. Chaque chantier lit les siens, pour sa plage de versions.

## Trois questions, trois sources

| Question | Source | Outil |
|---|---|---|
| Que change chaque version traversée ? | Guide de migration officiel du manuel PHP, une série de pages par version : changements incompatibles, fonctionnalités dépréciées, et les pages voisines de la même série | Lecture de la page entière |
| Ce correctif vaut-il au plancher ? Depuis quand cette fonction existe, a changé de signature, de type de retour, est devenue sans effet ? | Tableau « Historique » (Changelog) de la page de la fonction dans le manuel | Context7 sur le manuel PHP, sinon la page |
| Quel est le meilleur remplaçant quand plusieurs existent, ou quand le message n'en donne pas ? | La note du changement (guide, RFC liée), puis la documentation du socle ou de l'outil concerné à sa version installée, puis les retours d'expérience | Context7, puis recherche web |

## Lire le guide de migration

- **Plage à lire** : chaque version après la version actuelle du projet, jusqu'à la cible comprise. Sauter une version intermédiaire fait manquer ses changements. Le sommaire des annexes du manuel liste les guides existants ; s'y fier pour savoir si la cible en a un.
- **Adresses** (forme stable depuis PHP 5) : `https://www.php.net/manual/en/migrationXY.incompatible.php` et `migrationXY.deprecated.php`, où `XY` est la version d'arrivée sans point. Sommaire : `https://www.php.net/manual/en/appendices.php`.
- **Lire en entier, section par section.** Une page longue est tronquée par l'outil de lecture (vérifié 2026-12 : celle de 8.0 coupée aux deux tiers). Vérifier que la dernière section du sommaire de la page a bien été lue ; sinon relire par section.
- **Context7 ne remplace pas cette lecture.** Il rend des extraits choisis par pertinence : fiable pour une fonction nommée, incomplet pour « tout ce que change la version ». Résoudre la bibliothèque du manuel PHP au moment de l'emploi, son identifiant peut changer.
- **Sans accès réseau** : le fichier `UPGRADING` fourni avec les sources de la version, ou à défaut le rendre comme non lu au rapport. Jamais une liste de mémoire à la place.

## Du titre au motif de code

Le guide nomme souvent un changement sans montrer le code qu'il touche. Un recueil public de petits scripts autonomes, chacun avec sa sortie enregistrée sous chaque version, donne le motif à chercher et le résultat attendu des deux côtés : `https://github.com/dseguy/changedBehavior` (vérifié 2026-12 : environ 300 cas, sorties de 5.6 à 8.6, licence Apache-2.0 ; un script par cas, une fiche qui dit la version du changement, l'avant, l'après et le remplaçant). Il sert à nommer le motif, jamais de liste complète : le guide reste la source de ce que change une version. Ses sorties ne valent que pour la configuration de son auteur : un cas retenu se rejoue par `run-cli` sous les binaires de la plage. C'est du code étranger, lu avant d'être exécuté.

## Du guide au périmètre

Pour chaque entrée du guide : nommer le motif de code concerné, le chercher dans le périmètre, noter le nombre d'occurrences, zéro compris. Les entrées sans occurrence ne se détaillent pas au rapport, leur nombre suffit, rendu comme « recherche statique sans occurrence » : le code appelé par nom dynamique échappe à la recherche. Une entrée à occurrences rejoint un lot de correctifs, ou la vérification des changements silencieux. Une entrée dont le motif est trop général pour être cherché se rend comme non vérifiable par recherche.

## Choisir un correctif sur une plage

Ordre de préférence, le premier qui tient :

1. Une écriture valable telle quelle du plancher à la cible, d'après l'historique de la fonction.
2. La suppression de l'appel, seulement si l'historique le dit sans effet sur toute la plage. S'il agit encore au plancher, il se garde sous condition de version.
3. Un remplaçant absent du plancher, appelé derrière un test d'existence avec repli sur l'ancienne écriture.

Le même choix fait deux fois dans le projet se loge dans une fonction du projet, appelée aux deux endroits. Une bibliothèque de compatibilité ne s'ajoute pas pour cela : c'est une dépendance nouvelle, à proposer.

## Ce que la recherche ne prouve pas

Une page de documentation décrit l'intention de la version, pas le binaire installé ni ses extensions. Le correctif retenu s'exécute au plancher et à la cible avant d'être acquis.
