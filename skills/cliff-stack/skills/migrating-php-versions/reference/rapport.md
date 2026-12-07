# Le rapport

Dans l'ordre : le verdict, les défauts, puis l'état du chantier.

## Verdict

Une phrase, qui dit ce qui reste ouvert s'il en reste, et sinon « compatible sur les chemins exercés » tant que le code jamais exécuté n'est pas mesuré ; jamais « compatible » ni « tourne » seuls.

## Défauts

Rangés par ce que perd celui qui utilise le projet et dits dans ses mots, jamais par classe de message PHP : ce qui arrête un traitement, puis ce qui rend un résultat faux sans rien signaler, puis ce qui n'émet qu'un message sans effet.

- Chaque défaut dit ce qui le déclenche, ce qu'il emporte (un point d'entrée, ou tout ce qui charge le fichier), qui peut le déclencher, et si du code l'appelle aujourd'hui. Un défaut qu'un visiteur sans droit provoque à volonté passe en tête de son rang.
- Un défaut prouvé dans du code que rien n'appelle se rend à part, avec la recherche d'appelants faite.
- Un point d'entrée atteignable se corrige même sans appelant connu : le chantier ne propose jamais de retirer une fonctionnalité, et une faille qu'il y voit se signale à part, hors chantier.

## État du chantier

1. La sortie de `check-steps.mjs`, puis chaque contrôle du diagnostic, lancé (avec son code de sortie) ou sauté (avec sa raison). Un rejeu fait à la main ne vaut pas le script qui compare.
2. Points d'entrée exécutés, avec leur échelon, et non couverts.
3. Code du périmètre jamais exécuté, ou « couverture non mesurée ».
4. Versions de la plage non vérifiées.
5. Écarts entre le banc et la production (système, serveur, configuration).
6. Corrigé ; restant ; code tiers à mettre à jour.
7. Ordre de déploiement : code compatible d'abord, bascule de PHP ensuite ; la base dont part la branche du chantier et le nombre de changements hors chantier qu'elle emporte vers la production. Il est suivi d'une période de lecture du journal de production, seule preuve pour les branches que les données d'essai n'atteignent pas.
8. En mode rétrocompatible, la proposition d'ajouter à la chaîne de déploiement du projet, tant que la production reste sous l'ancienne version, le contrôle de syntaxe et celui des symboles absents du plancher, le premier ne voyant pas une fonction absente.
