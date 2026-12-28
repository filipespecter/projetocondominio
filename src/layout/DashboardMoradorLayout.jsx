import GlobalSearch from "../components/GlobalSearch.jsx";
import ResponsiveNavigation from "../components/ResponsiveNavigation.jsx";
import {
  Outlet,
  Link,
  useLocation,
  useNavigate
} from "react-router-dom";

import { FiHome, FiVolume2, FiPackage, FiCalendar, FiLogOut, FiMessageSquare, FiUsers } from "react-icons/fi";

import { useEffect, useState } from "react";
import logoStar from "../assets/images/logo-star-infinity-simbolo.png";
import authApi from "../Services/authApi.js";
import { rotuloUnidade } from "../utils/unidade.js";
import { buildCondominiumThemeVariables } from "../utils/condominiumTheme.js";
import NotificationCenter from "../components/NotificationCenter.jsx";
import { useValidacaoEstilizada } from "../utils/validacaoEstilizada.js";
import "../styles/moradorAjustes.css";

function DashboardMoradorLayout() {

  const location = useLocation();

  const navigate = useNavigate();

  const [moradorLogado, setMoradorLogado] =
    useState(null);

  /* =========================
     CARREGAR SESSÃO
  ========================= */

  const [themeVariables, setThemeVariables] = useState(() => buildCondominiumThemeVariables());

  // Avisos de campos obrigatórios no padrão visual do sistema (sem balão nativo do navegador).
  useValidacaoEstilizada();

  useEffect(() => {
    let mounted = true;

    async function carregarUsuario() {
      try {
        const user =
          await authApi.me();

        setThemeVariables(buildCondominiumThemeVariables(user));

        if (!mounted) {
          return;
        }

        if (
          user?.role !==
          "RESIDENT"
        ) {
          navigate(
            "/login/morador",
            {
              replace: true,
            }
          );

          return;
        }

        setMoradorLogado({
          ...user,
          nome:
            user.name ??
            "Morador",
          apartamento:
            user.resident
              ?.apartment
              ?.number ??
            user.resident
              ?.apartment
              ?.unit ??
            "-",
          unidade:
            rotuloUnidade(
              user.resident?.apartment
            ),
          // 28/12/2026: quantidade de unidades do mesmo login.
          totalUnidades:
            Array.isArray(user.residents) ? user.residents.length : 1,
        });
      } catch {
        if (mounted) {
          navigate(
            "/login/morador",
            {
              replace: true,
            }
          );
        }
      }
    }

    carregarUsuario();

    return () => {
      mounted = false;
    };
  }, [navigate]);

  function active(path) {

    return location.pathname === path;

  }

  /* =========================
     LOGOUT
  ========================= */

  // 28/12/2026: morador com várias unidades — sai e volta ao login para escolher outra.
  function trocarUnidade() {
    authApi
      .logout()
      .finally(() => {
        navigate("/login/morador", { replace: true });
      });
  }

  function sair() {
    authApi
      .logout()
      .finally(() => {
        navigate(
          "/",
          {
            replace: true,
          }
        );
      });
  }

  return (

    <div className="app-dashboard-shell ic-morador-shell" style={{ ...styles.container, ...themeVariables }}>

      
      <NotificationCenter />
{/* SIDEBAR */}

      <ResponsiveNavigation><aside className="app-dashboard-sidebar" style={styles.sidebar}>

        <div style={styles.sidebarGlow}></div>
        <div style={styles.sidebarGrid}></div>

        <div>

          {/* LOGO */}

          <div style={styles.logoBox}>

            <div style={styles.logoIcon}>
              <img
                src={logoStar}
                alt="Star Infinity Code"
                style={styles.logoImage}
              />
            </div>

            <div>

              <h2 style={styles.logo}>
                InfinityCondo
              </h2>

              <p style={styles.logoSub}>
                Portal Residencial
              </p>

            </div>

          </div>

          {/* USUÁRIO */}

          <div style={styles.userBox}>

            <div style={styles.avatar}>
              👤
            </div>

            <div>

              <div style={styles.userName}>
                {moradorLogado?.nome ||
                  "Morador"}
              </div>

              <div style={styles.userRole}>
                {moradorLogado?.unidade ||
                  `Apartamento ${moradorLogado?.apartamento || "-"}`}
              </div>

            </div>

          </div>

          {/* MENU */}

          <div style={styles.menuLabel}>
            MENU DO MORADOR
          </div>

          <nav style={styles.menu}>

            <Link
              to="/dashboard/morador"
              style={{
                ...styles.item,
                ...(active("/dashboard/morador")
                  ? styles.active
                  : {})
              }}
            >
              <span style={styles.menuIcon}>
                <FiHome />
              </span>

              <span>
                Dashboard
              </span>
            </Link>

            <Link
              to="/dashboard/morador/avisos"
              style={{
                ...styles.item,
                ...(active("/dashboard/morador/avisos")
                  ? styles.active
                  : {})
              }}
            >
              <span style={styles.menuIcon}>
                <FiVolume2 />
              </span>

              <span>
                Avisos
              </span>
            </Link>

            <Link
              to="/dashboard/morador/visitantes"
              style={{
                ...styles.item,
...(active("/dashboard/morador/visitantes") || active("/dashboard/morador/servicos-apartamento")
                  ? styles.active
                  : {})
              }}
            >
              <span style={styles.menuIcon}>
                <FiUsers />
              </span>

<span>
                Visitantes e serviços
              </span>
            </Link>

            <Link
              to="/dashboard/morador/assembleias"
              style={{
                ...styles.item,
                ...(active("/dashboard/morador/assembleias")
                  ? styles.active
                  : {})
              }}
            >
              <span style={styles.menuIcon}>
                <FiHome />
              </span>

              <span>
                Assembleias
              </span>
            </Link>



            <Link
              to="/dashboard/morador/encomendas"
              style={{
                ...styles.item,
                ...(active("/dashboard/morador/encomendas")
                  ? styles.active
                  : {})
              }}
            >
              <span style={styles.menuIcon}>
                <FiPackage />
              </span>

              <span>
                Encomendas
              </span>
            </Link>

            <Link
              to="/dashboard/morador/reservas"
              style={{
                ...styles.item,
                ...(active("/dashboard/morador/reservas")
                  ? styles.active
                  : {})
              }}
            >
              <span style={styles.menuIcon}>
                <FiCalendar />
              </span>

              <span>
                Reservas
              </span>
            </Link>

            <Link
              to="/dashboard/morador/sugestoes"
              style={{
                ...styles.item,
                ...(active("/dashboard/morador/sugestoes")
                  ? styles.active
                  : {})
              }}
            >
              <span style={styles.menuIcon}>
                <FiMessageSquare />
              </span>

              <span>
                Sugestões / Reclamações
              </span>
            </Link>

          </nav>

        </div>

        {/* FOOTER */}

        <div style={styles.sidebarFooter}>

          <div style={styles.footerCard}>

            <p style={styles.footerTitle}>
              Portal do Morador
            </p>

            <p style={styles.footerText}>
              Acompanhe avisos, encomendas, reservas e solicitações do condomínio.
            </p>

          </div>

          {moradorLogado?.totalUnidades > 1 && (
            <button
              type="button"
              style={{ ...styles.logout, margin: "0 0 10px 0", boxSizing: "border-box" }}
              onClick={trocarUnidade}
              title="Sair e entrar em outra unidade"
            >
              <FiHome />
              Unidade {moradorLogado?.unidade}: trocar
            </button>
          )}

          <button
            style={{ ...styles.logout, marginLeft: 0, boxSizing: "border-box" }}
            onClick={sair}
          >

            <FiLogOut />

            Encerrar sessão

          </button>

        </div>

      </aside></ResponsiveNavigation>

      {/* CONTEÚDO */}

      <main className="app-dashboard-content" style={styles.content}>

        <GlobalSearch />
          <Outlet />

      </main>

    </div>

  );

}

