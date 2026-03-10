# Tavò Mobile

React Native (Expo) app for Tavò. API-first: all data goes through the backend; no direct DB access.

## Prerequisites

- **Node.js** 18+
- **pnpm** (install from repo root: `pnpm install`)
- **Expo Go** on your phone (for physical device) or **Android Studio** / **Xcode** for emulators
- Backend running (e.g. `pnpm dev` in repo root) when calling APIs

## Env

1. Copy env example:
   ```bash
   cp apps/mobile/.env.example apps/mobile/.env
   ```
2. Set `EXPO_PUBLIC_API_BASE_URL` to your backend (e.g. `http://localhost:3000`).
   - For **physical device**: use your machine’s LAN IP (e.g. `http://192.168.1.10:3000`) so the device can reach the dev server.
   - For **Android emulator**: `http://10.0.2.2:3000` often works for localhost.

## Run from repo root

```bash
pnpm install
pnpm mobile:dev
```

Or from `apps/mobile`:

```bash
pnpm dev
```

- **Android**: `pnpm mobile:android` or `pnpm android` (in apps/mobile) — starts Expo and opens Android emulator if available.
- **iOS**: `pnpm mobile:ios` or `pnpm ios` (in apps/mobile) — **requires macOS** and Xcode for device/simulator builds. On Windows/Linux you can still run the app in Expo Go and point it at the dev server URL.

## Scripts (in `apps/mobile`)

| Script    | Command                 | Description        |
|----------|-------------------------|--------------------|
| `dev`    | `expo start`            | Start Expo dev     |
| `android`| `expo start --android`  | Start + Android    |
| `ios`    | `expo start --ios`      | Start + iOS        |
| `web`    | `expo start --web`      | Start + web        |

## Android emulator / physical device

- **Emulator**: Install Android Studio, create an AVD, start it. Then run `pnpm mobile:android`; Expo will try to open the app on the running emulator.
- **Physical device**: Install **Expo Go** from the store. Run `pnpm mobile:dev`, scan the QR code with Expo Go (Android) or Camera (iOS). Ensure phone and PC are on the same network and `EXPO_PUBLIC_API_BASE_URL` uses your PC’s IP.

## iOS and macOS

Building and running the iOS app (simulator or device) requires **macOS** and **Xcode**. On Windows or Linux you can still use Expo Go and connect to your dev server by setting `EXPO_PUBLIC_API_BASE_URL` to your machine’s IP.

## Structure

- `app/` — Expo Router (file-based): `_layout.tsx`, `index.tsx`, `auth/login.tsx`, `auth/register.tsx`
- `src/api/` — API client (`apiFetch`), envelope types
- `src/config/` — Env (`EXPO_PUBLIC_API_BASE_URL`)
- `src/theme/` — Colors, spacing, typography, `ThemeProvider`
- `src/components/` — `Screen`, `PrimaryButton`

Auth screens are placeholders (no real login/register API calls yet). Session/cookie handling will be added when the backend auth flow is integrated (e.g. `expo-auth-session` or cookie handling as needed).
