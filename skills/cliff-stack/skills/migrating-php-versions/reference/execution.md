# Exécution réelle et journal

L'exécution est la seule source qui voit les dépréciations d'exécution. Elle ne vaut que pour le code réellement parcouru.

## Obtenir un journal fiable

- **Environnement d'essai**, selon les règles d'isolement de la méthode : copie ou instance d'essai, jamais le serveur ni les données de l'utilisateur. Si seul son serveur peut servir le projet sous la version cible, le demander.
- **Même configuration que le serveur** pour la version utilisée : fichier de configuration PHP de cette version, extensions comprises. Vérifier au démarrage que le binaire n'émet aucun avertissement de chargement.
- **Niveau de rapport complet, mesuré dans l'application.** Lire la valeur effective du niveau de rapport et du chemin du journal depuis une requête servie par le projet, pas depuis la ligne de commande : le socle, un fichier de configuration du projet ou du serveur peuvent les changer après PHP. Un témoin (une dépréciation provoquée exprès dans le périmètre de la copie) doit apparaître au journal avant de se fier à son silence.
- **Serveur d'essai capable de se répondre à lui-même.** Une application qui se relit par HTTP (ses propres fichiers, sa propre interface de programmation) bloque un serveur à un seul fil jusqu'au délai d'attente, sous toutes les versions. Signe : page très lente ou en erreur à l'identique au plancher et à la cible, avec un échec de requête HTTP vers sa propre adresse au journal. Remède : un serveur à plusieurs processus, ou faire servir par un autre serveur les adresses que l'application relit. Le banc se valide d'abord sous la version actuelle : une page qui y échoue n'apprend rien sur la cible.
- **Journal dédié à l'exécution**, vide au départ. Si seul un journal partagé ou historique existe, il ne vaut qu'indice : le borner au chantier par `--since`, et le dire dans le rapport.
- **Parcours** : les essais du projet d'abord ; puis les points d'entrée réels (pages et gabarits distincts, écrans d'administration, formulaires envoyés, appels asynchrones et d'interface de programmation, commandes, tâches planifiées). Les outils de parcours sont ceux que le projet déclare.
- **Le même parcours** sert trois fois : référence sous la version actuelle, diagnostic sous la cible, preuve après correction. Un parcours différent rend la comparaison fausse.

## Trier

```
node scripts/log-diagnostics.mjs <manifest> <journal-version-actuelle> > reference.json
node scripts/log-diagnostics.mjs <manifest> <journal-cible> --baseline reference.json
```

Le script range chaque entrée en `firstParty`, `otherInProject` (code tiers du projet) ou `outsideProject` (outil, environnement), dédoublonne, et retire ce que la référence contenait déjà à l'identique. Avec `--baseline`, code de sortie 1 s'il reste une entrée dans le périmètre ; sans, il produit la référence et sort à 0.

- `--since "AAAA-MM-JJ HH:MM"` ne garde que les entrées datées à partir de cet instant (heure telle qu'écrite au journal).
- `--log-root <chemin>` quand le journal a été écrit depuis un autre emplacement que la racine du manifeste (copie, conteneur, lien) : ce préfixe est lu comme la racine.
- `--before <copie>` (la copie de `fingerprint.mjs snapshot --keep`) après des correctifs : chaque ligne est ramenée à son numéro d'avant, l'entrée garde sa ligne actuelle et porte `lineBefore`. `lineBefore: null` : la ligne elle-même a été ajoutée ou modifiée, l'entrée est donc à lire.
- `warnings` dans la sortie : aucune entrée lue, ou aucune sous la racine. Le résultat vide n'est alors pas un résultat propre.

## Lire le résultat

- `baselineOnSameLine` : la référence portait déjà un message sur cette ligne, sous une autre formulation. Relire les deux avant de compter l'entrée comme nouvelle. Ce repère ne vaut que si les deux journaux viennent du même parcours.
- `otherInProject` : avant de classer en « code tiers à mettre à jour », lire la pile d'appels. Une valeur fautive passée par le code maison se corrige chez l'appelant.
- `outsideProject` : un outil de ligne de commande peut lui-même émettre des dépréciations sous la cible ; elles ne concernent pas le projet.
- Un avertissement de démarrage sur une extension relève de l'étape des blocages, pas du code.

## Changements silencieux

Certains changements ne produisent aucun message : le résultat diffère, c'est tout. Pour chaque version traversée, lire la page des changements incompatibles du guide officiel ([recherche.md](recherche.md)), et pour chaque changement de comportement chercher dans le périmètre le motif concerné. Chaque occurrence se vérifie en exécutant la même entrée sous la version actuelle et sous la cible ; un écart est un défaut à corriger, une égalité se note comme vérifiée.
