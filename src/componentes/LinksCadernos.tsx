import { useEffect, useState } from 'react'
import { useEstado } from '../dados/Estado'
import { alterarCadernos, alterarLinkErros, linkValido, normalizarLink } from '../dominio/cadernos'
import { alterarProgresso } from '../dominio/marcos'
import type { Materia, ParteCaderno } from '../dominio/tipos'
import { IconeAbrir } from './Icones'

/** Campo de link que grava ao sair (aceita o link, o endereço sem https:// ou o número do caderno do Tec). */
export function CampoLink({ rotulo, valor, onValor, id }: { rotulo: string; valor: string | undefined; onValor: (v: string) => void; id?: string }) {
  const [texto, setTexto] = useState(valor ?? '')
  useEffect(() => setTexto(valor ?? ''), [valor])
  const link = linkValido(texto)
  const ruim = texto.trim() !== '' && !link
  return (
    <label className="campo campo-link">
      <span>{rotulo}</span>
      <span className="com-botao">
        <input
          id={id}
          type="url"
          inputMode="url"
          value={texto}
          placeholder="Link ou nº do caderno do Tec"
          aria-invalid={ruim || undefined}
          onChange={(ev) => setTexto(ev.target.value)}
          onBlur={() => {
            const n = normalizarLink(texto)
            if (n !== (valor ?? '')) onValor(n)
            setTexto(n)
          }}
        />
        {link && (
          <a className="botao secundario pequeno abrir-caderno" href={link} target="_blank" rel="noopener noreferrer" aria-label={`Abrir ${rotulo.toLowerCase()}`} title="Abrir em outra aba">
            <IconeAbrir />
          </a>
        )}
      </span>
      {ruim && <small className="erro-campo">Não parece um link. Cole o endereço do caderno (https://…) ou só o número dele no Tec.</small>}
    </label>
  )
}

/** Total de questões do caderno (o Tec mostra o número; a leitura do Tec também preenche). */
function CampoTotal({ m, parte }: { m: Materia; parte: ParteCaderno }) {
  const { atualizar } = useEstado()
  const total = m.progresso?.[parte]?.total
  const [texto, setTexto] = useState(total ? String(total) : '')
  useEffect(() => setTexto(total ? String(total) : ''), [total])
  return (
    <label className="campo campo-total">
      <span>Total de questões</span>
      <input
        type="number"
        inputMode="numeric"
        min={1}
        value={texto}
        placeholder="Ex.: 300"
        onChange={(ev) => setTexto(ev.target.value)}
        onBlur={() => {
          const n = Math.round(Number(texto))
          if ((n >= 1 ? n : undefined) !== total) atualizar((e) => alterarProgresso(e, m.id, parte, { total: n >= 1 ? n : null }))
        }}
      />
    </label>
  )
}

/** Links do núcleo e da cauda de uma matéria (ou do caderno único, sem cauda). */
export function LinksDaMateria({ m, compacto }: { m: Materia; compacto?: boolean }) {
  const { atualizar } = useEstado()
  return (
    <div className={`links-cadernos${compacto ? ' compacto' : ''}`}>
      <CampoLink
        rotulo={m.temCauda ? 'Caderno da raiz' : 'Caderno'}
        valor={m.cadernos?.nucleo}
        onValor={(v) => atualizar((e) => alterarCadernos(e, m.id, { nucleo: v }))}
      />
      <CampoTotal m={m} parte="nucleo" />
      {m.temCauda && (
        <>
          <CampoLink rotulo="Caderno dos ramos" valor={m.cadernos?.cauda} onValor={(v) => atualizar((e) => alterarCadernos(e, m.id, { cauda: v }))} />
          <CampoTotal m={m} parte="cauda" />
        </>
      )}
    </div>
  )
}

export function LinkCadernoErros() {
  const { estado, atualizar } = useEstado()
  return (
    <CampoLink
      rotulo="Caderno de erros"
      valor={estado.parametros.linkCadernoErros}
      onValor={(v) => atualizar((e) => alterarLinkErros(e, v))}
    />
  )
}

/** Cartão com os links de todos os cadernos do plano: cada matéria do giro e o caderno de erros. */
export function CartaoLinksCadernos() {
  const { estado } = useEstado()
  const ordem = new Map(estado.giro.ordem.map((id, i) => [id, i]))
  const materias = estado.materias.filter((m) => m.entraNoGiro).sort((a, b) => (ordem.get(a.id) ?? 999) - (ordem.get(b.id) ?? 999))
  const comLink = materias.filter((m) => m.cadernos?.nucleo || m.cadernos?.cauda).length
  const [aberto, setAberto] = useState(false)
  return (
    <section className="cartao links-cartao" id="cadernos">
      <div className="secao-titulo">
        <h2>Links dos cadernos</h2>
        <button type="button" className="botao secundario pequeno" aria-expanded={aberto} onClick={() => setAberto((a) => !a)}>
          {aberto ? 'Fechar' : comLink || estado.parametros.linkCadernoErros ? 'Editar' : 'Cadastrar'}
        </button>
      </div>
      <p className="discreto">
        Cole o link de cada caderno (raiz, ramos e erros). Na fila do Hoje, o item vira um botão que abre o caderno certo em outra aba.{' '}
        {comLink}/{materias.length} matérias com link{estado.parametros.linkCadernoErros ? ', caderno de erros com link' : ''}.
      </p>
      {aberto && (
        <div className="links-lista">
          <div className="links-item">
            <LinkCadernoErros />
          </div>
          {materias.map((m) => (
            <div key={m.id} className="links-item">
              <b>{m.nome}</b>
              <LinksDaMateria m={m} compacto />
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
