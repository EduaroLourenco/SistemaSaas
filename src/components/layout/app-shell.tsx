"use client";
import { gerizoFetch, DemoAnchor, useDemoMode } from "@/lib/demo/runtime";


import * as React from "react";
import { DemoLink as Link } from "@/lib/demo/runtime";
import { useGerizoPathname as usePathname } from "@/lib/demo/runtime";
import { cn } from "@/lib/utils";
import { NAV, NAV_FOOTER, type NavGroup } from "@/lib/nav";
import { BarraCelular } from "./barra-celular";
import { LinkRapido } from "./link-rapido";
import { SeletorEmpresa } from "./seletor-empresa";
import { paginaComercial } from "@/lib/rotas-publicas";
import { COOKIE_EXPEDICAO } from "@/lib/acesso-expedicao";
import { useRotaVisivel } from "./so-admin";
import {
  ChevronDown,
  Bell,
  Moon,
  Sun,
  Menu,
  MessagesSquare,
  UserRound,
  CircleHelp,
  SlidersHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
  Settings,
} from "lucide-react";
import { Badge, Button } from "@/components/ui/primitives";
import { BuscaGlobal } from "./busca-global";
import { Brand } from "@/components/ui/brand";
import { Sheet, FilterSheet } from "@/components/ui/controls";
import { Disclosure } from "@/components/ui/disclosure";
import { ehGdf3, gravarGdf3, useTituloGdf3 } from "@/lib/marca-gdf3";
import { BotaoAtualizar } from "@/components/painel/botao-atualizar";
import { NavegacaoArea } from "./navegacao-area";

/* ══ Marca — monograma neutro, sem nome definido ══════════════ */

/* Imprimil e Bom de Compras usam o nome "GDF3 by Gerizo" no lugar do logo. Lê a
   empresa ativa da mesma rota do rodapé e relê quando o seletor troca. */
function Wordmark() {
  const demo = useDemoMode();
  const [gdf3, setGdf3] = React.useState(false);
  useTituloGdf3(gdf3 && !demo);
  React.useEffect(() => {
    if (demo) return;
    let vivo = true;
    const ler = () =>
      gerizoFetch("/api/operacao")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!vivo || !d) return;
          const v = ehGdf3(`${d.empresa ?? ""} ${d.nome ?? ""}`);
          setGdf3(v);
          gravarGdf3(v);
        })
        .catch(() => {});
    ler();
    window.addEventListener("gerizo:operacao-trocada", ler);
    return () => {
      vivo = false;
      window.removeEventListener("gerizo:operacao-trocada", ler);
    };
  }, [demo]);
  return (
    <Link href="/" aria-label={gdf3 ? "GDF3 by Gerizo — Hoje" : "Gerizo — Hoje"} className="inline-flex items-center py-1">
      {gdf3 && !demo ? <span className="whitespace-nowrap text-[17px] font-bold tracking-tight text-ink">GDF3 <span className="font-medium text-ink-2">by Gerizo</span></span> : <Brand />}
    </Link>
  );
}

/* ══ Seletor de conta / operação — o que faz parecer SaaS ═════ */

/*
 * Só a operação que existe de verdade.
 *
 * "Operação B2B" e "Loja própria" estão cadastradas no banco mas não têm
 * dado nem tela própria ainda. Oferecer a troca sugere que há algo do
 * outro lado, e a pessoa clica para descobrir que não muda nada.
 */
/* ══ Tema ════════════════════════════════════════════════════ */

function ThemeToggle() {
  const demo = useDemoMode();
  const [dark, setDark] = React.useState(false);

  React.useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const sincronizar = () => {
      const tema = document.documentElement.getAttribute("data-theme");
      setDark(tema === "dark" || (!tema && media.matches));
    };
    sincronizar();
    const observer = new MutationObserver(sincronizar);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    media.addEventListener("change", sincronizar);
    return () => { observer.disconnect(); media.removeEventListener("change", sincronizar); };
  }, []);

  function toggle() {
    const next = !dark;
    setDark(next);
    document.documentElement.setAttribute("data-theme", next ? "dark" : "light");
    try { if(demo)sessionStorage.setItem("tema:demo",next?"dark":"light");else localStorage.setItem("tema", next ? "dark" : "light"); } catch {}
  }

  return (
    <button
      onClick={toggle}
      aria-label="Alternar tema"
      className="w-9 h-9 rounded-r1 flex items-center justify-center text-ink-2 hover:bg-panel-3 hover:text-ink transition-colors"
    >
      {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
    </button>
  );
}

