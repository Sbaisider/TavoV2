// src/app/app/page.tsx
/*
TEST MANUALE:
1. Vai su /app: la select deve vedersi SEMPRE (anche se cities è vuoto)
2. Apri /api/public/cities: deve tornare items con "Fabriano"
3. F12 Network: deve esserci la chiamata /api/public/cities al load
4. Seleziona "Fabriano" → deve restare solo NEGRO CLUB
5. Seleziona "Tutte" → torna la lista intera
6. Prova combinazione q="negro" + city="Fabriano" → deve funzionare
7. Test API: GET /api/public/cities e GET /api/public/tenants?city=Fabriano
8. Click sulla card → deve aprire /app/t/<uuid> e caricare correttamente
9. Anonimo:
   - Se non c'è city in localStorage, mostra box "Seleziona la tua zona"
   - Inserisci city e clicca "Applica" → salva in localStorage e ricarica lista
   - Refresh → city rimane e lista filtrata
10. Loggato:
   - Vai su /account → imposta city → salva
   - Vai su /app → lista filtrata per city dal profilo (non localStorage)
*/
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type Tenant = {
  id: string;
  name: string;
  city?: string;
  status: string;
  coverImageUrl?: string;
};

export default function AppHomePage() {
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [isLoggedIn, setIsLoggedIn] = useState<boolean | null>(null);
  const [userCity, setUserCity] = useState<string | null>(null);
  const [anonCity, setAnonCity] = useState("");
  const [showCityPrompt, setShowCityPrompt] = useState(false);
  const [cities, setCities] = useState<string[]>([]);
  const [selectedCity, setSelectedCity] = useState<string>("");
  const [debugCities, setDebugCities] = useState<{ url: string; status: number | null; success: boolean; itemsLength: number; errorCode?: string; errorMessage?: string } | null>(null);
  const [debugTenants, setDebugTenants] = useState<{ url: string; status: number | null; success: boolean; itemsLength: number; errorCode?: string; errorMessage?: string } | null>(null);

  const isDev = process.env.NODE_ENV !== "production";

  // Verifica se utente è loggato e carica city
  useEffect(() => {
    checkUserState();
    loadCities();
  }, []);

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    if (isLoggedIn !== null) {
      loadTenants();
    }
  }, [debouncedQuery, userCity, selectedCity, isLoggedIn]);

  async function loadCities() {
    try {
      const url = "/api/public/cities";
      const res = await fetch(url, { cache: "no-store" });
      const json = await res.json();
      
      // Debug info per cities
      if (isDev) {
        setDebugCities({
          url,
          status: res.status,
          success: res.ok && json?.ok === true,
          itemsLength: json?.data?.items?.length || 0,
          errorCode: json?.error?.code,
          errorMessage: json?.error?.message,
        });
      }
      
      if (res.ok && json?.ok) {
        setCities(json.data?.items || []);
      } else {
        setCities([]);
      }
    } catch (err) {
      setCities([]);
      if (isDev) {
        setDebugCities({
          url: "/api/public/cities",
          status: null,
          success: false,
          itemsLength: 0,
          errorMessage: err instanceof Error ? err.message : "Network error",
        });
      }
    }
  }

  async function checkUserState() {
    try {
      const meRes = await fetch("/api/me", { cache: "no-store" });
      const meJson = await meRes.json();

      if (meRes.ok && meJson?.ok) {
        setIsLoggedIn(true);
        // Carica city dal profilo
        const profileRes = await fetch("/api/me/profile", { cache: "no-store" });
        const profileJson = await profileRes.json();
        if (profileRes.ok && profileJson?.ok) {
          setUserCity(profileJson.data?.profile?.city || null);
        }
      } else {
        setIsLoggedIn(false);
        // Carica city da localStorage
        const storedCity = typeof window !== "undefined" ? localStorage.getItem("tavo_city") : null;
        if (storedCity) {
          setUserCity(storedCity);
        } else {
          setShowCityPrompt(true);
        }
      }
    } catch {
      setIsLoggedIn(false);
      const storedCity = typeof window !== "undefined" ? localStorage.getItem("tavo_city") : null;
      if (storedCity) {
        setUserCity(storedCity);
      } else {
        setShowCityPrompt(true);
      }
    }
  }

  function applyAnonCity() {
    if (!anonCity.trim()) return;
    if (typeof window !== "undefined") {
      localStorage.setItem("tavo_city", anonCity.trim());
      setUserCity(anonCity.trim());
      setShowCityPrompt(false);
    }
  }

  async function loadTenants() {
    try {
      setLoading(true);
      setError(null);

      const params = new URLSearchParams();
      if (debouncedQuery.trim()) {
        params.set("q", debouncedQuery.trim());
      }
      // Priorità: selectedCity (filtro UI) > userCity (zona profilo/localStorage)
      const cityFilter = selectedCity || userCity;
      if (cityFilter && cityFilter !== "Tutte") {
        params.set("city", cityFilter);
      }
      params.set("limit", "20");

      const url = `/api/public/tenants?${params.toString()}`;
      const res = await fetch(url, {
        cache: "no-store",
      });
      const json = await res.json();

      // Debug info per tenants
      if (isDev) {
        setDebugTenants({
          url,
          status: res.status,
          success: res.ok && json?.ok === true,
          itemsLength: json?.data?.items?.length || 0,
          errorCode: json?.error?.code,
          errorMessage: json?.error?.message,
        });
      }

      if (!res.ok || !json?.ok) {
        setError(json?.error?.message || "Errore nel caricamento");
        return;
      }

      setTenants(json.data?.items || []);
    } catch (err) {
      setError("Errore di rete");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="stack-lg">
      <div className="stack-md">
        <h1 className="h1">Trova la tua discoteca</h1>
        <p className="helper">
          Cerca tra le discoteche disponibili e scopri i prossimi eventi
        </p>
      </div>

      {/* Prompt zona per anonimi */}
      {showCityPrompt && !isLoggedIn && (
        <div className="card" style={{ backgroundColor: "var(--bg-secondary, #f5f5f5)", padding: 16 }}>
          <div className="stack-sm">
            <p className="label" style={{ margin: 0 }}>Seleziona la tua zona</p>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <input
                type="text"
                placeholder="Es: Milano, Roma..."
                value={anonCity}
                onChange={(e) => setAnonCity(e.target.value)}
                className="input"
                style={{ minHeight: "44px", flex: 1, minWidth: 200 }}
              />
              <button
                onClick={applyAnonCity}
                className="btn btn-primary"
                style={{ minHeight: "44px" }}
              >
                Applica
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mostra zona attiva (solo se non c'è filtro città UI) */}
      {userCity && !selectedCity && (
        <div className="helper" style={{ fontSize: "14px", opacity: 0.8 }}>
          Zona: <strong>{userCity}</strong>
        </div>
      )}

      {/* Filtri: Search + Città */}
      <div className="stack-sm" style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
        {/* Search */}
        <input
          type="text"
          placeholder="Cerca discoteca..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="input"
          style={{ minHeight: "44px", flex: 1, minWidth: 200 }}
        />
        
        {/* Select Città - SEMPRE visibile */}
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <select
            value={selectedCity}
            onChange={(e) => setSelectedCity(e.target.value)}
            className="input"
            style={{ minHeight: "44px", minWidth: 180 }}
          >
            <option value="">Tutte</option>
            {cities.map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </select>
          {cities.length === 0 && (
            <p className="helper" style={{ fontSize: "11px", opacity: 0.6, margin: 0 }}>
              Nessuna città disponibile (controlla /api/public/cities)
            </p>
          )}
        </div>
      </div>

      {/* Debug box (DEV-ONLY) */}
      {isDev && (debugCities || debugTenants) && (
        <div className="card" style={{ 
          backgroundColor: "var(--bg-secondary, #f5f5f5)", 
          padding: 16,
          border: "1px solid var(--border, #ddd)",
          fontSize: "12px",
          fontFamily: "monospace"
        }}>
          <div className="stack-sm">
            <p className="label" style={{ margin: 0, fontSize: "13px", fontWeight: 700 }}>
              Debug (dev)
            </p>
            <div className="stack-xs">
              {debugCities && (
                <div style={{ marginTop: 8, padding: 8, backgroundColor: "var(--bg, #fff)", borderRadius: 4 }}>
                  <div><strong>Cities API:</strong></div>
                  <div>URL: {debugCities.url}</div>
                  <div>Status: {debugCities.status ?? "N/A"}</div>
                  {debugCities.errorCode && (
                    <div>Error Code: {debugCities.errorCode}</div>
                  )}
                  {debugCities.errorMessage && (
                    <div>Error Message: {debugCities.errorMessage}</div>
                  )}
                  <div>Success: {debugCities.success ? "✓" : "✗"}</div>
                  <div>Items: {debugCities.itemsLength}</div>
                </div>
              )}
              {debugTenants && (
                <div style={{ marginTop: 8, padding: 8, backgroundColor: "var(--bg, #fff)", borderRadius: 4 }}>
                  <div><strong>Tenants API:</strong></div>
                  <div>URL: {debugTenants.url}</div>
                  <div>Status: {debugTenants.status ?? "N/A"}</div>
                  {debugTenants.errorCode && (
                    <div>Error Code: {debugTenants.errorCode}</div>
                  )}
                  {debugTenants.errorMessage && (
                    <div>Error Message: {debugTenants.errorMessage}</div>
                  )}
                  <div>Success: {debugTenants.success ? "✓" : "✗"}</div>
                  <div>Items: {debugTenants.itemsLength}</div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="alert alert-danger" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <p className="helper">Caricamento...</p>
      ) : tenants.length === 0 ? (
        <p className="helper">Nessuna discoteca trovata</p>
      ) : (
        <div className="stack-sm" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 16 }}>
          {tenants.map((tenant) => (
            <Link
              key={tenant.id}
              href={`/app/t/${tenant.id}`}
              className="card"
              style={{ textDecoration: "none", display: "block" }}
            >
              <div className="card-body">
                <h3 className="h3" style={{ margin: 0 }}>
                  {tenant.name}
                </h3>
                {tenant.city && (
                  <p className="helper" style={{ marginTop: 8 }}>
                    {tenant.city}
                  </p>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
