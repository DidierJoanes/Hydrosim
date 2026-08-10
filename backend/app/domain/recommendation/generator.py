from typing import List


class MoteurRecommandations:
    """
    Construit les recommandations structurées destinées à l'exploitant.

    - RM-GEN-002 / RM-REC-003 : chaque recommandation porte un titre, une
      description, une justification (données utilisées, règles
      appliquées, calculs réalisés) et les conséquences attendues.
    - RM-REC-001 : lorsqu'un arbitrage est possible (gestion d'un débit
      excédentaire), plusieurs stratégies alternatives sont générées.
    - RM-REC-002 : les recommandations retenues sont classées par
      pertinence (priorité, puis score).
    - RM-REC-004 : toute recommandation qui dépasserait une limite
      d'exploitation (puissance max, notamment) est automatiquement
      rejetée — elle reste visible (traçabilité) mais marquée
      `rejetee_securite=True` avec son motif, et n'est jamais appliquée.

    Cette classe ne modifie aucun état réel : elle ne fait que proposer.
    L'application effective (RM-GEN-001) est du ressort de l'endpoint de
    validation (`POST /recommendations/{id}/valider`).
    """

    PUISSANCE_GROUPE = 48.0
    DEBIT_GROUPE = 137.0
    PRIORITE_SCORE = {"CRITIQUE": 100, "HAUTE": 75, "MOYENNE": 50, "FAIBLE": 25}

    @classmethod
    def generer(
        cls,
        resultats_regles: List,
        bilan_production: dict,
        bilan_evacuation: dict,
        barrage,
        cote_actuelle: float,
        debit_entrant: float,
    ) -> List[dict]:
        recommandations = []

        # 1) Une recommandation structurée par règle non conforme (RM-001/002/003)
        for r in resultats_regles:
            if r.statut == "OK":
                continue
            priorite = "CRITIQUE" if r.statut == "CRITIQUE" else "HAUTE"
            recommandations.append(
                {
                    "code_regle": r.code_regle,
                    "titre": r.message.split(".")[0][:140],
                    "description": r.message,
                    "justification": (
                        f"Données utilisées : cote amont={cote_actuelle} m, "
                        f"débit entrant={debit_entrant} m³/s. "
                        f"Règle appliquée : {r.code_regle}. "
                        f"Calcul : comparaison aux seuils d'exploitation du barrage."
                    ),
                    "consequences_attendues": r.action_recommandee
                    or "Aucune action complémentaire nécessaire.",
                    "priorite": priorite,
                    "rejetee_securite": False,
                    "motif_rejet": None,
                    "pertinence_score": cls.PRIORITE_SCORE[priorite],
                }
            )

        # 2) Stratégies alternatives pour la gestion de l'eau excédentaire (RM-REC-001)
        if bilan_evacuation["debit_a_evacuer"] > 0:
            recommandations.extend(
                cls._generer_strategies_gestion_eau(
                    bilan_production, bilan_evacuation, barrage, debit_entrant
                )
            )

        # 3) RM-REC-002 : classement par pertinence. Les recommandations
        # rejetées pour raison de sécurité sont reléguées en fin de liste,
        # quelle que soit leur priorité nominale.
        recommandations.sort(
            key=lambda r: (
                r["rejetee_securite"],
                -cls.PRIORITE_SCORE.get(r["priorite"], 0),
                -r["pertinence_score"],
            )
        )

        return recommandations

    @classmethod
    def _generer_strategies_gestion_eau(
        cls, bilan_production: dict, bilan_evacuation: dict, barrage, debit_entrant: float
    ) -> List[dict]:
        strategies = []
        groupes_dispo = bilan_production["groupes_disponibles"]
        groupes_engages = bilan_production["groupes_engages"]
        puissance_max = float(barrage.puissance_max_totale)

        # v0.6.1 (RM-PROD-003 révisée) : tous les groupes disponibles sont
        # désormais TOUJOURS engagés (retour exploitant) — il n'existe
        # plus de "groupes en réserve" à démarrer. La marge d'action se
        # trouve maintenant dans la puissance restante sur les groupes
        # déjà en service, notamment lorsque certains ne tournent pas à
        # leur capacité effective faute de demande suffisante (RM-PROD-006).
        capacite_disponible = bilan_production.get(
            "capacite_disponible", groupes_dispo * cls.PUISSANCE_GROUPE
        )
        marge_puissance = round(capacite_disponible - bilan_production["puissance_produite"], 2)

        # --- Stratégie A : turbinage additionnel (sur les groupes déjà en service) ---
        if marge_puissance > 0.01:
            puissance_alt = round(capacite_disponible, 2)
            debit_turbine_alt = round((puissance_alt / cls.PUISSANCE_GROUPE) * cls.DEBIT_GROUPE, 2)
            debit_residuel_alt = max(0.0, debit_entrant - debit_turbine_alt)
            rejetee = puissance_alt > puissance_max

            strategies.append(
                {
                    "code_regle": "STRAT-TURBINAGE",
                    "titre": "Absorber l'excédent en augmentant le turbinage",
                    "description": (
                        f"Augmenter le turbinage des {groupes_engages} groupe(s) déjà en service "
                        f"jusqu'à leur capacité disponible (+{marge_puissance:.1f} MW de marge) pour "
                        f"réduire le recours aux évacuateurs — tous les groupes disponibles restent "
                        f"en service en permanence (retour exploitant)."
                    ),
                    "justification": (
                        f"Données utilisées : {groupes_dispo} groupe(s) disponible(s) et déjà "
                        f"engagé(s), débit entrant={debit_entrant:.2f} m³/s. "
                        f"Règles appliquées : RM-PROD-003, RM-PROD-004, RM-PROD-006, RM-SEC-002. "
                        f"Calcul : capacité disponible = {puissance_alt:.1f} MW ; "
                        f"puissance max autorisée = {puissance_max:.0f} MW."
                    ),
                    "consequences_attendues": (
                        f"Débit à évacuer ramené à environ {debit_residuel_alt:.2f} m³/s "
                        f"au lieu de {bilan_evacuation['debit_a_evacuer']:.2f} m³/s."
                        if not rejetee
                        else "Non applicable : dépasserait la puissance maximale autorisée du barrage."
                    ),
                    "priorite": "HAUTE" if not rejetee else "FAIBLE",
                    "rejetee_securite": rejetee,
                    "motif_rejet": (
                        f"Puissance requise ({puissance_alt:.1f} MW) supérieure à la puissance "
                        f"maximale autorisée ({puissance_max:.0f} MW) — rejetée par RM-SEC-002."
                        if rejetee
                        else None
                    ),
                    "pertinence_score": 90 if not rejetee else 0,
                }
            )

        # --- Stratégie B : évacuation progressive (stratégie par défaut du pipeline v0.4) ---
        strategies.append(
            {
                "code_regle": "STRAT-EVACUATION",
                "titre": "Évacuer l'excédent via les passes (ouverture progressive)",
                "description": (
                    "Ouvrir progressivement les passes d'évacuation pour écouler le débit "
                    "excédentaire, selon les consignes calculées (RM-EVA-001 à 005)."
                ),
                "justification": (
                    f"Données utilisées : débit à évacuer={bilan_evacuation['debit_a_evacuer']:.2f} m³/s. "
                    f"Règles appliquées : RM-EVA-001 à RM-EVA-005. "
                    f"Calcul : consignes d'ouverture par passe (voir bilan_evacuation.consignes)."
                ),
                "consequences_attendues": (
                    f"Débit évacué estimé environ {bilan_evacuation['debit_evacue']:.2f} m³/s"
                    + (
                        f", débit déversé résiduel non maîtrisé environ "
                        f"{bilan_evacuation['debit_deverse']:.2f} m³/s (à surveiller)."
                        if bilan_evacuation["debit_deverse"] > 0
                        else "."
                    )
                ),
                "priorite": "CRITIQUE" if bilan_evacuation["situation_urgence"] else "HAUTE",
                "rejetee_securite": False,
                "motif_rejet": None,
                "pertinence_score": 80,
            }
        )

        # --- Stratégie C : combinée (turbinage additionnel partiel + évacuation) ---
        if marge_puissance > 0.01:
            strategies.append(
                {
                    "code_regle": "STRAT-COMBINEE",
                    "titre": "Stratégie combinée : turbinage additionnel partiel + évacuation",
                    "description": (
                        "Utiliser une partie de la marge de puissance disponible sur les groupes "
                        "déjà en service et évacuer le solde via les passes, pour limiter à la fois "
                        "la sollicitation des évacuateurs et le risque de dépassement de puissance."
                    ),
                    "justification": (
                        "Données utilisées : mêmes données que les stratégies de turbinage et "
                        "d'évacuation ci-dessus. Règles appliquées : RM-PROD-003, RM-PROD-006, "
                        "RM-EVA-001 à 006, RM-SEC-001. Calcul : partage du débit excédentaire entre "
                        "la marge de puissance disponible sur les groupes en service et "
                        "l'évacuation par les passes."
                    ),
                    "consequences_attendues": (
                        "Réduction partagée du débit excédentaire, sollicitation modérée à la "
                        "fois des groupes et des passes d'évacuation."
                    ),
                    "priorite": "MOYENNE",
                    "rejetee_securite": False,
                    "motif_rejet": None,
                    "pertinence_score": 70,
                }
            )

        return strategies
