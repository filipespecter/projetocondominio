import AdminAlertService from "./AdminAlertService.js";
import { validarAntecedencia } from "../utils/antecedencia.js";
import BaseService from "./BaseService.js";
import AuditLogService from "./AuditLogService.js";
import NotificationService from "./NotificationService.js";
import CommunicationTriggerService from "./CommunicationTriggerService.js";

import reservationRepository from "../repositories/ReservationRepository.js";
import commonAreaRepository from "../repositories/CommonAreaRepository.js";
import residentRepository from "../repositories/ResidentRepository.js";
import apartmentRepository from "../repositories/ApartmentRepository.js";

import { ApiError } from "../utils/ApiError.js";

const MAX_RESIDENT_ADVANCE_DAYS = 180;

class ReservationService extends BaseService {
  constructor() {
    super(reservationRepository);
  }

  /**
   * Status reconhecidos pelo schema.
   */
  validateStatus(status) {
    const allowedStatuses = [
      "PENDING",
      "APPROVED",
      "DENIED",
      "CANCELED",
      "COMPLETED",
    ];

    const normalizedStatus =
      String(status ?? "")
        .trim()
        .toUpperCase();

    if (
      !allowedStatuses.includes(
        normalizedStatus
      )
    ) {
      throw new ApiError(
        "Status de reserva inválido.",
        400
      );
    }

    return normalizedStatus;
  }

  /**
   * Valida um horário no formato HH:mm.
   */
  validateTime(time, fieldName) {
    if (!time) {
      throw new ApiError(
        `${fieldName} é obrigatório.`,
        400
      );
    }

    const normalizedTime = String(time).trim();

    const timePattern =
      /^([01]\d|2[0-3]):([0-5]\d)$/;

    if (!timePattern.test(normalizedTime)) {
      throw new ApiError(
        `${fieldName} deve estar no formato HH:mm.`,
        400
      );
    }

    return normalizedTime;
  }

  /**
   * Valida o intervalo de horário.
   */
  validateTimeRange(startTime, endTime) {
    const normalizedStartTime =
      this.validateTime(
        startTime,
        "O horário inicial"
      );

    const normalizedEndTime =
      this.validateTime(
        endTime,
        "O horário final"
      );

    if (
      normalizedStartTime >=
      normalizedEndTime
    ) {
      throw new ApiError(
        "O horário final deve ser posterior ao horário inicial.",
        400
      );
    }

    return {
      startTime: normalizedStartTime,
      endTime: normalizedEndTime,
    };
  }

