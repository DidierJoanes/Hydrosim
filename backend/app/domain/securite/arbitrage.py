from typing import List


class MoteurArbitrageSecurite:
    """
    Rend explicite l'arbitrage entre production et sécurité (RM-SEC-001,
    RM-SEC-003) : détecte les situations où la demande de production n'a
    pas pu être satisfaite intégralement, ou où la cote est hors limites,
    et documente que la sécurité l'a emporté.

    Ce module ne fait qu'expliciter des arbitrages déjà appliqués en
    amont par construction (plafonnement strict de la puissance en
    v0.3 — RM-PROD-004 —, limite mécanique des passes en v0.4 —
    RM-EVA-004) : aucune donnée produite ailleurs dans le pipeline ne
    peut dépasser une limite d'exploitation (RM-SEC-002).
    """

    @staticmethod
    def arbitrer(
        puissance_demande: float,
        bilan_production: dict,
        cote_actuelle: float,
        cote_min_admissible: float,
        cote_max_admissible: float,
        situation_urgence: bool,
    ) -> dict:
        justifications: List[str] = []

        ecart_puissance = round(puissance_demande - bilan_production["puissance_produite"], 2)
        if ecart_puissance > 0.01:
            justifications.append(
                f"Puissance produite plafonnée à {bilan_production['puissance_produite']} MW "
                f"(demande initiale {puissance_demande} MW) pour respecter la puissance maximale "
                f"autorisée et/ou la disponibilité réelle des groupes (RM-PROD-004, RM-SEC-002)."
            )

        if situation_urgence:
            justifications.append(
                f"Cote amont ({cote_actuelle} m) hors limites admissibles "
                f"[{cote_min_admissible} m ; {cote_max_admissible} m] : la sécurité du barrage "
                f"prime sur tout objectif de production (RM-SEC-001, RM-SEC-003)."
            )

        return {
            "conflit_detecte": len(justifications) > 0,
            "decision": "SECURITE_PRIORITAIRE" if justifications else "AUCUN_CONFLIT",
            "justification": justifications,
        }
