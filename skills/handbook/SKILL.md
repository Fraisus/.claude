---
name: handbook
description: "Architecture, rédaction et illustration d'une documentation destinée à un utilisateur NON DÉVELOPPEUR qui cherche à obtenir un comportement précis dans un produit. Trois régimes : architecturer, rédiger, illustrer. À utiliser quand on demande de concevoir, structurer, découper, classer, auditer, écrire, réviser ou illustrer un manuel, un guide, un tutoriel ou une base de connaissances utilisateur, de trancher un titre, un sommaire, un découpage de pages, la place ou le cadrage d'une capture ou d'un schéma, la façon de citer un texte de l'interface, ou l'oracle qui tiendra une règle de forme au moment de compiler. NE PAS utiliser pour une documentation destinée à des développeurs (README, doc d'API), pour l'aide contextuelle affichée dans une interface (texte d'aide d'un contrôle, infobulle, modale), qui obéit à ses propres contraintes de place, ni pour des pages générées depuis le code, qui ne s'écrivent jamais à la main."
---

# Architecturer, rédiger et illustrer une documentation

Le lecteur n'est pas développeur. Il arrive par un lien partagé ou une recherche, **il n'a rien sous
les yeux** : ni l'écran, ni le réglage, ni le contexte. C'est ce qui sépare une page de manuel d'un
texte d'aide affiché dans l'interface, et tout le reste en découle.

Trois régimes, dans cet ordre. **Architecturer** décide de ce qui existe, où, et sous quel nom.
**Rédiger** écrit une page dont la place est déjà décidée. **Illustrer** montre ce que la page dit,
et commence par montrer où l'on va. Écrire avant d'avoir tranché la place fait grossir le corpus
sans le ranger ; illustrer avant d'avoir écrit produit des images qui commentent le vide.

Une quatrième chose traverse les trois : **une règle sans oracle est une intention**. Toute règle de
forme qui se mesure finit dans un contrôle branché sur la construction, pas dans un document de plus.

| fichier | à lire quand |
|---|---|
| `reference/architecturer.md` | on conçoit ou remanie un sommaire, on hésite à scinder ou fusionner, on audite un corpus, ou on met en place la citation ou les dispositifs de mise à l'écart (B6) dans un corpus qui ne les a pas encore |
| `reference/controles.md` | on écrit, étalonne ou lit un contrôle, une sonde ou un relevé, ou on règle la publication |
| `reference/illustrer.md` | avant de poser, refaire ou juger le moindre média |
| `reference/interdits.md` | on relit une page finie, un plan de corpus ou un audit |

## 1. Découvrir les conventions du projet

Avant la première page d'un projet, lire et ne jamais supposer : le dossier du corpus et son
découpage, ce que chaque dossier signifie, les niveaux d'accès s'il en existe, les pages générées
depuis le code qui ne s'éditent pas, le fichier de sommaire, et le guide d'écriture déjà en place.
Ils vivent en général dans un document d'architecture posé à côté du corpus. Un dossier nommé
`reference` n'est pas forcément généré, un projet peut n'avoir aucun niveau d'accès, un autre peut
interdire les images.

Quand le projet documente déjà l'aide contextuelle de son interface, en hériter : ses règles de fond
valent ici, ses contraintes de place ne suivent pas.

**Ne surcharger un thème de documentation éprouvé que sur ce qu'il ne couvre pas, avec une raison
écrite** : un style maison réinvente sinon, moins bien, la police, l'interligne, la mesure et
l'accent. Ce qu'un thème ne couvre presque jamais, et qui justifie d'écrire : la figure et sa
légende, la grille de médias, l'agrandissement, et les dispositifs de mise à l'écart du B6.

# A. Architecturer

Les tests qui tranchent les cas limites, leurs exemples et les raisons de chaque règle sont dans
`reference/architecturer.md`, sous le même numéro.

## A1. Partir des besoins, pas du produit

