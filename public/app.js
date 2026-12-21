import {SECTIONS,LANGS,clamp,wordsOf,makeRow,parsePastedLyrics,rowsFromTranscript,mergeTranscriptRows,transcriptFragment,rawTranscriptText,cleanDirection,directionReady,coachTips,MAX_ROWS,grammarIssues,localAlternative,normalizeCloudReview,combineIssues,suggestStructure,buildStructureDraft,songBlocks,songLyricsText,parseChord,chordShape,sanitizeChords,planRows,lineAtBeat,sheetText,projectImport} from './music.js';
import {tempoAdvice,initialBeatGrid,meterLabel,rehearsalPlan,timedRehearsalPlan,shiftRehearsalPlan,cueState,rehearsalPosition,playbackRate,practiceClock} from './practice.js';
import {analyzeRhythm} from './rhythm.js';
import {openingCountIds,timelineMatch,recoverCueRows,countInPlan,startSingingAt} from './cue-sync.js';
import {SAMPLE_RATE,formatTime,decodeAudio,audioFileKey,drawWave,pcmToWav,toBase64,splitNearSilence,normalizeCloudTranscript,tapBpm,beatPosition} from './audio.js';
const $=id=>document.getElementById(id);const STORAGE='lyricophone-project-v2';
const defaultProject=()=>({version:3,transcript:null,direction:cleanDirection(),title:'Untitled song',language:'en',bpm:90,meter:4,downbeat:0,instrument:'guitar',rows:[]});
let project=defaultProject();try{const saved=localStorage.getItem(STORAGE);if(saved)project=projectImport(JSON.parse(saved));}catch{}
let selected=project.rows[0]?.id||null,editId=null,reviewTab='ideas',cloudReview={},structure={},cloudEnabled=false,reviewing=false,grammarEnabled=project.language==='en',structureRequested=false,reviewRev=0,lineWish='',lineGoal='natural';
let grammarReview={},grammarReviewing=false,grammarRev=0,autoCloudGrammar=false,engineTouched=false,structureDraft=[],draftRev=0,draftReviewing=false;
let sourceFile=null,sourceURL=null,sourceTranscriptURL=null,sourceSamples=null,focusedSamples=null,sourceKey=null,sourceKindTouched=false,sourceDuration=0,sourceRev=0,sourcePreparing=false,transcribing=false,transcribeWorker=null,transcribeAbort=null,transcribeRev=0,capture=null,capturePublished=false,preparingModel=false,preparedModel=null;
let beatFile=null,beatURL=null,beatDuration=0,beatKey=null,beatRev=0,analysisPending=false,introSyncing=false,introSyncAbort=null,introCueRows=new Map(),rhythmWorker=null,rhythmCancel=null,toastTimer,saveTimer,tempoTimer,playing=false,practiceTimer=null,standaloneTime=0,clockStart=0,audioCtx=null,lastScheduled=-Infinity,currentPos={bar:1,beat:1,absolute:0},tapTimes=[],lastBeatKey='';
const limits={audio:150*1024*1024,seconds:1200};const engineHints={small:'Groter model voor betere lokale herkenning. Aanbevolen op een Mac of pc; de eerste download kan groot zijn.',base:'Snelle start met een goede balans tussen snelheid en nauwkeurigheid. Je ziet elk klaar fragment direct.',tiny:'Lichtste lokale model. Minder nauwkeurig bij gezongen of gemompelde woorden.',cloud:'Whisper Large v3 Turbo op Cloudflare Workers AI. Je kiest bewust voor verzending van de audio; er kunnen Cloudflare AI-kosten ontstaan.'};
$('engine').value='base';
const h=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=String(text);return e;};
const button=(text,handler,cls='btn outline',title)=>{const b=h('button',cls,text);b.type='button';b.addEventListener('click',handler);if(title)b.title=title;return b;};
const labelField=(label,control)=>{const l=h('label','field');l.append(h('span','',label),control);return l;};
function toast(text){clearTimeout(toastTimer);$('toast').hidden=false;$('toast').textContent=text;toastTimer=setTimeout(()=>$('toast').hidden=true,3500);}
function save(){try{localStorage.setItem(STORAGE,JSON.stringify(project));$('save-state').textContent='Tekst en akkoorden lokaal bewaard · audiobestanden blijven niet opgeslagen.';}catch{$('save-state').textContent='Lokaal bewaren mislukt. Exporteer je project om verlies te voorkomen.';}}
function queueSave(){clearTimeout(saveTimer);$('save-state').textContent='Wijzigingen bewaren…';saveTimer=setTimeout(save,180);}
function activeRow(){return project.rows.find(r=>r.id===selected)||null;}
function setReviewTab(tab){reviewTab=tab;for(const b of document.querySelectorAll('.review-tab')){const active=b.dataset.review===tab;b.classList.toggle('active',active);b.setAttribute('aria-selected',String(active));}renderReview();}
function clearAI(id){delete cloudReview[id];delete grammarReview[id];}
function computed(row){const cached=cloudReview[row.id]?.text===row.text?cloudReview[row.id]:null;const checked=grammarReview[row.id]?.text===row.text?grammarReview[row.id]:null;const reviewingEnglish=grammarEnabled&&!transcribing&&project.language==='en';const loc=reviewingEnglish?grammarIssues(row.text):[];const issues=reviewingEnglish?combineIssues(combineIssues(loc,checked?.issues),cached?.issues):[];return {issues,alternative:!transcribing?(cached?.alternative||checked?.alternative||(reviewingEnglish?localAlternative(row.text,issues):null)):null,options:cached?.options||[],tip:cached?.tip||'',structure:structureRequested&&!transcribing?(cached?.section||structure[row.id]):null};}
function updateData(){structure=structureRequested?suggestStructure(project.rows):{};if(!activeRow())selected=project.rows[0]?.id||null;queueSave();}
function renderAll(){updateData();renderLines();renderRaw();renderReview();renderSheet();renderBeat(true);}
function resetDirectionAdvice(){cloudReview={};structure={};structureRequested=false;reviewRev++;}
function resetAdvice(){resetDirectionAdvice();grammarReview={};grammarEnabled=project.language==='en';grammarRev++;draftRev++;}
function syncDirection(){const d=cleanDirection(project.direction);project.direction=d;$('genre').value=d.genre;$('beat-context').value=d.beat;$('beat-description').value=d.description;$('coach-tempo').value=d.tempo??'';$('mood').value=d.mood;$('theme').value=d.theme;renderDirectionStatus();}
function renderDirectionStatus(){const ready=directionReady(project.direction);const label=$('direction-status');label.textContent=ready?`${project.direction.genre} · ${project.direction.tempo??'BPM nog open'}${project.direction.tempo?' BPM':''}`:'Nog niet besproken';label.classList.toggle('direction-status-confirmed',ready);$('confirm-direction').textContent=ready?'Richting bevestigd':'Bevestig mijn richting';}
function readDirection(confirmed=false){return cleanDirection({genre:$('genre').value,beat:$('beat-context').value,description:$('beat-description').value,tempo:$('coach-tempo').value,mood:$('mood').value,theme:$('theme').value,confirmed});}
function directionChanged(){project.direction=readDirection(false);resetDirectionAdvice();renderDirectionStatus();queueSave();renderLines();renderReview();renderAdvice();}
function requireDirection(){if(directionReady(project.direction))return true;$('direction-panel').open=true;$('direction-panel').scrollIntoView({behavior:'smooth',block:'center'});toast('Kies genre en beatcontext en bevestig eerst jouw richting.');return false;}
function renderRaw(){const t=(transcribing&&capture)?capture:project.transcript;const box=$('raw-fragments');$('raw-panel').hidden=!t?.fragments?.length;const raw=rawTranscriptText(t);$('copy-raw').disabled=!raw.trim();$('export-raw').disabled=!raw.trim();if(!t?.fragments?.length){box.replaceChildren();return;}const total=wordsOf(raw).length;$('raw-meta').textContent=`${t.filename} · ${total} woorden · ${t.complete?'gereed':'gedeeltelijk'}`;box.replaceChildren();for(const f of t.fragments){const line=h('div','raw-fragment');line.append(h('time','',Number.isFinite(f.start)?formatTime(f.start):'—'));if(f.text.trim())line.append(h('pre','',f.text));else line.append(h('span','hint','Geen woorden herkend in dit audiofragment. Beluister de opname om te controleren.'));box.append(line);}}

