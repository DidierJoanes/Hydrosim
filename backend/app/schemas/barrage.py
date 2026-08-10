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
    debit_entrant_seuil_crue_exceptionnelle: Optional[float] = None


class GroupeEtatSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    numero: int
    etat: EtatGroupeEnum
    puissance_nominale: float
    debit_unitaire: float
    puissance_max_actuelle: Optional[float] = None


class PasseEtatSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    numero: int
    ouverture_max: float
    ouverture_actuelle: float
    derniere_modification: Optional[datetime] = None
    debit_max_actuel: Optional[float] = None


class GroupeEtatUpdateSchema(BaseModel):
    etat: EtatGroupeEnum
    # v0.6.1 (RM-PROD-006) : capacité effective si santé dégradée (MW).
    # Omis -> inchangé. Envoyer explicitement `null` pour revenir à la
    # capacité nominale pleine.
    puissance_max_actuelle: Optional[float] = None


class PasseEtatUpdateSchema(BaseModel):
    # v0.6.1 (RM-EVA-006) : débit maximal effectif si santé dégradée (m³/s).
    # Omis -> inchangé. Envoyer explicitement `null` pour revenir à la
    # capacité nominale pleine.
    debit_max_actuel: Optional[float] = None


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
