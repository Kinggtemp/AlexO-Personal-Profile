// Afterword app: the journal's interface, for any number of accounts. Data access goes through backend.js.
import {TYPES,isChar,media,TK,SLUG,STATUS,esc,pad,today,MAX,newId,clean,ID_RE} from "./model.js";
import {makeBackend} from "./backend.js";
const $=id=>document.getElementById(id);
// Browser storage. Each account's entries and unsaved changes are kept under its own key, and removed on sign-out,
// so a shared browser never shows one person's collection to another. Display settings are shared.
const LSF="afterword.app.feat",LSM="afterword.app.mini",LSV="afterword.app.view";
let LS="afterword.app.local",LSP="afterword.app.unsaved.local";
const greet=()=>{const h=new Date().getHours();return h>=5&&h<12?"Good morning":h>=12&&h<18?"Good afternoon":"Good evening"};
const listJoin=a=>a.length<2?a.join(""):a.slice(0,-1).join(", ")+" and "+a[a.length-1];
const ICON={home:'<path d="M3 11l9-7 9 7v8.5a1.5 1.5 0 0 1-1.5 1.5H15v-6H9v6H4.5A1.5 1.5 0 0 1 3 19.5z"/>',"hall-of-fame":'<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z"/>',backlog:'<path d="M6.5 3.5h11v17l-5.5-3.6-5.5 3.6z"/>',library:'<path d="M4 6h16M4 12h16M4 18h10"/>',profile:'<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c.8-3.6 4-5.5 7.5-5.5s6.7 1.9 7.5 5.5"/>'};
const ROUTES={home:"Home","hall-of-fame":"Hall of Fame",backlog:"Backlog",library:"Library",quotes:"Quotes",reviews:"Reviews",profile:"Profile"};
ICON.quotes='<path d="M5 7h5v5c0 3-1.6 5-4.5 6M14 7h5v5c0 3-1.6 5-4.5 6"/>';ICON.reviews='<path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17z"/>';

const PAGE=60;
let items=[],db=null,assets=null,mode="local",me="",filt={status:"",sort:"updated",q:"",view:"grid",limit:PAGE},featIdx=0,editId=null,undo=null,pend=null,pendUrl="",dropCover=false,lastRoute="",opener=null;
// sync state: conn is local | loading | slow | ok | error. pending holds writes not yet confirmed (id -> item, or null for a delete); failed holds the ids whose last write failed.
let conn="local",unsub=null,loadT=0,stale=[];const pending=new Map(),failed=new Set();
// account state: auth is checking | none (no backend: this browser only) | out | in | error. prof is the signed-in profile.
let be=null,user=null,auth="checking",prof={name:"",handle:null,visibility:"private"},pub={handle:"",state:"",data:null};
// images are private: urls maps an image id to a temporary address; asked holds ids already requested
const urls=new Map(),asked=new Set();
// the demo backend (demo.js): a fictional collection in this browser, with Reset in place of sign-out and account deletion
const demo=()=>!!(be&&be.demo);
try{if(localStorage.getItem(LSV)==="list")filt.view="list";featIdx=+localStorage.getItem(LSF)||0;if(localStorage.getItem(LSM)==="1")$("app").classList.add("mini")}catch(e){}
function loadStale(){stale=[];try{const s=JSON.parse(localStorage.getItem(LSP)||"[]");if(Array.isArray(s))stale=s.filter(x=>Array.isArray(x)&&typeof x[0]==="string"&&ID_RE.test(x[0])).map(([id,it])=>[id,it&&typeof it==="object"?clean({...it,id}):null])}catch(e){}}

function loadLocal(){try{const v=JSON.parse(localStorage.getItem(LS));if(Array.isArray(v))return v}catch(e){}return null}
function saveLocal(){try{localStorage.setItem(LS,JSON.stringify(items))}catch(e){}}
function rankPut(it,fav,oldType){const clash=fav?items.find(x=>x.type===it.type&&x.fav===fav&&x.id!==it.id):null;const swap=clash?{...clash,fav:oldType===it.type?(items.find(x=>x.id===it.id)?.fav||0):0}:null;return swap?put({...it,fav},swap):put({...it,fav})}
function moveRank(t,id,to){const slots=[1,2,3,4,5].map(n=>items.find(i=>i.type===t&&i.fav===n)||null);const from=slots.findIndex(x=>x&&x.id===id);
 if(from<0||to<1||to>5||from===to-1)return false;const j=to-1,mover=slots[from];
 if(!slots[j]){slots[j]=mover;slots[from]=null}else{slots.splice(from,1);slots.splice(j,0,mover)}
 const changed=[];slots.forEach((x,i)=>{if(x&&x.fav!==i+1)changed.push({...x,fav:i+1})});if(!changed.length)return false;
 const before=changed.map(c=>({...items.find(i=>i.id===c.id)}));settle={id:mover.id,at:performance.now()};put(...changed);toast(`Moved ${mover.title} to #${to}`,()=>put(...before));return true}
// Replaces the collection in one step: one render, then every delete and write goes through sync().
async function replaceAll(list){list=list.map(clean);const keep=new Set(list.map(x=>x.id)),gone=items.filter(it=>!keep.has(it.id)).map(it=>it.id);
 items=list.slice();render();saveLocal();if(mode==="db")await sync([...gone.map(id=>[id,null]),...list.map(it=>[it.id,it])])}
// Unsaved changes are kept on this device (failed writes only) so a reload can offer them again.
function savePending(){try{const keepStale=stale.filter(([id])=>!pending.has(id)),bad=[...pending].filter(([id])=>failed.has(id));const all=[...keepStale,...bad];all.length?localStorage.setItem(LSP,JSON.stringify(all)):localStorage.removeItem(LSP)}catch(e){}}
async function sync(ops){for(const [id,it] of ops)pending.set(id,it);let fail=null;
 for(const [id,it] of ops){try{if(!db)throw new Error("not connected");const ref=db.collection("items").doc(id);if(it)await ref.set(it);else await ref.delete();if(pending.get(id)===it){pending.delete(id);failed.delete(id)}}catch(e){fail=fail||e;failed.add(id)}}
 savePending();renderBar();return !fail}
function retry(){if(!db)connect();else if(conn!=="ok")listen();const bad=[...pending].filter(([id])=>failed.has(id));if(bad.length)sync(bad)}
async function put(...its){its=its.map(clean);for(const it of its){const i=items.findIndex(x=>x.id===it.id);if(i<0)items.push(it);else items[i]=it}render();saveLocal();
 if(mode==="db")await sync(its.map(it=>[it.id,it]))}
async function remove(id){const it=items.find(x=>x.id===id);items=items.filter(x=>x.id!==id);render();saveLocal();if(mode==="db")await sync([[id,null]]);return it}

// Uploaded images: the address of an image id, or "" while it's unknown (the generated poster is shown instead).
// Image addresses are cached by id. Another person's images (on their public profile) are cached under
// "<owner>/<id>", so they can never be mixed up with this account's own images of the same name.
let imgOwner=null;
const imgKey=(id,owner)=>owner&&owner!==(user&&user.id)?owner+"/"+id:id;
const img=id=>{const u=id&&urls.get(imgKey(id,imgOwner));return u?esc(u):""};
const hasBd=it=>!!(it.backdrop&&img(it.backdrop));
// Asks for addresses of images not seen yet, in one batch, then draws again. Ids that fail are not asked again.
async function signImages(list,owner){if(!be||be.mode!=="cloud")return;const k=id=>imgKey(id,owner);const ids=[...new Set(list.flatMap(i=>[i.cover,i.backdrop]).filter(id=>id&&!asked.has(k(id))))];if(!ids.length)return;
 ids.forEach(id=>asked.add(k(id)));try{const got=await be.sign(ids,owner);let n=0;for(const [id,u] of got){urls.set(k(id),u);n++}if(n)render()}catch(e){ids.forEach(id=>asked.delete(k(id)))}}
// generated poster covers
const hash=s=>{let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0};
function art(it){let x=hash(it.title+it.type)%2147483646+1;const r=()=>(x=x*16807%2147483647)/2147483647;r();r();
 const c=`var(--${it.type})`,m=Math.floor(r()*4);let g="";
 if(it.type==="char"){g=Array.from({length:7},(_,i)=>`<circle cx="100" cy="120" r="${60+i*26}" fill="none" stroke="#000" stroke-width="6" opacity=".14"/>`).join("")+`<circle cx="100" cy="112" r="42" fill="#000" opacity=".32"/><path d="M14 300 C16 206 58 170 100 170 C142 170 184 206 186 300Z" fill="#000" opacity=".32"/>`}
 else if(m===0){const cx=60+r()*80,cy=80+r()*50,rad=46+r()*30;g=`<circle cx="${cx}" cy="${cy}" r="${rad}" fill="#fff" opacity=".2"/>`+[0,1,2,3,4].map(i=>`<rect x="0" y="${170+i*16}" width="200" height="${5+i*2}" fill="#000" opacity=".22"/>`).join("")}
 else if(m===1){const a=-60+r()*120;g=`<g transform="rotate(${a.toFixed(0)} 100 150)">`+Array.from({length:14},(_,i)=>`<rect x="-120" y="${-140+i*42}" width="440" height="${8+r()*16}" fill="#000" opacity=".2"/>`).join("")+`</g>`}
 else if(m===2){const cx=r()*200,cy=r()*190;g=Array.from({length:9},(_,i)=>`<circle cx="${cx}" cy="${cy}" r="${24+i*24}" fill="none" stroke="#000" stroke-width="7" opacity=".18"/>`).join("")}
 else{g=[0,1,2].map(i=>{let p=`0,300 0,${150+i*40}`;for(let k=1;k<=4;k++)p+=` ${k*50-25+r()*20},${110+i*40+r()*50} ${k*50},${150+i*40+r()*30}`;return `<polygon points="${p} 200,300" fill="#000" opacity="${.16+i*.09}"/>`}).join("")}
 const words=it.title.replace(/:.*/,"").split(/\s+/),lines=[];for(const w of words){const l=lines[lines.length-1];if(l&&(l+" "+w).length<=11)lines[lines.length-1]=l+" "+w;else lines.push(w)}
 const L=lines.slice(0,4),long=Math.max(...L.map(s=>s.length)),fs=long<=6?32:long<=9?27:long<=12?22:18,lh=fs*1.05;
 const tx=L.map((s,i)=>`<text x="14" y="${(284-(L.length-1-i)*lh).toFixed(1)}">${esc(s)}</text>`).join("");
 return `<svg viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="200" height="300" fill="${c}" style="filter:hue-rotate(${Math.round(r()*40-20)}deg) brightness(${(.72+r()*.22).toFixed(2)}) saturate(.9)"/>${g}<rect width="200" height="300" fill="url(#shade)"/><text x="14" y="26" font-family="Inter,sans-serif" font-size="15" font-weight="600" fill="#fff" opacity=".85">${TYPES[it.type].n}</text><g font-family="Sora,sans-serif" font-weight="800" font-size="${fs}" fill="#fff" letter-spacing="-.6">${tx}</g></svg>`}
