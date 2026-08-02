import { useState, useEffect, useRef, useCallback } from 'react';
import { ControlRoomService } from '../services/api';

export const useTelemetry = () => {
  const [telemetry, setTelemetry] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const wsRef = useRef(null);

  // 1. Chargement initial de la télémétrie via l'API REST
  const fetchInitialData = useCallback(async () => {
    try {
      setLoading(true);
      const data = await ControlRoomService.getLiveTelemetry();
      setTelemetry(data);
      setError(null);
    } catch (err) {
      setError('Impossible de charger les données initiales du système.');
    } finally {
      setLoading(false);
    }
  }, []);

  // 2. Gestion du canal temps réel (WebSocket)
  useEffect(() => {
    fetchInitialData();

    const wsUrl = import.meta.env.VITE_WS_URL || 'ws://localhost:8000/ws/telemetry';
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      setIsConnected(true);
      console.log('🔗 WebSocket Salle de Contrôle : Connecté');
    };

    ws.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        // Fusionne les métriques en temps réel reçues avec l'état actuel
        setTelemetry((prevData) => ({
          ...prevData,
          ...payload,
        }));
      } catch (e) {
        console.error('Erreur lors du traitement du flux WebSocket', e);
      }
    };

    ws.onerror = (err) => {
      console.error('Erreur WebSocket:', err);
      setIsConnected(false);
    };

    ws.onclose = () => {
      setIsConnected(false);
      console.warn('⚠️ WebSocket Salle de Contrôle : Déconnecté');
    };

    // Nettoyage lors du démontage du composant
    return () => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.close();
      }
    };
  }, [fetchInitialData]);

  // Fonction permettant au composant de pousser localement une mise à jour immédiate (Optimistic Update)
  const updateLocalParameter = (paramKey, newValue) => {
    setTelemetry((prev) => {
      if (!prev || !prev.metrics) return prev;
      return {
        ...prev,
        metrics: {
          ...prev.metrics,
          [paramKey]: {
            ...prev.metrics[paramKey],
            value: newValue,
          },
        },
      };
    });
  };

  return { 
    telemetry, 
    loading, 
    error, 
    isConnected, 
    updateLocalParameter,
    refresh: fetchInitialData 
  };
};