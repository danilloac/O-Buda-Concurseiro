// Cópia do script da segunda auditoria. Única alteração: mapaDoEstado(estado, hoje) agora exige a data de referência (achado P1.4).
// Auditoria independente do snapshot a3e507f; Node >=24. Sem rede, sem escrita no backup.
// Os testes de dados reais são específicos do backup de 29/12/2026. FAIL indica divergência do comportamento desejado.
import {registerHooks} from 'node:module';
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
registerHooks({resolve(specifier,context,nextResolve){
 if(specifier.startsWith('.')&&context.parentURL){
  const u=new URL(specifier,context.parentURL);
  if(u.protocol==='file:') for(const ext of ['.ts','.tsx','.js','/index.ts']) {
   const p=fileURLToPath(u)+ext;if(existsSync(p))return nextResolve(u.href+ext,context);
  }
 }
 if(specifier.endsWith('.json'))return nextResolve(specifier,{...context,importAttributes:{type:'json'}});
 return nextResolve(specifier,context);
},load(url,context,nextLoad){return nextLoad(url,url.endsWith('.json')?{...context,importAttributes:{type:'json'}}:context)}});

import assert from 'node:assert/strict';
import fs from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const [root, backup, dataReferencia = '2026-12-29'] = process.argv.slice(2);
if (!root || !backup) {
  console.error('Uso: node --experimental-strip-types validar-buda-auditoria.mjs <diretorio-do-codigo> <backup.json> [AAAA-MM-DD]');
  process.exit(2);
}
const d=pathToFileURL(resolve(root,'src/dominio')+'/').href;
const {calcularDpq,backtestDpq,tendenciaDaSerie,maioresRestos,distribuirNosTopicos,similaridadeDpq,PARAMETROS_DPQ}=await import(d+'dpq.ts');
const {quadroResolvido,notaDoConcurso,estadoDoConcurso,concursosDoPlano}=await import(d+'quadroConcurso.ts');
const {estruturaDaProva,calcularNota}=await import(d+'notaSimulada.ts');
const {provasParaDpq}=await import(d+'dpqProvas.ts');
const {capturaDaIntervencao}=await import(d+'ganhoProvavel.ts');
const {prioridadesDasMaterias,pontosPorHora}=await import(d+'dominioMateria.ts');
const {linhasDoGiro,planoDoDia}=await import(d+'giro.ts');
const {assuntosDoEstado}=await import(d+'dominioAssunto.ts');
const {mapaDoEstado,repartirInteiros}=await import(d+'mapaPontos.ts');
const {partesDosItens,analiseDaIncidencia}=await import(d+'incidencia.ts');
const {incorporarProva,ativarProva}=await import(d+'centralProvas.ts');
const {coberturaDaProva,situacaoDaClassificacao}=await import(d+'validacaoProva.ts');
const {migrar}=await import(pathToFileURL(resolve(root,'src/dados/migracao.ts')).href);
const raw=JSON.parse(fs.readFileSync(backup,'utf8')).dados;
const e=migrar(structuredClone(raw));
const hoje=dataReferencia;
const sum=a=>a.reduce((s,x)=>s+x,0),round=n=>Math.round(n*1e4)/1e4;
const target={banca:'FCC',orgao:'TRT 8',cargo:'Analista Judiciário TI'};
const materias=['Dev','Redes','Banco','Segurança'].map(id=>({id,nome:id}));
const mk=(id,date,qs,opts={})=>({id,rotulo:id,data:date,...target,total:sum(qs),classificadas:sum(qs),foraEscopo:0,porMateria:Object.fromEntries(materias.map((m,i)=>[m.id,qs[i]])),...opts});
const hist=[mk('2022','2022-12-29',[16,12,8,4]),mk('2024','2024-12-29',[15,10,10,15]),mk('2026','2026-12-29',[8,8,8,16])];
const input={alvo:target,hoje,total:40,fixas:{},livres:materias,materias,provas:hist,parametros:{forcaDoPrior:0}};
const tests=[];
function test(nome,fn){try{let detail=fn();tests.push({nome,status:'PASS',detail});}catch(err){tests.push({nome,status:'FAIL',detail:err.message});}}
function facts(label,data){console.log('FACT '+label+' '+JSON.stringify(data));}

