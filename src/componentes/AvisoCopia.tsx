import { useEstado } from '../dados/Estado'

/**
 * Aparece quando este aparelho tinha registros que a nuvem não tinha e a cópia da nuvem
 * entrou no lugar: dá para devolvê-los ao plano com um toque.
 */
export function AvisoCopia() {
  const { copia, recuperarCopia, descartarCopia } = useEstado()
  if (!copia) return null
  const n = copia.sessoes.length
  const q = copia.log.length
  const partes = [n ? `${n} ${n === 1 ? 'sessão' : 'sessões'} de estudo` : '', q ? `${q} ${q === 1 ? 'registro' : 'registros'} de questões` : ''].filter(Boolean)
  return (
    <div className="aviso-edital" role="status">
      <div>
        <strong>Registros só deste aparelho</strong>
        <span className="discreto">
          {partes.join(' e ')} estavam aqui mas não na nuvem quando o app sincronizou. Recupere para voltarem ao histórico.
        </span>
      </div>
      <button type="button" className="botao" onClick={recuperarCopia}>
        Recuperar
      </button>
      <button type="button" className="botao secundario" onClick={descartarCopia}>
        Descartar
      </button>
    </div>
  )
}
