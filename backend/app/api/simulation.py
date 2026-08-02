from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from typing import List
from app.domain.simulation.engine import MoteurSimulation, ResultatSimulationSchema

router = APIRouter(prefix="/simulation", tags=["Simulation & Scénarios Prospection"])

class DemandeSimulationSchema(BaseModel):
    nom_scenario: str = Field(
        ..., json_schema_extra={"example": "Crue décennale - Vannes à 50%"}
    )
    cote_initiale: float = Field(
        ..., json_schema_extra={"example": 527.80}, description="Cote de départ amont (m)"
    )
    profil_debit_entrant: List[float] = Field(
        ...,
        json_schema_extra={"example": [500, 650, 850, 1100, 1250, 1100, 950, 700]},
        description="Chronique horaire des débits d'apport (m³/s)",
    )
    puissance_cible_mw: float = Field(
        ..., json_schema_extra={"example": 240.0}, description="Consigne de production globale"
    )
    groupes_actifs: int = Field(default=5, ge=0, le=8, description="Nombre de groupes dispos (8 au maximum à Songloulou)")
    ouverture_vannes_pourcentage: float = Field(default=20.0, ge=0.0, le=100.0, description="% d'ouverture des passe d'évacuation")

@router.post("/run", response_model=ResultatSimulationSchema)
def executer_simulation(parametres: DemandeSimulationSchema):
    """
    Simule la réponse comportementale du réservoir et la cote projetée
    heure par heure sur la base d'un scénario d'apport et de consignes.
    """
    if not parametres.profil_debit_entrant:
        raise HTTPException(status_code=400, detail="Le profil de débit ne peut pas être vide.")
        
    resultat = MoteurSimulation.simuler_scenario(
        nom_scenario=parametres.nom_scenario,
        cote_initiale=parametres.cote_initiale,
        profil_debit_entrant=parametres.profil_debit_entrant,
        puissance_cible_mw=parametres.puissance_cible_mw,
        groupes_actifs=parametres.groupes_actifs,
        vannes_ouvertes_pourcentage=parametres.ouverture_vannes_pourcentage
    )
    
    return resultat