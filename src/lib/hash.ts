import bcrypt from "bcryptjs";

export async function hashPassword(pwd: string) {
  const salt = await bcrypt.genSalt(10);
  return bcrypt.hash(pwd, salt);
}

export async function verifyPassword(pwd: string, hash: string) {
  return bcrypt.compare(pwd, hash);
}
