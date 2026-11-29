import { Outlet } from "react-router-dom";
import BackLink from "../components/BackLink";
import SyncIndicator from "../components/SyncIndicator.jsx";
import { LanguageSwitcher, useI18n } from "../i18n/LanguageContext.jsx";
import AppNav, { AppLogo, ShopMark, SignOutIcon } from "./AppNav";
import { PharmacyContext } from "./PharmacyContext";
import { useSession } from "./SessionContext.jsx";

export default function AppLayout() {
  const { staff, logout } = useSession();
  const { t } = useI18n();
  const pharmacy = staff?.pharmacy || null;
  const managerName = staff?.full_name === "Store manager" || !staff?.full_name ? t("auth.storeManager") : staff.full_name;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <AppLogo />
        <div className="brand">
          <ShopMark />
          <div>
            <h1>{t("nav.shopName")}</h1>
            <p>{t("nav.branch")}</p>
            <p>{t("nav.doctor")}</p>
          </div>
        </div>
        <AppNav className="nav" />
        <div className="sidebar-foot">
          <SyncIndicator />
          <LanguageSwitcher />
          <div className="manager">
            <span className="manager-mark" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <circle cx="12" cy="8" r="3" />
                <path d="M5.5 19.5c.9-3 3.1-4.5 6.5-4.5s5.6 1.5 6.5 4.5" />
              </svg>
            </span>
            <div>
              <strong>{managerName}</strong>
              <span>{pharmacy?.name || t("nav.pharmacy")}</span>
            </div>
          </div>
          <button className="btn ghost sign-out" type="button" onClick={logout}>
            <SignOutIcon />
            {t("auth.signOut")}
          </button>
        </div>
      </aside>
      <main className="main">
        <div className="main-tools">
          <AppNav className="top-nav" />
          <div className="top-nav-end">
            <SyncIndicator tone="light" />
            <LanguageSwitcher tone="light" />
            <button className="btn ghost" type="button" onClick={logout}>
              <SignOutIcon />
              {t("auth.signOut")}
            </button>
          </div>
        </div>
        <PharmacyContext.Provider value={pharmacy}>
          <BackLink />
          <Outlet />
        </PharmacyContext.Provider>
      </main>
    </div>
  );
}
