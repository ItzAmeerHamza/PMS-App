import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api/client";
import Modal from "../components/Modal";
import { localizeError } from "../i18n/catalog";
import { useI18n } from "../i18n/LanguageContext.jsx";
import { formatDate, formatDateTime, fullName } from "../lib/format";
import { usePharmacy } from "../layout/PharmacyContext";

function isBlankNote(value) {
  const text = String(value || "").trim();
  return !text || /^(n\/?a|none|nil|—|-|\.)$/i.test(text);
}

function dayDoses(frequency) {
  const match = String(frequency || "").trim().match(/^(\d+)\s*-\s*(\d+)\s*-\s*(\d+)$/);
  if (!match) return null;
  return { morning: match[1], afternoon: match[2], night: match[3] };
}

function MedicineLine({ item, t }) {
  const doses = dayDoses(item.frequency);
  const saltLine = [item.medicine_salt, item.medicine_company].filter(Boolean).join(" · ");
  return (
    <div className={`med-line${doses ? "" : " text-frequency"}`}>
      <div className="med-name">
        <strong>{item.medicine_name}</strong>
        {saltLine && <div className="muted">{saltLine}</div>}
        {!isBlankNote(item.instructions) && <div className="med-note">{item.instructions}</div>}
      </div>
      <div className="med-stat">
        <span>{t("script.dosage")}</span>
        <strong>{item.dosage || "—"}</strong>
      </div>
      {doses ? (
        <>
          <div className="med-stat">
            <span>{t("patient.morning")}</span>
            <strong>{doses.morning}</strong>
          </div>
          <div className="med-stat">
            <span>{t("patient.afternoon")}</span>
            <strong>{doses.afternoon}</strong>
          </div>
          <div className="med-stat">
            <span>{t("patient.night")}</span>
            <strong>{doses.night}</strong>
          </div>
        </>
      ) : (
        <div className="med-stat">
          <span>{t("script.frequency")}</span>
          <strong>{item.frequency || "—"}</strong>
        </div>
      )}
      <div className="med-stat">
        <span>{t("script.days")}</span>
        <strong>{item.duration_days ? t("patient.days", { n: item.duration_days }) : "—"}</strong>
      </div>
      <div className="med-stat">
        <span>{t("dash.qty")}</span>
        <strong>{item.quantity}</strong>
      </div>
    </div>
  );
}

export default function PatientDetail() {
  const { id } = useParams();
  const pharmacy = usePharmacy();
  const { t, named } = useI18n();
  const [patient, setPatient] = useState(null);
  const [history, setHistory] = useState([]);
  const [error, setError] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [removing, setRemoving] = useState(false);
  const navigate = useNavigate();

  async function removePatient() {
    setRemoving(true);
    try {
      await api.removePatient(patient.id);
      navigate("/patients");
    } catch (err) {
      setError(err.message);
      setRemoving(false);
      setConfirmRemove(false);
    }
  }

  useEffect(() => {
    Promise.all([api.patient(id), pharmacy ? api.prescriptions(pharmacy.id, { patientId: id, order: "asc" }) : Promise.resolve([])])
      .then(([person, visits]) => {
        setPatient(person);
        setHistory(visits);
      })
      .catch((err) => setError(err.message));
  }, [id, pharmacy]);

  if (error || !patient) {
    return (
      <div>
        {error ? <div className="error">{localizeError(error, t)}</div> : <div className="loading">{t("patient.loading")}</div>}
      </div>
    );
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h2>
            {fullName(patient)}
            <span className={`badge tag ${patient.is_repeat_visitor ? "ok" : "inactive"}`}>
              {patient.is_repeat_visitor ? t("patients.returning") : t("patients.new")}
            </span>
          </h2>
          <p>
            {patient.phone} · {named("gender", patient.gender)} · {t("patient.dobLine", { date: formatDate(patient.date_of_birth) })}
          </p>
          <p className="muted">
            {patient.is_repeat_visitor
              ? t("patient.visitSummary", { n: patient.prescription_count, date: formatDate(patient.last_visit) })
              : t("patient.firstVisit")}
          </p>
        </div>
        {!patient.deleted && (
          <div className="toolbar">
            <button className="btn ghost" type="button" onClick={() => setConfirmRemove(true)}>
              {t("patient.remove")}
            </button>
            <Link className="btn" to={`/prescriptions/new?patientId=${patient.id}`}>
              {t("dash.newPrescription")}
            </Link>
          </div>
        )}
      </div>
      {patient.deleted && (
        <div className="error">{t("patient.removedOn", { date: formatDateTime(patient.deleted_at) })}</div>
      )}

      {patient.allergies && <div className="allergy-banner">{t("patient.allergies", { value: patient.allergies })}</div>}
      <section className="panel">
        <h3>{t("patient.profile")}</h3>
        <p>
          <strong>{t("patients.address")}</strong>
          <br />
          {patient.address || "—"}
        </p>
        <p>
          <strong>{t("patients.notes")}</strong>
          <br />
          {patient.notes || "—"}
        </p>
      </section>
      <section className="panel history-panel">
        <h3>{t("patient.history")}</h3>
        {history.length > 1 && <p className="muted">{t("patient.historyOrder")}</p>}
        {history.length === 0 && <p className="empty">{t("patient.emptyHistory")}</p>}
        <div className="visit-list">
          {history.map((rx) => (
            <article className="visit-card" key={rx.id} id={`visit-${rx.id}`}>
              <div className="visit-card-head">
                <div>
                  <Link className="visit-when" to={`/prescriptions/${rx.id}`}>
                    {formatDateTime(rx.prescribed_at)}
                  </Link>
                  <div className="muted">{rx.doctor_name || t("patient.noDoctor")}</div>
                </div>
                <div className="visit-card-meta">
                  <span className={`badge ${rx.status}`}>{named("status", rx.status)}</span>
                  <Link to={`/prescriptions/${rx.id}`}>{t("patient.openVisit")}</Link>
                </div>
              </div>
              <div className="visit-facts">
                <div className="visit-fact symptoms">
                  <span>{t("patient.symptoms")}</span>
                  <strong>{isBlankNote(rx.complaint) ? t("patient.notRecorded") : rx.complaint}</strong>
                </div>
                <div className="visit-fact diagnosis">
                  <span>{t("rx.diagnosis")}</span>
                  <strong>{isBlankNote(rx.diagnosis) ? t("patient.notRecorded") : rx.diagnosis}</strong>
                </div>
              </div>
              {!isBlankNote(rx.notes) && (
                <p className="visit-notes">
                  <span>{t("patients.notes")}</span>
                  {rx.notes}
                </p>
              )}
              <div className="visit-meds">
                <span className="visit-meds-label">{t("rxDetail.medicines")}</span>
                {rx.items.map((item) => (
                  <MedicineLine key={item.id} item={item} t={t} />
                ))}
              </div>
            </article>
          ))}
        </div>
      </section>
      {confirmRemove && (
        <Modal title={t("patient.removeTitle")} onClose={() => setConfirmRemove(false)}>
          <p>{t("patient.removeBody", { name: fullName(patient) })}</p>
          <div className="modal-actions">
            <button type="button" className="btn ghost" onClick={() => setConfirmRemove(false)}>
              {t("common.cancel")}
            </button>
            <button type="button" className="btn danger" disabled={removing} onClick={removePatient}>
              {t("patient.remove")}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
