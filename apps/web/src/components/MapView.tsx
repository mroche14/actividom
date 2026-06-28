import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import type { Point } from "geojson";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  createMapStyle,
  ensurePMTilesProtocol,
  fitBoundsToSeances,
  seanceColorExpression,
  seanceRadiusExpression,
  seancesToGeoJSON,
  type SeanceFeatureProps,
  type SeanceMarker,
  DEFAULT_ZOOM,
  GUADELOUPE_CENTER,
  GUADELOUPE_MAX_BOUNDS,
  MIN_ZOOM,
  SEANCES_LAYER,
  SEANCES_SOURCE,
} from "../lib/map.js";

interface MapViewProps {
  /** Séances à afficher, géolocalisées (P5.3). Mock en attendant P6.2. */
  seances?: SeanceMarker[];
  /** Appelé au clic sur un pin de séance (sélection éventuelle côté page). */
  onSeanceSelect?: (id: string) => void;
  /**
   * Mode « carte de sélection » (P6.6, réglages d'alertes) : si fourni, un clic
   * SUR LA CARTE (hors pin de séance) remonte les coordonnées choisies comme
   * centre d'alerte, et un marqueur de centre suit ce point. Absent ⇒ la carte
   * garde son comportement de lecture seule (rétro-compatible P5.2/P5.3).
   */
  onPickCenter?: (centre: { lat: number; lng: number }) => void;
}

/**
 * Carte MapLibre centrée sur la Guadeloupe, rendue à partir des tuiles
 * Protomaps stockées dans R2 (servies par le Worker via le protocole
 * `pmtiles://`, voir `lib/map.ts`).
 *
 * En P5.3, la carte porte aussi une couche `session-pins` : un point par séance
 * (source GeoJSON `seances`, `promoteId:"id"`), coloré par statut, survolable et
 * cliquable (popup nom + date). La prop `seances` pilote la source de façon
 * réactive ; le câblage sur les vraies données (`GET /api/seances`) viendra en
 * P6.2.
 */
