import prisma from "../config/prisma.js";
import NotificationService from "./NotificationService.js";
import EmailProvider from "./providers/EmailProvider.js";

export async function notifyTicket(
  ticket,
  event,
  db = prisma,
  notifications = NotificationService,
  mail = EmailProvider,
) {
  const recipients = await db.user.findMany({
    where: {
      condominiumId: ticket.condominiumId,
      deletedAt: null,
      status: "ACTIVE",
      OR: [
        { id: ticket.openedByUserId },
        { role: { in: ["CONDOMINIUM_ADMIN", "MANAGER"] } },
      ],
    },
    select: { id: true, email: true, role: true },
  });
  const emails = new Set();
  const title =
    "SA-" + String(ticket.ticketNumber).padStart(5, "0") + " · " + event.action;
  const timeline = ticket.metadata?.timeline ?? [];
  const resolved = timeline.findLast((e) => e.action === "Resolvido");
  const when = (iso) =>
    new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Recife" });
  const message = [
    ticket.title,
    event.actor + " · " + when(event.at),
    resolved && event.action === "Finalizado"
      ? "Resolvido por " + resolved.actor + " · " + when(resolved.at)
      : "",
    ticket.resolution ? "Solução: " + ticket.resolution : "",
  ]
    .filter(Boolean)
    .join("\n");
  const tasks = recipients.map((u) => {
    const address =
      (u.id === ticket.openedByUserId
        ? ticket.metadata?.contact?.email
        : null) || u.email;
    if (address) emails.add(address.trim().toLowerCase());
    return notifications.createForUser(ticket.condominiumId, u.id, {
      title,
      message,
      type: "SUPPORT_TICKET",
      module: "SUPPORT",
      referenceId: ticket.id,
      priority: "NORMAL",
    });
  });
  for (const recipient of emails)
    tasks.push(mail.send({ recipient, subject: title, content: message }));
  const results = await Promise.allSettled(tasks);
  return {
    failed:
      !emails.size ||
      !recipients.length ||
      results.some((r) => r.status === "rejected"),
  };
}
