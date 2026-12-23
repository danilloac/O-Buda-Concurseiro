import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { hojeISO } from '../dominio/datas'
import { concluirDesafio, criarDesafio, desafioAtual, desafioPerdido, progressoDoDesafio, trocarDesafio } from '../dominio/desafio'
import { conquistas, GRUPOS, proximasConquistas, type Conquista } from '../dominio/conquistas'
import { fmtPct } from '../dominio/log'
import { emojiDaMateria } from '../dominio/materias'
import { IconeCheck } from './Icones'

/** Uma meta por ciclo, criada a partir do ponto mais fraco. */
export function DesafioDoCiclo() {
  const { estado, atualizar } = useEstado()
  const hoje = hojeISO()
  const d = desafioAtual(estado)
  const perdido = desafioPerdido(estado)
  const p = d ? progressoDoDesafio(estado, d, hoje) : null

  // Quando a meta é batida, guarda o dia para contar nas conquistas.
  const cumpriu = !!d && !d.cumpridoEm && !!p?.cumprido
  useEffect(() => {
    if (cumpriu) atualizar((e) => concluirDesafio(e, hoje))
  }, [cumpriu, atualizar, hoje])

  const materia = d?.materiaId ? estado.materias.find((m) => m.id === d.materiaId) : undefined
  const titulo = !d
    ? ''
    : d.tipo === 'constancia'
      ? `Estudar ${d.meta} dias neste ciclo`
      : `${d.meta} questões de ${d.topico ?? materia?.nome ?? 'matéria'} com ${Math.round((d.alvo ?? 0) * 100)}% de acerto`

  return (
    <section className="cartao desafio" aria-label="Desafio do ciclo">
      <div className="secao-titulo">
        <h2>Desafio do ciclo {estado.giro.numero}</h2>
        {d?.cumpridoEm && <span className="chip primaria">Cumprido</span>}
      </div>

      {!d && (
        <>
          {perdido && <p className="discreto">O desafio do ciclo anterior não foi cumprido. Um novo começa do zero.</p>}
          <p>Uma meta por ciclo, a partir do seu ponto mais fraco. Só contam as questões feitas depois que você criar o desafio.</p>
          <button type="button" className="botao" onClick={() => atualizar((e) => criarDesafio(e, hoje))}>
            Criar o desafio do ciclo
          </button>
        </>
      )}

      {d && p && (
        <>
          <p className="desafio-meta">
            <b>{titulo}</b>
            {materia && d.tipo === 'topico' && (
              <span className="discreto">
                {' '}
                · {emojiDaMateria(materia.nome)} {materia.nome}
              </span>
            )}
          </p>
          <div className="barra" role="progressbar" aria-valuemin={0} aria-valuemax={d.meta} aria-valuenow={p.feito} aria-label="Progresso do desafio">
            <span style={{ width: `${Math.round(p.fracao * 100)}%` }} />
          </div>
          <p className="discreto desafio-linha">
            {d.tipo === 'constancia' ? (
              <>
                {p.feito} de {d.meta} dias com estudo (pelo mínimo da constância)
              </>
            ) : (
              <>
                {p.feito} de {d.meta} questões · acerto {fmtPct(p.pct)} (alvo {Math.round((p.alvo ?? 0) * 100)}%)
              </>
            )}
          </p>
          {p.faltaAcerto && !d.cumpridoEm && (
            <p className="desafio-aviso">
              As {d.meta} questões estão feitas, mas o acerto ainda está abaixo do alvo. Mais {p.faltaAcertos} {p.faltaAcertos === 1 ? 'acerto seguido leva' : 'acertos seguidos levam'} até lá.
            </p>
          )}
          {d.cumpridoEm && (
            <p className="desafio-ok">
              <IconeCheck /> Desafio cumprido. O próximo aparece quando o ciclo fechar.
            </p>
          )}
          <div className="desafio-acoes">
            {!d.cumpridoEm && d.tipo !== 'constancia' && (
              <Link to="/registrar" className="botao">
                Lançar questões
              </Link>
            )}
            {!d.cumpridoEm && (
              <button type="button" className="link-discreto" onClick={() => atualizar((e) => trocarDesafio(e, hoje))}>
                Trocar por outro ponto fraco
              </button>
            )}
          </div>
        </>
      )}
    </section>
  )
}

