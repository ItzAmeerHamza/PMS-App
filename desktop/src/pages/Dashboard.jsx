import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { localizeError } from "../i18n/catalog";
import { useI18n } from "../i18n/LanguageContext.jsx";
import { formatDate, money, startOfDay } from "../lib/format";
import { usePharmacy } from "../layout/PharmacyContext";
import { isExpired } from "../components/StockPanel";

export default function Dashboard() {
  const pharmacy = usePharmacy();
  const { t, named } = useI18n();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!pharmacy) return;
    api
      .dashboard(pharmacy.id, startOfDay())
      .then(setData)
      .catch((err) => setError(err.message));
  }, [pharmacy]);

  if (!pharmacy || !data) {
    return <div className="fit-page"><div className="loading">{error ? localizeError(error, t) : t("dash.loading")}</div></div>;
  }

  return (
    <div className="fit-page">
      <div className="page-head">
        <div>
          <h2>{t("nav.dashboard")}</h2>
          <p>{t("dash.lead", { name: pharmacy.name })}</p>
        </div>
        <div className="toolbar">
          <Link className="btn ghost" to="/prescriptions/new">
            {t("dash.newPrescription")}
          </Link>
          <Link className="btn" to="/billing/new">
            {t("dash.newBill")}
          </Link>
        </div>
      </div>

      <div className="card-grid dash-stats">
        <Link className="stat-card stat-link" to="/billing">
          <span>{t("dash.todaySales")}</span>
          <strong>{money(data.today_sales_total)}</strong>
          <span>{t("dash.todayBills", { n: data.today_sales_count })}</span>
        </Link>
        <div className="stat-card">
          <span>{t("dash.medicines")}</span>
          <strong>{data.medicine_count}</strong>
        </div>
        <div className="stat-card">
          <span>{t("dash.units")}</span>
          <strong>{data.units_on_hand}</strong>
        </div>
        <div className="stat-card">
          <span>{t("dash.lowStock")}</span>
          <strong>{data.low_stock_count}</strong>
        </div>
        <div className="stat-card">
          <span>{t("dash.patients")}</span>
          <strong>{data.patient_count}</strong>
        </div>
      </div>

      <div className="dash-body">
      <div className="two-col">
        <section className="panel dash-panel">
          <h3>{t("dash.lowStock")}</h3>
          {data.low_stock.length === 0 ? (
            <p className="empty">{t("dash.noLow")}</p>
          ) : (
            <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{t("dash.medicine")}</th>
                  <th>{t("dash.qty")}</th>
                  <th>{t("dash.reorder")}</th>
                </tr>
              </thead>
              <tbody>
                {data.low_stock.map((item) => (
                  <tr key={item.id}>
                    <td>{item.name}</td>
                    <td>{item.quantity_on_hand}</td>
                    <td>{item.reorder_level}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </section>

        <section className="panel dash-panel">
          <h3>{t("dash.expiring")}</h3>
          {data.expiring.length === 0 ? (
            <p className="empty">{t("dash.noExpiry")}</p>
          ) : (
            <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{t("dash.medicine")}</th>
                  <th>{t("dash.batch")}</th>
                  <th>{t("dash.expiry")}</th>
                </tr>
              </thead>
              <tbody>
                {data.expiring.map((item) => (
                  <tr key={item.id}>
                    <td>{item.medicine_name}</td>
                    <td>{item.batch_number}</td>
                    <td>
                      {formatDate(item.expiry_date)}
                      {isExpired(item.expiry_date) && <span className="badge danger tag">{t("status.expired")}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </section>
      </div>

      <section className="panel dash-panel">
        <h3>{t("dash.recent")}</h3>
        <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>{t("dash.patient")}</th>
              <th>{t("dash.doctor")}</th>
              <th>{t("dash.status")}</th>
              <th>{t("dash.date")}</th>
            </tr>
          </thead>
          <tbody>
            {data.recent_prescriptions.map((rx) => (
              <tr key={rx.id}>
                <td>
                  <Link to={`/prescriptions/${rx.id}`}>{rx.patient_name}</Link>
                </td>
                <td>{rx.doctor_name || "—"}</td>
                <td>
                  <span className={`badge ${rx.status}`}>{named("status", rx.status)}</span>
                </td>
                <td>{formatDate(rx.prescribed_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </section>
      </div>
    </div>
  );
}
