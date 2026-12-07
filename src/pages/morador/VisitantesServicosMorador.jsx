import { useLocation, useNavigate } from "react-router-dom";
import VisitantesMorador from "./VisitantesMorador";
import ServicosApartamentoMorador from "./ServicosApartamentoMorador";
import "../../styles/visitantesServicos.css";

// Tela única do morador: convites de visitantes e serviço no apartamento.
// Os endereços antigos continuam valendo e abrem a aba correspondente.

const ABAS = [
  { id: "visitantes", rota: "/dashboard/morador/visitantes", texto: "Convites de visitantes", icone: "🎟️" },
  { id: "servicos", rota: "/dashboard/morador/servicos-apartamento", texto: "Serviço no apartamento", icone: "🛠️" },
];

export default function VisitantesServicosMorador() {
  const location = useLocation();
  const navigate = useNavigate();
  const aba = location.pathname.includes("servicos-apartamento") ? "servicos" : "visitantes";

  return (
    <div className="ic-vs">
      <nav className="ic-vs-tabs" role="tablist" aria-label="Visitantes e serviços">
        {ABAS.map((a) => (
          <button
            key={a.id}
            type="button"
            role="tab"
            aria-selected={aba === a.id}
            className={aba === a.id ? "ic-vs-tab ic-vs-tab-on" : "ic-vs-tab"}
            onClick={() => navigate(a.rota)}
          >
            <span aria-hidden="true">{a.icone}</span> {a.texto}
          </button>
        ))}
      </nav>
      <div role="tabpanel">{aba === "servicos" ? <ServicosApartamentoMorador /> : <VisitantesMorador />}</div>
    </div>
  );
}
