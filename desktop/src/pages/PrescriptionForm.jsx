import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import { localizeError } from "../i18n/catalog";
import { useI18n } from "../i18n/LanguageContext.jsx";
import { formatDateTime, fullName } from "../lib/format";
import { usePharmacy } from "../layout/PharmacyContext";
import { Highlight, suggestionsFor, suggestionsForPatients } from "../lib/medicineSearch.jsx";

const emptyItem = {
  medicine_id: "",
  medicine_query: "",
  suggest_open: false,
  active_index: 0,
  dosage: "",
  day: true,
  afternoon: false,
  night: true,
  duration_days: "",
  instructions: "",
  expanded: true,
};

function timesFromFrequency(value) {
  const match = String(value || "").trim().match(/^(\d+)\s*-\s*(\d+)\s*-\s*(\d+)$/);
  if (!match) return { day: true, afternoon: false, night: true };
  return { day: Number(match[1]) > 0, afternoon: Number(match[2]) > 0, night: Number(match[3]) > 0 };
}

function frequencyCode(item) {
  return `${item.day ? 1 : 0}-${item.afternoon ? 1 : 0}-${item.night ? 1 : 0}`;
}

function giveCount(item) {
  const days = Number(item.duration_days);
  const times = (item.day ? 1 : 0) + (item.afternoon ? 1 : 0) + (item.night ? 1 : 0);
  if (!times || !Number.isInteger(days) || days < 1) return 0;
  return times * days;
}

const emptyPatient = { first_name: "", last_name: "", phone: "", allergies: "" };

