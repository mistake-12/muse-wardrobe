import test from 'node:test';import assert from'node:assert/strict';import{mergeTableCells}from'./rapid-table.mjs';
const cell=(text,x,y,score=.9)=>({text,x,y,h:10,score});
const headers=[cell('袖长',30,10),cell('前中长',60,10),cell('肩宽',90,10),cell('胸围',120,10)];
const cells=[...headers,cell('XL',0,30),cell('71.5',30,30),cell('70',60,30),cell('15.1',90,30),cell('62',120,30),cell('2XL',0,50),cell('73.2',30,50),cell('72',60,50),cell('15.7',90,50),cell('66',120,50)];
test('coordinate table restores columns and flags decimal disagreements without guessing',()=>{const rows=mergeTableCells(cells,'XL 71.5 70.0 151 62.0\n2XL 73.2 72.0 15.7 66.0');assert.equal(rows[0].chestCm,62);assert.equal(rows[0].shoulderCm,15.1);assert.deepEqual(rows[0].reviewFields,['shoulderCm']);assert.equal(rows[1].sleeveCm,73.2);});
test('ambiguous row labels never receive guessed size labels',()=>{assert.equal(mergeTableCells(cells,'M 71.5 70 15.1 62\n2XL 73.2 72 15.7 66'),null);assert.equal(mergeTableCells(cells,'XL 71.5 70 15.1 62'),null);});
test('unknown table headers are not assigned dimensions by position',()=>{assert.equal(mergeTableCells(cells.map(c=>headers.includes(c)?{...c,text:'未知'}:c),'XL 71.5 70 15.1 62\n2XL 73.2 72 15.7 66'),null);});