function wordDisplay(row,showMarks=true){const div=h('div','lyric-line');const chordMap=new Map((row.chords||[]).map(c=>[c.word,c.name]));const words=wordsOf(row.text);if(!words.length){div.append(h('span','row-empty','Typ je lyricregel…'));return div;}const issues=showMarks?computed(row).issues:[];const hasChord=chordMap.size>0;words.forEach((word,index)=>{const item=h('span','word');if(hasChord)item.append(h('span','chord-above',chordMap.get(index)||'\u00a0'));const marked=issues.find(x=>word.start<x.end&&word.end>x.start);if(marked){item.classList.add('marked');item.title=`Mogelijk: ${marked.replacement} — ${marked.reason}`;}item.append(h('span','word-text',word.text));div.append(item);});return div;}
function renderLines(){const box=$('song-lines');box.replaceChildren();$('blank').hidden=project.rows.length>0;$('song-footer').hidden=!project.rows.length;let count=0,issueCount=0;const sectionHeadings=project.rows.some(r=>r.section)?new Map(songBlocks(project.rows).map(b=>[b.rows[0].id,b.label])):new Map();project.rows.forEach((row,index)=>{count+=wordsOf(row.text).length;if(sectionHeadings.has(row.id))box.append(h('h3','accepted-section-heading',sectionHeadings.get(row.id)));const info=computed(row);issueCount+=info.issues.length;const card=h('article',`song-row${row.id===selected?' selected':''}${transcribing?' transcribing':''}`);card.dataset.rowId=row.id;card.tabIndex=0;card.setAttribute('aria-label',`Regel ${index+1}: ${row.text||'Lege regel'}`);card.addEventListener('click',e=>{if(transcribing||e.target.closest('button,input,textarea,select,label,form'))return;if(e.target.closest('.marked')){selected=row.id;editId=null;setReviewTab('grammar');renderLines();return;}if(selected!==row.id){selected=row.id;editId=null;renderLines();renderReview();}});card.addEventListener('keydown',e=>{if(!transcribing&&e.target===card&&(e.key==='Enter'||e.key===' ')){e.preventDefault();selectRow(row.id);}});
const meta=h('div','row-meta'),labels=h('div','row-labels');labels.append(h('span','row-number',String(index+1)));if(row.section)labels.append(h('span','section-badge',row.section));else if(info.structure)labels.append(h('span','section-badge suggested',info.structure.section+'?'));if(row.bar)labels.append(h('span','timing-badge',`M${row.bar} · ${row.beat||1}`));if(row.uncertain)labels.append(h('span','timing-badge uncertain','Check audio'));meta.append(labels);const actions=h('div','row-buttons');if(Number.isFinite(row.start)&&sourceURL&&sourceURL===sourceTranscriptURL)actions.append(button(formatTime(row.start),()=>{const audio=$('vocal-audio');audio.currentTime=Math.max(0,Math.min(row.start,audio.duration||row.start));audio.play().catch(()=>toast('Druk handmatig op Play.'));},'', 'Beluister dit opnamefragment'));
actions.append(button('Bewerk',()=>{selected=row.id;editId=editId===row.id?null:row.id;renderLines();renderReview();if(editId)document.querySelector(`[data-row-id="${CSS.escape(row.id)}"] textarea`)?.focus();},'', 'Bewerk lyricregel'));actions.append(button('↑',()=>moveRow(row.id,-1),'','Verplaats regel omhoog'),button('↓',()=>moveRow(row.id,1),'','Verplaats regel omlaag'),button('×',()=>removeRow(row.id),'','Verwijder regel'));actions.children[actions.children.length-3].disabled=index===0;actions.children[actions.children.length-2].disabled=index===project.rows.length-1;if(transcribing)for(const b of actions.children)b.disabled=true;meta.append(actions);card.append(meta,wordDisplay(row));if(editId===row.id&&!transcribing)card.append(renderRowEdit(row));box.append(card);});$('song-stat').textContent=`${project.rows.length} ${project.rows.length===1?'regel':'regels'} · ${count} woorden`;$('issue-count').textContent=String(issueCount);$('review-legend').hidden=!(grammarEnabled||structureRequested);$('local-review').disabled=transcribing||grammarReviewing||!project.rows.length||project.language!=='en';$('local-review').textContent=grammarReviewing?'Engels controleren…':'Check Engels';$('copy-song').disabled=!project.rows.some(r=>r.text.trim())||transcribing;$('preview-song').disabled=$('copy-song').disabled||analysisPending;$('structure-review').disabled=transcribing||!project.rows.length;$('ai-review').disabled=transcribing||!cloudEnabled||reviewing||grammarReviewing||!project.rows.some(r=>r.text.trim());for(const id of ['add-line','empty-add','add-line-bottom','paste-lyrics'])$(id).disabled=transcribing;$('assign-current').disabled=!activeRow()||analysisPending;$('copy-sheet').disabled=!project.rows.length;}
function selectRow(id,scroll=false){if(!project.rows.some(r=>r.id===id))return;selected=id;editId=null;renderLines();renderReview();if(scroll)document.querySelector(`[data-row-id="${CSS.escape(id)}"]`)?.scrollIntoView({behavior:'smooth',block:'center'});}
function renderRowEdit(row){const box=h('div','line-edit');const textarea=h('textarea');textarea.value=row.text;textarea.maxLength=6000;textarea.rows=2;textarea.setAttribute('aria-label','Bewerk tekst van deze regel');textarea.addEventListener('input',()=>{row.text=textarea.value;row.chords=sanitizeChords(row.chords,row.text);clearAI(row.id);queueSave();renderBeat(true);});box.append(textarea);const grid=h('div','line-edit-grid');const section=h('select');section.append(new Option('Geen sectie',''));for(const s of SECTIONS)section.append(new Option(s,s));section.value=row.section;section.addEventListener('change',()=>{row.section=section.value;queueSave();renderSheet();renderBeat(true);});const bar=h('input');Object.assign(bar,{type:'number',min:'1',max:'9999',placeholder:'Maat',value:row.bar??''});bar.addEventListener('change',()=>{row.bar=bar.value?clamp(Math.round(Number(bar.value)||1),1,9999):null;queueSave();renderBeat(true);});const beat=h('input');Object.assign(beat,{type:'number',min:'1',max:String(project.meter),value:row.beat||1});beat.addEventListener('change',()=>{row.beat=clamp(Math.round(Number(beat.value)||1),1,project.meter);queueSave();renderBeat(true);});grid.append(labelField('Sectie',section),labelField('Maat',bar),labelField('Tel',beat));box.append(grid);const actions=h('div','line-edit-actions');if(cloudEnabled&&sourceTranscriptURL===sourceURL&&sourceURL&&Number.isFinite(row.start)&&Number.isFinite(row.end)&&row.end>row.start)actions.append(button('Herken opnieuw met AI',()=>retryRecognition(row),'btn outline mini'));actions.append(button('Gereed',()=>{editId=null;renderAll();},'btn primary mini'),button('Akkoorden toevoegen',()=>{setReviewTab('chords');$('review-heading').scrollIntoView({behavior:'smooth',block:'nearest'});},'btn outline mini'));box.append(actions);return box;}
function moveRow(id,delta){const i=project.rows.findIndex(r=>r.id===id),j=i+delta;if(i<0||j<0||j>=project.rows.length)return;[project.rows[i],project.rows[j]]=[project.rows[j],project.rows[i]];renderAll();}
function removeRow(id){const i=project.rows.findIndex(r=>r.id===id);if(i<0)return;if(project.rows[i].text.trim()&&!confirm('Deze lyricregel verwijderen?'))return;project.rows.splice(i,1);clearAI(id);if(selected===id)selected=project.rows[Math.min(i,project.rows.length-1)]?.id||null;if(editId===id)editId=null;renderAll();}
function addLine(){if(transcribing)return;if(project.rows.length>=MAX_ROWS)return toast(`Maximaal ${MAX_ROWS} regels per project.`);const row=makeRow('');let i=project.rows.findIndex(r=>r.id===selected);if(i<0)i=project.rows.length-1;project.rows.splice(i+1,0,row);selected=row.id;editId=row.id;renderAll();document.querySelector(`[data-row-id="${CSS.escape(row.id)}"] textarea`)?.focus();}
function replaceLine(row,newText){row.text=String(newText);row.chords=sanitizeChords(row.chords,row.text);clearAI(row.id);renderAll();}
function applyCorrection(row,issue){if(row.text.slice(issue.start,issue.end)!==issue.original)return toast('De tekst is gewijzigd. Controleer deze regel opnieuw.');replaceLine(row,row.text.slice(0,issue.start)+issue.replacement+row.text.slice(issue.end));toast('Correctie toegepast.');}
function renderReview(){const box=$('review-body');box.replaceChildren();const row=activeRow();if(transcribing){box.append(h('p','muted','Eerst schrijft de app de opname letterlijk uit. Daarna kun je samen met de coach aan de slag.'));return;}if(!row){box.append(h('p','muted','Upload een opname of voeg zelf een lyricregel toe. De coach gaat pas verder wanneer jij dat wilt.'));if(reviewTab==='ideas'&&directionReady(project.direction)){const list=h('ul','coach-tips');for(const tip of coachTips(project.direction))list.append(h('li','',tip));box.append(list);}return;}const info=computed(row);box.append(h('div','coach-context',row.text||'Lege lyricregel'));if(typeof row.originalText==='string'&&row.originalText!==row.text){const original=h('div','coach-original');original.append(h('b','','Oorspronkelijk gezongen (modeluitvoer)'),h('p','',row.originalText),button('Herstel oorspronkelijke woorden',()=>{if(confirm('Deze werkregel terugzetten naar de oorspronkelijke transcriptie?'))replaceLine(row,row.originalText);},'btn outline mini'));box.append(original);}
if(reviewTab==='grammar'){
 if(project.language!=='en'){box.append(h('p','muted','Selecteer English als opnametaal om de lokale Engelse taalcontrole te gebruiken.'));return;}
 if(!grammarEnabled){box.append(h('p','muted','Je originele woorden zijn nog niet beoordeeld. Kies Check Engels om uitsluitend voorstellen te krijgen.'),button('Check deze lyrics',()=>startGrammar(),'btn primary full'));return;}
 if(!info.issues.length){const card=h('div','coach-card');card.append(h('h3','','Geen directe fout gevonden'),h('p','','De lokale controle herkent veel voorkomende fouten, niet alles. Slang, timing en betekenis blijven jouw keuze.'));box.append(card);}
 for(const issue of info.issues){const card=h('div','coach-card yellow-card');card.append(h('h3','',issue.kind==='ai'?'AI-correctiesuggestie':'Deze formulering kan beter'),h('span','coach-before',issue.original),h('span','coach-after',issue.replacement),h('p','',issue.reason),button('Neem correctie over',()=>applyCorrection(row,issue),'btn primary mini'));box.append(card);}
 if(info.alternative){const alt=h('div','coach-card blue-card');alt.append(h('h3','','Deze zin kan natuurlijker'),h('span','coach-after',info.alternative.text),h('p','',info.alternative.reason),button('Gebruik deze zin',()=>{replaceLine(row,info.alternative.text);toast('Alternatieve zin overgenomen. Het origineel blijft bewaard.');},'btn blue mini'));box.append(alt);}
 const flagged=project.rows.map((r,i)=>({r,i,n:computed(r).issues.length})).filter(x=>x.n>0);if(flagged.length){const list=h('div','coach-list');for(const {r,i,n} of flagged){const b=button('',()=>selectRow(r.id,true),'');b.append(h('span','small',`${i+1} · ${n}`),h('span','subline',r.text));list.append(b);}box.append(h('h3','','Regels om te controleren'),list);}
 if(!cloudEnabled)box.append(h('p','hint','Uitgebreide AI-zinsuggesties zijn beschikbaar zodra Cloudflare AI en Access zijn ingesteld.'));else if(!cloudReview[row.id]&&!grammarReview[row.id])box.append(h('p','hint','Gebruik Check Engels voor een uitgebreide AI-taalcontrole, zonder je songrichting te hoeven kiezen.'));}
else if(reviewTab==='ideas'){
 if(!directionReady(project.direction)){box.append(h('p','muted','Kies eerst genre, beat en eventueel sfeer of thema. Daarna bespreekt de coach mogelijke lyricverbeteringen.'),button('Bespreek mijn songrichting',requireDirection,'btn primary full'));return;}
 const tips=coachTips(project.direction);if(tips.length){const card=h('div','coach-card');card.append(h('h3','',`${project.direction.genre} · lyrics tips`));const list=h('ul','coach-tips');for(const tip of tips)list.append(h('li','',tip));card.append(list);box.append(card);}
 const ask=h('div','coach-card blue-card');ask.append(h('h3','','Hoe wil je deze zin verbeteren?'));const goal=h('select');for(const [id,label] of [['natural','Natuurlijker formuleren'],['flow','Beter zingbaar / flow'],['rhyme','Beter rijm'],['emotion','Meer gevoel / beeldspraak'],['hook','Sterkere hook']])goal.append(new Option(label,id));goal.value=lineGoal;goal.addEventListener('change',()=>lineGoal=goal.value);const wish=h('textarea','coach-wish');wish.placeholder='Bijv. laat de zin eindigen op “night”; houd het kort.';wish.maxLength=500;wish.rows=2;wish.value=lineWish;wish.addEventListener('input',()=>lineWish=wish.value);ask.append(goal,wish);const request=button(reviewing?'Coach denkt na…':'Vraag zinsuggesties',()=>runAIReview({single:true,goal:lineGoal,wish:lineWish}),'btn blue full');request.disabled=!cloudEnabled||reviewing||grammarReviewing||!row.text.trim();ask.append(request);if(!cloudEnabled)ask.append(h('p','hint','Voor nieuwe, contextuele AI-zinnen moet je Cloudflare Workers AI activeren. De lokale uitleg en tekstcorrecties werken zonder Cloud AI.'));box.append(ask);
 const candidateList=[...(info.alternative?[info.alternative]:[]),...info.options].filter((c,i,a)=>a.findIndex(z=>z.text===c.text)===i);if(!candidateList.length&&project.language==='en'){const local=localAlternative(row.text);if(local)candidateList.push(local);}for(const option of candidateList){const card=h('div','coach-card');card.append(h('h3','','Optionele nieuwe formulering'),h('span','coach-before',row.text),h('span','coach-after',option.text),h('p','',option.reason),button('Gebruik deze zin',()=>{replaceLine(row,option.text);toast('Voorstel alleen in je werklyrics toegepast.');},'btn primary mini'));box.append(card);}if(info.tip)box.append(h('p','hint',info.tip));
 box.append(h('p','hint','Zing de opties op je beat. Kies alleen wat jouw betekenis, melodie en klemtonen behoudt.'));}
else if(reviewTab==='structure'){
 if(!directionReady(project.direction)){box.append(h('p','muted','We delen nog geen secties in. Bevestig eerst samen de richting van je song.'),button('Bespreek mijn songrichting',requireDirection,'btn primary full'));return;}
 if(!structureRequested){box.append(h('p','muted','Wil je bespreken wat bij intro, verse, pre-chorus, chorus, bridge of outro past?'),button('Vraag structuuradvies',startStructure,'btn primary full'));return;}
 box.append(button('Open Structure Advice',startStructure,'btn blue full'));const hint=info.structure;if(hint){const card=h('div','coach-card blue-card');card.append(h('h3','',`${hint.section} · voorstel`),h('p','',hint.reason),button('Akkoord: plaats als '+hint.section,()=>{row.section=hint.section;renderAll();toast('Sectie op jouw verzoek ingesteld.');},'btn blue mini'));box.append(card);}
 const field=h('div','field');const label=h('label','','Of kies zelf een sectie');const select=h('select');select.append(new Option('Geen sectie',''));for(const s of SECTIONS)select.append(new Option(s,s));select.value=row.section;select.addEventListener('change',()=>{row.section=select.value;renderAll();});field.append(label,select);box.append(field);
 const overview=h('div','coach-list');project.rows.forEach((r,i)=>{const suggestion=computed(r).structure;const b=button('',()=>selectRow(r.id,true),'');b.append(h('span','small',`${i+1} · ${r.section||(suggestion?.section?suggestion.section+'?':'—')}`),h('span','subline',r.text));overview.append(b);});box.append(h('h3','','Bespreek de structuur per regel'),overview);
 box.append(h('p','hint','Geen automatische plaatsing: een vraagteken is uitsluitend advies. De tekst, jouw genre en beatbeschrijving helpen bij een voorstel, maar de werkelijke melodie en productie bepalen wat past.'));}
else{
 const words=wordsOf(row.text);if(!words.length){box.append(h('p','muted','Schrijf eerst woorden op deze regel.'));return;}const form=h('div','coach-card');form.append(h('h3','','Akkoord boven een woord'));const wordSelect=h('select');words.forEach((w,i)=>wordSelect.append(new Option(`${i+1}. ${w.text}`,String(i))));const chordInput=h('input');chordInput.placeholder='Am, F, C, G, Dm7…';chordInput.maxLength=18;const field1=h('div','field');field1.append(h('label','','Woord'),wordSelect);const field2=h('div','field');field2.append(h('label','','Akkoord'),chordInput);const add=()=>{const parsed=parseChord(chordInput.value);if(!parsed)return toast('Gebruik een geldig akkoord, bijvoorbeeld Am, Cmaj7, Dsus4 of G/B.');const word=Number(wordSelect.value);row.chords=sanitizeChords([...row.chords.filter(x=>x.word!==word),{word,name:parsed.name}],row.text);renderAll();toast(`${parsed.name} toegevoegd boven ${words[word].text}.`);};form.append(field1,field2,button('Voeg akkoord toe',add,'btn primary full'));chordInput.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();add();}});box.append(form);
 if(row.chords.length){for(const c of row.chords){const card=h('div','coach-card');card.append(h('h3','',`${c.name} · ${words[c.word]?.text||''}`),h('p','',parseChord(c.name)?.notes.join(' · ')||''),button('Verwijder akkoord',()=>{row.chords=row.chords.filter(x=>x.word!==c.word);renderAll();},'btn outline mini'));box.append(card);}}
 box.append(h('p','hint','Gitaar- en piano-akkoorden worden ook weergegeven in het akkoordoverzicht onderaan.'));
}}
function svgEl(tag,attrs={},text){const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(text!==undefined)e.textContent=text;return e;}
function guitarDiagram(shape){const svg=svgEl('svg',{viewBox:'0 0 132 112',role:'img','aria-label':'Gitaarakkoord van lage E naar hoge E'});const fretted=shape.filter(x=>typeof x==='number'&&x>0);const first=Math.min(...fretted,99),start=first>3&&first!==99?first:1;const x=20,y=23,dx=18,dy=18;for(let i=0;i<6;i++)svg.append(svgEl('line',{x1:x+i*dx,y1:y,x2:x+i*dx,y2:y+4*dy,stroke:'#6f8475','stroke-width':1}));for(let j=0;j<=4;j++)svg.append(svgEl('line',{x1:x,y1:y+j*dy,x2:x+5*dx,y2:y+j*dy,stroke:'#6f8475','stroke-width':j===0&&start===1?4:1}));if(start!==1)svg.append(svgEl('text',{x:3,y:y+13,fill:'#536e60','font-size':11},start));shape.forEach((v,i)=>{const xx=x+i*dx;if(v==='x')svg.append(svgEl('text',{x:xx,y:15,'text-anchor':'middle',fill:'#536e60','font-size':14},'×'));else if(v===0)svg.append(svgEl('circle',{cx:xx,cy:11,r:3.5,stroke:'#1c714a',fill:'none','stroke-width':1.5}));else if(v>=start&&v<start+4)svg.append(svgEl('circle',{cx:xx,cy:y+(v-start+.5)*dy,r:5,fill:'#1c714a'}));});['E','A','D','G','B','E'].forEach((n,i)=>svg.append(svgEl('text',{x:x+i*dx,y:109,'text-anchor':'middle','font-size':9,fill:'#637568'},n)));return svg;}
function pianoDiagram(c){const svg=svgEl('svg',{viewBox:'0 0 144 99',role:'img','aria-label':'Pianotoetsen voor '+c.name});const whites=[0,2,4,5,7,9,11],white=20;whites.forEach((pitch,i)=>{const fill=c.pitches.includes(pitch)?'#b4d7b4':c.bassIndex===pitch?'#bdd8ee':'#fff';svg.append(svgEl('rect',{x:2+i*white,y:7,width:white-1,height:78,rx:2,fill,stroke:'#879a8a'}));svg.append(svgEl('text',{x:11+i*white,y:81,'text-anchor':'middle','font-size':9,fill:'#445a4a'},['C','D','E','F','G','A','B'][i]));});for(const [index,pitch] of [[1,1],[2,3],[4,6],[5,8],[6,10]]){const fill=c.pitches.includes(pitch)?'#23745a':c.bassIndex===pitch?'#255a83':'#243b33';svg.append(svgEl('rect',{x:2+index*white-6,y:7,width:11,height:49,rx:2,fill}));}return svg;}
async function audioContext(){if(!audioCtx){const Ctx=window.AudioContext||window.webkitAudioContext;if(!Ctx)throw new Error('Je browser ondersteunt afspelen van de metronoom niet.');audioCtx=new Ctx();}if(audioCtx.state==='suspended')await audioCtx.resume();return audioCtx;}
function tone(ctx,freq,start,length,volume,type='sine'){const o=ctx.createOscillator(),g=ctx.createGain();o.type=type;o.frequency.value=freq;g.gain.setValueAtTime(0,start);g.gain.linearRampToValueAtTime(volume,start+.007);g.gain.exponentialRampToValueAtTime(.0001,start+length);o.connect(g);g.connect(ctx.destination);o.start(start);o.stop(start+length+.015);}
async function playChord(name){const c=parseChord(name);if(!c)return;try{const ctx=await audioContext();const now=ctx.currentTime+.03;for(const interval of c.intervals)tone(ctx,440*2**((48+c.rootIndex+interval-69)/12),now,.75,.09,'triangle');if(c.bassIndex!==null)tone(ctx,440*2**((36+c.bassIndex-69)/12),now,.75,.1,'triangle');}catch(error){toast(error.message);}}
function renderSheet(){const cards=$('chord-cards');cards.replaceChildren();const names=[...new Set(project.rows.flatMap(r=>r.chords.map(c=>c.name)))];$('sheet-hint').textContent=names.length?`${names.length} ${names.length===1?'akkoord':'akkoorden'} · ${project.instrument==='guitar'?'Gitaarvormen (standaardstemming E A D G B E)':'Pianotoetsen (toonklassen; ligging naar keuze)'}`:'Voeg akkoorden toe via de Songcoach, tab Akkoorden.';for(const name of names){const c=parseChord(name);if(!c)continue;const card=h('div','chord-card');card.append(h('h3','',name));if(project.instrument==='piano')card.append(pianoDiagram(c));else{const shape=chordShape(name);if(shape)card.append(guitarDiagram(shape));else card.append(h('small','','Geen vaste greep beschikbaar; gebruik de onderstaande tonen of zoek een passende ligging.'));}card.append(h('small','',c.notes.join(' · ')+(c.bass?' · bas '+c.bass:'')),button('Beluister akkoord',()=>playChord(name),'btn outline mini'));cards.append(card);}const box=$('sheet-lines');box.replaceChildren();if(!project.rows.length){box.append(h('p','sheet-empty','Je songstructuur en akkoorden verschijnen hier zodra je regels toevoegt.'));return;}let prev='';for(const row of project.rows){if(row.section&&row.section!==prev){box.append(h('div','sheet-section',row.section));prev=row.section;}const line=h('div','sheet-line');line.append(wordDisplay(row,false));box.append(line);}}
function showStatus(label,detail='',progress,err=false){$('transcript-status').hidden=false;$('transcript-status').classList.toggle('error',err);$('status-label').textContent=label;$('status-detail').textContent=detail;$('transcript-progress').hidden=false;if(progress==null)$('transcript-progress').removeAttribute('value');else $('transcript-progress').value=progress;$('cancel-transcription').hidden=!transcribing;}
function setTranscribing(value){transcribing=value;$('source-kind').disabled=value||sourcePreparing;$('vocal-focus').disabled=value||sourcePreparing;$('practice-source').disabled=value||sourcePreparing||!sourceFile;$('transcribe').disabled=value||preparingModel||!sourceSamples||sourcePreparing;$('vocal-file').disabled=value;$('remove-vocal').disabled=value;$('engine').disabled=value||preparingModel;$('language').disabled=value;$('prepare-model').disabled=value||preparingModel||$('engine').value==='cloud';$('cancel-transcription').hidden=!value;$('live-caption').hidden=!value;renderLines();}
function clearVocal(){sourceRev++;sourceFile=null;sourceSamples=null;focusedSamples=null;sourceKey=null;sourceDuration=0;sourcePreparing=false;$('vocal-audio').pause();$('vocal-audio').removeAttribute('src');$('vocal-audio').load();if(sourceURL)URL.revokeObjectURL(sourceURL);sourceURL=null;sourceTranscriptURL=null;$('vocal-file').value='';$('vocal-card').hidden=true;$('vocal-label').textContent='Upload je opname';$('transcript-status').hidden=true;setTranscribing(false);renderLines();}
function attachDrop(zone,input,handler){$(input).addEventListener('change',()=>{const file=$(input).files?.[0];if(file)handler(file);});for(const event of ['dragenter','dragover'])$(zone).addEventListener(event,e=>{e.preventDefault();$(zone).classList.add('drag');});for(const event of ['dragleave','drop'])$(zone).addEventListener(event,e=>{e.preventDefault();$(zone).classList.remove('drag');});$(zone).addEventListener('drop',e=>{const file=e.dataTransfer.files?.[0];if(file)handler(file);});}
function updateSourceKind(){
 const mixed=$('source-kind').value==='song';$('vocal-focus-wrap').hidden=!mixed;$('source-kind-hint').textContent=mixed?'Volledige song: gebruik audiotijdstempels voor intro en instrumentale pauzes. Vocale nadruk helpt bij centraal gemixte zang, maar is geen volledige stemscheiding.':'Losse vocal: behoud het originele geluid.';
 if(mixed&&!focusedSamples&&sourceSamples)$('source-kind-hint').textContent+=' Bij mono-audio is stereo-nadruk niet beschikbaar.';
}
async function loadVocal(file){
 if(transcribing)return;if(!file.size||file.size>limits.audio)return toast('Kies een audiobestand van maximaal 150 MB.');
 clearVocal();const rev=++sourceRev;sourceFile=file;sourcePreparing=true;sourceURL=URL.createObjectURL(file);$('vocal-audio').src=sourceURL;$('vocal-card').hidden=false;$('vocal-label').textContent='Andere opname kiezen';$('vocal-name').textContent=file.name;$('vocal-meta').textContent=`${(file.size/1048576).toFixed(1)} MB · decoderen…`;setTranscribing(false);showStatus('Opname voorbereiden','Audio lokaal voorbereiden voor herkenning.');
 try{
  const [audio,key]=await Promise.all([decodeAudio(file,limits.seconds,{vocalFocus:true}),audioFileKey(file)]);if(rev!==sourceRev)return;
  sourceSamples=audio.samples;focusedSamples=audio.focused;sourceKey=key;sourceDuration=audio.duration;sourcePreparing=false;
  if(!sourceKindTouched)$('source-kind').value=audio.stereo?'song':'vocal';
  if(key&&key===project.transcript?.sourceKey)sourceTranscriptURL=sourceURL;
  updateSourceKind();$('vocal-meta').textContent=`${(file.size/1048576).toFixed(1)} MB · ${formatTime(audio.duration)}`;drawWave($('vocal-wave'),sourceSamples);$('transcript-status').hidden=true;setTranscribing(false);renderAll();
 }catch(e){if(rev!==sourceRev)return;sourcePreparing=false;setTranscribing(false);showStatus('Audio kon niet worden geopend',`${e.message} Probeer een standaard M4A, MP3 of WAV in Safari of Chrome.`,0,true);}
}
function recognitionSamples(){return $('source-kind').value==='song'&&$('vocal-focus').checked&&focusedSamples?focusedSamples:sourceSamples;}
function terminateModel(){if(transcribeWorker){transcribeWorker.terminate();transcribeWorker=null;}preparingModel=false;preparedModel=null;}
function failTranscription(error,rev){if(rev!==transcribeRev)return;terminateModel();transcribeAbort=null;if(capturePublished&&project.transcript){project.transcript.complete=false;save();}capture=null;setTranscribing(false);renderAll();showStatus('Transcriptie niet voltooid',`${error.message||error}. ${capturePublished?'De reeds herkende woorden zijn bewaard. ':''}Probeer standaard of snel lokaal of een korter fragment.`,0,true);}
function appendTranscriptFragment(data,rev){if(rev!==transcribeRev||!transcribing||!capture)return;const fragment=transcriptFragment(data.chunks,data.text,data.start,data.end);capture.fragments.push(fragment);const rows=rowsFromTranscript(fragment.segments,fragment.text,fragment.start,fragment.end);if(!capturePublished&&rows.length){project.rows=[];project.transcript=capture;capturePublished=true;$('status-jump').hidden=false;sourceTranscriptURL=sourceURL;selected=null;editId=null;resetAdvice();}if(capturePublished&&rows.length){project.rows=mergeTranscriptRows(project.rows,rows);if(!selected)selected=project.rows[0]?.id||null;}if(capturePublished)save();renderLines();renderRaw();const count=wordsOf(rawTranscriptText(capture)).length;$('live-caption').textContent=`${count} woorden herkend · fragment ${data.index+1} van ${data.total} klaar · oorspronkelijke tekst`;showStatus('Letterlijke transcriptie',`${count} woorden zichtbaar. Fragment ${data.index+1} van ${data.total} verwerkt.`,(data.index+1)/data.total*100);}
function finishTranscript(rev){if(rev!==transcribeRev||!capture)return;capture.complete=true;if(capturePublished||!project.rows.length){project.transcript=capture;save();}const count=wordsOf(rawTranscriptText(capture)).length;const shouldCloud=autoCloudGrammar&&capture.language==='en';capture=null;transcribeAbort=null;setTranscribing(false);grammarEnabled=project.language==='en';structureRequested=false;renderAll();if(!count){showStatus('Geen woorden gevonden','Probeer een helderdere vocal of het nauwkeurige model. Je eerdere werklyrics zijn niet vervangen.',100);return;}showStatus('Originele transcriptie gereed',`${count} woorden in opnamevolgorde. Mogelijke Engelse fouten worden geel gemarkeerd; niets is herschreven.`,100);setReviewTab(project.language==='en'?'grammar':'ideas');$('raw-panel').open=false;if(shouldCloud)void runGrammarAI(true);if(project.transcript?.sourceKind==='song'&&!beatURL&&sourceFile)void loadBeat(sourceFile);}
async function runCloud(rev){transcribeAbort=new AbortController();const chunks=splitNearSilence(recognitionSamples(),SAMPLE_RATE,25,capture.sourceKind==='song'?8:12,capture.sourceKind==='song'?24:0);for(let i=0;i<chunks.length;i++){if(rev!==transcribeRev)return;const c=chunks[i];showStatus('Cloud AI luistert',`Fragment ${i+1} van ${chunks.length} · ${formatTime(c.start)}`,i/chunks.length*100);const wav=pcmToWav(c.samples);const res=await fetch('/api/transcribe',{method:'POST',headers:{'Content-Type':'application/json','X-LyricoPhone':'1'},body:JSON.stringify({audio:toBase64(wav),language:capture.language,sourceKind:capture.sourceKind}),signal:transcribeAbort.signal,credentials:'same-origin'});let json;try{json=await res.json();}catch{throw new Error('Cloudflare Access of de Worker heeft geen geldige reactie gegeven.');}if(!res.ok)throw new Error(json.error||`Cloud AI fout (${res.status})`);appendTranscriptFragment({index:i,total:chunks.length,start:c.start,end:c.end,text:typeof json.text==='string'?json.text:'',chunks:normalizeCloudTranscript(json,c.start,c.end-c.start)},rev);}finishTranscript(rev);}
function getTranscribeWorker(){if(!transcribeWorker)transcribeWorker=new Worker('./transcribe-worker.js',{type:'module'});return transcribeWorker;}
function modelStatus(data){if(data.type==='phase')showStatus(data.phase==='inference'?'Lyrics herkennen':data.phase==='model'?'Whisper-model laden':'Lokale AI starten',data.phase==='inference'?`Fragment ${data.index+1} van ${data.total} · ${formatTime(data.start)}. Klaar fragment verschijnt meteen.`:'Bij het eerste gebruik worden de AI-gewichten gedownload.',data.phase==='inference'?data.index/data.total*100:null);if(data.type==='download')showStatus('Model downloaden',data.progress==null?'Bestanden voorbereiden…':`Beschikbare modelbestanden ${Math.floor(data.progress)}% · meer bestanden kunnen volgen.`,data.progress);}
function runLocal(rev){const worker=getTranscribeWorker();worker.onerror=e=>failTranscription(new Error(e.message||'AI-worker kon niet starten'),rev);worker.onmessage=({data})=>{if(rev!==transcribeRev||!transcribing)return;modelStatus(data);if(data.type==='fragment')appendTranscriptFragment(data,rev);if(data.type==='done')finishTranscript(rev);if(data.type==='error')failTranscription(new Error(data.message),rev);};const copy=recognitionSamples().slice();worker.postMessage({type:'transcribe',sourceKind:capture.sourceKind,model:$('engine').value,language:LANGS[capture.language]||'english',samples:copy},[copy.buffer]);}
function prepareModel(){if(transcribing||preparingModel||$('engine').value==='cloud')return;const model=$('engine').value;if(preparedModel===model)return toast('Dit model staat al klaar.');preparingModel=true;setTranscribing(false);const worker=getTranscribeWorker();worker.onerror=()=>{terminateModel();setTranscribing(false);showStatus('Model laden mislukt','Probeer opnieuw of kies een lichter model.',0,true);};worker.onmessage=({data})=>{if(!preparingModel)return;modelStatus(data);if(data.type==='prepared'){preparedModel=model;preparingModel=false;setTranscribing(false);showStatus('Model staat klaar','Upload je opname en transcribeer direct, zonder opnieuw te laden.',100);}if(data.type==='error'){terminateModel();setTranscribing(false);showStatus('Model laden mislukt',data.message,0,true);}};worker.postMessage({type:'prepare',model});}
async function startTranscript(){if(!sourceSamples||transcribing||preparingModel)return;if(project.rows.some(r=>r.text.trim())&&!confirm('Deze transcriptie vervangt je werklyrics en akkoorden zodra de eerste woorden zijn herkend. Bewaar eerst je huidige project indien nodig. Doorgaan?'))return;const cloud=$('engine').value==='cloud';if(cloud&&!cloudEnabled)return toast('Cloud AI is nog niet geactiveerd.');autoCloudGrammar=cloud&&project.language==='en'&&$('auto-grammar').checked;if(cloud&&!confirm('Verzend de geselecteerde opname als korte audiostukken naar jouw Cloudflare Workers AI?'+(autoCloudGrammar?' Ook de herkende Engelse lyrics worden daarna gecontroleerd, zonder ze aan te passen.':'')+' Dit kan AI-gebruikskosten veroorzaken.'))return;$('vocal-audio').pause();stopPractice();const rev=++transcribeRev;capture={filename:sourceFile?.name||'Opname',sourceKey,sourceKind:$('source-kind').value,engine:$('engine').value,language:project.language,complete:false,fragments:[]};capturePublished=false;$('status-jump').hidden=true;editId=null;setTranscribing(true);$('live-caption').textContent='De eerste woorden verschijnen zodra het eerste korte fragment klaar is…';showStatus('Letterlijke transcriptie starten',cloud?'De opname wordt naar jouw Cloudflare AI gestuurd.':'De audio blijft op je apparaat.');renderReview();try{if(cloud)await runCloud(rev);else runLocal(rev);}catch(e){if(e.name!=='AbortError')failTranscription(e,rev);}}
let retryRevision=0,retryAbort=null,retryCandidate=null;
async function retryRecognition(row){
 if(!cloudEnabled||!sourceSamples||transcribing||sourceTranscriptURL!==sourceURL)return toast('Open eerst de oorspronkelijke opname.');
 const from=Math.max(0,row.start-.12),to=Math.min(sourceDuration,row.end+.12);
 if(to-from>27.5||to-from<.08)return toast('Kies een korter opnamefragment.');
 if(!confirm('Dit korte opnamefragment opnieuw naar Cloud AI sturen? Dit gebruikt extra AI-tegoed. De huidige tekst blijft staan totdat jij een wijziging kiest.'))return;
 const rev=++retryRevision,old=row.text,id=row.id,source=sourceURL;
 retryAbort?.abort();retryAbort=new AbortController();retryCandidate=null;
 $('retry-original').textContent=old;$('retry-result').textContent='Opnieuw luisteren…';$('retry-apply').disabled=true;$('retry-dialog').showModal();
 try{
  // Compare the unmodified mix with the earlier vocal-emphasis pass.
  const samples=($('source-kind').value==='song'&&$('vocal-focus').checked)?sourceSamples:(focusedSamples||sourceSamples);
  const audio=toBase64(pcmToWav(samples.subarray(Math.floor(from*SAMPLE_RATE),Math.ceil(to*SAMPLE_RATE))));
  const res=await fetch('/api/transcribe',{method:'POST',headers:{'Content-Type':'application/json','X-LyricoPhone':'1'},body:JSON.stringify({audio,language:project.language,sourceKind:'song'}),credentials:'same-origin',signal:retryAbort.signal});
  const result=await res.json();if(rev!==retryRevision)return;if(!res.ok)throw new Error(result.error||'Herkenning mislukt.');
  const text=typeof result.text==='string'?result.text.trim():'';
  $('retry-result').textContent=text||'Geen duidelijke woorden gevonden. De originele regel blijft staan.';
  if(text&&text!==old){retryCandidate={id,old,text,source};$('retry-apply').disabled=false;}
 }catch(e){if(rev===retryRevision&&e.name!=='AbortError')$('retry-result').textContent=e.message||'Opnieuw herkennen mislukt.';}
}
async function checkCloud(){try{const res=await fetch('/api/status',{credentials:'same-origin',cache:'no-store'});if(!res.ok)return;const data=await res.json();cloudEnabled=data.cloud===true;if(!cloudEnabled&&data.reason){const reasons={ai_binding_missing:'Workers AI-koppeling ontbreekt.',team_domain_missing:'TEAM_DOMAIN ontbreekt.',team_domain_invalid:'TEAM_DOMAIN ongeldig.',aud_missing:'POLICY_AUD ontbreekt.',aud_mismatch:'POLICY_AUD komt niet overeen.',issuer_mismatch:'TEAM_DOMAIN komt niet overeen.',access_token_missing:'Geen Access-inlogtoken ontvangen.',access_session_expired:'Access-sessie verlopen.',access_keys_unavailable:'Access-sleutels niet bereikbaar.',access_key_not_found:'Access-sleutel niet gevonden.',access_token_invalid:'Access-token ongeldig.',access_signature_invalid:'Access-handtekening ongeldig.'};$('privacy-label').title=reasons[data.reason]||'Cloud AI niet beschikbaar.';}}catch{}$('cloud-option').disabled=!cloudEnabled;if(cloudEnabled&&!engineTouched&&!transcribing&&!preparingModel)$('engine').value='cloud';updateEngineHint();$('privacy-label').textContent=cloudEnabled?'Lokale + Cloud AI':'Lokale modus';$('ai-review').title=cloudEnabled?'Beoordeel tekst met Cloudflare AI':'Vereist optionele AI-binding en Cloudflare Access';renderLines();renderReview();}
function startGrammar(){if(transcribing||project.language!=='en'||grammarReviewing)return;grammarEnabled=true;setReviewTab('grammar');renderLines();const first=project.rows.find(r=>computed(r).issues.length);if(first)selectRow(first.id,true);if(cloudEnabled&&!reviewing){void runGrammarAI(false);}else toast(first?'Gele woorden zijn voorstellen, geen wijzigingen.':'Geen directe lokale fouten gevonden.');}
async function requestReviewRows(rows,context,mode){const response=await fetch('/api/review',{method:'POST',headers:{'Content-Type':'application/json','X-LyricoPhone':'1'},credentials:'same-origin',body:JSON.stringify({language:project.language,rows,context,mode})});let data;try{data=await response.json();}catch{throw new Error('Geen geldige AI-reactie. Controleer Cloudflare Access.');}if(!response.ok)throw new Error(data.error||'AI-review mislukt');return normalizeCloudReview(rows,data);}
async function runGrammarAI(consented=false){if(!cloudEnabled||grammarReviewing||reviewing||transcribing||project.language!=='en')return;if(!consented&&!confirm('Stuur de huidige Engelse lyricregels naar jouw Cloudflare AI voor taalcontrole? Er worden uitsluitend geel gemarkeerde voorstellen gegeven; niets wordt vervangen.'))return;
 const rev=++grammarRev;grammarReviewing=true;grammarEnabled=true;renderLines();renderReview();try{const snapshot=project.rows.filter(r=>r.text.trim()).map(r=>({id:r.id,text:r.text,section:r.section}));for(let i=0;i<snapshot.length;i+=8){if(rev!==grammarRev)return;const proposals=await requestReviewRows(snapshot.slice(i,i+8),{before:snapshot.slice(Math.max(0,i-2),i).map(r=>r.text),after:snapshot.slice(i+8,i+10).map(r=>r.text)},'grammar');if(rev!==grammarRev)return;for(const [id,value] of Object.entries(proposals))if(project.rows.some(r=>r.id===id&&r.text===value.text))grammarReview[id]=value;renderLines();renderReview();}
 toast('Engelse taalcontrole afgerond. Gele markeringen zijn suggesties.');
 }catch(e){toast(e.message||'Cloud-taalcontrole mislukt. De lokale markeringen blijven zichtbaar.');}finally{grammarReviewing=false;renderLines();renderReview();if($('structure-dialog').open&&!draftReviewing)$('structure-ai').disabled=!cloudEnabled||reviewing;}
}
function startStructure(){if(transcribing||!project.rows.some(r=>r.text.trim())||!requireDirection())return;structureRequested=true;structure=suggestStructure(project.rows);setReviewTab('structure');renderLines();const hints=Object.fromEntries(project.rows.map(r=>[r.id,computed(r).structure||structure[r.id]]));structureDraft=buildStructureDraft(project.rows,hints);draftRev++;draftReviewing=false;renderStructureDraft();if(!$('structure-dialog').open)$('structure-dialog').showModal();}
function updateDraftSummary(){const blocks=songBlocks(structureDraft);const flow=$('structure-flow');flow.replaceChildren();blocks.forEach((b,i)=>{if(i)flow.append(h('i','','→'));flow.append(h('span','',b.label));});$('structure-summary').textContent=`${structureDraft.filter(r=>r.text.trim()).length} regels · ${wordsOf(structureDraft.map(r=>r.text).join(' ')).length} woorden`;$('structure-copy').disabled=!structureDraft.some(r=>r.text.trim())||draftReviewing;$('structure-apply').disabled=!structureDraft.some(r=>r.text.trim())||draftReviewing;}
function renderStructureDraft(){const box=$('structure-draft');box.replaceChildren();box.setAttribute('aria-busy',String(draftReviewing));let index=0;
 for(const block of songBlocks(structureDraft)){const group=h('section','structure-block');group.append(h('h3','',block.label));for(const row of block.rows){const i=index++;const card=h('article','structure-row');card.dataset.draftId=row.id;const top=h('div','structure-row-top'),section=h('select');section.setAttribute('aria-label','Sectie van regel '+(i+1));section.append(new Option('Geen sectie',''));for(const name of SECTIONS)section.append(new Option(name,name));section.value=row.section;section.addEventListener('change',()=>{row.section=section.value;row.manualSection=true;row.adviceReason='Door jou gekozen.';renderStructureDraft();});const moves=h('div','structure-move');const up=button('↑',()=>shiftDraft(i,-1),'btn outline mini','Regel omhoog'),down=button('↓',()=>shiftDraft(i,1),'btn outline mini','Regel omlaag');up.disabled=i===0;down.disabled=i===structureDraft.length-1;moves.append(up,down,button('×',()=>{if(row.text.trim()&&!confirm('Regel alleen uit dit voorstel verwijderen?'))return;structureDraft.splice(i,1);renderStructureDraft();},'btn outline mini','Verwijder regel uit voorstel'));top.append(section,moves);const input=h('textarea');input.rows=2;input.maxLength=6000;input.setAttribute('aria-label','Bewerk regel '+(i+1));input.value=row.text;input.addEventListener('input',()=>{row.text=input.value;row.chords=sanitizeChords(row.chords,row.text);updateDraftSummary();});card.append(top,input,h('p','',row.adviceReason||'Door jou toegevoegd.'));group.append(card);}box.append(group);}updateDraftSummary();$('structure-add').disabled=draftReviewing||structureDraft.length>=MAX_ROWS;$('structure-ai').disabled=!cloudEnabled||draftReviewing||reviewing||grammarReviewing;$('structure-ai').textContent=draftReviewing?'AI denkt na…':'Verfijn opbouw met AI';
}
function shiftDraft(i,delta){if(draftReviewing)return;const j=i+delta;if(j<0||j>=structureDraft.length)return;[structureDraft[i],structureDraft[j]]=[structureDraft[j],structureDraft[i]];renderStructureDraft();}
async function refineDraft(){if(!cloudEnabled||draftReviewing||grammarReviewing||reviewing||!directionReady(project.direction))return;if(!confirm('Stuur dit voorlopige lyricblad en de bevestigde songrichting naar Cloud AI om de opbouw te verfijnen? De werklyrics blijven ongewijzigd.'))return;const rev=++draftRev;draftReviewing=true;renderStructureDraft();try{const initial=structureDraft.map(r=>({...r,section:r.manualSection?r.section:(project.rows.find(x=>x.id===r.id)?.section||'')})),all=initial.filter(r=>r.text.trim()).map(r=>({id:r.id,text:r.text,section:r.section})),map=suggestStructure(initial);const direction=cleanDirection(project.direction);
 for(let i=0;i<all.length;i+=10){const proposals=await requestReviewRows(all.slice(i,i+10),{direction,before:all.slice(Math.max(0,i-3),i).map(r=>r.text),after:all.slice(i+10,i+13).map(r=>r.text),hook:all.filter(r=>map[r.id]?.section==='Chorus').slice(0,8).map(r=>r.text)},'structure');if(rev!==draftRev)return;for(const [id,value] of Object.entries(proposals))if(value.section)map[id]=value.section;}
 if(rev!==draftRev)return;structureDraft=buildStructureDraft(initial,map);toast('AI-opbouw klaar. Bekijk de volgorde en pas aan waar nodig.');
 }catch(e){toast(e.message||'AI-advies niet beschikbaar. Het lokale voorstel blijft staan.');}finally{if(rev===draftRev){draftReviewing=false;renderStructureDraft();}}
}
function applyDraft(){if(draftReviewing||!structureDraft.length)return;const moved=project.rows.map(r=>r.id).join('|')!==structureDraft.map(r=>r.id).join('|');if(!confirm('Deze opbouw toepassen op je werklyrics? De originele transcriptie blijft behouden.'+(moved?' De maatkoppelingen worden gewist zodat je de nieuwe volgorde opnieuw kunt plannen.':'')))return;project.rows=structureDraft.map(({adviceReason,manualSection,...row})=>({...row,bar:moved?null:row.bar,beat:moved?1:row.beat,chords:sanitizeChords(row.chords,row.text)}));structureRequested=false;editId=null;resetDirectionAdvice();$('structure-dialog').close();renderAll();setReviewTab('grammar');toast('Songopbouw toegepast. Je kunt de song nu kopiëren naar Notities.');}
async function runAIReview({single=false,goal='natural',wish=''}={}){if(!cloudEnabled||reviewing||grammarReviewing||transcribing||!project.rows.length||!requireDirection())return;const row=activeRow();if(single&&!row?.text.trim())return;const d=cleanDirection(project.direction);if(!confirm(`Stuur ${single?'de geselecteerde regel en omliggende tekst':'de huidige lyrics'} en je songrichting (${d.genre}) naar jouw Cloudflare Workers AI voor voorstellen? Je oorspronkelijke woorden blijven ongewijzigd.`))return;const rev=++reviewRev;reviewing=true;if(!single){grammarEnabled=project.language==='en';}renderLines();renderReview();const old=$('ai-review').textContent;$('ai-review').textContent='Coach denkt na…';try{const snapshot=project.rows.filter(r=>r.text.trim()).map(r=>({id:r.id,text:r.text,section:r.section}));const target=single?snapshot.filter(x=>x.id===row.id):snapshot;const perBatch=6;for(let i=0;i<target.length;i+=perBatch){if(rev!==reviewRev)return;$('ai-review').textContent=`AI ${Math.floor(i/perBatch)+1}/${Math.ceil(target.length/perBatch)}`;const rows=target.slice(i,i+perBatch),position=single?snapshot.findIndex(x=>x.id===row.id):i;const context={before:snapshot.slice(Math.max(0,position-3),position).map(r=>r.text),after:snapshot.slice(position+rows.length,position+rows.length+3).map(r=>r.text),hook:project.rows.filter(r=>structure[r.id]?.section==='Chorus').slice(0,8).map(r=>r.text),direction:d,goal,wish:String(wish).slice(0,500)};const response=await fetch('/api/review',{method:'POST',headers:{'Content-Type':'application/json','X-LyricoPhone':'1'},credentials:'same-origin',body:JSON.stringify({language:project.language,rows,context,mode:single?'line':'song'})});let data;try{data=await response.json();}catch{throw new Error('Geen geldige AI-reactie. Controleer Cloudflare Access.');}if(!response.ok)throw new Error(data.error||'AI-review mislukt');if(rev!==reviewRev)return;const proposals=normalizeCloudReview(rows,data);for(const [id,value] of Object.entries(proposals)){if(project.rows.some(r=>r.id===id&&r.text===value.text))cloudReview[id]=value;}renderLines();renderReview();}toast('Coachvoorstellen zijn klaar. Kies zelf wat je wilt overnemen.');setReviewTab(single?'ideas':'grammar');}catch(e){toast(e.message||'AI-review kon niet worden voltooid. Je lokale suggesties blijven bestaan.');}finally{reviewing=false;$('ai-review').textContent=old;renderAll();}}
function updateEngineHint(){$('engine-hint').textContent=engineHints[$('engine').value];$('auto-grammar-wrap').hidden=!cloudEnabled||$('engine').value!=='cloud'||project.language!=='en';$('prepare-model').disabled=transcribing||preparingModel||$('engine').value==='cloud';}
// Rehearsal is driven by source-media time; speed changes never skip lyric positions.
let practiceSpeed=1,beatEstimate=null,practicePlan={entries:[],end:0},practiceNodes=[],lastIndex=-2,lastWord=-2,planDirty=true,advice=null,clockAnchor=0,practiceStarting=false,playRequest=0;
function secondsNow(){return beatURL&&Number.isFinite($('beat-audio').currentTime)?$('beat-audio').currentTime:(playing?practiceClock(clockAnchor,clockStart,performance.now(),practiceSpeed):standaloneTime);}
function syncProjectInputs(){$('project-title').value=project.title;$('language').value=project.language;$('meter').value=project.meter;$('downbeat').value=project.downbeat;$('instrument').value=project.instrument;syncDirection();syncTempoInputs();}
function syncTempoInputs(){
 $('bpm').value=String(Math.round(project.bpm*practiceSpeed*100)/100);$('base-bpm').value=project.bpm;
 $('playback-speed').value=String(practiceSpeed*100);$('speed-value').textContent=Math.round(practiceSpeed*100)+'%';
 $('bpm-display').textContent=String(Math.round(project.bpm*practiceSpeed*100)/100);
}
function setRate(rate){
 const next=clamp(Number(rate)||1,.5,2),now=secondsNow();practiceSpeed=next;
 if(beatURL){const audio=$('beat-audio');try{audio.preservesPitch=true;audio.playbackRate=next;practiceSpeed=audio.playbackRate;}catch{practiceSpeed=audio.playbackRate||1;toast('Deze snelheid wordt niet ondersteund door je browser.');}}
 else{standaloneTime=now;clockAnchor=now;clockStart=performance.now();}
 syncTempoInputs();lastScheduled=-Infinity;renderBeat(false);
}
function setTempo(bpm){
 const old=project.bpm,now=secondsNow();project.bpm=clamp(Number(bpm)||90,40,240);
 // Preserve musical position for a free-running metronome. Beat calibration instead follows the source track.
 if(!beatURL){standaloneTime=now*old/project.bpm;clockAnchor=standaloneTime;clockStart=performance.now();}
 syncTempoInputs();lastScheduled=-Infinity;planDirty=true;queueSave();renderBeat(true);
}
function setDesiredTempo(value){
 const target=Number(value);if(!Number.isFinite(target)||target<=0)return syncTempoInputs();
 if(beatURL)setRate(playbackRate(target,project.bpm));
 else if(target>=40&&target<=240){setRate(1);setTempo(target);}
 else setRate(playbackRate(target,project.bpm));
}
function setMeter(value){project.meter=[3,4,6].includes(Number(value))?Number(value):4;$('meter').value=project.meter;for(const r of project.rows)r.beat=clamp(r.beat||1,1,project.meter);lastScheduled=-Infinity;renderAll();}
function renderAdvice(){
 advice=tempoAdvice({genre:$('genre').value,description:$('beat-description').value,mood:$('mood').value,estimate:beatEstimate,knownBpm:Number($('coach-tempo').value)||null});
 $('rhythm-heading').textContent=beatURL?'Beatanalyse':'Ritmeadvies';
 $('advice-bpm').textContent=analysisPending?'— BPM':advice.bpm+' BPM';$('advice-meter').textContent=analysisPending?'— maat':meterLabel(advice.meter);$('advice-bpm-reason').textContent=analysisPending?'LyricoPhone zoekt de oorspronkelijke puls, maatsoort en eerste tel.':advice.bpmReason;$('advice-meter-reason').textContent=analysisPending?'':advice.meterReason;
 $('use-advice').textContent=beatURL?'Herstel oorspronkelijke timing':'Gebruik advies';
}
function lockBeatAnalysis(value){
 analysisPending=value;
 for(const id of ['bpm','base-bpm','playback-speed','meter','downbeat','tap-tempo','set-downbeat','use-advice','practice-reset','auto-plan','bars-per-line','timing-mode','sing-count-in','intro-start','set-vocal-start','sync-timing','cue-start-here'])$(id).disabled=value;
 $('practice-start').disabled=value||playing;$('sync-timing').disabled=value||introSyncing;$('cue-start-here').disabled=value||introSyncing;
 $('preview-song').disabled=value||transcribing||!project.rows.some(r=>r.text.trim());
 $('assign-current').disabled=value||!activeRow();
 $('beat-audio').hidden=value;
 $('beat-audio').controls=!value;
 $('beat-analysis-summary').hidden=!beatURL;
 if(value)$('beat-analysis-summary').textContent='Beat analyseren… BPM, maat en starttel worden eerst ingesteld.';
 renderAdvice();
}
function cancelRhythmAnalysis(){if(rhythmCancel)rhythmCancel();rhythmCancel=null;rhythmWorker?.terminate();rhythmWorker=null;}
function analyzeBeatInWorker(samples){
 let worker;
 try{worker=new Worker(new URL('./rhythm-worker.js',import.meta.url),{type:'module'});}catch{return Promise.resolve(analyzeRhythm(samples,SAMPLE_RATE));}
 rhythmWorker=worker;
 return new Promise((resolve,reject)=>{
  let completed=false;let timer;
  const finish=(err,result)=>{if(completed)return;completed=true;clearTimeout(timer);worker.terminate();if(rhythmWorker===worker){rhythmWorker=null;rhythmCancel=null;}if(err)reject(err);else resolve(result);};
  rhythmCancel=()=>finish(new Error('Analyse vervangen.'));
  worker.onmessage=({data})=>data.error?finish(new Error(data.error)):finish(null,data.result);
  worker.onerror=()=>finish(new Error('Lokale ritmeanalyse mislukt.'));
  timer=setTimeout(()=>finish(new Error('Ritmeanalyse duurde te lang.')),30000);
  try{worker.postMessage({samples:samples.buffer,sampleRate:SAMPLE_RATE},[samples.buffer]);}catch(e){finish(e);}
 });
}
function applyInitialBeatGrid(){
 const grid=initialBeatGrid(beatEstimate,advice||tempoAdvice());
 // Apply all three parameters before starting playback; this never rewrites lyrics.
 project.bpm=grid.bpm;project.meter=grid.meter;project.downbeat=grid.downbeat;practiceSpeed=grid.speed;
 try{$('beat-audio').playbackRate=1;}catch{}
 $('meter').value=project.meter;$('downbeat').value=project.downbeat;
 for(const r of project.rows)r.beat=clamp(r.beat||1,1,project.meter);
 syncTempoInputs();lastScheduled=-Infinity;lastBeatKey='';queueSave();
 if(beatURL){$('beat-analysis-summary').hidden=false;$('beat-analysis-summary').textContent=`${beatEstimate?'Automatisch ingesteld':'Voorlopig ingesteld'}: ${project.bpm} BPM · ${meterLabel(project.meter)} · tel 1 op ${project.downbeat.toFixed(2)} s${grid.provisional?' · onzeker ritme':''}`;}
 renderAll();
}
function matchingAudio(){
 return timelineMatch({beatKey,transcript:project.transcript,beatName:beatFile?.name,duration:beatDuration,sameFile:!!(beatFile&&sourceFile&&beatFile===sourceFile&&sourceTranscriptURL===sourceURL)});
}
function rowsForPractice(allowArchive){
 const base=allowArchive?recoverCueRows(project.rows,project.transcript?.fragments):project.rows;
 return base.map(r=>{const synced=introCueRows.get(r.id);return synced&&synced.originalText===(r.originalText||r.text)?{...r,start:synced.start,end:synced.end,timed:true,timingApproximate:synced.timingApproximate,uncertain:synced.uncertain}:r;});
}
function saveIntroSync(){
 if(!beatKey)return;
 project.practiceSync={audioKey:beatKey,introStart:introOverride(),cues:Array.from(introCueRows.values()).map(r=>({id:r.id,originalText:r.originalText,start:r.start,end:r.end,timingApproximate:r.timingApproximate,uncertain:r.uncertain}))};queueSave();
}
function restoreIntroSync(){
 const saved=project.practiceSync;if(!beatKey||saved?.audioKey!==beatKey)return;
 $('intro-start').value=saved.introStart??'';
 introCueRows=new Map(saved.cues.map(r=>[r.id,r]));
}
function introOverride(){const v=$('intro-start').value;return v!==''&&Number.isFinite(Number(v))?Math.max(0,Number(v)):null;}
function availableBeats(){return beatURL&&beatDuration>0?Math.max(0,(beatDuration-project.downbeat)*project.bpm/60):Infinity;}
function rebuildPractice(){
 const mode=$('timing-mode').value,matched=matchingAudio(),useRecorded=!!beatURL&&(mode==='source'||mode==='auto'&&matched!=='none');
 const override=introOverride(),countIds=$('sing-count-in').checked?new Set():openingCountIds(project.rows);
 const recovered=rowsForPractice(useRecorded),hasSynced=introCueRows.size>0;
 const recorded=useRecorded?timedRehearsalPlan(recovered,{bpm:project.bpm,downbeat:project.downbeat,duration:beatDuration||Infinity,introOverride:override,countIds}):null;
 const firstLyric=recovered.find(r=>!countIds.has(r.id)&&r.text.trim()),confirmedFirst=firstLyric&&firstLyric.timed&&!firstLyric.uncertain?firstLyric:null;
 const reliableRecorded=recorded&&recorded.entries.some(e=>!countIds.has(e.row.id)&&e.cue!==false);
 if(reliableRecorded){
  practicePlan=countInPlan(recorded,countIds);
 }else{
  const first=(useRecorded||(hasSynced&&firstLyric&&introCueRows.has(firstLyric.id)))?confirmedFirst:null;
  const startSeconds=override??first?.start??project.downbeat;
  const firstBeat=Math.max(0,(startSeconds-(beatURL?project.downbeat:0))*project.bpm/60);
  practicePlan=rehearsalPlan(project.rows,{meter:project.meter,barsPerLine:Number($('bars-per-line').value),availableBeats:Math.max(0,availableBeats()-firstBeat)});
  if((override!==null||first)&&!project.rows.some(r=>r.bar))practicePlan=startSingingAt(practicePlan,countIds,firstBeat);
  else practicePlan=countInPlan(practicePlan,countIds);
  practicePlan.timingFallback=useRecorded&&!reliableRecorded;
  // Do not falsely cue lyrics immediately after a count-in in a known song.
  // If no actual entrance was identified, let audio play while asking for sync.
  practicePlan.waitForTiming=!!beatURL&&mode!=='grid'&&override===null&&!first&&!!firstLyric&&(countIds.size>0||project.transcript?.sourceKind==='song');
 }
 practicePlan.match=matched;
 const box=$('karaoke-lines');box.replaceChildren();practiceNodes=[];lastIndex=-2;lastWord=-2;
 $('practice-song-title').textContent=project.title||'Untitled song';
 const headings=new Map(songBlocks(practicePlan.entries.map(e=>e.row)).filter(b=>b.section).map(b=>[b.rows[0].id,b.label]));
 for(const [index,entry] of practicePlan.entries.entries()){
  const row=entry.row;if(headings.has(row.id))box.append(h('h4','karaoke-section',headings.get(row.id)));
  const el=h('button','karaoke-row');el.type='button';el.setAttribute('aria-label',`Maat ${Math.floor(entry.start/project.meter)+1}: ${row.text}`);
  if(entry.countIn){el.classList.add('count-in');el.append(h('small','cue-warning','Gesproken aftelling · nog geen songtekst'));}else if(entry.cue===false||row.uncertain&&practicePlan.timed){el.dataset.uncertain='true';el.append(h('small','cue-warning',entry.cue===false?'Tijd/zang onzeker · niet automatisch inzetten':'Controleer audio'));}
  if(row.chords?.length)el.append(h('span','karaoke-chords',row.chords.map(c=>c.name).join('   ')));
  const tokens=wordsOf(row.text),words=[];let end=0;
  for(const token of tokens){if(token.start>end)el.append(document.createTextNode(row.text.slice(end,token.start)));const word=h('span','karaoke-word',token.text);el.append(word);words.push(word);end=token.end;}
  if(end<row.text.length)el.append(document.createTextNode(row.text.slice(end)));
  el.addEventListener('click',()=>{seekPractice((beatURL?project.downbeat:0)+entry.start*60/project.bpm);if(!playing)startPractice();});
  box.append(el);practiceNodes.push({el,words});
 }
 if(!practiceNodes.length)box.append(h('p','karaoke-empty','Voeg lyrics toe om mee te zingen. Je kunt alvast de beat of metronoom afspelen.'));
 $('practice-plan-note').textContent=practicePlan.timed?('Originele audiotijdstempels · intro en pauzes behouden'+(practicePlan.approximate?' · sommige tijden geschat':'')+(practicePlan.overflow?' · audio korter dan tekst':'')):practicePlan.waitForTiming?'Zanginzet nog onbekend · eerst synchroniseren.':practicePlan.timingFallback?'Originele tijden onvolledig of herordend; voorlopig oefenraster.':practicePlan.conflict?'Maatkoppelingen overlappen of staan niet op volgorde. Tijdelijk automatisch gepland.':practicePlan.overflow?'De songplanning is langer dan de beat. Pas timing aan of gebruik een langere beat.':practicePlan.automatic?'Automatische oefentiming · geen echte zanguitlijning.':'Jouw maatindeling · tik op een lyricregel om te springen.';
 $('sync-strip').hidden=!beatURL||!project.rows.some(r=>r.text.trim());
 $('sync-timing').disabled=analysisPending||introSyncing;
 $('practice-start').disabled=playing||analysisPending||introSyncing;
 $('cue-start-here').disabled=analysisPending||introSyncing;
 $('sync-status').textContent=introSyncing?'Intro wordt opnieuw beluisterd…':practicePlan.timed?(practicePlan.match==='legacy'?'Waarschijnlijke originele zangtiming':'Originele zangtiming'):(practicePlan.waitForTiming?'Zangstart nog niet vastgesteld':'Oefenraster');
 $('sync-detail').textContent=introSyncing?'De woorden worden niet aangepast.':practicePlan.timed?(practicePlan.match==='legacy'?'Oud project: naam en lengte komen overeen. Controleer het intro.':'Herkenning uit audiotijdstempels. Klopt de inzet niet? Synchroniseer het intro opnieuw.'):'Geen bevestigde zangtiming. Synchroniseer of tik op Zang begint hier tijdens het luisteren.';
 planDirty=false;renderAdvice();
}
function updateKaraoke(beat){
 const result=rehearsalPosition(practicePlan,beat),{index,word}=result,cue=cueState(practicePlan,beat);
 const showIndex=cue.kind==='sing'?index:cue.kind==='outro'?practiceNodes.length:cue.index;
 const cueLabels={empty:'Voeg lyrics toe','count-in':'Aftelling · luister en tel mee','timing-needed':'Wacht op de zanginzet · synchroniseer intro',intro:'Intro / ad-lib · wacht met zingen',instrumental:'Instrumentale pauze',sing:'Zing mee',outro:'Geen volgende lyric · instrumentaal / outro'};
 $('practice-cue').dataset.kind=cue.kind;$('cue-label').textContent=cueLabels[cue.kind];$('cue-countdown').textContent=cue.kind==='intro'||cue.kind==='instrumental'?formatTime(Math.ceil(cue.secondsUntil*60/(project.bpm*practiceSpeed))):'';
 if(showIndex!==lastIndex||cue.kind!==$('karaoke-viewport').dataset.cue){
  for(const [i,n] of practiceNodes.entries()){n.el.classList.toggle('active',cue.kind==='sing'&&i===index);n.el.classList.toggle('counting',cue.kind==='count-in'&&i===cue.index);n.el.classList.toggle('past',i<showIndex);n.el.removeAttribute('aria-current');for(const w of n.words)w.classList.remove('current','sung');}
  const node=practiceNodes[showIndex];if(node){if(cue.kind==='sing')node.el.setAttribute('aria-current','true');if($('auto-scroll').checked){const view=$('karaoke-viewport');const target=node.el.offsetTop-view.clientHeight*.32;view.scrollTo({top:Math.max(0,target),behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}}
  $('karaoke-viewport').dataset.cue=cue.kind;lastIndex=showIndex;lastWord=-2;
 }
 if(cue.kind==='sing'&&index>=0&&index<practiceNodes.length&&word!==lastWord){practiceNodes[index].words.forEach((w,i)=>{w.classList.toggle('current',i===word);w.classList.toggle('sung',i<word);});lastWord=word;}
 $('practice-counter').textContent=practiceNodes.length?(cue.kind==='outro'?'Lyrics klaar':`Regel ${Math.max(1,showIndex+1)} / ${practiceNodes.length}`):'';
 $('song-progress').value=practicePlan.end?clamp(beat/practicePlan.end,0,1):0;$('practice-time').textContent=formatTime(secondsNow());
}
function renderBeat(force=false){
 if(force){planDirty=true;lastBeatKey='';}
 if(planDirty)rebuildPractice();
 const offset=beatURL?project.downbeat:0,time=secondsNow(),fraction=(time-offset)*project.bpm/60,pos=beatPosition(time,project.bpm,project.meter,offset);currentPos=pos;
 const phase=Math.max(0,fraction-Math.floor(fraction));$('karaoke-viewport').classList.toggle('is-playing',playing);$('karaoke-viewport').style.setProperty('--bounce',playing&&pos.beat>0?`-${Math.sin(phase*Math.PI)*9}px`:'0px');$('beat-dots').style.setProperty('--bounce',playing&&pos.beat>0?`-${Math.sin(phase*Math.PI)*13}px`:'0px');
 const key=`${pos.bar}:${pos.beat}:${project.bpm}:${project.meter}`;
 if(force||key!==lastBeatKey){lastBeatKey=key;$('bar-number').textContent=pos.beat===0?'Intro · wacht op tel 1':`Maat ${pos.bar}`;const dots=$('beat-dots');if(dots.children.length!==project.meter){dots.replaceChildren();for(let i=0;i<project.meter;i++)dots.append(h('span','beat-dot'+(i===0?' downbeat':''),String(i+1)));}Array.from(dots.children).forEach((d,i)=>d.classList.toggle('active',i+1===pos.beat));}
 updateKaraoke(fraction);
}
function scheduleClick(){
 if(!audioCtx||!$('click-enabled').checked)return;
 const time=secondsNow(),off=beatURL?project.downbeat:0,step=60/project.bpm,elapsed=time-off;if(elapsed<-.10*practiceSpeed)return;
 const next=Math.max(0,Math.ceil((elapsed-.010*practiceSpeed)/step)),until=(next*step-elapsed)/practiceSpeed;if(until>.09||next<=lastScheduled||until<-.06)return;
 lastScheduled=next;const start=audioCtx.currentTime+Math.max(.008,until),accent=next%project.meter===0,vol=clamp(Number($('click-vol').value)||0,0,1);
 if(vol>0)tone(audioCtx,accent?1300:870,start,.085,vol*.19,'sine');
}
function seekPractice(seconds){
 if(analysisPending)return;
 const target=Math.max(0,seconds);
 if(beatURL){const audio=$('beat-audio');try{audio.currentTime=Math.min(target,Number.isFinite(audio.duration)?audio.duration:target);}catch{}}
 else{standaloneTime=target;clockAnchor=target;clockStart=performance.now();}
 lastScheduled=-Infinity;lastBeatKey='';lastIndex=-2;renderBeat();
}
function tick(){
 if(!playing)return;const pos=beatPosition(secondsNow(),project.bpm,project.meter,beatURL?project.downbeat:0);
 if($('loop-enabled').checked){
  const start=Math.max(1,Math.floor(Number($('loop-start').value)||1)),end=Math.max(start,Math.floor(Number($('loop-end').value)||start));
  if(pos.bar>end){const target=(beatURL?project.downbeat:0)+(start-1)*project.meter*60/project.bpm;if(beatURL&&target>=beatDuration){stopPractice();toast('De loop begint buiten de beat.');return;}seekPractice(target);}
 }else if(!beatURL&&practicePlan.end>0&&secondsNow()*project.bpm/60>=practicePlan.end){seekPractice(practicePlan.end*60/project.bpm);stopPractice();return;}
 renderBeat();scheduleClick();
}
function beginPlayback(){
 if(playing)return;clockAnchor=standaloneTime;clockStart=performance.now();playing=true;lastScheduled=-Infinity;lastBeatKey='';$('practice-start').disabled=true;$('practice-stop').disabled=false;
 practiceTimer=setInterval(tick,25);tick();
}
async function startPractice(native=false){
 if(analysisPending||introSyncing){if(beatURL)$('beat-audio').pause();toast('Even wachten: audio wordt geanalyseerd.');return;}
 if(playing||practiceStarting)return;
 if(planDirty)rebuildPractice();
 if(!native&&!beatURL&&practicePlan.end>0&&secondsNow()*project.bpm/60>=practicePlan.end)seekPractice(0);
 const request=++playRequest;practiceStarting=true;$('vocal-audio').pause();
 // Request audio play and AudioContext resume in the same user gesture for Safari/iOS.
 const clickReady=audioContext().catch(()=>null);
 try{
  if(beatURL&&!native){const audio=$('beat-audio');if(audio.ended)audio.currentTime=0;await audio.play();}
  if(request!==playRequest||beatURL&&$('beat-audio').paused)return;
  beginPlayback();await clickReady;
 }catch(e){if(request===playRequest)toast(e.message||'Druk op Play bij je beat.');}
 finally{if(request===playRequest)practiceStarting=false;}
}
function stopPractice(pause=true){
 playRequest++;practiceStarting=false;
 if(playing)standaloneTime=secondsNow();playing=false;clearInterval(practiceTimer);practiceTimer=null;
 $('practice-start').disabled=analysisPending;$('practice-stop').disabled=true;if(pause&&beatURL)$('beat-audio').pause();renderBeat();
}
async function previewSong(){
 if(!beatURL&&sourceFile&&$('source-kind').value==='song'&&!sourcePreparing){await loadBeat(sourceFile);}
 if(analysisPending)return toast('Wacht tot de beat geanalyseerd is.');
 if(!project.rows.some(r=>r.text.trim()))return toast('Voeg eerst lyrics toe.');
 stopPractice();document.body.classList.add('practice-focus');$('exit-preview').hidden=false;$('loop-enabled').checked=false;$('auto-scroll').checked=true;$('back-to-current').hidden=true;renderBeat(true);seekPractice(0);$('practice').scrollIntoView({block:'start'});startPractice();
}
function exitPreview(){stopPractice();document.body.classList.remove('practice-focus');$('exit-preview').hidden=true;$('workspace').scrollIntoView({block:'start'});}
function clearBeat(){
 beatRev++;introSyncAbort?.abort();introSyncAbort=null;introSyncing=false;introCueRows.clear();cancelRhythmAnalysis();stopPractice();beatFile=null;beatKey=null;beatDuration=0;beatEstimate=null; $('intro-start').value='';$('timing-mode').value='auto';$('beat-audio').pause();$('beat-audio').removeAttribute('src');$('beat-audio').load();if(beatURL)URL.revokeObjectURL(beatURL);beatURL=null;
 $('beat-file').value='';$('beat-card').hidden=true;$('beat-label').textContent='Upload je beat';$('bpm-estimate').textContent='Zonder beat';standaloneTime=0;clockAnchor=0;practiceSpeed=1;lockBeatAnalysis(false);syncTempoInputs();renderBeat(true);
}
async function loadBeat(file){
 if(!file.size||file.size>limits.audio)return toast('Kies een beat van maximaal 150 MB.');
 clearBeat();const rev=++beatRev;beatFile=file;beatURL=URL.createObjectURL(file);lockBeatAnalysis(true);
 $('beat-context').value='uploaded';directionChanged();$('beat-audio').src=beatURL;$('beat-audio').playbackRate=1;$('beat-name').textContent=file.name;$('beat-meta').textContent=`${(file.size/1048576).toFixed(1)} MB`;$('beat-card').hidden=false;$('beat-label').textContent='Andere beat kiezen';$('bpm-estimate').textContent='Analyseren…';
 try{
  const same=file===sourceFile&&sourceSamples;const [data,key]=await Promise.all([same?Promise.resolve({samples:sourceSamples.slice(),duration:sourceDuration}):decodeAudio(file,limits.seconds),same?Promise.resolve(sourceKey):audioFileKey(file)]);if(rev!==beatRev)return;beatKey=key;beatDuration=data.duration;restoreIntroSync();$('beat-meta').textContent=`${(file.size/1048576).toFixed(1)} MB · ${formatTime(data.duration)}`;
  beatEstimate=await analyzeBeatInWorker(data.samples);if(rev!==beatRev)return;
  $('bpm-estimate').textContent=beatEstimate?(beatEstimate.tempoUncertain||!beatEstimate.meterDetected?'Deels onzeker':'Auto ingesteld'):'Geen vast ritme';
 }catch(e){if(rev!==beatRev)return;beatEstimate=null;$('bpm-estimate').textContent='Analyse onzeker';}
 if(rev!==beatRev)return;
 // Use detected values even when meter identification needs a labeled default.
 renderAdvice();applyInitialBeatGrid();lockBeatAnalysis(false);renderBeat(true);
 toast(beatEstimate?'Beat geanalyseerd. BPM, maat en starttel zijn ingesteld.':'Geen betrouwbaar ritme gevonden. Een voorlopige timing is ingesteld.');
}
async function synchronizeIntro(){
 if(!beatFile||analysisPending||introSyncing)return;
 // Old projects with a matching archive already get automatic recovery; a
 // re-listen is an optional paid/quota-consuming recognition request.
 if(!cloudEnabled){if(matchingAudio()!=='none'){renderBeat(true);toast('Originele tijdstempels opnieuw gekoppeld.');}else toast('Cloud AI is niet beschikbaar. Tik op Zang begint hier bij de eerste echte lyric.');return;}
 if(!confirm('Laat Cloud AI de eerste 32 seconden van deze oefen-track opnieuw beluisteren om de zangstart te verbeteren? Dit gebruikt AI-tegoed. Je tekst blijft ongewijzigd.'))return;
 const rev=beatRev,file=beatFile,rowSnapshot=project.rows.map(r=>({...r,timed:false}));introSyncing=true;introSyncAbort=new AbortController();stopPractice();renderBeat(true);
 try{
  const data=file===sourceFile&&sourceSamples?{samples:sourceSamples,focused:focusedSamples}:await decodeAudio(file,limits.seconds,{vocalFocus:true});if(rev!==beatRev)return;
  // Keep the windows short around the spoken count and musical opening.
  const source=(data.focused||data.samples).subarray(0,SAMPLE_RATE*32),chunks=splitNearSilence(source,SAMPLE_RATE,6.5,6.5),fragments=[];
  for(const chunk of chunks){
   const response=await fetch('/api/transcribe',{method:'POST',headers:{'Content-Type':'application/json','X-LyricoPhone':'1'},credentials:'same-origin',signal:introSyncAbort.signal,body:JSON.stringify({audio:toBase64(pcmToWav(chunk.samples)),language:project.language,sourceKind:'song'})});
   const result=await response.json();if(rev!==beatRev)return;if(!response.ok)throw new Error(result.error||'Intro herkennen mislukt.');
   fragments.push(transcriptFragment(normalizeCloudTranscript(result,chunk.start,chunk.end-chunk.start),result.text,chunk.start,chunk.end));
  }
  const aligned=recoverCueRows(rowSnapshot,fragments,{openingOnly:true,force:true});const matches=aligned.filter(r=>r.timed);
  if(!matches.length){toast('Geen betrouwbare overeenkomst met de huidige lyrics. Luister en tik op Zang begint hier.');return;}
  for(const r of matches)introCueRows.set(r.id,{...r,originalText:(r.originalText||r.text)});
  const countIds=$('sing-count-in').checked?new Set():openingCountIds(project.rows);
  const first=aligned.find(r=>!countIds.has(r.id)&&r.text.trim());
  if(first?.timed&&!first.uncertain){
   // Correct the first vocal without changing the existing source transcript.
   // Shared audio can retain recorded timings for the rest of the song.
   if(matchingAudio()==='none'&&$('timing-mode').value!=='source')$('intro-start').value=String(Math.round(first.start*1000)/1000);
   else $('intro-start').value='';
   toast('Zanginzet opnieuw gekoppeld op '+formatTime(first.start)+'.');
  }else toast('Enkele tijdstempels herkend, maar de eerste gezongen zin blijft onzeker.');saveIntroSync();
 }catch(e){if(rev===beatRev&&e.name!=='AbortError')toast(e.message||'Synchroniseren mislukt.');}
 finally{if(rev===beatRev){introSyncing=false;introSyncAbort=null;renderBeat(true);}}
}
function setVocalStartHere(){
 if(!beatURL||analysisPending)return;
 const time=secondsNow();$('intro-start').value=String(Math.round(time*1000)/1000);
 saveIntroSync();renderBeat(true);toast('Eerste echte lyric ingesteld op '+formatTime(time)+'.');
}
function exportFile(filename,text,type){const url=URL.createObjectURL(new Blob([text],{type}));const a=h('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),4000);}
function filename(){return (project.title||'LyricoPhone').replace(/[^\p{L}\p{N}\-_. ]/gu,'').trim().slice(0,80)||'LyricoPhone';}
async function copyText(value,message='Lyrics en akkoorden gekopieerd.'){try{await navigator.clipboard.writeText(value);toast(message);}catch{const t=h('textarea');t.value=value;t.style.position='fixed';t.style.opacity='0';(document.querySelector('dialog[open]')||document.body).append(t);t.select();const done=document.execCommand('copy');t.remove();toast(done?'Lyrics gekopieerd.':'Kopiëren mislukt; gebruik Export.');}}
// Bind interface
for(const tab of document.querySelectorAll('.review-tab'))tab.addEventListener('click',()=>setReviewTab(tab.dataset.review));
for(const id of ['add-line','empty-add','add-line-bottom'])$(id).addEventListener('click',addLine);
$('paste-lyrics').addEventListener('click',()=>{$('paste-text').value='';$('paste-dialog').showModal();});$('paste-dialog').addEventListener('close',()=>{if($('paste-dialog').returnValue!=='add')return;const rows=parsePastedLyrics($('paste-text').value).slice(0,MAX_ROWS-project.rows.length);if(rows.length){project.rows.push(...rows);selected=rows[0].id;editId=null;renderAll();}});
$('project-title').addEventListener('input',()=>{project.title=$('project-title').value.slice(0,140);$('practice-song-title').textContent=project.title||'Untitled song';queueSave();});$('project-title').addEventListener('blur',()=>{if(!project.title.trim()){project.title='Untitled song';$('project-title').value=project.title;queueSave();}});
$('language').addEventListener('change',()=>{project.language=$('language').value;resetAdvice();updateEngineHint();renderAll();});$('engine').addEventListener('change',()=>{engineTouched=true;updateEngineHint();});$('vocal-wave').addEventListener('click',e=>{if(!sourceURL)return;const bounds=e.currentTarget.getBoundingClientRect();$('vocal-audio').currentTime=sourceDuration*clamp((e.clientX-bounds.left)/bounds.width,0,1);});window.addEventListener('resize',()=>drawWave($('vocal-wave'),sourceSamples));
$('source-kind').addEventListener('change',()=>{sourceKindTouched=true;updateSourceKind();});$('practice-source').addEventListener('click',async()=>{if(!sourceFile||sourcePreparing)return;if(beatURL&&beatFile!==sourceFile&&!confirm('Deze opname gebruiken in plaats van de huidige oefenbeat?'))return;await loadBeat(sourceFile);$('practice').scrollIntoView({block:'start'});});attachDrop('vocal-drop','vocal-file',loadVocal);$('remove-vocal').addEventListener('click',()=>{if(!transcribing)clearVocal();});$('transcribe').addEventListener('click',startTranscript);$('prepare-model').addEventListener('click',prepareModel);$('cancel-transcription').addEventListener('click',()=>{transcribeRev++;transcribeAbort?.abort();transcribeAbort=null;terminateModel();if(capturePublished&&project.transcript){project.transcript.complete=false;save();}capture=null;setTranscribing(false);renderAll();showStatus('Transcriptie gestopt',capturePublished?'Alle tot nu toe herkende woorden zijn bewaard.':'De vorige werklyrics zijn behouden.',0);});
$('retry-close').addEventListener('click',()=>$('retry-dialog').close());
$('retry-dialog').addEventListener('close',()=>{retryRevision++;retryAbort?.abort();retryCandidate=null;});
$('retry-apply').addEventListener('click',()=>{const c=retryCandidate,row=c&&project.rows.find(r=>r.id===c.id);if(!row||row.text!==c.old||sourceURL!==c.source)return toast('De regel of opname is intussen gewijzigd.');replaceLine(row,c.text);$('retry-dialog').close();toast('Nieuwe herkenning als werktekst gebruikt. Origineel blijft bewaard.');});
$('status-jump').addEventListener('click',()=>$('lyrics-heading').scrollIntoView({behavior:'smooth',block:'start'}));
$('copy-raw').addEventListener('click',()=>copyText(rawTranscriptText((transcribing&&capture)?capture:project.transcript),'Originele transcriptie gekopieerd.'));$('export-raw').addEventListener('click',()=>exportFile(`${filename()}-originele-transcriptie.txt`,rawTranscriptText((transcribing&&capture)?capture:project.transcript),'text/plain;charset=utf-8'));
for(const id of ['genre','beat-context','beat-description','coach-tempo','mood','theme'])$(id).addEventListener('change',directionChanged);
$('direction-form').addEventListener('submit',e=>{e.preventDefault();const d=readDirection(true);if(!d.genre||!d.beat)return toast('Kies een genre en geef aan welke beat je gebruikt.');if(d.beat==='uploaded'&&!beatURL)return toast('Upload eerst de beat onder Beat & oefenen of kies een beatbeschrijving.');if(d.beat==='described'&&!d.description.trim())return toast('Omschrijf je beat in een paar woorden.');if(!d.confirmed)return toast('Vul de songrichting verder in.');project.direction=d;resetDirectionAdvice();renderDirectionStatus();$('direction-panel').open=false;renderAll();setReviewTab('ideas');toast('Richting bevestigd. De coach geeft nu tips en wacht op jouw vragen.');});
$('copy-song').addEventListener('click',()=>copyText(songLyricsText(project),'Song gekopieerd. Plak hem direct in Notities.'));$('structure-close').addEventListener('click',()=>$('structure-dialog').close());$('structure-dialog').addEventListener('close',()=>{draftRev++;draftReviewing=false;});$('structure-add').addEventListener('click',()=>{if(draftReviewing||structureDraft.length>=MAX_ROWS)return;const row=makeRow('',{section:structureDraft.at(-1)?.section||'',adviceReason:'Door jou toegevoegd.',manualSection:true});structureDraft.push(row);renderStructureDraft();document.querySelector(`[data-draft-id="${CSS.escape(row.id)}"] textarea`)?.focus();});$('structure-copy').addEventListener('click',()=>copyText(songLyricsText(project,structureDraft),'Voorgestelde song gekopieerd naar je klembord.'));$('structure-apply').addEventListener('click',applyDraft);$('structure-ai').addEventListener('click',refineDraft);
$('local-review').addEventListener('click',startGrammar);$('structure-review').addEventListener('click',startStructure);$('ai-review').addEventListener('click',()=>runAIReview());
attachDrop('beat-drop','beat-file',loadBeat);
$('remove-beat').addEventListener('click',()=>{clearBeat();if($('beat-context').value==='uploaded'){$('beat-context').value='';directionChanged();}});
$('bpm').addEventListener('change',()=>setDesiredTempo($('bpm').value));
$('base-bpm').addEventListener('change',()=>setTempo($('base-bpm').value));
$('playback-speed').addEventListener('input',()=>setRate(Number($('playback-speed').value)/100));
$('meter').addEventListener('change',()=>setMeter($('meter').value));
$('use-advice').addEventListener('click',()=>{if(!advice||analysisPending)return;if(beatURL){stopPractice();applyInitialBeatGrid();seekPractice(0);toast('Oorspronkelijke beatinstellingen hersteld.');}else{setRate(1);setTempo(advice.bpm);setMeter(advice.meter);toast('Ritmeadvies toegepast.');}});
$('downbeat').addEventListener('change',()=>{project.downbeat=clamp(Number($('downbeat').value)||0,0,900);$('downbeat').value=project.downbeat;lastScheduled=-Infinity;queueSave();renderBeat(true);});
$('set-downbeat').addEventListener('click',()=>{if(!beatURL)return toast('Upload eerst een beat.');project.downbeat=Math.round($('beat-audio').currentTime*100)/100;$('downbeat').value=project.downbeat;lastScheduled=-Infinity;queueSave();renderBeat(true);toast('Eerste downbeat ingesteld.');});
$('tap-tempo').addEventListener('click',()=>{const now=performance.now();if(tapTimes.length&&now-tapTimes.at(-1)>2000)tapTimes=[];tapTimes.push(now);tapTimes=tapTimes.slice(-7);const bpm=tapBpm(tapTimes);$('tap-count').textContent=tapTimes.length<3?`${tapTimes.length}/3`:`${bpm??'—'} BPM`;if(bpm)setTempo(bpm/practiceSpeed);clearTimeout(tempoTimer);tempoTimer=setTimeout(()=>{tapTimes=[];$('tap-count').textContent='';},2500);});
$('beat-audio').addEventListener('loadedmetadata',()=>{if(Number.isFinite($('beat-audio').duration))beatDuration=$('beat-audio').duration;renderBeat(true);});
$('beat-audio').addEventListener('play',()=>{if(!playing&&!practiceStarting)startPractice(true);});
$('beat-audio').addEventListener('pause',()=>{if(playing||practiceStarting)stopPractice(false);});
$('beat-audio').addEventListener('ended',()=>stopPractice(false));
$('beat-audio').addEventListener('seeked',()=>{lastScheduled=-Infinity;lastIndex=-2;renderBeat();});
$('beat-audio').addEventListener('timeupdate',()=>{if(!playing)renderBeat();});
$('vocal-audio').addEventListener('play',()=>{if(playing||practiceStarting)stopPractice();});
$('practice-start').addEventListener('click',()=>startPractice());
$('practice-stop').addEventListener('click',()=>stopPractice());
$('practice-reset').addEventListener('click',()=>seekPractice(0));
$('preview-song').addEventListener('click',previewSong);
$('exit-preview').addEventListener('click',exitPreview);
for(const link of document.querySelectorAll('.brand,.nav-link'))link.addEventListener('click',()=>{if(document.body.classList.contains('practice-focus')&&link.getAttribute('href')!=='#practice'){stopPractice();document.body.classList.remove('practice-focus');$('exit-preview').hidden=true;}});
$('auto-scroll').addEventListener('change',()=>{$('back-to-current').hidden=$('auto-scroll').checked;lastIndex=-2;renderBeat();});
$('back-to-current').addEventListener('click',()=>{$('auto-scroll').checked=true;$('back-to-current').hidden=true;lastIndex=-2;renderBeat();});
$('sync-timing').addEventListener('click',synchronizeIntro);$('cue-start-here').addEventListener('click',setVocalStartHere);$('sing-count-in').addEventListener('change',()=>renderBeat(true));$('timing-mode').addEventListener('change',()=>renderBeat(true));$('intro-start').addEventListener('change',()=>{saveIntroSync();renderBeat(true);});$('set-vocal-start').addEventListener('click',setVocalStartHere);$('bars-per-line').addEventListener('change',()=>renderBeat(true));
$('auto-plan').addEventListener('click',()=>{if(!project.rows.some(r=>r.text.trim()))return toast('Voeg eerst lyricregels toe.');if(project.rows.some(r=>r.bar)&&!confirm('Handmatige maatkoppelingen vervangen door de automatische timing?'))return;const plan=rehearsalPlan(project.rows.map(r=>({...r,bar:null})),{meter:project.meter,barsPerLine:Number($('bars-per-line').value),availableBeats:availableBeats()});$('timing-mode').value='grid';const mapping=new Map(plan.entries.map(e=>[e.row.id,e.start]));for(const row of project.rows){if(mapping.has(row.id)){const start=mapping.get(row.id);row.bar=Math.floor(start/project.meter)+1;row.beat=start%project.meter+1;}}renderAll();toast('Automatische timing bewaard in je lyricregels.');});
$('assign-current').addEventListener('click',()=>{const row=activeRow();if(!row)return;row.bar=currentPos.bar;row.beat=Math.max(1,currentPos.beat);renderAll();toast(`Regel gekoppeld aan maat ${row.bar}, tel ${row.beat}.`);});
$('instrument').addEventListener('change',()=>{project.instrument=$('instrument').value;queueSave();renderSheet();});$('print-sheet').addEventListener('click',()=>window.print());$('export-project').addEventListener('click',()=>{save();exportFile(`${filename()}.lyricophone.json`,JSON.stringify(project,null,2),'application/json');});$('export-sheet').addEventListener('click',()=>exportFile(`${filename()}-lyrics-chords.txt`,sheetText(project),'text/plain;charset=utf-8'));$('copy-sheet').addEventListener('click',()=>copyText(sheetText(project)));$('import-project').addEventListener('click',()=>$('project-file').click());$('project-file').addEventListener('change',async()=>{const file=$('project-file').files?.[0];if(!file)return;try{if(file.size>2*1024*1024)throw new Error('Projectbestand is te groot.');const next=projectImport(JSON.parse(await file.text()));if(project.rows.length&&!confirm('Huidig project vervangen?'))return;transcribeRev++;transcribeAbort?.abort();terminateModel();setTranscribing(false);clearVocal();clearBeat();project=next;capture=null;capturePublished=false;resetAdvice();selected=project.rows[0]?.id||null;editId=null;syncProjectInputs();renderAll();toast('Project geopend. Upload eventueel opnieuw je opname en beat.');}catch(e){toast(e.message||'Project kon niet worden geopend.');}finally{$('project-file').value='';}});$('new-project').addEventListener('click',()=>{if(project.rows.length&&!confirm('Een nieuw leeg project maken? Bewaar je huidige project eerst.'))return;transcribeRev++;transcribeAbort?.abort();terminateModel();setTranscribing(false);clearVocal();clearBeat();project=defaultProject();capture=null;capturePublished=false;selected=null;editId=null;resetAdvice();syncProjectInputs();renderAll();toast('Nieuw project gemaakt.');});
syncProjectInputs();updateEngineHint();updateSourceKind();renderAll();setTranscribing(false);setReviewTab('ideas');checkCloud();
