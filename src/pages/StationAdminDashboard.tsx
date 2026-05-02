import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { supabase } from "../lib/supabaseClient";
import { fuelLabelsByLang, t } from "../i18n";
import type { Lang } from "../i18n";

type FuelCode = "diesel" | "kerosene" | "petrol";
const FUEL_TYPES: FuelCode[] = ["diesel", "kerosene", "petrol"];

type InventoryState = Record<
  FuelCode,
  { available_liters: number; burn_rate: number }
>;

type QueueState = Record<
  FuelCode,
  { cars_in_queue: number; service_rate: number }
>;

type RefillsRow = {
  fuel_type_code: FuelCode;
  liters_added: number;
  created_at: string;
};

type SalesRow = {
  fuel_type_code: FuelCode;
  liters_sold: number;
  created_at: string;
};

const emptyInventory = (): InventoryState => ({
  diesel: { available_liters: 0, burn_rate: 0 },
  kerosene: { available_liters: 0, burn_rate: 0 },
  petrol: { available_liters: 0, burn_rate: 0 },
});

const emptyQueue = (): QueueState => ({
  diesel: { cars_in_queue: 0, service_rate: 1 },
  kerosene: { cars_in_queue: 0, service_rate: 1 },
  petrol: { cars_in_queue: 0, service_rate: 1 },
});

function formatTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString();
}

type NetMode = "checking" | "ok" | "offline" | "poor";

