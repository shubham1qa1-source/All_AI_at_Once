const $=s=>document.querySelector(s), say=t=>$('#status').textContent=t, wait=ms=>new Promise(r=>setTimeout(r,ms));
const COLORS=['#10a37f','#d97757','#4285f4','#8b5cf6','#e11d48','#0891b2','#ca8a04','#64748b'];
const DEFAULTS=[
{name:'chatgpt',url:'https://chatgpt.com/',input:'#prompt-textarea',send:'[data-testid="send-button"]',reply:'[data-message-author-role="assistant"]',stop:'[data-testid="stop-button"]'},
{name:'claude',url:'https://claude.ai/new',input:'div.ProseMirror[contenteditable="true"]',send:'button[aria-label="Send message"],button[aria-label="Send Message"]',reply:'.font-claude-response,.font-claude-message,[data-is-streaming]',stop:'button[aria-label="Stop response"]'},
{name:'gemini',url:'https://gemini.google.com/app',input:'.ql-editor[contenteditable="true"]',send:'button[aria-label="Send message"]',reply:'message-content,.model-response-text',stop:'button[aria-label="Stop response"]'},
{name:'grok',url:'https://grok.com/',send:'button[aria-label="Submit"]',reply:'.response-content-markdown'}];
let lanes=[];
const save=()=>(lanes.forEach(l=>{if(l.history?.length>50)l.history.splice(0,l.history.length-50)}),chrome).storage.local.set({lanes:lanes.map(({el,busy,log,box,reading,...d})=>d)});

const run=async(tabId,func,args)=>(await chrome.scripting.executeScript({target:{tabId},func,args}))[0].result;

