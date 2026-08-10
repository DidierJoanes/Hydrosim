import React, { useState, useEffect, useCallback } from 'react';
import HydroSimService from '../services/api';
import { Card, StatutBadge } from './ui';

export default function GestionAlertes({ alertes, loading, error, onRefresh, acquitter, barrageId }) {
  const [enCours, setEnCours] = useState(null);
  const [vueHistorique, setVueHistorique] = useState(false);
  const [historique, setHistorique] = useState([]);
  const [chargementHistorique, setChargementHistorique] = useState(false);

  const chargerHistorique = useCallback(async () => {
    setChargementHistorique(true);
    try {
      const data = await HydroSimService.listerAlertesToutes(barrageId, { limit: 100 });
      setHistorique(data);
    } catch (err) {
      // journalisé par l'intercepteur
    } finally {
      setChargementHistorique(false);
    }
  }, [barrageId]);

  useEffect(() => {
    if (vueHistorique) chargerHistorique();
  }, [vueHistorique, chargerHistorique]);

  const handleAcquitter = async (id) => {
    setEnCours(id);
    try {
      await acquitter(id);
      if (vueHistorique) chargerHistorique();
    } finally {
      setEnCours(null);
    }
  };

  const liste = vueHistorique ? historique : alertes;
  const chargementActuel = vueHistorique ? chargementHistorique : loading;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex gap-2">
          <button
            onClick={() => setVueHistorique(false)}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
              !vueHistorique ? 'bg-gray-800 text-cyan-400' : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            Actives ({alertes.length})
          </button>
          <button
            onClick={() => setVueHistorique(true)}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
              vueHistorique ? 'bg-gray-800 text-cyan-400' : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            Historique complet (RM-ALT-004)
          </button>
        </div>
        <button
          onClick={vueHistorique ? chargerHistorique : onRefresh}
          className="text-xs text-cyan-400 hover:text-cyan-300"
        >
          ↻ Rafraîchir
        </button>
      </div>

      {chargementActuel && liste.length === 0 && <p className="text-gray-400 text-sm">Chargement des alertes...</p>}

      {!vueHistorique && error && (
        <Card className="text-center text-red-400">
          <p className="mb-3">{error}</p>
          <button
            onClick={onRefresh}
            className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white rounded transition text-sm"
          >
            Réessayer
          </button>
        </Card>
      )}

      {!chargementActuel && liste.length === 0 && (
        <Card className="text-center text-gray-400">
          {vueHistorique
            ? 'Aucune alerte historisée pour ce barrage.'
            : 'Aucune alerte active. Le barrage est en situation nominale (RM-ALT-001).'}
        </Card>
      )}

      <div className="space-y-3">
        {liste.map((a) => (
          <Card key={a.id} className="flex justify-between items-center border-amber-500/20">
            <div>
              <div className="flex items-center gap-3 mb-1">
                <StatutBadge statut={a.gravite} />
                {a.acquittee && (
                  <span className="px-2 py-0.5 rounded font-mono font-semibold text-xs bg-gray-800 text-gray-400 border border-gray-700">
                    ACQUITTÉE
                  </span>
                )}
                <span className="text-xs text-gray-500 font-mono">
                  {new Date(a.horodatage).toLocaleString()}
                </span>
              </div>
              <p className="text-sm text-gray-300">{a.message}</p>
            </div>
            {!a.acquittee && (
              <button
                onClick={() => handleAcquitter(a.id)}
                disabled={enCours === a.id}
                className="px-3 py-1.5 text-xs bg-gray-800 hover:bg-gray-700 text-gray-300 rounded transition disabled:opacity-50 shrink-0 ml-4"
              >
                {enCours === a.id ? '...' : 'Acquitter'}
              </button>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
