import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import type { Point } from "geojson";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  createMapStyle,
  ensurePMTilesProtocol,
  fitBoundsToSeances,
  seanceActiveFilter,
  seanceColorExpression,
  seanceHaloOpacityExpression,
  seanceHaloRadiusExpression,
  seanceRadiusExpression,
  seancesToGeoJSON,
  type SeanceFeatureProps,
  type SeanceMarker,
  DEFAULT_ZOOM,
  GUADELOUPE_CENTER,
  GUADELOUPE_MAX_BOUNDS,
  MIN_ZOOM,
  SEANCES_HALO_LAYER,
  SEANCES_LAYER,
  SEANCES_PULSE_LAYER,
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

// --- Pulsation « radar » des séances actives (P11.5) ----------------------
// Anneau animé par `requestAnimationFrame` : le rayon croît et l'opacité décroît
// en dent de scie. Démarré seulement s'il y a une séance active (et hors
// `prefers-reduced-motion`), coupé sinon — pas de repaint MapLibre inutile.
const PULSE_PERIODE = 1800; // ms d'un cycle complet
const PULSE_RAYON_BASE = 9; // px (≈ rayon du pin actif)
const PULSE_RAYON_CROISSANCE = 26; // px gagnés en fin de cycle
const PULSE_OPACITE_MAX = 0.45;

/** Vrai si l'utilisateur a demandé à réduire les animations. */
function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
  );
}

/**
 * Construit le ballon de foot en CSS-3D (sphère ombrée + motif + ombre portée)
 * posé au-dessus d'une séance active. `aria-hidden` (purement décoratif) et
 * `pointer-events:none` (les clics traversent jusqu'au pin). Le flottement et la
 * rotation sont en CSS (donc neutralisés par `prefers-reduced-motion` global).
 */
function creerBallon(): HTMLElement {
  const el = document.createElement("div");
  // IMPORTANT : MapLibre pose son transform de positionnement EN INLINE sur cet
  // élément racine — on ne doit donc PAS y animer `transform` (sinon le ballon
  // se décroche du pin). Le flottement vit sur un wrapper interne.
  el.className = "ballon";
  el.setAttribute("aria-hidden", "true");
  const flotte = document.createElement("div");
  flotte.className = "ballon__flotte";
  const sphere = document.createElement("div");
  sphere.className = "ballon__sphere";
  flotte.append(sphere);
  const ombre = document.createElement("div");
  ombre.className = "ballon__ombre";
  el.append(flotte, ombre);
  return el;
}

/**
 * Synchronise les marqueurs « ballon » avec les séances actives : crée ceux qui
 * manquent, déplace ceux qui existent, retire ceux dont la séance n'est plus
 * active. Les marqueurs sont mémorisés par id pour un démontage sans fuite.
 */
function syncBallonMarkers(
  map: maplibregl.Map,
  seances: SeanceMarker[],
  markers: Map<string, maplibregl.Marker>,
): void {
  const actives = new Map(
    seances.filter((s) => s.statut === "active").map((s) => [s.id, s] as const),
  );
  // Retire les ballons des séances qui ne sont plus actives / ont disparu.
  for (const [id, marker] of markers) {
    if (!actives.has(id)) {
      marker.remove();
      markers.delete(id);
    }
  }
  // Crée ou repositionne les ballons des séances actives.
  for (const [id, s] of actives) {
    const existant = markers.get(id);
    if (existant) {
      existant.setLngLat([s.lng, s.lat]);
    } else {
      const marker = new maplibregl.Marker({
        element: creerBallon(),
        anchor: "bottom",
        // Décale le ballon au-dessus du pin (il « flotte » sur le marqueur).
        offset: [0, -14],
      })
        .setLngLat([s.lng, s.lat])
        .addTo(map);
      markers.set(id, marker);
    }
  }
}

/**
 * Carte MapLibre centrée sur la Guadeloupe, rendue à partir des tuiles
 * Protomaps stockées dans R2 (servies par le Worker via le protocole
 * `pmtiles://`, voir `lib/map.ts`).
 *
 * Depuis P5.3, la carte porte une couche `session-pins` : un point par séance
 * (source GeoJSON `seances`, `promoteId:"id"`), coloré par statut, survolable et
 * cliquable (popup nom + date). En P11.5 le rendu est soigné : un **halo** diffus
 * sous chaque pin, un **anneau « radar » pulsant** sur les séances actives, et un
 * **ballon de foot en CSS-3D** flottant au-dessus de chaque séance active. La
 * prop `seances` pilote tout cela de façon réactive ; le câblage sur les vraies
 * données (`GET /api/seances`) est branché côté page.
 */
