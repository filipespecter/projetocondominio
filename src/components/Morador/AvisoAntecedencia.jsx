import { useEffect, useState } from "react";
import configurationApi from "../../Services/configurationApi.js";

// Mostra ao morador a antecedência mínima definida pelo síndico.
const ROTULO = { 24: "24 horas", 48: "2 dias", 72: "3 dias", 168: "7 dias" };

export default function AvisoAntecedencia({ oQue = "o pedido" }) {
  const [horas, setHoras] = useState(0);
  useEffect(() => {
    let ativo = true;
    configurationApi
      .bookingRules()
      .then((r) => ativo && setHoras(Number(r?.antecedenciaReservaHoras) || 0))
      .catch(() => {});
    return () => {
      ativo = false;
    };
  }, []);
  if (!horas) return null;
  return (
    <p className="ic-aviso-antecedencia" role="note">
      ⏱️ Este condomínio pede <strong>{ROTULO[horas] ?? `${horas} horas`}</strong> de antecedência para {oQue}.
    </p>
  );
}
