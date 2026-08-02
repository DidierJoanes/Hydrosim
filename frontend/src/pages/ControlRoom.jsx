import React, { useState, useEffect } from 'react';
import { useTelemetry } from '../hooks/useTelemetry';
import { ControlRoomService } from '../services/api';

export const ControlRoom = () => {
  // 1. Récupération des données temps réel via notre Hook
  const { telemetry, loading, error, isConnected, updateLocalParameter } = useTelemetry();

  // 2. États locaux pour le SAD, les simulations et les onglets
  const [activeTab, setActiveTab] = useState('dashboard');
  const [recommendations, setRecommendations] = useState([]);
  const [recLoading, setRecLoading] = useState(false);
  const [simulationParams, setSimulationParams] = useState({ duration_hours: 12, flow_rate: 150 });
  const [simResults, setSimResults] = useState(null);

  // Charger les recommandations SAD au montage
  useEffect(() => {
    fetchRecommendations();
  }, []);

  const fetchRecommendations = async () => {
    try {
      setRecLoading(true);
      const data = await ControlRoomService.getRecommendations();
      setRecommendations(data);
    } catch (err) {
      console.error('Erreur lors du chargement des recommandations:', err);
    } finally {
      setRecLoading(false);
    }
  };

  // 3. Handlers d'interaction
  const handleSliderChange = async (paramKey, newValue) => {
    // Update optimiste immédiat dans l'UI
    updateLocalParameter(paramKey, newValue);

    // Envoi au back-end
    try {
      await ControlRoomService.updateParameter(paramKey, newValue);
    } catch (err) {
      console.error(`Échec de la modification du paramètre ${paramKey}:`, err);
    }
  };

  const handleActionRecommendation = async (id, action) => {
    try {
      await ControlRoomService.actionRecommendation(id, action);
      // Supprime la recommandation traitée de la liste locale
      setRecommendations((prev) => prev.filter((rec) => rec.id !== id));
    } catch (err) {
      console.error(`Erreur lors de l'action sur la recommandation ${id}:`, err);
    }
  };

  const handleRunSimulation = async () => {
    try {
      const results = await ControlRoomService.runSimulation(simulationParams);
      setSimResults(results);
    } catch (err) {
      console.error('Erreur lors du lancement de la simulation:', err);
    }
  };

  // 4. États de chargement et d'erreur globale
  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-gray-900 text-white">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-cyan-500 mx-auto mb-4"></div>
          <p className="text-gray-400">Connexion à la salle de contrôle...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-screen items-center justify-center bg-gray-900 text-red-400 p-6">
        <div className="bg-gray-800 border border-red-500/30 p-6 rounded-lg max-w-md text-center">
          <h2 className="text-xl font-bold mb-2">Erreur système</h2>
          <p className="text-sm text-gray-300 mb-4">{error}</p>
          <button 
            onClick={() => window.location.reload()} 
            className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white rounded transition"
          >
            Réessayer
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-950 text-gray-100 font-sans p-6">
      {/* HEADER & STATUS BAR */}
      <header className="flex justify-between items-center mb-6 pb-4 border-b border-gray-800">
        <div>
          <h1 className="text-2xl font-bold text-cyan-400">SALLE DE CONTRÔLE — OPÉRATIONS</h1>
          <p className="text-xs text-gray-400">Système d'Aide à la Décision & Télémétrie</p>
        </div>

        <div className="flex items-center space-x-4">
          {/* Indicateur temps réel */}
          <div className="flex items-center space-x-2 bg-gray-900 px-3 py-1.5 rounded-full border border-gray-800">
            <span className={`h-2.5 w-2.5 rounded-full ${isConnected ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
            <span className="text-xs text-gray-300 font-mono">
              {isConnected ? 'FLUX WS ACTIF' : 'MODE REST / DECONNECTE'}
            </span>
          </div>
        </div>
      </header>

      {/* NAVIGATION ONGLETS */}
      <nav className="flex space-x-2 mb-6 border-b border-gray-800">
        {['dashboard', 'recommendations', 'simulation'].map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-2 text-sm font-medium rounded-t-lg transition-colors ${
              activeTab === tab
                ? 'bg-gray-800 text-cyan-400 border-b-2 border-cyan-400'
                : 'text-gray-400 hover:text-gray-200 hover:bg-gray-900'
            }`}
          >
            {tab === 'dashboard' && 'Dashboard Télémétrie'}
            {tab === 'recommendations' && `Recommandations SAD (${recommendations.length})`}
            {tab === 'simulation' && 'Simulation What-If'}
          </button>
        ))}
      </nav>

      {/* CONTENU : DASHBOARD */}
      {activeTab === 'dashboard' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Cartes de métriques */}
          {telemetry?.metrics && Object.entries(telemetry.metrics).map(([key, item]) => (
            <div key={key} className="bg-gray-900 border border-gray-800 p-5 rounded-xl shadow-lg">
              <span className="text-xs uppercase tracking-wider text-gray-500 font-mono">{key.replace('_', ' ')}</span>
              <div className="flex items-baseline justify-between mt-2">
                <span className="text-3xl font-bold font-mono text-white">{item.value}</span>
                <span className="text-sm font-mono text-cyan-400">{item.unit}</span>
              </div>
              <div className="mt-4 pt-3 border-t border-gray-800/60 flex justify-between items-center text-xs">
                <span className="text-gray-400">Statut</span>
                <span className={`px-2 py-0.5 rounded font-mono font-semibold ${
                  item.status === 'NORMAL' ? 'bg-emerald-950 text-emerald-400 border border-emerald-800/50' : 'bg-amber-950 text-amber-400 border border-amber-800/50'
                }`}>
                  {item.status}
                </span>
              </div>
            </div>
          ))}

          {/* Panneau de contrôle manuel (Sliders) */}
          <div className="md:col-span-3 bg-gray-900 border border-gray-800 p-6 rounded-xl mt-4">
            <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider mb-4">Consignes & Actionneurs Manuel</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-xs text-gray-400 mb-2 font-mono">
                  Débit consigne: <span className="text-cyan-400 font-bold">{telemetry?.metrics?.flow_rate?.value || 0} m³/h</span>
                </label>
                <input
                  type="range"
                  min="50"
                  max="250"
                  value={telemetry?.metrics?.flow_rate?.value || 0}
                  onChange={(e) => handleSliderChange('flow_rate', parseFloat(e.target.value))}
                  className="w-full accent-cyan-500 bg-gray-800 rounded-lg cursor-pointer"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CONTENU : RECOMMANDATIONS SAD */}
      {activeTab === 'recommendations' && (
        <div className="space-y-4">
          {recLoading ? (
            <p className="text-gray-400 text-sm">Chargement des conseils du système...</p>
          ) : recommendations.length === 0 ? (
            <div className="bg-gray-900 border border-gray-800 p-8 rounded-xl text-center text-gray-400">
              Aucune recommandation critique en attente.
            </div>
          ) : (
            recommendations.map((rec) => (
              <div key={rec.id} className="bg-gray-900 border border-amber-500/30 p-5 rounded-xl flex justify-between items-center">
                <div>
                  <div className="flex items-center space-x-3">
                    <span className="px-2 py-0.5 text-xs font-mono font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20 rounded">
                      {rec.priority}
                    </span>
                    <h4 className="font-semibold text-white">{rec.title}</h4>
                  </div>
                  <p className="text-sm text-gray-400 mt-1">{rec.description}</p>
                </div>
                <div className="flex space-x-2">
                  <button
                    onClick={() => handleActionRecommendation(rec.id, 'REJECT')}
                    className="px-3 py-1.5 text-xs bg-gray-800 hover:bg-gray-700 text-gray-300 rounded transition"
                  >
                    Rejeter
                  </button>
                  <button
                    onClick={() => handleActionRecommendation(rec.id, 'APPROVE')}
                    className="px-3 py-1.5 text-xs bg-cyan-600 hover:bg-cyan-500 text-white font-semibold rounded transition"
                  >
                    Appliquer
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* CONTENU : SIMULATION */}
      {activeTab === 'simulation' && (
        <div className="bg-gray-900 border border-gray-800 p-6 rounded-xl">
          <h3 className="text-lg font-bold text-white mb-4">Moteur de Simulation "What-If"</h3>
          <div className="flex items-center space-x-4 mb-6">
            <button
              onClick={handleRunSimulation}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded font-medium text-sm transition"
            >
              Lancer la Simulation
            </button>
          </div>
          {simResults && (
            <pre className="bg-gray-950 p-4 rounded text-xs font-mono text-emerald-400 overflow-x-auto">
              {JSON.stringify(simResults, null, 2)}
            </pre>
          )}
        </div>
      )}
    </div>
  );
};