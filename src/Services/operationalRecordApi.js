import api from "./api.js";
const unwrap=(r)=>r?.data?.data??r?.data??null;
const operationalRecordApi={
  async list(){return unwrap(await api.get("/v1/operational-records"))??[];},
  async create(payload){return unwrap(await api.post("/v1/operational-records",payload));},
  // 28/12/2026: correção (porteiro: só os próprios registros do plantão em aberto).
  async update(id,payload){return unwrap(await api.patch(`/v1/operational-records/${id}`,payload));},
  async remove(id){return api.delete(`/v1/operational-records/${id}`);},
};
export default operationalRecordApi;