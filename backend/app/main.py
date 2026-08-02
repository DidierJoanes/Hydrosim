from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.database import Base, engine
from app.api.recommandation import router as recommendation_router
from app.api.alertes import router as alertes_router
from app.api.simulation import router as simulation_router

Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="HydroSim v1 - API Backend",
    description="Système d'Aide à la Décision pour la gestion hydraulique et énergétique",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(recommendation_router)
app.include_router(alertes_router)
app.include_router(simulation_router)

@app.get("/")
def read_root():
    return {"status": "ok", "message": "HydroSim Backend API en ligne"}