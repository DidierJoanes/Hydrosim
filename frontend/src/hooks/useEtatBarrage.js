import { useState, useEffect, useCallback, useRef } from 'react';
import HydroSimService from '../services/api';

const INTERVALLE_RAFRAICHISSEMENT_MS = 10000;

/**
 * Interroge périodiquement GET /barrage/{id}/etat (le backend HydroSim
 * n'expose pas de WebSocket : la "temps réel" se fait par polling REST).
 */
export function useEtatBarrage(barrageId = 1) {
  const [etat, setEtat] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [derniereMaj, setDerniereMaj] = useState(null);
  const intervalRef = useRef(null);

  const rafraichir = useCallback(async () => {
    try {
      const data = await HydroSimService.obtenirEtatBarrage(barrageId);
      setEtat(data);
      setDerniereMaj(new Date());
      setError(null);
    } catch (err) {
      setError("Impossible de charger l'état du barrage.");
    } finally {
      setLoading(false);
    }
  }, [barrageId]);

  useEffect(() => {
    setLoading(true);
    rafraichir();
    intervalRef.current = setInterval(rafraichir, INTERVALLE_RAFRAICHISSEMENT_MS);
    return () => clearInterval(intervalRef.current);
  }, [rafraichir]);

  return { etat, loading, error, derniereMaj, rafraichir };
}
