// Afterword data model: categories, statuses, limits and clean(), which every entry passes through before it is saved or shown.
// Shared by the app and its tests. Any new field must be added to clean() or saves will drop it.
export const TYPES={tv:{n:"TV",p:"TV shows",one:"show",slug:"tv",ch:"TV"},film:{n:"Film",p:"Films",one:"film",slug:"films",ch:"F"},anime:{n:"Anime",p:"Anime",one:"anime",slug:"anime",ch:"A"},toon:{n:"Animation",p:"Animated shows",one:"animated show",slug:"animation",ch:"An"},manga:{n:"Manga",p:"Manga",one:"manga",slug:"manga",ch:"M"},game:{n:"Game",p:"Games",one:"game",slug:"games",ch:"G"},book:{n:"Book",p:"Books",one:"book",slug:"books",ch:"B"},char:{n:"Character",p:"Characters",one:"character",slug:"characters",ch:"C"}};
export const isChar=i=>i.type==="char",media=i=>i.type!=="char";
export const TK=Object.keys(TYPES),SLUG={};for(const t of TK)SLUG[TYPES[t].slug]=t;
export const STATUS={active:"On the go",planned:"Backlog",done:"Finished",paused:"Paused",dropped:"Dropped"},TIERS=["S","A","B","C","D"];
export const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export const pad=n=>String(n).padStart(2,"0");
export const today=()=>{const d=new Date();return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate())};
export const MAX={desc:1200,review:6000,quote:500,quotes:40};
export const newId=()=>"m"+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
export function clean(o){return{id:/^[\w-]{1,100}$/.test(String(o.id??""))?String(o.id):newId(),title:String(o.title||"Untitled").slice(0,120),type:TYPES[o.type]?o.type:"tv",status:STATUS[o.status]?o.status:"planned",rating:o.rating==null||o.rating===""||isNaN(+o.rating)?null:Math.round(Math.min(10,Math.max(0,+o.rating))*10)/10,finished:/^\d{4}-\d\d-\d\d$/.test(o.finished||"")?o.finished:"",updated:/^\d{4}-\d\d-\d\d/.test(o.updated||"")?o.updated.slice(0,10):today(),note:String(o.note||"").slice(0,200),fav:[1,2,3,4,5].includes(+o.fav)?+o.fav:0,ord:[1,2,3,4,5].includes(+o.fav)?0:sortKey(o.ord),tier:TIERS.includes(o.tier)?o.tier:"",tpos:TIERS.includes(o.tier)?sortKey(o.tpos):0,cover:/^[\w.-]{1,200}$/.test(o.cover||"")?o.cover:"",from:String(o.from||"").slice(0,120),desc:String(o.desc||"").slice(0,1200),review:String(o.review||"").slice(0,6000),quotes:Array.isArray(o.quotes)?o.quotes.slice(0,40).map(q=>({text:String(q&&q.text||"").slice(0,500),who:String(q&&q.who||"").slice(0,80)})).filter(q=>q.text.trim()):[],backdrop:/^[\w.-]{1,200}$/.test(o.backdrop||"")?o.backdrop:""}}
export const ID_RE=/^[\w-]{1,100}$/;
// A place in a list, kept as a sort key: any number between two neighbours' keys fits between them. 0 means no place.
function sortKey(v){v=typeof v==="number"?v:0;return v>0&&v<1e12?v:0}
// Completes a list of sort keys, where 0 means "needs one". The others keep theirs, so a move saves one title, not the whole list.
export function fillKeys(ks){const r=ks.slice();for(let i=0;i<r.length;i++)if(!r[i]){const a=i?r[i-1]:0,b=r.slice(i+1).find(k=>k)||0;r[i]=b?(a+b)/2:a+1000}
 return r.every((k,i)=>k-(i?r[i-1]:0)>1e-4)?r:r.map((_,i)=>(i+1)*1000)}
// A category's ranking, in order. Ranks 1 to 5 are the Hall of Fame (fav; a rank can be empty, shown here as null); titles after that are ordered by ord.
export function ranking(list,t){const l=list.filter(i=>i.type===t),s=[1,2,3,4,5].map(n=>l.find(i=>i.fav===n)||null),rest=l.filter(i=>!i.fav&&i.ord).sort((a,b)=>a.ord-b.ord||a.title.localeCompare(b.title));
 if(!rest.length)while(s.length&&!s[s.length-1])s.pop();return s.concat(rest)}
export function rankOf(list,it){return it.fav||(it.ord?ranking(list,it.type).findIndex(x=>x&&x.id===it.id)+1:0)}
export function nextRank(list,t){const s=ranking(list,t),gap=s.indexOf(null);return gap<0?s.length+1:gap+1}
// Puts a title at a rank and returns every title that changes. An empty rank is simply filled; at a taken one the others move down. Rank 0 takes it out, and the rest close up.
export function rankAt(list,it,to){const s=ranking(list,it.type),from=s.findIndex(x=>x&&x.id===it.id);to=Math.min(to,Math.max(5,s.length+(from<0?1:0)));const j=to-1;
 if(!to){if(from<0)return [];s.splice(from,1)}
 else if(!s[j]){if(from>=0)s[from]=null;s[j]=it}
 else{if(from>=0)s.splice(from,1);else{const gap=s.indexOf(null,j);if(gap>=0)s.splice(gap,1)}s.splice(j,0,it)}
 const want=new Map([[it.id,{fav:0,ord:0}]]),rest=s.slice(5).filter(Boolean),ks=fillKeys(rest.map(x=>x.id===it.id||x.fav?0:x.ord));
 for(let i=0;i<5;i++)if(s[i])want.set(s[i].id,{fav:i+1,ord:0});rest.forEach((x,i)=>want.set(x.id,{fav:0,ord:ks[i]}));
 return list.filter(x=>want.has(x.id)&&(x.fav!==want.get(x.id).fav||x.ord!==want.get(x.id).ord)).map(x=>({...x,...want.get(x.id)}))}
export function tierList(list,t,k){return list.filter(i=>i.type===t&&i.tier===k).sort((a,b)=>(a.tpos||1e12)-(b.tpos||1e12)||a.title.localeCompare(b.title))}
// Puts a title in a tier, before another title or last, and returns every title that changes. No tier ("") takes it out.
export function tierAt(list,it,k,before){if(!k)return it.tier?[{...it,tier:"",tpos:0}]:[];
 const l=tierList(list,it.type,k),from=l.findIndex(x=>x.id===it.id),r=l.filter(x=>x.id!==it.id);let j=before?r.findIndex(x=>x.id===before):-1;if(j<0)j=r.length;if(from===j)return [];
 r.splice(j,0,it);const ks=fillKeys(r.map(x=>x.id===it.id?0:x.tpos));return r.flatMap((x,i)=>x.id===it.id||x.tpos!==ks[i]?[{...x,tier:k,tpos:ks[i]}]:[])}
