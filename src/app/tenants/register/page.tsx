"use client";

import { useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";

export default function TenantRegisterPage() {
  const router = useRouter();

  // DATI DISCOTECA
  const [tenantName, setTenantName] = useState("");
  const [vatNumber, setVatNumber] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [zip, setZip] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");

  // ACCOUNT OWNER
  const [ownerUsername, setOwnerUsername] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerPassword, setOwnerPassword] = useState(""); // <=== PRIMA MANCAVA

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (loading) return;

    setError(null);
    setSuccess(null);
    setLoading(true);

    try {
      const res = await fetch("/api/tenants/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantName,
          vatNumber,
          address,
          city,
          zip,
          contactName,
          contactEmail,
          contactPhone,
          ownerUsername,
          ownerEmail,
          ownerPassword, // <=== ORA ESISTE DAVVERO
        }),
      });

      const j = await res.json().catch(() => null);

      if (!res.ok || !j?.ok) {
        const errCode = j?.error || "SERVER_ERROR";

        switch (errCode) {
          case "MISSING_FIELDS":
            setError("Compila tutti i campi obbligatori.");
            break;
          case "TENANT_EXISTS":
            setError("Esiste già una discoteca con questo nome o P.IVA.");
            break;
          case "OWNER_EXISTS":
            setError(
              "Esiste già un account con questo username o questa email."
            );
            break;
          default:
            setError("Errore del server. Riprova più tardi.");
        }
        return;
      }

      setSuccess(
        j.message ||
          "Richiesta inviata. Riceverai una mail quando la discoteca sarà approvata."
      );

      // piccolo delay giusto per far vedere il messaggio, poi vai alla pagina di attesa
      setTimeout(() => {
        router.push("/tenants/pending");
      }, 1200);
    } catch (e) {
      console.error(e);
      setError("Connessione non disponibile.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main>
      <div className="disco-bg" aria-hidden>
        <div className="layer" />
        <div className="flare" />
      </div>

      {/* NAVBAR */}
      <header className="site-header">
        <div className="container navbar">
          <div className="nav-left">
            <Link href="/" className="brand">
              <Image
                src="/tavo-logo.png"
                alt="Tavò"
                width={32}
                height={32}
                style={{ marginRight: 8 }}
              />
              <span>Tavò</span>
            </Link>
          </div>
          <div className="nav-right">
            <Link href="/" className="nav-link">
              Torna alla home
            </Link>
            <Link href="/console/login" className="nav-btn">
              Accedi
            </Link>
          </div>
        </div>
      </header>

      {/* FORM */}
      <section className="hero" style={{ padding: "80px 0 40px" }}>
        <div className="container">
          <h1 className="h1" style={{ textAlign: "center", marginBottom: 32 }}>
            Registrazione Discoteca
          </h1>

          <div className="glass auth-card">
            <form onSubmit={onSubmit} className="form-grid" noValidate>
              {/* BLOCCO DISCOTECA */}
              <h2 className="h3">Dati discoteca / locale</h2>

              <label className="field">
                <span className="label">Nome discoteca / locale</span>
                <input
                  className="input"
                  value={tenantName}
                  onChange={(e) => setTenantName(e.target.value)}
                  required
                />
              </label>

              <label className="field">
                <span className="label">Partita IVA / VAT</span>
                <input
                  className="input"
                  value={vatNumber}
                  onChange={(e) => setVatNumber(e.target.value)}
                  required
                />
              </label>

              <label className="field">
                <span className="label">Indirizzo</span>
                <input
                  className="input"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  required
                />
              </label>

              <div className="grid-2">
                <label className="field">
                  <span className="label">Città</span>
                  <input
                    className="input"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    required
                  />
                </label>
                <label className="field">
                  <span className="label">CAP</span>
                  <input
                    className="input"
                    value={zip}
                    onChange={(e) => setZip(e.target.value)}
                    required
                  />
                </label>
              </div>

              <div className="grid-2">
                <label className="field">
                  <span className="label">Nome contatto</span>
                  <input
                    className="input"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    required
                  />
                </label>
                <label className="field">
                  <span className="label">Telefono contatto</span>
                  <input
                    className="input"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                  />
                </label>
              </div>

              <label className="field">
                <span className="label">Email contatto</span>
                <input
                  className="input"
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  required
                />
              </label>

              <hr style={{ borderColor: "rgba(255,255,255,0.06)", margin: "24px 0" }} />

              {/* BLOCCO OWNER */}
              <h2 className="h3">Account proprietario</h2>

              <label className="field">
                <span className="label">Username</span>
                <input
                  className="input"
                  value={ownerUsername}
                  onChange={(e) => setOwnerUsername(e.target.value)}
                  required
                />
              </label>

              <label className="field">
                <span className="label">Email account</span>
                <input
                  className="input"
                  type="email"
                  value={ownerEmail}
                  onChange={(e) => setOwnerEmail(e.target.value)}
                  required
                />
              </label>

              <label className="field">
                <span className="label">Password</span>
                <input
                  className="input"
                  type="password"
                  value={ownerPassword}
                  onChange={(e) => setOwnerPassword(e.target.value)}
                  required
                />
              </label>

              {error && (
                <p className="helper error" style={{ marginTop: 8 }}>
                  {error}
                </p>
              )}
              {success && (
                <p className="helper success" style={{ marginTop: 8 }}>
                  {success}
                </p>
              )}

              <button
                type="submit"
                className="btn btn-primary"
                disabled={loading}
                style={{ width: "100%", justifyContent: "center", marginTop: 16 }}
              >
                {loading ? "Invio in corso..." : "Registrati"}
              </button>

              <p className="helper" style={{ textAlign: "center", marginTop: 12 }}>
                Dubbi? Scrivi a <a href="mailto:info@tavoclub.it">info@tavoclub.it</a>
              </p>
            </form>
          </div>
        </div>
      </section>
    </main>
  );
}
