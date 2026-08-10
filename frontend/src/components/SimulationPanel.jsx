import React, { useState, useEffect, useCallback } from 'react';
import HydroSimService from '../services/api';
import { Card, StatutBadge } from './ui';

const VALEURS_PAR_DEFAUT = {
  nomScenario: 'Crue décennale - Vannes à 50%',
  coteInitiale: 527.8,
  profilDebitEntrantTexte: '500, 650, 850, 1100, 1250, 1100, 950, 700',
  puissanceCibleMw: 240,
  groupesActifs: 5,
  ouvertureVannesPourcentage: 20,
};

function ListeSimulations({ barrageId, rafraichirCle, onOuvrir }) {
  const [simulations, setSimulations] = useState([]);
  const [selection, setSelection] = useState([]);
  const [comparaison, setComparaison] = useState(null);
  const [loading, setLoading] = useState(true);
  const [erreur, setErreur] = useState(null);

  const charger = useCallback(async () => {
    try {
      const data = await HydroSimService.listerSimulations(barrageId);
      setSimulations(data);
      setErreur(null);
    } catch (err) {
      setErreur('Impossible de charger les simulations.');
    } finally {
      setLoading(false);
    }
  }, [barrageId]);

  useEffect(() => {
    charger();
  }, [charger, rafraichirCle]);

  const toggleSelection = (id) => {
    setSelection((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    setComparaison(null);
  };

  const comparer = async () => {
    if (selection.length < 2) return;
    try {
      const data = await HydroSimService.comparerSimulations(selection);
      setComparaison(data);
    } catch (err) {
      setErreur('Comparaison impossible (identifiants invalides ?).');
    }
  };

  if (loading) return <p className="text-sm text-gray-400">Chargement des simulations enregistrées...</p>;
  if (erreur) return <p className="text-sm text-red-400">{erreur}</p>;
  if (simulations.length === 0) return <p className="text-sm text-gray-500">Aucune simulation enregistrée pour l'instant.</p>;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs text-gray-500 font-mono">
          {selection.length} sélectionnée(s) — RM-SIM-003 : comparer 2 scénarios ou plus
        </span>
        <button
          onClick={comparer}
          disabled={selection.length < 2}
          className="px-3 py-1.5 text-xs bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white rounded transition"
        >
          Comparer la sélection
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-xs text-gray-500 uppercase font-mono">
            <tr>
              <th className="py-1 pr-2"></th>
              <th className="py-1 pr-4">#</th>
              <th className="py-1 pr-4">Scénario</th>
              <th className="py-1 pr-4">Cote init. → finale</th>
              <th className="py-1 pr-4">Min / Max</th>
              <th className="py-1 pr-4">Date</th>
              <th className="py-1">Export</th>
            </tr>
          </thead>
          <tbody className="font-mono text-gray-300">
            {simulations.map((s) => (
              <tr key={s.id} className="border-t border-gray-800">
                <td className="py-1 pr-2">
                  <input
                    type="checkbox"
                    checked={selection.includes(s.id)}
                    onChange={() => toggleSelection(s.id)}
                    className="accent-cyan-500"
                  />
                </td>
                <td className="py-1 pr-4">
                  <button onClick={() => onOuvrir(s.id)} className="text-cyan-400 hover:text-cyan-300">
                    {s.id}
                  </button>
                </td>
                <td className="py-1 pr-4">{s.nom_scenario}</td>
                <td className="py-1 pr-4">
                  {s.cote_initiale} → {s.cote_finale} m
                </td>
                <td className="py-1 pr-4">
                  {s.cote_min_atteinte} / {s.cote_max_atteinte} m
                </td>
                <td className="py-1 pr-4 text-xs text-gray-500">{new Date(s.date_simulation).toLocaleString()}</td>
                <td className="py-1 space-x-2">
                  <a
                    href={HydroSimService.urlExportSimulation(s.id, 'csv')}
                    className="text-xs text-cyan-400 hover:text-cyan-300"
                    target="_blank"
                    rel="noreferrer"
                  >
                    CSV
                  </a>
                  <a
                    href={HydroSimService.urlExportSimulation(s.id, 'json')}
                    className="text-xs text-cyan-400 hover:text-cyan-300"
                    target="_blank"
                    rel="noreferrer"
                  >
                    JSON
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {comparaison && (
        <div className="mt-4">
          <h4 className="text-xs uppercase tracking-wider text-gray-500 font-mono mb-2">Comparaison</h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {comparaison.map((s) => (
              <div key={s.id} className="bg-gray-950 border border-gray-800 rounded-lg p-3 text-sm">
                <div className="font-mono text-white mb-1">#{s.id} — {s.nom_scenario}</div>
                <div className="text-gray-400 font-mono text-xs">
                  Cote : {s.cote_initiale} → {s.cote_finale} m (min {s.cote_min_atteinte} / max {s.cote_max_atteinte})
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function SimulationPanel({ barrageId = 1 }) {
  const [form, setForm] = useState(VALEURS_PAR_DEFAUT);
  const [resultat, setResultat] = useState(null);
  const [chargement, setChargement] = useState(false);
  const [erreur, setErreur] = useState(null);
  const [rafraichirCle, setRafraichirCle] = useState(0);

  const majChamp = (champ) => (e) => {
    const valeur = e.target.type === 'number' ? parseFloat(e.target.value) : e.target.value;
    setForm((prev) => ({ ...prev, [champ]: valeur }));
  };

  const chargerDetail = async (id) => {
    setErreur(null);
    setChargement(true);
    try {
      const detail = await HydroSimService.obtenirSimulation(id);
      setResultat(detail.resultats);
    } catch (err) {
      setErreur('Impossible de charger cette simulation.');
    } finally {
      setChargement(false);
    }
  };

  const soumettre = async (e) => {
    e.preventDefault();
    setErreur(null);
    const profil = form.profilDebitEntrantTexte
      .split(',')
      .map((v) => parseFloat(v.trim()))
      .filter((v) => !Number.isNaN(v));

    if (profil.length === 0) {
      setErreur('Le profil de débit entrant doit contenir au moins une valeur numérique.');
      return;
    }

    setChargement(true);
    try {
      const data = await HydroSimService.lancerSimulation({
        barrage_id: barrageId,
        nom_scenario: form.nomScenario,
        cote_initiale: form.coteInitiale,
        profil_debit_entrant: profil,
        puissance_cible_mw: form.puissanceCibleMw,
        groupes_actifs: form.groupesActifs,
        ouverture_vannes_pourcentage: form.ouvertureVannesPourcentage,
      });
      setResultat(data);
      setRafraichirCle((k) => k + 1);
    } catch (err) {
      setErreur('Échec de la simulation. Vérifiez les paramètres saisis.');
    } finally {
      setChargement(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider mb-4">
          Moteur de simulation « What-If » (RM-SIM-001 : n'affecte jamais les données réelles)
        </h3>
        <form onSubmit={soumettre} className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs text-gray-400 mb-1 font-mono">Nom du scénario</label>
            <input
              type="text"
              value={form.nomScenario}
              onChange={majChamp('nomScenario')}
              className="w-full bg-gray-950 border border-gray-700 rounded px-3 py-2 text-white text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1 font-mono">Cote initiale (m)</label>
            <input
              type="number"
              step="0.01"
              value={form.coteInitiale}
              onChange={majChamp('coteInitiale')}
              className="w-full bg-gray-950 border border-gray-700 rounded px-3 py-2 text-white font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1 font-mono">Puissance cible (MW)</label>
            <input
              type="number"
              value={form.puissanceCibleMw}
              onChange={majChamp('puissanceCibleMw')}
              className="w-full bg-gray-950 border border-gray-700 rounded px-3 py-2 text-white font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1 font-mono">Groupes actifs (0–8)</label>
            <input
              type="number"
              min="0"
              max="8"
              value={form.groupesActifs}
              onChange={majChamp('groupesActifs')}
              className="w-full bg-gray-950 border border-gray-700 rounded px-3 py-2 text-white font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1 font-mono">Ouverture vannes (%)</label>
            <input
              type="number"
              min="0"
              max="100"
              value={form.ouvertureVannesPourcentage}
              onChange={majChamp('ouvertureVannesPourcentage')}
              className="w-full bg-gray-950 border border-gray-700 rounded px-3 py-2 text-white font-mono text-sm"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs text-gray-400 mb-1 font-mono">
              Profil de débit entrant (m³/s, séparés par des virgules — un point par heure)
            </label>
            <textarea
              value={form.profilDebitEntrantTexte}
              onChange={majChamp('profilDebitEntrantTexte')}
              rows={2}
              className="w-full bg-gray-950 border border-gray-700 rounded px-3 py-2 text-white font-mono text-sm"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={chargement}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded font-medium text-sm transition"
            >
              {chargement ? 'Simulation en cours...' : 'Lancer la simulation'}
            </button>
          </div>
        </form>
        {erreur && <p className="text-red-400 text-sm mt-3">{erreur}</p>}
      </Card>

      {resultat && (
        <Card>
          <div className="flex flex-wrap items-center gap-4 mb-4 text-sm font-mono">
            <span className="text-white font-semibold">{resultat.nom_scenario}</span>
            <span className="text-gray-400">{resultat.duree_heures} h</span>
            <span className="text-gray-400">
              Cote : {resultat.cote_initiale} m → {resultat.cote_finale} m
            </span>
            <span className="text-gray-400">
              min {resultat.cote_min_atteinte} m / max {resultat.cote_max_atteinte} m
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-gray-500 uppercase font-mono">
                <tr>
                  <th className="py-1 pr-4">Heure</th>
                  <th className="py-1 pr-4">Cote projetée</th>
                  <th className="py-1 pr-4">Débit entrant</th>
                  <th className="py-1 pr-4">Débit turbiné</th>
                  <th className="py-1 pr-4">Débit évacué</th>
                  <th className="py-1 pr-4">Volume stocké</th>
                  <th className="py-1">Statut</th>
                </tr>
              </thead>
              <tbody className="font-mono text-gray-300">
                {resultat.etapes.map((e) => (
                  <tr key={e.heure} className="border-t border-gray-800">
                    <td className="py-1 pr-4">{e.heure}</td>
                    <td className="py-1 pr-4">{e.cote_projetee} m</td>
                    <td className="py-1 pr-4">{e.debit_entrant}</td>
                    <td className="py-1 pr-4">{e.debit_turbine}</td>
                    <td className="py-1 pr-4">{e.debit_evacue}</td>
                    <td className="py-1 pr-4">{e.volume_stocke_m3}</td>
                    <td className="py-1">
                      <StatutBadge statut={e.statut_securite} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <div>
        <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider mb-3">
          Simulations enregistrées (RM-HIS-003)
        </h3>
        <Card>
          <ListeSimulations barrageId={barrageId} rafraichirCle={rafraichirCle} onOuvrir={chargerDetail} />
        </Card>
      </div>
    </div>
  );
}
