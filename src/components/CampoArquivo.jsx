import { useId, useState } from "react";
import "../styles/campoArquivo.css";

// Campo de arquivo padrão do sistema (mesmo visual de Documentos).
// Faz uma primeira checagem na tela (tipo, tamanho e quantidade).
// A checagem definitiva é feita no servidor, que confere o conteúdo real.

export const ACEITA_DOCUMENTOS = ".pdf,.doc,.docx,.xls,.xlsx,.txt,.jpg,.jpeg,.png,.webp";
export const ACEITA_IMAGENS = ".jpg,.jpeg,.png,.webp";
export const LIMITE_ARQUIVOS = 10;

const ICONES = { pdf: "📄", doc: "📝", docx: "📝", xls: "📊", xlsx: "📊", txt: "📃", jpg: "🖼️", jpeg: "🖼️", png: "🖼️", webp: "🖼️" };

const extensao = (nome) => String(nome ?? "").split(".").pop().toLowerCase();

function tamanhoLegivel(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function limiteLegivel(bytes) {
  if (bytes >= 1024 * 1024) {
    const mb = bytes / 1024 / 1024;
    return `${Number.isInteger(mb) ? mb : mb.toFixed(1).replace(".", ",")} MB`;
  }
  return `${Math.round(bytes / 1024)} KB`;
}

export default function CampoArquivo({
  arquivos = [],
  onChange,
  multiplo = false,
  mesmaExtensao = false,
  maximo = multiplo ? LIMITE_ARQUIVOS : 1,
  aceita = ACEITA_DOCUMENTOS,
  tipos = "PDF, Word, Excel, texto ou imagem",
  maxBytes = 8 * 1024 * 1024,
  maxTotalBytes = null,
  desabilitado = false,
  arquivoAtual = null,
}) {
  const inputId = useId();
  const [erro, setErro] = useState("");
  const [arrastando, setArrastando] = useState(false);
  const permitidas = aceita.split(",").map((item) => item.trim().replace(/^\./, "").toLowerCase());
  const lista = Array.isArray(arquivos) ? arquivos.filter(Boolean) : arquivos ? [arquivos] : [];

  function adicionar(novos) {
    if (mesmaExtensao) {
      const lote = [...lista, ...novos];
      if (lote.length > maximo) return setErro("Selecione até " + maximo + " arquivos.");
      if (new Set(lote.map(a => extensao(a.name).toLowerCase())).size > 1)
        return setErro("Escolha apenas arquivos da mesma extensão.");
    }
    const problemas = [];
    const aceitos = [];
    for (const arquivo of novos) {
      if (!permitidas.includes(extensao(arquivo.name))) {
        problemas.push(`"${arquivo.name}" não é de um formato permitido.`);
      } else if (!arquivo.size) {
        problemas.push(`"${arquivo.name}" está vazio.`);
      } else if (arquivo.size > maxBytes) {
        problemas.push(`"${arquivo.name}" passa de ${limiteLegivel(maxBytes)}.`);
      } else {
        aceitos.push(arquivo);
      }
    }

    let resultado;
    if (multiplo) {
      // Mesmo nome, tamanho e data de modificação = o mesmo arquivo escolhido de novo.
      // Arquivos diferentes com o mesmo nome continuam entrando, e repetidos são avisados.
      const chave = (a) => `${a.name}|${a.size}|${a.lastModified ?? ""}`;
      const existentes = new Set(lista.map(chave));
      const novosUnicos = [];
      let repetidos = 0;
      for (const a of aceitos) {
        if (existentes.has(chave(a))) { repetidos += 1; continue; }
        existentes.add(chave(a));
        novosUnicos.push(a);
      }
      if (repetidos) problemas.push(`${repetidos} arquivo(s) repetido(s) não foram adicionados de novo.`);
      resultado = [...lista, ...novosUnicos];
      if (resultado.length > maximo) {
        problemas.push(`Selecione no máximo ${maximo} arquivos.`);
        resultado = resultado.slice(0, maximo);
      }
      if (maxTotalBytes) {
        let soma = 0;
        const dentro = [];
        for (const a of resultado) {
          if (soma + a.size > maxTotalBytes) {
            problemas.push(`Os arquivos juntos devem somar no máximo ${limiteLegivel(maxTotalBytes)}.`);
            break;
          }
          soma += a.size;
          dentro.push(a);
        }
        resultado = dentro;
      }
    } else {
      if (novos.length > 1) problemas.push("Selecione apenas um arquivo.");
      resultado = aceitos.length ? [aceitos[0]] : lista;
    }

    setErro([...new Set(problemas)].join(" "));
    onChange?.(resultado);
  }

  function aoEscolher(evento) {
    adicionar([...(evento.target.files ?? [])]);
    evento.target.value = "";
  }

  function aoSoltar(evento) {
    evento.preventDefault();
    setArrastando(false);
    if (desabilitado) return;
    adicionar([...(evento.dataTransfer?.files ?? [])]);
  }

  function remover(indice) {
    setErro("");
    onChange?.(lista.filter((_, i) => i !== indice));
  }

  const plural = multiplo;
  const titulo = plural ? "Arraste ou selecione os arquivos no campo abaixo" : "Arraste ou selecione o arquivo no campo abaixo";
  const regras = `${tipos}, até ${limiteLegivel(maxBytes)}${plural ? ` cada, no máximo ${maximo} arquivos` : ""}${maxTotalBytes ? ` (${limiteLegivel(maxTotalBytes)} no total)` : ""}. Os arquivos são verificados antes de serem salvos.`;

  return (
    <div
      className={`ic-arquivo${arrastando ? " ic-arquivo-ativo" : ""}${desabilitado ? " ic-arquivo-desabilitado" : ""}`}
      onDragOver={(e) => { e.preventDefault(); if (!desabilitado) setArrastando(true); }}
      onDragLeave={() => setArrastando(false)}
      onDrop={aoSoltar}
    >
      <strong className="ic-arquivo-titulo">{titulo}</strong>
      <div className="ic-arquivo-regras">{regras}</div>

      <div className="ic-arquivo-acoes">
        <label htmlFor={inputId} className="ic-arquivo-botao" aria-disabled={desabilitado}>
          {plural ? "Escolher arquivos" : lista.length ? "Trocar arquivo" : "Escolher arquivo"}
        </label>
        <input
          id={inputId}
          className="ic-arquivo-input"
          type="file"
          accept={aceita}
          multiple={multiplo}
          disabled={desabilitado || (multiplo && lista.length >= maximo)}
          onChange={aoEscolher}
        />
        <span className="ic-arquivo-status">
          {lista.length === 0
            ? arquivoAtual
              ? `Atual: ${arquivoAtual}`
              : "Nenhum arquivo escolhido"
            : plural
              ? `${lista.length} de ${maximo} arquivos`
              : "1 arquivo escolhido"}
        </span>
      </div>

      {lista.length > 0 && (
        <ul className="ic-arquivo-lista">
          {lista.map((arquivo, indice) => (
            <li key={`${arquivo.name}-${arquivo.size}-${indice}`}>
              <span className="ic-arquivo-icone" aria-hidden="true">{ICONES[extensao(arquivo.name)] ?? "📎"}</span>
              <span className="ic-arquivo-nome">{arquivo.name}</span>
              <span className="ic-arquivo-tamanho">{tamanhoLegivel(arquivo.size)}</span>
              <button type="button" className="ic-arquivo-remover" onClick={() => remover(indice)} aria-label={`Remover ${arquivo.name}`}>
                ×
              </button>
            </li>
          ))}
        </ul>
      )}

      {erro && <p className="ic-arquivo-erro" role="alert">{erro}</p>}
    </div>
  );
}
