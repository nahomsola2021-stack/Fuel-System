import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { chanceLabelsByLang, fuelLabelsByLang, t } from "../i18n";
import type { Lang } from "../i18n";
import logo from '../assets/logo.png';

import "leaflet/dist/leaflet.css";
import { MapContainer, Marker, TileLayer } from "react-leaflet";
import L from "leaflet";

// Leaflet marker icons
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

type FuelTypeCode = "diesel" | "kerosene" | "petrol";
const FUEL_TYPES: { code: FuelTypeCode; label: string }[] = [
  { code: "diesel", label: "Diesel" },
  { code: "kerosene", label: "Kerosene" },
  { code: "petrol", label: "Petrol" },
];

type StationRow = {
  id: string;
  name: string;
  lat: number;
  lng: number;
};

type Result = {
  stationId: string;
  stationName: string;
  distanceKm: number;

  etaMin: number;
  queueWaitMin: number;

  availableLiters: number;
  burnRate: number;

  carsInQueue: number;
  serviceRate: number;

  chancePercent: number;

  lat: number;
  lng: number;
};

function toRad(deg: number) {
  return (deg * Math.PI) / 180;
}

// Haversine distance (km)
function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number) {
  const R = 6371;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);

  const lat1 = toRad(aLat);
  const lat2 = toRad(bLat);

  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);

  return 2 * R * Math.asin(Math.sqrt(x));
}