const styles = {

  container: {
    display: "flex",
    minHeight: "100vh",
    background:
      "radial-gradient(circle at top right,rgb(var(--ic-primary-bright-rgb) / 0.12),transparent 30%), linear-gradient(180deg,#ffffff,#f8f5ff)",
    fontFamily: "Arial"
  },

  sidebar: {
    width: "306px",
    minWidth: "306px",
    minHeight: "100vh",
    background:
      "radial-gradient(circle at top left,rgb(var(--ic-primary-bright-rgb) / 0.26),transparent 30%), radial-gradient(circle at bottom right,rgba(59,130,246,0.14),transparent 32%), linear-gradient(180deg,#1e1b4b,var(--ic-primary-deepest),var(--ic-primary-deep),var(--ic-primary-strong))",
    color: "white",
    padding: "26px 20px",
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
    boxShadow:
      "12px 0 44px rgba(88,28,135,0.22), inset -1px 0 0 rgba(255,255,255,0.10)",
    position: "relative",
    overflow: "hidden",
    boxSizing: "border-box"
  },

  sidebarGlow: {
    position: "absolute",
    width: "220px",
    height: "220px",
    borderRadius: "50%",
    background: "rgb(var(--ic-primary-bright-rgb) / 0.20)",
    filter: "blur(55px)",
    top: "-80px",
    right: "-90px",
    pointerEvents: "none"
  },

  sidebarGrid: {
    position: "absolute",
    inset: 0,
    backgroundImage:
      "linear-gradient(rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(90deg,rgba(255,255,255,0.05) 1px, transparent 1px)",
    backgroundSize: "36px 36px",
    opacity: 0.45,
    pointerEvents: "none"
  },

  logoBox: {
    display: "flex",
    alignItems: "center",
    gap: "14px",
    marginBottom: "22px",
    position: "relative",
    zIndex: 2,
    padding: "12px",
    borderRadius: "24px",
    background:
      "linear-gradient(135deg,rgba(255,255,255,0.13),rgba(255,255,255,0.06))",
    border: "1px solid rgba(255,255,255,0.14)",
    boxShadow: "0 16px 34px rgba(0,0,0,0.14)"
  },

  logoIcon: {
    width: "62px",
    height: "62px",
    borderRadius: "22px",
    background:
      "linear-gradient(135deg,rgba(255,255,255,0.18),rgba(255,255,255,0.08))",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    boxShadow:
      "inset 0 0 0 1px rgba(255,255,255,0.14), 0 14px 30px rgba(0,0,0,0.18)",
    backdropFilter: "blur(12px)",
    overflow: "hidden",
    flexShrink: 0
  },

  logoImage: {
    width: "100%",
    height: "100%",
    objectFit: "contain",
    padding: "7px",
    boxSizing: "border-box"
  },

  logo: {
    margin: 0,
    fontSize: "21px",
    fontWeight: "900",
    letterSpacing: "-0.3px"
  },

  logoSub: {
    margin: "4px 0 0",
    color: "rgba(255,255,255,0.72)",
    fontSize: "12px",
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: "0.8px"
  },

  statusBox: {
    display: "inline-flex",
    alignItems: "center",
    gap: "9px",
    background: "rgba(255,255,255,0.12)",
    border: "1px solid rgba(255,255,255,0.18)",
    padding: "9px 12px",
    borderRadius: "999px",
    marginBottom: "18px",
    position: "relative",
    zIndex: 2
  },

  statusDot: {
    width: "9px",
    height: "9px",
    borderRadius: "50%",
    background: "var(--ic-primary-bright)",
    boxShadow: "0 0 0 5px rgb(var(--ic-primary-bright-rgb) / 0.18)"
  },

  statusText: {
    fontSize: "12px",
    fontWeight: "900",
    color: "var(--ic-primary-soft-4)"
  },

  userBox: {
    background: "rgba(255,255,255,0.11)",
    border: "1px solid rgba(255,255,255,0.14)",
    borderRadius: "24px",
    padding: "16px",
    display: "flex",
    alignItems: "center",
    gap: "13px",
    marginBottom: "26px",
    boxShadow: "0 14px 30px rgba(0,0,0,0.14)",
    backdropFilter: "blur(12px)",
    position: "relative",
    zIndex: 2
  },

  avatar: {
    width: "52px",
    height: "52px",
    borderRadius: "18px",
    background: "linear-gradient(135deg,var(--ic-primary),var(--ic-primary-bright))",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "25px",
    flexShrink: 0,
    boxShadow: "0 12px 24px rgb(var(--ic-primary-bright-rgb) / 0.24)"
  },

  userName: {
    fontSize: "16px",
    fontWeight: "900",
    marginBottom: "3px"
  },

  userRole: {
    fontSize: "12px",
    color: "rgba(255,255,255,0.72)",
    fontWeight: "700"
  },

  userShift: {
    marginTop: "5px",
    color: "var(--ic-primary-border-soft)",
    fontSize: "12px",
    fontWeight: "800"
  },

  menuLabel: {
    color: "rgba(255,255,255,0.42)",
    fontSize: "11px",
    fontWeight: "900",
    letterSpacing: "1.5px",
    margin: "0 0 12px 6px",
    position: "relative",
    zIndex: 2
  },

  menu: {
    display: "flex",
    flexDirection: "column",
    gap: "10px",
    position: "relative",
    zIndex: 2
  },

  item: {
    color: "rgba(255,255,255,0.86)",
    textDecoration: "none",
    padding: "14px 15px",
    borderRadius: "17px",
    display: "flex",
    alignItems: "center",
    gap: "12px",
    background: "rgba(255,255,255,0.075)",
    border: "1px solid rgba(255,255,255,0.08)",
    transition: "0.2s",
    fontWeight: "850",
    fontSize: "14px"
  },

  menuItem: {
    color: "rgba(255,255,255,0.86)",
    textDecoration: "none",
    padding: "14px 15px",
    borderRadius: "17px",
    display: "flex",
    alignItems: "center",
    gap: "12px",
    background: "rgba(255,255,255,0.075)",
    border: "1px solid rgba(255,255,255,0.08)",
    transition: "0.2s",
    fontWeight: "850",
    fontSize: "14px"
  },

  menuIcon: {
    width: "35px",
    height: "35px",
    borderRadius: "13px",
    background: "rgba(255,255,255,0.11)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "15px",
    flexShrink: 0
  },

  active: {
    background: "linear-gradient(135deg,var(--ic-primary-strong),var(--ic-primary-bright))",
    color: "white",
    border: "1px solid rgba(255,255,255,0.24)",
    boxShadow: "0 14px 28px rgb(var(--ic-primary-bright-rgb) / 0.28)"
  },

  sidebarFooter: {
    marginTop: "24px",
    position: "relative",
    zIndex: 2
  },

  footerCard: {
    background: "rgba(255,255,255,0.09)",
    border: "1px solid rgba(255,255,255,0.12)",
    borderRadius: "22px",
    padding: "16px",
    marginBottom: "14px",
    boxShadow: "0 12px 26px rgba(0,0,0,0.10)"
  },

  footerTitle: {
    margin: 0,
    fontSize: "14px",
    fontWeight: "900"
  },

  footerText: {
    margin: "7px 0 0",
    color: "rgba(255,255,255,0.64)",
    fontSize: "12px",
    lineHeight: "1.45"
  },

  logout: {
    width: "100%",
    border: "1px solid rgba(255,255,255,0.14)",
    background: "rgba(255,255,255,0.11)",
    color: "white",
    padding: "14px",
    borderRadius: "16px",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "10px",
    fontWeight: "900"
  },

  logoutButton: {
    width: "100%",
    border: "1px solid rgba(255,255,255,0.14)",
    background: "rgba(255,255,255,0.11)",
    color: "white",
    padding: "14px",
    borderRadius: "16px",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "10px",
    fontWeight: "900"
  },

  content: {
    flex: 1,
    padding: "30px",
    overflowY: "auto",
    background:
      "radial-gradient(circle at top right,rgb(var(--ic-primary-bright-rgb) / 0.14),transparent 28%), radial-gradient(circle at bottom left,rgba(59,130,246,0.08),transparent 30%), linear-gradient(180deg,#ffffff,#f8f5ff)"
  }

};

export default DashboardMoradorLayout;