import { ApiError } from "./ApiError.js";
import { lerPreferencias } from "./condominiumPreferences.js";

/**
 * Antecedência mínima para o morador pedir reserva ou serviço no apartamento.
 * Compara o horário do pedido com "agora" no fuso do condomínio.
 */

function agoraNoFuso(timezone, agora = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(agora).map(({ type, value }) => [type, value])
  );
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
}

export function rotuloAntecedencia(horas) {
  if (!horas) return "sem antecedência mínima";
  if (horas === 24) return "24 horas";
  if (horas % 24 === 0) return `${horas / 24} dias`;
  return `${horas} horas`;
}

/**
 * date: Date em meia-noite UTC do dia escolhido; hora: "HH:MM".
 * Só vale para morador; síndico e portaria podem lançar a qualquer momento.
 */
export async function validarAntecedencia({ condominiumId, user, date, hora, oQue = "a reserva", agora = new Date(), preferencias = null }) {
  if (user?.role !== "RESIDENT") return;
  const prefs = preferencias ?? (await lerPreferencias(condominiumId));
  const horas = prefs.antecedenciaReservaHoras;
  if (!horas) return;
  const [h, m] = String(hora ?? "00:00").split(":").map(Number);
  const inicio = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), h || 0, m || 0);
  const agoraLocal = agoraNoFuso(prefs.timezone || "America/Sao_Paulo", agora);
  if (inicio - agoraLocal < horas * 3600 * 1000) {
    // Arredonda para a próxima meia hora, para a sugestão ficar legível.
    const meiaHora = 30 * 60 * 1000;
    const minimo = new Date(Math.ceil((agoraLocal + horas * 3600 * 1000) / meiaHora) * meiaHora);
    const dd = String(minimo.getUTCDate()).padStart(2, "0");
    const mm = String(minimo.getUTCMonth() + 1).padStart(2, "0");
    const hh = String(minimo.getUTCHours()).padStart(2, "0");
    const mi = String(minimo.getUTCMinutes()).padStart(2, "0");
    throw new ApiError(
      `Este condomínio exige ${rotuloAntecedencia(horas)} de antecedência para ${oQue}. Escolha um horário a partir de ${dd}/${mm} às ${hh}:${mi}.`,
      422
    );
  }
}
