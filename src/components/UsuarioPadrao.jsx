import { useEffect, useRef, useState } from "react";
import usernameApi from "../Services/usernameApi.js";
import { confirmDialog } from "./GlobalDialogs.jsx";
import "../styles/usuarioPadrao.css";

export const USUARIO_MAX = 15;
const limpar = (v) => String(v ?? "").toLowerCase().replace(/\s+/g, "").slice(0, USUARIO_MAX);

/**
 * 22/12/2026: usuário fora do padrão é só uma sugestão, não uma proibição.
 * Antes de criar, mostra o padrão sugerido e pergunta se quer criar assim mesmo.
 * Devolve true para seguir com o cadastro. Se a conferência falhar, não atrapalha o cadastro.
 */
export async function confirmarUsuarioPadrao(usuario, nome) {
  const u = limpar(usuario);
  if (!u) return true;
  let d;
  try { d = await usernameApi.padrao(u, nome); } catch { return true; }
  if (!d || d.segue !== false) return true;
  const sugestao = d.sugestao ? `\n\nSugestão para esta pessoa: ${d.sugestao}` : "";
  return confirmDialog(
    `Para padronização dos usuários, sugerimos: primeiro nome + outro nome + sigla do condomínio + número (ex.: ${d.exemplo || "carloseduarvi01"}).${sugestao}\n\nTem certeza de que deseja criar o usuário "${u}" desta forma?`,
    { title: "Usuário fora do padrão", confirmText: "Criar assim mesmo", cancelText: "Voltar e ajustar" }
  );
}

/**
 * Campo "Usuário de login" com o padrão do InfinityCondo:
 * primeiro nome + outro nome (escolhido aqui) + sigla do condomínio + número, até 15 caracteres.
 *
 * - Cadastro novo: gera sozinho a partir do nome até a pessoa editar o campo à mão.
 * - Edição: só confere se o usuário digitado já existe no sistema.
 * - Central: passe `central` + `condominioId` (+ `sigla`).
 */