/* ══ Sino ════════════════════════════════════════════════════ */

const CHAVE_SINO = "alertas-resumo";
const VALIDADE_SINO = 30 * 60_000;

/* Calcular alertas é pesado: uma leitura a cada 30 minutos, fora da navegação. */
function SinoAlertas() {
  const demo = useDemoMode();
  const chaveSino = demo ? CHAVE_SINO + ":demo" : CHAVE_SINO;
  const [r, setR] = React.useState<{ total: number; criticos: number } | null>(null);
  React.useEffect(() => {
    let vivo = true;
    async function ler() {
      try {
        const salvo = JSON.parse(sessionStorage.getItem(chaveSino) ?? "null");
        if (salvo && Date.now() - salvo.em < VALIDADE_SINO) return setR(salvo);
      } catch {}
      const res = await gerizoFetch("/api/alertas/resumo").catch(() => null);
      if (!res?.ok || !vivo) return;
      const novo = await res.json().catch(() => null);
      if (!novo || !vivo) return;
      setR(novo);
      try { sessionStorage.setItem(chaveSino, JSON.stringify({ ...novo, em: Date.now() })); } catch {}
    }
    const trocou = () => {
      try { sessionStorage.removeItem(chaveSino); } catch {}
      setR(null);
      void ler();
    };
    void ler();
    window.addEventListener("gerizo:operacao-trocada", trocou);
    return () => {
      vivo = false;
      window.removeEventListener("gerizo:operacao-trocada", trocou);
    };
  }, [chaveSino]);
  const total = r?.total ?? 0;
  return (
    <Link
      href="/alertas"
      prefetch={total > 0 ? true : null}
      aria-label={total ? `Alertas: ${total}` : "Alertas"}
      title="Alertas"
      className="relative w-9 h-9 rounded-r1 flex items-center justify-center text-ink-2 hover:bg-panel-3 hover:text-ink transition-colors"
    >
      <Bell className="w-4 h-4" />
      {total > 0 && (
        <span className={cn("num absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold text-panel", r?.criticos ? "bg-down" : "bg-warn")}>
          {total > 9 ? "9+" : total}
        </span>
      )}
    </Link>
  );
}

/* ══ Navegação lateral ═══════════════════════════════════════ */

function NavLink({
  href,
  label,
  soon,
  active,
  onNavigate,
}: {
  href: string;
  label: string;
  soon?: boolean;
  active: boolean;
  onNavigate?: () => void;
}) {
  return (
    <LinkRapido
      href={href}
      aria-current={active ? "page" : undefined}
      onClick={onNavigate}
      className={cn(
        "group flex items-center justify-between gap-2 min-h-10 py-2 pl-9 pr-3 rounded-r1 text-[14px] transition-colors",
        active
          ? "gerizo-nav-active font-semibold"
          : "text-ink-2 hover:bg-panel-3 hover:text-ink"
      )}
    >
      <span className="min-w-0 leading-snug">{label}</span>
      {soon && (
        <span className="text-[12px] font-semibold text-ink-3 shrink-0">
          em breve
        </span>
      )}
    </LinkRapido>
  );
}

