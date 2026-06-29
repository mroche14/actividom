import { useEffect, useState } from "react";
import { Geolocation } from "@capacitor/geolocation";
import type { Coord } from "@actividom/shared";

/**
 * Récupère UNE fois la position de l'appareil (pour calculer la distance aux
 * terrains). Passe par le plugin **Capacitor Geolocation** (`@capacitor/geolocation`),
 * qui fonctionne à l'identique en WEB (s'appuie sur `navigator.geolocation`) et
 * en NATIF (coquille Android, où il déclenche au besoin la demande de permission
 * runtime ACCESS_*_LOCATION). Renvoie `null` tant qu'on n'a pas de position — y
 * compris si la géoloc est absente ou refusée : la distance est alors masquée
 * proprement par les pages, jamais bloquante.
 */
export function useGeolocation(): Coord | null {
  const [position, setPosition] = useState<Coord | null>(null);

  useEffect(() => {
    let annule = false;
    Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 8000 })
      .then((p) => {
        if (!annule) {
          setPosition({ lat: p.coords.latitude, lng: p.coords.longitude });
        }
      })
      .catch(() => {
        // Permission refusée / position indisponible / plugin sans capteur : on
        // reste à `null`.
      });
    return () => {
      annule = true;
    };
  }, []);

  return position;
}
