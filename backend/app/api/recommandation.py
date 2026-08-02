from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field
from typing import List

from app.core.database import get_db
from app.rules.engine import MoteurReglesHydrauliques, RegleResultat
from app.services.alerte_service import AlerteService
from app.domain.production.calculator import MoteurCalculProduction
from app.domain.evacuateurs.calculator import MoteurEvacuateurs
from app.models.entities import Exploitation, Groupe, Passe, Barrage
from app.models.enums import EtatGroupeEnum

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
    # NB (v0.3) : "groupes_disponibles" n'est plus un paramètre d'entrée.
    # La disponibilité réelle des groupes (EN_SERVICE / INDISPONIBLE /
    # EN_MAINTENANCE / ARRETE) est lue depuis la base — voir
    # PATCH /barrage/{barrage_id}/groupes/{numero} pour la faire évoluer.


class AllocationGroupeSchema(BaseModel):
    numero: int
    puissance_affectee: float
    debit_affecte: float


class BilanProductionSchema(BaseModel):
    groupes_disponibles: int
    groupes_engages: int
    puissance_produite: float
    debit_turbine: float
    repartition: List[AllocationGroupeSchema]


class ConsigneEvacuateurSchema(BaseModel):
    numero: int
    ouverture_precedente: float
    ouverture_consigne: float
    debit_capacite: float
    delai_observe: bool


class BilanEvacuationSchema(BaseModel):
    debit_a_evacuer: float
    debit_evacue: float
    debit_deverse: float
    situation_urgence: bool
    consignes: List[ConsigneEvacuateurSchema]


class EvaluationReponseSchema(BaseModel):
    statut_global: str
    resultats_regles: List[RegleResultat]
    alertes_generees_count: int
    bilan_production: BilanProductionSchema
    bilan_evacuation: BilanEvacuationSchema
    exploitation_id: int


@router.post("/analyser", response_model=EvaluationReponseSchema)
def analyser_situation(donnees: IngestionExploitationSchema, db: Session = Depends(get_db)):
    """
    Analyse les conditions d'exploitation à partir de l'état RÉEL du
    barrage (groupes en service, passes existantes) :

    - génère les recommandations et alertes (RM-001 à RM-003) ;
    - répartit la charge entre groupes réellement disponibles et
      plafonne strictement la puissance produite (RM-PROD-002/003/004) ;
    - calcule les consignes d'ouverture des passes d'évacuation et le
      débit déversé résiduel (RM-EVA-001 à 005) ;
    - historise systématiquement l'exploitation (RM-GEN-003, RM-PROD-005).
    """
    barrage = db.query(Barrage).filter(Barrage.id == donnees.barrage_id).first()
    if not barrage:
        raise HTTPException(status_code=404, detail="Barrage non trouvé")

    groupes_en_service = (
        db.query(Groupe)
        .filter(Groupe.barrage_id == donnees.barrage_id, Groupe.etat == EtatGroupeEnum.EN_SERVICE)
        .order_by(Groupe.numero)
        .all()
    )
    passes = (
        db.query(Passe)
        .filter(Passe.barrage_id == donnees.barrage_id)
        .order_by(Passe.numero)
        .all()
    )

    resultats = MoteurReglesHydrauliques.evaluer_toutes_les_regles(
        cote_actuelle=donnees.cote_actuelle,
        debit_entrant=donnees.debit_entrant,
        puissance_demande=donnees.puissance_demande,
        groupes_disponibles=len(groupes_en_service),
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

    # v0.3 — répartition de charge à partir de l'état réel des groupes
    bilan_prod = MoteurCalculProduction.calculer_bilan_production(
        puissance_demande=donnees.puissance_demande,
        groupes_en_service=groupes_en_service,
        puissance_max_totale=float(barrage.puissance_max_totale),
    )

    # v0.4 — débit non absorbé par le turbinage -> consignes des 7 passes
    debit_excedentaire = donnees.debit_entrant - bilan_prod["debit_turbine"]
    debit_a_evacuer = (
        max(0.0, debit_excedentaire)
        if donnees.cote_actuelle >= MoteurReglesHydrauliques.COTE_OPTIMALE
        else 0.0
    )
    situation_urgence = statut_global == "CRITIQUE"

    maintenant = datetime.utcnow()
    bilan_evac = MoteurEvacuateurs.calculer_consignes(
        passes=passes,
        debit_a_evacuer=debit_a_evacuer,
        situation_urgence=situation_urgence,
        maintenant=maintenant,
    )

    # Persistance des nouvelles ouvertures de passes (uniquement si elles
    # changent réellement, pour ne pas réinitialiser inutilement le délai
    # d'observation RM-EVA-003)
    consignes_par_numero = {c["numero"]: c for c in bilan_evac["consignes"]}
    for p in passes:
        c = consignes_par_numero.get(p.numero)
        if c and round(float(p.ouverture_actuelle or 0.0), 2) != c["ouverture_consigne"]:
            p.ouverture_actuelle = c["ouverture_consigne"]
            p.derniere_modification = maintenant
    db.commit()

    # RM-GEN-003 / RM-PROD-005 : toute analyse est historisée en base,
    # elle alimente ensuite le tableau de bord (GET /barrage/{id}/etat)
    exploitation = Exploitation(
        barrage_id=donnees.barrage_id,
        utilisateur_id=None,
        cote_amont=donnees.cote_actuelle,
        debit_entrant=donnees.debit_entrant,
        puissance_demande=donnees.puissance_demande,
        puissance_produite=bilan_prod["puissance_produite"],
        debit_turbine=bilan_prod["debit_turbine"],
        debit_evacue=bilan_evac["debit_evacue"],
        debit_deverse=bilan_evac["debit_deverse"],
    )
    db.add(exploitation)
    db.commit()
    db.refresh(exploitation)

    return {
        "statut_global": statut_global,
        "resultats_regles": resultats,
        "alertes_generees_count": len(alertes_creees),
        "bilan_production": bilan_prod,
        "bilan_evacuation": bilan_evac,
        "exploitation_id": exploitation.id,
    }
