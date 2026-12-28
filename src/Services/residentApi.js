import api from "./api.js";

const residentApi = {
  async list(params = {}) {
    const response = await api.get("/v1/residents", { params });
    return response?.data?.data ?? response?.data ?? [];
  },

  async directory() {
    const response = await api.get("/v1/residents/directory");
    return response?.data?.data ?? response?.data ?? [];
  },

  async create(payload) {
    const response = await api.post("/v1/residents", payload);
    return response?.data?.data ?? response?.data;
  },

  async update(id, payload) {
    const response = await api.patch(`/v1/residents/${id}`, payload);
    return response?.data?.data ?? response?.data;
  },

  async changeApartment(id, apartmentId) {
    const response = await api.patch(`/v1/residents/${id}/apartment`, { apartmentId });
    return response?.data?.data ?? response?.data;
  },

  async updatePermissions(id, payload) {
    const response = await api.patch(`/v1/residents/${id}/permissions`, payload);
    return response?.data?.data ?? response?.data;
  },

  async resetPassword(id, newPassword) {
    const response = await api.patch(`/v1/residents/${id}/reset-password`, { newPassword });
    return response?.data ?? null;
  },

  // 28/12/2026: morador com várias unidades (o síndico vincula um por um).
  async linkUnits(payload) {
    const response = await api.post("/v1/residents/link-units", payload);
    return response?.data?.data ?? response?.data;
  },

  async remove(id) {
    const response = await api.delete(`/v1/residents/${id}`);
    // Devolve a resposta inteira: a mensagem diz se a exclusão foi definitiva (22/12/2026).
    return response ?? null;
  },
};

export default residentApi;
