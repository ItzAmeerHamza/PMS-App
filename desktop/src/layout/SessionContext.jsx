import { createContext, useContext, useEffect, useState } from "react";
import { api, setToken } from "../api/client";

const SessionContext = createContext(null);

export function SessionProvider({ children }) {
  const [staff, setStaff] = useState(null);
  const [pending, setPending] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    function onUnauthorized() {
      setStaff(null);
      setReady(true);
    }
    window.addEventListener("pharmacare-unauthorized", onUnauthorized);
    api
      .me()
      .then(setStaff)
      .catch(() => {
        setToken("");
        setStaff(null);
      })
      .finally(() => setReady(true));
    return () => window.removeEventListener("pharmacare-unauthorized", onUnauthorized);
  }, []);

  function holdForRecovery(session) {
    if (session.token) setToken(session.token);
    if (session.recovery_code) {
      setPending(session);
      return session;
    }
    setStaff(session);
    return session;
  }

  async function login(username, password) {
    return holdForRecovery(await api.login(username, password));
  }

  async function setup(body) {
    return holdForRecovery(await api.setup(body));
  }

  async function recover(username, recoveryCode, newPassword) {
    return holdForRecovery(await api.recover(username, recoveryCode, newPassword));
  }

  function acceptRecovery() {
    if (pending) setStaff(pending);
    setPending(null);
  }

  async function logout() {
    try {
      await api.logout();
    } catch {
      setToken("");
    }
    setToken("");
    setStaff(null);
    setPending(null);
  }

  return <SessionContext.Provider value={{ staff, pending, ready, login, setup, recover, acceptRecovery, logout }}>{children}</SessionContext.Provider>;
}

export function useSession() {
  return useContext(SessionContext);
}
