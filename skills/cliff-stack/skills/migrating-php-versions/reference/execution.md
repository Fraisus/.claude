# Exécution réelle : échelons, passes, journal

L'exécution est la seule source qui voit les dépréciations d'exécution et les changements sans message. Elle ne vaut que pour le code réellement parcouru.

Sommaire : inventorier les points d'entrée · états et valeurs à exercer · échelon 1, ligne de commande · échelon 2, application chargée · échelon 3, banc servi · rejouer · comparer deux passes · mesurer le code jamais exécuté · croiser les symboles · trier le journal · lire le résultat · changements silencieux.

## Inventorier les points d'entrée

La liste se tire du code du périmètre, pas de la navigation : un lien ne mène qu'au code d'affichage. Chercher dans le périmètre, puis dans le code client qui l'accompagne :

- les adresses servies : pages, gabarits distincts, écrans d'administration ; toutes celles que la base rend (chaque contenu publié de chaque type visible, terme, auteur, archive, recherche, page absente), puis les liens suivis depuis chacune, jamais le seul plan du site, qui en omet ;
- le code qui lit des données reçues (corps de requête, paramètres, fichiers envoyés, en-têtes, témoins) : chaque lecture désigne un traitement à exercer avec des données ;
- les routes, actions et points d'interface de programmation déclarés auprès du socle, et les appels que le code client fait vers une adresse du projet ;
- les rappels enregistrés sur un événement du socle (enregistrement, connexion, suppression, envoi de message) ;
- les fichiers que le serveur exécute sur une requête directe, sans passer par le socle (aucune garde de chargement en tête) : chacun est un point d'entrée quels que soient ses appelants, un lien extérieur au code pouvant s'en servir ;
- les commandes et les tâches planifiées, celles du système comme celles du socle : chaque tâche maison s'exécute au plancher et à la cible comme tout point d'entrée, sans que son calendrier change ;
- le code PHP que le projet garde hors de ses fichiers (en base, dans un réglage) et exécute : il n'est dans aucun contrôle de syntaxe.

Un composant s'appelle par le nom que porte sa déclaration, jamais par celui de son dossier. Un composant que sa déclaration rend impossible à exécuter (gabarit de rendu absent, nom que rien n'enregistre) n'est pas un point d'entrée : il se range à part, avec la preuve tirée de la déclaration, et son code suit la règle des occurrences de même écriture de l'étape 6, dans le mode du chantier, et se nomme au rapport, une déclaration pouvant être réparée plus tard.

Chaque ligne reçoit l'échelon le plus bas qui voit tout ce qui décide de son issue, puis finit dans l'une de deux colonnes : exécutée au plancher et à la cible avec la même entrée, ou non couverte, avec la raison. Un point d'entrée à effet extérieur (message envoyé, paiement, appel distant, écriture durable) s'exerce avec l'effet neutralisé dans l'environnement d'essai ; il ne se saute pas en silence.

## États et valeurs à exercer

Une entrée bien formée ne parcourt que le chemin prévu, et c'est sur les autres que les versions diffèrent : ce qu'une ancienne version tolérait d'une valeur absente, vide, trop courte ou d'un autre type (un avertissement, un résultat neutre), une version récente l'arrête par une erreur. Chaque point d'entrée s'exerce donc dans plusieurs états, relevés dans son code :

