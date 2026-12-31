import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { hojeDoApp } from '../dados/hoje'
import { FILTROS_BIBLIOTECA, bibliotecaDeFontes, filtrarBiblioteca, type FiltroBiblioteca } from '../dominio/fontes/biblioteca'
import { excluirInstantaneo, preferirEste } from '../dominio/fontes/serie'
import { useLembrado } from './lembrarDaTela'

const ROTULO_TIPO = { prova: 'Prova', arvore: 'Árvore', lote: 'Lote' } as const
const validoFiltro = (v: unknown): v is FiltroBiblioteca => FILTROS_BIBLIOTECA.some((f) => f.id === v)

/** Lista única das fontes guardadas. Cada registro tem as suas ações (usar, desativar, ver origem, excluir), situação, alertas e vínculos. */
export function BibliotecaDeFontes() {
  const { estado, atualizar } = useEstado()
  const [excluindo, setExcluindo] = useState('')
  const [texto, setTexto] = useState('')
  const [aviso, setAviso] = useState('')
  const fontes = (f: (x: NonNullable<typeof estado.fontes>) => NonNullable<typeof estado.fontes>) => atualizar((e) => (e.fontes ? { ...e, fontes: f(e.fontes) } : e))
  const hoje = hojeDoApp()
  const [filtro, setFiltro] = useLembrado<FiltroBiblioteca>('fontes:biblioteca:filtro', 'todas', validoFiltro)
  const [busca, setBusca] = useLembrado<string>('fontes:biblioteca:busca', '')
  const todas = useMemo(() => bibliotecaDeFontes(estado, hoje), [estado, hoje])
  const linhas = useMemo(() => filtrarBiblioteca(todas, filtro, busca), [todas, filtro, busca])
  return (
    <section className="cartao formulario" aria-labelledby="biblioteca-titulo" id="inventario-fontes">
      <h2 id="biblioteca-titulo">Tudo o que já foi guardado</h2>
      <p className="discreto">Provas, árvores por ano e lotes pareados num lugar só. Nada é duplicado: cada linha é o registro real, com a quantidade na sua unidade.</p>
      <label className="campo">
        Buscar por concurso, órgão, banca, cargo, série ou ano
        <input type="search" value={busca} onChange={(ev) => setBusca(ev.target.value)} />
      </label>
      <div className="segmentado" role="group" aria-label="Filtrar fontes">
        {FILTROS_BIBLIOTECA.map((f) => (
          <button key={f.id} type="button" aria-pressed={filtro === f.id} className={filtro === f.id ? 'ativo' : ''} onClick={() => setFiltro(f.id)}>
            {f.nome}
          </button>
        ))}
      </div>
      {aviso && <p className="aviso-ok" role="status">{aviso}</p>}
      <p className="discreto" role="status">{linhas.length} de {todas.length} fonte(s).</p>
      {todas.length === 0 && <p className="vazio">Nada guardado ainda. Importe uma prova ou uma árvore para ela aparecer aqui.</p>}
      {todas.length > 0 && linhas.length === 0 && <p className="vazio">Nenhuma fonte neste filtro.</p>}
      <ul className="lista-coleta">
        {linhas.map((l) => (
          <li key={l.id} className="cartao interno">
            <div>
              <span className="selo">{ROTULO_TIPO[l.tipo]}</span> <b>{l.titulo}</b>
            </div>
            <p className="discreto">{[l.detalhe, l.periodo, l.quantidade].filter(Boolean).join(' · ')}</p>
            <p>
              {l.situacao}
              {l.incompleta && l.tipo !== 'prova' ? ' · incompleta' : ''}
            </p>
            {l.alertas.map((a, k) => <small key={k} className="aviso">{a}</small>)}
            <div className="acoes-form">
              {l.tipo === 'prova' && <Link className="botao secundario pequeno" to="/central?aba=provas">Ver e editar a prova</Link>}
              {l.tipo === 'arvore' && (() => {
                const inst = estado.fontes?.instantaneos.find((i) => i.id === l.origemId)
                if (!inst) return null
                return (<>
                  {(!inst.ativo || l.conflito) && <button type="button" className="botao secundario pequeno" onClick={() => { const r = preferirEste(estado.fontes!, inst); setAviso(r.desativados.length ? `Agora vale este. Foram desativados (continuam guardados): ${r.desativados.map((d) => `${d.periodoInicio} a ${d.periodoFim}`).join('; ')}.` : 'Este registro já está em uso.'); fontes(() => r.fontes) }}>Usar este</button>}
                  {inst.ativo && <button type="button" className="botao secundario pequeno" onClick={() => fontes((f) => ({ ...f, instantaneos: f.instantaneos.map((o) => (o === inst ? { ...o, ativo: false } : o)) }))}>Desativar</button>}
                  <button type="button" className="botao secundario pequeno" onClick={() => setTexto(texto === inst.id ? '' : inst.id)}>{texto === inst.id ? 'Esconder origem' : 'Ver texto de origem'}</button>
                  {excluindo === inst.id ? (<>
                    <button type="button" className="botao perigo pequeno" onClick={() => { fontes((f) => excluirInstantaneo(f, inst.id)); setExcluindo('') }}>Confirmar exclusão</button>
                    <button type="button" className="botao secundario pequeno" onClick={() => setExcluindo('')}>Cancelar</button>
                  </>) : <button type="button" className="botao secundario pequeno" onClick={() => setExcluindo(inst.id)}>Excluir</button>}
                  {texto === inst.id && <pre className="discreto" style={{ maxHeight: 240, overflow: 'auto', whiteSpace: 'pre-wrap', width: '100%' }}>{inst.textoOrigem}</pre>}
                </>)
              })()}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
