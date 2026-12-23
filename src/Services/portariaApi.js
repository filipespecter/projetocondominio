import api from "./api.js";

const dados = (r) => (r && typeof r === "object" && "data" in r ? r.data : r);

/** Portaria (23/12/2026): plantão do porteiro e encomendas de saída. */
const portariaApi = {
  async plantao() { return dados(await api.get("/v1/portaria/plantao")); },
  async encerrarPlantao() { return dados(await api.post("/v1/portaria/plantao/encerrar", {})); },
  async saidas(status = "WAITING") { return dados(await api.get(`/v1/portaria/saidas?status=${encodeURIComponent(status)}`)) ?? []; },
  async registrarSaida(payload) { return dados(await api.post("/v1/portaria/saidas", payload)); },
  async entregarSaida(id, payload) { return dados(await api.patch(`/v1/portaria/saidas/${id}/entregar`, payload)); },
  async cancelarSaida(id, motivo) { return dados(await api.patch(`/v1/portaria/saidas/${id}/cancelar`, { motivo })); },
};

export default portariaApi;
