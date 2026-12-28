import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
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
import { Equivalencias } from './telas/Equivalencias'
import { SeletorPlano } from './componentes/SeletorPlano'
import {
  IconeAjuda,
  IconeConfig,
  IconeConta,
  IconeEdital,
  IconeErros,
  IconeGiro,
  IconeHistorico,
  IconeHoje,
  IconeMais,
  IconePainel,
  IconeRaioX,
  IconeRegistrar,
  IconeRevisao,
  IconeSomar,
  IconeSimulado,
  IconeNotaSimulada,
  IconeNota,
  IconeAlvo,
  IconeMaterias,
  IconePlanos,
} from './componentes/Icones'
import { ProvedorSessao, useRegistrarSessao } from './componentes/RegistrarSessao'
import { BoasVindas } from './componentes/BoasVindas'
import { AvisoMarco } from './componentes/EtapasCadernos'
import { AvisoCopia } from './componentes/AvisoCopia'
import { gravarFlag, lerFlag } from './componentes/Ajuda'
import { BotaoTema, useTema } from './componentes/Tema'

type Grupo = 'Estudar' | 'Acompanhar' | 'Ajustes'

interface Tela {
  rota: string
  nome: string
  descricao: string
  grupo: Grupo
  icone: ReactNode
  elemento: ReactNode
  naBarra?: boolean // aparece direto na barra do celular
}

const TELAS: Tela[] = [
  { rota: '/', nome: 'Hoje', descricao: 'O plano do dia', grupo: 'Estudar', icone: <IconeHoje />, elemento: <Hoje />, naBarra: true },
  { rota: '/giro', nome: 'Ciclo', descricao: 'A semana, matéria por matéria', grupo: 'Estudar', icone: <IconeGiro />, elemento: <Giro />, naBarra: true },
  { rota: '/materias', nome: 'Matérias', descricao: 'Matérias, tópicos e registros', grupo: 'Estudar', icone: <IconeMaterias />, elemento: <Materias /> },
  { rota: '/registrar', nome: 'Questões', descricao: 'Log de questões resolvidas', grupo: 'Estudar', icone: <IconeRegistrar />, elemento: <Registrar /> },
  { rota: '/revisao', nome: 'Revisão', descricao: 'Fila de teoria para revisar', grupo: 'Estudar', icone: <IconeRevisao />, elemento: <Revisao /> },
  { rota: '/erros', nome: 'Erros', descricao: 'Caderno de erros do Tec', grupo: 'Estudar', icone: <IconeErros />, elemento: <Erros /> },
  { rota: '/recuperacao', nome: 'Recuperação', descricao: 'Plano para cada ponto fraco, a partir da causa dos erros', grupo: 'Estudar', icone: <IconeErros />, elemento: <Recuperacao /> },
  { rota: '/painel', nome: 'Painel', descricao: 'Gráficos de questões e acerto', grupo: 'Acompanhar', icone: <IconePainel />, elemento: <Painel />, naBarra: true },
  { rota: '/central', nome: 'Central de Inteligência', descricao: 'Editais, retificações, provas anteriores e a incidência que fundamenta o plano', grupo: 'Acompanhar', icone: <IconeEdital />, elemento: <Central /> },
  { rota: '/saude', nome: 'Saúde da preparação', descricao: 'Cobertura, domínio, revisões, erros e nota, com o que fazer em cada problema', grupo: 'Acompanhar', icone: <IconePainel />, elemento: <Saude /> },
  { rota: '/evolucao', nome: 'Evolução', descricao: 'Acerto, retenção, revisões e nota: o que mudou de um período para o outro', grupo: 'Acompanhar', icone: <IconePainel />, elemento: <Indicadores /> },
  { rota: '/raio-x', nome: 'Raio-X', descricao: 'Seu acerto em cada tópico, do pior ao melhor', grupo: 'Acompanhar', icone: <IconeRaioX />, elemento: <RaioX /> },
  { rota: '/edital', nome: 'Edital', descricao: 'Edital verticalizado', grupo: 'Acompanhar', icone: <IconeEdital />, elemento: <Edital /> },
  { rota: '/simulados', nome: 'Simulados', descricao: 'Provas completas e evolução', grupo: 'Acompanhar', icone: <IconeSimulado />, elemento: <Simulados /> },
  { rota: '/nota-simulada', nome: 'Nota simulada', descricao: 'Sua nota na prova e o que mais a faria subir', grupo: 'Acompanhar', icone: <IconeNotaSimulada />, elemento: <NotaSimulada /> },
  { rota: '/pontos-da-prova', nome: 'Pontos da prova', descricao: 'Quantas questões cada tópico deve ter na prova', grupo: 'Acompanhar', icone: <IconeAlvo />, elemento: <PontosDaProva /> },
  { rota: '/matriz-assuntos', nome: 'Matriz de assuntos', descricao: 'Onde investir: incidência × domínio de cada assunto', grupo: 'Acompanhar', icone: <IconeAlvo />, elemento: <MatrizAssuntos /> },
  { rota: '/historico', nome: 'Histórico', descricao: 'Sessões dia a dia e ciclos fechados', grupo: 'Acompanhar', icone: <IconeHistorico />, elemento: <Historico /> },
  { rota: '/equivalencias', nome: 'Tec × edital', descricao: 'Tópicos do Tec ligados aos itens do edital', grupo: 'Ajustes', icone: <IconeEdital />, elemento: <Equivalencias /> },
  { rota: '/concursos', nome: 'Concursos', descricao: 'Estudar vários concursos juntos: assuntos em comum e onde estudar primeiro', grupo: 'Ajustes', icone: <IconePlanos />, elemento: <Concursos /> },
  { rota: '/planos', nome: 'Planos', descricao: 'Um plano de estudo por edital', grupo: 'Ajustes', icone: <IconePlanos />, elemento: <Planos /> },
  { rota: '/configuracao', nome: 'Configuração', descricao: 'Horas, matérias, provas e metas', grupo: 'Ajustes', icone: <IconeConfig />, elemento: <Configuracao /> },
  { rota: '/conta', nome: 'Conta', descricao: 'Login, sincronização e zerar registros', grupo: 'Ajustes', icone: <IconeConta />, elemento: <Conta /> },
]
const GRUPOS: Grupo[] = ['Estudar', 'Acompanhar', 'Ajustes']
const CHAVE_TOUR = 'buda:tour:v1'

