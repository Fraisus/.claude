# Exécution réelle : échelons, passes, journal

L'exécution est la seule source qui voit les dépréciations d'exécution et les changements sans message. Elle ne vaut que pour le code réellement parcouru.

Sommaire : inventorier les points d'entrée · échelon 1, ligne de commande · échelon 2, application chargée · échelon 3, banc servi · rejouer · comparer deux passes · mesurer le code jamais exécuté · trier le journal · lire le résultat · changements silencieux.

## Inventorier les points d'entrée

La liste se tire du code du périmètre, pas de la navigation : un lien ne mène qu'au code d'affichage. Chercher dans le périmètre, puis dans le code client qui l'accompagne :

- les adresses servies : pages, gabarits distincts, écrans d'administration ;
- le code qui lit des données reçues (corps de requête, paramètres, fichiers envoyés, en-têtes, témoins) : chaque lecture désigne un traitement à exercer avec des données ;
- les routes, actions et points d'interface de programmation déclarés auprès du socle, et les appels que le code client fait vers une adresse du projet ;
- les rappels enregistrés sur un événement du socle (enregistrement, connexion, suppression, envoi de message) ;
- les fichiers exécutables directement par leur adresse, sans passer par le socle ;
- les commandes et les tâches planifiées ;
- le code PHP que le projet garde hors de ses fichiers (en base, dans un réglage) et exécute : il n'est dans aucun contrôle de syntaxe.

Chaque ligne reçoit l'échelon le plus bas qui voit tout ce qui décide de son issue, puis finit dans l'une de deux colonnes : exécutée au plancher et à la cible avec la même entrée, ou non couverte, avec la raison. Un point d'entrée à effet extérieur (message envoyé, paiement, appel distant, écriture durable) s'exerce avec l'effet neutralisé dans l'environnement d'essai ; il ne se saute pas en silence.

## Échelon 1 : ligne de commande

Pour une fonction, un fichier ou une commande dont les entrées se lisent dans le code. Un fichier d'étapes, écrit dans le dossier de travail :

```json
[
  { "id": "codes-text", "file": "/abs/project/bin/task.php", "args": ["abc"], "expect": { "outcome": 0, "contains": "abc:" } },
  { "id": "label-null", "code": "require '/abs/project/src/helpers.inc'; var_export(label(null));" }
]
```

```
node scripts/run-cli.mjs <étapes.json> <dossier> --php <binaire> --ini <php.ini du serveur pour cette version> [--php ... --ini ...]
```