- **Chaque valeur lue de l'extérieur** (requête, en-têtes, témoins, contenu enregistré, réglage, réponse d'un service) : présente et bien formée, absente, vide, plus courte que ce que le code suppose (toute position, longueur ou découpe calculée sur elle), et d'un autre type que celui attendu, tableau compris (un paramètre de requête écrit `nom[]=x` arrive en tableau). Une valeur qui entre dans un calcul ou dans un paramètre numérique d'une fonction de PHP s'exerce en plus non numérique, numérique en tête seulement (« 100px »), négative, et fractionnaire sous 1 : PHP 7 y avertit et calcule, PHP 8 s'arrête, et une fonction refuse une valeur hors de son domaine. Une valeur que l'appelant choisit librement s'exerce en priorité : n'importe qui peut envoyer la forme qui casse.
- **Chaque service distant en panne** : une passe entière du banc avec tout appel sortant refusé sur-le-champ (un mandataire qui ferme chaque connexion) exerce d'un coup l'absence de chaque réponse distante, sans contacter de tiers. C'est sur elle que 8.x arrête une page qui compte, divise ou parcourt cette réponse. Un rejeu d'envois (formulaires) coupe de la même façon toute sortie réseau de PHP, sans quoi un envoi rejoué part chez le service réel : un appel `curl` direct échappe aux filtres HTTP du CMS, qui ne suffisent donc pas. Désactiver les fonctions réseau change l'issue d'une version à l'autre (avertissement avant PHP 8, erreur fatale ensuite) et fabrique un écart de version ; un mandataire mort déclaré par les variables d'environnement que lit la bibliothèque réseau (`http_proxy`, `https_proxy`), avec l'interception des envois d'e-mail du CMS, garde la même issue des deux côtés.
- **Chaque réponse distante incomplète** : reçue et vide (`{}`, `[]`, corps vide), sans la clé attendue, en message d'erreur du service. La panne ne l'exerce pas : le code teste souvent l'échec de l'appel et jamais le contenu. L'essai se fait à l'échelon 1, la fonction qui lit la réponse recevant ces formes à la place de la vraie.
- **La valeur vide est celle que le socle rend réellement**, mesurée par un appel sous chaque bout de la plage, jamais supposée : un champ vidé rend selon son type un tableau vide, une chaîne vide, `false` ou `null`, un champ jamais enregistré peut manquer de la liste que le socle rend, et une fiche sans aucun champ rendre `false` au lieu d'une liste ; les trois états s'exercent, et ce sont les appels de fonctions de PHP qui exigent un type (un tableau pour compter, parcourir ou joindre) qui s'arrêtent sur l'une et pas sur l'autre.
- **Chaque composant rendu à partir d'un contenu** : avec son contenu, et sans aucun, tel qu'il est juste après sa création. S'il se rend aussi dans un écran d'édition ou d'administration, cet écran est un point d'entrée distinct.
- **Chaque branche qui dépend d'une donnée enregistrée** (réglage, contenu saisi en administration) : avec la valeur qui y mène, lue dans la condition du code. La base d'essai ne contient que les valeurs qu'on y a mises ; celles de la production, inconnues, se déduisent du code.
- **Le code chargé par toutes les requêtes** (amorçage, fichier inclus partout, rappel sur un événement commun) : ses valeurs limites passent avant les autres, une erreur y arrête tout ce qui le charge.

