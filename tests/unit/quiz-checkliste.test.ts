import test from 'node:test';
import assert from 'node:assert/strict';
import { items, kinds, scoreOf } from '../../src/app/satire-ironie-quiz/data';
import { groups, total } from '../../src/app/knigge-checkliste/data';

test('quiz items are unique, explained and use known answers',()=>{
  assert.equal(new Set(items.map(i=>i.text)).size,items.length);
  for(const i of items){assert.ok(kinds.includes(i.answer));assert.ok(i.why.length>30);}
  assert.equal(new Set(items.map(i=>i.answer)).size,3);
});
test('quiz score counts only correct answers',()=>{
  assert.equal(scoreOf(items.map(()=>null)),0);
  assert.equal(scoreOf(items.map(i=>i.answer)),items.length);
  assert.equal(scoreOf(items.map((i,n)=>n===0?kinds.find(k=>k!==i.answer)!:i.answer)),items.length-1);
});
test('checklist groups are non-empty with unique items and a matching total',()=>{
  const all=groups.flatMap(g=>g.items);
  assert.equal(all.length,total);
  assert.equal(new Set(all).size,all.length);
  for(const g of groups)assert.ok(g.items.length>=3);
});
