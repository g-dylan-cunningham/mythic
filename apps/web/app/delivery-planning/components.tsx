import styles from "./delivery-desk.module.css";

export const fieldClass = styles.field;
export const buttonClass = styles.button;
export const primaryClass = styles.primary;

export function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className={styles.panel}><h2>{title}</h2><div className={styles.panelBody}>{children}</div></section>;
}

export function SetupNotice() {
  return (
    <section role="status" className={`${styles.panel} ${styles.error}`}>
      <h2>Delivery data is unavailable</h2>
      <p className="mt-2 max-w-2xl text-sm leading-6">This environment may still need Delivery Desk setup, or its database could not be reached. Ask an administrator to check the setup, then refresh this page.</p>
    </section>
  );
}
