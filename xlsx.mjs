import {deflateRawSync,inflateRawSync} from 'node:zlib';
import {requireThat,dateOK} from './business.mjs';

const xmlHeader='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const sheetNs='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const docRel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const pkgRel='http://schemas.openxmlformats.org/package/2006/relationships';
const xesc=value=>String(value??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
const crcTable=Uint32Array.from({length:256},(_,byte)=>{
  for(let i=0;i<8;i++) byte=byte&1?0xedb88320^(byte>>>1):byte>>>1;
  return byte>>>0;
});
function crc32(buffer) {
  let result=0xffffffff;
  for(const n of buffer) result=crcTable[(result^n)&255]^(result>>>8);
  return (result^0xffffffff)>>>0;
}
export function zip(files) {
  const local=[],central=[];
  let offset=0,centralSize=0;
  for(const [key,value] of Object.entries(files)) {
    const name=Buffer.from(key),raw=Buffer.isBuffer(value)?value:Buffer.from(value),packed=deflateRawSync(raw);
    const crc=crc32(raw), file=Buffer.alloc(30),entry=Buffer.alloc(46);
    file.writeUInt32LE(0x04034b50);file.writeUInt16LE(20,4);file.writeUInt16LE(0x800,6);file.writeUInt16LE(8,8);
    file.writeUInt16LE(0x21,12);file.writeUInt32LE(crc,14);file.writeUInt32LE(packed.length,18);file.writeUInt32LE(raw.length,22);file.writeUInt16LE(name.length,26);
    entry.writeUInt32LE(0x02014b50);entry.writeUInt16LE(20,4);entry.writeUInt16LE(20,6);entry.writeUInt16LE(0x800,8);entry.writeUInt16LE(8,10);entry.writeUInt16LE(0x21,14);
    entry.writeUInt32LE(crc,16);entry.writeUInt32LE(packed.length,20);entry.writeUInt32LE(raw.length,24);entry.writeUInt16LE(name.length,28);entry.writeUInt32LE(offset,42);
    local.push(file,name,packed);central.push(entry,name);
    offset+=file.length+name.length+packed.length;centralSize+=entry.length+name.length;
  }
  const end=Buffer.alloc(22), count=central.length/2;
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(count,8);end.writeUInt16LE(count,10);end.writeUInt32LE(centralSize,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...local,...central,end]);
}
function fromZip(data) {
  let end=data.length-22;
  for(;end>=Math.max(0,data.length-65557);end--) {
    if(data.readUInt32LE(end)===0x06054b50&&end+22+data.readUInt16LE(end+20)===data.length) break;
  }
  requireThat(end>=0&&end+22<=data.length&&data.readUInt32LE(end)===0x06054b50,'请上传有效的 .xlsx 文件');
  const count=data.readUInt16LE(end+10),start=data.readUInt32LE(end+16);
  requireThat(data.readUInt16LE(end+4)===0&&data.readUInt16LE(end+6)===0&&count<=2000&&start<=end,'工作簿结构无效或不支持');
  const files=new Map();
  let pos=start,rawTotal=0;
  for(let i=0;i<count;i++) {
    requireThat(pos+46<=end&&data.readUInt32LE(pos)===0x02014b50,'工作簿目录不完整');
    const flags=data.readUInt16LE(pos+8),method=data.readUInt16LE(pos+10),crc=data.readUInt32LE(pos+16);
    const packed=data.readUInt32LE(pos+20),raw=data.readUInt32LE(pos+24),len=data.readUInt16LE(pos+28);
    const extra=data.readUInt16LE(pos+30),comment=data.readUInt16LE(pos+32),local=data.readUInt32LE(pos+42);
    requireThat(pos+46+len+extra+comment<=end&&local+30<=start&&data.readUInt32LE(local)===0x04034b50,'工作簿项目无效');
    const name=data.toString('utf8',pos+46,pos+46+len);
    pos+=46+len+extra+comment;
    if(!name.endsWith('.xml')&&!name.endsWith('.rels')) continue;
    const at=local+30+data.readUInt16LE(local+26)+data.readUInt16LE(local+28);
    rawTotal+=raw;
    requireThat(!(flags&1)&&(method===0||method===8)&&raw<=8*1024*1024&&rawTotal<=24*1024*1024&&at+packed<=start&&!files.has(name),'工作簿加密、过大或包含不支持的结构');
    const content=method===0?data.subarray(at,at+packed):inflateRawSync(data.subarray(at,at+packed),{maxOutputLength:Math.max(1,raw)});
    requireThat(content.length===raw&&crc32(content)===crc,'工作簿内容损坏');
    const xml=content.toString('utf8');
    requireThat(!/<!DOCTYPE|<!ENTITY/i.test(xml),'工作簿 XML 格式不支持');
    files.set(name,xml);
  }
  return files;
}
const types='http://schemas.openxmlformats.org/package/2006/content-types';
const mime='application/vnd.openxmlformats-officedocument.spreadsheetml.';
const Styles=xmlHeader+'<styleSheet xmlns="'+sheetNs+'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF8C1B25"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
function letter(index) {
  let key='';
  for(index++;index>0;index=Math.floor((index-1)/26)) key=String.fromCharCode(65+(index-1)%26)+key;
  return key;
}
export function workbook(sheets) {
  const files={};
  const rowsXml=[];
  const rel=[];
  const overrides=[];
  sheets.forEach(({name,rows,textColumns=[]},i)=>{
    const id=i+1;
    rowsXml.push('<sheet name="'+xesc(name)+'" sheetId="'+id+'" r:id="rId'+id+'"/>');
    rel.push('<Relationship Id="rId'+id+'" Type="'+docRel+'/worksheet" Target="worksheets/sheet'+id+'.xml"/>');
    overrides.push('<Override PartName="/xl/worksheets/sheet'+id+'.xml" ContentType="'+mime+'worksheet+xml"/>');
    const columns=rows[0]?.map((_,col)=>'<col min="'+(col+1)+'" max="'+(col+1)+'" width="'+(textColumns.includes(col)?24:23)+'" customWidth="1"'+(textColumns.includes(col)?' style="2"':'')+'/>').join('')||'';
    const data=rows.map((row,ri)=>'<row r="'+(ri+1)+'">'+row.map((cell,ci)=>{
      const address=letter(ci)+(ri+1), common='<c r="'+address+'"'+(ri===0?' s="1"':textColumns.includes(ci)?' s="2"':'');
      if(typeof cell==='number'&&!textColumns.includes(ci)&&Number.isFinite(cell)) return common+'><v>'+cell+'</v></c>';
      return common+' t="inlineStr"><is><t xml:space="preserve">'+xesc(cell)+'</t></is></c>';
    }).join('')+'</row>').join('');
    const filter=rows[0]?.length?'<autoFilter ref="A1:'+letter(rows[0].length-1)+Math.max(rows.length,1)+'"/>':'';
    files['xl/worksheets/sheet'+id+'.xml']=xmlHeader+'<worksheet xmlns="'+sheetNs+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+columns+'</cols><sheetData>'+data+'</sheetData>'+filter+'</worksheet>';
  });
  files['[Content_Types].xml']=xmlHeader+'<Types xmlns="'+types+'"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="'+mime+'sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="'+mime+'styles+xml"/>'+overrides.join('')+'</Types>';
  files['_rels/.rels']=xmlHeader+'<Relationships xmlns="'+pkgRel+'"><Relationship Id="rId1" Type="'+docRel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  files['xl/workbook.xml']=xmlHeader+'<workbook xmlns="'+sheetNs+'" xmlns:r="'+docRel+'"><bookViews><workbookView/></bookViews><sheets>'+rowsXml.join('')+'</sheets></workbook>';
  files['xl/_rels/workbook.xml.rels']=xmlHeader+'<Relationships xmlns="'+pkgRel+'">'+rel.join('')+'<Relationship Id="rIdStyles" Type="'+docRel+'/styles" Target="styles.xml"/></Relationships>';
  files['xl/styles.xml']=Styles;
  return zip(files);
}
const decode=s=>s.replace(/&(?:amp|lt|gt|quot|apos|#[0-9]{1,7}|#x[0-9a-f]{1,6});/gi,entity=>{
  const named={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}, key=entity.slice(1,-1);
  if(Object.hasOwn(named,key)) return named[key];
  const value=key.startsWith('#x')?parseInt(key.slice(2),16):parseInt(key.slice(1),10);
  return value>0&&value<=0x10ffff?String.fromCodePoint(value):'';
});
const attr=(s,key)=>decode(s.match(new RegExp('(?:^|\\s)'+key+'\\s*=\\s*(?:"([^"]*)"|\\x27([^\\x27]*)\\x27)'))?.slice(1).find(x=>x!==undefined)||'');
const readText=s=>[...s.matchAll(/<t\b[^>]*>([^<]*)<\/t\s*>/g)].map(m=>decode(m[1])).join('').replace(/_x([0-9A-Fa-f]{4})_/g,(_,n)=>String.fromCharCode(parseInt(n,16)));
export const importHeaders=['项目编号或活动名称','活动日期','志愿者姓名','志愿者编号','志愿服务时长（小时）'];
const headerSet=[
  ['项目编号或活动名称','活动名称或项目编号','项目编号','活动名称','所属项目'],
  ['活动日期','服务日期'],['志愿者姓名','姓名'],['志愿者编号','编号'],
  ['志愿服务时长（小时）','志愿服务时长','志愿服务时长(小时)','时长（小时）','时长']
];
function spreadsheetDate(cell,date1904) {
  if(!cell) return '';
  const text=cell.value.trim();
  if(dateOK(text)) return text;
  const simple=text.match(/^(\d{4})[./年\/-](\d{1,2})[./月\/-](\d{1,2})日?$/);
  if(simple) return [simple[1],simple[2].padStart(2,'0'),simple[3].padStart(2,'0')].join('-');
  if(cell.numeric&&/^\d+$/.test(text)&&Number(text)<150000) {
    const base=Date.parse(date1904?'1904-01-01':'1899-12-30');
    return new Date(base+Number(text)*86400000).toISOString().slice(0,10);
  }
  return text;
}
export function importWorkbook(buffer) {
  try {
    const files=fromZip(buffer),work=files.get('xl/workbook.xml')||'';
    const first=work.match(/<sheet(?=\s)[^>]+>/)?.[0]||'';
    const relId=attr(first,'r:id');
    const rels=files.get('xl/_rels/workbook.xml.rels')||'';
    const relation=[...rels.matchAll(/<Relationship(?=\s)[^>]+>/g)].find(m=>attr(m[0],'Id')===relId)?.[0]||'';
    const target=attr(relation,'Target');
    const path=target.startsWith('/')?target.slice(1):'xl/'+target;
    const sheet=files.get(path);
    requireThat(sheet&&/^xl\/worksheets\/[^/]+\.xml$/.test(path),'找不到第一个工作表');
    const shared=[...(files.get('xl/sharedStrings.xml')||'').matchAll(/<si\b[^>]*>([\s\S]*?)<\/si\s*>/g)].map(m=>readText(m[1]));
    const date1904=/date1904\s*=\s*["'](?:1|true)["']/.test(work);
    const rows=[];
    let headings;
    for(const row of sheet.matchAll(/<row\b([^>]*?)(?<!\/)>([\s\S]*?)<\/row\s*>/g)) {
      const cells=new Map(), line=Number(attr(row[1],'r'))||rows.length+2;
      for(const cell of row[2].matchAll(/<c\b([^>]*?)(?<!\/)>([\s\S]*?)<\/c\s*>/g)) {
        const [,attrs,valueXml]=cell;
        const index=attr(attrs,'r').match(/^[A-Z]{1,3}/)?.[0]||'';
        const type=attr(attrs,'t'),v=decode(valueXml.match(/<v\b[^>]*>([^<]*)<\/v\s*>/)?.[1]||'');
        const formula=/<f\b/.test(valueXml);
        const numeric=type==='n'||(!type&&v!=='');
        const value=type==='s'?shared[Number(v)]??'':type==='inlineStr'?readText(valueXml):v;
        if(index) cells.set(index,{value,numeric,formula});
      }
      if(![...cells.values()].some(c=>c.value.trim()||c.formula)) continue;
      if(!headings) {
        headings=headerSet.map(names=>[...cells].find(([,c])=>names.includes(c.value.trim()))?.[0]);
        requireThat(headings.every((column,index)=>index===3||column),'工作表缺少必填列，请使用标准模板');
        continue;
      }
      const [p,d,name,number,h]=headings.map(key=>cells.get(key)||{value:''});
      const import_error=[p,d,name,number,h].some(c=>c.formula)?'请将公式替换为文本或数值':
        number.numeric&&number.value.trim()?'志愿者编号须为 Excel 文本，避免丢失前导零或精度':'';
      rows.push({line,project:p.value,activity_date:spreadsheetDate(d,date1904),volunteer_name:name.value,volunteer_number:number.value,hours:h.value,import_error});
      requireThat(rows.length<=2000,'每个工作簿最多导入 2000 行');
    }
    requireThat(rows.length,'未找到可导入的记录');
    return rows;
  } catch(error) {
    if(error.status) throw error;
    requireThat(false,'无法读取工作簿，请另存为 .xlsx 后重试');
  }
}
