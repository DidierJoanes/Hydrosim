import React, { useState, useMemo, useEffect, useRef } from "react";
import {
  AreaChart, Area, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend, ReferenceLine, ReferenceArea,
} from "recharts";
import {
  Droplets, Gauge, AlertTriangle, CheckCircle2, Power, Waves, Settings,
  History, PlayCircle, FileDown, Bell, BellOff, ChevronRight, Activity,
  ShieldAlert, ShieldCheck, LayoutDashboard, Lightbulb, FlaskConical,
  ListChecks, ArrowUpCircle, ArrowDownCircle, MinusCircle, RotateCcw,
  Trash2, Plus, X, Info, Users, ClipboardList,
} from "lucide-react";

/* ============================================================
   HYDROSIM - Logiciel d'aide à la décision
   Barrage hydroélectrique de Songloulou
   Prototype fonctionnel conforme à :
   - Cahier des charges fonctionnel
   - HYDROSIM-RM-001 (Référentiel des règles métier, 43 règles)
   - DOC-004 (Dictionnaire des données) / DOC-005 (Modèle métier)
   ============================================================ */

/* ---------------- Design tokens : salle de conduite ---------------- */
const C = {
  bg: "#0A1420",
  panel: "#101D2E",
  panel2: "#0D1826",
  border: "#1E3049",
  borderLight: "#2A4260",
  text: "#DCE7F2",
  textDim: "#7C93AC",
  textFaint: "#4C6883",
  water: "#2FD3C4",
  waterDim: "#164A46",
  amber: "#F5B942",
  amberDim: "#4A3A15",
  red: "#F0605A",
  redDim: "#4A1E1C",
  green: "#4ADE93",
  greenDim: "#153A2A",
  blue: "#5FA8F5",
  blueDim: "#173352",
  slate: "#8FA3BC",
};

/* ---------------- Configuration métier du barrage (Cahier des charges) ---------------- */
const CONFIG = {
  nomBarrage: "Songloulou",
  coursEau: "Sanaga",
  nbGroupes: 8,
  nbPasses: 7,
  puissanceMaxTotale: 348, // MW - RM-PROD-004
  puissanceNominaleInstallee: 384, // MW
  debitMaxTurbine: 1097, // m3/s
  puissanceNominaleParGroupe: 48, // MW - ratio réel du CDC
  debitNominalParGroupe: 137, // m3/s - ratio réel du CDC
  rendement: 48 / 137, // MW par m3/s
  coteOptimale: 528.0,
  coteMin: 526.2,
  coteMax: 528.35,
  debitMinEvacuation: 49.8, // m3/s, correspond à 0.25 m d'ouverture
  ouverturePourDebitMin: 0.25, // m
  ouvertureMaxPasse: 14, // m
  maxDeltaOuverturePasse: 2.0, // m par cycle (hypothèse d'ouverture progressive - RM-EVA-001)
  maxDeltaEvacProgressif: 150, // m3/s par cycle (hypothèse - RM-EVA-001)
  pasDecisionMinutes: 15, // durée conventionnelle d'un cycle de décision (hypothèse pour tendance RM-HYD-002)
  surfacePlanEauKm2: 4.3, // hypothèse pour la simulation (bilan hydraulique -> variation de cote)
};
const K_HYD = CONFIG.debitMinEvacuation / CONFIG.ouverturePourDebitMin; // m3/s par mètre d'ouverture, par passe

/* ---------------- Utilitaires ---------------- */
const round = (v, d = 2) => {
  const f = Math.pow(10, d);
  return Math.round((v + Number.EPSILON) * f) / f;
};
const nowLabel = () => {
  const d = new Date();
  return d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
};
const uid = () => Math.random().toString(36).slice(2, 10);

function downloadText(filename, content, mime = "text/plain") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* ---------------- État initial du matériel (D-200 / D-300) ---------------- */
function initGroupes() {
  return Array.from({ length: CONFIG.nbGroupes }, (_, i) => ({
    id: i + 1,
    userState: "Disponible", // Disponible | Maintenance | Indisponible (contrôle exploitant)
    etat: "Arrêté", // dérivé par le moteur : En service | Arrêté
    puissance: 0,
    debit: 0,
  }));
}
function initPasses() {
  return Array.from({ length: CONFIG.nbPasses }, (_, i) => ({
    id: i + 1,
    userState: "Disponible", // Disponible | Panne
    etat: "Fermée", // Fermée | Ouverte | En manœuvre | Panne
    ouverture: 0,
    debit: 0,
  }));
}

/* ============================================================
   MOTEUR DE DÉCISION (RM-HYD, RM-PROD, RM-EVA, RM-SEC, RM-REC)
   Ne stocke aucune donnée : il prend un état et produit une décision.
   ============================================================ */
function determinerZone(cote) {
  if (cote > CONFIG.coteMax) return "critique";
  if (cote > CONFIG.coteOptimale) return "haute";
  if (cote >= CONFIG.coteMin) return "normale";
  return "basse";
}

function computeOuverturesPasses(debitRequis, passesDisponibles, prevOuvertureParId, urgence) {
  const n = passesDisponibles.length;
  if (n === 0 || debitRequis <= 0) {
    return passesDisponibles.map((p) => ({ id: p.id, ouvertureCible: 0, debit: 0, utilisee: false }));
  }
  let nbUtilisees = 1;
  let ouverturePerPasse = debitRequis / (K_HYD * nbUtilisees);
  while (ouverturePerPasse > CONFIG.ouvertureMaxPasse && nbUtilisees < n) {
    nbUtilisees++;
    ouverturePerPasse = debitRequis / (K_HYD * nbUtilisees);
  }
  const saturee = ouverturePerPasse > CONFIG.ouvertureMaxPasse;
  if (saturee) ouverturePerPasse = CONFIG.ouvertureMaxPasse;

  return passesDisponibles.map((p, idx) => {
    const cible = idx < nbUtilisees ? ouverturePerPasse : 0;
    let finale = cible;
    if (!urgence) {
      const prev = prevOuvertureParId[p.id] ?? 0;
      const delta = finale - prev;
      if (delta > CONFIG.maxDeltaOuverturePasse) finale = prev + CONFIG.maxDeltaOuverturePasse;
      if (delta < -CONFIG.maxDeltaOuverturePasse) finale = prev - CONFIG.maxDeltaOuverturePasse;
    }
    finale = Math.max(0, Math.min(CONFIG.ouvertureMaxPasse, finale));
    return { id: p.id, ouvertureCible: round(finale, 2), debit: round(K_HYD * finale, 1), utilisee: finale > 0.01 };
  });
}

