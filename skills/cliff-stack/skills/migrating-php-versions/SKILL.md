---
name: migrating-php-versions
description: "Migrates the first-party code of any PHP project (CMS site, Composer app, framework, plain PHP) to a target PHP version without ever editing third-party code (core, dependencies, third-party plugins and themes, embedded libraries), and proves it by real execution, cheapest proof first: command line across the range, a served bench only for what stays uncertain. Two modes: backward-compatible (lowest PHP in service up to the target, default) and direct (target only). Tools: multi-version lint, configuration diff, runs and HTTP replay compared across versions, coverage, fingerprint, log sorting. Use when asked: « passer en PHP 8.x », « compatibilité PHP 8.5 », « migrer / monter de version PHP », « dépréciations », « ça casse depuis le changement de PHP », « rendre notre thème / plugin compatible », « avec ou sans rétrocompatibilité », « PHP upgrade », « Rector », « PHPCompatibility ». NOT for updating a core, a dependency or a third-party plugin (reported, never done), nor for installing a server's PHP runtime."
---

# Migrer le code maison vers une version PHP

But : le code maison d'un projet tourne sous la version cible sans erreur ni dépréciation nouvelle, le code des autres est intact, et chaque affirmation du rapport repose sur une exécution. Deux versions pilotent tout : la **cible** et le **plancher** (la plus basse version sous laquelle le code doit continuer de tourner). Elles se demandent, se mesurent, puis règlent chaque étape. Ce skill ne contient aucune liste de ce qu'une version casse : ces faits se lisent à chaque chantier.

## Quatre règles

1. **Hors périmètre, rien ne s'écrit.** Le code tiers incompatible se signale avec la version qui le corrige chez son éditeur ; sa mise à jour se propose, elle ne se fait pas ici. Une empreinte prise avant le travail et vérifiée après le prouve.
2. **Les faits sur PHP se lisent, ils ne se récitent pas.** Deux sources : le message réel émis par le binaire cible, et le guide de migration officiel de chaque version traversée, de la version actuelle à la cible. Une liste de mémoire est périmée ou incomplète. Où et comment lire : [reference/recherche.md](reference/recherche.md).
3. **Un correctif n'est acquis qu'exécuté aux deux bouts de la plage**, plancher et cible, avec les mêmes entrées que l'ancienne écriture sous la version actuelle, et le même résultat. Ni un raisonnement sur « ce qui devrait marcher en 7.x » ni le contrôle de syntaxe ne remplacent le binaire.
4. **Ce qui n'a pas été exécuté se rend comme non vérifié, et chaque preuve porte son échelon.** « Compatible » ne se dit que d'un point d'entrée exécuté au plancher et à la cible avec la même entrée ; un correctif prouvé hors de son point d'entrée se dit « corrigé, vérifié isolément ». Le rapport s'ouvre sur la liste des points d'entrée, chacun exécuté (à quel échelon) ou non couvert ; l'absence de message ne conclut rien pour les seconds.

## Échelons de preuve

Chaque constat et chaque point d'entrée se prouve à l'échelon le plus bas qui voit tout ce qui décide de son issue. Les échelons bas se font d'abord et en entier ; le banc servi ne s'ouvre que pour ce qu'ils laissent ouvert.

1. **Ligne de commande.** Un fichier, une fonction ou une commande exécutés par `scripts/run-cli.mjs` sous chaque binaire de la plage, chacun avec le fichier de configuration du serveur pour sa version. Suffit quand les valeurs qui arrivent au code se lisent dans le code. Coût : quelques secondes, aucun serveur.
2. **Application chargée en ligne de commande**, par l'outil de commande du socle quand il en a un : voit le socle et l'état des données, pas la requête ni la configuration par dossier.
3. **Banc servi**, rejoué par `scripts/replay.mjs`. Obligatoire dès que l'issue dépend de la requête, de la session, de l'état, de la configuration par dossier ou du mode d'exécution, d'un nom dynamique, ou pour conclure à une absence. Une fois le banc ouvert et le parcours enregistré, ce qui était acquis plus bas y repasse aussi : le rejeu ne coûte plus rien.

