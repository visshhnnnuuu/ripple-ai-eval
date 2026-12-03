import { useEffect, useState } from "react";
import { Toaster } from "sonner";
import { api } from "./api";
import type { User } from "./types";
import AuthPage from "./components/AuthPage";
import Workspace from "./components/Workspace";
import "./App.css";
import "./workspace-enhancements.css";

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(() => !new URLSearchParams(window.location.hash.slice(1)).has("resetToken"));
  const [theme, setTheme] = useState(() => localStorage.getItem("ripple-theme") || "light");

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("ripple-theme", theme);
  }, [theme]);

  useEffect(() => {
    if (new URLSearchParams(window.location.hash.slice(1)).has("resetToken")) return;
    api<{ user: User | null }>("/auth/session")
      .then((result) => setUser(result.user))
      .catch(() => setUser(null))
      .finally(() => setChecking(false));
  }, []);

  if (checking) {
    return <div className="boot-screen"><div className="brand-mark brand-mark--large"><i /><i /><i /><b /></div><span>INITIALIZING LOCAL ENGINE</span></div>;
  }

  return (
    <>
      {user ? <Workspace user={user} theme={theme} onTheme={() => setTheme(theme === "dark" ? "light" : "dark")} onLogout={() => setUser(null)} /> : <AuthPage onAuthenticated={setUser} />}
      <Toaster theme={theme === "dark" ? "dark" : "light"} position="bottom-right" richColors closeButton />
    </>
  );
}
