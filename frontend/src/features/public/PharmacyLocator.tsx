import {
  ExternalLink,
  LocateFixed,
  MapPin,
  Phone,
  SearchX,
  ShoppingBag,
  Star,
  Store,
} from "lucide-react";
import { lazy, Suspense, useMemo, useState } from "react";
import { Link } from "react-router";
import type { Pharmacy, PharmacyList } from "@/api/types";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonClass } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { SearchBox, Select } from "@/components/ui/Input";
import { Reveal } from "@/components/ui/Reveal";
import { useApi } from "@/hooks/useApi";
import { useDebounced } from "@/hooks/useDebounced";
import { cn } from "@/lib/cn";
import { formatINR } from "@/lib/format";
import type { MapPoint } from "./PharmacyMap";

const PharmacyMap = lazy(() => import("./PharmacyMap"));

const FILTERS = [
  { key: "openNow", label: "Open now" },
  { key: "partners", label: "Order online" },
] as const;

type FilterKey = (typeof FILTERS)[number]["key"];

const RADIUS_OPTIONS = [
  { value: "3", label: "Within 3 km" },
  { value: "5", label: "Within 5 km" },
  { value: "10", label: "Within 10 km" },
];

const LOCATION_ERRORS: Record<number, string> = {
  1: "Location access is blocked. Allow it in your browser, or search by area or pincode instead.",
  2: "We couldn't find your location. Try again, or search by area or pincode.",
  3: "Finding your location took too long. Try again, or search by area or pincode.",
};

function matches(pharmacy: Pharmacy, text: string, filters: Record<FilterKey, boolean>) {
  if (filters.openNow && !pharmacy.open_now) return false;
  if (filters.partners && pharmacy.source !== "partner") return false;
  return !text || `${pharmacy.name} ${pharmacy.address}`.toLowerCase().includes(text.toLowerCase());
}

