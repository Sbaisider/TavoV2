import { requireSession } from "@/lib/auth";
import * as usersRepo from "@/repos/users.repo";
import ProfileClient from "./ProfileClient";

/**
 * /app/account — pagina principale Account: profilo modificabile + accessi rapidi.
 */
export default async function AccountHomePage() {
  const session = await requireSession();
  const user = await usersRepo.findById(session.uid);

  return (
    <ProfileClient
      initialUser={{
        id: user?.id ?? session.uid,
        email: user?.email ?? session.email,
        displayName: user?.displayName ?? session.name,
        phone: user?.phone ?? null,
        emailVerifiedAt: user?.emailVerifiedAt ?? null,
        totpEnabled: Boolean(user?.totpEnabled),
        createdAt: user?.createdAt ?? null,
      }}
    />
  );
}
