// Função da Vercel: classifica as questões de provas anteriores (ou a árvore do Tec)
// nos itens do edital, com o Claude. Precisa de ANTHROPIC_API_KEY nas variáveis
// de ambiente da Vercel. Só aceita quem está logado no app (token do Supabase) e,
// se EMAILS_PERMITIDOS estiver definida, só esses e-mails.
import Anthropic from '@anthropic-ai/sdk'
import { createClient } from '@supabase/supabase-js'
import { montarPrompt, type ItemIA, type TipoPrompt } from '../src/dominio/promptIA.js'

const MAX_MATERIAL = 600_000 // caracteres (~150 mil tokens)
const MAX_ITENS = 4000

const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json; charset=utf-8' } })

async function usuarioLogado(request: Request): Promise<string | null> {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  const url = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL
  const chave = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY
  if (!token || !url || !chave) return null
  const { data, error } = await createClient(url, chave).auth.getUser(token)
  if (error || !data.user) return null
  const permitidos = (process.env.EMAILS_PERMITIDOS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
  const email = (data.user.email ?? '').toLowerCase()
  if (permitidos.length && !permitidos.includes(email)) return null
  return email || data.user.id
}

export async function POST(request: Request): Promise<Response> {
  if (!process.env.ANTHROPIC_API_KEY) return json(503, { erro: 'A IA ainda não foi ligada: falta a chave ANTHROPIC_API_KEY na Vercel.' })
  if (!(await usuarioLogado(request))) return json(401, { erro: 'Entre com sua conta no app (tela Conta) para usar a IA.' })

  let corpo: { tipo?: TipoPrompt; banca?: string; itens?: ItemIA[]; material?: string }
  try {
    corpo = await request.json()
  } catch {
    return json(400, { erro: 'Pedido inválido.' })
  }
  if ((corpo.tipo as string) === 'equivalencias') return equivalencias(String(corpo.material ?? ''))
  const tipo: TipoPrompt = corpo.tipo === 'tec' ? 'tec' : 'provas'
  const itens = Array.isArray(corpo.itens) ? corpo.itens.slice(0, MAX_ITENS) : []
  const material = String(corpo.material ?? '').trim()
  if (!itens.length) return json(400, { erro: 'Sem itens do edital.' })
  if (material.length < 50) return json(400, { erro: 'O texto da prova está vazio. Se o PDF é escaneado (imagem), cole o texto.' })
  if (material.length > MAX_MATERIAL) return json(413, { erro: 'Material grande demais: mande uma prova por vez.' })

  return perguntar(
    'Você classifica questões de concursos públicos brasileiros nos itens do edital. Responda só no formato pedido, uma linha "código: quantidade" por item.',
    `${montarPrompt(itens.map((i) => ({ codigo: String(i.codigo).slice(0, 10), materia: String(i.materia).slice(0, 120), texto: String(i.texto).slice(0, 400) })), tipo, String(corpo.banca ?? '').slice(0, 60))}\n\n${tipo === 'provas' ? 'PROVAS' : 'ÁRVORE DO TEC'}:\n${material}`,
  )
}

/** Tópicos do Tec → itens do edital: o app já manda o pedido pronto (promptEquivalencias). */
function equivalencias(pedido: string): Promise<Response> {
  const texto = pedido.trim()
  if (texto.length < 50) return Promise.resolve(json(400, { erro: 'Sem tópicos para ligar.' }))
  if (texto.length > MAX_MATERIAL) return Promise.resolve(json(413, { erro: 'Tópicos demais de uma vez: ligue uma matéria por vez.' }))
  return perguntar('Você liga os assuntos da árvore do Tec Concursos aos itens equivalentes do edital. Responda só no formato pedido, uma linha "T1: número" por assunto.', texto)
}

async function perguntar(system: string, conteudo: string): Promise<Response> {
  const client = new Anthropic()
  const messages = [{ role: 'user' as const, content: conteudo }]
  // Primeiro com o fallback do servidor (beta); se a conta não aceitar o beta, de novo sem ele.
  const comFallback = () =>
    client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      output_config: { effort: 'medium' },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system,
      messages,
    })
  const simples = () => client.messages.create({ model: 'claude-opus-5-5', max_tokens: 16000, output_config: { effort: 'medium' }, system, messages })

  try {
    let resposta: Awaited<ReturnType<typeof simples>> | Awaited<ReturnType<typeof comFallback>>
    try {
      resposta = await comFallback()
    } catch (e) {
      if (!(e instanceof Anthropic.BadRequestError) || semSaldo(e)) throw e
      console.error('classificar: 400 com fallback, tentando sem:', mensagemDaApi(e))
      resposta = await simples()
    }
    if (resposta.stop_reason === 'refusal') return json(422, { erro: 'A IA recusou este material. Tente outro trecho ou use o prompt copiado.' })
    if (resposta.stop_reason === 'max_tokens') console.error('classificar: resposta cortada em max_tokens')
    const texto = resposta.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n')
    return json(200, { texto, uso: { entrada: resposta.usage.input_tokens, saida: resposta.usage.output_tokens } })
  } catch (e) {
    console.error('classificar:', e instanceof Anthropic.APIError ? `${e.status} ${mensagemDaApi(e)}` : e)
    if (e instanceof Anthropic.APIError && semSaldo(e))
      return json(402, { erro: 'A conta da Anthropic está sem créditos. Adicione saldo em platform.claude.com → Billing e tente de novo.' })
    if (e instanceof Anthropic.AuthenticationError) return json(503, { erro: 'A chave ANTHROPIC_API_KEY da Vercel não é válida.' })
    if (e instanceof Anthropic.PermissionDeniedError) return json(503, { erro: `A chave não tem acesso a este modelo: ${mensagemDaApi(e)}` })
    if (e instanceof Anthropic.RateLimitError) return json(429, { erro: 'Muitos pedidos seguidos. Espere um minuto e tente de novo.' })
    if (e instanceof Anthropic.BadRequestError) return json(400, { erro: `A IA recusou o pedido: ${mensagemDaApi(e)}` })
    if (e instanceof Anthropic.APIError) return json(502, { erro: `A IA respondeu com erro ${e.status}: ${mensagemDaApi(e)}` })
    return json(500, { erro: 'Não deu para falar com a IA. Tente de novo.' })
  }
}

/** Texto do erro que a API devolveu (ex.: "Your credit balance is too low…"). */
function mensagemDaApi(e: InstanceType<typeof Anthropic.APIError>): string {
  const corpo = e.error as { error?: { message?: string } } | undefined
  return (corpo?.error?.message ?? e.message ?? '').slice(0, 300)
}

const semSaldo = (e: InstanceType<typeof Anthropic.APIError>) => /credit balance|billing|purchase credits/i.test(mensagemDaApi(e))
