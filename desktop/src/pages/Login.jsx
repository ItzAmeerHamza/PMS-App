import { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { LanguageSwitcher, useI18n } from "../i18n/LanguageContext.jsx";
import { localizeError } from "../i18n/catalog";
import { AppLogo } from "../layout/AppNav";
import { useSession } from "../layout/SessionContext.jsx";

const MIN_PASSWORD = 8;

const emptySetup = {
  pharmacy_name: "",
  pharmacy_address: "",
  pharmacy_phone: "",
  license_number: "",
  full_name: "",
  username: "",
  password: "",
  confirm: "",
};

function PasswordField({ label, value, onChange, autoComplete, autoFocus }) {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);
  return (
    <label>
      <span>{label}</span>
      <span className="password-field">
        <input
          className="input"
          type={visible ? "text" : "password"}
          required
          autoFocus={autoFocus}
          autoComplete={autoComplete}
          value={value}
          onChange={onChange}
        />
        <button
          type="button"
          className="password-toggle"
          aria-label={visible ? t("auth.hidePassword") : t("auth.showPassword")}
          onClick={() => setVisible((current) => !current)}
        >
          {visible ? (
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 3l18 18" />
              <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
              <path d="M9.9 5.1A10.8 10.8 0 0 1 12 5c5.5 0 9.3 4.2 10.5 7-0.5 1.1-1.3 2.3-2.3 3.4" />
              <path d="M6.1 6.1C4.2 7.4 2.8 9.1 1.5 12 2.7 14.8 6.5 19 12 19c1.3 0 2.5-.2 3.6-.6" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M1.5 12C2.7 9.2 6.5 5 12 5s9.3 4.2 10.5 7c-1.2 2.8-5 7-10.5 7S2.7 14.8 1.5 12z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          )}
        </button>
      </span>
    </label>
  );
}

function RecoveryNotice({ code, onDone }) {
  const { t } = useI18n();
  return (
    <div className="login-screen">
      <div className="login-card">
        <AppLogo />
        <h1>{t("auth.recoveryTitle")}</h1>
        <p>{t("auth.recoveryLead")}</p>
        <p className="recovery-code">{code}</p>
        <p className="muted">{t("auth.recoveryOnce")}</p>
        <button className="btn" type="button" onClick={onDone}>
          {t("auth.recoverySaved")}
        </button>
      </div>
    </div>
  );
}

function SetupForm({ status, onDone }) {
  const { setup } = useSession();
  const { t } = useI18n();
  const [form, setForm] = useState(emptySetup);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const needsPharmacy = !status.has_pharmacy;

  function field(name) {
    return { value: form[name], onChange: (event) => setForm({ ...form, [name]: event.target.value }) };
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    if (form.password.length < MIN_PASSWORD) {
      setError(t("auth.tooShort"));
      return;
    }
    if (form.password !== form.confirm) {
      setError(t("auth.mismatch"));
      return;
    }
    setBusy(true);
    try {
      const { confirm, ...body } = form;
      await setup(needsPharmacy ? body : { ...body, pharmacy_name: null, pharmacy_address: null, pharmacy_phone: null, license_number: null });
      onDone();
    } catch (err) {
      setError(localizeError(err.message, t));
      setBusy(false);
    }
  }

  return (
    <form className="login-card setup-card" onSubmit={submit}>
      <LanguageSwitcher tone="light" />
      <AppLogo />
      <h1>{t("auth.setupTitle")}</h1>
      <p>{needsPharmacy ? t("auth.setupLead") : t("auth.setupLeadExisting", { name: status.pharmacy_name })}</p>
      {error && <div className="error">{error}</div>}
      {needsPharmacy && (
        <fieldset className="setup-section">
          <legend>{t("auth.pharmacySection")}</legend>
          <label>
            <span>{t("auth.pharmacyName")}</span>
            <input className="input" required autoFocus maxLength={255} {...field("pharmacy_name")} />
          </label>
          <label>
            <span>{t("auth.pharmacyAddress")}</span>
            <input className="input" maxLength={500} {...field("pharmacy_address")} />
          </label>
          <div className="form-grid">
            <label>
              <span>{t("auth.pharmacyPhone")}</span>
              <input className="input" maxLength={20} {...field("pharmacy_phone")} />
            </label>
            <label>
              <span>{t("auth.license")}</span>
              <input className="input" maxLength={100} {...field("license_number")} />
            </label>
          </div>
        </fieldset>
      )}
      <fieldset className="setup-section">
        <legend>{t("auth.managerSection")}</legend>
        <label>
          <span>{t("auth.fullName")}</span>
          <input className="input" maxLength={255} autoFocus={!needsPharmacy} {...field("full_name")} />
        </label>
        <label>
          <span>{t("auth.username")}</span>
          <input className="input" required maxLength={64} autoComplete="username" {...field("username")} />
        </label>
        <PasswordField label={t("auth.password")} autoComplete="new-password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} />
        <PasswordField label={t("auth.confirmPassword")} autoComplete="new-password" value={form.confirm} onChange={(event) => setForm({ ...form, confirm: event.target.value })} />
        <p className="muted">{t("auth.passwordHint")}</p>
      </fieldset>
      <button className="btn" type="submit" disabled={busy}>
        {busy ? t("auth.creating") : t("auth.createAccount")}
      </button>
    </form>
  );
}