function NavSection({
  group,
  pathname,
  onNavigate,
}: {
  group: NavGroup;
  pathname: string;
  onNavigate?: () => void;
}) {
  const Icon = group.icon;
  const sectionId = React.useId();
  const hasActive = group.items?.some((i) => i.href === pathname || i.rotas?.includes(pathname)) ?? false;
  const [open, setOpen] = React.useState(hasActive);

  React.useEffect(() => {
    if (hasActive) setOpen(true);
  }, [hasActive]);

  if (group.href) {
    const active = pathname === group.href;
    return (
      <LinkRapido
        href={group.href}
        aria-current={active ? "page" : undefined}
        onClick={onNavigate}
        className={cn(
          "flex items-center gap-3 min-h-10 px-3 rounded-r1 text-[14px] font-medium transition-colors",
          active
            ? "gerizo-nav-active font-semibold"
            : "text-ink-2 hover:bg-panel-3 hover:text-ink"
        )}
      >
        <Icon className="w-[18px] h-[18px] shrink-0" strokeWidth={1.75} />
        <span className="truncate">{group.label}</span>
      </LinkRapido>
    );
  }

  return (
    <div>
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={sectionId}
        className={cn(
          "w-full flex items-center gap-3 min-h-10 px-3 rounded-r1 text-[14px] font-medium transition-colors",
          hasActive ? "text-ink" : "text-ink-2 hover:text-ink",
          "hover:bg-panel-3"
        )}
      >
        <Icon className="w-[18px] h-[18px] shrink-0" strokeWidth={1.75} />
        <span className="truncate flex-1 text-left">{group.label}</span>
        <ChevronDown
          className={cn(
            "w-3.5 h-3.5 text-ink-3 shrink-0 transition-transform duration-150",
            open && "rotate-180"
          )}
        />
      </button>
      {open && (
        <div id={sectionId} className="mt-1 flex flex-col gap-0.5">
          {group.items!.map((it) => (
            <NavLink
              key={it.href}
              {...it}
              active={pathname === it.href || Boolean(it.rotas?.includes(pathname))}
              onNavigate={onNavigate}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** O menu sem o que a pessoa não abre; grupo que ficou vazio sai junto. */
function useMenuVisivel(): NavGroup[] {
  const visivel = useRotaVisivel();
  return React.useMemo(() => NAV
    .map((g) => (g.items ? { ...g, items: g.items.filter((i) => visivel(i.href)) } : g))
    .filter((g) => (g.href ? visivel(g.href) : g.items?.length)), [visivel]);
}

function NavTree({
  pathname,
  onNavigate,
}: {
  pathname: string;
  onNavigate?: () => void;
}) {
  const grupos = useMenuVisivel();
  return (
    <nav aria-label="Navegação principal" className="flex flex-col gap-1 px-3 py-4">
      {grupos.map((g) => (
        <NavSection
          key={g.label}
          group={g}
          pathname={pathname}
          onNavigate={onNavigate}
        />
      ))}
      <div className="h-px bg-line my-4 mx-2" />
      <NavSection group={{ label: "Ajustes", icon: Settings, items: NAV_FOOTER.flatMap((g) => g.href ? [{ label: g.label, href: g.href }] : g.items ?? []) }} pathname={pathname} onNavigate={onNavigate} />
    </nav>
  );
}

/* ══ Casca ═══════════════════════════════════════════════════ */

/**
 * Telas que se desenham sozinhas, sem barra nem menu.
 *
 * O login é a principal: mostrar a navegação da operação para quem ainda
 * não entrou anuncia o que existe lá dentro, e ainda oferece links que
 * todos levariam de volta para cá.
 */
/*
 * Páginas que não são "o sistema": login, cadastro e o relatório aberto
 * por link. O relatório vai para gestor e diretoria, gente que não tem
 * conta — mostrar menu de navegação que ninguém pode usar só atrapalha a
 * leitura e sugere que falta acesso.
 */
const SEM_MOLDURA = [
  "/apresentar/",
  // Páginas públicas de política e termos: quem chega nelas vem da tela de
  // consentimento do Google e não tem sessão, então não há menu a mostrar.
  "/privacidade",
  "/termos",
  "/entrar",
  "/auth",
  "/cadastro",
  "/comecar",
  "/relatorio/",
  // Convite vale para quem ainda não tem conta: menu de Integrações e
  // Configurações ali só oferece porta que a pessoa não pode abrir.
  "/convite/",
  "/manual/",
  "/oauth/",
];

/*
 * Menu lateral recolhível. A preferência fica no navegador; o Planejamento
 * abre sempre recolhido, porque tem menu próprio e precisa da largura para
 * as colunas do quadro. Sair do Planejamento devolve a preferência.
 */
const CHAVE_MENU = "menu-lateral";
const RECOLHE_SOZINHO = ["/planejamento"];

function useMenuLateral(pathname: string) {
  const recolheAqui = RECOLHE_SOZINHO.includes(pathname);
  const [preferencia, setPreferencia] = React.useState(true);
  const [aqui, setAqui] = React.useState<boolean | null>(null);

  React.useEffect(() => {
    try {
      setPreferencia(localStorage.getItem(CHAVE_MENU) !== "fechado");
    } catch {}
  }, []);
  // Mudou de tela: vale de novo o padrão daquela tela.
  React.useEffect(() => setAqui(null), [pathname]);

  const aberto = aqui ?? (recolheAqui ? false : preferencia);
  const alternar = () => {
    const novo = !aberto;
    setAqui(novo);
    if (!recolheAqui) {
      setPreferencia(novo);
      try {
        localStorage.setItem(CHAVE_MENU, novo ? "aberto" : "fechado");
      } catch {}
    }
  };
  return { aberto, alternar };
}

const semAssinatura = () => () => {};
const lerExpedicao = () => document.cookie.split("; ").includes(`${COOKIE_EXPEDICAO}=1`);
const expedicaoServidor = () => false;

/** Quem é da expedição vê só a empresa, a conta e a tela de Envios. */
export function MolduraExpedicao({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-full">
      <header className="fixed top-0 inset-x-0 z-40 bg-panel border-b border-line">
        <div className="gerizo-topbar flex items-center gap-2 px-3 md:px-5" style={{ height: "var(--topbar)" }}>
          <Wordmark />
          <SeletorEmpresa />
          <div className="flex-1" />
          <div className="hidden md:flex"><ThemeToggle /></div>
          <MenuConta semConfiguracoes />
        </div>
      </header>
      <main id="conteudo" tabIndex={-1} className="relative min-w-0" style={{ paddingTop: "var(--topbar)" }}>
        {children}
      </main>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const demo = useDemoMode();
  const soExpedicao = React.useSyncExternalStore(semAssinatura, lerExpedicao, expedicaoServidor);
  const [moreOpen, setMoreOpen] = React.useState(false);
  const menu = useMenuLateral(pathname);
  const grupos = useMenuVisivel();

  React.useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  if (paginaComercial(pathname) || SEM_MOLDURA.some((p) => pathname.startsWith(p))) {
    return <>{children}</>;
  }

  if (!demo && soExpedicao) return <MolduraExpedicao>{children}</MolduraExpedicao>;

  return (
    <div key={demo ? "demonstracao" : "operacao"} className="min-h-full">
      <DemoAnchor href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-r1 focus:bg-panel focus:p-3">Ir para o conteúdo</DemoAnchor>
      {/* barra superior */}
      <header className="fixed top-0 inset-x-0 z-40 bg-panel border-b border-line">
        <div
          className="gerizo-topbar flex items-center gap-1 px-3 md:gap-3 md:pl-0 md:pr-5"
          style={{ height: "var(--topbar)" }}
        >
          <div className={cn("gerizo-shell-brand shrink-0 flex items-center justify-between gap-3 md:px-5", menu.aberto && "md:w-[var(--rail)] md:border-r md:border-line md:self-stretch")}>
          <Wordmark />
          <button
            type="button"
            onClick={menu.alternar}
            aria-label={menu.aberto ? "Recolher menu" : "Abrir menu"}
            title={menu.aberto ? "Recolher menu" : "Abrir menu"}
            aria-expanded={menu.aberto}
            aria-controls="gerizo-menu-lateral"
            className="hidden md:flex h-9 w-9 shrink-0 items-center justify-center rounded-r1 text-ink-3 hover:bg-panel-3 hover:text-ink"
          >
            {menu.aberto ? <PanelLeftClose className="h-[18px] w-[18px]" /> : <PanelLeftOpen className="h-[18px] w-[18px]" />}
          </button>
          </div>

          

          <SeletorEmpresa />

          <div className="flex-1" />

          <BuscaGlobal />

          <div className="hidden md:block"><BotaoAtualizar compacto /></div>

          <Link
            href="/conversa"
            aria-label="Conversar"
            title="Conversar"
            className="w-9 h-9 rounded-r1 flex items-center justify-center text-ink-2 hover:bg-panel-3 hover:text-ink transition-colors"
          >
            <MessagesSquare className="w-4 h-4" />
          </Link>

          <SinoAlertas />

          <div className="hidden md:flex"><ThemeToggle /></div>

          <Link href="/glossario" aria-label="Ajuda e glossário" title="Ajuda e glossário" className="hidden sm:flex h-9 w-9 items-center justify-center rounded-r1 text-ink-2 hover:bg-panel-3"><CircleHelp size={18} /></Link>
          <MenuConta />
        </div>
      </header>

      {/* rail lateral */}
      <aside
        id="gerizo-menu-lateral"
        className={cn(
          "gerizo-sidebar hidden md:flex flex-col fixed left-0 bottom-0 z-30 bg-panel-2"
        )}
        style={{ top: "var(--topbar)", width: menu.aberto ? "var(--rail)" : "64px" }}
      >
        <div className="flex-1 overflow-y-auto">
          {menu.aberto ? <NavTree pathname={pathname} /> : <nav aria-label="Navegação recolhida" className="flex flex-col items-center gap-1 py-4">
            {grupos.map((group) => {
              const Icon = group.icon;
              const active = group.href ? group.href === pathname : group.items?.some((item) => item.href === pathname || item.rotas?.includes(pathname));
              return <LinkRapido key={group.label} href={group.href ?? group.items![0].href} title={group.label} aria-label={group.label} aria-current={active ? "page" : undefined} className={cn("grid h-11 w-11 place-items-center rounded-r1 text-ink-2 hover:bg-panel-3", active && "gerizo-nav-active")}><Icon size={19} strokeWidth={1.75} /></LinkRapido>;
            })}
            <button type="button" onClick={menu.alternar} aria-label="Abrir navegação completa" className="mt-3 grid h-11 w-11 place-items-center rounded-r1 text-ink-2 hover:bg-panel-3"><Menu size={19} /></button>
          </nav>}
        </div>
        {menu.aberto && <RodapeEmpresa />}
      </aside>

      {/* conteúdo */}
      <main
        id="conteudo"
        tabIndex={-1}
        className={cn("relative min-w-0 pb-[calc(5.75rem+env(safe-area-inset-bottom))] md:pb-0", menu.aberto ? "md:pl-[var(--rail)]" : "md:pl-16")}
        style={{ paddingTop: "var(--topbar)" }}
      >
        {children}
      </main>

      <BarraCelular pathname={pathname} onMore={() => setMoreOpen(true)} />

      {moreOpen && <Sheet title="Todas as áreas" onClose={() => setMoreOpen(false)}>
        <RodapeEmpresa />
        <div className="px-4 py-3"><BotaoAtualizar compacto /></div>
        <NavTree pathname={pathname} onNavigate={() => setMoreOpen(false)} />
        <div className="mx-4 mb-5 flex items-center justify-between border-t border-line pt-3"><span className="text-ink-2">Aparência e conta</span><div className="flex items-center gap-2"><ThemeToggle /><MenuConta paraCima /></div></div>
      </Sheet>}
    </div>
  );
}

/*
 * Menu da conta no avatar: Configurações e Sair. Até aqui o avatar só
 * levava a Configurações, e não existia jeito nenhum de sair da conta.
 */
function MenuConta({ paraCima = false, semConfiguracoes = false }: { paraCima?: boolean; semConfiguracoes?: boolean }) {
  const demo = useDemoMode();
  const [aberto, setAberto] = React.useState(false);
  const [saindo, setSaindo] = React.useState(false);
  const caixa = React.useRef<HTMLDivElement>(null);
  const acionador = React.useRef<HTMLButtonElement>(null);
  const menuId = React.useId();

  React.useEffect(() => {
    if (!aberto) return;
    caixa.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const fora = (e: MouseEvent) => {
      if (!caixa.current?.contains(e.target as Node)) setAberto(false);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setAberto(false); acionador.current?.focus(); } };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [aberto]);

  async function sair() {
    if (demo) { window.location.assign("/conheca"); return; }
    setSaindo(true);
    try {
      await gerizoFetch("/api/sair", { method: "POST" });
    } finally {
      // Recarga inteira, não navegação: limpa o cache do navegador junto
      // com a sessão — nada da conta anterior fica na memória da página.
      window.location.assign("/entrar");
    }
  }

  return (
    <div ref={caixa} className={cn("gerizo-account relative", semConfiguracoes && "!block")} onKeyDown={(event) => {
      if (!aberto || !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const itens = [...(caixa.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
      const atual = itens.indexOf(document.activeElement as HTMLElement);
      const proximo = event.key === "Home" ? 0 : event.key === "End" ? itens.length - 1 : (atual + (event.key === "ArrowDown" ? 1 : -1) + itens.length) % itens.length;
      itens[proximo]?.focus();
    }}>
      <button
        ref={acionador}
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-controls={menuId}
        aria-label="Conta"
        title="Conta"
        className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-panel-3 text-ink-2 hover:text-ink"
      >
        <UserRound size={17} />
      </button>
      {aberto && (
        <div id={menuId} role="menu" className={cn("absolute right-0 z-50 w-52 rounded-r2 border border-line bg-panel p-1 shadow-[var(--sh-3)]", paraCima ? "bottom-11" : "top-11")}>
          {!semConfiguracoes && <Link
            href="/configuracoes"
            role="menuitem"
            onClick={() => setAberto(false)}
            className="flex h-10 items-center gap-2.5 rounded-r1 px-3 text-[13px] text-ink hover:bg-panel-3"
          >
            <Settings className="h-4 w-4 text-ink-3" />
            Configurações
          </Link>}
          <button
            type="button"
            role="menuitem"
            onClick={sair}
            disabled={saindo}
            className="flex h-10 w-full items-center gap-2.5 rounded-r1 px-3 text-left text-[13px] text-down hover:bg-down-wash disabled:opacity-60"
          >
            <LogOut className="h-4 w-4" />
            {saindo ? "Saindo…" : "Sair da conta"}
          </button>
        </div>
      )}
    </div>
  );
}

/*
 * Rodapé do menu: de QUEM é o número na tela. Com várias empresas no
 * sistema, saber em qual se está não pode depender do seletor do topo, que
 * some quando a pessoa só tem uma operação. Lê a mesma rota do seletor.
 */
function RodapeEmpresa() {
  const [empresa, setEmpresa] = React.useState<{ empresa: string; operacao: string; varias: boolean } | null>(null);
  React.useEffect(() => {
    let vivo = true;
    const ler = () =>
      gerizoFetch("/api/operacao")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!vivo || !d?.id) return;
          const ops = (d.operacoes ?? []) as { id: string; nome: string; empresa: string }[];
          const atual = ops.find((o) => o.id === d.id);
          if (atual) setEmpresa({ empresa: atual.empresa || atual.nome, operacao: atual.nome, varias: ops.length > 1 });
        })
        .catch(() => {});
    ler();
    // Trocar de empresa não remonta o menu: relê quando o seletor avisa.
    window.addEventListener("gerizo:operacao-trocada", ler);
    return () => {
      vivo = false;
      window.removeEventListener("gerizo:operacao-trocada", ler);
    };
  }, []);
  if (!empresa) return null;
  return (
    <Link
      href="/configuracoes"
      className="flex items-center gap-2.5 border-t border-line px-4 py-3 hover:bg-panel-3 transition-colors"
      title="Configurações"
    >
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink text-[13px] font-semibold text-panel">
        {empresa.empresa.trim().charAt(0).toUpperCase()}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-[13px] font-medium text-ink">{empresa.empresa}</span>
        {empresa.varias && <span className="truncate text-[12px] text-ink-3">{empresa.operacao}</span>}
      </span>
    </Link>
  );
}

/* ══ Cabeçalho de página ═════════════════════════════════════ */

function subscribeMobile(callback: () => void) {
  const query = window.matchMedia("(max-width: 767px)");
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}
const isMobile = () => window.matchMedia("(max-width: 767px)").matches;
const serverMobile = () => false;

export function PageHeader({ title, breadcrumb, description, help, badge, actions, filters, mobileFilters = true, inlineFilters = false, compact = false, areaNavigation = true }: {
  title: string; breadcrumb?: string; description?: string; help?: string; badge?: React.ReactNode;
  actions?: React.ReactNode; filters?: React.ReactNode; mobileFilters?: boolean; inlineFilters?: boolean; compact?: boolean; areaNavigation?: boolean;
}) {
  const mobile = React.useSyncExternalStore(subscribeMobile, isMobile, serverMobile);
  const [openFilters, setOpenFilters] = React.useState(false);
  const [openHelp, setOpenHelp] = React.useState(false);
  const helpId = React.useId();
  return (
    <header className={cn("gerizo-page-header px-4 pt-5 pb-1 md:px-6 md:pt-5", mobileFilters && "gerizo-page-header--sheet-filters", inlineFilters && "gerizo-page-header--inline", compact && "gerizo-page-header--compact")}>
      {breadcrumb && !["Vendas", "Anúncios", "Promoções", "Monitoramento", "Automações", "Dados", "Relatórios"].includes(breadcrumb) && <p className="mb-1.5 text-[12px] font-medium text-ink-3">{breadcrumb}</p>}
      <div className="gerizo-header-row flex flex-wrap items-center justify-between gap-4">
        {/* Base de 14rem: com `flex-1` puro o título encolhia até zero e os
            botões tomavam a linha — no Catálogo, a descrição caía uma
            palavra por linha. Assim, se os botões não cabem ao lado, descem. */}
        <div className="min-w-0 flex-[1_1_14rem]">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[24px] font-semibold leading-8 tracking-[-0.035em] text-ink md:text-[28px] md:leading-9">{title}</h1>
            {help && <button type="button" aria-label={`Sobre ${title}`} aria-expanded={openHelp} aria-controls={helpId} onClick={() => setOpenHelp(v => !v)} className="flex h-9 w-9 items-center justify-center rounded-full text-ink-3 hover:bg-panel-3 hover:text-ink"><CircleHelp size={17} aria-hidden /></button>}
            {badge}
          </div>
          {description && (description.length > 115
            ? <Disclosure title="Sobre esta análise" className="mt-3 max-w-3xl">{description}</Disclosure>
            : <p className="mt-1 text-[14px] leading-relaxed text-ink-2">{description}</p>)}
          {help && openHelp && <p id={helpId} className="mt-2 max-w-2xl rounded-r1 border border-line bg-panel px-3 py-2 text-[14px] leading-relaxed text-ink-2">{help}</p>}
        </div>
        {inlineFilters && filters && !mobile && <div className="gerizo-inline-filters min-w-0">{filters}</div>}
        {(actions || (filters && mobileFilters && mobile)) && <div className="flex max-w-full flex-wrap items-center gap-2">
          {actions}
          {filters && mobileFilters && mobile && <Button onClick={() => setOpenFilters(true)}><SlidersHorizontal size={16} />Filtros</Button>}
        </div>}
      </div>
      {!inlineFilters && filters && (!mobile || !mobileFilters) && <div className="gerizo-filters-zone mt-4 min-w-0">{filters}</div>}
      {inlineFilters && filters && mobile && !mobileFilters && <div className="mt-4 min-w-0">{filters}</div>}
      {filters && mobile && mobileFilters && openFilters && <FilterSheet onClose={() => setOpenFilters(false)} applyLabel="Ver resultados">{filters}</FilterSheet>}
      {areaNavigation && <React.Suspense fallback={null}><NavegacaoArea /></React.Suspense>}
    </header>
  );
}

export function PageBody({
  children,
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div {...props} className={cn("gerizo-page-body min-w-0 px-4 md:px-6 py-5 md:py-6 space-y-5", className)}>
      {children}
    </div>
  );
}

export function ComingSoon({ title, breadcrumb }: { title: string; breadcrumb?: string }) {
  return (
    <>
      <PageHeader title={title} breadcrumb={breadcrumb} />
      <PageBody>
        <div className="panel panel-1 py-16 flex flex-col items-center text-center px-6">
          <Badge tone="neutral">Em breve</Badge>
          <p className="text-[13px] font-semibold text-ink mt-3">
            Módulo ainda não construído
          </p>
          <p className="text-[12px] text-ink-3 mt-1 max-w-sm">
            A estrutura de navegação já reserva o lugar. A tela entra na fase 2.
          </p>
        </div>
      </PageBody>
    </>
  );
}
