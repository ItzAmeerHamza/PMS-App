import { NavLink } from "react-router-dom";
import { useI18n } from "../i18n/LanguageContext.jsx";

const ITEMS = [
  { to: "/", end: true, label: "nav.dashboard", icon: "dashboard" },
  { to: "/billing", label: "nav.billing", icon: "billing" },
  { to: "/inventory", label: "nav.inventory", icon: "inventory" },
  { to: "/prescriptions", label: "nav.prescriptions", icon: "prescriptions" },
  { to: "/patients", label: "nav.patients", icon: "patients" },
];

function NavGlyph({ name }) {
  const common = { viewBox: "0 0 24 24", "aria-hidden": true };
  if (name === "dashboard") {
    return (
      <svg {...common}>
        <path d="M4 11.2 12 4.5l8 6.7" />
        <path d="M7 10.4V19h10v-8.6" />
      </svg>
    );
  }
  if (name === "billing") {
    return (
      <svg {...common}>
        <path d="M7 3.5h10v17l-2.2-1.4-2.3 1.9-2.3-1.9L8 21l-1-.6V3.5z" />
        <path d="M10 8h4M10 12h4" />
      </svg>
    );
  }
  if (name === "inventory") {
    return (
      <svg {...common}>
        <path d="M9 3.5h6v3H9z" />
        <path d="M8.5 6.5h7V18a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2V6.5z" />
        <path d="M8.5 11.5h7" />
      </svg>
    );
  }
  if (name === "prescriptions") {
    return (
      <svg {...common}>
        <path d="M9 3.5h6a1 1 0 0 1 1 1V6H8V4.5a1 1 0 0 1 1-1z" />
        <path d="M8 5H6.5A1.5 1.5 0 0 0 5 6.5v13A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-13A1.5 1.5 0 0 0 17.5 5H16" />
        <path d="M9 11h6M9 15h4" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <circle cx="12" cy="8" r="3" />
      <path d="M5.5 19.5c.9-3 3.1-4.5 6.5-4.5s5.6 1.5 6.5 4.5" />
    </svg>
  );
}

export function AppLogo({ className = "" }) {
  return <img className={`app-logo ${className}`.trim()} src="/schwabe-logo.svg" alt="Schwabe Homeopathic" />;
}

export function ShopMark() {
  return (
    <span className="brand-mark">
      <img src="/schwabe-app-icon.png" alt="" />
    </span>
  );
}

export function SignOutIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M10 7V5h8v14h-8v-2" />
      <path d="M13 12H4" />
      <path d="M7 9 4 12l3 3" />
    </svg>
  );
}

export default function AppNav({ className }) {
  const { t } = useI18n();
  return (
    <nav className={className}>
      {ITEMS.map((item) => (
        <NavLink key={item.to} to={item.to} end={item.end} className="nav-link">
          <span className="nav-icon">
            <NavGlyph name={item.icon} />
          </span>
          <span>{t(item.label)}</span>
        </NavLink>
      ))}
    </nav>
  );
}
