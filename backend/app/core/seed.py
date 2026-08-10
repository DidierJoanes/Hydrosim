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
        # Bug v0.6.0 corrigé en v0.6.1 : 8 groupes x 48 MW = 384 MW,
        # confirmé par l'exploitant (transcription entretien) — pas 348 MW.
        puissance_max_totale=384.00,
        debit_max_turbine=1097.00,
        # Valeur PROVISOIRE (à confirmer avec l'exploitant) : l'entretien
        # cite "plus de 10 000 m³/s" pour une crue exceptionnelle, ce qui
        # est physiquement incohérent avec la capacité d'évacuation totale
        # du barrage (~4 800 m³/s à ouverture max des 7 passes) — probable
        # imprécision/erreur de transcription. En attendant confirmation,
        # on retient un seuil conservateur pour ne pas laisser ce
        # déclencheur d'urgence totalement désactivé.
        debit_entrant_seuil_crue_exceptionnelle=2500.00,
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