const CHAVE_VISTAS = 'buda:conquistas-vistas'

function lerVistas(): string[] | null {
  try {
    const b = localStorage.getItem(CHAVE_VISTAS)
    return b ? (JSON.parse(b) as string[]) : null
  } catch {
    return null
  }
}
function gravarVistas(ids: string[]) {
  try {
    localStorage.setItem(CHAVE_VISTAS, JSON.stringify(ids))
  } catch {
    /* sem armazenamento */
  }
}

function Barra({ c }: { c: Conquista }) {
  return (
    <div className="barra" role="progressbar" aria-valuemin={0} aria-valuemax={c.meta} aria-valuenow={c.atual} aria-label={c.titulo}>
      <span style={{ width: `${Math.round((c.atual / c.meta) * 100)}%` }} />
    </div>
  )
}

/** Marcos sóbrios, calculados do que já está registrado. */
export function Conquistas() {
  const { estado } = useEstado()
  const lista = conquistas(estado, hojeISO())
  const feitas = lista.filter((c) => c.alcancada)
  const [aberto, setAberto] = useState(false)
  const [vistas, setVistas] = useState<string[] | null>(() => lerVistas())

  // Na primeira vez, o que já foi alcançado não é "novo".
  useEffect(() => {
    if (vistas === null) {
      const ids = feitas.map((c) => c.id)
      gravarVistas(ids)
      setVistas(ids)
    }
  }, [vistas, feitas])

  const novas = vistas ? feitas.filter((c) => !vistas.includes(c.id)) : []
  const proximas = proximasConquistas(lista, 3)
  const alternar = () => {
    if (!aberto && novas.length) {
      const ids = feitas.map((c) => c.id)
      gravarVistas(ids)
      setVistas(ids)
    }
    setAberto(!aberto)
  }

  return (
    <section className="cartao conquistas" aria-label="Conquistas">
      <div className="secao-titulo">
        <h2>Conquistas</h2>
        <span className="discreto">
          {feitas.length} de {lista.length}
        </span>
      </div>

      {novas.length > 0 && (
        <ul className="conquistas-novas">
          {novas.map((c) => (
            <li key={c.id}>
              <IconeCheck /> <b>{c.titulo}</b> <span className="chip primaria">Nova</span>
            </li>
          ))}
        </ul>
      )}

      {proximas.length > 0 ? (
        <ul className="conquistas-proximas">
          {proximas.map((c) => (
            <li key={c.id}>
              <div className="conquista-linha">
                <b>{c.titulo}</b>
                <span className="discreto">
                  {c.atual.toLocaleString('pt-BR')} de {c.meta.toLocaleString('pt-BR')}
                </span>
              </div>
              <Barra c={c} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="discreto">Todas as conquistas alcançadas.</p>
      )}

      <button type="button" className="link-discreto" aria-expanded={aberto} onClick={alternar}>
        {aberto ? 'Esconder a lista' : 'Ver todas as conquistas'}
      </button>

      {aberto && (
        <div className="conquistas-lista">
          {GRUPOS.map((g) => {
            const doGrupo = lista.filter((c) => c.grupo === g)
            if (!doGrupo.length) return null
            return (
              <div key={g}>
                <h3>{g}</h3>
                <ul>
                  {doGrupo.map((c) => (
                    <li key={c.id} className={c.alcancada ? 'feita' : ''}>
                      <span className="conquista-marca" aria-hidden="true">
                        {c.alcancada ? <IconeCheck /> : null}
                      </span>
                      <span>
                        <b>{c.titulo}</b>
                        <small className="discreto">{c.alcancada ? 'Alcançada' : c.descricao}</small>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
