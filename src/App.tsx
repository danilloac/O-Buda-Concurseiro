import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import { gravarRolagem, lerRolagem } from './componentes/lembrarDaTela'
import { acompanharReservaFlutuante } from './componentes/reservaFlutuante'
import { Hoje } from './telas/Hoje'
import { Giro } from './telas/Giro'
import { Atencao } from './telas/Atencao'
import { Conta } from './telas/Conta'
import { Registrar } from './telas/Registrar'
import { Painel } from './telas/Painel'
import { RaioX } from './telas/RaioX'
import { Revisao } from './telas/Revisao'
import { Erros } from './telas/Erros'
import { Edital } from './telas/Edital'
import { Historico } from './telas/Historico'
import { Configuracao } from './telas/Configuracao'
import { ImportarAssistente } from './telas/ImportarAssistente'
import { Simulados } from './telas/Simulados'
import { NotaSimulada } from './telas/NotaSimulada'
import { Central } from './telas/Central'
import { PontosDaProva } from './telas/PontosDaProva'
import { MatrizAssuntos } from './telas/MatrizAssuntos'
import { Recuperacao } from './telas/Recuperacao'
import { Saude } from './telas/Saude'
import { Indicadores } from './telas/Indicadores'
import { Materias } from './telas/Materias'
import { Planos } from './telas/Planos'
import { Concursos } from './telas/Concursos'
import { TecPlanilha } from './telas/TecPlanilha'
const FontesEstatisticas = lazy(() => import('./telas/FontesEstatisticas').then((m) => ({ default: m.FontesEstatisticas })))
import { Equivalencias } from './telas/Equivalencias'
import { PerfilAprendizagem } from './telas/PerfilAprendizagem'
import { EficaciaDosMetodos } from './telas/EficaciaDosMetodos'
import { SeletorPlano } from './componentes/SeletorPlano'
import {
  IconeAjuda,
  IconeBusca,
  IconeCasa,
  IconeEngrenagem,
  IconeEstrategia,
  IconeLivro,
  IconeMais,
  IconeMenuLateral,
  IconeNota,
  IconePainel,
  IconeSomar,
} from './componentes/Icones'
import { ProvedorSessao, useRegistrarSessao } from './componentes/RegistrarSessao'
import { BoasVindas } from './componentes/BoasVindas'
import { AvisoMarco } from './componentes/EtapasCadernos'
import { AvisoCopia } from './componentes/AvisoCopia'
import { BuscaGlobal } from './componentes/BuscaGlobal'
import { gravarFlag, lerFlag } from './componentes/Ajuda'
import { useEstado } from './dados/Estado'
import { BotaoTema, useTema } from './componentes/Tema'
import { AREAS, ROTAS, areaDaRota, submenuDaArea, type Area, type AreaId } from './navegacao'

const ICONES_AREA: Record<AreaId, ReactNode> = {
  hoje: <IconeCasa />,
  estudar: <IconeLivro />,
  desempenho: <IconePainel />,
  estrategia: <IconeEstrategia />,
  configuracoes: <IconeEngrenagem />,
}

/** A tela de cada rota do menu (as rotas e seus grupos estão em navegacao.ts). */
const ELEMENTOS: Record<string, ReactNode> = {
  '/': <Hoje />,
  '/atencao': <Atencao />,
  '/giro': <Giro />,
  '/materias': <Materias />,
  '/registrar': <Registrar />,
  '/revisao': <Revisao />,
  '/erros': <Erros />,
  '/recuperacao': <Recuperacao />,
  '/painel': <Painel />,
  '/saude': <Saude />,
  '/evolucao': <Indicadores />,
  '/raio-x': <RaioX />,
  '/simulados': <Simulados />,
  '/nota-simulada': <NotaSimulada />,
  '/historico': <Historico />,
  '/central': <Central />,
  '/edital': <Edital />,
  '/pontos-da-prova': <PontosDaProva />,
  '/matriz-assuntos': <MatrizAssuntos />,
  '/importar': <ImportarAssistente />,
  '/fontes': <FontesEstatisticas />,
  '/concursos': <Concursos />,
  '/planos': <Planos />,
  '/equivalencias': <Equivalencias />,
  '/perfil-aprendizagem': <PerfilAprendizagem />,
  '/eficacia-metodos': <EficaciaDosMetodos />,
  '/tec-planilha': <TecPlanilha />,
  '/configuracao': <Configuracao />,
  '/conta': <Conta />,
}

const CHAVE_TOUR = 'buda:tour:v1'
const CHAVE_MENU = 'buda:menu-recolhido'

export function App() {
  return (
    <ProvedorSessao>
      <Casca />
    </ProvedorSessao>
  )
}

