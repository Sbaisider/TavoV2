// src/app/console/app/events/page.tsx
/*
Pagina gestione eventi: lista eventi + form creazione + bottone publish
*/
"use client";

import { useEffect, useState, FormEvent, useRef } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";

type Event = {
  id: string;
  name: string;
  status: string;
  date: string | null;
  startAt: string | null;
  endAt: string | null;
  notes: string | null;
  description: string | null;
  eventType: string | null;
  coverImage: string | null;
  options: any;
};

export default function EventsPage() {
  const searchParams = useSearchParams();
  const formRef = useRef<HTMLFormElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [unpublishingId, setUnpublishingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    name: "",
    startAt: "",
    endAt: "",
    description: "",
    eventType: "",
    coverImage: "",
    status: "draft",
    notes: "",
    options: {} as any,
  });

  const [expandedSections, setExpandedSections] = useState<{ [key: string]: boolean }>({
    services: false,
    target: false,
    internal: false,
  });

  const [uploadingImage, setUploadingImage] = useState(false);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageAspectRatio, setImageAspectRatio] = useState<"1:1" | "4:5" | "9:16">("1:1");

  const [editData, setEditData] = useState<{
    [key: string]: {
      name: string;
      startAt: string;
      endAt: string;
      description: string;
      eventType: string;
      coverImage: string;
      notes: string;
      options: any;
    };
  }>({});

  useEffect(() => {
    loadEvents();
  }, []);

  // Gestione query param create=1: scroll e focus al form
  useEffect(() => {
    const createParam = searchParams.get("create");
    if (createParam === "1" && formRef.current && nameInputRef.current) {
      // Scroll al form con smooth behavior
      formRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
      // Focus sul primo input dopo un piccolo delay per assicurarsi che lo scroll sia completato
      setTimeout(() => {
        nameInputRef.current?.focus();
      }, 300);
    }
  }, [searchParams]);

  async function loadEvents() {
    try {
      setLoading(true);
      setError(null);

      const res = await fetch("/api/console/events", { cache: "no-store" });
      const json = await res.json();

      // Solo se la risposta HTTP è errore O se json.ok è false, mostra errore
      if (!res.ok) {
        setError(json.error?.message || `Errore HTTP ${res.status}`);
        setEvents([]);
        return;
      }

      // Se res.ok ma json.ok è false, mostra errore dal backend
      if (json.ok === false) {
        setError(json.error?.message || "Errore nel caricamento degli eventi");
        setEvents([]);
        return;
      }

      // Se tutto ok, imposta eventi (anche se array vuoto)
      setEvents(json.data?.events || []);
      setError(null); // Assicura che non ci siano errori residui
    } catch (e: any) {
      setError(e.message || "Errore di rete");
      setEvents([]);
    } finally {
      setLoading(false);
    }
  }

  async function handleImageUpload(file: File) {
    setUploadingImage(true);
    setError(null);

    try {
      // Validazione client-side
      const allowedTypes = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
      if (!allowedTypes.includes(file.type)) {
        setError("Tipo file non supportato. Usa JPEG, PNG o WebP");
        setUploadingImage(false);
        return;
      }

      const maxSize = 5 * 1024 * 1024; // 5MB
      if (file.size > maxSize) {
        setError("File troppo grande. Massimo 5MB");
        setUploadingImage(false);
        return;
      }

      const formData = new FormData();
      formData.append("file", file);
      formData.append("aspectRatio", imageAspectRatio);

      const res = await fetch("/api/console/events/upload-image", {
        method: "POST",
        body: formData,
      });

      const json = await res.json();

      if (!res.ok) {
        setError(json.error?.message || `Errore HTTP ${res.status}`);
        setUploadingImage(false);
        return;
      }

      if (json.ok === false) {
        setError(json.error?.message || "Errore durante l'upload dell'immagine");
        setUploadingImage(false);
        return;
      }

      // Successo
      setFormData({ ...formData, coverImage: json.data.url });
      setImagePreview(json.data.url);
      setSuccess("Immagine caricata con successo");
      setTimeout(() => setSuccess(null), 2000);
    } catch (e: any) {
      setError(e.message || "Errore di rete durante l'upload");
    } finally {
      setUploadingImage(false);
    }
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCreating(true);

    try {
      const payload: any = {
        name: formData.name.trim(), // Usa name (API mapperà a title)
        startAt: formData.startAt || undefined,
        description: formData.description?.trim() || undefined,
        eventType: formData.eventType || undefined,
        coverImage: formData.coverImage || undefined,
        status: formData.status,
        notes: formData.notes?.trim() || undefined,
      };

      if (formData.endAt) {
        payload.endAt = formData.endAt;
      }

      if (formData.options && Object.keys(formData.options).length > 0) {
        payload.options = formData.options;
      }

      const res = await fetch("/api/console/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();

      if (!res.ok) {
        setError(json.error?.message || `Errore HTTP ${res.status}`);
        return;
      }

      if (json.ok === false) {
        setError(json.error?.message || "Errore durante la creazione");
        return;
      }

      // Reset form e ricarica eventi
      setFormData({
        name: "",
        startAt: "",
        endAt: "",
        description: "",
        eventType: "",
        coverImage: "",
        status: "draft",
        notes: "",
        options: {},
      });
      setImagePreview(null);
      setExpandedSections({
        services: false,
        target: false,
        internal: false,
      });
      setSuccess("Evento creato con successo");
      setTimeout(() => setSuccess(null), 3000);
      await loadEvents();
    } catch (e) {
      setError("Errore di rete");
    } finally {
      setCreating(false);
    }
  }

  async function handlePublish(eventId: string) {
    setError(null);
    setPublishingId(eventId);

    try {
      const res = await fetch(`/api/console/events/${eventId}/publish`, {
        method: "POST",
      });

      const json = await res.json();

      if (!res.ok) {
        setError(json.error?.message || `Errore HTTP ${res.status}`);
        return;
      }

      if (json.ok === false) {
        setError(json.error?.message || "Errore durante la pubblicazione");
        return;
      }

      setSuccess("Evento pubblicato con successo");
      setTimeout(() => setSuccess(null), 3000);
      await loadEvents();
    } catch (e: any) {
      setError(e.message || "Errore di rete");
    } finally {
      setPublishingId(null);
    }
  }

  async function handleUnpublish(eventId: string) {
    setError(null);
    setUnpublishingId(eventId);

    try {
      const res = await fetch(`/api/console/events/${eventId}/unpublish`, {
        method: "POST",
      });

      const json = await res.json();

      if (!res.ok) {
        setError(json.error?.message || `Errore HTTP ${res.status}`);
        return;
      }

      if (json.ok === false) {
        setError(json.error?.message || "Errore durante l'annullamento della pubblicazione");
        return;
      }

      setSuccess("Evento riportato a bozza");
      setTimeout(() => setSuccess(null), 3000);
      await loadEvents();
    } catch (e: any) {
      setError(e.message || "Errore di rete");
    } finally {
      setUnpublishingId(null);
    }
  }

  async function handleDelete(eventId: string) {
    if (!confirm("Sei sicuro di voler eliminare questo evento? L'operazione non può essere annullata.")) {
      return;
    }

    setError(null);
    setDeletingId(eventId);

    try {
      const res = await fetch(`/api/console/events/${eventId}`, {
        method: "DELETE",
      });

      const json = await res.json();

      if (!res.ok) {
        setError(json.error?.message || `Errore HTTP ${res.status}`);
        return;
      }

      if (json.ok === false) {
        setError(json.error?.message || "Errore durante l'eliminazione");
        return;
      }

      setSuccess("Evento eliminato con successo");
      setTimeout(() => setSuccess(null), 3000);
      await loadEvents();
    } catch (e: any) {
      setError(e.message || "Errore di rete");
    } finally {
      setDeletingId(null);
    }
  }

  function convertToLocalDateTime(isoString: string | null): string {
    if (!isoString) return "";
    try {
      const d = new Date(isoString);
      if (!isNaN(d.getTime())) {
        const offset = d.getTimezoneOffset();
        const localDate = new Date(d.getTime() - offset * 60 * 1000);
        return localDate.toISOString().slice(0, 16);
      }
    } catch {
      return isoString.slice(0, 16);
    }
    return "";
  }

  function startEdit(event: Event) {
    setEditingId(event.id);
    const startAtLocal = convertToLocalDateTime(event.startAt || event.date);
    const endAtLocal = convertToLocalDateTime(event.endAt);
    setEditData({
      [event.id]: {
        name: event.name,
        startAt: startAtLocal,
        endAt: endAtLocal,
        description: event.description || "",
        eventType: event.eventType || "",
        coverImage: event.coverImage || "",
        notes: event.notes || "",
        options: event.options || {},
      },
    });
    if (event.coverImage) {
      setImagePreview(event.coverImage);
    }
  }

  function cancelEdit() {
    setEditingId(null);
    setEditData({});
    setImagePreview(null);
  }

  async function handleSaveEdit(eventId: string) {
    setError(null);
    const data = editData[eventId];
    if (!data) return;

    try {
      const payload: any = {
        name: data.name.trim(), // Usa name (API mapperà a title)
        startAt: data.startAt || undefined,
        description: data.description?.trim() || undefined,
        eventType: data.eventType || undefined,
        coverImage: data.coverImage || undefined,
        notes: data.notes?.trim() || null,
      };

      if (data.endAt) {
        payload.endAt = data.endAt;
      }

      if (data.options && Object.keys(data.options).length > 0) {
        payload.options = data.options;
      }

      const res = await fetch(`/api/console/events/${eventId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();

      if (!res.ok) {
        setError(json.error?.message || `Errore HTTP ${res.status}`);
        return;
      }

      if (json.ok === false) {
        setError(json.error?.message || "Errore durante l'aggiornamento");
        return;
      }

      setSuccess("Evento aggiornato con successo");
      setTimeout(() => setSuccess(null), 3000);
      setEditingId(null);
      setEditData({});
      setImagePreview(null);
      await loadEvents();
    } catch (e) {
      setError("Errore di rete");
    }
  }

  function formatDate(dateStr: string | null): string {
    if (!dateStr) return "—";
    try {
      const d = new Date(dateStr);
      return d.toLocaleString("it-IT", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return dateStr;
    }
  }

  return (
    <div className="stack-lg">
      {/* Header */}
      <header className="stack-sm">
        <h1 className="h1">Serate & Eventi</h1>
        <p className="lead" style={{ maxWidth: 720 }}>
          Crea e gestisci le serate del tuo locale. Pubblica gli eventi per renderli visibili ai clienti.
        </p>
      </header>

      {/* Error */}
      {error && (
        <div className="card" style={{ backgroundColor: "var(--bg-elev)", border: "1px solid var(--line)" }}>
          <div className="card-body">
            <div className="alert alert-danger" style={{ margin: 0 }}>
              {error}
            </div>
          </div>
        </div>
      )}

      {/* Success Toast */}
      {success && (
        <div className="card" style={{ backgroundColor: "var(--accent)", color: "var(--bg)", border: "none" }}>
          <div className="card-body">
            <p style={{ margin: 0, fontWeight: 600 }}>✓ {success}</p>
          </div>
        </div>
      )}

      {/* Form creazione */}
      <section className="card panel" id="new-event-form">
        <div className="card-body stack-md">
          <h2 className="h3" style={{ margin: 0 }}>Nuovo evento</h2>
          <form ref={formRef} onSubmit={handleCreate} className="stack-md">
            {/* CORE FIELDS */}
            <div className="stack-md" style={{ borderBottom: "1px solid var(--line)", paddingBottom: 20 }}>
              <h3 className="h4" style={{ margin: 0 }}>Informazioni base</h3>

              <div className="stack-sm">
                <label htmlFor="event-name" className="label">
                  Nome evento <span style={{ color: "var(--accent)" }}>*</span>
                </label>
                <input
                  ref={nameInputRef}
                  id="event-name"
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="input"
                  placeholder="Es: Serata Disco"
                  required
                  disabled={creating}
                />
              </div>

              <div className="stack-sm">
                <label htmlFor="event-description" className="label">
                  Descrizione lunga (max 2000 caratteri)
                </label>
                <textarea
                  id="event-description"
                  value={formData.description}
                  onChange={(e) => {
                    if (e.target.value.length <= 2000) {
                      setFormData({ ...formData, description: e.target.value });
                    }
                  }}
                  className="input"
                  rows={6}
                  placeholder="Descrizione dettagliata e completa dell'evento..."
                  disabled={creating}
                  maxLength={2000}
                />
                <p className="helper" style={{ fontSize: 12 }}>
                  {formData.description.length}/2000 caratteri
                </p>
              </div>

              <div className="stack-sm">
                <label htmlFor="event-type" className="label">
                  Tipo evento
                </label>
                <select
                  id="event-type"
                  value={formData.eventType}
                  onChange={(e) => setFormData({ ...formData, eventType: e.target.value })}
                  className="input"
                  disabled={creating}
                >
                  <option value="">Seleziona tipo...</option>
                  <option value="disco">Disco</option>
                  <option value="live">Live</option>
                  <option value="dj set">DJ Set</option>
                  <option value="dinner">Dinner</option>
                  <option value="private">Privato</option>
                  <option value="other">Altro</option>
                </select>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div className="stack-sm">
                  <label htmlFor="event-start" className="label">
                    Data e ora inizio <span style={{ color: "var(--accent)" }}>*</span>
                  </label>
                  <input
                    id="event-start"
                    type="datetime-local"
                    value={formData.startAt}
                    onChange={(e) => setFormData({ ...formData, startAt: e.target.value })}
                    className="input"
                    required
                    disabled={creating}
                  />
                </div>

                <div className="stack-sm">
                  <label htmlFor="event-end" className="label">
                    Data e ora fine
                  </label>
                  <input
                    id="event-end"
                    type="datetime-local"
                    value={formData.endAt}
                    onChange={(e) => setFormData({ ...formData, endAt: e.target.value })}
                    className="input"
                    disabled={creating}
                  />
                </div>
              </div>

              {/* Upload immagine */}
              <div className="stack-sm">
                <label className="label">Locandina / Copertina</label>
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                    <label
                      htmlFor="image-upload"
                      className="btn"
                      style={{ cursor: uploadingImage ? "not-allowed" : "pointer", opacity: uploadingImage ? 0.5 : 1 }}
                    >
                      {uploadingImage ? "Caricamento..." : "Scegli immagine"}
                    </label>
                    <input
                      id="image-upload"
                      type="file"
                      accept="image/jpeg,image/jpg,image/png,image/webp"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleImageUpload(file);
                      }}
                      disabled={uploadingImage}
                      style={{ display: "none" }}
                    />
                    <select
                      value={imageAspectRatio}
                      onChange={(e) => setImageAspectRatio(e.target.value as "1:1" | "4:5" | "9:16")}
                      className="input"
                      style={{ width: "auto" }}
                      disabled={uploadingImage}
                    >
                      <option value="1:1">Formato 1:1 (Quadrato)</option>
                      <option value="4:5">Formato 4:5 (Verticale)</option>
                      <option value="9:16">Formato 9:16 (Stories)</option>
                    </select>
                  </div>
                  {(imagePreview || formData.coverImage) && (
                    <div style={{ position: "relative", maxWidth: 300 }}>
                      <img
                        src={imagePreview || formData.coverImage || ""}
                        alt="Preview"
                        style={{
                          width: "100%",
                          height: "auto",
                          borderRadius: 8,
                          border: "1px solid var(--line)",
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setImagePreview(null);
                          setFormData({ ...formData, coverImage: "" });
                        }}
                        className="btn"
                        style={{
                          position: "absolute",
                          top: 8,
                          right: 8,
                          padding: "4px 8px",
                          fontSize: 12,
                        }}
                      >
                        Rimuovi
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Visibilità */}
              <div className="stack-sm">
                <label className="label">Visibilità</label>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                    <input
                      type="radio"
                      name="status"
                      value="draft"
                      checked={formData.status === "draft"}
                      onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                      disabled={creating}
                    />
                    <span>Bozza (non visibile ai clienti)</span>
                  </label>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                    <input
                      type="radio"
                      name="status"
                      value="scheduled"
                      checked={formData.status === "scheduled"}
                      onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                      disabled={creating}
                    />
                    <span>Programmato (pubblicazione automatica all'orario previsto)</span>
                  </label>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                    <input
                      type="radio"
                      name="status"
                      value="published"
                      checked={formData.status === "published"}
                      onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                      disabled={creating}
                    />
                    <span>Pubblicato (visibile ai clienti)</span>
                  </label>
                </div>
              </div>
            </div>

            {/* SERVICI - Sezione collapsable */}
            <div className="stack-sm">
              <button
                type="button"
                onClick={() => setExpandedSections({ ...expandedSections, services: !expandedSections.services })}
                className="btn"
                style={{ width: "100%", justifyContent: "space-between" }}
              >
                <span>Servizi</span>
                <span>{expandedSections.services ? "−" : "+"}</span>
              </button>

              {expandedSections.services && (
                <div className="stack-md" style={{ padding: 16, backgroundColor: "var(--bg-elev)", borderRadius: 8 }}>
                  {/* Navetta */}
                  <div className="stack-sm">
                    <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={formData.options?.services?.navetta?.enabled || false}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            options: {
                              ...formData.options,
                              services: {
                                ...formData.options?.services,
                                navetta: {
                                  ...formData.options?.services?.navetta,
                                  enabled: e.target.checked,
                                },
                              },
                            },
                          })
                        }
                        disabled={creating}
                      />
                      <span>Navetta disponibile</span>
                    </label>
                    {formData.options?.services?.navetta?.enabled && (
                      <div style={{ marginLeft: 28 }}>
                        <textarea
                          placeholder="Note navetta (orari, percorsi, punti di ritrovo...)"
                          value={formData.options?.services?.navetta?.notes || ""}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              options: {
                                ...formData.options,
                                services: {
                                  ...formData.options?.services,
                                  navetta: {
                                    ...formData.options?.services?.navetta,
                                    notes: e.target.value,
                                  },
                                },
                              },
                            })
                          }
                          className="input"
                          rows={2}
                          disabled={creating}
                        />
                      </div>
                    )}
                  </div>

                  {/* Guardaroba */}
                  <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={formData.options?.services?.guardaroba || false}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          options: {
                            ...formData.options,
                            services: {
                              ...formData.options?.services,
                              guardaroba: e.target.checked,
                            },
                          },
                        })
                      }
                      disabled={creating}
                    />
                    <span>Guardaroba disponibile</span>
                  </label>

                  {/* Area fumatori */}
                  <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={formData.options?.services?.areaFumatori || false}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          options: {
                            ...formData.options,
                            services: {
                              ...formData.options?.services,
                              areaFumatori: e.target.checked,
                            },
                          },
                        })
                      }
                      disabled={creating}
                    />
                    <span>Area fumatori</span>
                  </label>

                  {/* Tavoli VIP */}
                  <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={formData.options?.services?.tavoliVIP || false}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          options: {
                            ...formData.options,
                            services: {
                              ...formData.options?.services,
                              tavoliVIP: e.target.checked,
                            },
                          },
                        })
                      }
                      disabled={creating}
                    />
                    <span>Tavoli VIP disponibili</span>
                  </label>
                </div>
              )}
            </div>

            {/* TARGET & POLICY - Sezione collapsable */}
            <div className="stack-sm">
              <button
                type="button"
                onClick={() => setExpandedSections({ ...expandedSections, target: !expandedSections.target })}
                className="btn"
                style={{ width: "100%", justifyContent: "space-between" }}
              >
                <span>Target & Policy</span>
                <span>{expandedSections.target ? "−" : "+"}</span>
              </button>

              {expandedSections.target && (
                <div className="stack-md" style={{ padding: 16, backgroundColor: "var(--bg-elev)", borderRadius: 8 }}>
                  {/* Dress Code */}
                  <div className="stack-sm">
                    <label className="label">Dress Code</label>
                    <input
                      type="text"
                      placeholder="Es: Elegante, Casual, Sportivo, No sneakers..."
                      value={formData.options?.target?.dressCode || ""}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          options: {
                            ...formData.options,
                            target: { ...formData.options?.target, dressCode: e.target.value },
                          },
                        })
                      }
                      className="input"
                      disabled={creating}
                    />
                  </div>

                  {/* Età minima */}
                  <div className="stack-sm">
                    <label className="label">Età minima</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      placeholder="Es: 18, 21..."
                      value={formData.options?.target?.etaMinima || ""}
                      onChange={(e) => {
                        const val = e.target.value ? parseInt(e.target.value) : undefined;
                        setFormData({
                          ...formData,
                          options: {
                            ...formData.options,
                            target: { ...formData.options?.target, etaMinima: val },
                          },
                        });
                      }}
                      className="input"
                      disabled={creating}
                    />
                  </div>

                  {/* Ingresso */}
                  <div className="stack-sm">
                    <label className="label">Ingresso</label>
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={formData.options?.target?.ingressoUomo !== false}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              options: {
                                ...formData.options,
                                target: { ...formData.options?.target, ingressoUomo: e.target.checked },
                              },
                            })
                          }
                          disabled={creating}
                        />
                        <span>Uomo</span>
                      </label>
                      <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={formData.options?.target?.ingressoDonna !== false}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              options: {
                                ...formData.options,
                                target: { ...formData.options?.target, ingressoDonna: e.target.checked },
                              },
                            })
                          }
                          disabled={creating}
                        />
                        <span>Donna</span>
                      </label>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* DATI INTERNI - Sezione collapsable */}
            <div className="stack-sm">
              <button
                type="button"
                onClick={() => setExpandedSections({ ...expandedSections, internal: !expandedSections.internal })}
                className="btn"
                style={{ width: "100%", justifyContent: "space-between" }}
              >
                <span>Dati interni (non visibili ai clienti)</span>
                <span>{expandedSections.internal ? "−" : "+"}</span>
              </button>

              {expandedSections.internal && (
                <div className="stack-md" style={{ padding: 16, backgroundColor: "var(--bg-elev)", borderRadius: 8 }}>
                  {/* Note staff */}
                  <div className="stack-sm">
                    <label className="label">Note staff</label>
                    <textarea
                      placeholder="Note interne per lo staff (orari turni, compiti specifici, istruzioni speciali...)"
                      value={formData.options?.internal?.noteStaff || ""}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          options: {
                            ...formData.options,
                            internal: { ...formData.options?.internal, noteStaff: e.target.value },
                          },
                        })
                      }
                      className="input"
                      rows={4}
                      disabled={creating}
                    />
                  </div>

                  {/* Alert operativi */}
                  <div className="stack-sm">
                    <label className="label">Alert operativi</label>
                    <div className="stack-xs">
                      {(formData.options?.internal?.alertOperativi || []).map((alert, idx) => (
                        <div key={idx} style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                          <input
                            type="text"
                            value={alert}
                            onChange={(e) => {
                              const newAlerts = [...(formData.options?.internal?.alertOperativi || [])];
                              newAlerts[idx] = e.target.value;
                              setFormData({
                                ...formData,
                                options: {
                                  ...formData.options,
                                  internal: { ...formData.options?.internal, alertOperativi: newAlerts },
                                },
                              });
                            }}
                            className="input"
                            placeholder="Es: Controllare fornitori, Allestire area vip..."
                            disabled={creating}
                            style={{ flex: 1 }}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const newAlerts = [...(formData.options?.internal?.alertOperativi || [])];
                              newAlerts.splice(idx, 1);
                              setFormData({
                                ...formData,
                                options: {
                                  ...formData.options,
                                  internal: { ...formData.options?.internal, alertOperativi: newAlerts },
                                },
                              });
                            }}
                            className="btn"
                            disabled={creating}
                          >
                            Rimuovi
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          setFormData({
                            ...formData,
                            options: {
                              ...formData.options,
                              internal: {
                                ...formData.options?.internal,
                                alertOperativi: [...(formData.options?.internal?.alertOperativi || []), ""],
                              },
                            },
                          });
                        }}
                        className="btn"
                        disabled={creating}
                      >
                        + Aggiungi alert
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={creating || !formData.name.trim() || !formData.startAt.trim()}
            >
              {creating ? "Creazione..." : `Crea evento (${formData.status === "published" ? "pubblicato" : "bozza"})`}
            </button>
          </form>
        </div>
      </section>

      {/* Lista eventi */}
      <section className="stack-md">
        <h2 className="h2">Eventi</h2>

        {loading ? (
          <div className="card">
            <div className="card-body">
              <p className="helper" style={{ margin: 0 }}>Caricamento eventi...</p>
            </div>
          </div>
        ) : events.length === 0 ? (
          <div className="card">
            <div className="card-body">
              <p className="helper" style={{ margin: 0 }}>Nessun evento creato.</p>
            </div>
          </div>
        ) : (
          <div className="stack-sm">
            {events.map((event) => (
              <div key={event.id} className="card panel glass">
                <div className="card-body">
                  {editingId === event.id ? (
                    // Modalità edit
                    <div className="stack-md">
                      <div className="stack-sm">
                        <label className="label">Nome evento *</label>
                        <input
                          type="text"
                          value={editData[event.id]?.name || ""}
                          onChange={(e) =>
                            setEditData({
                              ...editData,
                              [event.id]: { ...editData[event.id], name: e.target.value },
                            })
                          }
                          className="input"
                          required
                        />
                      </div>
                      <div className="stack-sm">
                        <label className="label">Descrizione (max 500)</label>
                        <textarea
                          value={editData[event.id]?.description || ""}
                          onChange={(e) => {
                            if (e.target.value.length <= 500) {
                              setEditData({
                                ...editData,
                                [event.id]: { ...editData[event.id], description: e.target.value },
                              });
                            }
                          }}
                          className="input"
                          rows={3}
                          maxLength={500}
                        />
                        <p className="helper" style={{ fontSize: 12 }}>
                          {(editData[event.id]?.description || "").length}/500
                        </p>
                      </div>
                      <div className="stack-sm">
                        <label className="label">Tipo evento</label>
                        <select
                          value={editData[event.id]?.eventType || ""}
                          onChange={(e) =>
                            setEditData({
                              ...editData,
                              [event.id]: { ...editData[event.id], eventType: e.target.value },
                            })
                          }
                          className="input"
                        >
                          <option value="">Seleziona...</option>
                          <option value="disco">Disco</option>
                          <option value="live">Live</option>
                          <option value="dinner">Dinner</option>
                          <option value="private">Privato</option>
                          <option value="other">Altro</option>
                        </select>
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                        <div className="stack-sm">
                          <label className="label">Data inizio *</label>
                          <input
                            type="datetime-local"
                            value={editData[event.id]?.startAt || ""}
                            onChange={(e) =>
                              setEditData({
                                ...editData,
                                [event.id]: { ...editData[event.id], startAt: e.target.value },
                              })
                            }
                            className="input"
                            required
                          />
                        </div>
                        <div className="stack-sm">
                          <label className="label">Data fine</label>
                          <input
                            type="datetime-local"
                            value={editData[event.id]?.endAt || ""}
                            onChange={(e) =>
                              setEditData({
                                ...editData,
                                [event.id]: { ...editData[event.id], endAt: e.target.value },
                              })
                            }
                            className="input"
                          />
                        </div>
                      </div>
                      <div className="stack-sm">
                        <label className="label">Note</label>
                        <textarea
                          value={editData[event.id]?.notes || ""}
                          onChange={(e) =>
                            setEditData({
                              ...editData,
                              [event.id]: { ...editData[event.id], notes: e.target.value },
                            })
                          }
                          className="input"
                          rows={2}
                        />
                      </div>
                      <div style={{ display: "flex", gap: 8 }}>
                        <button
                          className="btn btn-primary"
                          onClick={() => handleSaveEdit(event.id)}
                          disabled={!editData[event.id]?.name || !editData[event.id]?.startAt}
                        >
                          Salva
                        </button>
                        <button className="btn" onClick={cancelEdit}>
                          Annulla
                        </button>
                      </div>
                    </div>
                  ) : (
                    // Modalità view
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap" }}>
                      <div className="stack-xs" style={{ flex: 1, minWidth: 200 }}>
                        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                          <Link 
                            href={`/console/app/events/${event.id}`} 
                            style={{ 
                              textDecoration: "none", 
                              color: "inherit",
                              transition: "opacity 0.2s ease"
                            }}
                            className="event-name-link"
                          >
                            <h3 className="h4" style={{ margin: 0, cursor: "pointer" }}>{event.name}</h3>
                          </Link>
                          {event.eventType && (
                            <span className="badge" style={{ fontSize: 11 }}>
                              {event.eventType}
                            </span>
                          )}
                        </div>
                        <p className="helper" style={{ margin: 0 }}>
                          {formatDate(event.startAt || event.date)}
                          {event.endAt && ` - ${formatDate(event.endAt)}`}
                        </p>
                        {event.description && (
                          <p className="small" style={{ margin: "4px 0 0 0", opacity: 0.9 }}>
                            {event.description.length > 100 ? event.description.slice(0, 100) + "..." : event.description}
                          </p>
                        )}
                        {/* Info servizi */}
                        {event.options && typeof event.options === "object" && (
                          <div style={{ marginTop: 8, display: "flex", flexWrap: "wrap", gap: 4 }}>
                            {event.options.services?.navetta?.enabled && (
                              <span className="badge" style={{ fontSize: 10, opacity: 0.8 }}>🚐 Navetta</span>
                            )}
                            {event.options.services?.guardaroba && (
                              <span className="badge" style={{ fontSize: 10, opacity: 0.8 }}>🧥 Guardaroba</span>
                            )}
                            {event.options.services?.areaFumatori && (
                              <span className="badge" style={{ fontSize: 10, opacity: 0.8 }}>🚬 Fumatori</span>
                            )}
                            {event.options.services?.tavoliVIP && (
                              <span className="badge" style={{ fontSize: 10, opacity: 0.8 }}>💎 VIP</span>
                            )}
                            {event.options.target?.dressCode && (
                              <span className="badge" style={{ fontSize: 10, opacity: 0.8 }}>
                                👔 {event.options.target.dressCode}
                              </span>
                            )}
                            {event.options.target?.etaMinima && (
                              <span className="badge" style={{ fontSize: 10, opacity: 0.8 }}>
                                18+ {event.options.target.etaMinima > 18 ? `(${event.options.target.etaMinima}+)` : ""}
                              </span>
                            )}
                          </div>
                        )}
                        {event.coverImage && (
                          <img
                            src={event.coverImage}
                            alt={event.name}
                            style={{
                              width: 80,
                              height: 80,
                              objectFit: "cover",
                              borderRadius: 8,
                              marginTop: 8,
                            }}
                          />
                        )}
                        {event.notes && (
                          <p className="small" style={{ margin: "8px 0 0 0", opacity: 0.7 }}>
                            {event.notes}
                          </p>
                        )}
                      </div>
                      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                        <span
                          className="badge"
                          style={{
                            backgroundColor:
                              event.status === "published"
                                ? "var(--accent)"
                                : event.status === "scheduled"
                                ? "#ffa500"
                                : "var(--bg-elev)",
                            color: event.status === "published" || event.status === "scheduled" ? "var(--bg)" : "var(--text)",
                          }}
                        >
                          {event.status === "published"
                            ? "Pubblicato"
                            : event.status === "scheduled"
                            ? "Programmato"
                            : "Bozza"}
                        </span>
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          <button
                            className="btn"
                            onClick={() => startEdit(event)}
                            disabled={!!editingId || !!publishingId || !!unpublishingId || !!deletingId}
                          >
                            Modifica
                          </button>
                          {event.status === "draft" || event.status === "scheduled" ? (
                            <button
                              className="btn btn-primary"
                              onClick={() => handlePublish(event.id)}
                              disabled={!!publishingId || !!unpublishingId || !!deletingId || !!editingId}
                            >
                              {publishingId === event.id ? "Pubblicazione..." : "Pubblica"}
                            </button>
                          ) : (
                            <button
                              className="btn"
                              onClick={() => handleUnpublish(event.id)}
                              disabled={!!publishingId || !!unpublishingId || !!deletingId || !!editingId}
                            >
                              {unpublishingId === event.id ? "Annullamento..." : "Annulla pubblicazione"}
                            </button>
                          )}
                          <button
                            className="btn"
                            onClick={() => handleDelete(event.id)}
                            disabled={!!publishingId || !!unpublishingId || !!deletingId || !!editingId}
                            style={{ color: "var(--danger, #ff4444)" }}
                          >
                            {deletingId === event.id ? "Eliminazione..." : "Elimina"}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
