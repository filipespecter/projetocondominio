import BaseService from "./BaseService.js";
import AuditLogService from "./AuditLogService.js";
import operationalRecordRepository from "../repositories/OperationalRecordRepository.js";
import { ApiError } from "../utils/ApiError.js";
import { plantaoAberto } from "./DoormanDutyService.js";

class OperationalRecordService extends BaseService {
  constructor() {
    super(operationalRecordRepository);
  }

  normalizeDate(value) {
    const date = new Date(`${value}T00:00:00`);
    if (Number.isNaN(date.getTime())) throw new ApiError("Data inválida.", 400);
    date.setHours(0,0,0,0);
    return date;
  }

  calculate(previousReading, currentReading, consumption) {
    if (consumption !== undefined && consumption !== null && consumption !== "") {
      const n = Number(consumption);
      if (!Number.isFinite(n) || n < 0) throw new ApiError("Consumo inválido.", 400);
      return n;
    }
    if (previousReading === null || previousReading === undefined || previousReading === "" || currentReading === null || currentReading === undefined || currentReading === "") return null;
    const previous = Number(previousReading), current = Number(currentReading);
    if (!Number.isFinite(previous) || !Number.isFinite(current) || current < previous) throw new ApiError("A leitura atual não pode ser menor que a anterior.", 400);
    return current - previous;
  }

  async findAll(condominiumId, user = null) {
    if (!condominiumId) throw new ApiError("Condomínio não identificado.", 400);
    const rows = await operationalRecordRepository.findByCondominium(condominiumId);
    // 28/12/2026: o porteiro corrige só os próprios registros do plantão em aberto.
    if (user?.role !== "DOORMAN") return (rows ?? []).map((r) => ({ ...r, canEdit: true }));
    const inicio = await plantaoAberto(user);
    return (rows ?? []).map((r) => ({ ...r, canEdit: Boolean(inicio && r.createdByUserId === user.id && new Date(r.createdAt) >= inicio) }));
  }

  dados(data) {
    const previousReading = data.previousReading === null || data.previousReading === undefined || data.previousReading === "" ? null : Number(data.previousReading);
    const currentReading = data.currentReading === null || data.currentReading === undefined || data.currentReading === "" ? null : Number(data.currentReading);
    return {
      recordDate: this.normalizeDate(data.recordDate),
      recordTime: String(data.recordTime).trim(),
      responsibleName: String(data.responsibleName).trim(),
      previousReading,
      currentReading,
      consumption: this.calculate(previousReading, currentReading, data.consumption),
      wellStatus: String(data.wellStatus ?? "Desligado").trim(),
      notes: data.notes ? String(data.notes).trim() : null,
    };
  }

  // Porteiro: só os próprios registros do plantão em aberto (corrigir e, desde 30/12/2026, excluir).
  async garantirDoPlantao(before, user, acao) {
    if (user?.role !== "DOORMAN") return;
    const inicio = await plantaoAberto(user);
    if (!inicio || before.createdByUserId !== user.id || new Date(before.createdAt) < inicio) {
      throw new ApiError(`Você só pode ${acao} os seus registros do plantão em aberto. Para outros, fale com o síndico.`, 403);
    }
  }

  // 28/12/2026: correção. Síndico/gerente: qualquer registro. Porteiro: só os dele, no plantão aberto.
  async update(id, condominiumId, data, user, requestContext = null) {
    const before = await operationalRecordRepository.findById(id, condominiumId);
    if (!before) throw new ApiError("Registro operacional não encontrado.", 404);
    await this.garantirDoPlantao(before, user, "corrigir");
    const updated = await operationalRecordRepository.update({ id, condominiumId, deletedAt: null }, this.dados(data));
    await AuditLogService.logUpdate({ condominiumId, user, module: "OPERATIONAL_RECORD", referenceId: id, beforeData: before, afterData: updated, details: "Registro operacional COMPESA/Poço corrigido.", requestContext });
    return updated;
  }

  async create(condominiumId, data, user, requestContext=null) {
    if (!condominiumId) throw new ApiError("Condomínio não identificado.", 400);
    if (!user?.id) throw new ApiError("Usuário autenticado não identificado.", 401);
    const previousReading = data.previousReading === null || data.previousReading === undefined || data.previousReading === "" ? null : Number(data.previousReading);
    const currentReading = data.currentReading === null || data.currentReading === undefined || data.currentReading === "" ? null : Number(data.currentReading);
    const record = await operationalRecordRepository.createForCondominium(condominiumId, {
      recordDate: this.normalizeDate(data.recordDate),
      recordTime: String(data.recordTime).trim(),
      responsibleName: String(data.responsibleName).trim(),
      previousReading,
      currentReading,
      consumption: this.calculate(previousReading,currentReading,data.consumption),
      wellStatus: String(data.wellStatus ?? "Desligado").trim(),
      notes: data.notes ? String(data.notes).trim() : null,
      createdByUserId: user.id,
    });
    await AuditLogService.logCreate({ condominiumId, user, module:"OPERATIONAL_RECORD", referenceId:record.id, afterData:record, details:"Registro operacional COMPESA/Poço criado.", requestContext });
    return record;
  }

  async remove(id, condominiumId, user, requestContext=null) {
    const before = await operationalRecordRepository.findById(id, condominiumId);
    if (!before) throw new ApiError("Registro operacional não encontrado.",404);
    await this.garantirDoPlantao(before, user, "excluir");
    const ok = await operationalRecordRepository.softDelete(id, condominiumId);
    if (!ok) throw new ApiError("Não foi possível excluir o registro operacional.",409);
    await AuditLogService.logDelete({ condominiumId, user, module:"OPERATIONAL_RECORD", referenceId:id, beforeData:before, details:"Registro operacional removido.", requestContext });
    return true;
  }
}

export default new OperationalRecordService();
