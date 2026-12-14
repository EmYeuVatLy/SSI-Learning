import React,{useRef,useState,useLayoutEffect} from 'react';
import {Bold,Italic,Underline,List,ListOrdered,Link as LinkIcon,Unlink,Strikethrough,
 Subscript,Superscript,IndentIncrease,IndentDecrease,Undo2,Redo2,RemoveFormatting,Highlighter,
 Heading2,Smile,Palette,Image as ImageIcon,Video,FileText} from 'lucide-react';

const prefix='SSI-RT1:';
const colors=['#24334b','#b91335','#166534','#1e40af','#854d0e'];
const tags=new Set(['b','strong','i','em','s','strike','u','sub','sup','ol','ul','li','a','br','div','p','blockquote','h2','mark','span']);
type Piece=string|[string,Piece[],string?,boolean?];
function safeUrl(url:string){
 try{const parsed=new URL(url);return parsed.protocol==='https:'&&!parsed.username&&!parsed.password?parsed.href:''}catch{return ''}
}
// Reconstruct only permitted elements and link attributes. Never render user HTML.
function encode(parent:Node,depth=0):Piece[]{
 if(depth>24)return [parent.textContent||''];
 return Array.from(parent.childNodes).map((node):Piece=>{
   if(!(node instanceof HTMLElement))return node.textContent||'';
   let tag=node.tagName.toLowerCase();
   if(tag==='b')tag='strong';
   const color=node.getAttribute('color')?.toLowerCase();
   if(tag==='font'&&color&&colors.includes(color))return ['span',encode(node,depth+1),color];
   if(node.style.backgroundColor)tag='mark';
   const children=encode(node,depth+1);
   if(tag==='a')return ['a',children,safeUrl(node.getAttribute('href')||''),node.getAttribute('target')==='_self'];
   return [tags.has(tag)?tag:'span',children];
 });
}
function decode(value:string):DocumentFragment{
 const frag=document.createDocumentFragment();
 function add(parent:Node,items:Piece[],depth:number){
   if(depth>25||!Array.isArray(items))throw Error();
   for(const item of items){
     if(typeof item==='string'){parent.appendChild(document.createTextNode(item));continue}
     if(!Array.isArray(item)||!tags.has(item[0]))throw Error();
     const el=document.createElement(item[0]);
     if(item[0]==='span'&&typeof item[2]==='string'&&colors.includes(item[2]))el.style.color=item[2];
     if(el instanceof HTMLAnchorElement&&typeof item[2]==='string'&&safeUrl(item[2])){
       el.href=safeUrl(item[2]);el.rel='noopener noreferrer';el.target=item[3]===true?'_self':'_blank';
     }
     add(el,item[1],depth+1);parent.appendChild(el);
   }
 }
 try{add(frag,JSON.parse(value.slice(prefix.length)),0)}catch{frag.replaceChildren(document.createTextNode(value))}
 return frag;
}
function RichPost({text}:{text:string}){
 const post=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{post.current?.replaceChildren(decode(text))},[text]);
 return <div ref={post} className="ssi-rich text-sm"/>;
}
const tools=[
 ['In đậm',Bold,'bold'],['In nghiêng',Italic,'italic'],['Gạch chân',Underline,'underline'],
 ['Gạch ngang',Strikethrough,'strikeThrough'],['Chỉ số dưới',Subscript,'subscript'],['Chỉ số trên',Superscript,'superscript'],
 ['Màu chữ',Palette,'palette'],['Tiêu đề',Heading2,'formatBlock','h2'],['Tô sáng',Highlighter,'hiliteColor','#fef08a'],
 ['Danh sách',List,'insertUnorderedList'],['Danh sách đánh số',ListOrdered,'insertOrderedList'],
 ['Giảm thụt lề',IndentDecrease,'outdent'],['Tăng thụt lề',IndentIncrease,'indent'],
 ['Chèn liên kết',LinkIcon,'link'],['Bỏ liên kết',Unlink,'unlink'],['Biểu tượng cảm xúc',Smile,'emoji'],
 ['Liên kết ảnh',ImageIcon,'link'],['Liên kết tài liệu',FileText,'link'],['Liên kết video',Video,'link'],
 ['Xóa định dạng',RemoveFormatting,'removeFormat'],['Hoàn tác',Undo2,'undo'],['Làm lại',Redo2,'redo'],
] as const;
export function DiscussionEditor({value,onChange}:{value:string;onChange:(value:string)=>void}){
 const input=useRef<HTMLDivElement>(null), saved=useRef<Range|null>(null),last=useRef<string|null>(null);
 const [palette,setPalette]=useState(false);
 const [newWindow,setNewWindow]=useState(true);
 const [link,setLink]=useState(false),[label,setLabel]=useState(''),[url,setUrl]=useState(''),[emoji,setEmoji]=useState(false);
 useLayoutEffect(()=>{
   if(last.current===value||!input.current)return;
   input.current.replaceChildren(value.startsWith(prefix)?decode(value):document.createTextNode(value));last.current=value;
 },[value]);
 function sync(){
   const el=input.current!;
   last.current=el.textContent?.trim()?prefix+JSON.stringify(encode(el)):'';
   onChange(last.current);
 }
 function remember(){
   const selection=window.getSelection();
   if(selection?.rangeCount&&input.current?.contains(selection.anchorNode))saved.current=selection.getRangeAt(0).cloneRange();
 }
 function restore(){
   const el=input.current!;if(document.activeElement===el&&el.contains(window.getSelection()?.anchorNode??null))return;
   el.focus();
   const sel=window.getSelection()!;
   if(saved.current&&el.contains(saved.current.commonAncestorContainer)){sel.removeAllRanges();sel.addRange(saved.current)}
 }
 function command(cmd:string,arg?:string){
   restore();document.execCommand(cmd,false,arg);sync();remember();
 }
 function insertLink(){
   const href=safeUrl(url.trim());if(!href)return;
   restore();
   const a=document.createElement('a');a.href=href;a.target=newWindow?'_blank':'_self';a.rel='noopener noreferrer';a.textContent=label.trim()||href;
   // This fragment is created solely from a checked URL and a text node.
   document.execCommand('insertHTML',false,a.outerHTML);sync();remember();setLink(false);
 }
 return <div className="rounded-xl border bg-white overflow-hidden">
  <div role="toolbar" aria-label="Định dạng bài viết" className="flex flex-wrap gap-1 p-2 bg-[#F5F6FA] border-b">
   {tools.map(([name,Icon,cmd,arg])=><button key={name} type="button" aria-label={name} title={name}
     className="p-2 hover:bg-white rounded-lg" onMouseDown={e=>{remember();e.preventDefault()}}
     onClick={()=>{
       if(cmd==='palette'){setPalette(!palette);return}
       setPalette(false);
       if(cmd==='link'){setLabel(saved.current?.toString()||'');setUrl('');setLink(true);setEmoji(false)}
       else if(cmd==='emoji')setEmoji(!emoji);
       else command(cmd,arg);
     }}><Icon className="w-4 h-4"/></button>)}
  </div>
  {palette&&<div className="flex p-2 gap-2">{colors.map((color,i)=><button type="button" key={color} aria-label={['Xanh đậm','Đỏ','Xanh lá','Xanh dương','Nâu'][i]} className="rounded-lg w-9 h-9" style={{backgroundColor:color}} onClick={()=>{command('foreColor',color);setPalette(false)}}/>)}</div>}
  {emoji&&<div className="p-2">{['🙂','👍','👏','❤️','💡','✅','❓'].map(e=><button type="button" key={e} className="p-2" onClick={()=>{command('insertText',e);setEmoji(false)}}>{e}</button>)}</div>}
  {link&&<fieldset className="grid gap-2 p-3 text-sm bg-slate-50" onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();setLink(false);restore()}}}>
   <legend>Chèn liên kết</legend>
   <label>Văn bản hiển thị<input autoFocus className="block border p-2 w-full rounded-lg" value={label} onChange={e=>setLabel(e.target.value)}/></label>
   <label>Địa chỉ HTTPS<input type="url" className="block border p-2 w-full rounded-lg" value={url} onChange={e=>setUrl(e.target.value)}/></label>
   <label className="flex gap-2 items-center"><input type="checkbox" checked={newWindow} onChange={e=>setNewWindow(e.target.checked)}/>Mở trong cửa sổ mới</label>
   <div className="flex gap-2"><button type="button" disabled={!safeUrl(url.trim())} onClick={insertLink} className="rounded-lg px-3 py-2 text-white bg-[#D7193F] disabled:bg-slate-500">Tạo liên kết</button>
   <button type="button" onClick={()=>{setLink(false);restore()}}>Hủy</button></div>
  </fieldset>}
  <div ref={input} role="textbox" aria-multiline="true" aria-label="Nội dung diễn đàn" tabIndex={0} contentEditable
   onInput={sync} onKeyUp={remember} onMouseUp={remember} onBlur={remember}
   onDrop={e=>e.preventDefault()} onPaste={e=>{e.preventDefault();document.execCommand('insertText',false,e.clipboardData.getData('text/plain'))}}
   className="ssi-rich min-h-44 p-3 text-base"/>
  {value.length>4000&&<p role="alert" className="p-2 text-[#B91335]">Bài vượt giới hạn 4.000 ký tự gồm định dạng. Hãy rút ngắn hoặc bỏ bớt định dạng.</p>}
 </div>
}
function inline(text: string): React.ReactNode[] {
  return text
    .split(/(\*\*[^*]+\*\*|__[^_]+__|_[^_]+_|\[[^\]]+\]\(https?:\/\/[^)]+\))/g)
    .map((part, i) => {
      if (part.startsWith("**") && part.endsWith("**"))
        return <strong key={i}>{part.slice(2, -2)}</strong>;
      if (part.startsWith("__") && part.endsWith("__"))
        return <u key={i}>{part.slice(2, -2)}</u>;
      if (part.startsWith("_") && part.endsWith("_"))
        return <em key={i}>{part.slice(1, -1)}</em>;
      const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
      if (link)
        return (
          <a
            key={i}
            href={link[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#D7193F] underline"
          >
            {link[1]}
          </a>
        );
      return part;
    });
}
export function DiscussionContent({ text }: { text: string }) {
  if(text.startsWith(prefix))return <RichPost text={text}/>;
  return (
    <div className="text-sm space-y-1 break-words">
      {text.split("\n").map((line, i) => (
        <p key={i} className={/^(?:- |\d+\. )/.test(line) ? "pl-4" : ""}>
          {inline(line) || "\u00a0"}
        </p>
      ))}
    </div>
  );
}
