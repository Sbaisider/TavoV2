import { requireSession } from "@/lib/auth";
import * as usersRepo from "@/repos/users.repo";
import PrivacyClient from "./PrivacyClient";

export default async function PrivacyPage() {
  const session = await requireSession();
  const user = await usersRepo.findById(session.uid);
  return (
    <PrivacyClient
      isOauthOnly={user?.passwordHash === "oauth-only:noop"}
    />
  );
}
