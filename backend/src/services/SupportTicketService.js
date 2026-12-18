import { billingDate, createCycleCharge, currentBillingSubscription } from "./SubscriptionBillingService.js";
import prisma from "../config/prisma.js";
import { ApiError } from "../utils/ApiError.js";

import { z } from "zod";
import { notifyTicket } from "./TicketDelivery.js";

export function ticketAccess(user){
 if(!user?.id || !user.condominiumId || !["CONDOMINIUM_ADMIN","MANAGER","DOORMAN"].includes(user.role))
  throw new ApiError("Canal exclusivo da gestão e da portaria.",403);
 return {condominiumId:user.condominiumId,...(user.role==="DOORMAN"?{openedByUserId:user.id}:{})};
}
export function ticketContact(input){
 const email=z.string().trim().max(254).email().safeParse(input?.email);
 const phone=String(input?.phone??"").replace(/[^0-9]/g,"").replace(/^55(?=.{10,11}$)/,"");
 if(!email.success||!/^\d{10,11}$/.test(phone)||/[^0-9+() .-]/.test(String(input?.phone??"")))throw new ApiError("Informe e-mail e telefone com DDD válidos.",422);
 return {email:email.data.toLowerCase(),phone};
}
const management=u=>["PLATFORM_OWNER","PLATFORM_ADMIN"].includes(u.role)&&!u.condominiumId;
const staff={deletedAt:null,status:"ACTIVE",loginEnabled:true,condominiumId:null,role:{in:["PLATFORM_SUPPORT","PLATFORM_ADMIN","PLATFORM_OWNER"]}};
const OPEN_STATUSES = ["OPEN", "IN_PROGRESS", "WAITING_CUSTOMER"];

function classify({ title = "", description = "", category = "" }) {
  const text = `${title} ${description} ${category}`.toLowerCase();
  const critical = ["sistema fora", "todos sem acesso", "indisponível", "indisponivel", "queda geral", "vazamento", "dados expostos"];
  const high = ["sem acesso", "não consigo entrar", "nao consigo entrar", "porteiro", "síndico", "sindico", "encomenda travada", "erro ao salvar"];
  const low = ["sugestão", "sugestao", "melhoria", "cor", "visual", "dúvida", "duvida"];
  const inferredCategory = category?.trim() || (
    /senha|login|acesso/.test(text) ? "ACESSO" :
    /encomenda|pacote/.test(text) ? "ENCOMENDAS" :
    /reserva|área comum|area comum/.test(text) ? "RESERVAS" :
    /finance|cobran|pix|boleto/.test(text) ? "FINANCEIRO" :
    /relat|pdf|excel/.test(text) ? "RELATORIOS" :
    "GERAL"
  );
  const priority = critical.some((term) => text.includes(term))
    ? "CRITICAL"
    : high.some((term) => text.includes(term))
      ? "HIGH"
      : low.some((term) => text.includes(term))
        ? "LOW"
        : "MEDIUM";
  return { category: inferredCategory, priority };
}

class SupportTicketService {
  isSchemaUnavailable(error) { return ["P2021", "P2022"].includes(error?.code); }

  async agents(user){
    if(!management(user))return [];
    return prisma.user.findMany({where:staff,select:{id:true,name:true},orderBy:{name:"asc"}});
  }
  async create(payload, user) {
    ticketAccess(user);
    const contact=ticketContact(payload);
    if (!user?.id || !user?.condominiumId) throw new ApiError("Usuário de condomínio inválido.", 403);
    const title = String(payload?.title ?? "").trim();
    const description = String(payload?.description ?? "").trim();
    if (title.length < 4) throw new ApiError("Informe um título com pelo menos 4 caracteres.", 400);
    if (description.length < 10) throw new ApiError("Descreva a solicitação com pelo menos 10 caracteres.", 400);
    const classification = classify({ title, description, category: payload?.category });
    if (classification.category === "PAGAMENTO_ANTECIPADO") throw new ApiError("Use Financeiro → Assinatura para solicitar antecipação.",422);
    const ticket=await prisma.supportTicket.create({
      data: {
        condominiumId: user.condominiumId,
        openedByUserId: user.id,
        title,
        description,
        category: classification.category,
        priority: classification.priority,
        metadata: { autoClassified: true, contact, timeline:[] },
      },
      include: { condominium: true, openedBy: { select: { id: true, name: true, email: true, role: true } } },
    });
    return ticket;
  }

  async listMine(user) {
    const scope=ticketAccess(user);
    if (!user?.condominiumId) throw new ApiError("Condomínio não identificado.", 403);
    return prisma.supportTicket.findMany({
      where: scope,
      orderBy: [{ openedAt: "desc" }],
      include: { assignedTo: { select: { id: true, name: true } } },
    });
  }

