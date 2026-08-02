from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field
from typing import List
from app.core.database import get_db
from app.rules.engine import MoteurReglesHydrauliques, RegleResultat
from app.services.alerte_service import AlerteService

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
    groupes_disponibles: int = Field(default=6, ge=0, le=6, description="Nombre de groupes fonctionnels")

class EvaluationReponseSchema(BaseModel):
    statut_global: str
    resultats_regles: List[RegleResultat]
    alertes_generees_count: int

@router.post("/analyser", response_model=EvaluationReponseSchema)
def analyser_situation(donnees: IngestionExploitationSchema, db: Session = Depends(get_db)):
    """
    Analyse les conditions d'exploitation, génère les recommandations
    et enregistre automatiquement les alertes nécessaires en BDD.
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
        
    return {
        "statut_global": statut_global,
        "resultats_regles": resultats,
        "alertes_generees_count": len(alertes_creees)
    }