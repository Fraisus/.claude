---
name: migrating-php-versions
description: "Migrates the first-party code of any PHP project (CMS site, Composer app, framework, plain PHP) to a target PHP version without editing third-party code (core, dependencies, third-party plugins and themes, embedded libraries), and proves it by real execution, cheapest proof first: command line across the range, a served bench only for the rest. Modes: backward-compatible (lowest PHP in service up to the target, default) and direct (target only). Tools: step control, multi-version lint, symbol check, configuration diff, runs and HTTP replay compared, coverage, fingerprint, masked warnings. Use when asked: « passer en PHP 8.x », « compatibilité PHP 8.5 », « migrer / monter de version PHP », « dépréciations », « ça casse depuis le changement de PHP », « rendre notre thème / plugin compatible », « avec ou sans rétrocompatibilité », « PHP upgrade », « Rector », « PHPCompatibility ». NOT for updating a core, a dependency or a third-party plugin (reported, never done), nor for installing a server's PHP runtime."
---

# Migrer le code maison vers une version PHP

But : le code maison d'un projet tourne sous la version cible sans erreur ni dépréciation nouvelle, le code des autres est intact, et chaque affirmation du rapport repose sur une exécution. Deux versions pilotent tout : la **cible** et le **plancher** (la plus basse version sous laquelle le code doit continuer de tourner). Elles se demandent, se mesurent, puis règlent chaque étape. Ce skill ne contient aucune liste de ce qu'une version casse : ces faits se lisent à chaque chantier.

## Quatre règles

1. **Hors périmètre, rien ne s'écrit.** Le code tiers incompatible se signale avec la version qui le corrige chez son éditeur ; sa mise à jour se propose, elle ne se fait pas ici. Sans version corrigée (paquet marqué abandonné sur son registre, ou aucune version publiée qui tourne sur la plage), il reste tel quel : le rapport dit ce qui casse et sous quelle version, et s'il s'arrête déjà dans la plage, c'est un blocage de l'étape 3. Les services externes (CRM, routeur d'e-mails, API tierces) ne s'adaptent pas non plus : leur contrat reste celui de la production. Une empreinte prise avant le travail et vérifiée après le prouve.
2. **Les faits sur PHP se lisent, ils ne se récitent pas.** Deux sources : le message réel émis par le binaire cible, et le guide de migration officiel de chaque version traversée, de la version actuelle à la cible. Une liste de mémoire est périmée ou incomplète. Où et comment lire : [reference/recherche.md](reference/recherche.md).
3. **Un correctif n'est acquis qu'exécuté aux deux bouts de la plage**, plancher et cible, avec les mêmes entrées que l'ancienne écriture sous la version actuelle, et le même résultat. Ni un raisonnement sur « ce qui devrait marcher en 7.x » ni le contrôle de syntaxe ne remplacent le binaire.
4. **Ce qui n'a pas été exécuté se rend comme non vérifié, et chaque preuve porte son échelon.** « Compatible » ne se dit que d'un point d'entrée exécuté au plancher et à la cible avec la même entrée ; un correctif prouvé hors de son point d'entrée se dit « corrigé, vérifié isolément ». Le rapport liste les points d'entrée, chacun exécuté (à quel échelon) ou non couvert ; l'absence de message ne conclut rien pour les seconds.

## Échelons de preuve

Chaque constat et chaque point d'entrée se prouve à l'échelon le plus bas qui voit tout ce qui décide de son issue. Les échelons bas se font d'abord et en entier ; le banc servi ne s'ouvre que pour ce qu'ils laissent ouvert.

