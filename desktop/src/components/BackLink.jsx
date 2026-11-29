import { useLocation, useNavigate } from "react-router-dom";
import { useI18n } from "../i18n/LanguageContext.jsx";

export default function BackLink() {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useI18n();
  const canBack = location.key !== "default" && (window.history.state?.idx ?? 0) > 0;
  if (!canBack) return null;

  return (
    <button type="button" className="btn ghost back-btn screen-only" onClick={() => navigate(-1)}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M15 5l-7 7 7 7" />
      </svg>
      {t("common.back")}
    </button>
  );
}