const paint=(e,t)=>{e.innerHTML=md(t)};
function md(t){
  const esc=s=>s.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
  const inl=s=>esc(s).replace(/https?:\/\/[^\s<>()"`*]+/g,'<a href="$&" target="_blank" rel="noreferrer">$&</a>').replace(/`([^`]+)`/g,'<code>$1</code>').replace(/\*\*(.+?)\*\*/g,'<b>$1</b>');
  return t.split('```').map((p,i)=>{
    if(i%2)return '<pre>'+esc(p.replace(/^\n/,''))+'</pre>';
    let out='',open='';
    const close=()=>{if(open)out+='</'+open+'>';open=''}, need=g=>{if(open!==g){close();out+='<'+g+'>';open=g}};
    for(const line of p.split('\n')){
      const l=line.trim();let m;
      if(!l)continue;
      if(m=l.match(/^#+\s+(.*)/)){close();out+='<h3>'+inl(m[1])+'</h3>'}
      else if(m=l.match(/^[-•*]\s+(.*)/)){need('ul');out+='<li>'+inl(m[1])+'</li>'}
      else if(m=l.match(/^(\d+)[.)]\s+(.*)/)){need('ol');out+='<li value="'+m[1]+'">'+inl(m[2])+'</li>'}
      else if(/^\|.*\|$/.test(l)){need('table');out+='<tr>'+l.slice(1,-1).split('|').map(c=>'<td>'+inl(c.trim())+'</td>').join('')+'</tr>'}
      else{close();out+='<p>'+inl(l)+'</p>'}
    }
    close();return out}).join('');
}
const onSite=(u,L)=>new URL(u).host===new URL(L.url).host, isBot=u=>new URL(u).pathname.startsWith('/bot');
async function loaded(id){for(let i=0;i<60;i++){await wait(500);if((await chrome.tabs.get(id)).status==='complete')break}await wait(1500)}
async function leaveBot(id){
  if(!isBot((await chrome.tabs.get(id)).url))return;
  await run(id,()=>{const e=document.querySelector('a[href="/"],a[href="/chat"],[aria-label*="new chat" i]')||[...document.querySelectorAll('a,button')].find(x=>/^(new chat|chat)$/i.test(x.innerText.trim()));e?.click()},[]);
  await wait(2000);
}
async function tabFor(L){
  if(L.tab){try{const t=await chrome.tabs.get(L.tab);if(onSite(t.url,L)){await leaveBot(t.id);return t.id}}catch(e){}}
  const t=await chrome.tabs.create({url:L.chat||L.url,active:false});
  L.tab=t.id;save();chrome.tabs.update(t.id,{autoDiscardable:false});
  await loaded(t.id);await leaveBot(t.id);return t.id;
}
function bubble(L,cls,text){const d=document.createElement('div');d.className=cls;cls==='ai'?paint(d,text):d.textContent=text;L.log.append(d);L.log.scrollTop=L.log.scrollHeight;return d}
function draw(){
  $('#lanes').replaceChildren(...lanes.map((L,i)=>{
    const el=document.createElement('section');el.style.setProperty('--c',COLORS[i]);el.className=L.off?'off':'';
    el.innerHTML='<div class="head"><button class="nm" title="Show this tab"></button><small></small><button class="tg"></button><button class="big" title="Read this column full width" aria-label="Full width">⛶</button><button class="again" title="Send the last question to this AI again" aria-label="Ask again">↻</button><button class="fu" title="Ask only this AI a follow-up" aria-label="Follow up">↪</button><button class="say" title="Read the latest answer aloud" aria-label="Read aloud">🔊</button><button class="left" title="Move this column left" aria-label="Move left">◀</button><button class="star" title="Save the latest answer to Notes" aria-label="Save to notes">★</button><button class="cp">Copy</button><button class="rm" aria-label="Remove">✕</button></div><div class="log"></div>';
    L.el=el;L.log=el.querySelector('.log');L.history??=[];
    el.querySelector('.nm').textContent='@'+L.name;
    el.querySelector('.nm').onclick=async()=>{const id=await tabFor(L);const t=await chrome.tabs.update(id,{active:true});chrome.windows.update(t.windowId,{focused:true})};
    el.querySelector('.big').onclick=()=>{const on=!el.classList.contains('wide');document.querySelectorAll('section').forEach(x=>{x.classList.toggle('hide',on&&x!==el);x.classList.toggle('wide',on&&x===el)})};
    el.querySelector('.again').onclick=()=>{
      const h=L.history.at(-1);
      if(!h)return say('Nothing to ask again yet.');
      if(L.off||L.busy)return say('Turn this AI ON and wait for sending to finish.');
      say('Asking @'+L.name+' again (attached files are not resent).');ask(L,h.q,[]);
    };
    el.querySelector('.fu').onclick=()=>{
      const p=$('#prompt');p.value='@'+L.name+' '+p.value.replace(/^(@[a-z0-9]+[:,]?\s*)+/i,'');
      p.focus();p.setSelectionRange(p.value.length,p.value.length);
    };
    el.querySelector('.say').onclick=()=>{
      if(speechSynthesis.speaking)return speechSynthesis.cancel();
      const a=L.history.at(-1)?.a;if(a)speechSynthesis.speak(new SpeechSynthesisUtterance(a.replace(/[#*`|]/g,'')));
    };
    el.querySelector('.left').onclick=()=>{
      const n=lanes.indexOf(L);if(n<1)return;
      if(lanes.some(l=>l.busy))return say('Wait for sending to finish.');
      [lanes[n-1],lanes[n]]=[lanes[n],lanes[n-1]];save();draw();
    };
    el.querySelector('.star').onclick=()=>{
      const h=L.history.at(-1);if(!h?.a)return say('No answer to save yet.');
      notes.push('## '+h.q+'\n*'+L.name+'*\n\n'+h.a);chrome.storage.local.set({notes});say('Saved to Notes ('+notes.length+').');
    };
    const tg=el.querySelector('.tg');tg.textContent=L.off?'OFF':'ON';
    tg.onclick=()=>{L.off=!L.off;tg.textContent=L.off?'OFF':'ON';el.classList.toggle('off',L.off);save()};
    el.querySelector('.cp').onclick=()=>{if(L.history.length)navigator.clipboard.writeText(L.history.at(-1).a).then(()=>say('Copied.'))};
    el.querySelector('.rm').onclick=e=>{
      if(L.busy)return say('Wait for sending to finish.');
      if(e.shiftKey){L.history=[];delete L.pending;save();draw();return say('Cleared @'+L.name+' on this screen.')}
      const b=e.target;if(b.textContent==='✕'){b.textContent='Remove?';setTimeout(()=>b.textContent='✕',3000);return}
      lanes=lanes.filter(x=>x!==L);save();draw()};
    for(const h of L.history){const me=bubble(L,'me',h.q);if(h.at)me.title=new Date(h.at).toLocaleString();L.box=bubble(L,'ai',h.a||'No reply yet.')}
    return el}));
}
const status=(L,t)=>L.el.querySelector('small').textContent=t;
async function read(L){
  const p=L.pending, h=L.history.at(-1);if(!p||!h||L.reading)return;
  L.reading=true;
  try{
    const r=await run(L.tab,pageRead,[{reply:L.reply,stop:L.stop},p.text,p.before]);
    if(r.t&&r.t!==h.a){h.a=r.t;delete h.err;p.changed=Date.now();const low=L.log.scrollHeight-L.log.scrollTop-L.log.clientHeight<60;paint(L.box,h.a);if(low)L.log.scrollTop=L.log.scrollHeight;save()}
    const done=h.a&&!r.busy&&Date.now()-p.changed>8000;
    status(L,done?'Done · '+h.a.split(/\s+/).length+' words'+(p.start?' · '+Math.round((p.changed-p.start)/1000)+'s':''):'Writing…');
    if(done){const u=(await chrome.tabs.get(L.tab)).url;if(!isBot(u))L.chat=u}
    if(!h.a&&Date.now()-p.changed>25000)status(L,'Not found yet: click name');
    if(Date.now()-p.changed>600000){delete L.pending;status(L,h.a?'Done':'No reply');save()}
  }catch(e){status(L,'Tab closed')}
  L.reading=false;
}
/* keeps reading, so late answers appear without pressing Refresh */
setInterval(()=>lanes.forEach(L=>{if(!L.busy)read(L)}),2000);
async function ask(L,text,files){
  L.busy=true;delete L.pending;delete L.stopped;bubble(L,'me',text).title=new Date().toLocaleString();const box=L.box=bubble(L,'ai','Sending…');
  const {el,log,history,busy,box:_,pending,reading,...c}=L;
  try{
    const tab=await tabFor(L), r=await run(tab,pageSend,[c,text,files]);
    L.history.push({q:text,a:'',at:Date.now()});
    if(r.error){L.history.at(-1).a=r.error;L.history.at(-1).err=true;paint(box,r.error);if(r.error.startsWith('Typed'))L.pending={text,before:null,changed:Date.now()}}
    else{paint(box,'Waiting for reply…');L.pending={text,before:r.before,changed:Date.now(),start:Date.now()}}
    save();
  }catch(e){paint(box,e.message)}
  L.busy=false;
}
function route(text){
  const out=new Map(),shared=[];let cur=null;
  for(let line of text.split('\n')){
    let m,found=[];
    while((m=line.match(/^\s*@([a-z0-9]+)[:,]?\s*/i))){
      const n=m[1].toLowerCase(), t=lanes.filter(l=>n==='all'||l.name===n||(n==='gpt'&&l.name==='chatgpt'));
      if(!t.length)throw new Error('Unknown name @'+n);
      found.push(...t);line=line.slice(m[0].length);
    }
    if(found.length){cur=new Set(found);for(const l of cur){if(!out.has(l))out.set(l,[]);out.get(l).push(line)}}
    else if(cur)cur.forEach(l=>out.get(l).push(line));
    else shared.push(line);
  }
  if(!out.size)return lanes.map(l=>[l,text]);
  return [...out].map(([l,a])=>{const msg=a.join('\n').trim();if(!msg)throw new Error('Write a question after @'+l.name);return[l,[shared.join('\n').trim(),msg].filter(Boolean).join('\n\n')]});
}
const readFile=f=>new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res({name:f.name,type:f.type,data:r.result});r.onerror=rej;r.readAsDataURL(f)});
async function send(){
  const text=$('#prompt').value.trim();if(!text)return;
  try{
    const jobs=route(text).filter(([l])=>!l.off);
    if(!jobs.length)return say('Those AIs are OFF.');
    if(jobs.some(([l])=>l.busy))return say('Wait for the current reply.');
    const list=[...$('#files').files];
    if(list.length>10||list.reduce((n,f)=>n+f.size,0)>20e6)return say('Attach at most 10 files, 20 MB in total.');
    jobs.forEach(([l])=>l.busy=true);
    const files=await Promise.all(list.map(readFile));
    $('#prompt').value='';$('#files').value='';say('Sent to '+jobs.map(([l])=>'@'+l.name).join(', '));
    const style=[$('#length').value,$('#lang').value].filter(Boolean).join(' ');
    for(const [l,t] of jobs)ask(l,(context?'Background about me and my project: '+context+'\n\n':'')+t+(style?'\n'+style:''),files);
  }catch(e){say(e.message)}
}
$('#send').onclick=send;
$('#prompt').onkeydown=e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey))send()};
$('#open').onclick=async()=>{for(const l of lanes)if(!l.off)await tabFor(l);say('Tabs are open. Click a name to sign in.')};
$('#refresh').onclick=async()=>{say('Refreshing…');for(const L of lanes){if(!L.history.length||!L.tab)continue;L.pending??={text:L.history.at(-1).q,before:null,changed:Date.now()};await read(L)}say('Refreshed.')};
$('#clear').onclick=()=>{const b=$('#clear');if(b.textContent==='Clear'){b.textContent='Click again to clear';setTimeout(()=>b.textContent='Clear',3000);return}lanes.forEach(l=>{l.history=[];delete l.pending});save();draw()};
$('#add').onclick=()=>$('#dlg').showModal();
$('#preset').onchange=e=>{const [n,u]=e.target.value.split(' ');$('#nm').value=n||'';$('#url').value=u||''};
$('#cancel').onclick=()=>$('#dlg').close();
$('#ok').onclick=async()=>{
  const name=$('#nm').value.toLowerCase().replace(/[^a-z0-9]/g,''), note=t=>$('#note').textContent=t;
  let u;try{u=new URL($('#url').value.trim())}catch(e){return note('Enter the full address, starting with https://')}
  if(u.protocol!=='https:')return note('The address must start with https://');
  if(!name||name==='all'||lanes.length>=8||lanes.some(l=>l.name===name))return note('Use a new name. The limit is 8 AIs.');
  if(!await chrome.permissions.request({origins:['https://'+u.hostname+'/*']}))return note('Permission was not given.');
  lanes.push({name,url:u.href});save();draw();$('#dlg').close();say('Added @'+name+'. Click its name to sign in.');
};
$('#compare').onclick=()=>{
  const got=lanes.filter(l=>!l.off&&l.history.at(-1)?.a&&!l.history.at(-1).err);
  if(got.length<2)return say('Get replies from at least two AIs first.');
  $('#prompt').value='@'+got[0].name+' Compare these answers to the question "'+got[0].history.at(-1).q+'". Say where they agree, where they differ, what may be wrong, then give one best answer.\n'+got.map(l=>'\nAnswer from '+l.name+':\n'+l.history.at(-1).a.replace(/^@/gm,' @')).join('\n');
  say('Check the message, then press Send. Change the first @name to pick another judge.');
};
$('#export').onclick=()=>{
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([lanes.map(l=>'# '+l.name+'\n\n'+(l.history||[]).map(h=>'**You:** '+h.q+'\n\n'+h.a).join('\n\n')).join('\n\n')],{type:'text/markdown'}));a.download='arena-chats.md';a.click();
};
chrome.storage.local.get('lanes').then(d=>{lanes=(d.lanes||DEFAULTS).map(l=>({...l,...DEFAULTS.find(x=>x.name===l.name)}));draw()});

/* ready-made and saved prompts */
const READY={
'Explain simply':'Explain this in simple words with one real-life example:\n',
'Exam notes':'Make short exam revision notes with headings and 5 likely questions on:\n',
'Fix my code':'Find the bug in this code, explain the cause, then give the fixed code:\n',
'Mock interview':'Act as a placement interviewer. Ask me one question at a time, wait for my answer, then give feedback. Topic:\n',
'Resume check':'Review this resume for a fresher placement. List weak points and rewrite them:\n',
'Improve my writing':'Correct the grammar and make this clearer without changing its meaning:\n'};
let mine={};
function fillPrompts(){
  const s=$('#quick');s.replaceChildren(new Option('Quick prompts…',''));
  for(const k in READY)s.add(new Option(k,'r:'+k));
  for(const k in mine)s.add(new Option('★ '+k,'m:'+k));
  if(Object.keys(mine).length)s.add(new Option('Delete all my saved prompts','del'));
}
$('#quick').onchange=e=>{
  const v=e.target.value,p=$('#prompt');e.target.value='';
  if(v==='del'){mine={};chrome.storage.local.set({prompts:mine});fillPrompts();return say('Saved prompts deleted.')}
  const t=(v[0]==='r'?READY:mine)[v.slice(2)];if(!t)return;
  p.value=t+p.value;p.focus();say('Add your text at the end, then press Send.');
};
$('#keep').onclick=()=>{
  const t=$('#prompt').value.trim();if(!t)return say('Type the prompt you want to save first.');
  mine[t.replace(/\s+/g,' ').slice(0,30)]=t+'\n';chrome.storage.local.set({prompts:mine});fillPrompts();say('Prompt saved. Find it under Quick prompts.');
};
chrome.storage.local.get('prompts').then(d=>{mine=d.prompts||{};fillPrompts()});

/* fresh chat in every AI that is ON */
$('#fresh').onclick=async()=>{
  const b=$('#fresh');if(b.textContent==='New chats'){b.textContent='Click again';setTimeout(()=>b.textContent='New chats',3000);return}
  b.textContent='New chats';
  if(lanes.some(l=>l.busy))return say('Wait for sending to finish.');
  say('Starting new chats…');
  await Promise.all(lanes.filter(l=>!l.off).map(async L=>{
    L.busy=true;delete L.chat;delete L.pending;
    try{if(L.tab){await chrome.tabs.update(L.tab,{url:L.url});await loaded(L.tab);await leaveBot(L.tab)}}catch(e){delete L.tab}
    L.history=[];L.busy=false;
  }));
  save();draw();say('New chats are ready. ');
};

/* look again as soon as you come back to the Arena */
document.addEventListener('visibilitychange',()=>{if(document.hidden)return;for(const L of lanes){const h=L.history?.at(-1);if(h&&L.tab&&!L.busy&&!L.stopped){L.pending??={text:h.q,before:null,changed:Date.now()};read(L)}}});

/* tell the person once when every reply has arrived */
let waiting=false;
setInterval(()=>{
  const open=lanes.some(l=>l.busy||(l.pending&&l.el.querySelector('small').textContent.startsWith('Done')===false));
  if(open){waiting=true;document.title='… MyAI Arena'}
  else if(waiting){waiting=false;document.title='✓ Replies ready';say('All replies are ready.')}
},1000);
document.addEventListener('keydown',e=>{if(e.key==='Escape')document.querySelectorAll('section').forEach(x=>x.classList.remove('hide','wide'))});

/* Up arrow in an empty box brings back the last question; unsent text survives a reload */
let typed='';
const box=$('#prompt');
box.addEventListener('keydown',e=>{if(e.key==='ArrowUp'&&!box.value&&typed){e.preventDefault();box.value=typed}});
const remember=()=>{const v=box.value.trim();if(v){typed=v;recent=[v,...recent.filter(x=>x!==v)].slice(0,20);chrome.storage.local.set({typed:v,recent});fillRecent()}};
const send0=$('#send').onclick;
$('#send').onclick=()=>{remember();chrome.storage.local.remove('draft');send0()};
box.onkeydown=e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey))$('#send').onclick();};
box.addEventListener('input',()=>chrome.storage.local.set({draft:box.value}));
chrome.storage.local.get(['typed','draft']).then(d=>{typed=d.typed||'';if(!box.value)box.value=d.draft||''});