export function App() {
  return (
    <ProvedorSessao>
      <Casca />
    </ProvedorSessao>
  )
}

function Casca() {
  const [maisAberto, setMaisAberto] = useState(false)
  const [tour, setTour] = useState(() => !lerFlag(CHAVE_TOUR))
  const { abrir, abrirNotas } = useRegistrarSessao()
  useTema() // aplica o tema salvo neste aparelho
  const local = useLocation()
  useEffect(() => {
    setMaisAberto(false)
    window.scrollTo?.(0, 0)
  }, [local.pathname])
  const fecharTour = useCallback(() => {
    gravarFlag(CHAVE_TOUR, true)
    setTour(false)
  }, [])
  const classe = ({ isActive }: { isActive: boolean }) => (isActive ? 'ativo' : '')
  const foraDaBarra = TELAS.filter((t) => !t.naBarra)
  const emOutra = foraDaBarra.some((t) => t.rota === local.pathname)
  const barra = TELAS.filter((t) => t.naBarra)

  return (
    <div className="casca">
      {/* Computador: barra lateral com grupos */}
      <nav className="lateral" aria-label="Principal">
        <a className="marca" href="/">
          <span className="marca-simbolo" aria-hidden="true" /> O Buda Concurseiro
        </a>
        <SeletorPlano />
        <button type="button" className="botao registrar-lateral" onClick={() => abrir()}>
          <IconeSomar /> Registrar estudo
        </button>
        <button type="button" className="como-usar notas-lateral" onClick={() => abrirNotas()}>
          <IconeNota /> Anotações
        </button>
        {GRUPOS.map((g) => (
          <div key={g} className="grupo-nav">
            <div className="grupo-titulo">{g}</div>
            {TELAS.filter((t) => t.grupo === g).map((t) => (
              <NavLink key={t.rota} to={t.rota} end={t.rota === '/'} className={classe} title={t.descricao}>
                {t.icone} {t.nome}
              </NavLink>
            ))}
          </div>
        ))}
        <div className="lateral-rodape">
          <BotaoTema />
          <button type="button" className="como-usar" onClick={() => setTour(true)}>
            <IconeAjuda /> Como usar o app
          </button>
        </div>
      </nav>

      {/* Celular: barra de baixo com o botão de registrar no meio */}
      <nav className="nav" aria-label="Principal no celular">
        {barra.slice(0, 2).map((t) => (
          <NavLink key={t.rota} to={t.rota} end={t.rota === '/'} className={classe}>
            {t.icone} {t.nome}
          </NavLink>
        ))}
        <button type="button" className="fab" onClick={() => abrir()} aria-label="Registrar estudo">
          <span className="fab-circulo">
            <IconeSomar />
          </span>
          Registrar
        </button>
        {barra.slice(2).map((t) => (
          <NavLink key={t.rota} to={t.rota} className={classe}>
            {t.icone} {t.nome}
          </NavLink>
        ))}
        <button
          className={`mais${emOutra || maisAberto ? ' ativo' : ''}`}
          aria-expanded={maisAberto}
          aria-controls="menu-mais"
          onClick={() => setMaisAberto((v) => !v)}
        >
          <IconeMais /> Mais
        </button>
      </nav>

      {maisAberto && (
        <>
          <div className="veu" onClick={() => setMaisAberto(false)} />
          <div id="menu-mais" className="menu-mais" role="menu">
            <SeletorPlano />
            {GRUPOS.map((g) => {
              const itens = foraDaBarra.filter((t) => t.grupo === g)
              if (!itens.length) return null
              return (
                <div key={g} className="grupo-nav">
                  <div className="grupo-titulo">{g}</div>
                  {itens.map((t) => (
                    <NavLink key={t.rota} to={t.rota} className={classe} role="menuitem">
                      {t.icone}
                      <span className="item-texto">
                        {t.nome}
                        <small>{t.descricao}</small>
                      </span>
                    </NavLink>
                  ))}
                </div>
              )
            })}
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

      <main className="conteudo">
        <AvisoCopia />
        <Routes>
          {TELAS.map((t) => (
            <Route key={t.rota} path={t.rota} element={t.elemento} />
          ))}
          <Route path="/atencao" element={<Atencao />} />
          <Route path="/importar" element={<ImportarAssistente />} />
          <Route path="/tec-planilha" element={<TecPlanilha />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>

      {tour && <BoasVindas fechar={fecharTour} />}
      <AvisoMarco />
    </div>
  )
}
