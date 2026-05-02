import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { t } from "../i18n";
import type { Lang } from "../i18n";

type StationRow = {
  id: string;
  name: string;
  city: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  is_active: boolean;
};

type StationAdminRow = {
  user_id: string;
  station_id: string;
};

function shortenUuid(u: string) {
  if (!u) return "";
  return `${u.slice(0, 8)}…${u.slice(-4)}`;
}

function isUuidLike(s: string) {
  return /^[0-9a-fA-F-]{30,40}$/.test(s.trim());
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

export default function SuperAdminDashboard() {
  const [lang, setLang] = useState<Lang>(() => {
    const saved =
      typeof window !== "undefined" ? localStorage.getItem("lang") : null;
    return (saved === "it" || saved === "en" ? saved : "en") as Lang;
  });

  useEffect(() => {
    localStorage.setItem("lang", lang);
  }, [lang]);

  const copy = useMemo(() => {
    const en = {
      panelTitle: "Super Admin Panel",
      loading: "Loading...",
      notSuperAdmin: "You are not a super admin.",
      login: "Login",
      email: "Email",
      password: "Password",
      signIn: "Sign in",
      signOut: "Logout",
      createStation: "Create a gas station",
      stationName: "Station name",
      city: "City",
      address: "Address",
      latitude: "Latitude",
      longitude: "Longitude",
      stationAdminUserId: "Station admin user_id (UUID)",
      createAndSeed: "Create & Seed",
      stationListTitle: "All gas stations",
      active: "Active",
      inactive: "Inactive",
      enable: "Enable",
      disable: "Disable",
      delete: "Delete",
      changeAdmin: "Change admin",
      newAdminUserId: "New admin user_id (UUID)",
      apply: "Apply",
      confirmDelete: "Are you sure you want to delete this station?",
      confirmChangeAdmin: "Change station admin to this UUID?",
      historyMsgCreated: "Station created and admin assigned successfully.",
      historyMsgUpdated: "Updated successfully.",
    };
    const it = {
      panelTitle: "Pannello Super Admin",
      loading: "Caricamento…",
      notSuperAdmin: "Non sei un super amministratore.",
      login: "Accedi",
      email: "Email",
      password: "Password",
      signIn: "Accedi",
      signOut: "Esci",
      createStation: "Crea una stazione di carburante",
      stationName: "Nome stazione",
      city: "Città",
      address: "Indirizzo",
      latitude: "Latitudine",
      longitude: "Longitudine",
      stationAdminUserId: "UUID admin stazione (user_id)",
      createAndSeed: "Crea e Inizializza",
      stationListTitle: "Tutte le stazioni",
      active: "Attiva",
      inactive: "Disattiva",
      enable: "Abilita",
      disable: "Disabilita",
      delete: "Elimina",
      changeAdmin: "Cambia admin",
      newAdminUserId: "Nuovo UUID admin (user_id)",
      apply: "Applica",
      confirmDelete: "Sei sicuro di voler eliminare questa stazione?",
      confirmChangeAdmin: "Vuoi cambiare l’admin della stazione con questo UUID?",
      historyMsgCreated: "Stazione creata e admin assegnato con successo.",
      historyMsgUpdated: "Aggiornato con successo.",
    };
    return lang === "it" ? it : en;
  }, [lang]);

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

  const glassCardStyle: React.CSSProperties = {
    background: "rgba(255,255,255,0.72)",
    border: "1px solid rgba(13,110,253,0.12)",
    backdropFilter: "blur(10px)",
    WebkitBackdropFilter: "blur(10px)",
    borderRadius: 16,
  };

  const inputStyle: React.CSSProperties = { borderRadius: 12 };

  if (netMode === "offline") return <OfflinePage mode="offline" onRetry={() => window.location.reload()} />;
  if (netMode === "poor") return <OfflinePage mode="poor" onRetry={() => window.location.reload()} />;

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [historyMsg, setHistoryMsg] = useState<string | null>(null);

  const [email, setEmail] = useState<string | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const isSuperAdmin = role === "super_admin";

  // login inputs empty + block autofill until user focuses
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [emailTouched, setEmailTouched] = useState(false);
  const [passwordTouched, setPasswordTouched] = useState(false);

  const [stationName, setStationName] = useState("New Station");
  const [city, setCity] = useState("Addis Ababa");
  const [address, setAddress] = useState("Station address");
  const [lat, setLat] = useState<number>(8.9806);
  const [lng, setLng] = useState<number>(38.7578);
  const [stationAdminUserId, setStationAdminUserId] = useState("");

  const [stations, setStations] = useState<StationRow[]>([]);
  const [stationAdmins, setStationAdmins] = useState<StationAdminRow[]>([]);
  const [newAdminByStation, setNewAdminByStation] = useState<Record<string, string>>({});

  async function loadMyRole() {
    setError(null);

    const {
      data: { user },
      error: userErr,
    } = await supabase.auth.getUser();

    if (userErr) throw userErr;

    if (!user) {
      setEmail(null);
      setRole(null);
      return;
    }

    setEmail(user.email ?? null);

    const { data: prof, error: profErr } = await supabase
      .from("profiles")
      .select("role")
      .eq("user_id", user.id)
      .maybeSingle();

    if (profErr) throw profErr;

    setRole(prof?.role ?? null);
  }

  async function fetchStationsAndAdmins() {
    setError(null);

    const { data: stRows, error: stErr } = await supabase
      .from("stations")
      .select("id,name,city,address,lat,lng,is_active")
      .order("created_at", { ascending: false });

    if (stErr) throw stErr;

    const stationIds = (stRows ?? []).map((s: any) => s.id);

    const { data: adminRows, error: aErr } = stationIds.length
      ? await supabase
          .from("profiles")
          .select("user_id, station_id")
          .eq("role", "station_admin")
          .in("station_id", stationIds)
      : { data: [], error: null };

    if (aErr) throw aErr;

    setStations(stRows ?? []);
    setStationAdmins(adminRows ?? []);
  }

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

      await loadMyRole();
      await fetchStationsAndAdmins();
    } catch (err: any) {
      console.error(err);
      setError(err?.message ?? "Login failed.");
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    setError(null);
    setHistoryMsg(null);
    setLoading(true);

    try {
      await supabase.auth.signOut();
    } catch (e) {
      console.warn("signOut error (ignored)", e);
    } finally {
      try {
        Object.keys(localStorage)
          .filter((k) => k.startsWith("sb-"))
          .forEach((k) => localStorage.removeItem(k));
      } catch {}
      try {
        Object.keys(sessionStorage)
          .filter((k) => k.startsWith("sb-"))
          .forEach((k) => sessionStorage.removeItem(k));
      } catch {}
      window.location.reload();
    }
  }

  function getAdminsForStation(stationId: string) {
    return stationAdmins
      .filter((a) => a.station_id === stationId)
      .map((a) => a.user_id);
  }

  async function handleToggleStation(stationId: string, nextActive: boolean) {
    setError(null);
    setHistoryMsg(null);
    setLoading(true);

    try {
      const { error: uErr } = await supabase
        .from("stations")
        .update({ is_active: nextActive })
        .eq("id", stationId);

      if (uErr) throw uErr;

      setHistoryMsg(copy.historyMsgUpdated);
      await fetchStationsAndAdmins();
    } catch (e: any) {
      console.error(e);
      setError(e?.message ?? "Update failed.");
    } finally {
      setLoading(false);
    }
  }

  async function handleDeleteStation(stationId: string) {
    const ok = window.confirm(copy.confirmDelete);
    if (!ok) return;

    setError(null);
    setHistoryMsg(null);
    setLoading(true);

    try {
      const { error: dErr } = await supabase
        .from("stations")
        .delete()
        .eq("id", stationId);

      if (dErr) throw dErr;

      setHistoryMsg(copy.historyMsgUpdated);
      await fetchStationsAndAdmins();
    } catch (e: any) {
      console.error(e);
      setError(e?.message ?? "Delete failed.");
    } finally {
      setLoading(false);
    }
  }

  async function handleChangeAdmin(stationId: string) {
    const newId = (newAdminByStation[stationId] ?? "").trim();
    if (!isUuidLike(newId)) {
      setError("Please enter a valid UUID for new admin.");
      return;
    }

    const ok = window.confirm(copy.confirmChangeAdmin);
    if (!ok) return;

    setError(null);
    setHistoryMsg(null);
    setLoading(true);

    try {
      const { error: upErr } = await supabase.from("profiles").upsert(
        { user_id: newId, role: "station_admin", station_id: stationId },
        { onConflict: "user_id" }
      );
      if (upErr) throw upErr;

      const { error: clearErr } = await supabase
        .from("profiles")
        .update({ station_id: null })
        .eq("role", "station_admin")
        .eq("station_id", stationId)
        .neq("user_id", newId);

      if (clearErr) throw clearErr;

      setHistoryMsg(copy.historyMsgUpdated);
      setNewAdminByStation((prev) => ({ ...prev, [stationId]: "" }));
      await fetchStationsAndAdmins();
    } catch (e: any) {
      console.error(e);
      setError(e?.message ?? "Change admin failed.");
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateStation() {
    setError(null);
    setHistoryMsg(null);

    if (!stationName.trim()) return setError("Station name is required.");
    if (!stationAdminUserId.trim() || !isUuidLike(stationAdminUserId)) {
      return setError("Enter a valid Station Admin user_id UUID.");
    }

    setLoading(true);
    try {
      const { data: stationRow, error: stErr } = await supabase
        .from("stations")
        .insert({
          name: stationName.trim(),
          city: city.trim(),
          address: address.trim(),
          lat,
          lng,
          is_active: true,
        })
        .select("id")
        .single();

      if (stErr) throw stErr;

      const stationId = stationRow.id as string;

      const { error: profErr } = await supabase.from("profiles").upsert(
        {
          user_id: stationAdminUserId.trim(),
          role: "station_admin",
          station_id: stationId,
        },
        { onConflict: "user_id" }
      );
      if (profErr) throw profErr;

      const inventoryPayload = [
        { station_id: stationId, fuel_type_code: "diesel", available_liters: 5000, burn_rate_liters_per_min: 40 },
        { station_id: stationId, fuel_type_code: "kerosene", available_liters: 4000, burn_rate_liters_per_min: 30 },
        { station_id: stationId, fuel_type_code: "petrol", available_liters: 3500, burn_rate_liters_per_min: 50 },
      ];

      const { error: invErr } = await supabase
        .from("fuel_inventory")
        .upsert(inventoryPayload, { onConflict: "station_id,fuel_type_code" });
      if (invErr) throw invErr;

      const queuePayload = [
        { station_id: stationId, fuel_type_code: "diesel", cars_in_queue: 6, service_rate_cars_per_min: 1.2 },
        { station_id: stationId, fuel_type_code: "kerosene", cars_in_queue: 4, service_rate_cars_per_min: 1.1 },
        { station_id: stationId, fuel_type_code: "petrol", cars_in_queue: 8, service_rate_cars_per_min: 1.3 },
      ];

      const { error: qErr } = await supabase
        .from("queue_status")
        .upsert(queuePayload, { onConflict: "station_id,fuel_type_code" });
      if (qErr) throw qErr;

      setHistoryMsg(copy.historyMsgCreated);
      await loadMyRole();
      await fetchStationsAndAdmins();
    } catch (e: any) {
      console.error(e);
      setError(e?.message ?? "Create station failed.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadMyRole()
      .then(() => fetchStationsAndAdmins())
      .catch((e) => setError(e?.message ?? "Failed to load."));

    const { data: sub } = supabase.auth.onAuthStateChange(() => {
      loadMyRole()
        .then(() => fetchStationsAndAdmins())
        .catch((e) => setError(e?.message ?? "Failed to refresh."));
    });

    return () => sub?.subscription?.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className="min-vh-100"
      style={{ background: "linear-gradient(180deg, #f8fafc 0%, #ffffff 55%, #f3f7ff 100%)" }}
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

        <h1 className="h3 fw-bold text-dark">{copy.panelTitle}</h1>

        {loading && <div className="mt-3 text-secondary small">{copy.loading}</div>}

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
              <div className="h5 fw-bold text-dark mb-3">{copy.login}</div>

              <div className="mb-3">
                <label className="form-label text-secondary">{copy.email}</label>
                <input
                  name="loginEmail_super_admin"
                  autoComplete="off"
                  type="email"
                  className="form-control form-control-lg"
                  style={inputStyle}
                  value={loginEmail}
                  onFocus={() => setEmailTouched(true)}
                  onChange={(e) => {
                    if (!emailTouched) return;
                    setLoginEmail(e.target.value);
                  }}
                  required
                />
              </div>

              <div className="mb-3">
                <label className="form-label text-secondary">{copy.password}</label>
                <input
                  name="loginPassword_super_admin"
                  autoComplete="new-password"
                  type="password"
                  className="form-control form-control-lg"
                  style={inputStyle}
                  value={loginPassword}
                  onFocus={() => setPasswordTouched(true)}
                  onChange={(e) => {
                    if (!passwordTouched) return;
                    setLoginPassword(e.target.value);
                  }}
                  required
                />
              </div>

              <button className="btn btn-primary w-100 rounded-4 py-2 fw-bold" disabled={loading}>
                {copy.signIn}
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
                    {copy.login}: {role ?? "—"}
                  </div>
                </div>

                <button className="btn btn-outline-primary rounded-4" onClick={handleLogout} type="button">
                  {copy.signOut}
                </button>
              </div>

              {!isSuperAdmin && (
                <div className="mt-3 alert alert-danger border-0 rounded-4">
                  {copy.notSuperAdmin}
                </div>
              )}

              {isSuperAdmin && (
                <>
                  <div className="mt-4 text-sm fw-semibold text-dark">{copy.createStation}</div>

                  <div className="mt-3">
                    <div className="row g-3">
                      <div className="col-12 col-md-6">
                        <label className="form-label text-secondary">{copy.stationName}</label>
                        <input className="form-control form-control-lg" style={inputStyle} value={stationName} onChange={(e) => setStationName(e.target.value)} />
                      </div>

                      <div className="col-12 col-md-6">
                        <label className="form-label text-secondary">{copy.city}</label>
                        <input className="form-control form-control-lg" style={inputStyle} value={city} onChange={(e) => setCity(e.target.value)} />
                      </div>

                      <div className="col-12">
                        <label className="form-label text-secondary">{copy.address}</label>
                        <input className="form-control form-control-lg" style={inputStyle} value={address} onChange={(e) => setAddress(e.target.value)} />
                      </div>

                      <div className="col-12 col-md-6">
                        <label className="form-label text-secondary">{copy.latitude}</label>
                        <input type="number" className="form-control form-control-lg" style={inputStyle} value={lat} onChange={(e) => setLat(Number(e.target.value))} step="0.0001" />
                      </div>

                      <div className="col-12 col-md-6">
                        <label className="form-label text-secondary">{copy.longitude}</label>
                        <input type="number" className="form-control form-control-lg" style={inputStyle} value={lng} onChange={(e) => setLng(Number(e.target.value))} step="0.0001" />
                      </div>

                      <div className="col-12">
                        <label className="form-label text-secondary">{copy.stationAdminUserId}</label>
                        <input className="form-control form-control-lg" style={inputStyle} value={stationAdminUserId} onChange={(e) => setStationAdminUserId(e.target.value)} placeholder="Paste user_id UUID" />
                      </div>

                      <div className="col-12">
                        <button
                          onClick={handleCreateStation}
                          disabled={loading}
                          className="btn btn-success w-100 rounded-4 py-2 fw-bold"
                          type="button"
                        >
                          {copy.createAndSeed}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 h6 fw-bold text-dark">{copy.stationListTitle}</div>

                  <div className="mt-3 d-grid gap-3">
                    {stations.length === 0 ? (
                      <div className="text-secondary small">No stations yet.</div>
                    ) : (
                      stations.map((st) => {
                        const admins = getAdminsForStation(st.id);
                        const adminUserId = admins[0] ?? "";

                        return (
                          <div key={st.id} className="card rounded-4 shadow-sm border-0" style={glassCardStyle}>
                            <div className="card-body p-3 p-sm-4">
                              <div className="d-flex flex-column flex-sm-row gap-3 align-items-sm-start justify-content-between">
                                <div className="min-w-0">
                                  <div className="fw-bold text-dark text-truncate">{st.name}</div>
                                  <div className="text-secondary small mt-1">{st.city ? st.city : "—"}</div>
                                  <div className="text-secondary small mt-1">
                                    Admin: {adminUserId ? shortenUuid(adminUserId) : "—"}
                                  </div>
                                </div>

                                <span className={`badge rounded-pill px-3 py-2 ${st.is_active ? "text-bg-success" : "text-bg-danger"}`}>
                                  {st.is_active ? copy.active : copy.inactive}
                                </span>
                              </div>

                              <div className="row g-2 mt-3">
                                <div className="col-6 col-md-3">
                                  <button className="btn btn-outline-success w-100 rounded-3 fw-semibold" disabled={loading} onClick={() => handleToggleStation(st.id, true)} type="button">
                                    {copy.enable}
                                  </button>
                                </div>
                                <div className="col-6 col-md-3">
                                  <button className="btn btn-outline-warning w-100 rounded-3 fw-semibold" disabled={loading} onClick={() => handleToggleStation(st.id, false)} type="button">
                                    {copy.disable}
                                  </button>
                                </div>
                                <div className="col-6 col-md-3">
                                  <button className="btn btn-outline-danger w-100 rounded-3 fw-semibold" disabled={loading} onClick={() => handleDeleteStation(st.id)} type="button">
                                    {copy.delete}
                                  </button>
                                </div>
                                <div className="col-6 col-md-3">
                                  <button
                                    className="btn btn-primary w-100 rounded-3 fw-semibold"
                                    disabled={loading}
                                    type="button"
                                    onClick={() => {
                                      const el = document.getElementById(`admin-${st.id}`);
                                      (el as HTMLInputElement | null)?.focus();
                                    }}
                                  >
                                    {copy.changeAdmin}
                                  </button>
                                </div>
                              </div>

                              <div className="mt-3">
                                <div className="text-secondary small mb-2">{copy.newAdminUserId}</div>
                                <input
                                  id={`admin-${st.id}`}
                                  className="form-control form-control-lg"
                                  style={inputStyle}
                                  value={newAdminByStation[st.id] ?? ""}
                                  onChange={(e) => setNewAdminByStation((prev) => ({ ...prev, [st.id]: e.target.value }))}
                                  placeholder="Paste station admin UUID"
                                />
                                <button
                                  onClick={() => handleChangeAdmin(st.id)}
                                  disabled={loading}
                                  className="btn btn-outline-primary w-100 rounded-4 mt-2 fw-bold"
                                  type="button"
                                >
                                  {copy.apply}
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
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