const cvImg=(src,alt,lazy=true)=>{const l=lazy?' loading="lazy"':"";return `<img class="cvbg" src="${src}" alt="" aria-hidden="true"${l}><img class="cvfit" src="${src}" alt="${alt}"${l}>`};
const cover=it=>{const src=img(it.cover);return `<div class="cv">${src?cvImg(src,`Cover of ${esc(it.title)}`):art(it)}</div>`};
const rate=it=>it.rating!=null?`${esc(it.rating)}/10`:"Not rated";

// routing
function route(){let h=location.hash.slice(1);try{h=decodeURIComponent(h)}catch(e){}if(/^u\/[a-z0-9_]{3,30}$/.test(h))return h;if(/^t-/.test(h)&&items.some(i=>"t-"+i.id===h))return h;return ROUTES[h]||SLUG[h]?h:"home"}
const itemOf=r=>/^t-/.test(r)?items.find(i=>"t-"+i.id===r):null;
let editing={};
const catOf=r=>SLUG[r]||"";
const plur=t=>t==="tv"?"TV shows":TYPES[t].p.toLowerCase();

// shared pieces
function statsHTML(list,t){const vm=list.filter(media),done=vm.filter(i=>i.status==="done"),rated=vm.filter(i=>i.rating!=null);
 const avg=rated.length?(rated.reduce((s,i)=>s+i.rating,0)/rated.length).toFixed(1):"–";
 const mix=TK.filter(k=>k!=="char").map(k=>[k,items.filter(i=>i.type===k).length]).filter(x=>x[1]);
 const cells=t==="char"?((w)=>[[list.length,list.length===1?"favourite character":"favourite characters"],[w,w===1?"world they come from":"worlds they come from"]])(new Set(list.map(i=>i.from.toLowerCase()).filter(Boolean)).size):[[vm.length,t?(vm.length===1?TYPES[t].one:plur(t))+" in your collection":(vm.length===1?"title":"titles")+" in your collection"],[done.length,"finished"],t?[vm.filter(i=>i.status==="active").length,"on the go"]:[items.filter(isChar).length,items.filter(isChar).length===1?"favourite character":"favourite characters"],[avg,rated.length?`average of ${rated.length} rated`:"average rating"]];
 return `<div class="stats">${cells.map(s=>`<div><b>${s[0]}</b><span>${s[1]}</span></div>`).join("")}${!t&&mix.length?`<div class="mix"><span>Collection mix</span><div class="strip">${mix.map(([k,n])=>`<i style="--c:var(--${k});flex:${n}" title="${TYPES[k].p}: ${n}"></i>`).join("")}</div><div class="legend">${mix.map(([k,n])=>`<span style="--c:var(--${k})">${TYPES[k].p} ${n}</span>`).join("")}</div></div>`:""}</div>`}
const EICON={go:'<path d="M8 5.5v13l10.5-6.5z"/>',backlog:ICON.backlog,star:ICON["hall-of-fame"],search:'<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',plus:'<path d="M12 5v14M5 12h14"/>'};
const empty=(text,btn,ic="plus")=>`<div class="empty"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${EICON[ic]}</svg><span>${text}</span>${btn||""}</div>`;
const STAR='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z"/></svg>';
// one media card, used everywhere: cover (2:3), status badge, title, category, rating, optional rank and action
const ARW={l:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>',r:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>'};
function card(it,o={}){const c=isChar(it),id=esc(it.id);
 const badge=!c&&it.status!=="done"&&!o.noBadge?`<span class="bdg ${it.status}">${STATUS[it.status]}</span>`:"";
 const rt=!c&&it.rating!=null?`<span class="rt">${STAR}${esc(it.rating)}</span>`:"";
 const meta=o.meta!=null?`<span>${esc(o.meta)}</span>`:c?`<span>${esc(it.from||"Character")}</span>`:`<i class="dot"></i><span>${TYPES[it.type].n}${rt?" · "+rt:it.status==="done"?" · Not rated":""}</span>`;
 const label=`${o.rank?"Number "+o.rank+": ":""}${it.title}, ${TYPES[it.type].n}${c?"":", "+STATUS[it.status]}${!c&&it.rating!=null?", rated "+it.rating+" out of 10":""}`;
 const mv=o.dnd&&o.rank?`<div class="mv"><button id="mv-${id}-l" data-mv="${id}:-1"${o.rank===1?" disabled":""} aria-label="${o.rank===1?esc(it.title)+" is already number 1":"Move "+esc(it.title)+" up to number "+(o.rank-1)}">${ARW.l}</button><button id="mv-${id}-r" data-mv="${id}:1"${o.rank===5?" disabled":""} aria-label="${o.rank===5?esc(it.title)+" is already number 5":"Move "+esc(it.title)+" down to number "+(o.rank+1)}">${ARW.r}</button></div>`:"";
 const sd=o.dnd&&settle.id===it.id?performance.now()-settle.at:1e9;
 return `<article class="mc${o.rank?" rk":""}${sd<420?" settle":""}"${o.dnd?` data-id="${id}"`:""} style="--c:var(--${it.type})${sd<420?`;--sd:-${Math.round(sd)}ms`:""}">${o.ro?`<div class="hit ro">`:`<a class="hit" href="#t-${id}" aria-label="${esc(label)}">`}<span class="fr">${o.rank?`<span class="rkn" aria-hidden="true">${o.rank}</span>`:""}<span class="cv">${img(it.cover)?cvImg(img(it.cover),""):art(it)}${badge}</span></span><span class="ttl">${esc(it.title)}</span>${o.ro?"</div>":"</a>"}<p class="k${o.hot?" hot":""}">${o.hot?'<i class="dot"></i>':""}${meta}</p>${o.act?`<button class="act" data-${o.act[1]}="${id}">${o.act[0]}</button>`:""}${mv}</article>`}
const slotEmpty=(t,n)=>`<article class="mc rk" style="--c:var(--${t})"><button class="hit" data-pick="${t}:${n}" aria-label="Choose your number ${n} ${TYPES[t].one}"><span class="fr"><span class="rkn" aria-hidden="true">${n}</span><span class="cv none">Add your #${n}</span></span><span class="ttl">&nbsp;</span></button></article>`;
const sec=(title,sub,body)=>`<section class="sec"><div class="hd"><h2>${title}</h2>${sub?`<p>${sub}</p>`:""}</div>${body}</section>`;
function goHTML(list,t){const act=list.filter(media).filter(i=>i.status==="active").sort((a,b)=>b.updated.localeCompare(a.updated));
 return act.length?`<div class="row">${act.map(it=>card(it,{act:["Mark finished","finish"],noBadge:true})).join("")}</div>`
  :empty(`Nothing on the go${t?" in "+plur(t):""} right now. Add what you're ${t==="game"?"playing":t==="book"||t==="manga"?"reading":t?"watching":"watching, playing or reading"} and it shows up here.`,`<button data-add="${t||""}" data-status="active">Add ${t?"a "+TYPES[t].one:"title"}</button>`,"go")}
function backlogHTML(list,t){const nx=list.filter(media).filter(i=>i.status==="planned"||i.status==="paused").sort((a,b)=>a.updated.localeCompare(b.updated));
 return nx.length?`<div class="row">${nx.map(it=>card(it,{act:["Start","start"]})).join("")}</div>`
  :empty(`Your backlog${t?" of "+plur(t):""} is empty. Save things you mean to get to, so they're waiting when you have time.`,`<button data-add="${t||""}" data-status="planned">Add to backlog</button>`,"backlog")}
