import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../../teste/semente/inicial'
import { migrar } from '../../dados/migracao'
import { cofreRestaurado, lerBackup, montarBackup } from '../backup'
import { comId, desserializar, serializar, type Cofre } from '../planos'
import { CATALOGO_BASE, IDS_BASE, cabeNoContexto, emParalelo } from './metodos'
import {
  PERGUNTAS,
  PRESETS,
  adicionarMetodo,
  aplicarPreset,
  aplicarSugestoes,
  arquivarMetodo,
  catalogoAtivo,
  definirExperimentacao,
  definirPreferencia,
  estadoDoMetodo,
  exportarPreferencias,
  importarPreferencias,
  lerPreferencias,
  metodoPorId,
  perfilNeutro,
  podeRecomendarSozinho,
  preverPreset,
  responder,
  sugestoesDoQuestionario,
  ajustarMetodo,
  todosOsMetodos,
  type PerfilAprendizagem,
} from './perfil'

const DIR = 'src/dominio/aprendizado'
const AGORA = '2026-12-29'
const neutro = () => perfilNeutro('2026-01-01')

function cofreAntigo(): Cofre {
  // Um backup antigo: documento salvo sem perfil, sem método, sem intervenções.
  const e = estadoInicial()
  return { atual: comId(e), outros: [] }
}

describe('A01 / A31: backup antigo sem perfil', () => {
  it('cria um perfil neutro uma só vez, preserva os logs e não aplica o preset', () => {
    const c = cofreAntigo()
    const bruto = JSON.parse(JSON.stringify(serializar(c)))
    expect(bruto.perfil).toBeUndefined()
    const lido = desserializar(bruto, migrar)
    expect(lido.perfil).toBeDefined()
    expect(lido.perfil!.preferencias).toEqual([])
    expect(lido.perfil!.presetAplicado).toBeUndefined()
    expect(lido.perfil!.experimentacao.ativa).toBe(false)
    expect(lido.atual.log.length).toBe(c.atual.log.length)
    expect(lido.atual.intervencoes).toBeUndefined()
    expect(lido.atual.avaliacoes).toBeUndefined()
    // Ler de novo o que foi salvo não cria outro perfil nem muda o id.
    const de_novo = desserializar(JSON.parse(JSON.stringify(serializar(lido))), migrar)
    expect(de_novo.perfil).toEqual(lido.perfil)
  })
})

describe('A02 / A39: perfil persiste', () => {
  it('uma preferência alterada sobrevive a salvar e reabrir, e ao backup', () => {
    let p = definirPreferencia(neutro(), 'ati-flashcards', 'bloqueado', AGORA)
    p = definirExperimentacao(p, true, AGORA)
    const c: Cofre = { ...cofreAntigo(), perfil: p }
    const lido = desserializar(JSON.parse(JSON.stringify(serializar(c))), migrar)
    expect(estadoDoMetodo(lido.perfil!, 'ati-flashcards').estado).toBe('bloqueado')
    expect(lido.perfil!.experimentacao.ativa).toBe(true)
    const bk = lerBackup(JSON.stringify(montarBackup(c)), migrar)
    expect(bk.ok && estadoDoMetodo(bk.cofre.perfil!, 'ati-flashcards').estado).toBe('bloqueado')
  })
  it('personalizados, nomes e durações também voltam, sem duplicar', () => {
    let p = adicionarMetodo(neutro(), { nome: 'Podcast do meu professor', familia: 'auditiva' }, AGORA).perfil
    p = ajustarMetodo(p, 'aud-audiobook', { nome: 'Livro falado', sugMin: 25 }, AGORA)
    const lido = desserializar(JSON.parse(JSON.stringify(serializar({ ...cofreAntigo(), perfil: p }))), migrar).perfil!
    expect(lido.personalizados).toHaveLength(1)
    expect(metodoPorId(lido, 'aud-audiobook')?.nome).toBe('Livro falado')
    expect(metodoPorId(lido, 'aud-audiobook')?.sugMin).toBe(25)
  })
  it('restaurar um backup sem perfil mantém o perfil que a pessoa já tem', () => {
    const atual: Cofre = { ...cofreAntigo(), perfil: definirPreferencia(neutro(), 'aud-audiobook', 'preferencial', AGORA) }
    const velho = lerBackup(JSON.stringify(montarBackup(cofreAntigo())), migrar)
    if (!velho.ok) throw new Error('backup')
    expect(velho.comPerfil).toBe(false)
    expect(cofreRestaurado(atual, velho).perfil).toBe(atual.perfil)
    const novo = lerBackup(JSON.stringify(montarBackup(atual)), migrar)
    if (!novo.ok) throw new Error('backup')
    expect(novo.comPerfil).toBe(true)
    expect(cofreRestaurado(cofreAntigo(), novo).perfil).toEqual(atual.perfil)
  })
})