const {provasParaReclassificar,parametrosDoCriterio}=await import(d+'dpqProvas.ts');
const {definirQuestoesDaMateria}=await import(d+'quadroConcurso.ts');
const {mapaDePontos}=await import(d+'mapaPontos.ts');
const {pesosNaProva}=await import(d+'dominioMateria.ts');
const {incidenciaDasProvas}=await import(d+'provasAnteriores.ts');
const q8=quadroResolvido(e,'TRT 8',hoje);
const q4=quadroResolvido(e,'TRT 4',hoje);
test('Diagnóstico atualizado: estimados antigos do TRT8 não congelam e 20/40 fecham',()=>{
 assert.equal(q8.conflitos.length,0);assert.deepEqual(q8.blocos.map(b=>[b.total,b.somaTudo]),[[20,20],[40,40]]);
 assert.equal(notaDoConcurso(e,'TRT 8',hoje).leitura,'parcial');
 assert(e.quadros['TRT 8'].materias.portugues.origem==='estimado');return notaDoConcurso(e,'TRT 8',hoje).res.nota;
});
const travado=definirQuestoesDaMateria(e,'TRT 8','portugues',21,'manual',hoje+'T12:00:00.000Z');
test('Conflito genuíno travado bloqueia a nota',()=>{const n=notaDoConcurso(travado,'TRT 8',hoje);assert.equal(n.leitura,'conflito');assert.equal(n.res.nota,null);return n.quadro.conflitos;});
test('Desativar uma prova efetivamente elegível muda 9 para 8 e não altera log',()=>{const a=q4.blocos[0].dpq;const id=a.provas.find(p=>p.usada).id; const b=ativarProva(e,id,false,hoje);const qq=quadroResolvido(b.estado,'TRT 4',hoje).blocos[0].dpq;assert.equal(qq.provasCompletas,a.provasCompletas-1);assert.deepEqual(b.estado.log,e.log);return [a.provasCompletas,qq.provasCompletas];});
test('Desativar uma prova já excluída não altera a composição nem log',()=>{const a=q4.blocos[0].dpq;const id=a.provas.find(p=>!p.usada).id;const b=ativarProva(e,id,false,hoje);assert.deepEqual(quadroResolvido(b.estado,'TRT 4',hoje).blocos[0].dpq.linhas,a.linhas);assert.deepEqual(b.estado.log,e.log);});
test('Reclassificação: lista real prioriza as seis provas de menor cobertura',()=>{const rows=provasParaReclassificar(e,'todos',hoje);assert.equal(rows.length,6);assert.equal(sum(rows.map(r=>r.desconhecidas)),54);return rows.map(r=>[r.prova.concurso,r.desconhecidas,round(r.coberturaReal)]);});
test('Todas as expectativas TRT4/8 fecham os totais e inteiros dos tópicos somam 60',()=>{let out=[];for(const c of ['TRT 4','TRT 8']){const q=quadroResolvido(e,c,hoje);const m=mapaDoEstado(estadoDoConcurso(e,c,hoje),hoje);assert(Math.abs(m.totalQuestoes-60)<1e-8);const n=sum(m.materias.flatMap(x=>x.topicos).map(t=>t.previstas??0));assert.equal(n,60);out.push([c,m.totalQuestoes,n]);}return out;});
test('Mapa não divulga pontos de bloco em conflito',()=>{const st=estadoDoConcurso(travado,'TRT 8',hoje);const m=mapaDoEstado(st,hoje);const row=m.materias.find(x=>x.nome==='Português');assert.equal(row.pontos,0,'Mapa ainda atribui '+row.pontos+' pontos a Português (21 travadas para bloco de 20)');});
test('Mapa sem total diferencia desconhecido e zero, e não declara quadro completo',()=>{const v={...e,materias:e.materias.map(m=>({...m,questoesProva:null})),notaSimulada:{...e.notaSimulada,blocos:{}}};const m=mapaDoEstado(v,hoje);assert.equal(m.quadroCompleto,false,'sem nenhum total, quadroCompleto='+m.quadroCompleto+'; matérias com zero='+m.materias.filter(x=>x.questoes===0).length);});
test('Assistente sem estrutura não fabrica pontos pelos itens',()=>{const m=mapaDePontos([{nome:'A',bloco:'G',questoes:null,peso:1,itens:[{texto:'X',nivel:1,incid:0,relev:null},{texto:'Y',nivel:1,incid:0,relev:null}]}]);assert.equal(m.totalPontos,0,'Com zero questões conhecidas, o mapa de importação mostra '+m.totalPontos+' pontos');});
test('Backtest identifica corretamente o modelo realmente aplicado',()=>{const x=q4.blocos[0].dpq;assert.equal(x.validacao.escolhido,'ponderado','escolhido='+x.validacao.escolhido+'; '+x.validacao.motivo);});
test('Tendência não é elegível se nenhum modelo melhora erro zero',()=>{const ps=Array.from({length:10},(_,k)=>mk('const'+k,(2017+k)+'-01-01',[10,10,10,10]));const b=backtestDpq({...input,provas:ps});assert.equal(b.tendenciaElegivel,false,JSON.stringify({n:b.provasTestadas,modelos:b.modelos,escolhido:b.escolhido,elegivel:b.tendenciaElegivel}));});
test('Recência desligada no critério deixa todos os pesos de recência em 1',()=>{const clone={...e,criterioProvas:{...e.criterioProvas,recencia:false}};const a=quadroResolvido(clone,'TRT 4',hoje).blocos[0].dpq.provas.filter(p=>p.usada);assert(a.every(p=>p.recencia===1),'recência=false, valores '+JSON.stringify(a.map(p=>round(p.recencia))));});
// Expectativa original: provasNaConta === provasCompletas (15 === 9). O próprio relatório (P1.8) diz que a diferença pode ser legítima:
// o que se exige é que a tela explique os dois universos. Verificação adaptada: os dois universos declarados, com motivo e frase pronta.
test('Universo de composição e de previsão por tópico é explicitamente consistente',()=>{const a=analiseDaIncidencia(e,hoje);const n=q4.blocos[0].dpq.provasCompletas;assert.equal(a.escopo.provasNaPrevisao,n,'previsão declara '+a.escopo.provasNaPrevisao+' provas; DPQ usa '+n);assert(a.escopo.provasNaConta>=a.escopo.provasNaPrevisao);assert.equal(a.escopo.provasForaDaPrevisao.length,a.escopo.provasNaConta-a.escopo.provasNaPrevisao);assert(a.escopo.provasForaDaPrevisao.every(f=>/cobertura real|fora do universo|desativada|posterior|equivalente/.test(f.motivo)));assert(a.escopo.explicacao.length>40);return {observada:a.escopo.provasNaConta,previsao:a.escopo.provasNaPrevisao,fora:a.escopo.provasForaDaPrevisao.length};});
test('Data de referência respeitada pela nota para plano com matérias abertas',()=>{const clone={...e,materias:e.materias.map(m=>({...m,questoesProva:null})),quadros:undefined};const c='2022-01-01';const struct=estruturaDaProva(clone,c);const n=calcularNota(clone,c);const m=clone.materias[0];const a=struct.materias.get(m.id).questoes;const b=n.blocos.flatMap(b=>b.linhas).find(l=>l.materia.id===m.id).questoes;assert(Math.abs(a-b)<1e-8,'mesma data '+c+': estrutura '+a+' versus nota '+b);});
test('Sem total por concurso, expectativa desconhecida não vira número zero',()=>{const c=structuredClone(e); c.materias=c.materias.map(m=>({...m,questoesProva:null})); c.notaSimulada={...c.notaSimulada,blocos:{}}; c.quadros['TRT 8']={...c.quadros['TRT 8'],materias:{},regras:{...c.quadros['TRT 8'].regras,blocos:{}}}; const q=quadroResolvido(c,'TRT 8',hoje);const x=estadoDoConcurso(c,'TRT 8',hoje).materias;assert(q.blocos.every(b=>b.total===null));assert(x.every(m=>m.questoesProva===null),'Quadro sem totais: '+x.filter(m=>m.questoesProva===0).length+' matérias viraram zero, apesar de desconhecidas');});
test('Bloco inconsistente não contribui para o peso de nota/ganho',()=>{const x=pesosNaProva(estadoDoConcurso(travado,'TRT 8',hoje),hoje).get('portugues');assert.equal(x.indisponivel,'conflito');return x;});
for(const x of tests) console.log(x.status,x.nome,JSON.stringify(x.detail??null));
facts('tests',{pass:tests.filter(x=>x.status==='PASS').length,fail:tests.filter(x=>x.status==='FAIL').length});
process.exitCode = tests.some(t=>t.status==='FAIL') ? 1 : 0;
