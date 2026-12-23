import { useEffect, useState } from "react";
import packageApi from "../Services/packageApi.js";
import portariaApi from "../Services/portariaApi.js";
import { notify, promptDialog } from "./GlobalDialogs.jsx";
import { rotuloUnidade } from "../utils/unidade.js";

/**
 * ENCOMENDAS DE SAÍDA (23/12/2026)
 * O morador desce e deixa na portaria algo para uma pessoa de fora buscar (amigo, Uber, motoboy).
 * Fluxo contrário ao da encomenda recebida: a portaria registra e dá baixa de quem levou.
 * Usado na tela de encomendas do porteiro e do síndico.
 */
const vazio = { apartmentId: "", residentId: "", description: "", recipientName: "", recipientInfo: "", notes: "" };
const dataHora = (d) => (d ? new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");

export default function SaidaEncomendas({ titulo = "Encomendas de saída" }) {
  const [aba, setAba] = useState("WAITING");
  const [lista, setLista] = useState([]);
  const [apartamentos, setApartamentos] = useState([]);
  const [form, setForm] = useState(vazio);
  const [aberto, setAberto] = useState(false);
  const [busy, setBusy] = useState(false);

  async function carregar(status = aba) {
    try { setLista(await portariaApi.saidas(status)); } catch (e) { notify(e?.message ?? "Não foi possível carregar as encomendas de saída.", "error"); }
  }
  useEffect(() => { carregar(aba); }, [aba]);
  useEffect(() => {
    packageApi.apartmentsDirectory().then((a) => setApartamentos((a ?? []).map((ap) => ({ id: ap.id, rotulo: rotuloUnidade(ap) || `Apto ${ap.number}`, moradores: (ap.residents ?? []).map((r) => ({ id: r.id, nome: r.user?.name ?? "Morador" })) })))).catch(() => {});
  }, []);

  const moradores = apartamentos.find((a) => a.id === form.apartmentId)?.moradores ?? [];

  async function registrar(e) {
    e.preventDefault();
    if (!form.apartmentId || form.description.trim().length < 3 || form.recipientName.trim().length < 2) {
      notify("Informe o apartamento, o que foi deixado e quem vem buscar.", "error");
      return;
    }
    setBusy(true);
    try {
      await portariaApi.registrarSaida({ ...form, residentId: form.residentId || null });
      notify("Encomenda de saída registrada. Quando a pessoa chegar, clique em “Entregar”.", "success");
      setForm(vazio); setAberto(false); setAba("WAITING"); await carregar("WAITING");
    } catch (err) { notify(err?.message ?? "Não foi possível registrar.", "error"); } finally { setBusy(false); }
  }

  async function entregar(item) {
    const nome = await promptDialog(`Quem está levando "${item.description}"?\nPrevisto: ${item.recipientName}`, { title: "Entregar encomenda de saída", placeholder: "Nome de quem levou", initialValue: item.recipientName });
    if (nome === null) return;
    const documento = await promptDialog("Documento de quem levou (opcional). Deixe em branco se não tiver.", { title: "Documento (opcional)", placeholder: "CPF, RG ou placa" });
    if (documento === null) return;
    try {
      await portariaApi.entregarSaida(item.id, { pickedUpByName: String(nome).trim() || item.recipientName, pickedUpDocument: String(documento).trim() || null });
      notify("Entrega registrada. O morador foi avisado.", "success"); await carregar();
    } catch (err) { notify(err?.message ?? "Não foi possível registrar a entrega.", "error"); }
  }

  async function cancelar(item) {
    const motivo = await promptDialog("Por que esta encomenda de saída não vai mais sair? (ex.: o morador buscou de volta)", { title: "Cancelar encomenda de saída", placeholder: "Motivo" });
    if (motivo === null) return;
    try { await portariaApi.cancelarSaida(item.id, motivo); notify("Encomenda de saída cancelada.", "success"); await carregar(); } catch (err) { notify(err?.message ?? "Não foi possível cancelar.", "error"); }
  }

  return (
    <section className="ic-saidas" aria-label={titulo}>
      <div className="ic-saidas-topo">
        <div>
          <h2>📤 {titulo}</h2>
          <p>Itens que o morador deixou na portaria para alguém de fora buscar (amigo, Uber, motoboy).</p>
        </div>
        <button type="button" className="primario" onClick={() => setAberto((v) => !v)}>{aberto ? "Fechar" : "+ Registrar saída"}</button>
      </div>

      {aberto && (
        <form className="ic-saidas-form" onSubmit={registrar}>
          <label>Apartamento de origem *
            <select value={form.apartmentId} onChange={(e) => setForm({ ...form, apartmentId: e.target.value, residentId: "" })}>
              <option value="">Selecione</option>
              {apartamentos.map((a) => <option key={a.id} value={a.id}>{a.rotulo}</option>)}
            </select>
          </label>
          <label>Morador que deixou
            <select value={form.residentId} onChange={(e) => setForm({ ...form, residentId: e.target.value })} disabled={!moradores.length}>
              <option value="">{moradores.length ? "Não informado" : "Sem moradores cadastrados"}</option>
              {moradores.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
            </select>
          </label>
          <label>O que foi deixado *
            <input value={form.description} maxLength={300} placeholder="Ex.: sacola Lelô Shoes, caixa pequena" onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </label>
          <label>Quem vem buscar *
            <input value={form.recipientName} maxLength={120} placeholder="Ex.: Ana (amiga), Uber, motoboy iFood" onChange={(e) => setForm({ ...form, recipientName: e.target.value })} />
          </label>
          <label>Contato / identificação
            <input value={form.recipientInfo} maxLength={160} placeholder="Ex.: telefone, placa, código do pedido" onChange={(e) => setForm({ ...form, recipientInfo: e.target.value })} />
          </label>
          <label className="largo">Observação
            <textarea rows={2} value={form.notes} maxLength={500} placeholder="Ex.: deixado às 10h, frágil" onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </label>
          <div className="acoes">
            <button type="button" className="secundario" onClick={() => { setForm(vazio); setAberto(false); }}>Cancelar</button>
            <button type="submit" className="primario" disabled={busy}>{busy ? "Salvando…" : "Registrar saída"}</button>
          </div>
        </form>
      )}

      <div className="ic-saidas-abas" role="tablist">
        {[["WAITING", "Aguardando retirada"], ["PICKED_UP", "Entregues"], ["CANCELED", "Canceladas"]].map(([v, r]) => (
          <button key={v} type="button" role="tab" aria-selected={aba === v} className={aba === v ? "ativa" : ""} onClick={() => setAba(v)}>{r}</button>
        ))}
      </div>

      <div style={{ marginTop: 14 }}>
        {!lista.length ? (
          <div className="ic-saidas-vazio">{aba === "WAITING" ? "Nenhuma encomenda aguardando alguém vir buscar." : "Nada por aqui ainda."}</div>
        ) : (
          <div className="ic-saidas-lista">
            {lista.map((item) => (
              <article key={item.id} className="ic-saidas-item">
                <span className={`tag ${item.status === "PICKED_UP" ? "ok" : item.status === "CANCELED" ? "cancelada" : ""}`}>
                  {item.status === "PICKED_UP" ? "Entregue" : item.status === "CANCELED" ? "Cancelada" : "Aguardando retirada"}
                </span>
                <h3>{item.description}</h3>
                <p><strong>De:</strong> {rotuloUnidade(item.apartment) || `Apto ${item.apartment?.number ?? ""}`}{item.resident?.user?.name ? ` · ${item.resident.user.name}` : ""}</p>
                <p><strong>Quem vem buscar:</strong> {item.recipientName}{item.recipientInfo ? ` (${item.recipientInfo})` : ""}</p>
                {item.notes && <p>{item.notes}</p>}
                <small>Registrada em {dataHora(item.createdAt)}{item.createdBy?.name ? ` por ${item.createdBy.name}` : ""}</small>
                {item.status === "PICKED_UP" && <small>Entregue a <strong>{item.pickedUpByName}</strong>{item.pickedUpDocument ? ` (doc. ${item.pickedUpDocument})` : ""} em {dataHora(item.pickedUpAt)}{item.pickedUpRegisteredBy?.name ? ` · baixa por ${item.pickedUpRegisteredBy.name}` : ""}</small>}
                {item.status === "CANCELED" && <small>Cancelada em {dataHora(item.canceledAt)}: {item.cancelReason}</small>}
                {item.status === "WAITING" && (
                  <div className="botoes">
                    <button type="button" className="primario" onClick={() => entregar(item)}>Entregar</button>
                    <button type="button" className="secundario" onClick={() => cancelar(item)}>Cancelar</button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
