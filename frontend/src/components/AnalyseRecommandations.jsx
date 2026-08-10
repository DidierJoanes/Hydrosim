import React, { useState } from 'react';
import HydroSimService from '../services/api';
import { Card, StatutBadge, Tendance } from './ui';

const VALEURS_PAR_DEFAUT = {
  coteActuelle: 528.10,
  debitEntrant: 900,
  puissanceDemande: 150,
};

function LigneRecommandation({ reco }) {
  return (
    <div
      className={`p-4 rounded-lg border ${
        reco.rejetee_securite
          ? 'bg-gray-950 border-gray-800 opacity-60'
          : 'bg-gray-950 border-gray-800'
      }`}
    >
      <div className="flex items-center gap-2 mb-1 flex-wrap">
        <span className="text-xs font-mono text-gray-500">{reco.code_regle}</span>
        <StatutBadge statut={reco.priorite} />
        <span className="text-xs text-gray-500 font-mono">score {reco.pertinence_score}</span>
        {reco.rejetee_securite && (
          <span className="px-2 py-0.5 rounded font-mono font-semibold text-xs bg-red-950 text-red-400 border border-red-800/50">
            REJETÉE — SÉCURITÉ
          </span>
        )}
      </div>
      <h4 className="font-semibold text-white text-sm">{reco.titre}</h4>
      <p className="text-sm text-gray-400 mt-1">{reco.description}</p>
      {reco.rejetee_securite && reco.motif_rejet && (
        <p className="text-xs text-red-400 mt-2">Motif du rejet : {reco.motif_rejet}</p>
      )}
      {reco.consequences_attendues && (
        <p className="text-xs text-gray-500 mt-2 italic">Conséquences attendues : {reco.consequences_attendues}</p>
      )}
      <details className="mt-2">
        <summary className="text-xs text-cyan-400 cursor-pointer">Justification</summary>
        <p className="text-xs text-gray-500 mt-1">{reco.justification}</p>
      </details>
    </div>
  );
}