function MedicineSuggest({ item, medicines, onChoose, onPatch }) {
  const { t, named } = useI18n();
  const fieldRef = useRef(null);
  const query = item.medicine_query;
  const choices = suggestionsFor(medicines, query);
  const selected = medicines.find((medicine) => String(medicine.id) === String(item.medicine_id));
  const activeIndex = Math.min(item.active_index || 0, Math.max(choices.length - 1, 0));

  useEffect(() => {
    if (item.suggest_open && !item.medicine_id) fieldRef.current?.focus();
  }, [item.suggest_open, item.medicine_id]);

  function onKeyDown(event) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const delta = event.key === "ArrowDown" ? 1 : -1;
      const next = Math.max(0, Math.min(activeIndex + delta, choices.length - 1));
      onPatch({ suggest_open: true, active_index: choices.length ? next : 0 });
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      onPatch({ suggest_open: false });
      return;
    }
    if (event.key === "Enter" && item.suggest_open && choices[activeIndex]) {
      event.preventDefault();
      onChoose(choices[activeIndex]);
    }
  }

  if (selected && !item.suggest_open) {
    return (
      <div className="chosen-med">
        <div>
          <strong>{selected.name}</strong>
          <div className="muted">
            {[selected.salt, selected.manufacturer, selected.strength, selected.form ? named("form", selected.form) : ""].filter(Boolean).join(" · ")}
          </div>
          <div className="muted">
            {t("suggest.inStock", { n: selected.quantity_on_hand })}
            {selected.rack_location ? ` · ${t("inv.rack", { location: selected.rack_location })}` : ""}
            {selected.is_low_stock ? ` · ${t("dash.lowStock")}` : ""}
          </div>
        </div>
        <button
          type="button"
          className="btn ghost"
          onClick={() => onPatch({ medicine_id: "", medicine_query: "", suggest_open: true, active_index: 0 })}
        >
          {t("suggest.change")}
        </button>
      </div>
    );
  }

  return (
    <div className="suggest">
      <input
        ref={fieldRef}
        className="input"
        placeholder={t("suggest.placeholder")}
        value={query}
        autoComplete="off"
        onFocus={() => onPatch({ suggest_open: true })}
        onBlur={() => {
          window.setTimeout(() => onPatch({ suggest_open: false }), 150);
        }}
        onChange={(event) =>
          onPatch({
            medicine_query: event.target.value,
            medicine_id: "",
            suggest_open: true,
            active_index: 0,
          })
        }
        onKeyDown={onKeyDown}
      />
      {item.suggest_open && query.trim() && (
        <ul className="suggest-list">
          {choices.length === 0 && <li className="suggest-empty">{t("suggest.noMatch", { query: query.trim() })}</li>}
          {choices.map((medicine, choiceIndex) => (
            <li key={medicine.id}>
              <button
                type="button"
                className={`suggest-item ${choiceIndex === activeIndex ? "active" : ""}`}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => onPatch({ active_index: choiceIndex })}
                onClick={() => onChoose(medicine)}
              >
                <span>
                  <span className="suggest-name">
                    <Highlight text={medicine.name} query={query} />
                  </span>
                  <span className="suggest-meta">
                    <Highlight text={medicine.salt || t("inv.saltNotSet")} query={query} />
                    {medicine.strength || medicine.form
                      ? ` · ${[medicine.strength, medicine.form ? named("form", medicine.form) : ""].filter(Boolean).join(" ")}`
                      : ""}
                    {" · "}
                    <Highlight text={medicine.manufacturer || t("suggest.companyNotSet")} query={query} />
                  </span>
                </span>
                <span className="suggest-stock">{t("suggest.inStock", { n: medicine.quantity_on_hand })}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PatientSuggest({ patients, patientId, query, open, activeIndex, onQuery, onOpen, onActive, onChoose, onClear }) {
  const { t } = useI18n();
  const fieldRef = useRef(null);
  const choices = suggestionsForPatients(patients, query).slice(0, 8);
  const selected = patients.find((patient) => String(patient.id) === String(patientId));
  const active = Math.min(activeIndex || 0, Math.max(choices.length - 1, 0));

  useEffect(() => {
    if (open && !patientId) fieldRef.current?.focus();
  }, [open, patientId]);

  function onKeyDown(event) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const delta = event.key === "ArrowDown" ? 1 : -1;
      onActive(Math.max(0, Math.min(active + delta, choices.length - 1)));
      onOpen(true);
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      onOpen(false);
      return;
    }
    if (event.key === "Enter" && open && choices[active]) {
      event.preventDefault();
      onChoose(choices[active]);
    }
  }

  if (selected && !open) {
    return (
      <div className="chosen-med">
        <div>
          <strong>{fullName(selected)}</strong>
          <div className="muted">
            {selected.phone}
            {selected.allergies ? ` · ${t("script.allergyMark")}` : ""}
          </div>
        </div>
        <button type="button" className="btn ghost" onClick={onClear}>
          {t("suggest.change")}
        </button>
      </div>
    );
  }

  return (
    <div className="suggest">
      <input
        ref={fieldRef}
        className="input"
        placeholder={t("patients.search")}
        value={query}
        autoComplete="off"
        onFocus={() => onOpen(true)}
        onBlur={() => {
          window.setTimeout(() => onOpen(false), 150);
        }}
        onChange={(event) => onQuery(event.target.value)}
        onKeyDown={onKeyDown}
      />
      {open && query.trim() && (
        <ul className="suggest-list">
          {choices.length === 0 && <li className="suggest-empty">{t("script.noPatient", { query: query.trim() })}</li>}
          {choices.map((patient, choiceIndex) => (
            <li key={patient.id}>
              <button
                type="button"
                className={`suggest-item ${choiceIndex === active ? "active" : ""}`}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => onActive(choiceIndex)}
                onClick={() => onChoose(patient)}
              >
                <span>
                  <span className="suggest-name">
                    <Highlight text={fullName(patient)} query={query} />
                  </span>
                  <span className="suggest-meta">
                    <Highlight text={patient.phone} query={query} />
                    {patient.allergies ? ` · ${t("script.allergyMark")}` : ""}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function lineText(item, t) {
  const times = [item.day && t("script.day"), item.afternoon && t("script.afternoon"), item.night && t("script.night")]
    .filter(Boolean)
    .join(", ");
  const give = giveCount(item);
  return [
    item.dosage,
    times,
    item.duration_days ? t("patient.days", { n: item.duration_days }) : "",
    give ? t("script.give", { n: give }) : "",
    item.instructions,
  ]
    .filter(Boolean)
    .join(" · ");
}

export default function PrescriptionForm() {
  const pharmacy = usePharmacy();
  const { t, named } = useI18n();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [patients, setPatients] = useState([]);
  const [medicines, setMedicines] = useState([]);
  const [patientQuery, setPatientQuery] = useState("");
  const [patientOpen, setPatientOpen] = useState(false);
  const [patientActive, setPatientActive] = useState(0);
  const [newPatient, setNewPatient] = useState(false);
  const [patientForm, setPatientForm] = useState(emptyPatient);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [history, setHistory] = useState([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    patient_id: params.get("patientId") || "",
    doctor_name: "",
    complaint: "",
    diagnosis: "",
    notes: "",
    items: [{ ...emptyItem }],
  });

  useEffect(() => {
    if (!pharmacy) return;
    Promise.all([api.patients(pharmacy.id), api.medicines(pharmacy.id)])
      .then(([people, stock]) => {
        setPatients(people);
        setMedicines(stock.filter((medicine) => medicine.is_active));
      })
      .catch((err) => setError(err.message));
  }, [pharmacy]);

  useEffect(() => {
    if (!pharmacy || newPatient || !form.patient_id) {
      setSelectedPatient(null);
      setHistory([]);
      return;
    }
    Promise.all([api.patient(form.patient_id), api.prescriptions(pharmacy.id, { patientId: form.patient_id })])
      .then(([person, visits]) => {
        setSelectedPatient(person);
        setHistory(visits);
      })
      .catch((err) => setError(err.message));
  }, [pharmacy, form.patient_id, newPatient]);

  function updateItem(index, patch) {
    setForm((current) => ({
      ...current,
      items: current.items.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    }));
  }

  function chooseMedicine(index, medicine) {
    setForm((current) => ({
      ...current,
      items: current.items.map((item, i) =>
        i === index
          ? {
              ...item,
              medicine_id: String(medicine.id),
              medicine_query: "",
              suggest_open: false,
              active_index: 0,
              dosage: item.dosage || medicine.strength || "",
            }
          : item,
      ),
    }));
  }

  function reuseVisit(visit) {
    const items = visit.items
      .filter((item) => medicines.some((medicine) => medicine.id === item.medicine_id))
      .map((item) => ({
        medicine_id: String(item.medicine_id),
        medicine_query: "",
        suggest_open: false,
        active_index: 0,
        dosage: item.dosage || "",
        ...timesFromFrequency(item.frequency),
        duration_days: item.duration_days || "",
        instructions: item.instructions || "",
        expanded: false,
      }));
    if (!items.length) {
      setError("Those medicines are no longer active in the store.");
      return;
    }
    setError("");
    setForm((current) => ({ ...current, items }));
  }

  async function save(event) {
    event.preventDefault();
    if (!newPatient && !form.patient_id) {
      setError(t("script.patientHint"));
      return;
    }
    const lines = form.items.filter((item) => item.medicine_id);
    if (!lines.length) {
      setError("Add at least one medicine from the store.");
      return;
    }
    if (lines.some((item) => !giveCount(item))) {
      setError(t("script.giveHint"));
      return;
    }
    setSaving(true);
    setError("");
    try {
      let patientId = Number(form.patient_id);
      if (newPatient) {
        const createdPatient = await api.createPatient({
          pharmacy_id: pharmacy.id,
          first_name: patientForm.first_name,
          last_name: patientForm.last_name,
          phone: patientForm.phone,
          allergies: patientForm.allergies || null,
        });
        patientId = createdPatient.id;
      }
      const created = await api.createPrescription({
        pharmacy_id: pharmacy.id,
        patient_id: patientId,
        doctor_name: form.doctor_name,
        complaint: form.complaint,
        diagnosis: form.diagnosis,
        notes: form.notes,
        items: lines.map((item) => ({
          medicine_id: Number(item.medicine_id),
          dosage: item.dosage,
          frequency: frequencyCode(item),
          duration_days: Number(item.duration_days),
          quantity: giveCount(item),
          instructions: item.instructions,
        })),
      });
      navigate(`/patients/${patientId}?visit=${created.id}`);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  if (!pharmacy) return <div className="loading">{t("script.loading")}</div>;

  return (
    <div>
      <div className="page-head">
        <div>
          <h2>{t("dash.newPrescription")}</h2>
          <p>{t("script.lead")}</p>
        </div>
      </div>
      {error && <div className="error">{localizeError(error, t)}</div>}
      <div className="visit-layout">
        <form className="panel" onSubmit={save} style={{ paddingBottom: 22 }}>
          <div className="form-grid field-grid">
            <div className="full">
              <span className="field-title">
                {t("script.patient")}
                <em className="req">{t("inv.required")}</em>
              </span>
              <small className="field-hint">{t("script.patientHint")}</small>
              {!newPatient ? (
                <PatientSuggest
                  patients={patients}
                  patientId={form.patient_id}
                  query={patientQuery}
                  open={patientOpen}
                  activeIndex={patientActive}
                  onQuery={(value) => {
                    setPatientQuery(value);
                    setPatientOpen(true);
                    setPatientActive(0);
                    setForm((current) => ({ ...current, patient_id: "" }));
                  }}
                  onOpen={setPatientOpen}
                  onActive={setPatientActive}
                  onChoose={(patient) => {
                    setForm((current) => ({ ...current, patient_id: String(patient.id) }));
                    setPatientQuery("");
                    setPatientOpen(false);
                  }}
                  onClear={() => {
                    setForm((current) => ({ ...current, patient_id: "" }));
                    setPatientQuery("");
                    setPatientOpen(true);
                    setPatientActive(0);
                  }}
                />
              ) : (
                <div className="form-grid">
                  <label>
                    <span>{t("patients.firstName")}</span>
                    <input
                      className="input"
                      required
                      value={patientForm.first_name}
                      onChange={(e) => setPatientForm({ ...patientForm, first_name: e.target.value })}
                    />
                  </label>
                  <label>
                    <span>{t("patients.lastName")}</span>
                    <input
                      className="input"
                      required
                      value={patientForm.last_name}
                      onChange={(e) => setPatientForm({ ...patientForm, last_name: e.target.value })}
                    />
                  </label>
                  <label>
                    <span>{t("patients.phone")}</span>
                    <input
                      className="input"
                      required
                      value={patientForm.phone}
                      onChange={(e) => setPatientForm({ ...patientForm, phone: e.target.value })}
                    />
                  </label>
                  <label>
                    <span>{t("patients.allergies")}</span>
                    <input
                      className="input"
                      value={patientForm.allergies}
                      onChange={(e) => setPatientForm({ ...patientForm, allergies: e.target.value })}
                    />
                  </label>
                </div>
              )}
              <button
                type="button"
                className="btn ghost"
                style={{ marginTop: 8 }}
                onClick={() => {
                  setNewPatient((value) => !value);
                  setError("");
                }}
              >
                {newPatient ? t("script.existing") : t("script.newPatient")}
              </button>
            </div>
            {selectedPatient?.allergies && (
              <div className="allergy-banner full">{t("patient.allergies", { value: selectedPatient.allergies })}</div>
            )}
            <label>
              <span className="field-title">{t("dash.doctor")}</span>
              <small className="field-hint">{t("script.doctorHint")}</small>
              <input
                className="input"
                value={form.doctor_name}
                onChange={(e) => setForm((current) => ({ ...current, doctor_name: e.target.value }))}
              />
            </label>
            <label>
              <span className="field-title">{t("script.complaint")}</span>
              <small className="field-hint">{t("script.complaintHint")}</small>
              <input
                className="input"
                value={form.complaint}
                placeholder={t("script.complaintPlaceholder")}
                onChange={(e) => setForm((current) => ({ ...current, complaint: e.target.value }))}
              />
            </label>
            <label className="full">
              <span className="field-title">{t("rx.diagnosis")}</span>
              <small className="field-hint">{t("script.diagnosisHint")}</small>
              <input
                className="input"
                value={form.diagnosis}
                onChange={(e) => setForm((current) => ({ ...current, diagnosis: e.target.value }))}
              />
            </label>
            <label className="full">
              <span className="field-title">{t("script.notes")}</span>
              <small className="field-hint">{t("script.notesHint")}</small>
              <textarea
                rows="2"
                value={form.notes}
                onChange={(e) => setForm((current) => ({ ...current, notes: e.target.value }))}
              />
            </label>
          </div>

          <h3>{t("script.medicines")}</h3>
          {form.items.map((item, index) => {
            const selected = medicines.find((medicine) => String(medicine.id) === String(item.medicine_id));
            const expanded = item.expanded !== false;
            const summary = lineText(item, t);
            return (
              <div className="line-card" key={index}>
                {(selected || form.items.length > 1) && (
                <div className="line-head">
                  <div>
                    {!expanded && selected && (
                      <>
                        <strong>{selected.name}</strong>
                        <div className="muted line-summary">{summary || t("script.noDetails")}</div>
                      </>
                    )}
                  </div>
                  <div className="line-actions">
                    {selected && (
                      <button
                        type="button"
                        className="btn ghost"
                        onClick={() => updateItem(index, { expanded: !expanded, suggest_open: false })}
                      >
                        {expanded ? t("script.hideDetails") : t("script.showDetails")}
                      </button>
                    )}
                    {form.items.length > 1 && (
                      <button
                        type="button"
                        className="btn ghost"
                        onClick={() =>
                          setForm((current) => ({ ...current, items: current.items.filter((_, i) => i !== index) }))
                        }
                      >
                        {t("script.remove")}
                      </button>
                    )}
                  </div>
                </div>
                )}
                {expanded && (
                  <div className="form-grid">
                    <div className="full">
                      <span className="field-label">{t("script.medicine")}</span>
                      <MedicineSuggest
                        item={item}
                        medicines={medicines}
                        onChoose={(medicine) => chooseMedicine(index, medicine)}
                        onPatch={(patch) => updateItem(index, patch)}
                      />
                    </div>
                    <label>
                      <span className="field-title">{t("script.dosage")}</span>
                      <small className="field-hint">{t("script.dosageHint")}</small>
                      <input className="input" value={item.dosage} onChange={(e) => updateItem(index, { dosage: e.target.value })} />
                    </label>
                    <div className="full">
                      <span className="field-label">{t("script.frequency")}</span>
                      <small className="field-hint">{t("script.whenHint")}</small>
                      <div className="checks">
                        <label className="check-row">
                          <input type="checkbox" checked={item.day} onChange={(e) => updateItem(index, { day: e.target.checked })} />
                          <span>{t("script.day")}</span>
                        </label>
                        <label className="check-row">
                          <input type="checkbox" checked={item.afternoon} onChange={(e) => updateItem(index, { afternoon: e.target.checked })} />
                          <span>{t("script.afternoon")}</span>
                        </label>
                        <label className="check-row">
                          <input type="checkbox" checked={item.night} onChange={(e) => updateItem(index, { night: e.target.checked })} />
                          <span>{t("script.night")}</span>
                        </label>
                      </div>
                    </div>
                    <label>
                      <span className="field-title">{t("script.days")}</span>
                      <small className="field-hint">{t("script.daysHint")}</small>
                      <input
                        className="input"
                        type="number"
                        min="1"
                        value={item.duration_days}
                        onChange={(e) => updateItem(index, { duration_days: e.target.value })}
                      />
                    </label>
                    {giveCount(item) > 0 && <p className="full muted dose-result">{t("script.give", { n: giveCount(item) })}</p>}
                    <label className="full">
                      <span className="field-title">{t("script.instructions")}</span>
                      <small className="field-hint">{t("script.instructionsHint")}</small>
                      <input
                        className="input"
                        value={item.instructions}
                        onChange={(e) => updateItem(index, { instructions: e.target.value })}
                      />
                    </label>
                  </div>
                )}
              </div>
            );
          })}

          <div className="toolbar" style={{ margin: "12px 0 0" }}>
            <button
              type="button"
              className="btn ghost"
              onClick={() =>
                setForm((current) => ({
                  ...current,
                  items: [
                    ...current.items.map((item) =>
                      item.medicine_id && giveCount(item) ? { ...item, expanded: false, suggest_open: false } : item,
                    ),
                    { ...emptyItem },
                  ],
                }))
              }
            >
              {t("script.addMedicine")}
            </button>
            <button className="btn" disabled={saving}>
              {saving ? t("script.saving") : t("script.save")}
            </button>
          </div>
        </form>

        <aside className="panel">
          <h3>{t("script.history")}</h3>
          {!form.patient_id || newPatient ? (
            <p className="empty">{t("script.historyEmpty")}</p>
          ) : (
            <>
              <p className="muted">
                {t(history.length === 1 ? "script.previousOne" : "script.previousMany", { n: history.length })}
                {selectedPatient ? ` · ${fullName(selectedPatient)}` : ""}
              </p>
              {history.length === 0 && <p className="empty">{t("script.noEarlier")}</p>}
              {history.map((visit) => (
                <div className="history-item" key={visit.id}>
                  <div className="history-head">
                    <Link to={`/prescriptions/${visit.id}`}>
                      <strong>{visit.complaint || visit.diagnosis || t("patient.visit")}</strong>
                    </Link>
                    <span className={`badge ${visit.status}`}>{named("status", visit.status)}</span>
                  </div>
                  <div className="muted">
                    {formatDateTime(visit.prescribed_at)}
                    {visit.diagnosis ? ` · ${visit.diagnosis}` : ""}
                  </div>
                  <ul className="history-meds">
                    {visit.items.map((item) => (
                      <li key={item.id}>
                        {item.medicine_name}
                        {item.medicine_salt ? ` · ${item.medicine_salt}` : ""}
                        <div className="muted">{lineText(item, t)}</div>
                      </li>
                    ))}
                  </ul>
                  {visit.status !== "cancelled" && (
                    <button type="button" className="btn ghost" style={{ marginTop: 8 }} onClick={() => reuseVisit(visit)}>
                      {t("script.again")}
                    </button>
                  )}
                </div>
              ))}
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
