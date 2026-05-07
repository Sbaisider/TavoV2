import authStyles from "./auth.module.css";
import BackButton from "./components/BackButton";
import AuthBrandPanel from "./components/AuthBrandPanel";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className={authStyles.authShell}>
      {/* Sinistra: particelle animate + logo Tavò (su mobile diventa header compatta) */}
      <AuthBrandPanel />

      {/* Destra: form */}
      <main className={authStyles.authMain}>
        <div className={authStyles.authMainInner}>
          <div className={authStyles.backWrap}>
            <BackButton />
          </div>
          <div className={authStyles.formWrap}>{children}</div>
        </div>
      </main>
    </div>
  );
}
