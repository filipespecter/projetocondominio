import api from "./api.js";

const unwrap = (response) => response?.data?.data ?? response?.data ?? response ?? null;

// Exportação de dados por período — somente síndico mestre.
const exportApi = {
  async opcoes() { return unwrap(await api.get("/v1/data-export/options")); },
  async contagens(dados) { return unwrap(await api.post("/v1/data-export/count", dados)); },
  async exportar(dados) { return unwrap(await api.post("/v1/data-export/export", dados)); },
};

export default exportApi;