Un état qui ne s'exerce pas (valeur impossible à produire sur le banc) entre dans la colonne « non couverte » avec sa raison, comme un point d'entrée.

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
- `expect` (`outcome` : code de sortie, `contains` : texte de la sortie standard qui prouve que le traitement a tourné ; la sortie d'erreur ne compte pas, un avertissement cite des chemins et des noms). Les messages que PHP affiche lui-même sont écartés de la recherche, sur les deux sorties ; le texte attendu reste une valeur que seul le traitement produit, jamais un nom de fichier, de fonction ou d'étape, qu'un message d'erreur de l'application pourrait citer. Une étape sans attente est rendue `unproven`. Le script sort en code 1 sur une attente manquée, sur une étape qui sort en erreur sans que son attente nomme ce code de sortie, ou sur une étape dont la sortie porte une erreur fatale de PHP, attente remplie ou non : un texte affiché avant un plantage ne prouve pas le traitement. Les mots d'une erreur fatale suivis de deux-points suffisent, où qu'ils soient dans la sortie, balise de fin échappée ou non (texte JSON, entités HTML) : un site qui retraite sa page en change la forme. Une étape dont le traitement affiche légitimement ces mots (lecture d'un journal, message de l'application) le déclare par `"errorTextExpected": true`, après lecture de sa sortie ; sa propre erreur fatale n'est alors plus vue par cet outil, seulement par la comparaison et le journal.
- `"timeout"` (millisecondes, une minute par défaut) borne une étape : arrêtée à cette limite, elle échoue sans code de sortie et son `meta.json` en porte la raison (`reason`).
- Une étape `code` qui contient des barres obliques inverses ou des guillemets demande un double échappement en JSON : écrire ce code dans un fichier du dossier de travail et le donner par `file`.
- `--define clé=valeur` passe un réglage à PHP ; le script met la valeur entre guillemets, PHP lisant sinon un `~` ou un mot nu comme une expression.
- Un correctif s'y prouve par trois passes sur les mêmes étapes : ancienne écriture sous la version actuelle, nouvelle au plancher, nouvelle à la cible, comparées deux à deux.

## Échelon 2 : application chargée

Quand le socle fournit un outil de commande qui charge l'application, les mêmes étapes l'appellent (`file` : l'outil, `args` : la commande). Il voit le socle et les données, pas la requête ni la configuration par dossier. Remettre les données dans le même état avant chaque passe.

## Échelon 3 : banc servi

- **Environnement d'essai**, selon les règles d'isolement de la méthode : copie ou instance d'essai, jamais le serveur ni les données de l'utilisateur. Un serveur lancé pour le banc s'arrête par l'identifiant du processus relevé à son lancement, jamais par le nom du programme : un arrêt par nom coupe aussi les processus PHP de l'utilisateur. Si seul son serveur peut servir le projet sous la version cible, le demander.
- **Même configuration que le serveur** pour la version utilisée : fichier de configuration PHP de cette version, extensions comprises. Vérifier au démarrage que le binaire n'émet aucun avertissement de chargement.
- **Valeurs effectives mesurées dans l'application.** Lire depuis une requête servie par le projet, pas depuis la ligne de commande : le niveau de rapport, le chemin du journal, et chaque directive que le projet pose dans sa propre configuration (par dossier, serveur). Le socle ou un fichier de configuration peuvent les changer après PHP, et le serveur intégré ignore la configuration par dossier. Une valeur qui diffère de la production se corrige sur le banc ou se nomme au rapport. Un témoin (une dépréciation provoquée exprès dans le périmètre de la copie) doit apparaître au journal avant de se fier à son silence. Quand le projet baisse lui-même le niveau, le journal ne sert pas : la passe s'enregistre ([avertissements.md](avertissements.md)).
- **Même routage sous chaque version.** Avec le serveur intégré, un script de routage commun à toutes les versions du banc : sans lui, la même adresse n'atteint pas le même code selon la version (vérifié 2026-12 : une adresse à extension de fichier inconnue rend 404 sous 7.4 et atteint le script d'index sous 8.5).
- **Serveur d'essai capable de se répondre à lui-même.** Une application qui se relit par HTTP (ses propres fichiers, sa propre interface de programmation) bloque un serveur à un seul fil jusqu'au délai d'attente, sous toutes les versions. Signe : page très lente ou en erreur à l'identique au plancher et à la cible, avec un échec de requête HTTP vers sa propre adresse au journal. Remède : un serveur à plusieurs processus, ou faire servir par un autre serveur les adresses que l'application relit.
- **Le banc se valide d'abord sous la version actuelle** : une étape qui y échoue n'apprend rien sur la cible.
- **Journal dédié à l'exécution**, vide au départ. Si seul un journal partagé ou historique existe, il ne vaut qu'indice : le borner au chantier par `--since`, et le dire dans le rapport.
- **État remis à zéro avant chaque passe** (données, sessions, fichiers écrits) : une passe qui part de l'état laissé par la précédente ne se compare pas. Une seule passe à la fois par état partagé (base, sessions, compte d'essai) : deux passes simultanées se prennent leur session, et l'une échoue pour une raison qui n'est pas la version.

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
- `expect` (`outcome` : statut, `contains` : texte qui prouve que le traitement a tourné). Chaque envoi en porte une, avec un texte que seul le traitement produit : un socle répond souvent par un statut de succès et un corps d'échec, et deux refus identiques passeraient pour un comportement identique. Une sonde qui pose une valeur par un point d'extension prouve de la même façon qu'elle atteint la ligne visée ; si elle ne l'atteint pas, elle descend d'un échelon (la fonction seule, comparée aux deux bouts). Une sortie qui porte une erreur fatale affichée par PHP, sur la sortie standard, la sortie d'erreur ou dans la page, fait échouer l'étape quel que soit son statut ou son code de sortie (`phpError`).
- Les témoins sont gardés d'une étape à l'autre. Le script ne sort jamais de l'adresse du banc. Code de sortie 1 dès qu'une attente est manquée ou qu'une étape échoue.
- Ce que l'étape écrit ailleurs que dans sa réponse (lignes en base, message capturé, fichier produit) s'exporte en texte dans le dossier de l'étape, `<passe>/<id>/`, après le rejeu, par copie et jamais par un lien vers l'état vivant (un même fichier atteint depuis les deux passes est rendu comme un écart) : la comparaison porte sur tout le dossier. Sans export, le rapport dit « données écrites non comparées » pour ce point d'entrée.

