from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.entities import Barrage, Groupe, Passe, Exploitation
from app.services.alerte_service import AlerteService
from app.schemas.barrage import BarrageResumeSchema, EtatBarrageSchema, GroupeEtatSchema, GroupeEtatUpdateSchema

router = APIRouter(prefix="/barrage", tags=["Barrage & Tableau de bord"])


@router.get("/", response_model=List[BarrageResumeSchema])
def lister_barrages(db: Session = Depends(get_db)):
    """Liste les barrages connus du système (référentiel de base)."""
    return db.query(Barrage).order_by(Barrage.id).all()


@router.patch("/{barrage_id}/groupes/{numero}", response_model=GroupeEtatSchema)
def modifier_etat_groupe(
    barrage_id: int, numero: int, payload: GroupeEtatUpdateSchema, db: Session = Depends(get_db)
):
    """
    RM-PROD-002 : fait évoluer l'état réel d'un groupe (panne, mise en
    maintenance, remise en service...). Un groupe qui n'est pas
    `EN_SERVICE` n'est ensuite plus jamais engagé par le calcul de
    répartition de charge dans `POST /recommendations/analyser`.
    """
    groupe = (
        db.query(Groupe)
        .filter(Groupe.barrage_id == barrage_id, Groupe.numero == numero)
        .first()
    )
    if not groupe:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Groupe non trouvé")

    groupe.etat = payload.etat
    db.commit()
    db.refresh(groupe)
    return groupe


@router.get("/{barrage_id}/etat", response_model=EtatBarrageSchema)
def obtenir_etat_barrage(barrage_id: int, db: Session = Depends(get_db)):
    """
    RM-SUP-001 : tableau de bord principal.

    Agrège en un seul appel la dernière exploitation VALIDÉE (cote amont,
    débit entrant, puissance, débits turbiné/évacué/déversé — RM-GEN-001 :
    les propositions non encore validées par un opérateur n'apparaissent
    pas ici), l'état de chaque groupe et de chaque passe d'évacuation,
    ainsi que les alertes actives du barrage.
    """
    barrage = db.query(Barrage).filter(Barrage.id == barrage_id).first()
    if not barrage:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Barrage non trouvé")

    derniere_exploitation = (
        db.query(Exploitation)
        .filter(Exploitation.barrage_id == barrage_id, Exploitation.validee == True)  # noqa: E712
        .order_by(Exploitation.horodatage.desc())
        .first()
    )

    groupes = (
        db.query(Groupe).filter(Groupe.barrage_id == barrage_id).order_by(Groupe.numero).all()
    )
    passes = (
        db.query(Passe).filter(Passe.barrage_id == barrage_id).order_by(Passe.numero).all()
    )
    alertes_actives = AlerteService.obtenir_alertes_actives(db=db, barrage_id=barrage_id)

    statut_global = "NOMINAL"
    if any(a.gravite.value == "CRITIQUE" for a in alertes_actives):
        statut_global = "CRITIQUE"
    elif any(a.gravite.value == "AVERTISSEMENT" for a in alertes_actives):
        statut_global = "AVERTISSEMENT"

    return EtatBarrageSchema(
        barrage_id=barrage.id,
        nom=barrage.nom,
        cote_optimale=barrage.cote_optimale,
        cote_min_admissible=barrage.cote_min_admissible,
        cote_max_admissible=barrage.cote_max_admissible,
        puissance_max_totale=barrage.puissance_max_totale,
        debit_max_turbine=barrage.debit_max_turbine,
        statut_global=statut_global,
        derniere_exploitation=derniere_exploitation,
        groupes=groupes,
        passes=passes,
        alertes_actives=alertes_actives,
    )
