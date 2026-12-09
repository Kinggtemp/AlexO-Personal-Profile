// Afterword data model: categories, statuses, limits and clean(), which every entry passes through before it is saved or shown.
// Shared by the app and its tests. Any new field must be added to clean() or saves will drop it.
export const TYPES={tv:{n:"TV",p:"TV shows",one:"show",slug:"tv",ch:"TV"},film:{n:"Film",p:"Films",one:"film",slug:"films",ch:"F"},anime:{n:"Anime",p:"Anime",one:"anime",slug:"anime",ch:"A"},manga:{n:"Manga",p:"Manga",one:"manga",slug:"manga",ch:"M"},game:{n:"Game",p:"Games",one:"game",slug:"games",ch:"G"},book:{n:"Book",p:"Books",one:"book",slug:"books",ch:"B"},char:{n:"Character",p:"Characters",one:"character",slug:"characters",ch:"C"}};
export const isChar=i=>i.type==="char",media=i=>i.type!=="char";
export const TK=Object.keys(TYPES),SLUG={};for(const t of TK)SLUG[TYPES[t].slug]=t;
export const STATUS={active:"On the go",planned:"Backlog",done:"Finished",paused:"Paused",dropped:"Dropped"};
export const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export const pad=n=>String(n).padStart(2,"0");
export const today=()=>{const d=new Date();return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate())};
export const MAX={desc:1200,review:6000,quote:500,quotes:40};
export const newId=()=>"m"+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
export function clean(o){return{id:/^[\w-]{1,100}$/.test(String(o.id??""))?String(o.id):newId(),title:String(o.title||"Untitled").slice(0,120),type:TYPES[o.type]?o.type:"tv",status:STATUS[o.status]?o.status:"planned",rating:o.rating==null||o.rating===""||isNaN(+o.rating)?null:Math.round(Math.min(10,Math.max(0,+o.rating))*10)/10,finished:/^\d{4}-\d\d-\d\d$/.test(o.finished||"")?o.finished:"",updated:/^\d{4}-\d\d-\d\d/.test(o.updated||"")?o.updated.slice(0,10):today(),note:String(o.note||"").slice(0,200),fav:[1,2,3,4,5].includes(+o.fav)?+o.fav:0,cover:/^[\w.-]{1,200}$/.test(o.cover||"")?o.cover:"",from:String(o.from||"").slice(0,120),desc:String(o.desc||"").slice(0,1200),review:String(o.review||"").slice(0,6000),quotes:Array.isArray(o.quotes)?o.quotes.slice(0,40).map(q=>({text:String(q&&q.text||"").slice(0,500),who:String(q&&q.who||"").slice(0,80)})).filter(q=>q.text.trim()):[],backdrop:/^[\w.-]{1,200}$/.test(o.backdrop||"")?o.backdrop:""}}
export const ID_RE=/^[\w-]{1,100}$/;
