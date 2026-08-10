import React from 'react';

const STYLES_STATUT = {
  NOMINAL: 'bg-emerald-950 text-emerald-400 border border-emerald-800/50',
  OK: 'bg-emerald-950 text-emerald-400 border border-emerald-800/50',
  AVERTISSEMENT: 'bg-amber-950 text-amber-400 border border-amber-800/50',
  CRITIQUE: 'bg-red-950 text-red-400 border border-red-800/50',
  EN_SERVICE: 'bg-emerald-950 text-emerald-400 border border-emerald-800/50',
  ARRETE: 'bg-gray-800 text-gray-400 border border-gray-700',
  EN_MAINTENANCE: 'bg-amber-950 text-amber-400 border border-amber-800/50',
  INDISPONIBLE: 'bg-red-950 text-red-400 border border-red-800/50',
  RISQUE_DEBORDEMENT: 'bg-red-950 text-red-400 border border-red-800/50',
  RISQUE_VIDANGE: 'bg-amber-950 text-amber-400 border border-amber-800/50',
  MANUEL: 'bg-gray-800 text-gray-300 border border-gray-700',
  AUTO_RM_HYD_004: 'bg-indigo-950 text-indigo-400 border border-indigo-800/50',
  VALIDE: 'bg-emerald-950 text-emerald-400 border border-emerald-800/50',
  INVALIDE: 'bg-red-950 text-red-400 border border-red-800/50',
};

export function StatutBadge({ statut, className = '' }) {
  const style = STYLES_STATUT[statut] || 'bg-gray-800 text-gray-300 border border-gray-700';
  return (
    <span className={`px-2 py-0.5 rounded font-mono font-semibold text-xs ${style} ${className}`}>
      {statut}
    </span>
  );
}

export function Card({ children, className = '' }) {
  return (
    <div className={`bg-gray-900 border border-gray-800 p-5 rounded-xl shadow-lg ${className}`}>
      {children}
    </div>
  );
}

export function Tendance({ valeur }) {
  if (valeur === null || valeur === undefined) {
    return <span className="text-xs text-gray-600 font-mono">tendance inconnue</span>;
  }
  const montee = valeur > 0;
  const stable = Math.abs(valeur) < 0.01;
  const couleur = stable ? 'text-gray-400' : montee ? 'text-amber-400' : 'text-cyan-400';
  const fleche = stable ? '→' : montee ? '↑' : '↓';
  return (
    <span className={`text-xs font-mono ${couleur}`}>
      {fleche} {valeur > 0 ? '+' : ''}
      {valeur.toFixed(2)} m/h
    </span>
  );
}

export function Champ({ label, value, unite, className = '' }) {
  return (
    <div className={className}>
      <span className="text-xs uppercase tracking-wider text-gray-500 font-mono">{label}</span>
      <div className="flex items-baseline justify-between mt-1">
        <span className="text-2xl font-bold font-mono text-white">{value}</span>
        {unite && <span className="text-sm font-mono text-cyan-400 ml-2">{unite}</span>}
      </div>
    </div>
  );
}
