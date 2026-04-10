/**
 * Task 5.8 — Flussi fragili A/B/C: stessi handler usati da modal / panel / piantina (clubMutation* + tryHandle).
 * @vitest-environment jsdom — vedi vitest.config environmentMatchGlobs
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { useState } from "react";
import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { clubMutationFailure, clubMutationSuccessNotify } from "@/lib/club-mutation-handlers";
import { STALE_WRITE_USER_MESSAGES } from "@/lib/optimistic-conflict-client";
import {
  LIVE_TABLE_STALE_WRITE_CODE,
  RESERVATION_STALE_WRITE_CODE,
} from "@/lib/optimistic-write-codes";
import { SERATA_LIVE_SYNC, SERATA_RESERVATIONS_SYNC } from "@/lib/serata-sync-events";
import {
  setOptimisticWriteTelemetrySink,
  type OptimisticTelemetryEvent,
} from "@/lib/optimistic-write-telemetry";
import type { OptimisticTelemetryContext } from "@/lib/optimistic-write-telemetry";

const CTX_A: OptimisticTelemetryContext = {
  entityType: "reservation",
  source: "FlowA_ModalStub",
  routePath: "PATCH /api/club/.../reservations/[id]",
};

const CTX_B: OptimisticTelemetryContext = {
  entityType: "live_table",
  source: "FlowB_PanelStub",
  routePath: "PATCH /api/club/.../live-tables/[id] (core)",
};

const CTX_C: OptimisticTelemetryContext = {
  entityType: "live_table",
  source: "FlowC_FloorplanStub",
  routePath: "PATCH /api/club/.../live-tables/[id] (map)",
};

function FlowAModalStub({ fetchJson }: { fetchJson: () => Promise<unknown> }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <div data-testid="flow-a-err">{error ?? ""}</div>
      <button
        type="button"
        data-testid="flow-a-submit"
        onClick={async () => {
          setError(null);
          const data = (await fetchJson()) as {
            ok?: boolean;
            data?: unknown;
            error?: unknown;
            requestId?: string;
          };
          if (!data?.ok || !data?.data) {
            const f = clubMutationFailure(data, "ev-flow-a", CTX_A, "Errore generico modal");
            setError(f.message);
            return;
          }
          clubMutationSuccessNotify(data, CTX_A);
        }}
      >
        submit
      </button>
    </>
  );
}

function FlowBPanelStub({ fetchJson }: { fetchJson: () => Promise<unknown> }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <div data-testid="flow-b-err">{error ?? ""}</div>
      <button
        type="button"
        data-testid="flow-b-submit"
        onClick={async () => {
          setError(null);
          const data = (await fetchJson()) as {
            ok?: boolean;
            data?: unknown;
            error?: unknown;
            requestId?: string;
          };
          if (!data?.ok || !data?.data) {
            const f = clubMutationFailure(data, "ev-flow-b", CTX_B, "Errore generico panel");
            setError(f.message);
            return;
          }
          clubMutationSuccessNotify(data, CTX_B);
        }}
      >
        submit
      </button>
    </>
  );
}

function FlowCFloorplanStub({ fetchJson }: { fetchJson: () => Promise<unknown> }) {
  const [banner, setBanner] = useState<string | null>(null);
  return (
    <>
      <div role="alert" data-testid="flow-c-banner">
        {banner ?? ""}
      </div>
      <button
        type="button"
        data-testid="flow-c-submit"
        onClick={async () => {
          setBanner(null);
          const data = (await fetchJson()) as {
            ok?: boolean;
            data?: unknown;
            error?: unknown;
            requestId?: string;
          };
          if (data?.ok && data?.data) {
            clubMutationSuccessNotify(data, CTX_C);
            return;
          }
          const fail = clubMutationFailure(data, "ev-flow-c", CTX_C, "Errore mappa generico");
          if (fail.kind === "stale") setBanner(fail.message);
        }}
      >
        patch-map
      </button>
    </>
  );
}

function FlowLiveNoOpStub({ fetchJson }: { fetchJson: () => Promise<unknown> }) {
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  return (
    <>
      <div data-testid="noop-err">{error ?? ""}</div>
      <div data-testid="noop-ok">{ok ? "ok" : ""}</div>
      <button
        type="button"
        data-testid="noop-submit"
        onClick={async () => {
          setError(null);
          setOk(false);
          const data = (await fetchJson()) as {
            ok?: boolean;
            data?: unknown;
            error?: unknown;
            requestId?: string;
          };
          if (!data?.ok || !data?.data) {
            const f = clubMutationFailure(data, "ev-noop", CTX_B, "fail");
            setError(f.message);
            return;
          }
          clubMutationSuccessNotify(data, CTX_B);
          setOk(true);
        }}
      >
        go
      </button>
    </>
  );
}

describe("Task 5.8 — UI-adjacent optimistic flows (handlers reali)", () => {
  const events: OptimisticTelemetryEvent[] = [];

  beforeEach(() => {
    cleanup();
    events.length = 0;
    setOptimisticWriteTelemetrySink((e) => {
      events.push(e);
    });
  });

  afterEach(() => {
    cleanup();
    setOptimisticWriteTelemetrySink(null);
    vi.unstubAllGlobals();
  });

  it("Flusso A: stale reservation → messaggio UX + sync events + telemetry stale", async () => {
    const dispatch = vi.spyOn(window, "dispatchEvent");
    const fetchJson = vi.fn().mockResolvedValue({
      ok: false,
      error: {
        code: RESERVATION_STALE_WRITE_CODE,
        message: "backend",
        details: { currentUpdatedAt: "t1" },
      },
      requestId: "r1",
    });
    render(<FlowAModalStub fetchJson={fetchJson} />);
    fireEvent.click(screen.getByTestId("flow-a-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("flow-a-err").textContent).toBe(STALE_WRITE_USER_MESSAGES.reservation);
    });
    expect(dispatch.mock.calls.some((c) => (c[0] as CustomEvent).type === SERATA_LIVE_SYNC)).toBe(true);
    expect(dispatch.mock.calls.some((c) => (c[0] as CustomEvent).type === SERATA_RESERVATIONS_SYNC)).toBe(
      true
    );
    expect(events.some((e) => e.outcome === "stale" && e.entityType === "reservation")).toBe(true);
    expect(events.some((e) => e.outcome === "generic_error")).toBe(false);
  });

  it("Flusso B: stale live → messaggio UX + telemetry", async () => {
    const dispatch = vi.spyOn(window, "dispatchEvent");
    const fetchJson = vi.fn().mockResolvedValue({
      ok: false,
      error: { code: LIVE_TABLE_STALE_WRITE_CODE, message: "x", details: { currentUpdatedAt: "u" } },
      requestId: "r2",
    });
    render(<FlowBPanelStub fetchJson={fetchJson} />);
    fireEvent.click(screen.getByTestId("flow-b-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("flow-b-err").textContent).toBe(STALE_WRITE_USER_MESSAGES.live);
    });
    expect(dispatch).toHaveBeenCalled();
    expect(events.some((e) => e.outcome === "stale" && e.entityType === "live_table")).toBe(true);
  });

  it("Flusso C: stale map → banner role=alert + telemetry stale (no generic fallback testo)", async () => {
    const fetchJson = vi.fn().mockResolvedValue({
      ok: false,
      error: { code: LIVE_TABLE_STALE_WRITE_CODE, message: "x", details: {} },
      requestId: "r3",
    });
    render(<FlowCFloorplanStub fetchJson={fetchJson} />);
    fireEvent.click(screen.getByTestId("flow-c-submit"));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toBe(STALE_WRITE_USER_MESSAGES.live);
    });
    expect(events.some((e) => e.outcome === "stale")).toBe(true);
  });

  it("no-op live: success con data.noOp → telemetry no_op, nessun errore", async () => {
    const fetchJson = vi.fn().mockResolvedValue({
      ok: true,
      data: { venueTableId: "vt1", noOp: true, updatedAt: "same" },
      requestId: "r4",
    });
    render(<FlowLiveNoOpStub fetchJson={fetchJson} />);
    fireEvent.click(screen.getByTestId("noop-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("noop-ok").textContent).toBe("ok");
    });
    expect(screen.getByTestId("noop-err").textContent).toBe("");
    expect(events.some((e) => e.outcome === "no_op" && e.entityType === "live_table")).toBe(true);
  });

  it("errore generico: non stale → fallback messaggio + telemetry generic_error", async () => {
    const fetchJson = vi.fn().mockResolvedValue({
      ok: false,
      error: { code: "OTHER_THING", message: "Messaggio server specifico" },
      requestId: "r5",
    });
    render(<FlowAModalStub fetchJson={fetchJson} />);
    fireEvent.click(screen.getByTestId("flow-a-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("flow-a-err").textContent).toBe("Messaggio server specifico");
    });
    expect(events.some((e) => e.outcome === "generic_error" && e.errorCode === "OTHER_THING")).toBe(true);
  });
});
