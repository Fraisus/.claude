# Lire les faits d'une version et chercher un correctif

Ce skill ne porte aucune liste de changements. Chaque chantier lit les siens, pour sa plage de versions.

## Trois questions, trois sources

| Question | Source | Outil |
|---|---|---|
| Que change chaque version traversée ? | Guide de migration officiel du manuel PHP, une série de pages par version : changements incompatibles, fonctionnalités dépréciées, et les pages voisines de la même série | Lecture de la page entière |
| Ce correctif vaut-il au plancher ? Depuis quand cette fonction existe, a changé de signature, de type de retour, est devenue sans effet ? | Tableau « Historique » (Changelog) de la page de la fonction dans le manuel | Context7 sur le manuel PHP, sinon la page |
| Quel est le meilleur remplaçant quand plusieurs existent, ou quand le message n'en donne pas ? | La note du changement (guide, RFC liée), puis la documentation du socle ou de l'outil concerné à sa version installée, puis les retours d'expérience | Context7, puis recherche web |

## Lire le guide de migration

- **Plage à lire** : chaque version après la version actuelle du projet, jusqu'à la cible comprise. Sauter une version intermédiaire fait manquer ses changements.
- **`node scripts/guide.mjs fetch --from <version actuelle> --to <cible> --out <dossier> [--base <adresse ou dossier>]`** lit dans le sommaire des annexes du manuel la liste des guides, garde ceux de la plage et enregistre chaque page de chacun en texte entier, `<dossier>/<version>/<page>.txt`, une section par titre `## <identifiant>` (celle que le manuel laisse sans identifiant propre est nommée par sa place dans la page, `migration<XY>.<page>#<n>`). `guide.json` liste les sections, pages d'ajouts comprises : une fonction, une classe ou une constante que PHP ajoute peut porter le nom d'une définition du projet. Code 1 quand une page n'a pas pu être lue, quand la cible n'a pas de guide, quand les guides listés laissent un trou dans la plage (une mineure sautée, une majeure qui ne commence pas à 0) ou quand aucune section n'a été lue : `failed` dit quoi, et le rapport rend ces versions comme non lues. Code 2 pour une version mal écrite ou une cible qui ne suit pas le départ.
- **Lire les fichiers enregistrés, pas la page en ligne** : l'outil de lecture d'une page web tronque les longues (vérifié 2026-12 : celle de 8.0 coupée aux deux tiers).
- **Context7 ne remplace pas cette lecture.** Il rend des extraits choisis par pertinence : fiable pour une fonction nommée, incomplet pour « tout ce que change la version ». Résoudre la bibliothèque du manuel PHP au moment de l'emploi, son identifiant peut changer.
- **Sans accès réseau** : `--base` reçoit le dossier d'une copie téléchargée du manuel ; à défaut, le fichier `UPGRADING` fourni avec les sources de la version, ou le guide rendu comme non lu au rapport. Jamais une liste de mémoire à la place.

## Du titre au motif de code

Le guide nomme souvent un changement sans montrer le code qu'il touche. Un recueil public de petits scripts autonomes, chacun avec sa sortie enregistrée sous chaque version, donne le motif à chercher et le résultat attendu des deux côtés : `https://github.com/dseguy/changedBehavior` (vérifié 2026-12 : environ 300 cas, sorties de 5.6 à 8.6, licence Apache-2.0 ; un script par cas, une fiche qui dit la version du changement, l'avant, l'après et le remplaçant). Il sert à nommer le motif, jamais de liste complète : le guide reste la source de ce que change une version. Ses sorties ne valent que pour la configuration de son auteur : un cas retenu se rejoue par `run-cli` sous les binaires de la plage. C'est du code étranger, lu avant d'être exécuté.

## Du guide au périmètre

Pour chaque section de `guide.json` : nommer le motif de code concerné, le chercher dans le périmètre, et noter la réponse sous l'identifiant de la section dans un fichier de notes :

```json
{ "migration80.incompatible.core.other": { "occurrences": 3 },
  "migration80.incompatible.zlib": { "occurrences": 0 },
  "migration81.deprecated.core.null-not-nullable-internal": { "notSearchable": "types connus seulement à l'exécution" } }
```

`node scripts/guide.mjs check <dossier>/guide.json <notes.json>` rend `unanswered` (code 1 tant qu'il en reste, ou que `guideNotRead` nomme une page non lue), `withOccurrences`, `notSearchable` et le nombre de sections cherchées sans occurrence. Ce nombre suffit au rapport, rendu comme « recherche statique sans occurrence » : le code appelé par nom dynamique échappe à la recherche. Une section à occurrences rejoint un lot de correctifs, ou la vérification des changements silencieux. Une section dont le motif est trop général pour être cherché se note `notSearchable` et se rend comme non vérifiable par recherche. Le script prouve que chaque section a reçu une réponse, pas que la recherche était juste.

## Choisir un correctif sur une plage

Ordre de préférence, le premier qui tient :

1. Une écriture valable telle quelle du plancher à la cible, d'après l'historique de la fonction.
2. La suppression de l'appel, seulement si l'historique le dit sans effet sur toute la plage. S'il agit encore au plancher, il se garde sous condition de version.
3. Un remplaçant absent du plancher, appelé derrière un test d'existence avec repli sur l'ancienne écriture.

Le même choix fait deux fois dans le projet se loge dans une fonction du projet, appelée aux deux endroits. Une bibliothèque de compatibilité ne s'ajoute pas pour cela : c'est une dépendance nouvelle, à proposer.

## Ce que la recherche ne prouve pas

Une page de documentation décrit l'intention de la version, pas le binaire installé ni ses extensions. Le correctif retenu s'exécute au plancher et à la cible avant d'être acquis.