/* text size for the replies, remembered */
let size=15;
const resize=d=>{size=Math.min(22,Math.max(12,size+d));$('#lanes').style.fontSize=size+'px';chrome.storage.local.set({size})};
$('#smaller').onclick=()=>resize(-1);$('#bigger').onclick=()=>resize(1);
chrome.storage.local.get('size').then(d=>{size=d.size||15;resize(0)});

$('#length').onchange=()=>chrome.storage.local.set({length:$('#length').value});
chrome.storage.local.get('length').then(d=>$('#length').value=d.length||'');

/* search the chats */
$('#find').oninput=()=>{const q=$('#find').value.toLowerCase();document.querySelectorAll('.log>div').forEach(d=>d.style.display=d.textContent.toLowerCase().includes(q)?'':'none')};
/* copy every latest answer together */
$('#copyall').onclick=()=>{
  const t=lanes.filter(l=>!l.off&&l.history.at(-1)?.a&&!l.history.at(-1).err).map(l=>'## '+l.name+'\n'+l.history.at(-1).a).join('\n\n');
  if(!t)return say('No answers to copy yet.');navigator.clipboard.writeText(t).then(()=>say('All answers copied.'));
};
/* optional: Enter sends, Shift+Enter makes a new line */
$('#prompt').addEventListener('keydown',e=>{if($('#enter').checked&&e.key==='Enter'&&!e.shiftKey&&!e.ctrlKey&&!e.metaKey&&!e.isComposing){e.preventDefault();$('#send').onclick()}});
$('#enter').onchange=()=>chrome.storage.local.set({enter:$('#enter').checked});
/* light or dark */
const theme=t=>{document.documentElement.dataset.theme=t;chrome.storage.local.set({theme:t})};
$('#theme').onclick=()=>theme((document.documentElement.dataset.theme||(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'))==='dark'?'light':'dark');
chrome.storage.local.get(['enter','theme']).then(d=>{$('#enter').checked=!!d.enter;if(d.theme)theme(d.theme)});

let notes=[];
chrome.storage.local.get('notes').then(d=>notes=d.notes||[]);
$('#notes').onclick=()=>{
  if(!notes.length)return say('Press ★ on a column to save an answer first.');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([notes.join('\n\n---\n\n')],{type:'text/markdown'}));a.download='arena-notes.md';a.click();
};
/* click a code block to copy it */
$('#lanes').addEventListener('click',e=>{const c=e.target.closest('pre');if(c&&!String(getSelection()))navigator.clipboard.writeText(c.textContent).then(()=>say('Code copied.'))});
/* paste a screenshot, or drop files anywhere on the Arena */
const attach=list=>{
  if(!list.length)return;
  const dt=new DataTransfer();[...$('#files').files,...list].forEach(f=>dt.items.add(f));$('#files').files=dt.files;say(dt.files.length+' file(s) attached.');
};
document.addEventListener('paste',e=>{const f=[...e.clipboardData.files];if(f.length){e.preventDefault();attach(f)}});
document.addEventListener('dragover',e=>e.preventDefault());
document.addEventListener('drop',e=>{e.preventDefault();attach([...e.dataTransfer.files])});
/* bring back the original four AIs without losing their chats */
$('#restore').onclick=()=>{
  if(lanes.some(l=>l.busy))return say('Wait for sending to finish.');
  const missing=DEFAULTS.filter(d=>!lanes.some(l=>l.name===d.name));
  if(!missing.length)return say('All four are already here.');
  if(lanes.length+missing.length>8)return say('Remove an AI first. The limit is 8.');
  lanes.push(...missing.map(d=>({...d})));save();draw();say('Restored.');
};

/* 1. tidy the toolbar into a More menu */
const menu=document.createElement('details');menu.id='more';menu.innerHTML='<summary>More ▾</summary><div></div>';
$('header').append(menu);const drop=menu.querySelector('div');
const item=(id,label,fn)=>{const b=document.createElement('button');b.id=id;b.textContent=label;b.onclick=fn;drop.append(b);return b};
['open','refresh','add','restore','export','notes','copyall','theme','smaller','bigger','clear'].forEach(id=>drop.append($('#'+id)));
document.addEventListener('click',e=>{if(!menu.contains(e.target))menu.open=false});

/* 2. turn every AI on */
item('allon','Turn all AIs ON',()=>{lanes.forEach(l=>l.off=false);save();draw();say('All AIs are ON.')});
/* 3. show only the latest question and answer */
item('latest','Latest only: off',()=>{const on=$('#lanes').classList.toggle('latest');$('#latest').textContent='Latest only: '+(on?'on':'off')});
/* 4. back up and restore saved prompts and notes */
item('backup','Back up prompts and notes',()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({prompts:mine,notes})],{type:'application/json'}));a.download='arena-backup.json';a.click()});
const pick=document.createElement('input');pick.type='file';pick.accept='.json';
pick.onchange=async()=>{try{
  const d=JSON.parse(await pick.files[0].text());
  for(const [k,v] of Object.entries(d.prompts||{}))if(typeof v==='string')mine[k]=v;
  notes=[...new Set([...notes,...(d.notes||[]).filter(n=>typeof n==='string')])];
  chrome.storage.local.set({prompts:mine,notes});fillPrompts();say('Backup restored.');
}catch(e){say('That is not an Arena backup file.')}pick.value=''};
item('import','Restore a backup',()=>pick.click());
/* 5. 25-minute study timer */
let timer=null;
item('study','Start 25-min study timer',()=>{
  const b=$('#study'),sum=menu.querySelector('summary');
  const stop=()=>{clearInterval(timer);timer=null;b.textContent='Start 25-min study timer';sum.textContent='More ▾'};
  if(timer){stop();return say('Timer stopped.')}
  const end=Date.now()+25*60000;
  timer=setInterval(()=>{const s=Math.round((end-Date.now())/1000);
    if(s<=0){stop();say('25 minutes done. Take a 5-minute break.');document.title='⏰ Take a break';return}
    sum.textContent='More ▾ '+Math.floor(s/60)+':'+String(s%60).padStart(2,'0')},1000);
  b.textContent='Stop study timer';say('Study timer started. Keep this tab open.');
});
/* 6. Alt+1 to Alt+8 turns a column on or off */
document.addEventListener('keydown',e=>{const m=e.altKey&&e.code.match(/^Digit([1-8])$/);if(m&&lanes[m[1]-1]){e.preventDefault();lanes[m[1]-1].el.querySelector('.tg').click()}});
/* 7. click one of your questions to reuse it */
$('#lanes').addEventListener('click',e=>{const q=e.target.closest('.me');if(q&&!String(getSelection())){$('#prompt').value=q.textContent;$('#prompt').focus();say('Question copied to the box. Edit it and send.')}});
/* 8. word counter */
const count=document.createElement('small');$('footer').append(count);
$('#prompt').addEventListener('input',()=>{const t=$('#prompt').value.trim();count.textContent=t?t.split(/\s+/).length+' words':''});
$('#send').addEventListener('click',()=>count.textContent='');
/* 9. ask before closing while answers are still coming */
addEventListener('beforeunload',e=>{if(lanes.some(l=>l.busy))e.preventDefault()});
/* 10. more quick prompts */
Object.assign(READY,{
'Quiz me':'Ask me 5 questions one by one on this topic and mark each answer:\n',
'Step-by-step plan':'Make a step-by-step plan with a simple timeline for:\n',
'Summarise':'Summarise this in 5 clear points:\n'});
fillPrompts();

