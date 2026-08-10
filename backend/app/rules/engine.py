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
        groupes_disponibles: int,
        puissance_produite: float = None,
        debit_entrant_seuil_crue: float = None,
    ) -> List[RegleResultat]:
        """
        Évalue l'ensemble des règles métier et retourne les résultats.

        `puissance_produite` et `debit_entrant_seuil_crue` sont optionnels
        pour compatibilité ascendante ; sans eux, RM-004/RM-005 (v0.6.1)
        ne peuvent pas être évaluées et retournent un statut OK neutre.
        """
        resultats = []
        
        # RM-001 : Vérification Niveau d'Eau Min/Max
        resultats.append(cls._rm_001_surveillance_cote(cote_actuelle))
        
        # RM-002 : Adéquation Puissance Demandée / Capacité
        resultats.append(cls._rm_002_capacite_production(puissance_demande, groupes_disponibles))
        
        # RM-003 : Équilibre Hydraulique & Gestion des Déverses
        resultats.append(cls._rm_003_gestion_debit(cote_actuelle, debit_entrant, puissance_demande, groupes_disponibles))

        # RM-004 (v0.6.1) : crue exceptionnelle — déclencheur d'urgence
        # indépendant de la cote (besoin exploitant explicite).
        resultats.append(cls._rm_004_crue_exceptionnelle(debit_entrant, debit_entrant_seuil_crue))

        # RM-005 (v0.6.1) : effondrement réseau — déclencheur d'urgence
        # indépendant de la cote (besoin exploitant explicite).
        resultats.append(cls._rm_005_effondrement_reseau(puissance_demande, puissance_produite))
        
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
        """RM-002: Adéquation demande / capacité disponible.

        v0.6.1 : le message ne recommande plus d'engager un nombre minimal
        de groupes — conformément au retour exploitant, tous les groupes
        disponibles restent en service en permanence, la demande étant
        répartie entre eux (RM-PROD-003 révisée, voir
        app/domain/production/calculator.py).
        """
        puissance_max_possible = groupes_disponibles * cls.PUISSANCE_GROUPE
        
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
            message=f"Demande couverte par les {groupes_disponibles} groupe(s) disponible(s).",
            action_recommandee=f"Répartir {puissance_demande} MW entre les {groupes_disponibles} groupe(s) disponible(s), tous restant en service."
        )

    @classmethod
    def _rm_004_crue_exceptionnelle(cls, debit_entrant: float, seuil: float = None) -> RegleResultat:
        """RM-004 (v0.6.1) : détection d'une crue exceptionnelle.

        Déclencheur d'urgence sur le DÉBIT ENTRANT, indépendant de la
        cote — besoin exprimé par l'exploitant : un apport d'eau massif
        impose l'ouverture maximale des passes avant même que la cote
        n'ait eu le temps d'atteindre son seuil admissible.

        `seuil` vient de `Barrage.debit_entrant_seuil_crue_exceptionnelle`
        (valeur actuellement provisoire côté seed — à confirmer avec
        l'exploitant, voir CHANGELOG v0.6.1).
        """
        if seuil is None:
            return RegleResultat(
                code_regle="RM-004",
                statut="OK",
                message="Seuil de crue exceptionnelle non configuré pour ce barrage — règle ignorée.",
            )
        if debit_entrant >= seuil:
            return RegleResultat(
                code_regle="RM-004",
                statut="CRITIQUE",
                message=f"Débit entrant ({debit_entrant} m³/s) atteint ou dépasse le seuil de crue exceptionnelle ({seuil} m³/s).",
                action_recommandee="Ouvrir les passes d'évacuation au maximum, indépendamment de la cote actuelle.",
            )
        return RegleResultat(
            code_regle="RM-004",
            statut="OK",
            message="Débit entrant sous le seuil de crue exceptionnelle.",
        )

    @classmethod
    def _rm_005_effondrement_reseau(cls, puissance_demande: float, puissance_produite: float = None) -> RegleResultat:
        """RM-005 (v0.6.1) : détection d'un effondrement réseau.

        Besoin exprimé par l'exploitant : en cas d'effondrement du réseau
        électrique (les 8 groupes s'arrêtent), le débit turbiné devient
        nul alors que le débit entrant continue d'arriver — il faut alors
        tout évacuer, indépendamment de la cote.
        """
        if puissance_produite is None:
            return RegleResultat(
                code_regle="RM-005",
                statut="OK",
                message="Bilan de production indisponible — règle ignorée.",
            )
        if puissance_demande > 0 and puissance_produite == 0:
            return RegleResultat(
                code_regle="RM-005",
                statut="CRITIQUE",
                message="Effondrement réseau détecté : demande réseau non nulle mais puissance produite nulle (débit turbiné nul).",
                action_recommandee="Ouvrir les passes d'évacuation au maximum : tout le débit entrant doit être évacué, indépendamment de la cote.",
            )
        return RegleResultat(
            code_regle="RM-005",
            statut="OK",
            message="Production cohérente avec la demande réseau.",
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