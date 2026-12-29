import ProposalDecisionAlert from "@/components/propostas/ProposalDecisionAlert";
// src/App.tsx
import React from "react";
import ConsultorLeadAlert from "@/components/ConsultorLeadAlert";
import Sidebar from "@/components/layout/Sidebar";
import { Outlet, useLocation } from "react-router-dom";
import GiroDeCarteiraV2 from "@/pages/GiroDeCarteiraV2";
import { WhatsAppNotificationsProvider } from "@/components/whatsapp/WhatsAppNotificationsProvider";
import { AccessProvider } from "@/access/AccessContext";
import AccessRouteGuard from "@/access/AccessRouteGuard";
import GuidePermissionRuntime from "@/access/GuidePermissionRuntime";
import GuideInformationRuntime from "@/access/GuideInformationRuntime";

// Títulos das páginas exibidos nas abas do navegador.
const pageTitles: Record<string, string> = {
  "/": "Início",
  "/inicio": "Início",
  "/perfil": "Meu Perfil",
  "/meu-site-comercial": "Meu Site Comercial",
  "/oportunidades": "Oportunidades",
  "/meus-leads": "Meus Leads",
  "/meus-parceiros": "Meus Parceiros",
  "/clientes": "Clientes",
  "/agenda": "Agenda",
  "/planejamento": "Sala de Guerra",
  "/metas-comerciais": "Metas Comerciais",
  "/meta-renda": "Meta de Renda",
  "/central-projetos": "Central de Projetos",
  "/marketing": "Central de Marketing",
  "/marketing/esteira": "Esteira Criativa",
  "/procedimentos": "Procedimentos",
  "/relatorios": "Relatórios",
  "/whatsapp/atendimento": "WhatsApp",
  "/whatsapp/campanhas": "Campanhas WhatsApp",
  "/whatsapp/modelos": "Modelos WhatsApp",
  "/whatsapp/autorizacoes": "Autorizações WhatsApp",
  "/estoque-contempladas": "Contempladas",
  "/radar-ofertas": "Radar de Ofertas",
  "/central-grupos": "Central de Grupos",
  "/robos": "Central de Robôs",
  "/robos/area-restrita-maggi": "Robô Maggi",
  "/robos/embracon-poc": "Robô Embracon",
  "/simuladores": "Simuladores",
  "/simuladores/embracon": "Simulador Embracon",
  "/simuladores/maggi": "Simulador Maggi",
  "/simuladores/bb-consorcios": "Simulador Banco do Brasil",
  "/simuladores/add": "Adicionar Administradora",
  "/propostas": "Propostas",
  "/propostas-pro-max": "Propostas Pró Max",
  "/propostas-pro-max/unificar": "Unificar Propostas Pró Max",
  "/propostas-cadenciado": "Propostas Cadenciado",
  "/comissoes": "Comissões",
  "/registrar-venda": "Registrar Venda",
  "/carteira": "Carteira de Consórcios",
  "/seguros": "Seguros",
  "/fluxo-de-caixa": "Fluxo de Caixa",
  "/processos": "Processos",
  "/rh": "RH",
  "/rh/vagas": "Vagas",
  "/giro-de-carteira": "Giro de Carteira",
  "/ranking": "Ranking",
  "/usuarios": "Usuários",
  "/usuarios/perfis": "Perfis de Usuários",
  "/gestao-de-grupos": "Gestão de Grupos",
  "/tabelas-comissoes": "Tabelas/Comissões",
  "/parametros": "Parâmetros",
  "/lgpd": "LGPD",
  "/links": "Links Úteis",
};

function getPageTitle(pathname: string) {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (pageTitles[path]) return pageTitles[path];
  if (path.startsWith("/simuladores/admin/")) return "Administradora";
  if (path.startsWith("/simuladores/")) return "Simulador";
  if (path.startsWith("/propostas-pro-max/")) return "Propostas Pró Max";
  return "Consulmax CRM";
}

export default function App() {
  const location = useLocation();

  React.useEffect(() => {
    const title = getPageTitle(location.pathname);
    document.title = title === "Consulmax CRM" ? title : `${title} | Consulmax CRM`;
  }, [location.pathname]);
  const isGiroDeCarteira =
    location.pathname === "/giro-de-carteira" ||
    location.pathname === "/giro-de-carteira/";

  return (
    <AccessProvider>
      <WhatsAppNotificationsProvider>
        <div className="min-h-screen w-full bg-white text-foreground">
          <ConsultorLeadAlert />
          <ProposalDecisionAlert />

          <div className="flex">
            {/* Sidebar fixa/colável (onNavigate fecha drawer no mobile, se houver) */}
            <Sidebar onNavigate={() => {}} />

            {/* Área central com fundo "liquid glass" */}
            <main
              role="main"
              className="relative min-w-0 flex-1 p-4 pt-16 md:p-6 isolate min-h-screen overflow-auto"
            >
              {/* CSS do efeito embutido para não depender de arquivo externo */}
              <style>{`
                .liquid-bg{position:absolute;inset:0;z-index:0;overflow:hidden;pointer-events:none}
                .liquid-bg .blob{position:absolute;width:320px;height:320px;border-radius:50%;filter:blur(40px);opacity:.55}
                .liquid-bg .b1{left:-80px;top:-60px;background:radial-gradient(closest-side,#A11C27,rgba(161,28,39,0));animation:float1 26s ease-in-out infinite}
                .liquid-bg .b2{right:-90px;bottom:-60px;background:radial-gradient(closest-side,#1E293F,rgba(30,41,63,0));animation:float2 30s ease-in-out infinite}
                .liquid-bg .gold{position:absolute;right:-60px;top:45%;width:180px;height:180px;border-radius:50%;
                  background:radial-gradient(closest-side,rgba(181,165,115,.35),rgba(181,165,115,0));filter:blur(30px);opacity:.6}
                @keyframes float1{0%{transform:translate(0,0) scale(1)}50%{transform:translate(18px,14px) scale(1.06)}100%{transform:translate(0,0) scale(1)}}
                @keyframes float2{0%{transform:translate(0,0) scale(1)}50%{transform:translate(-16px,-10px) scale(1.05)}100%{transform:translate(0,0) scale(1)}}
              `}</style>

              {/* fundo líquido */}
              <div className="liquid-bg">
                <span className="blob b1" />
                <span className="blob b2" />
                <span className="gold" />
              </div>

              {/* conteúdo acima do fundo */}
              <div className="relative z-[1]">
                <AccessRouteGuard>
                  <GuideInformationRuntime>
                    <GuidePermissionRuntime>
                      {isGiroDeCarteira ? (
                        <GiroDeCarteiraV2 />
                      ) : (
                        <React.Suspense
                          fallback={
                            <div className="p-4 text-sm text-gray-600">
                              Carregando conteúdo…
                            </div>
                          }
                        >
                          <Outlet />
                        </React.Suspense>
                      )}
                    </GuidePermissionRuntime>
                  </GuideInformationRuntime>
                </AccessRouteGuard>
              </div>
            </main>
          </div>
        </div>
      </WhatsAppNotificationsProvider>
    </AccessProvider>
  );
}
