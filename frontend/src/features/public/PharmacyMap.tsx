import { AdvancedMarker, APIProvider, Map, Pin, useMap } from "@vis.gl/react-google-maps";
import { MapPinOff } from "lucide-react";
import { useEffect } from "react";
import type { Pharmacy } from "@/api/types";
import { env } from "@/lib/env";

export interface MapPoint {
  lat: number;
  lng: number;
}

interface PharmacyMapProps {
  pharmacies: Pharmacy[];
  here: MapPoint | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

const INDIA = { lat: 22.5, lng: 79 };
const PARTNER = "#147058";
const GOOGLE = "#3f51b0";

export default function PharmacyMap({ pharmacies, here, selectedId, onSelect }: PharmacyMapProps) {
  if (!env.GOOGLE_MAPS_API_KEY) {
    return (
      <div className="bg-surface-muted text-muted flex size-full flex-col items-center justify-center gap-2 p-6 text-center">
        <MapPinOff className="size-8" aria-hidden />
        <p className="text-body text-text font-semibold">The map isn't set up yet</p>
        <p className="text-small">
          Add VITE_GOOGLE_MAPS_API_KEY to frontend/.env.local to show Google Maps.
        </p>
      </div>
    );
  }

  return (
    <APIProvider apiKey={env.GOOGLE_MAPS_API_KEY}>
      <Map
        mapId={env.GOOGLE_MAPS_MAP_ID}
        defaultCenter={INDIA}
        defaultZoom={5}
        gestureHandling="cooperative"
        streetViewControl={false}
        mapTypeControl={false}
        className="size-full"
      >
        {here && (
          <AdvancedMarker position={here} title="You are here" zIndex={20}>
            <span className="block size-4 rounded-full border-[3px] border-white bg-blue-600 shadow-md" />
          </AdvancedMarker>
        )}
        {pharmacies.map((p) => {
          const selected = p.id === selectedId;
          const colour = p.source === "partner" ? PARTNER : GOOGLE;
          return (
            <AdvancedMarker
              key={p.id}
              position={{ lat: p.latitude, lng: p.longitude }}
              title={p.name}
              zIndex={selected ? 10 : 1}
              onClick={() => onSelect(p.id)}
            >
              <Pin
                background={colour}
                borderColor="#ffffff"
                glyphColor="#ffffff"
                scale={selected ? 1.4 : 1}
              />
            </AdvancedMarker>
          );
        })}
        <FitView pharmacies={pharmacies} here={here} selectedId={selectedId} />
      </Map>
    </APIProvider>
  );
}

function FitView({ pharmacies, here, selectedId }: Omit<PharmacyMapProps, "onSelect">) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;
    const selected = pharmacies.find((p) => p.id === selectedId);
    if (selected) {
      map.panTo({ lat: selected.latitude, lng: selected.longitude });
      map.setZoom(16);
      return;
    }
    const points = pharmacies.map((p) => ({ lat: p.latitude, lng: p.longitude }));
    if (here) points.push(here);
    if (points.length === 1) {
      map.setCenter(points[0]);
      map.setZoom(15);
    }
    if (points.length > 1) {
      const lats = points.map((p) => p.lat);
      const lngs = points.map((p) => p.lng);
      map.fitBounds(
        {
          north: Math.max(...lats),
          south: Math.min(...lats),
          east: Math.max(...lngs),
          west: Math.min(...lngs),
        },
        48,
      );
    }
  }, [map, pharmacies, here, selectedId]);

  return null;
}
