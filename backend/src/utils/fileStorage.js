import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";
import { ApiError } from "./ApiError.js";

const ROOT = path.resolve(process.cwd(), "uploads");

const ALLOWED = new Map([
  ["application/pdf", "pdf"],
  ["application/msword", "doc"],
  ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx"],
  ["application/vnd.ms-excel", "xls"],
  ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx"],
  ["text/plain", "txt"],
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);
function matchesContent(buffer,mime){
  const text=buffer.subarray(0,8).toString("latin1"), zip=buffer[0]===0x50&&buffer[1]===0x4b, ole=buffer.subarray(0,8).equals(Buffer.from([0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1]));
  if(mime==="application/pdf") return text.startsWith("%PDF-");
  if(mime==="image/jpeg") return buffer[0]===0xff&&buffer[1]===0xd8&&buffer[2]===0xff;
  if(mime==="image/png") return buffer.subarray(0,8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]));
  if(mime==="image/webp") return buffer.subarray(0,4).toString()==="RIFF"&&buffer.subarray(8,12).toString()==="WEBP";
  if(["application/msword","application/vnd.ms-excel"].includes(mime)) return ole;
  if(mime==="application/vnd.openxmlformats-officedocument.wordprocessingml.document") return zip && ooxmlEstrutura(buffer,"word/");
  if(mime==="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") return zip && ooxmlEstrutura(buffer,"xl/");
  if(mime==="text/plain") return !buffer.includes(0);
  return false;
}
// Lista os nomes dos arquivos de um pacote ZIP (.docx/.xlsx) pelo
// diretório central, sem descompactar nada.
function nomesNoZip(buffer) {
  const nomes = [];
  const inicioBusca = Math.max(0, buffer.length - 65557);
  let fim = -1;
  for (let i = buffer.length - 22; i >= inicioBusca; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { fim = i; break; }
  }
  if (fim < 0) return null;
  const total = buffer.readUInt16LE(fim + 10);
  let pos = buffer.readUInt32LE(fim + 16);
  for (let n = 0; n < total && n < 5000; n += 1) {
    if (pos + 46 > buffer.length || buffer.readUInt32LE(pos) !== 0x02014b50) return null;
    const tamNome = buffer.readUInt16LE(pos + 28);
    const tamExtra = buffer.readUInt16LE(pos + 30);
    const tamComentario = buffer.readUInt16LE(pos + 32);
    nomes.push(buffer.subarray(pos + 46, pos + 46 + tamNome).toString("utf8"));
    pos += 46 + tamNome + tamExtra + tamComentario;
  }
  return nomes;
}

// .docx/.xlsx: precisa ser um pacote do Office de verdade.
function ooxmlEstrutura(buffer, pastaEsperada) {
  const nomes = nomesNoZip(buffer);
  return Boolean(nomes) && nomes.includes("[Content_Types].xml") && nomes.some((nome) => nome.startsWith(pastaEsperada));
}

// .docx/.xlsx com macro, controle ActiveX, objeto OLE ou programa embutido.
function ooxmlTemConteudoAtivo(buffer) {
  const nomes = nomesNoZip(buffer) ?? [];
  return nomes.some((nome) =>
    /vbaProject|vbaData|activeX/i.test(nome) ||
    /embeddings\/.*\.bin$/i.test(nome) ||
    /\.(exe|dll|bat|cmd|com|scr|msi|js|vbs|ps1|jar|hta)$/i.test(nome)
  );
}

// PDF com JavaScript, ação de abrir programa, arquivo embutido ou mídia ativa.
// O conteúdo das páginas (streams) é ignorado; só os streams de objetos
// (/ObjStm), onde o PDF guarda dicionários comprimidos, são abertos.
const PDF_ATIVO = /\/(JavaScript|JS|Launch|EmbeddedFiles?|RichMedia|SubmitForm|ImportData)(?![A-Za-z0-9])/;

