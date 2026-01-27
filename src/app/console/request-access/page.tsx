// src/app/console/request-access/page.tsx
/*
Pagina richiesta accesso per locali
Form: nome locale, città, nome referente, email, telefono
Submit: toast "Richiesta inviata" + salva in localStorage (dev) oppure mailto:
*/
"use client";

import { useState, FormEvent } from "react";
import Link from "next/link";

export default function RequestAccessPage() {
  const [formData, setFormData] = useState({
    venueName: "",
    city: "",
    contactName: "",
    email: "",
    phone: "",
  });
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isDev = process.env.NODE_ENV === "development";

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      // Validazione base
      if (!formData.venueName.trim() || !formData.contactName.trim() || !formData.email.trim()) {
        setError("Compila tutti i campi obbligatori");
        setLoading(false);
        return;
      }

      // Validazione email base
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(formData.email)) {
        setError("Inserisci un'email valida");
        setLoading(false);
        return;
      }

      // In dev: salva in localStorage
      if (isDev) {
        const requests = JSON.parse(localStorage.getItem("tavo_access_requests") || "[]");
        requests.push({
          ...formData,
          submittedAt: new Date().toISOString(),
        });
        localStorage.setItem("tavo_access_requests", JSON.stringify(requests));
        console.log("[DEV] Richiesta accesso salvata in localStorage:", formData);
      }

      // In production o come fallback: mailto
      const subject = encodeURIComponent(`Richiesta accesso Tavò - ${formData.venueName}`);
      const body = encodeURIComponent(
        `Ciao,\n\nVorrei richiedere l'accesso a Tavò per il seguente locale:\n\n` +
          `Nome locale: ${formData.venueName}\n` +
          `Città: ${formData.city || "N/A"}\n` +
          `Referente: ${formData.contactName}\n` +
          `Email: ${formData.email}\n` +
          `Telefono: ${formData.phone || "N/A"}\n\n` +
          `Grazie!`
      );
      const mailtoUrl = `mailto:info@tavoclub.it?subject=${subject}&body=${body}`;

      // Apri mailto (anche in dev come fallback)
      if (!isDev || window.confirm("Aprire client email? (In dev puoi vedere i dati in console)")) {
        window.location.href = mailtoUrl;
      }

      // Mostra toast di successo
      setSubmitted(true);
      setLoading(false);

      // Reset form dopo 3 secondi
      setTimeout(() => {
        setFormData({
          venueName: "",
          city: "",
          contactName: "",
          email: "",
          phone: "",
        });
        setSubmitted(false);
      }, 3000);
    } catch (err) {
      setError("Errore durante l'invio della richiesta. Riprova.");
      setLoading(false);
    }
  }

  return (
    <main>
      <div className="disco-bg" aria-hidden>
        <div className="layer" />
        <div className="flare" />
      </div>

      {/* Header */}
      <header className="site-header">
        <div className="container navbar">
          <div className="nav-left">
            <Link href="/hub" className="brand">
              <span>Tavò</span>
            </Link>
          </div>
          <div className="nav-right">
            <Link href="/venues" className="nav-link">
              ← Torna a Per Locali
            </Link>
          </div>
        </div>
      </header>

      {/* Form */}
      <section className="section">
        <div className="container" style={{ maxWidth: 600, margin: "0 auto" }}>
          <div className="stack-lg">
            <header className="stack-sm" style={{ textAlign: "center" }}>
              <h1 className="h1">Richiedi accesso</h1>
              <p className="lead" style={{ margin: 0 }}>
                Compila il form per richiedere l&apos;accesso a Tavò per il tuo locale.
                Il team ti contatterà al più presto.
              </p>
            </header>

            {/* Toast successo */}
            {submitted && (
              <div
                className="card"
                style={{
                  backgroundColor: "var(--accent)",
                  color: "var(--bg)",
                  padding: "16px 20px",
                  borderRadius: 8,
                  textAlign: "center",
                }}
              >
                <p style={{ margin: 0, fontWeight: 600 }}>
                  ✓ Richiesta inviata con successo!
                </p>
                <p className="small" style={{ margin: "8px 0 0 0", opacity: 0.9 }}>
                  Ti contatteremo presto all&apos;indirizzo email fornito.
                </p>
              </div>
            )}

            {/* Form */}
            {!submitted && (
              <form onSubmit={handleSubmit} className="card glass">
                <div className="card-body stack-md">
                  {error && (
                    <div className="alert alert-danger" style={{ margin: 0 }}>
                      {error}
                    </div>
                  )}

                  <div className="stack-sm">
                    <label htmlFor="venueName" className="label">
                      Nome locale <span style={{ color: "var(--accent)" }}>*</span>
                    </label>
                    <input
                      id="venueName"
                      name="venueName"
                      type="text"
                      value={formData.venueName}
                      onChange={handleChange}
                      className="input"
                      placeholder="Es: Club Milano"
                      required
                      disabled={loading}
                    />
                  </div>

                  <div className="stack-sm">
                    <label htmlFor="city" className="label">
                      Città
                    </label>
                    <input
                      id="city"
                      name="city"
                      type="text"
                      value={formData.city}
                      onChange={handleChange}
                      className="input"
                      placeholder="Es: Milano"
                      disabled={loading}
                    />
                  </div>

                  <div className="stack-sm">
                    <label htmlFor="contactName" className="label">
                      Nome referente <span style={{ color: "var(--accent)" }}>*</span>
                    </label>
                    <input
                      id="contactName"
                      name="contactName"
                      type="text"
                      value={formData.contactName}
                      onChange={handleChange}
                      className="input"
                      placeholder="Es: Mario Rossi"
                      required
                      disabled={loading}
                    />
                  </div>

                  <div className="stack-sm">
                    <label htmlFor="email" className="label">
                      Email <span style={{ color: "var(--accent)" }}>*</span>
                    </label>
                    <input
                      id="email"
                      name="email"
                      type="email"
                      value={formData.email}
                      onChange={handleChange}
                      className="input"
                      placeholder="esempio@locale.it"
                      required
                      disabled={loading}
                    />
                  </div>

                  <div className="stack-sm">
                    <label htmlFor="phone" className="label">
                      Telefono
                    </label>
                    <input
                      id="phone"
                      name="phone"
                      type="tel"
                      value={formData.phone}
                      onChange={handleChange}
                      className="input"
                      placeholder="Es: +39 123 456 7890"
                      disabled={loading}
                    />
                  </div>

                  <div className="stack-sm" style={{ marginTop: 8 }}>
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={loading || !formData.venueName.trim() || !formData.contactName.trim() || !formData.email.trim()}
                      style={{ width: "100%" }}
                    >
                      {loading ? "Invio in corso..." : "Invia richiesta"}
                    </button>
                    <Link href="/venues" className="btn" style={{ width: "100%", textAlign: "center" }}>
                      Annulla
                    </Link>
                  </div>

                  <p className="small" style={{ margin: 0, textAlign: "center", opacity: 0.7 }}>
                    I dati forniti verranno utilizzati esclusivamente per contattarti riguardo alla tua richiesta.
                  </p>
                </div>
              </form>
            )}

            {/* Info dev */}
            {isDev && (
              <div className="card" style={{ backgroundColor: "var(--bg-elev)", padding: 16, fontSize: "12px" }}>
                <p className="label" style={{ margin: 0, fontSize: "13px", fontWeight: 700 }}>
                  Debug (dev)
                </p>
                <p className="small" style={{ margin: "8px 0 0 0" }}>
                  Le richieste vengono salvate in localStorage con chiave &quot;tavo_access_requests&quot;.
                  Apri la console per vedere i dati.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
