/* these two run inside the AI's page */
async function pageSend(c,text,files){
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  if(location.host==='grok.com'&&location.pathname.startsWith('/bot'))return{error:'This tab is on Grok Bot. Click @grok, open a normal new chat, then send again.'};
  const val=e=>(e.value??e.innerText??'').trim(), first=text.split('\n')[0].trim();
  const editors=()=>{const v=s=>[...document.querySelectorAll(s)].filter(e=>e.getClientRects().length);const a=c.input?v(c.input):[];return a.length?a:v('textarea,[contenteditable="true"]')};
  const filled=()=>editors().find(e=>val(e).includes(first));
  let box;
  for(let i=0;i<30&&!(box=editors().pop());i++)await sleep(500);
  if(!box)return{error:'No chat box found. Open this tab and sign in.'};
  const old=c.reply?[...document.querySelectorAll(c.reply)]:[];
  const before={n:old.length,last:old.at(-1)?.innerText.trim()||'',lines:(document.querySelector('main')||document.body).innerText.split('\n').map(s=>s.trim()).filter(Boolean).slice(-400)};
  box.focus();
  if(files.length){
    const dt=new DataTransfer();
    for(const f of files)dt.items.add(new File([await(await fetch(f.data)).blob()],f.name,{type:f.type}));
    const inp=document.querySelector('input[type="file"]');
    if(inp){inp.files=dt.files;inp.dispatchEvent(new Event('change',{bubbles:true}))}
    else box.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));
    await sleep(3000+files.length*2000);
  }
  box.focus();
  if(box.tagName==='TEXTAREA')box.select();else getSelection().selectAllChildren(box);
  document.execCommand('insertText',false,text);
  await sleep(1000);
  if(!(box=filled()))return{error:'Could not type into the chat box.'};
  const button=()=>{
    const ok=b=>b&&!b.disabled&&b.getAttribute('aria-disabled')!=='true'&&b.getClientRects().length;
    const direct=c.send&&[...document.querySelectorAll(c.send)].find(ok);
    if(direct)return direct;
    for(let p=box.parentElement,i=0;p&&i<8;p=p.parentElement,i++){
      const b=[...p.querySelectorAll('button')].find(x=>ok(x)&&/send|submit/i.test([x.getAttribute('aria-label'),x.dataset.testid,x.type==='submit'?'submit':''].join(' ')));
      if(b)return b;
    }
  };
  const enter=()=>box.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true,cancelable:true}));
  const b=button(); b?b.click():enter();
  await sleep(2500);
  if(filled()){box=filled(); b?enter():button()?.click(); await sleep(2500)}
  if(filled())return{error:'Typed but not sent. Click the name and press the send arrow, then Refresh replies.'};
  return{before};
}
function pageRead(c,text,before){
/* removes page furniture; ambiguous words are only trimmed from the start or end of a reply */
function cleanReply(t,buttons){
  const always=/^(content_copy|thumb_up|thumb_down|more_horiz|more_vert|volume_up|do you like this personality\?|latest response|(chatgpt|claude|gemini|grok) finished responding|(claude responded|chatgpt said|gemini said|grok said):.*)$/i;
  const edge=/^(refresh|plus|share|copy|edit|retry|redo|fast|auto|expert|heavy|think|thinking|sources|just now|edit_square|flag|[0-9]+ \/ [0-9]+)$/i;
  const btn=new Set(buttons.flatMap(b=>b.split('\n')).map(s=>s.trim()).filter(Boolean));
  const L=t.replace(/[\uE000-\uF8FF\u{F0000}-\u{10FFFD}\u200B\uFFFC]/gu,'').split('\n').map(s=>s.trimEnd()).filter(s=>!always.test(s.trim()));
  const junk=s=>{s=s.trim();return !s||edge.test(s)||btn.has(s)};
  while(L.length>1&&junk(L.at(-1)))L.pop();
  while(L.length>1&&(!L[0].trim()||edge.test(L[0].trim())))L.shift();
  return L.join('\n').replace(/\n{3,}/g,'\n\n').trim();
}
  const buttons=[...document.querySelectorAll('button,[role="button"]')].map(b=>b.innerText||'');
  /* keep headings, lists, bold, code and tables by reading the reply's own elements */
  function rich(t){
    const n=s=>s.replace(/\s+/g,''), L=t.split('\n').filter(s=>s.trim());
    if(!L.length)return t;
    const a=n(L[0]).slice(0,20), z=n(L.at(-1)).slice(-20);
    let best,len=1e9;
    for(const e of document.querySelectorAll('div,article,section,p,message-content')){const c=n(e.textContent||'');if(c.length<len&&c.includes(a)&&c.includes(z)){best=e;len=c.length}}
    if(!best)return t;
    const walk=e=>{
      if(e.nodeType===3)return e.textContent.replace(/\s+/g,' ');
      if(e.nodeType!==1||e.matches('button,svg,style,script,[role="button"],.sr-only,mat-icon'))return '';
      const g=e.tagName, k=()=>[...e.childNodes].map(walk).join('');
      if(g==='PRE')return '\n```\n'+(e.querySelector('code')||e).textContent.trimEnd()+'\n```\n';
      if(g==='TABLE')return '\n'+[...e.rows].map(r=>'| '+[...r.cells].map(c=>c.textContent.trim()).join(' | ')+' |').join('\n')+'\n';
      if(g==='BR')return '\n';
      if(/^H[1-6]$/.test(g))return '\n## '+k().trim()+'\n';
      if(g==='LI')return '\n'+(e.parentElement.tagName==='OL'?[...e.parentElement.children].indexOf(e)+1+'. ':'- ')+k().trim();
      if(g==='STRONG'||g==='B')return '**'+k().trim()+'** ';
      if(g==='CODE')return '`'+e.textContent+'`';
      return /^(P|DIV|UL|OL|BLOCKQUOTE|SECTION|ARTICLE)$/.test(g)?'\n'+k()+'\n':k();
    };
    const m=cleanReply(walk(best).replace(/\n[ \t]+/g,'\n'),buttons), size=n(m.replace(/[#*`|-]/g,'')).length/n(t).length;
    return size>.7&&size<1.3?m:t;
  }
  const busy=!!(c.stop&&document.querySelector(c.stop));
  const all=c.reply?[...document.querySelectorAll(c.reply)]:[];
  const b=before||{n:0,last:'',lines:[]}, latest=all.at(-1)?.innerText.trim()||'';
  if(latest&&(all.length>b.n||latest!==b.last)){const t=latest;if(t!==text.trim())return{busy,t:rich(cleanReply(t,buttons))}}
  /* fallback: the lines after the last line that is exactly the prompt */
  const lines=(document.querySelector('main')||document.body).innerText.split('\n').map(s=>s.trim());
  const tail=text.trim().split('\n').pop().trim();
  const norm=s=>s.toLowerCase().replace(/[*_`#\s]+/g,''), nt=norm(tail);
  let i=lines.length-1;
  while(i>=0){const x=norm(lines[i]);if(x===nt||x==='yousaid'+nt||x==='yousaid:'+nt||(nt.length>15&&x.endsWith(nt.slice(-40))))break;i--}
  const out=[];
  const end=/^(ask (chatgpt|gemini|grok|anything)|think$|write a message|reply\.\.\.|reply to |message |how can grok help|.*can make mistakes|claude is ai|gemini is ai)/i;
  const skip=/^((chatgpt|claude|gemini|grok)( said| responded)?:?|you said:?|copy|share|edit|retry|redo|just now)$/i;
  if(i>=0)for(const s of lines.slice(i+1)){if(end.test(s))break;if(!skip.test(s))out.push(s)}
  if(!out.join('').trim()&&b.lines.length){
    const seen=new Set(b.lines), asked=norm(text);
    for(const s of lines){if(!s||seen.has(s)||asked.includes(norm(s))||skip.test(s)||end.test(s)||/^you said/i.test(s))continue;out.push(s)}
  }
  return{busy,t:rich(cleanReply(out.join('\n'),buttons))};
}