  async listPlatform(query = {}) {
    const where = {};
    if (query.status) where.status = query.status;
    if (query.priority) where.priority = query.priority;
    if (query.condominiumId) where.condominiumId = query.condominiumId;
    try {
      return await prisma.supportTicket.findMany({
        where,
        orderBy: [{ priority: "desc" }, { openedAt: "asc" }],
        include: {
          condominium: { select: { id: true, name: true, code: true, email: true, phone: true } },
          openedBy: { select: { id: true, name: true, email: true, role: true } },
          assignedTo: { select: { id: true, name: true } },
        },
      });
    } catch (error) {
      if (this.isSchemaUnavailable(error)) return [];
      throw error;
    }
  }

  async statistics() {
    try {
      const [total, open, critical, high, waiting, resolved] = await Promise.all([
        prisma.supportTicket.count(),
        prisma.supportTicket.count({ where: { status: { in: OPEN_STATUSES } } }),
        prisma.supportTicket.count({ where: { status: { in: OPEN_STATUSES }, priority: "CRITICAL" } }),
        prisma.supportTicket.count({ where: { status: { in: OPEN_STATUSES }, priority: "HIGH" } }),
        prisma.supportTicket.count({ where: { status: "WAITING_CUSTOMER" } }),
        prisma.supportTicket.count({ where: { status: { in: ["RESOLVED", "CLOSED"] } } }),
      ]);
      return { total, open, critical, high, waiting, resolved };
    } catch (error) {
      if (this.isSchemaUnavailable(error)) return { total:0, open:0, critical:0, high:0, waiting:0, resolved:0, schemaPending:true };
      throw error;
    }
  }

