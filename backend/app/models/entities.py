from sqlalchemy import Column, Integer, String, Numeric, Boolean, DateTime, ForeignKey, Text, Enum, BigInteger
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.core.database import Base
from app.models.enums import RoleEnum, EtatGroupeEnum, GraviteAlerteEnum

class Role(Base):
    __tablename__ = "role"

    id = Column(Integer, primary_key=True, index=True)
    nom = Column(Enum(RoleEnum), unique=True, nullable=False)

    utilisateurs = relationship("Utilisateur", back_populates="role")

class Utilisateur(Base):
    __tablename__ = "utilisateur"

    id = Column(Integer, primary_key=True, index=True)
    nom = Column(String(100), nullable=False)
    prenom = Column(String(100), nullable=False)
    email = Column(String(150), unique=True, index=True, nullable=False)
    mot_de_passe_hash = Column(String(255), nullable=False)
    role_id = Column(Integer, ForeignKey("role.id"))
    cree_le = Column(DateTime(timezone=True), server_default=func.now())

    role = relationship("Role", back_populates="utilisateurs")
    exploitations = relationship("Exploitation", back_populates="utilisateur")
    simulations = relationship("Simulation", back_populates="utilisateur")
    historiques = relationship("Historique", back_populates="utilisateur")

class Barrage(Base):
    __tablename__ = "barrage"

    id = Column(Integer, primary_key=True, index=True)
    nom = Column(String(100), nullable=False)
    cote_optimale = Column(Numeric(5, 2), default=528.00)
    cote_min_admissible = Column(Numeric(5, 2), default=526.20)
    cote_max_admissible = Column(Numeric(5, 2), default=528.35)
    puissance_max_totale = Column(Numeric(6, 2), default=384.00)
    debit_max_turbine = Column(Numeric(7, 2), default=1097.00)
    # v0.6.1 — RM-SEC-005 : seuil de débit entrant déclenchant une situation
    # de crue exceptionnelle, indépendamment de la cote (besoin exprimé par
    # l'exploitant). Nullable : si non configuré, ce déclencheur est
    # simplement ignoré. Valeur provisoire au seed, à confirmer avec
    # l'exploitant (voir CHANGELOG v0.6.1).
    debit_entrant_seuil_crue_exceptionnelle = Column(Numeric(8, 2), nullable=True)

    groupes = relationship("Groupe", back_populates="barrage")
    passes = relationship("Passe", back_populates="barrage")
    capteurs = relationship("Capteur", back_populates="barrage")
    exploitations = relationship("Exploitation", back_populates="barrage")
    alertes = relationship("Alerte", back_populates="barrage")

class Groupe(Base):
    __tablename__ = "groupe"

    id = Column(Integer, primary_key=True, index=True)
    barrage_id = Column(Integer, ForeignKey("barrage.id"))
    numero = Column(Integer, nullable=False)
    puissance_nominale = Column(Numeric(5, 2), default=48.00)
    debit_unitaire = Column(Numeric(6, 2), default=137.00)
    etat = Column(Enum(EtatGroupeEnum), default=EtatGroupeEnum.EN_SERVICE)
    # v0.6.1 — RM-PROD-006 : capacité effective d'un groupe en état de santé
    # dégradée (ex. souci technique en attente d'entretien le week-end),
    # distincte de EtatGroupeEnum qui ne capture que présence/absence.
    # Nullable : None signifie "capacité nominale pleine" (puissance_nominale).
    puissance_max_actuelle = Column(Numeric(5, 2), nullable=True)

    barrage = relationship("Barrage", back_populates="groupes")

class Passe(Base):
    __tablename__ = "passe"

    id = Column(Integer, primary_key=True, index=True)
    barrage_id = Column(Integer, ForeignKey("barrage.id"))
    numero = Column(Integer, nullable=False)
    ouverture_max = Column(Numeric(4, 2), default=14.00)
    ouverture_actuelle = Column(Numeric(4, 2), default=0.00)
    derniere_modification = Column(DateTime, nullable=True)
    # v0.6.1 — RM-EVA-006 : débit maximal effectif d'une passe en santé
    # dégradée, distinct de la limite mécanique ouverture_max. Nullable :
    # None signifie "capacité nominale pleine" (MoteurEvacuateurs.DEBIT_MAX_PAR_PASSE).
    # Utilisé pour ordonner les passes par santé décroissante lors de
    # l'ouverture séquentielle.
    debit_max_actuel = Column(Numeric(6, 2), nullable=True)

    barrage = relationship("Barrage", back_populates="passes")

