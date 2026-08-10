import axios from 'axios';

// URL de base adaptable via les variables d'environnement (.env / .env.local)
// Le backend HydroSim n'expose pas de préfixe /api : les routes sont
// directement /barrage, /recommendations, /alertes, /simulation,
// /capteurs, /historique.
export const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000';

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 10000,
});

// Intercepteur : ne renvoie que le payload utile, et journalise le
// détail d'erreur renvoyé par FastAPI (champ "detail").
apiClient.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const detail = error.response?.data?.detail;
    console.error('Erreur API HydroSim :', detail || error.message);
    return Promise.reject(error);
  }
);

export const HydroSimService = {
  // --- Barrage & tableau de bord (RM-SUP-001) ---

  /** Liste les barrages connus (référentiel de base). */
  listerBarrages: () => apiClient.get('/barrage/'),

  /**
   * État agrégé du barrage : dernière exploitation VALIDÉE, groupes,
   * passes, capteurs (dernière mesure), tendance de cote (v0.8) et
   * alertes actives.
   */
  obtenirEtatBarrage: (barrageId = 1) => apiClient.get(`/barrage/${barrageId}/etat`),

  /**
   * RM-PROD-002/006 : fait évoluer l'état réel d'un groupe et/ou sa
   * capacité effective en cas de santé dégradée. `puissanceMaxActuelle`
   * omis => inchangé côté backend ; passer `null` explicitement pour
   * revenir à la capacité nominale pleine.
   */
  modifierEtatGroupe: (barrageId, numero, { etat, puissanceMaxActuelle } = {}) =>
    apiClient.patch(`/barrage/${barrageId}/groupes/${numero}`, {
      etat,
      puissance_max_actuelle: puissanceMaxActuelle,
    }),

  /**
   * RM-EVA-006 : fait évoluer le débit maximal effectif d'une passe en
   * cas de santé dégradée. Mêmes règles omis/`null` que ci-dessus.
   */
  modifierSantePasse: (barrageId, numero, debitMaxActuel) =>
    apiClient.patch(`/barrage/${barrageId}/passes/${numero}`, {
      debit_max_actuel: debitMaxActuel,
    }),

  // --- Analyse & recommandations (RM-GEN-001 : validation opérateur obligatoire) ---

  /**
   * Calcule une PROPOSITION d'analyse (bilan de production, consignes
   * d'évacuateurs, recommandations classées). Ne modifie PAS l'état réel
   * du barrage tant qu'elle n'est pas validée. Enregistre aussi cote et
   * débit entrant comme nouvelles mesures capteurs (v0.8, RM-HYD-005).
   */
  analyserSituation: ({ barrageId = 1, coteActuelle, debitEntrant, puissanceDemande }) =>
    apiClient.post('/recommendations/analyser', {
      barrage_id: barrageId,
      cote_actuelle: coteActuelle,
      debit_entrant: debitEntrant,
      puissance_demande: puissanceDemande,
    }),

  /** Applique réellement la proposition (ouvertures de passes) et l'historise. */
  validerExploitation: (exploitationId) =>
    apiClient.post(`/recommendations/${exploitationId}/valider`),

  /** Refuse explicitement une proposition ; aucune action n'est appliquée. */
  rejeterExploitation: (exploitationId) =>
    apiClient.post(`/recommendations/${exploitationId}/rejeter`),

  // --- Alertes (RM-ALT-001 à 004) ---

  /** Alertes non acquittées (en cours), éventuellement filtrées par barrage. */
  listerAlertesActives: (barrageId) =>
    apiClient.get('/alertes/actives', { params: barrageId ? { barrage_id: barrageId } : {} }),

  /** RM-ALT-004 (v0.7) : historique complet des alertes, actives ou acquittées. */
  listerAlertesToutes: (barrageId, { acquittee, limit = 100 } = {}) =>
    apiClient.get('/alertes/', {
      params: { barrage_id: barrageId, acquittee, limit },
    }),

  /** Marque une alerte comme acquittée par l'exploitant/chef de quart. */
  acquitterAlerte: (alerteId) => apiClient.put(`/alertes/${alerteId}/acquitter`),

  // --- Capteurs & mesures (v0.8 : RM-SUP-002/003/004, RM-HYD-001/002/004) ---

  /** État courant des capteurs d'un barrage (dernière mesure, valide ou non). */
  listerCapteurs: (barrageId) => apiClient.get(`/capteurs/${barrageId}`),

  /** Historique des mesures d'un capteur (audit RM-SUP-003). */
  listerMesures: (capteurId, limit = 50) =>
    apiClient.get(`/capteurs/${capteurId}/mesures`, { params: { limit } }),

  /**
   * Ingère une mesure. Si la variation de cote calculée dépasse le seuil
   * de vitesse rapide (RM-HYD-004), une analyse complète est déclenchée
   * automatiquement côté backend (voir `analyse_declenchee` en réponse).
   */
  ingererMesure: (capteurId, valeur) =>
    apiClient.post(`/capteurs/${capteurId}/mesures`, { valeur }),

  // --- Historique & traçabilité (v0.7 : RM-HIS-001/002/004) ---

  /** RM-HIS-001 : historique des décisions (propositions, validées ou rejetées). */
  listerDecisions: ({ barrageId, validee, limit = 50 } = {}) =>
    apiClient.get('/historique/decisions', {
      params: { barrage_id: barrageId, validee, limit },
    }),

  /** RM-HIS-002 : historique des recommandations générées, y compris rejetées. */
  listerRecommandationsHistorique: ({ barrageId, exploitationId, limit = 50 } = {}) =>
    apiClient.get('/historique/recommandations', {
      params: { barrage_id: barrageId, exploitation_id: exploitationId, limit },
    }),

  /** RM-HIS-004 : journal des modifications de paramètres (groupes, passes...). */
  listerParametresHistorique: (limit = 50) =>
    apiClient.get('/historique/parametres', { params: { limit } }),

  // --- Simulation "What-If" persistée (v0.7 : RM-SIM-001/002/003/004) ---

  lancerSimulation: (parametres) => apiClient.post('/simulation/run', parametres),

  /** RM-HIS-003 : chaque simulation est conservée et consultable. */
  listerSimulations: (barrageId) =>
    apiClient.get('/simulation/', { params: barrageId ? { barrage_id: barrageId } : {} }),

  obtenirSimulation: (id) => apiClient.get(`/simulation/${id}`),

  /** RM-SIM-003 : plusieurs scénarios comparés simultanément (2 identifiants minimum). */
  comparerSimulations: (ids) =>
    apiClient.get('/simulation/comparer', { params: { ids: ids.join(',') } }),

  /** RM-SIM-004 : URL de téléchargement direct des résultats (CSV ou JSON). */
  urlExportSimulation: (id, format = 'csv') => `${API_BASE_URL}/simulation/${id}/export?format=${format}`,
};

export default HydroSimService;
