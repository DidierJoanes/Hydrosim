import React, { useState } from 'react';
import HydroSimService from '../services/api';
import { Card, Champ, StatutBadge, Tendance } from './ui';

const ETATS_GROUPE = ['EN_SERVICE', 'ARRETE', 'EN_MAINTENANCE', 'INDISPONIBLE'];

function CarteGroupe({ groupe, barrageId, onChange }) {
  const [enCours, setEnCours] = useState(false);
  const [degrade, setDegrade] = useState(groupe.puissance_max_actuelle != null);
  const [capacite, setCapacite] = useState(groupe.puissance_max_actuelle ?? groupe.puissance_nominale);

  const changerEtat = async (nouvelEtat) => {
    if (nouvelEtat === groupe.etat) return;
    setEnCours(true);
    try {
      await HydroSimService.modifierEtatGroupe(barrageId, groupe.numero, { etat: nouvelEtat });
      onChange();
    } catch (err) {
      // journalisé par l'intercepteur axios
    } finally {
      setEnCours(false);
    }
  };

  const appliquerCapacite = async () => {
    setEnCours(true);
    try {
      await HydroSimService.modifierEtatGroupe(barrageId, groupe.numero, {
        etat: groupe.etat,
        puissanceMaxActuelle: degrade ? capacite : null,
      });
      onChange();
    } catch (err) {
      // journalisé par l'intercepteur axios
    } finally {
      setEnCours(false);
    }
  };

  return (
    <div className="bg-gray-950 border border-gray-800 rounded-lg p-3 flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="font-mono text-sm text-gray-300">Groupe {groupe.numero}</span>
        <StatutBadge statut={groupe.etat} />
      </div>
      <span className="text-xs text-gray-500 font-mono">
        {groupe.puissance_nominale} MW nominal · {groupe.debit_unitaire} m³/s
        {groupe.puissance_max_actuelle != null && (
          <span className="text-amber-400"> · effectif {groupe.puissance_max_actuelle} MW</span>
        )}
      </span>
      <select
        className="w-full bg-gray-900 border border-gray-700 rounded text-xs text-gray-300 font-mono py-1 px-2 disabled:opacity-50"
        value={groupe.etat}
        disabled={enCours}
        onChange={(e) => changerEtat(e.target.value)}
      >
        {ETATS_GROUPE.map((e) => (
          <option key={e} value={e}>
            {e}
          </option>
        ))}
      </select>

      <details className="text-xs">
        <summary className="text-cyan-400 cursor-pointer">Santé dégradée (RM-PROD-006)</summary>
        <div className="mt-2 flex items-center gap-2">
          <input
            type="checkbox"
            checked={degrade}
            onChange={(e) => setDegrade(e.target.checked)}
            className="accent-cyan-500"
          />
          <input
            type="number"
            step="1"
            min="0"
            max={groupe.puissance_nominale}
            value={capacite}
            disabled={!degrade}
            onChange={(e) => setCapacite(parseFloat(e.target.value))}
            className="w-20 bg-gray-900 border border-gray-700 rounded px-2 py-1 text-gray-300 font-mono disabled:opacity-40"
          />
          <span className="text-gray-500">MW</span>
          <button
            onClick={appliquerCapacite}
            disabled={enCours}
            className="ml-auto px-2 py-1 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded disabled:opacity-50"
          >
            Appliquer
          </button>
        </div>
      </details>
    </div>
  );
}

function CartePasse({ passe, barrageId, onChange }) {
  const [enCours, setEnCours] = useState(false);
  const [degrade, setDegrade] = useState(passe.debit_max_actuel != null);
  const [debitMax, setDebitMax] = useState(passe.debit_max_actuel ?? 300);

  const pourcentage = passe.ouverture_max > 0 ? (passe.ouverture_actuelle / passe.ouverture_max) * 100 : 0;

  const appliquerSante = async () => {
    setEnCours(true);
    try {
      await HydroSimService.modifierSantePasse(barrageId, passe.numero, degrade ? debitMax : null);
      onChange();
    } catch (err) {
      // journalisé par l'intercepteur axios
    } finally {
      setEnCours(false);
    }
  };

  return (
    <div className="bg-gray-950 border border-gray-800 rounded-lg p-3">
      <div className="flex items-center justify-between mb-2">
        <span className="font-mono text-sm text-gray-300">Passe {passe.numero}</span>
        <span className="text-xs font-mono text-cyan-400">
          {passe.ouverture_actuelle} / {passe.ouverture_max} m
        </span>
      </div>
      <div className="w-full bg-gray-800 rounded-full h-2 mb-2">
        <div
          className="bg-cyan-500 h-2 rounded-full transition-all"
          style={{ width: `${Math.min(100, pourcentage)}%` }}
        />
      </div>
      {passe.debit_max_actuel != null && (
        <p className="text-xs text-amber-400 mb-2">Débit max effectif : {passe.debit_max_actuel} m³/s</p>
      )}
      <details className="text-xs">
        <summary className="text-cyan-400 cursor-pointer">Santé dégradée (RM-EVA-006)</summary>
        <div className="mt-2 flex items-center gap-2">
          <input
            type="checkbox"
            checked={degrade}
            onChange={(e) => setDegrade(e.target.checked)}
            className="accent-cyan-500"
          />
          <input
            type="number"
            step="10"
            min="0"
            value={debitMax}
            disabled={!degrade}
            onChange={(e) => setDebitMax(parseFloat(e.target.value))}
            className="w-20 bg-gray-900 border border-gray-700 rounded px-2 py-1 text-gray-300 font-mono disabled:opacity-40"
          />
          <span className="text-gray-500">m³/s</span>
          <button
            onClick={appliquerSante}
            disabled={enCours}
            className="ml-auto px-2 py-1 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded disabled:opacity-50"
          >
            Appliquer
          </button>
        </div>
      </details>
    </div>
  );
}

