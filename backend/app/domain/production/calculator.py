import math
from typing import List


class MoteurCalculProduction:
    """
    Calcule le bilan de production à partir de l'état RÉEL des groupes
    (issu de la base de données), et non plus d'un simple entier envoyé
    par le client.

    - RM-PROD-002 : seuls les groupes réellement `EN_SERVICE` sont
      transmis à cette classe (filtrage fait par l'appelant) — un groupe
      indisponible ou en maintenance n'est donc jamais engagé.
    - RM-PROD-003 : la puissance à produire est répartie à parts égales
      entre les groupes engagés plutôt que de saturer les premiers à
      pleine puissance et laisser le dernier en charge partielle, ce qui
      équilibre l'usure entre groupes.
    - RM-PROD-004 : la puissance totale produite est strictement
      plafonnée à la puissance maximale du barrage et à la capacité
      réellement disponible, quelle que soit la demande reçue.
    """

    PUISSANCE_GROUPE = 48.0  # MW par groupe
    DEBIT_GROUPE = 137.0  # m³/s par groupe

    @classmethod
    def calculer_bilan_production(
        cls,
        puissance_demande: float,
        groupes_en_service: List,  # entités Groupe, déjà filtrées sur etat == EN_SERVICE
        puissance_max_totale: float,
    ) -> dict:
        nb_disponibles = len(groupes_en_service)
        capacite_disponible = nb_disponibles * cls.PUISSANCE_GROUPE

        # RM-PROD-004 : plafonnement strict — jamais au-delà de la
        # puissance max du barrage, ni de ce que les groupes réellement
        # en service peuvent fournir.
        puissance_cible = max(0.0, min(puissance_demande, capacite_disponible, puissance_max_totale))

        groupes_necessaires = math.ceil(puissance_cible / cls.PUISSANCE_GROUPE) if puissance_cible > 0 else 0
        groupes_engages = min(groupes_necessaires, nb_disponibles)

        # RM-PROD-003 : répartition de charge égale entre groupes engagés
        # (choisis par numéro croissant parmi les groupes en service).
        repartition = []
        if groupes_engages > 0:
            puissance_par_groupe = round(puissance_cible / groupes_engages, 2)
            groupes_choisis = sorted(groupes_en_service, key=lambda g: g.numero)[:groupes_engages]
            for g in groupes_choisis:
                debit_par_groupe = round(
                    (puissance_par_groupe / cls.PUISSANCE_GROUPE) * cls.DEBIT_GROUPE, 2
                )
                repartition.append(
                    {
                        "numero": g.numero,
                        "puissance_affectee": puissance_par_groupe,
                        "debit_affecte": debit_par_groupe,
                    }
                )

        puissance_produite = round(sum(r["puissance_affectee"] for r in repartition), 2)
        debit_turbine = round(sum(r["debit_affecte"] for r in repartition), 2)

        return {
            "groupes_disponibles": nb_disponibles,
            "groupes_engages": groupes_engages,
            "puissance_produite": puissance_produite,
            "debit_turbine": debit_turbine,
            "repartition": repartition,
        }
