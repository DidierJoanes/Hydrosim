import math
from datetime import datetime, timedelta
from typing import List, Optional


class MoteurEvacuateurs:
    """
    Traduit un débit à évacuer en consignes d'ouverture pour les passes
    d'évacuation réelles du barrage, et calcule le débit réellement
    évacuable ainsi que le débit déversé naturellement (non maîtrisable)
    au-delà de la capacité des passes.

    Couvre RM-EVA-001 à RM-EVA-005 :
      - RM-EVA-001 : ouverture progressive (variation bornée par appel).
      - RM-EVA-002 : pas d'ouverture complète hors situation d'urgence.
      - RM-EVA-003 : délai d'observation minimal entre deux modifications
        en exploitation normale (levé automatiquement en situation
        d'urgence — la sécurité prime, RM-SEC-001).
      - RM-EVA-004 : jamais au-delà de la limite mécanique de la passe.
      - RM-EVA-005 : débit évacué recalculé à partir de la nouvelle
        ouverture à chaque appel.

    Hypothèses de modélisation (simplifiées — à affiner avec les abaques
    réels de l'exploitant, hors périmètre logiciel actuel) : la capacité
    d'évacuation d'une passe varie linéairement avec son ouverture,
    jusqu'à DEBIT_MAX_PAR_PASSE à ouverture mécanique maximale. Le débit
    à évacuer est réparti également entre les passes disponibles.
    """

    DEBIT_MAX_PAR_PASSE = 300.0  # m³/s, à ouverture max (hypothèse de calibrage)
    DELTA_OUVERTURE_MAX_PAR_CYCLE = 2.0  # m, plafond de variation par appel (RM-EVA-001)
    RATIO_OUVERTURE_HORS_URGENCE = 0.80  # RM-EVA-002 : 80% max hors urgence
    DELAI_MIN_ENTRE_OUVERTURES = timedelta(minutes=30)  # RM-EVA-003

    @classmethod
    def calculer_consignes(
        cls,
        passes: List,  # entités Passe
        debit_a_evacuer: float,
        situation_urgence: bool,
        maintenant: Optional[datetime] = None,
    ) -> dict:
        maintenant = maintenant or datetime.utcnow()
        nb_passes = len(passes)
        consignes = []

        debit_cible_par_passe = (debit_a_evacuer / nb_passes) if nb_passes else 0.0

        for p in passes:
            ouverture_max_reelle = float(p.ouverture_max)
            plafond = (
                ouverture_max_reelle
                if situation_urgence
                else ouverture_max_reelle * cls.RATIO_OUVERTURE_HORS_URGENCE
            )

            # Ouverture "idéale" pour couvrir le débit visé sur cette passe
            ouverture_cible = 0.0
            if debit_cible_par_passe > 0 and ouverture_max_reelle > 0:
                ouverture_cible = (debit_cible_par_passe / cls.DEBIT_MAX_PAR_PASSE) * ouverture_max_reelle
            ouverture_cible = max(0.0, min(ouverture_cible, plafond))

            ouverture_actuelle = float(p.ouverture_actuelle or 0.0)

            # RM-EVA-001 : progressivité — variation bornée par cycle
            delta = ouverture_cible - ouverture_actuelle
            if abs(delta) > cls.DELTA_OUVERTURE_MAX_PAR_CYCLE:
                delta = math.copysign(cls.DELTA_OUVERTURE_MAX_PAR_CYCLE, delta)
            ouverture_consigne = round(ouverture_actuelle + delta, 2)

            # RM-EVA-003 : délai d'observation entre deux modifications —
            # ne s'applique qu'en exploitation normale. En situation
            # d'urgence (cote critique), la sécurité prime : on ne
            # retarde pas une ouverture nécessaire (RM-SEC-001).
            delai_observe = False
            derniere_mod = getattr(p, "derniere_modification", None)
            if (
                not situation_urgence
                and derniere_mod is not None
                and round(ouverture_consigne, 2) != round(ouverture_actuelle, 2)
                and (maintenant - derniere_mod) < cls.DELAI_MIN_ENTRE_OUVERTURES
            ):
                ouverture_consigne = ouverture_actuelle
                delai_observe = True

            # RM-EVA-004 : jamais au-delà de la limite mécanique de la passe
            ouverture_consigne = round(max(0.0, min(ouverture_consigne, ouverture_max_reelle)), 2)

            # RM-EVA-005 : débit évacuable recalculé à partir de la NOUVELLE ouverture
            debit_capacite = (
                round((ouverture_consigne / ouverture_max_reelle) * cls.DEBIT_MAX_PAR_PASSE, 2)
                if ouverture_max_reelle
                else 0.0
            )

            consignes.append(
                {
                    "numero": p.numero,
                    "ouverture_precedente": round(ouverture_actuelle, 2),
                    "ouverture_consigne": ouverture_consigne,
                    "debit_capacite": debit_capacite,
                    "delai_observe": delai_observe,
                }
            )

        capacite_totale = sum(c["debit_capacite"] for c in consignes)
        debit_evacue = round(min(debit_a_evacuer, capacite_totale), 2)
        # Débit déversé naturellement : ce que les passes ne peuvent pas
        # maîtriser aux ouvertures calculées (progressivité/délai/plafond
        # inclus) — situation à surveiller de près si > 0.
        debit_deverse = round(max(0.0, debit_a_evacuer - capacite_totale), 2)

        return {
            "debit_a_evacuer": round(debit_a_evacuer, 2),
            "debit_evacue": debit_evacue,
            "debit_deverse": debit_deverse,
            "situation_urgence": situation_urgence,
            "consignes": consignes,
        }