function hofHTML(types,link){return `<div class="hof">${types.map(t=>`<div class="hrow" style="--c:var(--${t})"><h3><i class="dot"></i>${link?`<a href="#${TYPES[t].slug}">${TYPES[t].p}</a>`:TYPES[t].p}</h3><div class="five" data-type="${t}">${[1,2,3,4,5].map(n=>{const it=items.find(i=>i.type===t&&i.fav===n);return it?card(it,{rank:n,noBadge:true,dnd:true}):slotEmpty(t,n)}).join("")}</div></div>`).join("")}</div>`}
// The full list of a page: status filter, sort, posters or a table, 60 at a time.
function listHTML(list){const q=filt.q.trim().toLowerCase();
 let rows=list.filter(i=>(!filt.status||(media(i)&&i.status===filt.status))&&(!q||i.title.toLowerCase().includes(q)||i.note.toLowerCase().includes(q)||i.from.toLowerCase().includes(q)));
 rows.sort(filt.sort==="title"?(a,b)=>a.title.localeCompare(b.title):filt.sort==="rating"?(a,b)=>(b.rating??-1)-(a.rating??-1):filt.sort==="type"?(a,b)=>TK.indexOf(a.type)-TK.indexOf(b.type)||(a.fav||9)-(b.fav||9):(a,b)=>b.updated.localeCompare(a.updated)||TK.indexOf(a.type)-TK.indexOf(b.type)||(a.fav||9)-(b.fav||9));
 const tools=`<div class="tools"><select id="statusSel" aria-label="Filter by status"><option value="">Any status</option>${Object.keys(STATUS).map(s=>`<option value="${s}"${filt.status===s?" selected":""}>${STATUS[s]}</option>`).join("")}</select><select id="sortSel" aria-label="Sort">${[["updated","Recently updated"],["rating","Highest rated"],["title","Title A–Z"],["type","Category"]].map(([v,n])=>`<option value="${v}"${filt.sort===v?" selected":""}>${n}</option>`).join("")}</select>${q?`<span class="note inl">${rows.length} ${rows.length===1?"match":"matches"} for “${esc(filt.q.trim())}”</span><button class="lk" data-clearq="1">Clear search</button>`:""}<div class="seg" role="group" aria-label="Show as">${[["grid","Posters"],["list","List"]].map(([v,n])=>`<button data-view="${v}" aria-pressed="${filt.view===v}">${n}</button>`).join("")}</div></div>`;
 const shown=rows.slice(0,filt.limit),left=rows.length-shown.length;
 const more=left?`<div class="more"><p class="note">Showing ${shown.length} of ${rows.length}</p><button data-more="1">Show ${Math.min(left,PAGE)} more</button></div>`:"";
 if(rows.length&&filt.view==="grid")return tools+`<div class="grid" id="lst">${shown.map(it=>card(it)).join("")}</div>`+more;
 return tools+(rows.length?`<div class="scroll"><table class="stack"><thead><tr><th>Title</th><th>Category</th><th>Status</th><th class="num">Rating</th><th><span class="sr">Actions</span></th></tr></thead><tbody id="lst">${shown.map(it=>`<tr><td data-l="Title"><span class="t">${cover(it)}<span><a href="#t-${esc(it.id)}">${esc(it.title)}</a> ${it.fav?`<span class="tag">Hall of Fame #${it.fav}</span>`:""}</span></span></td><td data-l="Category"><span class="k" style="--c:var(--${it.type})"><i class="dot"></i> ${TYPES[it.type].n}</span></td><td data-l="Status">${isChar(it)?(it.from?"From "+esc(it.from):"–"):`<span class="st">${STATUS[it.status]}</span>`}</td><td class="num" data-l="Rating">${!isChar(it)&&it.rating!=null?esc(it.rating)+" / 10":"–"}</td><td class="num" data-l=""><button class="lk" data-edit="${esc(it.id)}">Edit</button></td></tr>`).join("")}</tbody></table></div>`+more
  :empty(q||filt.status?"Nothing matches. Try a different search or status.":"Nothing here yet. Add something you love.",q||filt.status?`<button data-clearq="1">Clear filters</button>`:`<button data-add="1">Add title</button>`,q||filt.status?"search":"plus"))}

// views
function viewHome(){const nm=me?`<button class="nm" id="nameBtn" aria-label="Change your name">${esc(me)}</button>`:"";
 const vm=items.filter(media),nc=items.filter(isChar).length,cats=TK.filter(t=>t!=="char"&&items.some(i=>i.type===t)).map(t=>t==="tv"?"TV":plur(t));
 const d=new Date().toLocaleDateString(undefined,{weekday:"long",day:"numeric",month:"long"});
 const n1=TK.map(t=>items.find(i=>i.type===t&&i.fav===1)).filter(Boolean);
 const f=n1.find(hasBd)||n1.find(i=>img(i.cover))||n1[0];
 return `<div class="hero home${f?` dh${hasBd(f)?" bd":""}`:""}">${f?backdrop(f):""}<div><p class="hi">${esc(d)}</p><h1>${greet()}${me?", "+nm:""}.</h1><p class="meta">${items.length?`Your collection holds ${vm.length} ${vm.length===1?"title":"titles"}${nc?` and ${nc} favourite ${nc===1?"character":"characters"}`:""}${f?`. Your #1 ${TYPES[f.type].one} is <a href="#t-${esc(f.id)}">${esc(f.title)}</a>.`:`${cats.length?", across "+esc(listJoin(cats)):""}.`}`:"Nothing here yet. Start with the stories that shaped you."}</p><div class="acts"><button class="pri" data-add="1">Add title</button>${me?"":`<button id="nameBtn">Add your name</button>`}</div></div>${statsHTML(items,"")}</div>`
 +sec("Your number ones",`<a href="#hall-of-fame">Full Hall of Fame</a>`,n1.length?`<div class="n1w"><div class="row">${n1.map(it=>card(it,{meta:"#1 "+TYPES[it.type].one,hot:true,noBadge:true})).join("")}</div></div>`:empty("Rank your favourites in the Hall of Fame and your number one in each category appears here.",`<a class="btn pri" href="#hall-of-fame">Open the Hall of Fame</a>`))
 +sec("On the go","",goHTML(items,""))
 +sec("Backlog",`<a href="#backlog">See all</a>`,backlogHTML(items,""))}
function viewHall(){return `<div class="ph"><h1>Hall of Fame</h1><p>Your all-time top 5 in each category. Drag a cover to reorder (on touch, press and hold first), or use its arrows.</p></div>`+`<div class="sec lead">${hofHTML(TK,true)}</div>`}
function viewBacklog(){return `<div class="ph"><h1>Backlog</h1><p>What you're in the middle of, and what you've saved for later.</p></div>`+sec("On the go","",goHTML(items,""))+sec("Saved for later","",backlogHTML(items,""))}
function viewLibrary(){return `<div class="ph"><h1>Library</h1><p>Everything in your collection.</p></div><div class="sec lead">${listHTML(items)}</div>`}
function viewCat(t){const list=items.filter(i=>i.type===t);
 const pool=list.filter(i=>i.fav).sort((a,b)=>a.fav-b.fav);const pl=pool.length?pool:list.slice().sort((a,b)=>(b.rating??-1)-(a.rating??-1));
 const f=pl.length?pl[((featIdx%pl.length)+pl.length)%pl.length]:null;
 const hero=f?`<div class="hero ft dh${hasBd(f)?" bd":""}" style="--c:var(--${t})">${backdrop(f)}${cover(f)}<div><span class="lab"><i class="dot"></i>${f.fav?`Your #${f.fav} ${TYPES[t].one}`:TYPES[t].p}</span><h1>${esc(f.title)}</h1><p class="meta">${isChar(f)?(f.from?"From "+esc(f.from):"Character"):esc(STATUS[f.status])+" · "+rate(f)}${f.note?" · "+esc(f.note):""}</p><div class="acts"><a class="btn" href="#t-${esc(f.id)}">Open</a>${pl.length>1?`<button id="nextFeat">Next favourite</button>`:""}</div></div>${statsHTML(list,t)}</div>`
  :`<div class="hero" style="--c:var(--${t})"><div><span class="lab"><i class="dot"></i>${TYPES[t].p}</span><h1>No ${plur(t)} yet</h1><p class="meta">Add the ${plur(t)} that mean the most to you, and rank your top 5.</p><div class="acts"><button class="pri" data-add="${t}">Add ${t==="char"?"a character":"a "+TYPES[t].one}</button></div></div>${statsHTML(list,t)}</div>`;
 return hero+sec("Hall of Fame","Drag to reorder",hofHTML([t],false))+(t==="char"?"":sec("On the go","",goHTML(list,t))+sec("Backlog","",backlogHTML(list,t)))+sec(`All ${plur(t)}`,"",listHTML(list))}