export function MapView({ seances = [], onSeanceSelect, onPickCenter }: MapViewProps) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  // Marqueur de centre (mode sélection) : posé/déplacé au clic, retiré au démontage.
  const centreMarkerRef = useRef<maplibregl.Marker | null>(null);
  // Ballons de foot (CSS-3D) des séances actives, indexés par id de séance.
  const ballMarkersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  // Identifiant du `requestAnimationFrame` de la pulsation (null = à l'arrêt).
  const pulseRafRef = useRef<number | null>(null);
  // Contrôle start/stop de la pulsation, posé au `load` (closure sur la carte).
  const pulseControlRef = useRef<{ start: () => void; stop: () => void } | null>(
    null,
  );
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

  // Applique les effets « actifs » (ballons + pulsation) en fonction des séances :
  // appelé au `load` puis à chaque changement de prop `seances`. Suppose les
  // couches en place (gardé par l'appelant) ; sans effet sous reduced-motion pour
  // la pulsation, mais le ballon reste affiché (animations CSS figées).
  const appliquerEffets = (map: maplibregl.Map, liste: SeanceMarker[]) => {
    syncBallonMarkers(map, liste, ballMarkersRef.current);
    const ctrl = pulseControlRef.current;
    if (!ctrl) return;
    if (!prefersReducedMotion() && liste.some((s) => s.statut === "active")) {
      ctrl.start();
    } else {
      ctrl.stop();
    }
  };

  // Montage : crée la carte une fois, pose les couches des séances au `load`.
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

      // Halo diffus sous chaque pin (identité + lisibilité sur la carte).
      map.addLayer({
        id: SEANCES_HALO_LAYER,
        type: "circle",
        source: SEANCES_SOURCE,
        paint: {
          "circle-radius": seanceHaloRadiusExpression,
          "circle-color": seanceColorExpression,
          "circle-opacity": seanceHaloOpacityExpression,
          "circle-blur": 0.6,
        },
      });

      // Anneau « radar » pulsant, séances actives seulement. Invisible au départ
      // (opacité 0) : c'est le `requestAnimationFrame` qui l'anime quand il y a
      // au moins une séance active et hors `prefers-reduced-motion`.
      map.addLayer({
        id: SEANCES_PULSE_LAYER,
        type: "circle",
        source: SEANCES_SOURCE,
        filter: seanceActiveFilter,
        paint: {
          "circle-radius": PULSE_RAYON_BASE,
          "circle-color": seanceColorExpression,
          "circle-opacity": 0,
        },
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

      // Pulsation : boucle RAF qui module rayon + opacité de l'anneau. On la
      // démarre/coupe selon la présence de séances actives (cf. `appliquerEffets`).
      const start = () => {
        if (pulseRafRef.current != null) return;
        const tick = (t: number) => {
          const phase = (t % PULSE_PERIODE) / PULSE_PERIODE; // 0 → 1 en dent de scie
          map.setPaintProperty(
            SEANCES_PULSE_LAYER,
            "circle-radius",
            PULSE_RAYON_BASE + phase * PULSE_RAYON_CROISSANCE,
          );
          map.setPaintProperty(
            SEANCES_PULSE_LAYER,
            "circle-opacity",
            PULSE_OPACITE_MAX * (1 - phase),
          );
          pulseRafRef.current = requestAnimationFrame(tick);
        };
        pulseRafRef.current = requestAnimationFrame(tick);
      };
      const stop = () => {
        if (pulseRafRef.current != null) {
          cancelAnimationFrame(pulseRafRef.current);
          pulseRafRef.current = null;
        }
        if (map.getLayer(SEANCES_PULSE_LAYER)) {
          map.setPaintProperty(SEANCES_PULSE_LAYER, "circle-opacity", 0);
        }
      };
      pulseControlRef.current = { start, stop };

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
      // Ballons + pulsation des séances actives connues au chargement.
      appliquerEffets(map, seancesRef.current);
    });

    // Resize manuel : suit la taille réelle du conteneur (cf. `trackResize:false`).
    const resizeObserver = new ResizeObserver(() => map.resize());
    resizeObserver.observe(container.current);

    return () => {
      resizeObserver.disconnect();
      // Coupe la pulsation (RAF) et retire les ballons : aucune fuite de RAF/marqueur.
      if (pulseRafRef.current != null) {
        cancelAnimationFrame(pulseRafRef.current);
        pulseRafRef.current = null;
      }
      pulseControlRef.current = null;
      for (const marker of ballMarkersRef.current.values()) marker.remove();
      ballMarkersRef.current.clear();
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
    // Met à jour ballons + pulsation pour refléter les nouvelles séances.
    appliquerEffets(map, seances);
  }, [seances]);

  return <div ref={container} className="map" />;
}
