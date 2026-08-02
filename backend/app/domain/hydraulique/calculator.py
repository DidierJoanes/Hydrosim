class MoteurCalculHydraulique:
    @staticmethod
    def calculer_vitesse_variation_cote(cote_actuelle: float, cote_precedente: float, delta_temps_minutes: float) -> float:
        """
        Calcule ΔCote/Δt en m/h
        """
        if delta_temps_minutes <= 0:
            return 0.0
        delta_cote = cote_actuelle - cote_precedente
        return (delta_cote / delta_temps_minutes) * 60.0

    @staticmethod
    def calculer_bilan_debit(debit_entrant: float, debit_turbine: float, debit_evacue: float) -> float:
        """
        Retourne la variation nette de volume instantanée (m³/s)
        """
        return debit_entrant - (debit_turbine + debit_evacue)