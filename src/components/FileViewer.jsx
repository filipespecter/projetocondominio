import { useEffect, useState } from "react";
import { downloadDataUrl, nomeSeguroParaDownload } from "../utils/fileData.js";

// Visualizador de arquivos: abre PDF, imagem e texto dentro do sistema, sem
// baixar. Word/Excel não têm visualização no navegador, então mostram o botão
// de baixar. Uso: visualizarArquivo(dataUrl, nomeDoArquivo).

const EVENTO = "ic:visualizar-arquivo";

export function visualizarArquivo(dataUrl, fileName = "arquivo") {
  if (!dataUrl) throw new Error("Arquivo indisponível.");
  window.dispatchEvent(new CustomEvent(EVENTO, { detail: { dataUrl, fileName } }));
}

function dataUrlParaBlob(dataUrl) {
  const [cabecalho, dados = ""] = String(dataUrl).split(",");
  const tipo = /^data:([^;,]+)/.exec(cabecalho)?.[1] ?? "application/octet-stream";
  const base64 = /;base64/i.test(cabecalho);
  const texto = base64 ? atob(dados) : decodeURIComponent(dados);
  const bytes = new Uint8Array(texto.length);
  for (let i = 0; i < texto.length; i += 1) bytes[i] = texto.charCodeAt(i);
  return { blob: new Blob([bytes], { type: tipo }), tipo, bytes };
}

function tipoVisual(tipo) {
  if (tipo === "application/pdf") return "pdf";
  if (/^image\/(png|jpe?g|webp|gif)$/.test(tipo)) return "imagem";
  if (tipo === "text/plain") return "texto";
  return "outro";
}

export default function FileViewerHost() {
  const [arquivo, setArquivo] = useState(null);

  useEffect(() => {
    const abrir = (evento) => {
      try {
        const { dataUrl, fileName } = evento.detail ?? {};
        const { blob, tipo, bytes } = dataUrlParaBlob(dataUrl);
        const visual = tipoVisual(tipo);
        setArquivo((anterior) => {
          if (anterior?.url) URL.revokeObjectURL(anterior.url);
          return {
            dataUrl,
            nome: nomeSeguroParaDownload(fileName, dataUrl),
            tipo,
            visual,
            url: URL.createObjectURL(blob),
            texto: visual === "texto" ? new TextDecoder("utf-8").decode(bytes).slice(0, 200000) : "",
          };
        });
      } catch {
        setArquivo({ erro: true, nome: evento.detail?.fileName ?? "arquivo", dataUrl: evento.detail?.dataUrl });
      }
    };
    window.addEventListener(EVENTO, abrir);
    return () => window.removeEventListener(EVENTO, abrir);
  }, []);

  useEffect(() => {
    if (!arquivo) return undefined;
    const tecla = (e) => {
      if (e.key === "Escape") fechar();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  });

  function fechar() {
    setArquivo((atual) => {
      if (atual?.url) URL.revokeObjectURL(atual.url);
      return null;
    });
  }

  if (!arquivo) return null;

  return (
    <div className="ic-modal-overlay" style={s.fundo} role="dialog" aria-modal="true" aria-label={`Visualizar ${arquivo.nome}`} onClick={fechar}>
      <div style={s.janela} onClick={(e) => e.stopPropagation()}>
        <header style={s.topo}>
          <strong style={s.nome} title={arquivo.nome}>{arquivo.nome}</strong>
          <div style={s.acoes}>
            {arquivo.url && arquivo.visual === "pdf" && (
              <a style={s.botaoSec} href={arquivo.url} target="_blank" rel="noopener noreferrer">
                Abrir em nova aba
              </a>
            )}
            {arquivo.dataUrl && (
              <button type="button" style={s.botaoSec} onClick={() => downloadDataUrl(arquivo.dataUrl, arquivo.nome)}>
                Baixar
              </button>
            )}
            <button type="button" style={s.fechar} onClick={fechar} aria-label="Fechar">
              ×
            </button>
          </div>
        </header>
        <div style={s.corpo}>
          {arquivo.erro ? (
            <p style={s.aviso}>Não foi possível abrir este arquivo. Use o botão Baixar.</p>
          ) : arquivo.visual === "pdf" ? (
            <iframe title={arquivo.nome} src={arquivo.url} style={s.pdf} />
          ) : arquivo.visual === "imagem" ? (
            <img src={arquivo.url} alt={arquivo.nome} style={s.imagem} />
          ) : arquivo.visual === "texto" ? (
            <pre style={s.texto}>{arquivo.texto}</pre>
          ) : (
            <p style={s.aviso}>
              Este tipo de arquivo (Word, Excel e similares) não pode ser exibido no navegador. Use o botão Baixar para abrir no seu computador ou celular.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

const s = {
  fundo: { position: "fixed", inset: 0, zIndex: 21000, background: "rgba(31,15,43,.62)", display: "grid", placeItems: "center", padding: 16 },
  janela: { width: "min(1000px, 100%)", height: "min(92vh, 900px)", background: "#fff", borderRadius: 20, display: "flex", flexDirection: "column", overflow: "hidden", boxShadow: "0 30px 90px rgb(var(--ic-primary-deepest-rgb) / .35)" },
  topo: { display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", borderBottom: "1px solid var(--ic-primary-border-soft, #e4daf3)", background: "var(--ic-primary-soft-3, #f6f1ff)" },
  nome: { flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "var(--ic-primary-deep, #3b0764)", fontSize: 15 },
  acoes: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" },
  botaoSec: { border: "1px solid var(--ic-primary-border-soft, #e4daf3)", background: "#fff", color: "var(--ic-primary-dark, #5b21b6)", borderRadius: 10, padding: "8px 12px", fontWeight: 800, fontSize: 13, cursor: "pointer", textDecoration: "none" },
  fechar: { border: 0, background: "var(--ic-primary, #7c3aed)", color: "#fff", borderRadius: 10, width: 36, height: 36, fontSize: 22, lineHeight: 1, cursor: "pointer" },
  corpo: { flex: 1, minHeight: 0, background: "#f4f1fa", display: "grid", placeItems: "center", overflow: "auto" },
  pdf: { width: "100%", height: "100%", border: 0, background: "#fff" },
  imagem: { maxWidth: "100%", maxHeight: "100%", objectFit: "contain" },
  texto: { alignSelf: "stretch", justifySelf: "stretch", margin: 0, padding: 18, whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: 13.5, background: "#fff" },
  aviso: { maxWidth: 420, textAlign: "center", color: "#5b5168", fontSize: 15, lineHeight: 1.5, padding: 20 },
};