export default function UsuarioPadrao({
  nome = "", value = "", onChange, novo = true, ignorarUserId = null, central = false, condominioId = null, sigla = "",
  inputStyle, className = "", inputClassName = "", disabled = false, id, required = false, onSigla,
}) {
  const [manual, setManual] = useState(!novo);
  const [outro, setOutro] = useState("");
  const [opcoes, setOpcoes] = useState([]);
  const [info, setInfo] = useState(null);
  const [status, setStatus] = useState(null); // {disponivel, mensagem}
  const original = useRef(String(value ?? "").toLowerCase());
  const onChangeRef = useRef(onChange);
  const onSiglaRef = useRef(onSigla);
  useEffect(() => { onChangeRef.current = onChange; onSiglaRef.current = onSigla; });

  // Sugestão automática enquanto o campo não foi editado à mão.
  useEffect(() => {
    if (!novo || manual || disabled) return undefined;
    const n = String(nome).trim();
    if (n.length < 2) { setOpcoes([]); setInfo(null); return undefined; }
    let vivo = true;
    const t = setTimeout(async () => {
      try {
        const d = central ? await usernameApi.central.sugerir(condominioId, n, outro, sigla) : await usernameApi.sugerir(n, outro);
        if (!vivo) return;
        setOpcoes(d.opcoes ?? []);
        setInfo(d);
        if (d.siglaPadrao && onSiglaRef.current) onSiglaRef.current(d.siglaPadrao);
        if (d.usuario) { onChangeRef.current?.(d.usuario); setStatus({ disponivel: true, mensagem: null }); }
      } catch { if (vivo) setInfo(null); }
    }, 350);
    return () => { vivo = false; clearTimeout(t); };
  }, [nome, outro, sigla, manual, novo, central, condominioId, disabled]);

  // Conferência do que foi digitado à mão (ou alterado na edição).
  useEffect(() => {
    if (!manual || disabled) return undefined;
    const u = limpar(value);
    if (!u || (!novo && u === original.current)) { setStatus(null); return undefined; }
    let vivo = true;
    const t = setTimeout(async () => {
      try {
        const d = central ? await usernameApi.central.disponivel(u, ignorarUserId) : await usernameApi.disponivel(u, ignorarUserId);
        if (vivo) setStatus({ disponivel: Boolean(d.disponivel), mensagem: d.mensagem ?? null });
      } catch { if (vivo) setStatus(null); }
    }, 400);
    return () => { vivo = false; clearTimeout(t); };
  }, [value, manual, novo, central, ignorarUserId, disabled]);

  // Aviso (não bloqueia) quando o usuário digitado foge do padrão.
  const [foraDoPadrao, setForaDoPadrao] = useState(null);
  useEffect(() => {
    if (central || !novo || !manual || disabled) { setForaDoPadrao(null); return undefined; }
    const u = limpar(value);
    if (u.length < 3) { setForaDoPadrao(null); return undefined; }
    let vivo = true;
    const t = setTimeout(async () => {
      try { const d = await usernameApi.padrao(u, nome); if (vivo) setForaDoPadrao(d?.segue === false ? d : null); } catch { if (vivo) setForaDoPadrao(null); }
    }, 500);
    return () => { vivo = false; clearTimeout(t); };
  }, [value, nome, manual, novo, central, disabled]);

  const erro = status && !status.disponivel ? status.mensagem || "Já existe usuário cadastrado no sistema, use outro." : null;
  const ok = status?.disponivel && !erro && String(value).length >= 3;

  return (
    <div className={`ic-usuario-padrao ${className}`}>
      <div className="ic-usuario-padrao-campo">
        <input
          id={id}
          className={`${inputClassName}${erro ? " is-erro" : ok ? " is-ok" : ""}`}
          style={inputStyle}
          value={value}
          maxLength={USUARIO_MAX}
          required={required}
          disabled={disabled}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={Boolean(erro)}
          placeholder="Ex.: carlosedurbe01"
          onChange={(e) => { setManual(true); onChange?.(limpar(e.target.value)); }}
        />
        {ok && <span className="ic-usuario-padrao-selo">✓ Disponível</span>}
      </div>
      {novo && !manual && opcoes.length > 1 && (
        <div className="ic-usuario-padrao-opcoes" role="group" aria-label="Outro nome usado no usuário">
          <span>Outro nome:</span>
          {opcoes.map((o) => (
            <button type="button" key={o} className={o === (info?.outro ?? outro) ? "is-ativo" : ""} onClick={() => setOutro(o)}>{o}</button>
          ))}
        </div>
      )}
      {erro && <span className="ic-usuario-padrao-erro" role="alert">{erro}</span>}
      {!erro && foraDoPadrao && (
        <span className="ic-usuario-padrao-aviso" role="status">
          Fora do padrão sugerido{foraDoPadrao.sugestao ? <> (ex.: <button type="button" onClick={() => { onChange?.(foraDoPadrao.sugestao); }}>{foraDoPadrao.sugestao}</button>)</> : null}. Você pode manter, mas vamos pedir confirmação ao salvar.
        </span>
      )}
      {erro && novo && manual ? (
        <button type="button" className="ic-usuario-padrao-refazer" onClick={() => setManual(false)}>Gerar pelo padrão</button>
      ) : erro ? null : novo && !manual && info?.usuario ? (
        <span className="ic-usuario-padrao-ajuda">Gerado: nome + {info.outro || "nome"} + {info.sigla} + número (até {USUARIO_MAX}). Você pode editar.</span>
      ) : novo && manual ? (
        <button type="button" className="ic-usuario-padrao-refazer" onClick={() => setManual(false)}>Gerar pelo padrão</button>
      ) : (
        <span className="ic-usuario-padrao-ajuda">Até {USUARIO_MAX} caracteres, único no sistema.</span>
      )}
    </div>
  );
}
