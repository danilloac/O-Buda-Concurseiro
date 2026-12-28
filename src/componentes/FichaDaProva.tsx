import { useState } from 'react'
import { escalaDaProva, normalizarData, somaDaProva, type FichaProva } from '../dominio/provasAnteriores'

type ProvaComContagens = FichaProva & { id: string; contagens: Record<string | number, number> }

/** Ficha de uma prova anterior (concurso, órgão, cargo, banca, data, total, anuladas e fonte), corrigível à mão. */
export function FichaDaProva({ prova, onMudar, onTirar }: { prova: ProvaComContagens; onMudar: (m: Partial<FichaProva>) => void; onTirar: () => void }) {
  const [data, setData] = useState(prova.data)
  const [dataRuim, setDataRuim] = useState(false)
  const soma = Math.round(somaDaProva(prova))
  const escala = escalaDaProva(prova)
  const campo = (rotulo: string, chave: 'concurso' | 'orgao' | 'cargo' | 'banca' | 'fonte', ph: string) => (
    <label className="campo">
      <span>{rotulo}</span>
      <input value={prova[chave]} onChange={(e) => onMudar({ [chave]: e.target.value })} placeholder={ph} />
    </label>
  )
  return (
    <div className="ficha-prova">
      <div className="ficha-prova-cab">
        <b>{prova.concurso || prova.cargo || prova.banca || 'Prova sem dados'}</b>
        <span className="discreto">{soma} questões contadas</span>
        <button className="botao secundario pequeno" onClick={onTirar}>
          Tirar esta prova
        </button>
      </div>
      <div className="grade-campos">
        {campo('Concurso', 'concurso', 'Ex.: TRT 4 2022')}
        {campo('Órgão', 'orgao', 'Ex.: TRT da 4ª Região')}
        {campo('Cargo', 'cargo', 'Ex.: Analista Judiciário – TI')}
        {campo('Banca', 'banca', 'Ex.: FCC')}
        <label className="campo">
          <span>Data da prova (AAAA-MM-DD ou só AAAA)</span>
          <input
            value={data}
            inputMode="numeric"
            onChange={(e) => {
              setData(e.target.value)
              setDataRuim(false)
            }}
            onBlur={() => {
              const n = data.trim() ? normalizarData(data) : ''
              if (data.trim() && !n) setDataRuim(true)
              else {
                setData(n)
                onMudar({ data: n })
              }
            }}
            placeholder="2022-05-08"
          />
          {dataRuim && <small className="erro">Não entendi a data. Use 2022-05-08, 08/05/2022 ou só 2022.</small>}
        </label>
        <label className="campo">
          <span>Questões da prova objetiva</span>
          <input type="number" min={0} value={prova.total ?? ''} onChange={(e) => onMudar({ total: e.target.value ? Math.max(0, Math.round(Number(e.target.value))) : null })} placeholder="60" />
        </label>
        <label className="campo">
          <span>Anuladas</span>
          <input type="number" min={0} value={prova.anuladas || ''} onChange={(e) => onMudar({ anuladas: e.target.value ? Math.max(0, Math.round(Number(e.target.value))) : 0 })} placeholder="0" />
        </label>
        {campo('Fonte', 'fonte', 'IA, Tec, PDF…')}
      </div>
      {escala < 1 && (
        <p className="aviso-ia discreto">
          Contei {soma} questões numa prova de {prova.total}
          {prova.anuladas ? ` (${prova.anuladas} anulada(s))` : ''}: alguma questão foi ligada a mais de um assunto. Na conta, esta prova vale no máximo o total dela: reduzo todas as contagens na mesma proporção
          ({Math.round(escala * 100)}%).
        </p>
      )}
      {!prova.concurso && !prova.cargo && !prova.banca && !prova.data && (
        <p className="discreto">Sem dados da prova: ela entra com peso neutro, sem recência nem semelhança. Preencha para os filtros funcionarem.</p>
      )}
    </div>
  )
}
