import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Fix per Next.js 15: specifica esplicitamente la root del progetto
  // per evitare che inferisca la workspace root sbagliata quando trova
  // package-lock.json in directory parent (es. C:\Users\omars\)
  // Usa path assoluto della directory del progetto
  outputFileTracingRoot: resolve(__dirname),
};

export default nextConfig;