export default function Login() {
  const { staff, pending, ready, login, recover, acceptRecovery } = useSession();
  const { t } = useI18n();
  const navigate = useNavigate();
  const [setupStatus, setSetupStatus] = useState(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [nextPassword, setNextPassword] = useState("");
  const [forgot, setForgot] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!ready || staff) return;
    api
      .setupStatus()
      .then(setSetupStatus)
      .catch((err) => {
        setSetupStatus({ needs_setup: false });
        setError(localizeError(err.message, t));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, staff]);

  if (!ready || (!staff && !pending && !setupStatus)) return <div className="loading">{t("auth.checking")}</div>;
  if (pending?.recovery_code) return <RecoveryNotice code={pending.recovery_code} onDone={acceptRecovery} />;
  if (staff) return <Navigate to="/" replace />;

  if (setupStatus.needs_setup) {
    return (
      <div className="login-screen">
        <SetupForm status={setupStatus} onDone={() => navigate("/")} />
      </div>
    );
  }

  async function resetPassword(event) {
    event.preventDefault();
    setError("");
    if (nextPassword.length < MIN_PASSWORD) {
      setError(t("auth.tooShort"));
      return;
    }
    setBusy(true);
    try {
      await recover(username, recoveryCode, nextPassword);
    } catch (err) {
      setError(localizeError(err.message, t));
      setBusy(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await login(username, password);
      navigate("/");
    } catch (err) {
      setError(localizeError(err.message, t));
      setBusy(false);
    }
  }

  return (
    <div className="login-screen">
      <form className="login-card" onSubmit={submit}>
        <LanguageSwitcher tone="light" />
        <AppLogo />
        <h1>{t("nav.shopName")}</h1>
        <p className="login-meta">{t("nav.branch")}</p>
        <p className="login-meta">{t("nav.doctor")}</p>
        <p>{t("auth.lead")}</p>
        {error && <div className="error">{error}</div>}
        <label>
          <span>{t("auth.username")}</span>
          <input
            className="input"
            autoFocus
            autoComplete="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
        </label>
        {forgot ? (
          <>
            <PasswordField
              label={t("auth.newPassword")}
              autoComplete="new-password"
              value={nextPassword}
              onChange={(event) => setNextPassword(event.target.value)}
            />
            <label>
              <span>{t("auth.recoveryCode")}</span>
              <input className="input" required value={recoveryCode} onChange={(event) => setRecoveryCode(event.target.value)} />
            </label>
            <button className="btn" type="button" disabled={busy} onClick={resetPassword}>
              {busy ? t("auth.signingIn") : t("auth.resetPassword")}
            </button>
            <button className="btn ghost" type="button" onClick={() => setForgot(false)}>
              {t("auth.backToSignIn")}
            </button>
          </>
        ) : (
          <>
            <PasswordField
              label={t("auth.password")}
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <button className="btn" type="submit" disabled={busy}>
              {busy ? t("auth.signingIn") : t("auth.signIn")}
            </button>
            <button className="btn ghost" type="button" onClick={() => setForgot(true)}>
              {t("auth.forgot")}
            </button>
          </>
        )}
      </form>
    </div>
  );
}
