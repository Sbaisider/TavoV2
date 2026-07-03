import { cookies } from "next/headers";
import { getDeviceFromCookies } from "@/lib/auth";
import { isDeviceRevoked } from "@/lib/auth-guards";
import { DispositivoClient } from "./DispositivoClient";

/**
 * Kiosk dispositivo (POS). Fuori da /app → non passa dal middleware-session.
 * - Nessun cookie device valido (o device revocato) → schermata abbinamento.
 * - Device abbinato → lock screen: scegli operatore + PIN.
 */
export default async function DispositivoPage() {
  const cookieStore = await cookies();
  const device = await getDeviceFromCookies(cookieStore);
  const paired = Boolean(device) && !(await isDeviceRevoked(device!.deviceId));
  return <DispositivoClient state={paired ? "lock" : "pair"} />;
}
