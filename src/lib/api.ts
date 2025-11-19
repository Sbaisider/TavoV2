export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  const j = await r.json();
  if (!r.ok || j?.ok === false) throw new Error(j?.error?.message || "Errore");
  return (j?.data ?? j) as T;
}