  async update(id, payload, platformUser) {
    const current = await prisma.supportTicket.findUnique({ where: { id } });
    if (!current) throw new ApiError("Solicitação de atendimento não encontrada.", 404);
    if (!platformUser?.id) throw new ApiError("Responsável da plataforma não identificado.", 401);

    const allowedStatuses = ["OPEN", "IN_PROGRESS", "WAITING_CUSTOMER", "RESOLVED", "CLOSED"];
    const allowedPriorities = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
    const data = {};

    if (payload.status) {
      const status = String(payload.status).trim().toUpperCase();
      if (!allowedStatuses.includes(status)) throw new ApiError("Status de atendimento inválido.", 400);
      data.status = status;
    }

    if (payload.priority) {
      const priority = String(payload.priority).trim().toUpperCase();
      if (!allowedPriorities.includes(priority)) throw new ApiError("Prioridade de atendimento inválida.", 400);
      data.priority = priority;
    }

    if (payload.category) {
      const category=String(payload.category).trim();
      if ((category==="PAGAMENTO_ANTECIPADO") !== (current.category==="PAGAMENTO_ANTECIPADO")) throw new ApiError("Categoria de antecipação não pode ser alterada.",422);
      data.category=category;
    }
    if (payload.assignToMe) data.assignedToUserId = platformUser.id;

    const now = new Date();
    const regular=current.category!=="PAGAMENTO_ANTECIPADO";
    const timeline=Array.isArray(current.metadata?.timeline)?current.metadata.timeline:[];
    let action="";
    if(regular){
      if(payload.viewed && (current.metadata?.viewedAt||!OPEN_STATUSES.includes(current.status)))return current;
      if(payload.viewed && Object.keys(payload).length!==1)throw new ApiError("Confirme a leitura separadamente.",422);
      if(payload.assignedToUserId&&payload.assignToMe)throw new ApiError("Escolha um único responsável.",422);
      if(payload.viewed)action="Visualizado";
      if(payload.assignedToUserId){
       if(!management(platformUser))throw new ApiError("Somente mestre ou administrador pode encaminhar.",403);
       if(!z.string().uuid().safeParse(payload.assignedToUserId).success)throw new ApiError("Colaborador inválido.",422);
       const agent=await prisma.user.findFirst({where:{...staff,id:payload.assignedToUserId},select:{id:true,name:true}});
       if(!agent)throw new ApiError("Colaborador indisponível.",422);
       if(!OPEN_STATUSES.includes(current.status))throw new ApiError("Atendimento já concluído.",409);
       data.assignedToUserId=agent.id;
       data.status="IN_PROGRESS";
       action="Encaminhado para "+agent.name;
      }
      if(payload.assignToMe){
        if(current.assignedToUserId&&current.assignedToUserId!==platformUser.id)throw new ApiError("Chamado já atribuído.",409);
        data.status="IN_PROGRESS";
        action="Assumido";
      }
      if(!management(platformUser)&&current.assignedToUserId&&current.assignedToUserId!==platformUser.id&&!payload.viewed)throw new ApiError("Chamado sob responsabilidade de outro colaborador.",403);
      if(data.status&&!OPEN_STATUSES.includes(current.status)&&!(current.status==="RESOLVED"&&data.status==="CLOSED"))throw new ApiError("Atendimento já concluído.",409);
      if(data.status==="IN_PROGRESS"&&!action){data.assignedToUserId ||=current.assignedToUserId||platformUser.id;action="Em atendimento"}
      if(data.status==="WAITING_CUSTOMER")action="Aguardando solicitante";
      if(data.status==="RESOLVED")action="Resolvido";
      if(data.status==="CLOSED")action="Finalizado";
      if(payload.resolution!==undefined&&data.status!=="RESOLVED")throw new ApiError("Registre a solução ao resolver.",422);
    }
    if (!current.firstResponseAt && (data.status === "IN_PROGRESS" || payload.assignToMe)) {
      data.firstResponseAt = now;
    }

    if (data.status === "RESOLVED") {
      const resolution = String(payload.resolution ?? "").trim();
      if (resolution.length < 5) {
        throw new ApiError("Descreva a solução aplicada com pelo menos 5 caracteres.", 400);
      }
      if (resolution.length > 2000) {
        throw new ApiError("A solução aplicada deve possuir no máximo 2000 caracteres.", 400);
      }
      data.resolution = resolution;
      data.resolvedAt = now;
      data.closedAt = null;
      if (!current.assignedToUserId) data.assignedToUserId = platformUser.id;
      if (!current.firstResponseAt) data.firstResponseAt = now;
    } else if (payload.resolution !== undefined) {
      data.resolution = String(payload.resolution ?? "").trim() || null;
    }

    if (data.status === "CLOSED") {
      if (current.status !== "RESOLVED" && !current.resolvedAt) {
        throw new ApiError("Resolva a solicitação antes de encerrá-la.", 409);
      }
      data.closedAt = now;
    }

    if (["OPEN", "IN_PROGRESS", "WAITING_CUSTOMER"].includes(data.status)) {
      data.resolvedAt = null;
      data.closedAt = null;
    }

    if (payload.approveAdvance === true) {
      if (!["PLATFORM_OWNER","PLATFORM_ADMIN"].includes(platformUser.role)) throw new ApiError("Aprovação reservada à gestão da plataforma.",403);
      if (data.status !== "RESOLVED" || current.category !== "PAGAMENTO_ANTECIPADO" || current.metadata?.kind !== "SUBSCRIPTION_ADVANCE") {
        throw new ApiError("Esta solicitação não possui uma antecipação vinculada ao ciclo.",422);
      }
      return prisma.$transaction(async tx=>{
        await tx.$queryRaw`SELECT id FROM "Condominium" WHERE id=${current.condominiumId}::uuid FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM "SupportTicket" WHERE id=${id}::uuid FOR UPDATE`;
        const ticket=await tx.supportTicket.findUnique({where:{id}});
        if (!ticket || !OPEN_STATUSES.includes(ticket.status) || ticket.metadata?.kind !== "SUBSCRIPTION_ADVANCE") throw new ApiError("Solicitação já tratada.",409);
        const subscription=await currentBillingSubscription(tx,current.condominiumId);
        if (!subscription || subscription.id !== ticket.metadata.subscriptionId ||
          billingDate(subscription).toISOString().slice(0,10) !== ticket.metadata.dueDate) {
          throw new ApiError("O ciclo da assinatura mudou. Confira se a cobrança já está disponível.",409);
        }
        const {charge}=await createCycleCharge(tx,subscription,billingDate(subscription),platformUser);
        return tx.supportTicket.update({where:{id},data:{...data,metadata:{...ticket.metadata,approvedChargeId:charge.id}}});
      });
    }

    if(action){
      const event={action,actor:platformUser.name,actorId:platformUser.id,at:now.toISOString()};
      data.metadata={...current.metadata,viewedAt:current.metadata?.viewedAt||event.at,timeline:[...timeline,event]};
    }
    const updated=await prisma.supportTicket.update({
      where: { id,updatedAt:current.updatedAt },
      data,
      include: {
        condominium: true,
        openedBy: { select: { id: true, name: true, email: true } },
        assignedTo: { select: { id: true, name: true } },
      },
    }).catch(e=>{if(e.code==="P2025")throw new ApiError("Atendimento atualizado por outra pessoa. Recarregue.",409);throw e});
    if(action) updated.delivery=await notifyTicket(updated,data.metadata.timeline.at(-1)).catch(()=>({failed:true}));
    return updated;
  }
}

export default new SupportTicketService();