Outils, formats et montage de chaque échelon : [reference/execution.md](reference/execution.md).

## Le manifeste

Tout le déroulé s'appuie sur un fichier JSON écrit hors du projet, lu par les scripts :

```json
{
  "root": "/abs/path/to/project",
  "firstParty": ["path/relative/to/root"],
  "exclude": ["first-party/path/embedded-third-party"],
  "floor": "7.4",
  "target": "8.5"
}
```

`exclude` porte le code tiers logé à l'intérieur d'un dossier maison. `extensions` (défaut `["php"]`) liste toutes les extensions de fichier que le projet fait interpréter par PHP, relevées dans ses inclusions et dans la configuration du serveur : un fichier d'une extension absente n'est pas contrôlé, `php` compris quand la liste est donnée sans lui. `sources` nomme les scripts PHP sans extension (commande à ligne d'en-tête), contrôlés comme les autres. `skip` (défaut `[".git"]`) est optionnel. Manifeste, empreinte, journaux, passes, bancs d'essai et rapport vivent dans un dossier de travail hors du projet : tout fichier écrit dans le projet hors périmètre fait échouer la vérification d'empreinte, à juste titre.

## Déroulé

1. **État de départ.** Sous la version actuelle du projet, avant tout changement : contrôle de syntaxe, essais du projet, passes de référence des étapes en ligne de commande ; le relevé servi se prend à l'ouverture du banc, s'il s'ouvre. Ce qui y figure déjà n'appartient pas au chantier et se signale à part, sauf une dépréciation : elle se confronte aux retraits listés par le guide de chaque version traversée, car elle annonce ce qui casse plus haut.
2. **Périmètre.** Établir le code maison par preuves croisées, zones grises listées : [reference/perimetre.md](reference/perimetre.md). Écrire le manifeste, puis `node scripts/fingerprint.mjs snapshot <manifest> <snapshot> --keep <copie>` : l'empreinte de tout ce qui est hors périmètre (par contenu pour les fichiers source, par taille et date pour les autres), et une copie de tous les fichiers du périmètre tels qu'ils sont (retour arrière quand le projet n'a pas de gestion de versions, repère de lignes pour le tri du journal). Un dossier écarté de l'empreinte par `skip` n'est pas prouvé intact : le rapport le nomme.
3. **Blocages hors du code maison.** `node scripts/config-diff.mjs <php-actuel> <ini> <php-cible> <ini>`, chaque binaire avec le fichier de configuration du serveur pour sa version : extensions que la cible n'a plus, directives retirées, défauts changés. Chaque directive retirée ou changée se cherche dans le périmètre, dans la configuration que le projet pose lui-même (par dossier, serveur) et dans celle du serveur. S'y ajoutent les dépendances et le code tiers dont la contrainte de version ou le contrôle de syntaxe refuse la cible. Un blocage ici se rend à l'utilisateur avant de corriger quoi que ce soit : le site ne tournera pas, quel que soit l'état du code maison.
4. **Cible, plancher, mode.** Reprendre les deux versions de la demande ; celle qui manque se demande, jamais supposée. Puis mesurer et confronter :
   - plancher mesuré : la plus haute de ces valeurs, le minimum qu'exige le socle installé (CMS, framework), la borne basse déclarée par le projet, la plus basse version dont le binaire passe le contrôle de syntaxe sur tout le périmètre ;
   - plancher demandé plus bas que la mesure : le code ne tourne déjà plus sous cette version ; plus haut que la version encore en service : il existe une fenêtre où le site casse. Dans les deux cas l'écart se rend, il ne se tranche pas en silence ;
   - cible : la version doit être publiée et un binaire de cette version doit exister sur la machine. Vérifier, une cible peut être plus récente que ce que le modèle connaît ;
   - entre les deux : chaque version de la plage qui a un binaire sur la machine entre dans les contrôles en ligne de commande ; celles qui n'en ont pas, et celles par lesquelles la production passera sans avoir été servies sur le banc, sont listées au rapport comme non vérifiées.

   Le mode découle des deux versions. Plancher inférieur à la cible : **rétrocompatible**, rien n'est modernisé, chaque correctif vaut sur toute la plage. Plancher égal à la cible : **direct**, permis seulement si le code et la version de PHP basculent ensemble en production. Sans réponse sur la production, rétrocompatible.
5. **Diagnostic, sans rien modifier**, du moins cher au plus cher :
   - contrôle de syntaxe sur chaque binaire de la plage : `node scripts/lint-matrix.mjs <manifest> --php <binaire> [--php ...]` (`pathsWithoutSource` : dossiers déclarés où aucun fichier source n'a été trouvé, à confronter à `extensions`) ;
   - analyse statique réglée sur la plage, outils et réglages : [reference/outillage.md](reference/outillage.md) ;
   - guide officiel de chaque version traversée, lu en entier : chaque changement incompatible, surtout ceux qui ne produisent aucun message, se cherche dans le périmètre ;
   - inventaire des points d'entrée depuis le code (pages, mais aussi tout ce qu'un envoi, un appel du code client, un événement ou une tâche déclenche), chacun rangé à son échelon ; les échelons 1 et 2 s'exécutent aussitôt et se comparent entre versions ;
   - banc servi pour ce qui reste, journal trié contre la référence, résultats comparés, code jamais exécuté mesuré.
6. **Correctifs par lots**, un motif par lot, les lots prouvables à l'échelon 1 d'abord. Mode rétrocompatible : le correctif le plus petit qui reste valable sur toute la plage, choisi d'après l'historique des versions de la fonction dans le manuel ([reference/recherche.md](reference/recherche.md)) : une écriture commune aux deux bouts quand elle existe, sinon une condition de version ou un test d'existence avec repli. Mode direct : la réécriture automatique est permise, relue lot par lot. Dans les deux modes, un résultat qui change sans message se corrige en rétablissant sur toute la plage ce que la version actuelle rendait. Aligner la version actuelle sur le résultat de la cible modifie la production en service, même quand l'ancien résultat ressemble à un défaut : cela se rend à l'utilisateur avec les deux résultats et ne s'écrit que sur son accord. Après chaque lot : contrôle de syntaxe sur la plage, puis rejeu des étapes de l'échelon où le lot se prouve.
7. **Preuve et rapport.** Les mêmes relevés qu'à l'étape 1 et les mêmes passes qu'à l'étape 5, sous la cible et, en mode rétrocompatible, sous le plancher : aucune erreur ni dépréciation du périmètre absente de la référence, essais verts, `compare-runs` sans écart, `node scripts/fingerprint.mjs verify <manifest> <snapshot>` sans écart. Le journal d'après correctifs se trie avec `--before <copie>`, sinon chaque ligne décalée par un correctif passe pour un défaut nouveau. Le rapport rend, dans cet ordre : points d'entrée exécutés (avec leur échelon) et non couverts ; code du périmètre jamais exécuté, ou « couverture non mesurée » ; versions de la plage non vérifiées ; écarts entre le banc et la production (système, serveur, configuration) ; corrigé ; restant ; code tiers à mettre à jour ; ordre de déploiement (code compatible d'abord, bascule de PHP ensuite), suivi d'une période de lecture du journal de production, seule preuve pour les branches que les données d'essai n'atteignent pas.

Binaires PHP de la machine, avec la configuration que chacun charge par défaut : `node scripts/php-binaries.mjs [dossier à fouiller ...]` ; le fichier de configuration que le serveur donne à chaque version se cherche dans la configuration du serveur, il est rarement celui-là. Un seul arrêt avant d'écrire : périmètre, cible, plancher (demandé et mesuré) et mode se soumettent ensemble à l'utilisateur.

## Quand chercher

Ce skill ne prévoit pas chaque cas. Une recherche est due dès que :

- un message d'erreur ou de dépréciation ne dit pas lui-même par quoi remplacer ;
- plusieurs correctifs sont possibles, ou la validité d'un correctif au plancher est incertaine ;
- un écart apparaît sans message : résultat différent entre deux versions, essai qui change d'issue.

Sources et outil pour chacune : [reference/recherche.md](reference/recherche.md). Une recherche propose, l'exécution aux deux bouts tranche. Si rien ne tranche, le point entre au rapport comme non résolu, avec ce qui a été essayé.

## Pièges vérifiés

- **Un parcours de pages n'exécute que le code d'affichage.** Le code qui traite un envoi, répond à un appel du code client, réagit à un événement ou tourne en tâche planifiée n'est atteint par aucun lien : il reste hors du journal et hors de la comparaison, là où une erreur fatale ou un résultat changé coûte le plus.
- **Un envoi rejoué sans la valeur que le serveur vient de délivrer est refusé à l'identique sous toutes les versions.** Deux refus identiques ne sont pas un comportement identique : l'étape capte sa valeur dans la réponse précédente et porte une attente qui prouve que le traitement a tourné.
- **Le contrôle de syntaxe ne voit que ce qui se décide à la compilation.** La plupart des dépréciations n'apparaissent qu'à l'exécution, sur le chemin réellement parcouru, et un appel à une fonction absente du plancher passe le contrôle de syntaxe au plancher puis tombe à l'exécution.
- **Une recherche de motif sans occurrence n'est pas une absence.** Le code appelé par nom dynamique lui échappe : le résultat se rend comme « recherche statique sans occurrence ».
- **Une version minimale déclarée n'est pas une mesure.** Un en-tête ou un champ de configuration peut annoncer une version que le code ne supporte plus depuis longtemps.
- **Le suivi par git ne désigne pas le code maison.** Un dépôt de site versionne couramment son socle et du code tiers.
- **Régler un outil de réécriture sur le plancher lui fait écarter les règles qui corrigent les dépréciations de la cible.** En mode rétrocompatible, la garde est le contrôle de syntaxe au plancher, jamais le filtre de l'outil.
- **Un binaire en ligne de commande sans la configuration du serveur n'a pas les mêmes extensions ni les mêmes directives**, et la configuration d'une version ne vaut pas pour une autre : des extensions deviennent intégrées, d'autres disparaissent.
- **Le serveur intégré de PHP n'est pas le serveur de production, et ne se comporte pas pareil d'une version à l'autre.** Il ignore la configuration par dossier du projet, et sans script de routage il ne route pas les mêmes adresses selon la version : un écart de banc imite un écart de version.
- **Un journal sans dépréciation ne prouve rien tant que le niveau de rapport n'est pas mesuré dans l'application.** Un socle ou un fichier de configuration le baisse souvent lui-même, quel que soit le réglage de PHP ; et un journal partagé par plusieurs projets ou plusieurs époques ne dit rien du chantier.
- **Une erreur identique au plancher et à la cible vient du banc d'essai ou du projet, pas de la version.** Cas vérifié : un serveur d'essai à un seul fil se bloque quand l'application se relit elle-même par HTTP.
- **PHP reformule et reclasse ses messages d'une version à l'autre.** Un défaut ancien peut ressembler à un défaut nouveau : le tri du journal le marque `baselineOnSameLine`, à relire, et `severityRaised` quand la ligne ne faisait qu'avertir et arrête maintenant l'exécution, à traiter d'abord.
- **Une dépréciation est rapportée là où elle se déclenche**, pas là où naît la valeur fautive. Signalée dans du code tiers, elle peut venir d'un appel maison : lire la pile avant de la classer.
- **L'extension de couverture change ce que le code produit**, surtout dans ses anciennes versions. Une passe mesurée ne se compare jamais.

## Évaluations

Scénarios, comportements attendus et projet d'essai : [evals/evals.json](evals/evals.json). Essais des scripts : `node --test tests/scripts.test.mjs`.
