"use strict";

// IUGen clipboard shapes adapted from Khoa-bit/IUGen2 (MIT), commit
// 4b8834c15eb5ad239ded75204d6e71445a92aa5f, lib/classInput.ts.
// See app/iugen-parse.LICENSE.txt for the original notice. Local text only, no I/O.

const COURSE = /^[A-Z]{2,5}\d{3,4}[A-Z]{0,3}$/;
const GROUP = /^\d{1,2}$/;
const WEEK = ["Hai","Ba","Tư","Năm","Sáu","Bảy","Nhật"];
const DAY_ALIASES = [
 ["hai","mon","monday"],["ba","tue","tues","tuesday"],["tu","wed","wednesday"],
 ["nam","thu","thurs","thursday"],["sau","fri","friday"],["bay","sat","saturday"],
 ["nhat","cn","chu nhat","sun","sunday"],
];
const MAX_INPUT=1_500_000, MAX_ROWS=6000, MAX_ERRORS=50;
const clean = s => String(s ?? "").normalize("NFC").replace(/[\u00a0\u202f]/g," ").trim();
const fold = s => clean(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/g,"d");
const isCourse = s => COURSE.test(clean(s).toUpperCase());
const isGroup = s => GROUP.test(clean(s));
const group = s => clean(s).padStart(2,"0");
const items = s => clean(s).replace(/^"|"$/g,"").split(/___|\n+| {3,}/u).map(clean);
const blank = s => !s || /^[*-]+$/u.test(s);
const validNumber = x => /^\d{1,2}$/u.test(x) && Number(x)>0 && Number(x)<=16;

