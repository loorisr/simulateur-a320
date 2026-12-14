import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import type { SimState } from '../../core/bus';
import type { SimCommand } from '../../worker/protocol';
import { destinationPoint, distanceNm } from '../../core/geo';
import {
  AIRPORTS,
  NAVAIDS,
  findIls,
  findIlsByFreq,
  nearestAirport,
} from '../../navdata/database';

interface FlightMapProps {
  state: SimState;
  send: (cmd: SimCommand) => void;
  variant: 'full' | 'mini';
  onClose?: () => void;
  onExpand?: () => void;
}

type BaseMode = 'plan' | 'sat' | 'local';

const OSM_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const ESRI_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';

function altitudeColor(altFt: number): string {
  const t = Math.max(0, Math.min(1, altFt / 38000));
  const hue = 195 - 185 * t;
  return `hsl(${hue} 95% 62%)`;
}

function fmtLatLon(lat: number, lon: number, digits = 4): string {
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(digits)}°${ns}  ${Math.abs(lon).toFixed(digits)}°${ew}`;
}

export function FlightMap({ state, send, variant, onClose, onExpand }: FlightMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const stateRef = useRef(state);
  const sendRef = useRef(send);
  const [base, setBase] = useState<BaseMode>(variant === 'full' ? 'plan' : 'local');
  const [follow, setFollow] = useState(true);
  const [measureMode, setMeasureMode] = useState(false);
  const measureRef = useRef(false);
  const [online, setOnline] = useState(
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );

  const ownshipRef = useRef<L.Marker | null>(null);
  const trailRef = useRef<L.LayerGroup | null>(null);
  const routeRef = useRef<L.LayerGroup | null>(null);
  const ilsRef = useRef<L.LayerGroup | null>(null);
  const localRef = useRef<L.LayerGroup | null>(null);
  const tdRef = useRef<L.Marker | null>(null);
  const tileRef = useRef<L.TileLayer | null>(null);
  const lastTrailRef = useRef<{ lat: number; lon: number; time: number } | null>(null);
  const lastViewRef = useRef(0);
  const lastRouteKeyRef = useRef('');
  const tileErrorsRef = useRef(0);
  const measurePointsRef = useRef<L.LatLng[]>([]);
  const measureLayerRef = useRef<L.LayerGroup | null>(null);

  stateRef.current = state;
  sendRef.current = send;
  measureRef.current = measureMode;

  useEffect(() => {
    const onOnline = () => setOnline(navigator.onLine);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOnline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOnline);
    };
  }, []);

  useEffect(() => {
    if (!online) setBase('local');
  }, [online]);

  // Map creation (once per instance).
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const map = L.map(el, {
      zoomControl: false,
      attributionControl: false,
      minZoom: 3,
      maxZoom: 18,
    }).setView(
      [stateRef.current.lat, stateRef.current.lon],
      variant === 'full' ? 10 : 7,
    );
    mapRef.current = map;
    map.createPane('localPane').style.zIndex = '410';
    map.createPane('routePane').style.zIndex = '420';
    map.createPane('trailPane').style.zIndex = '430';
    map.createPane('ilsPane').style.zIndex = '440';
    localRef.current = L.layerGroup().addTo(map);
    routeRef.current = L.layerGroup().addTo(map);
    trailRef.current = L.layerGroup().addTo(map);
    ilsRef.current = L.layerGroup().addTo(map);
    measureLayerRef.current = L.layerGroup().addTo(map);

    const icon = L.divIcon({
      className: 'map-plane-icon',
      html: '<div class="map-plane-shape"><svg viewBox="0 0 32 32"><path d="M16 2 L20 14 L30 16 L20 18 L18 30 L14 30 L12 18 L2 16 L12 14 Z" fill="#ffd400" stroke="#0a1115" stroke-width="1.5"/></svg></div>',
      iconSize: [32, 32],
      iconAnchor: [16, 16],
    });
    ownshipRef.current = L.marker([stateRef.current.lat, stateRef.current.lon], {
      icon,
      interactive: false,
      keyboard: false,
    }).addTo(map);

    if (variant === 'full') {
      L.control.zoom({ position: 'bottomright' }).addTo(map);
      L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map);
    }

    const refreshLocal = () => {
      const local = localRef.current;
      if (!local) return;
      local.clearLayers();
      const zoom = map.getZoom();
      const bounds = map.getBounds().pad(0.08);
      for (const airport of AIRPORTS) {
        if (!bounds.contains([airport.lat, airport.lon])) continue;
        const marker = L.circleMarker([airport.lat, airport.lon], {
          pane: 'localPane',
          radius: zoom >= 9 ? 3.5 : 2.5,
          color: '#46d8ff',
          weight: 1,
          fillColor: '#46d8ff',
          fillOpacity: 0.15,
        }).addTo(local);
        marker.bindTooltip(airport.ident, {
          permanent: zoom >= 9 && variant === 'full',
          direction: 'right',
          className: 'map-tooltip',
        });
        if (zoom >= 10) {
          for (const rwy of airport.runways) {
            const far = destinationPoint(
              rwy.lat,
              rwy.lon,
              rwy.heading + 180,
              rwy.lengthFt / 6076.12,
            );
            L.polyline(
              [
                [rwy.lat, rwy.lon],
                [far.lat, far.lon],
              ],
              {
                pane: 'localPane',
                color: '#d8e7ee',
                weight: zoom >= 13 ? 3 : 1.5,
                opacity: 0.8,
              },
            ).addTo(local);
          }
        }
      }
      if (zoom >= 8) {
        for (const nav of NAVAIDS) {
          if (!nav.type.includes('VOR') || !bounds.contains([nav.lat, nav.lon])) continue;
          L.circleMarker([nav.lat, nav.lon], {
            pane: 'localPane',
            radius: 2,
            color: '#62ff7a',
            weight: 1,
            fillOpacity: 0.1,
          })
            .bindTooltip(`${nav.ident} ${nav.freqKhz / 1000}`, {
              direction: 'top',
              className: 'map-tooltip',
            })
            .addTo(local);
        }
      }
    };

    map.on('moveend zoomend', refreshLocal);
    refreshLocal();
    setTimeout(() => map.invalidateSize(), 50);

    map.on('dragstart', () => {
      if (variant === 'full') setFollow(false);
    });

    map.on('click', (event: L.LeafletMouseEvent) => {
      if (variant !== 'full') return;
      const clicked = event.latlng;
      if (measureRef.current) {
        const layer = measureLayerRef.current;
        if (!layer) return;
        measurePointsRef.current.push(clicked);
        if (measurePointsRef.current.length > 2) {
          measurePointsRef.current = [clicked];
          layer.clearLayers();
          return;
        }
        if (measurePointsRef.current.length === 2) {
          const [a, b] = measurePointsRef.current;
          const d = a.distanceTo(b) / 1852;
          L.polyline([a, b], {
            color: '#ffb020',
            weight: 2,
            dashArray: '5 5',
            pane: 'ilsPane',
          }).addTo(layer);
          L.marker([(a.lat + b.lat) / 2, (a.lng + b.lng) / 2], {
            icon: L.divIcon({
              className: 'map-measure-label',
              html: `${d.toFixed(1)} NM`,
              iconSize: [80, 20],
            }),
          }).addTo(layer);
        }
        return;
      }

      const popup = document.createElement('div');
      popup.className = 'map-popup';
      const title = document.createElement('strong');
      title.textContent = 'Map point';
      const coord = document.createElement('div');
      coord.textContent = fmtLatLon(clicked.lat, clicked.lng);
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'DIRECT TO';
      button.onclick = () => {
        sendRef.current({
          type: 'mcdu',
          action: 'directToPoint',
          lat: clicked.lat,
          lon: clicked.lng,
        });
        map.closePopup();
      };
      popup.append(title, coord, button);
      L.popup({ closeButton: true, className: 'map-popup-wrap' })
        .setLatLng(clicked)
        .setContent(popup)
        .openOn(map);
    });

    return () => {
      map.remove();
      mapRef.current = null;
      ownshipRef.current = null;
      trailRef.current = null;
      routeRef.current = null;
      ilsRef.current = null;
      localRef.current = null;
      tdRef.current = null;
      measureLayerRef.current = null;
      lastRouteKeyRef.current = '';
      lastTrailRef.current = null;
    };
    // The map is created once; updates go through the following effects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variant]);

  // Basemap.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileRef.current) {
      map.removeLayer(tileRef.current);
      tileRef.current = null;
    }
    if (base === 'local' || !online) return;
    const layer = L.tileLayer(base === 'plan' ? OSM_URL : ESRI_URL, {
      maxZoom: 18,
      opacity: 1,
      attribution: base === 'plan' ? '© OpenStreetMap' : '© Esri',
    });
    tileErrorsRef.current = 0;
    layer.on('tileerror', () => {
      tileErrorsRef.current += 1;
      if (tileErrorsRef.current >= 5) setBase('local');
    });
    layer.addTo(map);
    tileRef.current = layer;
  }, [base, online]);

  // Aircraft tracking, trail and info.
  useEffect(() => {
    const map = mapRef.current;
    const marker = ownshipRef.current;
    if (!map || !marker) return;
    marker.setLatLng([state.lat, state.lon]);
    const planeEl = marker.getElement()?.querySelector('.map-plane-shape') as HTMLElement | null;
    if (planeEl) planeEl.style.transform = `rotate(${state.hdgMagDeg}deg)`;

    const trail = trailRef.current;
    const last = lastTrailRef.current;
    const reset =
      !last ||
      state.time < last.time - 5 ||
      distanceNm(last.lat, last.lon, state.lat, state.lon) > 50;
    if (trail && variant === 'full') {
      if (reset) {
        trail.clearLayers();
        lastTrailRef.current = { lat: state.lat, lon: state.lon, time: state.time };
      } else if (
        state.time - last.time > 2 &&
        distanceNm(last.lat, last.lon, state.lat, state.lon) > 0.08
      ) {
        L.polyline(
          [
            [last.lat, last.lon],
            [state.lat, state.lon],
          ],
          {
            pane: 'trailPane',
            color: altitudeColor(state.altFt),
            weight: 2.5,
            opacity: 0.8,
          },
        ).addTo(trail);
        // Keep the map fast on long flights: drop the oldest segment past 2000.
        const segments = trail.getLayers();
        if (segments.length > 2000) trail.removeLayer(segments[0]);
        lastTrailRef.current = { lat: state.lat, lon: state.lon, time: state.time };
      }
    }

    if (follow && variant === 'full' && state.time - lastViewRef.current > 1) {
      map.setView([state.lat, state.lon], map.getZoom(), { animate: false });
      lastViewRef.current = state.time;
    }
    if (variant === 'mini' && state.time - lastViewRef.current > 4) {
      map.setView([state.lat, state.lon], 7, { animate: false });
      lastViewRef.current = state.time;
    }
  }, [state, follow, variant]);

  // Route, ILS, T/D.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const plan = state.flightPlan;
    const routeKey = [
      plan.origin,
      plan.destination,
      plan.activeLeg,
      plan.arrivalRunway,
      plan.legs.map((l) => `${l.ident}:${l.lat.toFixed(3)}:${l.lon.toFixed(3)}`).join(','),
      state.tdLat?.toFixed(3),
      state.tdLon?.toFixed(3),
      state.radio.ilsFreq,
    ].join('|');
    if (routeKey === lastRouteKeyRef.current) return;
    lastRouteKeyRef.current = routeKey;

    const route = routeRef.current;
    const ilsLayer = ilsRef.current;
    if (route) route.clearLayers();
    if (ilsLayer) ilsLayer.clearLayers();
    if (tdRef.current) {
      tdRef.current.remove();
      tdRef.current = null;
    }

    if (route) {
      for (let i = 0; i < plan.legs.length - 1; i += 1) {
        const a = plan.legs[i];
        const b = plan.legs[i + 1];
        const active = i === plan.activeLeg - 1;
        L.polyline(
          [
            [a.lat, a.lon],
            [b.lat, b.lon],
          ],
          {
            pane: 'routePane',
            color: '#ff4df0',
            weight: active ? 4 : 2,
            dashArray: active ? undefined : '6 5',
            opacity: active ? 1 : 0.65,
          },
        ).addTo(route);
      }
      plan.legs.forEach((leg, i) => {
        const active = i === plan.activeLeg;
        L.circleMarker([leg.lat, leg.lon], {
          pane: 'routePane',
          radius: active ? 5 : 3,
          color: '#ff4df0',
          weight: 1.5,
          fillColor: active ? '#ff4df0' : '#0a1115',
          fillOpacity: active ? 0.9 : 0.8,
        })
          .bindTooltip(`${leg.ident}${active ? ' · ACTIVE' : ''}`, {
            direction: 'right',
            className: 'map-tooltip',
          })
          .addTo(route);
      });
    }

    const ils =
      (plan.arrivalRunway ? findIls(plan.destination, plan.arrivalRunway) : undefined) ??
      findIlsByFreq(state.radio.ilsFreq, state.lat, state.lon);
    if (ils && ilsLayer) {
      const before = destinationPoint(ils.lat, ils.lon, ils.courseTrue + 180, 12);
      const after = destinationPoint(ils.lat, ils.lon, ils.courseTrue, 1.6);
      L.polyline(
        [
          [before.lat, before.lon],
          [ils.lat, ils.lon],
        ],
        {
          pane: 'ilsPane',
          color: '#46d8ff',
          weight: 1.5,
          dashArray: '7 5',
          opacity: 0.9,
        },
      )
        .bindTooltip(`ILS ${ils.airport}/${ils.runway}`, {
          permanent: variant === 'full',
          direction: 'top',
          className: 'map-tooltip',
        })
        .addTo(ilsLayer);
      L.polyline(
        [
          [ils.lat, ils.lon],
          [after.lat, after.lon],
        ],
        { pane: 'ilsPane', color: '#ffffff', weight: 3, opacity: 0.9 },
      ).addTo(ilsLayer);
    }

    if (state.tdLat != null && state.tdLon != null) {
      tdRef.current = L.marker([state.tdLat, state.tdLon], {
        icon: L.divIcon({
          className: 'map-td-icon',
          html: '<div class="map-td-label">T/D</div>',
          iconSize: [34, 18],
          iconAnchor: [17, 9],
        }),
        interactive: false,
      }).addTo(map);
    }
  }, [state, variant]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (follow) {
      map.setView([stateRef.current.lat, stateRef.current.lon], map.getZoom(), {
        animate: false,
      });
    }
  }, [follow]);

  useEffect(() => {
    if (variant === 'full' && !measureMode && measureLayerRef.current) {
      measureLayerRef.current.clearLayers();
      measurePointsRef.current = [];
    }
  }, [measureMode, variant]);

  const near = nearestAirport(state.lat, state.lon, 80);
  const label = `${fmtLatLon(state.lat, state.lon, 3)} · ${Math.round(state.altFt)} ft · ${Math.round(
    state.hdgMagDeg,
  )
    .toString()
    .padStart(3, '0')}° · GS ${Math.round(state.gsKt)} kt · wind ${Math.round(
    state.windDirDeg,
  )}°/${Math.round(state.windKt)}`;

  return (
    <div className={`flight-map ${variant} ${base === 'local' ? 'local-base' : ''}`}>
      <div ref={containerRef} className="flight-map-canvas" />

      {variant === 'full' ? (
        <>
          <div className="map-topbar">
            <div className="map-title">
              <span>MAP</span>
              <small>{base === 'local' || !online ? 'LOCAL BASEMAP' : 'ONLINE BASEMAPS'}</small>
            </div>
            <div className="map-controls">
              <button type="button" className={base === 'plan' ? 'is-on' : ''} onClick={() => setBase('plan')} disabled={!online}>
                PLAN
              </button>
              <button type="button" className={base === 'sat' ? 'is-on' : ''} onClick={() => setBase('sat')} disabled={!online}>
                SAT
              </button>
              <button type="button" className={base === 'local' ? 'is-on' : ''} onClick={() => setBase('local')}>
                LOCAL
              </button>
              <span className="map-sep" />
              <button type="button" className={follow ? 'is-on' : ''} onClick={() => setFollow((v) => !v)}>
                FOLLOW
              </button>
              <button type="button" className={measureMode ? 'is-on' : ''} onClick={() => setMeasureMode((v) => !v)}>
                MEASURE
              </button>
              <button type="button" onClick={onClose}>
                BACK TO COCKPIT (V)
              </button>
            </div>
          </div>

          <div className="map-info">
            <strong>SIM 320</strong>
            <span>{fmtLatLon(state.lat, state.lon, 4)}</span>
            <span>ALT {Math.round(state.altFt)} ft · GS {Math.round(state.gsKt)} kt</span>
            <span>HDG {Math.round(state.hdgMagDeg).toString().padStart(3, '0')}° · WIND {Math.round(state.windDirDeg)}°/{Math.round(state.windKt)}</span>
            <span>NEAREST {near ? `${near.airport.ident} · ${near.distNm.toFixed(1)} NM` : '---'}</span>
            {measureMode && <span className="map-hint">Click two points to measure.</span>}
          </div>

          <div className="map-attribution">
            {base === 'plan' && online ? '© OpenStreetMap contributors' : ''}
            {base === 'sat' && online ? '© Esri World Imagery' : ''}
            {base === 'local' || !online ? 'Local basemap — OurAirports data' : ''}
          </div>
        </>
      ) : (
        <>
          <button type="button" className="map-mini-open" onClick={onExpand}>
            MAP
          </button>
          <div className="map-mini-readout">{label}</div>
        </>
      )}
    </div>
  );
}
