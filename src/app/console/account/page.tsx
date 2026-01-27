"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

type Profile = {
  id: string;
  email: string;
  username: string;
  twoFactorEnabled: boolean;
};

export default function AccountPage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [errProfile, setErrProfile] = useState<string | null>(null);

  // cambio password
  const [currentPwd, setCurrentPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");
  const [pwdMsg, setPwdMsg] = useState<string | null>(null);
  const [pwdErr, setPwdErr] = useState<string | null>(null);
  const [pwdLoading, setPwdLoading] = useState(false);

  // 2FA
  const [twofaStage, setTwofaStage] = useState<
    "idle" | "pending" | "enabled"
  >("idle");
  const [otpCode, setOtpCode] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [twofaErr, setTwofaErr] = useState<string | null>(null);
  const [twofaMsg, setTwofaMsg] = useState<string | null>(null);
  const [twofaLoading, setTwofaLoading] = useState(false);
  const [disablePwd, setDisablePwd] = useState("");
  const [disableLoading, setDisableLoading] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const r = await fetch("/api/account/security", {
          cache: "no-store",
        });
        const j = await r.json();
        if (!r.ok || !j?.ok) {
          setErrProfile(j?.error || "Impossibile caricare il profilo.");
        } else {
          setProfile(j.profile);
          setTwofaStage(j.profile.twoFactorEnabled ? "enabled" : "idle");
        }
      } catch {
        setErrProfile("Errore di rete.");
      } finally {
        setLoadingProfile(false);
      }
    })();
  }, []);

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwdErr(null);
    setPwdMsg(null);
    setPwdLoading(true);

    try {
      const r = await fetch("/api/account/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: currentPwd,
          newPassword: newPwd,
          confirmPassword: confirmPwd,
        }),
      });

      const j = await r.json();
      if (!r.ok || !j?.ok) {
        if (j?.message) {
          setPwdErr(j.message as string);
        } else {
          setPwdErr("Impossibile cambiare la password.");
        }
      } else {
        setPwdMsg("Password aggiornata con successo.");
        setCurrentPwd("");
        setNewPwd("");
        setConfirmPwd("");
      }
    } catch {
      setPwdErr("Errore di rete.");
    } finally {
      setPwdLoading(false);
    }
  }

  async function handleStart2FA() {
    setTwofaErr(null);
    setTwofaMsg(null);
    setTwofaLoading(true);

    try {
      const r = await fetch("/api/account/2fa/initiate", {
        method: "POST",
      });
      const j = await r.json();

      if (!r.ok || !j?.ok) {
        setTwofaErr(j?.error || "Impossibile iniziare la configurazione 2FA.");
        setTwofaLoading(false);
        return;
      }

      // generiamo il QR dal otpauthUrl
      const url: string = j.otpauthUrl;
      const dataUrl = await QRCode.toDataURL(url);
      setQrDataUrl(dataUrl);
      setTwofaStage("pending");
      setTwofaMsg(
        "Scansiona il QR con la tua app di autenticazione, poi inserisci il codice a 6 cifre."
      );
    } catch {
      setTwofaErr("Errore di rete.");
    } finally {
      setTwofaLoading(false);
    }
  }

  async function handleVerify2FA(e: React.FormEvent) {
    e.preventDefault();
    setTwofaErr(null);
    setTwofaMsg(null);
    setTwofaLoading(true);

    try {
      const r = await fetch("/api/account/2fa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: otpCode }),
      });
      const j = await r.json();

      if (!r.ok || !j?.ok) {
        setTwofaErr(j?.error || "Codice non valido.");
      } else {
        setTwofaStage("enabled");
        setTwofaMsg("Autenticazione a due fattori attivata.");
        setOtpCode("");
      }
    } catch {
      setTwofaErr("Errore di rete.");
    } finally {
      setTwofaLoading(false);
    }
  }

  async function handleDisable2FA(e: React.FormEvent) {
    e.preventDefault();
    setTwofaErr(null);
    setTwofaMsg(null);
    setDisableLoading(true);

    try {
      const r = await fetch("/api/account/2fa/disable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: disablePwd }),
      });
      const j = await r.json();

      if (!r.ok || !j?.ok) {
        setTwofaErr(j?.error || "Impossibile disattivare la 2FA.");
      } else {
        setTwofaStage("idle");
        setTwofaMsg("Autenticazione a due fattori disattivata.");
        setDisablePwd("");
        setQrDataUrl(null);
      }
    } catch {
      setTwofaErr("Errore di rete.");
    } finally {
      setDisableLoading(false);
    }
  }

  if (loadingProfile) {
    return <p>Caricamento…</p>;
  }

  if (errProfile || !profile) {
    return (
      <div className="stack-md">
        <h1 className="h2">Account</h1>
        <p className="helper">
          Errore nel caricare il profilo: {errProfile || "sconosciuto"}.
        </p>
      </div>
    );
  }

  return (
    <div className="stack-lg">
      <header className="stack-xs">
        <h1 className="h2">Impostazioni account</h1>
        <p className="helper" style={{ maxWidth: 720 }}>
          Gestisci i dati del tuo account Tavò, la password e la sicurezza.
        </p>
      </header>

      {/* Dati base */}
      <section className="card panel">
        <div className="card-body stack-sm">
          <h2 className="h4">Profilo</h2>
          <p className="helper">
            Username: <strong>{profile.username}</strong>
          </p>
          <p className="helper">
            Email: <strong>{profile.email}</strong>
          </p>
          <p className="helper">
            (Cambio email / username lo facciamo quando decidi le regole su
            verifiche e notifiche, per ora li teniamo fissi.)
          </p>
        </div>
      </section>

      {/* Cambio password */}
      <section className="card panel">
        <div className="card-body stack-sm">
          <h2 className="h4">Cambia password</h2>
          <form className="stack-sm" onSubmit={handleChangePassword}>
            <label className="stack-xs">
              <span className="label">Password attuale</span>
              <input
                className="input"
                type="password"
                value={currentPwd}
                onChange={(e) => setCurrentPwd(e.target.value)}
                autoComplete="current-password"
                required
              />
            </label>

            <label className="stack-xs">
              <span className="label">Nuova password</span>
              <input
                className="input"
                type="password"
                value={newPwd}
                onChange={(e) => setNewPwd(e.target.value)}
                autoComplete="new-password"
                required
              />
            </label>

            <label className="stack-xs">
              <span className="label">Conferma nuova password</span>
              <input
                className="input"
                type="password"
                value={confirmPwd}
                onChange={(e) => setConfirmPwd(e.target.value)}
                autoComplete="new-password"
                required
              />
            </label>

            {pwdErr && (
              <p className="helper" style={{ color: "#ff6b6b" }}>
                {pwdErr}
              </p>
            )}
            {pwdMsg && (
              <p className="helper" style={{ color: "#4caf50" }}>
                {pwdMsg}
              </p>
            )}

            <button
              type="submit"
              className="btn btn-primary"
              disabled={pwdLoading}
            >
              {pwdLoading ? "Salvo..." : "Aggiorna password"}
            </button>
          </form>
        </div>
      </section>

      {/* Sicurezza / 2FA */}
      <section className="card panel">
        <div className="card-body stack-sm">
          <h2 className="h4">Sicurezza &amp; 2FA</h2>

          <p className="helper">
            Stato 2FA:{" "}
            <strong>
              {twofaStage === "enabled" ? "Attivata" : "Non attivata"}
            </strong>
          </p>

          {twofaErr && (
            <p className="helper" style={{ color: "#ff6b6b" }}>
              {twofaErr}
            </p>
          )}
          {twofaMsg && (
            <p className="helper" style={{ color: "#4caf50" }}>
              {twofaMsg}
            </p>
          )}

          {twofaStage === "idle" && (
            <button
              className="btn btn-primary"
              onClick={handleStart2FA}
              disabled={twofaLoading}
            >
              {twofaLoading
                ? "Generazione in corso..."
                : "Attiva autenticazione a due fattori"}
            </button>
          )}

          {twofaStage === "pending" && (
            <div className="stack-md" style={{ marginTop: 16 }}>
              {qrDataUrl && (
                <img
                  src={qrDataUrl}
                  alt="QR 2FA"
                  style={{ width: 180, height: 180 }}
                />
              )}
              <form className="stack-sm" onSubmit={handleVerify2FA}>
                <label className="stack-xs">
                  <span className="label">Codice 2FA</span>
                  <input
                    className="input"
                    type="text"
                    inputMode="numeric"
                    pattern="\d*"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    placeholder="000000"
                    required
                  />
                </label>

                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={twofaLoading}
                >
                  {twofaLoading ? "Verifico..." : "Conferma 2FA"}
                </button>
              </form>
            </div>
          )}

          {twofaStage === "enabled" && (
            <form
              className="stack-sm"
              style={{ marginTop: 16 }}
              onSubmit={handleDisable2FA}
            >
              <p className="helper">
                Per disattivare la 2FA inserisci la tua password (misura di
                sicurezza base per evitare disattivazioni a caso).
              </p>
              <label className="stack-xs">
                <span className="label">Password</span>
                <input
                  className="input"
                  type="password"
                  value={disablePwd}
                  onChange={(e) => setDisablePwd(e.target.value)}
                  required
                />
              </label>
              <button
                type="submit"
                className="btn pill"
                disabled={disableLoading}
              >
                {disableLoading ? "Disattivo..." : "Disattiva 2FA"}
              </button>
            </form>
          )}
        </div>
      </section>
    </div>
  );
}