1. **Ligne de commande.** Un fichier, une fonction ou une commande exécutés par `scripts/run-cli.mjs` sous chaque binaire de la plage, chacun avec le fichier de configuration du serveur pour sa version. Suffit quand les valeurs qui arrivent au code se lisent dans le code. Coût : quelques secondes, aucun serveur.
2. **Application chargée en ligne de commande**, par l'outil de commande du socle quand il en a un : voit le socle et l'état des données, pas la requête ni la configuration par dossier.
3. **Banc servi**, rejoué par `scripts/replay.mjs`. Obligatoire dès que l'issue dépend de la requête, de la session, de l'état, de la configuration par dossier ou du mode d'exécution, d'un nom dynamique, ou pour conclure à une absence. Une fois le banc ouvert et le parcours enregistré, ce qui était acquis plus bas y repasse aussi : le rejeu ne coûte plus rien.

Outils, formats et montage de chaque échelon : [reference/execution.md](reference/execution.md).

## Le manifeste

Tout le déroulé s'appuie sur `manifest.json`, écrit dans un dossier de travail hors du projet et lu par les scripts :

```json
{
  "root": "/abs/path/to/project",
  "firstParty": ["path/relative/to/root"],
  "exclude": ["first-party/path/embedded-third-party"],
  "floor": "7.4",
  "target": "8.5"
}
```

`exclude` porte le code tiers logé à l'intérieur d'un dossier maison. `extensions` (défaut `["php"]`) liste toutes les extensions de fichier que le projet fait interpréter par PHP, relevées dans ses inclusions et dans la configuration du serveur : un fichier d'une extension absente n'est pas contrôlé, `php` compris quand la liste est donnée sans lui. `sources` nomme, à l'intérieur du périmètre, les scripts PHP sans extension (commande à ligne d'en-tête), contrôlés comme les autres. `skip` (défaut `[".git"]`) est optionnel. Manifeste, empreinte, journaux, passes, bancs d'essai et rapport vivent dans ce dossier : tout fichier écrit dans le projet hors périmètre fait échouer la vérification d'empreinte, à juste titre.

## Déroulé

`node scripts/check-steps.mjs <dossier de travail>` crée `plan.md` avec les lignes ci-dessous, à cocher au fur et à mesure. Le script qui fait la preuve, passes comprises, reçoit `--proof <dossier de travail>/<nom>.json`, et la ligne s'écrit `- [x] id : nom.json` (plusieurs fichiers séparés par des virgules) ; une étape sans script porte son résultat en une phrase ; `| raison` à la suite accepte un échec lu ; `- [-] id : raison` saute l'étape. Le contrôle sort en 1 tant qu'une ligne manque, a échoué, est sautée sans raison ou porte une preuve antérieure au dernier changement du périmètre. Il se lance avant tout rapport, et sa sortie y figure ; une demande de vérification seule s'arrête à `--until 5`.

- 1 `base` : branche confrontée à la référence, commits manquants comptés
- 1 `scope` : périmètre établi, empreinte prise, `fingerprint snapshot`
- 2 `masks` : ce qui masque les erreurs, `error-masks`
- 2 `start` : passes sous la version actuelle, `run-cli` ou `replay`
- 3 `blockers` : configuration et code tiers qui refusent la cible, `config-diff`
- 4 `decision` : réponse de l'utilisateur sur le périmètre, la cible, le plancher et le mode
- 5 `syntax` : `lint-matrix` aux deux bouts
- 5 `symbols` : `symbol-check` aux deux bouts
- 5 `static` : analyse statique, outil et résultat
- 5 `guide` : chaque section répondue, `guide check`
- 5 `entries` : points d'entrée et états à exercer
- 5 `tasks` : chaque tâche planifiée maison exécutée aux deux bouts, calendrier intact
- 5 `messages` : messages enregistrés aux deux bouts, masqués compris, `log-diagnostics`
- 5 `coverage` : code jamais exécuté, `coverage-report`
- 6 `fixes` : lots, motif et preuve de chacun
- 6 `unmasked` : masques retirés après les correctifs, `error-masks`
- 7 `syntax-after` : `lint-matrix`
- 7 `messages-after` : `log-diagnostics` avec `--baseline`
- 7 `same-result` : avant et après, plancher et cible, `compare-runs`
- 7 `tests` : essais du projet
- 7 `outside` : rien d'écrit hors périmètre, `fingerprint verify`
- 7 `deploy` : étape de déploiement rejouée

