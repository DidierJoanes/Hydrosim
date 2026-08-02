from sqlalchemy.orm import Session

from app.models.entities import Barrage, Groupe, Passe
from app.models.enums import EtatGroupeEnum

NB_GROUPES = 8
NB_PASSES = 7


def seeder_donnees_initiales(db: Session) -> Barrage:
    """
    Peuple la base avec le barrage de Songloulou, ses 8 groupes de
    production et ses 7 passes d'évacuation si ces données n'existent
    pas encore. Idempotent : ne fait rien si le barrage id=1 existe déjà.
    """
    barrage = db.query(Barrage).filter(Barrage.id == 1).first()
    if barrage:
        return barrage

    barrage = Barrage(
        id=1,
        nom="Songloulou",
        cote_optimale=528.00,
        cote_min_admissible=526.20,
        cote_max_admissible=528.35,
        puissance_max_totale=348.00,
        debit_max_turbine=1097.00,
    )
    db.add(barrage)
    db.flush()  # récupère barrage.id sans committer

    for numero in range(1, NB_GROUPES + 1):
        db.add(
            Groupe(
                barrage_id=barrage.id,
                numero=numero,
                puissance_nominale=48.00,
                debit_unitaire=137.00,
                etat=EtatGroupeEnum.EN_SERVICE,
            )
        )

    for numero in range(1, NB_PASSES + 1):
        db.add(
            Passe(
                barrage_id=barrage.id,
                numero=numero,
                ouverture_max=14.00,
                ouverture_actuelle=0.00,
            )
        )

    db.commit()
    db.refresh(barrage)
    return barrage