/* answer language, remembered */
$('#lang').onchange=()=>chrome.storage.local.set({lang:$('#lang').value});
/* recent questions */
var recent;recent??=[];
const past=document.createElement('select');past.setAttribute('aria-label','Recent questions');drop.append(past);
function fillRecent(){past.replaceChildren(new Option('Recent questions…',''),...recent.map((q,i)=>new Option(q.replace(/\s+/g,' ').slice(0,40),i)))}
past.onchange=()=>{if(past.value!==''){$('#prompt').value=recent[past.value];$('#prompt').focus()}past.value='';menu.open=false};
/* Alt+Q quotes the selected text into the prompt */
document.addEventListener('keydown',e=>{const t=String(getSelection()).trim();if(e.altKey&&e.code==='KeyQ'&&t){e.preventDefault();$('#prompt').value='Regarding this: "'+t+'"\n'+$('#prompt').value;$('#prompt').focus()}});
/* one combined answer */
item('combine','Combine all answers',()=>{
  const got=lanes.filter(l=>!l.off&&l.history.at(-1)?.a&&!l.history.at(-1).err);if(got.length<2)return say('Get replies from at least two AIs first.');
  $('#prompt').value='@'+got[0].name+' Merge these into one clear answer without repetition:\n'+got.map(l=>'\n'+l.name+':\n'+l.history.at(-1).a.replace(/^@/gm,' @')).join('\n');say('Check it, then press Send.');
});
/* double-click a reply to vote for it, then see your scores */
let score={};
$('#lanes').addEventListener('dblclick',e=>{const a=e.target.closest('.ai');if(!a||e.target.closest('pre'))return;const L=lanes.find(l=>l.el.contains(a));if(a.dataset.voted)return;a.dataset.voted=1;score[L.name]=(score[L.name]||0)+1;chrome.storage.local.set({score});say('Vote added for @'+L.name)});
item('scores','My AI scores',()=>say(Object.entries(score).sort((a,b)=>b[1]-a[1]).map(([n,v])=>n+': '+v).join(' · ')||'Double-click a good reply to vote.'));
item('halt','Stop waiting for replies',()=>{lanes.forEach(L=>{if(L.pending){delete L.pending;L.stopped=true;status(L,'Stopped')}});say('Stopped watching. The AI tabs may still be writing.')});
item('down','Jump to latest',()=>lanes.forEach(L=>L.log.scrollTop=L.log.scrollHeight));
item('font','Reading font',()=>{const on=$('#lanes').classList.toggle('serif');chrome.storage.local.set({serif:on})});
/* press / to start typing */
document.addEventListener('keydown',e=>{if(e.key==='/'&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)){e.preventDefault();$('#prompt').focus()}});
/* the prompt box grows as you type */
$('#prompt').addEventListener('input',e=>{const p=e.target;p.style.height='auto';p.style.height=Math.min(p.scrollHeight+2,220)+'px'});
$('#send').addEventListener('click',()=>$('#prompt').style.height='');
chrome.storage.local.get(['lang','recent','score','serif']).then(d=>{$('#lang').value=d.lang||'';recent=d.recent||[];score=d.score||{};$('#lanes').classList.toggle('serif',!!d.serif);fillRecent()});

