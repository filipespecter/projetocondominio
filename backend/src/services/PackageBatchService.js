// Recebimento de encomendas em lote (24/12/2026).
// Etapas separadas: a tela lê e distribui (só em memória), o servidor valida, a confirmação
// grava tudo em uma transação (lote, um registro por volume, códigos de retirada e
// pendências de aviso) e só depois do commit os avisos são enviados.
import crypto from "node:crypto";
import { z } from "zod";
import prisma from "../config/prisma.js";
import { ApiError } from "../utils/ApiError.js";
import PickupCredential from "../utils/PickupCredential.js";
import { seal, normalizeWhatsAppPhone } from "../utils/MessagingSecrets.js";
import { unitAddress } from "../utils/unitAddress.js";
import CommunicationService from "./CommunicationService.js";
import TenantMessagingService from "./TenantMessagingService.js";

export const MAX_BATCH_ITEMS = 200;
export const MAX_CODE_LENGTH = 120;
const ADMIN_ROLES = ["CONDOMINIUM_ADMIN", "MANAGER"];

// Identificador logístico lido pelo leitor (modo teclado HID) ou digitado.
// Zeros iniciais e letras são preservados; nada é inferido a partir da etiqueta.
export function sanitizeTrackingCode(raw) {
  if (typeof raw !== "string") return { error: "Código inválido." };
  const code = raw.trim();
  if (!code) return { error: "Leitura vazia." };
  if (code.length > MAX_CODE_LENGTH) return { error: `Código maior que ${MAX_CODE_LENGTH} caracteres.` };
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(code)) return { error: "O código contém caracteres de controle." };
  if (/:\/\/|^www\./i.test(code)) return { error: "Endereços de site não são aceitos como código de encomenda." };
  if (!/^[A-Za-z0-9 _\-.:/#+*]+$/.test(code)) return { error: "Formato não aceito. Use letras, números e - _ . : / # + *." };
  return { code };
}

const itemSchema = z.object({
  sequence: z.number().int().min(1).max(10000),
  trackingCode: z.string().max(MAX_CODE_LENGTH * 2),
  apartmentId: z.string().uuid().nullable().optional(),
  sharedTracking: z.boolean().optional(),
}).strict();
const baseSchema = {
  type: z.string().trim().min(1, "Informe o tipo da encomenda.").max(60),
  carrier: z.string().trim().max(120).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
  items: z.array(itemSchema).min(1, "Adicione ao menos um volume.").max(MAX_BATCH_ITEMS, `Máximo de ${MAX_BATCH_ITEMS} volumes por lote.`),
};
const validateSchema = z.object(baseSchema).strict();
const confirmSchema = z.object({ ...baseSchema, idempotencyKey: z.string().regex(/^[A-Za-z0-9-]{16,64}$/, "Chave de confirmação inválida.") }).strict();
const keySchema = z.string().regex(/^[A-Za-z0-9-]{16,64}$/);

function parse(schema, input) {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new ApiError(parsed.error.issues[0]?.message || "Dados do lote inválidos.", 422);
  // eslint-disable-next-line no-control-regex
  for (const field of ["type", "carrier", "notes"]) if (parsed.data[field] && /[\u0000-\u001f\u007f<>]/.test(parsed.data[field])) throw new ApiError("Texto com caracteres não permitidos.", 422);
  return parsed.data;
}

function actor(user) {
  if (!user?.id || !user?.condominiumId) throw new ApiError("Sessão inválida.", 401);
  if (![...ADMIN_ROLES, "DOORMAN"].includes(user.role)) throw new ApiError("Sem permissão para registrar encomendas.", 403);
}

const optional = value => (value == null || String(value).trim() === "" ? null : String(value).trim());

export function contentHash(userId, data) {
  const items = [...data.items].sort((a, b) => a.sequence - b.sequence)
    .map(i => [i.sequence, String(i.trackingCode).trim(), i.apartmentId || null, Boolean(i.sharedTracking)]);
  return crypto.createHash("sha256").update(JSON.stringify([userId, data.type.trim(), optional(data.carrier), optional(data.notes), items])).digest("hex");
}

export class PackageBatchService {
  constructor(db = prisma, communication = CommunicationService, messaging = TenantMessagingService) {
    this.db = db; this.communication = communication; this.messaging = messaging;
  }

  // Validação no servidor (antes de gravar). Não grava nada.
  async analyze(user, data, db = this.db) {
    const condominiumId = user.condominiumId;
    const seen = new Set();
    const items = data.items.map(item => {
      if (seen.has(item.sequence)) throw new ApiError("Sequência repetida no lote.", 422);
      seen.add(item.sequence);
      const clean = sanitizeTrackingCode(item.trackingCode);
      return { sequence: item.sequence, trackingCode: clean.code ?? String(item.trackingCode ?? "").slice(0, MAX_CODE_LENGTH), apartmentId: item.apartmentId || null,
        sharedTracking: Boolean(item.sharedTracking), issues: clean.error ? [{ code: "INVALID_CODE", message: clean.error, blocking: true }] : [] };
    }).sort((a, b) => a.sequence - b.sequence);

    const apartmentIds = [...new Set(items.map(i => i.apartmentId).filter(Boolean))];
    const apartments = apartmentIds.length ? await db.apartment.findMany({ where: { id: { in: apartmentIds }, condominiumId, deletedAt: null } }) : [];
    const byId = new Map(apartments.map(a => [a.id, a]));
    const validCodes = [...new Set(items.filter(i => !i.issues.length).map(i => i.trackingCode))];
    const open = validCodes.length ? await db.package.findMany({
      where: { condominiumId, trackingCode: { in: validCodes }, status: { in: ["EXPECTED", "RECEIVED"] }, deletedAt: null },
      include: { apartment: true }, orderBy: { createdAt: "asc" },
    }) : [];
    const firstOf = new Map();
    const usedExpected = new Set();
    for (const item of items) {
      const apartment = item.apartmentId ? byId.get(item.apartmentId) : null;
      item.apartmentLabel = apartment ? unitAddress(apartment) : null;
      if (item.apartmentId && (!apartment || apartment.status === "INACTIVE")) {
        item.issues.push({ code: "INVALID_UNIT", message: "Unidade inexistente ou inativa neste condomínio.", blocking: true });
      }
      if (item.issues.some(i => i.code === "INVALID_CODE")) continue;
      if (firstOf.has(item.trackingCode)) {
        if (!item.sharedTracking) item.issues.push({ code: "DUPLICATE_IN_BATCH", message: `Leitura repetida (igual à sequência ${firstOf.get(item.trackingCode)}). Remova ou marque como volume do mesmo rastreio.`, blocking: true });
      } else firstOf.set(item.trackingCode, item.sequence);
      for (const pkg of open.filter(p => p.trackingCode === item.trackingCode)) {
        if (pkg.status === "EXPECTED" && item.apartmentId && pkg.apartmentId === item.apartmentId && !usedExpected.has(pkg.id)) {
          usedExpected.add(pkg.id);
          item.expectedPackageId = pkg.id;
          item.issues.push({ code: "EXPECTED_MATCH", message: "Entrega esperada pelo morador: o registro existente será marcado como recebido.", blocking: false });
        } else if (!item.sharedTracking) {
          const where = unitAddress(pkg.apartment);
          item.issues.push({ code: "OPEN_CONFLICT", blocking: true, message: pkg.status === "EXPECTED"
            ? `Há uma entrega esperada com este rastreio para ${where}. Confira o destino ou marque como volume do mesmo rastreio.`
            : `Já existe encomenda aguardando retirada com este rastreio (${where}). Confira ou marque como volume do mesmo rastreio.` });
        }
        if (item.expectedPackageId) break;
      }
    }
    for (const item of items) {
      const blocking = item.issues.some(i => i.blocking);
      item.status = blocking ? "ERROR" : !item.apartmentId ? "PENDING" : "OK";
      if (!item.apartmentId) item.issues.push({ code: "NO_UNIT", message: "Volume sem destino.", blocking: true });
    }
    const linked = items.filter(i => i.apartmentId && i.status === "OK").length;
    const pending = items.filter(i => !i.apartmentId).length;
    const conflicts = items.filter(i => i.status === "ERROR").length;
    const units = new Set(items.filter(i => i.apartmentId).map(i => i.apartmentId)).size;
    return { items, summary: { total: items.length, linked, pending, conflicts, units }, canConfirm: pending === 0 && conflicts === 0 };
  }

  async validate(user, input) {
    actor(user);
    return this.analyze(user, parse(validateSchema, input));
  }

  // Destinatários de uma unidade: todos os moradores ativos autorizados (não só os dois
  // principais) e os contatos que recebem avisos, um aviso por canal com endereço válido.
  async noticeTargets(db, condominiumId, apartmentId, whatsappEnabled) {
    const residents = await db.resident.findMany({ where: { condominiumId, apartmentId, deletedAt: null, canViewPackages: true, user: { status: "ACTIVE", deletedAt: null } }, include: { user: true }, orderBy: { id: "asc" } });
    const contacts = await db.apartmentContact.findMany({ where: { condominiumId, apartmentId, deletedAt: null, receiveNotices: true }, orderBy: { id: "asc" } });
    const people = [
      ...residents.map(r => ({ key: `resident:${r.id}`, residentId: r.id, userId: r.userId, name: r.user.name, email: r.user.email, phone: r.user.phone, optIn: r.whatsappOptIn })),
      ...contacts.map(c => ({ key: `contact:${c.id}`, contactId: c.id, name: c.name, email: c.email, phone: c.phone, optIn: c.whatsappOptIn })),
    ];
    const targets = [];
    for (const person of people) {
      const email = person.email?.trim().toLowerCase();
      if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) targets.push({ ...person, channel: "EMAIL", recipient: email });
      if (whatsappEnabled && person.optIn && person.phone) {
        try { targets.push({ ...person, channel: "WHATSAPP", recipient: normalizeWhatsAppPhone(person.phone) }); } catch { /* Telefone inválido: sem aviso por WhatsApp para esta pessoa. */ }
      }
    }
    return targets;
  }

  async confirm(user, input, requestContext = null) {
    actor(user);
    const data = parse(confirmSchema, input);
    const condominiumId = user.condominiumId;
    const hash = contentHash(user.id, data);
    const replay = existing => {
      if (existing.contentHash !== hash || existing.createdByUserId !== user.id) throw new ApiError("Esta confirmação já foi usada com outro conteúdo. Revise o lote e confirme novamente.", 409, { code: "IDEMPOTENCY_CONFLICT" });
      return existing;
    };
    const found = await this.db.packageBatch.findUnique({ where: { condominiumId_idempotencyKey: { condominiumId, idempotencyKey: data.idempotencyKey } } });
    if (found) return { ...(await this.result(user, replay(found))), replayed: true };

    let whatsappEnabled = false;
    try { whatsappEnabled = (await this.messaging.operationalStatus(condominiumId))?.channel === "WHATSAPP"; } catch { whatsappEnabled = false; }
    const condo = await this.db.condominium.findUnique({ where: { id: condominiumId }, select: { name: true } });

    let batch, replayed = false;
    try {
      batch = await this.db.$transaction(async tx => {
        // Gravações simultâneas: uma por chave e uma por rastreio (ordem fixa, sem impasse).
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`package-batch:${condominiumId}:${data.idempotencyKey}`}))`;
        const again = await tx.packageBatch.findUnique({ where: { condominiumId_idempotencyKey: { condominiumId, idempotencyKey: data.idempotencyKey } } });
        if (again) { replayed = true; return replay(again); }
        const codes = [...new Set(data.items.map(i => sanitizeTrackingCode(i.trackingCode).code).filter(Boolean))].sort();
        for (const code of codes) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`package-tracking:${condominiumId}:${code}`}))`;

        const analysis = await this.analyze(user, data, tx);
        if (!analysis.canConfirm) {
          throw new ApiError("Há volumes sem destino ou com conflito. Corrija antes de confirmar.", 422, {
            items: analysis.items.filter(i => i.status !== "OK").map(i => ({ sequence: i.sequence, status: i.status, issues: i.issues.filter(x => x.blocking).map(x => ({ code: x.code, message: x.message })) })) });
        }
        const now = new Date();
        const created = await tx.packageBatch.create({ data: { condominiumId, createdByUserId: user.id, idempotencyKey: data.idempotencyKey, contentHash: hash, totalItems: analysis.items.length, totalUnits: analysis.summary.units } });
        const common = { type: data.type.trim(), carrier: optional(data.carrier), notes: optional(data.notes) };

        const packageIds = [];
        for (const item of analysis.items.filter(i => i.expectedPackageId)) {
          const updated = await tx.package.updateMany({ where: { id: item.expectedPackageId, condominiumId, status: "EXPECTED", deletedAt: null },
            data: { status: "RECEIVED", receivedAt: now, receivedByUserId: user.id, batchId: created.id, batchSequence: item.sequence, carrier: common.carrier ?? undefined } });
          if (updated.count !== 1) throw new ApiError("Uma entrega esperada mudou durante a confirmação. Revise o lote.", 409);
          packageIds.push(item.expectedPackageId);
        }
        const fresh = analysis.items.filter(i => !i.expectedPackageId);
        if (fresh.length) {
          const rows = await tx.package.createManyAndReturn({ data: fresh.map(i => ({ condominiumId, apartmentId: i.apartmentId, ...common, trackingCode: i.trackingCode, status: "RECEIVED",
            receivedAt: now, receivedByUserId: user.id, batchId: created.id, batchSequence: i.sequence })), select: { id: true } });
          packageIds.push(...rows.map(r => r.id));
        }

        // Códigos de retirada: um por volume, imprevisíveis, gerados no servidor e distintos do rastreio.
        const inUse = new Set((await tx.package.findMany({ where: { condominiumId, status: "RECEIVED", deletedAt: null, pickupUsedAt: null, pickupCodeHash: { not: null } }, select: { pickupCodeHash: true } })).map(p => p.pickupCodeHash));
        const secrets = [];
        for (const packageId of packageIds) {
          let code;
          for (let attempt = 0; attempt < 50 && !code; attempt++) {
            const next = PickupCredential.generateCode();
            if (!PickupCredential.codeHashCandidates(next).some(h => inUse.has(h))) code = next;
          }
          if (!code) throw new ApiError("Não foi possível gerar códigos de retirada únicos. Tente novamente.", 503);
          const credential = { code, qrToken: PickupCredential.generateToken() };
          inUse.add(PickupCredential.hashCode(code));
          await tx.package.update({ where: { id: packageId }, data: { pickupCodeHash: PickupCredential.hashCode(code), pickupTokenHash: PickupCredential.hash(credential.qrToken), pickupGeneratedAt: now, pickupUsedAt: null } });
          secrets.push({ packageId, condominiumId, encrypted: seal(credential, `pickup:${condominiumId}:${packageId}`) });
        }
        await tx.packagePickupSecret.createMany({ data: secrets });

        // Pendências de aviso: uma por lote + unidade + destinatário + canal. Sem códigos no registro.
        const unitIds = [...new Set(analysis.items.map(i => i.apartmentId))];
        const notices = [];
        for (const apartmentId of unitIds) {
          const label = analysis.items.find(i => i.apartmentId === apartmentId).apartmentLabel;
          const quantity = analysis.items.filter(i => i.apartmentId === apartmentId).length;
          for (const t of await this.noticeTargets(tx, condominiumId, apartmentId, whatsappEnabled)) {
            notices.push({
              deduplicationKey: crypto.createHash("sha256").update(JSON.stringify([created.id, apartmentId, t.key, t.channel])).digest("hex"),
              condominiumId, recipientUserId: t.userId ?? null, channel: t.channel, status: "PENDING", recipient: t.recipient,
              subject: `${condo?.name || "Condomínio"}: encomendas na portaria`, templateCode: t.channel === "EMAIL" ? "PACKAGE_BATCH_RECEIVED_EMAIL" : "PACKAGE_BATCH_RECEIVED_WHATSAPP",
              contentSnapshot: `${condo?.name || "Condomínio"}: ${quantity} encomenda(s) recebida(s) para ${label}. Códigos omitidos.`,
              module: "PACKAGE_BATCH", referenceId: created.id, requestId: requestContext?.requestId ?? null,
              metadata: { batchNotice: true, dualChannelV1: true, event: "PACKAGE_BATCH_RECEIVED", batchId: created.id, apartmentId, apartmentLabel: label, quantity, recipientName: t.name,
                ...(t.residentId ? { residentId: t.residentId } : { contactId: t.contactId }) },
            });
          }
        }
        if (notices.length) await tx.communicationLog.createMany({ data: notices });

        await tx.auditLog.create({ data: { condominiumId, userId: user.id, userName: user.name ?? null, userRole: user.role ?? null, action: "CREATE", module: "PACKAGE", referenceId: created.id,
          details: `Recebimento em lote confirmado: ${analysis.items.length} volume(s), ${analysis.summary.units} unidade(s), ${notices.length} aviso(s) pendente(s). Códigos e contatos omitidos.` } });
        return created;
      }, { maxWait: 10000, timeout: 60000 });
    } catch (error) {
      if (error?.code === "P2002") {
        const existing = await this.db.packageBatch.findUnique({ where: { condominiumId_idempotencyKey: { condominiumId, idempotencyKey: data.idempotencyKey } } });
        if (existing) return { ...(await this.result(user, replay(existing))), replayed: true };
      }
      throw error;
    }
    if (!replayed) setImmediate(() => { this.dispatch(user, batch.id).catch(() => { /* Cada aviso registra o próprio resultado. */ }); });
    return { ...(await this.result(user, batch)), replayed };
  }

  // Envia as pendências ainda não tentadas, uma a uma (depois do commit).
  async dispatch(user, batchId) {
    const pending = await this.db.communicationLog.findMany({ where: { condominiumId: user.condominiumId, module: "PACKAGE_BATCH", referenceId: batchId, status: "PENDING", attemptCount: 0 }, orderBy: { createdAt: "asc" }, select: { id: true } });
    for (const { id } of pending) {
      try { await this.communication.send(id, user); } catch { /* Falha registrada no próprio aviso. */ }
    }
  }

  async batchFor(user, where) {
    const batch = await this.db.packageBatch.findFirst({ where: { ...where, condominiumId: user.condominiumId } });
    if (!batch || (batch.createdByUserId !== user.id && !ADMIN_ROLES.includes(user.role))) throw new ApiError("Lote não encontrado.", 404);
    return batch;
  }

  // Recuperação após perda de conexão: consulta pela chave antes de reenviar.
  async byKey(user, key) {
    actor(user);
    if (!keySchema.safeParse(key).success) throw new ApiError("Chave inválida.", 422);
    return this.result(user, await this.batchFor(user, { idempotencyKey: key }));
  }

  async show(user, id) {
    actor(user);
    if (!z.string().uuid().safeParse(id).success) throw new ApiError("Lote inválido.", 422);
    return this.result(user, await this.batchFor(user, { id }));
  }

  // Repete só falhas confirmadas. Resultado incerto precisa ser conferido antes.
  async retry(user, id) {
    actor(user);
    if (!z.string().uuid().safeParse(id).success) throw new ApiError("Lote inválido.", 422);
    const batch = await this.batchFor(user, { id });
    const logs = await this.db.communicationLog.findMany({ where: { condominiumId: user.condominiumId, module: "PACKAGE_BATCH", referenceId: batch.id, status: { in: ["FAILED", "PENDING"] } }, orderBy: { createdAt: "asc" } });
    let retried = 0;
    for (const log of logs) {
      if (log.status === "FAILED" && log.metadata?.requiresReview) continue;
      if (log.status === "PENDING" && log.attemptCount > 0) continue;
      retried++;
      try { await (log.status === "FAILED" ? this.communication.retry(log.id, user) : this.communication.send(log.id, user)); } catch { /* Resultado fica no aviso. */ }
    }
    return { ...(await this.result(user, batch)), retried };
  }

  // Resultado do lote para a tela. Nunca devolve códigos de retirada nem contatos.
  async result(user, batch) {
    const packages = await this.db.package.findMany({ where: { batchId: batch.id, condominiumId: user.condominiumId }, include: { apartment: true }, orderBy: [{ batchSequence: "asc" }] });
    const logs = await this.db.communicationLog.findMany({ where: { condominiumId: user.condominiumId, module: "PACKAGE_BATCH", referenceId: batch.id }, orderBy: { createdAt: "asc" },
      select: { id: true, channel: true, status: true, metadata: true, attemptCount: true } });
    const units = new Map();
    for (const pkg of packages) {
      const unit = units.get(pkg.apartmentId) || { apartmentId: pkg.apartmentId, label: unitAddress(pkg.apartment), count: 0 };
      unit.count++; units.set(pkg.apartmentId, unit);
    }
    const notices = logs.map(log => {
      const uncertain = log.status === "FAILED" && log.metadata?.requiresReview === true;
      return { id: log.id, channel: log.channel, status: log.status, apartmentLabel: log.metadata?.apartmentLabel || "", recipientName: log.metadata?.recipientName || "Destinatário",
        uncertain, canRetry: (log.status === "FAILED" && !uncertain) || (log.status === "PENDING" && log.attemptCount === 0) };
    });
    const count = fn => notices.filter(fn).length;
    return {
      id: batch.id, idempotencyKey: batch.idempotencyKey, createdAt: batch.createdAt, totalItems: batch.totalItems, totalUnits: batch.totalUnits,
      units: [...units.values()],
      items: packages.map(p => ({ sequence: p.batchSequence, trackingCode: p.trackingCode, packageId: p.id, apartmentId: p.apartmentId, apartmentLabel: unitAddress(p.apartment), status: p.status })),
      notices,
      noticeSummary: { total: notices.length, pending: count(n => n.status === "PENDING"), sent: count(n => ["SENT", "DELIVERED"].includes(n.status)), failed: count(n => n.status === "FAILED" && !n.uncertain), uncertain: count(n => n.uncertain) },
    };
  }
}

export default new PackageBatchService();
