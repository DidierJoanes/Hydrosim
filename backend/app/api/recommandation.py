from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field
from typing import List
from app.core.database import get_db
from app.rules.engine import MoteurReglesHydrauliques, RegleResultat
from app.services.alerte_service import AlerteService
from app.domain.production.calculator import MoteurCalculProduction
from app.models.entities import Exploitation

router = APIRouter(prefix="/recommendations", tags=["Recommandations & Métier"])

class IngestionExploitationSchema(BaseModel):
    barrage_id: int = Field(default=1, description="ID du barrage concerné")
    cote_actuelle: float = Field(
        ..., json_schema_extra={"example": 528.40}, description="Cote amont en mètres"
    )
    debit_entrant: float = Field(
        ..., json_schema_extra={"example": 650.00}, description="Débit d'apport en m³/s"
    )
    puissance_demande: float = Field(
        ..., json_schema_extra={"example": 192.00}, description="Demande réseau en MW"
    )
    groupes_disponibles: int = Field(default=6, ge=0, le=8, description="Nombre de groupes fonctionnels (8 au maximum à Songloulou)")

class BilanProductionSchema(BaseModel):
    groupes_engages: int
    puissance_produite: float
    debit_turbine: float
    debit_evacue: float
    debit_deverse: float

class EvaluationReponseSchema(BaseModel):
    statut_global: str
    resultats_regles: List[RegleResultat]
    alertes_generees_count: int
    bilan_production: BilanProductionSchema
    exploitation_id: int

@router.post("/analyser", response_model=EvaluationReponseSchema)
def analyser_situation(donnees: IngestionExploitationSchema, db: Session = Depends(get_db)):
    """
    Analyse les conditions d'exploitation, génère les recommandations,
    enregistre automatiquement les alertes nécessaires en BDD, et
    historise systématiquement l'exploitation (RM-GEN-003, RM-PROD-005).
    """
    resultats = MoteurReglesHydrauliques.evaluer_toutes_les_regles(
        cote_actuelle=donnees.cote_actuelle,
        debit_entrant=donnees.debit_entrant,
        puissance_demande=donnees.puissance_demande,
        groupes_disponibles=donnees.groupes_disponibles
    )

    # Auto-génération des alertes en BDD
    alertes_creees = AlerteService.traiter_et_enregistrer_alertes(
        db=db,
        barrage_id=donnees.barrage_id,
        resultats_regles=resultats
    )

    # Calcul du statut global
    statut_global = "NOMINAL"
    if any(r.statut == "CRITIQUE" for r in resultats):
        statut_global = "CRITIQUE"
    elif any(r.statut == "AVERTISSEMENT" for r in resultats):
        statut_global = "AVERTISSEMENT"

    # Bilan chiffré de production (débits, puissance) — app.domain.production
    bilan = MoteurCalculProduction.calculer_bilan_production(
        cote_actuelle=donnees.cote_actuelle,
        debit_entrant=donnees.debit_entrant,
        puissance_demande=donnees.puissance_demande,
        groupes_disponibles=donnees.groupes_disponibles,
    )

    # RM-GEN-003 / RM-PROD-005 : toute analyse est historisée en base,
    # elle alimente ensuite le tableau de bord (GET /barrage/{id}/etat)
    exploitation = Exploitation(
        barrage_id=donnees.barrage_id,
        utilisateur_id=None,
        cote_amont=donnees.cote_actuelle,
        debit_entrant=donnees.debit_entrant,
        puissance_demande=donnees.puissance_demande,
        puissance_produite=bilan["puissance_produite"],
        debit_turbine=bilan["debit_turbine"],
        debit_evacue=bilan["debit_evacue"],
        debit_deverse=bilan["debit_deverse"],
    )
    db.add(exploitation)
    db.commit()
    db.refresh(exploitation)

    return {
        "statut_global": statut_global,
        "resultats_regles": resultats,
        "alertes_generees_count": len(alertes_creees),
        "bilan_production": bilan,
        "exploitation_id": exploitation.id,
    }