describe('A03 / A04 / A05: bloqueios e reativação', () => {
  it('flashcards bloqueados não são recomendados sozinhos, mas continuam no catálogo; reativados voltam', () => {
    let p = definirPreferencia(neutro(), 'ati-flashcards', 'bloqueado', AGORA)
    expect(podeRecomendarSozinho(p, 'ati-flashcards')).toBe(false)
    expect(catalogoAtivo(p).some((m) => m.id === 'ati-flashcards')).toBe(true)
    p = definirPreferencia(p, 'ati-flashcards', 'aceito', AGORA)
    expect(podeRecomendarSozinho(p, 'ati-flashcards')).toBe(true)
  })
  it('consultar diagrama é diferente de elaborar mapa mental', () => {
    const p = definirPreferencia(definirPreferencia(neutro(), 'vis-diagrama', 'preferencial', AGORA), 'pro-mapa-mental', 'bloqueado', AGORA)
    expect(podeRecomendarSozinho(p, 'vis-diagrama')).toBe(true)
    expect(podeRecomendarSozinho(p, 'pro-mapa-mental')).toBe(false)
    expect(podeRecomendarSozinho(p, 'vis-mapa-pronto')).toBe(true)
    expect(metodoPorId(p, 'vis-diagrama')?.familia).toBe('visual-consulta')
    expect(metodoPorId(p, 'pro-mapa-mental')?.familia).toBe('visual-producao')
  })
  it('a restrição mais específica vence: tópico > matéria > global', () => {
    let p = definirPreferencia(neutro(), 'aud-audiobook', 'bloqueado', AGORA)
    p = definirPreferencia(p, 'aud-audiobook', 'preferencial', AGORA, { tipo: 'materia', materiaId: 'dir' })
    p = definirPreferencia(p, 'aud-audiobook', 'bloqueado', AGORA, { tipo: 'topico', materiaId: 'dir', n: 7 })
    expect(estadoDoMetodo(p, 'aud-audiobook').estado).toBe('bloqueado')
    expect(estadoDoMetodo(p, 'aud-audiobook', { materiaId: 'dir' })).toEqual({ estado: 'preferencial', origem: 'materia' })
    expect(estadoDoMetodo(p, 'aud-audiobook', { materiaId: 'dir', n: 7 })).toEqual({ estado: 'bloqueado', origem: 'topico' })
    expect(estadoDoMetodo(p, 'aud-audiobook', { materiaId: 'dir', n: 8 }).origem).toBe('materia')
    expect(podeRecomendarSozinho(p, 'aud-audiobook', { materiaId: 'dir' })).toBe(true)
    expect(podeRecomendarSozinho(p, 'aud-audiobook', { materiaId: 'dir', n: 7 })).toBe(false)
  })
  it('indisponível por enquanto também fica fora', () => {
    expect(podeRecomendarSozinho(definirPreferencia(neutro(), 'pra-laboratorio', 'indisponivel', AGORA), 'pra-laboratorio')).toBe(false)
  })
})

describe('A34: experimentação', () => {
  it('desligada, "quero experimentar" não é sugerido; ligada, entra', () => {
    let p = definirPreferencia(neutro(), 'ati-feynman-oral', 'experimentar', AGORA)
    expect(podeRecomendarSozinho(p, 'ati-feynman-oral')).toBe(false)
    p = definirExperimentacao(p, true, AGORA)
    expect(podeRecomendarSozinho(p, 'ati-feynman-oral')).toBe(true)
  })
  it('a parcela de experimentação fica entre 0 e 50%', () => {
    expect(definirExperimentacao(neutro(), true, AGORA, 3).experimentacao.parcela).toBe(0.5)
    expect(definirExperimentacao(neutro(), true, AGORA, -1).experimentacao.parcela).toBe(0)
  })
})