  validateFutureSlot(date, startTime) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit",
      day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(new Date()).map(({ type, value }) => [type, value]));
    const today = `${parts.year}-${parts.month}-${parts.day}`;
    const requested = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
    if (requested < today || (requested === today && startTime <= `${parts.hour}:${parts.minute}`)) {
      throw new ApiError("A reserva deve começar após o momento atual.", 400);
    }
  }

  hasReservationEnded(reservation) {
    const date = new Date(reservation.reservationDate).toISOString().slice(0, 10);
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit",
      day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(new Date()).map(({ type, value }) => [type, value]));
    const today = `${parts.year}-${parts.month}-${parts.day}`;
    return date < today || (date === today && reservation.endTime <= `${parts.hour}:${parts.minute}`);
  }

  /**
   * Converte a data informada para o padrão
   * utilizado pelo campo Date do Prisma.
   */
  normalizeReservationDate(value) {
    if (!value) {
      throw new ApiError(
        "A data da reserva é obrigatória.",
        400
      );
    }

    // Sempre em UTC (meia-noite), independente do fuso do servidor.
    if (value instanceof Date) {
      if (Number.isNaN(value.getTime())) {
        throw new ApiError(
          "Data da reserva inválida.",
          400
        );
      }

      return new Date(
        Date.UTC(
          value.getUTCFullYear(),
          value.getUTCMonth(),
          value.getUTCDate()
        )
      );
    }

    const match =
      /^(\d{4})-(\d{2})-(\d{2})/.exec(
        String(value).trim()
      );

    const reservationDate = match
      ? new Date(
          Date.UTC(
            Number(match[1]),
            Number(match[2]) - 1,
            Number(match[3])
          )
        )
      : null;

    // Recusa datas inexistentes (ex.: 31/02), que o JavaScript
    // "empurraria" para o mês seguinte.
    if (
      !reservationDate ||
      reservationDate.getUTCFullYear() !== Number(match[1]) ||
      reservationDate.getUTCMonth() !== Number(match[2]) - 1 ||
      reservationDate.getUTCDate() !== Number(match[3])
    ) {
      throw new ApiError(
        "Data da reserva inválida.",
        400
      );
    }

    return reservationDate;
  }

  /**
   * Antecedência máxima para o morador solicitar uma reserva.
   */
  validateResidentAdvance(date, authenticatedUser) {
    if (authenticatedUser?.role !== "RESIDENT") {
      return;
    }

    const limite = new Date();
    limite.setUTCHours(0, 0, 0, 0);
    limite.setUTCDate(
      limite.getUTCDate() + MAX_RESIDENT_ADVANCE_DAYS
    );

    if (date > limite) {
      throw new ApiError(
        `A reserva pode ser solicitada com até ${MAX_RESIDENT_ADVANCE_DAYS} dias de antecedência.`,
        400
      );
    }
  }

  /**
   * Converte violações das regras do banco (pedidos simultâneos)
   * em mensagens claras, em vez de "Erro interno do servidor".
   */
  async persistWithConstraints(operation) {
    try {
      return await operation();
    } catch (error) {
      const texto = [
        error?.message,
        error?.code,
        JSON.stringify(error?.meta ?? {}),
        error?.cause?.message,
        error?.cause?.code,
      ]
        .filter(Boolean)
        .join(" ");

      if (
        texto.includes("Reservation_one_active_per_user_day") ||
        (texto.includes("P2002") && texto.includes("requestedByUserId"))
      ) {
        throw new ApiError(
          "O morador já possui uma reserva pendente ou aprovada nesta data.",
          409
        );
      }

      if (
        texto.includes("Reservation_no_active_overlap") ||
        texto.includes("23P01")
      ) {
        throw new ApiError(
          "Este horário acabou de ser reservado. Escolha outro horário.",
          409
        );
      }

      throw error;
    }
  }

  /**
   * Valida a quantidade de convidados.
   */
  normalizeGuestsCount(guestsCount) {
    if (
      guestsCount === undefined ||
      guestsCount === null ||
      guestsCount === ""
    ) {
      return null;
    }

    const normalizedGuestsCount =
      Number(guestsCount);

    if (
      !Number.isInteger(
        normalizedGuestsCount
      ) ||
      normalizedGuestsCount < 0
    ) {
      throw new ApiError(
        "A quantidade de convidados deve ser um número inteiro igual ou maior que zero.",
        400
      );
    }

    return normalizedGuestsCount;
  }

  /**
   * Normaliza texto opcional.
   */
  normalizeOptionalText(value) {
    if (
      value === undefined ||
      value === null ||
      String(value).trim() === ""
    ) {
      return null;
    }

    return String(value).trim();
  }

  /**
   * Busca uma reserva pelo ID.
   */
  async findById(id, condominiumId) {
    const reservation =
      await reservationRepository.findById(
        id,
        condominiumId
      );

    if (!reservation) {
      throw new ApiError(
        "Reserva não encontrada.",
        404
      );
    }

    return reservation;
  }

  /**
   * Lista todas as reservas do condomínio.
   */
  async findAll(condominiumId) {
    if (!condominiumId) {
      throw new ApiError(
        "Condomínio não identificado.",
        400
      );
    }

    return reservationRepository
      .findByCondominium(
        condominiumId
      );
  }

  /**
   * Lista reservas por status.
   */
  async findByStatus(
    condominiumId,
    status
  ) {
    const normalizedStatus =
      this.validateStatus(status);

    return reservationRepository
      .findByStatus(
        condominiumId,
        normalizedStatus
      );
  }

  /**
   * Lista reservas de um apartamento.
   */
  async findByApartment(
    apartmentId,
    condominiumId
  ) {
    const apartment =
      await apartmentRepository.findById(
        apartmentId,
        condominiumId
      );

    if (!apartment) {
      throw new ApiError(
        "Apartamento não encontrado.",
        404
      );
    }

    return reservationRepository
      .findByApartment(
        apartmentId,
        condominiumId
      );
  }

  /**
   * Lista as reservas solicitadas por um usuário.
   */
  async findByUser(
    requestedByUserId,
    condominiumId
  ) {
    if (!requestedByUserId) {
      throw new ApiError(
        "Usuário não identificado.",
        400
      );
    }

    return reservationRepository
      .findByRequestedUser(
        requestedByUserId,
        condominiumId
      );
  }

  /**
   * Confere se a área comum existe, está ativa
   * e pertence ao condomínio.
   */
  async validateCommonArea(
    commonAreaId,
    condominiumId
  ) {
    if (!commonAreaId) {
      throw new ApiError(
        "A área comum é obrigatória.",
        400
      );
    }

    const commonArea =
      await commonAreaRepository.findById(
        commonAreaId,
        condominiumId
      );

    if (!commonArea) {
      throw new ApiError(
        "Área comum não encontrada.",
        404
      );
    }

    if (!commonArea.active) {
      throw new ApiError(
        "Esta área comum está desativada.",
        400
      );
    }

    return commonArea;
  }

  /**
   * Confere o perfil de morador do usuário.
   */
  async validateResident(
    requestedByUserId,
    condominiumId
  ) {
    const resident =
      await residentRepository.findByUserId(
        requestedByUserId,
        condominiumId
      );

    if (!resident) {
      throw new ApiError(
        "Perfil de morador não encontrado.",
        404
      );
    }

    if (!resident.canReserve) {
      throw new ApiError(
        "Este morador não possui permissão para realizar reservas.",
        403
      );
    }

    return resident;
  }

  /**
   * Confere se o horário solicitado está dentro
   * do funcionamento da área comum.
   */
  validateCommonAreaHours(
    commonArea,
    startTime,
    endTime
  ) {
    if (
      commonArea.openingTime &&
      startTime < commonArea.openingTime
    ) {
      throw new ApiError(
        `A área comum abre às ${commonArea.openingTime}.`,
        400
      );
    }

    if (
      commonArea.closingTime &&
      endTime > commonArea.closingTime
    ) {
      throw new ApiError(
        `A área comum fecha às ${commonArea.closingTime}.`,
        400
      );
    }
  }

  /**
   * Confere a capacidade da área comum.
   */
  validateCapacity(
    commonArea,
    guestsCount
  ) {
    if (
      commonArea.capacity !== null &&
      commonArea.capacity !== undefined &&
      guestsCount !== null &&
      guestsCount > commonArea.capacity
    ) {
      throw new ApiError(
        `A quantidade de convidados ultrapassa a capacidade máxima de ${commonArea.capacity} pessoa(s).`,
        400
      );
    }
  }

  /**
   * Confere conflito de horário.
   */
  async validateConflict({
    condominiumId,
    commonAreaId,
    reservationDate,
    startTime,
    endTime,
    ignoredReservationId = null,
  }) {
    const conflict =
      await reservationRepository.findConflict({
        condominiumId,
        commonAreaId,
        reservationDate,
        startTime,
        endTime,
        ignoredReservationId,
      });

    if (conflict) {
      throw new ApiError(
        "Já existe uma reserva pendente ou aprovada para esta área neste horário.",
        409
      );
    }
  }

  /**
   * Confere a regra atual do InfinityCondo:
   * uma reserva ativa por usuário por dia.
   */
  async validateDailyLimit({
    requestedByUserId,
    condominiumId,
    reservationDate,
    ignoredReservationId = null,
  }) {
    const existingReservation =
      await reservationRepository
        .findActiveByUserAndDate(
          requestedByUserId,
          condominiumId,
          reservationDate,
          ignoredReservationId
        );

    if (existingReservation) {
      throw new ApiError(
        "O morador já possui uma reserva pendente ou aprovada nesta data.",
        409
      );
    }
  }

  /**
   * Cria uma solicitação de reserva.
   *
   * O requestedByUserId deve vir do usuário
   * autenticado, e não livremente do frontend.
   */
  async create(
    condominiumId,
    data,
    authenticatedUser,
    requestContext = null
  ) {
    if (!condominiumId) {
      throw new ApiError(
        "Condomínio não identificado.",
        400
      );
    }

    if (!authenticatedUser?.id) {
      throw new ApiError(
        "Usuário autenticado não identificado.",
        401
      );
    }

    const commonArea =
      await this.validateCommonArea(
        data.commonAreaId,
        condominiumId
      );

    const resident =
      await this.validateResident(
        authenticatedUser.id,
        condominiumId
      );

    const reservationDate =
      this.normalizeReservationDate(
        data.reservationDate
      );

    const {
      startTime,
      endTime,
    } = this.validateTimeRange(
      data.startTime,
      data.endTime
    );

    this.validateFutureSlot(reservationDate, startTime);

    this.validateResidentAdvance(reservationDate, authenticatedUser);

    await validarAntecedencia({
      condominiumId,
      user: authenticatedUser,
      date: reservationDate,
      hora: startTime,
      oQue: "reservar áreas comuns",
    });

    const guestsCount =
      this.normalizeGuestsCount(
        data.guestsCount
      );

    this.validateCommonAreaHours(
      commonArea,
      startTime,
      endTime
    );

    this.validateCapacity(
      commonArea,
      guestsCount
    );

    await this.validateDailyLimit({
      requestedByUserId:
        authenticatedUser.id,
      condominiumId,
      reservationDate,
    });

    await this.validateConflict({
      condominiumId,
      commonAreaId:
        commonArea.id,
      reservationDate,
      startTime,
      endTime,
    });

    const reservation =
      await this.persistWithConstraints(() =>
        reservationRepository
        .createForCondominium(
          condominiumId,
          {
            commonAreaId:
              commonArea.id,

            apartmentId:
              resident.apartmentId,

            requestedByUserId:
              authenticatedUser.id,

            reservationDate,
            startTime,
            endTime,
            guestsCount,

            purpose:
              this.normalizeOptionalText(
                data.purpose
              ),

            notes:
              this.normalizeOptionalText(
                data.notes
              ),
          }
        )
      );

    await AuditLogService.logCreate({
      condominiumId,
      user: authenticatedUser,
      module: "RESERVATION",
      referenceId: reservation.id,
      afterData: reservation,
      details:
        "Solicitação de reserva criada.",
      requestContext,
    });

    AdminAlertService.enviar(condominiumId, "reservaCriada", {
      titulo: "Nova reserva de área comum",
      linhas: [
        ["Área", commonArea.name],
        ["Data", `${reservationDate.toLocaleDateString("pt-BR", { timeZone: "UTC" })} das ${startTime} às ${endTime}`],
        ["Morador", authenticatedUser.name],
        ["Unidade", resident.apartment ? `${resident.apartment.block} - ${resident.apartment.number}` : ""],
        ["Convidados", guestsCount ? String(guestsCount) : ""],
        ["Finalidade", this.normalizeOptionalText(data.purpose) ?? ""],
      ],
    });

    return reservation;
  }

  /**
   * Administração cria uma reserva em nome de
   * um morador real do condomínio.
   */
  async createAdministrative(
    condominiumId,
    data,
    authenticatedUser,
    requestContext = null
  ) {
    if (!condominiumId) {
      throw new ApiError(
        "Condomínio não identificado.",
        400
      );
    }

    const resident =
      await residentRepository
        .findByUserId(
          data.requestedByUserId,
          condominiumId
        );

    if (
      !resident ||
      resident.user?.status !==
        "ACTIVE"
    ) {
      throw new ApiError(
        "Morador ativo não encontrado.",
        404
      );
    }

    if (!resident.canReserve) {
      throw new ApiError(
        "Este morador não possui permissão para realizar reservas.",
        403
      );
    }

    const commonArea =
      await this.validateCommonArea(
        data.commonAreaId,
        condominiumId
      );

    const reservationDate =
      this.normalizeReservationDate(
        data.reservationDate
      );

    const {
      startTime,
      endTime,
    } = this.validateTimeRange(
      data.startTime,
      data.endTime
    );

    this.validateFutureSlot(reservationDate, startTime);

    const guestsCount =
      this.normalizeGuestsCount(
        data.guestsCount
      );

    this.validateCommonAreaHours(
      commonArea,
      startTime,
      endTime
    );

    this.validateCapacity(
      commonArea,
      guestsCount
    );

    await this.validateDailyLimit({
      requestedByUserId:
        data.requestedByUserId,
      condominiumId,
      reservationDate,
    });

    await this.validateConflict({
      condominiumId,
      commonAreaId:
        commonArea.id,
      reservationDate,
      startTime,
      endTime,
    });

    let reservation =
      await this.persistWithConstraints(() =>
        reservationRepository
        .createForCondominium(
          condominiumId,
          {
            commonAreaId:
              commonArea.id,
            apartmentId:
              resident.apartmentId,
            requestedByUserId:
              data.requestedByUserId,
            reservationDate,
            startTime,
            endTime,
            guestsCount,
            purpose:
              this.normalizeOptionalText(
                data.purpose
              ),
            notes:
              this.normalizeOptionalText(
                data.notes
              ),
          }
        )
      );

    await AuditLogService.logCreate({
      condominiumId,
      user:
        authenticatedUser,
      module:
        "RESERVATION",
      referenceId:
        reservation.id,
      afterData:
        reservation,
      details:
        "Reserva criada pela administração em nome de morador.",
      requestContext,
    });

    if (
      data.initialStatus ===
      "APPROVED"
    ) {
      reservation =
        await this.approve(
          reservation.id,
          condominiumId,
          authenticatedUser,
          "Reserva criada e aprovada pela administração.",
          requestContext
        );
    }

    return reservation;
  }

  /**
   * Atualiza uma reserva pendente.
   */
  async update(
    id,
    condominiumId,
    data,
    authenticatedUser,
    requestContext = null
  ) {
    const before =
      await this.findById(
        id,
        condominiumId
      );

    if (before.status !== "PENDING") {
      throw new ApiError(
        "Somente reservas pendentes podem ser editadas.",
        409
      );
    }

    if (
      authenticatedUser?.role ===
        "RESIDENT" &&
      before.requestedByUserId !==
        authenticatedUser.id
    ) {
      throw new ApiError(
        "Você não possui permissão para alterar esta reserva.",
        403
      );
    }

    const updateData = {
      ...data,
    };

    delete updateData.apartmentId;
    delete updateData.requestedByUserId;
    delete updateData.condominiumId;
    delete updateData.status;
    delete updateData.reviewedByUserId;
    delete updateData.reviewReason;
    delete updateData.reviewedAt;
    delete updateData.canceledAt;
    delete updateData.createdAt;
    delete updateData.updatedAt;
    delete updateData.deletedAt;

    const commonAreaId =
      updateData.commonAreaId ??
      before.commonAreaId;

    const commonArea =
      await this.validateCommonArea(
        commonAreaId,
        condominiumId
      );

    const reservationDate =
      updateData.reservationDate !==
      undefined
        ? this.normalizeReservationDate(
            updateData.reservationDate
          )
        : before.reservationDate;

    const {
      startTime,
      endTime,
    } = this.validateTimeRange(
      updateData.startTime ??
        before.startTime,
      updateData.endTime ??
        before.endTime
    );

    if (updateData.reservationDate !== undefined || updateData.startTime !== undefined) {
      this.validateFutureSlot(reservationDate, startTime);
      this.validateResidentAdvance(reservationDate, authenticatedUser);
    }

    const guestsCount =
      updateData.guestsCount !==
      undefined
        ? this.normalizeGuestsCount(
            updateData.guestsCount
          )
        : before.guestsCount;

    this.validateCommonAreaHours(
      commonArea,
      startTime,
      endTime
    );

    this.validateCapacity(
      commonArea,
      guestsCount
    );

    await this.validateDailyLimit({
      requestedByUserId:
        before.requestedByUserId,
      condominiumId,
      reservationDate,
      ignoredReservationId: id,
    });

    await this.validateConflict({
      condominiumId,
      commonAreaId,
      reservationDate,
      startTime,
      endTime,
      ignoredReservationId: id,
    });

    const updated =
      await this.persistWithConstraints(() =>
        reservationRepository
        .updateById(
          id,
          condominiumId,
          {
            commonAreaId,
            reservationDate,
            startTime,
            endTime,
            guestsCount,
            purpose:
              updateData.purpose !==
              undefined
                ? this.normalizeOptionalText(
                    updateData.purpose
                  )
                : before.purpose,
            notes:
              updateData.notes !==
              undefined
                ? this.normalizeOptionalText(
                    updateData.notes
                  )
                : before.notes,
          }
        )
      );

    if (!updated) {
      throw new ApiError(
        "Reserva não encontrada.",
        404
      );
    }

    await AuditLogService.logUpdate({
      condominiumId,
      user: authenticatedUser,
      module: "RESERVATION",
      referenceId: id,
      beforeData: before,
      afterData: updated,
      details:
        "Solicitação de reserva atualizada.",
      requestContext,
    });

    return updated;
  }

  /**
   * Aprova uma reserva.
   */
  async approve(
    id,
    condominiumId,
    authenticatedUser,
    reviewReason = null,
    requestContext = null
  ) {
    if (!authenticatedUser?.id) {
      throw new ApiError(
        "Usuário responsável pela análise não identificado.",
        401
      );
    }

    const before =
      await this.findById(
        id,
        condominiumId
      );

    if (before.status !== "PENDING") {
      throw new ApiError(
        "Somente reservas pendentes podem ser aprovadas.",
        409
      );
    }

    await this.validateConflict({
      condominiumId,
      commonAreaId:
        before.commonAreaId,
      reservationDate:
        before.reservationDate,
      startTime:
        before.startTime,
      endTime:
        before.endTime,
      ignoredReservationId: id,
    });

    const reservation =
      await reservationRepository.approve(
        id,
        condominiumId,
        authenticatedUser.id,
        this.normalizeOptionalText(
          reviewReason
        )
      );

    if (!reservation) {
      throw new ApiError(
        "Reserva não encontrada.",
        404
      );
    }

    await NotificationService
      .notifyReservationStatus({
        condominiumId,
        recipientUserId:
          before.requestedByUserId,
        reservationId: id,
        status: "APPROVED",
      });

    await CommunicationTriggerService
      .notifyReservationStatus({
        condominiumId,
        userId:
          before.requestedByUserId,
        reservationId: id,
        status: "APPROVED",
        requestId:
          requestContext
            ?.requestId ??
          null,
      });

    await AuditLogService
      .logStatusChange({
        condominiumId,
        user: authenticatedUser,
        module: "RESERVATION",
        referenceId: id,
        previousStatus:
          before.status,
        newStatus:
          reservation.status,
        details:
          "Reserva aprovada.",
        requestContext,
      });

    return reservation;
  }

  /**
   * Rejeita uma reserva.
   */
  async reject(
    id,
    condominiumId,
    reviewReason,
    authenticatedUser,
    requestContext = null
  ) {
    const before =
      await this.findById(
        id,
        condominiumId
      );

    if (before.status !== "PENDING") {
      throw new ApiError(
        "Somente reservas pendentes podem ser rejeitadas.",
        409
      );
    }

    const normalizedReviewReason =
      this.normalizeOptionalText(
        reviewReason
      );

    if (!normalizedReviewReason) {
      throw new ApiError(
        "O motivo da rejeição é obrigatório.",
        400
      );
    }

    if (!authenticatedUser?.id) {
      throw new ApiError(
        "Usuário responsável pela análise não identificado.",
        401
      );
    }

    const reservation =
      await reservationRepository.reject(
        id,
        condominiumId,
        authenticatedUser.id,
        normalizedReviewReason
      );

    if (!reservation) {
      throw new ApiError(
        "Reserva não encontrada.",
        404
      );
    }

    await NotificationService
      .notifyReservationStatus({
        condominiumId,
        recipientUserId:
          before.requestedByUserId,
        reservationId: id,
        status: "REJECTED",
      });

    await CommunicationTriggerService
      .notifyReservationStatus({
        condominiumId,
        userId:
          before.requestedByUserId,
        reservationId: id,
        status: "REJECTED",
        requestId:
          requestContext
            ?.requestId ??
          null,
      });

    await AuditLogService
      .logStatusChange({
        condominiumId,
        user: authenticatedUser,
        module: "RESERVATION",
        referenceId: id,
        previousStatus:
          before.status,
        newStatus:
          reservation.status,
        details:
          "Reserva rejeitada.",
        requestContext,
      });

    return reservation;
  }

  /**
   * Reabre uma reserva rejeitada/cancelada.
   * Apenas a administração chama esta regra.
   */
  async reopen(
    id,
    condominiumId,
    authenticatedUser,
    requestContext = null
  ) {
    const before =
      await this.findById(
        id,
        condominiumId
      );

    if (
      ![
        "DENIED",
        "CANCELED",
      ].includes(
        before.status
      )
    ) {
      throw new ApiError(
        "Somente reservas rejeitadas ou canceladas podem ser reabertas.",
        409
      );
    }

    const reservationDate =
      this.normalizeReservationDate(
        before.reservationDate
      );

    await this.validateDailyLimit({
      requestedByUserId:
        before.requestedByUserId,
      condominiumId,
      reservationDate,
      ignoredReservationId:
        id,
    });

    await this.validateConflict({
      condominiumId,
      commonAreaId:
        before.commonAreaId,
      reservationDate,
      startTime:
        before.startTime,
      endTime:
        before.endTime,
      ignoredReservationId:
        id,
    });

    const reservation =
      await this.persistWithConstraints(() =>
        reservationRepository
        .reopen(
          id,
          condominiumId
        )
      );

    if (!reservation) {
      throw new ApiError(
        "Não foi possível reabrir a reserva.",
        409
      );
    }

    await NotificationService
      .notifyReservationStatus({
        condominiumId,
        recipientUserId:
          before.requestedByUserId,
        reservationId:
          id,
        status:
          "PENDING",
      });

    await AuditLogService
      .logStatusChange({
        condominiumId,
        user:
          authenticatedUser,
        module:
          "RESERVATION",
        referenceId:
          id,
        previousStatus:
          before.status,
        newStatus:
          "PENDING",
        details:
          "Reserva reaberta pela administração.",
        requestContext,
      });

    return reservation;
  }

  /**
   * Cancela uma reserva.
   */
  async cancel(
    id,
    condominiumId,
    authenticatedUser,
    requestContext = null
  ) {
    const before =
      await this.findById(
        id,
        condominiumId
      );

    if (
      ![
        "PENDING",
        "APPROVED",
      ].includes(before.status)
    ) {
      throw new ApiError(
        "Esta reserva não pode mais ser cancelada.",
        409
      );
    }

    if (
      authenticatedUser?.role ===
        "RESIDENT" &&
      before.requestedByUserId !==
        authenticatedUser.id
    ) {
      throw new ApiError(
        "Você não possui permissão para cancelar esta reserva.",
        403
      );
    }

    if (
      authenticatedUser?.role ===
        "RESIDENT" &&
      this.hasReservationEnded(before)
    ) {
      throw new ApiError(
        "Esta reserva já aconteceu e não pode mais ser cancelada.",
        409
      );
    }

    const reservation =
      await reservationRepository.cancel(
        id,
        condominiumId
      );

    if (!reservation) {
      throw new ApiError(
        "Reserva não encontrada.",
        404
      );
    }

    if (authenticatedUser?.role === "RESIDENT") {
      AdminAlertService.enviar(condominiumId, "reservaCancelada", {
        titulo: "Reserva cancelada pelo morador",
        linhas: [
          ["Área", before.commonArea?.name ?? ""],
          ["Data", `${new Date(before.reservationDate).toLocaleDateString("pt-BR", { timeZone: "UTC" })} das ${before.startTime} às ${before.endTime}`],
          ["Morador", authenticatedUser.name],
        ],
      });
    }

    await NotificationService
      .notifyReservationStatus({
        condominiumId,
        recipientUserId:
          before.requestedByUserId,
        reservationId: id,
        status: "CANCELED",
      });

    await CommunicationTriggerService
      .notifyReservationStatus({
        condominiumId,
        userId:
          before.requestedByUserId,
        reservationId: id,
        status: "CANCELED",
        requestId:
          requestContext
            ?.requestId ??
          null,
      });

    await AuditLogService
      .logStatusChange({
        condominiumId,
        user: authenticatedUser,
        module: "RESERVATION",
        referenceId: id,
        previousStatus:
          before.status,
        newStatus:
          reservation.status,
        details:
          "Reserva cancelada.",
        requestContext,
      });

    return reservation;
  }

  /**
   * Marca uma reserva aprovada como concluída.
   */
  async complete(
    id,
    condominiumId,
    authenticatedUser,
    requestContext = null
  ) {
    const before =
      await this.findById(
        id,
        condominiumId
      );

    if (before.status !== "APPROVED") {
      throw new ApiError(
        "Somente reservas aprovadas podem ser concluídas.",
        409
      );
    }

    const reservation =
      await reservationRepository.complete(
        id,
        condominiumId
      );

    if (!reservation) {
      throw new ApiError(
        "Reserva não encontrada.",
        404
      );
    }

    await NotificationService
      .notifyReservationStatus({
        condominiumId,
        recipientUserId:
          before.requestedByUserId,
        reservationId: id,
        status: "COMPLETED",
      });

    await CommunicationTriggerService
      .notifyReservationStatus({
        condominiumId,
        userId:
          before.requestedByUserId,
        reservationId: id,
        status: "COMPLETED",
        requestId:
          requestContext
            ?.requestId ??
          null,
      });

    await AuditLogService
      .logStatusChange({
        condominiumId,
        user: authenticatedUser,
        module: "RESERVATION",
        referenceId: id,
        previousStatus:
          before.status,
        newStatus:
          reservation.status,
        details:
          "Reserva concluída.",
        requestContext,
      });

    return reservation;
  }

  /**
   * Exclusão lógica.
   */
  async remove(
    id,
    condominiumId,
    authenticatedUser,
    requestContext = null
  ) {
    const before =
      await this.findById(
        id,
        condominiumId
      );

    if (
      ![
        "DENIED",
        "CANCELED",
        "COMPLETED",
      ].includes(before.status) &&
      !this.hasReservationEnded(before)
    ) {
      throw new ApiError(
        "Somente reservas rejeitadas, canceladas, concluídas ou com data passada podem ser removidas.",
        409
      );
    }

    const deleted =
      await reservationRepository.softDelete(
        id,
        condominiumId
      );

    if (!deleted) {
      throw new ApiError(
        "Não foi possível remover a reserva.",
        400
      );
    }

    await AuditLogService.logDelete({
      condominiumId,
      user: authenticatedUser,
      module: "RESERVATION",
      referenceId: id,
      beforeData: before,
      details:
        "Reserva removida logicamente.",
      requestContext,
    });

    return {
      message:
        "Reserva removida com sucesso.",
    };
  }

  /**
   * Estatísticas para dashboard e BI.
   */
  async statistics(condominiumId) {
    if (!condominiumId) {
      throw new ApiError(
        "Condomínio não identificado.",
        400
      );
    }

    const [
      total,
      pending,
      approved,
      rejected,
      canceled,
      completed,
    ] = await Promise.all([
      reservationRepository
        .countByCondominium(
          condominiumId
        ),

      reservationRepository
        .countByStatus(
          condominiumId,
          "PENDING"
        ),

      reservationRepository
        .countByStatus(
          condominiumId,
          "APPROVED"
        ),

      reservationRepository
        .countByStatus(
          condominiumId,
          "DENIED"
        ),

      reservationRepository
        .countByStatus(
          condominiumId,
          "CANCELED"
        ),

      reservationRepository
        .countByStatus(
          condominiumId,
          "COMPLETED"
        ),
    ]);

    return {
      total,
      pending,
      approved,
      rejected,
      canceled,
      completed,
    };
  }
}

export default new ReservationService();