1. **Base et périmètre**, avant tout travail. Détail et preuves : [reference/perimetre.md](reference/perimetre.md).
   - La branche contient la branche dont part le déploiement en production, dite de référence : `git merge-base --is-ancestor <référence> <branche>` sort en 0. Sinon, le nombre de commits manquants (`git rev-list --count <branche>..<référence>`) se soumet avec le périmètre, et rien ne s'écrit sur cette base.
   - Une copie complète du serveur se confronte aux branches ; sans copie, le rapport dit la base non confrontée à la production.
   - Les conventions de l'organisation (branche de référence, outils partagés, déploiement) se lisent dans son skill d'organisation quand il en existe un.
   - Le code maison s'établit par preuves croisées, zones grises listées. Écrire `manifest.json` dans le dossier de travail, puis `node scripts/fingerprint.mjs snapshot <manifest> <snapshot> --keep <copie>` : empreinte de tout ce qui est hors périmètre, copie de tout ce qui est dedans. Un dossier écarté par `skip` n'est pas prouvé intact : le rapport le nomme.
2. **État de départ.** Sous la version actuelle, avant tout changement.
   - `node scripts/error-masks.mjs <manifest> --php <binaire>` localise ce qui masque les erreurs. Tant qu'un masque est actif, un journal vide ne prouve rien : chaque passe s'enregistre par `scripts/coverage-prepend.php`, qui voit les messages masqués sans modifier le projet ([reference/avertissements.md](reference/avertissements.md)).
   - Contrôle de syntaxe, essais du projet, passes de référence des étapes en ligne de commande ; le relevé servi se prend à l'ouverture du banc, s'il s'ouvre.
   - Ce qui y figure déjà reste hors des lots de compatibilité, sauf une dépréciation, confrontée aux retraits listés par le guide de chaque version traversée, et un avertissement qui annonce un arrêt de la cible. Le reste se corrige dans le lot final de l'étape 6.
3. **Blocages hors du code maison.** `node scripts/config-diff.mjs <php-actuel> <ini> <php-cible> <ini>`, chaque binaire avec le fichier de configuration du serveur pour sa version : extensions que la cible n'a plus, directives retirées, défauts changés. Chaque directive retirée ou changée se cherche dans le périmètre, dans la configuration que le projet pose lui-même (par dossier, serveur) et dans celle du serveur. S'y ajoutent les dépendances et le code tiers dont la contrainte de version ou le contrôle de syntaxe refuse la cible. Un blocage ici se rend à l'utilisateur avant de corriger quoi que ce soit : le site ne tournera pas, quel que soit l'état du code maison.
4. **Cible, plancher, mode.** Reprendre les deux versions de la demande ; celle qui manque se demande, jamais supposée. Puis mesurer et confronter :
   - plancher mesuré : la plus haute de ces valeurs, le minimum qu'exige le socle installé (CMS, framework), la borne basse déclarée par le projet, la plus basse version dont le binaire passe le contrôle de syntaxe sur tout le périmètre ;
   - plancher demandé plus bas que la mesure : le code ne tourne déjà plus sous cette version ; plus haut que la version encore en service : il existe une fenêtre où le site casse. Dans les deux cas l'écart se rend, il ne se tranche pas en silence ;
   - cible : la version doit être publiée et un binaire de cette version doit exister sur la machine. Vérifier, une cible peut être plus récente que ce que le modèle connaît ;
   - entre les deux : chaque version de la plage qui a un binaire sur la machine entre dans les contrôles en ligne de commande ; celles qui n'en ont pas, et celles par lesquelles la production passera sans avoir été servies sur le banc, sont listées au rapport comme non vérifiées.

   Le mode découle des deux versions. Plancher inférieur à la cible : **rétrocompatible**, rien n'est modernisé, chaque correctif vaut sur toute la plage. Plancher égal à la cible : **direct**, permis seulement si le code et la version de PHP basculent ensemble en production. Sans réponse sur la production, rétrocompatible.