function viewProfile(){const vm=items.filter(media),nc=items.filter(isChar).length,cloud=mode==="db"&&!!user,isPub=prof.visibility==="public"&&prof.handle;
 return `<div class="ph"><h1>Profile</h1><p>Your details and your data.</p></div><div class="pgrid">
 <div class="panel"><h2>Name</h2><div class="big">${me?esc(me):"Not set"}</div><p>Used in your greeting on the home page${cloud?" and on your public profile":""}.</p><button id="nameBtn">${me?"Change name":"Add your name"}</button></div>
 <div class="panel"><h2>Your collection</h2><div class="big">${vm.length} ${vm.length===1?"title":"titles"} · ${nc} ${nc===1?"character":"characters"}</div><p>${cloud?(isPub?"Saved to your account. Your profile is public.":"Saved to your account and private to you."):"Saved in this browser only."}</p></div>
 ${cloud?`<div class="panel"><h2>Public profile</h2><p>${isPub?"Anyone with the link can see your name, Hall of Fame, ratings and covers.":"Private: only you can see your collection."} Descriptions, reviews, quotes and notes are never shared.</p>
 <form id="pubForm" class="pf"><label for="pHandle">Profile address</label><div class="pfrow"><span class="pre" aria-hidden="true">#u/</span><input id="pHandle" data-keep maxlength="30" autocomplete="off" autocapitalize="none" spellcheck="false" value="${esc(prof.handle||"")}" aria-describedby="pHelp"></div><p id="pHelp" class="note">3 to 30 lowercase letters, numbers or underscores.</p>
 <label class="chk"><input type="checkbox" id="pPublic"${prof.visibility==="public"?" checked":""}>Make my profile public</label>
 <div class="tools end"><button class="pri">Save</button>${isPub?`<a class="btn" href="#u/${esc(prof.handle)}">View public profile</a>`:""}<span id="pubMsg" class="note inl" role="status"></span></div></form></div>
 ${demo()?`<div class="panel"><h2>Demo account</h2><div class="big sm">Fictional sample collection</div><p>You're exploring as a demo account. Your changes stay in this browser until you reset the demo.</p><button id="resetDemo">Reset demo</button></div>`
  :`<div class="panel"><h2>Account</h2><div class="big sm">${esc(user.email||"")}</div><p>You sign in with a link sent to this address.</p><button id="signOutBtn">Sign out</button></div>`}`:""}
 <div class="panel full"><h2>Backup</h2><p>Your whole collection as JSON. Download or copy it as a backup, or paste a list and press Import to replace everything.</p><textarea id="json" aria-label="Collection JSON">${esc(JSON.stringify(items,null,1))}</textarea><div class="tools end"><button id="dlBtn">Download backup</button><button id="copyBtn">Copy</button><button id="importBtn">Import</button><span id="ioMsg" class="note inl"></span></div></div>
 ${cloud&&!demo()?`<div class="panel full danger"><h2>Delete account</h2><p>Permanently deletes your account, your whole collection and every image you've uploaded. Download a backup first if you might want it later.</p><button class="del" id="delAcct">Delete account</button></div>`:""}</div>`}

function backdrop(it){return hasBd(it)?`<div class="dbg"><img src="${img(it.backdrop)}" alt=""></div>`:`<div class="dbg soft">${img(it.cover)?`<img src="${img(it.cover)}" alt="">`:art(it)}</div>`}
const cnt=(n,max)=>`${n.toLocaleString("en-GB")} of ${max.toLocaleString("en-GB")} characters`;
function setCount(el){const c=$("c-"+el.id);if(c)c.textContent=cnt(el.value.length,+el.getAttribute("maxlength"))}
// An empty section shows one quiet prompt; the text box opens only when asked for.
function field(it,key,label,ph,btn,add){const v=it[key]||"",has=!!v.trim(),ed=!!editing[key];
 const body=ed?`<textarea class="ta" id="d-${key}" data-keep data-count rows="${key==="review"?7:4}" maxlength="${MAX[key]}" placeholder="${esc(ph)}" aria-label="${esc(label)}" aria-describedby="c-d-${key}">${esc(v)}</textarea><div class="bar2"><button class="pri" data-save="${key}">${btn}</button><button data-canf="${key}">Cancel</button><span class="cnt" id="c-d-${key}">${cnt(v.length,MAX[key])}</span></div>`
  :has?`<p class="prose">${esc(v)}</p>`:`<button class="addf" data-editf="${key}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${EICON.plus}</svg>${add}</button>`;
 return `<section class="dsec"><div class="hd"><h2>${label}</h2>${has&&!ed?`<button class="lk" data-editf="${key}">Edit</button>`:""}</div>${body}</section>`}
function viewDetail(it){const c=isChar(it),T=TYPES[it.type],id=esc(it.id);
 const src=c&&it.from?items.find(i=>media(i)&&i.title.toLowerCase()===it.from.toLowerCase()):null;
 const chars=c?[]:items.filter(i=>isChar(i)&&i.from.toLowerCase()===it.title.toLowerCase());
 const sel=(id2,opts,cur)=>`<select id="${id2}">${opts.map(([v,n])=>`<option value="${v}"${String(cur)===String(v)?" selected":""}>${n}</option>`).join("")}</select>`;
 const ranks=[[0,"Not ranked"],[1,"#1"],[2,"#2"],[3,"#3"],[4,"#4"],[5,"#5"]];
 const meta=c?(src?`From <a href="#t-${esc(src.id)}">${esc(it.from)}</a>`:it.from?"From "+esc(it.from):"Character"):`${esc(STATUS[it.status])}${it.rating!=null?` · <span class="rt">${STAR}${esc(it.rating)}</span>`:" · Not rated"}${it.finished?" · finished "+esc(new Date(it.finished+"T12:00").toLocaleDateString(undefined,{day:"numeric",month:"short",year:"numeric"})):""}`;
 return `<div class="dh${hasBd(it)?" bd":""}" style="--c:var(--${it.type})">${backdrop(it)}<a class="back" href="#${T.slug}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>${T.p}</a>
 <div class="dgrid">${cover(it)}<div><span class="lab"><i class="dot"></i>${T.n}${it.fav?` · #${it.fav} in your ${T.p} Hall of Fame`:""}</span><h1>${esc(it.title)}</h1><p class="meta">${meta}</p><div class="acts"><button data-edit="${id}">Edit details</button>${assets?`<span class="file"><button type="button" tabindex="-1">${it.backdrop?"Change background":"Add background image"}</button><input id="dBack" type="file" accept="image/*" aria-label="Upload a wide background image"></span>`:""}${it.backdrop?`<button class="lk" data-rmback="1">Remove background</button>`:""}</div></div></div></div>
 <div class="dbody"><div>
 ${field(it,"desc",c?"About this character":"About",c?"Who are they, in your words?":"What is it about?","Save",c?"Describe this character":"Add a description")}
 ${c?"":field(it,"review","Your review","What did it mean to you? Favourite moments, how it made you feel, when you experienced it.","Save review","Write what it meant to you")}
 <section class="dsec"><div class="hd"><h2>Favourite quotes</h2><p>${it.quotes.length?it.quotes.length+(it.quotes.length===1?" quote":" quotes"):""}</p></div>
 ${it.quotes.length?`<ul class="quotes">${it.quotes.map((q,i)=>`<li><q>${esc(q.text)}</q>${q.who?`<cite>${esc(q.who)}</cite>`:""}<button class="lk" data-delq="${i}" aria-label="Remove quote ${i+1}">Remove</button></li>`).join("")}</ul>`:""}
 ${it.quotes.length>=MAX.quotes?`<p class="note">This page holds ${MAX.quotes} quotes, the most it can keep. Remove one to add another.</p>`:`<form class="qf" id="qForm"><textarea class="ta sm" id="qText" data-keep data-count rows="2" maxlength="${MAX.quote}" placeholder="Add a line you love" aria-label="Quote" aria-describedby="c-qText"></textarea><input id="qWho" data-keep maxlength="80" placeholder="Who said it (optional)" aria-label="Who said it"><div class="bar2"><button class="pri">Add quote</button><span class="cnt" id="c-qText">${cnt(0,MAX.quote)}</span></div></form>`}</section>
 </div><aside class="panel dside"><h2>Details</h2><dl class="dl">
 <div><dt>Category</dt><dd><span class="k" style="--c:var(--${it.type})"><i class="dot"></i> ${T.n}</span></dd></div>
 ${c?"":`<div><dt><label for="dStatus">Status</label></dt><dd>${sel("dStatus",Object.keys(STATUS).map(s=>[s,STATUS[s]]),it.status)}</dd></div><div><dt><label for="dRating">Your rating</label></dt><dd><input id="dRating" type="number" min="0" max="10" step="0.1" inputmode="decimal" placeholder="Not rated" value="${it.rating??""}"></dd></div>`}
 <div><dt><label for="dFav">Hall of Fame</label></dt><dd>${sel("dFav",ranks,it.fav)}</dd></div>
 ${it.note?`<div><dt>Note</dt><dd>${esc(it.note)}</dd></div>`:""}
 </dl>${c&&src?`<h2 class="subh">From</h2><div class="minis"><a class="rel" href="#t-${esc(src.id)}">${cover(src)}<span>${esc(src.title)}<small>${TYPES[src.type].n}</small></span></a></div>`:""}
 ${chars.length?`<h2 class="subh">Characters</h2><div class="minis">${chars.map(ch=>`<a class="rel" href="#t-${esc(ch.id)}">${cover(ch)}<span>${esc(ch.title)}${ch.fav?`<small>#${ch.fav} character</small>`:""}</span></a>`).join("")}</div>`:""}
 </aside></div>`}
function viewQuotes(){const qs=items.flatMap(it=>it.quotes.map((q,i)=>({q,it,i})));
 return `<div class="ph"><h1>Quotes</h1><p>Lines you love, from every story in your collection.</p></div><div class="sec lead">${qs.length?`<ul class="quotes">${qs.map(({q,it})=>`<li style="--c:var(--${it.type})"><q>${esc(q.text)}</q><cite>${q.who?esc(q.who)+", ":""}<a href="#t-${esc(it.id)}">${esc(it.title)}</a></cite></li>`).join("")}</ul>`:empty("No quotes yet. Open any title or character and add a line you love under Favourite quotes.",`<a class="btn" href="#hall-of-fame">Pick from your Hall of Fame</a>`,"star")}</div>`}
function viewReviews(){const rs=items.filter(i=>i.review.trim()).sort((a,b)=>b.updated.localeCompare(a.updated));
 return `<div class="ph"><h1>Reviews</h1><p>What your favourites meant to you, in your own words.</p></div><div class="sec lead">${rs.length?`<div class="revs">${rs.map(it=>`<article class="rev" style="--c:var(--${it.type})">${cover(it)}<div><h3><a href="#t-${esc(it.id)}">${esc(it.title)}</a></h3><p class="k"><span class="k"><i class="dot"></i> ${TYPES[it.type].n}</span>${it.rating!=null?` · <span class="rt">${STAR}${esc(it.rating)}</span>`:""}</p><p class="prose">${esc(it.review)}</p></div></article>`).join("")}</div>`:empty("No reviews yet. Open a title and write what it meant to you under Your review.",`<a class="btn" href="#hall-of-fame">Start with a favourite</a>`,"plus")}</div>`}
function renderSide(r){const cnt=t=>items.filter(i=>i.type===t).length;
 const link=(h,label,inner,c,small)=>`<li><a class="sl" href="#${h}" aria-label="${esc(label)}${small!=null?", "+small:""}" title="${esc(label)}"${r===h?' aria-current="page"':""}${c?` style="--c:var(--${c})"`:""}>${inner}<span class="lbl">${esc(label)}</span>${small!=null?`<small>${small}</small>`:""}</a></li>`;
 const ic=k=>`<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
 $("snav").innerHTML=`<div class="sgrp"><h4>Overview</h4><ul>${["home","hall-of-fame","backlog","library"].map(k=>link(k,ROUTES[k],ic(k),"",k==="library"?items.length:null)).join("")}</ul></div>
 <div class="sgrp"><h4>Collections</h4><ul>${TK.map(t=>link(TYPES[t].slug,TYPES[t].p,`<span class="ch" aria-hidden="true">${TYPES[t].ch}</span>`,t,cnt(t))).join("")}</ul></div>
 <div class="sgrp"><h4>Personal</h4><ul>${link("quotes","Quotes",ic("quotes"),"",items.reduce((s,i)=>s+i.quotes.length,0))}${link("reviews","Reviews",ic("reviews"),"",items.filter(i=>i.review.trim()).length)}${link("profile","Profile",ic("profile"),"",null)}</ul></div>`;
 renderBar()}
const plurN=(n,one,many)=>n+" "+(n===1?one:many);
function renderBar(){const b=$("bar"),bad=[...pending.keys()].filter(id=>failed.has(id)).length;let h="";
 if(mode==="db"&&!(conn!=="ok"&&!items.length)){ // with nothing to show, the page itself explains the problem
  if(conn==="error")h=`<span>Can't reach your account right now. ${items.length?"You're seeing the copy kept on this device, and changes you make are kept here until they save.":"Your collection is still saved in your account."}</span><button data-retry="1">Try again</button>`;
  else if(conn==="slow")h=`<span>Your collection is taking longer than usual to load.</span><button data-retry="1">Try again</button>`;
  else if(bad)h=`<span>${plurN(bad,"change hasn't","changes haven't")} been saved to your account yet. ${bad===1?"It's":"They're"} kept on this device until ${bad===1?"it saves":"they save"}.</span><button data-retry="1">Retry</button>`;
  else if(stale.length&&conn==="ok")h=`<span>${plurN(stale.length,"change","changes")} from your last visit ${stale.length===1?"wasn't":"weren't"} saved to your account.</span><button data-stale="save">Save ${stale.length===1?"it":"them"} now</button><button data-stale="discard">Discard</button>`}
 if(b.innerHTML!==h){b.innerHTML=h;b.hidden=!h}
 $("sfoot").textContent=mode!=="db"?"Saved in this browser":conn==="loading"||conn==="slow"?"Loading your collection…":conn==="error"?"Not connected to your account":bad?"Some changes aren't saved":demo()?"Demo: saved in this browser":"Saved to your account"}
function viewWait(){if(conn==="loading")return `<div aria-busy="true"><h1 class="sr">Loading your collection</h1><p class="hi">Loading your collection…</p><div class="skrow" aria-hidden="true">${'<div class="cv"></div>'.repeat(6)}</div></div>`;
 return `<div class="ph"><h1>${conn==="slow"?"Still loading your collection":"Can't reach your collection"}</h1><p>${conn==="slow"?"This is taking longer than usual.":"Nothing has been lost: your collection is still saved in your account. Check your connection and try again."}</p></div><div class="acts"><button class="pri" data-retry="1">Try again</button></div>`}
function listen(){if(!db)return;try{unsub&&unsub()}catch(e){}unsub=null;conn="loading";clearTimeout(loadT);render();
 loadT=setTimeout(()=>{if(conn==="loading"){conn="slow";render()}},15000);
 try{unsub=db.collection("items").onSnapshot(snap=>{const cached=!!(snap.metadata&&snap.metadata.fromCache);if(cached&&!snap.docs.length)return;
  conn="ok";clearTimeout(loadT);
  let next=snap.docs.map(s=>clean({...s.data(),id:s.id}));
  for(const [id,it] of pending){next=next.filter(x=>x.id!==id);if(it)next.push(it)}
  items=next;saveLocal();render();signImages(items)},()=>{conn="error";clearTimeout(loadT);render()})}catch(e){conn="error";clearTimeout(loadT);render()}}
function connect(){if(!be||!user)return;db=be.db;assets=be.assets;mode="db";listen();
 be.profile.get().then(p=>{prof={name:String(p.name||"").slice(0,40),handle:p.handle||null,visibility:p.visibility==="public"?"public":"private"};me=prof.name;render()}).catch(()=>{})}
// Switches to an account (or to none). Everything held for the previous account is dropped first.
function startUser(u){if((u&&u.id)===(user&&user.id)&&auth!=="checking")return;
 try{unsub&&unsub()}catch(e){}unsub=null;clearTimeout(loadT);pending.clear();failed.clear();urls.clear();asked.clear();
 stale=[];items=[];me="";prof={name:"",handle:null,visibility:"private"};db=null;assets=null;pub={handle:"",state:"",data:null};user=u;mode="db";
 if(!u){auth="out";conn="local";LS="afterword.app.local";LSP="afterword.app.unsaved.local";render();return}
 auth="in";LS="afterword.app.cache."+u.id;LSP="afterword.app.unsaved."+u.id;items=(loadLocal()||[]).map(clean);loadStale();conn="loading";render();connect()}
// Removes an account's copy from the browser (sign-out and account deletion). The keys are taken before signing out,
// because signing out switches LS and LSP to the signed-out keys.
function forgetDevice(keys){try{keys.forEach(k=>localStorage.removeItem(k))}catch(e){}}
function viewBoot(){return `<div aria-busy="true"><h1 class="sr">Starting Afterword</h1><p class="hi">Loading…</p></div>`}
function viewBootErr(){return `<div class="ph"><h1>Afterword couldn't start</h1><p>The connection to your account couldn't be set up. Check your internet connection, then reload the page.</p></div><div class="acts"><button class="pri" data-reload="1">Reload</button></div>`}
function viewSignIn(){return `<div class="auth"><a class="logo" href="#home"><i></i><span>Afterword</span></a><p class="hi">Every story leaves a mark</p><h1>Sign in</h1><p class="meta">Enter your email and we'll send you a sign-in link. There's no password to remember, and new accounts are made the same way.</p>
 <form id="signForm" class="auth-f"><label for="email">Email</label><input id="email" type="email" required autocomplete="email" maxlength="254" data-keep><button class="pri" id="signBtn">Email me a link</button></form><p id="signMsg" class="note" role="status">${esc(be&&be.linkIssue?be.linkIssue():"")}</p></div>`}
// Public profile: shared fields only (see public_profile in supabase/schema.sql), shown read-only.
async function loadPublic(h){if(!be||be.mode!=="cloud"){pub.state="missing";return}
 try{const d=await be.publicProfile(h);if(pub.handle!==h)return;if(!d)pub.state="missing";else{pub.data={...d,items:(d.items||[]).map(clean)};pub.state="ok";signImages(pub.data.items,d.user_id)}}catch(e){if(pub.handle===h)pub.state="error"}render()}
function viewPublic(h){imgOwner=pub.handle===h&&pub.data?pub.data.user_id:null;try{return publicHTML(h)}finally{imgOwner=null}}
function publicHTML(h){if(pub.handle!==h){pub={handle:h,state:"loading",data:null};loadPublic(h)}
 const top=auth==="in"?"":`<p class="pubtop"><a class="logo" href="#home"><i></i><span>Afterword</span></a></p>`;
 if(pub.state==="loading")return top+`<div aria-busy="true"><h1 class="sr">Loading profile</h1><p class="hi">Loading…</p></div>`;
 if(pub.state!=="ok")return top+`<div class="ph"><h1>${pub.state==="error"?"Couldn't load this profile":"Profile not found"}</h1><p>${pub.state==="error"?"Check your connection and try again.":"This profile doesn't exist, or its owner keeps it private."}</p></div>`+(pub.state==="error"?`<div class="acts"><button class="pri" data-pubretry="1">Try again</button></div>`:"");
 const d=pub.data,list=d.items,vm=list.filter(media),nc=list.length-vm.length;
 const rows=TK.map(t=>[t,[1,2,3,4,5].map(n=>list.find(i=>i.type===t&&i.fav===n)).filter(Boolean)]).filter(x=>x[1].length);
 const all=list.slice().sort((a,b)=>TK.indexOf(a.type)-TK.indexOf(b.type)||a.title.localeCompare(b.title)),shown=all.slice(0,filt.limit);
 return top+`<div class="ph"><h1>${esc(d.name||"@"+d.handle)}</h1><p>${plurN(vm.length,"title","titles")}${nc?" and "+plurN(nc,"favourite character","favourite characters"):""} in this collection.</p></div>`
  +(rows.length?sec("Hall of Fame","",`<div class="hof">${rows.map(([t,r])=>`<div class="hrow" style="--c:var(--${t})"><h3><i class="dot"></i>${TYPES[t].p}</h3><div class="five">${r.map(it=>card(it,{rank:it.fav,noBadge:true,ro:true})).join("")}</div></div>`).join("")}</div>`):"")
  +sec("Collection","",all.length?`<div class="grid" id="lst">${shown.map(it=>card(it,{ro:true})).join("")}</div>`+(all.length>shown.length?`<div class="more"><p class="note">Showing ${shown.length} of ${all.length}</p><button data-more="1">Show ${Math.min(all.length-shown.length,PAGE)} more</button></div>`:""):empty("Nothing in this collection yet."))}

function render(){const r=route(),t=catOf(r),it=itemOf(r);renderSide(r);if(r!==lastRoute)editing={};
 const ae=document.activeElement,fid=ae&&ae.id,v=$("view"),keep={};
 // a focused control without an id (an Edit button, a card link) is found again after the redraw by its data attribute or link
 let fsel="";if(ae&&!fid&&v.contains(ae)&&ae!==v){const dk=Object.keys(ae.dataset||{})[0];
  if(dk)fsel=`[data-${dk.replace(/[A-Z]/g,m=>"-"+m.toLowerCase())}="${CSS.escape(ae.dataset[dk])}"]`;else if(ae.getAttribute("href"))fsel=`a[href="${CSS.escape(ae.getAttribute("href"))}"]`}
 if(r===lastRoute)for(const el of v.querySelectorAll("[data-keep]"))keep[el.id]=[el.value,el.selectionStart,el.selectionEnd];
 const waiting=mode==="db"&&conn!=="ok"&&!items.length,pubH=r.startsWith("u/")?r.slice(2):"";
 document.body.classList.toggle("out",auth!=="in"&&auth!=="none");
 v.innerHTML=pubH?viewPublic(pubH):auth==="checking"?viewBoot():auth==="error"?viewBootErr():auth==="out"?viewSignIn():waiting?viewWait():it?viewDetail(it):t?viewCat(t):r==="quotes"?viewQuotes():r==="reviews"?viewReviews():r==="hall-of-fame"?viewHall():r==="backlog"?viewBacklog():r==="library"?viewLibrary():r==="profile"?viewProfile():viewHome();
 for(const k in keep){const el=$(k);if(el&&keep[k][0]){el.value=keep[k][0]}}
 for(const el of v.querySelectorAll("[data-count]"))setCount(el);
 document.title=pubH?(pub.state==="ok"?(pub.data.name||"@"+pubH):"Profile")+" · Afterword":auth==="out"?"Sign in · Afterword":(r==="home"?"Afterword":(it?it.title:t?TYPES[t].p:ROUTES[r])+" · Afterword");
 if(r!==lastRoute){if(lastRoute){window.scrollTo(0,0);if(fid!=="q")v.focus({preventScroll:true});v.classList.remove("enter");void v.offsetWidth;v.classList.add("enter")}lastRoute=r}
 else if(fid&&$(fid)&&v.contains($(fid))){const el=$(fid);el.focus();if(keep[fid]&&el.setSelectionRange&&keep[fid][1]!=null)try{el.setSelectionRange(keep[fid][1],keep[fid][2])}catch(e){}}
 else if(fsel){const el=v.querySelector(fsel);if(el)el.focus({preventScroll:true})}}

// A message with Undo stays until it is used, dismissed or replaced; plain messages hide after 6 seconds.
function toast(msg,u){undo=u||null;$("toastMsg").textContent=msg;$("undoBtn").style.display=u?"":"none";$("toast").style.display="flex";clearTimeout(toast.t);if(!u)toast.t=setTimeout(hideToast,6000)}
function hideToast(){clearTimeout(toast.t);undo=null;const t=$("toast"),had=t.contains(document.activeElement);t.style.display="none";if(had)$("view").focus()}
function finish(id){const it=items.find(x=>x.id===id);if(!it)return;const prev={...it};put({...it,status:"done",finished:today(),updated:today()});toast(`Finished ${it.title}. Rate it from Edit.`,()=>put(prev))}

function dlgCover(){const it={title:$("fTitle").value||"New title",type:$("fType").value,cover:""};const ex=items.find(x=>x.id===editId);
 $("fCv").innerHTML=pendUrl?cvImg(pendUrl,"",false):(ex&&img(ex.cover)&&!dropCover)?cvImg(img(ex.cover),"",false):art(it);
 $("fCvDel").style.display=(pendUrl||(ex&&ex.cover&&!dropCover))?"":"none"}
function dlgMode(){const c=$("fType").value==="char";$("fTitleL").textContent=c?"Name":"Title";$("fFromL").style.display=c?"":"none";for(const k of ["fStatus","fRating","fDone"])$(k).closest("label").style.display=c?"none":"";$("dlgTitle").textContent=(editId?"Edit ":"Add ")+(c?"character":"title");cvNote(pend)}
function cvNote(b){const c=$("fType").value==="char";$("fCvNote").textContent=!assets?"Images can be uploaded once you're signed in to your account. Until then one is drawn for you."
 :b&&smallCover(b)?`This image is only ${b.srcW}×${b.srcH}, so it may look soft. One at least ${ART.cw}×${ART.ch} looks sharper.`
 :c?`A portrait or character art, at least ${ART.cw}×${ART.ch}, works best.`:`JPEG, PNG or WebP. A poster or box art at least ${ART.cw}×${ART.ch} looks best.`}
// After saving, the button that opened the dialog has usually been redrawn: find its new copy, or fall back to the page.
function refocus(){const o=opener;opener=null;let el=o&&o.isConnected?o:null;
 if(!el&&o&&o.dataset&&o.dataset.edit)el=$("view").querySelector(`[data-edit="${CSS.escape(o.dataset.edit)}"]`);
 if(!el&&o&&o.id)el=$(o.id);if(el)el.focus();else $("view").focus({preventScroll:true})}
function openDlg(id,preset){opener=document.activeElement;editId=id;pend=null;pendUrl="";dropCover=false;$("fFile").value="";const it=items.find(x=>x.id===id)||{type:catOf(route())||"tv",status:"active",...preset};
 $("fTitle").value=it.title||"";$("fType").value=it.type;$("fStatus").value=it.status;$("fRating").value=it.rating??"";$("fFav").value=String(it.fav||0);$("fDone").value=it.finished||"";$("fNote").value=it.note||"";$("fFrom").value=it.from||"";$("fDel").style.display=id?"":"none";
 $("titleList").innerHTML=[...new Set(items.filter(media).map(i=>i.title))].sort().map(t=>`<option value="${esc(t)}"></option>`).join("");
 $("fFileWrap").style.display=assets?"":"none";
 dlgMode();dlgCover();try{$("dlg").showModal()}catch(e){$("dlg").setAttribute("open","")}$("fTitle").focus()}
// A yes/no question in a dialog; resolves true only when the confirm button is pressed. Cancel has the initial focus.
// The answer comes from the button pressed (or Escape), not from the close event: a browser can deliver that late,
// after the dialog has been opened again, and then an earlier, cancelled question would read the new answer.
let askEnd=null;
function ask(title,text,okLabel){if(askEnd)askEnd(false);return new Promise(res=>{const d=$("askDlg"),yes=$("askOk"),no=$("askCancel");$("askT").textContent=title;$("askP").textContent=text;yes.textContent=okLabel;d.returnValue="";
 const y=()=>end(true),n=()=>end(false),c=()=>{if(!d.open)end(false)};
 const end=v=>{askEnd=null;yes.removeEventListener("click",y);no.removeEventListener("click",n);d.removeEventListener("cancel",n);d.removeEventListener("close",c);res(v)};
 askEnd=end;yes.addEventListener("click",y);no.addEventListener("click",n);d.addEventListener("cancel",n);d.addEventListener("close",c);
 try{d.showModal()}catch(e){d.setAttribute("open","")}no.focus()})}
function closeDlg(){try{$("dlg").close()}catch(e){$("dlg").removeAttribute("open")}}
// Resizes an image to JPEG (covers 900px tall, backgrounds 1920px wide). The blob keeps the original size in srcW and srcH.
function shrinkTo(file,max,dim){return new Promise((ok,no)=>{const img=new Image(),u=URL.createObjectURL(file);img.onload=()=>{const s=Math.min(1,max/(dim==="w"?img.width:img.height)),c=document.createElement("canvas");c.width=Math.round(img.width*s);c.height=Math.round(img.height*s);c.getContext("2d").drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(u);c.toBlob(b=>{if(!b)return no(new Error("Couldn't read that image. Try a JPEG, PNG or WebP."));b.srcW=img.width;b.srcH=img.height;ok(b)},"image/jpeg",.86)};img.onerror=()=>{URL.revokeObjectURL(u);no(new Error("Couldn't read that image. Try a JPEG, PNG or WebP."))};img.src=u})}
const shrink=f=>shrinkTo(f,900,"h");
const ART={cw:600,ch:900,bw:1280};
const smallCover=b=>b.srcW<ART.cw/2||b.srcH<ART.ch/2;
let drag=null,eatClick=false,settle={id:"",at:0};
function dragEnd(drop,how){const d=drag;drag=null;if(!d)return;clearTimeout(d.timer);cancelAnimationFrame(d.raf);
 if(d.ghost)d.ghost.remove();document.body.classList.remove("dragging");d.card.classList.remove("drg");if(d.target)d.target.classList.remove("over");
 if(d.on){if(how==="up"){eatClick=true;setTimeout(()=>{eatClick=false},0)}else if(how==="esc"){eatClick=true;document.addEventListener("pointerup",()=>setTimeout(()=>{eatClick=false},0),{once:true,capture:true})}if(drop&&d.target&&d.target!==d.card&&d.target.isConnected){const n=[...d.target.parentNode.children].indexOf(d.target)+1;moveRank(d.t,d.id,n)}}}
function dragTarget(){const d=drag,el=document.elementFromPoint(d.x,d.y),m=el&&el.closest(".five>.mc"),tg=m&&m.parentNode===d.row?m:null;
 if(tg!==d.target){if(d.target)d.target.classList.remove("over");d.target=tg;if(tg&&tg!==d.card)tg.classList.add("over")}}
function dragStart(){const d=drag,cv=d.card.querySelector(".cv"),r=cv.getBoundingClientRect();d.on=true;d.ox=d.x0-r.left;d.oy=d.y0-r.top;
 const g=cv.cloneNode(true);g.classList.add("ghost");g.style.width=r.width+"px";g.style.height=r.height+"px";g.style.setProperty("--c",getComputedStyle(d.card).getPropertyValue("--c"));
 document.body.appendChild(g);d.ghost=g;d.card.classList.add("drg");document.body.classList.add("dragging");if(d.touch&&navigator.vibrate)try{navigator.vibrate(12)}catch(e){}
 dragMove();d.raf=requestAnimationFrame(dragScroll)}
function dragMove(){const d=drag;d.ghost.style.transform=`translate(${d.x-d.ox}px,${d.y-d.oy}px) rotate(-2deg)`;dragTarget()}
function dragScroll(){const d=drag;if(!d||!d.on)return;if(!d.row.isConnected){dragEnd(false);return}const r=d.row.getBoundingClientRect();let dx=0,dy=0;
 if(d.row.scrollWidth>d.row.clientWidth){if(d.x<r.left+44)dx=-10;else if(d.x>r.right-44)dx=10}if(d.y<90)dy=-12;else if(d.y>innerHeight-70)dy=12;
 if(dx)d.row.scrollLeft+=dx;if(dy)window.scrollBy(0,dy);if(dx||dy)dragTarget();d.raf=requestAnimationFrame(dragScroll)}
document.addEventListener("pointerdown",e=>{if(drag||(e.pointerType==="mouse"&&e.button!==0))return;const card=e.target.closest(".five>.mc[data-id]");if(!card||e.target.closest(".mv"))return;
 const row=card.parentNode;drag={card,row,id:card.dataset.id,t:row.dataset.type,pid:e.pointerId,x0:e.clientX,y0:e.clientY,x:e.clientX,y:e.clientY,touch:e.pointerType!=="mouse",on:false,target:null,ghost:null,raf:0,timer:0};
 if(drag.touch)drag.timer=setTimeout(()=>{if(drag&&!drag.on)dragStart()},380)});
document.addEventListener("pointermove",e=>{const d=drag;if(!d||e.pointerId!==d.pid)return;d.x=e.clientX;d.y=e.clientY;
 if(!d.on){if(Math.hypot(d.x-d.x0,d.y-d.y0)>8){if(d.touch)dragEnd(false);else dragStart()}return}dragMove()});
document.addEventListener("pointerup",e=>{if(drag&&e.pointerId===drag.pid)dragEnd(true,"up")});
document.addEventListener("pointercancel",e=>{if(drag&&e.pointerId===drag.pid)dragEnd(false)});
document.addEventListener("touchmove",e=>{if(drag&&drag.on)e.preventDefault()},{passive:false});
document.addEventListener("contextmenu",e=>{if(drag)e.preventDefault()});
document.addEventListener("dragstart",e=>{if(e.target.closest&&e.target.closest(".five"))e.preventDefault()});
document.addEventListener("click",e=>{if(eatClick){e.preventDefault();e.stopPropagation();eatClick=false}},true);
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&drag&&drag.on){e.stopPropagation();dragEnd(false,"esc")}},true);
function setSide(open){$("app").classList.toggle("open",open);$("menuBtn").setAttribute("aria-expanded",open);if(open){const a=$("snav").querySelector("a");a&&a.focus()}}

