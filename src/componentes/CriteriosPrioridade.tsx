import { Numero } from './CamposMateria'
import { CRITERIOS, PESOS_PADRAO, pesosDe } from '../dominio/prioridade'
import { PESO_CHUTE_PADRAO, PESO_REFEITA_PADRAO, pesosDoDiagnostico } from '../dominio/dominioMateria'
import type { Parametros } from '../dominio/tipos'

/** Critérios do motor de priorização e pesos do diagnóstico (Ajustes). Tudo começa no padrão: o plano só muda se você mexer. */
export function CriteriosPrioridade({ p, par }: { p: Parametros; par: (parte: Partial<Parametros>) => void }) {
  const pesos = pesosDe({ parametros: p })
  const diag = pesosDoDiagnostico(p)
  const mudou = CRITERIOS.some((c) => pesos[c.id] !== PESOS_PADRAO[c.id]) || diag.chute !== PESO_CHUTE_PADRAO || diag.refeita !== PESO_REFEITA_PADRAO
  return (
    <section className="cartao formulario" style={{ marginTop: 14 }} id="criterios">
      <div className="secao-titulo">
        <h2>Critérios de prioridade</h2>
      </div>
      <p className="discreto cfg-nota">
        A ordem dos assuntos parte do ganho de pontos por hora (incidência, peso na prova e quanto falta para a meta). Cada critério abaixo pode
        empurrar um assunto para cima, de 0% (não conta, o padrão) a 100% (até dobra a prioridade dos assuntos da Zona de pontos). Assuntos fora da Zona recebem metade do efeito.
      </p>
      {CRITERIOS.map((c) => (
        <div key={c.id}>
          <Numero
            rotulo={c.nome}
            valor={Math.round(pesos[c.id] * 100)}
            passo={10}
            min={0}
            max={100}
            sufixo="%"
            onValor={(v) => par({ criteriosPrioridade: { ...(p.criteriosPrioridade ?? {}), [c.id]: v / 100 } })}
          />
          <p className="discreto cfg-nota">{c.ajuda}</p>
        </div>
      ))}
      <p className="discreto cfg-nota">Pré-requisitos de conhecimento não entram: o edital não diz qual assunto depende de qual.</p>
      <div className="secao-titulo" style={{ marginTop: 10 }}>
        <h3>Peso dos acertos no domínio estimado</h3>
      </div>
      <Numero
        rotulo="Acerto que foi chute vale"
        valor={Math.round(diag.chute * 100)}
        passo={10}
        min={0}
        max={100}
        sufixo="%"
        onValor={(v) => par({ pesosDiagnostico: { ...(p.pesosDiagnostico ?? {}), chute: v / 100 } })}
      />
      <Numero
        rotulo="Acerto em questão refeita vale"
        valor={Math.round(diag.refeita * 100)}
        passo={10}
        min={0}
        max={100}
        sufixo="%"
        onValor={(v) => par({ pesosDiagnostico: { ...(p.pesosDiagnostico ?? {}), refeita: v / 100 } })}
      />
      <Numero
        rotulo="Peso da retenção (queda após pausa de 14 dias)"
        valor={Math.round(diag.retencao * 100)}
        passo={10}
        min={0}
        max={100}
        sufixo="%"
        onValor={(v) => par({ pesosDiagnostico: { ...(p.pesosDiagnostico ?? {}), retencao: v / 100 } })}
      />
      <Numero
        rotulo="Peso da velocidade (questões lentas)"
        valor={Math.round(diag.velocidade * 100)}
        passo={10}
        min={0}
        max={100}
        sufixo="%"
        onValor={(v) => par({ pesosDiagnostico: { ...(p.pesosDiagnostico ?? {}), velocidade: v / 100 } })}
      />
      <p className="discreto cfg-nota">
        Retenção e velocidade só entram quando há amostra (retenção: pausa de 14 dias e 8 questões antes e depois; velocidade: 20 questões com tempo de sessão registrado). Começam em 0%: aparecem nas explicações, mas não mudam o plano até você dar peso. A velocidade por assunto só vale em dias em que toda a matéria foi estudada num assunto só; fora isso o app diz que não há dado confiável.
      </p>
      <p className="discreto cfg-nota">Só vale para registros em que você informou os chutes ou as refeitas; nos antigos o app não supõe nada.</p>
      {mudou && (
        <button className="botao secundario" onClick={() => par({ criteriosPrioridade: undefined, pesosDiagnostico: undefined })}>
          Voltar ao padrão
        </button>
      )}
    </section>
  )
}
