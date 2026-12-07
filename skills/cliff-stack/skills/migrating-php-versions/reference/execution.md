# Exécution réelle : échelons, passes, journal

Sommaire : inventorier les points d'entrée · états et valeurs à exercer · échelon 1, ligne de commande · échelon 2, application chargée · échelon 3, banc servi · rejouer · comparer deux passes · mesurer le code jamais exécuté · croiser les symboles · trier le journal · changements silencieux.

Les rapports de `compare-runs`, `coverage-report`, `symbol-check` et `log-diagnostics` portent `howToRead` : ce que contient chacun de leurs champs présents et ce qu'on en fait. `run-cli` et `replay`, lancés sans argument, affichent le format complet de leurs étapes et de leurs options.

## Inventorier les points d'entrée

Chercher dans le code du périmètre, puis dans le code client qui l'accompagne :

- les adresses servies : pages, gabarits distincts, écrans d'administration ; toutes celles que la base rend (chaque contenu publié de chaque type visible, terme, auteur, archive, recherche, page absente), puis les liens suivis depuis chacune, jamais le seul plan du site, qui en omet ;
- chaque lecture de données reçues (corps de requête, paramètres, fichiers envoyés, en-têtes, témoins) : un traitement à exercer avec des données ;
- les routes, actions et points d'interface de programmation déclarés auprès du socle, et les appels du code client vers une adresse du projet ;
- les rappels enregistrés sur un événement du socle (enregistrement, connexion, suppression, envoi de message) ;
- les fichiers que le serveur exécute sur une requête directe, sans garde de chargement en tête : points d'entrée quels que soient leurs appelants, un lien extérieur au code pouvant s'en servir ;
- les commandes et les tâches planifiées, du système comme du socle : chaque tâche maison s'exécute au plancher et à la cible, calendrier intact ;
- le code PHP que le projet garde hors de ses fichiers (en base, dans un réglage) et exécute : aucun contrôle de syntaxe ne le voit.

Un composant s'appelle par le nom que porte sa déclaration, jamais par celui de son dossier. Celui que sa déclaration rend impossible à exécuter (gabarit de rendu absent, nom que rien n'enregistre) n'est pas un point d'entrée : il se range à part avec la preuve tirée de la déclaration, son code suit la règle des occurrences de même écriture de l'étape 6 dans le mode du chantier, et il se nomme au rapport, une déclaration pouvant être réparée plus tard.

Un point d'entrée ou un état qui ne s'exerce pas entre en « non couvert » avec sa raison. Un point d'entrée à effet extérieur (message envoyé, paiement, appel distant, écriture durable) s'exerce avec l'effet neutralisé dans l'environnement d'essai, jamais sauté en silence.

## États et valeurs à exercer

Chaque point d'entrée s'exerce dans ces états, relevés dans son code : ce qu'une ancienne version tolérait (un avertissement, un résultat neutre), une récente l'arrête.