$("fType").innerHTML=TK.map(t=>`<option value="${t}">${TYPES[t].n}</option>`).join("");
$("fStatus").innerHTML=Object.keys(STATUS).map(s=>`<option value="${s}">${STATUS[s]}</option>`).join("");
$("fType").addEventListener("change",()=>{dlgMode();dlgCover()});
$("fTitle").addEventListener("input",dlgCover);
$("fFile").addEventListener("change",async e=>{const f=e.target.files[0];if(!f)return;try{pend=await shrink(f);if(pendUrl)URL.revokeObjectURL(pendUrl);pendUrl=URL.createObjectURL(pend);dropCover=false;dlgCover();cvNote(pend)}catch(err){$("fCvNote").textContent=err.message}});
$("fCvDel").addEventListener("click",()=>{pend=null;if(pendUrl)URL.revokeObjectURL(pendUrl);pendUrl="";dropCover=true;$("fFile").value="";dlgCover();cvNote()});
$("frm").addEventListener("submit",async e=>{e.preventDefault();if(!$("fTitle").value.trim())return;const sv=$("fSave");const old=items.find(x=>x.id===editId)||{};let st=$("fStatus").value,fin=$("fDone").value;if(st==="done"&&!fin&&old.status!=="done")fin=today();
 let cv=dropCover?"":old.cover||"";
 if(pend&&assets){sv.disabled=true;sv.textContent="Uploading…";let fail=null;try{const a=await assets.upload(pend);cv=a.id;urls.set(a.id,URL.createObjectURL(pend));asked.add(a.id);pend=null}catch(err){fail=err}sv.disabled=false;sv.textContent="Save";
  if(fail){$("fCvNote").textContent="Cover upload failed ("+(fail.message||fail)+"). Press Save to try again, or choose Use generated cover.";return}}
 const latest=items.find(x=>x.id===editId);
 const type=$("fType").value,fav=+$("fFav").value;
 const ch=type==="char";const it={...(latest||old),id:editId||undefined,title:$("fTitle").value.trim(),type,status:ch?"done":st,rating:ch?null:$("fRating").value,fav,cover:cv,finished:ch?"":fin,from:ch?$("fFrom").value.trim():"",note:$("fNote").value,updated:today()};
 const clash=fav?items.find(x=>x.type===type&&x.fav===fav&&x.id!==editId):null;
 const swap=clash?{...clash,fav:old.type===type?(old.fav||0):0}:null;
 closeDlg();swap?put(it,swap):put(it);refocus()});