function day(s, numeric=false){
 const f=fold(s).replace(/^thu\s+/, "").replace(/^t(?=[2-8]$)/,"");
 if(numeric&&/^[2-8]$/.test(f))return WEEK[Number(f)-2];
 const i=DAY_ALIASES.findIndex(x=>x.includes(f));
 return i<0?null:WEEK[i];
}
function makeSchedule(dayCell,startCell,lengthCell,roomCell,lecturerCell,numericDays=false){
 const d=items(dayCell), p=items(startCell), n=items(lengthCell);
 if(d.length!==p.length||p.length!==n.length)throw Error("Số thứ, tiết và số tiết không khớp.");
 const rooms=items(roomCell).filter(x=>!blank(x)), lecturers=items(lecturerCell).filter(x=>!blank(x));
 const sessions=d.map((x,i)=>{
  const weekday=day(x,numericDays);
  if(!weekday||!validNumber(p[i])||!validNumber(n[i])||Number(p[i])+Number(n[i])>17)
   throw Error("Thứ, tiết bắt đầu hoặc số tiết không hợp lệ.");
  return [weekday,Number(p[i]),Number(n[i])];
 });
 return {sessions,rooms,lecturers};
}
function tsv(text){
 const rows=[];let cells=[],value="",quoted=false,afterQuote=false;
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(quoted){
   if(c==='"'&&text[i+1]==='"'){value+='"';i++;}
   else if(c==='"'){quoted=false;afterQuote=true;}
   else value+=c;
  }else if(c==='"'&&!value.trim()&&!afterQuote){quoted=true;value="";}
  else if(c==="\t"||c==="\n"){
   cells.push(clean(value));value="";afterQuote=false;
   if(c==="\n"){if(cells.some(Boolean))rows.push(cells);cells=[];}
  }else if(!afterQuote||!/\s/u.test(c))value+=c;
 }
 if(quoted)throw Error("Ô đặt trong dấu nháy chưa đóng.");
 cells.push(clean(value));if(cells.some(Boolean))rows.push(cells);
 return rows;
}
function recordStart(c,i){
 return isCourse(c[i])&&((isCourse(c[i+1])&&c[i+2]&&isGroup(c[i+3]))||
    (!isCourse(c[i+1])&&c[i+1]&&isGroup(c[i+2])));
}
function splitMerged(rows){
 const out=[];
 for(const c of rows){
  let at=0;
  for(let i=1;i<c.length-2;i++){
   let prefix=null;
   if(!recordStart(c,i)){
    const m=/^(.*?)\s+([A-Z]{2,5}\d{3,4}[A-Z]{0,3})$/u.exec(c[i]);
    if(!m||!m[1]||!isCourse(c[i+1])||!c[i+2]||!isGroup(c[i+3]))continue;
    prefix=m[1];c[i]=m[2];
   }
   if(i===at+1&&isCourse(c[at]))continue;
   const chunk=c.slice(at,i);
   if(prefix!==null)chunk.push(prefix);
   if(chunk.some(Boolean))out.push(chunk);
   at=i;
  }
  if(c.slice(at).some(Boolean))out.push(c.slice(at));
 }
 return out;
}
const normalizedHeader=s=>fold(s).replace(/[^a-z0-9]/g,"");
function getHeader(c){
 const names=c.map(normalizedHeader);
 const find=(...candidates)=>names.findIndex(x=>candidates.includes(x));
 const h={
  code:find("mamh","mh","mamon","monhoc","courseid"),name:find("tenmh","tenmon","tenmonhoc","coursename"),
  group:find("nmh","nhom","nhommh","nhomlop"),lab:find("tth","toth","to","tothuchanh"),
  day:find("thu","ngaytrongtuan"),start:find("tiet","tietbd","tietbatdau"),
  length:find("st","sotiet"),room:find("phong","phonghoc","room"),
  teacher:find("giangvien","gv","lecturer"),classCode:find("lop","malop"),capacity:find("siso","sl","ss"),
  cl:find("cl","conlai"),
 };
 return h.code>=0&&h.group>=0&&h.day>=0&&h.start>=0&&h.length>=0?h:null;
}
function asClass(c,idx,options={}){
 const o=options, number=idx+2;
 const name=clean(c[o.name??idx+1]), code=clean(c[idx]).toUpperCase();
 const groupCell=clean(c[o.group??number]), tthCell=clean(c[o.lab??number+1]);
 if(!isCourse(code)||!name||!isGroup(groupCell))throw Error("Thiếu mã môn, tên môn hoặc nhóm.");
 const cl=clean(c[o.cl??idx+8]), size=clean(c[o.capacity??idx+7]);
 return {code,name,group:group(groupCell),tth:isGroup(tthCell)?group(tthCell):"",classCode:clean(c[o.classCode??idx+6]),cl,size,sessions:[],rooms:[],room:"",lecturer:""};
}
function packed(c){
 const parts=clean(c).replaceAll(/(\*___)+/g,"* ").replace(/\* {3,}/g,"* ").replaceAll(/[ "]{3,}/g,"___").split(/[ "]+/u).filter(Boolean);
 let i=parts.findIndex(x=>items(x).every(d=>!!day(d)));
 if(i<0)throw Error("Không nhận ra thứ học trong ô lịch Chromium.");
 // Phần sau ba ô lịch: phòng, giảng viên, ngày. Chromium có thể dồn cả ba vào một cụm ___ khi thiếu giảng viên.
 const tail=parts.slice(i+3).flatMap(x=>x.split("___")).map(clean).filter(x=>x&&!/\d{2}\/\d{2}\/\d{4}/u.test(x));
 const maybeRoom=x=>blank(x)||/^(?:ONLINE|[A-Z]+\d*[\.\-]?\d+[A-Z\d.]*)$/iu.test(x);
 let k=0;while(k<tail.length&&maybeRoom(tail[k]))k++;
 const room=tail.slice(0,k).join("___"), teacher=tail.slice(k).join("___");
 return makeSchedule(parts[i],parts[i+1],parts[i+2],room,teacher);
}
function fromIUGen(c){
 if(c.length>17&&c.slice(17).every(x=>!x))c=c.slice(0,17);
 if(!(isCourse(c[0])&&isCourse(c[1])&&isGroup(c[3])))return null;
 if(c.length===17&&items(c[11]).every(x=>day(x)))return {format:"iugen-firefox",value:asClass(c,1),schedule:makeSchedule(c[11],c[12],c[13],c[14],c[15])};
 if(c.length===11&&c[10]&&/\s|___/u.test(c[10]))return {format:"iugen-chromium",value:asClass(c,1),schedule:packed(c[10])};
 return null;
}
function fromRaw(c,h){
 if(h)return {value:asClass(c,h.code,h),schedule:makeSchedule(c[h.day],c[h.start],c[h.length],c[h.room],c[h.teacher],true)};
 let i=c.findIndex(isCourse);if(i<0)return null;
 if(isCourse(c[i+1]))i++;
 const layer=i+2;
 const classIndex=c.findIndex((v,j)=>j>layer&&/^[A-Z]{2,}\d{2}[A-Z0-9]*$/i.test(v)&&!isCourse(v));
 const opts=classIndex>=0?{classCode:classIndex,capacity:classIndex+1,cl:classIndex+2}:{classCode:-1,capacity:-1,cl:-1};
 const cls=asClass(c,i,opts);
 const begin=classIndex>=0?classIndex+3:Math.min(layer+2,c.length);
 const position=c.findIndex((v,j)=>j>=begin&&items(v).every(x=>day(x,j>=10))&&items(c[j+1]).every(validNumber)&&items(c[j+2]).every(validNumber));
 if(position<0)throw Error("Không tìm thấy cột thứ, tiết và số tiết trong dòng lớp.");
 return {value:cls,schedule:makeSchedule(c[position],c[position+1],c[position+2],c[position+3],c[position+4],position>=10)};
}
function merge(target,schedule){
 for(const sess of schedule.sessions){
  const old=target.sessions.find(x=>x[0]===sess[0]&&x[1]===sess[1]);
  if(old)old[2]=Math.max(old[2],sess[2]);else target.sessions.push(sess);
 }
 target.rooms=[...new Set([...target.rooms,...schedule.rooms])];
 target.room=target.rooms[0]||"";
 target.lecturer=[...new Set([...target.lecturer.split(" / ").filter(Boolean),...schedule.lecturers])].join(" / ");
}
function parseClassTableAny(text){
 const pool=Object.create(null),errors=[],formats=new Set();
 const result=(count=0,format="")=>({pool,count,errors,format});
 if(typeof text!=="string"||!text.trim()||text.length>MAX_INPUT){errors.push("Bảng trống, không đúng kiểu hoặc quá lớn.");return result();}
 let rows;
 try{rows=splitMerged(tsv(text.replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n")));}catch(e){errors.push(e.message);return result();}
 if(rows.length>MAX_ROWS){errors.push("Bảng có quá nhiều dòng.");return result();}
 let head=null,current=null;
 for(let i=0;i<rows.length;i++){
  const c=rows[i], name=getHeader(c);
  if(name){head=name;current=null;continue;}
  try{
   let parsed=head?null:fromIUGen(c);
   if(!parsed&&(!head||isCourse(c[head.code]))) {
    const raw=fromRaw(c,head);
    if(raw)parsed={...raw,format:"edusoft-raw"};
   }
   if(!parsed&&head&&current&&!clean(c[head.code])&&!clean(c[head.group])&&clean(c[head.day])){
    merge(current,makeSchedule(c[head.day],c[head.start],c[head.length],c[head.room],c[head.teacher],true));continue;
   }
   if(!parsed){
    if(c.some(isCourse)||current&&c.some(x=>day(x)))throw Error("Không nhận được cấu trúc dòng lớp.");
    continue;
   }
   const {value,schedule,format}=parsed;formats.add(format);
   const list=(pool[value.code]??=[]);
   current=list.find(x=>x.group===value.group&&x.tth===value.tth);
   if(!current){current=value;list.push(value);}
   merge(current,schedule);
  }catch(e){current=null;if(errors.length<MAX_ERRORS)errors.push("Khối "+(i+1)+": "+e.message);}
 }
 const count=Object.values(pool).reduce((n,x)=>n+x.length,0);
 if(!count&&!errors.length)errors.push("Không tìm thấy lớp hợp lệ trong dữ liệu dán.");
 if(formats.size>1)errors.push("Dữ liệu chứa nhiều định dạng bảng lớp.");
 const format=formats.size===1?[...formats][0]:"";
 return result(count,format);
}
module.exports={parseClassTableAny};
