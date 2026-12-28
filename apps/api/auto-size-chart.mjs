import { recognizeTableCells } from './rapid-table.mjs';
import { mkdir } from 'node:fs/promises';
import { createWorker } from 'tesseract.js';
import sharp from 'sharp';
import { digest, one } from '../../packages/db/index.mjs';
import { fail, safeProductImageUrl } from '../../packages/domain/index.mjs';
import { parseSizeChart } from '../../packages/size/index.mjs';
const pending = new Map();
const lengthUnits = /毫米|厘米|公分|英寸|英吋|\bmm\b|\bcm\b|\binches?\b|\bin\b/gi;
const garmentHeaders = {
  chestCm: '胸围|胸宽|半胸围', waistCm: '腰围|腰宽|半腰围', hipCm: '臀围|臀宽|半臀围',
  shoulderCm: '肩宽|总肩宽|单肩长|单肩宽', lengthCm: '前中长|后中长|衣长|裤长|裙长|全长', sleeveCm: '袖长',
};
const unitOf = (value) => /毫米|mm/i.test(value) ? 'mm' : /英寸|英吋|^in/i.test(value) ? 'inch' : 'cm';

export function inferMerchantChart(text, rows) {
  const raw = text.normalize('NFKC');
  const units = [...new Set((raw.match(lengthUnits) ?? []).map(unitOf))];
  const declaredUnits = [...new Set([...raw.matchAll(/(?:单位|UNIT)\s*[:：]?\s*(毫米|厘米|公分|英寸|英吋|mm|cm|inch(?:es)?|in)/gi)].map(match => unitOf(match[1])))];
  const unit = declaredUnits.length === 1 ? declaredUnits[0] : units.length === 1 ? units[0] : 'cm';
  const fieldUnits = {}, fieldMethods = {}, ambiguousFields = [];
  const clauses = raw.split(/[\r\n。；;，,]+/).map(line => line.trim()).filter(Boolean);
  for (const [key, aliases] of Object.entries(garmentHeaders)) {
    if (!rows.some((row) => row[key] != null)) continue;
    const unitMatches = [...raw.matchAll(new RegExp('(?:' + aliases + ')\\s*\\(?(毫米|厘米|公分|英寸|英吋|mm|cm|inch(?:es)?|in)\\)?', 'gi'))];
    const localUnits = [...new Set(unitMatches.map(match => unitOf(match[1])))];
    if (localUnits.length === 1) fieldUnits[key] = localUnits[0];
    else if (localUnits.length > 1) fieldUnits[key] = 'unknown';

    if (['chestCm', 'waistCm', 'hipCm'].includes(key)) {
      const name = key === 'chestCm' ? '胸' : key === 'waistCm' ? '腰' : '臀';
      const scoped = clauses.filter(line => line.includes(name + '围') || line.includes(name + '宽'));
      const measurements = new Set();
      for (const line of scoped) {
        const body = new RegExp('(?:建议|适合|人体|净)' + name + '围|' + name + '围\\s*[(]?(?:人体|净围)').test(line);
        const full = new RegExp(name + '围\\s*[(]?(?:整圈|全围|整围)|(?:整圈|全围|整围)' + name + '围').test(line) ||
          /平铺.{0,16}(?:乘以?\s*2|[×xX*]\s*2|两倍|加倍)|绕.{0,8}(?:一圈|整圈)|测量.{0,8}(?:整圈|全围)/.test(line);
        const flat = new RegExp('半' + name + '围|' + name + '宽|' + name + '围\\s*[(]?(?:半围|平铺单面|单面宽|对折)').test(line) ||
          /平铺.{0,12}(?:单面|横向|横量|两端|宽度)|(?:腋下|腰头).{0,12}(?:直线|横量|平量)/.test(line);
        // A description that explicitly doubles a flat width defines a full circumference.
        if (body) measurements.add('body');
        if (full) measurements.add('full');
        else if (flat && !body) measurements.add('flat');
      }
      if (!measurements.size) {
        if (/全表.{0,8}(?:半围|单面宽)|围度.{0,6}(?:单面|半围)/.test(raw)) measurements.add('flat');
        if (/围度.{0,6}(?:整圈|全围|整围)/.test(raw)) measurements.add('full');
      }
      fieldMethods[key] = measurements.size === 1 ? [...measurements][0] : 'unknown';
      if (measurements.size > 1) ambiguousFields.push(key);
    } else if (key === 'shoulderCm') {
      const scoped = clauses.filter(line => /肩宽|单肩|肩长|肩点/.test(line)).join('\n');
      const single = /单肩(?:长|宽)|肩宽\s*[(]?单肩|领口.{0,12}(?:肩点|肩端)|颈点.{0,12}肩点/.test(scoped);
      const total = /总肩宽|肩宽\s*[(]?(?:总|两肩|左右肩)|左右肩点|两肩点|左肩.{0,12}右肩|两侧肩线/.test(scoped);
      fieldMethods[key] = single && !total ? 'single' : total && !single ? 'total' : 'unknown';
      if (single && total) ambiguousFields.push(key);
    } else fieldMethods[key] = 'length';
  }
  const measurementNotes = clauses.filter(line =>
    /肩宽|胸围|腰围|臀围|袖长|衣长|裤长/.test(line) && /测量|平铺|肩点|整圈|单肩|误差|量法/.test(line)
  ).slice(0, 4).map(line => line.slice(0, 160));
  return { unit, fieldUnits, fieldMethods, ...(ambiguousFields.length ? { ambiguousFields } : {}), ...(measurementNotes.length ? { measurementNotes } : {}) };
}
export function parseBodyGuidance(text) {
  const lines = text.normalize('NFKC').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const header = lines.find(line => /尺码|SIZE/i.test(line) && /身高/.test(line) && /体重/.test(line));
  if (!header) return null;
  const fields = [...header.matchAll(/身高|体重|衣长/g)].map(match => match[0]);
  if (new Set(fields).size !== fields.length) return null;
  const weightScale = /体重\s*[(（]?\s*斤/.test(header) ? 0.5 : 1;
  const rows = [];
  for (const line of lines.slice(lines.indexOf(header) + 1)) {
    const match = /^(XS|S|M|L|XL|XXL|XXXL|[2-6]XL)\s+(.+)$/i.exec(line);
    if (!match) continue;
    const tokens = [...match[2].matchAll(/(\d+(?:\.\d+)?)(?:\s*[-~～—至]\s*(\d+(?:\.\d+)?))?/g)];
    if (tokens.length !== fields.length) continue;
    const row = { sizeLabel: match[1].toUpperCase(), suggestedBody: {} };
    fields.forEach((field, i) => {
      const [, first, last] = tokens[i];
      const min = Number(first), max = Number(last ?? first);
      if (field === '身高' && last && min >= 80 && max <= 250 && min <= max) row.suggestedBody.heightCm = [min, max];
      if (field === '体重' && last && min * weightScale >= 25 && max * weightScale <= 250 && min <= max) row.suggestedBody.weightKg = [min * weightScale, max * weightScale];
      if (field === '衣长' && !last && min > 0 && min < 200) row.lengthCm = min;
    });
    if (row.suggestedBody.heightCm || row.suggestedBody.weightKg) rows.push(row);
  }
  return rows.length >= 2 && new Set(rows.map(row => row.sizeLabel)).size === rows.length ? rows : null;
}

export function mergeBodyGuidance(garmentRows, guidanceRows) {
  if (!garmentRows) return guidanceRows;
  if (!guidanceRows) return garmentRows;
  return garmentRows.map(row => {
    const guidance = guidanceRows.find(item => item.sizeLabel === row.sizeLabel);
    return guidance ? { ...row, suggestedBody: guidance.suggestedBody } : row;
  });
}

export function parseChartText(text) {
  const lines = text.split('\n').map(s=>s.trim()).filter(Boolean);
  const compact = s => s.replace(/\s+/g,'');
  const header=lines.map(compact).find(s=>/^SIZE/i.test(s));
  const labels=header?.replace(/^SIZE/i,'').match(/(?:[2-6]XL|XXXL|XXL|XL|XS|S|M|L)/g);
  if(!labels || labels.length<2 || new Set(labels).size!==labels.length)return null;
  const rows=labels.map(sizeLabel=>({sizeLabel}));
  const fields=Object.entries(garmentHeaders).map(([key, aliases]) => [new RegExp('^(?:' + aliases + ')'), key]);
  let count=0;
  for(const [name,key] of fields){
    const line=lines.find(s=>name.test(compact(s)));if(!line)continue;
    const vals=line.replace(/^[^0-9]+/,'').match(/\d+(?:\.\d+)?/g)?.map(Number);
    if(!vals || vals.length!==labels.length || vals.some(v=>v<=0||v>2500))continue;
    const comparable = vals.map(v => ['sleeveCm','lengthCm','shoulderCm'].includes(key) && v >= 300 ? v / 10 : v);
    if(comparable.some((v,i)=>i>0&&(v<comparable[i-1]||v-comparable[i-1]>200)))continue;
    vals.forEach((v,i)=>rows[i][key]=v);count++;
  }
  return count>=1?rows:null;
}
export function parseShoeChartText(text, { preserveRaw = false, guidance = false } = {}) {
  const lines = text.normalize('NFKC').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const sizeHeader = /^(?:欧码|中国码|尺码|鞋码|EU(?:\s*SIZE)?|SIZE)/i;
  const innerLength = guidance
    ? /^(?:建议脚长|适合脚长|推荐脚长|脚长|foot\s*length)\s*(?:\(\s*(毫米|厘米|mm|cm|inch|in)\s*\)|(毫米|厘米|mm|cm|inch|in))?/i
    : /^(?:鞋\s*内\s*长(?:度)?|(?:shoe\s+)?inner\s+length)\s*(?:\(\s*(毫米|厘米|mm|cm|inch|in)\s*\)|(毫米|厘米|mm|cm|inch|in))?/i;
  const sizeLabel = /^(?:\d{2}(?:\.5)?|(?:EU|US|UK)\s*\d{1,2}(?:\.5)?)$/i;
  const tokens = (line) => line.replace(/^[\s:：|]+|[\s|]+$/g, '').split(/[\s|\t]+/);
  const headerIndex = lines.findIndex((line) => sizeHeader.test(line));
  if (headerIndex < 0) return null;
  const headerRest = lines[headerIndex].replace(sizeHeader, '').replace(/^[\s:：|]+/, '');
  const inline = innerLength.exec(headerRest);
  const lengthLine = inline ? headerRest : lines.slice(headerIndex + 1).find((line) => innerLength.test(line));
  const lengthHeader = innerLength.exec(lengthLine ?? '');
  const unit = lengthHeader?.[1] ?? lengthHeader?.[2];
  if (!lengthHeader || !unit) return null;
  const divisor = /mm|毫米/i.test(unit) ? 10 : /^in/i.test(unit) ? 1 / 2.54 : 1;
  const input = [];
  if (inline) {
    if (headerRest.slice(lengthHeader[0].length).trim()) return null;
    for (const line of lines.slice(headerIndex + 1)) {
      const match = /^(\d{2}(?:\.5)?|(?:EU|US|UK)\s*\d{1,2}(?:\.5)?)\s*[|\s]\s*(\d+(?:\.\d+)?)$/i.exec(line.replace(/^\||\|$/g, '').trim());
      if (match) input.push({ size: match[1], foot_length: Number(match[2]) / divisor });
    }
  } else {
    const labels = tokens(headerRest);
    const values = tokens(lengthLine.slice(lengthHeader[0].length));
    if (labels.length !== values.length || labels.some((label) => !sizeLabel.test(label))) return null;
    labels.forEach((size, index) => {
      if (/^\d+(?:\.\d+)?$/.test(values[index])) {
        input.push({ size, foot_length: Number(values[index]) / divisor });
      }
    });
  }
  if (input.length < 2 || new Set(input.map((row) => row.size)).size !== input.length ||
    input.some((row, i) => row.foot_length <= 0 ||
      (i > 0 && (row.foot_length < input[i - 1].foot_length || row.foot_length - input[i - 1].foot_length > 3)))) return null;
  if (preserveRaw) return {
    unit: unitOf(unit),
    fieldMethods: { footLengthCm: guidance ? 'recommended_foot' : 'length' },
    rows: input.map((row) => ({ sizeLabel: row.size, footLengthCm: Number((row.foot_length * divisor).toFixed(3)) })),
  };
  const chart = parseSizeChart(input, { category: 'shoes', source: 'ocr_image' });
  return chart.available ? chart.rows.map((row) => ({
    sizeLabel: row.size,
    footLengthCm: row.measurements.foot_length.value_cm,
  })) : null;
}

export function parseRowChart(header, text) {
 const names = header.replace(/\s+/g, '');
 const map = { 下摆宽: null, 下摆: null };
 for (const [key, aliases] of Object.entries(garmentHeaders)) {
   for (const alias of aliases.split('|')) map[alias] = key;
 }
 const columns = [...names.matchAll(new RegExp(Object.keys(map).sort((a,b) => b.length-a.length).join('|'), 'g'))].map(m => map[m[0]]);
 if(columns.length < 1 || new Set(columns.filter(Boolean)).size !== columns.filter(Boolean).length) return null;
 const rows=[];
 for(const line of text.split('\n')) {
  const match=line.trim().match(/^(XS|S|M|L|XL|XXL|XXXL|[2-6]XL)\s+(.+)$/); if(!match)continue;
  const tail=match[2].replace(/^\d{3}\s*\/\s*\d{2,3}[A-C]?\s*/i,'').split(/建议/)[0];
  const numbers=tail.match(/\d+(?:\.\d+)?/g)?.map(Number);
  if(!numbers || numbers.length!==columns.length)continue;
  const row={sizeLabel:match[1]};
  numbers.forEach((v,i)=>{ const field=columns[i]; if(!field)return; if(v>0&&v<=2500)row[field]=v; });
  if(Object.keys(row).length>=2) rows.push(row);
 }
 for (const key of columns.filter(Boolean)) {
   let previous; for (const row of rows) { const raw=row[key]; if(raw==null)continue; const value=['sleeveCm','lengthCm','shoulderCm'].includes(key) && raw >= 300 ? raw / 10 : raw; if(previous!=null && (value < previous - 10 || value - previous > 200)) { delete row[key]; continue; } previous=value; }
 }
 return rows.length>=2 && new Set(rows.map(r=>r.sizeLabel)).size===rows.length ? rows : null;
}
async function readDarkHeader(image,worker){
 image=await sharp(image).resize({width:1800}).png().toBuffer();
 const {data,info}=await sharp(image).grayscale().raw().toBuffer({resolveWithObject:true});
 let first=-1,last=-1;
 for(let y=0;y<info.height*.5;y++){
  let count=0;for(let x=0;x<info.width;x++)if(data[y*info.width+x]<165)count++;
  if(count/info.width>.6){if(first<0)first=y;last=y;}
  else if(first>=0&&last-first>15)break;
 }
 if(first<0||last-first<15||last-first>info.height*.2)return null;
 const crop=await sharp(image).extract({left:0,top:first,width:info.width,height:last-first+1}).negate().normalize().extend({top:30,bottom:30,left:0,right:0,background:'white'}).png().toBuffer();
 await worker.setParameters({tessedit_pageseg_mode:'6'});
 const header=await worker.recognize(crop);
 if(!/肩\s*宽|胸\s*[围宽]|腰\s*[围宽]|臀\s*[围宽]|袖\s*长/.test(header.data.text))return null;
 const body=await worker.recognize(image);
 return {rows:parseRowChart(header.data.text,body.data.text),text:header.data.text+'\n'+body.data.text};
}
async function readImage(url){
 const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!response.ok||!/^image\/(jpeg|png|webp)/i.test(response.headers.get('content-type')??''))throw new Error('image');
 const reader=response.body.getReader(),chunks=[];let size=0;
 for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8*1024*1024){await reader.cancel();throw new Error('large');}chunks.push(Buffer.from(value));}
 return Buffer.concat(chunks);
}
export function parseReferenceLink(value) {
 if(typeof value !== 'string' || value.length > 2000) fail(400,'invalid_reference_url','请粘贴淘宝或天猫商品完整链接');
 let url;try { url=new URL(value.trim().replace(/[，。]+$/, '')); } catch { fail(400,'invalid_reference_url','链接格式无效，请复制商品详情页完整链接'); }
 if(url.protocol!=='https:' || !['item.taobao.com','detail.tmall.com','detail.tmall.hk'].includes(url.hostname) || url.username || url.password || url.port)
   fail(400,'invalid_reference_url','请使用淘宝或天猫商品详情页链接');
 const id=url.searchParams.get('id');if(!/^\d{5,20}$/.test(id??''))fail(400,'invalid_reference_url','链接缺少商品编号，请复制完整详情页链接');
 const source=new URL(url.origin+'/item.htm');source.searchParams.set('id',id);
 const sku=url.searchParams.get('skuId');if(/^\d{1,24}$/.test(sku??''))source.searchParams.set('skuId',sku);
 return {id,sourceUrl:source.href};
}
export function registerAutoSizeChart({route,pool,config}){
 const getChart=async(req, importing=false)=>{
  const id=req.params.id.replace(/^taobao:/,'');if(!/^\d{5,20}$/.test(id))fail(400,'invalid_product','商品编号无效');
  const owner=req.user.id;
  const permitted=await one(pool,"SELECT 1 FROM tool_calls WHERE owner_id=$1 AND name='search_products' AND result->'data' @> $2::jsonb LIMIT 1",[owner,JSON.stringify([{id}])]);
  const snapshot=permitted?true:await one(pool,"SELECT 1 FROM product_snapshots WHERE owner_id=$1 AND external_id=$2 LIMIT 1",[owner,id]);
  if(!snapshot && !importing)fail(404,'product_missing','请先搜索或选择该商品');
  const key=digest(['auto-size-ocr-v4',owner,id]);
  const cached=await one(pool,'SELECT data FROM inspiration_cache WHERE cache_key=$1 AND expires_at>now()',[key]);
  if(cached?.data && req.body?.refresh !== true) {
    const data = cached.data;
    if (data.raw_text && !data.chart.rows.some(row => row.footLengthCm != null)) {
      const metadata = inferMerchantChart(data.raw_text, data.chart.rows);
      return { ...data, chart: { ...data.chart, ...metadata }, cached: true };
    }
    return {...data,cached:true};
  }
  if(pending.has(key))return pending.get(key);
  if(pending.size)fail(429,'ocr_busy','正在识别尺码表，请稍后再试');
  const work=(async()=>{
   if(!config.justOneApiService)fail(503,'source_unconfigured','商品来源尚未配置');
   const payload=await config.justOneApiService.getTaobaoItemDescription({itemId:id},{ownerId:owner,scope:owner});
   const urls=[...new Set((payload.data?.detail_imgs??[]).map(safeProductImageUrl).filter(Boolean))].slice(0,80);
   if(!urls.length)fail(422,'size_chart_not_found','商品接口未提供详情图片');
   await mkdir('.local/ocr',{recursive:true});
   const worker=await createWorker(['eng','chi_sim'],1,{cachePath:'.local/ocr'});
   try{
    await worker.setParameters({tessedit_pageseg_mode:'3'});
    let garment = null, guidance = null, firstResultIndex = -1;
    for(const [index, source] of urls.entries()){
     if (firstResultIndex >= 0 && index > firstResultIndex + 8) break;
     try{
      const url=new URL(source);if(/^g\.search\d*\.alicdn\.com$/.test(url.hostname))url.hostname='img.alicdn.com';
      const bytes=await readImage(url);const meta=await sharp(bytes,{limitInputPixels:30000000}).metadata();
      if(meta.height/meta.width<0.2)continue;
      const image=await sharp(bytes).resize({width:1500,height:3000,fit:'inside',withoutEnlargement:true}).png().toBuffer();
      await worker.setParameters({tessedit_pageseg_mode:'3'});
      const {data}=await worker.recognize(image);
      let shoe = parseShoeChartText(data.text,{preserveRaw:true}) ?? parseShoeChartText(data.text,{preserveRaw:true,guidance:true});
      let bodyRows = parseBodyGuidance(data.text);
      let rows=shoe?.rows ?? parseChartText(data.text) ?? parseRowChart(data.text.split('\n').find(line => /尺码|SIZE/i.test(line)) ?? '', data.text);
      if(!rows && !bodyRows && /(?:cm|厘米|mm|毫米|inch|英寸)/i.test(data.text)) {
        const table=await readDarkHeader(image,worker);
        if(table?.rows){rows=table.rows;data.text=table.text;}
      }
      if(!rows && !bodyRows && /(?:cm|厘米|毫米|鞋\s*内\s*长|尺码|SIZE|^(?:XS|S|M|L|XL|XXL|XXXL|[2-6]XL)\s+\d)/im.test(data.text)) {
        await worker.setParameters({tessedit_pageseg_mode:'6'});
        const enlarged=await sharp(bytes).resize({width:1800,height:5000,fit:'inside'}).png().toBuffer();
        const body=await worker.recognize(enlarged);
        shoe=parseShoeChartText(body.data.text,{preserveRaw:true}) ?? parseShoeChartText(body.data.text,{preserveRaw:true,guidance:true});
        bodyRows = parseBodyGuidance(body.data.text);
        rows=shoe?.rows ?? parseChartText(body.data.text) ?? parseRowChart(body.data.text.split('\n').find(line => /尺码|SIZE/i.test(line)) ?? '', body.data.text);
        if(rows || bodyRows) data.text=body.data.text;
        else try { const table=await recognizeTableCells(bytes,body.data.text); if(table?.rows) { rows=table.rows;data.text=table.text+'\n'+body.data.text; } } catch (error) { console.warn('Supplementary size OCR unavailable:',error.code??'ocr_error'); }
      }
      if (!rows && !bodyRows) continue;
      if (firstResultIndex < 0) firstResultIndex = index;
      if (bodyRows && !guidance) guidance = { rows: bodyRows, text: data.text, source };
      if (rows && !garment && (!bodyRows || rows.some(row => row.chestCm != null || row.waistCm != null || row.hipCm != null || row.footLengthCm != null))) {
        garment = { rows, text: data.text, source, shoe };
      }
      if (shoe || (garment && guidance)) break;
     } catch {}
    }
    const selected = garment ?? guidance;
    if (selected) {
      const rows = garment?.shoe ? garment.rows : mergeBodyGuidance(garment?.rows, guidance?.rows);
      const metadata = garment?.shoe ? { unit: garment.shoe.unit, fieldMethods: garment.shoe.fieldMethods } : inferMerchantChart(selected.text, rows);
      const result = { chart: { productId: req.params.id, chartRev: 1, measurementMethod: 'mixed', source: 'ocr_image', sourceImageUrl: selected.source, rows, parsedAt: new Date().toISOString(), ...metadata },
        note: garment?.shoe ? '鞋履尺寸来自商家详情图识别，请对照原图核对。' : '已获取商家尺码表。', raw_text: selected.text, cached: false };
      await pool.query("INSERT INTO inspiration_cache(cache_key,data,expires_at) VALUES($1,$2,now()+interval '7 days') ON CONFLICT(cache_key) DO UPDATE SET data=excluded.data,expires_at=excluded.expires_at",[key,result]);
      return result;
    }
    fail(422,'size_chart_unreadable','详情图片中未识别到可靠尺码表，请查看商家原图');
   }finally{await worker.terminate();}
  })();pending.set(key,work);try{return await work;}finally{pending.delete(key);}
 };
 route('POST','/products/:id/auto-size-chart',req=>getChart(req));
 route('POST','/fit-profile/import-reference-chart',async req=>{
   const parsed=parseReferenceLink(req.body?.url);
   const result=await getChart({...req,params:{id:parsed.id}},true);
   return {...result,sourceUrl:parsed.sourceUrl,productId:parsed.id};
 });
}