$("fCancel").addEventListener("click",closeDlg);
$("nCancel").addEventListener("click",()=>$("nameDlg").close());
$("nameFrm").addEventListener("submit",async e=>{e.preventDefault();me=$("nName").value.trim().slice(0,40);prof.name=me;$("nameDlg").close();render();
 if(be&&user){try{await be.profile.save({name:me})}catch(err){toast("Couldn't save your name. "+err.message)}}else try{localStorage.setItem("afterword.app.name",me)}catch(err){}});
$("fDel").addEventListener("click",()=>{const ex=items.find(x=>x.id===editId),onPage=ex&&route()==="t-"+ex.id;opener=null;closeDlg();if(!ex)return;remove(ex.id);if(onPage)location.hash=TYPES[ex.type].slug;toast(`Deleted ${ex.title}`,()=>put(ex));$("view").focus({preventScroll:true})});
$("addBtn").addEventListener("click",()=>openDlg(null));
$("skip").addEventListener("click",e=>{e.preventDefault();$("view").focus()});
$("undoBtn").addEventListener("click",()=>{const u=undo;hideToast();if(u)u()});
$("toastX").addEventListener("click",hideToast);
$("menuBtn").addEventListener("click",()=>setSide(true));
$("scrim").addEventListener("click",()=>{setSide(false);$("menuBtn").focus()});
$("collapse").addEventListener("click",()=>{const m=$("app").classList.toggle("mini");$("collapse").setAttribute("aria-expanded",!m);$("collapse").setAttribute("aria-label",m?"Expand sidebar":"Collapse sidebar");try{localStorage.setItem(LSM,m?"1":"0")}catch(e){}});
$("snav").addEventListener("click",e=>{if(e.target.closest("a"))setSide(false)});
document.addEventListener("click",async e=>{const b=e.target.closest("button");if(!b)return;
 if(b.dataset.mv){const k=b.dataset.mv.lastIndexOf(":"),id=b.dataset.mv.slice(0,k),d=+b.dataset.mv.slice(k+1),it=items.find(i=>i.id===id);if(!it||!it.fav)return;
  moveRank(it.type,id,it.fav+d);const a=$("mv-"+id+(d<0?"-l":"-r")),z=$("mv-"+id+(d<0?"-r":"-l"));if(a&&!a.disabled)a.focus();else if(z)z.focus();return}
 if(b.dataset.finish)finish(b.dataset.finish);else if(b.dataset.edit)openDlg(b.dataset.edit);
 else if(b.dataset.add!==undefined){const t=TYPES[b.dataset.add]?b.dataset.add:undefined;openDlg(null,{...(t?{type:t}:{}),...(b.dataset.status?{status:b.dataset.status}:{})})}
 else if(b.dataset.pick){const[t,n]=b.dataset.pick.split(":");openDlg(null,{type:t,status:"done",fav:+n})}
 else if(b.dataset.clearq){filt.q="";filt.status="";$("q").value="";render()}
 else if(b.id==="nameBtn"){$("nName").value=me;try{$("nameDlg").showModal()}catch(err){$("nameDlg").setAttribute("open","")}$("nName").focus()}
 else if(b.id==="nextFeat"){featIdx++;try{localStorage.setItem(LSF,featIdx)}catch(err){}render()}
 else if(b.id==="copyBtn"){try{await navigator.clipboard.writeText(JSON.stringify(items,null,1));$("ioMsg").textContent="Copied."}catch(err){$("json").select();$("ioMsg").textContent="Selected. Press Ctrl+C to copy."}}
 else if(b.id==="importBtn"){let v;try{v=JSON.parse($("json").value)}catch(err){$("ioMsg").textContent="That isn't valid JSON.";return}if(!Array.isArray(v)){$("ioMsg").textContent="Paste a list of titles.";return}
  v=[...new Map(v.filter(x=>x&&typeof x==="object"&&!Array.isArray(x)).map(clean).map(x=>[x.id,x])).values()];
  if(!v.length){$("ioMsg").textContent="There are no entries in the box. Import replaces your whole collection, so nothing was changed.";return}
  const gone=items.filter(x=>!v.some(y=>y.id===x.id)).length;
  const ok=await ask("Replace your whole collection?",`Your ${plurN(items.length,"entry","entries")} will be replaced by the ${plurN(v.length,"entry","entries")} in the box.${gone?` ${plurN(gone,"entry isn't","entries aren't")} in the box and will be deleted.`:""} You can undo this straight afterwards.`,"Replace collection");
  if(!ok){$("ioMsg").textContent="Import cancelled. Nothing was changed.";return}
  const prev=items.map(x=>({...x,quotes:x.quotes.map(q=>({...q}))}));$("ioMsg").textContent="";
  replaceAll(v);toast(`Imported ${plurN(v.length,"entry","entries")}.`,()=>replaceAll(prev))}
 else if(b.dataset.retry)retry();
 else if(b.dataset.reload)location.reload();
 else if(b.dataset.pubretry){pub={handle:"",state:"",data:null};render()}
 else if(b.id==="dlBtn"){const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(items,null,1)],{type:"application/json"}));a.download=`afterword-backup-${today()}.json`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000);$("ioMsg").textContent="Backup downloaded."}
 else if((b.id==="resetDemo"||b.dataset.demoReset)&&demo()){if(await ask("Reset the demo?","Your changes to the sample collection are removed from this browser and the original fictional collection comes back.","Reset demo"))be.reset()}
 else if(b.id==="signOutBtn"){const bad=[...pending.keys()].filter(id=>failed.has(id)).length;
  if(bad&&!await ask("Sign out with unsaved changes?",`${plurN(bad,"change hasn't","changes haven't")} been saved to your account yet. Signing out removes ${bad===1?"it":"them"} from this device.`,"Sign out anyway"))return;
  forgetDevice([LS,LSP]);try{await be.signOut()}catch(err){saveLocal();savePending();toast("Couldn't sign out: "+err.message);return}startUser(null);location.hash="home"}
 else if(b.id==="delAcct"){const n=items.length;
  if(!await ask("Delete your account?",`This permanently deletes your account, ${plurN(n,"entry","entries")} and every image you've uploaded. It can't be undone.`,"Delete everything"))return;
  const keys=[LS,LSP];b.disabled=true;b.textContent="Deleting…";
  try{await be.deleteAccount()}catch(err){b.disabled=false;b.textContent="Delete account";toast("Couldn't finish deleting your account ("+err.message+"). Try again.");return}
  forgetDevice(keys);startUser(null);location.hash="home";toast("Your account and collection have been deleted.")}
 else if(b.dataset.stale){const s=stale;stale=[];if(b.dataset.stale==="save"&&s.length){for(const [id,it] of s){items=items.filter(x=>x.id!==id);if(it)items.push(it)}render();saveLocal();sync(s)}else{savePending();renderBar()}}
 else if(b.dataset.editf){editing[b.dataset.editf]=true;render();const t2=$("d-"+b.dataset.editf);if(t2)t2.focus()}
 else if(b.dataset.canf){const k=b.dataset.canf;editing[k]=false;render();const e2=$("view").querySelector(`[data-editf="${k}"]`);if(e2)e2.focus()}
 else if(b.dataset.view){filt.view=b.dataset.view==="list"?"list":"grid";try{localStorage.setItem(LSV,filt.view)}catch(err){}render()}
 else if(b.dataset.more){const n=filt.limit;filt.limit+=PAGE;render();const r2=$("lst")&&$("lst").children[n],a=r2&&r2.querySelector("a");if(a)a.focus()}
 else if(b.dataset.save){const it=itemOf(route());const ta=$("d-"+b.dataset.save);if(it&&ta){editing[b.dataset.save]=false;ta.removeAttribute("data-keep");const k=b.dataset.save;put({...it,[k]:ta.value.trim(),updated:today()});toast(k==="review"?"Review saved":"Saved");const e2=$("view").querySelector(`[data-editf="${k}"]`);if(e2)e2.focus()}}
 else if(b.dataset.delq!==undefined){const it=itemOf(route());if(it){const prev={...it,quotes:it.quotes.slice()};const qs=it.quotes.slice();qs.splice(+b.dataset.delq,1);put({...it,quotes:qs});toast("Quote removed",()=>put(prev))}}
 else if(b.dataset.rmback){const it=itemOf(route());if(it){const prev={...it};put({...it,backdrop:""});toast("Background removed",()=>put(prev))}}
 else if(b.dataset.start){const it=items.find(x=>x.id===b.dataset.start);if(it)put({...it,status:"active",updated:today()})}});