/* view toggles, remembered */
const toggle=(id,label,cls)=>{const set=on=>{document.body.classList.toggle(cls,on);b.textContent=label+': '+(on?'on':'off')};const b=item(id,label,()=>{const on=!document.body.classList.contains(cls);set(on);chrome.storage.local.set({[cls]:on})});set(false);chrome.storage.local.get(cls).then(d=>set(!!d[cls]))};
toggle('compact','Compact view','compact');
toggle('grid','Two columns per row','grid');
toggle('clamp','Shorten my questions','clamp');
toggle('sound','Sound when ready','sound');
new MutationObserver(()=>{if(document.title.startsWith('✓')&&document.body.classList.contains('sound')){const c=new AudioContext(),o=c.createOscillator();o.connect(c.destination);o.start();o.stop(c.currentTime+.25);o.onended=()=>c.close()}}).observe(document.querySelector('title'),{childList:true});

item('alloff','Turn all AIs OFF',()=>{lanes.forEach(l=>l.off=true);save();draw();say('All AIs are OFF.')});
/* Shift+click ON = only this AI. Shift+click Copy = whole chat */
$('#lanes').addEventListener('click',e=>{
  if(!e.shiftKey)return;const b=e.target.closest('.tg,.cp');if(!b)return;
  e.stopPropagation();const L=lanes.find(l=>l.el.contains(b));
  if(b.className==='tg'){lanes.forEach(l=>l.off=l!==L);save();draw();say('Only @'+L.name+' is ON.')}
  else navigator.clipboard.writeText(L.history.map(h=>'You: '+h.q+'\n\n'+h.a).join('\n\n')).then(()=>say('Whole chat copied.'));
},true);
/* undo Clear or New chats (on this screen only) */
let old=null;
for(const id of ['clear','fresh'])$('#'+id).addEventListener('click',e=>{if(e.target.textContent.startsWith('Click again'))old=lanes.map(l=>[l.name,[...l.history]])},true);
item('undo','Undo clear',()=>{if(!old)return say('Nothing to undo.');for(const [n,h] of old){const L=lanes.find(l=>l.name===n);if(L)L.history=[...h,...L.history]}old=null;save();draw();say('Messages are back on screen.')});
item('wipe','Clear the prompt box',()=>{$('#prompt').value='';$('#prompt').style.height='';chrome.storage.local.remove('draft')});
item('nofiles','Remove attached files',()=>{$('#files').value='';say('Files removed.')});
$('#files').addEventListener('change',()=>say([...$('#files').files].map(f=>f.name).join(', ')));
item('print','Print or save as PDF',()=>{menu.open=false;print()});
/* notes inside the Arena */
const sheet=document.createElement('dialog');sheet.className='sheet';document.body.append(sheet);
const show=t=>{sheet.innerHTML='<div></div><form method="dialog"><button>Close</button></form>';sheet.firstChild.textContent=t;sheet.showModal()};
item('view','View notes',()=>show(notes.join('\n\n———\n\n')||'No notes yet. Press ★ on a column.'));
item('unnote','Delete last note',()=>{if(!notes.length)return say('No notes to delete.');notes.pop();chrome.storage.local.set({notes});say('Last note deleted.')});
item('top','Jump to first message',()=>lanes.forEach(L=>L.log.scrollTop=0));
item('rest','Start 5-min break',()=>{say('Break started.');setTimeout(()=>{say('Break over. Back to work.');document.title='⏰ Break over'},300000)});
item('help','Keyboard shortcuts',()=>show(['Ctrl+Enter: send','/: type a prompt','↑: last question','Ctrl+K: search chats','Alt+C: copy all answers','Alt+Q: quote selected text','Alt+1 to 8: AI on or off','Shift+click ON: only that AI','Shift+click Copy: whole chat','Esc: leave full width'].join('\n')));
document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.code==='KeyK'){e.preventDefault();$('#find').focus()}
  if(e.altKey&&e.code==='KeyC'){e.preventDefault();$('#copyall').click()}
});