- **Chaque valeur lue de l'extérieur** (requête, en-têtes, témoins, contenu enregistré, réglage, réponse d'un service) : bien formée, absente, vide, plus courte que ce que le code suppose (toute position, longueur ou découpe calculée sur elle), d'un autre type, tableau compris (`nom[]=x` arrive en tableau). Dans un calcul ou un paramètre numérique d'une fonction de PHP, en plus : non numérique, numérique en tête seulement (« 100px »), négative, fractionnaire sous 1 ; PHP 7 y avertit et calcule, PHP 8 s'arrête, et une fonction refuse une valeur hors de son domaine. Une valeur que l'appelant choisit librement passe en premier : n'importe qui peut envoyer la forme qui casse.
- **Chaque service distant en panne** : une passe entière du banc avec tout appel sortant refusé sur-le-champ, sans contacter de tiers ; 8.x arrête là une page qui compte, divise ou parcourt la réponse. Le moyen : un mandataire mort déclaré par `http_proxy` et `https_proxy`, que lit la bibliothèque réseau, avec l'interception des envois d'e-mail du CMS, qui garde la même issue aux deux bouts ; désactiver les fonctions réseau fabrique un écart de version (avertissement avant PHP 8, erreur fatale ensuite). Un rejeu d'envois coupe ainsi toute sortie réseau de PHP, sans quoi l'envoi part chez le service réel : un appel `curl` direct échappe aux filtres HTTP du CMS.
- **Chaque réponse distante incomplète** : reçue et vide (`{}`, `[]`, corps vide), sans la clé attendue, en message d'erreur du service. La panne ne l'exerce pas, le code testant souvent l'échec de l'appel et jamais le contenu : à l'échelon 1, la fonction qui lit la réponse reçoit ces formes à la place de la vraie.
- **La valeur vide que le socle rend réellement**, mesurée par un appel sous chaque bout, jamais supposée : selon son type, un champ vidé rend un tableau vide, une chaîne vide, `false` ou `null`, un champ jamais enregistré peut manquer de la liste rendue, une fiche sans aucun champ rendre `false` au lieu d'une liste. Les trois états s'exercent : une fonction de PHP qui exige un type (un tableau pour compter, parcourir ou joindre) s'arrête sur l'un et pas sur l'autre.
- **Chaque composant rendu à partir d'un contenu** : avec son contenu, et sans aucun, tel qu'après sa création ; son rendu dans un écran d'édition ou d'administration est un point d'entrée distinct.
- **Chaque branche qui dépend d'une donnée enregistrée** (réglage, contenu saisi en administration) : avec la valeur qui y mène, lue dans la condition. La base d'essai ne contient que ce qu'on y a mis ; les valeurs de la production se déduisent du code.
- **Chaque montant calculé puis arrondi ou mis en forme** (taxe, remise, mensualité, moyenne) : le calcul du projet exécuté sur toute la plage des valeurs possibles, et ses résultats comparés entre les deux bouts. L'arrondi change sans message sur les rares valeurs qui tombent sur une demi-unité, que les données du banc peuvent ne pas contenir (vérifié 2026-12 : un prix sur plusieurs centaines perd une unité entre 7.4 et 8.5).
- **Le code chargé par toutes les requêtes** (amorçage, fichier inclus partout, rappel sur un événement commun) passe avant le reste : une erreur y arrête tout ce qui le charge.

## Échelon 1 : ligne de commande

Pour une fonction, un fichier ou une commande dont les entrées se lisent dans le code. Les étapes s'écrivent dans le dossier de travail :

```json
[
  { "id": "codes-text", "file": "/abs/project/bin/task.php", "args": ["abc"], "expect": { "outcome": 0, "contains": "abc:" } },
  { "id": "label-null", "code": "require '/abs/project/src/helpers.inc'; var_export(label(null));" }
]
```

```
node scripts/run-cli.mjs <étapes.json> <dossier> --php <binaire> --ini <php.ini du serveur pour cette version> [--php ... --ini ...]
```

Tous les binaires de la plage présents sur la machine se donnent d'un coup. Le texte attendu (`contains`), ici comme pour `replay`, est une valeur que seul le traitement produit, jamais un nom de fichier, de fonction ou d'étape, qu'un message d'erreur de l'application pourrait citer. Code de sortie 1 dès qu'une étape échoue.

## Échelon 2 : application chargée

