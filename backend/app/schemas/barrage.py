from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, ConfigDict

from app.models.enums import EtatGroupeEnum
from app.schemas.alerte import AlerteResponseSchema


class BarrageResumeSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    nom: str
    cote_optimale: float
    cote_min_admissible: float
    cote_max_admissible: float
    puissance_max_totale: float
    debit_max_turbine: float


class GroupeEtatSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    numero: int
    etat: EtatGroupeEnum
    puissance_nominale: float
    debit_unitaire: float


class PasseEtatSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    numero: int
    ouverture_max: float
    ouverture_actuelle: float
    derniere_modification: Optional[datetime] = None


class GroupeEtatUpdateSchema(BaseModel):
    etat: EtatGroupeEnum


class DerniereExploitationSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    cote_amont: Optional[float] = None
    debit_entrant: Optional[float] = None
    puissance_demande: float
    puissance_produite: float
    debit_turbine: float
    debit_evacue: float
    debit_deverse: float
    horodatage: datetime


class EtatBarrageSchema(BaseModel):
    """
    RM-SUP-001 : agrégat unique pour le tableau de bord principal —
    cote/débits/puissance de la dernière exploitation connue, état de
    chaque groupe et de chaque passe, et alertes actives.
    """

    barrage_id: int
    nom: str
    cote_optimale: float
    cote_min_admissible: float
    cote_max_admissible: float
    puissance_max_totale: float
    debit_max_turbine: float
    statut_global: str
    derniere_exploitation: Optional[DerniereExploitationSchema] = None
    groupes: List[GroupeEtatSchema]
    passes: List[PasseEtatSchema]
    alertes_actives: List[AlerteResponseSchema]