describe('A46 / A47 / A52: perfis diferentes', () => {
  it('perfil neutro não bloqueia nem prefere nada', () => {
    const p = neutro()
    for (const m of CATALOGO_BASE) {
      expect(estadoDoMetodo(p, m.id).estado).toBe('neutro')
      if (m.id !== 'ati-feynman-oral') expect(podeRecomendarSozinho(p, m.id)).toBe(true)
    }
    expect(p.limiteTeoriaMin).toBeNull()
  })
  it('o perfil A (áudio, sem flashcards) e o B (flashcards, PDF extenso) são independentes', () => {
    const A = definirPreferencia(definirPreferencia(neutro(), 'aud-audiobook', 'preferencial', AGORA), 'ati-flashcards', 'bloqueado', AGORA)
    const B = definirPreferencia(definirPreferencia(neutro(), 'ati-flashcards', 'preferencial', AGORA), 'teo-pdf-extenso', 'preferencial', AGORA)
    expect(podeRecomendarSozinho(A, 'ati-flashcards')).toBe(false)
    expect(podeRecomendarSozinho(B, 'ati-flashcards')).toBe(true)
    expect(estadoDoMetodo(B, 'teo-pdf-extenso').estado).toBe('preferencial')
    expect(estadoDoMetodo(A, 'teo-pdf-extenso').estado).toBe('neutro')
  })
  it('importar preferências só acontece quando pedido, e traz só o que é geral', () => {
    const A = definirPreferencia(definirPreferencia(neutro(), 'aud-audiobook', 'preferencial', AGORA), 'aud-audiobook', 'bloqueado', AGORA, { tipo: 'materia', materiaId: 'x' })
    const B = neutro()
    const arq = exportarPreferencias(A, AGORA)
    expect(Object.keys(arq).sort()).toEqual(['ajustes', 'contextosAudio', 'criadoEm', 'experimentacao', 'formato', 'limiteTeoriaMin', 'personalizados', 'preferencias', 'tempoPadraoMin', 'versao'])
    const lido = lerPreferencias(JSON.stringify(arq))
    if (!lido.ok) throw new Error(lido.erro)
    expect(estadoDoMetodo(B, 'aud-audiobook').estado).toBe('neutro') // nada mudou sozinho
    const depois = importarPreferencias(B, lido.arquivo, AGORA)
    expect(estadoDoMetodo(depois, 'aud-audiobook').estado).toBe('preferencial')
    expect(depois.preferencias.every((x) => x.escopo.tipo === 'global')).toBe(true)
  })
  it('arquivo inválido ou de outro formato é recusado', () => {
    expect(lerPreferencias('não é json').ok).toBe(false)
    expect(lerPreferencias(JSON.stringify({ formato: 'outro' })).ok).toBe(false)
    expect(lerPreferencias(JSON.stringify({ formato: 'buda-preferencias', versao: 9, preferencias: [] })).ok).toBe(false)
  })
  it('a exportação não leva evidências, planos nem credenciais', () => {
    const texto = JSON.stringify(exportarPreferencias(neutro(), AGORA))
    for (const proibido of ['log', 'sessoes', 'intervencoes', 'avaliacoes', 'senha', 'token', 'planoId']) expect(texto.toLowerCase()).not.toContain(`"${proibido}"`)
  })
})

describe('A48 / preset opcional', () => {
  it('o preset só entra quando a pessoa aplica, e o resto do perfil não é resetado depois', () => {
    const preset = PRESETS[0]
    let p = neutro()
    expect(p.presetAplicado).toBeUndefined()
    p = aplicarPreset(p, preset, AGORA)
    expect(p.presetAplicado?.id).toBe(preset.id)
    expect(estadoDoMetodo(p, 'ati-flashcards').estado).toBe('bloqueado')
    expect(estadoDoMetodo(p, 'aud-audiobook').estado).toBe('preferencial')
    expect(estadoDoMetodo(p, 'ati-feynman-oral').estado).toBe('experimentar')
    expect(p.experimentacao.ativa).toBe(true)
    // A pessoa muda uma preferência; reaplicar sem "substituir" não a desfaz.
    p = definirPreferencia(p, 'ati-flashcards', 'aceito', AGORA)
    p = aplicarPreset(p, preset, AGORA)
    expect(estadoDoMetodo(p, 'ati-flashcards').estado).toBe('aceito')
  })
  it('não substitui preferências já salvas por padrão e mostra o que preservou', () => {
    const preset = PRESETS[0]
    const p = definirPreferencia(neutro(), 'aud-audiobook', 'bloqueado', AGORA)
    const prev = preverPreset(p, preset, false)
    expect(prev.preservadas.some((x) => x.metodoId === 'aud-audiobook' && x.atual === 'bloqueado')).toBe(true)
    expect(estadoDoMetodo(aplicarPreset(p, preset, AGORA), 'aud-audiobook').estado).toBe('bloqueado')
    expect(estadoDoMetodo(aplicarPreset(p, preset, AGORA, true), 'aud-audiobook').estado).toBe('preferencial')
  })
  it('só o perfil escolhido muda (o outro perfil fica intacto)', () => {
    const outro = neutro()
    aplicarPreset(neutro(), PRESETS[0], AGORA)
    expect(outro.preferencias).toEqual([])
  })
  it('o preset tem nome neutro e nenhum dado pessoal no código nem na tela', () => {
    const ARQUIVOS = ['perfil.ts', 'metodos.ts', 'tipos.ts']
    for (const f of ARQUIVOS) {
      const t = readFileSync(`${DIR}/${f}`, 'utf8').toLowerCase()
      expect(t, f).not.toContain('danillo')
    }
    const tela = readFileSync('src/telas/PerfilAprendizagem.tsx', 'utf8').toLowerCase()
    expect(tela).not.toContain('danillo')
    expect(PRESETS[0].nome.toLowerCase()).not.toContain('danillo')
    // Nenhum outro arquivo do motor depende do preset.
    for (const f of readdirSync(DIR).filter((x) => x.endsWith('.ts') && !x.endsWith('.test.ts') && x !== 'perfil.ts')) {
      expect(readFileSync(`${DIR}/${f}`, 'utf8'), f).not.toContain('PRESETS')
    }
  })
})

