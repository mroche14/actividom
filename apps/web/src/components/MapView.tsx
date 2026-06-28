import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  createMapStyle,
  ensurePMTilesProtocol,
  DEFAULT_ZOOM,
  GUADELOUPE_CENTER,
  GUADELOUPE_MAX_BOUNDS,
  MIN_ZOOM,
} from "../lib/map.js";

/**
 * Carte MapLibre centrée sur la Guadeloupe, rendue à partir des tuiles
 * Protomaps stockées dans R2 (servies par le Worker via le protocole
 * `pmtiles://`, voir `lib/map.ts`). Plus de tuiles de démo : c'est la « carte
 * gratuite à vie » du projet.
 *
 * Les marqueurs de séances (couche `session-pins`) viendront en P5.3 ; ce
 * composant ne rend ici QUE le basemap.
 */
export function MapView() {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!container.current) return;

    // Le protocole `pmtiles://` doit être enregistré avant d'instancier la carte
    // (singleton — sûr même avec la double-invocation des effets en StrictMode).
    ensurePMTilesProtocol();

    const map = new maplibregl.Map({
      container: container.current,
      style: createMapStyle(),
      center: GUADELOUPE_CENTER,
      zoom: DEFAULT_ZOOM,
      minZoom: MIN_ZOOM,
      maxBounds: GUADELOUPE_MAX_BOUNDS,
      // Style Protomaps custom : la validation MapLibre rejetterait des couches
      // pourtant valides — on la coupe (le style vient d'une source de confiance).
      validateStyle: false,
      // On gère le resize nous-mêmes (le conteneur est en flux CSS, pas plein
      // écran) : `trackResize` global rate les redimensionnements du parent.
      trackResize: false,
      renderWorldCopies: false,
      dragRotate: false,
      maxPitch: 0,
    });

    map.addControl(new maplibregl.NavigationControl(), "top-right");
    map.addControl(
      new maplibregl.GeolocateControl({
        positionOptions: { enableHighAccuracy: true },
        trackUserLocation: true,
      }),
      "top-right",
    );

    // Resize manuel : suit la taille réelle du conteneur (cf. `trackResize:false`).
    const resizeObserver = new ResizeObserver(() => map.resize());
    resizeObserver.observe(container.current);

    return () => {
      resizeObserver.disconnect();
      map.remove();
    };
  }, []);

  return <div ref={container} className="map" />;
}