const send1=$('#send').onclick;
$('#send').onclick=()=>{send1();setTimeout(()=>{if(!$('#prompt').value){count.textContent='';$('#prompt').style.height=''}},500)};
addEventListener('offline',()=>say('You are offline. Messages will not send.'));
addEventListener('online',()=>say('Back online.'));
item('retry','Retry failed AIs',()=>{
  const bad=lanes.filter(l=>!l.off&&!l.busy&&l.history.at(-1)?.err);
  if(!bad.length)return say('Nothing has failed.');
  bad.forEach(l=>ask(l,l.history.at(-1).q,[]));say('Retrying '+bad.map(l=>'@'+l.name).join(', ')+' (files are not resent).');
});
item('today','Messages sent today',()=>{const d=new Date().toDateString();say(lanes.map(l=>l.name+': '+l.history.filter(h=>h.at&&new Date(h.at).toDateString()===d).length).join(' · '))});
item('reset','Reset view settings',async()=>{await chrome.storage.local.remove(['compact','grid','clamp','sound','serif','theme','size','enter','length','lang']);location.reload()});

/* professional tools */
var context;context??='';
const dlg=document.createElement('dialog');dlg.className='sheet';dlg.innerHTML='<p></p><textarea rows="4"></textarea><br><button>OK</button> <button>Cancel</button>';document.body.append(dlg);
const askText=(label,val='')=>new Promise(res=>{const [p,ta,,ok,no]=dlg.children;p.textContent=label;ta.value=val;const end=v=>{dlg.close();res(v)};ok.onclick=()=>end(ta.value.trim());no.onclick=()=>end(null);dlg.oncancel=()=>res(null);dlg.showModal()});

