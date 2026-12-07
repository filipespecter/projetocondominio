import { useState } from "react";
import configurationApi from "../Services/configurationApi.js";
import { notify } from "./GlobalDialogs.jsx";

// Preferências do síndico: antecedência mínima para o morador pedir reserva ou
// serviço, e e-mails que recebem alertas de situações escolhidas.

export const OPCOES_ANTECEDENCIA = [
  { horas: 0, texto: "Sem antecedência mínima" },
  { horas: 24, texto: "24 horas" },
  { horas: 48, texto: "2 dias" },
  { horas: 72, texto: "3 dias" },
  { horas: 168, texto: "7 dias" },
];

export const EVENTOS_ALERTA = [
  { id: "reservaCriada", titulo: "Nova reserva", descricao: "Morador pediu uma área comum." },
  { id: "reservaCancelada", titulo: "Reserva cancelada", descricao: "Morador cancelou uma reserva." },
  { id: "servicoApartamento", titulo: "Serviço no apartamento", descricao: "Morador pediu entrada de prestador." },
  { id: "sugestao", titulo: "Sugestão ou reclamação", descricao: "Mensagem enviada por morador." },
  { id: "ocorrencia", titulo: "Ocorrência da portaria", descricao: "Registro no livro de ocorrências." },
  { id: "retiradaSemCodigo", titulo: "Encomenda sem código", descricao: "Baixa feita pela opção 3." },
  { id: "visitaSemCodigo", titulo: "Visita sem código", descricao: "Entrada liberada sem o QR do convite." },
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_EMAILS = 10;

export default function PreferenciasReservasAlertas({ preferencias, setPreferencias }) {
  const [novoEmail, setNovoEmail] = useState("");
  const [testando, setTestando] = useState(false);
  const emails = Array.isArray(preferencias.emailsAlerta) ? preferencias.emailsAlerta : [];
  const alertas = preferencias.alertasEmail ?? {};
  const antecedencia = Number(preferencias.antecedenciaReservaHoras ?? 0);

  function adicionar() {
    const email = novoEmail.trim().toLowerCase();
    if (!email) return;
    if (!EMAIL_RE.test(email)) {
      notify("Informe um e-mail válido.", "error");
      return;
    }
    if (emails.includes(email)) {
      notify("Este e-mail já está na lista.", "error");
      return;
    }
    if (emails.length >= MAX_EMAILS) {
      notify(`Informe no máximo ${MAX_EMAILS} e-mails.`, "error");
      return;
    }
    setPreferencias({ ...preferencias, emailsAlerta: [...emails, email] });
    setNovoEmail("");
  }

  async function testar() {
    if (!emails.length) {
      notify("Adicione pelo menos um e-mail antes de testar.", "error");
      return;
    }
    setTestando(true);
    try {
      const r = await configurationApi.testAlertEmails(emails);
      notify(
        r?.falhas?.length
          ? `E-mail de teste enviado para ${r.enviados}; falhou para ${r.falhas.map((f) => f.email).join(", ")}.`
          : `E-mail de teste enviado para ${r?.enviados ?? emails.length} endereço(s).`,
        r?.falhas?.length ? "error" : "success"
      );
    } catch (e) {
      notify(e?.message || "Não foi possível enviar o e-mail de teste.", "error");
    } finally {
      setTestando(false);
    }
  }

  return (
    <div className="ic-pref-extra">
      <section className="ic-pref-box">
        <h3>Reservas e serviços no apartamento</h3>
        <p>Com quanto tempo de antecedência o morador precisa pedir. Síndico e portaria podem lançar a qualquer momento.</p>
        <label className="ic-pref-field">
          Antecedência mínima
          <select
            value={antecedencia}
            onChange={(e) => setPreferencias({ ...preferencias, antecedenciaReservaHoras: Number(e.target.value) })}
          >
            {OPCOES_ANTECEDENCIA.map((o) => (
              <option key={o.horas} value={o.horas}>{o.texto}</option>
            ))}
          </select>
        </label>
      </section>

      <section className="ic-pref-box">
        <h3>Alertas por e-mail</h3>
        <p>Os e-mails abaixo recebem um aviso quando acontecer uma das situações marcadas.</p>
        <div className="ic-pref-emails">
          <input
            type="email"
            placeholder="ex.: administracao@condominio.com.br"
            value={novoEmail}
            onChange={(e) => setNovoEmail(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                adicionar();
              }
            }}
            aria-label="Novo e-mail de alerta"
          />
          <button type="button" onClick={adicionar}>Adicionar</button>
          <button type="button" className="ic-pref-sec" disabled={testando || !emails.length} onClick={testar}>
            {testando ? "Enviando…" : "Enviar e-mail de teste"}
          </button>
        </div>
        {emails.length ? (
          <ul className="ic-pref-chips">
            {emails.map((email) => (
              <li key={email}>
                {email}
                <button
                  type="button"
                  aria-label={`Remover ${email}`}
                  onClick={() => setPreferencias({ ...preferencias, emailsAlerta: emails.filter((e) => e !== email) })}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <small className="ic-pref-vazio">Nenhum e-mail cadastrado.</small>
        )}
        <div className="ic-pref-eventos">
          {EVENTOS_ALERTA.map((ev) => (
            <label key={ev.id} className={alertas[ev.id] ? "ic-pref-evento ic-pref-evento-on" : "ic-pref-evento"}>
              <input
                type="checkbox"
                checked={alertas[ev.id] === true}
                onChange={(e) => setPreferencias({ ...preferencias, alertasEmail: { ...alertas, [ev.id]: e.target.checked } })}
              />
              <span>
                <strong>{ev.titulo}</strong>
                <small>{ev.descricao}</small>
              </span>
            </label>
          ))}
        </div>
        <small className="ic-pref-dica">Clique em "Salvar preferências" para gravar as mudanças.</small>
      </section>
    </div>
  );
}
