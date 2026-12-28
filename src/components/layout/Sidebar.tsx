// src/components/layout/Sidebar.tsx
import { NavLink, Link, useLocation } from "react-router-dom";
import { createPortal } from "react-dom";
import "./Sidebar.css";
import SidebarAccount from "./SidebarAccount";
import { useMemo, useState, useEffect, useRef, type FC } from "react";
import { supabase } from "@/lib/supabaseClient";
import { useAccess } from "@/access/AccessContext";
import { guideKeyForPath } from "@/access/permissionCatalog";
import { useWhatsAppUnread } from "@/components/whatsapp/WhatsAppNotificationsProvider";
import type { LucideIcon } from "lucide-react";
import {
  BadgeCheck,
  BarChart3,
  Bot,
  Home,
  Briefcase,
  Calculator,
  Calendar,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ClipboardList,
  Database,
  FileText,
  FolderKanban,
  Handshake,
  Layers,
  LineChart,
  Link as LinkIcon,
  MessageCircle,
  Menu,
  Megaphone,
  UsersRound,
  ShieldCheck,
  SlidersHorizontal,
  Target,
  Trophy,
  UserCog,
  UserRound,
  Wallet,
  X,
} from "lucide-react";

type SidebarProps = { onNavigate?: () => void };

type NavAlerts = {
  oportunidades: boolean;
  fluxoCaixa: boolean;
  gestaoGrupos: boolean;
  agenda: boolean;
};

type FlatItem = {
  to: string;
  label: string;
  icon: LucideIcon;
  onlyForWesley?: boolean;
  showDot?: boolean;
  alertLabel?: string;
  end?: boolean;
  activeMatch?: (pathname: string) => boolean;
};

type GroupKey = "vendas" | "marketing" | "pos" | "admin" | "fin" | "max";

type NavGroup = {
  title: string;
  icon: LucideIcon;
  items: FlatItem[];
};

const WESLEY_ID = "524f9d55-48c0-4c56-9ab8-7e6115e7c0b0";

const LOGO_URL = "/logo-consulmax.png?v=3";
const FALLBACK_URL = "/favicon.ico?v=3";

const AlertDot: FC<{ label?: string }> = ({ label = "Há pendências para hoje" }) => (
  <span
    className="cm-alert-dot"
    aria-label={label}
    title={label}
  />
);

function todayDateStr() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function dayRangeISO(dateStr: string) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const start = new Date(y, (m ?? 1) - 1, d ?? 1, 0, 0, 0, 0);
  const end = new Date(y, (m ?? 1) - 1, d ?? 1, 23, 59, 59, 999);
  return { startIso: start.toISOString(), endIso: end.toISOString() };
}

async function checkOpportunitiesAlert(todayStr: string): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from("opportunities")
      .select("id, expected_close_at, estagio")
      .lt("expected_close_at", todayStr)
      .not("estagio", "in", '("Fechado (Ganho)","Fechado (Perdido)")')
      .limit(1);

    if (error) {
      console.error("Erro ao verificar oportunidades atrasadas:", error.message);
      return false;
    }

    return !!(data && data.length > 0);
  } catch (error) {
    console.error("Erro inesperado em checkOpportunitiesAlert:", error);
    return false;
  }
}

async function checkCashFlowAlert(todayStr: string): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from("cash_flows")
      .select("id")
      .eq("data", todayStr)
      .in("tipo", ["entrada", "saida"])
      .eq("created_by", WESLEY_ID)
      .limit(1);

    if (error) {
      console.error("Erro ao verificar fluxo de caixa do dia:", error.message);
      return false;
    }

    return !!(data && data.length > 0);
  } catch (error) {
    console.error("Erro inesperado em checkCashFlowAlert:", error);
    return false;
  }
}

async function checkGroupsAlert(todayStr: string): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from("groups")
      .select("id")
      .or(`prox_vencimento.eq.${todayStr},prox_sorteio.eq.${todayStr},prox_assembleia.eq.${todayStr}`)
      .limit(1);

    if (error) {
      console.error("Erro ao verificar eventos de grupos hoje:", error.message);
      return false;
    }

    return !!(data && data.length > 0);
  } catch (error) {
    console.error("Erro inesperado em checkGroupsAlert:", error);
    return false;
  }
}

