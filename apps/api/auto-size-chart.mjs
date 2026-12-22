import { mkdir } from 'node:fs/promises';
import { createWorker } from 'tesseract.js';
import sharp from 'sharp';
import { digest, one } from '../../packages/db/index.mjs';
import { fail, safeProductImageUrl } from '../../packages/domain/index.mjs';
const pending = new Map();
export function parseChartText(text) {
  const lines = text.split('\n').map(s=>s.trim()).filter(Boolean);
  const compact = s => s.replace(/\s+/g,'');
  const header=lines.map(compact).find(s=>/^SIZE/i.test(s));
  const labels=header?.replace(/^SIZE/i,'').match(/(?:[2-6]XL|XXXL|XXL|XL|XS|S|M|L)/g);
  if(!labels || labels.length<2 || new Set(labels).size!==labels.length)return null;
  const rows=labels.map(sizeLabel=>({sizeLabel}));
  const fields=[['衣长','lengthCm'],['胸围','chestCm'],['袖长','sleeveCm'],['肩宽','shoulderCm'],['腰围','waistCm'],['臀围','hipCm']];
  let count=0;
  for(const [name,key] of fields){
    const line=lines.find(s=>compact(s).startsWith(name));if(!line)continue;
    const vals=line.replace(/^[^0-9]+/,'').match(/\d+(?:\.\d+)?/g)?.map(Number);
    if(!vals || vals.length!==labels.length || vals.some(v=>v<=0||v>250))continue;
    if(vals.some((v,i)=>i>0&&(v<vals[i-1]||v-vals[i-1]>20)))continue;
    vals.forEach((v,i)=>rows[i][key]=v);count++;
  }
  return count>=2?rows:null;
}
export function parseRowChart(header, text) {
 const names = header.replace(/\s+/g, '');
 const map = { '肩宽':'shoulderCm', '胸围':'chestCm', '衣长':'lengthCm', '袖长':'sleeveCm', '腰围':'waistCm', '臀围':'hipCm' };
 const columns = [...names.matchAll(/肩宽|胸围|衣长|袖长|腰围|臀围/g)].map(m => map[m[0]]);
 if(columns.length < 2 || new Set(columns).size !== columns.length) return null;
 const rows=[];
 for(const line of text.split('\n')) {
  const match=line.trim().match(/^(XS|S|M|L|XL|[2-6]XL)\s+(.+)$/); if(!match)continue;
  const tail=match[2].replace(/^\d{3}\s*\/\s*\d{2,3}[A-C]?\s*/i,'').split(/建议/)[0];
  const numbers=tail.match(/\d+(?:\.\d+)?/g)?.map(Number);
  if(!numbers || numbers.length!==columns.length)continue;
  const row={sizeLabel:match[1]};
  numbers.forEach((v,i)=>{ const field=columns[i]; const max=field==='shoulderCm'?90:field==='sleeveCm'?110:250; if(v>10&&v<=max)row[field]=v; });
  if(Object.keys(row).length>=3) rows.push(row);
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
 if(!/肩\s*宽|胸\s*围|袖\s*长/.test(header.data.text))return null;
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
export function registerAutoSizeChart({route,pool,config}){
 route('POST','/products/:id/auto-size-chart',async(req)=>{
  const id=req.params.id.replace(/^taobao:/,'');if(!/^\d{5,20}$/.test(id))fail(400,'invalid_product','商品编号无效');
  const owner=req.user.id;
  const permitted=await one(pool,"SELECT 1 FROM tool_calls WHERE owner_id=$1 AND name='search_products' AND result->'data' @> $2::jsonb LIMIT 1",[owner,JSON.stringify([{id}])]);
  const snapshot=permitted?true:await one(pool,"SELECT 1 FROM product_snapshots WHERE owner_id=$1 AND external_id=$2 LIMIT 1",[owner,id]);
  if(!snapshot)fail(404,'product_missing','请先搜索或选择该商品');
  const key=digest(['auto-size-ocr-v1',owner,id]);
  const cached=await one(pool,'SELECT data FROM inspiration_cache WHERE cache_key=$1 AND expires_at>now()',[key]);
  if(cached?.data)return {...cached.data,cached:true};
  if(pending.has(key))return pending.get(key);
  if(pending.size)fail(429,'ocr_busy','正在识别尺码表，请稍后再试');
  const work=(async()=>{
   if(!config.justOneApiService)fail(503,'source_unconfigured','商品来源尚未配置');
   const payload=await config.justOneApiService.getTaobaoItemDescription({itemId:id},{ownerId:owner,scope:owner});
   const urls=[...new Set((payload.data?.detail_imgs??[]).map(safeProductImageUrl).filter(Boolean))].slice(0,40);
   if(!urls.length)fail(422,'size_chart_not_found','商品接口未提供详情图片');
   await mkdir('.local/ocr',{recursive:true});
   const worker=await createWorker(['eng','chi_sim'],1,{cachePath:'.local/ocr'});
   try{
    await worker.setParameters({tessedit_pageseg_mode:'3'});
    for(const source of urls){
     try{
      const url=new URL(source);if(/^g\.search\d*\.alicdn\.com$/.test(url.hostname))url.hostname='img.alicdn.com';
      const bytes=await readImage(url);const meta=await sharp(bytes,{limitInputPixels:30000000}).metadata();
      if(meta.height/meta.width<0.35)continue;
      const image=await sharp(bytes).resize({width:1500,height:3000,fit:'inside',withoutEnlargement:true}).png().toBuffer();
      await worker.setParameters({tessedit_pageseg_mode:'3'});
      const {data}=await worker.recognize(image);let rows=/(?:cm|厘米)/i.test(data.text)?parseChartText(data.text):null;
      if(!rows && /(?:cm|厘米)/i.test(data.text)) {
        const table=await readDarkHeader(image,worker);
        if(table?.rows){rows=table.rows;data.text=table.text;}
      }
      if(!rows)continue;
      const result={chart:{productId:req.params.id,chartRev:1,unit:'cm',measurementMethod:'mixed',source:'ocr_image',sourceImageUrl:source,rows,parsedAt:new Date().toISOString()},
       note:'自动识别商家详情图。仅保留清晰可读的尺寸，缺失项未推断；围度量法请核对原图。',raw_text:data.text,cached:false};
      await pool.query("INSERT INTO inspiration_cache(cache_key,data,expires_at) VALUES($1,$2,now()+interval '7 days') ON CONFLICT(cache_key) DO UPDATE SET data=excluded.data,expires_at=excluded.expires_at",[key,result]);
      return result;
     }catch{}
    }
    fail(422,'size_chart_unreadable','详情图片中未识别到可靠尺码表，请查看商家原图');
   }finally{await worker.terminate();}
  })();pending.set(key,work);try{return await work;}finally{pending.delete(key);}
 });
}