Quand le socle fournit un outil de commande qui charge l'application, les mêmes étapes l'appellent (`file` : l'outil, `args` : la commande).

## Échelon 3 : banc servi

- **Environnement d'essai** : copie ou instance d'essai, jamais le serveur ni les données de l'utilisateur ; si seul son serveur peut servir le projet sous la cible, le demander. Un serveur lancé pour le banc s'arrête par l'identifiant du processus relevé à son lancement, jamais par le nom du programme, qui couperait aussi les processus PHP de l'utilisateur.
- **Configuration du serveur** pour chaque version : son fichier de configuration PHP, extensions comprises, sans aucun avertissement de chargement au démarrage.
- **Valeurs effectives lues dans une requête servie par le projet**, pas en ligne de commande : niveau de rapport, chemin du journal, chaque directive que le projet pose dans sa propre configuration (par dossier, serveur), que le socle ou un fichier de configuration peuvent changer après PHP. Une valeur qui diffère de la production se corrige sur le banc ou se nomme au rapport. Quand le projet baisse lui-même le niveau, le journal ne sert pas : la passe s'enregistre ([avertissements.md](avertissements.md)).
- **Journal dédié à l'exécution**, vide au départ, avec un témoin (une dépréciation provoquée exprès dans le périmètre de la copie) laissé dans la passe de référence comme dans la passe cible : un journal vide ne se distingue pas d'un journal qui n'a rien reçu, et le témoin doit paraître dans les deux avant qu'on se fie à leur silence. Un journal partagé ou historique ne vaut qu'indice, borné au chantier par `--since` de `log-diagnostics`, et le rapport le dit.
- **Même routage sous chaque version** : avec le serveur intégré, un script de routage commun à toutes (vérifié 2026-12 : une adresse à extension de fichier inconnue rend 404 sous 7.4 et atteint le script d'index sous 8.5).
- **Un serveur capable de se répondre à lui-même** quand l'application se relit par HTTP : un serveur à un seul fil s'y bloque jusqu'au délai d'attente sous toutes les versions (page très lente ou en erreur à l'identique aux deux bouts, échec HTTP vers sa propre adresse au journal). Remède : plusieurs processus, ou un autre serveur pour les adresses relues.
- **Validé d'abord sous la version actuelle** : une étape qui y échoue n'apprend rien sur la cible.
- **État remis à zéro avant chaque passe**, ici comme à l'échelon 2 (données, sessions, fichiers écrits) : une passe partie de l'état laissé par la précédente ne se compare pas. Une seule passe à la fois par état partagé (base, sessions, compte d'essai) : deux passes simultanées se prennent leur session, et l'une échoue pour une raison qui n'est pas la version.

## Rejouer

Le parcours est un fichier écrit une fois et rejoué tel quel à chaque passe : référence sous la version actuelle, diagnostic sous la cible, preuve après correction, plancher. Les essais du projet passent d'abord. Un geste (clic, saisie, envoi) s'enregistre comme la requête qu'il émet, relevée dans le code client ou dans l'outil de parcours que le projet déclare.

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

- Chaque envoi porte une attente : un socle répond souvent par un statut de succès et un corps d'échec. Une sonde qui pose une valeur par un point d'extension prouve de même qu'elle atteint la ligne visée ; sinon elle descend d'un échelon (la fonction seule, comparée aux deux bouts).
- Ce que l'étape écrit ailleurs que dans sa réponse (lignes en base, message capturé, fichier produit) s'exporte en texte dans `<passe>/<id>/` après le rejeu, par copie, jamais par un lien vers l'état vivant : la comparaison porte sur tout ce dossier. Sans export, le rapport dit « données écrites non comparées » pour ce point d'entrée.

## Comparer deux passes

```
node scripts/compare-runs.mjs <passe A> <passe B> [--noise <passe A refaite>] [--ignore <id> ...]
```

Pour les passes de `run-cli` comme de `replay`. Code de sortie 1 dès qu'une étape diffère, manque, a échoué dans les deux passes, ou quand rien n'a été comparé.

- `--noise` : une troisième passe faite exactement comme A (même version, même état de départ), seule façon de masquer un mot volatil (jeton, date) ; sans elle, tout écart compte.
- `--ignore <id>` : une sonde qui diffère par construction (elle affiche la version), jamais un point d'entrée.
- Une sortie produite par une bibliothèque intégrée au binaire (image, compression) diffère d'octets entre deux versions sans que le code y soit pour rien : l'écart se lit au lieu de se corriger. Entre versions, elle se compare décodée (dimensions, pixels, contenu décompressé), à la main, et le rapport nomme l'étape avec cette comparaison ; à l'octet, seulement l'avant et l'après d'un correctif sous la même version.

## Mesurer le code jamais exécuté

La liste des points d'entrée dit ce qui a été appelé, pas ce qui a tourné dedans. Une passe de couverture le mesure pendant le diagnostic, avant le premier rapport, à part et jamais comparée.

1. Copier `scripts/coverage-prepend.php` dans le dossier de travail et vider le dossier `coverage` voisin s'il existe : le rapport additionne tout ce qu'il y trouve. Si le projet déclare déjà un `auto_prepend_file`, poser à côté de la copie un `prepend-chain.php` qui le requiert.
2. Lancer une passe sous une seule version (la cible, ou la plus récente qui a l'extension) avec Xdebug en mode couverture et `auto_prepend_file` pointant la copie : réglages du banc, ou `--define` de `run-cli`. Sans Xdebug, la même passe dit déjà quels fichiers ont été chargés ; elle relève aussi les messages de PHP, masqués compris ([avertissements.md](avertissements.md)).
3. `node scripts/coverage-report.mjs <manifest> <dossier coverage à côté de la copie> [--run-root <racine d'où la passe a tourné>]`, sortie enregistrée dans un fichier.

Code de sortie 1 quand le manifeste ne déclare pas tout le PHP du périmètre, 2 sans donnée exploitable ou sans extension de couverture : le rapport dit alors « couverture non mesurée », et la preuve reste au grain du point d'entrée.

## Croiser les symboles

```
node scripts/symbol-check.mjs <manifest> --php <binaire> --ini <php.ini du serveur pour cette version|none> [--php ... --ini ...]
     [--defined-in <dossier> ...] [--coverage <rapport de coverage-report, en fichier>]
```

Aucun fichier du projet n'est exécuté : les définitions se lisent dans tout fichier source sous la racine, code tiers compris, et sous chaque `--defined-in`, les emplois dans le périmètre seul. Chaque binaire dit ce qu'il fournit avec la configuration donnée : `--ini` est celle du serveur, sans quoi une extension chargée là-bas et absente ici devient une fausse alerte, et l'inverse un faux silence. Sans `--coverage`, une alerte peut venir d'un fichier que rien n'inclut.

Code de sortie 1 si `missing`, `definedNowhere` ou `definedOnlyInUnloaded` n'est pas vide, si un fichier du périmètre n'a pas pu être lu, si le manifeste ne déclare pas tout le PHP du périmètre ou si un binaire est inutilisable ; 2 quand rien n'a été contrôlé. Chaque entrée se lit avant de se corriger. Une alerte se lève en corrigeant le code ou en nommant le dossier qui définit le symbole, jamais en retirant le binaire qui la montre. Un rapport sans alerte est un indice, jamais une preuve d'absence (`notChecked` dit ce qu'il ne voit pas) : la preuve reste l'exécution des points d'entrée.

## Trier le journal

```
node scripts/log-diagnostics.mjs <manifest> <journal-version-actuelle> > reference.json
node scripts/log-diagnostics.mjs <manifest> <journal-cible> --baseline reference.json
```

Les statuts des passes se comparent avant de lire le tri : le journal d'une passe dont des étapes ont échoué pour une raison de banc présente comme nouvelles des entrées que la référence n'a jamais pu produire. Avec `--baseline`, code de sortie 1 s'il reste une entrée dans le périmètre, une entrée illisible, ou si aucune entrée du projet n'a été lue ; sans, il produit la référence et sort à 0. Un résultat vide accompagné de `warnings` n'est pas un résultat propre.

## Changements silencieux

Chaque section du guide officiel dont le motif a des occurrences dans le périmètre ([recherche.md](recherche.md)) se vérifie par l'exécution :

- occurrences en nombre vérifiable : chacune devient une étape (échelon 1 si ses entrées se lisent dans le code, sinon l'étape du parcours qui l'atteint), exécutée sous la version actuelle et sous la cible ; un écart est un défaut à corriger, une égalité se note comme vérifiée ;
- motif trop général pour être cherché, occurrences trop nombreuses, ou types connus seulement à l'exécution : le changement entre au rapport comme « non vérifiable par recherche », couvert seulement là où le parcours et la couverture montrent que le code a tourné aux deux bouts avec le même résultat.
