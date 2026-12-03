# O Buda Concurseiro

App de estudos para concursos (PWA) baseado na planilha do Método do Buda: estudo por **giro** (uma semana), metas **em minutos** por matéria (mínimo / ideal / máximo, repartidas pelo peso no edital e pela dificuldade), núcleo × cauda, caderno de erros e revisão com cota semanal.

Funciona no celular (instala pela tela inicial), no tablet e no computador. Os dados ficam salvos no aparelho e, com login Google, sincronizam pelo Supabase.

## Telas

Hoje, Giro, Registrar (Log de questões), Painel, Raio-X, Revisão, Caderno de erros (Erra × peso), Edital verticalizado, Importar edital (assistente em 5 passos), Histórico dos giros, Configuração (plano, matérias, provas, lembretes e "começar novo concurso") e Conta.

As regras ficam em `src/dominio/*.ts`, com testes que conferem os números com a planilha.

## Rodar

```bash
npm install
npm run dev      # http://localhost:5173
npm test
npm run build
```

## Ligar a nuvem (Supabase + Vercel)

1. Crie um projeto grátis em https://supabase.com (região São Paulo).
2. No **SQL Editor**, cole e rode `supabase/migrations/0001_estado_app.sql`.
3. **Login com Google**: no Google Cloud Console, crie um *OAuth Client ID* (tipo Web) com a URL de retorno que o Supabase mostra em **Authentication → Providers → Google**; cole o Client ID e o Secret ali e ative.
4. Na Vercel, importe este repositório (framework Vite) e coloque em **Environment Variables** `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (em **Project Settings → API** do Supabase). Faça o deploy.
5. Volte ao Supabase, em **Authentication → URL Configuration**, e coloque a URL da Vercel em *Site URL* e em *Redirect URLs*.
6. Abra o app, entre com o Google em **Conta** no computador e no celular.

Sem essas variáveis o app funciona, só que salva apenas no navegador. Para rodar local, copie `.env.example` para `.env.local` com as mesmas variáveis.

## Importar edital e IA das provas

Em **Edital → Importar ou revisar edital** (rota `/importar`): concurso → PDF do edital (lido no navegador com pdf.js; vira uma árvore editável `# Matéria` / item / `[0-5]`) → incidência (provas anteriores com IA, prompt para copiar na sua IA, ou árvore do Tec colada) → quadro de provas (questões e peso; reparte um bloco pela incidência) → prévia dos minutos do giro.

A classificação das provas com IA roda na função `api/classificar.ts` (Vercel), com o Claude. Para ligar:

1. Crie uma chave em https://platform.claude.com (Settings → API keys) e coloque créditos.
2. Na Vercel, em **Environment Variables**, adicione `ANTHROPIC_API_KEY` com a chave. Opcional: `EMAILS_PERMITIDOS` (e-mails separados por vírgula) para só você usar.
3. Faça um novo deploy. A função só atende quem está logado no app (token do Supabase).

Sem a chave, o resto do assistente funciona e o botão da IA explica o que falta; o prompt copiável continua grátis.

## Leitura do Tec

A skill que lê as estatísticas do Tec pelo Chrome, depois de gravar na planilha, abre o app numa aba do mesmo Chrome e chama:

```js
window.budaTec.situacao()   // { pronto, logado, sync, ultimaLeitura, registros }
window.budaTec.importar({
  lote: '2026-11-27T21:00',         // identifica a leitura; repetir não duplica
  leitura: '2026-11-27',
  questoes: [['Banco de Dados', 'Oracle', 6, 4]],      // matéria, tópico, resolvidas, acertos
  erros: { linhas: [['Banco de Dados', 'PostgreSQL', 8, 4, 3, 2]] }, // matéria, tópico, no caderno, refeitas acertos, refeitas erros, recorrentes
})
```

As questões entram no Log, o caderno de erros é trocado pela fotografia nova (em partes: `substituir: false` a partir da segunda, com lotes `x#1`, `x#2`...) e, com login, tudo sincroniza com o celular. O mesmo JSON pode ser colado à mão no fim da tela Erros.
