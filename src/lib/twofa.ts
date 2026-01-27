// src/lib/twofa.ts
import { authenticator } from "otplib";

export function generateTOTPSecret() {
  return authenticator.generateSecret();
}

export function generateOTPAuthUrl(opts: { secret: string; email: string }) {
  // Nome che vedrai nell'app Authenticator
  return authenticator.keyuri(opts.email, "Tavò Console", opts.secret);
}

export function verifyTOTPCode(opts: { secret: string; token: string }) {
  return authenticator.verify({
    secret: opts.secret,
    token: opts.token,
  });
}
