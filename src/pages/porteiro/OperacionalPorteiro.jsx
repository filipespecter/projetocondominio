import { useEffect, useState } from "react";
import authApi from "../../Services/authApi.js";
import RegistrosOperacionais from "../../components/RegistrosOperacionais.jsx";

// 28/12/2026: controle diário COMPESA / Poço feito pela portaria.
export default function OperacionalPorteiro() {
  const [nome, setNome] = useState("");
  useEffect(() => { authApi.me().then((u) => setNome(u?.name ?? "")).catch(() => {}); }, []);
  return (
    <div style={{ display: "grid", gap: "18px", minWidth: 0 }}>
      <header>
        <h1 style={{ margin: 0, fontSize: "clamp(1.4rem,2.6vw,1.9rem)", color: "#2e1065" }}>Operacional / COMPESA</h1>
        <p style={{ margin: "6px 0 0", color: "#4b5563" }}>Registre todos os dias a leitura do hidrômetro e a situação do poço. Você pode corrigir os seus registros enquanto o plantão estiver aberto.</p>
      </header>
      <RegistrosOperacionais modo="porteiro" nomeResponsavel={nome} />
    </div>
  );
}
