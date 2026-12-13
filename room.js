'use strict';
const $ = id => document.getElementById(id);
const client = window.supabase.createClient(teaRoomConfig.url, teaRoomConfig.key, {
  auth: {storageKey: 'kartechnic-tea-room-auth', flowType: 'pkce'}
});
let userId, member, current, epoch = 0, topicLimit = 30, replyLimit = 50;
const status = message => { $('status').textContent = message; };
const show = (id, visible) => { $(id).hidden = !visible; };
function element(tag, content, className) {
  const node = document.createElement(tag);
  node.textContent = content;
  if (className) node.className = className;
  return node;
}
function action(label, handler) {
  const b = element('button', label, 'link');
  b.type = 'button';
  b.onclick = () => run(b,handler);
  return b;
}
async function run(button, work) {
  button.disabled = true;
  try { await work(); }
  catch (error) { status(error.message || 'Please try again.'); }
  finally { button.disabled = false; }
}
function form(id, work) {
  $(id).onsubmit = event => {
    event.preventDefault();
    run($(id).querySelector('button'), () => work(new FormData($(id))));
  };
}
function checked(result) {
  if (result.error) throw result.error;
  return result.data;
}
function byline(row) {
  const name = row.person ? row.person.display_name + ' · ' + row.person.branch : 'KarTechnic';
  return element('p', name + ' · ' + new Date(row.created_at).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'}), 'meta');
}
const fields = '*,person:tea_members(display_name,branch)';
async function list() {
  const version = ++epoch;
  const [pinned, ordinary] = await Promise.all([
    client.from('tea_topics').select(fields).eq('pinned',true),
    client.from('tea_topics').select(fields).eq('pinned',false).order('created_at',{ascending:false}).order('id').limit(topicLimit+1)
  ]);
  const pins = checked(pinned), topics = checked(ordinary);
  if (version !== epoch) return;
  function card(row) {
    const article = element('article','',row.pinned?'pinned':'');
    if (row.pinned) article.append(element('span','Pinned discussion','eyebrow'));
    const heading = element('h3','');
    heading.append(action(row.title, () => openTopic(row)));
    article.append(heading, byline(row), element('p',row.body,'body'));
    return article;
  }
  $('pin').replaceChildren(...pins.map(card));
  $('topics').replaceChildren(...topics.slice(0,topicLimit).map(card));
  if (!topics.length) $('topics').append(element('p','No topics yet.'));
  show('more',topics.length>topicLimit);
}
async function downloadBrief() {
  const file = checked(await client.from('tea_files').select('filename,docx_base64').eq('topic_id',current.id).single());
  const data = Uint8Array.from(atob(file.docx_base64), c=>c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([data],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}));
  const a = document.createElement('a'); a.href=url; a.download=file.filename; a.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
async function replies() {
  const version = ++epoch;
  const data = checked(await client.from('tea_replies').select(fields).eq('topic_id',current.id).order('created_at',{ascending:false}).order('id').limit(replyLimit+1));
  if (version !== epoch) return;
  $('replies').replaceChildren(...data.slice(0,replyLimit).reverse().map(row=>{
    const article = element('article',''); article.append(byline(row),element('p',row.body,'body')); return article;
  }));
  if (!data.length) $('replies').append(element('p','Be the first to reply.'));
  show('older',data.length>replyLimit);
}
async function openTopic(row) {
  current=row; replyLimit=50; $('reply').reset(); status('');
  $('detail').replaceChildren(element('h2',row.title),byline(row),element('p',row.body,'body'));
  if(row.pinned) $('detail').append(action('Download the design brief (.docx)',downloadBrief));
  $('replies').replaceChildren(); show('older',false); show('room',false); show('thread',true);
  await replies();
}
async function session(session) {
  const id = session?.user.id || null;
  if (id === userId) return;
  userId=id; member=null; current=null; ++epoch;
  $('compose').reset(); $('reply').reset(); show('compose',false); $('new').setAttribute('aria-expanded','false');
  show('login',!id); show('logout',!!id); show('room',false); show('thread',false); status('');
  if (!id) return;
  const record = checked(await client.from('tea_members').select('display_name,branch').eq('user_id',id).eq('active',true).maybeSingle());
  if (userId !== id) return;
  if (!record) { status('This account needs staff access. Contact your workshop manager.'); return; }
  member=record; $('identity').textContent=record.display_name+' · '+record.branch;
  show('room',true); await list();
}
client.auth.onAuthStateChange((_,s)=>setTimeout(()=>session(s).catch(e=>{status(e.message);userId=undefined;}),0));
const passwordInput = $('signin').elements.password;
$('signin-mode').onclick = () => {
  const usePassword = passwordInput.disabled;
  passwordInput.disabled = !usePassword;
  passwordInput.required = usePassword;
  passwordInput.value = '';
  show('password-label', usePassword);
  $('signin-submit').textContent = usePassword ? 'Sign in' : 'Send sign-in link';
  $('signin-mode').textContent = usePassword ? 'Use an email link' : 'Use my existing password';
  $('signin-mode').setAttribute('aria-expanded', String(usePassword));
  status('');
  (usePassword ? passwordInput : $('signin').elements.email).focus();
};
form('signin', async f => {
  const email = f.get('email').trim();
  if (f.has('password')) {
    checked(await client.auth.signInWithPassword({email, password: f.get('password')}));
    passwordInput.value = '';
    return;
  }
  const result = await client.auth.signInWithOtp({email,options:{shouldCreateUser:false,emailRedirectTo:location.origin+location.pathname}});
  if (result.error?.status === 429) {
    status('Too many sign-in email requests. Use your existing password or try again later.');
    return;
  }
  checked(result);
  status('Check your inbox and open the sign-in link in this browser.');
});
$('logout').onclick=()=>run($('logout'),async()=>checked(await client.auth.signOut({scope:'local'})));
$('new').onclick=()=>{const open=$('compose').hidden;show('compose',open);$('new').setAttribute('aria-expanded',String(open));if(open)$('compose').elements.title.focus();};
form('compose',async f=>{
  checked(await client.from('tea_topics').insert({title:f.get('title').trim(),body:f.get('body').trim()}));
  $('compose').reset(); show('compose',false); $('new').setAttribute('aria-expanded','false'); status('Topic posted.'); await list();
});
form('reply',async f=>{
  const id=current.id;
  checked(await client.from('tea_replies').insert({topic_id:id,body:f.get('body').trim()}));
  if(current?.id===id){$('reply').reset();status('Reply posted.');await replies();}
});
$('back').onclick=()=>run($('back'),async()=>{current=null;show('thread',false);show('room',true);status('');await list();});
$('more').onclick=()=>run($('more'),async()=>{topicLimit+=30;await list();});
$('older').onclick=()=>run($('older'),async()=>{replyLimit+=50;await replies();});
setInterval(()=>{if(member&&!document.hidden)(current?replies():list()).catch(e=>status(e.message));},15000);
