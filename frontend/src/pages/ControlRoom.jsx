import React, { useState } from 'react';
import { useEtatBarrage } from '../hooks/useEtatBarrage';
import { useAlertesActives } from '../hooks/useAlertesActives';
import TableauDeBord from '../components/TableauDeBord';
import AnalyseRecommandations from '../components/AnalyseRecommandations';
import GestionAlertes from '../components/GestionAlertes';
import SimulationPanel from '../components/SimulationPanel';
import Capteurs from '../components/Capteurs';
import Historique from '../components/Historique';

const BARRAGE_ID = 1; // Songloulou — seul barrage référencé à ce stade du backend

const ONGLETS = [
  { id: 'dashboard', label: 'Tableau de bord' },
  { id: 'analyse', label: 'Analyse & recommandations' },
  { id: 'capteurs', label: 'Capteurs' },
  { id: 'alertes', label: 'Alertes' },
  { id: 'simulation', label: 'Simulation What-If' },
  { id: 'historique', label: 'Historique' },
];

export const ControlRoom = () => {
  const [ongletActif, setOngletActif] = useState('dashboard');

  const { etat, loading, error, derniereMaj, rafraichir } = useEtatBarrage(BARRAGE_ID);
  const {
    alertes,
    loading: alertesLoading,
    error: alertesError,
    rafraichir: rafraichirAlertes,
    acquitter,
  } = useAlertesActives(BARRAGE_ID);

  const rafraichirTout = () => {
    rafraichir();
    rafraichirAlertes();
  };

  return (
    <div className="min-h-screen bg-gray-950 text-gray-100 font-sans p-6">
      {/* HEADER */}
      <header className="flex justify-between items-center mb-6 pb-4 border-b border-gray-800">
        <div>
          <h1 className="text-2xl font-bold text-cyan-400">HYDROSIM — SALLE DE CONTRÔLE</h1>
          <p className="text-xs text-gray-400">
            Système d'aide à la décision — Barrage de Songloulou
          </p>
        </div>
        <div className="flex items-center space-x-2 bg-gray-900 px-3 py-1.5 rounded-full border border-gray-800">
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              error ? 'bg-red-500' : 'bg-emerald-500 animate-pulse'
            }`}
          />
          <span className="text-xs text-gray-300 font-mono">
            {error ? 'API INACCESSIBLE' : 'CONNECTÉ (POLLING REST)'}
          </span>
        </div>
      </header>

      {/* NAVIGATION ONGLETS */}
      <nav className="flex space-x-2 mb-6 border-b border-gray-800 overflow-x-auto">
        {ONGLETS.map((onglet) => (
          <button
            key={onglet.id}
            onClick={() => setOngletActif(onglet.id)}
            className={`px-4 py-2 text-sm font-medium rounded-t-lg transition-colors whitespace-nowrap ${
              ongletActif === onglet.id
                ? 'bg-gray-800 text-cyan-400 border-b-2 border-cyan-400'
                : 'text-gray-400 hover:text-gray-200 hover:bg-gray-900'
            }`}
          >
            {onglet.label}
            {onglet.id === 'alertes' && alertes.length > 0 && (
              <span className="ml-2 px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-400 text-xs">
                {alertes.length}
              </span>
            )}
          </button>
        ))}
      </nav>

      {/* CONTENU */}
      {ongletActif === 'dashboard' && (
        <TableauDeBord
          etat={etat}
          loading={loading}
          error={error}
          derniereMaj={derniereMaj}
          onRefresh={rafraichir}
          barrageId={BARRAGE_ID}
        />
      )}

      {ongletActif === 'analyse' && (
        <AnalyseRecommandations barrageId={BARRAGE_ID} onValidation={rafraichirTout} />
      )}

      {ongletActif === 'capteurs' && (
        <Capteurs barrageId={BARRAGE_ID} onDonneesModifiees={rafraichirTout} />
      )}

      {ongletActif === 'alertes' && (
        <GestionAlertes
          alertes={alertes}
          loading={alertesLoading}
          error={alertesError}
          onRefresh={rafraichirAlertes}
          acquitter={acquitter}
          barrageId={BARRAGE_ID}
        />
      )}

      {ongletActif === 'simulation' && <SimulationPanel barrageId={BARRAGE_ID} />}

      {ongletActif === 'historique' && <Historique barrageId={BARRAGE_ID} />}
    </div>
  );
};
