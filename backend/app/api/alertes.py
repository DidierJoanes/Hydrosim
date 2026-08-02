from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List
from app.core.database import get_db
from app.services.alerte_service import AlerteService
from app.schemas.alerte import AlerteResponseSchema

router = APIRouter(prefix="/alertes", tags=["Gestion des Alertes"])

@router.get("/actives", response_model=List[AlerteResponseSchema])
def lire_alertes_actives(barrage_id: int = None, db: Session = Depends(get_db)):
    """
    Retourne la liste de toutes les alertes non acquittées (en cours).
    """
    return AlerteService.obtenir_alertes_actives(db=db, barrage_id=barrage_id)

@router.put("/{alerte_id}/acquitter", response_model=AlerteResponseSchema)
def acquitter_alerte(alerte_id: int, db: Session = Depends(get_db)):
    """
    Marque une alerte comme acquittée par l'exploitant/chef de quart.
    """
    alerte = AlerteService.acquitter_alerte(db=db, alerte_id=alerte_id)
    if not alerte:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, 
            detail="Alerte non trouvée"
        )
    return alerte