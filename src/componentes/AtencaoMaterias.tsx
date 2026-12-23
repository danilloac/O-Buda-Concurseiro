import { emojiDaMateria } from '../dominio/materias'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import type { LinhaGiro } from '../dominio/giro'
import { diasParada, materiasEmAtencao, ritmoDasMaterias, textoParada, type RitmoMateria } from '../dominio/ritmoMaterias'
import { useRegistrarSessao } from './RegistrarSessao'
import { IconePlay } from './Icones'

/** Etiquetas de ritmo de uma matéria: "parada há N dias" e "N min atrás". */
export function EtiquetasRitmo({ r, uma = false }: { r: RitmoMateria | undefined; uma?: boolean }) {
  if (!r) return null
  return (
    <>
      {r.parada && (
        <span
          className="ritmo-tag parada"
          title={r.ultimo ? `Último estudo em ${r.ultimo.split('-').reverse().join('/')}` : 'Nenhuma sessão ou questão registrada'}
        >
          {textoParada(r)}
        </span>
      )}
      {r.atrasada && !(uma && r.parada) && (
        <span className="ritmo-tag atraso" title="Quanto falta para estar no ritmo do ideal, pelos dias que o ciclo já tem">
          {r.atraso} min atrás do ritmo
        </span>
      )}
    </>
  )
}

const sugestao = (r: RitmoMateria) => Math.max(15, Math.min(45, Math.round((r.atrasada ? r.atraso : r.faltaIdeal || 30) / 5) * 5))

/** Card da tela Hoje: matérias paradas há dias e matérias atrás do ritmo da semana. */
export function AtencaoMaterias({ linhas, hoje, limite = 4, recolhido = false }: { linhas: LinhaGiro[]; hoje: string; limite?: number; recolhido?: boolean }) {
  const { estado } = useEstado()
  const { iniciar } = useRegistrarSessao()
  const [aberto, setAberto] = useState(!recolhido)
  const lista = materiasEmAtencao(ritmoDasMaterias(estado, linhas, hoje))
  if (!lista.length) return null
  if (!aberto)
    return (
      <button type="button" className="cartao atencao-resumo" aria-expanded={false} onClick={() => setAberto(true)}>
        <span className="atencao-ponto" aria-hidden="true" />
        <span className="atencao-resumo-txt">
          <b>
            {lista.length} {lista.length === 1 ? 'matéria pedindo' : 'matérias pedindo'} atenção
          </b>
          <small className="discreto">
            {lista
              .slice(0, 3)
              .map((r) => r.nome)
              .join(', ')}
            {lista.length > 3 ? '…' : ''}
          </small>
        </span>
        <span className="atencao-seta" aria-hidden="true">
          ▾
        </span>
      </button>
    )
  return (
    <section className="cartao atencao-materias" aria-label="Matérias pedindo atenção">
      <div className="secao-titulo">
        <h2>Matérias pedindo atenção</h2>
        {recolhido ? (
          <button type="button" className="link-discreto" aria-expanded onClick={() => setAberto(false)}>
            Recolher ▴
          </button>
        ) : (
          <Link to="/giro" className="link-discreto">
            Ver o ciclo →
          </Link>
        )}
      </div>
      <p className="discreto">Paradas há {diasParada(estado.parametros)} dias ou mais, ou atrás do ritmo do ideal pelos dias que o ciclo já tem.</p>
      <ul className="atencao-lista">
        {lista.slice(0, limite).map((r) => (
          <li key={r.materiaId}>
            <span className="atencao-txt">
              <b>{emojiDaMateria(r.nome)} {r.nome}</b>
              <span className="atencao-tags">
                <EtiquetasRitmo r={r} />
              </span>
              <small className="discreto">
                {r.feito} de {r.ideal} min do ideal{r.faltaIdeal > 0 ? ` · faltam ${r.faltaIdeal} min` : ''}
              </small>
            </span>
            <button
              type="button"
              className="pd-play"
              aria-label={`Iniciar ${r.nome}`}
              title={`Iniciar ${sugestao(r)} min`}
              onClick={() => iniciar({ alvo: r.materiaId, parte: 'nucleo', minutos: sugestao(r) })}
            >
              <IconePlay />
            </button>
          </li>
        ))}
      </ul>
      {lista.length > limite && <p className="discreto pd-mais">e mais {lista.length - limite} no ciclo</p>}
    </section>
  )
}

/** Aviso da tela Hoje: destaca quantas matérias pedem atenção e leva à página com a lista. */
export function AvisoAtencao({ linhas, hoje }: { linhas: LinhaGiro[]; hoje: string }) {
  const { estado } = useEstado()
  const lista = materiasEmAtencao(ritmoDasMaterias(estado, linhas, hoje))
  if (!lista.length) return null
  return (
    <Link to="/atencao" className="aviso-atencao">
      <span className="aviso-atencao-icone" aria-hidden="true">
        !
      </span>
      <span className="atencao-resumo-txt">
        <b>
          {lista.length} {lista.length === 1 ? 'matéria pedindo' : 'matérias pedindo'} atenção
        </b>
        <small>
          {lista
            .slice(0, 3)
            .map((r) => r.nome)
            .join(', ')}
          {lista.length > 3 ? '…' : ''}
        </small>
      </span>
      <span className="aviso-atencao-ver">Ver →</span>
    </Link>
  )
}
