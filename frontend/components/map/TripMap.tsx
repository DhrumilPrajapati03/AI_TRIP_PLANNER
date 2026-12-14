"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LngLatBounds, Map as MapLibre, Marker, setWorkerUrl, type GeoJSONSource, type SkySpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { BedDouble, Bike, Box, Bus, Car, Crosshair, Globe2, Landmark, Map as MapIcon, MapPin, Minus, Plane, Plus, UtensilsCrossed } from "lucide-react";
import { CATEGORY_META, dayLabels, formatDuration, legPath, shortName, stopColor, type Category, type TripMap as TripMapData } from "@/lib/tripMap";
import type { Theme } from "@/lib/theme";

setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

const STYLES = { light: "https://tiles.openfreemap.org/styles/liberty", dark: "https://tiles.openfreemap.org/styles/dark" };
// Atmosphere glow on the zoomed-out globe, fading out at city zoom.
const ATMOSPHERE: SkySpecification["atmosphere-blend"] = ["interpolate", ["linear"], ["zoom"], 0, 1, 5, 1, 8, 0];
const WORLD = { center: [78.9, 20.6] as [number, number], zoom: 1.6 };
const ICONS: Record<Category, typeof Landmark> = { hotel: BedDouble, attraction: Landmark, restaurant: UtensilsCrossed, activity: Bike, transport: Bus };
const SKY = {
  dark: { "sky-color": "#0a1440", "horizon-color": "#1e3a8a", "fog-color": "#0a1440", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.4 },
  light: { "sky-color": "#dbe7ff", "horizon-color": "#ffffff", "fog-color": "#eef3ff", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.4 },
};

const CONTROL = "flex size-8 items-center justify-center rounded-full bg-white/80 text-slate-700 shadow-lg backdrop-blur transition hover:bg-white dark:bg-slate-900/80 dark:text-slate-200 dark:hover:bg-slate-800";

type Projection = "globe" | "mercator";
type Props = {
  data: TripMapData | null;
  theme: Theme;
  visible: Set<Category>;
  selected: number | null;
  onSelect: (index: number | null) => void;
  /** A stop picked from the legend; the key changes on every pick so the same stop can be revisited. */
  focusStop: { index: number; key: number } | null;
  /** The drawer covers the bottom of the map; keep focused places above it. */
  drawerOpen: boolean;
  /** A demo on the product page: no controls, and page scrolling passes through the map. */
  showcase?: boolean;
};

function webglAvailable() {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch { return false; }
}

const reducedMotion = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