## Comparer deux passes

```
node scripts/compare-runs.mjs <passe A> <passe B> [--noise <passe A refaite>] [--ignore <id> ...]
```

Vaut pour les passes de `run-cli` comme de `replay`. Chaque fichier du dossier de l'étape, sous-dossiers compris, se compare octet par octet, et tout ce que l'étape a relevé compte (statut, adresse de redirection). Code de sortie 1 dès qu'une étape diffère, manque, a échoué dans les deux passes, ou quand rien n'a été comparé. Une sortie produite par une bibliothèque intégrée au binaire (image, compression) diffère d'octets entre deux versions sans que le code y soit pour rien : `compare-runs` la rend alors en écart, qui se lit au lieu de se corriger : entre versions elle se compare décodée (dimensions, pixels, contenu décompressé), à la main, et le rapport nomme l'étape avec cette comparaison ; à l'octet, seulement l'avant et l'après d'un correctif sous la même version.

- `--noise` : une troisième passe, faite exactement comme A (même version, même état de départ) ; donner A ou B est refusé, comme une passe de `run-cli` faite sous une autre version que A. Pour une passe de `replay`, la version est celle que le serveur annonce dans ses en-têtes ; s'il ne l'annonce pas, un avertissement demande de la vérifier à la main. Un mot qui diffère entre A et elle est volatil (jeton, date) : B peut porter un autre mot à cette place, rien d'autre. Une valeur vidée, un ajout, ou un morceau trop long pour être aligné mot à mot reste un écart. Une étape dont la passe de bruit n'a pas fini comme A n'est pas masquée, et un avertissement la nomme. Sans `--noise`, tout écart compte.
- `--ignore <id>` : une étape qui diffère par construction (elle affiche la version). Listée dans `ignored`, jamais comptée ; à réserver aux sondes, jamais à un point d'entrée.
- `bothFailed` : l'étape a échoué des deux côtés. Elle n'a pas atteint son traitement ; corriger le parcours ou le banc, ne rien conclure.
- `unproven` : étapes sans attente. Leur égalité ne prouve pas que le traitement a tourné.
- `masked` : nombre de fragments masqués par étape, à lire chacun : une valeur qui varie d'une passe à l'autre sous A masque toute valeur à cette place sous B, y compris devenue fixe (vérifié 2026-12 sur un identifiant d'objet, aléatoire sous 7.4, constant sous 8.5) ; `wholePieces` signale des morceaux entièrement volatils, sur lesquels rien n'a été comparé.
- `onVolatilePiece` sur un écart : le morceau porte aussi un fragment volatil, l'écart est à lire.

## Mesurer le code jamais exécuté

La liste des points d'entrée dit ce qui a été appelé, pas ce qui a tourné dedans. Une passe de couverture le mesure pendant le diagnostic, avant le premier rapport, et à part : elle ne se compare jamais, l'extension changeant ce que le code produit.

1. Copier `scripts/coverage-prepend.php` dans le dossier de travail, et vider le dossier `coverage` voisin s'il existe : le rapport additionne tout ce qu'il y trouve. Si le projet déclare déjà un `auto_prepend_file`, poser à côté de la copie un `prepend-chain.php` qui le requiert.
2. Lancer une passe sous une seule version (la cible, ou la plus récente qui a l'extension) avec Xdebug chargé en mode couverture et `auto_prepend_file` pointant la copie : réglages du banc, ou `--define` de `run-cli`.
3. `node scripts/coverage-report.mjs <manifest> <dossier coverage à côté de la copie> [--run-root <racine d'où la passe a tourné>]`.

`neverLoaded` : fichiers du périmètre qu'aucune étape n'a chargés. Cette liste ne demande pas l'extension de couverture : la copie relève aussi les fichiers que chaque exécution inclut, et une passe ordinaire avec le seul `auto_prepend_file` suffit (`loadedLinesUnmeasured` : fichiers chargés dont les lignes n'ont pas été comptées ; le code de sortie reste 2, les lignes n'étant pas mesurées). La même passe relève les messages de PHP, masqués compris ([avertissements.md](avertissements.md)). Le rapport, enregistré dans un fichier, se croise ensuite avec les symboles (section suivante) : un fichier jamais chargé peut être le seul à définir ce que du code chargé emploie. `undeclaredPhp` : PHP du périmètre que le manifeste ne déclare pas, absent des deux listes, code de sortie 1. `partlyRun` : lignes exécutables jamais exécutées dans les fichiers chargés. Chaque entrée devient soit une étape de plus dans le parcours, soit une ligne « jamais exécuté » du rapport. Code de sortie 2 sans donnée exploitable ; sans extension de couverture sur la machine, le rapport dit « couverture non mesurée » et la preuve reste au grain du point d'entrée.

## Croiser les symboles

```
node scripts/symbol-check.mjs <manifest> --php <binaire> --ini <php.ini du serveur pour cette version|none> [--php ... --ini ...]
     [--defined-in <dossier> ...] [--coverage <rapport de coverage-report, en fichier>]
```

Aucun fichier du projet n'est exécuté : classes, fonctions, constantes et membres statiques sont relevés par les jetons de PHP, définitions dans tout fichier source sous la racine (code tiers compris) et sous chaque `--defined-in`, emplois dans le périmètre seul. Chaque binaire dit ce qu'il fournit avec la configuration donnée : la liste ne vaut que si `--ini` est celle du serveur, une extension chargée là-bas et absente ici devenant une fausse alerte, et l'inverse un faux silence ; avec `--ini none`, un avertissement rappelle que les fonctions des extensions non chargées ne sont pas dans `strictArguments`. Les binaires répondent en ligne de commande : une fonction que seul le serveur web fournit ou retire n'est pas vue, elle se lit dans une page servie. Les noms se comparent sans casse, comme le fait PHP. Chaque binaire doit charger l'extension de lecture des jetons, sans quoi le script s'arrête au lieu de répondre. Le journal que nomme le fichier de configuration n'est jamais écrit : les scripts qui lancent un binaire avec ce fichier en écartent les messages de démarrage.

- `missing` : employé, défini par aucun fichier, fourni par une partie des binaires seulement (`providedBy`, `missingUnder`) : fonction ou classe retirée de PHP, extension que cette configuration ne charge plus, fonction désactivée. Une constante, une méthode statique (`Classe::méthode()`) ou une constante de classe n'entre que dans cette liste, `kind` le dit : elle est contrôlée quand la classe est celle de PHP et qu'une partie des binaires la fournit, donc jamais avec un seul binaire ; une constante qu'un fichier définit (`define`, `const`) est tenue pour définie ; écrite seulement dans un attribut, elle ne compte que sous PHP 8, pour qui la ligne n'est pas un commentaire. Un mot nu du même nom qu'une telle constante (clé écrite `"$a[mot]"` dans un texte, cas d'enum) y figure à tort : l'entrée se lit avant de se corriger.
- `definedNowhere` : employé, défini par aucun fichier lu, fourni par aucun binaire. Avec un seul binaire (mode direct), tout ce qui lui manque est ici. Le code avec lequel le projet tourne et qui vit hors de la racine (socle installé ailleurs, bibliothèque partagée) se donne par `--defined-in` ; ce qui reste est soit l'appel d'un composant absent de cette installation, soit un nom faux.
- `definedOnlyInUnloaded` (avec `--coverage`) : employé dans un fichier que la passe a chargé, défini seulement dans des fichiers qu'elle n'a jamais chargés, du périmètre ou non : le code tiers et celui de `--defined-in` ne comptent comme chargés que si la passe les a inclus, sous le nom même où ils sont lus ici. Une classe qu'un chargeur automatique inclut à la demande y figure comme les autres et se lit contre ce chargeur. Le rapport doit nommer exactement les fichiers du périmètre tel qu'il est : fait avec un autre manifeste, avant l'ajout d'un fichier, ou avant la modification d'un fichier du périmètre (date de la première exécution comparée à celle des fichiers), il est refusé et la passe se refait. La branche qui l'emploie s'arrêtera si rien ne charge ce fichier ; elle s'exerce avec la donnée qui y mène, sous la version actuelle d'abord, le défaut pouvant exister avant le chantier. `onlyAsTextInAnotherCase` : le nom n'apparaît que comme texte, dans une autre casse que la définition, le plus souvent un mot ordinaire ; listé, non compté dans le code de sortie.
- `definedOnlyFromPhp8` (quand un binaire antérieur à 8.0 est donné) : fichiers où du code suit un attribut sur une ligne commençant par `#[`, avec ces lignes (`lines`) et les classes, fonctions et constantes qu'elles définissent (`names`) ; une méthode ou une constante de classe n'y figure que par sa ligne. Avant PHP 8 cette ligne est un commentaire jusqu'à sa fin : ce code n'y existe pas, alors que le rapport le tient pour défini. Les fichiers qui portent un `#[` sont relus par ce binaire, nommé dans `attributeLinesAlsoReadBy`, et ce qu'il y lit en plus s'ajoute aux emplois ; un fichier que sa grammaire refuse n'est pas relu, le contrôle de syntaxe le nomme (un binaire antérieur à 7.0 n'a pas de grammaire à interroger : sa lecture dit ce qu'une ligne `#[` cache, ses emplois ne sont pas ajoutés). Listée, sans effet sur le code de sortie.
- `namedOnly` : classe définie nulle part et nommée seulement par un attribut. PHP ne la cherche jamais, sauf si le code lit l'attribut : un attribut de compatibilité posé pour une version récente reste sans effet sous une ancienne. Listée, sans effet sur le code de sortie.
- `quoted` : nom qu'une partie des binaires ne fournit pas et qui n'apparaît que comme texte (`'nom'`, `'Classe::méthode'`) : rappel passé en chaîne, ou simple mot. Chacun se lit ; la liste ne change pas le code de sortie.
- Chaque emploi porte `how`. `new`, `static`, `extends`, `trait`, `call`, `method`, `constant` : PHP s'arrête si le symbole manque. `type`, `catch`, `instanceof` : PHP continue tant qu'aucune valeur ne rencontre le type, puis s'arrête sur une erreur de type, ou la branche ne correspond plus jamais (une exception retirée n'est plus attrapée), changement sans message. `attribute` : écrit dans un attribut, cherché seulement quand le code lit l'attribut, et jamais avant PHP 8. `string` : nom écrit en texte. `name` : `Nom::class`, qui ne charge rien seul mais sert à composer un rappel ou une création d'objet ; compté comme un emploi. Un mot que la version la plus récente réserve reste un appel sous celles qui ne le réservent pas : chaque binaire est interrogé. `nameQuotedInFile` : le fichier cite aussi ce nom en texte, souvent un test d'existence ; à lire, la garde n'est pas prouvée. `fileNeverLoaded` (avec `--coverage`) : l'emploi est dans un fichier que la passe n'a jamais chargé ; sans `--coverage`, aucun emploi n'est qualifié ainsi, et une alerte peut venir d'un fichier que rien n'inclut.
- `readWithoutGrammar` : fichiers du périmètre dont le binaire le plus récent refuse la syntaxe, balises courtes lues comme du code. Ils sont lus sans sa grammaire : un mot réservé employé comme nom peut y être pris pour le mot-clé, ce qui peut ajouter une alerte ou en masquer une ; ces fichiers se relisent, et le contrôle de syntaxe dit le plus souvent ce qui les arrête. Un fichier dont la syntaxe passe et que la compilation refuse n'y figure pas.
- `compiledAtRunTime` : fichiers du périmètre qui compilent un texte à l'exécution (`eval`), avec leurs lignes. Le code qu'ils exécutent n'est lu par aucun script : il se retrouve (dans le fichier, dans une donnée) et se lit à la main.
- `dynamic` : endroits où le nom est composé à l'exécution (`new $nom`, `new (...)`, `$nom()`, `$nom::`). Ce qu'ils atteignent n'est pas contrôlé.
- `strictArguments` : appels de fonctions que PHP fournit, aux paramètres qu'il déclare tableau ou objet, ou seulement nombre. PHP 7 y avertit et continue le plus souvent quand la valeur est autre chose (`null`, `false`, une chaîne ; pour un nombre, une chaîne qui n'en est pas un, dont il garde ce qu'il lit en tête), quelques fonctions s'arrêtant déjà ; à partir de 8.0 l'appel s'arrête. Pour un paramètre nombre, seuls sont listés les arguments qui ne sont pas un nombre par leur écriture (littéral, conversion, calcul, constantes, retour d'une fonction de PHP déclarée nombre). Les types sont lus dans les déclarations du binaire le plus récent, qui doit être un PHP 8 ; aucune fonction n'est appelée. `refused` : la valeur écrite dans l'appel est elle-même refusée (un littéral, `null` à un paramètre qui ne l'admet pas, l'ancien ordre des arguments, un tableau à un paramètre objet, un objet neuf à un paramètre tableau) ; chaque entrée se lit et s'exécute sous les deux bouts. `toExercise` : par fonction et paramètre, les endroits (`fichier:ligne`) dont l'argument n'est écrit ni comme un tableau ni comme un objet neuf, `null` compris quand la déclaration l'admet ; avec `--coverage`, ceux des fichiers jamais chargés sont à part. La liste ne dit pas ce que la valeur vaut : chaque endroit s'exerce avec la valeur vide que le socle rend réellement, sous les deux bouts, et ce qui n'est pas exercé entre au rapport comme non exécuté. Les deux listes sont sans effet sur le code de sortie. Son propre `notChecked` dit ses limites : valeur réellement reçue, arrêt déjà présent sous PHP 7, paramètre déclaré sans type que la fonction contrôle elle-même, `null` donné à un paramètre scalaire (dépréciation, lue au journal), objet neuf d'une autre classe, méthodes des classes de PHP, rappels, arguments qui suivent un dépliage, fonction qu'un fichier définit aussi, fonction de namespace définie dans un fichier non chargé, valeur non numérique dans un calcul, constante qui porte un texte donnée à un paramètre numérique, argument hors du domaine que la fonction accepte.
- `notChecked`, dans chaque rapport : ce qu'une liste vide ne prouve pas (méthodes et propriétés atteintes par un objet, membre atteint par `self::`, `static::` ou `parent::`, constante ou membre statique qu'aucun binaire donné ne fournit, constante tenue pour définie dès qu'un fichier la définit, nom passé en variable à une fonction qui l'appelle, rappel écrit en texte que rien ne définit, classe nommée par un mot qu'une version ultérieure réserve, définition écrite sous une condition et tenue pour présente, définition d'un fichier chargé dont les lignes n'ont pas tourné, ce que seul le serveur web fournit, code gardé hors des fichiers, code écrit en texte et compilé à l'exécution). Un rapport sans alerte est un indice, jamais une preuve d'absence : la preuve reste l'exécution des points d'entrée.

