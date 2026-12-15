const RUNTIME_API_BASE_STORAGE_KEY = "aether_backend_api_base_v1";

function normalizeBaseUrl(raw?: string | null): string {
  if (!raw) return "";
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return "";
}

export function getApiBaseUrl(): string {
  const envBase = normalizeBaseUrl(
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_API_BASE_URL
  );
  if (envBase) return envBase;

  try {
    const stored = normalizeBaseUrl(
      localStorage.getItem(RUNTIME_API_BASE_STORAGE_KEY)
    );
    if (stored) return stored;
  } catch {
    // Ignore storage read error
  }
  return "";
}

export function setRuntimeApiBaseUrl(url: string): string {
  const normalized = normalizeBaseUrl(url);
  try {
    if (normalized) {
      localStorage.setItem(RUNTIME_API_BASE_STORAGE_KEY, normalized);
    } else {
      localStorage.removeItem(RUNTIME_API_BASE_STORAGE_KEY);
    }
  } catch {
    // Ignore storage error
  }
  return normalized;
}

export function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const base = getApiBaseUrl();
  return base ? `${base}${cleanPath}` : cleanPath;
}
