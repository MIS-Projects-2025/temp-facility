import { useState } from "react";
import { router } from "@inertiajs/react";
import Dashboard from "./Dashboard";
import Overall from "./Overall";
import { exportWorkbook } from "./exportExcel";
import "./utilization.css";

export default function UtilizationPage({ data }) {
  const [tab, setTab] = useState("Dashboard");
  const [exporting, setExporting] = useState(false);

  const handleExport = async () => {
    setExporting(true);
    try {
      await exportWorkbook(data);
    } catch (e) {
      console.error(e);
      window.alert("Could not create the Excel file. Check the browser console for details.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="util">
      <nav role="tablist">
        {["Dashboard", "Overall"].map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{t}</button>
        ))}
        <label style={{ marginLeft: "auto" }}>
          Week ending{" "}
          <input type="date" value={data.weekEnding}
            onChange={(e) => e.target.value && router.get(route("utilization"), { date: e.target.value }, { preserveState: true })} />
        </label>
        <button type="button" className="export-btn" onClick={handleExport} disabled={exporting}>
          {exporting ? "Exporting..." : "Export to Excel"}
        </button>
      </nav>
      {tab === "Dashboard" ? <Dashboard data={data} /> : <Overall data={data} />}
    </div>
  );
}