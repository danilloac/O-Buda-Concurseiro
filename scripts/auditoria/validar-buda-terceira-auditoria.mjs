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

const {comIncidenciaVigente}=await import(d+'incidencia.ts');
const {backtestTemporal,incidenciaPrevista}=await import(d+'tendencia.ts');
const {criterioDoPlano}=await import(d+'incidencia.ts');
const {provasBancaDe}=await import(d+'importacao.ts');
const criterio=criterioDoPlano(e,provasBancaDe(e),hoje);
test('Incidência viva ignora a foto antiga quando há evidência elegível',()=>{const a=comIncidenciaVigente(e,hoje),c={...e,editalItens:e.editalItens.map(i=>({...i,incid:9999,pct:1}))},b=comIncidenciaVigente(c,hoje);const dif=a.editalItens.filter((i,k)=>i.incid!==b.editalItens[k].incid);assert.equal(dif.length,0);return a.editalItens.filter(i=>i.incid>0).length;});
test('Quando filtro exclui TODAS as provas, mapa não restaura incidência histórica antiga',()=>{const c={...e,criterioProvas:{...e.criterioProvas,filtro:{...e.criterioProvas.filtro,bancas:['BANCA-INEXISTENTE']}}};const a=analiseDaIncidencia(c,hoje),m=mapaDoEstado(c,hoje);assert.equal(a.escopo.provasNaConta,0);assert.equal(a.escopo.provasNaPrevisao,0);assert.equal(m.contadas,0,'Central usa 0 provas, mapa continua com '+m.contadas+' contagens ponderadas antigas');});
test('Desativar TODAS as provas não restaura a foto antiga',()=>{const c={...e,provasAnteriores:e.provasAnteriores.map(p=>({...p,ativa:false}))};const a=analiseDaIncidencia(c,hoje),m=mapaDoEstado(c,hoje);assert.equal(a.escopo.provasNaConta,0);assert.equal(m.contadas,0,'Central usa 0 provas, mapa continua com '+m.contadas+' contagens ponderadas antigas');});
test('Estimativas de plano sem quadro, todas preenchidas, não devem congelar a previsão',()=>{const c=structuredClone(e); c.quadros=undefined; const old=estruturaDaProva(c,hoje);const vals=new Map();for(const b of old.blocos){const ns=maioresRestos(b.questoes,b.materias.map(x=>x.questoes));b.materias.forEach((m,k)=>vals.set(m.materia.id,ns[k]));}c.materias=c.materias.map(m=>vals.has(m.id)?{...m,questoesProva:vals.get(m.id),questoesOrigem:'estimado'}:m);const a=estruturaDaProva(c,hoje);const b=estruturaDaProva({...c,criterioProvas:{...c.criterioProvas,filtro:{...c.criterioProvas.filtro,bancas:['BANCA-INEXISTENTE']}}},hoje);const qx=(x)=>[...x.materias.values()].map(m=>[m.materia.id,m.questoes]);assert.notDeepEqual(qx(a),qx(b),'Com total e TODAS as estimativas registradas, filtro vai de histórico a zero provas, mas números seguem idênticos: '+JSON.stringify(qx(a)));return [qx(a),qx(b)];});
test('Tendência de tópicos não é validada se erro é igual a zero',()=>{const p=e.provasAnteriores[0], n=Number(Object.keys(p.contagens)[0]); const ps=Array.from({length:10},(_,k)=>({...p,id:'const'+k,concurso:'const'+k,data:(2017+k)+'-01-01',total:60,anuladas:0,anuladasNasContagens:'sim',contagens:{[n]:10},semClassificacao:{ignoradas:50,ambiguas:0,foraEscopo:0},naoMapeadas:[],semNomeAceito:false,ativa:true}));const cc={...criterio,recencia:true,semelhanca:false,tendencia:'auto',filtro:{...criterio.filtro,bancas:[],cargos:[],orgaos:[],de:'',ate:''}};const b=backtestTemporal(ps,cc,[n],hoje);assert(b.calibrado);assert.equal(b.validado,false,JSON.stringify({testes:b.testes,mae:b.mae,validado:b.validado}));});
test('Cada matéria continua com a previsão de tópicos conservada e sem NaN em dados reais',()=>{const res=[];for(const c of ['TRT 4','TRT 8']){let map=mapaDoEstado(estadoDoConcurso(e,c,hoje),hoje);for(const m of map.materias){assert(Number.isFinite(m.pontos));if(m.topicos.length){assert(Math.abs(sum(m.topicos.map(t=>t.esperado??0))-(m.questoes??0))<1e-7,m.nome);}}res.push([c,map.totalQuestoes,map.contadas]);}return res;});
// Fixture hipotética e deliberadamente artificial para testar cobertura; não é uma classificação real nem deve ser importada.
test('Cenário sintético: completar a cobertura de uma prova atualiza elegibilidade sem tocar no log',()=>{const a=quadroResolvido(e,'TRT 4',hoje).blocos[0].dpq;const p=a.provas.find(p=>!p.usada);const c=structuredClone(e);const t=c.provasAnteriores.find(x=>x.id===p.id);const n=Object.keys(t.contagens)[0];const faltam=t.total-sum(Object.values(t.contagens));t.contagens[n]+=faltam;t.semNomeAceito=false;t.semClassificacao={ignoradas:0,ambiguas:0,foraEscopo:0};t.naoMapeadas=[];const b=quadroResolvido(c,'TRT 4',hoje).blocos[0].dpq;assert.equal(b.provasCompletas,a.provasCompletas+1);assert.deepEqual(c.log,e.log);return [a.provasCompletas,b.provasCompletas];});
test('Data anterior ao histórico não recupera incidência de provas futuras',()=>{const corte='2022-01-01';const a=analiseDaIncidencia(e,corte),m=mapaDoEstado(e,corte);assert.equal(a.escopo.provasNaConta,0);assert.equal(m.contadas,0,'Data '+corte+': Central usa 0 provas, mapa conserva '+m.contadas+' contagens ponderadas futuras');});
const {recalcular:recalcularProvas}=await import(d+'centralProvas.ts');
test('Fluxo de recálculo do domínio ao desativar todas as provas limpa a foto',()=>{const c=recalcularProvas(e,e.provasAnteriores.map(p=>({...p,ativa:false})),hoje);const a=analiseDaIncidencia(c,hoje),m=mapaDoEstado(c,hoje);assert.equal(a.escopo.provasNaConta,0);assert.equal(m.contadas,0);return [a.escopo.provasNaConta,m.contadas];});
for(const x of tests) console.log(x.status,x.nome,JSON.stringify(x.detail??null));
facts('tests',{pass:tests.filter(x=>x.status==='PASS').length,fail:tests.filter(x=>x.status==='FAIL').length});
process.exitCode=tests.some(t=>t.status==='FAIL')?1:0;
