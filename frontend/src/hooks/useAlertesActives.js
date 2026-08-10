import { useState, useEffect, useCallback, useRef } from 'react';
import HydroSimService from '../services/api';

const INTERVALLE_RAFRAICHISSEMENT_MS = 10000;

/** RM-ALT-001/003 : alertes non acquittées, rafraîchies périodiquement. */
export function useAlertesActives(barrageId) {
  const [alertes, setAlertes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const intervalRef = useRef(null);

  const rafraichir = useCallback(async () => {
    try {
      const data = await HydroSimService.listerAlertesActives(barrageId);
      setAlertes(data);
      setError(null);
    } catch (err) {
      setError('Impossible de charger les alertes actives.');
    } finally {
      setLoading(false);
    }
  }, [barrageId]);

  useEffect(() => {
    rafraichir();
    intervalRef.current = setInterval(rafraichir, INTERVALLE_RAFRAICHISSEMENT_MS);
    return () => clearInterval(intervalRef.current);
  }, [rafraichir]);

  const acquitter = useCallback(
    async (alerteId) => {
      await HydroSimService.acquitterAlerte(alerteId);
      setAlertes((prev) => prev.filter((a) => a.id !== alerteId));
    },
    []
  );

  return { alertes, loading, error, rafraichir, acquitter };
}
