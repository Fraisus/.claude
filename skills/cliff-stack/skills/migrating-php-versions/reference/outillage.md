# Outillage d'analyse et de réécriture

## Règles d'emploi

- **Réutiliser d'abord ce que le projet déclare** : ses fichiers de configuration d'analyse, de style et d'essais, et ses commandes. Avant de se fier à ses essais, lire sur le registre de l'outil d'essais la plage de versions de PHP que sa version installée supporte : s'il ne couvre pas plancher et cible, les essais ne tournent qu'à un bout, et le rapport le dit.
- **Sinon installer dans un dossier d'outils hors du projet**, jamais dans ses dépendances. Lancer chaque outil par le chemin explicite du binaire PHP voulu.
- **Régler la version à la main dans chaque outil.** Sans réglage, la cible suit le fichier de dépendances du projet ou le binaire qui lance l'outil, et beaucoup de projets n'ont pas de fichier de dépendances maison.
- **Borner l'outil au périmètre** : chemins du manifeste en entrée, code tiers donné seulement comme source de symboles (dossiers à lire sans analyser, ou fichiers de signatures du socle à la version installée).
- **Étalonner** chaque outil sur un fichier témoin qui contient le défaut cherché et un témoin qui ne le contient pas, avant de se fier à son silence.
- **Version des outils : vérifier au moment de l'emploi** sur leur registre de paquets. L'état ci-dessous date.

## Rôles et état des outils (vérifié 2026-12, à revérifier)

| Rôle | Outil | État |
|---|---|---|
| Compatibilité de syntaxe et de fonctions sur une plage de versions | PHPCompatibility (règles pour PHP_CodeSniffer), paramètre `testVersion` en plage `plancher-cible` | La dernière version stable (9.x) ignore presque tout de PHP 8. La couverture récente n'existe qu'en pré-version 10, qui exige PHP_CodeSniffer 4. `testVersion` s'écrit toujours : sans lui, les contrôles de nouveautés sont coupés. |
| Symboles absents d'une version, conditions de version toujours vraies ou fausses | PHPStan, `phpVersion` en plage `min`/`max` | Stable. Ce n'est pas un vérificateur de compatibilité : il complète, il ne garde pas la syntaxe. |
| Réécriture automatique | Rector, jeux de règles par version | Stable. Les jeux par version se déclarent par la méthode de configuration prévue à cet effet ; les anciennes listes de niveaux sont dépréciées. |

Sources : registres Packagist des trois paquets, notes de version de leurs dépôts, documentation de configuration de PHPStan et de Rector.

## Réécriture automatique selon le mode

- **Mode direct** : du jeu de règles de la cible, seules celles qui répondent à une section du guide (retrait, dépréciation, changement de comportement), à blanc d'abord, puis appliquées par paliers de version ou par motif. La modernisation est hors chantier : elle grossit le diff et peut changer un résultat sans message. Un jeu complet appliqué d'un coup produit un diff que personne ne relit.
- **Mode rétrocompatible** : ne pas régler la cible de l'outil sur le plancher, il écarterait justement les règles qui corrigent les dépréciations de la cible. Choisir les règles une à une, les lancer à blanc, et n'en garder que celles dont la sortie passe le contrôle de syntaxe au plancher.
- **Les jeux de descente** transforment du code récent pour une vieille version. Ce n'est pas le mode rétrocompatible, qui ne modernise rien ; ils ne servent qu'à réparer une syntaxe trop récente introduite par erreur.
- **Une réécriture peut changer le comportement** tout en supprimant le message : chaque lot se prouve par les essais et l'exécution, pas par la disparition du diagnostic.

## Ce que l'outillage statique ne voit pas

Les dépréciations qui dépendent d'une valeur à l'exécution, le code appelé par nom dynamique (crochets, rappels en chaîne, inclusions calculées), les gabarits. D'où la source d'exécution réelle, obligatoire.
