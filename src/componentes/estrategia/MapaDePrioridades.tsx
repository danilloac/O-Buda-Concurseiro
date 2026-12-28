import { QUADRANTES, type MapaDePrioridades as Mapa } from '../../dominio/mapaPrioridades'
import { chaveDoAssunto } from '../../dominio/matrizAcao'

const L = 640
const A = 400
const MX = 56
const MY = 14
const AREA_L = L - MX - 12
const AREA_A = A - MY - 40
const q1 = (v: number) => v.toFixed(1).replace('.', ',')
const pct = (v: number) => `${Math.round(v * 100)}%`

/**
 * Mapa de prioridades: déficit de domínio (horizontal) × questões esperadas na prova (vertical).
 * A linha que divide os quadrantes é a classificação do motor; dentro de cada metade a posição é proporcional ao valor real.
 * Assunto sem dado não aparece aqui (vai para a lista "sem dados"). Cada ponto é um botão: dá para escolher por teclado.
 */
export function MapaDePrioridades({ mapa, escolhido, aoEscolher }: { mapa: Mapa; escolhido: string | null; aoEscolher: (chave: string) => void }) {
  const X = (v: number) => MX + v * AREA_L
  const Y = (v: number) => MY + (1 - v) * AREA_A
  const meioX = X(0.5)
  const meioY = Y(0.5)
  const rotulo = (n: string) => ({ 'prioridade-maxima': 'perigo', 'manter-dominio': 'primaria', 'se-compensar': 'neutro', 'manutencao-leve': 'sucesso' })[n]
  return (
    <figure className="mapa-prioridades">
      <svg viewBox={`0 0 ${L} ${A}`} role="group" aria-label={`Mapa de prioridades com ${mapa.pontos.length} assuntos. Use Tab para percorrer os pontos; a tabela abaixo traz os mesmos dados.`}>
        <rect x={MX} y={MY} width={AREA_L / 2} height={AREA_A / 2} className="mp-q manter-dominio" />
        <rect x={meioX} y={MY} width={AREA_L / 2} height={AREA_A / 2} className="mp-q prioridade-maxima" />
        <rect x={MX} y={meioY} width={AREA_L / 2} height={AREA_A / 2} className="mp-q manutencao-leve" />
        <rect x={meioX} y={meioY} width={AREA_L / 2} height={AREA_A / 2} className="mp-q se-compensar" />
        {QUADRANTES.map((q) => {
          const dir = q.id === 'prioridade-maxima' || q.id === 'se-compensar'
          const cima = q.id === 'prioridade-maxima' || q.id === 'manter-dominio'
          return (
            <text key={q.id} x={dir ? L - 22 : MX + 10} y={cima ? MY + 18 : A - 62} textAnchor={dir ? 'end' : 'start'} className={`mp-rotulo ${rotulo(q.id)}`}>
              {q.nome}
            </text>
          )
        })}
        <line x1={MX} x2={MX} y1={MY} y2={MY + AREA_A} className="mp-eixo" />
        <line x1={MX} x2={MX + AREA_L} y1={MY + AREA_A} y2={MY + AREA_A} className="mp-eixo" />
        <text x={MX + 4} y={A - 22} className="mp-eixo-txt">
          Baixo
        </text>
        <text x={MX + AREA_L} y={A - 22} textAnchor="end" className="mp-eixo-txt">
          Alto
        </text>
        <text x={MX + AREA_L / 2} y={A - 6} textAnchor="middle" className="mp-eixo-txt forte">
          Déficit de domínio
        </text>
        <text x={MX - 8} y={MY + 10} textAnchor="end" className="mp-eixo-txt">
          Alta
        </text>
        <text x={MX - 8} y={MY + AREA_A} textAnchor="end" className="mp-eixo-txt">
          Baixa
        </text>
        <text transform={`translate(12 ${MY + AREA_A / 2}) rotate(-90)`} textAnchor="middle" className="mp-eixo-txt forte">
          Importância na prova
        </text>
        {mapa.pontos.map((p) => {
          const chave = chaveDoAssunto(p.assunto)
          const ativo = escolhido === chave
          const nome = `${p.assunto.item}: déficit de domínio ${pct(p.deficit)}, cerca de ${q1(p.esperado)} questões na prova`
          return (
            <circle
              key={chave}
              cx={X(p.x)}
              cy={Y(p.y)}
              r={ativo ? 9 : 7}
              className={`mp-ponto ${p.quadrante} ${ativo ? 'ativo' : ''}`}
              tabIndex={0}
              role="button"
              aria-pressed={ativo}
              aria-label={nome}
              onClick={() => aoEscolher(chave)}
              onKeyDown={(ev) => {
                if (ev.key === 'Enter' || ev.key === ' ') {
                  ev.preventDefault()
                  aoEscolher(chave)
                }
              }}
            >
              <title>{nome}</title>
            </circle>
          )
        })}
      </svg>
      <figcaption className="discreto">
        Cada ponto é um assunto do edital. A linha do meio é a classificação do app (domínio bom ou acima × abaixo; Zona de pontos × fora dela): dentro de cada metade, quanto mais
        longe, maior o valor. Assuntos sem dado ficam na lista à parte, nunca no mapa.
      </figcaption>
    </figure>
  )
}
