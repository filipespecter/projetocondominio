import api from "./api.js";

// Padrão de usuário: primeiro nome + outro nome + sigla do condomínio + número (até 15, único no sistema).
// O api.get deste projeto não monta "params": a query vai na própria URL.
const q = (obj) => "?" + new URLSearchParams(Object.entries(obj).filter(([, v]) => v !== null && v !== undefined && v !== "")).toString();

function dados(r) {
  const d = r?.data?.data ?? r?.data ?? r;
  return d && typeof d === "object" ? d : {};
}

const usernameApi = {
  async sugerir(nome, outro = "") {
    return dados(await api.get(`/v1/usernames/suggestion${q({ nome, outro })}`));
  },
  async disponivel(usuario, ignorar = null) {
    return dados(await api.get(`/v1/usernames/available${q({ usuario, ignorar })}`));
  },
  async padrao(usuario, nome = "") {
    return dados(await api.get(`/v1/usernames/pattern${q({ usuario, nome })}`));
  },
  central: {
    async sugerir(condominioId, nome, outro = "", sigla = "") {
      return dados(await api.get(`/v1/platform/condominiums/${condominioId}/username-suggestion${q({ nome, outro, sigla })}`));
    },
    async disponivel(usuario, ignorar = null) {
      return dados(await api.get(`/v1/platform/condominiums/username-available${q({ usuario, ignorar })}`));
    },
  },
};

export default usernameApi;
