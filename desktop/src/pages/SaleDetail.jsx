import { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import Modal from "../components/Modal";
import { localizeError } from "../i18n/catalog";
import { useI18n } from "../i18n/LanguageContext.jsx";
import { formatDateTime, money } from "../lib/format";
import { usePharmacy } from "../layout/PharmacyContext";

export default function SaleDetail() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { t, named } = useI18n();
  const pharmacy = usePharmacy();
  const [sale, setSale] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason] = useState("");

  useEffect(() => {
    api
      .sale(id)
      .then((result) => {
        setSale(result);
        if (params.get("created")) setNotice(t("saleDetail.billed", { number: result.invoice_number }));
      })
      .catch((err) => setError(err.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const saleRef = useRef(null);
  saleRef.current = sale;

  async function printBill(automatic) {
    const current = saleRef.current;
    if (!current) return;
    if (!automatic) {
      setError("");
      setNotice("");
    }
    if (!window.pharmacare?.print) {
      if (!automatic) window.print();
      return;
    }
    setBusy(true);
    try {
      const result = await window.pharmacare.print();
      if (result?.ok) {
        setError("");
        setNotice(t("saleDetail.printed", { number: current.invoice_number, name: result.printer }));
        return;
      }
      const missing = result?.error === "No printer is attached";
      if (automatic && missing) return;
      if (automatic) {
        setNotice(t("saleDetail.savedNotPrinted", { number: current.invoice_number }));
        return;
      }
      setError(result?.error || "The printer did not accept this page");
    } catch {
      if (automatic) {
        setNotice(t("saleDetail.savedNotPrinted", { number: current.invoice_number }));
        return;
      }
      setError("The printer did not accept this page");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!sale || params.get("created") !== "1" || sale.status === "void") return;
    const key = `pharmacare-bill-print-${sale.id}`;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled || sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
      printBill(true);
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // Print once, after the saved bill is on screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sale?.id]);

  async function confirmVoid() {
    setBusy(true);
    try {
      setSale(await api.voidSale(id, reason));
      setVoiding(false);
      setError("");
      setNotice("");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!sale) return <div className="loading">{error ? localizeError(error, t) : t("saleDetail.loading")}</div>;

  const isVoid = sale.status === "void";
  const customer = sale.customer_name || t("bill.walkIn");

  return (
    <div>
      <div className="page-head screen-only">
        <div>
          <h2>{sale.invoice_number}</h2>
          <p>
            {customer} · {formatDateTime(sale.created_at)}
            {sale.staff_name ? ` · ${t("saleDetail.servedBy", { name: sale.staff_name })}` : ""}
          </p>
        </div>
        <div className="toolbar">
          <span className={`badge ${isVoid ? "cancelled" : "ok"}`}>{named("status", sale.status)}</span>
          {sale.prescription_id && (
            <Link className="btn ghost" to={`/prescriptions/${sale.prescription_id}`}>
              {t("saleDetail.openRx")}
            </Link>
          )}
          {!isVoid && (
            <button className="btn ghost" type="button" disabled={busy} onClick={() => setVoiding(true)}>
              {t("saleDetail.void")}
            </button>
          )}
          <button className="btn ghost" type="button" disabled={busy || isVoid} onClick={() => printBill(false)}>
            {t("saleDetail.print")}
          </button>
          <Link className="btn" to="/billing/new">
            {t("bill.new")}
          </Link>
        </div>
      </div>
      {error && <div className="error screen-only">{localizeError(error, t)}</div>}
      {notice && <div className="notice screen-only">{notice}</div>}
      {isVoid && (
        <div className="error screen-only">
          {t("saleDetail.voidedOn", { date: formatDateTime(sale.voided_at) })}
          {sale.void_reason ? ` · ${sale.void_reason}` : ""}
        </div>
      )}

      <article className="print-sheet invoice-sheet">
        <header className="invoice-brand">
          <img className="invoice-logo" src="/schwabe-logo.svg" alt="Schwabe Homeopathic" />
          <h1>{t("nav.shopName")}</h1>
          <p>{t("nav.branch")}</p>
          <p>{t("nav.doctor")}</p>
          {(pharmacy?.phone || pharmacy?.license_number) && (
            <p>
              {[pharmacy?.phone, pharmacy?.license_number ? t("rxDetail.license", { number: pharmacy.license_number }) : ""]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
        </header>
        <div className="invoice-title-row">
          <h2>{t("saleDetail.printTitle")}</h2>
          <div>
            <strong>{sale.invoice_number}</strong>
            <div>{formatDateTime(sale.created_at)}</div>
          </div>
        </div>
        <div className="print-meta">
          <div>
            <span className="invoice-label">{t("dash.patient")}</span>
            <strong>{customer}</strong>
            {sale.customer_phone && <div>{sale.customer_phone}</div>}
          </div>
          {sale.staff_name && <div>{t("saleDetail.servedBy", { name: sale.staff_name })}</div>}
        </div>
        <table className="invoice-table">
          <thead>
            <tr>
              <th>{t("dash.medicine")}</th>
              <th className="num">{t("sale.price")}</th>
              <th className="num">{t("dash.qty")}</th>
              <th className="num">{t("sale.amount")}</th>
            </tr>
          </thead>
          <tbody>
            {sale.items.map((item) => {
              const detail = [
                item.salt,
                item.strength,
                item.form ? named("form", item.form) : "",
                item.pack_size,
                item.manufacturer,
              ]
                .filter(Boolean)
                .join(" · ");
              return (
                <tr key={item.id}>
                  <td>
                    <strong>{item.medicine_name}</strong>
                    {detail && <div className="invoice-detail">{detail}</div>}
                  </td>
                  <td className="num">{money(item.unit_price)}</td>
                  <td className="num">{item.quantity}</td>
                  <td className="num">{money(item.line_total)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <dl className="totals print-totals">
          <div>
            <dt>{t("sale.subtotal")}</dt>
            <dd>{money(sale.subtotal)}</dd>
          </div>
          {Number(sale.discount_amount) > 0 && (
            <div>
              <dt>{t("sale.discountLine")}</dt>
              <dd>− {money(sale.discount_amount)}</dd>
            </div>
          )}
          {Number(sale.tax_amount) > 0 && (
            <div>
              <dt>{t("sale.taxLine", { p: Number(sale.tax_percent) })}</dt>
              <dd>{money(sale.tax_amount)}</dd>
            </div>
          )}
          <div className="grand">
            <dt>{t("sale.total")}</dt>
            <dd>{money(sale.total)}</dd>
          </div>
          <div>
            <dt>
              {t("saleDetail.paid")} · {named("pay", sale.payment_method)}
            </dt>
            <dd>{money(sale.amount_paid)}</dd>
          </div>
          {Number(sale.change_due) > 0 && (
            <div>
              <dt>{t("saleDetail.change")}</dt>
              <dd>{money(sale.change_due)}</dd>
            </div>
          )}
        </dl>
        {sale.notes && <p className="invoice-note">{sale.notes}</p>}
        <p className="print-thanks">{t("saleDetail.thanks")}</p>
      </article>

      {voiding && (
        <Modal title={t("saleDetail.voidTitle")} onClose={() => setVoiding(false)}>
          <p>{t("saleDetail.voidLead")}</p>
          <label className="full">
            <span className="field-label">{t("saleDetail.voidReason")}</span>
            <input className="input" value={reason} maxLength={255} onChange={(e) => setReason(e.target.value)} autoFocus />
          </label>
          <div className="modal-actions">
            <button className="btn ghost" type="button" onClick={() => setVoiding(false)}>
              {t("common.cancel")}
            </button>
            <button className="btn danger" type="button" disabled={busy} onClick={confirmVoid}>
              {t("saleDetail.void")}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
