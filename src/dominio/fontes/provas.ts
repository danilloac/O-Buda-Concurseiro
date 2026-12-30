// Árvore "Concursos e Provas" do Tec: lista de GRUPOS exibidos no índice do filtro (órgão / cargo / ano / área / especialidade),
// cada um com a quantidade de questões SELECIONADAS. Não é prova oficial completa nem identifica a prova de cada questão.
// Reaproveita o leitor local da árvore de assuntos (mesmo Markdown do Tec); links são genéricos e nunca identificam nada.
import { lerArvore, normChave, semAcentoMin } from './leitor'
import type { GrupoDeProva, PerfilAlvo, PerfilDoGrupo } from './tipos'

export interface ProvasLidas {
  grupos: GrupoDeProva[]
  /** Soma das contagens dos grupos (um nível). Dois níveis não são somados: o pai já contém os filhos. */
  total: number
  /** Anos distintos lidos dos títulos. */
  anos: number[]
  avisos: string[]
  /** Linhas ignoradas (marcadores soltos, linhas vazias). */
  ignoradas: number
}

const limpa = (s: string) => s.replace(/^["“”'‘’]+|["“”'‘’]+$/g, '').trim()

/** Divide o título em campos só quando for inequívoco: exatamente 5 partes separadas por " / ". */
export function camposDoTitulo(titulo: string): Pick<GrupoDeProva, 'orgao' | 'cargo' | 'ano' | 'area' | 'especialidade'> | null {
  const partes = titulo.split(/\s+\/\s+/).map(limpa)
  if (partes.length !== 5 || partes.some((p) => !p)) return null
  const ano = /^(19|20)\d\d$/.test(partes[2]) ? Number(partes[2]) : null
  if (ano === null) return null
  return { orgao: partes[0], cargo: partes[1], ano, area: partes[3], especialidade: partes[4] }
}

export function lerProvas(texto: string): ProvasLidas {
  const a = lerArvore(texto)
  const avisos: string[] = []
  const raizes = a.nos.filter((n) => n.nivel === 0)
  const comContagem = raizes.filter((n) => n.contagem !== null)
  const ignoradas = a.nos.length - comContagem.length
  if (a.nos.some((n) => n.nivel > 0)) avisos.push('A colagem tem mais de um nível. Só o primeiro nível é somado: o pai já contém os filhos.')
  const vistos = new Map<string, number>()
  for (const n of comContagem) vistos.set(normChave(n.nome), (vistos.get(normChave(n.nome)) ?? 0) + 1)
  const grupos: GrupoDeProva[] = comContagem.map((n, i) => {
    const c = camposDoTitulo(n.nome)
    const repetido = (vistos.get(normChave(n.nome)) ?? 0) > 1
    return {
      id: `g${i + 1}-${normChave(n.nome).slice(0, 60).replace(/ /g, '-')}`,
      rotuloOriginal: n.nome,
      orgao: c?.orgao ?? '',
      cargo: c?.cargo ?? '',
      ano: c?.ano ?? null,
      area: c?.area ?? '',
      especialidade: c?.especialidade ?? '',
      contagem: n.contagem as number,
      percentual: n.percentual,
      ...(repetido ? { rotuloRepetido: true } : {}),
    }
  })
  if (!grupos.length) avisos.push('Não encontrei nenhum grupo com quantidade. Cole a árvore "Concursos e Provas" como o Tec mostra.')
  const ambiguos = grupos.filter((g) => g.ano === null).length
  if (ambiguos) avisos.push(`${ambiguos} grupo(s) com título que não consegui separar em órgão / cargo / ano / área / especialidade: ficam só com o rótulo original.`)
  const rep = grupos.filter((g) => g.rotuloRepetido).length
  if (rep) avisos.push(`${rep} grupo(s) com rótulo repetido: não dá para saber se são a mesma prova. Nenhum foi fundido.`)
  const declarados = grupos.reduce((s, g) => s + (g.percentual ?? 0), 0)
  if (grupos.length && declarados > 0 && Math.abs(declarados - 100) > 1) avisos.push(`Os percentuais somam ${declarados.toFixed(2)}%, não 100%: a colagem pode estar incompleta.`)
  const total = grupos.reduce((s, g) => s + g.contagem, 0)
  return { grupos, total, anos: [...new Set(grupos.map((g) => g.ano).filter((x): x is number => x !== null))].sort(), avisos, ignoradas }
}

// ---------------------------------------------------------------- similaridade e composição (editável)

const sigla = (cargo: string) => normChave(cargo.split(/\s+/)[0] ?? '')

export const perfilVazio = (): PerfilAlvo => ({ cargos: [], orgaos: [], especialidades: [], areas: [] })

/** Quão parecido com o alvo é o grupo, por critérios OBSERVÁVEIS no título. Banca nunca é inferida do título. */
export function perfilDoGrupo(g: GrupoDeProva, alvo: PerfilAlvo): PerfilDoGrupo {
  if (g.perfilManual) return g.perfilManual
  const usa = [alvo.cargos.length, alvo.orgaos.length, alvo.especialidades.length, alvo.areas.length].filter(Boolean).length
  if (!usa) return 'desconhecida'
  if (g.ano === null) return 'desconhecida'
  const ok = {
    cargo: !alvo.cargos.length || alvo.cargos.some((c) => normChave(c) === sigla(g.cargo)),
    orgao: !alvo.orgaos.length || alvo.orgaos.some((o) => normChave(g.orgao).startsWith(normChave(o))),
    esp: !alvo.especialidades.length || alvo.especialidades.some((t) => semAcentoMin(g.especialidade).includes(semAcentoMin(t))),
    area: !alvo.areas.length || alvo.areas.some((t) => semAcentoMin(g.area).includes(semAcentoMin(t))),
  }
  if (ok.cargo && ok.orgao && ok.esp && ok.area) return 'alta'
  if (alvo.especialidades.length ? ok.esp : [ok.cargo, ok.orgao, ok.area].filter(Boolean).length * 2 >= usa) return 'media'
  return 'baixa'
}

export interface ComposicaoDoLote {
  total: number
  grupos: number
  porPerfil: Record<PerfilDoGrupo, { grupos: number; questoes: number; participacao: number }>
  avisos: string[]
}

export function composicaoDosGrupos(grupos: GrupoDeProva[], alvo: PerfilAlvo): ComposicaoDoLote {
  const total = grupos.reduce((s, g) => s + g.contagem, 0)
  const r: ComposicaoDoLote['porPerfil'] = { alta: z(), media: z(), baixa: z(), desconhecida: z() }
  for (const g of grupos) {
    const p = r[perfilDoGrupo(g, alvo)]
    p.grupos++
    p.questoes += g.contagem
  }
  for (const p of Object.values(r)) p.participacao = total ? p.questoes / total : 0
  const avisos: string[] = []
  if (r.baixa.questoes > 0) avisos.push(`${r.baixa.questoes} questão(ões) em ${r.baixa.grupos} grupo(s) pouco parecido(s) com o seu alvo. As contagens por assunto continuam misturadas: o Buda NÃO subtrai essas questões dos assuntos, porque as duas árvores não dizem qual assunto está em qual grupo. Para limpar, copie outra coorte mais homogênea.`)
  if (r.desconhecida.questoes > 0) avisos.push(`${r.desconhecida.questoes} questão(ões) em grupos sem perfil conhecido (título ilegível ou critérios do alvo vazios).`)
  avisos.push('A banca não aparece no título dos grupos: use a banca confirmada no filtro da série.')
  return { total, grupos: grupos.length, porPerfil: r, avisos }
}
const z = () => ({ grupos: 0, questoes: 0, participacao: 0 })

/** Peso (0 a 1) do estrato para a combinação: participação das questões muito e medianamente parecidas. Heurístico e configurável. */
export function similaridadeDoLote(c: ComposicaoDoLote, pesos = { alta: 1, media: 0.6, baixa: 0.15, desconhecida: 0.5 }): number {
  if (!c.total) return pesos.desconhecida
  return (['alta', 'media', 'baixa', 'desconhecida'] as const).reduce((s, k) => s + c.porPerfil[k].participacao * pesos[k], 0)
}
