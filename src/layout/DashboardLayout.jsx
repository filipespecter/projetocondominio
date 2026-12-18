import ResponsiveNavigation from "../components/ResponsiveNavigation.jsx";
import { useEffect, useRef, useState } from "react";

import {
  Link,
  Outlet,
  useNavigate,
  useLocation
} from "react-router-dom";

import { FiPieChart, FiTrendingUp, FiUsers, FiShield, FiPackage, FiBell, FiCalendar, FiLogIn, FiClipboard, FiGrid, FiSettings, FiLogOut, FiTool, FiCreditCard, FiHeadphones, FiFileText, FiLink2, FiHome } from "react-icons/fi";

import { contarNaoLidas } from "../Services/notificacaoService";
import authApi from "../Services/authApi.js";
import configurationApi from "../Services/configurationApi.js";
import { buildCondominiumThemeVariables } from "../utils/condominiumTheme.js";
import { useValidacaoEstilizada } from "../utils/validacaoEstilizada.js";
import "../styles/sindicoAjustes.css";
import logoStar from "../assets/images/logo-star-infinity-simbolo.png";
import NotificationCenter from "../components/NotificationCenter.jsx";
import GlobalSearch from "../components/GlobalSearch.jsx";

function DashboardLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const sidebarRef = useRef(null);

  const [perfilCondominio, setPerfilCondominio] = useState({
    nomeCondominio: "InfinityCondo",
    logoUrl: "",
    plano: "Não informado"
  });

  const [notificacoesNaoLidas, setNotificacoesNaoLidas] = useState(0);

  const planoAtual = perfilCondominio?.plano || "Não informado";
  const possuiBI = /completo/i.test(planoAtual);
  const textoPlano = possuiBI ? "Completo" : "Básico";

  const [
    usuarioLogado,
    setUsuarioLogado,
  ] = useState(null);

  const [themeVariables, setThemeVariables] = useState(() => buildCondominiumThemeVariables());

  // Avisos de campos obrigatórios no padrão visual do sistema (sem balão nativo do navegador).
  useValidacaoEstilizada();

  // Sincroniza o tema salvo sem recriar o layout ou recarregar a página.
  useEffect(() => {
    const syncTheme = (event) => {
      if (event?.detail?.theme) {
        setThemeVariables(buildCondominiumThemeVariables(event.detail.theme));
      }
    };
    window.addEventListener("infinitycondo:theme-updated", syncTheme);
    return () => window.removeEventListener("infinitycondo:theme-updated", syncTheme);
  }, []);

  useEffect(() => {
    if (location.pathname === "/dashboard/sindico") {
      sidebarRef.current?.scrollTo({ top: 0, behavior: "auto" });
    }
  }, [location.pathname]);

  useEffect(() => {
    let mounted = true;

    async function carregarContexto() {
      try {
        const user =
          await authApi.me();

        setThemeVariables(buildCondominiumThemeVariables(user));
        // A preferência persistida do condomínio é a fonte de verdade.
        try {
          const saved = await configurationApi.getAll();
          if (saved?.condominium?.tema && mounted) {
            setThemeVariables(buildCondominiumThemeVariables(saved.condominium.tema));
          }
        } catch (themeError) {
          console.warn("Tema do condomínio indisponível; mantendo tema do perfil.", themeError);
        }

        if (!mounted) {
          return;
        }

        if (
          ![
            "CONDOMINIUM_ADMIN",
            "MANAGER",
          ].includes(
            user?.role
          )
        ) {
          navigate(
            "/login/sindico",
            {
              replace: true,
            }
          );

          return;
        }

        setUsuarioLogado({
          ...user,
          nome:
            user.name ??
            "Administrador",
          perfilAdmin:
            user.role ===
            "MANAGER"
              ? "sub"
              : "master",
        });

        const condominium =
          user.condominium ??
          {};

        setPerfilCondominio({
          nomeCondominio:
            condominium.name ??
            "Condomínio",
          logoUrl:
            condominium.logoUrl ??
            "",
          plano:
            condominium.subscription
              ?.plan
              ?.name ??
            "Não informado",
        });

        await carregarNotificacoes();
      } catch {
        if (mounted) {
          navigate(
            "/login/sindico",
            {
              replace: true,
            }
          );
        }
      }
    }

    carregarContexto();
    carregarNotificacoes();

    const interval =
      setInterval(
        () => {
          carregarNotificacoes();
        },
        15000
      );

    return () => {
      mounted = false;
      clearInterval(
        interval
      );
    };
  }, [navigate]);

  async function carregarNotificacoes() {
    try {
      setNotificacoesNaoLidas(
        await contarNaoLidas()
      );
    } catch {
      setNotificacoesNaoLidas(0);
    }
  }

  if (!usuarioLogado) {
    return null;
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

  function itemAtivo(path) {
    return location.pathname === path;
  }

  return (
    <div className="app-dashboard-shell ic-sindico-shell" style={{ ...styles.container, ...themeVariables }}>
      
      <NotificationCenter />
<ResponsiveNavigation><aside ref={sidebarRef} className="app-dashboard-sidebar" style={styles.sidebar}>
        <div style={styles.sidebarGlow}></div>
        <div style={styles.sidebarGrid}></div>

        <div style={styles.sidebarContent}>
          <div style={styles.logoContainer}>
            <div style={styles.logoIcon}>
              {perfilCondominio.logoUrl ? (
                <img
                  src={perfilCondominio.logoUrl}
                  alt="Logo do condomínio"
                  style={styles.logoImage}
                />
              ) : (
                <img
                  src={logoStar}
                  alt="Star Infinity Code"
                  style={styles.logoSimbolo}
                />
              )}
            </div>

            <div>
              <h2 style={styles.logo}>
                {perfilCondominio.nomeCondominio || "InfinityCondo"}
              </h2>

              <p style={styles.logoSub}>
                Painel Executivo
              </p>
            </div>
          </div>

          <div style={styles.premiumBadge}>
            ✨ Plano {textoPlano}
          </div>

          {notificacoesNaoLidas > 0 && (
            <div style={styles.notificationBox}>
              <FiBell />

              <span>
                {notificacoesNaoLidas} notificação
                {notificacoesNaoLidas > 1 ? "ões" : ""} pendente
                {notificacoesNaoLidas > 1 ? "s" : ""}
              </span>
            </div>
          )}

          <div style={styles.userBox}>
            <div style={styles.userAvatar}>
              {usuarioLogado?.perfilAdmin === "sub" ? "🛡️" : "👑"}
            </div>

            <div>
              <div style={styles.userName}>
                {usuarioLogado?.nome || "Administrador"}
              </div>

              <div style={styles.userRole}>
                {usuarioLogado?.perfilAdmin === "sub"
                  ? "Subsíndico"
                  : "Síndico Mestre"}
              </div>

              <div style={styles.onlineLine}>
                <span style={styles.onlineDot}></span>
                Online agora
              </div>
            </div>
          </div>

          <MenuGroup title="VISÃO GERAL">
            <MenuItem
              to="/dashboard/sindico"
              active={itemAtivo("/dashboard/sindico")}
              icon={<FiPieChart />}
              label="Dashboard"
            />
          </MenuGroup>

          <MenuGroup title="GESTÃO">
            <MenuItem
              to="/dashboard/apartamentos"
              active={itemAtivo("/dashboard/apartamentos")}
              icon={<FiGrid />}
              label="Apartamentos"
            />

            <MenuItem
              to="/dashboard/moradores"
              active={itemAtivo("/dashboard/moradores")}
              icon={<FiUsers />}
              label="Moradores"
            />

            <MenuItem
              to="/dashboard/porteiros"
              active={itemAtivo("/dashboard/porteiros")}
              icon={<FiShield />}
              label="Porteiros"
            />

            <MenuItem
              to="/dashboard/prestadores"
              active={itemAtivo("/dashboard/prestadores")}
              icon={<FiTool />}
              label="Prestadores"
            />
          </MenuGroup>

          <MenuGroup title="OPERAÇÃO">
            <MenuItem
              to="/dashboard/encomendas"
              active={itemAtivo("/dashboard/encomendas")}
              icon={<FiPackage />}
              label="Encomendas"
            />

            <MenuItem
              to="/dashboard/visitantes"
              active={itemAtivo("/dashboard/visitantes")}
              icon={<FiClipboard />}
              label="Visitantes"
            />

            <MenuItem
              to="/dashboard/reservas"
              active={itemAtivo("/dashboard/reservas")}
              icon={<FiCalendar />}
              label="Reservas"
            />

            <MenuItem
              to="/dashboard/areas-comuns"
              active={itemAtivo("/dashboard/areas-comuns")}
              icon={<FiLogIn />}
              label="Áreas comuns"
            />
          </MenuGroup>

          <MenuGroup title="ANÁLISE E GESTÃO">
            <MenuItem
              to="/dashboard/avisos"
              active={itemAtivo("/dashboard/avisos")}
              icon={<FiBell />}
              label={
                notificacoesNaoLidas > 0
                  ? `Avisos (${notificacoesNaoLidas})`
                  : "Avisos"
              }
            />

            <MenuItem to="/dashboard/livro-plantao" active={itemAtivo("/dashboard/livro-plantao")} icon={<FiFileText />} label="Livro de ocorrências" />
            <MenuItem
              to="/dashboard/documentos"
              active={itemAtivo("/dashboard/documentos")}
              icon={<FiFileText />}
              label="Documentos"
            />

            <MenuItem
              to="/dashboard/assembleias"
              active={itemAtivo("/dashboard/assembleias")}
              icon={<FiHome />}
              label="Assembleias"
            />

            <MenuItem
              to="/dashboard/ativos"
              active={itemAtivo("/dashboard/ativos")}
              icon={<FiTool />}
              label="Ativos / Equipamentos"
            />

            <MenuItem
              to="/dashboard/fornecedores"
              active={itemAtivo("/dashboard/fornecedores")}
              icon={<FiLink2 />}
              label="Fornecedores"
            />

            <MenuItem
              to="/dashboard/contratos"
              active={itemAtivo("/dashboard/contratos")}
              icon={<FiFileText />}
              label="Contratos"
            />

            <MenuItem
              to="/dashboard/relatorios"
              active={itemAtivo("/dashboard/relatorios")}
              icon={<FiPieChart />}
              label="Relatórios"
            />

            <MenuItem
              to="/dashboard/financeiro"
              active={itemAtivo("/dashboard/financeiro")}
              icon={<FiCreditCard />}
              label="Financeiro"
            />

            <MenuItem
              to="/dashboard/bi-analytics"
              active={itemAtivo("/dashboard/bi-analytics")}
              icon={<FiTrendingUp />}
              label="BI Analytics"
            />

            <MenuItem
              to="/dashboard/bi-monitor"
              active={itemAtivo("/dashboard/bi-monitor")}
              icon={<FiTrendingUp />}
              label="BI Monitor"
            />

            <MenuItem
              to="/dashboard/suporte"
              active={itemAtivo("/dashboard/suporte")}
              icon={<FiHeadphones />}
              label="Suporte"
            />

            <MenuItem
              to="/dashboard/configuracoes"
              active={itemAtivo("/dashboard/configuracoes")}
              icon={<FiSettings />}
              label="Configurações"
            />
          </MenuGroup>
        </div>

        <div style={styles.footer}>
          <div style={styles.footerCard}>
            <p style={styles.footerTitle}>
              InfinityCondo
            </p>

            <p style={styles.footerText}>
              Gestão condominial inteligente por Star Infinity Code.
            </p>
          </div>

          <button style={styles.logoutButton} onClick={sair}>
            <FiLogOut />
            Encerrar sessão
          </button>
        </div>
      </aside></ResponsiveNavigation>

      <main className="app-dashboard-content" style={styles.content}>
        <GlobalSearch />
          <Outlet />
      </main>
    </div>
  );
}

