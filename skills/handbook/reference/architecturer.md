# Architecturer : tests, exemples et raisons

Complément du régime A de `SKILL.md` et de la conception des dispositifs du B6, sous les mêmes
numéros. Les règles y sont énoncées une fois ;
ce fichier ne garde que ce qui tranche un cas limite ou fait comprendre pourquoi la règle tient.

## A1. Partir des besoins

La structure qui sort des questions du lecteur ne ressemble presque jamais à celle du produit :
c'est pourquoi la calquer est l'erreur la plus fréquente.

Le découpage par objet suit la recherche réelle : le lecteur cherche « mon bouton », pas le nom du
composant qui met une icône dedans. Une page par objet, quel que soit le nombre de fonctionnalités
qui s'y croisent, est celle qu'on trouve.

Une capacité transverse à qui l'on donne sa page produit un titre que le lecteur ne tape jamais et
une explication détachée de tout usage, puisque personne ne la cherche pour elle-même.

## A2. Classer

Un lecteur au travail ne veut pas apprendre, un lecteur qui apprend ne veut pas d'une liste
exhaustive : mélanger deux quadrants perd les deux, et c'est la première cause de documentation
confuse.

« Guides sélectifs, référence exhaustive » concilie une exigence d'exhaustivité, quand elle existe,
avec le refus de documenter un besoin que personne n'a. Une référence organisée par objet duplique
un élément transverse autant de fois qu'il apparaît, et les copies divergent.

Le tableau exhaustif d'un guide antérieur ne se recopie pas dans la référence et ne reste pas non
plus en double : sans ce repérage préalable, la référence naît déjà en doublon d'un guide.

## A3. Découper

Un « et » dans le titre est un indice, pas une preuve. « Créer et organiser vos pages » décrit un
geste continu ; « styliser un tableau et changer les puces d'une liste » en décrit deux qui ne se
croisent jamais. Le test porte sur les besoins, pas sur la conjonction.

Le test « le second besoin nomme-t-il le premier ? » sur deux cas :

- « Mon titre est caché derrière le menu » ne nomme pas l'en-tête : celui qui le cherche ignore la
  cause, donc il lui faut sa page, sous son symptôme.
- « Ouvrir la fenêtre depuis un lien » nomme déjà la fenêtre : le lecteur est arrivé par elle, une
  section suffit, et une page de plus répéterait le titre de sa voisine.

Une coupure entre deux pages toujours consultées ensemble est artificielle et coûte un aller-retour
à chaque lecture. Sans page de montage pour ce qui met deux dépendances en jeu, le lecteur assemble
à l'aveugle trois how-to qui ne se parlent pas, chacun ayant pourtant l'air complet.

## A4. Nommer et ordonner

Le nom technique est cherché comme tel par ceux qui le connaissent : il a donc sa place dans le
corps et dans la référence, pas dans le titre, que les autres ne trouveraient pas.

Du générique au spécialisé est aussi l'ordre d'apprentissage : personne ne filtre un listing avant
d'avoir réglé les couleurs de son site. La fréquence d'usage n'existe pas au démarrage d'un corpus,
d'où son rôle de correctif.

## A5. Se greffer sur un hôte

Le lecteur voit côte à côte, sans distinction visuelle, les réglages de l'hôte et ceux du produit ;
quand quelque chose résiste, il ne sait pas à qui poser sa question. C'est cette frontière que
personne d'autre ne peut écrire. Un dossier « bases » à part oblige à l'aller-retour sur un même
sujet, et la position d'un bouton de l'hôte change à chaque version.

## A6. Séparer les provenances

C'est la règle des quadrants appliquée à la provenance, et le mélange coûte la même chose en plus
difficile à voir. Le lecteur dont l'installation n'a pas l'extension cherche des réglages qui
n'existeront jamais chez lui et croit à son erreur ; celui qui l'a ne sait plus ce que le socle
garantit le jour où il change de contrat. Aucun des deux ne peut voir depuis la page laquelle des
deux situations est la sienne. Le lecteur cherche par tâche, pas par origine du code : d'où le
rangement dans la section du sujet.