document.addEventListener("input",e=>{if(e.target.hasAttribute&&e.target.hasAttribute("data-count"))setCount(e.target)});
// sign-in link and public profile settings
document.addEventListener("submit",async e=>{const id=e.target.id;if(id!=="signForm"&&id!=="pubForm")return;e.preventDefault();
 if(id==="signForm"){const em=$("email").value.trim(),btn=$("signBtn"),msg=$("signMsg");if(!em)return;btn.disabled=true;msg.textContent="Sending…";
  try{await be.signIn(em);msg.textContent=`Check your inbox at ${em}. Open the link in this browser: it only works in the browser that asked for it.`}catch(err){msg.textContent="Couldn't send the link: "+err.message}btn.disabled=false;return}
 const h=$("pHandle").value.trim().toLowerCase(),pubOn=$("pPublic").checked,msg=$("pubMsg");
 if(h&&!/^[a-z0-9_]{3,30}$/.test(h)){msg.textContent="Use 3 to 30 lowercase letters, numbers or underscores.";$("pHandle").focus();return}
 if(pubOn&&!h){msg.textContent="Choose a profile address to make your profile public.";$("pHandle").focus();return}
 const next={handle:h||null,visibility:pubOn?"public":"private"};msg.textContent="Saving…";
 try{await be.profile.save(next);prof={...prof,...next};render();$("pubMsg").textContent=pubOn?"Saved. Your profile is public.":"Saved. Your profile is private."}catch(err){msg.textContent=err.message}});
