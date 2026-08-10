# Changelog — HydroSim Backend

## v0.6.1 — Alignement métier (entretien exploitant)

Correctifs issus d'un entretien avec un exploitant du barrage de
Songloulou, comparant la logique métier implémentée à ses besoins réels
exprimés (transcription disponible en pièce jointe de la demande).

### 🔴 Corrigé — bug avéré
- **`puissance_max_totale` du seed était erronée (348 MW)** —
  corrigée à **384 MW** (8 groupes × 48 MW, confirmé par l'exploitant :
  *"384 max, c'est 384 MW"*). `app/core/seed.py` et la valeur par défaut
  dans `app/models/entities.py` sont désormais alignées.

### 🟠 Modifié — répartition des groupes (RM-PROD-003 révisée)
- **Tous les groupes disponibles sont désormais toujours engagés** dès
  qu'il y a une demande réseau > 0, au lieu du nombre minimal
  nécessaire — conforme au retour exploitant : *"tous les 8 groupes sont
  toujours fonctionnels [...] la demande est faible, on réduit
  seulement la puissance. Mais ça tourne toujours."*
  `app/domain/production/calculator.py` répartit désormais la puissance
  cible par un algorithme de type "water-filling" (parts égales, avec
  redistribution du surplus quand un groupe sature sa capacité).
- Conséquence sur les recommandations (`app/domain/recommendation/generator.py`) :
  la notion de "groupes en réserve" (non engagés) disparaît. La
  stratégie *"turbinage additionnel"* devient *"augmenter le turbinage
  des groupes déjà en service jusqu'à leur capacité disponible"*, basée
  sur la nouvelle marge `capacite_disponible - puissance_produite`.
- Le message informatif de `RM-002` (`app/rules/engine.py`) est
  reformulé en conséquence (ne recommande plus d'engager "N groupes à
  pleine puissance").

### 🟠 Ajouté — santé dégradée d'un groupe (RM-PROD-006)
- Nouveau champ nullable **`Groupe.puissance_max_actuelle`** (MW),
  distinct de `EtatGroupeEnum` qui ne capture que présence/absence —
  modélise le cas d'un groupe qui *"a un souci"* techniquement mais
  qu'on ne peut pas arrêter avant l'entretien du week-end, et dont la
  puissance/vitesse est donc limitée en attendant.
- Le calcul de répartition plafonne désormais chaque groupe
  individuellement à sa capacité effective (`puissance_max_actuelle` si
  renseignée, sinon `puissance_nominale`) plutôt qu'à 48 MW fixe.
- **`PATCH /barrage/{barrage_id}/groupes/{numero}`** accepte maintenant
  un champ optionnel `puissance_max_actuelle` (omis = inchangé, `null`
  explicite = retour à la capacité nominale pleine).

### 🟡 Ajouté — déclencheurs d'urgence manquants (RM-004, RM-005)
- **`RM-004` — Crue exceptionnelle** : nouveau seuil de **débit
  entrant**, indépendant de la cote (`Barrage.debit_entrant_seuil_crue_exceptionnelle`,
  nullable). Déclenche une situation d'urgence dès que le débit entrant
  atteint ce seuil, sans attendre que la cote elle-même dépasse sa
  limite. **⚠️ Valeur de seed actuellement provisoire (2 500 m³/s)** :
  l'entretien cite "plus de 10 000 m³/s", ce qui est physiquement
  incohérent avec la capacité d'évacuation totale du barrage
  (~4 800 m³/s à ouverture max des 7 passes) — probable imprécision de
  transcription. **À confirmer avec l'exploitant avant mise en
  production.**
- **`RM-005` — Effondrement réseau** : détecte le cas où la puissance
  produite est nulle alors que la demande réseau ne l'est pas (*"tous
  les 8 groupes sont à l'arrêt [...] il faut seulement évacuer tout ce
  qui arrive"*). Déclenche l'ouverture maximale des passes,
  indépendamment de la cote.
- Ces deux règles s'intègrent au pipeline existant : elles remontent des
  alertes (`AlerteService`) et font passer `statut_global`/`situation_urgence`
  à `CRITIQUE` au même titre que `RM-001`, sans logique parallèle ad hoc.
- **`_calculer_debit_a_evacuer`** (`app/api/recommandation.py`) évacue
  désormais le débit excédentaire même si la cote n'a pas encore atteint
  la cote optimale, dès lors qu'une situation d'urgence est détectée —
  auparavant, une crue exceptionnelle ou un effondrement réseau survenant
  cote basse n'aurait déclenché aucune évacuation malgré l'urgence.

### 🟡 Modifié — ouverture séquentielle des passes (RM-EVA-006)
- Remplacement de la répartition uniforme et simultanée du débit à
  évacuer sur les 7 passes par une **ouverture séquentielle** hors
  situation d'urgence : la passe la plus disponible (santé décroissante)
  est sollicitée jusqu'à sa capacité avant que la suivante ne soit
  engagée — conforme au retour exploitant : *"on ouvre à tour de rôle
  [...] j'ouvre jusqu'à un niveau, après je vois encore l'autre."* En
  situation d'urgence, ce séquencement est levé : toutes les passes sont
  sollicitées ensemble au maximum (comportement inchangé, la sécurité
  prime — RM-SEC-001).
- Nouveau champ nullable **`Passe.debit_max_actuel`** (m³/s), modélise
  la santé dégradée d'une passe (distincte de la limite mécanique
  `ouverture_max`) et détermine son rang dans la séquence d'ouverture.
