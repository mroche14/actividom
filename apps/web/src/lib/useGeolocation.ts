import { useEffect, useState } from "react";
import type { Coord } from "@swe/shared";

/**
 * Récupère UNE fois la position du navigateur (pour calculer la distance aux
 * terrains). Renvoie `null` tant qu'on n'a pas de position — y compris si la
 * géoloc est absente ou refusée : la distance est alors masquée proprement par
 * les pages, jamais bloquante.
 */
export function useGeolocation(): Coord | null {
  const [position, setPosition] = useState<Coord | null>(null);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) return;
    let annule = false;
    navigator.geolocation.getCurrentPosition(
      (p) => {
        if (!annule) {
          setPosition({ lat: p.coords.latitude, lng: p.coords.longitude });
        }
      },
      () => {
        // Permission refusée / position indisponible : on reste à `null`.
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
    return () => {
      annule = true;
    };
  }, []);

  return position;
}
