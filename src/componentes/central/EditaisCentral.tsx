import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../../dados/Estado'
import { registrarVersaoAtual, versaoEmVigor, versoesDoEstado } from '../../dominio/centralEdital'
import { promptDeRetificacao } from '../../dominio/centralEdital'
import { useCopiar } from './useCopiar'

const dia = (iso: string) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : 'sem data')

/** Versões do edital, a que fundamenta o plano e a entrada de retificações. */
export function EditaisCentral() {
  const { estado, atualizar } = useEstado()
  const { versoes, registrada } = versoesDoEstado(estado)
  const vigor = versaoEmVigor(estado)
  const [rotulo, setRotulo] = useState('Edital original')
  const [fonte, setFonte] = useState('')
  const { estado: copiado, copiar } = useCopiar()

  if (!estado.editalItens.length) {
    return (
      <section className="cartao vazio-grande">
        <h2>Nenhum edital no plano</h2>
        <p className="discreto">Monte o edital com uma IA para a Central acompanhar as versões e as retificações.</p>
        <Link className="botao" to="/importar?ia=1">
          Montar o edital com uma IA
        </Link>
      </section>
    )
  }

  return (
    <>
      <section className="cartao">
        <h2>Versão que fundamenta o plano</h2>
        {vigor && (
          <div className="versao-vigor">
            <b>{vigor.rotulo}</b>
            <div className="discreto">
              {estado.parametros.concurso} · {vigor.itens.length} itens em {new Set(vigor.itens.map((i) => i.materia)).size} matérias
              {vigor.publicadoEm ? ` · publicada em ${dia(vigor.publicadoEm)}` : ''}
              {vigor.aplicadoEm ? ` · entrou no plano em ${dia(vigor.aplicadoEm)}` : ''}
              {vigor.dataProva ? ` · prova em ${dia(vigor.dataProva)}` : ''}
              {vigor.fonte ? ` · fonte: ${vigor.fonte}` : ''}
            </div>
          </div>
        )}
        {!registrada && (
          <div className="formulario">
            <p className="discreto">
              Este edital entrou antes da Central e ainda não tem versão registrada. Registre agora para a próxima retificação ter com o que comparar. Nada muda no seu
              plano.
            </p>
            <div className="grade-campos">
              <label className="campo">
                <span>Nome da versão</span>
                <input value={rotulo} onChange={(e) => setRotulo(e.target.value)} />
              </label>
              <label className="campo">
                <span>Fonte (PDF, link, “site da banca”…)</span>
                <input value={fonte} onChange={(e) => setFonte(e.target.value)} />
              </label>
            </div>
            <button className="botao pequeno" disabled={!rotulo.trim()} onClick={() => atualizar((e) => registrarVersaoAtual(e, { rotulo: rotulo.trim(), fonte: fonte.trim() }))}>
              Registrar esta versão
            </button>
          </div>
        )}
      </section>

      <section className="cartao">
        <h2>Retificação ou nova versão</h2>
        <p className="discreto">
          Traga o texto da retificação (PDF, texto colado ou a resposta de uma IA). Antes de aplicar, você vê o que foi adicionado, removido e alterado, o que mudou no
          quadro de provas, na data e nas regras, e o impacto nas prioridades. Seus registros de estudo, o status dos itens e as provas guardadas ficam. Assunto
          removido sai das prioridades deste concurso, mas o histórico dele continua.
        </p>
        <div className="acoes-form">
          <Link className="botao" to="/importar?retificacao=1">
            Importar retificação
          </Link>
          <button className="botao secundario" onClick={() => copiar(promptDeRetificacao(estado))}>
            {copiado === 'copiado' ? 'Prompt copiado' : 'Copiar prompt para a IA'}
          </button>
        </div>
        {copiado === 'falhou' && <p className="erro">Não consegui copiar sozinho: copie o texto do passo “Retificação”.</p>}
        <p className="discreto">
          O prompt pede à IA só o conteúdo programático depois da retificação. Para um edital de outro concurso, use <Link to="/importar?ia=1">Edital por IA externa</Link> (somar ou trocar).
        </p>
      </section>

      <section className="cartao">
        <h2>Histórico de versões</h2>
        <ol className="versoes">
          {[...versoes].reverse().map((v) => (
            <li key={v.id}>
              <b>
                {v.numero}. {v.rotulo}
              </b>{' '}
              {v.id === vigor?.id && <span className="chip primaria">em vigor</span>}
              <div className="discreto">
                {v.tipo === 'retificacao' ? 'Retificação' : 'Edital'}{v.concurso ? ` do ${v.concurso}` : ''} · {dia(v.aplicadoEm)}
                {v.publicadoEm ? ` · publicada em ${dia(v.publicadoEm)}` : ''}
                {v.fonte ? ` · ${v.fonte}` : ''}
                {v.anteriorId ? ` · substitui a versão ${versoes.find((x) => x.id === v.anteriorId)?.numero ?? '?'}` : ''}
              </div>
              {v.tipo === 'retificacao' && (
                <div className="discreto">
                  {v.resumo.adicionados} adicionados · {v.resumo.removidos} removidos · {v.resumo.alterados} alterados
                  {v.resumo.materiasNovas ? ` · ${v.resumo.materiasNovas} matérias novas` : ''}
                  {v.resumo.materiasRetiradas ? ` · ${v.resumo.materiasRetiradas} matérias retiradas` : ''}
                </div>
              )}
            </li>
          ))}
        </ol>
      </section>
    </>
  )
}
