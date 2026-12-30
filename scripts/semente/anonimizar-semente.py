#!/usr/bin/env python3
"""Gera a semente FICTÍCIA de testes a partir de um log real (uso único, local; o log real nunca é commitado).
Mantém o formato e os totais (para os testes), embaralha com PRNG fixo os pares (resolvidas, acertos)
entre as linhas (com o tópico) entre as linhas da mesma matéria e semana. Saída determinística."""
import json, random, sys
src, edital, dst = sys.argv[1:4]
rng = random.Random(30122026)
log = json.load(open(src)); ed = json.load(open(edital))
# Embaralha os pares só dentro da mesma matéria e da mesma semana (mantém totais por matéria e por semana).
import datetime
def semana(d): return datetime.date.fromisoformat(d).isocalendar()[:2]
grupos = {}
for i, r in enumerate(log): grupos.setdefault((r[1], semana(r[0])), []).append(i)
pares = [None] * len(log)
for idx in grupos.values():
    ps = [(log[i][2], log[i][3], log[i][4]) for i in idx]; rng.shuffle(ps)
    for i, p in zip(idx, ps): pares[i] = p
out = []
for r, (topico, res, ac) in zip(log, pares):
    out.append([r[0], r[1], topico, res, ac])
json.dump(out, open(dst, 'w'), ensure_ascii=False, separators=(',', ':'))