function computeDecision({ debitEntrant, coteAmont, puissanceDemandee, groupes, passes, coteHistoryPoint }) {
  const alertes = [];
  const notes = []; // éléments de justification (RM-GEN-002)

  // RM-SUP-004 : donnée absente jamais utilisée
  if (debitEntrant == null || coteAmont == null || puissanceDemandee == null) {
    alertes.push({ id: uid(), niveau: "Critique", code: "RM-SUP-004", message: "Donnée d'entrée manquante : aucun calcul ne peut être réalisé." });
    return { invalid: true, alertes };
  }

  const zone = determinerZone(coteAmont);
  notes.push(`Côte amont mesurée : ${round(coteAmont, 2)} m → zone ${zone}.`);

  if (zone === "critique") {
    alertes.push({ id: uid(), niveau: "Critique", code: "RM-SEC-001 / RM-SEC-004", message: `Côte amont (${round(coteAmont, 2)} m) au-dessus de la limite maximale (${CONFIG.coteMax} m). Situation critique.` });
  } else if (zone === "basse") {
    alertes.push({ id: uid(), niveau: "Critique", code: "RM-HYD-004", message: `Côte amont (${round(coteAmont, 2)} m) sous la limite minimale (${CONFIG.coteMin} m). Niveau bas.` });
  } else if (zone === "haute") {
    alertes.push({ id: uid(), niveau: "Avertissement", code: "RM-HYD-004", message: `Côte amont au-dessus de la cote optimale (${CONFIG.coteOptimale} m). Surveillance renforcée.` });
  }

  // Tendance (RM-HYD-002)
  let tendance = 0;
  if (coteHistoryPoint != null) {
    const dt = CONFIG.pasDecisionMinutes / 60;
    tendance = (coteAmont - coteHistoryPoint) / dt; // m/h
    if (Math.abs(tendance) > 0.15) {
      alertes.push({ id: uid(), niveau: "Avertissement", code: "RM-HYD-004", message: `Variation rapide de la cote détectée (${tendance > 0 ? "+" : ""}${round(tendance, 2)} m/h). Analyse automatique déclenchée.` });
    }
  }

  // Groupes disponibles (RM-PROD-002)
  const groupesDisponibles = groupes.filter((g) => g.userState === "Disponible");
  if (groupesDisponibles.length < groupes.length) {
    notes.push(`${groupes.length - groupesDisponibles.length} groupe(s) indisponible(s) exclus de la production.`);
  }

  // Puissance plafonnée (RM-PROD-004)
  let puissanceCible = puissanceDemandee;
  if (puissanceDemandee > CONFIG.puissanceMaxTotale) {
    alertes.push({ id: uid(), niveau: "Avertissement", code: "RM-PROD-004", message: `Puissance demandée (${round(puissanceDemandee)} MW) plafonnée à ${CONFIG.puissanceMaxTotale} MW.` });
    puissanceCible = CONFIG.puissanceMaxTotale;
  }

  let debitTurbineCible = puissanceCible / CONFIG.rendement;
  notes.push(`Débit requis pour ${round(puissanceCible)} MW (rendement ${round(CONFIG.rendement, 4)} MW/(m³/s)) : ${round(debitTurbineCible)} m³/s.`);

  if (zone === "critique") {
    debitTurbineCible = Math.min(CONFIG.debitMaxTurbine, groupesDisponibles.length * CONFIG.debitNominalParGroupe);
    notes.push("Zone critique : turbinage maximal appliqué (RM-SEC-001).");
  } else if (zone === "basse") {
    const cible = Math.min(debitTurbineCible, debitEntrant);
    if (cible < debitTurbineCible) {
      alertes.push({ id: uid(), niveau: "Information", code: "RM-HYD-003", message: "Débit turbiné réduit pour limiter la baisse du niveau (zone basse)." });
    }
    debitTurbineCible = cible;
  }

  const capaciteDisponible = groupesDisponibles.length * CONFIG.debitNominalParGroupe;
  debitTurbineCible = Math.max(0, Math.min(debitTurbineCible, CONFIG.debitMaxTurbine, capaciteDisponible));

  const nbGroupesTheoriques = Math.ceil((puissanceDemandee / CONFIG.rendement) / CONFIG.debitNominalParGroupe);
  if (nbGroupesTheoriques > groupesDisponibles.length) {
    alertes.push({ id: uid(), niveau: "Avertissement", code: "RM-PROD-002", message: `Groupes disponibles insuffisants (${groupesDisponibles.length}/${nbGroupesTheoriques} requis) pour satisfaire intégralement la puissance demandée.` });
  }

  const nbGroupesRequis = Math.min(groupesDisponibles.length, Math.max(0, Math.ceil(debitTurbineCible / CONFIG.debitNominalParGroupe)));
  const debitParGroupe = nbGroupesRequis > 0 ? debitTurbineCible / nbGroupesRequis : 0; // RM-PROD-003 répartition équilibrée
  const groupesUtilisesIds = groupesDisponibles.slice(0, nbGroupesRequis).map((g) => g.id);

  const groupesResultat = groupes.map((g) => {
    if (g.userState !== "Disponible") return { ...g, etat: g.userState, puissance: 0, debit: 0 };
    const utilise = groupesUtilisesIds.includes(g.id);
    return {
      ...g,
      etat: utilise ? "En service" : "Arrêté",
      debit: utilise ? round(debitParGroupe, 1) : 0,
      puissance: utilise ? round(debitParGroupe * CONFIG.rendement, 1) : 0,
    };
  });

  const debitTurbineReel = round(debitParGroupe * nbGroupesRequis, 1);
  const puissanceProduite = round(debitTurbineReel * CONFIG.rendement, 1);

  // Débit à évacuer (RM-EVA)
  let debitEvacueRequis = 0;
  if (zone === "haute" || zone === "critique") {
    debitEvacueRequis = Math.max(0, debitEntrant - debitTurbineReel);
  }
  const urgence = zone === "critique"; // RM-EVA-002 : ouverture complète immédiate autorisée en urgence
  const prevOuvertureParId = Object.fromEntries(passes.map((p) => [p.id, p.ouverture]));

  if (!urgence && debitEvacueRequis > 0) {
    const prevTotal = passes.reduce((s, p) => s + p.debit, 0);
    if (debitEvacueRequis > prevTotal + CONFIG.maxDeltaEvacProgressif) {
      alertes.push({ id: uid(), niveau: "Information", code: "RM-EVA-001", message: "Ouverture des passes limitée à une progression graduelle." });
      debitEvacueRequis = prevTotal + CONFIG.maxDeltaEvacProgressif;
    }
  }

  const passesDisponibles = passes.filter((p) => p.userState === "Disponible");
  const ouverturesCalculees = computeOuverturesPasses(debitEvacueRequis, passesDisponibles, prevOuvertureParId, urgence);
  const ouverturesParId = Object.fromEntries(ouverturesCalculees.map((o) => [o.id, o]));

  const passesResultat = passes.map((p) => {
    if (p.userState !== "Disponible") return { ...p, etat: "Panne", ouverture: 0, debit: 0 };
    const calc = ouverturesParId[p.id] || { ouvertureCible: 0, debit: 0 };
    let etat = "Fermée";
    if (calc.ouvertureCible > 0.01) {
      etat = Math.abs(calc.ouvertureCible - p.ouverture) > 0.05 ? "En manœuvre" : "Ouverte";
    }
    return { ...p, etat, ouverture: calc.ouvertureCible, debit: calc.debit };
  });
  const debitEvacueReel = round(passesResultat.reduce((s, p) => s + p.debit, 0), 1);

  const nbPassesUtilisees = passesResultat.filter((p) => p.ouverture > 0.01).length;
  if (nbPassesUtilisees > 0) {
    notes.push(`Ouverture équitable de ${nbPassesUtilisees} passe(s) à ${round(passesResultat.find((p) => p.ouverture > 0.01)?.ouverture || 0, 2)} m pour évacuer ${debitEvacueReel} m³/s.`);
  }
  if (debitEvacueRequis > debitEvacueReel + 1) {
    alertes.push({ id: uid(), niveau: "Critique", code: "RM-EVA-004", message: `Capacité d'évacuation insuffisante : ${round(debitEvacueRequis)} m³/s requis, ${debitEvacueReel} m³/s réalisable (limite mécanique des passes atteinte).` });
  }

  // Débit déversé naturel (uniquement en zone critique si le bilan reste positif)
  let debitDeverse = 0;
  if (zone === "critique") {
    const solde = debitEntrant - debitTurbineReel - debitEvacueReel;
    if (solde > 0) {
      debitDeverse = round(solde, 1);
      alertes.push({ id: uid(), niveau: "Critique", code: "RM-SEC-002", message: `Déversement naturel estimé à ${debitDeverse} m³/s. Le débit entrant excède la capacité de turbinage et d'évacuation.` });
    }
  }

  const debitSortantTotal = round(debitTurbineReel + debitEvacueReel + debitDeverse, 1);
  const variationNette = round(debitEntrant - debitSortantTotal, 1); // m3/s, >0 => montée

  const securiteOk = zone !== "critique" && puissanceProduite <= CONFIG.puissanceMaxTotale + 0.5;

  const decision = {
    invalid: false,
    zone,
    tendance: round(tendance, 3),
    coteAmont: round(coteAmont, 2),
    debitEntrant: round(debitEntrant, 1),
    puissanceDemandee: round(puissanceDemandee, 1),
    puissanceCible: round(puissanceCible, 1),
    nbGroupesRequis,
    groupesDisponibles: groupesDisponibles.length,
    groupes: groupesResultat,
    passes: passesResultat,
    debitTurbine: debitTurbineReel,
    puissanceProduite,
    debitEvacue: debitEvacueReel,
    debitDeverse,
    debitSortantTotal,
    variationNette,
    securiteOk,
    alertes,
    notes,
  };

  decision.recommandations = buildRecommandations(decision);
  return decision;
}