export function MapView({ seances = [], onSeanceSelect, onPickCenter }: MapViewProps) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  // Marqueur de centre (mode sélection) : posé/déplacé au clic, retiré au démontage.
  const centreMarkerRef = useRef<maplibregl.Marker | null>(null);
  // Dernières séances connues, lues par le handler `load` (qui peut se déclencher
  // après que la prop a changé) et par les mises à jour réactives.
  const seancesRef = useRef<SeanceMarker[]>(seances);
  // `onSeanceSelect` via ref : le handler `click` est posé une seule fois mais
  // doit toujours appeler le callback courant.
  const onSeanceSelectRef = useRef(onSeanceSelect);
  onSeanceSelectRef.current = onSeanceSelect;
  // Idem pour `onPickCenter` : le handler `click` global est posé une fois mais
  // appelle toujours le callback courant (et n'agit que s'il est défini).
  const onPickCenterRef = useRef(onPickCenter);
  onPickCenterRef.current = onPickCenter;

  // Montage : crée la carte une fois, pose la couche des séances au `load`.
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
    mapRef.current = map;

    map.addControl(new maplibregl.NavigationControl(), "top-right");
    map.addControl(
      new maplibregl.GeolocateControl({
        positionOptions: { enableHighAccuracy: true },
        trackUserLocation: true,
      }),
      "top-right",
    );

    // Popup unique réutilisée (clic sur un pin). Fermée au `map.remove()`.
    const popup = new maplibregl.Popup({
      closeButton: true,
      closeOnClick: true,
      offset: 12,
    });

    map.on("load", () => {
      // Source GeoJSON des séances. `promoteId:"id"` = identifiant de feature
      // promu depuis `properties.id` ⇒ requis pour `setFeatureState` (hover).
      map.addSource(SEANCES_SOURCE, {
        type: "geojson",
        data: seancesToGeoJSON(seancesRef.current),
        promoteId: "id",
      });

      map.addLayer({
        id: SEANCES_LAYER,
        type: "circle",
        source: SEANCES_SOURCE,
        paint: {
          "circle-radius": seanceRadiusExpression,
          "circle-color": seanceColorExpression,
          "circle-stroke-width": 2,
          "circle-stroke-color": "#ffffff",
          "circle-opacity": 0.95,
        },
      });

      // Survol : curseur + `feature-state.hover` (élargit le pin). On suit le
      // dernier id survolé pour l'éteindre quand le curseur change de pin.
      let hoveredId: string | number | undefined;
      const clearHover = () => {
        if (hoveredId !== undefined) {
          map.setFeatureState(
            { source: SEANCES_SOURCE, id: hoveredId },
            { hover: false },
          );
        }
        hoveredId = undefined;
      };
      map.on("mousemove", SEANCES_LAYER, (e) => {
        map.getCanvas().style.cursor = "pointer";
        const feature = e.features?.[0];
        if (!feature || feature.id == null) return;
        if (hoveredId !== feature.id) clearHover();
        hoveredId = feature.id;
        map.setFeatureState(
          { source: SEANCES_SOURCE, id: hoveredId },
          { hover: true },
        );
      });
      map.on("mouseleave", SEANCES_LAYER, () => {
        map.getCanvas().style.cursor = "";
        clearHover();
      });

      // Clic : popup (nom + date) + callback de sélection éventuel. Contenu posé
      // via DOM (`textContent`) — sûr vis-à-vis du HTML des noms de terrain.
      map.on("click", SEANCES_LAYER, (e) => {
        const feature = e.features?.[0];
        if (!feature) return;
        const props = feature.properties as SeanceFeatureProps;
        const [lng, lat] = (feature.geometry as Point).coordinates as [
          number,
          number,
        ];

        const el = document.createElement("div");
        el.className = "seance-popup";
        const titre = document.createElement("strong");
        titre.textContent = props.nom;
        const when = document.createElement("div");
        when.className = "seance-popup__when";
        when.textContent = new Date(Number(props.debut)).toLocaleString("fr-FR", {
          dateStyle: "medium",
          timeStyle: "short",
        });
        el.append(titre, when);

        popup.setLngLat([lng, lat]).setDOMContent(el).addTo(map);
        onSeanceSelectRef.current?.(props.id);
      });

      // Mode « carte de sélection » (P6.6) : clic SUR LA CARTE ⇒ on remonte le
      // centre choisi et on (re)pose le marqueur. On ignore les clics qui touchent
      // un pin de séance (gérés ci-dessus) pour ne pas confondre les deux gestes.
      map.on("click", (e) => {
        if (!onPickCenterRef.current) return;
        const surSeance = map.queryRenderedFeatures(e.point, {
          layers: [SEANCES_LAYER],
        });
        if (surSeance.length > 0) return;

        const { lat, lng } = e.lngLat;
        if (!centreMarkerRef.current) {
          // Marqueur de centre au ton de la marque (vert gazon, cf. DESIGN.md).
          centreMarkerRef.current = new maplibregl.Marker({ color: "#12a150" });
        }
        centreMarkerRef.current.setLngLat([lng, lat]).addTo(map);
        onPickCenterRef.current({ lat, lng });
      });

      // Cadre initial sur les séances présentes (preuve de géolocalisation).
      fitBoundsToSeances(map, seancesRef.current);
    });

    // Resize manuel : suit la taille réelle du conteneur (cf. `trackResize:false`).
    const resizeObserver = new ResizeObserver(() => map.resize());
    resizeObserver.observe(container.current);

    return () => {
      resizeObserver.disconnect();
      popup.remove();
      centreMarkerRef.current?.remove();
      centreMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Mise à jour réactive : la prop `seances` change ⇒ on rafraîchit la source et
  // on recadre. Si la source n'existe pas encore (style pas chargé), le handler
  // `load` la posera à partir de `seancesRef`.
  useEffect(() => {
    seancesRef.current = seances;
    const map = mapRef.current;
    if (!map) return;
    const source = map.getSource(SEANCES_SOURCE) as
      | maplibregl.GeoJSONSource
      | undefined;
    if (!source) return;
    source.setData(seancesToGeoJSON(seances));
    fitBoundsToSeances(map, seances);
  }, [seances]);

  return <div ref={container} className="map" />;
}