describe('A50: limite de teoria da pessoa', () => {
  it('o limite é o que a pessoa definiu, sem 20 a 30 minutos embutidos', () => {
    expect(neutro().limiteTeoriaMin).toBeNull()
    const p = { ...neutro(), limiteTeoriaMin: 60 }
    expect(p.limiteTeoriaMin).toBe(60)
    expect(aplicarPreset(neutro(), PRESETS[0], AGORA).limiteTeoriaMin).toBe(30)
    // preset não substitui um limite que a pessoa já tinha
    expect(aplicarPreset(p, PRESETS[0], AGORA).limiteTeoriaMin).toBe(60)
  })
})

describe('A51: método novo entra no catálogo sem mexer no código', () => {
  it('cadastrar, preferir, renomear e arquivar mantém o id estável e o histórico', () => {
    const r = adicionarMetodo(neutro(), { nome: 'Mnemônicos', familia: 'ativa', sugMin: 10 }, AGORA)
    expect(r.id).toBe('u-1')
    let p = definirPreferencia(r.perfil, r.id, 'preferencial', AGORA)
    expect(catalogoAtivo(p).some((m) => m.id === 'u-1')).toBe(true)
    expect(podeRecomendarSozinho(p, 'u-1')).toBe(true)
    p = ajustarMetodo(p, 'u-1', { nome: 'Mnemônicos e rimas' }, AGORA)
    expect(metodoPorId(p, 'u-1')?.nome).toBe('Mnemônicos e rimas')
    p = arquivarMetodo(p, 'u-1', true, AGORA)
    expect(catalogoAtivo(p).some((m) => m.id === 'u-1')).toBe(false)
    expect(todosOsMetodos(p).some((m) => m.id === 'u-1')).toBe(true) // o histórico ainda o encontra
    expect(adicionarMetodo(p, { nome: 'Outro', familia: 'ativa' }, AGORA).id).toBe('u-2')
    expect(adicionarMetodo(p, { nome: '  ', familia: 'ativa' }, AGORA).id).toBe('')
  })
  it('as respostas do questionário geram sugestões que só valem se a pessoa aplicar', () => {
    let p = responder(neutro(), 'lembrar', { opcoes: ['audio-explicacao', 'praticos'] }, AGORA)
    p = responder(p, 'dificuldade', { opcoes: ['flashcards', 'video-longa'] }, AGORA)
    const s = sugestoesDoQuestionario(p)
    expect(s.find((x) => x.metodoId === 'ati-flashcards')?.estado).toBe('bloqueado')
    expect(s.find((x) => x.metodoId === 'aud-aula-audio')?.estado).toBe('preferencial')
    expect(p.preferencias).toEqual([]) // nada mudou ainda
    const aplicada = aplicarSugestoes(p, s.filter((x) => x.metodoId === 'ati-flashcards'), AGORA)
    expect(estadoDoMetodo(aplicada, 'ati-flashcards').estado).toBe('bloqueado')
    expect(estadoDoMetodo(aplicada, 'aud-aula-audio').estado).toBe('neutro')
  })
  it('"não sei" e "nenhuma" não geram sugestão; resposta em conflito é marcada', () => {
    let p = responder(neutro(), 'novo', { opcoes: [], naoSei: true }, AGORA)
    p = responder(p, 'dificuldade', { opcoes: [], nenhuma: true }, AGORA)
    expect(sugestoesDoQuestionario(p)).toEqual([])
    p = responder(p, 'novo', { opcoes: ['pdf-extenso'] }, AGORA)
    p = responder(p, 'dificuldade', { opcoes: ['pdf-extenso'] }, AGORA)
    const s = sugestoesDoQuestionario(p).find((x) => x.metodoId === 'teo-pdf-extenso')!
    expect(s.conflito).toBe(true)
  })
  it('o questionário tem as 10 perguntas genéricas', () => {
    expect(PERGUNTAS).toHaveLength(10)
  })
})