/* ---------------- Génération des recommandations (RM-REC) ---------------- */
function buildRecommandations(d) {
  const recs = [];

  recs.push({
    id: "principale",
    titre:
      d.zone === "critique"
        ? "Turbinage maximal et évacuation d'urgence"
        : d.zone === "haute"
        ? "Turbinage soutenu + évacuation progressive"
        : d.zone === "basse"
        ? "Réduction du turbinage"
        : "Turbinage régulé vers la cote optimale",
    description: `Mettre en service ${d.nbGroupesRequis} groupe(s) pour turbiner ${d.debitTurbine} m³/s${d.debitEvacue > 0 ? `, et évacuer ${d.debitEvacue} m³/s via les passes` : ""}${d.debitDeverse > 0 ? `, un déversement naturel de ${d.debitDeverse} m³/s est attendu` : ""}.`,
    justification: [
      `Données utilisées : côte amont ${d.coteAmont} m, débit entrant ${d.debitEntrant} m³/s, puissance demandée ${d.puissanceDemandee} MW, ${d.groupesDisponibles} groupe(s) disponible(s).`,
      `Règles appliquées : RM-HYD-003, RM-PROD-001 à 004${d.debitEvacue > 0 ? ", RM-EVA-001 à 005" : ""}${d.zone === "critique" || d.zone === "basse" ? ", RM-SEC-001 à 004" : ""}.`,
      `Calculs : débit requis = puissance / rendement (${round(CONFIG.rendement, 4)} MW par m³/s) ; répartition équilibrée sur les groupes disponibles.`,
      `Conséquences attendues : puissance produite ${d.puissanceProduite} MW, bilan hydraulique net ${d.variationNette >= 0 ? "+" : ""}${d.variationNette} m³/s (${d.variationNette > 5 ? "tendance à la hausse" : d.variationNette < -5 ? "tendance à la baisse" : "niveau globalement stable"}).`,
    ].join(" "),
    priorite: d.zone === "critique" ? "Critique" : d.zone === "haute" || d.zone === "basse" ? "Haute" : "Moyenne",
    consequences: `Puissance produite : ${d.puissanceProduite} MW · Débit turbiné : ${d.debitTurbine} m³/s · Débit évacué : ${d.debitEvacue} m³/s${d.debitDeverse > 0 ? ` · Débit déversé : ${d.debitDeverse} m³/s` : ""}.`,
    statut: d.securiteOk ? "recommandee" : "recommandee",
  });

  // Stratégie alternative "prudence accrue"
  if (d.zone === "haute" || d.zone === "critique") {
    const debitEvacueAlt = round(d.debitEvacue * 1.25, 1);
    recs.push({
      id: "prudence",
      titre: "Stratégie prudente : évacuation anticipée",
      description: `Anticiper la baisse de cote en évacuant davantage (${debitEvacueAlt} m³/s) dès maintenant plutôt que d'attendre une nouvelle hausse.`,
      justification: "Données utilisées : mêmes mesures que la stratégie principale. Règles appliquées : RM-SEC-001 (priorité à la sécurité), RM-EVA-001 (ouverture progressive). Calcul : majoration de 25% du débit évacué cible. Conséquences attendues : marge de sécurité accrue sur la cote, au prix d'une légère perte de production hydraulique valorisable.",
      priorite: "Haute",
      consequences: `Réduit le risque de dépassement de la cote maximale (${CONFIG.coteMax} m), au prix d'un débit turbinable légèrement inférieur.`,
      statut: "recommandee",
    });
  }

  // Stratégie alternative "production maximale" - évaluée puis éventuellement rejetée (RM-REC-004)
  const capaciteMaxDisponible = d.groupesDisponibles * CONFIG.debitNominalParGroupe;
  const puissanceMaxPossible = round(Math.min(capaciteMaxDisponible, CONFIG.debitMaxTurbine) * CONFIG.rendement, 1);
  if (d.zone !== "critique") {
    const violeSecurite = d.zone === "basse"; // turbiner au maximum en zone basse aggraverait la baisse
    recs.push({
      id: "production_max",
      titre: "Stratégie de production maximale",
      description: `Utiliser tous les groupes disponibles (${d.groupesDisponibles}) pour produire jusqu'à ${puissanceMaxPossible} MW.`,
      justification: violeSecurite
        ? "Cette stratégie a été évaluée puis rejetée automatiquement : elle accentuerait la baisse de la cote amont déjà sous le seuil minimal, en violation de RM-SEC-001 (sécurité prioritaire sur la production)."
        : `Données utilisées : ${d.groupesDisponibles} groupe(s) disponible(s), capacité de turbinage ${round(Math.min(capaciteMaxDisponible, CONFIG.debitMaxTurbine))} m³/s. Règle appliquée : RM-PROD-004 (plafond ${CONFIG.puissanceMaxTotale} MW). Conséquence attendue : maximise la production dans la limite de sécurité actuelle.`,
      priorite: "Faible",
      consequences: violeSecurite ? "Rejetée : compromettrait la sécurité du barrage." : `Production maximisée à ${puissanceMaxPossible} MW, sans dépassement des limites de sécurité.`,
      statut: violeSecurite ? "rejetee" : "recommandee",
    });
  }

  return recs.sort((a, b) => {
    const order = { rejetee: 3, "": 0 };
    const so = (order[a.statut] || 0) - (order[b.statut] || 0);
    if (so !== 0) return so;
    const p = { Critique: 0, Haute: 1, Moyenne: 2, Faible: 3 };
    return p[a.priorite] - p[b.priorite];
  });
}

/* ---------------- Constantes UI ---------------- */
const ZONE_INFO = {
  normale: { label: "Normale", color: C.green, dim: C.greenDim, icon: ShieldCheck },
  haute: { label: "Haute", color: C.amber, dim: C.amberDim, icon: ArrowUpCircle },
  critique: { label: "Critique", color: C.red, dim: C.redDim, icon: ShieldAlert },
  basse: { label: "Basse", color: C.blue, dim: C.blueDim, icon: ArrowDownCircle },
};
const NIVEAU_ALERTE = {
  Information: { color: C.blue, dim: C.blueDim },
  Avertissement: { color: C.amber, dim: C.amberDim },
  Critique: { color: C.red, dim: C.redDim },
};
const PRIORITE_COLOR = { Critique: C.red, Haute: C.amber, Moyenne: C.blue, Faible: C.slate };

/* ---------------- Composants UI ---------------- */
function Panel({ title, icon: Icon, children, right, style }) {
  return (
    <div style={{ background: C.panel, border: `1px solid ${C.border}`, borderRadius: 10, padding: "14px 16px", ...style }}>
      {title && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, color: C.textDim, fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase" }}>
            {Icon && <Icon size={14} />}
            {title}
          </div>
          {right}
        </div>
      )}
      {children}
    </div>
  );
}

function StatBox({ label, value, unit, color, sub }) {
  return (
    <div style={{ background: C.panel2, border: `1px solid ${C.border}`, borderRadius: 8, padding: "10px 12px", minWidth: 0 }}>
      <div style={{ fontSize: 10, color: C.textDim, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 4 }}>{label}</div>
      <div style={{ fontFamily: "ui-monospace, 'JetBrains Mono', monospace", fontSize: 20, fontWeight: 600, color: color || C.text, lineHeight: 1.1 }}>
        {value} <span style={{ fontSize: 12, color: C.textDim, fontWeight: 400 }}>{unit}</span>
      </div>
      {sub && <div style={{ fontSize: 10.5, color: C.textDim, marginTop: 3 }}>{sub}</div>}
    </div>
  );
}

function Badge({ children, color, dim }) {
  return (
    <span style={{ background: dim, color, fontSize: 10.5, fontWeight: 600, padding: "2px 8px", borderRadius: 20, letterSpacing: "0.02em" }}>
      {children}
    </span>
  );
}

