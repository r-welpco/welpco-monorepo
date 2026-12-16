import { Spinner } from "@welpco/ui";
import styles from "./loading.module.css";

export default function AdminLoading() {
  return <div className={styles.loading}>
    <div role="status"><Spinner /> Loading…</div>
    <div className="admin-panel" aria-hidden>
      <div className={styles.summary}><span /><span /></div>
      {[0, 1, 2, 3].map(key => <div className={styles.row} key={key}>
        <span /><span /><span />
      </div>)}
    </div>
  </div>;
}