class Capteur(Base):
    __tablename__ = "capteur"

    id = Column(Integer, primary_key=True, index=True)
    barrage_id = Column(Integer, ForeignKey("barrage.id"))
    code = Column(String(50), unique=True, nullable=False)
    type = Column(String(50), nullable=False)
    unite = Column(String(20), nullable=False)

    barrage = relationship("Barrage", back_populates="capteurs")
    mesures = relationship("Mesure", back_populates="capteur")

class Mesure(Base):
    __tablename__ = "mesure"

    id = Column(BigInteger, primary_key=True, index=True)
    capteur_id = Column(Integer, ForeignKey("capteur.id"))
    valeur = Column(Numeric(10, 2), nullable=False)
    horodatage = Column(DateTime(timezone=True), server_default=func.now())

    capteur = relationship("Capteur", back_populates="mesures")

class Exploitation(Base):
    __tablename__ = "exploitation"

    id = Column(Integer, primary_key=True, index=True)
    barrage_id = Column(Integer, ForeignKey("barrage.id"))
    utilisateur_id = Column(Integer, ForeignKey("utilisateur.id"))
    cote_amont = Column(Numeric(6, 3), nullable=True)
    debit_entrant = Column(Numeric(8, 2), nullable=True)
    puissance_demande = Column(Numeric(6, 2), nullable=False)
    puissance_produite = Column(Numeric(6, 2), nullable=False)
    debit_turbine = Column(Numeric(7, 2), nullable=False)
    debit_evacue = Column(Numeric(7, 2), nullable=False)
    debit_deverse = Column(Numeric(7, 2), nullable=False)
    horodatage = Column(DateTime(timezone=True), server_default=func.now())
    validee = Column(Boolean, default=False, nullable=False)
    valide_le = Column(DateTime, nullable=True)
    rejetee = Column(Boolean, default=False, nullable=False)

    barrage = relationship("Barrage", back_populates="exploitations")
    utilisateur = relationship("Utilisateur", back_populates="exploitations")
    recommendations = relationship("Recommendation", back_populates="exploitation")

class RegleMetier(Base):
    __tablename__ = "regle_metier"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(20), unique=True, nullable=False)
    nom = Column(String(150), nullable=False)
    description = Column(Text)
    priorite = Column(String(20), nullable=False)

class Recommendation(Base):
    __tablename__ = "recommendation"

    id = Column(Integer, primary_key=True, index=True)
    exploitation_id = Column(Integer, ForeignKey("exploitation.id"))
    code_regle = Column(String(30), nullable=True)
    titre = Column(String(150), nullable=False)
    description = Column(Text, nullable=False)
    justification = Column(Text, nullable=False)
    consequences_attendues = Column(Text, nullable=True)
    priorite = Column(String(20), nullable=False)
    pertinence_score = Column(Integer, default=0)
    rejetee_securite = Column(Boolean, default=False)
    motif_rejet = Column(Text, nullable=True)
    validee = Column(Boolean, default=False)
    cree_le = Column(DateTime(timezone=True), server_default=func.now())

    exploitation = relationship("Exploitation", back_populates="recommendations")

class Alerte(Base):
    __tablename__ = "alerte"

    id = Column(Integer, primary_key=True, index=True)
    barrage_id = Column(Integer, ForeignKey("barrage.id"))
    gravite = Column(Enum(GraviteAlerteEnum), nullable=False)
    message = Column(Text, nullable=False)
    acquittee = Column(Boolean, default=False)
    horodatage = Column(DateTime(timezone=True), server_default=func.now())

    barrage = relationship("Barrage", back_populates="alertes")

class Scenario(Base):
    __tablename__ = "scenario"

    id = Column(Integer, primary_key=True, index=True)
    nom = Column(String(100), nullable=False)
    description = Column(Text)

    simulations = relationship("Simulation", back_populates="scenario")

class Simulation(Base):
    __tablename__ = "simulation"

    id = Column(Integer, primary_key=True, index=True)
    scenario_id = Column(Integer, ForeignKey("scenario.id"))
    utilisateur_id = Column(Integer, ForeignKey("utilisateur.id"))
    date_simulation = Column(DateTime(timezone=True), server_default=func.now())

    scenario = relationship("Scenario", back_populates="simulations")
    utilisateur = relationship("Utilisateur", back_populates="simulations")

class Historique(Base):
    __tablename__ = "historique"

    id = Column(Integer, primary_key=True, index=True)
    utilisateur_id = Column(Integer, ForeignKey("utilisateur.id"))
    action = Column(String(255), nullable=False)
    details = Column(Text)
    horodatage = Column(DateTime(timezone=True), server_default=func.now())

    utilisateur = relationship("Utilisateur", back_populates="historiques")