Dès que le corpus se sert à des lecteurs qui n'ont pas tous les mêmes modules, une page pure se
retire du service et du sommaire quand le module manque ; une page mixte ne le peut pas, puisqu'elle
porte aussi ce que tout le monde a. Le mélange coûte alors la seule mesure qui protège vraiment le
lecteur.

## A7. Mailler

Un lien écrit depuis la racine ne dépend pas de l'emplacement de sa page : il survit aussi à son
déplacement.

## A9. Auditer

Exemple de groupe fourre-tout : un dossier « navigation » contenant une fenêtre modale, un menu
d'ancres et une carte mélange présentation, navigation et contenu embarqué.

Le doublon de sujet n'est pas le plus grave mais le plus rentable : deux ou trois pages sur le même
sujet à des niveaux de détail différents obligent le lecteur à choisir laquelle croire, et elles ont
toujours déjà divergé. Trois signes qu'une fusion est la bonne décision :

- la page fusionnée raccourcit au lieu de s'allonger, le « pourquoi » d'un geste rejoignant la page
  qui montre ce geste ;
- chaque fusion fait apparaître une erreur que la coexistence des deux versions masquait, et c'est
  son vrai rendement ;
- la page qui survit est celle vers laquelle va le lecteur, pas la plus détaillée, même quand c'est
  la détaillée qui disait vrai.

## A10. Concevoir la citation

L'empreinte écrite dans la page est le dispositif principal parce qu'elle ne peut pas nuire : rien
n'est conservé à part, et le contrôle se fait hors ligne.

Le texte cité ne se substitue jamais à la volée au rendu : une documentation qui exécute quelque
chose à l'affichage dépend d'un outil pour être lue. La zone citée est donc une convention
d'écriture, où le lecteur sait qu'il lit l'interface et non une explication ; fondu dans la prose,
le même texte ment, puisqu'il a été écrit pour quelqu'un qui voyait l'écran.

Lire la source au moment de produire, jamais d'afficher, évite que la documentation dépende du
système documenté et varie d'un lecteur à l'autre.

La synchronisation consomme des identifiants qui existent déjà pour d'autres raisons. Le jour où
elle en réclame un dédié, c'est le couplage qui est mal posé : le produit n'a pas à s'adapter à sa
documentation.

La règle « on ne cite que ce dont on possède la chaîne source » vient de ce que le contrôle ne
cherche que dans les sources du produit documenté : la traduction d'un libellé de l'hôte n'y figure
pas.

## B6. Concevoir les dispositifs de mise à l'écart

Ce qui éclaire sans faire partie du geste a sa valeur pour qui veut comprendre le choix, mais le
lecteur qui suit une marche à suivre n'a pas à le traverser pour atteindre l'étape suivante.

**L'aparté est un composant générique**, titre et résumé en paramètres, le détail en contenu : le
point destiné aux développeurs n'est qu'un de ses usages. **Sa composition dit à qui il
s'adresse** : une chasse fixe se reconnaît avant d'être lue et se saute sans effort, mais se lit plus
lentement, d'où la limite de longueur.

**Le renvoi vers l'hôte passe par un catalogue** qui porte adresse, titre et résumé : un article
renommé ne touche que le catalogue, et le même renvoi posé dans dix pages ne s'écrit qu'une fois.
**Les identifiants du catalogue ne se devinent pas**, ils se lisent à la source : une bonne part des
formes plausibles construites depuis un titre répondent introuvable. La pose en prose seule se tient
par un contrôle, pas par une consigne.

Les deux dispositifs partagent une même mécanique de fenêtre, native et unique pour tout le corpus.
**Un troisième mécanisme se paie** en apprentissage pour le lecteur et en cas particuliers à
l'impression : avant d'en ajouter un, vérifier que l'un des deux ne fait pas l'affaire.

**Ce qui sort du fil ne disparaît pas du papier.** Aparté comme renvoi s'écrivent une fois et se
lisent sur tous les supports, à l'écran, à l'impression et dans un document assemblé où aucun
composant n'est monté. Le vérifier avant de multiplier les dispositifs : chacun se paie trois fois.
