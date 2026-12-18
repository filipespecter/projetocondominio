import {
  useEffect,
  useState,
} from "react";

import {
  Navigate,
  useLocation,
} from "react-router-dom";

import authApi, {
  tipoFrontendAceitaRole,
} from "../Services/authApi.js";

function ProtectedRoute({
  children,
  tipoPermitido,
}) {
  const location =
    useLocation();

  const [
    status,
    setStatus,
  ] = useState("CHECKING");

  useEffect(() => {
    let mounted = true, retry;

    async function validar() {
      try {
        const user =
          await authApi.me();

        if (!mounted) {
          return;
        }

        if (
          !user ||
          !tipoFrontendAceitaRole(
            tipoPermitido,
            user.role
          )
        ) {
          authApi.clearAuthTokens();

          setStatus(
            "FORBIDDEN"
          );

          return;
        }

        if (
          tipoPermitido !== "platform" &&
          !user.condominiumId
        ) {
          authApi.clearAuthTokens();

          setStatus(
            "FORBIDDEN"
          );

          return;
        }

        setStatus(
          "AUTHORIZED"
        );
      } catch (error) {
        if (mounted && (error.status===0 || error.status===408 || error.status===429 || error.status>=500)) {
          setStatus("RETRY");
          retry=setTimeout(validar,10000);
          return;
        }
        if (!mounted) {
          return;
        }

        authApi.clearAuthTokens();

        setStatus(
          "UNAUTHENTICATED"
        );
      }
    }

    validar();

    return () => {
      mounted = false;
      clearTimeout(retry);
    };
  }, [tipoPermitido]);

  if (
    status === "CHECKING" || status === "RETRY"
  ) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          background: "#f4f6f8",
          color: "#374151",
          fontFamily: "Arial",
          fontWeight: 700,
        }}
      >
        {status==="RETRY"?"Conexão indisponível. Tentando reconectar…":"Validando sessão..."}
      </div>
    );
  }

  if (
    status !== "AUTHORIZED"
  ) {
    return (
      <Navigate
        to={`/login/${tipoPermitido}`}
        state={{
          from: location,
        }}
        replace
      />
    );
  }

  return children;
}

export default ProtectedRoute;
