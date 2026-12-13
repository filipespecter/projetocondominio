import { CalendarDays } from "lucide-react";

/**
 * Ícones de calendário do sistema.
 *
 * Substituem o emoji 📅, que em celulares e tablets (Apple/Samsung) aparece
 * desenhado com uma data fixa ("July 17") e dava a impressão de data errada.
 */
export function IconeCalendario({ size = "1.05em", style }) {
  return <CalendarDays aria-hidden="true" size={size} style={{ verticalAlign: "-0.15em", flexShrink: 0, ...style }} />;
}

/** Calendário grande que mostra a data de hoje (dia e mês em português). */
export function CalendarioHoje({ data = new Date(), tamanho = 64 }) {
  const mes = data.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "").toUpperCase();
  const dia = data.getDate();
  return (
    <span
      role="img"
      aria-label={`Hoje, ${data.toLocaleDateString("pt-BR", { day: "numeric", month: "long" })}`}
      style={{ display: "inline-flex", flexDirection: "column", width: tamanho, borderRadius: tamanho * 0.18, overflow: "hidden", background: "#fff", boxShadow: "0 6px 18px rgba(49,46,129,.18)", border: "1px solid #e2e8f0", fontFamily: "inherit", lineHeight: 1 }}
    >
      <span style={{ background: "linear-gradient(135deg,#4f46e5,#7c3aed)", color: "#fff", fontSize: tamanho * 0.2, fontWeight: 800, letterSpacing: ".06em", padding: `${tamanho * 0.08}px 0`, textAlign: "center" }}>{mes}</span>
      <span style={{ color: "#1e1b4b", fontSize: tamanho * 0.46, fontWeight: 800, padding: `${tamanho * 0.1}px 0 ${tamanho * 0.12}px`, textAlign: "center" }}>{dia}</span>
    </span>
  );
}