5. **Diagnostic, sans rien modifier**, du moins cher au plus cher :
   - contrôle de syntaxe sur chaque binaire de la plage : `node scripts/lint-matrix.mjs <manifest> --php <binaire> [--php ...]` (`pathsWithoutSource` : dossiers déclarés où aucun fichier source n'a été trouvé ; `undeclaredPhp` : fichiers du périmètre qui portent une balise d'ouverture PHP sans être déclarés par `extensions` ni `sources`, code de sortie 1 tant que le manifeste ne les couvre pas ; un fichier qui ne fait que citer du PHP ou porte les mêmes signes dans un autre langage, documentation ou script client compacté, se nomme dans `notSource`, fichier ou dossier, après lecture) ;
   - symboles employés et introuvables, sans rien exécuter : `node scripts/symbol-check.mjs <manifest> --php <binaire> --ini <php.ini du serveur pour cette version> [--php ... --ini ...] [--defined-in <dossier> ...]`. `missing` : classe, fonction, constante, méthode statique ou constante de classe que le code maison emploie, qu'aucun fichier ne définit et que seule une partie des binaires fournit (retirée de PHP, extension absente de cette configuration) ; `definedNowhere` : fournie par aucun binaire ni aucun fichier lu, le code qui vit hors de la racine se donnant par `--defined-in` ; `strictArguments` : appels de fonctions de PHP à un paramètre déclaré tableau, objet ou seulement nombre, qui s'arrêtent à partir de PHP 8.0 quand la valeur est autre chose (`refused` : valeur écrite dans l'appel et refusée ; `toExercise` : les autres, à exercer avec la donnée qui y mène ; sans effet sur le code de sortie) ; lecture des listes : [reference/execution.md](reference/execution.md) ;
   - analyse statique réglée sur la plage, outils et réglages : [reference/outillage.md](reference/outillage.md) ;
   - guide officiel de chaque version traversée, lu en entier : `node scripts/guide.mjs fetch --from <version actuelle> --to <cible> --out <dossier>` enregistre chaque page en texte et liste ses sections ; le motif de chaque section, surtout de celles qui ne produisent aucun message, se cherche dans le périmètre et se note, puis `node scripts/guide.mjs check <dossier>/guide.json <notes.json>` sort en code 1 tant qu'une section reste sans réponse ([reference/recherche.md](reference/recherche.md)) ;
   - inventaire des points d'entrée depuis le code (pages, mais aussi tout ce qu'un envoi, un appel du code client, un événement ou une tâche déclenche), chacun rangé à son échelon, avec les états et les valeurs limites à y exercer (absent, vide, trop court, autre type, composant sans contenu, donnée enregistrée qui ouvre une branche) ; les échelons 1 et 2 s'exécutent aussitôt et se comparent entre versions ;
   - banc servi pour ce qui reste, journal trié contre la référence, résultats comparés, code jamais chargé et jamais exécuté mesuré : chaque entrée devient une étape du parcours ou une ligne « non couvert ». Tant que cette mesure manque, aucun rapport ne dit « compatible », seulement « compatible sur les chemins exercés ».
6. **Correctifs par lots**, un motif par lot, les lots prouvables à l'échelon 1 d'abord. Détail : [reference/correctifs.md](reference/correctifs.md). Dans l'ordre :
   - chercher la même écriture dans tout le périmètre, la corriger dans le même lot, prouver chaque occurrence ; celle qu'aucune exécution n'atteint ne se modifie pas à la main et entre au rapport ;
   - en mode rétrocompatible, écrire le correctif le plus petit qui vaut sur toute la plage, avec une brique du projet avant une écriture nouvelle ; en mode direct, la réécriture automatique est permise, relue lot par lot ;
   - après chaque lot : syntaxe sur la plage, rejeu, fichiers touchés comparés à la copie ;
   - ouvrir le lot final des notices déjà présentes une fois la compatibilité prouvée, puis retirer les masques et reprouver.

   Interdits :
   - changer une ligne qu'aucun défaut ni avertissement prouvé ne désigne : ni nettoyage ni restructuration ;
   - changer ce que la version actuelle rend, même quand cela ressemble à un défaut, ou monter un outil partagé, sans l'accord de l'utilisateur ;
   - combler une absence qui trahit un défaut par une valeur, une constante ou un repli que rien ne branchait, à plus forte raison pour le suivi, les leads, les e-mails et les envois au CRM ;
   - changer, déprogrammer ou désactiver une tâche planifiée : seul le code qu'elle exécute est corrigé. Seule exception, une copie locale de la production : sa configuration locale les empêche de se déclencher par une condition sur l'hôte local, jamais par une coupure sans condition, pour que la même configuration recopiée sur un serveur les laisse tourner.
