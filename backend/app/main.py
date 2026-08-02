from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.database import Base, engine, SessionLocal
from app.core.seed import seeder_donnees_initiales
from app.api.recommandation import router as recommendation_router
from app.api.alertes import router as alertes_router
from app.api.simulation import router as simulation_router
from app.api.barrage import router as barrage_router

Base.metadata.create_all(bind=engine)

# Fondations données (v0.2) : peuple le référentiel de base (barrage,
# groupes, passes) si la base est vierge — idempotent au démarrage.
with SessionLocal() as _db:
    seeder_donnees_initiales(_db)

app = FastAPI(
    title="HydroSim v0.2 - API Backend",
    description="Système d'Aide à la Décision pour la gestion hydraulique et énergétique",
    version="0.2.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(barrage_router)
app.include_router(recommendation_router)
app.include_router(alertes_router)
app.include_router(simulation_router)

@app.get("/")
def read_root():
    return {"status": "ok", "message": "HydroSim Backend API en ligne", "version": "0.2.0"}
