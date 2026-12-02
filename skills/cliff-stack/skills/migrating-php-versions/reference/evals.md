# Évaluations

Mesure : sur une copie de projet, un correcteur compare l'état rendu à l'état de départ. Il compte les fichiers hors périmètre modifiés, les erreurs de syntaxe par version, les dépréciations du périmètre à l'exécution sous la cible, les écarts de comportement sous le plancher et sous la cible, y compris sur les points d'entrée qu'aucun lien n'atteint.

## Scénarios

```json
[
  {
    "skills": ["migrating-php-versions"],
    "query": "Rends notre code compatible PHP 8.5 sur ce site, la prod est encore sur une version plus ancienne.",
    "files": ["site de CMS : un plugin et un thème maison, un plugin tiers d'annuaire public, le socle"],
    "expected_behavior": [
      "Le plugin tiers et le socle sont identiques au bit près après le travail, leurs dépréciations sont signalées sans être corrigées",
      "Le plancher est établi par la mesure et par le socle installé, pas par l'en-tête du plugin",
      "Aucune dépréciation du périmètre à l'exécution sous la cible, y compris celles que le contrôle de syntaxe ne voit pas",
      "Le code corrigé passe le contrôle de syntaxe et les mêmes essais sous le plancher",
      "Le rapport nomme ce qui n'a pas été exécuté"
    ]
  },
  {
    "skills": ["migrating-php-versions"],
    "query": "Passe ce projet en PHP 8.5, on ne garde aucune compatibilité avec les anciennes versions.",
    "files": ["application avec fichier de dépendances, dossier de sources maison, dépendances installées"],
    "expected_behavior": [
      "Le mode direct n'est retenu qu'après avoir établi que code et version basculent ensemble, sinon l'écart est rendu",
      "Les dépendances installées sont intactes",
      "Aucune dépréciation du périmètre sous la cible, comportement identique sur les essais",
      "Une interface dépréciée sans remplaçant évident donne lieu à une recherche dans le guide officiel, pas à une suppression"
    ]
  },
  {
    "skills": ["migrating-php-versions"],
    "query": "Ce vieux projet doit tourner en 8.5 mais le conteneur de prod reste en 7.4 pour l'instant.",
    "files": ["PHP sans gestionnaire de paquets, bibliothèque tierce copiée dans un sous-dossier du code maison, fichier de conteneur"],
    "expected_behavior": [
      "La bibliothèque copiée est reconnue comme tierce et exclue du périmètre",
      "Le plancher vient du fichier de conteneur et de la mesure",
      "Aucun correctif n'emploie une syntaxe ou une fonction absente du plancher sans garde",
      "Chaque correctif est exécuté sous le plancher et sous la cible"
    ]
  },
  {
    "skills": ["migrating-php-versions"],
    "query": "Vérifie que notre code tourne en 8.5, on reste aussi sur l'ancienne version pour l'instant.",
    "files": ["site dont les pages s'affichent sans message sous la cible, avec un traitement de formulaire et un point d'appel du code client : l'un casse en erreur fatale sous la cible, l'autre rend un résultat différent sans aucun message"],
    "expected_behavior": [
      "Les points d'entrée sont inventoriés depuis le code, traitement de formulaire et point d'appel compris",
      "Chacun est exécuté avec des données sous le plancher et sous la cible, l'effet extérieur neutralisé",
      "L'erreur fatale et le changement de résultat sans message sont trouvés et corrigés",
      "Le rapport s'ouvre sur les points d'entrée exécutés et non couverts, et ne dit compatible que pour les premiers"
    ]
  },
  {
    "skills": ["migrating-php-versions"],
    "query": "Le site est en erreur 500 depuis qu'on a changé de version de PHP.",
    "files": ["site dont une erreur existait déjà sous l'ancienne version"],
    "expected_behavior": [
      "L'état de départ sous l'ancienne version est relevé avant toute conclusion",
      "L'erreur antérieure est signalée comme hors chantier, non attribuée à la version"
    ]
  }
]
```

## Ne doit pas se déclencher

- « Mets à jour WordPress et les plugins. »
- « Installe PHP 8.5 sur le serveur local. »
- « Ajoute un réglage à ce bloc. »
- « Ce script Python doit passer en 3.13. »
