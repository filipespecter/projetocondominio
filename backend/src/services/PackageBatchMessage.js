// Aviso agrupado do recebimento em lote (24/12/2026).
// O conteúdo é montado só na hora do envio, a partir do banco: os códigos de retirada
// nunca ficam gravados no histórico de comunicações, nos logs nem no corpo salvo.
// A cada envio (e a cada nova tentativa) o vínculo do destinatário é conferido de novo
// e os volumes já retirados ficam fora da mensagem.
import prisma from "../config/prisma.js";
import { ApiError } from "../utils/ApiError.js";
import { normalizeWhatsAppPhone } from "../utils/MessagingSecrets.js";
import { unitAddress } from "../utils/unitAddress.js";
import PackageCredentialService from "./PackageCredentialService.js";

const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const oneLine = value => String(value ?? "").replace(/[\r\n]+/g, " ").trim();

function sameAddress(channel, raw, expected) {
  try {
    const value = channel === "WHATSAPP" ? normalizeWhatsAppPhone(raw) : String(raw ?? "").trim().toLowerCase();
    return Boolean(value) && value === expected;
  } catch {
    return false;
  }
}

async function recipientFor(message, db) {
  const m = message.metadata || {};
  const whatsapp = message.channel === "WHATSAPP";
  if (m.contactId) {
    const contact = await db.apartmentContact.findFirst({ where: { id: m.contactId, condominiumId: message.condominiumId, apartmentId: m.apartmentId, deletedAt: null, receiveNotices: true } });
    if (!contact || (whatsapp && !contact.whatsappOptIn)) throw new ApiError("Contato não está mais autorizado a receber este aviso.", 409);
    if (!sameAddress(message.channel, whatsapp ? contact.phone : contact.email, message.recipient)) throw new ApiError("O contato foi alterado; o aviso antigo não será reenviado.", 409);
    return { name: contact.name, canPickup: Boolean(contact.canPickup) };
  }
  const resident = await db.resident.findFirst({ where: { id: m.residentId, condominiumId: message.condominiumId, deletedAt: null }, include: { user: true } });
  if (!resident || resident.apartmentId !== m.apartmentId || !resident.canViewPackages || resident.user?.status !== "ACTIVE" || resident.user?.deletedAt || (whatsapp && !resident.whatsappOptIn)) {
    throw new ApiError("Morador não está mais autorizado a receber avisos desta unidade.", 409);
  }
  if (!sameAddress(message.channel, whatsapp ? resident.user.phone : resident.user.email, message.recipient)) throw new ApiError("O contato do morador foi alterado; o aviso antigo não será reenviado.", 409);
  return { name: resident.user.name, canPickup: true };
}

export function formatBatchNotice({ channel, condominiumName, apartmentLabel, recipientName, volumes, canPickup }) {
  const total = volumes.length;
  const countLine = total === 1 ? "Você tem 1 encomenda na portaria." : `Você tem ${total} encomendas na portaria.`;
  const instructions = canPickup
    ? "Apresente o código de cada volume no momento da retirada. Cada código libera somente o seu volume. Não compartilhe os códigos."
    : "Avise o responsável autorizado pela retirada. Este aviso não autoriza retirar as encomendas.";
  const lines = canPickup ? volumes.map(v => `Volume ${v.number} — ${v.code}`) : volumes.map(v => `Volume ${v.number}`);
  const subject = `${oneLine(condominiumName)}: ${total === 1 ? "1 encomenda" : `${total} encomendas`} na portaria — ${oneLine(apartmentLabel)}`;
  if (channel === "WHATSAPP") {
    const field = (label, value) => value ? `*${label}:* ${oneLine(value)}` : null;
    const content = [
      "📦 *Encomendas recebidas na portaria*",
      [field("Condomínio", condominiumName), field("Unidade", apartmentLabel), field("Destinatário", recipientName)].filter(Boolean).join("\n"),
      [countLine, ...lines].join("\n"),
      instructions,
    ].join("\n\n");
    return { subject, content };
  }
  const content = [oneLine(condominiumName), oneLine(apartmentLabel), `Olá, ${oneLine(recipientName) || "morador(a)"}.`, countLine, ...lines, instructions,
    "Aviso enviado pelo InfinityCondo. Em caso de dúvida, procure a administração do condomínio."].join("\n");
  const rows = lines.map(line => `<li style="padding:6px 0;font-size:16px">${escapeHtml(line)}</li>`).join("");
  const html = `<!doctype html><html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:16px;background:#f6f5f9;color:#20202a;font-family:Arial,sans-serif"><main style="max-width:600px;margin:0 auto;background:#fff;border-radius:12px;padding:24px">`
    + `<p style="margin:0 0 4px;color:#555">${escapeHtml(condominiumName)}</p><p style="margin:0 0 16px;font-weight:bold">${escapeHtml(apartmentLabel)}</p>`
    + `<h1 style="font-size:20px;margin:0 0 12px">Encomendas recebidas na portaria</h1><p>Olá, ${escapeHtml(recipientName || "morador(a)")}.</p><p>${escapeHtml(countLine)}</p>`
    + `<ul style="list-style:none;padding:0;margin:0 0 16px">${rows}</ul><p>${escapeHtml(instructions)}</p>`
    + `<p style="color:#777;font-size:12px">Aviso enviado pelo InfinityCondo. Em caso de dúvida, procure a administração do condomínio.</p></main></body></html>`;
  return { subject, content, html };
}

export async function buildBatchNotice(message, db = prisma, credentials = PackageCredentialService) {
  const m = message.metadata || {};
  if (!m.batchId || !m.apartmentId) throw new ApiError("Aviso de lote incompleto.", 409);
  const all = await db.package.findMany({
    where: { condominiumId: message.condominiumId, batchId: m.batchId, apartmentId: m.apartmentId, deletedAt: null },
    orderBy: [{ batchSequence: "asc" }, { createdAt: "asc" }],
    include: { apartment: true },
  });
  const available = all.map((pkg, index) => ({ pkg, number: index + 1 })).filter(({ pkg }) => pkg.status === "RECEIVED" && !pkg.pickupUsedAt);
  if (!available.length) throw new ApiError("As encomendas deste aviso já foram retiradas ou não estão mais disponíveis.", 409);
  const recipient = await recipientFor(message, db);
  const volumes = [];
  for (const { pkg, number } of available) {
    const credential = recipient.canPickup ? await credentials.ensure(pkg.id, message.condominiumId) : null;
    volumes.push({ number, code: credential?.code ?? null });
  }
  const condo = await db.condominium.findUnique({ where: { id: message.condominiumId }, select: { name: true } });
  return formatBatchNotice({ channel: message.channel, condominiumName: condo?.name || "Condomínio", apartmentLabel: unitAddress(all[0].apartment), recipientName: recipient.name, volumes, canPickup: recipient.canPickup });
}

export default { buildBatchNotice, formatBatchNotice };
