import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

/**
 * Carte MapLibre centrée sur la Guadeloupe.
 *
 * Le style pointe ici sur les tuiles de démo MapLibre. En prod, remplacer par
 * un style Protomaps servi depuis Cloudflare R2 (carte gratuite à vie, voir
 * README › Carte). MapLibre sait aussi ancrer des modèles 3D au GPS — c'est là
 * que viendront les ballons/joueurs 3D des séances actives.
 */
const GUADELOUPE: [number, number] = [-61.55, 16.25];

export function MapView() {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!container.current) return;
    const map = new maplibregl.Map({
      container: container.current,
      style: "https://demotiles.maplibre.org/style.json",
      center: GUADELOUPE,
      zoom: 9,
    });
    map.addControl(new maplibregl.NavigationControl(), "top-right");
    return () => map.remove();
  }, []);

  return <div ref={container} className="map" />;
}