// erf approximation
function erf(x: number) {
  const sign = x >= 0 ? 1 : -1;
  const absX = Math.abs(x);

  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;

  const p = 0.3275911;
  const t = 1 / (1 + p * absX);

  const y =
    1 -
    (((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t) *
      Math.exp(-absX * absX);

  return sign * y;
}

function normalCdf(z: number) {
  return 0.5 * (1 + erf(z / Math.sqrt(2)));
}

function chanceBucket(lang: Lang, chancePercent: number) {
  if (chancePercent >= 80) {
    return { label: chanceLabelsByLang[lang].high, variant: "success" as const };
  }
  if (chancePercent >= 40) {
    return { label: chanceLabelsByLang[lang].medium, variant: "warning" as const };
  }
  return { label: chanceLabelsByLang[lang].low, variant: "danger" as const };
}

/** Poor network gating (only extremely slow AFTER delay) */
type NetMode = "checking" | "ok" | "offline" | "poor";

function isOnline(): boolean {
  return typeof navigator !== "undefined" ? navigator.onLine : true;
}
function getEffectiveType(): string | undefined {
  return (navigator as any)?.connection?.effectiveType as string | undefined;
}
function isReallyPoorNetwork(): boolean {
  const eff = getEffectiveType();
  // Only treat 2g/slow-2g as "poor" so we don't block normal "connected" users
  return eff === "2g" || eff === "slow-2g";
}

function OfflinePage({
  mode,
  onRetry,
}: {
  mode: Exclude<NetMode, "checking" | "ok">;
  onRetry: () => void;
}) {
  const title = mode === "offline" ? "No internet connection" : "Connection is too slow";
  const body =
    mode === "offline"
      ? "Please check your network and try again."
      : "Please switch to a stronger network (Wi‑Fi/LTE) for the app to work properly.";

  return (
    <div className="min-vh-100 d-flex align-items-center justify-content-center bg-white">
      <div className="container px-3">
        <div className="alert alert-warning border-0 shadow-sm rounded-4 p-4 mb-0">
          <div className="fw-bold fs-4 text-dark mb-2">{title}</div>
          <div className="text-secondary mb-3">{body}</div>

          <div className="d-flex flex-column flex-sm-row gap-2 align-items-sm-center">
            <button className="btn btn-primary rounded-4 fw-bold" onClick={onRetry} type="button">
              Try again
            </button>
            <span className="text-secondary small">
              Tip: turn on mobile data / switch Wi‑Fi.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function PublicHome() {
  const [lang, setLang] = useState<Lang>(() => {
    const saved =
      typeof window !== "undefined" ? localStorage.getItem("lang") : null;
    return (saved === "it" || saved === "en" ? saved : "en") as Lang;
  });

  useEffect(() => {
    localStorage.setItem("lang", lang);
  }, [lang]);

  const fuelLabels = useMemo(() => fuelLabelsByLang[lang], [lang]);

  // Bright glass style
  const glassStyle: React.CSSProperties = {
    background: "rgba(255,255,255,0.72)",
    border: "1px solid rgba(13,110,253,0.12)",
    backdropFilter: "blur(10px)",
    WebkitBackdropFilter: "blur(10px)",
    borderRadius: 16,
  };

  const inputStyle: React.CSSProperties = { borderRadius: 12 };

  /** Network mode gate */
  const [netMode, setNetMode] = useState<NetMode>("checking");
  const poorTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const clearTimer = () => {
      if (poorTimerRef.current) {
        window.clearTimeout(poorTimerRef.current);
        poorTimerRef.current = null;
      }
    };

    const decide = () => {
      clearTimer();

      if (!isOnline()) {
        setNetMode("offline");
        return;
      }

      if (isReallyPoorNetwork()) {
        setNetMode("checking");
        poorTimerRef.current = window.setTimeout(() => {
          if (!isOnline()) return setNetMode("offline");
          if (isReallyPoorNetwork()) setNetMode("poor");
          else setNetMode("ok");
        }, 2500);
        return;
      }

      setNetMode("ok");
    };

    decide();
    window.addEventListener("online", decide);
    window.addEventListener("offline", () => setNetMode("offline"));

    const conn = (navigator as any)?.connection;
    const onConnChange = () => decide();
    conn?.addEventListener?.("change", onConnChange);

    return () => {
      window.removeEventListener("online", decide);
      window.removeEventListener("offline", () => setNetMode("offline"));
      conn?.removeEventListener?.("change", onConnChange);
      clearTimer();
    };
  }, []);

  // If blocked
  if (netMode === "offline") {
    return <OfflinePage mode="offline" onRetry={() => window.location.reload()} />;
  }
  if (netMode === "poor") {
    return <OfflinePage mode="poor" onRetry={() => window.location.reload()} />;
  }

  // Map icons
  const userLocationIcon = useMemo(() => {
    return L.divIcon({
      className: "",
      html: `
        <div style="
          width:28px;height:28px;
          display:flex;align-items:center;justify-content:center;
          border-radius:999px;
          background:#0d6efd;
          color:white;
          box-shadow:0 6px 18px rgba(0,0,0,0.25);
          font-size:14px;
          font-weight:800;
        ">📍</div>
      `,
      iconSize: [28, 28],
      iconAnchor: [14, 28],
    });
  }, []);

  const stationIcon = useMemo(() => {
    return L.divIcon({
      className: "",
      html: `
        <div style="
          width:30px;height:30px;
          display:flex;align-items:center;justify-content:center;
          border-radius:999px;
          background:#198754;
          color:white;
          box-shadow:0 6px 18px rgba(0,0,0,0.25);
          font-size:14px;
          font-weight:800;
        ">⛽</div>
      `,
      iconSize: [30, 30],
      iconAnchor: [15, 30],
    });
  }, []);

  const stationSelectedIcon = useMemo(() => {
    return L.divIcon({
      className: "",
      html: `
        <div style="
          width:34px;height:34px;
          display:flex;align-items:center;justify-content:center;
          border-radius:999px;
          background:white;
          color:#0f172a;
          border:2px solid rgba(13,110,253,0.35);
          box-shadow:0 10px 28px rgba(0,0,0,0.35);
          font-size:16px;
          font-weight:900;
        ">★</div>
      `,
      iconSize: [34, 34],
      iconAnchor: [17, 34],
    });
  }, []);

  const [userLat, setUserLat] = useState<number | null>(null);
  const [userLng, setUserLng] = useState<number | null>(null);

  // Always-visible stations BEFORE Predict
  const [allStations, setAllStations] = useState<StationRow[]>([]);

  // Predict inputs
  const [fuelType, setFuelType] = useState<FuelTypeCode>("petrol");
  const [litersNeeded, setLitersNeeded] = useState<number>(20);
  const [radiusKm, setRadiusKm] = useState<number>(50);
  const [minChance, setMinChance] = useState<number>(0);

  const minChanceLabel =
    lang === "it" ? "Probabilità minima (%)" : "Minimum chance (%)";
  const minChanceHint =
    lang === "it"
      ? "Mostra solo stazioni con probabilità ≥ questo valore"
      : "Show only stations with chance ≥ this value";

  const [predictLoading, setPredictLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Results (options)
  const [predictions, setPredictions] = useState<Result[]>([]);
  const [hasPredicted, setHasPredicted] = useState(false);
  const [selectedStationId, setSelectedStationId] = useState<string | null>(null);

  const selectedResult =
    predictions.find((r) => r.stationId === selectedStationId) ?? null;

  // Load active stations once (for map markers always visible before Predict)
  useEffect(() => {
    let mounted = true;

    (async () => {
      try {
        const { data, error } = await supabase
          .from("stations")
          .select("id,name,lat,lng")
          .eq("is_active", true);

        if (error) throw error;

        if (!mounted) return;

        const rows = (data ?? []).map((s: any) => ({
          id: String(s.id),
          name: String(s.name ?? "Station"),
          lat: Number(s.lat),
          lng: Number(s.lng),
        }));

        setAllStations(rows);
      } catch (e) {
        console.error(e);
      }
    })();

    return () => {
      mounted = false;
    };
  }, []);

  // Load GPS once
  useEffect(() => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLat(pos.coords.latitude);
        setUserLng(pos.coords.longitude);
      },
      (err) => {
        console.error(err);
        setError(t(lang, "enableLocation"));
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handlePredict() {
    if (userLat == null || userLng == null) {
      setError(t(lang, "enableLocation"));
      return;
    }

    if (litersNeeded <= 0) {
      setError(t(lang, "enterLitersGreaterThan0"));
      return;
    }

    if (minChance < 0 || minChance > 100) {
      setError(t(lang, "minChanceRangeError"));
      return;
    }

    setPredictLoading(true);
    setError(null);
    setHasPredicted(false);
    setSelectedStationId(null);

    try {
      const travelKmPerMin = 0.5; // 30 km/hr

      // Active stations (for prediction)
      const { data: stations, error: stationsErr } = await supabase
        .from("stations")
        .select("id,name,lat,lng,is_active")
        .eq("is_active", true);

      if (stationsErr) throw stationsErr;
      if (!stations || stations.length === 0) {
        setPredictions([]);
        setHasPredicted(true);
        return;
      }

      const stationIds = (stations as any[]).map((s) => s.id);

      // Inventory for selected fuel type
      const { data: inventories, error: invErr } = await supabase
        .from("fuel_inventory")
        .select(
          "station_id,fuel_type_code,available_liters,burn_rate_liters_per_min"
        )
        .in("station_id", stationIds)
        .eq("fuel_type_code", fuelType);

      if (invErr) throw invErr;

      // Queue for selected fuel type
      const { data: queues, error: qErr } = await supabase
        .from("queue_status")
        .select(
          "station_id,fuel_type_code,cars_in_queue,service_rate_cars_per_min"
        )
        .in("station_id", stationIds)
        .eq("fuel_type_code", fuelType);

      if (qErr) throw qErr;

      const invMap = new Map<string, { availableLiters: number; burnRate: number }>();
      (inventories ?? []).forEach((row: any) => {
        invMap.set(row.station_id, {
          availableLiters: Number(row.available_liters ?? 0),
          burnRate: Number(row.burn_rate_liters_per_min ?? 0),
        });
      });

      const qMap = new Map<string, { carsInQueue: number; serviceRate: number }>();
      (queues ?? []).forEach((row: any) => {
        qMap.set(row.station_id, {
          carsInQueue: Number(row.cars_in_queue ?? 0),
          serviceRate: Number(row.service_rate_cars_per_min ?? 0),
        });
      });

      const tmp: Result[] = [];

      for (const s of stations as any[]) {
        const inv = invMap.get(s.id);
        const q = qMap.get(s.id);
        if (!inv || !q) continue;

        const dKm = distanceKm(userLat, userLng, Number(s.lat), Number(s.lng));
        if (dKm > radiusKm) continue;

        const travelTimeMin = dKm / travelKmPerMin;
        if (q.serviceRate <= 0) continue;

        const queueWaitMin = q.carsInQueue / q.serviceRate;
        const etaMin = travelTimeMin + queueWaitMin;

        const mu = inv.burnRate;
        const sigma = mu * 0.1;

        const available = inv.availableLiters;
        const need = litersNeeded;
        const remainingMargin = available - need;

        let chance = 0;

        if (etaMin <= 0) {
          chance = remainingMargin >= 0 ? 100 : 0;
        } else if (sigma <= 0) {
          chance = mu * etaMin <= remainingMargin ? 100 : 0;
        } else {
          const T = remainingMargin / etaMin;
          const z = (T - mu) / sigma;
          chance = normalCdf(z) * 100;
        }

        chance = Math.max(0, Math.min(100, chance));

        tmp.push({
          stationId: s.id,
          stationName: s.name,
          distanceKm: dKm,
          etaMin,
          queueWaitMin,
          availableLiters: available,
          burnRate: mu,
          carsInQueue: q.carsInQueue,
          serviceRate: q.serviceRate,
          chancePercent: Math.round(chance * 10) / 10,
          lat: Number(s.lat),
          lng: Number(s.lng),
        });
      }

      tmp.sort((a, b) => {
        if (b.chancePercent !== a.chancePercent) return b.chancePercent - a.chancePercent;
        return a.etaMin - b.etaMin;
      });

      const filtered = tmp.filter((r) => r.chancePercent >= minChance);

      setPredictions(filtered);
      setHasPredicted(true);
      setSelectedStationId(filtered[0]?.stationId ?? null);
    } catch (e) {
      console.error(e);
      setError(t(lang, "predictionFailed"));
    } finally {
      setPredictLoading(false);
    }
  }

  const renderRankCards = (cardsOnly?: boolean) => {
    if (predictLoading) {
      return (
        <div className="d-grid gap-2">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="rounded-4 shadow-sm bg-white"
              style={{
                border: "1px solid rgba(0,0,0,0.06)",
                padding: 14,
                opacity: 0.85,
              }}
            >
              <div className="placeholder-glow">
                <span className="placeholder w-50 d-inline-block" />
                <div className="mt-2">
                  <span className="placeholder w-75 d-inline-block" />
                </div>
              </div>
            </div>
          ))}
        </div>
      );
    }

    if (!hasPredicted) return null;

    if (predictions.length === 0) {
      return (
        <div className="p-4 rounded-4 bg-white shadow-sm">
          <div className="text-secondary">{t(lang, "noResultsTryIncreaseRadius")}</div>
        </div>
      );
    }

    return (
      <div className="d-grid gap-2">
        {predictions.map((r) => {
          const b = chanceBucket(lang, r.chancePercent);
          const isSelected = selectedStationId === r.stationId;

          return (
            <button
              key={r.stationId}
              type="button"
              className="btn text-start p-0"
              style={{ outline: "none" }}
              onClick={() => setSelectedStationId(r.stationId)}
            >
              <div
                className="shadow-sm rounded-4 bg-white"
                style={{
                  border: isSelected ? "2px solid rgba(13,110,253,0.6)" : "1px solid rgba(0,0,0,0.06)",
                  padding: 14,
                  transform: isSelected ? "translateY(-1px)" : undefined,
                  transition: "transform .15s ease, border .15s ease",
                  backdropFilter: "blur(8px)",
                }}
              >
                <div className="d-flex justify-content-between gap-3 align-items-start">
                  <div className="min-w-0">
                    <div className="fw-bold text-dark text-truncate" style={{ maxWidth: 320 }}>
                      {r.stationName}
                    </div>
                    <div className="small text-secondary mt-1">
                      {r.distanceKm.toFixed(1)} km • {Math.round(r.etaMin)} min
                    </div>
                  </div>
                  <div className="text-end">
                    <div className="fw-extrabold text-dark" style={{ fontSize: 22 }}>
                      {r.chancePercent}%
                    </div>
                    <div>
                      <span className={`badge rounded-pill text-bg-${b.variant} px-3 py-2`}>
                        {b.label}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="row g-2 mt-2">
                  <div className="col-6">
                    <div className="border rounded-3 p-2" style={{ borderColor: "rgba(13,110,253,0.18)" }}>
                      <div className="small text-secondary">{t(lang, "eta")}</div>
                      <div className="fw-semibold text-dark mt-1">{Math.round(r.etaMin)} min</div>
                    </div>
                  </div>
                  <div className="col-6">
                    <div className="border rounded-3 p-2" style={{ borderColor: "rgba(13,110,253,0.18)" }}>
                      <div className="small text-secondary">{t(lang, "queue")}</div>
                      <div className="fw-semibold text-dark mt-1">{r.carsInQueue} cars</div>
                    </div>
                  </div>
                  <div className="col-12">
                    <div className="border rounded-3 p-2 mt-1" style={{ borderColor: "rgba(13,110,253,0.18)" }}>
                      <div className="small text-secondary">{t(lang, "available")}</div>
                      <div className="fw-semibold text-dark mt-1">{Math.round(r.availableLiters)} L</div>
                    </div>
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="min-vh-100" style={{ background: "linear-gradient(180deg,#f8fafc 0%,#fff 55%,#f3f7ff 100%)" }}>
      <div className="container py-3 py-sm-4">
        {/* Header */}
        <div className="d-flex flex-column flex-lg-row gap-3 align-items-lg-start justify-content-between">
          <div>
            <div className="text-uppercase text-secondary fw-semibold" style={{ letterSpacing: "0.12em" }}>
              FuelWise Ethiopia
            </div>

            <h1 className="display-6 fw-bold mt-2 mb-1 text-dark">
              {t(lang, "fuelAvailabilityTitle")}
            </h1>

            {/* ✅ REMOVE: “Map + ranked list …” line completely */}
            <p className="text-secondary mb-0">
              {lang === "it"
                ? "Scegli il carburante e inserisci i litri: ti mostriamo le migliori stazioni."
                : "Choose a fuel type and enter liters to see the best stations."}
            </p>
          </div>

          {/* Language toggle */}
          <div className="d-flex gap-2 align-self-end flex-wrap">
            <button
              type="button"
              onClick={() => setLang("en")}
              className={`btn btn-sm rounded-pill ${
                lang === "en" ? "btn-primary" : "btn-outline-primary"
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => setLang("it")}
              className={`btn btn-sm rounded-pill ${
                lang === "it" ? "btn-primary" : "btn-outline-primary"
              }`}
            >
              IT
            </button>
          </div>
        </div>

        {error && (
          <div className="mt-3 alert alert-danger border-0 rounded-4 py-3 px-3">
            {error}
          </div>
        )}

        {/* Layout */}
        <div className="row g-3 mt-2">
          {/* Filters + (desktop) results */}
          <div className="col-12 col-lg-4 order-2 order-lg-1">
            <div className="card border-0 shadow-sm rounded-4" style={glassStyle}>
              <div className="card-body p-3 p-sm-4">
                <div className="d-flex align-items-center justify-content-between gap-3 mb-2">
                  <h2 className="h6 mb-0 text-dark">{t(lang, "fuelType")}</h2>
                  <div className="d-none d-sm-block small text-secondary">{minChanceHint}</div>
                </div>

                <div className="row g-2">
                  {FUEL_TYPES.map((f) => {
                    const active = fuelType === f.code;
                    return (
                      <div className="col-4" key={f.code}>
                        <button
                          type="button"
                          className={`btn w-100 rounded-3 fw-semibold ${active ? "btn-primary" : "btn-outline-primary"}`}
                          style={{ height: 44 }}
                          onClick={() => setFuelType(f.code)}
                        >
                          {fuelLabels[f.code]}
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-3">
                  <label className="form-label text-secondary">
                    {t(lang, "litersNeeded")} ({fuelLabels[fuelType]})
                  </label>
                  <input
                    type="number"
                    min={1}
                    inputMode="numeric"
                    className="form-control form-control-lg"
                    style={inputStyle}
                    value={litersNeeded}
                    onChange={(e) => setLitersNeeded(Number(e.target.value))}
                  />
                </div>

                <div className="mt-3">
                  <label className="form-label text-secondary">{t(lang, "searchRadiusKm")}</label>
                  <input
                    type="number"
                    min={1}
                    inputMode="numeric"
                    className="form-control form-control-lg"
                    style={inputStyle}
                    value={radiusKm}
                    onChange={(e) => setRadiusKm(Number(e.target.value))}
                  />
                </div>

                <div className="mt-3">
                  <label className="form-label text-secondary">{minChanceLabel}</label>
                  <div className="small text-secondary mb-2 d-sm-none">{minChanceHint}</div>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    inputMode="numeric"
                    className="form-control form-control-lg"
                    style={inputStyle}
                    value={minChance}
                    onChange={(e) => setMinChance(Number(e.target.value))}
                  />
                </div>

                <button
                  type="button"
                  disabled={predictLoading}
                  className="btn btn-primary w-100 rounded-3 fw-bold mt-3 py-2"
                  onClick={handlePredict}
                >
                  {predictLoading ? (lang === "it" ? "Calcolo..." : "Calculating...") : t(lang, "predictButton")}
                </button>

                <div className="small text-secondary mt-3">
                  {userLat == null || userLng == null
                    ? (lang === "it" ? "Attendi GPS..." : "Waiting for GPS...")
                    : (lang === "it" ? "GPS attivo ✅" : "GPS active ✅")}
                </div>
              </div>
            </div>

            {/* Desktop results */}
            <div className="d-none d-lg-block mt-3">
              {renderRankCards()}
            </div>
          </div>

          {/* Map + mobile results */}
          <div className="col-12 col-lg-8 order-1 order-lg-2">
            <div className="card border-0 shadow-sm rounded-4 overflow-hidden">
              <div className="card-body p-3 p-sm-4">
                <div className="d-flex align-items-start justify-content-between gap-3">
                  <div>
                    <div className="h6 mb-1 text-dark">{t(lang, "nearbyStationsTitle")}</div>

                    {hasPredicted ? (
                      <div className="small text-secondary">
                        {predictions.length} {t(lang, "stations")}
                      </div>
                    ) : (
                      <div className="small text-secondary">
                        {lang === "it" ? "Stazioni attive sulla mappa" : "Active stations shown on map"}
                      </div>
                    )}
                  </div>

                  {/* show best option only after predict */}
                  {hasPredicted && selectedResult ? (
                    <div className="d-none d-sm-block text-secondary small">
                      {lang === "it" ? "Migliore opzione" : "Best option"}:{" "}
                      <span className="fw-semibold text-dark">{selectedResult.chancePercent}%</span>
                    </div>
                  ) : null}
                </div>

                <div style={{ position: "relative", marginTop: 12 }}>
                  <div
                    style={{
                      height: "clamp(320px, 55vh, 560px)",
                      borderRadius: 16,
                      overflow: "hidden",
                      border: "1px solid rgba(0,0,0,0.06)",
                      background: "#eef2ff",
                    }}
                  >
                    <MapContainer
                      center={
                        userLat != null && userLng != null
                          ? ([userLat, userLng] as [number, number])
                          : ([8.9806, 38.7578] as [number, number])
                      }
                      zoom={13}
                      style={{ height: "100%", width: "100%" }}
                      scrollWheelZoom={true}
                      zoomControl={false} // ✅ hide +/− buttons
                      doubleClickZoom={true}
                    >
                      <TileLayer
                        attribution="&copy; OpenStreetMap"
                        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                      />

                      {/* User marker */}
                      {userLat != null && userLng != null && (
                        <Marker position={[userLat, userLng]} icon={userLocationIcon} />
                      )}

                      {/* ✅ Before Predict: show ALL active stations */}
                      {!hasPredicted &&
                        allStations.map((s) => (
                          <Marker
                            key={s.id}
                            position={[s.lat, s.lng]}
                            icon={stationIcon}
                          />
                        ))}

                      {/* ✅ After Predict: show ONLY option stations */}
                      {hasPredicted &&
                        predictions.map((r) => {
                          const isSelected = selectedStationId === r.stationId;
                          return (
                            <Marker
                              key={r.stationId}
                              position={[r.lat, r.lng]}
                              icon={isSelected ? stationSelectedIcon : stationIcon}
                              eventHandlers={{
                                click: () => setSelectedStationId(r.stationId),
                              }}
                            />
                          );
                        })}
                    </MapContainer>

                    {/* Overlay card (glass) for selected option */}
                    {hasPredicted && selectedResult && userLat != null && userLng != null && (
                      <div className="position-absolute start-3 end-3 bottom-3">
                        <div className="rounded-4 shadow-lg" style={{ ...glassStyle, background: "rgba(255,255,255,0.84)" }}>
                          <div className="p-3 p-sm-4">
                            <div className="d-flex flex-column flex-sm-row gap-3 justify-content-between align-items-sm-start">
                              <div className="min-w-0">
                                <div className="small text-secondary">
                                  {lang === "it" ? "Migliore opzione" : "Best option"}
                                </div>
                                <div
                                  className="fw-extrabold fs-4 text-dark text-truncate"
                                  style={{ lineHeight: 1.1 }}
                                >
                                  {selectedResult.stationName}
                                </div>
                                <div className="small text-secondary mt-2">
                                  {selectedResult.distanceKm.toFixed(1)} km • {Math.round(selectedResult.etaMin)} min ETA
                                </div>
                              </div>

                              {(() => {
                                const b = chanceBucket(lang, selectedResult.chancePercent);
                                return (
                                  <div className="text-end">
                                    <div className="fs-2 fw-extrabold text-dark">{selectedResult.chancePercent}%</div>
                                    <div>
                                      <span className={`badge rounded-pill text-bg-${b.variant} px-4 py-2`}>
                                        {b.label}
                                      </span>
                                    </div>
                                  </div>
                                );
                              })()}
                            </div>

                            <div className="row g-2 mt-3">
                              <div className="col-6">
                                <div className="border rounded-3 p-3" style={{ borderColor: "rgba(13,110,253,0.18)" }}>
                                  <div className="small text-secondary">{t(lang, "eta")}</div>
                                  <div className="fw-semibold text-dark mt-1">{Math.round(selectedResult.etaMin)} min</div>
                                </div>
                              </div>
                              <div className="col-6">
                                <div className="border rounded-3 p-3" style={{ borderColor: "rgba(13,110,253,0.18)" }}>
                                  <div className="small text-secondary">{t(lang, "queue")}</div>
                                  <div className="fw-semibold text-dark mt-1">{selectedResult.carsInQueue} cars</div>
                                </div>
                              </div>
                              <div className="col-12">
                                <div className="border rounded-3 p-3" style={{ borderColor: "rgba(13,110,253,0.18)" }}>
                                  <div className="small text-secondary">{t(lang, "available")}</div>
                                  <div className="fw-semibold text-dark mt-1">{Math.round(selectedResult.availableLiters)} L</div>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Mobile results below map */}
                <div className="d-lg-none mt-3">{renderRankCards()}</div>
              </div>
            </div>

            <div style={{ height: 8 }} />
          </div>
        </div>
      </div>
    </div>
  );
}