import React, { useState, useEffect, useCallback } from 'react';
import HydroSimService from '../services/api';
import { Card, StatutBadge } from './ui';

const SOUS_ONGLETS = [
  { id: 'decisions', label: 'Décisions' },
  { id: 'recommandations', label: 'Recommandations' },
  { id: 'parametres', label: 'Modifications de paramètres' },
];

function TableDecisions({ decisions }) {
  if (decisions.length === 0) return <p className="text-sm text-gray-500">Aucune décision enregistrée.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm text-left">
        <thead className="text-xs text-gray-500 uppercase font-mono">
          <tr>
            <th className="py-1 pr-4">#</th>
            <th className="py-1 pr-4">Origine</th>
            <th className="py-1 pr-4">Cote</th>
            <th className="py-1 pr-4">Débit entrant</th>
            <th className="py-1 pr-4">Puissance produite</th>
            <th className="py-1 pr-4">Statut</th>
            <th className="py-1">Horodatage</th>
          </tr>
        </thead>
        <tbody className="font-mono text-gray-300">
          {decisions.map((d) => (
            <tr key={d.id} className="border-t border-gray-800">
              <td className="py-1 pr-4">{d.id}</td>
              <td className="py-1 pr-4">
                <StatutBadge statut={d.origine} />
              </td>
              <td className="py-1 pr-4">{d.cote_amont ?? '—'} m</td>
              <td className="py-1 pr-4">{d.debit_entrant ?? '—'}</td>
              <td className="py-1 pr-4">{d.puissance_produite} MW</td>
              <td className="py-1 pr-4">
                {d.validee ? (
                  <StatutBadge statut="OK" />
                ) : d.rejetee ? (
                  <span className="px-2 py-0.5 rounded font-mono font-semibold text-xs bg-gray-800 text-gray-400 border border-gray-700">
                    REJETÉE
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded font-mono font-semibold text-xs bg-amber-950 text-amber-400 border border-amber-800/50">
                    EN ATTENTE
                  </span>
                )}
              </td>
              <td className="py-1 text-xs text-gray-500">{new Date(d.horodatage).toLocaleString()}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TableRecommandations({ recommandations }) {
  if (recommandations.length === 0) return <p className="text-sm text-gray-500">Aucune recommandation enregistrée.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm text-left">
        <thead className="text-xs text-gray-500 uppercase font-mono">
          <tr>
            <th className="py-1 pr-4">Exploitation</th>
            <th className="py-1 pr-4">Règle</th>
            <th className="py-1 pr-4">Titre</th>
            <th className="py-1 pr-4">Priorité</th>
            <th className="py-1 pr-4">Score</th>
            <th className="py-1 pr-4">Rejetée</th>
            <th className="py-1">Validée</th>
          </tr>
        </thead>
        <tbody className="font-mono text-gray-300">
          {recommandations.map((r) => (
            <tr key={r.id} className="border-t border-gray-800">
              <td className="py-1 pr-4">#{r.exploitation_id}</td>
              <td className="py-1 pr-4 text-gray-500">{r.code_regle}</td>
              <td className="py-1 pr-4">{r.titre}</td>
              <td className="py-1 pr-4">
                <StatutBadge statut={r.priorite} />
              </td>
              <td className="py-1 pr-4">{r.pertinence_score}</td>
              <td className="py-1 pr-4">{r.rejetee_securite ? '✗' : '—'}</td>
              <td className="py-1">{r.validee ? '✓' : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TableParametres({ parametres }) {
  if (parametres.length === 0) return <p className="text-sm text-gray-500">Aucune modification de paramètre enregistrée.</p>;
  return (
    <ul className="space-y-2">
      {parametres.map((p) => (
        <li key={p.id} className="text-sm border-t border-gray-800 pt-2 first:border-t-0 first:pt-0">
          <div className="flex items-center gap-3">
            <span className="text-xs text-gray-500 font-mono">{new Date(p.horodatage).toLocaleString()}</span>
            <span className="text-xs font-mono text-cyan-400">{p.action}</span>
          </div>
          <p className="text-gray-300 mt-1">{p.details}</p>
        </li>
      ))}
    </ul>
  );
}

export default function Historique({ barrageId }) {
  const [sousOnglet, setSousOnglet] = useState('decisions');
  const [decisions, setDecisions] = useState([]);
  const [recommandations, setRecommandations] = useState([]);
  const [parametres, setParametres] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const charger = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (sousOnglet === 'decisions') {
        setDecisions(await HydroSimService.listerDecisions({ barrageId, limit: 50 }));
      } else if (sousOnglet === 'recommandations') {
        setRecommandations(await HydroSimService.listerRecommandationsHistorique({ barrageId, limit: 50 }));
      } else {
        setParametres(await HydroSimService.listerParametresHistorique(50));
      }
    } catch (err) {
      setError("Impossible de charger l'historique.");
    } finally {
      setLoading(false);
    }
  }, [sousOnglet, barrageId]);

  useEffect(() => {
    charger();
  }, [charger]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex gap-2">
          {SOUS_ONGLETS.map((o) => (
            <button
              key={o.id}
              onClick={() => setSousOnglet(o.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                sousOnglet === o.id
                  ? 'bg-gray-800 text-cyan-400'
                  : 'text-gray-400 hover:text-gray-200 hover:bg-gray-900'
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>
        <button onClick={charger} className="text-xs text-cyan-400 hover:text-cyan-300">
          ↻ Rafraîchir
        </button>
      </div>

      <Card>
        {loading && <p className="text-sm text-gray-400">Chargement...</p>}
        {error && <p className="text-sm text-red-400">{error}</p>}
        {!loading && !error && sousOnglet === 'decisions' && <TableDecisions decisions={decisions} />}
        {!loading && !error && sousOnglet === 'recommandations' && (
          <TableRecommandations recommandations={recommandations} />
        )}
        {!loading && !error && sousOnglet === 'parametres' && <TableParametres parametres={parametres} />}
      </Card>
    </div>
  );
}
