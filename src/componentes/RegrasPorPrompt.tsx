import { useMemo, useRef, useState } from 'react'
import { useAoAbrir } from './useAoAbrir'
import { useCopiar } from './central/useCopiar'
import { lerRegrasPorPrompt, promptRegrasDoEdital, type LeituraRegras } from '../dominio/regrasPorPrompt'
import { semAcentoNome } from '../dominio/notaSimulada'
import type { RegrasNota } from '../dominio/tipos'

/** Folha "Preencher por prompt": copia o prompt, recebe a resposta da IA, mostra a prévia e aplica. */
export function RegrasPorPrompt({
  regras,
  blocos,
  materias,
  fechar,
  aplicar,
}: {
  regras: RegrasNota
  blocos: string[]
  /** Só no "Por concurso": matérias do plano, para a IA devolver as questões por matéria quando o edital as trouxer. */
  materias?: { id: string; nome: string }[]
  fechar: () => void
  aplicar: (p: Partial<RegrasNota>, materias?: { id: string; questoes: number }[]) => void
}) {
  const caixa = useRef<HTMLDivElement>(null)
  useAoAbrir(caixa, fechar)
  const [resposta, setResposta] = useState('')
  const [erros, setErros] = useState<string[]>([])
  const [leitura, setLeitura] = useState<LeituraRegras | null>(null)
  const [verPrompt, setVerPrompt] = useState(false)
  const [cargo, setCargo] = useState('')
  const { estado, copiar } = useCopiar()
  const prompt = useMemo(() => promptRegrasDoEdital({ cargo, blocos, materias: materias?.map((m) => m.nome) }), [cargo, blocos, materias])

  const conferir = () => {
    const r = lerRegrasPorPrompt(resposta, regras)
    if (!r.ok) {
      setErros(r.erros)
      setLeitura(null)
      return
    }
    setErros([])
    setLeitura(r.leitura)
  }
  const porNome = (nome: string) => materias?.find((m) => semAcentoNome(m.nome) === semAcentoNome(nome))
  const materiasLidas = leitura && materias ? leitura.materias.filter((m) => porNome(m.nome)) : []
  const semPar = leitura && materias ? leitura.materias.filter((m) => !porNome(m.nome)) : []
  const mudou = leitura ? leitura.mudancas.length > 0 || materiasLidas.length > 0 : false

  return (
    <div className="folha-fundo centro" onClick={fechar}>
      <div className="folha folha-larga" role="dialog" aria-modal="true" aria-labelledby="regras-ia-titulo" tabIndex={-1} ref={caixa} onClick={(e) => e.stopPropagation()}>
        <div className="folha-cabeca">
          <h2 id="regras-ia-titulo">Preencher as regras por prompt</h2>
          <button type="button" className="fechar" aria-label="Fechar" onClick={fechar}>
            ×
          </button>
        </div>
        <ol className="ia-passos">
          <li>
            <p>
              <b>Copie o prompt</b> e cole numa IA (ChatGPT, Claude, Gemini) junto com o PDF do edital. Ela devolve como a pontuação é feita e o trecho do edital de cada regra.
            </p>
            <label className="campo">
              <span>Seu cargo (ajuda quando o edital tem vários)</span>
              <input value={cargo} onChange={(e) => setCargo(e.target.value)} placeholder="Ex.: Analista Judiciário – Tecnologia da Informação" />
            </label>
            <div className="acoes-form">
              <button type="button" className="botao" onClick={() => copiar(prompt).then(() => undefined)}>
                {estado === 'copiado' ? 'Prompt copiado' : 'Copiar prompt'}
              </button>
              <button type="button" className="botao secundario pequeno" onClick={() => setVerPrompt(!verPrompt)}>
                {verPrompt ? 'Esconder o prompt' : 'Ver o prompt'}
              </button>
            </div>
            {(verPrompt || estado === 'falhou') && <textarea className="ia-prompt" rows={8} readOnly value={prompt} aria-label="Prompt para a IA" onFocus={(e) => e.target.select()} />}
            {estado === 'falhou' && <p className="erro">Não consegui copiar sozinho. Selecione o texto acima e copie.</p>}
          </li>
          <li>
            <p>
              <b>Cole aqui a resposta inteira</b> (o JSON) e toque em Conferir. Nada muda no plano antes de você ver a prévia.
            </p>
            <textarea
              rows={6}
              value={resposta}
              onChange={(e) => (setResposta(e.target.value), setErros([]), setLeitura(null))}
              placeholder={'```json\n{ "formula": "blocos", "notaMinima": 6, … }\n```'}
              aria-label="Resposta da IA"
              spellCheck={false}
            />
            <button type="button" className="botao" disabled={!resposta.trim()} onClick={conferir}>
              Conferir resposta
            </button>
            {erros.length > 0 && (
              <div className="ia-erros" role="alert">
                <p className="erro">Não deu para usar a resposta:</p>
                <ul>
                  {erros.map((x, k) => (
                    <li key={k}>{x}</li>
                  ))}
                </ul>
              </div>
            )}
          </li>
        </ol>

        {leitura && (
          <div className="regras-previa" aria-live="polite">
            <h3>{mudou ? 'O que vai mudar' : 'Nada para mudar'}</h3>
            {leitura.mudancas.length > 0 && (
              <ul className="regras-previa-lista">
                {leitura.mudancas.map((m) => (
                  <li key={m.rotulo}>
                    <b>{m.rotulo}</b>
                    <span>
                      {m.antes} <span aria-hidden="true">→</span> <span className="sr-only">para</span> <b>{m.depois}</b>
                    </span>
                    <small className="discreto">{m.trecho ? `Edital: ${m.trecho}` : 'A IA não citou o trecho do edital: confira antes de aplicar.'}</small>
                  </li>
                ))}
              </ul>
            )}
            {materiasLidas.length > 0 && (
              <>
                <p>
                  <b>Questões por matéria que o edital informa</b> (valem como oficiais; o resto do bloco o app prevê):
                </p>
                <ul className="regras-previa-lista">
                  {materiasLidas.map((m) => (
                    <li key={m.nome}>
                      <b>{m.nome}</b>
                      <span>{m.questoes} questões</span>
                      <small className="discreto">Edital: {m.trecho}</small>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {semPar.length > 0 && <p className="discreto">Não reconheci estas matérias e deixei de fora: {semPar.map((m) => m.nome).join('; ')}.</p>}
            {materias && leitura.materias.length === 0 && <p className="discreto">O edital só traz o total de cada bloco: as questões por matéria serão previstas pelas provas anteriores importadas.</p>}
            {leitura.iguais.length > 0 && <p className="discreto">Já estava igual: {leitura.iguais.join('; ')}.</p>}
            {leitura.naoInformado.length > 0 && <p className="discreto">O edital não informou (fica como está): {leitura.naoInformado.join('; ')}.</p>}
            {leitura.naoCalculaveis.length > 0 && (
              <div className="ia-erros" role="note">
                <p className="erro">O edital tem regra que o app não sabe calcular:</p>
                <ul>
                  {leitura.naoCalculaveis.map((x, k) => (
                    <li key={k}>{x}</li>
                  ))}
                </ul>
                <p className="discreto">A nota projetada não considera isso.</p>
              </div>
            )}
            {leitura.avisos.length > 0 && (
              <ul className="discreto">
                {leitura.avisos.map((x, k) => (
                  <li key={k}>{x}</li>
                ))}
              </ul>
            )}
            <div className="acoes-form">
              {mudou && (
                <button
                  type="button"
                  className="botao"
                  onClick={() => {
                    aplicar(leitura.patch, materiasLidas.map((m) => ({ id: porNome(m.nome)!.id, questoes: m.questoes })))
                    fechar()
                  }}
                >
                  Aplicar no plano
                </button>
              )}
              <button type="button" className="botao secundario" onClick={fechar}>
                {mudou ? 'Não aplicar' : 'Fechar'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
