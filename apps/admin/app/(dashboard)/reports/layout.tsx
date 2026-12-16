import styles from "./reports.module.css";
import { ReportNavigation } from "./report-navigation";

export const metadata = { title: "Reports" };

export default function ReportsLayout({ children }: { children: React.ReactNode }) {
  return <div className={styles.report}>
    <ReportNavigation />
    {children}
  </div>;
}
