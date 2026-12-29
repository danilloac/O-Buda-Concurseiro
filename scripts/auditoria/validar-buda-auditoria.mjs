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
const {definirQuestoesDaMateria}=await import(d+'quadroConcurso.ts');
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
test('DPQ fecha 40, maiores restos e proporcionalidade',()=>{const r=calcularDpq(input);assert.deepEqual(r.linhas.map(l=>l.inteiro),[10,9,8,13]);assert.equal(sum(r.linhas.map(l=>l.inteiro)),40);return r.linhas.map(l=>[l.id,round(l.esperado),l.inteiro]);});
test('Sem total, DPQ não inventa quantidade',()=>{let r=calcularDpq({...input,total:null});assert.equal(r.estado,'sem-total');assert(r.linhas.every(l=>l.inteiro===null&&l.esperado===null));return r.linhas.map(l=>[l.id,l.inteiro,round(l.participacao)]);});
test('Sem provas, divisão neutra fecha total',()=>{let r=calcularDpq({...input,provas:[],total:17});assert.deepEqual(r.linhas.map(l=>l.inteiro),[5,4,4,4]);assert(r.linhas.every(l=>l.origem==='provisorio'));return r.linhas.map(l=>l.inteiro);});
test('Fonte oficial fixa preservada',()=>{let r=calcularDpq({...input,fixas:{Dev:{valor:10,origem:'oficial'}},livres:materias.slice(1)});assert.equal(r.linhas[0].inteiro,10);assert.equal(sum(r.linhas.map(l=>l.inteiro)),40);return r.linhas.map(l=>l.inteiro);});
test('Conflito detectado no núcleo DPQ',()=>{let r=calcularDpq({...input,total:5,fixas:{Dev:{valor:10,origem:'oficial'}},livres:materias.slice(1)});assert.equal(r.estado,'conflito');return r.conflitos;});
test('Cadernos equivalentes não duplicam DPQ',()=>{let r=calcularDpq({...input,provas:[...hist,{...hist[0],id:'duplicata',exame:'2022'}]});assert.equal(r.provasCompletas,3);return r.provas.filter(x=>!x.usada).map(x=>x.motivo);});
test('Desativar prova a exclui do DPQ',()=>{let r=calcularDpq({...input,provas:hist.map((x,i)=>({...x,ativa:i!==0}))});assert.equal(r.provasCompletas,2);return r.provas[0].motivo;});
test('Prova futura deve ficar fora da previsão',()=>{let r=calcularDpq({...input,provas:[...hist,mk('futura','2027-06-01',[1,1,1,37])]});const futuro=r.provas.find(x=>x.id==='futura');assert.equal(futuro.usada,false,'prova de 2027 usada em 2026; recência='+futuro.recencia);});
test('Prova com 80% identificados e 20% aceitos sem item não é completa',()=>{let p=mk('parcial','2025-12-29',[4,4,4,4],{total:20,classificadas:16,aceitasSemItem:4});let r=calcularDpq({...input,provas:[p]});assert.equal(r.provasCompletas,0,'Aceitou 16/20 + 4 desconhecidas; confiança '+r.confianca);});
test('Prova com 80% e sem aceitação é excluída',()=>{let p=mk('parcial','2025-12-29',[4,4,4,4],{total:20,classificadas:16});let r=calcularDpq({...input,provas:[p]});assert.equal(r.provasCompletas,0);return r.provas[0].motivo;});
test('Matéria nova recebe expectativa >0',()=>{let r=calcularDpq({...input,parametros:{forcaDoPrior:1},provas:hist.map(x=>({...x,porMateria:{...x.porMateria,Segurança:0}}))});assert(r.linhas[3].esperado>0);return r.linhas[3];});
test('Distribuição de tópicos conserva massa fracionária',()=>{let r=distribuirNosTopicos(0.2786,[{n:1,incid:1},{n:2,incid:3}]);assert(Math.abs(sum(r.map(x=>x.esperado))-.2786)<1e-9);return r;});
test('Inteiros de tópico não devem inventar uma questão quando expectativa <0,5',()=>{let r=repartirInteiros([.25,.75],.2786);assert.equal(sum(r),0,'repartirInteiros recebeu total fracionário 0,2786 e devolveu '+JSON.stringify(r));});
test('Tendência crescente perfeita deve ser alta',()=>{let r=tendenciaDaSerie([1,2,3,4,5,6,7].map(ano=>({ano,share:ano/16,peso:1})));assert.equal(r.classe,'alta','reta perfeita devolveu '+JSON.stringify(r));});
// ATUALIZADO (expectativa obsoleta, confirmado pela segunda auditoria): ver docs/auditoria-2026-12-29-segunda.md.
test('TRT 8: estimados antigos não congelam (20/40 fecham) e conflito genuíno travado é detectado',()=>{let q=quadroResolvido(e,'TRT 8',hoje);assert.equal(q.conflitos.length,0);assert.deepEqual(q.blocos.map(b=>[b.total,b.somaTudo]),[[20,20],[40,40]]);const t=definirQuestoesDaMateria(e,'TRT 8','portugues',21,'manual',hoje+'T12:00:00.000Z');const c=quadroResolvido(t,'TRT 8',hoje);assert(c.conflitos.length>=1);return c.conflitos;});
// ATUALIZADO (expectativa obsoleta, confirmado pela segunda auditoria): ver docs/auditoria-2026-12-29-segunda.md.
test('Conflito genuíno do TRT 8 impede cálculo de nota prevista',()=>{const t=definirQuestoesDaMateria(e,'TRT 8','portugues',21,'manual',hoje+'T12:00:00.000Z');let r=notaDoConcurso(t,'TRT 8',hoje);assert.equal(r.leitura,'conflito');assert.equal(r.res.nota,null,'nota '+round(r.res.nota)+' calculada apesar de '+r.quadro.conflitos.length+' conflitos');});
test('TRT 4 fecha 60, mesmo total em nota e quadro',()=>{let r=notaDoConcurso(e,'TRT 4',hoje);assert.equal(sum(r.quadro.blocos.map(b=>b.somaTudo)),60);assert.equal(r.res.questoes,60);return r.quadro.blocos.map(x=>[x.nome,x.total,x.somaTudo]);});
test('Questões fracionárias são preservadas no estado que alimenta a nota',()=>{let q=quadroResolvido(e,'TRT 4',hoje);let m=q.blocos.flatMap(b=>b.materias).find(x=>x.materia.nome==='Inglês Técnico');let z=estruturaDaProva(estadoDoConcurso(e,'TRT 4',hoje),hoje).materias.get(m.materia.id);assert(Math.abs(m.esperado-z.questoes)<1e-9,'DPQ '+round(m.esperado)+' vira '+z.questoes+' na nota/prioridade');});
test('Sem total nem dados, estrutura usada pela nota preserva desconhecido',()=>{const clone={...e,materias:e.materias.map(m=>({...m,questoesProva:null})),notaSimulada:{...e.notaSimulada,blocos:{}}};let r=estruturaDaProva(clone,hoje);assert.equal(r.questoes,0,'estrutura inventou '+r.questoes+' questões a partir dos itens');});
test('Filtro explícito da banca é aplicado também à DPQ',()=>{let clean=structuredClone(e);clean.criterioProvas.filtro.bancas=['BANCA-INEXISTENTE'];let p=quadroResolvido(clean,'TRT 4',hoje).blocos[0].dpq;assert.equal(p.provasCompletas,0,'filtro sem prova, mas DPQ usou '+p.provasCompletas);});
test('Alvo completo distingue especialidades materialmente diferentes',()=>{const s=similaridadeDpq({banca:'FCC',orgao:'TRT 8',cargo:'Analista Judiciário TI',especialidade:'Infraestrutura'},{banca:'FCC',orgao:'TRT 8',cargo:'Analista Judiciário TI',especialidade:'Desenvolvimento'});assert(s.valor<1,'especialidades diferentes receberam '+s.valor);return s;});
test('Anulada não reduz contagem DPQ em ficha de 20 questões completas',()=>{const p={...raw.provasAnteriores[0],total:20,anuladas:1,anuladasNasContagens:'sim',contagens:{[raw.editalItens[0].n]:20},semClassificacao:{ignoradas:0,ambiguas:0,foraEscopo:0},semNomeAceito:false};let q=provasParaDpq({...e,provasAnteriores:[p]},'todos',hoje)[0];assert.equal(q.classificadas,20);return q.classificadas;});
test('Importar prova repetida não altera lista',()=>{let r=incorporarProva(e,e.provasAnteriores[0],{hoje});assert.equal(r.estado.provasAnteriores.length,e.provasAnteriores.length);assert(r.repetida);return r.impacto.resumo;});
test('Contagem acima do total recusada',()=>{let p={...e.provasAnteriores[0],id:'invalida',total:1};let r=incorporarProva(e,p,{hoje});assert(r.erro);return r.erro;});
// ATUALIZADO (expectativa obsoleta, confirmado pela segunda auditoria): ver docs/auditoria-2026-12-29-segunda.md.
test('Inativação de prova ELEGÍVEL muda imediatamente a composição sem alterar log',()=>{let antes=quadroResolvido(e,'TRT 4',hoje).blocos[0].dpq;const id=antes.provas.find(p=>p.usada).id;let r=ativarProva(e,id,false,hoje);let depois=quadroResolvido(r.estado,'TRT 4',hoje).blocos[0].dpq;assert.equal(depois.provasCompletas,antes.provasCompletas-1);assert.deepEqual(r.estado.log,e.log);return {antes:antes.provasCompletas,depois:depois.provasCompletas,impacto:r.impacto.resumo};});
test('Estatística pessoal não contamina previsão DPQ',()=>{let a=quadroResolvido(e,'TRT 4',hoje).blocos[0].dpq;let b=quadroResolvido({...e,log:[]},'TRT 4',hoje).blocos[0].dpq;assert.deepEqual(a.linhas,b.linhas);});
test('Backup de origem permanece sem mutação após migração e cenários',()=>{assert.deepEqual(raw,JSON.parse(fs.readFileSync(backup,'utf8')).dados);});
for(const t of tests) console.log(t.status+' '+t.nome+' '+ JSON.stringify(t.detail??null));
facts('tests',{pass:tests.filter(t=>t.status==='PASS').length,fail:tests.filter(t=>t.status==='FAIL').length});
facts('integridade', {provas:e.provasAnteriores.length,total:sum(e.provasAnteriores.map(p=>p.total)),classificadas:sum(e.provasAnteriores.map(p=>coberturaDaProva(p).classificadas)),aceitas:sum(e.provasAnteriores.map(p=>coberturaDaProva(p).aceitas)),pendentes:sum(e.provasAnteriores.map(p=>coberturaDaProva(p).pendentes)),abaixo90:e.provasAnteriores.filter(p=>coberturaDaProva(p).proporcao<.9).length,contagemLegadaAnulada:e.provasAnteriores.filter(p=>p.anuladas>0&&p.anuladasNasContagens!=='sim').map(p=>[p.concurso,p.anuladas,p.anuladasNasContagens]),log:e.log.length,sessoes:e.sessoes.length,recuperacoes:e.recuperacoes.length,simulados:e.simulados.length,captura:capturaDaIntervencao(e)});
for (const concurso of concursosDoPlano(e)){
 const r=notaDoConcurso(e,concurso,hoje);
 facts('concurso '+concurso,{nota:r.res.nota,cobertura:r.res.cobertura,leitura:r.leitura,motivos:r.motivoParcial,blocos:r.quadro.blocos.map(b=>({nome:b.nome,total:b.total,totalOrigem:b.totalOrigem,soma:b.somaTudo,dpq:b.dpq&&{estado:b.dpq.estado,n:b.dpq.provasCompletas,efetivas:b.dpq.provasEfetivas,tendencia:b.dpq.tendenciaAplicada,validacao:b.dpq.validacao&&{n:b.dpq.validacao.provasTestadas,modelos:b.dpq.validacao.modelos,escolhido:b.dpq.validacao.escolhido}}}))});
}
// Sensibilidade de cobertura e limpeza de estimativas (só simulação, em memória)
const clean=structuredClone(e);clean.provasAnteriores=clean.provasAnteriores.map(p=>({...p,semNomeAceito:false}));
for(const c of ['TRT 4','TRT 8']){
 const clone=structuredClone(clean);
 if(c==='TRT 8') for (const [id,v] of Object.entries(clone.quadros[c].materias)) if(v.origem==='estimado') delete clone.quadros[c].materias[id];
 const q=quadroResolvido(clone,c,hoje);
 facts('sensibilidade '+c,q.blocos.map(b=>({nome:b.nome,total:b.total,conflito:b.conflito,n:b.dpq?.provasCompletas,expectativas:b.materias.map(m=>[m.materia.nome,m.questoes,round(m.esperado??m.questoes)]),backtest:b.dpq?.validacao&&{n:b.dpq.validacao.provasTestadas,modelos:b.dpq.validacao.modelos}})));
}
const linhas=linhasDoGiro(e),pr=prioridadesDasMaterias(e,linhas,hoje),pl=planoDoDia(e,3,linhas,0,{erros:0,revisao:0},hoje,pontosPorHora(pr));
facts('prioridades',Array.from(pr).map(([id,p])=>[id,round(p.questoes),round(p.ganho),round(p.porHora),round(p.horas)]).sort((a,b)=>b[3]-a[3]));
facts('planoDia',{minutosTotais:pl.minutosTotais,erros:pl.erros,revisao:pl.revisao,ineditas:pl.ineditas,materias:pl.materias.map(x=>[x.materia.nome,x.minutos])});
facts('mapa', {questoes:mapaDoEstado(e,hoje).totalQuestoes, nota:calcularNota(e,hoje).nota, assuntos: Array.from(assuntosDoEstado(e,hoje).values()).flatMap(x=>x.assuntos).length});

process.exitCode = tests.some(t=>t.status==='FAIL') ? 1 : 0;
