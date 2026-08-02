# Changelog — HydroSim Backend

## v0.2.0 — Fondations données & tableau de bord

Périmètre défini dans le rapport d'audit (`HydroSim_Audit_Backend_v0.1.docx`),
section 5, ligne v0.2. Règles métier ciblées : **RM-SUP-001, RM-GEN-003, RM-PROD-005**.

### Ajouté
- **Seed initial idempotent** (`app/core/seed.py`) : au démarrage, peuple la base
  avec le barrage de Songloulou (seuils réels du cahier des charges), ses
  **8 groupes** (`EN_SERVICE` par défaut) et ses **7 passes** d'évacuation
  (ouverture max 14 m). Ne fait rien si le barrage existe déjà.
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
  débit turbiné et débit évacué (approximation ; le calcul physique complet
  du débit déversé et la traduction en consignes d'ouverture de passes
  restent prévus pour la v0.4).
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

### Non couvert par cette version (prochaines versions)
- Répartition de charge et prise en compte de l'état individuel des
  groupes indisponibles (RM-PROD-002/003) → **v0.3**.
- Calcul réel du débit déversé et consignes d'ouverture des passes
  (RM-EVA-*) → **v0.4**.
- Historique consultable (endpoints GET), persistance des recommandations
  et des simulations (RM-HIS-*, RM-SIM-002/003/004) → **v0.7**.
- Authentification / rôles (`utilisateur_id` reste `null` dans
  `Exploitation` en l'absence d'auth) → **v0.9**.

### Note de déploiement
Le schéma de `Exploitation` a changé (nouvelles colonnes). Comme le projet
n'a pas encore de migrations Alembic (prévues en v0.9), le fichier
`hydrosim.db` livré précédemment doit être supprimé pour que
`Base.metadata.create_all` puis le seed recréent une base cohérente.
