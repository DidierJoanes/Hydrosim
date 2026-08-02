import math


class MoteurCalculProduction:
    """
    Calcule le bilan de production (groupes engagés, puissance produite,
    débit turbiné / évacué / déversé) à partir des données d'exploitation.

    Réutilise les mêmes constantes que app.rules.engine.MoteurReglesHydrauliques
    afin que le bilan chiffré retourné à l'API reste cohérent avec les
    statuts calculés par le moteur de règles.

    NB : le calcul du débit évacué est une approximation simplifiée
    (débit non absorbé par le turbinage, dès que la cote atteint la cote
    optimale). La traduction en consignes d'ouverture de passes réelles
    et le calcul physique complet du débit déversé sont prévus en v0.4.
    """

    PUISSANCE_GROUPE = 48.0  # MW par groupe
    DEBIT_GROUPE = 137.0  # m³/s par groupe
    COTE_OPTIMALE = 528.00  # m

    @classmethod
    def calculer_bilan_production(
        cls,
        cote_actuelle: float,
        debit_entrant: float,
        puissance_demande: float,
        groupes_disponibles: int,
    ) -> dict:
        groupes_necessaires = (
            math.ceil(puissance_demande / cls.PUISSANCE_GROUPE) if puissance_demande > 0 else 0
        )
        groupes_engages = max(0, min(groupes_necessaires, groupes_disponibles))

        debit_turbine = groupes_engages * cls.DEBIT_GROUPE
        puissance_produite = min(
            groupes_engages * cls.PUISSANCE_GROUPE,
            groupes_disponibles * cls.PUISSANCE_GROUPE,
        )

        debit_excedentaire = debit_entrant - debit_turbine
        debit_evacue = max(0.0, debit_excedentaire) if cote_actuelle >= cls.COTE_OPTIMALE else 0.0

        # Débit déversé naturel : modélisation complète (capacité réelle des
        # 7 passes) prévue en v0.4 — à ce stade, réservé à 0.
        debit_deverse = 0.0

        return {
            "groupes_engages": groupes_engages,
            "puissance_produite": round(puissance_produite, 2),
            "debit_turbine": round(debit_turbine, 2),
            "debit_evacue": round(debit_evacue, 2),
            "debit_deverse": round(debit_deverse, 2),
        }
