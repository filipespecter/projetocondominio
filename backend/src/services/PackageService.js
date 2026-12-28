import prisma from "../config/prisma.js";
import PackageCredentialService from "./PackageCredentialService.js";
import BaseService from "./BaseService.js";
import AuditLogService from "./AuditLogService.js";
import AdminAlertService from "./AdminAlertService.js";
import NotificationService from "./NotificationService.js";

import packageRepository from "../repositories/PackageRepository.js";
import apartmentRepository from "../repositories/ApartmentRepository.js";
import residentRepository from "../repositories/ResidentRepository.js";

import { ApiError } from "../utils/ApiError.js";
import PickupCredential from "../utils/PickupCredential.js";
import { unitAddress } from "../utils/unitAddress.js";
import PackagePickupNoticeService from "./PackagePickupNoticeService.js";
import { saveImageDataUrl, imageAsDataUrl } from "../utils/imageUpload.js";

class PackageService extends BaseService {
  constructor() {
    super(packageRepository);
  }

  /**
   * Status existentes no schema.
   */
  validateStatus(status) {
    const allowedStatuses = [
      "EXPECTED",
      "RECEIVED",
      "DELIVERED",
      "CANCELED",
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
        "Status de encomenda inválido.",
        400
      );
    }

    return normalizedStatus;
  }

  /**
   * Normaliza uma data opcional.
   */
  normalizeOptionalDate(value, fieldName) {
    if (
      value === undefined ||
      value === null ||
      value === ""
    ) {
      return null;
    }

    const date =
      value instanceof Date
        ? new Date(value)
        : new Date(value);

    if (Number.isNaN(date.getTime())) {
      throw new ApiError(
        `${fieldName} inválida.`,
        400
      );
    }

    return date;
  }

  /**
   * Normaliza um texto opcional.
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
   * Busca uma encomenda pelo ID.
   */
  async findById(id, condominiumId) {
    const packageRecord =
      await packageRepository.findById(
        id,
        condominiumId
      );

    if (!packageRecord) {
      throw new ApiError(
        "Encomenda não encontrada.",
        404
      );
    }

    return packageRecord;
  }

  /**
   * Lista todas as encomendas do condomínio.
   */
  async findAll(condominiumId) {
    if (!condominiumId) {
      throw new ApiError(
        "Condomínio não identificado.",
        400
      );
    }

    return packageRepository
      .findByCondominium(
        condominiumId
      );
  }

  /**
   * Lista encomendas por status.
   */
  async findByStatus(
    condominiumId,
    status
  ) {
    if (!condominiumId) {
      throw new ApiError(
        "Condomínio não identificado.",
        400
      );
    }

    const normalizedStatus =
      this.validateStatus(status);

    return packageRepository.findByStatus(
      condominiumId,
      normalizedStatus
    );
  }

  /**
   * Lista encomendas aguardando retirada.
   */
  async findPending(condominiumId) {
    if (!condominiumId) {
      throw new ApiError(
        "Condomínio não identificado.",
        400
      );
    }

    return packageRepository.findPending(
      condominiumId
    );
  }

  /**
   * Lista encomendas de um apartamento.
   */
  async findByApartment(
    apartmentId,
    condominiumId
  ) {
    await this.validateApartment(
      apartmentId,
      condominiumId
    );

    return packageRepository.findByApartment(
      apartmentId,
      condominiumId
    );
  }

  /**
   * Lista encomendas esperadas pelo morador.
   */
  async findExpectedByResident(
    residentId,
    condominiumId
  ) {
    const resident =
      await residentRepository.findById(
        residentId,
        condominiumId
      );

    if (!resident) {
      throw new ApiError(
        "Morador não encontrado.",
        404
      );
    }

    return packageRepository
      .findExpectedByResident(
        residentId,
        condominiumId
      );
  }

  /**
   * Lista as encomendas visíveis para o morador autenticado.
   *
   * O frontend NÃO informa residentId/apartmentId.
   * O backend resolve o perfil pelo userId autenticado,
   * respeita canViewPackages e restringe a consulta ao
   * próprio condomínio/apartamento.
   */
  async findMine(
    condominiumId,
    authenticatedUser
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

    const resident =
      await residentRepository.findByUserId(
        authenticatedUser.id,
        condominiumId
      );

    if (!resident) {
      throw new ApiError(
        "Perfil de morador não encontrado.",
        404
      );
    }

    if (!resident.canViewPackages) {
      throw new ApiError(
        "Este morador não possui acesso ao módulo de encomendas.",
        403
      );
    }

    return packageRepository.findByApartment(
      resident.apartmentId,
      condominiumId
    );
  }

  async generatePickupCredential(
    id,
    condominiumId,
    authenticatedUser
  ) {
    const packageRecord =
      await this.findById(
        id,
        condominiumId
      );

    if (
      packageRecord.status !==
      "RECEIVED"
    ) {
      throw new ApiError(
        "A credencial só pode ser gerada para encomenda aguardando retirada.",
        409
      );
    }

    const resident =
      await residentRepository
        .findByUserId(
          authenticatedUser.id,
          condominiumId
        );

    if (resident && !resident.canViewPackages) {
      throw new ApiError(
        "Este morador não possui acesso ao módulo de encomendas.",
        403
      );
    }

    if (
      !resident ||
      resident.apartmentId !==
        packageRecord.apartmentId
    ) {
      throw new ApiError(
        "Esta encomenda não pertence ao seu apartamento.",
        403
      );
    }

    const credential=await PackageCredentialService.ensure(id,condominiumId);
    return {package: await this.findById(id,condominiumId),credential};
  }

  async validatePickupCredential(
    condominiumId,
    method,
    value
  ) {
    const normalizedMethod =
      String(method ?? "")
        .trim()
        .toUpperCase();

    let packageRecord;

    if (
      normalizedMethod ===
      "QR"
    ) {
      packageRecord =
        await packageRepository
          .findByPickupTokenHash(
            condominiumId,
            PickupCredential.hash(
              value
            )
          );
    } else if (
      normalizedMethod ===
      "CODE"
    ) {
      const code =
        PickupCredential
          .normalizeCode(
            value
          );

      if (code.length !== 6) {
        throw new ApiError(
          "Código do cliente inválido.",
          422
        );
      }

      for (const codeHash of PickupCredential.codeHashCandidates(code)) {
        packageRecord =
          await packageRepository
            .findByPickupCodeHash(
              condominiumId,
              codeHash
            );
        if (packageRecord) break;
      }
    } else {
      throw new ApiError(
        "Método de retirada inválido.",
        422
      );
    }

    if (!packageRecord) {
      throw new ApiError(
        "QR/código inválido, expirado ou já utilizado.",
        404
      );
    }

    const residents =
      await residentRepository
        .findByApartment(
          packageRecord.apartmentId,
          condominiumId
        );

    const eligibleResidents =
      residents
        .filter(
          (resident) =>
            resident.user?.status ===
            "ACTIVE"
        )
        .map(
          (resident) => ({
            id:
              resident.id,
            name:
              resident.user?.name ??
              "",
            document:
              resident.user?.document ??
              null,
            residentType:
              resident.residentType,
            isPrimary:
              resident.isPrimary,
            apartmentId:
              resident.apartmentId,
          })
        );

    return {
      package:
        packageRecord,
      residents:
        eligibleResidents,
    };
  }

  async getDeliveryProof(id, condominiumId) {
    const record = await packageRepository.findById(id, condominiumId);
    if (!record) throw new ApiError("Encomenda não encontrada.", 404);
    if (!record.deliveryProofFilePath) throw new ApiError("Esta entrega não possui comprovante fotográfico.", 404);
    const dataUrl = await imageAsDataUrl(record.deliveryProofFilePath, record.deliveryProofMimeType);
    if (!dataUrl) throw new ApiError("Comprovante indisponível.", 404);
    return { dataUrl, mimeType: record.deliveryProofMimeType };
  }

  /**
   * Identifica quem está retirando (regra de 21/12/2026):
   * - qualquer morador ativo do apartamento (não existe mais "só o morador principal");
   * - ou outra pessoa: nome e sobrenome. Com código/QR o documento é opcional
   *   (quem tem o código pode retirar); sem código o documento é obrigatório.
   * O tipo gravado continua PRIMARY_RESIDENT/DEPENDENT_RESIDENT/OTHER_PERSON
   * para não mudar relatórios antigos.
   */
  resolvePickupPerson(residents, data, { requireDocument = false } = {}) {
    const texto = (valor) => this.normalizeOptionalText(valor);
    let morador = null;

    if (data.pickupResidentId) {
      morador = residents.find((resident) => resident.id === data.pickupResidentId);
      if (!morador) {
        throw new ApiError("Morador não encontrado neste apartamento. Atualize a tela e escolha novamente.", 422);
      }
    } else if (data.isPrimary) {
      // Telas antigas ainda podem mandar isPrimary: usa o principal ou, se não houver, o único morador.
      morador = residents.find((resident) => resident.isPrimary) ?? (residents.length === 1 ? residents[0] : null);
      if (!morador) {
        throw new ApiError("Escolha qual morador está retirando a encomenda.", 422);
      }
    }

    if (morador) {
      return {
        pickupPersonType: morador.isPrimary ? "PRIMARY_RESIDENT" : "DEPENDENT_RESIDENT",
        pickupResidentId: morador.id,
        withdrawnBy: morador.name,
        withdrawnDocument: morador.document,
        withdrawnResidentBlock: null,
        withdrawnResidentApartment: null,
      };
    }

    // O registro é a prova de quem levou a encomenda.
    const nomeInformado = String(data.withdrawnBy ?? "").trim().replace(/\s+/g, " ");
    const documentoInformado = String(data.withdrawnDocument ?? "").replace(/[^0-9A-Za-z]/g, "");
    if (nomeInformado.split(" ").filter((parte) => parte.length >= 2).length < 2) {
      throw new ApiError("Informe o nome e o sobrenome de quem está retirando.", 422);
    }
    if (requireDocument && !documentoInformado) {
      throw new ApiError("Sem código, informe o documento de quem está retirando.", 422);
    }
    if (documentoInformado && documentoInformado.length < 5) {
      throw new ApiError("Informe um documento válido (CPF, RG ou outro com pelo menos 5 dígitos).", 422);
    }

    return {
      pickupPersonType: "OTHER_PERSON",
      pickupResidentId: null,
      withdrawnBy: texto(nomeInformado),
      withdrawnDocument: texto(data.withdrawnDocument),
      withdrawnResidentBlock: texto(data.withdrawnResidentBlock),
      withdrawnResidentApartment: texto(data.withdrawnResidentApartment),
    };
  }

  /**
   * Opção 3: dados para retirar uma encomenda sem QR/código.
   * Devolve a encomenda e os moradores ativos do apartamento.
   */
  async manualPickupInfo(id, condominiumId) {
    const packageRecord = await packageRepository.findById(id, condominiumId);
    if (!packageRecord) throw new ApiError("Encomenda não encontrada.", 404);
    if (packageRecord.status !== "RECEIVED") {
      throw new ApiError("Só é possível dar baixa em encomendas que estão na portaria aguardando retirada.", 409);
    }
    const residents = await residentRepository.findByApartment(packageRecord.apartmentId, condominiumId);
    return {
      package: packageRecord,
      residents: residents
        .filter((resident) => resident.user?.status === "ACTIVE")
        .map((resident) => ({
          id: resident.id,
          name: resident.user?.name ?? "",
          document: resident.user?.document ?? null,
          residentType: resident.residentType,
          isPrimary: resident.isPrimary,
          apartmentId: resident.apartmentId,
        })),
    };
  }

  /**
   * Opção 3: confirma a retirada sem QR/código. Exige quem retirou e o motivo,
   * e deixa registrado na auditoria (síndico) e no histórico da portaria.
   */
  async confirmManualPickup(id, condominiumId, data, authenticatedUser, requestContext = null) {
    const info = await this.manualPickupInfo(id, condominiumId);
    const pessoa = this.resolvePickupPerson(info.residents, data, { requireDocument: true });
    const motivo = String(data.reason ?? "").trim();
    if (motivo.length < 5) throw new ApiError("Descreva o motivo da retirada sem código.", 422);

    const deliveryProof = await saveImageDataUrl(data.deliveryProofImageDataUrl, "package-proofs");

    const updated = await packageRepository.confirmManualPickup(id, condominiumId, {
      deliveredByUserId: authenticatedUser.id,
      ...pessoa,
      pickupReason: motivo.slice(0, 400),
      deliveryProofFilePath: deliveryProof?.filePath ?? null,
      deliveryProofMimeType: deliveryProof?.mimeType ?? null,
    });

    if (!updated) {
      throw new ApiError("A encomenda já foi retirada ou mudou de situação. Atualize a tela.", 409);
    }

    await prisma.packagePickupSecret.deleteMany({ where: { packageId: id, condominiumId } });

    const recipients = await this.getApartmentRecipients(updated.apartmentId, condominiumId);
    await Promise.all(
      recipients.map((resident) =>
        NotificationService.notifyPackageDelivered({
          condominiumId,
          recipientUserId: resident.userId,
          packageId: updated.id,
          withdrawnBy: pessoa.withdrawnBy,
          deliveredAt: updated.deliveredAt,
          apartmentLabel: unitAddress(updated.apartment),
        })
      )
    );

    // 28/12/2026: aviso de retirada por WhatsApp/e-mail (depois da baixa).
    PackagePickupNoticeService.later({ condominiumId, pkg: updated, withdrawnBy: pessoa.withdrawnBy, user: authenticatedUser });

    const detalhes = `Retirada SEM CÓDIGO confirmada por ${authenticatedUser?.name ?? "operador"}. Retirado por ${pessoa.withdrawnBy}${pessoa.withdrawnDocument ? ` (doc. ${pessoa.withdrawnDocument})` : ""}. Motivo: ${motivo}`;
    await AuditLogService.createLog({
      condominiumId,
      userId: authenticatedUser?.id ?? null,
      userName: authenticatedUser?.name ?? null,
      userRole: authenticatedUser?.role ?? null,
      supportSessionId: requestContext?.supportSessionId ?? null,
      action: "PICKUP_NO_CODE",
      module: "PACKAGE",
      referenceId: updated.id,
      requestId: requestContext?.requestId ?? null,
      ipAddress: requestContext?.ipAddress ?? null,
      userAgent: requestContext?.userAgent ?? null,
      beforeData: info.package,
      afterData: updated,
      details: detalhes,
    });

    AdminAlertService.enviar(condominiumId, "retiradaSemCodigo", {
      titulo: "Encomenda retirada sem código",
      linhas: [
        ["Unidade", `${updated.apartment?.block ?? ""} - ${updated.apartment?.number ?? ""}`],
        ["Encomenda", updated.description || updated.type],
        ["Retirado por", `${pessoa.withdrawnBy}${pessoa.withdrawnDocument ? ` (doc. ${pessoa.withdrawnDocument})` : ""}`],
        ["Baixa feita por", authenticatedUser?.name ?? "operador"],
        ["Motivo", motivo],
      ],
    });


    return updated;
  }

  async confirmPickup(
    id,
    condominiumId,
    data,
    authenticatedUser,
    requestContext = null
  ) {
    const validated =
      await this
        .validatePickupCredential(
          condominiumId,
          data.method,
          data.value
        );

    if (
      validated.package.id !== id
    ) {
      throw new ApiError(
        "A credencial informada não pertence a esta encomenda.",
        409
      );
    }

    const {
      pickupPersonType,
      pickupResidentId,
      withdrawnBy,
      withdrawnDocument,
      withdrawnResidentBlock,
      withdrawnResidentApartment,
    } = this.resolvePickupPerson(validated.residents, data);

    const before =
      validated.package;

    const deliveryProof =
      await saveImageDataUrl(
        data.deliveryProofImageDataUrl,
        "package-proofs"
      );

    const updated =
      await packageRepository
        .confirmPickup(
          id,
          condominiumId,
          {
            deliveredByUserId:
              authenticatedUser.id,
            withdrawnBy,
            withdrawnDocument,
            withdrawnResidentBlock,
            withdrawnResidentApartment,
            expectedTokenHash: validated.package.pickupTokenHash,
            expectedCodeHash: validated.package.pickupCodeHash,
            pickupMethod:
              data.method,
            pickupPersonType,
            pickupResidentId,
            deliveryProofFilePath:
              deliveryProof?.filePath ?? null,
            deliveryProofMimeType:
              deliveryProof?.mimeType ?? null,
          }
        );

    if (!updated) {
      throw new ApiError(
        "A encomenda já foi retirada ou a credencial deixou de ser válida.",
        409
      );
    }

    await prisma.packagePickupSecret.deleteMany({where:{packageId:id,condominiumId}});
    const recipients =
      await this
        .getApartmentRecipients(
          updated.apartmentId,
          condominiumId
        );

    await Promise.all(
      recipients.map(
        (resident) =>
          NotificationService
            .notifyPackageDelivered({
              condominiumId,
              recipientUserId:
                resident.userId,
              packageId:
                updated.id,
              withdrawnBy,
              deliveredAt:
                updated.deliveredAt,
              apartmentLabel:
                unitAddress(updated.apartment),
            })
      )
    );

    // 28/12/2026: aviso de retirada por WhatsApp/e-mail (depois da baixa).
    PackagePickupNoticeService.later({ condominiumId, pkg: updated, withdrawnBy, user: authenticatedUser });

    await AuditLogService.logUpdate({
      condominiumId,
      user:
        authenticatedUser,
      module:
        "PACKAGE",
      referenceId:
        updated.id,
      beforeData:
        before,
      afterData:
        updated,
      details:
        `Retirada confirmada via ${({ QR: "QR Code", CODE: "código de 6 dígitos", MANUAL: "sem código" })[data.method] || data.method}. Retirado por ${withdrawnBy}.${data.pickupNote ? " Observação: " + data.pickupNote : ""}`,
      requestContext,
    });

    return updated;
  }

  /**
   * Valida o apartamento.
   */
  async validateApartment(
    apartmentId,
    condominiumId
  ) {
    if (!apartmentId) {
      throw new ApiError(
        "O apartamento é obrigatório.",
        400
      );
    }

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

    if (apartment.status === "INACTIVE") {
      throw new ApiError(
        "Não é possível registrar encomenda para um apartamento inativo.",
        400
      );
    }

    return apartment;
  }

  /**
   * Valida os dados essenciais da encomenda.
   */
  validatePackageData(data) {
    if (!data?.type) {
      throw new ApiError(
        "O tipo da encomenda é obrigatório.",
        400
      );
    }
  }

  /**
   * Impede códigos de rastreio duplicados.
   */
  async validateUniqueTrackingCode(
    condominiumId,
    trackingCode,
    ignoredPackageId = null
  ) {
    if (!trackingCode) {
      return null;
    }

    const normalizedTrackingCode =
      this.normalizeOptionalText(
        trackingCode
      );

    const existing =
      await packageRepository
        .findByTrackingCode(
          condominiumId,
          normalizedTrackingCode
        );

    if (
      existing &&
      existing.id !== ignoredPackageId
    ) {
      throw new ApiError(
        "Já existe uma encomenda com este código de rastreio.",
        409
      );
    }

    return normalizedTrackingCode;
  }

  /**
   * Retorna os moradores ativos que podem
   * visualizar encomendas.
   */
  async getApartmentRecipients(
    apartmentId,
    condominiumId
  ) {
    const residents =
      await residentRepository.findByApartment(
        apartmentId,
        condominiumId
      );

    return residents.filter(
      (resident) =>
        resident.canViewPackages &&
        resident.user &&
        resident.user.status === "ACTIVE"
    );
  }

  /**
   * Notifica os moradores sobre a chegada.
   */
  async notifyPackageArrival({
    condominiumId,
    apartment,
    packageRecord,
    requestId: _requestId = null,
  }) {
    const apartmentResidents = await this.getApartmentRecipients(apartment.id, condominiumId);
    const residents = packageRecord.expectedByResidentId ? apartmentResidents.filter(resident => resident.id === packageRecord.expectedByResidentId) : apartmentResidents;

    try { await PackageCredentialService.ensure(packageRecord.id,condominiumId); }
    catch { /* Transport failures are shown in the notification result; receipt stays recorded. */ }

    const contacts=await prisma.apartmentContact.findMany({where:{condominiumId,apartmentId:apartment.id,deletedAt:null,receiveNotices:true}});
    if (residents.length === 0 && contacts.length === 0) {
      return {
        count: 0,
        whatsapp: {
          count: 0,
          results: [],
        },
      };
    }

    await Promise.all(
      residents.map((resident) =>
        NotificationService
          .notifyPackageReceived({
            condominiumId,

            recipientUserId:
              resident.userId,

            packageId:
              packageRecord.id,

            apartmentLabel:
              unitAddress(apartment),
          })
      )
    );

    /**
     * O WhatsApp é uma comunicação complementar.
     * CommunicationTriggerService aplica a regra de segurança:
     * eventual falha no provider não desfaz o recebimento da encomenda.
     */
    const whatsapp = {count:0,results:[],manualConfirmationRequired:true};

    return {
      count: residents.length,
      whatsapp,
    };
  }

  /**
   * Morador registra uma encomenda esperada.
   *
   * O residentId não será aceito livremente
   * pelo frontend. Ele será obtido pelo userId
   * autenticado.
   */
  async createExpected(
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

    this.validatePackageData(data);

    const resident =
      await residentRepository.findByUserId(
        authenticatedUser.id,
        condominiumId
      );

    if (!resident) {
      throw new ApiError(
        "Perfil de morador não encontrado.",
        404
      );
    }

    if (!resident.canViewPackages) {
      throw new ApiError(
        "Este morador não possui acesso ao módulo de encomendas.",
        403
      );
    }

    const apartment =
      await this.validateApartment(
        resident.apartmentId,
        condominiumId
      );

    const trackingCode =
      await this.validateUniqueTrackingCode(
        condominiumId,
        data.trackingCode
      );

    const expectedAt =
      this.normalizeOptionalDate(
        data.expectedAt,
        "Data prevista da encomenda"
      );

    const packageRecord =
      await packageRepository.createExpected(
        condominiumId,
        {
          apartmentId:
            apartment.id,

          expectedByResidentId:
            resident.id,

          type:
            String(data.type).trim(),

          description:
            this.normalizeOptionalText(
              data.description
            ),

          carrier:
            this.normalizeOptionalText(
              data.carrier
            ),

          trackingCode,

          notes:
            this.normalizeOptionalText(
              data.notes
            ),

          expectedAt,
        }
      );

    /*
     * Informa aos porteiros que o morador
     * está aguardando uma encomenda.
     */
    await NotificationService
      .createForActiveRoleUsers(
        condominiumId,
        "DOORMAN",
        {
          title:
            "Encomenda esperada",

          message:
            `O apartamento ${apartment.block} - ${apartment.number} está aguardando uma encomenda.`,

          type:
            "PACKAGE_EXPECTED",

          origin:
            "RESIDENT",

          module:
            "PACKAGE",

          referenceId:
            packageRecord.id,

          apartmentLabel:
            `${apartment.block} - ${apartment.number}`,

          priority:
            "NORMAL",
        }
      );

    await AuditLogService.logCreate({
      condominiumId,
      user: authenticatedUser,
      module: "PACKAGE",
      referenceId:
        packageRecord.id,
      afterData:
        packageRecord,
      details:
        "Morador registrou uma encomenda esperada.",
      requestContext,
    });

    return packageRecord;
  }

  /**
   * Porteiro registra uma encomenda que
   * já chegou ao condomínio.
   */
  async createReceived(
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
        "Usuário responsável pelo recebimento não identificado.",
        401
      );
    }

    this.validatePackageData(data);

    const apartment =
      await this.validateApartment(
        data.apartmentId,
        condominiumId
      );

    const trackingCode =
      await this.validateUniqueTrackingCode(
        condominiumId,
        data.trackingCode
      );

    let expectedByResidentId = null;

    if (data.expectedByResidentId) {
      const resident =
        await residentRepository.findById(
          data.expectedByResidentId,
          condominiumId
        );

      if (!resident) {
        throw new ApiError(
          "Morador relacionado à encomenda não encontrado.",
          404
        );
      }

      if (
        resident.apartmentId !==
        apartment.id
      ) {
        throw new ApiError(
          "O morador informado não pertence ao apartamento da encomenda.",
          400
        );
      }

      expectedByResidentId =
        resident.id;
    }

    const packageRecord =
      await packageRepository.createReceived(
        condominiumId,
        {
          apartmentId:
            apartment.id,

          expectedByResidentId,

          type:
            String(data.type).trim(),

          description:
            this.normalizeOptionalText(
              data.description
            ),

          carrier:
            this.normalizeOptionalText(
              data.carrier
            ),

          trackingCode,

          notes:
            this.normalizeOptionalText(
              data.notes
            ),

          expectedAt:
            this.normalizeOptionalDate(
              data.expectedAt,
              "Data prevista da encomenda"
            ),

          receivedAt:
            new Date(),

          receivedByUserId:
            authenticatedUser.id,
        }
      );

    const notifications = await this.notifyPackageArrival({
      condominiumId,
      apartment,
      packageRecord,
      requestId:
        requestContext?.requestId ?? null,
    });

    await AuditLogService.logCreate({
      condominiumId,
      user: authenticatedUser,
      module: "PACKAGE",
      referenceId:
        packageRecord.id,
      afterData:
        packageRecord,
      details:
        "Encomenda recebida e registrada pela portaria.",
      requestContext,
    });

    return {...packageRecord,notifications};
  }

  /**
   * Registra a chegada de uma encomenda
   * anteriormente anunciada pelo morador.
   */
  async registerReceived(
    id,
    condominiumId,
    authenticatedUser,
    requestContext = null
  ) {
    if (!authenticatedUser?.id) {
      throw new ApiError(
        "Usuário responsável pelo recebimento não identificado.",
        401
      );
    }

    const before =
      await this.findById(
        id,
        condominiumId
      );

    if (before.status !== "EXPECTED") {
      throw new ApiError(
        "Somente encomendas esperadas podem ser marcadas como recebidas.",
        409
      );
    }

    const packageRecord =
      await packageRepository
        .registerReceived(
          id,
          condominiumId,
          authenticatedUser.id
        );

    if (!packageRecord) {
      throw new ApiError(
        "Encomenda não encontrada ou já atualizada.",
        404
      );
    }

    const notifications = await this.notifyPackageArrival({
      condominiumId,
      apartment:
        packageRecord.apartment,
      packageRecord,
      requestId:
        requestContext?.requestId ?? null,
    });

    await AuditLogService
      .logStatusChange({
        condominiumId,
        user: authenticatedUser,
        module: "PACKAGE",
        referenceId: id,
        previousStatus:
          before.status,
        newStatus:
          packageRecord.status,
        details:
          "Encomenda esperada foi recebida pela portaria.",
        requestContext,
      });

    return {...packageRecord,notifications};
  }

  /**
   * Marca a encomenda como retirada.
   */
  async deliver(
    id,
    condominiumId,
    withdrawnBy,
    authenticatedUser,
    requestContext = null
  ) {
    void id; void condominiumId; void withdrawnBy; void authenticatedUser; void requestContext;
    throw new ApiError("Retirada exige QR Code ou código. Use a validação de retirada da portaria.",422);
  }

  /**
   * Cancela uma encomenda esperada ou recebida.
   */
  async cancel(
    id,
    condominiumId,
    reason,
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
        "EXPECTED",
        "RECEIVED",
      ].includes(before.status)
    ) {
      throw new ApiError(
        "Esta encomenda não pode mais ser cancelada.",
        409
      );
    }

    const packageRecord =
      await packageRepository.cancel(
        id,
        condominiumId,
        reason
          ? String(reason).trim()
          : null
      );

    if (!packageRecord) {
      throw new ApiError(
        "Encomenda não encontrada ou já atualizada.",
        404
      );
    }

    await AuditLogService
      .logStatusChange({
        condominiumId,
        user: authenticatedUser,
        module: "PACKAGE",
        referenceId: id,
        previousStatus:
          before.status,
        newStatus:
          packageRecord.status,
        details:
          reason
            ? `Encomenda cancelada. Motivo: ${String(reason).trim()}`
            : "Encomenda cancelada.",
        requestContext,
      });

    return packageRecord;
  }

  /**
   * Atualiza dados editáveis.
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

    if (
      ![
        "EXPECTED",
        "RECEIVED",
      ].includes(before.status)
    ) {
      throw new ApiError(
        "Somente encomendas esperadas ou recebidas podem ser editadas.",
        409
      );
    }

    const updateData = {
      ...data,
    };

    const targetApartmentId =
      updateData.apartmentId ??
      before.apartmentId;

    if (
      updateData.apartmentId !==
      undefined
    ) {
      await this.validateApartment(
        updateData.apartmentId,
        condominiumId
      );
    }

    const targetResidentId =
      updateData.expectedByResidentId !==
      undefined
        ? updateData.expectedByResidentId
        : before.expectedByResidentId;

    if (targetResidentId) {
      const resident =
        await residentRepository.findById(
          targetResidentId,
          condominiumId
        );

      if (!resident) {
        throw new ApiError(
          "Morador relacionado à encomenda não encontrado.",
          404
        );
      }

      if (
        resident.apartmentId !==
        targetApartmentId
      ) {
        throw new ApiError(
          "O morador informado não pertence ao apartamento da encomenda.",
          400
        );
      }

      updateData.expectedByResidentId =
        resident.id;
    } else if (
      updateData.expectedByResidentId !==
      undefined
    ) {
      updateData.expectedByResidentId =
        null;
    }

    if (
      updateData.type !== undefined
    ) {
      const normalizedType =
        String(updateData.type).trim();

      if (!normalizedType) {
        throw new ApiError(
          "O tipo da encomenda é obrigatório.",
          400
        );
      }

      updateData.type =
        normalizedType;
    }

    if (
      updateData.trackingCode !==
      undefined
    ) {
      updateData.trackingCode =
        await this.validateUniqueTrackingCode(
          condominiumId,
          updateData.trackingCode,
          id
        );
    }

    if (
      updateData.description !==
      undefined
    ) {
      updateData.description =
        this.normalizeOptionalText(
          updateData.description
        );
    }

    if (
      updateData.carrier !==
      undefined
    ) {
      updateData.carrier =
        this.normalizeOptionalText(
          updateData.carrier
        );
    }

    if (
      updateData.notes !== undefined
    ) {
      updateData.notes =
        this.normalizeOptionalText(
          updateData.notes
        );
    }

    if (
      updateData.expectedAt !==
      undefined
    ) {
      updateData.expectedAt =
        this.normalizeOptionalDate(
          updateData.expectedAt,
          "Data prevista da encomenda"
        );
    }

    delete updateData.status;
    delete updateData.receivedAt;
    delete updateData.deliveredAt;
    delete updateData.canceledAt;
    delete updateData.receivedByUserId;
    delete updateData.deliveredByUserId;
    delete updateData.withdrawnBy;
    delete updateData.createdAt;
    delete updateData.updatedAt;
    delete updateData.deletedAt;
    delete updateData.condominiumId;

    const updated =
      await packageRepository.updateById(
        id,
        condominiumId,
        updateData
      );

    if (!updated) {
      throw new ApiError(
        "Encomenda não encontrada ou não editável.",
        404
      );
    }

    await AuditLogService.logUpdate({
      condominiumId,
      user: authenticatedUser,
      module: "PACKAGE",
      referenceId: id,
      beforeData: before,
      afterData: updated,
      details:
        "Dados da encomenda atualizados.",
      requestContext,
    });

    return updated;
  }

  /**
   * Exclusão lógica.
   */
  async remove(
    id,
    condominiumId,
    authenticatedUser,
    requestContext = null,
    justification = null
  ) {
    const before =
      await this.findById(
        id,
        condominiumId
      );

    // Encomenda aguardando retirada (ex.: cadastro de teste ou duplicado) só sai com justificativa,
    // que fica na auditoria. A baixa normal continua sendo o caminho para quem retirou.
    const justificativa = String(justification ?? "").trim().replace(/\s+/g, " ");
    if (before.status === "RECEIVED" && justificativa.length < 10) {
      throw new ApiError(
        "Esta encomenda ainda aguarda retirada. Para excluir sem dar baixa, informe a justificativa (mínimo de 10 caracteres).",
        422
      );
    }

    const deleted =
      await packageRepository.softDelete(
        id,
        condominiumId
      );

    if (!deleted) {
      throw new ApiError(
        "Não foi possível remover a encomenda.",
        400
      );
    }

    await AuditLogService.logDelete({
      condominiumId,
      user: authenticatedUser,
      module: "PACKAGE",
      referenceId: id,
      beforeData: before,
      details:
        before.status === "RECEIVED"
          ? `Encomenda aguardando retirada excluída SEM BAIXA por ${authenticatedUser?.name ?? "usuário"}. Justificativa: ${justificativa.slice(0, 400)}`
          : "Encomenda removida logicamente.",
      requestContext,
    });

    if (before.status === "RECEIVED") {
      // A credencial de retirada deixa de valer.
      await prisma.packagePickupSecret.deleteMany({ where: { packageId: id, condominiumId } }).catch(() => {});
    }

    return {
      message:
        "Encomenda removida com sucesso.",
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
      expected,
      received,
      delivered,
      canceled,
    ] = await Promise.all([
      packageRepository
        .countByCondominium(
          condominiumId
        ),

      packageRepository.countByStatus(
        condominiumId,
        "EXPECTED"
      ),

      packageRepository.countByStatus(
        condominiumId,
        "RECEIVED"
      ),

      packageRepository.countByStatus(
        condominiumId,
        "DELIVERED"
      ),

      packageRepository.countByStatus(
        condominiumId,
        "CANCELED"
      ),
    ]);

    return {
      total,
      expected,
      received,
      delivered,
      canceled,
      pending: received,
    };
  }
}

export default new PackageService();