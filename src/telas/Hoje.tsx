import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { cartoesDasProvas } from '../dominio/cartaoProva'
import { dataPorExtenso } from '../dominio/datas'
import { hojeDoApp } from '../dados/hoje'
import { linhasDoGiro, resumoDoGiro } from '../dominio/giro'
import { Dica } from '../componentes/Ajuda'
import { BlocosOrganizaveis } from '../componentes/BlocosOrganizaveis'
import { BLOCOS_DO_HOJE, bloco } from '../componentes/catalogo'

function saudacao(h = new Date().getHours()) {
  if (h < 12) return 'Bom dia'
  if (h < 18) return 'Boa tarde'
  return 'Boa noite'
}

/** Primeiro nome de quem entrou com a conta (se houver); sem login, a saudação vai sem nome. */
function primeiroNome(sessao: ReturnType<typeof useEstado>['sessao']): string {
  const meta = sessao?.user.user_metadata as { full_name?: string; name?: string } | undefined
  const nome = (meta?.full_name ?? meta?.name ?? '').trim().split(/\s+/)[0]
  return nome ?? ''
}

/**
 * Tela Hoje: a ação principal (Próximo estudo) vem primeiro; meta, pendências e a trilha em volta; o resto recolhido.
 * Nada aqui calcula: os blocos leem o mesmo motor de antes. A ordem e a largura de cada bloco seguem o que a pessoa salvou em "Organizar tela".
 */
export function Hoje() {
  const { estado, cofre, sessao } = useEstado()
  const linhas = linhasDoGiro(estado)
  const resumo = resumoDoGiro(estado, linhas)
  const nome = primeiroNome(sessao)
  const contagens = cartoesDasProvas(estado.provas, hojeDoApp(), estado.parametros.concurso).filter((c) => c.fase === 'contagem')
  const blocos = BLOCOS_DO_HOJE.map(bloco)

  return (
    <>
      <header className="topo topo-hoje">
        <div>
          <h1>
            {saudacao()}
            {nome ? `, ${nome}` : ''}!
          </h1>
          <div className="sobre data">{dataPorExtenso()}</div>
        </div>
        <span className="topo-chips">
          {contagens.map((c) => (
            <Link key={c.id} className="chip prova-chip" to="/configuracao" title={c.sub}>
              {c.nome} · {c.dias} {c.dias === 1 ? 'dia' : 'dias'}
            </Link>
          ))}
          {cofre.outros.length > 0 && (
            <Link className="chip" to="/planos" title="Trocar de plano">
              {estado.parametros.concurso}
            </Link>
          )}
          <span className="chip primaria">
            Ciclo {resumo.numero} <Dica termo="giro" />
          </span>
        </span>
      </header>

      <BlocosOrganizaveis tela="hoje" blocos={blocos} duasFaixas />
    </>
  )
}
