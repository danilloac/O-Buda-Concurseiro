// Busca global (sem IA): procura nas telas, matérias, assuntos do edital, questões do Log, caderno de erros, revisões,
// concursos e provas anteriores, só com texto. Não calcula nada do motor: só lê o que já está salvo.
import { semAcento } from './dominio/importacao'
import { AREAS } from './navegacao'
import type { EstadoApp } from './dominio/tipos'

export type TipoBusca = 'tela' | 'materia' | 'assunto' | 'questao' | 'erro' | 'revisao' | 'concurso' | 'prova'

export const ROTULO_BUSCA: Record<TipoBusca, string> = {
  tela: 'Telas',
  materia: 'Matérias',
  assunto: 'Assuntos do edital',
  questao: 'Questões',
  erro: 'Erros',
  revisao: 'Revisões',
  concurso: 'Concursos',
  prova: 'Provas anteriores',
}

const ORDEM: TipoBusca[] = ['tela', 'materia', 'assunto', 'questao', 'erro', 'revisao', 'concurso', 'prova']

export interface ResultadoBusca {
  tipo: TipoBusca
  titulo: string
  detalhe: string
  /** Rota (com parâmetros) aberta ao escolher o resultado. */
  rota: string
  /** 0 = começa pelo termo; menor é melhor. */
  nota: number
}

export const normalizar = (t: string) => semAcento(t).toLowerCase().replace(/\s+/g, ' ').trim()

/** Nota do texto para o termo (todas as palavras do termo precisam aparecer). null = não serve. */
function pontuar(texto: string, palavras: string[], termo: string): number | null {
  const t = normalizar(texto)
  if (!palavras.every((p) => t.includes(p))) return null
  if (t === termo) return 0
  if (t.startsWith(termo)) return 1
  if (palavras.every((p) => t.startsWith(p) || t.includes(` ${p}`))) return 2
  return 3
}

/**
 * Procura `termo` no plano ativo (primeiro de `planos`) e, para concursos, em todos os planos.
 * Devolve no máximo `limite` resultados de cada tipo, na ordem fixa dos grupos e do melhor para o pior dentro de cada um.
 */
export function buscar(termo: string, planos: EstadoApp[], limite = 5): ResultadoBusca[] {
  const t = normalizar(termo)
  if (t.length < 2 || !planos.length) return []
  const palavras = t.split(' ')
  const estado = planos[0]
  const saida: ResultadoBusca[] = []
  const achar = (tipo: TipoBusca, titulo: string, detalhe: string, rota: string, extra = '') => {
    // Acha pelo título (nota 0 a 3) ou, se só o texto extra serve, fica depois (nota 4).
    const noTitulo = pontuar(titulo, palavras, t)
    const nota = noTitulo ?? (extra && pontuar(`${titulo} ${extra}`, palavras, t) !== null ? 4 : null)
    if (nota !== null) saida.push({ tipo, titulo, detalhe, rota, nota })
  }
  const nomeMateria = (id: string) => estado.materias.find((m) => m.id === id)?.nome ?? ''

  for (const a of AREAS) for (const i of a.itens) achar('tela', i.nome, `${a.nome} · ${i.descricao}`, i.rota, i.descricao)

  for (const m of estado.materias) achar('materia', m.nome, m.entraNoGiro ? 'No ciclo' : 'Fora do ciclo', '/materias')

  for (const it of estado.editalItens ?? []) achar('assunto', it.item, `${nomeMateria(it.materiaId)} · item ${it.n}`, '/edital')

  const porTopico = new Map<string, { materiaId: string; topico: string; resolvidas: number; acertos: number }>()
  for (const l of estado.log ?? []) {
    if (!l.topico) continue
    const k = `${l.materiaId}|${l.topico}`
    const c = porTopico.get(k) ?? { materiaId: l.materiaId, topico: l.topico, resolvidas: 0, acertos: 0 }
    c.resolvidas += l.resolvidas
    c.acertos += l.acertos
    porTopico.set(k, c)
  }
  for (const c of porTopico.values()) {
    const acerto = c.resolvidas > 0 ? ` · ${Math.round((c.acertos / c.resolvidas) * 100)}% de acerto` : ''
    achar('questao', c.topico, `${nomeMateria(c.materiaId)} · ${c.resolvidas} questões${acerto}`, '/registrar')
  }

  for (const e of estado.errosTec?.topicos ?? []) achar('erro', e.topico, `${nomeMateria(e.materiaId)} · ${e.noCaderno} no caderno de erros`, '/erros')

  for (const r of estado.revisao ?? []) achar('revisao', r.topico, `${r.materia} · fila de revisão`, '/revisao', r.observacao)
  for (const r of estado.agendadas ?? []) if (r.status === 'pendente') achar('revisao', r.topico, `${nomeMateria(r.materiaId)} · revisão marcada para ${r.data.split('-').reverse().join('/')}`, '/revisao?aba=agendadas')

  const vistos = new Set<string>()
  for (const p of planos) {
    const nome = p.parametros.concurso
    if (nome && !vistos.has(nome)) {
      vistos.add(nome)
      achar('concurso', nome, p === estado ? 'Plano em uso' : p.emEspera ? 'Plano em espera' : 'Outro plano', '/planos')
    }
  }
  for (const p of estado.provas ?? []) achar('concurso', p.nome, `Prova${p.banca ? ` · ${p.banca}` : ''}${p.data ? ` · ${p.data.split('-').reverse().join('/')}` : ' · sem data ainda'}`, '/configuracao', p.banca)

  for (const p of estado.provasAnteriores ?? []) {
    const titulo = [p.concurso, p.cargo].filter(Boolean).join(' · ') || 'Prova sem ficha'
    achar('prova', titulo, [p.banca, p.orgao, p.data].filter(Boolean).join(' · ') || 'Sem banca nem data', '/central?aba=provas', `${p.banca} ${p.orgao}`)
  }

  const final: ResultadoBusca[] = []
  for (const tipo of ORDEM) {
    final.push(
      ...saida
        .filter((r) => r.tipo === tipo)
        .sort((a, b) => a.nota - b.nota || a.titulo.localeCompare(b.titulo, 'pt-BR'))
        .slice(0, limite),
    )
  }
  return final
}
