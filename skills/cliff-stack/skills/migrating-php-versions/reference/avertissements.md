# Avertissements : voir ce que le projet masque, trier, corriger, démasquer

Un projet qui baisse le niveau de rapport dans son propre code écrase le réglage donné au binaire : son journal est vide quel que soit l'état du code. Les avertissements cachés sont ceux d'une donnée absente, et derrière eux se trouvent des arrêts de PHP 8 que le parcours ordinaire n'atteint pas.

Sommaire : localiser les masques · enregistrer ce qui est caché · trier · corriger par famille · retirer un masque.

## Localiser les masques

```
node scripts/error-masks.mjs <manifeste> --php <binaire>
```

- `masks` : niveau baissé (`hides` dit ce qui est caché), journal coupé ou déplacé, gestionnaire d'erreurs ou d'exceptions du projet, dans le code maison et dans les fichiers de configuration par dossier qui le gouvernent. Code de sortie 1 tant qu'il en reste. Un gestionnaire se lit : il peut tout avaler, ou tout transmettre.
- `displays` : le projet montre ses erreurs au visiteur. `silenced` : lignes qui portent un `@`. `outsidePerimeter` : les mêmes réglages dans le code tiers, socle compris, qui ne se touche pas. Aucune de ces trois listes ne change le code de sortie.
- Une liste vide localise qu'il n'y a rien à lire, elle ne prouve pas que le niveau était plein pendant une passe : c'est `levelAtEnd`, mesuré à l'exécution, qui le dit.

## Enregistrer ce qui est caché

Le même fichier que la couverture, `scripts/coverage-prepend.php`, copié dans le dossier de travail (un dossier par version et par passe) et chargé par `auto_prepend_file`, sans l'extension de couverture pour une passe qui se compare. PHP l'appelle pour chaque message quel que soit le niveau de rapport, et la main est rendue à PHP : ni la sortie ni le journal ne changent. Aucun fichier du projet n'est modifié.

- En ligne de commande : `run-cli.mjs ... --define auto_prepend_file=<copie>`. `php -r` et l'entrée standard ignorent ce réglage.
- Servi : dans la configuration PHP du banc, ou par `-d` sur le serveur intégré ; jamais dans la configuration par dossier du projet.

Puis le tri, sur le dossier `coverage` voisin de la copie au lieu d'un journal :

```
node scripts/log-diagnostics.mjs <manifeste> <dossier du plancher>/coverage --symbols <rapport de symbol-check> > plancher.json
node scripts/log-diagnostics.mjs <manifeste> <dossier de la cible>/coverage --baseline plancher.json --symbols <rapport de symbol-check>
node scripts/log-diagnostics.mjs <manifeste> <dossier d'après correctifs>/coverage --baseline none
```

- `masked` : le journal du projet ne l'aurait pas montré. Le groupe `silenced` réunit ce que `@` tait, hors du compte ; sous un niveau déjà à zéro, les deux ne se distinguent plus et l'entrée est `masked`, à relire contre la liste `silenced` de `error-masks`.
- `recorded` : exécutions, niveau de rapport à la fin de chacune, exécutions qui ont chargé du code maison. Elles prouvent un silence qu'un journal vide ne prouve pas. `--baseline none` ne retire rien et sort en 1 tant qu'il reste un message du périmètre.
- L'adresse citée par un message est coupée avant ses paramètres et sans son compte : un journal ordinaire, lui, garde la clé d'accès en clair.

Ce que l'enregistrement ne voit pas : un message émis pendant que le projet a son propre gestionnaire (`handlerReplaced` quand il est encore en place à la fin, ce qui suffit à sortir en 1 avec `--baseline`, rien quand il a été retiré entre-temps), une erreur que le code attrape et ignore, une erreur qui arrête une fonction d'arrêt du projet (`neverEnded`), un destructeur ou un tampon de sortie vidé en fin d'exécution (seul l'échec servi ou le code de sortie le montre), ce que les exécutions n'ont pas parcouru. Pour un gestionnaire maison, le lire dit où vont ses messages.

## Trier : de l'avertissement à la panne

Comparer la cible au plancher écarte ce que le plancher disait déjà. C'est le bon filtre pour attribuer un message à la version, pas pour choisir quoi corriger : l'avertissement du plancher sur une donnée absente est souvent l'arrêt de la cible sur la même ligne, avec une autre donnée. Chaque message du plancher se range donc, dans cet ordre :

1. `severityRaised` à la cible : la même donnée l'arrête. À corriger d'abord.
2. `strictArguments` sur la ligne : une fonction y exige un tableau, un objet ou un nombre ; la donnée absente l'arrêtera. L'absence de cette marque ne rassure pas : la valeur nulle se suit jusqu'à son dernier emploi, souvent quelques lignes plus bas, et la ligne s'exerce à la cible avec les valeurs de [execution.md](execution.md), section des états.
3. Les autres messages du périmètre : sans arrêt connu, corrigés dans le lot final, parce qu'ils noieront le journal une fois le masque retiré.
4. Le code tiers et partagé : signalé, voir la dernière section.

## Corriger par famille

