// scripts/hash-admin.mjs
import bcrypt from "bcryptjs";

async function main() {
  const pwd = "admin123";
  const hash = await bcrypt.hash(pwd, 10);
  console.log("HASH per admin123:", hash);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
