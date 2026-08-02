from sqlalchemy.orm import Session
from app.models import Alerte, GraviteAlerteEnum
from app.rules.engine import RegleResultat
from typing import List

class AlerteService:
    @staticmethod
    def traiter_et_enregistrer_alertes(db: Session, barrage_id: int, resultats_regles: List[RegleResultat]):
        """
        Analyse les résultats des règles et persiste une nouvelle alerte en BDD 
        si le statut est AVERTISSEMENT ou CRITIQUE.
        """
        alertes_creees = []
        
        for res in resultats_regles:
            if res.statut in ["AVERTISSEMENT", "CRITIQUE"]:
                gravite = (
                    GraviteAlerteEnum.CRITIQUE 
                    if res.statut == "CRITIQUE" 
                    else GraviteAlerteEnum.AVERTISSEMENT
                )
                
                # Création de l'entité Alerte
                nouvelle_alerte = Alerte(
                    barrage_id=barrage_id,
                    gravite=gravite,
                    message=f"[{res.code_regle}] {res.message} - Action conseillée : {res.action_recommandee}",
                    acquittee=False
                )
                
                db.add(nouvelle_alerte)
                alertes_creees.append(nouvelle_alerte)
        
        if alertes_creees:
            db.commit()
            for alerte in alertes_creees:
                db.refresh(alerte)
                
        return alertes_creees

    @staticmethod
    def obtenir_alertes_actives(db: Session, barrage_id: int = None):
        """Récupère toutes les alertes non acquittées."""
        query = db.query(Alerte).filter(Alerte.acquittee == False)
        if barrage_id:
            query = query.filter(Alerte.barrage_id == barrage_id)
        return query.order_by(Alerte.horodatage.desc()).all()

    @staticmethod
    def acquitter_alerte(db: Session, alerte_id: int):
        """Marque une alerte comme acquittée par l'opérateur."""
        alerte = db.query(Alerte).filter(Alerte.id == alerte_id).first()
        if alerte:
            alerte.acquittee = True
            db.commit()
            db.refresh(alerte)
        return alerte