- Nouvel endpoint **`PATCH /barrage/{barrage_id}/passes/{numero}`** pour
  déclarer/lever la santé dégradée d'une passe.
- La progressivité (RM-EVA-001, 2 m/appel) et le délai d'observation de
  30 min (RM-EVA-003) restent inchangés et continuent de s'appliquer
  passe par passe — le séquencement détermine seulement *quelle* passe
  reçoit la cible de débit en priorité, pas la vitesse d'ouverture d'une
  passe donnée.

### Limites connues / hypothèses restant à valider avec l'exploitant
- Le seuil de crue exceptionnelle (`debit_entrant_seuil_crue_exceptionnelle`)
  est une valeur provisoire, voir ci-dessus.
- Le "tempo" entre deux ouvertures successives évoqué par l'exploitant
  (*"15 à 20 minutes [...] avant qu'il n'y ait une action"*) est modélisé
  ici par le délai d'observation existant de 30 min (RM-EVA-003, hérité
  de v0.4) plutôt qu'une valeur dédiée — à recaler si l'exploitant
  confirme un tempo différent selon le contexte.
- L'automate temps réel évoqué en fin d'entretien (capteur électronique
  de cote → calcul automatique du temps d'arrivée d'eau → décision
  automatisée) reste hors périmètre : ce backend produit des
  *propositions* soumises à validation opérateur (RM-GEN-001, v0.6.0),
  il n'automatise pas la décision elle-même.

### Note de déploiement
Comme en v0.2–v0.5, le schéma a changé (nouvelles colonnes nullables sur
`Barrage`, `Groupe`, `Passe`). Sans migration Alembic en place, un
`hydrosim.db` existant doit être supprimé pour que `Base.metadata.create_all`
recrée un schéma cohérent — ou une migration manuelle `ALTER TABLE`
équivalente doit être appliquée en environnement partagé.

---

## v0.6.0 — Sécurité & arbitrage

Règles métier ciblées : **RM-SEC-001 à RM-SEC-003, RM-GEN-001**.

### Ajouté
- **Validation opérateur obligatoire avant application (RM-GEN-001)** —
  changement d'architecture majeur : `POST /recommendations/analyser`
  ne modifie plus l'état réel du barrage. Il calcule et retourne une
  **proposition** (bilan de production, consignes d'évacuateurs,
  recommandations), avec `"validee": false`. Aucune ouverture de passe
  n'est appliquée tant qu'un opérateur n'a pas explicitement validé.