function nomesPdf(texto) {
  return texto.replace(/#([0-9A-Fa-f]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function pdfTemConteudoAtivo(buffer) {
  const texto = buffer.toString("latin1");
  const semStreams = texto.replace(/stream\r?\n[\s\S]*?endstream/g, "stream endstream");
  if (PDF_ATIVO.test(nomesPdf(semStreams))) return true;

  let pos = 0;
  let abertos = 0;
  while (abertos < 200) {
    const marca = texto.indexOf("stream", pos);
    if (marca < 0) break;
    pos = marca + 6;
    if (texto.slice(marca - 3, marca) === "end") continue;
    const inicioObjeto = texto.lastIndexOf(" obj", marca);
    const dicionario = texto.slice(Math.max(inicioObjeto, marca - 2000), marca);
    if (!/\/Type\s*\/ObjStm/.test(dicionario)) continue;
    let inicio = marca + 6;
    if (texto[inicio] === "\r") inicio += 1;
    if (texto[inicio] === "\n") inicio += 1;
    const fim = texto.indexOf("endstream", inicio);
    if (fim < 0) break;
    pos = fim + 9;
    abertos += 1;
    try {
      const conteudo = zlib.inflateSync(buffer.subarray(inicio, fim), { maxOutputLength: 20 * 1024 * 1024 });
      if (PDF_ATIVO.test(nomesPdf(conteudo.toString("latin1")))) return true;
    } catch {
      // stream que não abre: segue sem considerar ativo
    }
  }
  return false;
}

// .doc/.xls antigos: o projeto de macros (VBA) fica numa área "_VBA_PROJECT".
function oleTemMacro(buffer) {
  return buffer.includes(Buffer.from("_VBA_PROJECT", "utf16le")) || buffer.includes(Buffer.from("_VBA_PROJECT", "latin1"));
}

// Motivo para recusar um arquivo que tem o formato certo mas traz
// conteúdo que pode executar algo ao ser aberto.
function motivoConteudoAtivo(buffer, mime) {
  if (mime === "application/pdf" && pdfTemConteudoAtivo(buffer)) {
    return "PDF com scripts, ações automáticas ou arquivos embutidos não é permitido. Salve o PDF novamente (Imprimir > Salvar como PDF) e tente de novo.";
  }
  if (["application/msword", "application/vnd.ms-excel"].includes(mime) && oleTemMacro(buffer)) {
    return "Documentos com macros não são permitidos. Salve sem macros e tente de novo.";
  }
  if (mime.startsWith("application/vnd.openxmlformats") && ooxmlTemConteudoAtivo(buffer)) {
    return "Documentos com macros, controles ou programas embutidos não são permitidos.";
  }
  return null;
}

export async function scanForMalware(_buffer){return {clean:true,engine:"not-configured"};}

function safeResolve(filePath) {
  const resolved = path.resolve(process.cwd(), String(filePath ?? ""));
  if (!resolved.startsWith(`${ROOT}${path.sep}`)) {
    throw new ApiError("Caminho de arquivo inválido.", 400);
  }
  return resolved;
}

// Extensões que executam algo ao abrir. Um nome como "nota.pdf.exe"
// vira "nota.pdf_exe", para o arquivo baixado nunca ser tratado como programa.
const EXTENSOES_PERIGOSAS = /\.(exe|dll|bat|cmd|com|scr|pif|msi|msp|js|jse|vbs|vbe|wsf|wsh|ps1|psm1|jar|hta|html?|svg|xhtml|lnk|reg|cpl|iso|apk|sh)$/i;

export function sanitizeFileName(fileName) {
  const name = String(fileName ?? "arquivo")
    .replace(/[\\/:*?"<>|]/g, "_")
    .split("")
    .map((character) =>
      character.charCodeAt(0) < 32
        ? "_"
        : character
    )
    .join("")
    .trim();

  let seguro = name.slice(0, 180) || "arquivo";
  while (EXTENSOES_PERIGOSAS.test(seguro)) {
    seguro = seguro.replace(EXTENSOES_PERIGOSAS, (ext) => `_${ext.slice(1)}`);
  }
  return seguro;
}

export async function saveFileDataUrl(dataUrl, folder, options = {}) {
  if (!dataUrl) return null;

  const maxBytes = options.maxBytes ?? 8 * 1024 * 1024;
  const allowedMimeTypes = options.allowedMimeTypes ?? [...ALLOWED.keys()];
  const match = /^data:([^;,]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl));

  if (!match || !ALLOWED.has(match[1]) || !allowedMimeTypes.includes(match[1])) {
    throw new ApiError("Arquivo inválido ou formato não permitido.", 422);
  }

  if (match[2].length % 4 !== 0) {
    throw new ApiError("Arquivo inválido ou formato não permitido.", 422);
  }
  const buffer = Buffer.from(match[2], "base64");
  if (!buffer.length || buffer.length > maxBytes) {
    throw new ApiError(`O arquivo deve ter no máximo ${Math.floor(maxBytes / 1024 / 1024)} MB.`, 422);
  }
  if(!matchesContent(buffer,match[1])) throw new ApiError("O conteúdo real do arquivo não corresponde ao formato informado.",422);
  const motivo = motivoConteudoAtivo(buffer, match[1]);
  if (motivo) throw new ApiError(motivo, 422);
  const scan=await scanForMalware(buffer); if(!scan.clean) throw new ApiError("Arquivo rejeitado pela verificação de segurança.",422);

  const dir = path.join(ROOT, String(folder).replace(/[^A-Za-z0-9_-]/g, ""));
  await fs.mkdir(dir, { recursive: true });

  const ext = ALLOWED.get(match[1]);
  const filename = `${Date.now()}-${crypto.randomUUID()}.${ext}`;
  const fullPath = path.join(dir, filename);
  await fs.writeFile(fullPath, buffer);

  return {
    filePath: path.relative(process.cwd(), fullPath),
    mimeType: match[1],
    fileSize: buffer.length,
  };
}

export async function storedFileAsDataUrl(filePath, mimeType) {
  if (!filePath) return null;
  try {
    const buffer = await fs.readFile(safeResolve(filePath));
    return `data:${mimeType || "application/octet-stream"};base64,${buffer.toString("base64")}`;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    return null;
  }
}

export async function removeStoredFile(filePath) {
  if (!filePath) return;
  try {
    await fs.unlink(safeResolve(filePath));
  } catch (error) {
    if (error instanceof ApiError) throw error;
  }
}