async function checkAgendaAlert(startIso: string, endIso: string): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from("agenda_eventos")
      .select("id")
      .gte("inicio_at", startIso)
      .lte("inicio_at", endIso)
      .limit(1);

    if (error) {
      console.error("Erro ao verificar eventos de agenda hoje:", error.message);
      return false;
    }

    return !!(data && data.length > 0);
  } catch (error) {
    console.error("Erro inesperado em checkAgendaAlert:", error);
    return false;
  }
}

function isAnyPathActive(pathname: string, prefixes: string[]) {
  return prefixes.some((p) => pathname === p || pathname.startsWith(p));
}

function groupForPath(pathname: string): GroupKey | null {
  // Atalhos globais são úteis em qualquer fase e não devem abrir um grupo por engano.
  if (pathname === "/" || isAnyPathActive(pathname, [
    "/inicio", "/perfil", "/whatsapp", "/atendimento-whatsapp",
    "/central-whatsapp", "/atendimento", "/agenda",
  ])) return null;

  if (isAnyPathActive(pathname, ["/marketing", "/meus-parceiros"])) return "marketing";
  if (isAnyPathActive(pathname, [
    "/registrar-venda", "/planejamento", "/metas-comerciais", "/oportunidades", "/meus-leads", "/leads",
    "/central-grupos", "/grupos-disponiveis", "/radar-ofertas",
    "/estoque-contempladas", "/simuladores", "/propostas",
  ])) return "vendas";
  if (isAnyPathActive(pathname, [
    "/clientes", "/processos", "/carteira", "/seguros",
    "/gestao-de-grupos", "/giro-de-carteira",
  ])) return "pos";
  if (isAnyPathActive(pathname, ["/ranking", "/relatorios", "/comissoes", "/fluxo-de-caixa"])) return "fin";
  if (isAnyPathActive(pathname, ["/usuarios", "/parametros", "/tabelas-comissoes", "/rh", "/robos"])) return "admin";
  if (isAnyPathActive(pathname, [
    "/central-projetos", "/gestao-de-projetos", "/projetos", "/links", "/procedimentos",
  ])) return "max";
  return null;
}

function itemIsVisible(item: FlatItem, authUserId: string | null) {
  return !item.onlyForWesley || !authUserId || authUserId === WESLEY_ID;
}

