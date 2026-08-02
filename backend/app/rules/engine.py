from typing import List, Dict, Any
from dataclasses import dataclass

@dataclass
class RegleResultat:
    code_regle: str
    statut: str  # "OK", "AVERTISSEMENT", "CRITIQUE"
    message: str
    action_recommandee: str = None


class MoteurReglesHydrauliques:
    
    # Valeurs de consigne (seuils d'exploitation)
    COTE_MIN = 526.20
    COTE_MAX = 528.35
    COTE_OPTIMALE = 528.00
    
    PUISSANCE_GROUPE = 48.0  # MW par groupe
    DEBIT_GROUPE = 137.0     # m³/s par groupe
    CAPACITE_EVACUATEUR = 1097.0 # m³/s
    
    @classmethod
    def evaluer_toutes_les_regles(
        cls, 
        cote_actuelle: float, 
        debit_entrant: float, 
        puissance_demande: float,
        groupes_disponibles: int
    ) -> List[RegleResultat]:
        """
        Évalue l'ensemble des règles métier et retourne les résultats.
        """
        resultats = []
        
        # RM-001 : Vérification Niveau d'Eau Min/Max
        resultats.append(cls._rm_001_surveillance_cote(cote_actuelle))
        
        # RM-002 : Adéquation Puissance Demandée / Capacité
        resultats.append(cls._rm_002_capacite_production(puissance_demande, groupes_disponibles))
        
        # RM-003 : Équilibre Hydraulique & Gestion des Déverses
        resultats.append(cls._rm_003_gestion_debit(cote_actuelle, debit_entrant, puissance_demande, groupes_disponibles))
        
        return resultats

    @classmethod
    def _rm_001_surveillance_cote(cls, cote: float) -> RegleResultat:
        """RM-001: Respect des limites admissibles de la cote de retenue"""
        if cote > cls.COTE_MAX:
            return RegleResultat(
                code_regle="RM-001",
                statut="CRITIQUE",
                message=f"Cote actuelle ({cote} m) dépasse la cote maximale admissible ({cls.COTE_MAX} m) !",
                action_recommandee="Ouvrir immédiatement les passes d'évacuation d'eau (déversoir)."
            )
        elif cote < cls.COTE_MIN:
            return RegleResultat(
                code_regle="RM-001",
                statut="CRITIQUE",
                message=f"Cote actuelle ({cote} m) est inférieure au seuil critique minimal ({cls.COTE_MIN} m) !",
                action_recommandee="Réduire immédiatement la production pour préserver la réserve d'eau."
            )
        elif cote > cls.COTE_OPTIMALE:
            return RegleResultat(
                code_regle="RM-001",
                statut="AVERTISSEMENT",
                message=f"Cote actuelle ({cote} m) supérieure à la cote optimale ({cls.COTE_OPTIMALE} m).",
                action_recommandee="Augmenter le turbinage ou prévoir une évacuation préventive."
            )
        
        return RegleResultat(
            code_regle="RM-001",
            statut="OK",
            message="Niveau d'eau dans les limites d'exploitation normales."
        )

    @classmethod
    def _rm_002_capacite_production(cls, puissance_demande: float, groupes_disponibles: int) -> RegleResultat:
        """RM-002: Optimisation du nombre de groupes de production à engager"""
        puissance_max_possible = groupes_disponibles * cls.PUISSANCE_GROUPE
        groupes_necessaires = int(-(-puissance_demande // cls.PUISSANCE_GROUPE)) # Arrondi supérieur
        
        if puissance_demande > puissance_max_possible:
            return RegleResultat(
                code_regle="RM-002",
                statut="AVERTISSEMENT",
                message=f"Demande de {puissance_demande} MW supérieure à la capacité disponible ({puissance_max_possible} MW).",
                action_recommandee=f"Démarrer les groupes en maintenance ou plafonner la production à {puissance_max_possible} MW."
            )
            
        return RegleResultat(
            code_regle="RM-002",
            statut="OK",
            message=f"Demande couverte. Nombre de groupes recommandé : {groupes_necessaires}/{groupes_disponibles}.",
            action_recommandee=f"Engager {groupes_necessaires} groupe(s) à pleine puissance."
        )

    @classmethod
    def _rm_003_gestion_debit(
        cls, 
        cote: float, 
        debit_entrant: float, 
        puissance_demande: float, 
        groupes_disponibles: int
    ) -> RegleResultat:
        """RM-003: Calcul du bilan de débit et prévision des lâchers d'eau"""
        groupes_engages = min(int(-(-puissance_demande // cls.PUISSANCE_GROUPE)), groupes_disponibles)
        debit_turbine = groupes_engages * cls.DEBIT_GROUPE
        debit_excedentaire = debit_entrant - debit_turbine
        
        if debit_excedentaire > 0 and cote >= cls.COTE_OPTIMALE:
            return RegleResultat(
                code_regle="RM-003",
                statut="AVERTISSEMENT",
                message=f"Apport d'eau excédentaire de {debit_excedentaire:.2f} m³/s non absorbé par le turbinage.",
                action_recommandee=f"Adjuster l'ouverture des vannes d'évacuation pour évacuer environ {debit_excedentaire:.2f} m³/s."
            )
            
        return RegleResultat(
            code_regle="RM-003",
            statut="OK",
            message="Débit entrant totalement absorbé par la production ou stocké en retenue."
        )