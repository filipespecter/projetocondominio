// Endereço da unidade nos avisos (24/12/2026): o bloco só aparece quando tem valor real.
// "Sem bloco", vazio, null e undefined não geram rótulo, separador nem linha vazia.
export function realBlock(block) {
  const value = String(block ?? "").trim();
  return value && !/^(sem bloco|null|undefined|-+)$/i.test(value) ? value : null;
}

export function unitAddress(apartment) {
  if (!apartment) return "";
  const number = String(apartment.number ?? "").trim();
  const block = realBlock(apartment.block);
  return block ? `Bloco ${block}, Apto ${number}` : `Apto ${number}`;
}

export default unitAddress;