- **`POST /recommendations/{exploitation_id}/valider`** : applique
  réellement les consignes calculées (mutation des `Passe`), marque
  l'exploitation et ses recommandations retenues comme validées.
  Protégé par deux garde-fous : une exploitation déjà validée ou
  rejetée ne peut pas être re-validée (409), et si une exploitation
  plus récente a déjà été validée entre-temps pour le même barrage, la
  validation est refusée (409) pour éviter d'appliquer une proposition
  devenue obsolète.
- **`POST /recommendations/{exploitation_id}/rejeter`** : symétrique
  explicite — un opérateur peut refuser une proposition.
- **`GET /barrage/{id}/etat` ne reflète plus que la dernière
  exploitation VALIDÉE** (et non la dernière proposition calculée),
  pour que le tableau de bord affiche toujours l'état réel appliqué.
- **`app/domain/securite/arbitrage.py`** (nouveau module) :
  `MoteurArbitrageSecurite` explicite chaque arbitrage sécurité vs
  production (RM-SEC-001, RM-SEC-003) — champ `arbitrage_securite`
  dans la réponse d'analyse, qui signale par exemple qu'une puissance a
  été plafonnée ou qu'une cote hors limites impose la priorité
  sécurité. RM-SEC-002 (aucune recommandation ne dépasse les limites)
  reste garanti *par construction* : plafonnement strict de la
  puissance (v0.3), limite mécanique des passes (v0.4), et rejet
  systématique des stratégies infaisables (v0.5).
- `Exploitation.validee`, `Exploitation.valide_le`, `Exploitation.rejetee`
  (nouvelles colonnes) portent ce workflow de validation.

### Correction importante
- **En v0.2–v0.4, `POST /recommendations/analyser` appliquait
  immédiatement les ouvertures de passes calculées à chaque appel**,
  ce qui contrevenait à RM-GEN-001 (« HydroSim assiste les exploitants
  mais ne prend jamais automatiquement une décision opérationnelle »).
  C'est corrigé en v0.6 : seule une validation explicite applique une
  action réelle. Les alertes (RM-ALT-001/RM-SEC-004), elles, restent
  déclenchées immédiatement à l'analyse — elles signalent un état
  observé, pas une action décidée, donc n'ont pas à attendre validation.

---

## v0.5.0 — Recommandations enrichies

Règles métier ciblées : **RM-REC-001 à RM-REC-004, RM-GEN-002**.

### Ajouté
- **`app/domain/recommendation/generator.py`** (nouveau module, package
  auparavant vide) : `MoteurRecommandations.generer()` construit des
  recommandations structurées à partir des résultats du moteur de
  règles et des bilans de production/évacuation :
  - **RM-GEN-002 / RM-REC-003** : chaque recommandation porte un
    `titre`, une `description`, une `justification` (données utilisées,
    règles appliquées, calcul réalisé), des `consequences_attendues` et
    un niveau de `priorite` (CRITIQUE / HAUTE / MOYENNE / FAIBLE).
  - **RM-REC-001** : lorsqu'il y a un débit excédentaire à gérer,
    plusieurs stratégies alternatives sont générées — turbinage
    additionnel, évacuation progressive, stratégie combinée — chacune
    avec ses propres conséquences chiffrées.
  - **RM-REC-002** : les recommandations retenues sont classées par
    pertinence (priorité, puis score), les recommandations rejetées
    étant reléguées en fin de liste.
  - **RM-REC-004** : toute stratégie qui dépasserait une limite
    d'exploitation (ex. puissance maximale) est automatiquement
    rejetée — elle reste visible avec son motif de rejet
    (`rejetee_securite`, `motif_rejet`) pour la traçabilité, mais
    `pertinence_score = 0` et jamais appliquée.
- Chaque recommandation générée est persistée (`Recommendation`, y
  compris les rejetées) et liée à l'`Exploitation` correspondante — par
  anticipation sur RM-HIS-002 (v0.7).