function MenuGroup({ title, children }) {
  return (
    <div style={styles.menuGroup}>
      <div style={styles.menuGroupTitle}>
        {title}
      </div>

      <nav style={styles.menu}>
        {children}
      </nav>
    </div>
  );
}

function MenuItem({ to, active, icon, label }) {
  return (
    <Link
      to={to}
      style={{
        ...styles.menuItem,
        ...(active ? styles.active : {})
      }}
    >
      <span style={styles.menuIcon}>
        {icon}
      </span>

      <span>
        {label}
      </span>
    </Link>
  );
}

const styles = {
  container: {
    display: "flex",
    minHeight: "100vh",
    background:
      "linear-gradient(180deg,#ffffff,#f8f5ff)",
    fontFamily: "Arial"
  },

  sidebar: {
    width: "310px",
    minWidth: "310px",
    height: "100vh",
    minHeight: "100vh",
    maxHeight: "100vh",
    position: "sticky",
    top: 0,
    background:
      "radial-gradient(circle at top left,rgb(var(--ic-primary-bright-rgb) / 0.22),transparent 32%), linear-gradient(180deg,var(--ic-primary-deepest),var(--ic-primary-deep),var(--ic-primary-strong))",
    padding: "26px 20px",
    display: "flex",
    flexDirection: "column",
    justifyContent: "flex-start",
    boxShadow: "12px 0 45px rgba(88,28,135,0.24)",
    color: "white",
    overflowY: "auto",
    boxSizing: "border-box"
  },

  sidebarContent: {
    width: "100%",
    flex: "0 0 auto"
  },

  logoContainer: {
    display: "flex",
    alignItems: "center",
    gap: "14px",
    marginBottom: "14px"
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
    fontSize: "30px",
    boxShadow:
      "inset 0 0 0 1px rgba(255,255,255,0.14), 0 14px 30px rgba(0,0,0,0.18)",
    backdropFilter: "blur(12px)",
    overflow: "hidden",
    flexShrink: 0
  },

  logoImage: {
    width: "100%",
    height: "100%",
    objectFit: "cover"
  },

  logoSimbolo: {
    width: "100%",
    height: "100%",
    objectFit: "contain",
    padding: "7px",
    boxSizing: "border-box"
  },

  logo: {
    color: "white",
    margin: 0,
    fontSize: "22px",
    fontWeight: "900",
    letterSpacing: "-0.4px"
  },

  logoSub: {
    margin: "4px 0 0",
    color: "rgba(255,255,255,0.68)",
    fontSize: "12px",
    textTransform: "uppercase",
    letterSpacing: "1px",
    fontWeight: "800"
  },

  premiumBadge: {
    display: "inline-flex",
    alignItems: "center",
    width: "fit-content",
    background:
      "linear-gradient(135deg,rgba(250,204,21,0.26),rgba(255,255,255,0.10))",
    border: "1px solid rgba(250,204,21,0.28)",
    color: "#fef9c3",
    padding: "9px 13px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "900",
    marginBottom: "18px"
  },

  notificationBox: {
    background: "rgba(250,204,21,0.16)",
    border: "1px solid rgba(250,204,21,0.28)",
    color: "#fef9c3",
    borderRadius: "17px",
    padding: "12px 13px",
    marginBottom: "18px",
    display: "flex",
    alignItems: "center",
    gap: "10px",
    fontSize: "13px",
    fontWeight: "900"
  },

  userBox: {
    background:
      "linear-gradient(135deg,rgba(255,255,255,0.13),rgba(255,255,255,0.07))",
    border: "1px solid rgba(255,255,255,0.14)",
    borderRadius: "26px",
    padding: "16px",
    display: "flex",
    alignItems: "center",
    gap: "13px",
    marginBottom: "26px",
    boxShadow: "0 18px 38px rgba(0,0,0,0.20)",
    backdropFilter: "blur(14px)"
  },

  userAvatar: {
    width: "56px",
    height: "56px",
    borderRadius: "19px",
    background:
      "linear-gradient(135deg,var(--ic-primary),var(--ic-primary-bright))",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "26px",
    flexShrink: 0,
    boxShadow: "0 12px 24px rgba(34,197,94,0.22)"
  },

  userName: {
    color: "white",
    fontWeight: "900",
    fontSize: "15px"
  },

  userRole: {
    color: "rgba(255,255,255,0.70)",
    fontSize: "12px",
    marginTop: "3px",
    fontWeight: "600"
  },

  onlineLine: {
    marginTop: "7px",
    display: "flex",
    alignItems: "center",
    gap: "7px",
    color: "var(--ic-primary-border-soft)",
    fontSize: "12px",
    fontWeight: "800"
  },

  onlineDot: {
    width: "8px",
    height: "8px",
    borderRadius: "50%",
    background: "var(--ic-primary-bright)",
    boxShadow: "0 0 0 5px rgba(34,197,94,0.16)"
  },

  menuGroup: {
    marginBottom: "18px"
  },

  menuGroupTitle: {
    color: "rgba(255,255,255,0.38)",
    fontSize: "11px",
    fontWeight: "900",
    letterSpacing: "1.6px",
    margin: "0 0 10px 6px"
  },

  menu: {
    display: "flex",
    flexDirection: "column",
    gap: "8px"
  },

  menuItem: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    color: "rgba(255,255,255,0.86)",
    textDecoration: "none",
    padding: "13px 14px",
    borderRadius: "18px",
    fontSize: "14px",
    fontWeight: "850",
    transition: "0.2s",
    background: "rgba(255,255,255,0.055)",
    border: "1px solid rgba(255,255,255,0.06)"
  },

  menuIcon: {
    width: "36px",
    height: "36px",
    borderRadius: "14px",
    background: "rgba(255,255,255,0.10)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0
  },

  active: {
    background:
      "linear-gradient(135deg,var(--ic-primary),var(--ic-primary-bright))",
    color: "white",
    border: "1px solid rgba(255,255,255,0.24)",
    boxShadow:
      "0 14px 28px rgba(34,197,94,0.28)"
  },

  footer: {
    marginTop: "24px"
  },

  footerCard: {
    background:
      "linear-gradient(135deg,rgba(255,255,255,0.11),rgba(255,255,255,0.06))",
    border: "1px solid rgba(255,255,255,0.11)",
    borderRadius: "23px",
    padding: "16px",
    marginBottom: "14px"
  },

  footerTitle: {
    margin: 0,
    fontSize: "14px",
    fontWeight: "900"
  },

  footerText: {
    margin: "7px 0 0",
    color: "rgba(255,255,255,0.62)",
    fontSize: "12px",
    lineHeight: "1.45"
  },

  logoutButton: {
    width: "100%",
    background: "rgba(255,255,255,0.10)",
    border: "1px solid rgba(255,255,255,0.12)",
    color: "white",
    padding: "14px",
    borderRadius: "17px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "10px",
    cursor: "pointer",
    fontWeight: "900"
  },

  content: {
    flex: 1,
    padding: "34px",
    overflowY: "auto",
    background:
      "radial-gradient(circle at top right,rgba(187,247,208,0.28),transparent 26%), linear-gradient(180deg,#f8fafc,#ecfdf5)",
    boxSizing: "border-box"
  }
};

export default DashboardLayout;