// Rótulo da unidade com bloco: "Bloco A · Apto 302". Sem bloco cadastrado: "Apto 302".
// Evita confundir apartamentos de mesmo número em blocos diferentes.
export function rotuloUnidade(ap) {
  if (!ap) return "";
  const informado = String(ap.block ?? ap.bloco ?? "").trim();
  // "Sem bloco", null e undefined não são bloco real (24/12/2026).
  const bloco = /^(sem bloco|null|undefined|-+)$/i.test(informado) ? "" : informado;
  const numero = ap.number ?? ap.numero;
  if (!numero) return "";
  return bloco ? `Bloco ${bloco} · Apto ${numero}` : `Apto ${numero}`;
}