/** true quando a janela é mais estreita que `px` (o menu lateral vira só ícones). */
function useMaisEstreito(px: number) {
  const consulta = `(max-width: ${px - 1}px)`
  const [estreito, setEstreito] = useState(() => typeof matchMedia === 'function' && matchMedia(consulta).matches)
  useEffect(() => {
    if (typeof matchMedia !== 'function') return
    const mq = matchMedia(consulta)
    const mudou = () => setEstreito(mq.matches)
    mudou()
    mq.addEventListener?.('change', mudou)
    return () => mq.removeEventListener?.('change', mudou)
  }, [consulta])
  return estreito
}

/** As telas da área em que a pessoa está, no alto do conteúdo (todas as telas continuam a um toque). */
function SubmenuDaArea({ area }: { area: Area }) {
  const trilho = useRef<HTMLDivElement>(null)
  const local = useLocation()
  const itens = submenuDaArea(area)
  useEffect(() => {
    const t = trilho.current
    const ativo = t?.querySelector<HTMLElement>('.ativo')
    if (t && ativo) t.scrollLeft = ativo.offsetLeft - (t.clientWidth - ativo.offsetWidth) / 2
  }, [local.pathname])
  if (!itens.length) return null
  return (
    <nav className="submenu" aria-label={`Telas de ${area.nome}`}>
      <div className="submenu-trilho" ref={trilho}>
        {itens.map((t) => (
          <NavLink key={t.rota} to={t.rota} end title={t.descricao} className={({ isActive }) => (isActive ? 'ativo' : '')}>
            {t.nome}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}

function Casca() {
  const [maisAberto, setMaisAberto] = useState(false)
  const [buscaAberta, setBuscaAberta] = useState(false)
  const { estado: estadoDoApp } = useEstado()
  // O passeio de primeiro uso só aparece para quem ainda não o dispensou E ainda não registrou nenhuma sessão (quem já usa o app, ainda que em outro aparelho, não o vê).
  const [tour, setTour] = useState(() => !lerFlag(CHAVE_TOUR) && estadoDoApp.sessoes.length === 0)
  const [recolhido, setRecolhido] = useState(() => lerFlag(CHAVE_MENU))
  const estreito = useMaisEstreito(1100)
  const compacto = recolhido || estreito
  const { abrir, abrirNotas } = useRegistrarSessao()
  useTema() // aplica o tema salvo neste aparelho
  useEffect(() => acompanharReservaFlutuante(), []) // espaço da barra de baixo e do relógio minimizado
  const local = useLocation()
  const area = areaDaRota(local.pathname)
  const tipoDeNavegacao = useNavigationType()
  const tipoRef = useRef({ tipo: tipoDeNavegacao, key: local.key })
  tipoRef.current = { tipo: tipoDeNavegacao, key: local.key }
  // Guarda a rolagem de cada entrada do histórico; ao voltar (botão Voltar do navegador), a tela reabre onde estava.
  useEffect(() => {
    const key = local.key
    let quadro = 0
    const guardar = () => {
      cancelAnimationFrame(quadro)
      quadro = requestAnimationFrame(() => gravarRolagem(key, window.scrollY))
    }
    window.addEventListener('scroll', guardar, { passive: true })
    return () => {
      window.removeEventListener('scroll', guardar)
      cancelAnimationFrame(quadro)
    }
  }, [local.key])
  useEffect(() => {
    setMaisAberto(false)
    const salva = tipoRef.current.tipo === 'POP' ? lerRolagem(tipoRef.current.key) : null
    if (salva === null) {
      window.scrollTo?.(0, 0)
      return
    }
    // a tela acabou de montar: espera o conteúdo ocupar o lugar antes de rolar
    const q = requestAnimationFrame(() => window.scrollTo?.(0, salva))
    return () => cancelAnimationFrame(q)
  }, [local.pathname])
  const fecharTour = useCallback(() => {
    gravarFlag(CHAVE_TOUR, true)
    setTour(false)
  }, [])
  const alternarMenu = () =>
    setRecolhido((v) => {
      gravarFlag(CHAVE_MENU, !v)
      return !v
    })
  // Ctrl/Cmd+K ou "/" abre a busca (a barra só vale fora de campos de texto).
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement | null
      const emCampo = !!alvo && (alvo.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(alvo.tagName))
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setBuscaAberta((v) => !v)
      } else if (e.key === '/' && !emCampo && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault()
        setBuscaAberta(true)
      }
    }
    document.addEventListener('keydown', tecla)
    return () => document.removeEventListener('keydown', tecla)
  }, [])

  const linkDaArea = (a: Area, extra = '') => (
    <Link
      key={a.id}
      to={a.entrada}
      className={`${extra}${a.id === area.id ? ' ativo' : ''}`.trim()}
      aria-current={a.id === area.id ? 'page' : undefined}
      title={compacto ? a.nome : undefined}
      aria-label={compacto ? a.nome : undefined}
    >
      {ICONES_AREA[a.id]} <span className="rotulo-nav">{extra === 'item-barra' ? a.curto : a.nome}</span>
    </Link>
  )

  return (
    <div className={`casca${compacto ? ' menu-compacto' : ''}`}>
      <a
        className="pular-conteudo"
        href="#conteudo"
        onClick={(e) => {
          e.preventDefault()
          document.getElementById('conteudo')?.focus()
        }}
      >
        Pular para o conteúdo
      </a>
      {/* Computador e tablet largo: barra lateral com as cinco áreas, recolhível */}
      <nav className="lateral" aria-label="Principal">
        <Link className="marca" to="/" aria-label="O Buda Concurseiro, ir para Hoje">
          <span className="marca-simbolo" aria-hidden="true" /> <span className="rotulo-nav">O Buda Concurseiro</span>
        </Link>
        <SeletorPlano />
        <button type="button" className="botao registrar-lateral" onClick={() => abrir()} title={compacto ? 'Registrar estudo' : undefined} aria-label="Registrar estudo">
          <IconeSomar /> <span className="rotulo-nav">Registrar estudo</span>
        </button>
        <button type="button" className="como-usar busca-lateral" onClick={() => setBuscaAberta(true)} title="Buscar (Ctrl+K ou /)" aria-label="Buscar no app">
          <IconeBusca /> <span className="rotulo-nav">Buscar</span>
          <kbd className="rotulo-nav">Ctrl K</kbd>
        </button>
        <div className="grupo-nav areas">{AREAS.map((a) => linkDaArea(a))}</div>
        <div className="lateral-rodape">
          <button type="button" className="como-usar notas-lateral" onClick={() => abrirNotas()} title={compacto ? 'Anotações' : undefined} aria-label="Anotações">
            <IconeNota /> <span className="rotulo-nav">Anotações</span>
          </button>
          <BotaoTema />
          <button type="button" className="como-usar" onClick={() => setTour(true)} title={compacto ? 'Como usar o app' : undefined} aria-label="Como usar o app">
            <IconeAjuda /> <span className="rotulo-nav">Como usar o app</span>
          </button>
          {!estreito && (
            <button type="button" className="como-usar" onClick={alternarMenu} aria-pressed={recolhido} title={recolhido ? 'Expandir o menu' : 'Recolher o menu'} aria-label={recolhido ? 'Expandir o menu' : 'Recolher o menu'}>
              <IconeMenuLateral /> <span className="rotulo-nav">{recolhido ? 'Expandir menu' : 'Recolher menu'}</span>
            </button>
          )}
        </div>
      </nav>

      {/* Celular: faixa de cima com marca, busca e ferramentas */}
      <header className="topo-movel">
        <Link className="marca" to="/" aria-label="O Buda Concurseiro, ir para Hoje">
          <span className="marca-simbolo" aria-hidden="true" /> O Buda Concurseiro
        </Link>
        <span className="topo-movel-acoes">
          <button type="button" className="icone-botao" onClick={() => setBuscaAberta(true)} aria-label="Buscar no app">
            <IconeBusca />
          </button>
          <button
            type="button"
            className={`icone-botao${maisAberto ? ' ativo' : ''}`}
            aria-expanded={maisAberto}
            aria-controls="menu-mais"
            aria-label="Mais ferramentas"
            onClick={() => setMaisAberto((v) => !v)}
          >
            <IconeMais />
          </button>
        </span>
      </header>

      {/* Celular: barra de baixo com as cinco áreas; Registrar fica flutuante em qualquer área */}
      <nav className="nav" aria-label="Principal no celular">
        {AREAS.map((a) => linkDaArea(a, 'item-barra'))}
      </nav>
      <button type="button" className="fab-flutuante" onClick={() => abrir()} aria-label="Registrar estudo">
        <IconeSomar />
      </button>

      {maisAberto && (
        <>
          <div className="veu" onClick={() => setMaisAberto(false)} />
          <div id="menu-mais" className="menu-mais menu-ferramentas" role="menu">
            <SeletorPlano />
            <button
              type="button"
              className="como-usar"
              role="menuitem"
              onClick={() => {
                setMaisAberto(false)
                abrirNotas()
              }}
            >
              <IconeNota /> Anotações
            </button>
            <button
              type="button"
              className="como-usar"
              role="menuitem"
              onClick={() => {
                setMaisAberto(false)
                setTour(true)
              }}
            >
              <IconeAjuda /> Como usar o app
            </button>
            <BotaoTema className="como-usar tema-mais" />
          </div>
        </>
      )}

      <main className="conteudo" id="conteudo" tabIndex={-1}>
        <SubmenuDaArea area={area} />
        <AvisoCopia />
        <Routes>
          {ROTAS.map((r) => (
            <Route key={r} path={r} element={<Suspense fallback={<p className="discreto" role="status">Carregando…</p>}>{ELEMENTOS[r]}</Suspense>} />
          ))}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>

      {buscaAberta && <BuscaGlobal fechar={() => setBuscaAberta(false)} />}
      {tour && <BoasVindas fechar={fecharTour} />}
      <AvisoMarco />
    </div>
  )
}