function isOnline(): boolean {
  return typeof navigator !== "undefined" ? navigator.onLine : true;
}
function isReallyPoorNetwork(): boolean {
  const eff = (navigator as any)?.connection?.effectiveType as string | undefined;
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
          <div className="d-flex flex-column flex-sm-row gap-2">
            <button className="btn btn-primary rounded-4 fw-bold" onClick={onRetry} type="button">
              Try again
            </button>
            <span className="text-secondary small d-flex align-items-center">
              Tip: turn on mobile data / switch Wi‑Fi.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function StationAdminDashboard() {
  const [lang, setLang] = useState<Lang>(() => {
    const saved =
      typeof window !== "undefined" ? localStorage.getItem("lang") : null;
    return (saved === "it" || saved === "en" ? saved : "en") as Lang;
  });

  useEffect(() => {
    localStorage.setItem("lang", lang);
  }, [lang]);

  const fuelLabels = useMemo(() => fuelLabelsByLang[lang], [lang]);

  const glassCardStyle: CSSProperties = {
    background: "rgba(255,255,255,0.72)",
    border: "1px solid rgba(13,110,253,0.12)",
    backdropFilter: "blur(10px)",
    WebkitBackdropFilter: "blur(10px)",
    borderRadius: 16,
  };

  const inputStyle: CSSProperties = { borderRadius: 12 };

  // Offline gate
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
          if (!isOnline()) setNetMode("offline");
          else if (isReallyPoorNetwork()) setNetMode("poor");
          else setNetMode("ok");
        }, 2500);
        return;
      }

      setNetMode("ok");
    };

    decide();
    window.addEventListener("online", decide);
    window.addEventListener("offline", decide);

    const conn = (navigator as any)?.connection;
    const onConnChange = () => decide();
    conn?.addEventListener?.("change", onConnChange);

    return () => {
      window.removeEventListener("online", decide);
      window.removeEventListener("offline", decide);
      conn?.removeEventListener?.("change", onConnChange);
      clearTimer();
    };
  }, []);

  const [loading, setLoading] = useState(true);

  // Login states (kept empty; no autofill)
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [emailTouched, setEmailTouched] = useState(false);
  const [passwordTouched, setPasswordTouched] = useState(false);

  const [email, setEmail] = useState<string | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [stationId, setStationId] = useState<string | null>(null);

  const [inventory, setInventory] = useState<InventoryState>(emptyInventory());
  const [queue, setQueue] = useState<QueueState>(emptyQueue());

  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Quick record
  const [refillFuel, setRefillFuel] = useState<FuelCode>("diesel");
  const [refillLiters, setRefillLiters] = useState<number>(100);

  const [saleFuel, setSaleFuel] = useState<FuelCode>("diesel");
  const [saleLiters, setSaleLiters] = useState<number>(50);

  const [historyMsg, setHistoryMsg] = useState<string | null>(null);

  const [recentRefills, setRecentRefills] = useState<RefillsRow[]>([]);
  const [recentSales, setRecentSales] = useState<SalesRow[]>([]);

  const loadGuardRef = useRef(false);
  const mountedRef = useRef(true);

  async function loadHistory(station_id: string) {
    const { data: rRows, error: rErr } = await supabase
      .from("refills")
      .select("fuel_type_code, liters_added, created_at")
      .eq("station_id", station_id)
      .order("created_at", { ascending: false })
      .limit(10);

    if (rErr) throw rErr;

    const { data: sRows, error: sErr } = await supabase
      .from("sales")
      .select("fuel_type_code, liters_sold, created_at")
      .eq("station_id", station_id)
      .order("created_at", { ascending: false })
      .limit(10);

    if (sErr) throw sErr;

    if (!mountedRef.current) return;

    setRecentRefills(
      (rRows ?? []).map((r: any) => ({
        fuel_type_code: r.fuel_type_code as FuelCode,
        liters_added: Number(r.liters_added ?? 0),
        created_at: r.created_at,
      }))
    );

    setRecentSales(
      (sRows ?? []).map((r: any) => ({
        fuel_type_code: r.fuel_type_code as FuelCode,
        liters_sold: Number(r.liters_sold ?? 0),
        created_at: r.created_at,
      }))
    );
  }

  async function loadProfileAndStation() {
    if (loadGuardRef.current) return;
    loadGuardRef.current = true;

    try {
      if (!mountedRef.current) return;

      setError(null);

      const { data: authData, error: userErr } = await supabase.auth.getUser();

      const msg = (userErr as any)?.message ?? "";
      if (msg.toLowerCase().includes("auth session missing")) {
        if (!mountedRef.current) return;
        setEmail(null);
        setRole(null);
        setStationId(null);
        setInventory(emptyInventory());
        setQueue(emptyQueue());
        setRecentRefills([]);
        setRecentSales([]);
        return;
      }

      if (userErr) throw userErr;

      const user = authData?.user ?? null;

      if (!user) {
        if (!mountedRef.current) return;
        setEmail(null);
        setRole(null);
        setStationId(null);
        setInventory(emptyInventory());
        setQueue(emptyQueue());
        setRecentRefills([]);
        setRecentSales([]);
        return;
      }

      if (!mountedRef.current) return;
      setEmail(user.email ?? null);

      const { data: prof, error: profErr } = await supabase
        .from("profiles")
        .select("role, station_id")
        .eq("user_id", user.id)
        .maybeSingle();

      if (profErr) throw profErr;
      if (!mountedRef.current) return;

      if (!prof) {
        setRole(null);
        setStationId(null);
        setInventory(emptyInventory());
        setQueue(emptyQueue());
        setRecentRefills([]);
        setRecentSales([]);
        return;
      }

      setRole(prof.role ?? null);
      setStationId(prof.station_id ?? null);

      if (!prof.station_id) {
        setInventory(emptyInventory());
        setQueue(emptyQueue());
        setRecentRefills([]);
        setRecentSales([]);
        return;
      }

      const station_id = prof.station_id as string;

      const { data: invRows, error: invErr } = await supabase
        .from("fuel_inventory")
        .select("fuel_type_code, available_liters, burn_rate_liters_per_min")
        .eq("station_id", station_id);

      if (invErr) throw invErr;

      const { data: qRows, error: qErr } = await supabase
        .from("queue_status")
        .select("fuel_type_code, cars_in_queue, service_rate_cars_per_min")
        .eq("station_id", station_id);

      if (qErr) throw qErr;

      const invMap = new Map<string, { available_liters: number; burn_rate: number }>();
      (invRows ?? []).forEach((r: any) =>
        invMap.set(r.fuel_type_code, {
          available_liters: Number(r.available_liters ?? 0),
          burn_rate: Number(r.burn_rate_liters_per_min ?? 0),
        })
      );

      const qMap = new Map<string, { cars_in_queue: number; service_rate: number }>();
      (qRows ?? []).forEach((r: any) =>
        qMap.set(r.fuel_type_code, {
          cars_in_queue: Number(r.cars_in_queue ?? 0),
          service_rate: Number(r.service_rate_cars_per_min ?? 1),
        })
      );

      const nextInventory = emptyInventory();
      const nextQueue = emptyQueue();

      for (const ft of FUEL_TYPES) {
        const inv = invMap.get(ft);
        if (inv) nextInventory[ft] = inv;

        const q = qMap.get(ft);
        if (q) nextQueue[ft] = q;
      }

      setInventory(nextInventory);
      setQueue(nextQueue);

      await loadHistory(station_id);
    } finally {
      loadGuardRef.current = false;
    }
  }

  useEffect(() => {
    mountedRef.current = true;

    (async () => {
      try {
        setLoading(true);
        await loadProfileAndStation();
      } catch (e: any) {
        console.error(e);
        if (mountedRef.current) setError(e?.message ?? "Failed to load dashboard");
      } finally {
        if (mountedRef.current) setLoading(false);
      }
    })();

    const { data: sub } = supabase.auth.onAuthStateChange(() => {
      loadProfileAndStation().catch((e) => {
        console.error(e);
        if (mountedRef.current) setError((e as any)?.message ?? "Auth change load failed");
      });
    });

    return () => {
      mountedRef.current = false;
      if (sub?.subscription) sub.subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setHistoryMsg(null);

    setLoading(true);
    try {
      const { error: signErr } = await supabase.auth.signInWithPassword({
        email: loginEmail.trim(),
        password: loginPassword,
      });
      if (signErr) throw signErr;

      await loadProfileAndStation();
    } catch (err: any) {
      console.error(err);
      setError(err?.message ?? "Login failed");
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    setError(null);
    setHistoryMsg(null);
    await supabase.auth.signOut();
  }

  async function handleSaveEdits() {
    if (!stationId) return;

    setError(null);
    setHistoryMsg(null);
    setSaving(true);

    try {
      const invPayload = FUEL_TYPES.map((ft) => ({
        station_id: stationId,
        fuel_type_code: ft,
        available_liters: inventory[ft].available_liters,
        burn_rate_liters_per_min: inventory[ft].burn_rate,
      }));

      const qPayload = FUEL_TYPES.map((ft) => ({
        station_id: stationId,
        fuel_type_code: ft,
        cars_in_queue: queue[ft].cars_in_queue,
        service_rate_cars_per_min: queue[ft].service_rate,
      }));

      const { error: invErr } = await supabase
        .from("fuel_inventory")
        .upsert(invPayload, { onConflict: "station_id,fuel_type_code" });

      if (invErr) throw invErr;

      const { error: qErr } = await supabase
        .from("queue_status")
        .upsert(qPayload, { onConflict: "station_id,fuel_type_code" });

      if (qErr) throw qErr;

      await loadProfileAndStation();
      setHistoryMsg("Saved inventory + queue successfully.");
    } catch (e: any) {
      console.error(e);
      setError(e?.message ?? "Save failed");
    } finally {
      setSaving(false);
    }
  }

  async function handleRefill() {
    if (!stationId) return;
    setError(null);
    setHistoryMsg(null);

    try {
      const { error: rpcErr } = await supabase.rpc("refill_fuel", {
        p_station_id: stationId,
        p_fuel_type_code: refillFuel,
        p_liters_added: refillLiters,
      });
      if (rpcErr) throw rpcErr;

      await loadProfileAndStation();
      setHistoryMsg(
        `${t(lang, "refillSuccess")} ${refillLiters} ${t(lang, "liters")} • ${fuelLabels[refillFuel]}`
      );
    } catch (e: any) {
      console.error(e);
      setError(e?.message ?? "Refill failed");
    }
  }

  async function handleSale() {
    if (!stationId) return;
    setError(null);
    setHistoryMsg(null);

    try {
      const { error: rpcErr } = await supabase.rpc("record_sale", {
        p_station_id: stationId,
        p_fuel_type_code: saleFuel,
        p_liters_sold: saleLiters,
      });
      if (rpcErr) throw rpcErr;

      await loadProfileAndStation();
      setHistoryMsg(
        `${t(lang, "saleSuccess")} ${saleLiters} ${t(lang, "liters")} • ${fuelLabels[saleFuel]}`
      );
    } catch (e: any) {
      console.error(e);
      setError(e?.message ?? "Sale failed");
    }
  }

  if (netMode === "offline") {
    return <OfflinePage mode="offline" onRetry={() => window.location.reload()} />;
  }
  if (netMode === "poor") {
    return <OfflinePage mode="poor" onRetry={() => window.location.reload()} />;
  }

  return (
    <div
      className="min-vh-100"
      style={{
        background: "linear-gradient(180deg, #f8fafc 0%, #ffffff 55%, #f3f7ff 100%)",
      }}
    >
      <div className="container py-4 py-sm-5">
        <div className="d-flex justify-content-end gap-2 mb-2 flex-wrap">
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

        <h1 className="h3 fw-bold text-dark">{t(lang, "stationAdmin")}</h1>

        {loading && <div className="mt-3 text-secondary small">{t(lang, "loading")}</div>}

        {error && (
          <div className="mt-3 alert alert-danger border-0 rounded-4 py-3 px-3">
            {error}
          </div>
        )}

        {historyMsg && (
          <div className="mt-3 alert alert-success border-0 rounded-4 py-3 px-3">
            {historyMsg}
          </div>
        )}

        {!email ? (
          <form
            onSubmit={handleLogin}
            className="mt-4 card rounded-4 border-0 shadow-sm"
            style={glassCardStyle}
            autoComplete="off"
          >
            <div className="card-body p-3 p-sm-4">
              <div className="h5 fw-bold text-dark mb-3">{t(lang, "signIn")}</div>

              <div className="mb-3">
                <label className="form-label text-secondary">{t(lang, "email")}</label>
                <input
                  name="loginEmail_station_admin"
                  type="email"
                  className="form-control form-control-lg"
                  style={inputStyle}
                  value={loginEmail}
                  autoComplete="off"
                  onFocus={() => setEmailTouched(true)}
                  onChange={(e) => {
                    if (!emailTouched) return;
                    setLoginEmail(e.target.value);
                  }}
                  required
                />
              </div>

              <div className="mb-3">
                <label className="form-label text-secondary">{t(lang, "password")}</label>
                <input
                  name="loginPassword_station_admin"
                  type="password"
                  className="form-control form-control-lg"
                  style={inputStyle}
                  value={loginPassword}
                  autoComplete="new-password"
                  onFocus={() => setPasswordTouched(true)}
                  onChange={(e) => {
                    if (!passwordTouched) return;
                    setLoginPassword(e.target.value);
                  }}
                  required
                />
              </div>

              <button className="btn btn-primary w-100 rounded-4 py-2 fw-bold" disabled={loading}>
                {t(lang, "signIn")}
              </button>
            </div>
          </form>
        ) : (
          <div className="mt-4 card rounded-4 border-0 shadow-sm" style={glassCardStyle}>
            <div className="card-body p-3 p-sm-4">
              <div className="d-flex flex-column flex-sm-row gap-3 align-items-sm-center justify-content-between">
                <div className="min-w-0">
                  <div className="text-secondary small">Signed in as</div>
                  <div className="fw-semibold text-dark text-truncate">{email}</div>
                  <div className="text-secondary small mt-1">
                    {t(lang, "role")}: {role ?? "—"}
                  </div>
                </div>

                <button className="btn btn-outline-primary rounded-4" type="button" onClick={handleLogout}>
                  {t(lang, "logout")}
                </button>
              </div>

              {role !== "station_admin" && (
                <div className="mt-3 alert alert-danger border-0 rounded-4">
                  {t(lang, "youAreNotStationAdmin")}
                </div>
              )}

              {role === "station_admin" && stationId && (
                <>
                  <div className="mt-4 h6 fw-bold text-dark">
                    {t(lang, "editInventoryQueue")}{" "}
                    <span className="text-secondary fw-normal">
                      (Station ID: {stationId.slice(0, 8)}...)
                    </span>
                  </div>

                  <div className="mt-3 d-grid gap-3">
                    {FUEL_TYPES.map((ft) => (
                      <div key={ft} className="card rounded-4 border-0 shadow-sm" style={glassCardStyle}>
                        <div className="card-body p-3">
                          <div className="fw-bold text-dark mb-3">{fuelLabels[ft]}</div>

                          <div className="row g-3">
                            <div className="col-12 col-sm-6">
                              <label className="form-label text-secondary">{t(lang, "availableLiters")}</label>
                              <input
                                type="number"
                                className="form-control form-control-lg"
                                style={inputStyle}
                                value={inventory[ft].available_liters}
                                onChange={(e) =>
                                  setInventory((prev) => ({
                                    ...prev,
                                    [ft]: { ...prev[ft], available_liters: Number(e.target.value) },
                                  }))
                                }
                              />
                            </div>

                            <div className="col-12 col-sm-6">
                              <label className="form-label text-secondary">{t(lang, "burnRate")}</label>
                              <input
                                type="number"
                                step="0.01"
                                className="form-control form-control-lg"
                                style={inputStyle}
                                value={inventory[ft].burn_rate}
                                onChange={(e) =>
                                  setInventory((prev) => ({
                                    ...prev,
                                    [ft]: { ...prev[ft], burn_rate: Number(e.target.value) },
                                  }))
                                }
                              />
                            </div>

                            <div className="col-12 col-sm-6">
                              <label className="form-label text-secondary">{t(lang, "carsInQueue")}</label>
                              <input
                                type="number"
                                className="form-control form-control-lg"
                                style={inputStyle}
                                value={queue[ft].cars_in_queue}
                                onChange={(e) =>
                                  setQueue((prev) => ({
                                    ...prev,
                                    [ft]: { ...prev[ft], cars_in_queue: Number(e.target.value) },
                                  }))
                                }
                              />
                            </div>

                            <div className="col-12 col-sm-6">
                              <label className="form-label text-secondary">{t(lang, "serviceRate")}</label>
                              <input
                                type="number"
                                step="0.01"
                                className="form-control form-control-lg"
                                style={inputStyle}
                                value={queue[ft].service_rate}
                                onChange={(e) =>
                                  setQueue((prev) => ({
                                    ...prev,
                                    [ft]: { ...prev[ft], service_rate: Number(e.target.value) },
                                  }))
                                }
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <button
                    className="btn btn-primary w-100 rounded-4 mt-4 py-2 fw-bold"
                    disabled={saving || loading}
                    type="button"
                    onClick={handleSaveEdits}
                  >
                    {saving ? "Saving..." : t(lang, "saveUpdates")}
                  </button>

                  <div className="mt-4">
                    <div className="h5 fw-bold text-dark mb-3">{t(lang, "quickRecord")}</div>

                    <div className="row g-3">
                      <div className="col-12 col-md-6">
                        <div className="card rounded-4 border-0 shadow-sm h-100" style={glassCardStyle}>
                          <div className="card-body p-3">
                            <div className="text-secondary small">{t(lang, "refillFuel")}</div>

                            <select
                              className="form-select form-select-lg mt-2"
                              style={inputStyle}
                              value={refillFuel}
                              onChange={(e) => setRefillFuel(e.target.value as FuelCode)}
                            >
                              {FUEL_TYPES.map((ft) => (
                                <option key={ft} value={ft}>
                                  {fuelLabels[ft]}
                                </option>
                              ))}
                            </select>

                            <input
                              type="number"
                              min={1}
                              className="form-control form-control-lg mt-2"
                              style={inputStyle}
                              value={refillLiters}
                              onChange={(e) => setRefillLiters(Number(e.target.value))}
                            />

                            <button
                              className="btn btn-success w-100 rounded-4 mt-3 fw-bold"
                              type="button"
                              onClick={handleRefill}
                            >
                              {t(lang, "refill")}
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="col-12 col-md-6">
                        <div className="card rounded-4 border-0 shadow-sm h-100" style={glassCardStyle}>
                          <div className="card-body p-3">
                            <div className="text-secondary small">{t(lang, "recordSale")}</div>

                            <select
                              className="form-select form-select-lg mt-2"
                              style={inputStyle}
                              value={saleFuel}
                              onChange={(e) => setSaleFuel(e.target.value as FuelCode)}
                            >
                              {FUEL_TYPES.map((ft) => (
                                <option key={ft} value={ft}>
                                  {fuelLabels[ft]}
                                </option>
                              ))}
                            </select>

                            <input
                              type="number"
                              min={1}
                              className="form-control form-control-lg mt-2"
                              style={inputStyle}
                              value={saleLiters}
                              onChange={(e) => setSaleLiters(Number(e.target.value))}
                            />

                            <button
                              className="btn btn-primary w-100 rounded-4 mt-3 fw-bold"
                              type="button"
                              onClick={handleSale}
                            >
                              {t(lang, "sell")}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4">
                    <div className="row g-3">
                      <div className="col-12 col-lg-6">
                        <div className="card rounded-4 border-0 shadow-sm h-100" style={glassCardStyle}>
                          <div className="card-body p-3">
                            <div className="fw-bold text-dark mb-2">{t(lang, "recentRefills")}</div>
                            {recentRefills.length === 0 ? (
                              <div className="text-secondary small">{t(lang, "noRefillHistory")}</div>
                            ) : (
                              <div className="list-group list-group-flush">
                                {recentRefills.map((r, idx) => (
                                  <div key={idx} className="list-group-item border-0 px-0 py-2 d-flex justify-content-between">
                                    <div>
                                      <div className="fw-semibold">{fuelLabels[r.fuel_type_code]}</div>
                                      <div className="small text-secondary">{formatTime(r.created_at)}</div>
                                    </div>
                                    <div className="fw-semibold">{Math.round(r.liters_added)} {t(lang, "liters")}</div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="col-12 col-lg-6">
                        <div className="card rounded-4 border-0 shadow-sm h-100" style={glassCardStyle}>
                          <div className="card-body p-3">
                            <div className="fw-bold text-dark mb-2">{t(lang, "recentSales")}</div>
                            {recentSales.length === 0 ? (
                              <div className="text-secondary small">{t(lang, "noSalesHistory")}</div>
                            ) : (
                              <div className="list-group list-group-flush">
                                {recentSales.map((r, idx) => (
                                  <div key={idx} className="list-group-item border-0 px-0 py-2 d-flex justify-content-between">
                                    <div>
                                      <div className="fw-semibold">{fuelLabels[r.fuel_type_code]}</div>
                                      <div className="small text-secondary">{formatTime(r.created_at)}</div>
                                    </div>
                                    <div className="fw-semibold">{Math.round(r.liters_sold)} {t(lang, "liters")}</div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}