function Btn({ children, onClick, variant = "default", icon: Icon, disabled, small }) {
  const styles = {
    default: { background: "transparent", border: `1px solid ${C.borderLight}`, color: C.text },
    primary: { background: C.water, border: `1px solid ${C.water}`, color: "#04211D" },
    danger: { background: "transparent", border: `1px solid ${C.red}55`, color: C.red },
  };
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        ...styles[variant],
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: small ? "5px 10px" : "7px 14px",
        borderRadius: 7,
        fontSize: small ? 12 : 13,
        fontWeight: 500,
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.4 : 1,
        transition: "opacity .15s",
      }}
    >
      {Icon && <Icon size={small ? 13 : 14} />}
      {children}
    </button>
  );
}

/* Jauge de cote — élément signature : bande verticale des 4 zones + curseur */
function JaugeCote({ cote }) {
  const min = 525.6, max = 528.9;
  const pct = (v) => ((v - min) / (max - min)) * 100;
  const zones = [
    { from: min, to: CONFIG.coteMin, color: C.blue, label: "Basse" },
    { from: CONFIG.coteMin, to: CONFIG.coteOptimale, color: C.green, label: "Normale" },
    { from: CONFIG.coteOptimale, to: CONFIG.coteMax, color: C.amber, label: "Haute" },
    { from: CONFIG.coteMax, to: max, color: C.red, label: "Critique" },
  ];
  const curseurPct = 100 - Math.max(0, Math.min(100, pct(cote)));
  return (
    <div style={{ display: "flex", gap: 14, alignItems: "stretch" }}>
      <div style={{ position: "relative", width: 34, borderRadius: 8, overflow: "hidden", border: `1px solid ${C.border}` }}>
        {zones.map((z, i) => (
          <div key={i} style={{ position: "absolute", left: 0, right: 0, top: `${100 - pct(z.to)}%`, height: `${pct(z.to) - pct(z.from)}%`, background: z.color, opacity: 0.28 }} />
        ))}
        <div style={{ position: "absolute", left: 0, right: 0, top: `${curseurPct}%`, height: 3, background: C.text, boxShadow: `0 0 8px ${C.text}` }} />
        <div style={{ position: "absolute", left: "50%", top: `${curseurPct}%`, transform: "translate(-50%,-50%)", width: 12, height: 12, borderRadius: "50%", background: C.water, border: `2px solid ${C.bg}` }} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", fontSize: 10.5, color: C.textDim, padding: "2px 0" }}>
        <div>{max.toFixed(2)} m</div>
        <div style={{ color: C.red }}>{CONFIG.coteMax} m — max</div>
        <div style={{ color: C.amber }}>{CONFIG.coteOptimale} m — optimale</div>
        <div style={{ color: C.blue }}>{CONFIG.coteMin} m — min</div>
        <div>{min.toFixed(2)} m</div>
      </div>
    </div>
  );
}