export default function AnalyseRecommandations({ barrageId, onValidation }) {
  const [form, setForm] = useState(VALEURS_PAR_DEFAUT);
  const [proposition, setProposition] = useState(null);
  const [chargement, setChargement] = useState(false);
  const [erreur, setErreur] = useState(null);
  const [statutValidation, setStatutValidation] = useState(null); // 'validee' | 'rejetee' | null

  const majChamp = (champ) => (e) =>
    setForm((prev) => ({ ...prev, [champ]: parseFloat(e.target.value) }));

  const soumettre = async (e) => {
    e.preventDefault();
    setChargement(true);
    setErreur(null);
    setStatutValidation(null);
    try {
      const resultat = await HydroSimService.analyserSituation({
        barrageId,
        coteActuelle: form.coteActuelle,
        debitEntrant: form.debitEntrant,
        puissanceDemande: form.puissanceDemande,
      });
      setProposition(resultat);
    } catch (err) {
      setErreur("Échec de l'analyse. Vérifiez les valeurs saisies et l'accès au serveur.");
    } finally {
      setChargement(false);
    }
  };

  const valider = async () => {
    if (!proposition) return;
    setChargement(true);
    try {
      await HydroSimService.validerExploitation(proposition.exploitation_id);
      setStatutValidation('validee');
      onValidation?.();
    } catch (err) {
      setErreur('La validation a échoué (proposition peut-être déjà traitée ou obsolète).');
    } finally {
      setChargement(false);
    }
  };

  const rejeter = async () => {
    if (!proposition) return;
    setChargement(true);
    try {
      await HydroSimService.rejeterExploitation(proposition.exploitation_id);
      setStatutValidation('rejetee');
    } catch (err) {
      setErreur('Le rejet a échoué (proposition peut-être déjà traitée).');
    } finally {
      setChargement(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider mb-4">
          Nouvelle analyse
        </h3>
        <form onSubmit={soumettre} className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-gray-400 mb-1 font-mono">Cote amont (m)</label>
            <input
              type="number"
              step="0.01"
              value={form.coteActuelle}
              onChange={majChamp('coteActuelle')}
              className="w-full bg-gray-950 border border-gray-700 rounded px-3 py-2 text-white font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1 font-mono">Débit entrant (m³/s)</label>
            <input
              type="number"
              step="1"
              value={form.debitEntrant}
              onChange={majChamp('debitEntrant')}
              className="w-full bg-gray-950 border border-gray-700 rounded px-3 py-2 text-white font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1 font-mono">Puissance demandée (MW)</label>
            <input
              type="number"
              step="1"
              value={form.puissanceDemande}
              onChange={majChamp('puissanceDemande')}
              className="w-full bg-gray-950 border border-gray-700 rounded px-3 py-2 text-white font-mono text-sm"
            />
          </div>
          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={chargement}
              className="px-5 py-2 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-semibold rounded transition text-sm"
            >
              {chargement ? 'Analyse en cours...' : 'Analyser'}
            </button>
          </div>
        </form>
        {erreur && <p className="text-red-400 text-sm mt-3">{erreur}</p>}
      </Card>

      {proposition && (
        <>
          <Card>
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-3 flex-wrap">
                <span className="text-sm text-gray-400">Statut :</span>
                <StatutBadge statut={proposition.statut_global} />
                <span className="text-xs text-gray-500 font-mono">exploitation #{proposition.exploitation_id}</span>
                <StatutBadge statut={proposition.origine} />
                {proposition.tendance_cote_m_par_h !== null && proposition.tendance_cote_m_par_h !== undefined && (
                  <Tendance valeur={proposition.tendance_cote_m_par_h} />
                )}
              </div>
              {statutValidation === null && (
                <div className="flex gap-2">
                  <button
                    onClick={rejeter}
                    disabled={chargement}
                    className="px-4 py-1.5 text-xs bg-gray-800 hover:bg-gray-700 text-gray-300 rounded transition disabled:opacity-50"
                  >
                    Rejeter
                  </button>
                  <button
                    onClick={valider}
                    disabled={chargement}
                    className="px-4 py-1.5 text-xs bg-cyan-600 hover:bg-cyan-500 text-white font-semibold rounded transition disabled:opacity-50"
                  >
                    Valider & appliquer
                  </button>
                </div>
              )}
              {statutValidation === 'validee' && (
                <span className="text-emerald-400 text-sm font-semibold">✓ Validée et appliquée</span>
              )}
              {statutValidation === 'rejetee' && (
                <span className="text-gray-400 text-sm font-semibold">✗ Rejetée — aucune action appliquée</span>
              )}
            </div>
            <p className="text-xs text-gray-500 mt-3">{proposition.message}</p>
          </Card>

          {proposition.arbitrage_securite.conflit_detecte && (
            <Card className="border-amber-800/50">
              <h3 className="text-sm font-semibold text-amber-400 uppercase tracking-wider mb-2">
                Arbitrage sécurité / production
              </h3>
              <ul className="list-disc list-inside space-y-1 text-sm text-gray-300">
                {proposition.arbitrage_securite.justification.map((j, i) => (
                  <li key={i}>{j}</li>
                ))}
              </ul>
            </Card>
          )}

          <Card>
            <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider mb-3">
              Bilan de production — {proposition.bilan_production.groupes_engages}/
              {proposition.bilan_production.groupes_disponibles} groupe(s) engagé(s) (capacité disponible{' '}
              {proposition.bilan_production.capacite_disponible} MW), {proposition.bilan_production.puissance_produite} MW,{' '}
              {proposition.bilan_production.debit_turbine} m³/s turbinés
            </h3>
            {proposition.bilan_production.repartition.length > 0 && (
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-gray-500 uppercase font-mono">
                  <tr>
                    <th className="py-1">Groupe</th>
                    <th className="py-1">Puissance affectée</th>
                    <th className="py-1">Débit affecté</th>
                  </tr>
                </thead>
                <tbody className="font-mono text-gray-300">
                  {proposition.bilan_production.repartition.map((r) => (
                    <tr key={r.numero} className="border-t border-gray-800">
                      <td className="py-1">#{r.numero}</td>
                      <td className="py-1">{r.puissance_affectee} MW</td>
                      <td className="py-1">{r.debit_affecte} m³/s</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>

          <Card>
            <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider mb-3">
              Bilan d'évacuation — {proposition.bilan_evacuation.debit_a_evacuer} m³/s à évacuer,{' '}
              {proposition.bilan_evacuation.debit_evacue} m³/s évacués
              {proposition.bilan_evacuation.debit_deverse > 0 && (
                <span className="text-red-400"> · {proposition.bilan_evacuation.debit_deverse} m³/s déversés</span>
              )}
              {proposition.bilan_evacuation.situation_urgence && (
                <span className="ml-2"><StatutBadge statut="CRITIQUE" /></span>
              )}
            </h3>
            {proposition.bilan_evacuation.consignes.length > 0 && (
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-gray-500 uppercase font-mono">
                  <tr>
                    <th className="py-1">Passe</th>
                    <th className="py-1">Ouverture actuelle → consigne</th>
                    <th className="py-1">Débit capacité</th>
                    <th className="py-1">Délai observé</th>
                  </tr>
                </thead>
                <tbody className="font-mono text-gray-300">
                  {proposition.bilan_evacuation.consignes.map((c) => (
                    <tr key={c.numero} className="border-t border-gray-800">
                      <td className="py-1">#{c.numero}</td>
                      <td className="py-1">
                        {c.ouverture_precedente} m → {c.ouverture_consigne} m
                      </td>
                      <td className="py-1">{c.debit_capacite} m³/s</td>
                      <td className="py-1">{c.delai_observe ? 'oui' : 'non'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>

          <div>
            <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider mb-3">
              Recommandations ({proposition.recommandations.length})
            </h3>
            {proposition.recommandations.length === 0 ? (
              <Card className="text-center text-gray-500 text-sm">Aucune recommandation — situation nominale.</Card>
            ) : (
              <div className="space-y-3">
                {proposition.recommandations.map((r, i) => (
                  <LigneRecommandation key={i} reco={r} />
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