- `Recommendation` (nouvelles colonnes) : `code_regle`,
  `consequences_attendues`, `pertinence_score`, `rejetee_securite`,
  `motif_rejet`.
- La réponse de `POST /recommendations/analyser` inclut désormais
  `recommandations: [...]` (liste triée, structure ci-dessus).


## v0.4.0 — Évacuateurs & débit déversé

Périmètre défini dans le rapport d'audit (`HydroSim_Audit_Backend_v0.1.docx`),
section 5, ligne v0.4. Règles métier ciblées : **RM-EVA-001 à RM-EVA-005**.

### Ajouté
- **`app/domain/evacuateurs/calculator.py`** (nouveau module) :
  `MoteurEvacuateurs.calculer_consignes()` traduit un débit à évacuer en
  consignes d'ouverture pour chacune des 7 passes réelles du barrage :
  - **RM-EVA-001** : ouverture progressive — la variation d'ouverture
    est plafonnée à 2 m par appel/cycle, jamais un saut brutal.
  - **RM-EVA-002** : hors situation d'urgence, l'ouverture est plafonnée
    à 80 % de l'ouverture mécanique max ; l'ouverture complète n'est
    autorisée qu'en situation critique (cote > cote max admissible).
  - **RM-EVA-003** : un délai d'observation de 30 minutes est imposé
    entre deux modifications d'une même passe **en exploitation
    normale**. En situation d'urgence, ce délai est levé — la sécurité
    prime (cohérent avec RM-SEC-001).
  - **RM-EVA-004** : l'ouverture consigne ne dépasse jamais la limite
    mécanique (`ouverture_max`, 14 m) de la passe.
  - **RM-EVA-005** : le débit évacuable est recalculé à chaque appel à
    partir de la nouvelle ouverture, jamais réutilisé tel quel.
- **`debit_deverse` réellement calculé** : ce n'est plus une constante à
  0 — c'est désormais la part du débit à évacuer que les passes ne
  peuvent pas absorber compte tenu de leurs ouvertures calculées
  (progressivité, plafond, délai inclus). Une valeur strictement
  positive signale une situation à surveiller de près.
- `Passe.derniere_modification` (nouvelle colonne) : horodatage de la
  dernière modification d'ouverture, utilisé pour le délai d'observation.
