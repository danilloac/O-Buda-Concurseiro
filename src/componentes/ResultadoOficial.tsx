import { useMemo, useState } from 'react'
import { useEstado } from '../dados/Estado'
import { lerResultadoOficial, promptDeResultadoOficial, salvarResultadoOficial } from '../dominio/resultadoOficial'
import { useCopiar } from './central/useCopiar'

/** Importa o resultado oficial da prova: copia o prompt, cola a resposta da IA, confere e salva como simulado oficial. */
export function ResultadoOficial() {
  const { estado, atualizar } = useEstado()
  const { estado: copiado, copiar } = useCopiar()
  const [colado, setColado] = useState('')
  const [salvo, setSalvo] = useState('')
  const materias = useMemo(() => estado.materias.filter((m) => m.entraNoGiro).map((m) => ({ id: m.id, nome: m.nome, questoes: m.questoesProva })), [estado.materias])
  const leitura = useMemo(() => (colado.trim() ? lerResultadoOficial(colado, materias) : null), [colado, materias])
  const banca = estado.provas[0]?.banca ?? ''
  return (
    <details className="cartao" style={{ marginBottom: 14 }}>
      <summary>
        <b>Importar o resultado oficial da prova</b>
      </summary>
      <p className="discreto">Depois da prova, peça à sua IA para ler o espelho ou boletim e cole a resposta aqui. Ele serve para comparar com a previsão do app e não muda a incidência.</p>
      <button type="button" className="botao secundario pequeno" onClick={() => copiar(promptDeResultadoOficial({ concurso: estado.parametros.concurso, banca, materias }))}>
        {copiado === 'copiado' ? 'Prompt copiado' : 'Copiar prompt'}
      </button>
      <textarea rows={4} value={colado} onChange={(e) => { setColado(e.target.value); setSalvo('') }} placeholder="Cole aqui a resposta em JSON" aria-label="Resposta da IA com o resultado oficial" />
      {leitura && !leitura.ok && <p className="aviso" role="alert">{leitura.erro}</p>}
      {leitura?.ok && (
        <div role="status">
          <p>
            Prova de {leitura.resultado.data.split('-').reverse().join('/')}: {leitura.resultado.linhas.length} matérias, {leitura.resultado.linhas.reduce((s, l) => s + l.acertos, 0)} acertos em {leitura.resultado.linhas.reduce((s, l) => s + l.questoes, 0)} questões
            {leitura.resultado.nota !== null ? `, nota ${String(leitura.resultado.nota).replace('.', ',')}` : ''}.
          </p>
          {leitura.avisos.map((a) => (
            <p key={a} className="discreto">{a}</p>
          ))}
          <button
            type="button"
            className="botao pequeno"
            onClick={() => {
              atualizar((e) => salvarResultadoOficial(e, leitura.resultado, banca))
              setSalvo('Resultado salvo. Reimportar a mesma prova substitui este, sem duplicar.')
              setColado('')
            }}
          >
            Salvar resultado
          </button>
        </div>
      )}
      {salvo && <p className="aviso-ok" role="status">{salvo}</p>}
    </details>
  )
}