7. **Preuve et rapport.** Les relevés de l'étape 2 et les passes de l'étape 5, sous la cible et, en mode rétrocompatible, sous le plancher :
   - aucune erreur ni dépréciation du périmètre absente de la référence ; le journal d'après correctifs se trie avec `--before <copie>`, sinon chaque ligne décalée par un correctif passe pour un défaut nouveau ;
   - essais verts, `compare-runs` sans écart, `node scripts/fingerprint.mjs verify <manifest> <snapshot>` sans écart ;
   - l'étape de déploiement elle-même rejouée sur la branche telle que la chaîne de déploiement la lance, installation récursive des sous-modules comprise ;
   - `check-steps` en 0, puis le rapport, écrit selon [reference/rapport.md](reference/rapport.md) : verdict en une phrase, défauts rangés par ce que perd celui qui utilise le projet, état du chantier.

Binaires PHP de la machine, avec la configuration que chacun charge par défaut : `node scripts/php-binaries.mjs [dossier à fouiller ...]` ; le fichier de configuration que le serveur donne à chaque version se cherche dans la configuration du serveur, il est rarement celui-là. Un seul arrêt avant d'écrire : périmètre, cible, plancher (demandé et mesuré) et mode se soumettent ensemble à l'utilisateur. Une demande de vérification seule (« est-ce compatible », « qu'est-ce qui casse ») s'arrête au rapport du diagnostic ; posée au cours d'un chantier de migration déjà ouvert, elle est la preuve de l'étape 7, et ce qu'elle trouve se corrige.

## Quand chercher

Ce skill ne prévoit pas chaque cas. Une recherche est due dès que :

- un message d'erreur ou de dépréciation ne dit pas lui-même par quoi remplacer ;
- plusieurs correctifs sont possibles, ou la validité d'un correctif au plancher est incertaine ;
- un écart apparaît sans message : résultat différent entre deux versions, essai qui change d'issue.

Sources et outil pour chacune : [reference/recherche.md](reference/recherche.md). Une recherche propose, l'exécution aux deux bouts tranche. Si rien ne tranche, le point entre au rapport comme non résolu, avec ce qui a été essayé.

## Pièges vérifiés

- **Un parcours de pages n'exécute que le code d'affichage.** Le code qui traite un envoi, répond à un appel du code client, réagit à un événement ou tourne en tâche planifiée n'est atteint par aucun lien : il reste hors du journal et hors de la comparaison, là où une erreur fatale ou un résultat changé coûte le plus.
- **Des données d'essai bien formées ne prouvent que le chemin prévu.** Les erreurs propres à une version sortent sur la valeur absente, vide, trop courte ou d'un autre type, et sur le composant encore sans contenu : un parcours qui ne rejoue que le contenu de production les manque toutes.
- **Un envoi rejoué sans la valeur que le serveur vient de délivrer est refusé à l'identique sous toutes les versions.** Deux refus identiques ne sont pas un comportement identique : l'étape capte sa valeur dans la réponse précédente et porte une attente qui prouve que le traitement a tourné.
- **Le contrôle de syntaxe ne voit que ce qui se décide à la compilation.** La plupart des dépréciations n'apparaissent qu'à l'exécution, sur le chemin réellement parcouru, et un appel à une fonction absente du plancher passe le contrôle de syntaxe au plancher puis tombe à l'exécution.
- **Une recherche de motif sans occurrence n'est pas une absence.** Le code appelé par nom dynamique lui échappe : le résultat se rend comme « recherche statique sans occurrence ».
- **Une version minimale déclarée n'est pas une mesure.** Un en-tête ou un champ de configuration peut annoncer une version que le code ne supporte plus depuis longtemps.
- **Le suivi par git ne désigne pas le code maison.** Un dépôt de site versionne couramment son socle et du code tiers.
- **Régler un outil de réécriture sur le plancher lui fait écarter les règles qui corrigent les dépréciations de la cible.** En mode rétrocompatible, la garde est le contrôle de syntaxe au plancher, jamais le filtre de l'outil.
- **Un binaire en ligne de commande sans la configuration du serveur n'a pas les mêmes extensions ni les mêmes directives**, et la configuration d'une version ne vaut pas pour une autre : des extensions deviennent intégrées, d'autres disparaissent.
- **Le serveur intégré de PHP n'est pas le serveur de production, et ne se comporte pas pareil d'une version à l'autre.** Il ignore la configuration par dossier du projet, et sans script de routage il ne route pas les mêmes adresses selon la version : un écart de banc imite un écart de version.
- **Un journal sans dépréciation ne prouve rien tant que le niveau de rapport n'est pas mesuré dans l'application.** Un socle ou un fichier de configuration le baisse souvent lui-même, quel que soit le réglage de PHP ; et un journal partagé par plusieurs projets ou plusieurs époques ne dit rien du chantier. Baisser le niveau de rapport ou ajouter `@` pour faire taire un message ne corrige rien et ne s'écrit pas ; un abaissement déjà présent se relève à l'étape 2, se retire après les correctifs et se nomme au rapport, avec ce qu'il cachait.
- **Une erreur identique au plancher et à la cible vient du banc d'essai ou du projet, pas de la version.** Cas vérifié : un serveur d'essai à un seul fil se bloque quand l'application se relit elle-même par HTTP.
- **PHP reformule et reclasse ses messages d'une version à l'autre.** Un défaut ancien peut ressembler à un défaut nouveau : le tri du journal le marque `baselineOnSameLine`, à relire, et `severityRaised` quand la ligne ne faisait qu'avertir et arrête maintenant l'exécution, à traiter d'abord.
- **Une erreur fatale cache tout ce qui s'exécute après elle**, sur la page et dans les adresses qu'on n'atteint qu'en la traversant : un correctif d'arrêt se suit d'une passe complète, d'autres messages paraissent derrière.
- **Monter un outil partagé (sous-module, dépendance) vers sa branche à jour fait entrer ses évolutions fonctionnelles** avec ses correctifs : le rendu se compare avant et après par un geste réel, scripts et styles compris, que la comparaison des réponses ne voit pas.
- **Un code qui compile partout ne prouve pas que le déploiement passe.** Un sous-module sans adresse dans `.gitmodules` fait échouer l'installation récursive des sous-modules de la chaîne de déploiement. Et un déploiement par différence de fichiers supprime sur le serveur ce que le dépôt retire, mais n'efface jamais un fichier exclu déjà présent : ce que la branche retire ou exclut se lit comme un effet en production, et retirer du dépôt un dossier qui doit rester sur le serveur (code tiers sorti du suivi) demande de l'exclure du déploiement dans le même commit.
- **Une dépréciation est rapportée là où elle se déclenche**, pas là où naît la valeur fautive. Signalée dans du code tiers, elle peut venir d'un appel maison : lire la pile avant de la classer.
- **L'extension de couverture change ce que le code produit**, surtout dans ses anciennes versions. Une passe mesurée ne se compare jamais.

## Évaluations

Scénarios, comportements attendus et projet d'essai : [evals/evals.json](evals/evals.json). Essais des scripts : `node --test tests/scripts.test.mjs`.
