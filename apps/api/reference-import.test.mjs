import assert from 'node:assert/strict';import{pathToFileURL}from'node:url';
const{parseReferenceLink,parseShoeChartText,registerAutoSizeChart}=await import(new URL('./auto-size-chart.mjs', import.meta.url));
assert.equal(parseReferenceLink('https://detail.tmall.com/item.htm?id=40354919194&spm=tracking&skuId=4877463072934，').sourceUrl,'https://detail.tmall.com/item.htm?id=40354919194&skuId=4877463072934');
for(const url of ['http://localhost:8787/?id=123456','https://evil.com/item.htm?id=123456','https://item.taobao.com.evil.com/?id=123456','https://item.taobao.com/?id=no','https://name:secret@item.taobao.com/?id=123456'])assert.throws(()=>parseReferenceLink(url));
assert.deepEqual(parseShoeChartText('欧码 38 39 40\n鞋内长(mm) 245 250 255'), [
  { sizeLabel: '38', footLengthCm: 24.5 },
  { sizeLabel: '39', footLengthCm: 25 },
  { sizeLabel: '40', footLengthCm: 25.5 },
]);
assert.deepEqual(parseShoeChartText('尺码 | 鞋 内 长 (cm)\n38 | 24.5\n39 | 25'), [
  { sizeLabel: '38', footLengthCm: 24.5 },
  { sizeLabel: '39', footLengthCm: 25 },
]);
assert.equal(parseShoeChartText('鞋码 38 39\n建议脚长(cm) 24 24.5'), null);
assert.equal(parseShoeChartText('鞋码 38 39\n鞋内长 24 24.5'), null);
const handlers=new Map();let external=0;const pool={query:async(sql)=>({rows:sql.includes('inspiration_cache')?[{data:{chart:{rows:[{sizeLabel:'XL',chestCm:112}]},cached:false}}]:[]})};
registerAutoSizeChart({pool,config:{justOneApiService:{getTaobaoItemDescription:async()=>{external++;throw Error('Should use cache');}}},route:(method,path,h)=>handlers.set(path,h)});
const result=await handlers.get('/fit-profile/import-reference-chart')({user:{id:'user'},body:{url:'https://item.taobao.com/item.htm?id=40354919194'},params:{}});
assert.equal(result.chart.rows[0].sizeLabel,'XL');assert.equal(result.cached,true);assert.equal(external,0);
await assert.rejects(handlers.get('/products/:id/auto-size-chart')({user:{id:'user'},params:{id:'40354919194'}}));
console.log('PASS link validation, tracking removal, direct reference import, owner cache reuse, existing product access guard');
