import React, { useState, useEffect, useCallback } from 'react';
import HydroSimService from '../services/api';
import { Card, StatutBadge } from './ui';

function PanneauCapteur({ capteur, onMesureIngeree }) {
  const [valeur, setValeur] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const [dernierResultat, setDernierResultat] = useState(null);
  const [mesures, setMesures] = useState([]);
  const [afficherHistorique, setAfficherHistorique] = useState(false);

  const chargerHistorique = async () => {
    try {
      const data = await HydroSimService.listerMesures(capteur.id, 20);
      setMesures(data);
      setAfficherHistorique(true);
    } catch (err) {
      // journalisé par l'intercepteur
    }
  };

  const soumettre = async (e) => {
    e.preventDefault();
    const v = parseFloat(valeur);
    if (Number.isNaN(v)) return;
    setEnvoi(true);
    setDernierResultat(null);
    try {
      const resultat = await HydroSimService.ingererMesure(capteur.id, v);
      setDernierResultat(resultat);
      onMesureIngeree?.();
      if (afficherHistorique) chargerHistorique();
    } catch (err) {
      setDernierResultat({ erreur: true });
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <Card>
      <div className="flex items-center justify-between mb-3">
        <div>
          <span className="font-mono text-sm text-white">{capteur.code}</span>
          <span className="text-xs text-gray-500 ml-2">({capteur.type} — {capteur.unite})</span>
        </div>
        {capteur.derniere_mesure && (
          <div className="text-right">
            <div className="font-mono text-sm text-gray-300">
              {capteur.derniere_mesure.valeur} {capteur.unite}
            </div>
            <StatutBadge statut={capteur.derniere_mesure.valide ? 'VALIDE' : 'INVALIDE'} />
          </div>
        )}
      </div>

      <form onSubmit={soumettre} className="flex items-center gap-2">
        <input
          type="number"
          step="0.01"
          placeholder={`Nouvelle valeur (${capteur.unite})`}
          value={valeur}
          onChange={(e) => setValeur(e.target.value)}
          className="flex-1 bg-gray-950 border border-gray-700 rounded px-3 py-2 text-white font-mono text-sm"
        />
        <button
          type="submit"
          disabled={envoi}
          className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-sm rounded transition"
        >
          {envoi ? 'Envoi...' : 'Injecter'}
        </button>
      </form>

      {dernierResultat && !dernierResultat.erreur && (
        <div className="mt-3 text-sm space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-gray-400">Mesure :</span>
            <StatutBadge statut={dernierResultat.mesure.valide ? 'VALIDE' : 'INVALIDE'} />
          </div>
          {!dernierResultat.mesure.valide && (
            <p className="text-xs text-red-400">
              Mesure jugée incohérente (RM-SUP-003) — une alerte a été générée, elle n'est pas utilisée dans les calculs.
            </p>
          )}
          {dernierResultat.tendance_m_par_h !== null && dernierResultat.tendance_m_par_h !== undefined && (
            <p className="text-xs text-gray-400">Tendance calculée : {dernierResultat.tendance_m_par_h} m/h</p>
          )}
          {dernierResultat.analyse_declenchee && (
            <p className="text-xs text-indigo-400">
              Variation rapide détectée (RM-HYD-004) — analyse automatique déclenchée (exploitation #
              {dernierResultat.exploitation_id}). Consultez l'onglet Analyse & recommandations pour la valider ou la rejeter.
            </p>
          )}
        </div>
      )}
      {dernierResultat?.erreur && <p className="text-sm text-red-400 mt-2">Échec de l'ingestion.</p>}

      <button
        onClick={chargerHistorique}
        className="text-xs text-cyan-400 hover:text-cyan-300 mt-3"
      >
        {afficherHistorique ? "Rafraichir l'historique" : 'Voir l\'historique des mesures'}
      </button>

      {afficherHistorique && (
        <div className="mt-2 max-h-48 overflow-y-auto">
          <table className="w-full text-xs text-left font-mono">
            <thead className="text-gray-500 uppercase">
              <tr>
                <th className="py-1 pr-3">Valeur</th>
                <th className="py-1 pr-3">Statut</th>
                <th className="py-1">Horodatage</th>
              </tr>
            </thead>
            <tbody className="text-gray-300">
              {mesures.map((m) => (
                <tr key={m.id} className="border-t border-gray-800">
                  <td className="py-1 pr-3">{m.valeur}</td>
                  <td className="py-1 pr-3">
                    <StatutBadge statut={m.valide ? 'VALIDE' : 'INVALIDE'} />
                  </td>
                  <td className="py-1 text-gray-500">{new Date(m.horodatage).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

export default function Capteurs({ barrageId, onDonneesModifiees }) {
  const [capteurs, setCapteurs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const charger = useCallback(async () => {
    try {
      const data = await HydroSimService.listerCapteurs(barrageId);
      setCapteurs(data);
      setError(null);
    } catch (err) {
      setError('Impossible de charger les capteurs.');
    } finally {
      setLoading(false);
    }
  }, [barrageId]);

  useEffect(() => {
    charger();
  }, [charger]);

  const handleMesureIngeree = () => {
    charger();
    onDonneesModifiees?.();
  };

  if (loading) return <p className="text-gray-400 text-sm">Chargement des capteurs...</p>;
  if (error) return <Card className="text-red-400 text-sm">{error}</Card>;

  return (
    <div className="space-y-4">
      <Card className="text-sm text-gray-400 border-gray-800">
        Injecter une mesure ici simule une remontée capteur réelle. Une valeur incohérente
        (hors plage plausible, ou saut trop brutal par rapport à la précédente) est rejetée
        des calculs (RM-SUP-003/004). Une variation rapide de cote déclenche automatiquement
        une analyse complète (RM-HYD-004).
      </Card>
      {capteurs.length === 0 ? (
        <Card className="text-center text-gray-500">Aucun capteur enregistré pour ce barrage.</Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {capteurs.map((c) => (
            <PanneauCapteur key={c.id} capteur={c} onMesureIngeree={handleMesureIngeree} />
          ))}
        </div>
      )}
    </div>
  );
}
