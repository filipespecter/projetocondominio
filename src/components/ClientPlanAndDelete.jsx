import "./ClientPlanAndDelete.css";
import { useEffect, useState } from "react";
import authApi from "../Services/authApi.js";
import platformApi from "../Services/platformApi.js";
import { confirmDialog, notify } from "./GlobalDialogs.jsx";

const money = (cents) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(cents ?? 0) / 100);
const centsFromText = (text) => {
  const limpo = String(text ?? "").trim().replace(/[R$\s]/g, "");
  if (!limpo) return null;
  const normal = limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo;
  const valor = Number(normal);
  return Number.isFinite(valor) && valor >= 0 ? Math.round(valor * 100) : NaN;
};
const textFromCents = (cents) => (Number(cents ?? 0) / 100).toFixed(2).replace(".", ",");

function usePlatformManager() {
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    let active = true;
    authApi.me().then((user) => { if (active) setAllowed(["PLATFORM_OWNER", "PLATFORM_ADMIN"].includes(user?.role)); }).catch(() => {});
    return () => { active = false; };
  }, []);
  return allowed;
}

/** Troca o plano do cliente direto pela ficha, com desconto opcional, sem depender de solicitação do cliente. */
export function ClientPlanEditor({ client, onChanged }) {
  const allowed = usePlatformManager();
  const [plans, setPlans] = useState([]);
  const atual = client.subscription?.plan ?? null;
  const planoAtualId = client.subscription?.planId ?? atual?.id ?? "";
  const [planId, setPlanId] = useState(planoAtualId);
  const [comDesconto, setComDesconto] = useState(false);
  const [desconto, setDesconto] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!allowed) return;
    platformApi.plans.list().then((lista) => setPlans((Array.isArray(lista) ? lista : []).filter((p) => p.active))).catch(() => setMessage("Não foi possível carregar os planos."));
  }, [allowed]);

  // Se o cliente já paga menos que o preço do plano, o desconto atual já vem preenchido.
  useEffect(() => {
    const plano = plans.find((p) => p.id === planoAtualId);
    const preco = client.subscription?.priceInCents;
    if (plano && preco != null && preco < plano.monthlyPriceInCents) { setComDesconto(true); setDesconto(textFromCents(plano.monthlyPriceInCents - preco)); }
  }, [plans, planoAtualId, client.subscription?.priceInCents]);

  if (!allowed) return null;
  const podeTrocar = ["TRIAL", "ACTIVE", "SUSPENDED"].includes(client.status);
  const escolhido = plans.find((p) => p.id === planId);
  const precoPlano = escolhido?.monthlyPriceInCents ?? 0;
  const descontoCents = comDesconto ? centsFromText(desconto) : 0;
  const descontoValido = !comDesconto || (Number.isInteger(descontoCents) && descontoCents > 0 && descontoCents < precoPlano);
  const final = escolhido ? precoPlano - (comDesconto && Number.isInteger(descontoCents) ? descontoCents : 0) : null;
  const descontoAtual = (() => { const p = plans.find((x) => x.id === planoAtualId); const preco = client.subscription?.priceInCents; return p && preco != null && preco < p.monthlyPriceInCents ? p.monthlyPriceInCents - preco : 0; })();

  async function salvar(event) {
    event.preventDefault();
    if (busy) return;
    if (!escolhido) return setMessage("Selecione o plano.");
    if (comDesconto) {
      if (descontoCents === null || Number.isNaN(descontoCents)) return setMessage("Informe o valor do desconto. Ex.: 50,00");
      if (descontoCents <= 0) return setMessage("O desconto precisa ser maior que zero. Se não houver desconto, marque \"Não\".");
      if (descontoCents >= precoPlano) return setMessage(`O desconto precisa ser menor que o valor do plano (${money(precoPlano)}).`);
    }
    if (escolhido.id === planoAtualId && final === client.subscription?.priceInCents) {
      return setMessage("Nada foi alterado: o cliente já está neste plano com este valor.");
    }
    const ok = await confirmDialog(
      `${client.name} passará para o ${escolhido.name}` +
      (comDesconto ? ` com desconto de ${money(descontoCents)}: mensalidade de ${money(final)} (plano ${money(precoPlano)}).` : ` com mensalidade de ${money(final)}.`) +
      " Os dados do condomínio são mantidos. O novo valor vale para as próximas cobranças.",
      { title: "Alterar plano do cliente", confirmText: "Salvar plano", cancelText: "Voltar" }
    );
    if (!ok) return;
    setBusy(true); setMessage("");
    try {
      const result = await platformApi.condominiums.changePlan(client.id, escolhido.id, final);
      const sub = result?.subscription ?? {};
      const novo = { ...(client.subscription || {}), ...sub, plan: sub.plan ?? escolhido, planId: escolhido.id, priceInCents: sub.priceInCents ?? final };
      onChanged?.({ subscription: novo });
      setMessage(`Plano salvo: ${escolhido.name}, ${money(novo.priceInCents)}/mês${comDesconto ? ` (desconto de ${money(descontoCents)})` : ""}.`);
      notify(`Plano de ${client.name} salvo.`, "success");
    } catch (error) {
      setMessage(error?.message || "Não foi possível alterar o plano.");
    } finally { setBusy(false); }
  }

  return (
    <section className="ic-client-card">
      <h3>Plano do cliente</h3>
      <p>Plano atual: <strong>{atual?.name ?? "Sem plano"}</strong>{client.subscription?.priceInCents != null ? <> · {money(client.subscription.priceInCents)}/mês</> : null}{descontoAtual > 0 ? <> · desconto de {money(descontoAtual)}</> : null}</p>
      {!podeTrocar ? <p className="ic-client-card-note">Só é possível alterar o plano de clientes ativos, em teste ou suspensos.</p> : (
        <form className="ic-client-card-form" onSubmit={salvar}>
          <label>Plano
            <select value={planId} onChange={(e) => { setPlanId(e.target.value); setMessage(""); }} required>
              <option value="">Selecione</option>
              {plans.map((p) => <option key={p.id} value={p.id}>{p.name} — {money(p.monthlyPriceInCents)}/mês</option>)}
            </select>
          </label>
          <div className="ic-client-card-campo">
            <span>Deseja aplicar desconto para este cliente?</span>
            <div className="ic-client-card-simnao" role="radiogroup" aria-label="Aplicar desconto">
              <button type="button" role="radio" aria-checked={comDesconto} className={comDesconto ? "is-on" : ""} onClick={() => { setComDesconto(true); setMessage(""); }}>Sim</button>
              <button type="button" role="radio" aria-checked={!comDesconto} className={!comDesconto ? "is-on" : ""} onClick={() => { setComDesconto(false); setDesconto(""); setMessage(""); }}>Não</button>
            </div>
          </div>
          {comDesconto && (
            <label>Valor do desconto (R$)
              <input inputMode="decimal" value={desconto} onChange={(e) => { setDesconto(e.target.value); setMessage(""); }} placeholder="Ex.: 50,00" aria-invalid={!descontoValido} />
              <small>Desconto mensal, descontado do valor do plano.</small>
            </label>
          )}
          {escolhido && (
            <div className={`ic-client-card-resumo${descontoValido ? "" : " is-erro"}`} aria-live="polite">
              <span>Plano: <b>{money(precoPlano)}</b></span>
              {comDesconto && <span>Desconto: <b>{Number.isInteger(descontoCents) && descontoCents > 0 ? `− ${money(descontoCents)}` : "—"}</b></span>}
              <span>Mensalidade final: <b>{descontoValido ? money(final) : "confira o desconto"}</b></span>
            </div>
          )}
          <div className="ic-client-card-actions"><button className="ic-client-card-primary" type="submit" disabled={busy || !planId}>{busy ? "Salvando…" : "Salvar plano"}</button></div>
        </form>
      )}
      {message && <p className="ic-client-card-message" role="status">{message}</p>}
    </section>
  );
}

