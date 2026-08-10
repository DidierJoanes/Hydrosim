from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field

from app.core.database import get_db
from app.rules.engine import MoteurReglesHydrauliques, RegleResultat
from app.services.alerte_service import AlerteService
from app.domain.production.calculator import MoteurCalculProduction
from app.domain.evacuateurs.calculator import MoteurEvacuateurs
from app.domain.recommendation.generator import MoteurRecommandations
from app.domain.securite.arbitrage import MoteurArbitrageSecurite
from app.models.entities import Exploitation, Groupe, Passe, Barrage, Recommendation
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


class AllocationGroupeSchema(BaseModel):
    numero: int
    puissance_affectee: float
    debit_affecte: float


class BilanProductionSchema(BaseModel):
    groupes_disponibles: int
    groupes_engages: int
    capacite_disponible: float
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


class ArbitrageSecuriteSchema(BaseModel):
    conflit_detecte: bool
    decision: str
    justification: List[str]


class RecommandationSchema(BaseModel):
    id: Optional[int] = None
    code_regle: str
    titre: str
    description: str
    justification: str
    consequences_attendues: Optional[str] = None
    priorite: str
    pertinence_score: int
    rejetee_securite: bool
    motif_rejet: Optional[str] = None
    validee: bool = False


class EvaluationReponseSchema(BaseModel):
    statut_global: str
    resultats_regles: List[RegleResultat]
    alertes_generees_count: int
    bilan_production: BilanProductionSchema
    bilan_evacuation: BilanEvacuationSchema
    arbitrage_securite: ArbitrageSecuriteSchema
    recommandations: List[RecommandationSchema]
    exploitation_id: int
    validee: bool
    message: str


class ValidationReponseSchema(BaseModel):
    exploitation_id: int
    validee: bool
    valide_le: datetime
    consignes_appliquees: List[ConsigneEvacuateurSchema]


class RejetReponseSchema(BaseModel):
    exploitation_id: int
    rejetee: bool


def _calculer_debit_a_evacuer(
    cote_actuelle: float, debit_entrant: float, debit_turbine: float, situation_urgence: bool = False
) -> float:
    """
    v0.6.1 (RM-EVA-007) : en situation d'urgence (crue exceptionnelle ou
    effondrement réseau — RM-004/RM-005), le débit excédentaire doit être
    évacué même si la cote n'a pas encore atteint la cote optimale : la
    sécurité prime, on ne temporise pas ("il faut seulement évacuer tout
    ce qui arrive"). Hors urgence, comportement inchangé : on n'évacue
    que si la cote est déjà à/au-dessus de l'optimum.
    """
    debit_excedentaire = max(0.0, debit_entrant - debit_turbine)
    if situation_urgence:
        return debit_excedentaire
    return debit_excedentaire if cote_actuelle >= MoteurReglesHydrauliques.COTE_OPTIMALE else 0.0


