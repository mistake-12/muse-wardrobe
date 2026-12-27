import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';import{join}from'node:path';import{fileURLToPath}from'node:url';
const exec=promisify(execFile);
const fields={袖长:'sleeveCm',前中长:'lengthCm',衣长:'lengthCm',裤长:'lengthCm',肩宽:'shoulderCm',胸围:'chestCm',腰围:'waistCm',臀围:'hipCm',胸宽:'chestCm',半胸围:'chestCm',腰宽:'waistCm',半腰围:'waistCm',臀宽:'hipCm',半臀围:'hipCm',总肩宽:'shoulderCm',单肩长:'shoulderCm'};
export function mergeTableCells(cells,text){
 const clean=s=>s.replace(/\s/g,'');
 const headers=cells.filter(c=>fields[clean(c.text)]);
 if(headers.length<2)return null;
 const groups=[];
 for(const c of headers){let g=groups.find(g=>Math.abs(g[0].y-c.y)<Math.max(g[0].h,c.h));if(!g)groups.push(g=[]);g.push(c);}
 const header=groups.sort((a,b)=>b.length-a.length)[0].sort((a,b)=>a.x-b.x);
 if(header.length<2||new Set(header.map(c=>fields[clean(c.text)])).size!==header.length)return null;
 const height=header.reduce((s,c)=>s+c.h,0)/header.length;
 const numeric=cells.filter(c=>c.y>header[0].y+height*.7 && /^\d+(?:\.\d+)?$/.test(clean(c.text)));
 const bands=[];
 for(const c of numeric.sort((a,b)=>a.y-b.y)){let g=bands.find(g=>Math.abs(g[0].y-c.y)<height*.7);if(!g)bands.push(g=[]);g.push(c);}
 const dataBands=bands.filter(g=>g.filter(c=>header.some(h=>Math.abs(h.x-c.x)<height*1.6)).length>=2);
 const bodyLines=text.split('\n').map(l=>l.trim()).filter(l=>/^(?:XS|S|M|L|XL|XXL|XXXL|[2-6]XL)\s+\d/.test(l));
 const labels=bodyLines.map(l=>l.match(/^(XS|S|M|L|XL|XXL|XXXL|[2-6]XL)\b/)[1]);
 if(labels.length!==dataBands.length||labels.length<2||new Set(labels).size!==labels.length)return null;
 const rows=[];
 for(let i=0;i<dataBands.length;i++){
  const band=dataBands[i],y=band[0].y;
  const visible=cells.find(c=>Math.abs(c.y-y)<height*.7&&/^(?:XS|S|M|L|XL|XXL|XXXL|[2-6]XL)$/.test(clean(c.text)));
  if(visible && clean(visible.text)!==labels[i])return null;
  const row={sizeLabel:labels[i]}, reviewFields=[];
  const corroboration=(bodyLines[i].replace(/^(?:XS|S|M|L|XL|XXL|XXXL|[2-6]XL)\s+/,'').replace(/^\d{3}\s*\/\s*\d{2,3}[A-C]?\s*/,'').match(/\d+(?:\.\d+)?/g)??[]).map(Number);
  for(const h of header){
    const matches=band.filter(c=>Math.abs(c.x-h.x)<height*1.6).sort((a,b)=>Math.abs(a.x-h.x)-Math.abs(b.x-h.x));
    const cell=matches[0];if(!cell)continue;const value=Number(clean(cell.text)),key=fields[clean(h.text)];
    if(value<=0||value>2500)continue;
    row[key]=value;
    if(!corroboration.includes(value)||cell.score<.6||h.score<.6)reviewFields.push(key);
  }
  if(Object.keys(row).length<3)return null;
  if(reviewFields.length)row.reviewFields=reviewFields;
  rows.push(row);
 }
 return rows;
}
export async function recognizeTableCells(image,text){
 const dir=await mkdtemp(join(tmpdir(),'muse-ocr-'));
 try{
  const path=join(dir,'image.png');await writeFile(path,image);
  const{stdout}=await exec(process.env.SIZE_OCR_PYTHON||'python',[fileURLToPath(new URL('./rapid-cells.py',import.meta.url)),path],{windowsHide:true,timeout:45000,maxBuffer:2*1024*1024});
  const cells=JSON.parse(stdout);return {rows:mergeTableCells(cells,text),text:cells.map(c=>c.text).join(' ')};
 }finally{await rm(dir,{recursive:true,force:true});}
}