/** Exclui o cliente pela Central, com confirmação digitando o nome. */
export function ClientDeleteZone({ client, onDeleted }) {
  const allowed = usePlatformManager();
  const [open, setOpen] = useState(false);
  const [nome, setNome] = useState("");
  const [motivo, setMotivo] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  if (!allowed) return null;
  const confere = nome.trim().replace(/\s+/g, " ").toLowerCase() === String(client.name ?? "").trim().replace(/\s+/g, " ").toLowerCase();

  async function excluir(event) {
    event.preventDefault();
    if (busy || !confere) return;
    setBusy(true); setMessage("");
    try {
      const result = await platformApi.condominiums.remove(client.id, nome.trim(), motivo.trim());
      notify(`${client.name} foi excluído. ${result?.disabledUsers ?? 0} usuário(s) desativado(s).`, "success");
      onDeleted?.(client.id);
    } catch (error) {
      setMessage(error?.message || "Não foi possível excluir o cliente.");
    } finally { setBusy(false); }
  }

  return (
    <section className="ic-client-card ic-client-danger">
      <h3>Excluir cliente</h3>
      <p>Remove o cliente da Central, cancela a assinatura e as cobranças em aberto e bloqueia o acesso de todos os usuários do condomínio (síndico, porteiros e moradores). O histórico financeiro e a auditoria ficam guardados.</p>
      {!open ? <button type="button" className="ic-client-card-danger" onClick={() => { setOpen(true); setMessage(""); }}>Excluir este cliente</button> : (
        <form className="ic-client-card-form" onSubmit={excluir}>
          <label className="ic-client-card-wide">Para confirmar, digite o nome do cliente: <strong>{client.name}</strong>
            <input value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="off" placeholder={client.name} />
          </label>
          <label className="ic-client-card-wide">Motivo (opcional)
            <input value={motivo} maxLength={500} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: contrato encerrado" />
          </label>
          <div className="ic-client-card-actions">
            <button className="ic-client-card-danger" type="submit" disabled={busy || !confere}>{busy ? "Excluindo…" : "Excluir definitivamente"}</button>
            <button className="ic-client-card-secondary" type="button" disabled={busy} onClick={() => { setOpen(false); setNome(""); setMotivo(""); }}>Cancelar</button>
          </div>
        </form>
      )}
      {message && <p className="ic-client-card-message" role="alert">{message}</p>}
    </section>
  );
}