- La réponse de `POST /recommendations/analyser` inclut désormais
  `bilan_evacuation` (débit à évacuer, débit évacué, débit déversé,
  situation d'urgence, et le détail des consignes par passe).
- Les ouvertures calculées sont persistées sur chaque `Passe` (visible
  ensuite via `GET /barrage/{id}/etat`).

### Limites connues / hypothèses de modélisation
- La capacité d'évacuation d'une passe est modélisée comme linéaire par
  rapport à son ouverture (jusqu'à 300 m³/s à ouverture max) — une
  hypothèse de calibrage à remplacer par les abaques réels de
  l'exploitant. Le débit est réparti également entre les 7 passes.

---

## v0.3.0 — Gestion fine des groupes

Règles métier ciblées : **RM-PROD-002, RM-PROD-003, RM-PROD-004**.

### Ajouté
- **`PATCH /barrage/{barrage_id}/groupes/{numero}`** : fait évoluer
  l'état réel d'un groupe (`EN_SERVICE` / `ARRETE` / `EN_MAINTENANCE` /
  `INDISPONIBLE`).
- **Répartition de charge** (RM-PROD-003) : `MoteurCalculProduction`
  répartit désormais la puissance à parts égales entre les groupes
  engagés (au lieu de saturer les premiers à pleine puissance), ce qui
  équilibre l'usure entre groupes.
- **Plafonnement strict** (RM-PROD-004) : la puissance produite est
  bornée à la fois par `puissance_max_totale` du barrage et par la
  capacité réellement disponible (nombre de groupes `EN_SERVICE` × 48 MW).

### Modifié — changement d'API notable
- **`groupes_disponibles` retiré du corps de `POST
  /recommendations/analyser`** (RM-PROD-002) : la disponibilité des
  groupes n'est plus déclarée par le client, elle est lue depuis l'état
  réel de chaque `Groupe` en base (`etat == EN_SERVICE`). Un groupe en
  panne ou en maintenance ne peut donc plus jamais être engagé par erreur.
  *(Le paramètre reste inchangé côté `POST /simulation/run`, qui modélise
  des scénarios hypothétiques indépendants de l'état réel du parc —
  cohérent avec RM-SIM-001.)*
- La réponse inclut désormais `bilan_production.repartition` : le détail
  puissance/débit affecté à chacun des groupes engagés (numéro inclus).

---

## v0.2.0 — Fondations données & tableau de bord

Périmètre défini dans le rapport d'audit (`HydroSim_Audit_Backend_v0.1.docx`),
section 5, ligne v0.2. Règles métier ciblées : **RM-SUP-001, RM-GEN-003, RM-PROD-005**.

### Ajouté
- **Seed initial idempotent** (`app/core/seed.py`) : au démarrage, peuple
  la base avec le barrage de Songloulou (seuils réels du cahier des
  charges), ses **8 groupes** (`EN_SERVICE` par défaut) et ses **7 passes**
  d'évacuation (ouverture max 14 m). Ne fait rien si le barrage existe déjà.
- **Endpoint `GET /barrage/`** : liste les barrages connus (utile au front
  pour ne pas coder en dur `barrage_id=1`).
- **Endpoint `GET /barrage/{id}/etat`** (RM-SUP-001) : agrège en un seul
  appel la dernière exploitation connue (cote amont, débit entrant,
  puissance, débits turbiné/évacué/déversé), l'état de chaque groupe et de
  chaque passe, le statut global (NOMINAL/AVERTISSEMENT/CRITIQUE) et les
  alertes actives. C'est l'endpoint principal pour le futur tableau de bord
  React.
- **Bilan de production chiffré** (`app/domain/production/calculator.py`,
  package auparavant vide) : calcule groupes engagés, puissance produite,
  débit turbiné et débit évacué (approximation initiale, remplacée par un
  calcul complet en v0.3/v0.4).
- **Historisation systématique** (RM-GEN-003, RM-PROD-005) : chaque appel à
  `POST /recommendations/analyser` écrit désormais une ligne `Exploitation`
  en base (cote, débits, puissance demandée/produite), au lieu de rester
  purement transitoire.

### Modifié
- `Exploitation` (`app/models/entities.py`) : ajout des colonnes
  `cote_amont` et `debit_entrant`, absentes du modèle initial alors
  qu'elles sont nécessaires au tableau de bord.
- `POST /recommendations/analyser` : la réponse inclut désormais
  `bilan_production` (débits/puissance chiffrés) et `exploitation_id`.
- Bug corrigé : la contrainte `groupes_disponibles` / `groupes_actifs`
  était plafonnée à 6 dans les schémas d'entrée alors que le barrage
  compte réellement 8 groupes (`app/api/recommandation.py`,
  `app/api/simulation.py`).

### Non couvert par cette version (couvert en v0.3/v0.4, voir ci-dessus)
- Répartition de charge et prise en compte de l'état individuel des
  groupes indisponibles (RM-PROD-002/003) → couvert en **v0.3**.
- Calcul réel du débit déversé et consignes d'ouverture des passes
  (RM-EVA-*) → couvert en **v0.4**.
- Historique consultable (endpoints GET), persistance des recommandations
  et des simulations (RM-HIS-*, RM-SIM-002/003/004) → **v0.7**.
- Authentification / rôles (`utilisateur_id` reste `null` dans
  `Exploitation` en l'absence d'auth) → **v0.9**.

### Note de déploiement
Le schéma de `Exploitation` et de `Passe` a changé au fil des versions
(nouvelles colonnes). Comme le projet n'a pas encore de migrations
Alembic (prévues en v0.9), le fichier `hydrosim.db` livré précédemment
doit être supprimé pour que `Base.metadata.create_all` puis le seed
recréent une base cohérente à chaque montée de version.
