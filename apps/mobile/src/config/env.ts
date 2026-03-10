/**
 * Runtime env for mobile app.
 * EXPO_PUBLIC_* vars are inlined at build time; must be set before starting Expo.
 */
function getApiBaseUrl(): string {
  const url = process.env.EXPO_PUBLIC_API_BASE_URL;
  if (!url || url.trim() === "") {
    throw new Error(
      "EXPO_PUBLIC_API_BASE_URL is required. Copy apps/mobile/.env.example to .env and set it (e.g. http://localhost:3000)."
    );
  }
  return url.replace(/\/$/, "");
}

export const env = {
  apiBaseUrl: getApiBaseUrl(),
};