export default function TableauDeBord({ etat, loading, error, derniereMaj, onRefresh, barrageId }) {
  if (loading && !etat) {
    return (
      <div className="text-center text-gray-400 py-16">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-cyan-500 mx-auto mb-4" />
        Chargement de l'état du barrage...
      </div>
    );
  }

  if (error && !etat) {
    return (
      <Card className="text-center text-red-400">
        <p className="mb-3">{error}</p>
        <button
          onClick={onRefresh}
          className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white rounded transition text-sm"
        >
          Réessayer
        </button>
      </Card>
    );
  }

  if (!etat) return null;

  const exploitation = etat.derniere_exploitation;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <span className="text-sm text-gray-400">Statut global :</span>
          <StatutBadge statut={etat.statut_global} className="text-sm px-3 py-1" />
          {etat.tendance_cote_m_par_h !== undefined && (
            <>
              <span className="text-sm text-gray-400 ml-2">Tendance cote :</span>
              <Tendance valeur={etat.tendance_cote_m_par_h} />
            </>
          )}
        </div>
        <div className="flex items-center gap-3 text-xs text-gray-500 font-mono">
          {derniereMaj && <span>Rafraîchi à {derniereMaj.toLocaleTimeString()}</span>}
          <button onClick={onRefresh} className="text-cyan-400 hover:text-cyan-300">
            ↻ Rafraîchir
          </button>
        </div>
      </div>

      {!exploitation && (
        <Card className="text-amber-400 text-sm border-amber-800/40">
          Aucune exploitation validée pour l'instant. Lancez une analyse dans l'onglet
          « Analyse & recommandations » puis validez-la pour voir apparaître un état réel ici.
        </Card>
      )}

      {exploitation && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Card>
            <Champ label="Cote amont" value={exploitation.cote_amont ?? '—'} unite="m" />
          </Card>
          <Card>
            <Champ label="Débit entrant" value={exploitation.debit_entrant ?? '—'} unite="m³/s" />
          </Card>
          <Card>
            <Champ label="Puissance produite" value={exploitation.puissance_produite} unite="MW" />
          </Card>
          <Card>
            <Champ label="Débit turbiné" value={exploitation.debit_turbine} unite="m³/s" />
          </Card>
          <Card>
            <Champ label="Débit évacué" value={exploitation.debit_evacue} unite="m³/s" />
          </Card>
          <Card>
            <Champ label="Débit déversé" value={exploitation.debit_deverse} unite="m³/s" />
          </Card>
          <Card>
            <Champ label="Puissance demandée" value={exploitation.puissance_demande} unite="MW" />
          </Card>
          <Card>
            <span className="text-xs uppercase tracking-wider text-gray-500 font-mono">Validée le</span>
            <div className="mt-1 text-sm font-mono text-white">
              {new Date(exploitation.horodatage).toLocaleString()}
            </div>
          </Card>
        </div>
      )}

      <Card>
        <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider mb-2">
          Seuils d'exploitation du barrage
        </h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm font-mono">
          <div>
            <span className="text-gray-500">Cote min admissible</span>
            <div className="text-white">{etat.cote_min_admissible} m</div>
          </div>
          <div>
            <span className="text-gray-500">Cote optimale</span>
            <div className="text-white">{etat.cote_optimale} m</div>
          </div>
          <div>
            <span className="text-gray-500">Cote max admissible</span>
            <div className="text-white">{etat.cote_max_admissible} m</div>
          </div>
          <div>
            <span className="text-gray-500">Puissance max totale</span>
            <div className="text-white">{etat.puissance_max_totale} MW</div>
          </div>
        </div>
      </Card>

      <Card>
        <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider mb-3">
          Capteurs
        </h3>
        {(!etat.capteurs || etat.capteurs.length === 0) ? (
          <p className="text-sm text-gray-500">Aucun capteur enregistré.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {etat.capteurs.map((c) => (
              <div key={c.id} className="bg-gray-950 border border-gray-800 rounded-lg p-3 flex items-center justify-between">
                <div>
                  <span className="font-mono text-sm text-gray-300">{c.code}</span>
                  <span className="text-xs text-gray-500 ml-2">({c.type})</span>
                </div>
                {c.derniere_mesure ? (
                  <div className="text-right">
                    <div className="font-mono text-sm text-white">
                      {c.derniere_mesure.valeur} {c.unite}
                    </div>
                    <StatutBadge statut={c.derniere_mesure.valide ? 'VALIDE' : 'INVALIDE'} />
                  </div>
                ) : (
                  <span className="text-xs text-gray-600">aucune mesure</span>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider mb-3">
          Groupes de production ({etat.groupes.filter((g) => g.etat === 'EN_SERVICE').length}/{etat.groupes.length} en service)
        </h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {etat.groupes.map((g) => (
            <CarteGroupe key={g.numero} groupe={g} barrageId={barrageId} onChange={onRefresh} />
          ))}
        </div>
      </Card>

      <Card>
        <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider mb-3">
          Passes d'évacuation
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {etat.passes.map((p) => (
            <CartePasse key={p.numero} passe={p} barrageId={barrageId} onChange={onRefresh} />
          ))}
        </div>
      </Card>

      <Card>
        <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider mb-2">
          Alertes actives ({etat.alertes_actives.length})
        </h3>
        {etat.alertes_actives.length === 0 ? (
          <p className="text-sm text-gray-500">Aucune alerte active.</p>
        ) : (
          <ul className="space-y-2">
            {etat.alertes_actives.map((a) => (
              <li key={a.id} className="flex items-center gap-3 text-sm">
                <StatutBadge statut={a.gravite} />
                <span className="text-gray-300">{a.message}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
