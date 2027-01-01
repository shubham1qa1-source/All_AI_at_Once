/* Extra features. To switch them all off, remove the extra.js line from app.html */
(()=>{
const put=t=>{menu.open=false;$('#prompt').value=t;$('#prompt').focus();say('Check it, then press Send.')};
const latest=()=>good().map(l=>l.history.at(-1).a);
const fromAnswer=(id,label,ask1)=>item(id,label,()=>{const g=good()[0];if(!g)return say('Get an answer first.');put('@'+g.name+' '+ask1+':\n\n'+g.history.at(-1).a.replace(/^@/gm,' @'))});
const download=(name,text)=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:'text/plain'}));a.download=name;a.click()};
const copy=(t,msg)=>t?navigator.clipboard.writeText(t).then(()=>say(msg)):say('Nothing to copy yet.');
const codes=()=>latest().flatMap(a=>[...a.matchAll(/```\n?([\s\S]*?)```/g)].map(m=>m[1].trim())).join('\n\n');
const head=t=>{const b=document.createElement('b');b.textContent=t;b.style.cssText='width:100%;opacity:.6';drop.append(b)};

head('Study');
fromAnswer('cards','Make flashcards','Turn this into 10 question and answer flashcards');
fromAnswer('quiz','Quiz me on this answer','Quiz me on this, one question at a time');
fromAnswer('simple','Simplify this answer','Explain this so a beginner understands it');
fromAnswer('trans','Translate answer to Gujarati','Translate this into Gujarati');
item('better','Improve my question',()=>{const t=$('#prompt').value.trim();if(!t)return say('Type your question first.');put('Rewrite this question to be clearer, then answer it:\n'+t)});
item('revise','Revise from my notes',()=>notes.length?put('Ask me questions to revise this note:\n\n'+notes[Math.floor(Math.random()*notes.length)].replace(/^@/gm,' @')):say('Save a note with ★ first.'));

head('Plan');
const exam=document.createElement('small');$('header h1').after(exam);
const countdown=d=>{const n=Math.ceil((new Date(d+'T00:00')-Date.now())/864e5);exam.textContent=d&&n>=0?n+' days to exam':''};
item('exam','Set exam date',async()=>{menu.open=false;const d=await askText('Exam date as YYYY-MM-DD. Leave empty to remove.');if(d===null)return;if(d&&isNaN(new Date(d)))return say('Use the form YYYY-MM-DD.');chrome.storage.local.set({exam:d});countdown(d)});
const pad=(id,label,help)=>item(id,label,async()=>{menu.open=false;const old=(await chrome.storage.local.get(id))[id]||'';const v=await askText(help,old);if(v!==null){chrome.storage.local.set({[id]:v});say('Saved.')}});
pad('todo','My to-do list','One task per line. Delete a line when it is done.');
pad('scratch','Scratchpad','Rough notes, saved in this browser.');
item('remind','Remind me later',async()=>{menu.open=false;const m=Number(await askText('Remind me after how many minutes? Keep the Arena open.'));if(!(m>0&&m<=600))return say('Enter minutes from 1 to 600.');setTimeout(()=>{document.title='⏰ Reminder';show('Your '+m+'-minute reminder.')},m*60000);say('Reminder set.')});

head('View');
toggle('focus','Focus mode','focus');toggle('wide2','Wide columns','wide2');toggle('contrast','High contrast','contrast');toggle('sync','Scroll together','sync');
let busy=false;
$('#lanes').addEventListener('scroll',e=>{if(busy||!document.body.classList.contains('sync')||!e.target.classList.contains('log'))return;busy=true;const r=e.target.scrollTop/Math.max(1,e.target.scrollHeight-e.target.clientHeight);for(const l of lanes)if(l.log!==e.target)l.log.scrollTop=r*(l.log.scrollHeight-l.log.clientHeight);requestAnimationFrame(()=>busy=false)},true);
item('short','Show shortest answer',()=>{const g=good().sort((a,b)=>a.history.at(-1).a.length-b.history.at(-1).a.length)[0];g?g.el.querySelector('.big').click():say('Get an answer first.')});

head('Use answers');
item('code','Copy code only',()=>copy(codes(),'Code copied.'));
item('codefile','Download code',()=>{const c=codes();c?download('arena-code.txt',c):say('No code in the latest answers.')});
item('plain','Copy as plain text',()=>copy(latest().join('\n\n').replace(/[#*`]/g,''),'Copied as plain text.'));
item('google','Search selected text',()=>say('Select text, then press Alt+G.'));
document.addEventListener('keydown',e=>{const t=String(getSelection()).trim();if(e.altKey&&e.code==='KeyG'&&t){e.preventDefault();chrome.tabs.create({url:'https://www.google.com/search?q='+encodeURIComponent(t.slice(0,200))})}});

/* privacy guard: asks twice before sending something that looks secret */
const send3=$('#send').onclick;let warned='';
$('#send').onclick=()=>{const v=$('#prompt').value;if(v!==warned&&/(password|passwd|otp|cvv|pin)\s*(is|:|=)\s*\S+|\b(\d[ -]?){12,19}\b/i.test(v)){warned=v;return say('This looks like a password or ID number. Remove it, or press Send again to send anyway.')}return send3()};

chrome.storage.local.get('exam').then(d=>countdown(d.exam||''));
})();