Une famille se corrige à l'endroit où la donnée entre, une fois, et non par un `??` à chaque lecture. Le correctif rend ce que le plancher rendait, message en moins. Comportements mesurés sous 7.4 et 8.5 (2026-12) ; pour une autre plage, la ligne se rejoue.

| Famille | Plancher, puis cible avec la même donnée | Correction valable aux deux bouts |
|---|---|---|
| Clé absente : champ facultatif d'un envoi, champ de contenu jamais enregistré, réponse distante incomplète | `null` et un message aux deux bouts | Compléter à l'entrée les seules clés lues : `$recu += array_fill_keys($cles, null)`, ou `array_merge(array_fill_keys($noms, null), $lu ?: array())` quand la lecture peut rendre `false`. Pas si le tableau est ensuite compté, parcouru, sérialisé ou transmis tel quel |
| Variable indéfinie | `null` et un message | `null` avant le branchement qui la pose. Dans une boucle, avant la boucle : remise à `null` à chaque tour, elle perdrait la valeur que le tour précédent laissait |
| Clé ou propriété lue sur `null` ou `false` | `null` et un message ; écrire une propriété sur `null` s'arrête à la cible | `$x['a']['b'] ?? null`, qui couvre toute la chaîne |
| Clé de texte lue sur une chaîne | Premier caractère de la chaîne, puis arrêt | Tester le type ; `??` seul rend `null` là où le plancher rendait un caractère |
| `foreach` sur `null`, `false` ou une chaîne vide | Message aux deux bouts, boucle sautée | `foreach ($x ?: array() as ...)` |
| Fonction de tableau sur autre chose qu'un tableau | Message et `null`, puis arrêt ; `count` rendait 0 pour `null` et 1 pour une chaîne, même vide | Tester `is_array` et rendre dans l'autre branche ce que le plancher rendait |
| `null` donné à une fonction de texte | Rien, puis dépréciation | `(string) $x` |
| Liste reçue là où le code attend une chaîne | Message et `null`, puis arrêt, que tout visiteur déclenche | `is_string($x)` ; `strpos(...) !== false` était vrai sur une liste et `=== false` était faux, la branche écrite garde cette issue |
| Calcul ou fonction numérique sur un texte vide ou non numérique | Message et nombre lu en tête, puis arrêt quand aucun chiffre n'est en tête ; une fonction numérique rendait parfois `null`, affiché vide | `(float)` ou `(int)` dans un calcul ; test avant une fonction dont le plancher rendait `null`, la conversion afficherait 0 |
| Fichier ou dossier absent | Message et `false` aux deux bouts ; un chemin vide s'arrête à la cible | `is_file`, `is_dir` avant l'appel ; `is_dir($d) \|\| mkdir($d)` ; le `false` rendu se teste avant d'y lire une clé |
| Interface du socle appelée trop tôt, obsolète ou avec un mauvais type | Message du socle | L'événement, le nom ou le type que donne le message, lu dans le socle installé, et non l'ancien appel tu |
| Octets émis hors de PHP | Aucun message tant que rien n'envoie d'en-tête ; un fichier téléchargé est abîmé | `bytesOutsidePhp` de `lint-matrix` ; retirer la marque d'ordre des octets, les blancs, la balise fermante en fin de fichier |
| Appel distant par une fonction de fichier | Message qui écrit l'adresse et sa clé d'accès au journal | Le client HTTP du socle, qui rend l'échec au lieu de l'afficher : même délai, même issue sur échec, réponse refusée hors du statut de succès. Une clé déjà au journal de production se signale |

Un message qui trahit un défaut (nom mal écrit, source débranchée) ne se comble pas : [correctifs.md](correctifs.md), lot final.

## Retirer un masque

L'ordre protège la production : un masque retiré trop tôt affiche ses avertissements aux visiteurs ou en remplit le journal.

1. Enregistrer aux deux bouts, masque en place, avec les états de [execution.md](execution.md).
2. Corriger par famille, masque toujours en place.
3. Prouver : les mêmes passes rejouées, `log-diagnostics ... --baseline none` sort en 0, `compare-runs` sans écart avant et après.
4. Retirer tous les masques dans un même lot, `error-masks` sort en 0. Un masque posé dans un fichier agit sur tout ce qui s'exécute après lui : en laisser un annule le retrait des autres.
5. Reprouver : mêmes passes, sans écart ; `levelAtEnd` montre le niveau plein ; un témoin provoqué dans la copie apparaît au vrai journal.
6. Sur le serveur, avant de déployer le retrait : affichage des erreurs coupé (`display_errors`), journal actif et hors de la racine publique, valeurs lues depuis une page servie. Le masque cachait aussi l'affichage : sans ce réglage, son retrait montre chemins et adresses. Le réglage vit dans la configuration du serveur, jamais dans le code.

Les avertissements du code tiers paraissent alors au journal : chacun se lit d'abord à sa pile, une valeur fautive passée par le code maison se corrigeant chez l'appelant. Le reste se signale avec la version qui le corrige, et ne justifie ni de remettre un masque ni de toucher au tiers. Ceux d'un outil partagé se corrigent dans l'outil. Si leur volume gêne, le niveau du journal se règle sur le serveur, décision rendue à l'utilisateur.