- Une passe par version, dans `<dossier>/<version>/`. Tous les binaires de la plage présents sur la machine se donnent d'un coup.
- `--ini` est obligatoire et vérifié : si PHP n'a pas chargé ce fichier, la passe est rendue inutilisable. `--ini none` se dit quand le projet tourne réellement sans fichier de configuration, jamais par commodité. `alsoLoaded` nomme les fichiers que PHP a lus en plus (dossier de configuration scanné) : la passe a tourné avec eux, à confronter à ce que le serveur charge.
- `expect` (`outcome` : code de sortie, `contains` : texte de la sortie standard qui prouve que le traitement a tourné ; la sortie d'erreur ne compte pas, un avertissement cite des chemins et des noms). Ce texte est une valeur que seul le traitement produit, jamais un nom de fichier, de fonction ou d'étape : un projet qui affiche lui-même ses erreurs écrit ses avertissements dans la sortie standard, et une attente sur un nom y serait remplie par l'échec. Une étape sans attente est rendue `unproven`. Le script sort en code 1 sur une attente manquée, ou sur une étape qui sort en erreur sans que son attente nomme ce code de sortie : un texte affiché avant un plantage ne prouve pas le traitement.
- Une étape `code` qui contient des barres obliques inverses ou des guillemets demande un double échappement en JSON : écrire ce code dans un fichier du dossier de travail et le donner par `file`.
- `--define clé=valeur` passe un réglage à PHP ; le script met la valeur entre guillemets, PHP lisant sinon un `~` ou un mot nu comme une expression.
- Un correctif s'y prouve par trois passes sur les mêmes étapes : ancienne écriture sous la version actuelle, nouvelle au plancher, nouvelle à la cible, comparées deux à deux.

## Échelon 2 : application chargée

Quand le socle fournit un outil de commande qui charge l'application, les mêmes étapes l'appellent (`file` : l'outil, `args` : la commande). Il voit le socle et les données, pas la requête ni la configuration par dossier. Remettre les données dans le même état avant chaque passe.

## Échelon 3 : banc servi

- **Environnement d'essai**, selon les règles d'isolement de la méthode : copie ou instance d'essai, jamais le serveur ni les données de l'utilisateur. Si seul son serveur peut servir le projet sous la version cible, le demander.
- **Même configuration que le serveur** pour la version utilisée : fichier de configuration PHP de cette version, extensions comprises. Vérifier au démarrage que le binaire n'émet aucun avertissement de chargement.
- **Valeurs effectives mesurées dans l'application.** Lire depuis une requête servie par le projet, pas depuis la ligne de commande : le niveau de rapport, le chemin du journal, et chaque directive que le projet pose dans sa propre configuration (par dossier, serveur). Le socle ou un fichier de configuration peuvent les changer après PHP, et le serveur intégré ignore la configuration par dossier. Une valeur qui diffère de la production se corrige sur le banc ou se nomme au rapport. Un témoin (une dépréciation provoquée exprès dans le périmètre de la copie) doit apparaître au journal avant de se fier à son silence.
- **Même routage sous chaque version.** Avec le serveur intégré, un script de routage commun à toutes les versions du banc : sans lui, la même adresse n'atteint pas le même code selon la version (vérifié 2026-12 : une adresse à extension de fichier inconnue rend 404 sous 7.4 et atteint le script d'index sous 8.5).
- **Serveur d'essai capable de se répondre à lui-même.** Une application qui se relit par HTTP (ses propres fichiers, sa propre interface de programmation) bloque un serveur à un seul fil jusqu'au délai d'attente, sous toutes les versions. Signe : page très lente ou en erreur à l'identique au plancher et à la cible, avec un échec de requête HTTP vers sa propre adresse au journal. Remède : un serveur à plusieurs processus, ou faire servir par un autre serveur les adresses que l'application relit.
- **Le banc se valide d'abord sous la version actuelle** : une étape qui y échoue n'apprend rien sur la cible.
- **Journal dédié à l'exécution**, vide au départ. Si seul un journal partagé ou historique existe, il ne vaut qu'indice : le borner au chantier par `--since`, et le dire dans le rapport.
- **État remis à zéro avant chaque passe** (données, sessions, fichiers écrits) : une passe qui part de l'état laissé par la précédente ne se compare pas.

## Rejouer

Le parcours est un fichier, écrit une fois et rejoué tel quel à chaque passe : référence sous la version actuelle, diagnostic sous la cible, preuve après correction, plancher. Les essais du projet passent d'abord, puis le parcours. Ce qui se déclenche par un geste (clic, saisie, envoi) s'enregistre comme la requête que ce geste émet, relevée dans le code client ou dans l'outil de parcours que le projet déclare.

```json
[
  { "id": "page", "path": "/index.php", "capture": { "token": "name=\"token\" value=\"([^\"]+)\"" }, "expect": { "outcome": 200 } },
  { "id": "send", "path": "/form.php", "headers": { "content-type": "application/x-www-form-urlencoded" },
    "body": "token={{token}}&items[]=a", "expect": { "outcome": 200, "contains": "handled" } }
]
```

```
node scripts/replay.mjs <parcours.json> <adresse du banc> <dossier de passe>
```

- `capture` lit une valeur dans la réponse de l'étape (expression à un groupe) ; `{{nom}}` la réinjecte dans le chemin, les en-têtes ou le corps des étapes suivantes. Tout envoi gardé par une valeur que le serveur délivre (jeton, identifiant créé à l'étape d'avant) s'écrit ainsi.
- `expect` (`outcome` : statut, `contains` : texte qui prouve que le traitement a tourné). Chaque envoi en porte une : sans elle, deux refus identiques passeraient pour un comportement identique.
- Les témoins sont gardés d'une étape à l'autre. Le script ne sort jamais de l'adresse du banc. Code de sortie 1 dès qu'une attente est manquée ou qu'une étape échoue.
- Ce que l'étape écrit ailleurs que dans sa réponse (lignes en base, message capturé, fichier produit) s'exporte en texte dans le dossier de l'étape, `<passe>/<id>/`, après le rejeu, par copie et jamais par un lien vers l'état vivant, que deux passes partageraient : la comparaison porte sur tout le dossier. Sans export, le rapport dit « données écrites non comparées » pour ce point d'entrée.

## Comparer deux passes

```
node scripts/compare-runs.mjs <passe A> <passe B> [--noise <passe A refaite>] [--ignore <id> ...]
```

Vaut pour les passes de `run-cli` comme de `replay`. Chaque fichier du dossier de l'étape, sous-dossiers compris, se compare octet par octet, et tout ce que l'étape a relevé compte (statut, adresse de redirection). Code de sortie 1 dès qu'une étape diffère, manque, a échoué dans les deux passes, ou quand rien n'a été comparé.

- `--noise` : une troisième passe, faite exactement comme A (même version, même état de départ) ; donner A ou B est refusé, comme une passe de `run-cli` faite sous une autre version que A. Pour une passe de `replay`, la version du serveur n'est pas connue du script : elle se vérifie à la main. Un mot qui diffère entre A et elle est volatil (jeton, date) : B peut porter un autre mot à cette place, rien d'autre. Une valeur vidée, un ajout, ou un morceau trop long pour être aligné mot à mot reste un écart. Une étape dont la passe de bruit n'a pas fini comme A n'est pas masquée, et un avertissement la nomme. Sans `--noise`, tout écart compte.
- `--ignore <id>` : une étape qui diffère par construction (elle affiche la version). Listée dans `ignored`, jamais comptée ; à réserver aux sondes, jamais à un point d'entrée.
- `bothFailed` : l'étape a échoué des deux côtés. Elle n'a pas atteint son traitement ; corriger le parcours ou le banc, ne rien conclure.
- `unproven` : étapes sans attente. Leur égalité ne prouve pas que le traitement a tourné.
- `masked` : nombre de fragments masqués par étape ; `wholePieces` signale des morceaux entièrement volatils, sur lesquels rien n'a été comparé.
- `onVolatilePiece` sur un écart : le morceau porte aussi un fragment volatil, l'écart est à lire.

## Mesurer le code jamais exécuté

La liste des points d'entrée dit ce qui a été appelé, pas ce qui a tourné dedans. Une passe de couverture le mesure, à part : elle ne se compare jamais, l'extension changeant ce que le code produit.

1. Copier `scripts/coverage-prepend.php` dans le dossier de travail, et vider le dossier `coverage` voisin s'il existe : le rapport additionne tout ce qu'il y trouve. Si le projet déclare déjà un `auto_prepend_file`, poser à côté de la copie un `prepend-chain.php` qui le requiert.
2. Lancer une passe sous une seule version (la cible, ou la plus récente qui a l'extension) avec Xdebug chargé en mode couverture et `auto_prepend_file` pointant la copie : réglages du banc, ou `--define` de `run-cli`.
3. `node scripts/coverage-report.mjs <manifest> <dossier coverage à côté de la copie> [--run-root <racine d'où la passe a tourné>]`.

`neverLoaded` : fichiers du périmètre qu'aucune étape n'a chargés. `partlyRun` : lignes exécutables jamais exécutées dans les fichiers chargés. Chaque entrée devient soit une étape de plus dans le parcours, soit une ligne « jamais exécuté » du rapport. Code de sortie 2 sans donnée exploitable ; sans extension de couverture sur la machine, le rapport dit « couverture non mesurée » et la preuve reste au grain du point d'entrée.

## Trier le journal

```
node scripts/log-diagnostics.mjs <manifest> <journal-version-actuelle> > reference.json
node scripts/log-diagnostics.mjs <manifest> <journal-cible> --baseline reference.json
```

Le script range chaque entrée en `firstParty`, `otherInProject` (code tiers du projet) ou `outsideProject` (outil, environnement), dédoublonne, et retire ce que la référence contenait déjà à l'identique. Avec `--baseline`, code de sortie 1 s'il reste une entrée dans le périmètre, une entrée illisible, ou si aucune entrée du projet n'a été lue ; sans, il produit la référence et sort à 0. Un journal réellement vide ne se distingue pas d'un journal qui n'a rien reçu : le témoin du banc se laisse dans la passe de référence et dans la passe cible, il se retrouve dans la référence et prouve que la cible a écrit.

- `--since "AAAA-MM-JJ HH:MM"` ne garde que les entrées datées à partir de cet instant, heure telle qu'écrite au journal. Un journal écrit sous plusieurs fuseaux (une application qui règle le sien en écrit deux) fait refuser cette forme : donner alors le décalage, `"AAAA-MM-JJ HH:MM+01:00"`. Toute autre forme de date est refusée.
- `--log-root <chemin>` quand le journal a été écrit depuis un autre emplacement que la racine du manifeste (copie, conteneur, lien) : ce préfixe est lu comme la racine.
- `--before <copie>` (la copie de `fingerprint.mjs snapshot --keep`) après des correctifs : chaque ligne est ramenée à son numéro d'avant, l'entrée garde sa ligne actuelle et porte `lineBefore`. `lineBefore: null` : la ligne elle-même a été ajoutée ou modifiée, l'entrée est donc à lire.
- `warnings` dans la sortie : aucune entrée lue, aucune sous la racine, ou des entrées illisibles (`entriesUnparsed` : sans emplacement, ou enveloppées dans le format d'un autre rédacteur, serveur web ou gestionnaire de processus ; à lire dans le journal, elles ne sont dans aucun groupe). Le résultat vide n'est alors pas un résultat propre.

## Lire le résultat

- `severityRaised` : la référence ne portait sur cette ligne que des avertissements, la cible y arrête l'exécution. À traiter en premier.
- `baselineOnSameLine` sans `severityRaised` : même ligne, autre formulation ou autre niveau, fréquent à la traversée d'une version majeure. Relire les deux avant de compter l'entrée comme nouvelle. Ce repère ne vaut que si les deux journaux viennent du même parcours.
- `otherInProject` : avant de classer en « code tiers à mettre à jour », lire la pile d'appels. Une valeur fautive passée par le code maison se corrige chez l'appelant.
- `outsideProject` : un outil de ligne de commande peut lui-même émettre des dépréciations sous la cible ; elles ne concernent pas le projet.
- Un avertissement de démarrage sur une extension relève de l'étape des blocages, pas du code.

## Changements silencieux

Certains changements ne produisent aucun message : le résultat diffère, c'est tout. Pour chaque version traversée, lire la page des changements incompatibles du guide officiel ([recherche.md](recherche.md)), et pour chaque changement de comportement chercher dans le périmètre le motif concerné.

- Occurrences en nombre vérifiable : chacune devient une étape (échelon 1 si ses entrées se lisent dans le code, sinon l'étape du parcours qui l'atteint), exécutée sous la version actuelle et sous la cible ; un écart est un défaut à corriger, une égalité se note comme vérifiée.
- Motif trop général pour être cherché, ou occurrences trop nombreuses, ou types connus seulement à l'exécution : le changement entre au rapport comme « non vérifiable par recherche », couvert seulement là où le parcours et la couverture montrent que le code a tourné aux deux bouts avec le même résultat.