/* 1. project context added to every message */
item('ctx','My project context',async()=>{menu.open=false;const v=await askText('Added to every message. Leave empty to turn off. Do not put passwords or private numbers here.',context);if(v!==null){context=v;chrome.storage.local.set({context});say(v?'Context is ON.':'Context is OFF.')}});

/* 2 and 3. judge choice and automatic compare */
const judge=document.createElement('select');judge.setAttribute('aria-label','Judge AI');drop.append(judge);
const fillJudge=()=>{const v=judge.value;judge.replaceChildren(new Option('Judge: first AI that is ON',''),...lanes.map(l=>new Option('Judge: '+l.name,l.name)));judge.value=v;if(judge.selectedIndex<0)judge.value=''};
menu.addEventListener('toggle',fillJudge);
toggle('auto','Auto compare','auto');
const good=()=>lanes.filter(l=>!l.off&&l.history.at(-1)?.a&&!l.history.at(-1).err);
const answers=list=>list.map(l=>'\nAnswer from '+l.name+':\n'+l.history.at(-1).a).join('\n');

/* 4 and 5. {{blanks}} and a queue of questions split by --- */
let queue=[],review=false;
const send2=$('#send').onclick;
$('#send').onclick=async()=>{
  const p=$('#prompt');let v=p.value;
  for(const [tag,name] of [...v.matchAll(/\{\{([^{}]+)\}\}/g)]){if(!v.includes(tag))continue;const x=await askText('Fill in: '+name);if(x===null)return;v=v.split(tag).join(x)}
  const parts=v.split(/^---\s*$/m).map(x=>x.trim()).filter(Boolean);
  if(parts.length>1){queue=parts.slice(1);v=parts[0];say(queue.length+' question(s) waiting in the queue.')}
  p.value=v;review=true;send2();
};
new MutationObserver(()=>{
  if(!document.title.startsWith('✓'))return;
  if(review){review=false;const got=good(),j=lanes.find(l=>l.name===judge.value&&!l.off)||got[0];
    if(document.body.classList.contains('auto')&&got.length>1&&!j.busy){ask(j,'Compare these answers, point out mistakes and give one best answer.\n'+answers(got),[]);return}}
  if(queue.length){$('#prompt').value=queue.shift();$('#send').onclick()}
}).observe(document.querySelector('title'),{childList:true});
$('#halt').addEventListener('click',()=>{queue=[];review=false});