export default function Sidebar({ onNavigate }: SidebarProps) {
  const location = useLocation();
  const pathname = location.pathname;
  const { hasUnread: hasWhatsappUnread, unreadCount: whatsappUnreadCount } =
    useWhatsAppUnread();
  const { canViewGuide } = useAccess();

  const [isSmall, setIsSmall] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.matchMedia("(max-width: 767px)").matches;
  });

  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileTrigger = useRef<HTMLButtonElement>(null);
  const mobileDialog = useRef<HTMLDivElement>(null);
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [navAlerts, setNavAlerts] = useState<NavAlerts>({
    oportunidades: false,
    fluxoCaixa: false,
    gestaoGrupos: false,
    agenda: false,
  });

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("@consulmax:sidebar-collapsed") === "1";
    } catch {
      return false;
    }
  });

  const currentGroup = useMemo<GroupKey | null>(() => groupForPath(pathname), [pathname]);
  const [openGroup, setOpenGroup] = useState<GroupKey | null>(currentGroup);
  useEffect(() => {
    if (typeof window === "undefined") return;

    const mq = window.matchMedia("(max-width: 767px)");
    const handler = () => setIsSmall(mq.matches);

    handler();

    if ("addEventListener" in mq) mq.addEventListener("change", handler);
    else mq.addListener(handler);

    return () => {
      if ("removeEventListener" in mq) mq.removeEventListener("change", handler);
      else mq.removeListener(handler);
    };
  }, []);

  useEffect(() => {
    if (isSmall && collapsed) setCollapsed(false);
  }, [isSmall, collapsed]);

  useEffect(() => {
    try {
      localStorage.setItem("@consulmax:sidebar-collapsed", collapsed ? "1" : "0");
    } catch {}
  }, [collapsed]);

  useEffect(() => {
    if (!collapsed) setOpenGroup(currentGroup);
  }, [currentGroup, collapsed]);

  useEffect(() => {
    if (isSmall) setMobileOpen(false);
    onNavigate?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  useEffect(() => {
    if (!isSmall) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = mobileOpen ? "hidden" : previousOverflow || "";

    return () => {
      document.body.style.overflow = previousOverflow || "";
    };
  }, [mobileOpen, isSmall]);

  useEffect(() => {
    if (!isSmall) { setMobileOpen(false); return; }
    if (!mobileOpen) return;
    const dialog = mobileDialog.current;
    const first = dialog?.querySelector<HTMLElement>("button, a[href]");
    first?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") { setMobileOpen(false); return; }
      if (event.key !== "Tab" || !dialog) return;
      const elements = Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], [tabindex="0"]'))
        .filter(el => el.getClientRects().length > 0);
      const firstEl = elements[0], lastEl = elements[elements.length - 1];
      if (event.shiftKey && document.activeElement === firstEl) { event.preventDefault(); lastEl?.focus(); }
      else if (!event.shiftKey && document.activeElement === lastEl) { event.preventDefault(); firstEl?.focus(); }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      mobileTrigger.current?.focus();
    };
  }, [mobileOpen, isSmall]);

  useEffect(() => {
    let alive = true;

    (async () => {
      try {
        const { data, error } = await supabase.auth.getUser();
        if (!alive) return;
        setAuthUserId(error || !data?.user ? null : data.user.id);
      } catch {
        if (!alive) return;
        setAuthUserId(null);
      }
    })();

    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    const todayStr = todayDateStr();
    const { startIso, endIso } = dayRangeISO(todayStr);

    const loadAlerts = async () => {
      try {
        const [hasOpp, hasCash, hasGroups, hasAgenda] = await Promise.all([
          checkOpportunitiesAlert(todayStr),
          checkCashFlowAlert(todayStr),
          checkGroupsAlert(todayStr),
          checkAgendaAlert(startIso, endIso),
        ]);

        if (!alive) return;
        setNavAlerts({
          oportunidades: hasOpp,
          fluxoCaixa: hasCash,
          gestaoGrupos: hasGroups,
          agenda: hasAgenda,
        });
      } catch (error) {
        if (!alive) return;
        console.error("Erro ao carregar alertas de navegação:", error);
      }
    };

    loadAlerts();
    const interval = window.setInterval(loadAlerts, 5 * 60 * 1000);

    return () => {
      alive = false;
      window.clearInterval(interval);
    };
  }, []);

  const quickLinks = useMemo<FlatItem[]>(() => [
    { to: "/inicio", label: "Início", icon: Home, end: true },
    { to: "/perfil", label: "Meu Perfil", icon: UserRound, end: true },
    {
      to: "/atendimento-whatsapp",
      label: "WhatsApp",
      icon: MessageCircle,
      showDot: hasWhatsappUnread,
      alertLabel: whatsappUnreadCount === 1
        ? "Há uma conversa com nova mensagem no WhatsApp"
        : "Há " + whatsappUnreadCount + " conversas com novas mensagens no WhatsApp",
      end: true,
      activeMatch: (p) => p === "/atendimento-whatsapp"
        || p.startsWith("/atendimento-whatsapp")
        || p.startsWith("/whatsapp")
        || p === "/central-whatsapp"
        || p === "/atendimento",
    },
    { to: "/agenda", label: "Agenda", icon: Calendar, showDot: navAlerts.agenda, end: true },
  ], [hasWhatsappUnread, whatsappUnreadCount, navAlerts.agenda]);

  const navGroups = useMemo<Record<GroupKey, NavGroup>>(
    () => ({
      marketing: {
        title: "Marketing & Prospecção",
        icon: Megaphone,
        items: [
          { to: "/marketing", label: "Central de Marketing", icon: Megaphone, end: true },
          { to: "/marketing/esteira", label: "Esteira Criativa", icon: FolderKanban, end: true },
          { to: "/meus-parceiros", label: "Meus Parceiros", icon: Handshake, end: true },
        ],
      },
      vendas: {
        title: "Vendas",
        icon: Briefcase,
        items: [
          { to: "/planejamento", label: "Sala de Guerra", icon: ClipboardList, end: true },
          { to: "/metas-comerciais", label: "Metas Comerciais", icon: Target, end: true },
          { to: "/oportunidades", label: "Oportunidades", icon: Briefcase, showDot: navAlerts.oportunidades, end: true },
          { to: "/registrar-venda", label: "Registrar Venda", icon: Wallet, end: true },
          { to: "/meus-leads", label: "Meus Leads", icon: UsersRound, end: true },
          { to: "/central-grupos", label: "Central de Grupos", icon: Database, end: true },
          { to: "/estoque-contempladas", label: "Contempladas", icon: BadgeCheck, end: true },
          {
            to: "/simuladores",
            label: "Simuladores",
            icon: Calculator,
            end: false,
            activeMatch: (p) => p.startsWith("/simuladores"),
          },
          { to: "/propostas", label: "Propostas", icon: FileText, end: true },
          {
            to: "/propostas-pro-max",
            label: "Propostas Pró Max",
            icon: FileText,
            end: false,
            activeMatch: (p) => p.startsWith("/propostas-pro-max"),
          },
        ],
      },
      pos: {
        title: "Clientes & Carteira",
        icon: UsersRound,
        items: [
          { to: "/clientes", label: "Clientes", icon: UsersRound, end: true },
          { to: "/processos", label: "Processos", icon: ClipboardList, end: true },
          { to: "/carteira", label: "Carteira de Consórcios", icon: Wallet, end: true },
          { to: "/seguros", label: "Seguros", icon: ShieldCheck, end: true },
          { to: "/gestao-de-grupos", label: "Gestão de Grupos", icon: Layers, showDot: navAlerts.gestaoGrupos, end: true },
          { to: "/giro-de-carteira", label: "Giro de Carteira", icon: CalendarClock, end: true },
        ],
      },
      fin: {
        title: "Gestão & Resultados",
        icon: BarChart3,
        items: [
          { to: "/ranking", label: "Ranking", icon: Trophy, end: true },
          { to: "/relatorios", label: "Relatórios", icon: BarChart3, end: true },
          { to: "/comissoes", label: "Comissões", icon: BarChart3, end: true },
          { to: "/fluxo-de-caixa", label: "Fluxo de Caixa", icon: LineChart, onlyForWesley: true, showDot: navAlerts.fluxoCaixa, end: true },
        ],
      },
      admin: {
        title: "Administração",
        icon: SlidersHorizontal,
        items: [
          { to: "/usuarios", label: "Usuários", icon: UserCog, end: true },
          { to: "/tabelas-comissoes", label: "Tabelas/Comissões", icon: Calculator, end: true },
          { to: "/parametros", label: "Parâmetros", icon: SlidersHorizontal, end: true },
          // Ferramenta administrativa preexistente, mantida apenas para usuário autorizado.
          { to: "/robos", label: "Central de Robôs", icon: Bot, end: false },
          { to: "/rh", label: "RH", icon: ClipboardList, end: true },
        ],
      },
      max: {
        title: "Maximize-se",
        icon: Trophy,
        items: [
          { to: "/central-projetos", label: "Central de Projetos", icon: FolderKanban, end: true },
          { to: "/procedimentos", label: "Procedimentos", icon: ClipboardList, end: true },
          { to: "/links", label: "Links Úteis", icon: LinkIcon, end: true },
        ],
      },
    }),
    [navAlerts],
  );

  // A estrutura dos acessos existentes é preservada; a mudança é apenas a posição no menu.
  const canRenderItem = (item: FlatItem) => {
    if (!itemIsVisible(item, authUserId)) return false;
    const guideKey = guideKeyForPath(item.to);
    return !guideKey || canViewGuide(guideKey);
  };

  const groupHasVisibleItems = (key: GroupKey) =>
    navGroups[key].items.some((item) => canRenderItem(item));

  const widthClass = isSmall ? "w-[min(88vw,320px)]" : collapsed ? "md:w-[76px]" : "md:w-72";

  const groupOrder: GroupKey[] = ["marketing", "vendas", "pos", "fin", "admin", "max"];
  const flatItems = useMemo(
    () => [...quickLinks, ...groupOrder.flatMap((key) => navGroups[key].items)],
    [quickLinks, navGroups],
  );

  const handleNav = () => {
    if (isSmall) setMobileOpen(false);
    onNavigate?.();
  };

  const isItemActive = (item: FlatItem) => Boolean(item.activeMatch?.(pathname));

  const renderNavItem = (item: FlatItem, compact = false) => {
    if (!canRenderItem(item)) return null;
    const Icon = item.icon;
    return (
      <NavLink
        key={`${item.to}-${item.label}`}
        to={item.to}
        className={({ isActive }) => `cm-nav-link ${isActive || isItemActive(item) ? "is-active" : ""} ${compact ? "is-compact" : ""}`}
        onClick={handleNav}
        title={item.label}
        end={item.end}
        aria-label={item.label}
      >
        <Icon className="cm-nav-icon" aria-hidden />
        {!compact && <span className="cm-nav-label">{item.label}</span>}
        {item.showDot && <AlertDot label={item.alertLabel} />}
      </NavLink>
    );
  };

  const renderSectionPill = (key: GroupKey) => {
    const group = navGroups[key];
    if (!groupHasVisibleItems(key)) return null;
    const Icon = group.icon;
    const isOpen = openGroup === key;
    return (
      <button
        type="button"
        onClick={() => setOpenGroup((prev) => prev === key ? null : key)}
        className={`cm-nav-group ${currentGroup === key ? "is-current" : ""}`}
        aria-expanded={isOpen}
        aria-controls={`cm-nav-group-${key}`}
        title={group.title}
      >
        <span className="cm-group-icon"><Icon className="h-4 w-4" aria-hidden /></span>
        <span className="cm-nav-label">{group.title}</span>
        <ChevronDown className={`cm-group-chevron ${isOpen ? "is-open" : ""}`} aria-hidden />
      </button>
    );
  };

  const AsideContent = (
    <aside
      className={`cm-sidebar ${widthClass} ${collapsed && !isSmall ? "cm-sidebar-collapsed" : ""}`}
      role="navigation"
      aria-label="Navegação principal"
    >
      <div className="cm-sidebar-header">
        {isSmall && (
          <button type="button" className="cm-sidebar-close" onClick={() => setMobileOpen(false)} aria-label="Fechar menu">
            <X className="h-4 w-4" />
          </button>
        )}
        <Link to="/inicio" className="cm-sidebar-brand" onClick={handleNav} aria-label="Consulmax, ir para Início">
          <img src={LOGO_URL} alt="" width={40} height={40} className="cm-sidebar-logo" loading="eager"
            onError={(event) => {
              if (!event.currentTarget.src.endsWith("/favicon.ico?v=3")) event.currentTarget.src = FALLBACK_URL;
            }} />
          {(!collapsed || isSmall) && (
            <span className="cm-brand-text">
              <strong>Consulmax</strong>
              <small>Maximize as suas conquistas</small>
            </span>
          )}
        </Link>
        {!isSmall && (
          <button type="button" className="cm-sidebar-toggle" onClick={() => setCollapsed((value) => !value)}
            title={collapsed ? "Expandir barra lateral" : "Recolher barra lateral"}
            aria-label={collapsed ? "Expandir barra lateral" : "Recolher barra lateral"}>
            {collapsed ? <ChevronsRight className="h-4 w-4" /> : <ChevronsLeft className="h-4 w-4" />}
          </button>
        )}
      </div>
      <nav className="cm-sidebar-nav" aria-label="Páginas do CRM">
        {collapsed && !isSmall ? flatItems.map((item) => renderNavItem(item, true)) : (
          <>
            <div className="cm-quick-links" aria-label="Acessos rápidos">
              <div className="cm-nav-caption">Acesso rápido</div>
              {quickLinks.map((item) => renderNavItem(item))}
            </div>
            <div className="cm-nav-caption cm-modules-caption">Módulos</div>
            {groupOrder.map((key) => groupHasVisibleItems(key) ? (
              <div key={key} className="cm-nav-section">
                {renderSectionPill(key)}
                {openGroup === key && (
                  <div id={`cm-nav-group-${key}`} className="cm-nav-children">
                    {navGroups[key].items.map((item) => renderNavItem(item))}
                  </div>
                )}
              </div>
            ) : null)}
          </>
        )}
      </nav>
      <SidebarAccount collapsed={collapsed && !isSmall} onNavigate={handleNav} />
    </aside>
  );

  if (isSmall) {
    if (typeof document === "undefined") return null;
    return createPortal(
      <>
        <button ref={mobileTrigger} type="button" className="cm-mobile-menu"
          onClick={() => setMobileOpen(true)} aria-label="Abrir menu" aria-expanded={mobileOpen}
          aria-controls={mobileOpen ? "cm-mobile-dialog" : undefined}>
          <Menu size={20} aria-hidden /> <span>Menu</span>
        </button>
        {mobileOpen && (
          <div className="cm-mobile-layer">
            <div className="cm-mobile-backdrop" onClick={() => setMobileOpen(false)} aria-hidden />
            <div ref={mobileDialog} id="cm-mobile-dialog" className="cm-mobile-drawer"
              role="dialog" aria-modal="true" aria-label="Menu do CRM">
              {AsideContent}
            </div>
          </div>
        )}
      </>, document.body
    );
  }
  return AsideContent;
}
