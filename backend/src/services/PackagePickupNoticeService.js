// Aviso de retirada (28/12/2026): quando o porteiro confirma a retirada (com código, QR ou
// sem código), os moradores e contatos da unidade recebem "Encomenda retirada" pelos
// mesmos canais do aviso de chegada (WhatsApp e/ou e-mail). Não leva código nenhum.
// O envio acontece depois da baixa, sem atrasar a tela do porteiro; cada envio fica no
// histórico de comunicações e falhas podem ser reenviadas por lá.
import crypto from "node:crypto";
import prisma from "../config/prisma.js";
import { unitAddress } from "../utils/unitAddress.js";
import CommunicationService from "./CommunicationService.js";
import TenantMessagingService from "./TenantMessagingService.js";
import PackageBatchService from "./PackageBatchService.js";

const oneLine = (v) => String(v ?? "").replace(/[\r\n]+/g, " ").trim();

export function formatPickupNotice({ channel, condominiumName, apartmentLabel, recipientName, withdrawnBy, deliveredAt, packageType }) {
  const quando = new Date(deliveredAt ?? Date.now()).toLocaleString("pt-BR", { timeZone: "America/Recife", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", " às");
  const quem = oneLine(withdrawnBy) || "pessoa identificada na portaria";
  const tipo = oneLine(packageType);
  if (channel === "WHATSAPP") {
    return [
      "✅ *Encomenda retirada*",
      [`*Condomínio:* ${oneLine(condominiumName)}`, `*Unidade:* ${oneLine(apartmentLabel)}`, recipientName ? `*Destinatário:* ${oneLine(recipientName)}` : null].filter(Boolean).join("\n"),
      `Sua encomenda${tipo ? ` (${tipo})` : ""} foi retirada na portaria por *${quem}* em ${quando}.`,
      "Se você não reconhece esta retirada, procure a portaria ou a administração.",
    ].join("\n\n");
  }
  return [
    oneLine(condominiumName), oneLine(apartmentLabel), `Olá, ${oneLine(recipientName) || "morador(a)"}.`,
    `Sua encomenda${tipo ? ` (${tipo})` : ""} foi retirada na portaria por ${quem} em ${quando}.`,
    "Se você não reconhece esta retirada, procure a portaria ou a administração.",
    "Aviso enviado pelo InfinityCondo.",
  ].join("\n");
}

export class PackagePickupNoticeService {
  constructor(db = prisma, communication = CommunicationService, messaging = TenantMessagingService, targets = PackageBatchService) {
    this.db = db; this.communication = communication; this.messaging = messaging; this.targets = targets;
  }

  // Cria os avisos e envia um a um. Nunca lança erro para quem chamou.
  async notify({ condominiumId, pkg, withdrawnBy, user }) {
    try {
      let whatsappEnabled = false;
      try { whatsappEnabled = (await this.messaging.operationalStatus(condominiumId))?.channel === "WHATSAPP"; } catch { whatsappEnabled = false; }
      const condo = await this.db.condominium.findUnique({ where: { id: condominiumId }, select: { name: true } });
      const apartment = pkg.apartment ?? await this.db.apartment.findUnique({ where: { id: pkg.apartmentId } });
      const label = unitAddress(apartment);
      const alvos = await this.targets.noticeTargets(this.db, condominiumId, pkg.apartmentId, whatsappEnabled);
      if (!alvos.length) return [];
      const dados = alvos.map((t) => ({
        deduplicationKey: crypto.createHash("sha256").update(JSON.stringify(["pickup", pkg.id, t.key, t.channel])).digest("hex"),
        condominiumId, recipientUserId: t.userId ?? null, channel: t.channel, status: "PENDING", recipient: t.recipient,
        subject: `${oneLine(condo?.name) || "Condomínio"}: encomenda retirada — ${label}`,
        templateCode: t.channel === "EMAIL" ? "PACKAGE_PICKUP_EMAIL" : "PACKAGE_PICKUP_WHATSAPP",
        contentSnapshot: formatPickupNotice({ channel: t.channel, condominiumName: condo?.name || "Condomínio", apartmentLabel: label, recipientName: t.name, withdrawnBy, deliveredAt: pkg.deliveredAt, packageType: pkg.type }),
        module: "PACKAGE_PICKUP", referenceId: pkg.id,
        metadata: { pickupNotice: true, dualChannelV1: true, event: "PACKAGE_PICKED_UP", apartmentId: pkg.apartmentId, apartmentLabel: label, recipientName: t.name, ...(t.residentId ? { residentId: t.residentId } : { contactId: t.contactId }) },
      }));
      await this.db.communicationLog.createMany({ data: dados, skipDuplicates: true });
      const logs = await this.db.communicationLog.findMany({ where: { condominiumId, module: "PACKAGE_PICKUP", referenceId: pkg.id, status: "PENDING", attemptCount: 0 }, select: { id: true } });
      for (const { id } of logs) {
        try { await this.communication.send(id, user); } catch { /* falha fica registrada no próprio aviso */ }
      }
      return logs;
    } catch {
      return [];
    }
  }

  // Dispara sem segurar a resposta da baixa.
  later(args) {
    setImmediate(() => { this.notify(args); });
  }
}

export default new PackagePickupNoticeService();