Code de sortie 1 si `missing`, `definedNowhere` ou `definedOnlyInUnloaded` n'est pas vide, si un fichier du périmètre n'a pas pu être lu, si le manifeste ne déclare pas tout le PHP du périmètre ou si un binaire est inutilisable ; 2 quand rien n'a été contrôlé (aucun binaire utilisable, rapport de couverture d'une passe qui n'a rien chargé). Une alerte se lève en corrigeant le code ou en nommant le dossier qui définit le symbole, jamais en retirant le binaire qui la montre.

## Trier le journal

```
node scripts/log-diagnostics.mjs <manifest> <journal-version-actuelle> > reference.json
node scripts/log-diagnostics.mjs <manifest> <journal-cible> --baseline reference.json
```

Les statuts des passes se comparent avant de lire le tri : le journal d'une passe dont des étapes ont échoué pour une raison de banc présente comme nouvelles des entrées que la référence n'a jamais pu produire. Le script range chaque entrée en `firstParty`, `otherInProject` (code tiers du projet) ou `outsideProject` (outil, environnement), dédoublonne, et retire ce que la référence contenait déjà à l'identique. Avec `--baseline`, code de sortie 1 s'il reste une entrée dans le périmètre, une entrée illisible, ou si aucune entrée du projet n'a été lue ; sans, il produit la référence et sort à 0. Un journal réellement vide ne se distingue pas d'un journal qui n'a rien reçu : le témoin du banc se laisse dans la passe de référence et dans la passe cible, il se retrouve dans la référence et prouve que la cible a écrit.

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

Certains changements ne produisent aucun message : le résultat diffère, c'est tout. Pour chaque section du guide officiel de chaque version traversée, enregistré par `guide.mjs` ([recherche.md](recherche.md)), chercher dans le périmètre le motif concerné.

- Occurrences en nombre vérifiable : chacune devient une étape (échelon 1 si ses entrées se lisent dans le code, sinon l'étape du parcours qui l'atteint), exécutée sous la version actuelle et sous la cible ; un écart est un défaut à corriger, une égalité se note comme vérifiée.
- Motif trop général pour être cherché, ou occurrences trop nombreuses, ou types connus seulement à l'exécution : le changement entre au rapport comme « non vérifiable par recherche », couvert seulement là où le parcours et la couverture montrent que le code a tourné aux deux bouts avec le même résultat.
