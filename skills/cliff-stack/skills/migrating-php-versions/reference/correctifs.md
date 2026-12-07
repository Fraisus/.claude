# Corriger par lots

Sommaire : d'un défaut à son lot · choisir l'écriture · outil partagé · réécriture automatique · résultat changé sans message · contrôle après chaque lot · lot final des notices.

## D'un défaut à son lot

Un défaut trouvé par exécution est un motif avant d'être un cas : la même écriture se cherche dans tout le périmètre et se corrige dans le même lot. Chaque occurrence se prouve avant d'être tenue pour corrigée : par son point d'entrée, sinon isolément au plus bas échelon qui voit son issue, la fonction ou l'expression seule exécutée aux deux bouts avec les valeurs que le code lui donne. Une occurrence qu'aucun de ces deux moyens n'atteint n'est pas modifiée à la main : elle entre au rapport comme « même écriture, non exécutée, non corrigée », avec son emplacement.

## Choisir l'écriture

- Mode rétrocompatible : le correctif le plus petit qui reste valable sur toute la plage, choisi d'après l'historique des versions de la fonction dans le manuel ([recherche.md](recherche.md)) : une écriture commune aux deux bouts quand elle existe, sinon une condition de version ou un test d'existence avec repli.
- Une brique que le projet fournit déjà passe avant une écriture nouvelle, cherchée dans cet ordre : utilitaire du projet, dépendance déclarée, fonction du socle (CMS ou framework), bibliothèque standard. Deux conditions : son résultat ne dépend d'aucune valeur par défaut de PHP qui change sur la plage, et sa sortie est comparée à l'ancienne sur les valeurs exercées, car elle peut différer sur un autre point que celui qu'on corrige. Un utilitaire maison passe la même comparaison, et le correctif dû dans son propre code reste dû.

## Outil partagé

Monter un outil partagé embarqué (sous-module) vers sa version à jour ou garder celle de la production est une décision posée à l'utilisateur, jamais un choix silencieux. Une fois décidée, les pointeurs remontent du bas vers le haut (l'outil, puis l'outil qui l'embarque, puis le site), chaque nouveau pointeur vérifié descendant de l'ancien par `git merge-base --is-ancestor <ancien> <nouveau>` dans le dépôt de l'outil.

## Réécriture automatique

Permise en mode direct seulement, relue lot par lot. Elle modifie toutes les occurrences d'un motif : celles qu'aucune exécution n'a atteintes entrent au rapport comme « réécrite par l'outil, non exécutée ».

## Résultat changé sans message

Dans les deux modes, il se corrige en rétablissant sur toute la plage ce que la version actuelle rendait. Aligner la version actuelle sur le résultat de la cible modifie la production en service, même quand l'ancien résultat ressemble à un défaut : cela se rend à l'utilisateur avec les deux résultats et ne s'écrit que sur son accord.

## Contrôle après chaque lot

- Contrôle de syntaxe sur la plage, et rejeu des étapes de l'échelon où le lot se prouve.
- Comparaison des fichiers touchés à la copie, qui ne montre que les lignes visées, fins de ligne comprises : un outil de réécriture en flux les change sans le dire. Un état « avant » se reprend dans la copie, en octets, jamais dans la gestion de versions, qui peut les convertir.
- Tout écart de résultat au plancher entre avant et après un lot se nomme au rapport : régression, ou correction d'un défaut ancien.

## Lot final des notices

Ouvert une fois la compatibilité prouvée, pour les messages que la version actuelle émettait déjà. Ceux qui annoncent un arrêt de la cible avec une autre donnée n'attendent pas ce lot. Tri, correction type de chaque famille et ordre de retrait des masques : [avertissements.md](avertissements.md). Chaque emplacement se lit avant d'écrire.

- Une valeur légitimement absente rend celle que PHP produisait (`null`), complétée une fois à l'entrée du gabarit plutôt qu'à chaque lecture, sauf quand cette entrée est elle-même imprimée (props sérialisées dans la page).
- Une absence qui trahit un défaut (nom mal écrit, variable posée dans une seule branche, champ disparu de la configuration) ne se masque ni ne se comble. Sa correction se range dans l'une de trois classes :
  - restauration : ce qui fonctionnait avant, preuve à l'appui (historique, version précédente, production) ;
  - rebranchement prouvé : le code voisin ou l'historique montre clairement l'élément visé ;
  - invention : choisir une valeur, une constante, une source ou un repli que rien ne branchait, même quand une constante ou une variable voisine semble être celle qu'on visait.
- Les deux premières se gardent et se rendent au rapport avec l'avant et l'après. L'invention est interdite, à plus forte raison pour les données de suivi, les campagnes, les leads, les e-mails et les envois au CRM : la valeur que la production émet reste celle d'avant, et le défaut entre au rapport avec ce que l'utilisateur perd et la correction proposée, que l'utilisateur décide, puisqu'elle change ce que la production affiche, envoie ou enregistre.