document.addEventListener("submit",e=>{if(e.target.id!=="qForm")return;e.preventDefault();const it=itemOf(route());const tx=$("qText").value.trim();if(!it||!tx)return;
 if(it.quotes.length>=MAX.quotes){toast(`This page already holds ${MAX.quotes} quotes. Remove one to add another.`);return}const who=$("qWho").value.trim();$("qText").value="";$("qWho").value="";put({...it,quotes:[...it.quotes,{text:tx,who}],updated:today()});toast("Quote added")});
document.addEventListener("change",async e=>{const id2=e.target.id,cur=itemOf(route());
 if(cur&&id2==="dStatus"){const st=e.target.value;put({...cur,status:st,finished:st==="done"&&!cur.finished?today():cur.finished,updated:today()});return}
 if(cur&&id2==="dRating"){if(e.target.validity.badInput)return;const v=e.target.value===""?null:+e.target.value;put({...cur,rating:v,updated:today()});toast(v==null?"Rating cleared":"Rated "+(Math.round(Math.min(10,Math.max(0,v))*10)/10)+"/10");return}
 if(cur&&id2==="dFav"){rankPut(cur,+e.target.value,cur.type);return}
 if(cur&&id2==="dBack"){const fl=e.target.files[0];if(!fl||!assets)return;try{toast("Uploading background…");const bl=await shrinkTo(fl,1920,"w");const a=await assets.upload(bl);urls.set(a.id,URL.createObjectURL(bl));asked.add(a.id);const now=items.find(i=>i.id===cur.id);if(now){put({...now,backdrop:a.id});toast(bl.srcW<ART.bw?`Background added. It's only ${bl.srcW} pixels wide, so it may look soft; 1920 wide looks best.`:"Background added")}}catch(err){toast("Background upload failed: "+(err.message||err)+". Nothing was changed.")}e.target.value="";return}
 if(id2==="statusSel"){filt.status=e.target.value;filt.limit=PAGE;render()}else if(id2==="sortSel"){filt.sort=e.target.value;filt.limit=PAGE;render()}});
$("q").addEventListener("input",e=>{filt.q=e.target.value;filt.limit=PAGE;const r=route();if(filt.q.trim()&&r!=="library")location.hash="library";else render()});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&$("app").classList.contains("open")){setSide(false);$("menuBtn").focus()}
 if(e.key==="/"&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)&&!$("dlg").open&&!$("nameDlg").open){e.preventDefault();$("q").focus()}});
// leaving a public profile forgets it, so coming back fetches it again (it may have been made public or private meanwhile)
window.addEventListener("hashchange",()=>{featIdx=0;filt.limit=PAGE;if(route()!=="u/"+pub.handle)pub={handle:"",state:"",data:null};render()});

document.body.insertAdjacentHTML("beforeend",`<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset=".4" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".7"/></linearGradient></defs></svg>`);
$("collapse").setAttribute("aria-expanded",!$("app").classList.contains("mini"));
// on a phone the search box is too narrow for the full placeholder (its label stays the full phrase)
{const mq=matchMedia("(max-width:560px)"),ph=()=>{$("q").placeholder=mq.matches?"Search":"Search your collection"};ph();try{mq.addEventListener("change",ph)}catch(e){}}
// Start: with a backend, wait for the sign-in state; without one, run on this browser's own copy.
render();
makeBackend().then(b=>{be=b;if(b.mode!=="cloud"){auth="none";mode="local";conn="local";try{me=localStorage.getItem("afterword.app.name")||""}catch(e){}items=(loadLocal()||[]).map(clean);render();return}
 b.onAuth(startUser)},()=>{auth="error";render()});