function GroupeCard({ g, onToggle }) {
  const active = g.etat === "En service";
  const color = g.userState === "Indisponible" ? C.red : g.userState === "Maintenance" ? C.amber : active ? C.water : C.slate;
  return (
    <button
      onClick={() => onToggle(g.id)}
      style={{
        background: C.panel2, border: `1px solid ${active ? C.water + "55" : C.border}`, borderRadius: 8,
        padding: "8px 6px", textAlign: "center", cursor: "pointer", position: "relative",
      }}
      title="Cliquer pour changer l'état (Disponible → Maintenance → Indisponible)"
    >
      <Power size={15} color={color} style={{ marginBottom: 3 }} />
      <div style={{ fontSize: 10, color: C.textDim }}>G{g.id}</div>
      <div style={{ fontSize: 9.5, color, fontWeight: 600, marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{g.etat}</div>
      {active && <div style={{ fontSize: 9, color: C.textDim, marginTop: 1 }}>{g.puissance} MW</div>}
    </button>
  );
}

function PasseCard({ p, onToggle }) {
  const open = p.ouverture > 0.01;
  const color = p.userState === "Panne" ? C.red : open ? C.amber : C.slate;
  return (
    <button
      onClick={() => onToggle(p.id)}
      style={{ background: C.panel2, border: `1px solid ${open ? C.amber + "55" : C.border}`, borderRadius: 8, padding: "8px 6px", textAlign: "center", cursor: "pointer" }}
      title="Cliquer pour changer l'état (Disponible → Panne)"
    >
      <Waves size={15} color={color} style={{ marginBottom: 3 }} />
      <div style={{ fontSize: 10, color: C.textDim }}>P{p.id}</div>
      <div style={{ fontSize: 9.5, color, fontWeight: 600, marginTop: 2 }}>{p.etat}</div>
      {open && <div style={{ fontSize: 9, color: C.textDim, marginTop: 1 }}>{p.ouverture} m</div>}
    </button>
  );
}

function AlerteRow({ a, onAcquitter }) {
  const ni = NIVEAU_ALERTE[a.niveau] || NIVEAU_ALERTE.Information;
  return (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "9px 0", borderBottom: `1px solid ${C.border}` }}>
      <div style={{ width: 8, height: 8, borderRadius: "50%", background: ni.color, marginTop: 5, flexShrink: 0 }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <Badge color={ni.color} dim={ni.dim}>{a.niveau}</Badge>
          <span style={{ fontSize: 10, color: C.textFaint || C.textDim, fontFamily: "ui-monospace, monospace" }}>{a.code}</span>
          {a.statut === "Acquittée" && <span style={{ fontSize: 10, color: C.textDim }}>· acquittée</span>}
        </div>
        <div style={{ fontSize: 12.5, color: C.text, marginTop: 3, lineHeight: 1.4 }}>{a.message}</div>
        <div style={{ fontSize: 10, color: C.textDim, marginTop: 2 }}>{a.heure}</div>
      </div>
      {a.statut !== "Acquittée" && (
        <Btn small onClick={() => onAcquitter(a.id)}>Acquitter</Btn>
      )}
    </div>
  );
}

function RecommandationCard({ r }) {
  const rejetee = r.statut === "rejetee";
  const pc = PRIORITE_COLOR[r.priorite];
  return (
    <div style={{ background: C.panel2, border: `1px solid ${rejetee ? C.red + "44" : C.border}`, borderRadius: 9, padding: "13px 15px", opacity: rejetee ? 0.75 : 1 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, marginBottom: 6 }}>
        <div style={{ fontSize: 14, fontWeight: 600, color: C.text }}>{r.titre}</div>
        <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
          {rejetee && <Badge color={C.red} dim={C.redDim}>Rejetée — RM-REC-004</Badge>}
          <Badge color={pc} dim="transparent">{r.priorite}</Badge>
        </div>
      </div>
      <div style={{ fontSize: 12.5, color: C.text, marginBottom: 8, lineHeight: 1.5 }}>{r.description}</div>
      <div style={{ fontSize: 11.5, color: C.textDim, lineHeight: 1.55, borderTop: `1px solid ${C.border}`, paddingTop: 8 }}>
        <span style={{ color: C.slate, fontWeight: 600 }}>Justification (RM-GEN-002) — </span>{r.justification}
      </div>
      <div style={{ fontSize: 11.5, color: C.water, marginTop: 8 }}>{r.consequences}</div>
    </div>
  );
}

/* ============================================================
   APPLICATION PRINCIPALE
   ============================================================ */
export default function HydroSimApp() {
  const [tab, setTab] = useState("dashboard");
  const [role, setRole] = useState("Chef de quart");

  // Données d'exploitation (D-500)
  const [debitEntrant, setDebitEntrant] = useState(950);
  const [coteAmont, setCoteAmont] = useState(527.65);
  const [puissanceDemandee, setPuissanceDemandee] = useState(280);
  const [groupes, setGroupes] = useState(initGroupes());
  const [passes, setPasses] = useState(initPasses());

  const [lastValidatedCote, setLastValidatedCote] = useState(null);
  const [history, setHistory] = useState([]); // RM-HIS
  const [alerts, setAlerts] = useState([]); // RM-ALT (cumulatif, persistant)
  const [journal, setJournal] = useState([]); // D804 journal des actions

  const decision = useMemo(
    () => computeDecision({ debitEntrant, coteAmont, puissanceDemandee, groupes, passes, coteHistoryPoint: lastValidatedCote }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [debitEntrant, coteAmont, puissanceDemandee, groupes, passes]
  );

  // RM-ALT-001/002 : fusionner les nouvelles alertes calculées dans le flux persistant
  const seenCodes = useRef(new Set());
  useEffect(() => {
    if (decision.invalid) return;
    const heure = nowLabel();
    setAlerts((prev) => {
      const activeMsgs = new Set(prev.filter((a) => a.statut !== "Acquittée").map((a) => a.message));
      const nouvelles = decision.alertes.filter((a) => !activeMsgs.has(a.message)).map((a) => ({ ...a, heure, statut: "Active" }));
      return [...nouvelles, ...prev].slice(0, 200);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decision.zone, decision.debitEvacue, decision.debitTurbine, decision.debitDeverse]);

  function acquitterAlerte(id) {
    setAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, statut: "Acquittée" } : a)));
  }

  function toggleGroupe(id) {
    setGroupes((prev) =>
      prev.map((g) => {
        if (g.id !== id) return g;
        const next = g.userState === "Disponible" ? "Maintenance" : g.userState === "Maintenance" ? "Indisponible" : "Disponible";
        setJournal((j) => [{ id: uid(), heure: nowLabel(), texte: `Groupe ${id} → ${next}`, role }, ...j].slice(0, 300));
        return { ...g, userState: next };
      })
    );
  }
  function togglePasse(id) {
    setPasses((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const next = p.userState === "Disponible" ? "Panne" : "Disponible";
        setJournal((j) => [{ id: uid(), heure: nowLabel(), texte: `Passe ${id} → ${next}`, role }, ...j].slice(0, 300));
        return { ...p, userState: next };
      })
    );
  }

  function validerExploitation() {
    // RM-GEN-001 : validation par un opérateur — RM-GEN-003 / RM-HIS-001 : historisation
    const entry = {
      id: uid(),
      heure: nowLabel(),
      t: history.length,
      cote: decision.coteAmont,
      debitEntrant: decision.debitEntrant,
      debitTurbine: decision.debitTurbine,
      debitEvacue: decision.debitEvacue,
      debitDeverse: decision.debitDeverse,
      puissance: decision.puissanceProduite,
      zone: decision.zone,
      validePar: role,
      decisionResume: decision.recommandations[0]?.titre || "",
    };
    setHistory((prev) => [...prev, entry].slice(-500));
    setLastValidatedCote(coteAmont);
    setJournal((j) => [{ id: uid(), heure: nowLabel(), texte: `Exploitation validée — ${entry.decisionResume}`, role }, ...j].slice(0, 300));
  }

  function exporterRapport() {
    const lignes = [
      "HydroSim — Rapport d'exploitation",
      `Barrage : ${CONFIG.nomBarrage} (${CONFIG.coursEau})`,
      `Généré le : ${new Date().toLocaleString("fr-FR")}`,
      `Rôle : ${role}`,
      "",
      "== État courant ==",
      `Côte amont : ${decision.coteAmont} m (zone ${decision.zone})`,
      `Débit entrant : ${decision.debitEntrant} m³/s`,
      `Débit turbiné : ${decision.debitTurbine} m³/s`,
      `Débit évacué : ${decision.debitEvacue} m³/s`,
      `Débit déversé : ${decision.debitDeverse} m³/s`,
      `Puissance produite : ${decision.puissanceProduite} MW`,
      "",
      "== Historique des exploitations validées ==",
      "heure,cote_m,debit_entrant,debit_turbine,debit_evacue,debit_deverse,puissance_MW,zone,valide_par",
      ...history.map((h) => `${h.heure},${h.cote},${h.debitEntrant},${h.debitTurbine},${h.debitEvacue},${h.debitDeverse},${h.puissance},${h.zone},${h.validePar}`),
      "",
      "== Alertes actives ==",
      ...alerts.filter((a) => a.statut !== "Acquittée").map((a) => `[${a.niveau}] ${a.code} — ${a.message}`),
    ];
    downloadText(`HydroSim_rapport_${Date.now()}.txt`, lignes.join("\n"));
  }

  const zi = ZONE_INFO[decision.zone] || ZONE_INFO.normale;
  const activeAlerts = alerts.filter((a) => a.statut !== "Acquittée");
  const criticalCount = activeAlerts.filter((a) => a.niveau === "Critique").length;

  const chartData = useMemo(
    () => history.map((h) => ({ name: h.heure, cote: h.cote, entrant: h.debitEntrant, turbine: h.debitTurbine, evacue: h.debitEvacue })),
    [history]
  );

  const tabs = [
    { id: "dashboard", label: "Tableau de bord", icon: LayoutDashboard },
    { id: "recommandations", label: "Recommandations", icon: Lightbulb },
    { id: "simulation", label: "Simulation", icon: FlaskConical },
    { id: "historique", label: "Historique", icon: History },
    { id: "alertes", label: "Alertes", icon: Bell, badge: activeAlerts.length },
    { id: "rapport", label: "Rapport", icon: ClipboardList },
  ];

  return (
    <div style={{ background: C.bg, minHeight: "100%", color: C.text, fontFamily: "Inter, system-ui, -apple-system, sans-serif", padding: 18 }}>
      {/* Barre supérieure */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16, flexWrap: "wrap", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 34, height: 34, borderRadius: 8, background: C.waterDim, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Droplets size={19} color={C.water} />
          </div>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700, letterSpacing: "0.01em" }}>HydroSim</div>
            <div style={{ fontSize: 11, color: C.textDim }}>Barrage de {CONFIG.nomBarrage} — {CONFIG.coursEau}</div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Badge color={zi.color} dim={zi.dim}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <zi.icon size={12} /> Sécurité : {zi.label}
            </span>
          </Badge>
          {criticalCount > 0 && (
            <Badge color={C.red} dim={C.redDim}>{criticalCount} alerte(s) critique(s)</Badge>
          )}
          <select
            value={role}
            onChange={(e) => setRole(e.target.value)}
            style={{ background: C.panel2, color: C.text, border: `1px solid ${C.border}`, borderRadius: 7, fontSize: 12, padding: "6px 10px" }}
          >
            <option>Exploitant</option>
            <option>Chef de quart</option>
            <option>Administrateur</option>
          </select>
        </div>
      </div>

      {/* Onglets */}
      <div style={{ display: "flex", gap: 4, marginBottom: 16, borderBottom: `1px solid ${C.border}`, flexWrap: "wrap" }}>
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            style={{
              display: "flex", alignItems: "center", gap: 6, padding: "9px 14px", fontSize: 12.5, fontWeight: 500,
              background: "transparent", border: "none", cursor: "pointer",
              color: tab === t.id ? C.water : C.textDim,
              borderBottom: tab === t.id ? `2px solid ${C.water}` : "2px solid transparent",
              marginBottom: -1,
            }}
          >
            <t.icon size={14} /> {t.label}
            {!!t.badge && <span style={{ background: C.redDim, color: C.red, fontSize: 10, borderRadius: 10, padding: "1px 6px" }}>{t.badge}</span>}
          </button>
        ))}
      </div>

      {tab === "dashboard" && (
        <DashboardTab
          {...{ decision, debitEntrant, setDebitEntrant, coteAmont, setCoteAmont, puissanceDemandee, setPuissanceDemandee, groupes, toggleGroupe, passes, togglePasse, chartData, zi, validerExploitation, role }}
        />
      )}
      {tab === "recommandations" && <RecommandationsTab decision={decision} />}
      {tab === "simulation" && <SimulationTab baseGroupes={groupes} basePasses={passes} />}
      {tab === "historique" && <HistoriqueTab history={history} journal={journal} />}
      {tab === "alertes" && <AlertesTab alerts={alerts} onAcquitter={acquitterAlerte} />}
      {tab === "rapport" && <RapportTab decision={decision} history={history} alerts={activeAlerts} onExport={exporterRapport} />}
    </div>
  );
}

