from typing import List
from pydantic import BaseModel

class EtapeSimulationSchema(BaseModel):
    heure: int
    cote_projetee: float
    debit_entrant: float
    debit_turbine: float
    debit_evacue: float
    volume_stocke_m3: float
    statut_securite: str  # "OK", "RISQUE_DEBORDEMENT", "RISQUE_VIDANGE"

class ResultatSimulationSchema(BaseModel):
    nom_scenario: str
    duree_heures: int
    cote_initiale: float
    cote_finale: float
    cote_max_atteinte: float
    cote_min_atteinte: float
    etapes: List[EtapeSimulationSchema]


class MoteurSimulation:
    
    # Paramètres physiques simplifiés du réservoir
    SURFACE_RETENUE_M2 = 15_000_000.0  # ~15 km² de surface moyenne
    COTE_MIN = 526.20
    COTE_MAX = 528.35
    
    @classmethod
    def simuler_scenario(
        cls,
        nom_scenario: str,
        cote_initiale: float,
        profil_debit_entrant: List[float],  # Liste des débits entrants par heure
        puissance_cible_mw: float,
        groupes_actifs: int,
        vannes_ouvertes_pourcentage: float
    ) -> ResultatSimulationSchema:
        """
        Calcule l'évolution horaire de la cote du barrage sur la durée de la chronique de débit.
        """
        duree_heures = len(profil_debit_entrant)
        etapes = []
        
        cote_courante = cote_initiale
        cote_max = cote_initiale
        cote_min = cote_initiale
        
        # Capacités nominales
        debit_turbinable_max = min(groupes_actifs * 137.0, (puissance_cible_mw / 48.0) * 137.0)
        debit_evacuation_max = 1097.0 * (vannes_ouvertes_pourcentage / 100.0)
        
        for h in range(duree_heures):
            q_in = profil_debit_entrant[h]
            q_turb = min(q_in, debit_turbinable_max)
            q_evac = debit_evacuation_max
            
            # Bilan hydraulique net (m³/s)
            q_net = q_in - (q_turb + q_evac)
            
            # Variation de volume sur 1h (3600 secondes) -> ΔV (m³)
            delta_v = q_net * 3600.0
            
            # Variation de hauteur : Δh = ΔV / Surface
            delta_h = delta_v / cls.SURFACE_RETENUE_M2
            cote_courante += delta_h
            
            # Suivi des extrêmes
            cote_max = max(cote_max, cote_courante)
            cote_min = min(cote_min, cote_courante)
            
            # Évaluation du statut de sécurité à cette heure
            statut = "OK"
            if cote_courante > cls.COTE_MAX:
                statut = "RISQUE_DEBORDEMENT"
            elif cote_courante < cls.COTE_MIN:
                statut = "RISQUE_VIDANGE"
                
            etapes.append(
                EtapeSimulationSchema(
                    heure=h + 1,
                    cote_projetee=round(cote_courante, 3),
                    debit_entrant=q_in,
                    debit_turbine=q_turb,
                    debit_evacue=q_evac,
                    volume_stocke_m3=round(delta_v, 2),
                    statut_securite=statut
                )
            )
            
        return ResultatSimulationSchema(
            nom_scenario=nom_scenario,
            duree_heures=duree_heures,
            cote_initiale=cote_initiale,
            cote_finale=round(cote_courante, 3),
            cote_max_atteinte=round(cote_max, 3),
            cote_min_atteinte=round(cote_min, 3),
            etapes=etapes
        )