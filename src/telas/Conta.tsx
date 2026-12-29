import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { entrarComGoogle, sair, supabase } from '../dados/supabase'
import { tempoDoGiro } from '../dominio/giro'
import { EscolhaPaleta, EscolhaTema, useAparencia } from '../componentes/Tema'
import { PALETA_PADRAO } from '../componentes/aparencia'
import { hojeDoApp } from '../dados/hoje'
import { BackupDados } from '../componentes/Backup'
import { ZerarQuestoes } from '../componentes/ZerarQuestoes'
import { contarRegistros, PARTES_ZERAR, zerarRegistros, type ParteZerar } from '../dominio/zerar'

const TEXTO_SYNC = {
  local: 'Salvo só neste aparelho',
  sincronizando: 'Sincronizando…',
  sincronizado: 'Sincronizado com a nuvem',
  erro: 'Não foi possível sincronizar',
} as const

export function Conta() {
  const { paleta, tema, restaurarPadrao } = useAparencia()
  const { estado, sessao, sync, restaurarInicial } = useEstado()
  const [confirmar, setConfirmar] = useState(false)
  const { hash } = useLocation()
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' })
  }, [hash])
  const [textoRestaurar, setTextoRestaurar] = useState('')
  const p = estado.parametros
  const tempo = tempoDoGiro(p)
  const dias = p.horasSemana.filter((h) => h > 0).length

  return (
    <>
      <header className="topo">
        <h1>Conta</h1>
      </header>

      <section className="cartao conta">
        <h2>Login e sincronização</h2>
        {!supabase ? (
          <p>
            A nuvem ainda não foi configurada. Tudo fica salvo neste navegador. Quando o Supabase estiver ligado, entre
            com o Google para usar o mesmo ciclo no celular e no computador.
          </p>
        ) : sessao ? (
          <p>Conectado como {sessao.user.email}.</p>
        ) : (
          <p>Entre com sua conta Google para sincronizar o celular e o computador.</p>
        )}
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className={`estado-sync ${sync}`}>{TEXTO_SYNC[sync]}</span>
          {supabase &&
            (sessao ? (
              <button className="botao secundario" onClick={() => sair()}>
                Sair
              </button>
            ) : (
              <button className="botao" onClick={() => entrarComGoogle()}>
                Entrar com Google
              </button>
            ))}
        </div>
      </section>

      <section className="cartao conta">
        <h2>Aparência</h2>
        <h3>Paleta de cores</h3>
        <EscolhaPaleta />
        <h3>Modo</h3>
        <p>Claro, Escuro ou Automático (segue o aparelho). O modo vale para qualquer paleta e a mudança é imediata. As duas escolhas ficam salvas neste aparelho.</p>
        <EscolhaTema />
        <div className="aparencia-acoes">
          <button type="button" className="botao secundario" onClick={restaurarPadrao} disabled={paleta === PALETA_PADRAO && tema === 'auto'}>
            Restaurar padrão (Azul e Terracota, Automático)
          </button>
        </div>
      </section>

      <section className="cartao conta">
        <h2>Seu plano</h2>
        <p>{p.concurso}</p>
        <div className="resumo">
          <div>
            <b>{String(Math.round((tempo.total / 60) * 10) / 10).replace('.', ',')}h</b>
            <span>por semana, em {dias} dias</span>
          </div>
          <div>
            <b>{p.nivel}</b>
            <span>nível em questões</span>
          </div>
          <div>
            <b>{Math.round(p.metaAcerto * 100)}%</b>
            <span>meta de acerto</span>
          </div>
          <div>
            <b>{tempo.ineditas}</b>
            <span>min de inéditas por ciclo</span>
          </div>
        </div>
        <p className="discreto">
          Para mudar o plano, as matérias, as provas e os lembretes, use a <Link to="/configuracao">Configuração</Link>.
        </p>
      </section>

      <section className="cartao conta">
        <h2>Leitura do Tec</h2>
        <p>
          Última leitura: {estado.errosTec.leitura ? estado.errosTec.leitura.split('-').reverse().join('/') : 'nenhuma'}.{' '}
          {estado.importacoes.length ? `${estado.importacoes.length} leituras recebidas direto no app.` : 'Ainda nenhuma recebida direto no app.'}
          {estado.tecPlanilhaEm ? ` Última planilha do Tec importada: ${estado.tecPlanilhaEm.split('-').reverse().join('/')}.` : ''}
        </p>
        <p className="discreto">
          O jeito mais rápido: exporte a planilha de desempenho no Tec e <Link to="/tec-planilha">importe aqui</Link>. O app soma só o que mudou desde a última.
        </p>
        <p className="discreto">
          Peça ao Claude para ler as estatísticas do Tec. Ele lê os cadernos no Chrome, grava na planilha e abre este app na mesma janela para
          mandar a leitura. {supabase ? (sessao ? 'Como você está conectado, o celular recebe na sincronização.' : 'Entre com o Google neste navegador para o celular receber também.') : 'Com a nuvem ligada, o celular recebe na sincronização.'}
        </p>
      </section>

      <BackupDados />
      <ZerarRegistros />
      <ZerarQuestoes />

      <section className="cartao conta">
        <h2>Dados</h2>
        <p>
          Troca o plano ativo inteiro pelos dados copiados da planilha em 26/11/2026 (Ciclo 6). Tudo o que foi registrado no app depois disso neste plano
          (sessões, questões, revisões, simulados, edital) se perde, também na nuvem.
        </p>
        {confirmar ? (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'end' }}>
            <label className="campo">
              Não dá para desfazer. Digite {PALAVRA_RESTAURAR} para confirmar.
              <input value={textoRestaurar} onChange={(ev) => setTextoRestaurar(ev.target.value)} placeholder={PALAVRA_RESTAURAR} autoComplete="off" autoCapitalize="characters" />
            </label>
            <button className="botao secundario" onClick={() => { setConfirmar(false); setTextoRestaurar('') }}>
              Cancelar
            </button>
            <button
              className="botao perigo"
              disabled={textoRestaurar.trim().toUpperCase() !== PALAVRA_RESTAURAR}
              onClick={() => {
                restaurarInicial()
                setConfirmar(false)
                setTextoRestaurar('')
              }}
            >
              Restaurar
            </button>
          </div>
        ) : (
          <button className="botao secundario" onClick={() => setConfirmar(true)}>
            Restaurar dados da planilha
          </button>
        )}
      </section>
    </>
  )
}