@router.post("/analyser", response_model=EvaluationReponseSchema)
def analyser_situation(donnees: IngestionExploitationSchema, db: Session = Depends(get_db)):
    """
    Analyse les conditions d'exploitation à partir de l'état RÉEL du
    barrage et produit une PROPOSITION d'analyse :

    - génère les alertes immédiatement si nécessaire (RM-ALT-001,
      RM-SEC-004 — l'observation d'une situation critique est signalée
      sans délai, indépendamment de toute validation) ;
    - calcule répartition de charge, consignes d'évacuateurs et
      recommandations structurées (RM-PROD-*, RM-EVA-*, RM-REC-*) ;
    - explicite l'arbitrage sécurité/production (RM-SEC-001/003) ;
    - historise la proposition (RM-GEN-003).

    IMPORTANT (RM-GEN-001) : cet appel ne modifie PAS l'état réel du
    barrage (aucune ouverture de passe n'est appliquée). Il s'agit d'une
    proposition qui doit être validée par un opérateur via
    `POST /recommendations/{exploitation_id}/valider` avant application.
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

    # v0.3 — répartition de charge à partir de l'état réel des groupes
    # (déplacé avant l'évaluation des règles en v0.6.1 : RM-005 a besoin
    # de connaître la puissance réellement produite pour détecter un
    # effondrement réseau).
    bilan_prod = MoteurCalculProduction.calculer_bilan_production(
        puissance_demande=donnees.puissance_demande,
        groupes_en_service=groupes_en_service,
        puissance_max_totale=float(barrage.puissance_max_totale),
    )

    seuil_crue = (
        float(barrage.debit_entrant_seuil_crue_exceptionnelle)
        if barrage.debit_entrant_seuil_crue_exceptionnelle is not None
        else None
    )
    resultats = MoteurReglesHydrauliques.evaluer_toutes_les_regles(
        cote_actuelle=donnees.cote_actuelle,
        debit_entrant=donnees.debit_entrant,
        puissance_demande=donnees.puissance_demande,
        groupes_disponibles=len(groupes_en_service),
        puissance_produite=bilan_prod["puissance_produite"],
        debit_entrant_seuil_crue=seuil_crue,
    )

    # RM-ALT-001 / RM-SEC-004 : l'alerte sur une situation observée est
    # immédiate, indépendante de toute validation d'action.
    alertes_creees = AlerteService.traiter_et_enregistrer_alertes(
        db=db, barrage_id=donnees.barrage_id, resultats_regles=resultats
    )

    statut_global = "NOMINAL"
    if any(r.statut == "CRITIQUE" for r in resultats):
        statut_global = "CRITIQUE"
    elif any(r.statut == "AVERTISSEMENT" for r in resultats):
        statut_global = "AVERTISSEMENT"

    # situation_urgence couvre désormais, via RM-004/RM-005 (v0.6.1), la
    # crue exceptionnelle et l'effondrement réseau, en plus du dépassement
    # de cote (RM-001) déjà couvert par le statut CRITIQUE.
    situation_urgence = statut_global == "CRITIQUE"

    # v0.4 — débit non absorbé par le turbinage -> consignes des 7 passes
    # (calculées "à blanc" contre l'état réel actuel des passes, pour
    # montrer à l'opérateur ce qui SERAIT appliqué s'il valide)
    debit_a_evacuer = _calculer_debit_a_evacuer(
        donnees.cote_actuelle, donnees.debit_entrant, bilan_prod["debit_turbine"], situation_urgence
    )
    bilan_evac = MoteurEvacuateurs.calculer_consignes(
        passes=passes,
        debit_a_evacuer=debit_a_evacuer,
        situation_urgence=situation_urgence,
        maintenant=datetime.utcnow(),
    )

    # v0.6 — arbitrage sécurité / production explicite
    arbitrage = MoteurArbitrageSecurite.arbitrer(
        puissance_demande=donnees.puissance_demande,
        bilan_production=bilan_prod,
        cote_actuelle=donnees.cote_actuelle,
        cote_min_admissible=float(barrage.cote_min_admissible),
        cote_max_admissible=float(barrage.cote_max_admissible),
        situation_urgence=situation_urgence,
    )

    # v0.5 — recommandations structurées, stratégies alternatives, filtrage
    # de sécurité et classement par pertinence
    recommandations = MoteurRecommandations.generer(
        resultats_regles=resultats,
        bilan_production=bilan_prod,
        bilan_evacuation=bilan_evac,
        barrage=barrage,
        cote_actuelle=donnees.cote_actuelle,
        debit_entrant=donnees.debit_entrant,
    )

    # RM-GEN-003 : toute proposition d'analyse est historisée, même non
    # encore validée par un opérateur (validee=False par défaut).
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
    db.flush()

    # RM-HIS-002 (par anticipation) : chaque recommandation générée est
    # historisée, y compris celles rejetées pour raison de sécurité —
    # traçabilité complète du raisonnement.
    for reco in recommandations:
        db.add(
            Recommendation(
                exploitation_id=exploitation.id,
                code_regle=reco["code_regle"],
                titre=reco["titre"],
                description=reco["description"],
                justification=reco["justification"],
                consequences_attendues=reco["consequences_attendues"],
                priorite=reco["priorite"],
                pertinence_score=reco["pertinence_score"],
                rejetee_securite=reco["rejetee_securite"],
                motif_rejet=reco["motif_rejet"],
                validee=False,
            )
        )

    db.commit()
    db.refresh(exploitation)

    return {
        "statut_global": statut_global,
        "resultats_regles": resultats,
        "alertes_generees_count": len(alertes_creees),
        "bilan_production": bilan_prod,
        "bilan_evacuation": bilan_evac,
        "arbitrage_securite": arbitrage,
        "recommandations": recommandations,
        "exploitation_id": exploitation.id,
        "validee": False,
        "message": (
            "Proposition calculée. Aucune action n'a été appliquée à l'état réel du "
            "barrage : un opérateur doit la valider via "
            f"POST /recommendations/{exploitation.id}/valider (RM-GEN-001)."
        ),
    }


@router.post("/{exploitation_id}/valider", response_model=ValidationReponseSchema)
def valider_exploitation(exploitation_id: int, db: Session = Depends(get_db)):
    """
    RM-GEN-001 : validation opérateur obligatoire avant application.

    Applique réellement les consignes d'ouverture calculées lors de
    l'analyse (mutation des `Passe`), marque l'exploitation comme
    validée (RM-GEN-003, RM-HIS-001) et valide les recommandations
    retenues (non rejetées pour raison de sécurité).
    """
    exploitation = db.query(Exploitation).filter(Exploitation.id == exploitation_id).first()
    if not exploitation:
        raise HTTPException(status_code=404, detail="Exploitation non trouvée")
    if exploitation.validee:
        raise HTTPException(status_code=409, detail="Cette exploitation a déjà été validée.")
    if exploitation.rejetee:
        raise HTTPException(status_code=409, detail="Cette proposition a été rejetée et ne peut plus être validée.")

    plus_recente_validee = (
        db.query(Exploitation)
        .filter(
            Exploitation.barrage_id == exploitation.barrage_id,
            Exploitation.validee == True,  # noqa: E712
            Exploitation.id > exploitation.id,
        )
        .first()
    )
    if plus_recente_validee:
        raise HTTPException(
            status_code=409,
            detail="Une exploitation plus récente a déjà été validée pour ce barrage. "
            "Relancez une nouvelle analyse avant de valider.",
        )

    passes = (
        db.query(Passe)
        .filter(Passe.barrage_id == exploitation.barrage_id)
        .order_by(Passe.numero)
        .all()
    )

    # Recalcul déterministe à partir des données figées de l'exploitation,
    # appliqué contre l'état RÉEL actuel des passes au moment de la
    # validation (qui peut avoir légèrement évolué depuis l'analyse).
    barrage = db.query(Barrage).filter(Barrage.id == exploitation.barrage_id).first()

    # v0.6.1 : réévaluation cohérente avec RM-001/RM-004/RM-005 — cote hors
    # limites, crue exceptionnelle (débit entrant) ou effondrement réseau
    # (puissance produite nulle malgré demande) déclenchent tous la même
    # urgence, indépendamment les uns des autres.
    seuil_crue = (
        float(barrage.debit_entrant_seuil_crue_exceptionnelle)
        if barrage.debit_entrant_seuil_crue_exceptionnelle is not None
        else None
    )
    situation_urgence = (
        float(exploitation.cote_amont) > float(barrage.cote_max_admissible)
        or float(exploitation.cote_amont) < float(barrage.cote_min_admissible)
        or (seuil_crue is not None and float(exploitation.debit_entrant) >= seuil_crue)
        or (float(exploitation.puissance_demande) > 0 and float(exploitation.puissance_produite) == 0)
    )

    debit_a_evacuer = _calculer_debit_a_evacuer(
        float(exploitation.cote_amont),
        float(exploitation.debit_entrant),
        float(exploitation.debit_turbine),
        situation_urgence,
    )

    maintenant = datetime.utcnow()
    bilan_evac = MoteurEvacuateurs.calculer_consignes(
        passes=passes,
        debit_a_evacuer=debit_a_evacuer,
        situation_urgence=situation_urgence,
        maintenant=maintenant,
    )

    consignes_par_numero = {c["numero"]: c for c in bilan_evac["consignes"]}
    for p in passes:
        c = consignes_par_numero.get(p.numero)
        if c and round(float(p.ouverture_actuelle or 0.0), 2) != c["ouverture_consigne"]:
            p.ouverture_actuelle = c["ouverture_consigne"]
            p.derniere_modification = maintenant

    exploitation.validee = True
    exploitation.valide_le = maintenant

    db.query(Recommendation).filter(
        Recommendation.exploitation_id == exploitation.id,
        Recommendation.rejetee_securite == False,  # noqa: E712
    ).update({"validee": True})

    db.commit()

    return {
        "exploitation_id": exploitation.id,
        "validee": True,
        "valide_le": maintenant,
        "consignes_appliquees": bilan_evac["consignes"],
    }


@router.post("/{exploitation_id}/rejeter", response_model=RejetReponseSchema)
def rejeter_exploitation(exploitation_id: int, db: Session = Depends(get_db)):
    """
    RM-GEN-001 : symétrique du rejet — un opérateur peut explicitement
    refuser une proposition d'analyse plutôt que la laisser simplement
    sans suite. Aucune action n'est alors appliquée à l'état réel.
    """
    exploitation = db.query(Exploitation).filter(Exploitation.id == exploitation_id).first()
    if not exploitation:
        raise HTTPException(status_code=404, detail="Exploitation non trouvée")
    if exploitation.validee:
        raise HTTPException(status_code=409, detail="Cette exploitation a déjà été validée, elle ne peut plus être rejetée.")
    if exploitation.rejetee:
        raise HTTPException(status_code=409, detail="Cette proposition a déjà été rejetée.")

    exploitation.rejetee = True
    db.commit()

    return {"exploitation_id": exploitation.id, "rejetee": True}
