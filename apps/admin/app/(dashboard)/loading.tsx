import { Spinner } from "@welpco/ui";
import styles from "./loading.module.css";

export default function AdminLoading() {
  return <div className={styles.loading}>
    <div role="status"><Spinner /> Loading…</div>
    <div className="admin-panel" aria-hidden>
      {[0, 1, 2].map(key => <div className={styles.row} key={key}>
        <span /><span /><span />
      </div>)}
    </div>
  </div>;
}
