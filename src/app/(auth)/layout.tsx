import styles from "../home.module.css";
import authStyles from "./auth.module.css";
import BackButton from "./components/BackButton";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className={styles.shell}>
      <div className={styles.bgGlow}>
        <span className={styles.bgGlowGlobe} aria-hidden />
      </div>
      <main className={styles.page}>
        <div className={styles.heroInner} style={{ paddingBottom: "var(--space-12)" }}>
          <div className={styles.heroCenter} style={{ maxWidth: "480px" }}>
            <div className={authStyles.backWrap}>
              <BackButton />
            </div>
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}