const PALAVRA = 'ZERAR'
const PALAVRA_RESTAURAR = 'RESTAURAR'

function ZerarRegistros() {
  const { estado, atualizar } = useEstado()
  const [aberto, setAberto] = useState(false)
  const [partes, setPartes] = useState<ParteZerar[]>(PARTES_ZERAR.filter((p) => p.padrao).map((p) => p.id))
  const [texto, setTexto] = useState('')
  const [feito, setFeito] = useState('')
  const contagem = contarRegistros(estado)
  const pode = partes.length > 0 && texto.trim().toUpperCase() === PALAVRA

  const fechar = () => {
    setAberto(false)
    setTexto('')
  }

  return (
    <section className="cartao conta zerar" id="zerar">
      <h2>Zerar registros</h2>
      <p>
        Apaga os registros do plano <b>{estado.parametros.concurso || 'atual'}</b> para começar do zero. Matérias, edital, horas, provas,
        lembretes e anotações continuam. Os outros planos não mudam.
      </p>
      <p className="discreto">
        Quer apagar só as questões, de todas as matérias ou de uma? Use <a href="#zerar-questoes">Zerar questões</a>, logo abaixo.
      </p>
      {feito && !aberto && <p className="aviso-ok" role="status">{feito}</p>}
      {!aberto ? (
        <button
          className="botao perigo"
          onClick={() => {
            setFeito('')
            setAberto(true)
          }}
        >
          Zerar registros…
        </button>
      ) : (
        <div className="zerar-form">
          <fieldset>
            <legend>O que zerar</legend>
            {PARTES_ZERAR.map((p) => (
              <label key={p.id} className="alternar">
                <input
                  type="checkbox"
                  checked={partes.includes(p.id)}
                  onChange={(ev) => setPartes((a) => (ev.target.checked ? [...a, p.id] : a.filter((x) => x !== p.id)))}
                />
                <span>
                  {p.nome} <span className="discreto">({contagem[p.id]})</span>
                  <small className="discreto" style={{ display: 'block', fontWeight: 400 }}>
                    {p.detalhe}
                  </small>
                </span>
              </label>
            ))}
          </fieldset>
          <label className="campo">
            Não dá para desfazer. Digite {PALAVRA} para confirmar.
            <input value={texto} onChange={(ev) => setTexto(ev.target.value)} placeholder={PALAVRA} autoComplete="off" autoCapitalize="characters" />
          </label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="botao secundario" onClick={fechar}>
              Cancelar
            </button>
            <button
              className="botao perigo"
              disabled={!pode}
              onClick={() => {
                atualizar((e) => zerarRegistros(e, partes, hojeDoApp()))
                const nomes = PARTES_ZERAR.filter((p) => partes.includes(p.id)).map((p) => p.nome.toLowerCase())
                setFeito(`Pronto: ${nomes.join(', ')} zerados.`)
                fechar()
              }}
            >
              Zerar agora
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