Une documentation s'organise autour des **questions que le lecteur se pose**, jamais sur
l'arborescence du code, le menu du produit ou la liste des fonctionnalités. La matière première est
la liste des questions réellement posées (support, tickets, questions qui reviennent, endroits où
l'on se trompe), à défaut les formulations du lecteur, jamais celles de l'équipe. Une fonctionnalité
que personne ne questionne n'a pas besoin d'une page ; une question posée dix fois en mérite une,
même sur trois clics.

**Découper par objet manipulé, pas par fonctionnalité livrée** : une page par objet rassemble tout
ce qu'on peut y faire. **Une capacité transverse ne prend pas de page** : elle se décrit brièvement
dans chaque objet où elle apparaît, et une seule fois en entier dans la référence.

## A2. Classer : les quatre quadrants

Diátaxis, un quadrant par page, jamais deux.

| le lecteur… | quadrant |
|---|---|
| apprend le produit, n'a pas de tâche précise | tutoriel |
| a une tâche précise et veut la finir | how-to |
| cherche un fait, une valeur, une liste | reference |
| veut comprendre pourquoi c'est ainsi | explanation |

Les deux axes qui les séparent : **agir ou savoir**, **pendant l'apprentissage ou pendant le
travail**.

**Les guides restent sélectifs, la référence couvre tout.** Un élément présent sur plusieurs objets
s'organise dans la référence par élément, pas par objet. Un guide écrit avant la référence porte
souvent un tableau exhaustif : à l'arrivée de la référence, ce tableau y descend, et le guide garde
le renvoi plus les deux ou trois valeurs dont le geste courant a besoin. Repérer ces sections avant
d'écrire la référence.

Une page générée depuis le code se corrige à sa source, jamais dans le corpus, où la prochaine
génération l'écraserait.

## A3. Découper : une page, un besoin

Scinder quand la page répond à « comment » et à « pourquoi » dans le même souffle, ou quand le
lecteur venu pour la seconde moitié doit traverser une première qui ne le concerne pas. Fusionner
quand deux pages ne se consultent jamais l'une sans l'autre.

**Le test qui tranche : le second besoin se formule-t-il sans nommer le premier ?** S'il ne le nomme
pas, il lui faut sa page, sous son symptôme. S'il le nomme et tient en une section, une section
suffit ; s'il le nomme mais demande un chantier à lui, deux pages qui se citent.

Un sujet qui déborde se scinde en morceaux qui se citent, il ne s'allonge pas : une page longue est
acceptable en explanation, suspecte en how-to. **Au-delà de deux dépendances, une explication** :
une fonctionnalité qui en met deux autres en jeu appelle une page qui montre le montage d'ensemble.

## A4. Nommer et ordonner

Le titre porte les mots du lecteur, pas le nom technique, qui vit dans le corps de la page et dans
la référence.

Le sommaire s'ordonne **du générique vers le spécialisé**, jamais alphabétiquement ni dans l'ordre
du code, et la règle vaut aussi à l'intérieur de chaque groupe : le geste courant avant la finition.
La fréquence d'usage mesurée corrige ce classement quand on en dispose, elle ne le remplace pas.

Les titres sont **stables** : ils portent les ancres partagées par lien. Reformuler un titre impose
de router l'ancienne ancre dans le même geste.

## A5. Se greffer sur un hôte

Un produit qui s'ajoute à l'interface d'un hôte (plugin, thème, extension) explique **les bases de
l'hôte nécessaires pour s'en servir**, en tête de leur propre groupe, et renvoie à la documentation
de l'hôte pour l'exhaustivité ; jamais dans un dossier « bases » à part. Ce qu'il doit dire et que
personne d'autre n'écrira : **où s'arrête l'hôte et où commence le produit**. De l'hôte, n'écrire
que le stable, notions et gestes, jamais la position d'un bouton à l'écran.

## A6. Séparer les provenances

Un produit livré en couches, un socle et des extensions optionnelles : une page explique le socle
ou une extension, **jamais les deux au fil du même texte**.

**La forme par défaut est une page dédiée, rangée dans la section où le sujet vit**, pas dans un
groupe nommé d'après l'extension ; la page du socle la cite en une ligne. **Une section dédiée est
le repli** pour la matière qui ne porte pas une page : elle s'annonce dès son titre, se tient d'un
seul tenant, et dit à sa première phrase ce qu'elle suppose, par un marqueur que le lecteur
reconnaît d'une page à l'autre.

Ne compte pas pour un mélange : nommer une extension en passant, s'en servir pour un exemple,
constater qu'elle peut ajouter quelque chose, renvoyer vers sa page. La règle porte sur
l'explication d'un fonctionnement, pas sur le mot.

## A7. Mailler

Chaque how-to renvoie vers la référence de ce qu'il manipule et vers l'explication du pourquoi s'il
y en a une ; chaque explication renvoie vers les tâches qu'elle éclaire. Une page sans lien entrant
n'est atteignable que par recherche : la repérer.

**Un lien interne part de la racine du corpus, jamais du fichier qui le porte** : beaucoup de rendus
concatènent les `../` au lieu de les résoudre.

## A8. Créer un dossier

Seulement quand un quadrant compte assez de pages pour qu'on s'y perde. Jamais un dossier d'une
page.

## A9. Auditer un corpus existant

Six symptômes, du plus grave au plus bénin : une page qui mélange deux quadrants ; une page
fourre-tout, reconnaissable à son titre générique (« Configuration », « Divers ») ; deux pages qui
expliquent la même chose et ont déjà divergé ; une page qu'aucune autre ne cite ; un titre en
vocabulaire technique ; une page que personne n'ouvre, qui documente un besoin inexistant ou mal
nommé. L'audit vise aussi **les groupes** : un groupe qui rassemble des natures différentes sous un
mot vague est un fourre-tout, plus coûteux qu'une page puisqu'il égare avant l'ouverture.

**Le doublon de sujet est le symptôme le plus rentable** : il se règle par une fusion, et les signes
qu'elle est juste sont dans la référence.

L'audit produit une liste de décisions (scinder, fusionner, renommer, router, supprimer), pas une
réécriture immédiate, et chaque renommage entraîne un alias. Toute sonde d'audit s'étalonne sur un
cas connu-positif et un cas connu-négatif avant de fonder une décision : `reference/controles.md`.

## A10. Citer un texte produit ailleurs

Un libellé d'interface, un message d'erreur ou une valeur par défaut repris dans une page la rend
fausse le jour où il change, sans que rien le signale.

**La citation tient lieu d'empreinte** : écrite dans la page et versionnée avec elle, elle se
compare à sa source par un contrôle hors ligne qui liste les pages dont le texte cité n'existe plus.
Elle s'écrit dans une **zone citée**, encadrée et identifiée comme un extrait, jamais fondue dans la
prose ni substituée à la volée au rendu. La source fait foi, jamais la doc ; elle se lit au moment
de produire la doc, jamais à l'affichage ; une source disparue produit un signalement, pas une page
cassée. La conception du dispositif est dans la référence.

Trois règles bornent ce qui est citable :

- **On ne cite que ce dont on possède la chaîne source.** Un libellé de l'hôte, traduit à
  l'affichage, mettrait une langue étrangère dans le manuel, et sa traduction serait invérifiable :
  ce qui vient de l'hôte se décrit.
- **Un texte qui contient du balisage ne se cite pas, il se décrit.** Le compilateur peut prendre la
  balise pour du balisage réel et faire échouer tout le corpus, et l'échapper romprait l'empreinte.
- **Une citation se copie depuis le fichier source, jamais à la main ni depuis un rendu.** Les
  espaces insécables et apostrophes typographiques se perdent sans se voir, et un contrôle qui
  tolère l'écart de ponctuation avertit sans échouer.

# B. Rédiger

## B1. Vérifier avant d'affirmer

Une page décrit un comportement réel, vérifié dans le code du projet ou sur le produit servi,
jamais de mémoire ni par analogie avec un produit voisin. Le nom d'un réglage se relève là où il est
affiché, à l'identique. Un comportement se vérifie à l'exécution, pas par lecture du code seul. Une
limite se prouve avant d'être écrite : « sans effet si… » est une affirmation, pas une précaution.

Le relevé à l'écran sert à **identifier** le réglage, jamais de source à une citation, qui se copie
dans le fichier source (A10).

**Ce qui ne peut pas être vérifié ne s'écrit pas** : le lecteur ne distingue pas une page complète
et fausse d'une page incomplète et juste, et c'est lui qui paie l'erreur.

Quatre causes produisent l'essentiel des erreurs de fait, et aucune ne se voit à la relecture : les
chercher nommément.

- **Un commentaire de code n'est pas une preuve** : il dit ce que quelqu'un croyait vrai le jour où
  il l'a écrit.
- **Une garantie se prouve sur la chaîne entière** : une affirmation universelle (« le style suit
  toujours l'objet ») se teste sur le maillon le plus faible, pas sur le cas nominal.
- **Le générique n'est pas le particulier** : un fait sur l'installation documentée (modèles, menus,
  structure des adresses) se mesure sur elle, pas sur le comportement connu de l'hôte.
- **Un correctif se propage au sujet, pas à la page** : après toute correction, relever les pages
  qui traitent le même sujet et vérifier qu'aucune ne dit l'ancienne version, et qu'aucun renvoi
  ajouté ne contredit une limite laissée en place.

## B2. Les règles d'écriture

- **Situer en ouverture** : deux phrases, de quoi on parle et quand on en a besoin.
- **Nommer les éléments tels qu'ils sont affichés**, à l'identique, pour que le lecteur relie la
  phrase à ce qu'il voit.
- **Dire les limites connues** : c'est ce qu'on vient chercher quand un réglage ne fait rien.
- **La tâche d'abord, les limites après** : les cas particuliers ensuite, repliés quand ils sont
  longs ; une limite en tête de page bloque un lecteur qui n'y était pas exposé.
- **Un exemple concret par idée**, montrant ce que le lecteur voit ou recopie (une valeur, une
  adresse, un identifiant), jamais un nom d'attribut ou de classe interne.
- **Pas de vocabulaire d'implémentation** : décrire l'effet visible, traduire une contrainte
  technique en conséquence pour le lecteur.
- **Renvoyer plutôt que redire** : une explication recopiée diverge au premier changement.

## B3. La forme du texte

**Le gras porte la scannabilité, pas la puce.** Une liste ne se justifie que si son contenu est une
énumération, chaque item se tenant seul sans connecteur : limites connues, valeurs possibles, étapes
numérotées. Ailleurs, la puce supprime les connecteurs (donc, sauf si, parce que) et fait d'un
raisonnement un inventaire ; dans le doute, écrire le paragraphe. **Les prérequis et les renvois
finaux s'écrivent en prose** : les premiers enchaînent des conditions qui s'expliquent l'une
l'autre, les seconds donnent la raison d'aller voir chaque lien. Inversement, **une enfilade de
paragraphes ouverts par un membre en gras est une liste déguisée** : une énumération vraie s'écrit
en liste, ou en tableau.

Les titres de section portent l'information, jamais « Introduction » ni « Généralités ». **Un titre
dont le corps tient en une phrase n'est pas une section** : la phrase rejoint le chapeau ou la
section voisine, sauf pour le bloc de renvois final.

**Un paragraphe porte une idée développée.** Le retour à la ligne marque un changement d'idée,
jamais une respiration. Le défaut est la fragmentation, pas la brièveté : un paragraphe d'une phrase
est juste quand cette phrase est l'idée, et au-delà de cinq ou six phrases un paragraphe en porte
probablement plusieurs (guide de style technique de Google). La fragmentation passe inaperçue à la
rédaction : la relever page par page à la relecture.

**Ni ligne, ni mot, ni ponctuation orpheline** en fin de paragraphe, ni titre qui casse sur un mot
seul. Dans la prose de geste, ne pas finir sur un lien long, où la ponctuation tombe seule à la
ligne suivante, ou lui donner quelques mots après ; le paragraphe de renvoi, dont le lien est la
fonction, en est exempt. Cela se règle à la rédaction : `text-wrap: pretty` ne fait que le second
tour, et `orphans` et `widows` ne s'appliquent qu'aux médias paginés.

## B4. Forme d'une page

Un **how-to**, le cas le plus fréquent : deux phrases de situation, les prérequis, les étapes
numérotées avec une action par étape, les limites connues, les renvois.

Un **tutoriel** prend la même forme, mais le lecteur suit sans rien choisir : un seul chemin, aucune
alternative, aucun « selon vos besoins ». **Il tient un outil et un domaine** : un parcours qui
traverse des écrans sans rapport est un fourre-tout dont le titre ment, et ce qui déborde sort en
renvois vers les guides. **La difficulté suit un gradient** : une étape qui suppose une notion que
le parcours n'a pas posée est une explication égarée, remplacée par un renvoi.

Une **explanation** n'a pas d'étapes : le sujet, le pourquoi de la décision, ce que cela implique.
Elle a le droit d'être longue.

## B5. Langue

Français, orthographe et accents complets, phrases qui se lisent à voix haute. Voix active,
deuxième personne pour les instructions : « ouvrez le panneau », pas « le panneau doit être
ouvert ».

Pas de marqueurs de rédaction automatique : ni tiret cadratin ou demi-cadratin en ponctuation
(virgule, deux-points ou parenthèses à la place), ni émoji, ni icône décorative, ni gras emphatique
gratuit. Le gras repère une notion, jamais il n'insiste.

Typographie française : espace insécable avant les deux-points, points-virgules, points
d'interrogation et d'exclamation, et à l'intérieur des guillemets ; un signe double ne tombe jamais
seul en début de ligne.

**La règle typographique s'arrête au bord de ce qui n'est pas de la prose** : une citation, qu'une
retouche ferait échouer à son contrôle de dérive ; un bloc de code ; un attribut de composant, qui
cesse d'être reconnu si l'espace qui le précède change de nature. Ce dernier cas mérite un contrôle
de syntaxe branché avant le compilateur, dont le message ne nomme jamais la cause.

## B6. Sortir du fil de lecture

Ce qui éclaire sans faire partie du geste sort du fil, par deux dispositifs et pas un de plus.

**L'aparté** annonce le sujet en une phrase et ouvre le détail à la demande ; un aparté qui dépasse
quelques paragraphes se scinde.

**Le renvoi vers la documentation de l'hôte** tient la promesse de l'A5 sans allonger une phrase :
une icône en fin de paragraphe nomme l'article officiel, le résume en une ligne et l'ouvre. La page
ne connaît que sa clé, jamais une adresse. **C'est une porte, jamais une étape** : le lecteur doit
pouvoir ignorer toutes les icônes sans rester bloqué, d'où deux ou trois par page au plus. **Il se
pose dans une phrase de prose**, jamais dans un titre, un tableau, une citation, un bloc de code ou
un attribut, où il casse ce qui le porte.

Concevoir ces dispositifs ou en envisager un troisième : `reference/architecturer.md`, B6.

# C. Illustrer

Ne s'applique qu'à un corpus qui montre des écrans. Toutes les règles, le rythme d'une page
illustrée, le choix entre capture et tracé, la géométrie et les pièges de production vivent dans
`reference/illustrer.md`, à charger avant de poser, refaire ou juger le moindre média.

Deux de ses règles valent déjà pour qui rédige sans toucher aux médias : la page n'écrit jamais le
balisage d'un média, elle appelle un composant et ne nomme que son sujet (§1) ; et son premier média
montre comment atteindre le sujet, jamais ce qu'il fait (§2), ce qui commande l'ordre du texte qui
l'entoure.

# Relire

`reference/interdits.md` redit chaque règle sous la forme sous laquelle on la voit tomber, avec le
prix payé : à passer sur une page finie, un plan de corpus ou un audit.
