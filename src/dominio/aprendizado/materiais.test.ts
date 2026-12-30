import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../../teste/semente/inicial'
import type { EstadoApp, ItemEdital } from '../tipos'
import { adicionarMaterial, editarMaterial, importarMateriais, lerMateriais, linkValido, materiaisDoAlvo } from './materiais'
import { perfilNeutro } from './perfil'
import { TIPOS_DE_PROMPT, contextoDoPrompt, gerarPrompt } from './promptsExternos'

const AGORA = '2027-01-01'
function base() {
  const e0 = estadoInicial()
  const m = e0.materias[0]
  const item = (n: number, t: string): ItemEdital => ({ n, bloco: '', materiaId: m.id, item: t, edital: '', nivel: 1, incid: 3 })
  const e: EstadoApp = { ...e0, editalItens: [item(1, 'Assunto Alfa'), item(2, 'Assunto Beta')], materiais: undefined }
  return { e, id: m.id, outra: e0.materias[1].id }
}
const add = (e: EstadoApp, x: Parameters<typeof adicionarMaterial>[1]) => {
  const r = adicionarMaterial(e, x, AGORA)
  if (!r.ok) throw new Error(r.erro)
  return r
}

describe('materiais: cadastro opcional', () => {
  it('sem material cadastrado nada é inventado e o plano não depende disso', () => {
    const { e, id } = base()
    expect(materiaisDoAlvo(e, { materiaId: id, n: 1 })).toEqual([])
  })
  it('só aceita link http(s); recusa javascript:, data: e texto solto', () => {
    expect(linkValido('https://exemplo.com/a?b=1')).toBe('https://exemplo.com/a?b=1')
    expect(linkValido('javascript:alert(1)')).toBeNull()
    expect(linkValido('data:text/html,x')).toBeNull()
    expect(linkValido('meu pdf')).toBeNull()
    const { e } = base()
    const r = adicionarMaterial(e, { nome: 'PDF', link: 'javascript:alert(1)' }, AGORA)
    expect(r.ok).toBe(false)
    expect(adicionarMaterial(e, { nome: '  ' }, AGORA).ok).toBe(false)
  })
  it('guarda nome, link e ponto de retomada; repetir o mesmo link não duplica e junta os métodos', () => {
    const { e, id } = base()
    const a = add(e, { nome: 'Apostila', link: 'https://exemplo.com/x', retomada: 'cap. 3', materiaId: id, n: 1, metodoIds: ['aud-audiobook'] })
    expect(a.material).toMatchObject({ nome: 'Apostila', retomada: 'cap. 3', metodoIds: ['aud-audiobook'], fonte: 'manual' })
    const b = add(a.estado, { nome: 'Apostila (de novo)', link: 'https://exemplo.com/x', materiaId: id, n: 1, metodoIds: ['teo-pdf-curto'] })
    expect(b.repetido).toBe(true)
    expect(b.estado.materiais).toHaveLength(1)
    expect(b.estado.materiais![0].metodoIds).toEqual(['aud-audiobook', 'teo-pdf-curto'])
    expect(b.estado.materiais![0].retomada).toBe('cap. 3')
  })
  it('o mais específico vem primeiro; material de outro assunto ou de outro método não aparece; arquivado some', () => {
    const { e, id, outra } = base()
    let x = add(e, { nome: 'Geral' }).estado
    x = add(x, { nome: 'Da matéria', materiaId: id }).estado
    x = add(x, { nome: 'Do item 1', materiaId: id, n: 1 }).estado
    x = add(x, { nome: 'Do item 2', materiaId: id, n: 2 }).estado
    x = add(x, { nome: 'Outra matéria', materiaId: outra }).estado
    x = add(x, { nome: 'Só áudio', materiaId: id, n: 1, link: 'https://a.com/1', metodoIds: ['aud-audiobook'] }).estado
    expect(materiaisDoAlvo(x, { materiaId: id, n: 1, metodoIds: ['teo-pdf-curto'] }).map((m) => m.nome)).toEqual(['Do item 1', 'Da matéria', 'Geral'])
    expect(materiaisDoAlvo(x, { materiaId: id, n: 1, metodoIds: ['aud-audiobook'] }).map((m) => m.nome)[0]).toBe('Só áudio')
    const arq = editarMaterial(x, x.materiais!.find((m) => m.nome === 'Do item 1')!.id, { arquivado: true })
    expect(materiaisDoAlvo(arq, { materiaId: id, n: 1 }).map((m) => m.nome)).not.toContain('Do item 1')
    const volta = editarMaterial(arq, arq.materiais!.find((m) => m.nome === 'Do item 1')!.id, { arquivado: false })
    expect(materiaisDoAlvo(volta, { materiaId: id, n: 1 }).map((m) => m.nome)).toContain('Do item 1')
  })
  it('editar é idempotente e a retomada pode ser atualizada ou apagada', () => {
    const { e } = base()
    const a = add(e, { nome: 'Livro', retomada: 'p. 10' })
    const id = a.material.id
    const b = editarMaterial(a.estado, id, { retomada: 'p. 40' })
    expect(b.materiais![0].retomada).toBe('p. 40')
    expect(editarMaterial(b, id, { retomada: 'p. 40' })).toBe(b)
    expect(editarMaterial(b, id, { retomada: '' }).materiais![0].retomada).toBeUndefined()
    expect(editarMaterial(b, 'inexistente', { nome: 'x' })).toBe(b)
  })
})