/* 6. second round: each AI improves its answer after seeing the others */
item('round','Second round (improve answers)',()=>{
  const got=good();if(got.length<2)return say('Get replies from at least two AIs first.');
  if(got.some(l=>l.busy))return say('Wait for sending to finish.');
  got.forEach(l=>ask(l,'Other AIs answered the same question as below. Check them and give your improved final answer.\n'+answers(got.filter(x=>x!==l)),[]));
});

/* 7. sessions: keep one screen per project */
let sessions={};
const open1=document.createElement('select');open1.setAttribute('aria-label','Open a session');
const fillSessions=()=>open1.replaceChildren(new Option('Open session…',''),...Object.keys(sessions).map(k=>new Option(k,k)));
item('keepses','Save session',async()=>{menu.open=false;const n=await askText('Name this session, for example DBMS exam');if(!n)return;sessions[n]=Object.fromEntries(lanes.map(l=>[l.name,l.history]));chrome.storage.local.set({sessions});fillSessions();say('Session saved.')});
drop.append(open1);
open1.onchange=()=>{const d=sessions[open1.value];open1.value='';if(!d)return;if(lanes.some(l=>l.busy))return say('Wait for sending to finish.');lanes.forEach(l=>{l.history=structuredClone(d[l.name]||[]);delete l.pending});save();draw();say('Session shown. The chats inside the AI tabs are unchanged.')};

/* 8. clean HTML report */
item('report','Download report',()=>{
  const e=t=>t.replace(/&/g,'&amp;').replace(/</g,'&lt;');
  const body=lanes.map(l=>'<h2>'+e(l.name)+'</h2>'+l.history.filter(h=>!h.err).map(h=>'<blockquote>'+e(h.q)+'</blockquote>'+md(h.a)).join('')).join('<hr>');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['<!doctype html><meta charset="utf-8"><title>Arena report</title><body style="font:16px/1.6 system-ui;max-width:760px;margin:30px auto;padding:0 16px"><h1>MyAI Arena report</h1>'+body],{type:'text/html'}));a.download='arena-report.html';a.click();
});

/* 9. command palette: Alt+P */
const pal=document.createElement('dialog');pal.className='sheet';pal.innerHTML='<input placeholder="Type an action, then press Enter" aria-label="Find an action"><div></div>';document.body.append(pal);
const [find1,list1]=pal.children;
const fillPal=()=>list1.replaceChildren(...[...document.querySelectorAll('header button,#more button')].filter(b=>b.textContent.toLowerCase().includes(find1.value.toLowerCase())).map(b=>{const x=document.createElement('button');x.textContent=b.textContent;x.onclick=()=>{pal.close();b.click()};return x}));
find1.oninput=fillPal;find1.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();list1.firstChild?.click()}};
document.addEventListener('keydown',e=>{if(e.altKey&&e.code==='KeyP'){e.preventDefault();find1.value='';fillPal();pal.showModal()}});

/* 10. first-run guide */
const guide='Welcome to MyAI Arena\n\n1. Open AI tabs (in More) and sign in to each AI.\n2. Type a question and press Send.\n3. Use @name to ask only one AI.\n4. Press Alt+P to find any action.\n5. Use --- on its own line to queue questions, and {{topic}} to be asked for a value.\n\nPrivacy: your messages go to the AI sites you use. Chats and notes are saved in this browser. Automating AI sites may break their terms.';
item('guide','Guide and privacy',()=>show(guide));
chrome.storage.local.get(['context','sessions','seen']).then(d=>{context=d.context||'';sessions=d.sessions||{};fillSessions();if(!d.seen){show(guide);chrome.storage.local.set({seen:true})}});
