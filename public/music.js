export const SECTIONS=['Intro','Verse','Pre-Chorus','Chorus','Bridge','Outro'];
export const LANGS={en:'english',nl:'dutch',fr:'french',ar:'arabic',es:'spanish',de:'german',pt:'portuguese',it:'italian',tr:'turkish'};
export const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
export const uid=()=>globalThis.crypto?.randomUUID?.()??`${Date.now()}-${Math.random().toString(36).slice(2,10)}`;
export const wordsOf=text=>Array.from(String(text??'').matchAll(/\S+/g),m=>({text:m[0],start:m.index,end:m.index+m[0].length}));
export const normalized=text=>String(text??'').toLowerCase().replace(/[^\p{L}\p{N}\s']/gu,'').replace(/\s+/g,' ').trim();
const cap=(source,result)=>/^[A-Z]/.test(source)?result.charAt(0).toUpperCase()+result.slice(1):result;
export function makeRow(text='',extra={}){return {id:uid(),text:String(text),section:'',chords:[],bar:null,beat:1,start:null,end:null,uncertain:false,...extra};}
export function parsePastedLyrics(text){let section='';const rows=[];for(const raw of String(text).split(/\r?\n/)){const line=raw.trim();if(!line)continue;const cleaned=line.replace(/^\[|\]$/g,'').trim();const match=SECTIONS.find(x=>cleaned.toLowerCase()===x.toLowerCase()||new RegExp(`^${x}\\s+\\d+$`,'i').test(cleaned));if(match){section=match;continue;}rows.push(makeRow(line,{section}));}return rows;}
// Do not treat recognized words like "Verse" or "Chorus" as section labels.
// A segment may differ from the recognizer's full text. Preserve the latter instead of silently losing words.
const ws=text=>String(text??'').replace(/\s+/gu,' ').trim();
const timeOrNull=n=>Number.isFinite(n)?Math.max(0,n):null;
export const MAX_ROWS=5000;
export function transcriptFragment(chunks,text,start=null,end=null){const segments=(Array.isArray(chunks)?chunks:[]).filter(c=>typeof c?.text==='string'&&c.text.trim()).map(c=>({text:c.text,start:timeOrNull(c.start??c.timestamp?.[0]),end:timeOrNull(c.end??c.timestamp?.[1]),uncertain:!!c.uncertain,timed:c.timed!==false&&Number.isFinite(c.start??c.timestamp?.[0])&&Number.isFinite(c.end??c.timestamp?.[1])}));const raw=typeof text==='string'&&text.trim()?text:segments.map(c=>c.text).join(' ');return {start:timeOrNull(start),end:timeOrNull(end),text:raw,segments};}
// Wrap long recognition spans at musical phrase boundaries without adding, deleting,
// correcting or reordering any words. Intentional one-word responses remain possible.
const terminal=/[.!?…]["'”’)]*$/u;
const pauseBoundary=/[,;:]["'”’)]*$/u;
function splitLyricPhrases(text){
 const parts=String(text).split(/\r?\n+|(?<=[.!?…])\s+(?=\S)/u).map(x=>x.trim()).filter(Boolean),out=[];
 for(const part of parts){let remaining=part;while(wordsOf(remaining).length>14){
   const words=wordsOf(remaining);let split=10;
   // Prefer punctuation or a conjunction, leaving at least 3 words on both sides.
   for(let i=6;i<=Math.min(13,words.length-3);i++){if(pauseBoundary.test(words[i-1].text)){split=i;break;}if(/^(and|but|when|while|if|cause|because|so|then|yet)$/i.test(words[i].text))split=i;}
   const at=words[split].start;out.push(remaining.slice(0,at).trim());remaining=remaining.slice(at).trim();
 }if(remaining)out.push(remaining);}
 return out;
}
export function mergeTranscriptRows(rows,incoming){
 const result=rows.slice();for(const row of incoming){
  const prev=result.at(-1),a=prev?wordsOf(prev.text).length:0,b=wordsOf(row.text).length;
  const near=prev&&Number.isFinite(prev.end)&&Number.isFinite(row.start)&&row.start-prev.end<=.85&&row.start-prev.end>=-1;
  // Do not collapse short intentional lines when punctuation, a silence, or a source newline marks a boundary.
  if(prev&&near&&!terminal.test(prev.text)&&!prev.hardBreak&&!row.hardBreak&&(a<=3||b<=2)&&a+b<=12){
   const text=prev.text+' '+row.text;result[result.length-1]={...prev,text,originalText:text,end:row.end??prev.end,uncertain:prev.uncertain||row.uncertain,timed:prev.timed!==false&&row.timed!==false,timingApproximate:prev.timingApproximate||row.timingApproximate};
  }else result.push(row);
 }return result;
}
export function rowsFromTranscript(chunks,text,start=null,end=null){
 const fragment=transcriptFragment(chunks,text,start,end),raw=fragment.text;if(!raw.trim())return [];
 const segmentWords=wordsOf(fragment.segments.map(c=>c.text).join(' ')),rawTokens=wordsOf(raw);
 const tokenKey=x=>x.toLowerCase().replace(/[^\p{L}\p{N}'’]/gu,'').replace(/’/g,"'");
 const aligned=fragment.segments.length&&(ws(fragment.segments.map(c=>c.text).join(' '))===ws(raw)||(segmentWords.length===rawTokens.length&&segmentWords.every((w,i)=>tokenKey(w.text)===tokenKey(rawTokens[i].text))));
 const explicitBreaks=/\r?\n/u.test(raw);
 let source;
 if(aligned){
  // Preserve explicit newlines in the raw text while keeping the real model segments.
  const rawWords=wordsOf(raw);let cursor=0;
  source=fragment.segments.map(c=>{const n=wordsOf(c.text).length,first=rawWords[cursor],last=rawWords[cursor+n-1];cursor+=n;return {...c,text:first&&last?raw.slice(first.start,last.end):c.text};});
 }else{
  const first=fragment.segments[0],last=fragment.segments.at(-1);
  source=[{text:raw,start:first?.start??fragment.start,end:last?.end??fragment.end,uncertain:true,timed:false}];
 }
 let rows=[];
 for(const c of source){
  const phrases=splitLyricPhrases(c.text),weights=phrases.map(p=>Math.max(1,wordsOf(p).length)),sum=weights.reduce((a,b)=>a+b,0);let used=0;
  const hasTime=Number.isFinite(c.start)&&Number.isFinite(c.end)&&c.end>c.start;
  const next=phrases.map((lyric,i)=>{
   const a=hasTime?c.start+(c.end-c.start)*used/sum:c.start;used+=weights[i];
   const b=hasTime?c.start+(c.end-c.start)*used/sum:c.end;
   return makeRow(lyric,{originalText:lyric,start:a,end:b,timed:c.timed!==false&&hasTime,timingApproximate:phrases.length>1||c.timed===false,uncertain:!!c.uncertain,hardBreak:explicitBreaks||phrases.length>1});
  });
  rows=mergeTranscriptRows(rows,next);
 }
 return rows;
}
export function rawTranscriptText(transcript){return (transcript?.fragments||[]).map(f=>f.text).filter(x=>typeof x==='string'&&x.trim()).join('\n');}
export function cleanTranscript(value){if(!value||!Array.isArray(value.fragments))return null;return {filename:String(value.filename||'Opname').slice(0,200),sourceKey:/^[0-9a-f]{64}$/.test(value.sourceKey||'')?value.sourceKey:null,sourceKind:value.sourceKind==='song'?'song':'vocal',engine:String(value.engine||'').slice(0,30),language:LANGS[value.language]?value.language:'en',complete:value.complete===true,fragments:value.fragments.slice(0,2500).map(f=>transcriptFragment(f?.segments,typeof f?.text==='string'?f.text:'',f?.start,f?.end))};}
export const GENRES=['R&B','Pop','Funky','Mix','EDM'];
export const BEAT_CONTEXTS=['uploaded','described','none'];
export function cleanDirection(value={}){const genre=GENRES.includes(value?.genre)?value.genre:'';const beat=BEAT_CONTEXTS.includes(value?.beat)?value.beat:'';const description=String(value?.description||'').slice(0,500);const tempo=Number(value?.tempo);const valid=genre&&beat&&(beat!=='described'||description.trim());return {genre,beat,description,mood:String(value?.mood||'').slice(0,180),theme:String(value?.theme||'').slice(0,300),tempo:Number.isFinite(tempo)&&tempo>=40&&tempo<=240?tempo:null,confirmed:!!valid&&value.confirmed===true};}
export function directionReady(value){const d=cleanDirection(value);return d.confirmed;}
export function coachTips(value){const d=cleanDirection(value);if(!d.confirmed)return [];const tips={
 'R&B':['Laat ruimte voor lange klinkers, runs en ad-libs aan het einde van een zin; je hoeft niet alle tellen met woorden te vullen.','Een intieme verse met details en een eenvoudige emotionele hook geeft vaak contrast.'],
 'Pop':['Zoek één onthoudbare titelzin voor de chorus; houd de betekenis helder en de accenten zingbaar.','Een pre-chorus kan de spanning opbouwen met kortere zinnen of een verandering in ritme.'],
 'Funky':['Probeer korte, ritmische woorden op de groove; laat ruimte voor syncopen en antwoorden van de instrumental.','Een herhaalde call-and-response hook kan werken, maar forceer hem niet als de beat al druk is.'],
 'Mix':['Kies per sectie welk element vooropstaat: bijvoorbeeld een R&B-verse en een pop-achtige hook.','Houd één emotioneel thema of terugkerende frase aan zodat de combinatie samenhangt.'],
 'EDM':['Laat de opbouw richting drop of chorus ademen; een korte, herhaalbare hook kan over de productie heen dragen.','Probeer in een build-up minder tekst en een oplopende spanning; controleer waar de drop werkelijk begint.']};const out=[...(tips[d.genre]||[])];if(d.tempo!==null)out.push(d.tempo>=125?`Bij ${d.tempo} BPM: test korte frasen of zing half-time; sneller tempo betekent niet automatisch meer woorden.`:d.tempo<85?`Bij ${d.tempo} BPM: geef lange noten en rust ruimte. Controleer of een regel over twee maten beter voelt.`:`Bij ${d.tempo} BPM: probeer de belangrijkste woorden op vaste tellen en laat de rest natuurlijk vallen.`);else out.push('BPM is nog niet opgegeven. Tik het tempo of kies het bij de beat voordat je vaste maat- of lettergreepkeuzes maakt.');if(d.beat==='none')out.push('Je hebt nog geen beat gekozen: houd de tekstuele structuur voorlopig flexibel.');else if(d.beat==='described')out.push('Je beat is beschreven, niet beluisterd door de coach; test het advies tegen je echte groove.');else out.push('Beluister de geüploade beat bij elk voorstel; de coach krijgt alleen jouw beschrijving en eventueel BPM, niet de audio.');if(d.theme.trim())out.push(`Toets iedere regel aan je thema: ${d.theme.trim()}. Laat de verse details vertellen en de chorus de kern samenvatten.`);return out;}
const RULES=[
 [/\bi\b/g,'I','Het Engelse voornaamwoord I wordt met een hoofdletter geschreven.'],
 [/\b(im|ive)\b/gi,m=>({im:"I'm",ive:"I've",id:"I'd",ill:"I'll"}[m[0].toLowerCase()]),'Mogelijk ontbreekt een apostrof bij de samentrekking met I. Controleer de betekenis.'],
 [/\b(dont|doesnt|didnt|cant|couldnt|wont|wouldnt|shouldnt|isnt|arent|wasnt|werent|havent|hasnt|hadnt|youre|youve|theyre|theyll|thats|whats)\b/gi,m=>cap(m[0],({dont:"don't",doesnt:"doesn't",didnt:"didn't",cant:"can't",couldnt:"couldn't",wont:"won't",wouldnt:"wouldn't",shouldnt:"shouldn't",isnt:"isn't",arent:"aren't",wasnt:"wasn't",werent:"weren't",havent:"haven't",hasnt:"hasn't",hadnt:"hadn't",youre:"you're","we're":"we're",youve:"you've",theyre:"they're",theyll:"they'll",thats:"that's",whats:"what's"})[m[0].toLowerCase()]),'Een samentrekking heeft een apostrof nodig.'],
 [/\b(I|you|we|they)\s+(doesn't|doesnt)\b/gi,m=>`${m[1]} don't`,'Bij I, you, we en they gebruik je do, niet does.'],
 [/\b(he|she|it)\s+(don't|dont)\b/gi,m=>`${m[1]} doesn't`,'In standaardengels hoort bij he, she, it: doesn’t. Kan bewust dialect zijn.'],
 [/\b(I|you|we|they)\s+has\b/gi,m=>`${m[1]} have`,'Gebruik have bij I, you, we en they.'],
 [/\b(he|she|it)\s+have\b/gi,m=>`${m[1]} has`,'Gebruik has bij he, she en it.'],
 [/\b(he|she|it)\s+are\b/gi,m=>`${m[1]} is`,'Het onderwerp is enkelvoudig.'],
 [/\b(you|we|they)\s+is\b/gi,m=>`${m[1]} are`,'Gebruik are bij you, we en they.'],
 [/\bI\s+is\b/gi,'I am','Gebruik am bij I.'],
 [/\bI\s+are\b/gi,'I am','Gebruik am bij I.'],
 [/\b(you|we|they)\s+was\b/gi,m=>`${m[1]} were`,'Gebruik were bij you, we en they in standaardengels.'],
 [/\b(could|would|should|might|must)\s+of\b/gi,m=>`${m[1]} have`,'Dit is de klank van een samentrekking met have, niet of.'],
 [/\b(didn't|didnt|did)\s+(went|saw|came|took|gave|knew|felt|said|made|got|found|broke|left|met|ran|fell|lost|thought)\b/gi,m=>`${m[1].replace('didnt',"didn't")} ${{went:'go',saw:'see',came:'come',took:'take',gave:'give',knew:'know',felt:'feel',said:'say',made:'make',got:'get',found:'find',broke:'break',left:'leave',met:'meet',ran:'run',fell:'fall',lost:'lose',thought:'think'}[m[2].toLowerCase()]}`,'Na did of didn’t staat de basisvorm van het werkwoord.'],
 [/\b(don't|dont|doesn't|doesnt)\s+(knows|wants|needs|likes|sees|feels|loves|makes|has|goes)\b/gi,m=>`${m[1]} ${{knows:'know',wants:'want',needs:'need',likes:'like',sees:'see',feels:'feel',loves:'love',makes:'make',has:'have',goes:'go'}[m[2].toLowerCase()]}`,'Na do/does staat de basisvorm.'],
 [/\b(he|she)\s+(love|like|want|need|know|feel|see|say|make|take|think|miss|hold|call|stay|leave|look|come|run|sing|play|walk|talk|dream)\b/gi,m=>`${m[1]} ${m[2]}${m[2].toLowerCase().endsWith('s')?'es':'s'}`,'Bij he/she krijgt het werkwoord in de tegenwoordige tijd meestal een -s.'],
 [/\b(I|you|we|they)\s+(wants|needs|knows|feels|loves|likes|sees|makes|takes|says|thinks|holds|calls|stays|leaves)\b/gi,m=>`${m[1]} ${m[2].slice(0,-1)}`,'Bij dit onderwerp gebruik je de basisvorm, zonder -s.'],
 [/\bmore\s+(better|worse|easier|harder|closer|higher|lower|stronger|faster|slower)\b/gi,m=>m[1],'Een vergrotende trap heeft hier niet ook more nodig.'],
 [/\bmost\s+(best|worst)\b/gi,m=>m[1],'Best/worst is al een overtreffende trap.'],
 [/\b(seperat(e|ed|ely)|recieve|beleive|definately|definatly|beautifull|beutiful|tommorow|tomorow|becuase|becouse|throught|truely|alot|allot of|untill|begining|comming|happend|happyness|neccessary|wonted|finaly|rythm)\b/gi,m=>cap(m[0],({seperate:'separate',seperated:'separated',seperately:'separately',recieve:'receive',beleive:'believe',definately:'definitely',definatly:'definitely',beautifull:'beautiful',beutiful:'beautiful',tommorow:'tomorrow',tomorow:'tomorrow',becuase:'because',becouse:'because',throught:'through',truely:'truly',alot:'a lot','allot of':'a lot of',untill:'until',begining:'beginning',comming:'coming',happend:'happened',happyness:'happiness',neccessary:'necessary',wonted:'wanted',finaly:'finally',rythm:'rhythm'})[m[0].toLowerCase()]),'Mogelijke spelfout. Controleer of dit het bedoelde woord is.'],
 [/\b(a)\s+(hour|honest|honor|honour|answer|apple|idea|ocean|empty|easy|open|old|end|angel|umbrella|only|other)\b/gi,m=>`${cap(m[1],'an')} ${m[2]}`,'Gebruik an voor een klinkerklank.'],
 [/\b(an)\s+(universe|university|unique|useful|united|one|once|European|euphoria)\b/gi,m=>`${cap(m[1],'a')} ${m[2]}`,'Dit woord begint met een medeklinkerklank: gebruik a.'],
 [/\b(your)\s+(beautiful|amazing|the one|so good|so far|not here|the only)(?=\s*[.!?,;]?\s*$)/gi,m=>`${cap(m[1],"you're")} ${m[2]}`,'Mogelijk bedoel je you are (you’re), niet het bezittelijke your.'],
 [/\b(their)\s+(going|coming|not|waiting|looking|here|there)\b/gi,m=>`${cap(m[1],"they're")} ${m[2]}`,'Mogelijk bedoel je they are (they’re).'],
 [/\b(its)\s+(been|over|alright|okay|ok|too late|not|time to)\b/gi,m=>`${cap(m[1],"it's")} ${m[2]}`,'Mogelijk bedoel je it is / it has (it’s), niet its.'],
 [/\b(than)\s+(I left|you left|we went|it happened)\b/gi,m=>`${cap(m[1],'then')} ${m[2]}`,'Then betekent daarna; than gebruik je in een vergelijking.'],
 [/\b(lets)\s+(go|fly|dance|try|stay|leave|make|take|start|get|fall)\b/gi,m=>`${cap(m[1],"let's")} ${m[2]}`,'Gebruik let’s als afkorting van let us.'],
 [/\b(informations|advices|furnitures|equipments|homeworks)\b/gi,m=>cap(m[0],m[0].slice(0,-1)),'Dit zelfstandig naamwoord is in standaardengels meestal ontelbaar.'],
 [/\b(people)\s+is\b/gi,m=>`${m[1]} are`,'People is hier meervoud.'],
 [/\b(much)\s+(people|things|times|days|years|words|dreams|friends)\b/gi,m=>`${cap(m[1],'many')} ${m[2]}`,'Gebruik many bij telbare meervouden.'],
 [/\b(many)\s+(love|time|money|water|music)\b/gi,m=>`${cap(m[1],'much')} ${m[2]}`,'Hier is much meestal natuurlijker bij een ontelbaar zelfstandig naamwoord.'],
 [/\b(depends|depend)\s+of\b/gi,m=>`${m[1]} on`,'De gebruikelijke combinatie is depend on.'],
 [/\b(married)\s+with\b/gi,m=>`${m[1]} to`,'In standaardengels gebruik je married to.'],
 [/\b(listen)\s+(me|you|him|her|them|the music|my heart)\b/gi,m=>`${m[1]} to ${m[2]}`,'Bij listen hoort meestal to voor het object.'],
 [/\b(explain)\s+me\b/gi,m=>`${m[1]} to me`,'Gebruik explain to me.'],
 [/\b(advices|suggestions)\s+is\b/gi,m=>`${m[1]} are`,'Controleer het getal van het onderwerp.'],
 [/\b(the|a|an|to|is|of|and|my|your)\s+\1\b/gi,m=>m[1],'Dubbel woord. Misschien bewuste herhaling voor de melodie.']
];
export function grammarIssues(text){const raw=String(text);const candidates=[];for(const [re,sub,reason] of RULES){re.lastIndex=0;for(const match of raw.matchAll(re)){let replacement=typeof sub==='function'?sub(match):sub;if(replacement==null||replacement===match[0])continue;candidates.push({start:match.index,end:match.index+match[0].length,original:match[0],replacement,reason,kind:'local'});}}candidates.sort((a,b)=>a.start-b.start||b.end-b.start-(a.end-a.start));const out=[];for(const x of candidates){if(!out.some(y=>x.start<y.end&&x.end>y.start))out.push(x);}return out;}
const STYLE_RULES=[[/\bin my life forever\b/i,'forever in my life','Iets vloeiender woordvolgorde; check of de klemtonen passen.'],[/\bvery very much\b/i,'so much','Kortere, natuurlijkere formulering.'],[/\bi am in love with you\b/i,"I'm in love with you",'Natuurlijke samentrekking, één lettergreep korter.'],[/\bi do not know\b/i,"I don't know",'Meer spreektaal en korter voor zang.'],[/\bi cannot\b/i,"I can't",'Kortere en vaak natuurlijkere spreektaal.'],[/\bwant to\b/i,'wanna','Informele zangoptie; niet gebruiken als je formeel Engels wilt.'],[/\bgonna\s+be\b/i,'going to be','Meer uitgesproken, formele optie; kost mogelijk een extra lettergreep.'],[/\bfor all of my life\b/i,'all my life','Korter en natuurlijker, met behoud van betekenis.'],[/\ball of the time\b/i,'all the time','Kortere, gangbare uitdrukking.'],[/\bfeel myself alone\b/i,'feel alone','Natuurlijker Engels met dezelfde kernbetekenis.'],[/\bmake me to feel\b/i,'make me feel','Na make + object volgt de basisvorm.']];
export function applyIssues(text,issues){let out=String(text);for(const i of [...issues].sort((a,b)=>b.start-a.start)){if(out.slice(i.start,i.end)===i.original)out=out.slice(0,i.start)+i.replacement+out.slice(i.end);}return out;}
export function localAlternative(text,issues=grammarIssues(text)){const corrected=applyIssues(text,issues);for(const [re,repl,reason] of STYLE_RULES){if(re.test(corrected)){const value=corrected.replace(re,m=>cap(m,repl));if(value!==text)return {text:value,reason};}}if(corrected!==text)return {text:corrected,reason:'Alle gevonden lokale correcties gecombineerd. Controleer betekenis, ritme en rijm.'};return null;}
export function normalizeCloudReview(rows,result){const map=new Map(rows.map(r=>[r.id,r]));const out={};for(const item of Array.isArray(result?.lines)?result.lines:[]){const row=map.get(String(item.id));if(!row)continue;const issues=[];for(const c of Array.isArray(item.corrections)?item.corrections:[]){if(typeof c.original!=='string'||!c.original||typeof c.replacement!=='string'||c.original===c.replacement)continue;const from=row.text.indexOf(c.original);if(from<0)continue;const issue={start:from,end:from+c.original.length,original:c.original,replacement:c.replacement.slice(0,400),reason:String(c.reason||'Controleer deze formulering.').slice(0,500),kind:'ai'};if(!issues.some(i=>i.start<issue.end&&issue.start<i.end))issues.push(issue);}const alternative=typeof item.alternative==='string'&&item.alternative.trim()&&item.alternative.trim()!==row.text.trim()?{text:item.alternative.trim().slice(0,500),reason:String(item.alternativeReason||'Alternatieve formulering; controleer het ritme.').slice(0,500)}:null;const section=SECTIONS.includes(item.section)?{section:item.section,reason:String(item.sectionReason||'Tekstuele suggestie; beluister de melodie om te beslissen.').slice(0,500),kind:'ai'}:null;const options=(Array.isArray(item.options)?item.options:[]).filter(o=>typeof o?.text==='string'&&o.text.trim()&&o.text.trim()!==row.text.trim()).slice(0,3).map(o=>({text:o.text.trim().slice(0,500),reason:String(o.reason||'Probeer deze richting op je melodie.').slice(0,500)}));out[row.id]={text:row.text,issues,alternative,section,options,tip:String(item.tip||'').slice(0,800)};}return out;}
export function combineIssues(local,cloud){const all=[...(cloud||[]),...local];const out=[];for(const a of all){if(!out.some(b=>a.start<b.end&&a.end>b.start))out.push(a);}return out.sort((a,b)=>a.start-b.start);}
export function suggestStructure(rows){const out={};const relevant=rows.filter(r=>r.text.trim());const count=relevant.length;if(!count)return out;const norms=relevant.map(r=>normalized(r.text));const counts=new Map();for(const n of norms)if(n)counts.set(n,(counts.get(n)||0)+1);const repeated=norms.map(n=>n.split(' ').length>=2&&(counts.get(n)||0)>1);const hookPositions=repeated.map((r,i)=>r?i:-1).filter(i=>i>=0);let hookBlocks=0;for(let i=0;i<repeated.length;i++)if(repeated[i]&&(i===0||!repeated[i-1]))hookBlocks++;
const firstHook=hookPositions[0]??-1,lastHook=hookPositions.at(-1)??-1;for(let i=0;i<count;i++){const row=relevant[i],n=norms[i],wordCount=wordsOf(row.text).length;let section='Verse',reason='Deze unieke regel kan het verhaal of gevoel verder opbouwen. De melodie kan tot een andere indeling leiden.';if(repeated[i]){section='Chorus';reason='Deze tekstuele hook komt meer dan één keer terug; herhaling past vaak bij een refrein.';}else if(i===0&&count>=5&&wordCount<=4&&(firstHook<0||firstHook>1)){section='Intro';reason='Een korte openingszin kan het thema introduceren voordat het verhaal begint.';}else if(firstHook>=0&&i>0&&i===firstHook-1&&!repeated[i]){section='Pre-Chorus';reason='Deze regel staat direct vóór de eerste terugkerende hook. Gebruik hem om spanning naar het refrein te bouwen.';}else if(firstHook>=0&&repeated[i+1]&&i>firstHook&&!repeated[i-1]){section='Pre-Chorus';reason='Deze unieke regel leidt weer naar een herhaalde hook; kan een overgang naar het refrein zijn.';}else if(hookBlocks>=2&&i>firstHook&&i<lastHook&&repeated.slice(0,i).filter(Boolean).length>=2&&wordCount>=4&&!repeated[i-1]&&!repeated[i+1]&&i>=Math.floor(count*.56)){section='Bridge';reason='Een later, nieuw tekstidee tussen hookblokken kan contrast geven. Controleer of de harmonie of melodie ook afwijkt.';}else if(i===count-1&&count>=5&&wordCount<=4){section='Outro';reason='Een korte slotregel kan de emotie laten uitklinken en afsluiten.';}else if(count<4){reason='Er zijn nog weinig regels om de opbouw te bepalen; voorlopig is een verse een flexibel begin.';}out[row.id]={section,reason,kind:'local'};}return out;}
// Copy each source row exactly once into a separate draft, preserving edits, chords and IDs.
export function buildStructureDraft(rows,proposals={}){
 const copied=rows.map(r=>({...r,chords:(r.chords||[]).map(c=>({...c})),section:SECTIONS.includes(r.section)?r.section:(SECTIONS.includes(proposals[r.id]?.section)?proposals[r.id].section:''),adviceReason:r.section?'Jouw bestaande sectie blijft staan.':proposals[r.id]?.reason||'Kies zelf een sectie voor deze regel.'}));
 const intro=copied.filter(r=>r.section==='Intro'),outro=copied.filter(r=>r.section==='Outro'),bridge=copied.filter(r=>r.section==='Bridge');
 const cycles=[];let cycle=[];let chorusSeen=false;const flush=()=>{if(cycle.length)cycles.push(cycle);cycle=[];chorusSeen=false;};
 for(const row of copied){if(row.section==='Intro'||row.section==='Outro')continue;if(row.section==='Bridge'){flush();continue;}if(chorusSeen&&row.section!=='Chorus')flush();cycle.push(row);if(row.section==='Chorus')chorusSeen=true;}flush();
 const rank=r=>r.section==='Verse'?0:r.section==='Pre-Chorus'?1:r.section==='Chorus'?2:1;
 const sorted=cycles.map(c=>c.slice().sort((x,y)=>rank(x)-rank(y))),order=sorted.flat();
 // Keep separate hook occurrences distinct, even if a bridge was the only separator.
 let lastChorus=-1,offset=0;for(const c of sorted){const at=c.findIndex(r=>r.section==='Chorus');if(at>=0)lastChorus=offset+at;offset+=c.length;}
 if(bridge.length&&lastChorus>=0)order.splice(lastChorus,0,...bridge);else order.push(...bridge);
 return [...intro,...order,...outro];
}
export function songBlocks(rows){
 const blocks=[];for(const row of rows||[]){const section=SECTIONS.includes(row.section)?row.section:'';if(!blocks.length||blocks.at(-1).section!==section)blocks.push({section,rows:[]});blocks.at(-1).rows.push(row);}
 const counts={};for(const block of blocks){const s=block.section;counts[s]=(counts[s]||0)+1;block.label=s==='Verse'?'Verse '+counts[s]:s||'Lyrics';}
 return blocks;
}
export function songLyricsText(project,rows=project.rows){
 const title=String(project.title||'').trim();const parts=[];if(title&&title!=='Untitled song')parts.push(title);
 const nonempty=(rows||[]).filter(r=>r.text.trim());const hasSections=nonempty.some(r=>r.section);
 for(const block of songBlocks(nonempty)){const lines=block.rows.map(r=>r.text.trim());if(hasSections)lines.unshift('['+block.label+']');parts.push(lines.join('\n'));}
 return parts.join('\n\n');
}
const CHROMATIC=['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B'];
const NOTE_MAP={C:0,'C#':1,Db:1,D:2,'D#':3,Eb:3,E:4,Fb:4,'E#':5,F:5,'F#':6,Gb:6,G:7,'G#':8,Ab:8,A:9,'A#':10,Bb:10,B:11,Cb:11,'B#':0};
const QUALITY={ '':[0,4,7],m:[0,3,7],min:[0,3,7],maj:[0,4,7],7:[0,4,7,10],maj7:[0,4,7,11],m7:[0,3,7,10],min7:[0,3,7,10],dim:[0,3,6],dim7:[0,3,6,9],aug:[0,4,8],sus:[0,5,7],sus2:[0,2,7],sus4:[0,5,7],add9:[0,4,7,14],madd9:[0,3,7,14],6:[0,4,7,9],m6:[0,3,7,9],9:[0,4,7,10,14],maj9:[0,4,7,11,14],m9:[0,3,7,10,14],m7b5:[0,3,6,10],5:[0,7]};
export function parseChord(name){let n=String(name??'').trim().replace(/♯/g,'#').replace(/♭/g,'b').replace(/Δ/g,'maj').replace(/−/g,'m').replace(/\s+/g,'');const m=n.match(/^([A-Ga-g])([#b]?)([^/]*)(?:\/([A-Ga-g])([#b]?))?$/);if(!m)return null;const root=m[1].toUpperCase()+m[2],q=m[3].replace(/^M(?=7|9|$)/,'maj').replace(/^minor/,'m').replace(/^major/,'maj').toLowerCase();const intervals=QUALITY[q];if(!intervals||NOTE_MAP[root]===undefined)return null;const bass=m[4]?m[4].toUpperCase()+m[5]:null;if(bass&&NOTE_MAP[bass]===undefined)return null;const rootIndex=NOTE_MAP[root];const pitches=[...new Set(intervals.map(i=>(rootIndex+i)%12))];const notes=pitches.map(x=>CHROMATIC[x]);notes[0]=root;return {name:`${root}${q==='maj'?'':q}${bass?'/'+bass:''}`,root,quality:q,rootIndex,intervals,pitches,notes,bass,bassIndex:bass?NOTE_MAP[bass]:null};}
export const guitarShapes={C:['x',3,2,0,1,0],Cm:['x',3,5,5,4,3],D:['x','x',0,2,3,2],Dm:['x','x',0,2,3,1],E:[0,2,2,1,0,0],Em:[0,2,2,0,0,0],F:[1,3,3,2,1,1],Fm:[1,3,3,1,1,1],G:[3,2,0,0,0,3],Gm:[3,5,5,3,3,3],A:['x',0,2,2,2,0],Am:['x',0,2,2,1,0],B:['x',2,4,4,4,2],Bm:['x',2,4,4,3,2],Bb:['x',1,3,3,3,1],Bbm:['x',1,3,3,2,1],C7:['x',3,2,3,1,0],D7:['x','x',0,2,1,2],E7:[0,2,0,1,0,0],G7:[3,2,0,0,0,1],A7:['x',0,2,0,2,0],Am7:['x',0,2,0,1,0],Em7:[0,2,2,0,3,0],Dm7:['x','x',0,2,1,1],Cmaj7:['x',3,2,0,0,0],Fmaj7:['x','x',3,2,1,0],Gmaj7:[3,2,0,0,0,2],Dmaj7:['x','x',0,2,2,2],Amaj7:['x',0,2,1,2,0],Dsus2:['x','x',0,2,3,0],Dsus4:['x','x',0,2,3,3],Asus2:['x',0,2,2,0,0],Asus4:['x',0,2,2,3,0],Esus4:[0,2,2,2,0,0],'F#':[2,4,4,3,2,2],'F#m':[2,4,4,2,2,2],Ab:[4,6,6,5,4,4],Abm:[4,6,6,4,4,4],Eb:['x',6,8,8,8,6],Ebm:['x',6,8,8,7,6],Db:['x',4,6,6,6,4],Dbm:['x',4,6,6,5,4]};
export function chordShape(name){const c=parseChord(name);if(!c||c.bass)return null;const normalized=c.name.replace(/^C#/,'Db').replace(/^D#/,'Eb').replace(/^G#/,'Ab').replace(/^A#/,'Bb').replace(/^Gb/,'F#');return guitarShapes[normalized]||null;}
export function sanitizeChords(chords,text){const n=wordsOf(text).length;const list=[];for(const c of Array.isArray(chords)?chords:[]){const parsed=parseChord(c.name);const word=Number(c.word);if(parsed&&Number.isInteger(word)&&word>=0&&word<n&&!list.some(x=>x.word===word))list.push({word,name:parsed.name});}return list.sort((a,b)=>a.word-b.word);}
export function planRows(rows,barsPerLine=1,meter=4){let bar=1;return rows.map(r=>{const out={...r,bar,beat:1};if(r.text.trim())bar+=Math.max(1,Number(barsPerLine)||1);return out;});}
export function lineAtBeat(rows,bar,beat,meter=4){const target=(bar-1)*meter+beat-1;const eligible=rows.filter(r=>Number.isFinite(r.bar)&&r.bar>=1&&r.text.trim()).sort((a,b)=>(a.bar-b.bar)||((a.beat||1)-(b.beat||1)));let active=null,next=null;for(const r of eligible){const pos=(r.bar-1)*meter+(clamp(r.beat||1,1,meter)-1);if(pos<=target)active=r;else{next=r;break;}}return {active,next};}
export function sheetText(project){const out=[project.title||'Untitled song',`${project.bpm||90} BPM · ${project.meter||4} tellen per maat`,''];let previous='';for(const row of project.rows||[]){if(row.section&&row.section!==previous){out.push(`[${row.section}]`);previous=row.section;}const words=wordsOf(row.text);if(!words.length){out.push('');continue;}const chordMap=new Map((row.chords||[]).map(c=>[c.word,c.name]));let chordLine='',lyricLine='';words.forEach((w,i)=>{const chord=chordMap.get(i)||'';const span=Math.max(w.text.length,chord.length)+1;lyricLine+=w.text.padEnd(span);chordLine+=chord.padEnd(span);});if(chordLine.trim())out.push(chordLine.trimEnd());out.push(lyricLine.trimEnd());}return out.join('\n');}
function cleanPracticeSync(value){
 if(!value||!/^[0-9a-f]{64}$/.test(value.audioKey||''))return null;
 const intro=Number.isFinite(value.introStart)&&value.introStart>=0&&value.introStart<=1200?value.introStart:null;
 const cues=(Array.isArray(value.cues)?value.cues:[]).slice(0,MAX_ROWS).filter(c=>typeof c.id==='string'&&c.id.length<100&&typeof c.originalText==='string'&&Number.isFinite(c.start)&&Number.isFinite(c.end)&&c.start>=0&&c.end>c.start&&c.end<=1200).map(c=>({id:c.id,originalText:c.originalText.slice(0,6000),start:c.start,end:c.end,timingApproximate:!!c.timingApproximate,uncertain:!!c.uncertain}));
 return {audioKey:value.audioKey,introStart:intro,cues};
}
export function projectImport(obj){if(!obj||!Array.isArray(obj.rows)||obj.rows.length>MAX_ROWS)throw new Error('Ongeldig LyricoPhone-project.');const seen=new Set();const rows=obj.rows.map(r=>{if(typeof r.text!=='string')throw new Error('Ongeldige lyricregel.');const text=r.text.slice(0,6000);let id=typeof r.id==='string'&&r.id.length<100?r.id:uid();if(seen.has(id))id=uid();seen.add(id);return makeRow(text,{id,...(typeof r.originalText==='string'?{originalText:r.originalText.slice(0,6000)}:{}),section:SECTIONS.includes(r.section)?r.section:'',chords:sanitizeChords(r.chords,text),bar:Number.isInteger(r.bar)&&r.bar>=1&&r.bar<=9999?r.bar:null,beat:clamp(Number(r.beat)||1,1,6),start:Number.isFinite(r.start)?Math.max(0,r.start):null,end:Number.isFinite(r.end)?Math.max(0,r.end):null,uncertain:!!r.uncertain,timed:r.timed===true,timingApproximate:!!r.timingApproximate});});return {version:3,practiceSync:cleanPracticeSync(obj.practiceSync),transcript:cleanTranscript(obj.transcript),direction:cleanDirection(obj.direction),title:String(obj.title||'Untitled song').slice(0,140),language:LANGS[obj.language]?obj.language:'en',bpm:clamp(Number(obj.bpm)||90,40,240),meter:[3,4,6].includes(Number(obj.meter))?Number(obj.meter):4,downbeat:clamp(Number(obj.downbeat)||0,0,900),instrument:obj.instrument==='piano'?'piano':'guitar',rows};}
