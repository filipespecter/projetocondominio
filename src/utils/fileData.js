export function fileToDataUrl(file, maxBytes = 8 * 1024 * 1024) {
  if (!file) return Promise.resolve(null);
  if (file.size > maxBytes) {
    return Promise.reject(new Error(`O arquivo deve ter no máximo ${Math.floor(maxBytes / 1024 / 1024)} MB.`));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Não foi possível ler o arquivo selecionado."));
    reader.readAsDataURL(file);
  });
}

// Extensão certa para cada tipo aceito pelo sistema.
const EXTENSAO_POR_TIPO = {
  "application/pdf": "pdf",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "text/plain": "txt",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

// O arquivo baixado sempre termina com a extensão do tipo real
// (ex.: "nota.pdf.exe" com conteúdo PDF baixa como "nota.pdf.exe.pdf").
export function nomeSeguroParaDownload(fileName, dataUrl) {
  const tipo = /^data:([^;,]+)/.exec(String(dataUrl ?? ""))?.[1] ?? "";
  const extensao = EXTENSAO_POR_TIPO[tipo];
  const nome = String(fileName || "arquivo").replace(/[\\/:*?"<>|]/g, "_").trim() || "arquivo";
  if (!extensao) return nome;
  const atual = nome.includes(".") ? nome.split(".").pop().toLowerCase() : "";
  const equivalentes = extensao === "jpg" ? ["jpg", "jpeg"] : [extensao];
  return equivalentes.includes(atual) ? nome : `${nome}.${extensao}`;
}

export function downloadDataUrl(dataUrl, fileName = "arquivo") {
  if (!dataUrl) throw new Error("Arquivo indisponível.");
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = nomeSeguroParaDownload(fileName, dataUrl);
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
}
