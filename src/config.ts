// src/config.ts

const NODE_ENV = process.env.NODE_ENV ?? "development";
const isProd = NODE_ENV === "production";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value && isProd) {
    throw new Error(`Missing required env var ${name} in production`);
  }
  return value ?? "";
}

export const config = {
  env: NODE_ENV as "development" | "test" | "production",
  isProd,

  // JWT: in produzione è OBBLIGATORIO, in dev abbiamo fallback
  jwtSecret: requireEnv("JWT_SECRET") || (!isProd ? "dev-secret" : ""),

  // esempio per dopo: SMTP, DB, ecc.
  // dbUrl: requireEnv("DATABASE_URL"),
  // mailHost: process.env.MAIL_HOST ?? "",
};
