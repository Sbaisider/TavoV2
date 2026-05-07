import { requireSession } from "@/lib/auth";
import * as usersRepo from "@/repos/users.repo";
import SicurezzaClient from "./SicurezzaClient";

export default async function SicurezzaPage() {
  const session = await requireSession();
  const user = await usersRepo.findById(session.uid);

  return (
    <SicurezzaClient
      initial={{
        emailVerified: Boolean(user?.emailVerifiedAt),
        totpEnabled: Boolean(user?.totpEnabled),
        isOauthOnly: user?.passwordHash === "oauth-only:noop",
      }}
    />
  );
}
