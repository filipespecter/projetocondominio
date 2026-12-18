import SearchRecord from "./SearchRecord.jsx";
import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import api, { clearTokens } from "../Services/api.js";
export default function SessionActivity() {
  const { pathname } = useLocation();
  const active = /^\/(dashboard|platform|bi-analytics|bi-monitor)(\/|$)/.test(
    pathname,
  );
  useEffect(() => {
    if (!active) return;
    let mounted = true,
      busy = false,
      lastSent = 0;
    const check = async (interaction = false) => {
      if (!mounted || busy) return;
      busy = true;
      try {
        if (interaction) await api.post("/v1/session/activity", {});
        else await api.get("/v1/session");
      } catch (error) {
        if (!mounted || error.status !== 401) return;
        mounted = false;
        clearTokens();
        const portal = pathname.startsWith("/platform")
          ? "platform"
          : pathname.includes("/porteiro")
            ? "porteiro"
            : pathname.includes("/morador")
              ? "morador"
              : "sindico";
        window.location.assign(`/login/${portal}?motivo=encerrada`);
      } finally {
        busy = false;
      }
    };
    const interact = (event) => {
      if (
        !event.isTrusted ||
        document.visibilityState !== "visible" ||
        busy ||
        Date.now() - lastSent < 30000
      )
        return;
      lastSent = Date.now();
      void check(true);
    };
    const resume = () => {
      if (document.visibilityState === "visible") void check();
    };
    void check();
    // A consulta renova credenciais sem registrar presença ou horas de trabalho.
    const timer = setInterval(() => void check(), 10 * 60 * 1000);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    const events = ["pointerdown", "keydown", "touchstart"];
    for (const event of events)
      window.addEventListener(event, interact, { passive: true });
    return () => {
      mounted = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
      for (const event of events) window.removeEventListener(event, interact);
    };
  }, [active, pathname]);
  return active && !pathname.startsWith("/bi-") ? <SearchRecord /> : null;
}
