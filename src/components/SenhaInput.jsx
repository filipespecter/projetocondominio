import { useState } from "react";
import { FaEye, FaEyeSlash } from "react-icons/fa";
import "../styles/senhaInput.css";

/**
 * Campo de senha com o botão "olhinho" para mostrar/ocultar o que foi digitado.
 * Aceita as mesmas propriedades de um <input>.
 */
export default function SenhaInput({ style, className = "", wrapperStyle, mostrar = false, ...props }) {
  const [oculto, setOculto] = useState(null);
  // `mostrar` deixa a senha visível (ex.: senha recém-gerada); o olhinho continua alternando.
  const visivel = oculto === null ? mostrar : !oculto;
  const setVisivel = (fn) => setOculto(!fn(visivel));
  return (
    <span className="ic-senha-input" style={wrapperStyle}>
      <input
        {...props}
        className={className}
        style={{ ...(style || {}), paddingRight: 46 }}
        type={visivel ? "text" : "password"}
      />
      <button
        type="button"
        className="ic-senha-olho"
        onClick={() => setVisivel((v) => !v)}
        aria-label={visivel ? "Ocultar senha" : "Mostrar senha"}
        title={visivel ? "Ocultar senha" : "Mostrar senha"}
        tabIndex={-1}
      >
        {visivel ? <FaEyeSlash /> : <FaEye />}
      </button>
    </span>
  );
}
