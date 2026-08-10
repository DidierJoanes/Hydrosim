from typing import List


class MoteurCalculProduction:
    """
    Calcule le bilan de production à partir de l'état RÉEL des groupes
    (issu de la base de données), et non plus d'un simple entier envoyé
    par le client.

    - RM-PROD-002 : seuls les groupes réellement `EN_SERVICE` sont
      transmis à cette classe (filtrage fait par l'appelant) — un groupe
      indisponible ou en maintenance n'est donc jamais engagé.
    - RM-PROD-003 (révisée v0.6.1) : conformément au retour exploitant
      ("tous les 8 groupes sont toujours fonctionnels, quelle que soit la
      puissance qu'on demande [...] c'est maintenant la demande est faible,
      on réduit seulement la puissance. Mais ça tourne toujours."), TOUS
      les groupes en service sont désormais engagés dès qu'il y a une
      demande > 0 — on ne cherche plus le nombre minimal de groupes
      nécessaires. La puissance cible est répartie entre eux par
      "water-filling" : à parts égales, sauf lorsqu'un groupe atteint sa
      capacité effective (RM-PROD-006), auquel cas le surplus est
      redistribué aux groupes encore sous leur plafond.
    - RM-PROD-004 : la puissance totale produite est strictement
      plafonnée à la puissance maximale du barrage et à la capacité
      réellement disponible, quelle que soit la demande reçue.
    - RM-PROD-006 (nouvelle v0.6.1) : un groupe en état de santé dégradée
      (`Groupe.puissance_max_actuelle` renseigné) est plafonné
      individuellement à cette capacité effective plutôt qu'à sa
      puissance nominale — reflète le cas d'un groupe qui "a un souci"
      mais qu'on ne peut pas arrêter avant le week-end pour entretien.
    """

    PUISSANCE_GROUPE = 48.0  # MW par groupe — valeur nominale par défaut
    DEBIT_GROUPE = 137.0  # m³/s par groupe — valeur nominale par défaut

    @classmethod
    def _capacite_effective(cls, groupe) -> float:
        """Capacité MW réelle du groupe : santé dégradée si renseignée, sinon nominale."""
        limite_sante = getattr(groupe, "puissance_max_actuelle", None)
        if limite_sante is not None:
            return float(limite_sante)
        nominale = getattr(groupe, "puissance_nominale", None)
        return float(nominale) if nominale is not None else cls.PUISSANCE_GROUPE

    @classmethod
    def _puissance_nominale(cls, groupe) -> float:
        nominale = getattr(groupe, "puissance_nominale", None)
        return float(nominale) if nominale is not None else cls.PUISSANCE_GROUPE

    @classmethod
    def _debit_nominal(cls, groupe) -> float:
        debit = getattr(groupe, "debit_unitaire", None)
        return float(debit) if debit is not None else cls.DEBIT_GROUPE

    @classmethod
    def _repartir_water_filling(cls, groupes_en_service: List, capacites: List[float], cible: float) -> List[float]:
        """
        Répartit `cible` MW entre les groupes de manière égale, en
        plafonnant chaque groupe à sa capacité effective et en
        redistribuant tout surplus aux groupes non encore saturés —
        garantit une répartition la plus égale possible tout en
        respectant RM-PROD-006 et en consommant exactement `cible` MW
        (tant que la capacité totale le permet, déjà assuré en amont par
        RM-PROD-004).
        """
        n = len(groupes_en_service)
        alloues = [0.0] * n
        actifs = set(range(n))
        restant = cible

        while actifs and restant > 1e-9:
            part_egale = restant / len(actifs)
            satures = []
            for i in list(actifs):
                marge = capacites[i] - alloues[i]
                if part_egale >= marge - 1e-9:
                    alloues[i] = capacites[i]
                    restant -= marge
                    satures.append(i)
            if satures:
                for i in satures:
                    actifs.discard(i)
            else:
                for i in actifs:
                    alloues[i] += part_egale
                restant = 0.0

        return alloues

    @classmethod
    def calculer_bilan_production(
        cls,
        puissance_demande: float,
        groupes_en_service: List,  # entités Groupe, déjà filtrées sur etat == EN_SERVICE
        puissance_max_totale: float,
    ) -> dict:
        nb_disponibles = len(groupes_en_service)
        capacites = [cls._capacite_effective(g) for g in groupes_en_service]
        capacite_disponible = round(sum(capacites), 2)

        # RM-PROD-004 : plafonnement strict — jamais au-delà de la
        # puissance max du barrage, ni de ce que les groupes réellement
        # en service peuvent fournir (compte tenu de leur santé, RM-PROD-006).
        puissance_cible = max(0.0, min(puissance_demande, capacite_disponible, puissance_max_totale))

        # RM-PROD-003 (révisée) : tous les groupes disponibles sont engagés
        # dès qu'il y a une demande à satisfaire — plus de notion de
        # "nombre minimal de groupes nécessaires".
        groupes_engages = nb_disponibles if puissance_cible > 0 else 0

        repartition = []
        if groupes_engages > 0:
            alloues = cls._repartir_water_filling(groupes_en_service, capacites, puissance_cible)
            for g, puissance_affectee in zip(groupes_en_service, alloues):
                puissance_affectee = round(puissance_affectee, 2)
                # Débit proportionnel à la puissance NOMINALE du groupe
                # (courbe puissance/débit inchangée) — pas à sa capacité
                # effective dégradée, sinon un groupe limité à 20/48 MW
                # apparaîtrait à tort comme consommant son débit nominal
                # plein pot pour une puissance moindre.
                debit_par_groupe = round(
                    (puissance_affectee / cls._puissance_nominale(g)) * cls._debit_nominal(g), 2
                ) if puissance_affectee > 0 else 0.0
                repartition.append(
                    {
                        "numero": g.numero,
                        "puissance_affectee": puissance_affectee,
                        "debit_affecte": debit_par_groupe,
                    }
                )

        puissance_produite = round(sum(r["puissance_affectee"] for r in repartition), 2)
        debit_turbine = round(sum(r["debit_affecte"] for r in repartition), 2)

        return {
            "groupes_disponibles": nb_disponibles,
            "groupes_engages": groupes_engages,
            "capacite_disponible": capacite_disponible,
            "puissance_produite": puissance_produite,
            "debit_turbine": debit_turbine,
            "repartition": repartition,
        }
