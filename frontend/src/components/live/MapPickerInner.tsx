"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo } from "react";
import { Circle, MapContainer, Marker, Polygon, TileLayer, Tooltip, ZoomControl, useMap, useMapEvents } from "react-leaflet";
import type { Cell } from "@/lib/live-types";
import { useLang } from "@/lib/i18n";

export interface MapPickerProps {
  center: { lat: number; lng: number };
  pin: { lat: number; lng: number } | null;
  onPick: (p: { lat: number; lng: number }) => void;
  cells?: Cell[];
  selected?: Set<string>;
  onToggleCell?: (h3: string) => void;
  radiusKm?: number;
  zoom?: number;
}

const pinIcon = L.divIcon({
  className: "mohalla-pin",
  iconSize: [44, 52],
  iconAnchor: [22, 48],
  html: `<div style="position:relative;width:44px;height:52px;display:grid;place-items:start center">
    <span class="animate-pulse-ring" style="position:absolute;left:12px;top:36px;width:20px;height:12px;border-radius:9999px;background:#00baf2;opacity:.35"></span>
    <svg width="34" height="44" viewBox="0 0 34 44" style="filter:drop-shadow(0 6px 10px rgba(0,46,110,.35))">
      <path d="M17 43C17 43 32 27.6 32 16.5C32 7.9 25.3 1 17 1S2 7.9 2 16.5C2 27.6 17 43 17 43Z" fill="#002E6E" stroke="white" stroke-width="2"/>
      <circle cx="17" cy="16.5" r="6" fill="#22C6FF"/>
    </svg>
  </div>`,
});

function Clicks({ onPick }: { onPick: MapPickerProps["onPick"] }) {
  useMapEvents({ click: (e) => onPick({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

function Follow({ pin, zoom }: { pin: MapPickerProps["pin"]; zoom: number }) {
  const map = useMap();
  useEffect(() => {
    if (pin) map.flyTo([pin.lat, pin.lng], Math.max(map.getZoom(), zoom), { duration: 0.6 });
  }, [pin, map, zoom]);
  return null;
}

export default function MapPickerInner({ center, pin, onPick, cells, selected, onToggleCell, radiusKm, zoom = 15 }: MapPickerProps) {
  const { tx } = useLang();
  const start = useMemo(() => (pin ? [pin.lat, pin.lng] : [center.lat, center.lng]) as [number, number], []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <MapContainer center={start} zoom={zoom} zoomControl={false} scrollWheelZoom className="h-full w-full" aria-label="Map: tap to drop a pin">
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        maxZoom={19}
        className="mohalla-tiles"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      />
      <ZoomControl position="bottomright" />
      <Clicks onPick={onPick} />
      <Follow pin={pin} zoom={zoom} />
      {pin && radiusKm ? (
        <Circle center={[pin.lat, pin.lng]} radius={radiusKm * 1000} pathOptions={{ color: "#00baf2", weight: 1, dashArray: "4 6", fillOpacity: 0.04 }} interactive={false} />
      ) : null}
      {cells?.map((c) => {
        const on = selected?.has(c.h3) ?? true;
        return (
          <Polygon
            key={c.h3}
            positions={c.boundary}
            eventHandlers={onToggleCell ? { click: (e) => { L.DomEvent.stopPropagation(e); onToggleCell(c.h3); } } : undefined}
            pathOptions={{
              color: on ? "#0A6BD6" : "#8790a2",
              weight: on ? 1.6 : 1,
              dashArray: on ? undefined : "3 5",
              fillColor: on ? "#22C6FF" : "#8790a2",
              fillOpacity: on ? 0.26 : 0.05,
            }}
          >
            <Tooltip className="mohalla-tip" direction="top" sticky>
              <div className="min-w-[130px]">
                <div className="font-mono text-[10.5px] text-ink-3">{c.h3}</div>
                <div className="mt-0.5 text-ink-2">{c.merchants} Mohalla {c.merchants === 1 ? tx("shop", "दुकान") : tx("shops", "दुकानें")}</div>
                <div className="mt-0.5 font-medium">{on ? tx("Covered · tap to remove", "शामिल · हटाने के लिए tap करें") : tx("Tap to add", "जोड़ने के लिए tap करें")}</div>
              </div>
            </Tooltip>
          </Polygon>
        );
      })}
      {pin && (
        <Marker
          position={[pin.lat, pin.lng]}
          icon={pinIcon}
          zIndexOffset={1000}
          draggable
          autoPan
          title={tx("Drag to move", "खिसकाने के लिए drag करें")}
          eventHandlers={{
            dragend: (e) => {
              const p = (e.target as L.Marker).getLatLng();
              onPick({ lat: p.lat, lng: p.lng });
            },
          }}
        />
      )}
    </MapContainer>
  );
}