/* ---------------- Onglet Tableau de bord ---------------- */
function DashboardTab({ decision, debitEntrant, setDebitEntrant, coteAmont, setCoteAmont, puissanceDemandee, setPuissanceDemandee, groupes, toggleGroupe, passes, togglePasse, chartData, zi, validerExploitation, role }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "300px 1fr", gap: 16 }}>
      {/* Colonne acquisition */}
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <Panel title="Acquisition — données d'entrée" icon={Activity}>
          <FieldSlider label="Débit entrant" value={debitEntrant} onChange={setDebitEntrant} min={0} max={2000} step={5} unit="m³/s" />
          <FieldSlider label="Côte amont" value={coteAmont} onChange={setCoteAmont} min={525.6} max={528.9} step={0.01} unit="m" />
          <FieldSlider label="Puissance demandée (Grid Dispatch)" value={puissanceDemandee} onChange={setPuissanceDemandee} min={0} max={400} step={2} unit="MW" />
          <div style={{ marginTop: 4 }}>
            <Btn variant="primary" icon={CheckCircle2} onClick={validerExploitation}>Valider l'exploitation</Btn>
          </div>
          <div style={{ fontSize: 10.5, color: C.textDim, marginTop: 8, lineHeight: 1.5 }}>
            Validé par : <strong style={{ color: C.text }}>{role}</strong> — RM-GEN-001 : la décision finale appartient à l'exploitant.
          </div>
        </Panel>

        <Panel title="Jauge de cote" icon={Gauge}>
          <JaugeCote cote={coteAmont} />
        </Panel>

        <Panel title="Groupes de production" icon={Power} right={<span style={{ fontSize: 10.5, color: C.textDim }}>{decision.groupes?.filter((g) => g.etat === "En service").length || 0}/{CONFIG.nbGroupes} actifs</span>}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
            {(decision.groupes || groupes).map((g) => (
              <GroupeCard key={g.id} g={g} onToggle={toggleGroupe} />
            ))}
          </div>
        </Panel>

        <Panel title="Passes d'évacuation" icon={Waves} right={<span style={{ fontSize: 10.5, color: C.textDim }}>{decision.passes?.filter((p) => p.ouverture > 0.01).length || 0}/{CONFIG.nbPasses} ouvertes</span>}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
            {(decision.passes || passes).map((p) => (
              <PasseCard key={p.id} p={p} onToggle={togglePasse} />
            ))}
          </div>
        </Panel>
      </div>

      {/* Colonne restitution */}
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 10 }}>
          <StatBox label="Côte amont" value={decision.coteAmont} unit="m" color={zi.color} sub={`Zone ${zi.label}`} />
          <StatBox label="Débit entrant" value={decision.debitEntrant} unit="m³/s" />
          <StatBox label="Débit turbiné" value={decision.debitTurbine} unit="m³/s" color={C.water} />
          <StatBox label="Débit évacué" value={decision.debitEvacue} unit="m³/s" color={decision.debitEvacue > 0 ? C.amber : undefined} />
          <StatBox label="Débit déversé" value={decision.debitDeverse} unit="m³/s" color={decision.debitDeverse > 0 ? C.red : undefined} />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
          <StatBox label="Puissance produite" value={decision.puissanceProduite} unit="MW" color={C.water} sub={`sur ${CONFIG.puissanceMaxTotale} MW max.`} />
          <StatBox label="Tendance de cote" value={(decision.tendance >= 0 ? "+" : "") + decision.tendance} unit="m/h" color={Math.abs(decision.tendance) > 0.15 ? C.amber : undefined} />
          <StatBox label="Bilan hydraulique net" value={(decision.variationNette >= 0 ? "+" : "") + decision.variationNette} unit="m³/s" color={decision.variationNette > 5 ? C.amber : decision.variationNette < -5 ? C.blue : C.green} />
        </div>

        <Panel title="Évolution — validations enregistrées" icon={Activity}>
          {chartData.length < 2 ? (
            <EmptyHint text="Validez plusieurs exploitations pour visualiser l'évolution de la cote et des débits." />
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={chartData}>
                <CartesianGrid stroke={C.border} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: C.textDim, fontSize: 10 }} axisLine={{ stroke: C.border }} tickLine={false} />
                <YAxis yAxisId="cote" tick={{ fill: C.textDim, fontSize: 10 }} axisLine={false} tickLine={false} domain={[525.6, 528.9]} width={44} />
                <YAxis yAxisId="debit" orientation="right" tick={{ fill: C.textDim, fontSize: 10 }} axisLine={false} tickLine={false} width={40} />
                <Tooltip contentStyle={{ background: C.panel2, border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12 }} labelStyle={{ color: C.textDim }} />
                <Legend wrapperStyle={{ fontSize: 11, color: C.textDim }} />
                <ReferenceLine yAxisId="cote" y={CONFIG.coteOptimale} stroke={C.amber} strokeDasharray="4 4" />
                <ReferenceLine yAxisId="cote" y={CONFIG.coteMax} stroke={C.red} strokeDasharray="4 4" />
                <ReferenceLine yAxisId="cote" y={CONFIG.coteMin} stroke={C.blue} strokeDasharray="4 4" />
                <Line yAxisId="cote" type="monotone" dataKey="cote" name="Côte (m)" stroke={C.water} strokeWidth={2} dot={false} />
                <Line yAxisId="debit" type="monotone" dataKey="entrant" name="Débit entrant" stroke={C.slate} strokeWidth={1.5} dot={false} />
                <Line yAxisId="debit" type="monotone" dataKey="turbine" name="Débit turbiné" stroke={C.green} strokeWidth={1.5} dot={false} />
                <Line yAxisId="debit" type="monotone" dataKey="evacue" name="Débit évacué" stroke={C.amber} strokeWidth={1.5} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </Panel>

        <Panel title="Recommandation prioritaire" icon={Lightbulb}>
          {decision.recommandations?.[0] ? <RecommandationCard r={decision.recommandations[0]} /> : <EmptyHint text="Aucune recommandation disponible." />}
        </Panel>
      </div>
    </div>
  );
}

function FieldSlider({ label, value, onChange, min, max, step, unit }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
        <span style={{ fontSize: 11.5, color: C.textDim }}>{label}</span>
        <span style={{ fontSize: 12, fontWeight: 600, color: C.text, fontFamily: "ui-monospace, monospace" }}>{value} {unit}</span>
      </div>
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        style={{ width: "100%", accentColor: C.water }}
      />
    </div>
  );
}

function EmptyHint({ text }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, color: C.textDim, fontSize: 12, padding: "18px 4px" }}>
      <Info size={14} /> {text}
    </div>
  );
}

/* ---------------- Onglet Recommandations ---------------- */
function RecommandationsTab({ decision }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 12, maxWidth: 900 }}>
      <Panel title="Justification détaillée (RM-GEN-002)" icon={ListChecks}>
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: C.text, lineHeight: 1.8 }}>
          {decision.notes?.map((n, i) => <li key={i}>{n}</li>)}
        </ul>
      </Panel>
      <div style={{ fontSize: 11, color: C.textDim, textTransform: "uppercase", letterSpacing: "0.06em", marginTop: 4 }}>
        Stratégies possibles (RM-REC-001), classées par pertinence (RM-REC-002)
      </div>
      {decision.recommandations?.map((r) => <RecommandationCard key={r.id} r={r} />)}
    </div>
  );
}