describe('importar metadados de recurso (resposta colada)', () => {
  const resposta = (itens: unknown[], extra: Record<string, unknown> = {}) => JSON.stringify({ formato: 'buda-materiais', versao: 1, itens, ...extra })
  it('prévia valida cada item: assunto existente, método do catálogo e link http(s); nada é gravado', () => {
    const { e, id } = base()
    const p = lerMateriais(
      resposta([
        { nome: 'Bom', link: 'https://exemplo.com/a', alvo: { materiaId: id, n: 1 }, metodoId: 'aud-audiobook' },
        { nome: 'Sem link', alvo: { materiaId: id, n: 2 } },
        { nome: 'Item inexistente', alvo: { materiaId: id, n: 99 } },
        { nome: 'Matéria inexistente', alvo: { materiaId: 'nao-existe', n: 1 } },
        { nome: 'Método inventado', alvo: { materiaId: id, n: 1 }, metodoId: 'inventado' },
        { nome: 'Link ruim', link: 'ftp://x', alvo: { materiaId: id, n: 1 } },
        { link: 'https://x.com', alvo: { materiaId: id, n: 1 } },
        { nome: 'Sem alvo' },
      ]),
      e,
      perfilNeutro('2026-01-01'),
    )
    expect(p.ok).toBe(true)
    expect(p.itens.map((i) => i.situacao)).toEqual(['aceito', 'aceito', 'recusado', 'recusado', 'recusado', 'recusado', 'recusado', 'recusado'])
    expect(p.itens[0].avisos.join(' ')).toContain('não verificado')
    expect(p.itens.filter((i) => i.situacao === 'recusado').every((i) => !!i.motivo)).toBe(true)
    expect(e.materiais).toBeUndefined()
  })
  it('recusa JSON inválido, formato ou versão errados e listas enormes', () => {
    const { e } = base()
    const perfil = perfilNeutro('2026-01-01')
    expect(lerMateriais('isto não é json', e, perfil).ok).toBe(false)
    expect(lerMateriais(JSON.stringify({ formato: 'outro', versao: 1, itens: [] }), e, perfil).ok).toBe(false)
    expect(lerMateriais(resposta([], { versao: 2 }), e, perfil).ok).toBe(false)
    expect(lerMateriais(resposta(Array.from({ length: 51 }, () => ({}))), e, perfil).ok).toBe(false)
  })
  it('aceita resposta dentro de cerca de código e importa só os aceitos, sem duplicar ao repetir e sem mexer no resto do plano', () => {
    const { e, id } = base()
    const perfil = perfilNeutro('2026-01-01')
    const txt = '```json\n' + resposta([{ nome: 'Roteiro', alvo: { materiaId: id, n: 1 } }, { nome: 'Ruim', alvo: { materiaId: id, n: 77 } }]) + '\n```'
    const p = lerMateriais(txt, e, perfil)
    const r1 = importarMateriais(e, p, AGORA)
    expect(r1).toMatchObject({ adicionados: 1, repetidos: 0 })
    expect(r1.estado.materiais![0]).toMatchObject({ nome: 'Roteiro', fonte: 'importado' })
    const r2 = importarMateriais(r1.estado, lerMateriais(txt, r1.estado, perfil), AGORA)
    expect(r2).toMatchObject({ adicionados: 0, repetidos: 1 })
    expect(r2.estado.materiais).toHaveLength(1)
    const { materiais: _m, ...resto } = r2.estado
    const { materiais: _n, ...restoOriginal } = e
    void _m
    void _n
    expect(resto).toEqual(restoOriginal)
  })
})

describe('prompts externos opcionais', () => {
  const { e, id } = base()
  const ctx = contextoDoPrompt(e, { materiaId: id, n: 1 }, { minutos: 15, metodo: 'Áudio' })!
  it('gera texto local, determinístico, com matéria, assunto e tempo, e sem dados pessoais', () => {
    for (const t of TIPOS_DE_PROMPT) {
      const a = gerarPrompt(t.id, ctx)
      expect(a).toBe(gerarPrompt(t.id, ctx))
      expect(a).toContain('Assunto Alfa')
      expect(a).toContain('15 minutos')
      expect(a).toContain('Não invente')
      expect(a.toLowerCase()).not.toContain('danillo')
    }
  })
  it('o prompt de indicar materiais pede JSON no formato que o app importa e proíbe inventar links', () => {
    const a = gerarPrompt('indicar-materiais', ctx)
    expect(a).toContain('"formato": "buda-materiais"')
    expect(a).toContain(`"materiaId": "${id}"`)
    expect(a).toContain('NÃO invente links')
  })
  it('sem assunto no edital não há contexto (nada é presumido); banca só entra se todas as provas concordam', () => {
    expect(contextoDoPrompt(e, { materiaId: id, n: 99 })).toBeNull()
    const um = { ...e, provas: [{ id: 'a', nome: 'A', banca: 'FCC', data: '' }, { id: 'b', nome: 'B', banca: 'FCC', data: '' }] }
    expect(contextoDoPrompt(um, { materiaId: id, n: 1 })!.banca).toBe('FCC')
    const dois = { ...e, provas: [{ id: 'a', nome: 'A', banca: 'FCC', data: '' }, { id: 'b', nome: 'B', banca: 'Cebraspe', data: '' }] }
    expect(contextoDoPrompt(dois, { materiaId: id, n: 1 })!.banca).toBeUndefined()
  })
})

describe('materiais no backup', () => {
  it('sobrevivem à ida e volta do documento salvo, por plano', async () => {
    const { desserializar, serializar } = await import('../planos')
    const { migrar } = await import('../../dados/migracao')
    const { e, id } = base()
    const com = add(e, { nome: 'Apostila', link: 'https://exemplo.com/x', materiaId: id, n: 1, retomada: 'p. 3' }).estado
    const volta = desserializar(JSON.parse(JSON.stringify(serializar({ atual: com, outros: [] }))), migrar)
    expect(volta.atual.materiais).toEqual(com.materiais)
  })
})