function addRouteLayers(map: MapLibre) {
  map.addSource("trip-routes", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  const color: ["get", string] = ["get", "color"];
  map.addLayer({ id: "trip-routes-glow", type: "line", source: "trip-routes", layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": color, "line-width": 12, "line-blur": 8, "line-opacity": 0.35 } });
  map.addLayer({ id: "trip-routes-casing", type: "line", source: "trip-routes", filter: ["==", ["get", "mode"], "drive"],
    layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ffffff", "line-width": 7, "line-opacity": 0.9 } });
  map.addLayer({ id: "trip-routes-drive", type: "line", source: "trip-routes", filter: ["==", ["get", "mode"], "drive"],
    layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": color, "line-width": 4.5 } });
  map.addLayer({ id: "trip-routes-direct", type: "line", source: "trip-routes", filter: ["==", ["get", "mode"], "direct"],
    layout: { "line-cap": "round" }, paint: { "line-color": color, "line-width": 3, "line-dasharray": [2, 1.5] } });
}

export default function TripMap({ data, theme, visible, selected, onSelect, focusStop, drawerOpen, showcase = false }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const [ready, setReady] = useState(false);
  // Bumped on every style load: a theme switch replaces the style, so routes must be re-added.
  const [styleVersion, setStyleVersion] = useState(0);
  // Rendered only in the browser (next/dynamic with ssr: false), so the check is safe here.
  const [failed] = useState(() => !webglAvailable());
  const [projection, setProjection] = useState<Projection>("globe");
  const [cursor, setCursor] = useState<{ lng: number; lat: number } | null>(null);
  // One detached element per marker; React fills them through portals, MapLibre positions them.
  const placeEls = useMemo(() => (data?.places ?? []).map(() => document.createElement("div")), [data]);
  const stopEls = useMemo(() => (data?.stops ?? []).map(() => document.createElement("div")), [data]);
  const legEls = useMemo(() => (data?.legs ?? []).map(() => document.createElement("div")), [data]);
  const labels = useMemo(() => dayLabels(data?.stops ?? []), [data]);
  const themeRef = useRef(theme);
  const projectionRef = useRef<Projection>("globe");
  const onSelectRef = useRef(onSelect);
  const hasDataRef = useRef(Boolean(data));
  const showcaseRef = useRef(showcase);
  const unframedRef = useRef(false);
  const frameRef = useRef<(animate?: boolean) => void>(() => {});
  useEffect(() => { themeRef.current = theme; projectionRef.current = projection; onSelectRef.current = onSelect; hasDataRef.current = Boolean(data); });

  // Create the map once, arriving from deep space onto the globe.
  useEffect(() => {
    if (!container.current || failed) return;
    const intro = !reducedMotion();
    const map = new MapLibre({ container: container.current, style: STYLES[themeRef.current], center: WORLD.center,
      zoom: intro ? 0.9 : WORLD.zoom, attributionControl: { compact: true }, maxPitch: 60,
      cooperativeGestures: showcaseRef.current });
    mapRef.current = map;
    map.on("style.load", () => {
      map.setProjection({ type: projectionRef.current });
      map.setSky({ ...SKY[themeRef.current], "atmosphere-blend": ATMOSPHERE });
      addRouteLayers(map);
      setReady(true);
      setStyleVersion((v) => v + 1);
    });
    // Start the arrival at once: MapLibre's "load" waits for every first tile, and on a slow network it
    // would fire after a route had arrived and fly the camera back out to the world.
    if (intro && !hasDataRef.current) map.easeTo({ ...WORLD, duration: 2400, easing: (t) => 1 - (1 - t) ** 3 });
    map.on("mousemove", (e) => setCursor({ lng: e.lngLat.lng, lat: e.lngLat.lat }));
    map.on("mouseout", () => setCursor(null));
    map.on("click", () => onSelectRef.current(null));
    const observer = new ResizeObserver(() => {
      map.resize();
      // A plan that arrived while the map was hidden (the mobile Chat tab) is framed once it is shown.
      if (unframedRef.current) frameRef.current(false);
    });
    observer.observe(container.current);
    return () => { observer.disconnect(); map.remove(); mapRef.current = null; };
  }, [failed]);

  // The theme swaps the base map; the style.load handler restores sky, projection and route layers.
  const shownTheme = useRef(theme);
  useEffect(() => {
    if (!ready || shownTheme.current === theme) return;
    shownTheme.current = theme;
    mapRef.current?.setStyle(STYLES[theme], { diff: false });
  }, [theme, ready]);

  useEffect(() => {
    if (ready) mapRef.current?.setProjection({ type: projection });
  }, [projection, ready]);

  // The whole route: roads where the planner found them, arcs for flights and ferries.
  useEffect(() => {
    const source = ready ? mapRef.current?.getSource<GeoJSONSource>("trip-routes") : undefined;
    if (!source) return;
    const stops = data?.stops ?? [];
    source.setData({ type: "FeatureCollection", features: stops.slice(1).map((_, i) => ({
      type: "Feature", properties: { color: stopColor(i + 1), mode: data!.legs[i]?.mode ?? "direct" },
      geometry: { type: "LineString", coordinates: legPath(data!, i) },
    })) });
  }, [data, ready, styleVersion]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !data) return;
    const markers = [
      ...data.places.map((p, i) => new Marker({ element: placeEls[i], anchor: "center" }).setLngLat([p.lon, p.lat])),
      ...data.stops.map((s, i) => new Marker({ element: stopEls[i], anchor: "bottom" }).setLngLat([s.lon, s.lat])),
      ...data.stops.slice(1).map((_, i) => {
        const path = legPath(data, i);
        return new Marker({ element: legEls[i], anchor: "center" }).setLngLat(path[Math.floor(path.length / 2)]);
      }),
    ];
    markers.forEach((m) => m.addTo(map));
    return () => markers.forEach((m) => m.remove());
  }, [data, ready, placeEls, stopEls, legEls]);

  // Fly to the whole trip whenever a new plan arrives.
  const bounds = useMemo(() => {
    if (!data) return null;
    const points: [number, number][] = [...data.stops, ...data.places].map((p) => [p.lon, p.lat]);
    data.legs.forEach((leg) => points.push(...leg.path));
    if (!points.length) return null;
    const box = new LngLatBounds();
    points.forEach((p) => box.extend(p));
    return box;
  }, [data]);

  const frame = (animate = true) => {
    const map = mapRef.current;
    if (!map) return;
    const duration = animate && !reducedMotion() ? 2800 : 0;
    map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 }); // flyTo to a place may have left a drawer offset
    const { clientWidth: width, clientHeight: height } = map.getContainer();
    // A hidden map has no size: fitting into it yields NaN coordinates. Try again when it is shown.
    unframedRef.current = width < 120 || height < 120;
    if (unframedRef.current) return;
    if (!bounds) { map.flyTo({ ...WORLD, duration }); return; }
    // Keep the route clear of the overlays: title card (top left), trip overview (right, large screens), legend (bottom).
    const overview = !showcase && window.innerWidth >= 1024 && width > 520;
    const vertical = Math.min(150, height / 4);
    // The showcase has the question across the top and the trip summary at the bottom left.
    const padding = showcase
      ? { top: Math.min(140, height / 4), bottom: Math.min(170, height / 3.5), left: Math.min(60, width / 8), right: Math.min(60, width / 8) }
      : { top: vertical, bottom: vertical, left: Math.min(70, width / 8), right: overview ? 240 : Math.min(60, width / 6) };
    const camera = map.cameraForBounds(bounds, { padding, maxZoom: 12 });
    if (!camera || !Number.isFinite(camera.zoom ?? NaN)) return;
    map.fitBounds(bounds, { padding, maxZoom: 12, duration, essential: true, curve: 1.6 });
  };
  useEffect(() => { frameRef.current = frame; });

  useEffect(() => { if (ready) frame(); }, [bounds, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // Slow idle spin on the empty globe, stopped by any interaction.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || data || reducedMotion()) return;
    let stopped = false;
    const spin = () => {
      if (stopped || map.isMoving() || projection !== "globe") return;
      const center = map.getCenter();
      map.easeTo({ center: [center.lng - 30, center.lat], duration: 30000, easing: (t) => t });
    };
    const stop = () => { stopped = true; map.stop(); };
    const resume = () => { stopped = false; setTimeout(spin, 3000); };
    map.on("moveend", spin);
    map.on("mousedown", stop); map.on("touchstart", stop); map.on("wheel", stop);
    map.on("mouseup", resume); map.on("touchend", resume);
    const first = setTimeout(spin, 2600); // after the arrival animation
    return () => {
      stopped = true; clearTimeout(first);
      map.off("moveend", spin); map.off("mousedown", stop); map.off("touchstart", stop); map.off("wheel", stop);
      map.off("mouseup", resume); map.off("touchend", resume);
    };
  }, [ready, data, projection]);

  // Fly to a place picked from the drawer or a marker.
  useEffect(() => {
    const place = selected !== null ? data?.places[selected] : undefined;
    const map = mapRef.current;
    if (!place || !map) return;
    const bottom = drawerOpen ? map.getContainer().clientHeight * 0.55 : 0;
    map.flyTo({ center: [place.lon, place.lat], zoom: Math.max(map.getZoom(), 14), padding: { top: 0, left: 0, right: 0, bottom },
      duration: reducedMotion() ? 0 : 1400, essential: true });
  }, [selected, data]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fly to a stop picked from the legend.
  useEffect(() => {
    const stop = focusStop ? data?.stops[focusStop.index] : undefined;
    const map = mapRef.current;
    if (!stop || !map) return;
    map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
    map.flyTo({ center: [stop.lon, stop.lat], zoom: 11.5, duration: reducedMotion() ? 0 : 1800, essential: true });
  }, [focusStop]); // eslint-disable-line react-hooks/exhaustive-deps

  if (failed) {
    return <div className="grid h-full place-items-center p-8 text-center text-sm text-slate-500">The map needs WebGL, which this browser has turned off. Your plan is still in the chat.</div>;
  }

  return (
    <div className="trip-map isolate absolute inset-0">
      {/* MapLibre's CSS makes its container position: relative, so size it explicitly. */}
      <div ref={container} className="isolate h-full w-full" aria-label="Trip map" role="region" />

      {data && placeEls.map((el, i) => {
        const place = data.places[i];
        if (!place) return null;
        const meta = CATEGORY_META[place.category];
        const Icon = ICONS[place.category];
        const isSelected = selected === i;
        return createPortal(
          <div data-selected={isSelected} className={`group relative ${visible.has(place.category) ? "" : "hidden"}`}>
            <button type="button" aria-label={`${place.name}, ${meta.label}`} aria-pressed={isSelected}
              onClick={(e) => { e.stopPropagation(); onSelect(isSelected ? null : i); }}
              className={`flex items-center justify-center rounded-full shadow-lg ring-2 ring-white/90 transition-all duration-300 dark:ring-slate-950/80 ${meta.color} ${meta.text} ${isSelected ? `size-11 ring-4 ${meta.ring} shadow-[0_0_24px_6px_rgba(251,191,36,0.45)]` : "size-7 hover:scale-110"}`}>
              <Icon className={isSelected ? "size-5" : "size-3.5"} />
            </button>
            <div className={`pointer-events-none absolute bottom-full left-1/2 mb-2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-slate-900/90 px-2.5 py-1.5 text-left text-white shadow-xl backdrop-blur transition-opacity dark:bg-white/95 dark:text-slate-900 ${isSelected ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}>
              <span className="block max-w-56 truncate text-xs font-semibold">{place.name}</span>
              <span className="block max-w-56 truncate text-[10px] opacity-70">{[meta.label, place.area].filter(Boolean).join(" · ")}</span>
            </div>
          </div>, el, `place-${i}`);
      })}

      {data && stopEls.map((el, i) => data.stops[i] && createPortal(
        <div className="pin-drop flex flex-col items-center" style={{ animationDelay: `${600 + i * 220}ms` }}>
          <span className="flex items-center gap-1.5 rounded-full bg-white py-0.5 pr-2.5 pl-0.5 text-[11px] font-semibold text-slate-900 shadow-lg dark:bg-slate-900 dark:text-white" title={data.stops[i].name}>
            <span className="flex size-5 items-center justify-center rounded-full text-[10px] font-bold text-white" style={{ background: stopColor(i) }}>{i + 1}</span>
            {shortName(data.stops[i].name)}
            <span className="font-normal text-slate-500 dark:text-slate-400">{labels[i]}</span>
          </span>
          <span className="mt-1 size-3 rounded-full ring-4 ring-white/80 dark:ring-slate-900/80" style={{ background: stopColor(i) }} />
        </div>, el, `stop-${i}`))}

      {data && legEls.map((el, i) => {
        const leg = data.legs[i];
        if (!leg || leg.km === null) return null;
        const drive = leg.mode === "drive";
        const Icon = drive ? Car : Plane;
        return createPortal(
          <span className="pin-drop flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] leading-tight font-medium whitespace-nowrap text-white shadow-lg"
            style={{ background: stopColor(i + 1), animationDelay: `${900 + i * 220}ms` }} title={drive ? "Driving time without traffic" : "No road route: fly or take a ferry"}>
            <Icon className="size-3.5" />
            <span>{drive && formatDuration(leg.minutes) ? <><b>{formatDuration(leg.minutes)}</b><br /></> : null}{Math.round(leg.km)} km</span>
          </span>, el, `leg-${i}`);
      })}

      {!showcase && <>
      {/* Cursor coordinates, bottom left */}
      <div className="pointer-events-none absolute bottom-4 left-4 hidden font-mono text-[11px] leading-relaxed text-slate-500 xl:block dark:text-slate-400" aria-hidden>
        {cursor ? <>X: {cursor.lng.toFixed(6)}<br />Y: {cursor.lat.toFixed(6)}</> : <>X: —<br />Y: —</>}
      </div>

      {/* Projection and zoom controls, bottom right */}
      <div className="absolute right-4 bottom-10 flex flex-col items-end gap-3">
        <div className="flex rounded-full bg-white/80 p-1 shadow-lg backdrop-blur dark:bg-slate-900/80" role="group" aria-label="Map projection">
          {([["globe", "3D", Globe2], ["mercator", "2D", MapIcon]] as const).map(([value, label, Icon]) => (
            <button key={value} type="button" aria-pressed={projection === value} onClick={() => setProjection(value)}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${projection === value ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900" : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"}`}>
              <Icon className="size-3.5" />{label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => mapRef.current?.zoomIn()} className={CONTROL}><Plus className="size-4" /></button>
          <button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => mapRef.current?.zoomOut()} className={CONTROL}><Minus className="size-4" /></button>
          <button type="button" aria-label={data ? "Fit trip" : "Reset view"} title={data ? "Fit trip" : "Reset view"} onClick={() => frame()} className={CONTROL}>
            {data ? <Crosshair className="size-4" /> : <Box className="size-4" />}
          </button>
        </div>
      </div>
      </>}

      {!ready && <div className="pointer-events-none absolute inset-0 grid place-items-center"><MapPin className="size-6 animate-pulse text-slate-400" /></div>}
    </div>
  );
}