export function PharmacyLocator() {
  const [here, setHere] = useState<MapPoint | null>(null);
  const [query, setQuery] = useState("");
  const [radius, setRadius] = useState("5");
  const [filters, setFilters] = useState<Record<FilterKey, boolean>>({
    openNow: false,
    partners: false,
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState("");
  const text = useDebounced(query, 400).trim();

  const nearby = useApi<PharmacyList>(here ? "/pharmacies/nearby" : null, {
    lat: here?.lat,
    lng: here?.lng,
    radius_km: radius,
  });
  const search = useApi<PharmacyList>(here ? null : "/pharmacies", { q: text });

  const active = here ? nearby : search;
  const source = active.data?.items;
  const pharmacies = useMemo(
    () => (source ?? []).filter((p) => matches(p, here ? text : "", filters)),
    [source, here, text, filters],
  );

  function locate() {
    if (!navigator.geolocation) {
      setLocationError(
        "This browser can't share your location. Search by area or pincode instead.",
      );
      return;
    }
    setLocating(true);
    setLocationError("");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setHere({
          lat: Number(position.coords.latitude.toFixed(3)),
          lng: Number(position.coords.longitude.toFixed(3)),
        });
        setSelectedId(null);
        setLocating(false);
      },
      (error) => {
        setLocationError(LOCATION_ERRORS[error.code] ?? LOCATION_ERRORS[2]);
        setLocating(false);
      },
      { timeout: 10_000, maximumAge: 300_000 },
    );
  }

  const prompt = !here && !text;

  return (
    <section id="pharmacies" aria-labelledby="pharmacies-heading" className="scroll-mt-16 py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-8">
        <Reveal>
          <p className="text-small text-primary font-semibold tracking-wide uppercase">
            Pharmacy locator
          </p>
          <h2 id="pharmacies-heading" className="text-h1 text-text mt-1">
            Find a pharmacy near you
          </h2>
          <p className="text-body-lg text-muted mt-2 max-w-2xl">
            Live results from Google Maps: see chemists around you, whether they're open right now,
            and their ratings. AarogyaHub partner pharmacies also deliver medicines to your door.
          </p>
        </Reveal>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Button onClick={locate} loading={locating}>
            <LocateFixed aria-hidden /> Use my location
          </Button>
          {here && (
            <>
              <Select
                aria-label="Distance"
                value={radius}
                onChange={setRadius}
                options={RADIUS_OPTIONS}
                className="w-40"
              />
              <Button
                variant="ghost"
                onClick={() => {
                  setHere(null);
                  setSelectedId(null);
                }}
              >
                Search an area instead
              </Button>
            </>
          )}
          <SearchBox value={query} onChange={setQuery} placeholder="Search area, city or pincode" />
        </div>

        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Filters">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={filters[f.key]}
              onClick={() => setFilters((all) => ({ ...all, [f.key]: !all[f.key] }))}
              className={cn(
                "text-small rounded-full border px-3.5 py-1.5 font-medium transition-colors",
                filters[f.key]
                  ? "border-primary bg-primary text-on-primary"
                  : "border-border-strong bg-surface text-muted hover:border-primary hover:text-primary",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>

        {locationError && (
          <p role="alert" className="bg-danger-soft text-small mt-4 rounded-lg p-3">
            {locationError}
          </p>
        )}
        {active.data && !active.data.live && (
          <p className="bg-warning-soft text-small mt-4 rounded-lg p-3">
            Live results from Google aren't available right now, so you're only seeing AarogyaHub
            partner pharmacies.
          </p>
        )}

        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[2fr_3fr]">
          <div>
            {active.error ? (
              <ErrorMessage error={active.error} onRetry={active.reload} />
            ) : !source ? (
              <ul aria-label="Loading pharmacies" className="flex flex-col gap-3">
                {[1, 2, 3].map((n) => (
                  <li key={n} className="bg-surface-muted h-32 animate-pulse rounded-xl" />
                ))}
              </ul>
            ) : pharmacies.length === 0 ? (
              <Card className="flex flex-col items-center gap-2 p-8 text-center">
                <SearchX className="text-subtle size-8" aria-hidden />
                <p className="text-body font-semibold">
                  {prompt ? "Where should we look?" : "No pharmacies found"}
                </p>
                <p className="text-small text-muted">
                  {prompt
                    ? "Use your location, or search an area like “Sector 17 Chandigarh”."
                    : here
                      ? "Try a bigger distance or turn off a filter."
                      : "Try another area or pincode, or turn off a filter."}
                </p>
              </Card>
            ) : (
              <>
                <p className="text-small text-muted mb-3">
                  {pharmacies.length} {pharmacies.length === 1 ? "pharmacy" : "pharmacies"}
                  {here
                    ? ` within ${radius} km of you`
                    : text
                      ? ` for “${text}”`
                      : " partnered with AarogyaHub"}
                </p>
                <ul
                  aria-label="Pharmacies"
                  className="flex max-h-[520px] flex-col gap-3 overflow-y-auto pr-1"
                >
                  {pharmacies.map((p) => (
                    <PharmacyCard
                      key={p.id}
                      pharmacy={p}
                      selected={p.id === selectedId}
                      onSelect={() => setSelectedId(p.id)}
                    />
                  ))}
                </ul>
              </>
            )}
          </div>

          <div className="border-border shadow-1 isolate h-[360px] overflow-hidden rounded-xl border lg:h-[560px]">
            <Suspense fallback={<div className="bg-surface-muted size-full animate-pulse" />}>
              <PharmacyMap
                pharmacies={pharmacies}
                here={here}
                selectedId={selectedId}
                onSelect={setSelectedId}
              />
            </Suspense>
          </div>
        </div>
      </div>
    </section>
  );
}

function StatusBadge({ pharmacy }: { pharmacy: Pharmacy }) {
  if (pharmacy.open_now === true) return <Badge tone="success">Open now</Badge>;
  if (pharmacy.open_now === false) return <Badge tone="danger">Closed now</Badge>;
  return <Badge tone="neutral">Hours not listed</Badge>;
}

function PharmacyCard({
  pharmacy,
  selected,
  onSelect,
}: {
  pharmacy: Pharmacy;
  selected: boolean;
  onSelect: () => void;
}) {
  const shopLink = `/medicines?pharmacy=${pharmacy.partner_id}&name=${encodeURIComponent(pharmacy.name)}`;

  return (
    <li>
      <Card
        className={cn(
          "flex flex-col gap-3 p-4 transition-colors",
          selected && "border-primary ring-primary/15 ring-4",
        )}
      >
        <div className="flex items-start gap-3">
          <span className="bg-primary-soft text-primary flex size-10 shrink-0 items-center justify-center rounded-lg">
            <Store className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-body font-semibold">{pharmacy.name}</h3>
            <p className="text-small text-muted">{pharmacy.address}</p>
            {pharmacy.hours && <p className="text-caption text-subtle">Today: {pharmacy.hours}</p>}
          </div>
          {pharmacy.distance_km !== null && (
            <span className="text-small text-text shrink-0 font-semibold">
              {pharmacy.distance_km < 0.1 ? "Under 100 m" : `${pharmacy.distance_km} km`}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge pharmacy={pharmacy} />
          {pharmacy.rating !== null && (
            <span className="text-small inline-flex items-center gap-1 font-medium">
              <Star className="fill-haldi-400 text-haldi-400 size-3.5" aria-hidden />
              {pharmacy.rating.toFixed(1)}
              {pharmacy.rating_count !== null && (
                <span className="text-muted">({pharmacy.rating_count})</span>
              )}
            </span>
          )}
          {pharmacy.source === "partner" && (
            <Badge tone="info">
              Delivers · {pharmacy.delivery_fee ? formatINR(pharmacy.delivery_fee) : "free"}
            </Badge>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={onSelect}
            aria-label={`Show ${pharmacy.name} on the map`}
          >
            <MapPin aria-hidden /> Show on map
          </Button>
          {pharmacy.phone && (
            <a
              href={`tel:${pharmacy.phone.replace(/\s/g, "")}`}
              className={buttonClass("outline", "sm")}
            >
              <Phone aria-hidden /> Call
            </a>
          )}
          <a
            href={pharmacy.maps_url}
            target="_blank"
            rel="noreferrer"
            className={buttonClass("outline", "sm")}
            aria-label={`Open ${pharmacy.name} in Google Maps`}
          >
            <ExternalLink aria-hidden /> Google Maps
          </a>
          {pharmacy.source === "partner" && (
            <Link to={shopLink} className={buttonClass("primary", "sm")}>
              <ShoppingBag aria-hidden /> Order medicines
            </Link>
          )}
        </div>
      </Card>
    </li>
  );
}
