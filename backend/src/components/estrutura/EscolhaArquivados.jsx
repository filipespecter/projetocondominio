import { RotateCcw, Plus, X } from "lucide-react";

/**
 * Aparece quando o número a criar já existe num apartamento arquivado que tem histórico
 * (morador já removido, encomendas, visitas…). Nada é perdido em nenhuma das opções.
 */
export default function EscolhaArquivados({ unidades = [], ocupado = false, onEscolher, onCancelar }) {
  if (!unidades.length) return null;
  const varias = unidades.length > 1;
  return (
    <div className="ic-arquivados" role="alertdialog" aria-labelledby="ic-arquivados-titulo">
      <strong id="ic-arquivados-titulo">
        {varias ? `${unidades.length} apartamentos arquivados` : "Apartamento arquivado"} com histórico: {unidades.join(", ")}
      </strong>
      <p>
        {varias ? "Esses números já existiram" : "Esse número já existiu"} e {varias ? "foram excluídos" : "foi excluído"} com registros ligados
        (morador removido, encomendas, visitas ou ocorrências). Escolha como seguir:
      </p>
      <div className="ic-arquivados-acoes">
        <button type="button" disabled={ocupado} onClick={() => onEscolher("REACTIVATE")}>
          <RotateCcw size={16} /> Reativar com o histórico
        </button>
        <button type="button" disabled={ocupado} onClick={() => onEscolher("NEW")}>
          <Plus size={16} /> Criar novo (o antigo fica só no histórico)
        </button>
        <button type="button" className="ic-arquivados-cancelar" disabled={ocupado} onClick={onCancelar}>
          <X size={16} /> Voltar
        </button>
      </div>
      <small>Moradores excluídos continuam excluídos. No "Criar novo", o antigo passa a se chamar "{unidades[0]} (arquivado …)".</small>
    </div>
  );
}
