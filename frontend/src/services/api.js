import axios from 'axios';

// URL de base adaptable via les variables d'environnement (.env)
const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000/api';

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 10000, // 10 secondes de timeout
});

// Intercepteur pour gérer globalement les erreurs HTTP
apiClient.interceptors.response.use(
  (response) => response.data,
  (error) => {
    console.error('API Error:', error.response?.data || error.message);
    return Promise.reject(error);
  }
);

export const ControlRoomService = {
  // --- TÉLÉMÉTRIE & ÉTAT DU SYSTÈME ---
  
  /** Récupère la dernière capture télémétrique */
  getLiveTelemetry: () => {
    return apiClient.get('/telemetry/live');
  },

  /** Envoie une modification manuelle de consigne (override d'un paramètre) */
  updateParameter: (paramKey, value) => {
    return apiClient.post('/telemetry/override', { parameter: paramKey, value });
  },

  // --- SYSTÈME D'AIDE À LA DÉCISION (SAD) ---
  
  /** Récupère les recommandations actives générées par l'IA / Moteur de règles */
  getRecommendations: () => {
    return apiClient.get('/recommendations');
  },

  /** Valide (APPROVE) ou rejette (REJECT) une recommandation */
  actionRecommendation: (id, action, operatorId = 'OP_CURRENT') => {
    return apiClient.post(`/recommendations/${id}/action`, {
      action,
      operator_id: operatorId,
      execution_timestamp: new Date().toISOString(),
    });
  },

  // --- SIMULATION & HISTORIQUE ---
  
  /** LANCE une simulation "What-If" avec des paramètres spécifiques */
  runSimulation: (simulationConfig) => {
    return apiClient.post('/simulation/run', simulationConfig);
  },

  /** Récupère les séries temporelles historiques pour les graphiques */
  getHistory: (range = '24h') => {
    return apiClient.get('/history', { params: { range } });
  },

  /** Télécharge le rapport d'incident ou d'exploitation */
  generateReport: () => {
    return apiClient.get('/reports/generate', { responseType: 'blob' });
  },
};