describe('catálogo', () => {
  it('ids únicos e estáveis; todas as famílias da especificação estão presentes', () => {
    expect(new Set(CATALOGO_BASE.map((m) => m.id)).size).toBe(CATALOGO_BASE.length)
    expect(IDS_BASE.size).toBe(CATALOGO_BASE.length)
    const familias = new Set(CATALOGO_BASE.map((m) => m.familia))
    for (const f of ['auditiva', 'visual-consulta', 'visual-producao', 'teorica', 'ativa', 'questoes', 'pratica']) expect(familias.has(f as never)).toBe(true)
    for (const m of CATALOGO_BASE) expect(m.minMin).toBeLessThanOrEqual(m.sugMin)
  })
  it('revisão espaçada é estratégia de agendamento, não modo exclusivo', () => {
    expect(CATALOGO_BASE.find((m) => m.id === 'ati-revisao-espacada')?.estrategia).toBe(true)
  })
  it('contexto filtra por viabilidade: caminhada só áudio; computador tem laboratório', () => {
    const livro = CATALOGO_BASE.find((m) => m.id === 'aud-audiobook')!
    const questoes = CATALOGO_BASE.find((m) => m.id === 'que-ineditas')!
    const lab = CATALOGO_BASE.find((m) => m.id === 'pra-laboratorio')!
    expect(cabeNoContexto(livro, 'caminhada')).toBe(true)
    expect(cabeNoContexto(questoes, 'caminhada')).toBe(false)
    expect(cabeNoContexto(lab, 'exclusivo')).toBe(false)
    expect(cabeNoContexto(lab, 'computador')).toBe(true)
    expect(cabeNoContexto(livro, 'exclusivo', [])).toBe(false)
    expect(emParalelo('caminhada')).toBe(true)
    expect(emParalelo('exclusivo')).toBe(false)
  })
  it('perfil validado: campos que faltarem voltam ao neutro sem perder o resto', () => {
    const quebrado = { ...serializar(cofreAntigo()), perfil: { versao: 1, preferencias: [{ metodoId: 'aud-audiobook', estado: 'preferencial', escopo: { tipo: 'global' }, atualizadoEm: AGORA }] } }
    const lido = desserializar(JSON.parse(JSON.stringify(quebrado)), migrar).perfil as PerfilAprendizagem
    expect(lido.personalizados).toEqual([])
    expect(lido.experimentacao.ativa).toBe(false)
    expect(estadoDoMetodo(lido, 'aud-audiobook').estado).toBe('preferencial')
  })
})

describe('adequação por matéria no backup', () => {
  it('sobrevive à ida e volta e descarta lixo (famílias inexistentes, formatos errados)', async () => {
    const { desserializar, serializar } = await import('../planos')
    const { migrar } = await import('../../dados/migracao')
    const { estadoInicial } = await import('../../dados/inicial')
    const { definirAdequacao, perfilNeutro } = await import('./perfil')
    const c = { atual: estadoInicial(), outros: [], perfil: definirAdequacao(perfilNeutro('2026-01-01'), 'portugues', ['questoes', 'ativa'], '2026-02-01') }
    const volta = desserializar(JSON.parse(JSON.stringify(serializar(c))), migrar)
    expect(volta.perfil!.adequacao).toEqual({ portugues: ['ativa', 'questoes'] })
    const sujo = JSON.parse(JSON.stringify(serializar(c)))
    sujo.perfil.adequacao = { portugues: ['questoes', 'inventada', 3], redes: 'texto' }
    expect(desserializar(sujo, migrar).perfil!.adequacao).toEqual({ portugues: ['questoes'] })
    sujo.perfil.adequacao = ['x']
    expect(desserializar(sujo, migrar).perfil!.adequacao).toBeUndefined()
  })
})