/* ---------------- Onglet Historique ---------------- */
function HistoriqueTab({ history, journal }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 16 }}>
      <Panel title="Historique des exploitations validées (RM-HIS-001/002)" icon={History}>
        {history.length === 0 ? (
          <EmptyHint text="Aucune exploitation validée pour le moment. Utilisez le bouton « Valider l'exploitation » dans le tableau de bord." />
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ textAlign: "left", color: C.textDim, borderBottom: `1px solid ${C.border}` }}>
                  {["Heure", "Côte (m)", "Entrant", "Turbiné", "Évacué", "Déversé", "Puissance", "Zone", "Validé par"].map((h) => (
                    <th key={h} style={{ padding: "6px 8px", fontWeight: 500, fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.04em" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...history].reverse().map((h) => (
                  <tr key={h.id} style={{ borderBottom: `1px solid ${C.border}` }}>
                    <td style={{ padding: "6px 8px", color: C.textDim }}>{h.heure}</td>
                    <td style={{ padding: "6px 8px" }}>{h.cote}</td>
                    <td style={{ padding: "6px 8px" }}>{h.debitEntrant}</td>
                    <td style={{ padding: "6px 8px", color: C.water }}>{h.debitTurbine}</td>
                    <td style={{ padding: "6px 8px", color: h.debitEvacue > 0 ? C.amber : C.textDim }}>{h.debitEvacue}</td>
                    <td style={{ padding: "6px 8px", color: h.debitDeverse > 0 ? C.red : C.textDim }}>{h.debitDeverse}</td>
                    <td style={{ padding: "6px 8px" }}>{h.puissance} MW</td>
                    <td style={{ padding: "6px 8px" }}>
                      <Badge color={ZONE_INFO[h.zone]?.color} dim={ZONE_INFO[h.zone]?.dim}>{ZONE_INFO[h.zone]?.label}</Badge>
                    </td>
                    <td style={{ padding: "6px 8px", color: C.textDim }}>{h.validePar}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <Panel title="Journal des actions (D804 — traçabilité)" icon={Users}>
        {journal.length === 0 ? (
          <EmptyHint text="Aucune action enregistrée." />
        ) : (
          <div style={{ maxHeight: 420, overflowY: "auto" }}>
            {journal.map((j) => (
              <div key={j.id} style={{ display: "flex", gap: 8, padding: "7px 0", borderBottom: `1px solid ${C.border}`, fontSize: 12 }}>
                <span style={{ color: C.textDim, fontFamily: "ui-monospace, monospace", fontSize: 10.5, whiteSpace: "nowrap" }}>{j.heure}</span>
                <span style={{ flex: 1 }}>{j.texte}</span>
                <span style={{ color: C.textDim, fontSize: 10.5 }}>{j.role}</span>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}

/* ---------------- Onglet Alertes ---------------- */
function AlertesTab({ alerts, onAcquitter }) {
  const [filtre, setFiltre] = useState("Toutes");
  const filtered = alerts.filter((a) => filtre === "Toutes" || a.niveau === filtre);
  const counts = { Critique: alerts.filter((a) => a.niveau === "Critique" && a.statut !== "Acquittée").length, Avertissement: alerts.filter((a) => a.niveau === "Avertissement" && a.statut !== "Acquittée").length, Information: alerts.filter((a) => a.niveau === "Information" && a.statut !== "Acquittée").length };
  return (
    <div style={{ maxWidth: 760 }}>
      <div style={{ display: "flex", gap: 10, marginBottom: 14 }}>
        <StatBox label="Critiques actives" value={counts.Critique} unit="" color={C.red} />
        <StatBox label="Avertissements actifs" value={counts.Avertissement} unit="" color={C.amber} />
        <StatBox label="Informations actives" value={counts.Information} unit="" color={C.blue} />
      </div>
      <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
        {["Toutes", "Critique", "Avertissement", "Information"].map((f) => (
          <button
            key={f}
            onClick={() => setFiltre(f)}
            style={{ background: filtre === f ? C.panel2 : "transparent", border: `1px solid ${C.border}`, color: filtre === f ? C.text : C.textDim, borderRadius: 20, padding: "4px 12px", fontSize: 11.5, cursor: "pointer" }}
          >
            {f}
          </button>
        ))}
      </div>
      <Panel title="Flux d'alertes (RM-ALT-001 à 004)" icon={Bell}>
        {filtered.length === 0 ? (
          <EmptyHint text="Aucune alerte à afficher." />
        ) : (
          <div>{filtered.map((a) => <AlerteRow key={a.id} a={a} onAcquitter={onAcquitter} />)}</div>
        )}
      </Panel>
    </div>
  );
}

/* ---------------- Onglet Simulation (RM-SIM) ---------------- */
const SCENARIOS = [
  { id: "crue", label: "Crue exceptionnelle", debitEntrant: 1600, panneAt: null, coteInit: 528.0 },
  { id: "panne", label: "Perte de 3 groupes", debitEntrant: 950, panneAt: 2, nbPannes: 3, coteInit: 527.8 },
  { id: "production_max", label: "Production maximale", debitEntrant: 1100, panneAt: null, coteInit: 528.0, puissance: 348 },
  { id: "etiage", label: "Débit entrant très faible", debitEntrant: 250, panneAt: null, coteInit: 527.0 },
];

function runSimulation({ scenario, horizonHeures, pasMinutes, puissanceDemandee, baseGroupes, basePasses }) {
  const nbPas = Math.max(1, Math.round((horizonHeures * 60) / pasMinutes));
  let cote = scenario.coteInit;
  let groupes = baseGroupes.map((g) => ({ ...g }));
  let passes = basePasses.map((p) => ({ ...p }));
  let prevCote = cote;
  const rows = [];
  const surfaceM2 = CONFIG.surfacePlanEauKm2 * 1e6;

  for (let i = 0; i <= nbPas; i++) {
    if (scenario.panneAt != null && i === scenario.panneAt) {
      groupes = groupes.map((g, idx) => (idx < scenario.nbPannes ? { ...g, userState: "Indisponible" } : g));
    }
    const debitEntrant = scenario.debitEntrant;
    const puissance = scenario.puissance || puissanceDemandee;
    const d = computeDecision({ debitEntrant, coteAmont: cote, puissanceDemandee: puissance, groupes, passes, coteHistoryPoint: prevCote });
    rows.push({
      t: `${round((i * pasMinutes) / 60, 2)} h`,
      cote: round(cote, 3),
      entrant: debitEntrant,
      turbine: d.debitTurbine,
      evacue: d.debitEvacue,
      deverse: d.debitDeverse,
      puissance: d.puissanceProduite,
      zone: d.zone,
    });
    prevCote = cote;
    const dtSeconds = pasMinutes * 60;
    const deltaCote = (d.variationNette * dtSeconds) / surfaceM2;
    cote = round(cote + deltaCote, 4);
    passes = d.passes;
  }
  return rows;
}

function SimulationTab({ baseGroupes, basePasses }) {
  const [scenarioId, setScenarioId] = useState("crue");
  const [horizon, setHorizon] = useState(24);
  const [pas, setPas] = useState(30);
  const [puissanceDemandee, setPuissanceDemandee] = useState(280);
  const [runs, setRuns] = useState([]); // RM-SIM-003 : comparer plusieurs scénarios

  const scenario = SCENARIOS.find((s) => s.id === scenarioId);

  function lancer() {
    // RM-SIM-001/002 : jeu de données indépendant, ne modifie jamais les données réelles
    const rows = runSimulation({ scenario, horizonHeures: horizon, pasMinutes: pas, puissanceDemandee, baseGroupes, basePasses });
    setRuns((prev) => [...prev, { id: uid(), nom: `${scenario.label} — ${horizon}h`, rows, color: ["#2FD3C4", "#F5B942", "#5FA8F5", "#F0605A", "#4ADE93"][prev.length % 5] }].slice(-5));
  }
  function effacer() { setRuns([]); }
  function retirer(id) { setRuns((prev) => prev.filter((r) => r.id !== id)); }
  function exporter(run) {
    const csv = ["t,cote,entrant,turbine,evacue,deverse,puissance,zone", ...run.rows.map((r) => `${r.t},${r.cote},${r.entrant},${r.turbine},${r.evacue},${r.deverse},${r.puissance},${r.zone}`)].join("\n");
    downloadText(`HydroSim_simulation_${run.nom.replace(/\s+/g, "_")}.csv`, csv, "text/csv");
  }

  const merged = useMemo(() => {
    if (runs.length === 0) return [];
    const maxLen = Math.max(...runs.map((r) => r.rows.length));
    const out = [];
    for (let i = 0; i < maxLen; i++) {
      const point = { t: runs[0].rows[i]?.t || `${i}` };
      runs.forEach((r) => { point[r.id] = r.rows[i]?.cote ?? null; });
      out.push(point);
    }
    return out;
  }, [runs]);

  return (
    <div style={{ display: "grid", gridTemplateColumns: "280px 1fr", gap: 16 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <Panel title="Configuration du scénario" icon={FlaskConical}>
          <label style={{ fontSize: 11.5, color: C.textDim }}>Scénario</label>
          <select value={scenarioId} onChange={(e) => setScenarioId(e.target.value)} style={{ width: "100%", background: C.panel2, color: C.text, border: `1px solid ${C.border}`, borderRadius: 7, fontSize: 12.5, padding: "7px 10px", margin: "6px 0 14px" }}>
            {SCENARIOS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>

          <label style={{ fontSize: 11.5, color: C.textDim }}>Horizon</label>
          <div style={{ display: "flex", gap: 6, margin: "6px 0 14px" }}>
            {[1, 24, 72].map((h) => (
              <button key={h} onClick={() => setHorizon(h)} style={{ flex: 1, background: horizon === h ? C.waterDim : "transparent", color: horizon === h ? C.water : C.textDim, border: `1px solid ${C.border}`, borderRadius: 7, padding: "6px 0", fontSize: 12, cursor: "pointer" }}>
                {h === 1 ? "1 h" : h === 24 ? "24 h" : "3 j"}
              </button>
            ))}
          </div>

          <FieldSlider label="Pas de simulation" value={pas} onChange={setPas} min={5} max={60} step={5} unit="min" />
          <FieldSlider label="Puissance demandée" value={puissanceDemandee} onChange={setPuissanceDemandee} min={0} max={348} step={2} unit="MW" />

          <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
            <Btn variant="primary" icon={PlayCircle} onClick={lancer}>Lancer</Btn>
            <Btn icon={Trash2} onClick={effacer}>Effacer</Btn>
          </div>
          <div style={{ fontSize: 10.5, color: C.textDim, marginTop: 10, lineHeight: 1.5 }}>
            RM-SIM-001 : une simulation ne modifie jamais les données réelles du barrage.
          </div>
        </Panel>

        <Panel title="Scénarios comparés (RM-SIM-003)" icon={ListChecks}>
          {runs.length === 0 ? (
            <EmptyHint text="Lancez une simulation pour l'ajouter à la comparaison." />
          ) : (
            runs.map((r) => (
              <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 0", borderBottom: `1px solid ${C.border}` }}>
                <div style={{ width: 8, height: 8, borderRadius: "50%", background: r.color }} />
                <div style={{ flex: 1, fontSize: 12 }}>{r.nom}</div>
                <button onClick={() => exporter(r)} title="Exporter CSV (RM-SIM-004)" style={{ background: "transparent", border: "none", color: C.textDim, cursor: "pointer" }}><FileDown size={14} /></button>
                <button onClick={() => retirer(r.id)} title="Retirer" style={{ background: "transparent", border: "none", color: C.textDim, cursor: "pointer" }}><X size={14} /></button>
              </div>
            ))
          )}
        </Panel>
      </div>

      <Panel title="Projection de la cote amont" icon={Gauge}>
        {merged.length === 0 ? (
          <EmptyHint text="Aucune simulation en cours. Choisissez un scénario puis cliquez sur « Lancer »." />
        ) : (
          <ResponsiveContainer width="100%" height={340}>
            <LineChart data={merged}>
              <CartesianGrid stroke={C.border} strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="t" tick={{ fill: C.textDim, fontSize: 10 }} axisLine={{ stroke: C.border }} tickLine={false} />
              <YAxis domain={[525.6, 528.9]} tick={{ fill: C.textDim, fontSize: 10 }} axisLine={false} tickLine={false} width={46} />
              <Tooltip contentStyle={{ background: C.panel2, border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12 }} labelStyle={{ color: C.textDim }} />
              <Legend wrapperStyle={{ fontSize: 11, color: C.textDim }} formatter={(v) => runs.find((r) => r.id === v)?.nom || v} />
              <ReferenceLine y={CONFIG.coteOptimale} stroke={C.amber} strokeDasharray="4 4" />
              <ReferenceLine y={CONFIG.coteMax} stroke={C.red} strokeDasharray="4 4" />
              <ReferenceLine y={CONFIG.coteMin} stroke={C.blue} strokeDasharray="4 4" />
              {runs.map((r) => (
                <Line key={r.id} type="monotone" dataKey={r.id} name={r.id} stroke={r.color} strokeWidth={2} dot={false} connectNulls />
              ))}
            </LineChart>
          </ResponsiveContainer>
        )}
        <div style={{ fontSize: 10.5, color: C.textDim, marginTop: 10, lineHeight: 1.5, borderTop: `1px solid ${C.border}`, paddingTop: 10 }}>
          <Info size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
          Hypothèses de modélisation à valider avec les exploitants (§11 du cahier des charges) : loi débit/ouverture des passes calibrée sur le point ({CONFIG.debitMinEvacuation} m³/s à {CONFIG.ouverturePourDebitMin} m), surface équivalente du plan d'eau ({CONFIG.surfacePlanEauKm2} km²) et limite de progression des évacuateurs ({CONFIG.maxDeltaOuverturePasse} m/cycle).
        </div>
      </Panel>
    </div>
  );
}

/* ---------------- Onglet Rapport ---------------- */
function RapportTab({ decision, history, alerts, onExport }) {
  return (
    <div style={{ maxWidth: 760, display: "flex", flexDirection: "column", gap: 14 }}>
      <Panel title="Synthèse de la session" icon={ClipboardList} right={<Btn variant="primary" icon={FileDown} onClick={onExport}>Exporter (.txt)</Btn>}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 10, marginBottom: 14 }}>
          <StatBox label="Exploitations validées" value={history.length} unit="" />
          <StatBox label="Alertes actives" value={alerts.length} unit="" color={alerts.length ? C.amber : C.green} />
          <StatBox label="Zone actuelle" value={ZONE_INFO[decision.zone]?.label || "—"} unit="" color={ZONE_INFO[decision.zone]?.color} />
        </div>
        <div style={{ fontSize: 12.5, color: C.text, lineHeight: 1.7 }}>
          Barrage de {CONFIG.nomBarrage} — côte amont {decision.coteAmont} m, débit entrant {decision.debitEntrant} m³/s,
          débit turbiné {decision.debitTurbine} m³/s, débit évacué {decision.debitEvacue} m³/s
          {decision.debitDeverse > 0 ? `, débit déversé ${decision.debitDeverse} m³/s` : ""}, puissance produite {decision.puissanceProduite} MW.
        </div>
      </Panel>
      <Panel title="Hypothèses de modélisation retenues" icon={Info}>
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: C.textDim, lineHeight: 1.85 }}>
          <li>Rendement uniforme de {round(CONFIG.rendement, 4)} MW par m³/s (ratio {CONFIG.puissanceNominaleParGroupe} MW / {CONFIG.debitNominalParGroupe} m³/s du cahier des charges).</li>
          <li>Loi débit/ouverture des passes supposée linéaire, calibrée sur {CONFIG.debitMinEvacuation} m³/s à {CONFIG.ouverturePourDebitMin} m d'ouverture.</li>
          <li>Progression des évacuateurs limitée à {CONFIG.maxDeltaOuverturePasse} m par cycle de décision (RM-EVA-001), sauf urgence en zone critique (RM-EVA-002).</li>
          <li>Surface équivalente du plan d'eau de {CONFIG.surfacePlanEauKm2} km² utilisée uniquement pour la projection en simulation.</li>
          <li>Cycle de décision conventionnel de {CONFIG.pasDecisionMinutes} minutes pour le calcul de la tendance de cote (RM-HYD-002).</li>
        </ul>
        <div style={{ fontSize: 11, color: C.amber, marginTop: 10 }}>
          Conformément au §11 du cahier des charges, ces hypothèses doivent être validées par les exploitants et ingénieurs de la centrale.
        </div>
      </Panel>
    </div>
  );
}
