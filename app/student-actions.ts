'use server';
import {cookies} from 'next/headers';
import {revalidatePath} from 'next/cache';
import * as traps from '../lib/traps';
import type {BatchEntryResult} from '../lib/bulk-import';
import {isValidTimeZone} from '../lib/reminder-schedule';
import {isValidSittingDate,type ExamKey} from '../lib/onboarding';
import {BANK_DIFFICULTIES,BANK_SOURCES} from '../lib/paged-run';
import {isAssignableBookmarkTagKey,sanitizeSavedTagFilter,validateBookmarkTagLabel} from '../lib/bookmark-tags';
import {isCustomBlockSize,isValidCustomDuration,isValidOptionalCustomDuration} from '../lib/custom-block';
import {MAX_CUSTOM_RUN_CONCEPTS} from '../lib/custom-runs';
import {isTextSizePref,isThemePref,TEXT_SIZE_COOKIE,THEME_COOKIE,type TextSizePref,type ThemePref} from '../lib/reading-prefs';
import {normalizeQuestionHighlights,type QuestionHighlights} from '../lib/question-tools';
import type {MockErrorCode} from '../lib/mock-answer-flusher';
import {normalizeFocusSubjects} from '../lib/focus-subjects';
import {
 validateDeckName,
 validateFlashcardFields,
 type FlashcardRating,
 type FlashcardType,
} from '../lib/flashcards';

// Every server action validates its input shape before any database call.
// The database re-checks ownership, ranges and rate limits.

// skippable: this question cannot be answered now; the flow may move past it.
type Result<T>={ok:true;data:T}|{ok:false;message:string;skippable?:boolean;sessionExpired?:boolean;versionChanged?:boolean;activeMockConflict?:boolean;mockErrorCode?:MockErrorCode};
const hex32=/^[0-9a-f]{32}$/;
const uuid=/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
const conceptId=/^[A-Z]{3}-[a-z0-9-]{1,72}$/;
const date=/^\d{4}-\d{2}-\d{2}$/;
const text=(v:unknown,max:number)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const optKey=(v:unknown):string|null=>typeof v==='string'&&uuid.test(v)?v:null;
const optInt=(v:unknown,max:number)=>v===null||(Number.isInteger(v)&&(v as number)>=0&&(v as number)<=max);
function sanitizeConceptFilter(raw:unknown):{ok:true;concepts:string[]|null}|{ok:false;message:string}{
 if(raw===undefined||raw===null)return {ok:true,concepts:null};
 if(!Array.isArray(raw))return {ok:false,message:'Invalid topics filter.'};
 if(raw.length===0)return {ok:true,concepts:null};
 const deduped:string[]=[];
 const seen=new Set<string>();
 for(const item of raw){
  if(typeof item!=='string'||!conceptId.test(item))return {ok:false,message:'Invalid topic selection.'};
  if(!seen.has(item)){
   seen.add(item);
   deduped.push(item);
  }
 }
 if(deduped.length>MAX_CUSTOM_RUN_CONCEPTS){
  return {ok:false,message:`Choose up to ${MAX_CUSTOM_RUN_CONCEPTS} topics per set.`};
 }
 return {ok:true,concepts:deduped};
}

function fail(error:unknown):{ok:false;message:string;skippable?:boolean;sessionExpired?:boolean;versionChanged?:boolean;activeMockConflict?:boolean;mockErrorCode?:MockErrorCode}{
 const code=traps.errorCode(error);
 if(code==='42501')return {ok:false,message:'Your account cannot do that. Sign in again.',sessionExpired:true};
 if(code==='22023')return {ok:false,message:'Check the details and try again.'};
 if(code==='55000'){
  // Only the database's own fixed texts are matched; nothing from it is shown as is.
  const msg=typeof error==='object'&&error&&'message' in error&&typeof error.message==='string'?error.message:'';
  const known:Record<string,string>={
   'too many attempts today':'You have reached today’s answer limit. Come back tomorrow.',
   'too many entries for this GT':'This test already has the maximum of 60 logged traps.',
   'item not available':'This question is no longer available. It was not graded.',
   'question version changed':'This question changed since you opened it. It was not graded. Refresh to load the current set.',
   'question version required':'Recall was updated. Refresh the page to keep practising.',
   'answer already saved':'An answer to this question was already saved. Refresh to resume with your saved result.',
   'not part of an open diagnostic':'This baseline is already finished. Open Progress to see your result.',
   'already finished':'This baseline is already finished. Open Progress to see your result.',
   'no recent wrong answer':'That answer could not be found. Carry on with the next question.',
   'recheck not open yet':'The recheck opens 30 days after your baseline.',
   'mock session not found':'That mock session could not be found.',
   'mock already submitted':'This mock has already been submitted.',
   'mock already discarded':'This mock session has already been discarded.',
   'mock is paused':'This mock is currently paused. Resume it before continuing.',
   'mock deadline passed':'The time limit for this mock has passed.',
   'undo not allowed in assessment mode':'Undo is disabled during baseline and recheck assessments.',
   'not allowed in assessment mode':'Skipping and pausing cards are disabled during baseline and recheck assessments.',
   'nothing to undo':'There is no recent answer to undo.',
   'section is locked':'This section is locked and can no longer be edited.',
   'section not open yet':'This section is not open yet.',
   'section deadline passed':'Time for this section has expired.',
   'no next section':'This is the final section. Submit the mock to finish.',
   'active mock in progress':'You already have an active or paused timed mock. Resume, submit, or discard it before starting a new one.',
   'no matching questions':'No questions match those filters. Try widening your sources or subjects.',
   'custom run not found':'That custom set could not be found.',
   'custom tag limit reached':'You can create up to 20 custom tags. Delete or rename an existing tag first.',
   'tag already exists':'You already have a tag with that name.',
   'tag not found':'That tag could not be found.',
   'label already used by a built-in tag':'That name is already used by a built-in label.',
  };
  const mockErrorCodes:Record<string,MockErrorCode>={
   'section deadline passed':'section_deadline_passed',
   'mock deadline passed':'mock_deadline_passed',
   'section is locked':'section_locked',
   'mock is paused':'mock_paused',
   'mock already submitted':'mock_submitted',
   'mock already discarded':'mock_discarded',
   'mock session not found':'mock_not_found',
  };
  const mockErrorCode=mockErrorCodes[msg];
  return {
   ok:false,
   message:known[msg]??'That is no longer available. Go back to Today and try again.',
   skippable:['item not available','question version changed','answer already saved'].includes(msg),
   versionChanged:msg==='question version changed',
   activeMockConflict:msg==='active mock in progress',
   ...(mockErrorCode?{mockErrorCode}:{}),
  };
 }
 return {ok:false,message:'Something went wrong. Please try again. Answers that were checked and saved are kept.'};
}
async function run<T>(f:()=>Promise<T|null>):Promise<Result<T>>{
 try{
  const data=await f();
  if(data===null)return {ok:false,message:'Your session ended. Sign in again.',sessionExpired:true};
  return {ok:true,data};
 }catch(e){return fail(e);}
}

export async function logGtAction(input:{platform:string;name:string;takenOn:string;nextOn:string|null;answered:number|null;flagged:number|null;requestKey?:string|null}){
 if(!input||!text(input.platform,40)||!text(input.name,80)||!date.test(input.takenOn)||(input.nextOn!==null&&!date.test(input.nextOn))
  ||!optInt(input.answered,300)||!optInt(input.flagged,300))return {ok:false,message:'Check the GT details.'} as const;
 return run(()=>traps.logGt({...input,platform:input.platform.trim(),name:input.name.trim(),requestKey:optKey(input.requestKey)}));
}
export async function updateGtAction(input:{gtId:string;platform:string;name:string;takenOn:string;nextOn:string|null;answered:number|null;flagged:number|null}){
 if(!input||!uuid.test(input.gtId)||!text(input.platform,40)||!text(input.name,80)||!date.test(input.takenOn)
  ||(input.nextOn!==null&&!date.test(input.nextOn))||!optInt(input.answered,300)||!optInt(input.flagged,300)
  ||(input.flagged!==null&&input.answered!==null&&input.flagged>input.answered))
  return {ok:false,message:'Check the GT details.'} as const;
 const r=await run(()=>traps.updateGt({...input,platform:input.platform.trim(),name:input.name.trim()}));
 if(r.ok){
  revalidatePath('/');
  revalidatePath('/traps');
  revalidatePath(`/receipt/${input.gtId}`);
 }
 return r;
}
export async function deleteGtAction(gtId:string){
 if(!uuid.test(gtId))return {ok:false,message:'Check the test.'} as const;
 const r=await run(()=>traps.deleteGt(gtId));
 if(r.ok){
  revalidatePath('/');
  revalidatePath('/traps');
  revalidatePath(`/receipt/${gtId}`);
 }
 return r;
}
export async function addEntryAction(input:{gtId:string;conceptId:string|null;notListedSubject:string|null;questionNo:string|null;keyDisputed:boolean;requestKey?:string|null}){
 if(!input||!uuid.test(input.gtId)||typeof input.keyDisputed!=='boolean'
  ||(input.conceptId===null)===(input.notListedSubject===null)
  ||(input.conceptId!==null&&!conceptId.test(input.conceptId))
  ||(input.notListedSubject!==null&&!(traps.SUBJECTS as readonly string[]).includes(input.notListedSubject))
  ||(input.questionNo!==null&&(typeof input.questionNo!=='string'||input.questionNo.length>12)))return {ok:false,message:'Check the entry.'} as const;
 return run(()=>traps.addEntry({...input,requestKey:optKey(input.requestKey)}));
}
const MAX_ENTRIES_BATCH=60;
export type AddEntriesBatchRowInput={id:string;conceptId:string|null;notListedSubject:string|null;questionNo:string|null;keyDisputed:boolean;requestKey:string;backText?:string|null;reviewMeta?:traps.AddEntriesBatchReviewMeta|null};
function sanitizeImportReviewMeta(raw:unknown):traps.AddEntriesBatchReviewMeta|null|undefined{
 if(raw===undefined||raw===null)return null;
 if(typeof raw!=='object')return undefined;
 const obj=raw as Record<string,unknown>;
 const parseOptNum=(v:unknown,min:number,max:number):number|null|undefined=>{
  if(v===undefined||v===null)return null;
  if(typeof v!=='number'||!Number.isFinite(v))return undefined;
  return Math.min(max,Math.max(min,Math.round(v)));
 };
 const due=parseOptNum(obj.due,-36500,365000);
 const intervalDays=parseOptNum(obj.intervalDays,0,36500);
 const reps=parseOptNum(obj.reps,0,10000);
 const lapses=parseOptNum(obj.lapses,0,10000);
 if(due===undefined||intervalDays===undefined||reps===undefined||lapses===undefined)return undefined;
 if(due===null&&intervalDays===null&&reps===null&&lapses===null)return null;
 return {due,intervalDays,reps,lapses};
}
function batchEntryErrorMessage(err:string):string{
 if(err==='too many entries for this GT')return 'This test already has the maximum number of logged traps.';
 if(err==='give exactly one of concept or not-listed subject'||err==='unknown subject'||err==='unknown concept'||err==='invalid concept'||err==='invalid question number'||err==='invalid entry')return 'Check the entry.';
 return 'Could not save this entry. Please try again.';
}
export async function addEntriesBatchAction(input:{gtId:string;entries:AddEntriesBatchRowInput[]}):Promise<Result<BatchEntryResult[]>>{
 if(!input||!uuid.test(input.gtId)||!Array.isArray(input.entries)||input.entries.length<1||input.entries.length>MAX_ENTRIES_BATCH)
  return {ok:false,message:'Check the entries.'} as const;
 const seen=new Set<string>();
 const slots=input.entries.map((e):{id:string;requestKey:string;payload:traps.AddEntriesBatchInput|null}=>{
  const id=typeof e?.id==='string'?e.id:'';
  const rawKey=typeof e?.requestKey==='string'?e.requestKey:'';
  const validKey=uuid.test(rawKey)?rawKey:null;
  const rawBackText=e?.backText;
  const validBackText=rawBackText===undefined||rawBackText===null
   ?null
   :typeof rawBackText==='string'
    ?(rawBackText.trim().slice(0,1000)||null)
    :undefined;
  const validReviewMeta=sanitizeImportReviewMeta(e?.reviewMeta);
  if(!e||typeof e.keyDisputed!=='boolean'
   ||(e.conceptId===null)===(e.notListedSubject===null)
   ||(e.conceptId!==null&&(typeof e.conceptId!=='string'||!conceptId.test(e.conceptId)))
   ||(e.notListedSubject!==null&&(typeof e.notListedSubject!=='string'||!(traps.SUBJECTS as readonly string[]).includes(e.notListedSubject)))
   ||(e.questionNo!==null&&(typeof e.questionNo!=='string'||e.questionNo.length>12))
   ||validBackText===undefined
   ||validReviewMeta===undefined
   ||!validKey||seen.has(validKey)){
   return {id,requestKey:rawKey,payload:null};
  }
  seen.add(validKey);
  return {
   id,
   requestKey:validKey,
   payload:{
    conceptId:e.conceptId,
    notListedSubject:e.notListedSubject,
    questionNo:e.questionNo,
    keyDisputed:e.keyDisputed,
    requestKey:validKey,
    ...(validBackText!==null?{backText:validBackText}:{}),
    ...(validReviewMeta!==null?{reviewMeta:validReviewMeta}:{}),
   },
  };
 });
 const valid=slots.flatMap(s=>s.payload?[s.payload]:[]);
 if(!valid.length){
  return {ok:true,data:slots.map(s=>({id:s.id,requestKey:s.requestKey,ok:false,serverId:null,error:'Check the entry.'}))};
 }
 const r=await run(()=>traps.addEntriesBatch(input.gtId,valid));
 if(!r.ok)return r;
 const data:BatchEntryResult[]=[];
 let next=0;
 for(const slot of slots){
  if(!slot.payload){
   data.push({id:slot.id,requestKey:slot.requestKey,ok:false,serverId:null,error:'Check the entry.'});
   continue;
  }
  const res=r.data[next++];
  if(!res){
   data.push({id:slot.id,requestKey:slot.requestKey,ok:false,serverId:null,error:'Could not save this entry. Please try again.'});
   continue;
  }
  data.push(res.ok
   ?{id:slot.id,requestKey:slot.requestKey,ok:true,serverId:res.id,error:null}
   :{id:slot.id,requestKey:slot.requestKey,ok:false,serverId:null,error:batchEntryErrorMessage(res.error)});
 }
 return {ok:true,data};
}
export async function removeEntryAction(id:string){
 if(!uuid.test(id))return {ok:false,message:'Check the entry.'} as const;
 return run(()=>traps.removeEntry(id));
}
const MAX_ELAPSED_MS=600_000;
const optElapsedMs=(v:unknown):number|null|undefined=>{
 if(v===undefined||v===null)return null;
 if(typeof v!=='number'||!Number.isFinite(v)||v<0)return undefined;
 return Math.min(MAX_ELAPSED_MS,Math.round(v));
};
const MODES=['practice','retest','hunt','daily','diagnostic','recheck','cram'];
const MAX_ANSWER_BATCH=100;
export type AnswerBatchEntryInput={itemId:string;versionId:string;selectedIndices:number[];confidence:'sure'|'unsure'|'guess'|null;mode:traps.Mode;requestKey?:string|null;elapsedMs?:number|null};
export type AnswerBatchActionItem=
 |{ok:true;requestKey?:string|null;correct?:boolean;dueOn?:string|null}
 |{ok:false;requestKey?:string|null;versionChanged?:boolean;skippable?:boolean;stop?:boolean;error?:string};
export async function answerAction(input:{itemId:string;versionId:string;selectedIndices:number[];confidence:'sure'|'unsure'|'guess'|null;mode:traps.Mode;requestKey?:string|null;elapsedMs?:number|null;customRun?:traps.AnswerCustomRunInput|null}){
 const elapsedMs=optElapsedMs(input?.elapsedMs);
 if(!input||!uuid.test(input.itemId)||!Array.isArray(input.selectedIndices)||input.selectedIndices.length<1||input.selectedIndices.length>12
  ||Array.from(input.selectedIndices).some(i=>!Number.isInteger(i)||i<0||i>11)
  ||new Set(input.selectedIndices).size!==input.selectedIndices.length
  ||!(input.confidence===null||['sure','unsure','guess'].includes(input.confidence))
  ||!MODES.includes(input.mode)||elapsedMs===undefined)return {ok:false,message:'Check your answer.'} as const;
 if(typeof input.versionId!=='string'||!uuid.test(input.versionId))
  return {ok:false,message:'Recall was updated. Refresh the page to keep practising.'} as const;
 let customRun:traps.AnswerCustomRunInput|null=null;
 if(input.customRun!==undefined&&input.customRun!==null){
  if(typeof input.customRun!=='object'||typeof input.customRun.runId!=='string'||!uuid.test(input.customRun.runId))
   return {ok:false,message:'Check your answer.'} as const;
  const hasHash=typeof input.customRun.resumeHash==='string'&&input.customRun.resumeHash.length>0;
  const hasId=typeof input.customRun.resumeItemId==='string'&&input.customRun.resumeItemId.length>0;
  if(hasHash!==hasId)return {ok:false,message:'Check your answer.'} as const;
  if(hasHash&&(!hex32.test(input.customRun.resumeHash!)||!uuid.test(input.customRun.resumeItemId!)))
   return {ok:false,message:'Check your answer.'} as const;
  customRun={
   runId:input.customRun.runId,
   resumeHash:hasHash?input.customRun.resumeHash!:null,
   resumeItemId:hasId?input.customRun.resumeItemId!:null,
  };
 }
 const r=await run(()=>traps.answer({...input,requestKey:optKey(input.requestKey),elapsedMs,customRun}));
 if(r.ok&&!['daily','diagnostic','recheck'].includes(input.mode))revalidatePath('/');
 return r;
}
/** Replays queued answers. A malformed entry is refused on its own, so it can never block the rest of the queue. */
export async function answerBatchAction(input:{answers:AnswerBatchEntryInput[]}):Promise<Result<AnswerBatchActionItem[]>>{
 if(!input||!Array.isArray(input.answers)||input.answers.length<1||input.answers.length>MAX_ANSWER_BATCH)
  return {ok:false,message:'Check your answers.'} as const;
 const seen=new Set<string>();
 const slots=input.answers.map((a):traps.AnswerBatchInput|null=>{
  if(!a||!uuid.test(a.itemId)||typeof a.versionId!=='string'||!uuid.test(a.versionId)
   ||!Array.isArray(a.selectedIndices)||a.selectedIndices.length<1||a.selectedIndices.length>12
   ||Array.from(a.selectedIndices).some(i=>!Number.isInteger(i)||i<0||i>11)
   ||new Set(a.selectedIndices).size!==a.selectedIndices.length
   ||!(a.confidence===null||['sure','unsure','guess'].includes(a.confidence))
   ||!MODES.includes(a.mode)
   ||(a.requestKey!==undefined&&a.requestKey!==null&&(typeof a.requestKey!=='string'||!uuid.test(a.requestKey))))return null;
  const key=optKey(a.requestKey);
  if(key&&seen.has(key))return null;
  if(key)seen.add(key);
  return {itemId:a.itemId,versionId:a.versionId,selectedIndices:a.selectedIndices,confidence:a.confidence,mode:a.mode,requestKey:key,
   // A bad timing value never blocks the answer itself.
   elapsedMs:optElapsedMs(a.elapsedMs)??null};
 });
 const valid=slots.filter(a=>a!==null);
 if(!valid.length)return {ok:true,data:slots.map(()=>({ok:false}))};
 const r=await run(()=>traps.answerBatch(valid));
 if(!r.ok)return r;
 if(r.data.some((res,i)=>res.ok&&!['daily','diagnostic','recheck'].includes(valid[i].mode)))revalidatePath('/');
 const data:AnswerBatchActionItem[]=[];
 let next=0;
 for(const slot of slots){
  if(!slot){data.push({ok:false});continue;}
  const res=r.data[next++];
  // The database stops at the first answer that must wait; everything after it stays queued.
  if(!res)break;
  data.push(res.ok?{ok:true,correct:res.correct,dueOn:res.dueOn}
   :{ok:false,...(res.versionChanged?{versionChanged:true}:{}),...(res.skippable?{skippable:true}:{}),...(res.stop?{stop:true}:{})});
 }
 return {ok:true,data};
}
export async function prefetchDailyPackAction(){
 return run(async()=>{
  const daily=await traps.daily();
  if(!daily)return null;
  return {items:daily.items,doneToday:daily.doneToday,size:daily.size,emptyReason:daily.emptyReason??null};
 });
}
export async function previewIntervalsAction(itemId:string){
 if(!uuid.test(itemId))return {ok:false,message:'Invalid item.'} as const;
 return run(()=>traps.previewIntervals(itemId));
}
export async function undoLastAttemptAction(input:{itemId?:string|null;mode?:traps.Mode|null}={}){
 const itemId=input?.itemId??null;
 const mode=input?.mode??null;
 if(itemId!==null&&!uuid.test(itemId))return {ok:false,message:'Invalid item.'} as const;
 if(mode!==null&&!MODES.includes(mode))return {ok:false,message:'Invalid mode.'} as const;
 if(mode==='diagnostic'||mode==='recheck')return {ok:false,message:'Undo is disabled during baseline and recheck assessments.'} as const;
 const r=await run(()=>traps.undoLastAttempt(itemId,mode));
 if(r.ok)revalidatePath('/');
 return r;
}
export async function buryItemAction(itemId:string,mode:traps.Mode='daily'){
 if(!uuid.test(itemId)||!MODES.includes(mode))return {ok:false,message:'Invalid item.'} as const;
 if(mode==='diagnostic'||mode==='recheck')return {ok:false,message:'Skipping and pausing cards are disabled during baseline and recheck assessments.'} as const;
 const r=await run(()=>traps.buryItem(itemId,mode));
 if(r.ok)revalidatePath('/');
 return r;
}
export async function unburyItemAction(itemId:string){
 if(!uuid.test(itemId))return {ok:false,message:'Invalid item.'} as const;
 const r=await run(()=>traps.unburyItem(itemId));
 if(r.ok)revalidatePath('/');
 return r;
}
export async function suspendItemAction(itemId:string,mode:traps.Mode='daily'){
 if(!uuid.test(itemId)||!MODES.includes(mode))return {ok:false,message:'Invalid item.'} as const;
 if(mode==='diagnostic'||mode==='recheck')return {ok:false,message:'Skipping and pausing cards are disabled during baseline and recheck assessments.'} as const;
 const r=await run(()=>traps.suspendItem(itemId,mode));
 if(r.ok){
  revalidatePath('/');
  revalidatePath('/settings/paused');
 }
 return r;
}
export async function unsuspendItemAction(itemId:string){
 if(!uuid.test(itemId))return {ok:false,message:'Invalid item.'} as const;
 const r=await run(()=>traps.unsuspendItem(itemId));
 if(r.ok){
  revalidatePath('/');
  revalidatePath('/settings/paused');
 }
 return r;
}
export async function suspendedItemsAction(){
 return run(()=>traps.suspendedItems());
}
export async function toggleSavedItemAction(itemId:string){
 if(!uuid.test(itemId))return {ok:false,message:'Invalid item.'} as const;
 return run(()=>traps.toggleSavedItem(itemId));
}
export async function listBookmarkTagsAction(subjects:string[]|null=null,difficulty:traps.BankDifficulty='any'){
 const clean=Array.isArray(subjects)&&subjects.length>0
  ?subjects.filter(s=>(traps.SUBJECTS as readonly string[]).includes(s))
  :null;
 const diff:traps.BankDifficulty=BANK_DIFFICULTIES.includes(difficulty)?difficulty:'any';
 return run(()=>traps.listBookmarkTags(clean,diff));
}
export async function getSavedItemTagsAction(itemIds:string[]|null=null){
 if(itemIds!==null){
  if(!Array.isArray(itemIds)||itemIds.length>200||itemIds.some(id=>typeof id!=='string'||!uuid.test(id)))
   return {ok:false,message:'Invalid items.'} as const;
 }
 return run(()=>traps.getSavedItemTags(itemIds));
}
export async function createBookmarkTagAction(label:string){
 if(typeof label!=='string')return {ok:false,message:'Enter a tag name.'} as const;
 const checked=validateBookmarkTagLabel(label);
 if(!checked.ok)return {ok:false,message:checked.message} as const;
 const r=await run(()=>traps.createBookmarkTag(checked.label));
 if(r.ok)revalidatePath('/bank');
 return r;
}
export async function renameBookmarkTagAction(tagId:string,label:string){
 if(!uuid.test(tagId)||typeof label!=='string')return {ok:false,message:'Check the tag details.'} as const;
 const checked=validateBookmarkTagLabel(label);
 if(!checked.ok)return {ok:false,message:checked.message} as const;
 const r=await run(()=>traps.renameBookmarkTag(tagId,checked.label));
 if(r.ok)revalidatePath('/bank');
 return r;
}
export async function deleteBookmarkTagAction(tagId:string){
 if(!uuid.test(tagId))return {ok:false,message:'Invalid tag.'} as const;
 const r=await run(()=>traps.deleteBookmarkTag(tagId));
 if(r.ok)revalidatePath('/bank');
 return r;
}
export async function toggleSavedItemTagAction(itemId:string,tagKey:string){
 if(!uuid.test(itemId)||!isAssignableBookmarkTagKey(tagKey))
  return {ok:false,message:'Invalid tag.'} as const;
 return run(()=>traps.toggleSavedItemTag(itemId,tagKey));
}
export async function saveQuestionNoteAction(itemId:string,note:string){
 if(!uuid.test(itemId)||typeof note!=='string')return {ok:false,message:'Invalid note.'} as const;
 const trimmed=note.trim();
 if(trimmed.length>1000)return {ok:false,message:'Keep notes to 1,000 characters or fewer.'} as const;
 return run(()=>traps.saveQuestionNote(itemId,trimmed));
}
export async function getQuestionNotesAction(itemIds:string[]|null=null){
 if(itemIds!==null){
  if(!Array.isArray(itemIds)||itemIds.length>200||itemIds.some(id=>typeof id!=='string'||!uuid.test(id)))
   return {ok:false,message:'Invalid items.'} as const;
 }
 return run(()=>traps.getQuestionNotes(itemIds));
}
const MAX_HIGHLIGHT_BATCH=200;
export async function cardHistoryAction(itemId:string){
 if(!uuid.test(itemId))return {ok:false,message:'Invalid item.'} as const;
 return run(()=>traps.cardHistory(itemId));
}
export async function saveQuestionHighlightsAction(itemId:string,versionId:string,highlights:QuestionHighlights){
 if(!uuid.test(itemId)||!uuid.test(versionId)||!highlights||typeof highlights!=='object')
  return {ok:false,message:'Invalid highlights.'} as const;
 const clean=normalizeQuestionHighlights(highlights);
 if(clean.stem.length>100)return {ok:false,message:'Too many stem highlights.'} as const;
 for(const ranges of Object.values(clean.rationales)){
  if(ranges.length>100)return {ok:false,message:'Too many explanation highlights.'} as const;
 }
 return run(()=>traps.saveQuestionHighlights(itemId,versionId,clean));
}
export async function saveQuestionHighlightsBatchAction(
 entries:traps.QuestionHighlightBatchItem[],
 options?:{merge?:boolean},
){
 if(!Array.isArray(entries)||entries.length<1||entries.length>MAX_HIGHLIGHT_BATCH)
  return {ok:false,message:'Invalid highlights batch.'} as const;
 const merge=Boolean(options?.merge);
 const sanitized:traps.QuestionHighlightBatchItem[]=[];
 for(const entry of entries){
  if(!entry||typeof entry!=='object'||typeof entry.itemId!=='string'||!uuid.test(entry.itemId)
   ||typeof entry.versionId!=='string'||!uuid.test(entry.versionId))
   return {ok:false,message:'Invalid highlights.'} as const;
  const clean=normalizeQuestionHighlights(entry);
  if(clean.stem.length>100)return {ok:false,message:'Too many stem highlights.'} as const;
  for(const ranges of Object.values(clean.rationales)){
   if(ranges.length>100)return {ok:false,message:'Too many explanation highlights.'} as const;
  }
  sanitized.push({
   itemId:entry.itemId,
   versionId:entry.versionId,
   stem:clean.stem,
   rationales:clean.rationales,
  });
 }
 return run(()=>traps.saveQuestionHighlightsBatch(sanitized,{merge}));
}
export async function getQuestionHighlightsAction(itemIds:string[]|null=null){
 if(itemIds!==null){
  if(!Array.isArray(itemIds)||itemIds.length>200||itemIds.some(id=>typeof id!=='string'||!uuid.test(id)))
   return {ok:false,message:'Invalid items.'} as const;
 }
 return run(()=>traps.getQuestionHighlights(itemIds));
}
export async function bankConceptsAction(subject:string){
 if(typeof subject!=='string'||!(traps.SUBJECTS as readonly string[]).includes(subject))
  return {ok:false,message:'Pick a subject.'} as const;
 return run(()=>traps.bankConcepts(subject));
}
export async function searchQuestionNotesAction(input:{
 query?:string|null;
 subject?:string|null;
 afterUpdatedAt?:string|null;
 afterItemId?:string|null;
 limit?:number;
}={}){
 const rawQuery=typeof input?.query==='string'?input.query.trim():'';
 if(rawQuery.length>200)return {ok:false,message:'Keep search queries to 200 characters or fewer.'} as const;
 const rawSubject=typeof input?.subject==='string'?input.subject.trim():'';
 const cleanSubject=rawSubject
  ?((traps.SUBJECTS as readonly string[]).includes(rawSubject)?rawSubject:null)
  :null;
 if(rawSubject&&!cleanSubject)return {ok:false,message:'Invalid subject.'} as const;
 const hasCursorTime=typeof input?.afterUpdatedAt==='string'&&input.afterUpdatedAt.length>0;
 const hasCursorId=typeof input?.afterItemId==='string'&&input.afterItemId.length>0;
 if(hasCursorTime!==hasCursorId)return {ok:false,message:'Invalid cursor.'} as const;
 if(hasCursorTime&&(Number.isNaN(Date.parse(input.afterUpdatedAt!))||!uuid.test(input.afterItemId!)))
  return {ok:false,message:'Invalid cursor.'} as const;
 const limit=input?.limit??10;
 if(!Number.isInteger(limit)||limit<1||limit>50)return {ok:false,message:'Invalid page size.'} as const;
 return run(()=>traps.searchQuestionNotes({
  query:rawQuery||null,
  subject:cleanSubject,
  afterUpdatedAt:hasCursorTime?input.afterUpdatedAt!:null,
  afterItemId:hasCursorId?input.afterItemId!:null,
  limit,
 }));
}
export async function bankSourceCountsAction(subjects:string[]|null,difficulty:traps.BankDifficulty='any',savedTags:string[]|null=null){
 const clean=Array.isArray(subjects)&&subjects.length>0
  ?subjects.filter(s=>(traps.SUBJECTS as readonly string[]).includes(s))
  :null;
 const diff:traps.BankDifficulty=BANK_DIFFICULTIES.includes(difficulty)?difficulty:'any';
 const cleanSavedTags=sanitizeSavedTagFilter(savedTags);
 return run(async()=>{
  const fresh=await traps.bankPoolSourceCounts(clean,null,diff,cleanSavedTags);
  if(fresh!==null)return fresh;
  return traps.bankSourceCounts(clean);
 });
}
export async function bankBuilderCountsAction(input:{
 subjects?:string[]|null;
 concepts?:string[]|null;
 difficulty?:traps.BankDifficulty;
 savedTags?:string[]|null;
 dueDays?:traps.DueDaysWindow;
 includeCounts?:boolean;
 includeSavedTags?:boolean;
}={}){
 const clean=Array.isArray(input?.subjects)&&input.subjects.length>0
  ?input.subjects.filter(s=>(traps.SUBJECTS as readonly string[]).includes(s))
  :null;
 const conceptCheck=sanitizeConceptFilter(input?.concepts??null);
 if(!conceptCheck.ok)return {ok:false,message:conceptCheck.message} as const;
 const diff:traps.BankDifficulty=input?.difficulty&&BANK_DIFFICULTIES.includes(input.difficulty)?input.difficulty:'any';
 const cleanSavedTags=sanitizeSavedTagFilter(input?.savedTags??null);
 const dueDays:traps.DueDaysWindow=input?.dueDays===3||input?.dueDays===14?input.dueDays:7;
 const includeCounts=input?.includeCounts!==false;
 const includeSavedTags=Boolean(input?.includeSavedTags);
 return run(()=>traps.bankBuilderCounts({
  subjects:clean,
  concepts:conceptCheck.concepts,
  difficulty:diff,
  savedTags:cleanSavedTags,
  dueDays,
  includeCounts,
  includeSavedTags,
 }));
}
export async function searchBankQuestionsAction(query:string,limit=8){
 if(typeof query!=='string')return {ok:false,message:'Enter a search query.'} as const;
 const trimmed=query.trim();
 if(trimmed.length<2||trimmed.length>120)
  return {ok:false,message:'Enter between 2 and 120 characters to search.'} as const;
 if(!Number.isInteger(limit)||limit<1||limit>20)
  return {ok:false,message:'Invalid search limit.'} as const;
 return run(()=>traps.searchBankQuestions(trimmed,limit));
}
export async function bankPageAction(input:{
 subjects?:string[]|null;
 concept?:string|null;
 concepts?:string[]|null;
 sources?:traps.BankSource[];
 difficulty?:traps.BankDifficulty;
 savedTags?:string[]|null;
 dueDays?:traps.DueDaysWindow;
 seed:string;
 afterHash?:string|null;
 afterId?:string|null;
 limit?:number;
}){
 if(!input||typeof input.seed!=='string'||!hex32.test(input.seed))
  return {ok:false,message:'Invalid run seed.'} as const;
 const hasHash=typeof input.afterHash==='string'&&input.afterHash.length>0;
 const hasId=typeof input.afterId==='string'&&input.afterId.length>0;
 if(hasHash!==hasId)return {ok:false,message:'Invalid run position.'} as const;
 if(hasHash&&(!hex32.test(input.afterHash!)||!uuid.test(input.afterId!)))
  return {ok:false,message:'Invalid run position.'} as const;
 const limit=input.limit??10;
 if(!Number.isInteger(limit)||limit<1||limit>10)
  return {ok:false,message:'Invalid page size.'} as const;
 const cleanSubjects=Array.isArray(input.subjects)&&input.subjects.length>0
  ?input.subjects.filter(s=>(traps.SUBJECTS as readonly string[]).includes(s))
  :null;
 const cleanConcept=typeof input.concept==='string'&&conceptId.test(input.concept)?input.concept:null;
 if(input.concept&&!cleanConcept)return {ok:false,message:'Invalid concept.'} as const;
 const conceptCheck=sanitizeConceptFilter(input.concepts??null);
 if(!conceptCheck.ok)return {ok:false,message:conceptCheck.message} as const;
 const cleanSources=Array.isArray(input.sources)&&input.sources.length>0
  ?input.sources.filter((s):s is traps.BankSource=>BANK_SOURCES.includes(s))
  :(['all'] as traps.BankSource[]);
 const cleanDiff:traps.BankDifficulty=input.difficulty&&BANK_DIFFICULTIES.includes(input.difficulty)?input.difficulty:'any';
 const cleanSavedTags=sanitizeSavedTagFilter(input.savedTags);
 const dueDays:traps.DueDaysWindow=input.dueDays===3||input.dueDays===14?input.dueDays:7;
 return run(()=>traps.bankPage({
  subjects:cleanSubjects,
  concept:cleanConcept,
  concepts:conceptCheck.concepts,
  sources:cleanSources.length>0?cleanSources:['all'],
  difficulty:cleanDiff,
  savedTags:cleanSavedTags,
  dueDays,
  seed:input.seed,
  afterHash:hasHash?input.afterHash!:null,
  afterId:hasId?input.afterId!:null,
  limit,
 }));
}
export async function savedBankPageAction(input:{
 subjects?:string[]|null;
 difficulty?:traps.BankDifficulty;
 savedTags?:string[]|null;
 seed:string;
 afterHash?:string|null;
 afterId?:string|null;
 limit?:number;
 includeTagSummary?:boolean;
}){
 if(!input||typeof input.seed!=='string'||!hex32.test(input.seed))
  return {ok:false,message:'Invalid run seed.'} as const;
 const hasHash=typeof input.afterHash==='string'&&input.afterHash.length>0;
 const hasId=typeof input.afterId==='string'&&input.afterId.length>0;
 if(hasHash!==hasId)return {ok:false,message:'Invalid run position.'} as const;
 if(hasHash&&(!hex32.test(input.afterHash!)||!uuid.test(input.afterId!)))
  return {ok:false,message:'Invalid run position.'} as const;
 const limit=input.limit??10;
 if(!Number.isInteger(limit)||limit<1||limit>10)
  return {ok:false,message:'Invalid page size.'} as const;
 const cleanSubjects=Array.isArray(input.subjects)&&input.subjects.length>0
  ?input.subjects.filter(s=>(traps.SUBJECTS as readonly string[]).includes(s))
  :null;
 const cleanDiff:traps.BankDifficulty=input.difficulty&&BANK_DIFFICULTIES.includes(input.difficulty)?input.difficulty:'any';
 const cleanSavedTags=sanitizeSavedTagFilter(input.savedTags);
 const includeTagSummary=Boolean(input.includeTagSummary);
 return run(()=>traps.savedBankPage({
  subjects:cleanSubjects,
  difficulty:cleanDiff,
  savedTags:cleanSavedTags,
  seed:input.seed,
  afterHash:hasHash?input.afterHash!:null,
  afterId:hasId?input.afterId!:null,
  limit,
  includeTagSummary,
 }));
}
export async function setSetSizeAction(size:number){
 if(size!==10&&size!==20&&size!==50)return {ok:false,message:'Choose 10, 20 or 50.'} as const;
 return run(()=>traps.setSetSize(size));
}
export async function createCustomRunAction(input:{
 subjects?:string[]|null;
 concepts?:string[]|null;
 sources?:traps.BankSource[];
 difficulty?:traps.BankDifficulty;
 savedTags?:string[]|null;
 checkpointSize?:10|20|50;
 seed?:string|null;
 blockSize?:number|null;
 durationMinutes?:number|null;
 cram?:boolean;
 dueDays?:traps.DueDaysWindow;
}){
 if(!input)return {ok:false,message:'Check your custom set filters.'} as const;
 if(input.seed!==undefined&&input.seed!==null&&(typeof input.seed!=='string'||!hex32.test(input.seed)))
  return {ok:false,message:'Invalid run seed.'} as const;
 const cleanSubjects=Array.isArray(input.subjects)&&input.subjects.length>0
  ?input.subjects.filter(s=>(traps.SUBJECTS as readonly string[]).includes(s))
  :null;
 if(Array.isArray(input.subjects)&&input.subjects.length>0&&(!cleanSubjects||cleanSubjects.length===0))
  return {ok:false,message:'Pick at least one valid subject.'} as const;
 const conceptCheck=sanitizeConceptFilter(input.concepts??null);
 if(!conceptCheck.ok)return {ok:false,message:conceptCheck.message} as const;
 const cleanSources=Array.isArray(input.sources)&&input.sources.length>0
  ?input.sources.filter((s):s is traps.BankSource=>BANK_SOURCES.includes(s))
  :(['all'] as traps.BankSource[]);
 const cleanDiff:traps.BankDifficulty=input.difficulty&&BANK_DIFFICULTIES.includes(input.difficulty)?input.difficulty:'any';
 const cleanSavedTags=sanitizeSavedTagFilter(input.savedTags);
 const checkpointSize:10|20|50=input.checkpointSize===10||input.checkpointSize===50?input.checkpointSize:20;
 const hasBlockSize=input.blockSize!==undefined&&input.blockSize!==null;
 const hasDuration=input.durationMinutes!==undefined&&input.durationMinutes!==null;
 if(hasBlockSize!==hasDuration)
  return {ok:false,message:'Timed tutor runs require both a block size and a time budget.'} as const;
 if(hasBlockSize&&(!Number.isInteger(input.blockSize)||input.blockSize!<1||input.blockSize!>100))
  return {ok:false,message:'Choose a valid block size.'} as const;
 if(hasDuration&&!isValidCustomDuration(input.durationMinutes))
  return {ok:false,message:'Choose a time budget between 1 and 240 minutes.'} as const;
 const cram=Boolean(input.cram);
 const dueDays:traps.DueDaysWindow=input.dueDays===3||input.dueDays===14?input.dueDays:7;
 const r=await run(()=>traps.createCustomRun({
  subjects:cleanSubjects,
  concepts:conceptCheck.concepts,
  sources:cleanSources.length>0?cleanSources:['all'],
  difficulty:cleanDiff,
  savedTags:cleanSavedTags,
  checkpointSize,
  seed:input.seed??null,
  blockSize:hasBlockSize?input.blockSize!:null,
  durationMinutes:hasDuration?input.durationMinutes!:null,
  cram,
  dueDays,
 }));
 if(r.ok)revalidatePath('/bank');
 return r;
}
export async function updateCustomRunAction(input:{
 runId:string;
 resumeHash?:string|null;
 resumeItemId?:string|null;
 answeredCount:number;
 correctCount:number;
 status?:traps.CustomRunStatus|null;
 remainingMs?:number|null;
}){
 if(!input||typeof input.runId!=='string'||!uuid.test(input.runId))
  return {ok:false,message:'Invalid custom set.'} as const;
 const hasHash=typeof input.resumeHash==='string'&&input.resumeHash.length>0;
 const hasId=typeof input.resumeItemId==='string'&&input.resumeItemId.length>0;
 if(hasHash!==hasId)return {ok:false,message:'Invalid run position.'} as const;
 if(hasHash&&(!hex32.test(input.resumeHash!)||!uuid.test(input.resumeItemId!)))
  return {ok:false,message:'Invalid run position.'} as const;
 if(!Number.isInteger(input.answeredCount)||input.answeredCount<0||input.answeredCount>100000
  ||!Number.isInteger(input.correctCount)||input.correctCount<0||input.correctCount>input.answeredCount)
  return {ok:false,message:'Invalid run progress.'} as const;
 if(input.status!==undefined&&input.status!==null&&input.status!=='active'&&input.status!=='completed')
  return {ok:false,message:'Invalid run status.'} as const;
 const hasRemaining=input.remainingMs!==undefined&&input.remainingMs!==null;
 if(hasRemaining&&(!Number.isInteger(input.remainingMs)||input.remainingMs!<0||input.remainingMs!>240*60000))
  return {ok:false,message:'Invalid remaining time.'} as const;
 const r=await run(()=>traps.updateCustomRun({
  runId:input.runId,
  resumeHash:hasHash?input.resumeHash!:null,
  resumeItemId:hasId?input.resumeItemId!:null,
  answeredCount:input.answeredCount,
  correctCount:input.correctCount,
  status:input.status??null,
  remainingMs:hasRemaining?input.remainingMs!:null,
 }));
 if(r.ok&&input.status==='completed')revalidatePath('/bank');
 return r;
}
export async function dismissCustomRunAction(runId:string){
 if(typeof runId!=='string'||!uuid.test(runId))
  return {ok:false,message:'Invalid custom set.'} as const;
 const r=await run(()=>traps.dismissCustomRun(runId));
 if(r.ok)revalidatePath('/bank');
 return r;
}
export async function listReleasedContrastSummariesAction(){
 try{
  const cards=await traps.listReleasedContrastSummaries();
  return {ok:true as const,data:cards??[]};
 }catch(e){return fail(e);}
}
export async function contrastCardForConceptAction(conceptIdVal:string){
 if(typeof conceptIdVal!=='string'||!conceptIdVal.trim())return {ok:false,message:'Invalid concept.'} as const;
 try{
  const card=await traps.contrastCardForConcept(conceptIdVal.trim());
  return {ok:true as const,data:card};
 }catch(e){return fail(e);}
}
export async function contrastCardAfterMissesAction(conceptIdVal:string){
 if(typeof conceptIdVal!=='string'||!conceptIdVal.trim())return {ok:false,message:'Invalid concept.'} as const;
 try{
  const card=await traps.contrastCardAfterMisses(conceptIdVal.trim());
  return {ok:true as const,data:card};
 }catch(e){return fail(e);}
}
export async function startMockAction(profile:traps.MockProfileId){
 if(profile!=='neet-pg'&&profile!=='ini-cet')return {ok:false,message:'Choose an exam profile.'} as const;
 return run(()=>traps.startMock(profile));
}
export async function startCustomBlockAction(input:{
 profile:traps.MockProfileId;
 subjects:string[]|null;
 concepts?:string[]|null;
 sources:traps.BankSource[];
 difficulty:traps.BankDifficulty;
 savedTags?:string[]|null;
 count:number;
 durationMinutes:number|null;
}){
 if(!input||(input.profile!=='neet-pg'&&input.profile!=='ini-cet'))
  return {ok:false,message:'Choose a scoring profile.'} as const;
 if(!isCustomBlockSize(input.count))
  return {ok:false,message:'Choose 10, 20, 36, or 50 questions.'} as const;
 if(!isValidOptionalCustomDuration(input.durationMinutes))
  return {ok:false,message:'Choose a time budget between 1 and 240 minutes.'} as const;
 let cleanSubjects:string[]|null=null;
 if(input.subjects!==null){
  if(!Array.isArray(input.subjects))return {ok:false,message:'Pick at least one subject.'} as const;
  cleanSubjects=input.subjects.filter(s=>(traps.SUBJECTS as readonly string[]).includes(s));
  if(cleanSubjects.length===0)return {ok:false,message:'Pick at least one subject.'} as const;
 }
 const conceptCheck=sanitizeConceptFilter(input.concepts??null);
 if(!conceptCheck.ok)return {ok:false,message:conceptCheck.message} as const;
 const cleanSources=Array.isArray(input.sources)&&input.sources.length>0
  ?input.sources.filter((s):s is traps.BankSource=>BANK_SOURCES.includes(s))
  :(['all'] as traps.BankSource[]);
 const cleanDiff:traps.BankDifficulty=input.difficulty&&BANK_DIFFICULTIES.includes(input.difficulty)?input.difficulty:'any';
 const cleanSavedTags=sanitizeSavedTagFilter(input.savedTags);
 const r=await run(()=>traps.startCustomBlock({
  profile:input.profile,
  subjects:cleanSubjects,
  concepts:conceptCheck.concepts,
  sources:cleanSources.length>0?cleanSources:['all'],
  difficulty:cleanDiff,
  savedTags:cleanSavedTags,
  count:input.count,
  durationMinutes:input.durationMinutes,
 }));
 if(r.ok)revalidatePath('/mock');
 return r;
}
export async function saveMockAnswerAction(input:{sessionId:string;itemIndex:number;selectedIndices:number[];confidence:'sure'|'unsure'|'guess'|null;marked:boolean;visited:boolean}){
 if(!input||!uuid.test(input.sessionId)||!Number.isInteger(input.itemIndex)||input.itemIndex<0
  ||!Array.isArray(input.selectedIndices)
  ||!(input.confidence===null||['sure','unsure','guess'].includes(input.confidence)))
  return {ok:false,message:'Check your mock answer.'} as const;
 return run(()=>traps.saveMockAnswer(input));
}
export async function advanceMockSectionAction(sessionId:string,expectedSection:number|null=null){
 if(!uuid.test(sessionId)||(expectedSection!==null&&(!Number.isInteger(expectedSection)||expectedSection<0)))
  return {ok:false,message:'Invalid mock session.'} as const;
 return run(()=>traps.advanceMockSection(sessionId,expectedSection));
}
const MAX_MOCK_ANSWER_BATCH=200;
export async function saveMockAnswersAction(input:{sessionId:string;answers:traps.MockAnswerInput[]}){
 if(!input||!uuid.test(input.sessionId)||!Array.isArray(input.answers)
  ||input.answers.length<1||input.answers.length>MAX_MOCK_ANSWER_BATCH)
  return {ok:false,message:'Check your mock answers.'} as const;
 const sanitized:traps.MockAnswerInput[]=[];
 for(const a of input.answers){
  const elapsedMs=a?.elapsedMs===undefined?undefined:optElapsedMs(a.elapsedMs);
  const hasInit=a?.initialSelectedIndices!==undefined&&a.initialSelectedIndices!==null;
  const badInit=hasInit&&(!Array.isArray(a.initialSelectedIndices)||a.initialSelectedIndices.length>12
   ||a.initialSelectedIndices.some(i=>!Number.isInteger(i)||i<0||i>11));
  const hasChangeCount=a?.changeCount!==undefined&&a.changeCount!==null;
  const badChangeCount=hasChangeCount&&(!Number.isInteger(a.changeCount)||a.changeCount!<0||a.changeCount!>1000);
  if(!a||!Number.isInteger(a.itemIndex)||a.itemIndex<0||a.itemIndex>=MAX_MOCK_ANSWER_BATCH
   ||!Array.isArray(a.selectedIndices)||a.selectedIndices.length>12
   ||a.selectedIndices.some(i=>!Number.isInteger(i)||i<0||i>11)
   ||badInit||badChangeCount
   ||!(a.confidence===null||['sure','unsure','guess'].includes(a.confidence))
   ||typeof a.marked!=='boolean'||typeof a.visited!=='boolean'
   ||(a.elapsedMs!==undefined&&elapsedMs===undefined))
   return {ok:false,message:'Check your mock answers.'} as const;
  sanitized.push(elapsedMs===undefined?a:{...a,elapsedMs});
 }
 return run(()=>traps.saveMockAnswers({sessionId:input.sessionId,answers:sanitized}));
}
export async function submitMockAction(sessionId:string){
 if(!uuid.test(sessionId))return {ok:false,message:'Invalid mock session.'} as const;
 const r=await run(()=>traps.submitMock(sessionId));
 if(r.ok)revalidatePath('/mock');
 return r;
}
export async function pauseMockAction(sessionId:string){
 if(!uuid.test(sessionId))return {ok:false,message:'Invalid mock session.'} as const;
 const r=await run(()=>traps.pauseMock(sessionId));
 if(r.ok)revalidatePath('/mock');
 return r;
}
export async function resumeMockAction(sessionId:string){
 if(!uuid.test(sessionId))return {ok:false,message:'Invalid mock session.'} as const;
 const r=await run(()=>traps.resumeMock(sessionId));
 if(r.ok)revalidatePath('/mock');
 return r;
}
export async function discardMockAction(sessionId:string|null=null){
 if(sessionId!==null&&!uuid.test(sessionId))return {ok:false,message:'Invalid mock session.'} as const;
 const r=await run(()=>traps.discardMock(sessionId));
 if(r.ok){
  revalidatePath('/mock');
  revalidatePath('/bank');
  revalidatePath('/progress');
 }
 return r;
}
export async function diagnosticSummaryAction(kind:'baseline'|'recheck'){
 if(kind!=='baseline'&&kind!=='recheck')return {ok:false,message:'Choose a check to review.'} as const;
 return run(()=>traps.diagnosticSummary(kind));
}
const REASONS=['didnt_know','mixed_up','misread','trap'];
export async function tagMissAction(itemId:string,reason:traps.MissReason){
 if(!uuid.test(itemId)||!REASONS.includes(reason))return {ok:false,message:'Pick a reason.'} as const;
 return run(()=>traps.tagMiss(itemId,reason));
}
export async function nextCardAction(){return run(async()=>{const r=await traps.nextCard();return r&&{card:r.value};});}
export async function huntAction(subject:string){
 if(!(traps.SUBJECTS as readonly string[]).includes(subject))return {ok:false,message:'Pick a subject.'} as const;
 return run(()=>traps.hunt(subject,5));
}
export async function setPrefsAction(p:traps.Prefs){
 if(!p||!['neetpg','inicet'].includes(p.exam)||typeof p.showMarks!=='boolean'||!(p.reminder===null||/^([01]\d|2[0-3]):[0-5]\d$/.test(p.reminder)))
  return {ok:false,message:'Check your settings.'} as const;
 if(p.reminderTz!==undefined&&!isValidTimeZone(p.reminderTz))
  return {ok:false,message:'Choose a valid timezone.'} as const;
 if(p.reminderEnabled!==undefined&&typeof p.reminderEnabled!=='boolean')
  return {ok:false,message:'Check your reminder settings.'} as const;
 if(p.reminderChannel!==undefined&&p.reminderChannel!=='email'&&p.reminderChannel!=='push')
  return {ok:false,message:'Choose email or push reminders.'} as const;
 if(p.dailyNewCap!==undefined&&p.dailyNewCap!==null&&(!Number.isInteger(p.dailyNewCap)||p.dailyNewCap<0||p.dailyNewCap>200))
  return {ok:false,message:'New questions per day must be between 0 and 200.'} as const;
 if(p.dailyReviewCap!==undefined&&p.dailyReviewCap!==null&&(!Number.isInteger(p.dailyReviewCap)||p.dailyReviewCap<1||p.dailyReviewCap>500))
  return {ok:false,message:'Maximum reviews per day must be between 1 and 500.'} as const;
 if(p.desiredRetention!==undefined&&(!Number.isInteger(p.desiredRetention)||p.desiredRetention<75||p.desiredRetention>95))
  return {ok:false,message:'Desired retention must be between 75% and 95%.'} as const;
 if(p.leechThreshold!==undefined&&(!Number.isInteger(p.leechThreshold)||p.leechThreshold<2||p.leechThreshold>20))
  return {ok:false,message:'Leech threshold must be between 2 and 20 lapses.'} as const;
 if(p.leechAction!==undefined&&p.leechAction!=='warn'&&p.leechAction!=='suspend'&&p.leechAction!=='off')
  return {ok:false,message:'Choose a valid leech action.'} as const;
 if(p.theme!==undefined&&!isThemePref(p.theme))
  return {ok:false,message:'Choose System, Light, or Dark theme.'} as const;
 if(p.textSize!==undefined&&!isTextSizePref(p.textSize))
  return {ok:false,message:'Choose S, M, or L text size.'} as const;
 if(p.newReviewMix!==undefined&&p.newReviewMix!=='due_first'&&p.newReviewMix!=='new_first'&&p.newReviewMix!=='interleave')
  return {ok:false,message:'Choose a valid new and review order.'} as const;
 if(p.reviewSortOrder!==undefined&&p.reviewSortOrder!=='due_date'&&p.reviewSortOrder!=='shortest_interval'&&p.reviewSortOrder!=='most_lapsed'&&p.reviewSortOrder!=='most_overdue')
  return {ok:false,message:'Choose a valid review sort order.'} as const;
 let cleanPrefs=p;
 if(p.focusSubjects!==undefined){
  const checked=normalizeFocusSubjects(p.focusSubjects);
  if(!checked.ok)return {ok:false,message:checked.message} as const;
  cleanPrefs={...p,focusSubjects:checked.subjects};
 }
 const r=await run(()=>traps.setPrefs(cleanPrefs));
 if(r.ok){
  if(p.theme!==undefined||p.textSize!==undefined){
   const jar=await cookies();
   const opts={path:'/',maxAge:60*60*24*365,sameSite:'lax' as const};
   if(p.theme!==undefined)jar.set(THEME_COOKIE,p.theme,opts);
   if(p.textSize!==undefined)jar.set(TEXT_SIZE_COOKIE,p.textSize,opts);
  }
  revalidatePath('/');
  revalidatePath('/practice');
  revalidatePath('/bank');
  revalidatePath('/settings');
  revalidatePath('/progress');
 }
 return r;
}
export async function setReadingPrefsAction(input:{theme?:ThemePref;textSize?:TextSizePref}){
 if(!input||(input.theme===undefined&&input.textSize===undefined))
  return {ok:false,message:'Check your reading settings.'} as const;
 if(input.theme!==undefined&&!isThemePref(input.theme))
  return {ok:false,message:'Choose System, Light, or Dark theme.'} as const;
 if(input.textSize!==undefined&&!isTextSizePref(input.textSize))
  return {ok:false,message:'Choose S, M, or L text size.'} as const;
 // The browser already wrote the cookies. Setting them here would re-render the page mid-question.
 return run(()=>traps.setReadingPrefs(input));
}
function isValidPlannerDate(iso:string):boolean{
 if(!date.test(iso))return false;
 const [yStr,mStr,dStr]=iso.split('-');
 const y=Number(yStr),m=Number(mStr),d=Number(dStr);
 const parsed=new Date(Date.UTC(y,m-1,d));
 if(parsed.getUTCFullYear()!==y||parsed.getUTCMonth()!==m-1||parsed.getUTCDate()!==d)return false;
 const now=new Date();
 const minDate=Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),1);
 const maxDate=Date.UTC(2100,11,31);
 return parsed.getTime()>=minDate&&parsed.getTime()<=maxDate;
}
export async function savePlannerAction(input:{examDate:string|null;dailyMinutes:number;weeklySchedule?:number[]|null}){
 if(!input||!Number.isInteger(input.dailyMinutes)||input.dailyMinutes<15||input.dailyMinutes>360)
  return {ok:false,message:'Choose a daily study budget between 15 and 360 minutes.'} as const;
 if(input.examDate!==null&&(typeof input.examDate!=='string'||!isValidPlannerDate(input.examDate)))
  return {ok:false,message:'Pick a valid upcoming exam date.'} as const;
 let cleanSchedule:number[]|null=null;
 if(input.weeklySchedule!==undefined&&input.weeklySchedule!==null){
  if(!Array.isArray(input.weeklySchedule)||input.weeklySchedule.length!==7)
   return {ok:false,message:'Provide a 7-day weekly study schedule.'} as const;
  let activeDays=0;
  const parsed:number[]=[];
  for(const raw of input.weeklySchedule){
   if(!Number.isInteger(raw)||(raw!==0&&(raw<15||raw>360)))
    return {ok:false,message:'Each weekday must be Rest (0 min) or between 15 and 360 minutes.'} as const;
   if(raw>0)activeDays+=1;
   parsed.push(raw);
  }
  if(activeDays<1)
   return {ok:false,message:'Keep at least one active study day per week.'} as const;
  cleanSchedule=parsed;
 }
 const r=await run(()=>traps.savePlanner(input.examDate,input.dailyMinutes,cleanSchedule));
 if(r.ok){
  revalidatePath('/');
  revalidatePath('/practice');
  revalidatePath('/progress');
  revalidatePath('/settings');
 }
 return r;
}
export async function savePushSubscriptionAction(input:{endpoint:string;p256dh:string;auth:string}){
 if(!input||typeof input.endpoint!=='string'||!input.endpoint.startsWith('https://')||input.endpoint.length>2048
  ||typeof input.p256dh!=='string'||input.p256dh.trim().length<8||input.p256dh.length>512
  ||typeof input.auth!=='string'||input.auth.trim().length<8||input.auth.length>256)
  return {ok:false,message:'Browser push subscription is invalid.'} as const;
 const r=await run(()=>traps.savePushSubscription(input));
 if(r.ok)revalidatePath('/settings');
 return r;
}
export async function deletePushSubscriptionAction(endpoint:string|null=null){
 if(endpoint!==null&&(typeof endpoint!=='string'||endpoint.length>2048))
  return {ok:false,message:'Invalid push subscription.'} as const;
 const r=await run(()=>traps.deletePushSubscription(endpoint));
 if(r.ok)revalidatePath('/settings');
 return r;
}
export async function deleteMyDataAction(confirm:string){
 if(confirm!=='DELETE')return {ok:false,message:'Type DELETE to confirm.'} as const;
 const r=await run(()=>traps.deleteMyData());
 if(r.ok){
  revalidatePath('/');
  revalidatePath('/progress');
  revalidatePath('/settings');
 }
 return r;
}
export async function resetQbankProgressAction(input:{subjects:string[]|null;keepSchedules:boolean}){
 if(!input||typeof input.keepSchedules!=='boolean')return {ok:false,message:'Check your reset selection.'} as const;
 let cleanSubjects:string[]|null=null;
 if(input.subjects!==null){
  if(!Array.isArray(input.subjects)||input.subjects.length===0)
   return {ok:false,message:'Choose at least one subject to reset.'} as const;
  const valid=input.subjects.filter(s=>typeof s==='string'&&(traps.SUBJECTS as readonly string[]).includes(s));
  if(valid.length!==input.subjects.length)
   return {ok:false,message:'Choose valid subjects to reset.'} as const;
  cleanSubjects=Array.from(new Set(valid));
 }
 const r=await run(()=>traps.resetQbankProgress(cleanSubjects,input.keepSchedules));
 if(r.ok){
  revalidatePath('/bank');
  revalidatePath('/progress');
  revalidatePath('/settings');
  if(cleanSubjects){
   for(const s of cleanSubjects)revalidatePath(`/bank/${encodeURIComponent(s)}`);
  }else{
   revalidatePath('/bank/[subject]','page');
  }
 }
 return r;
}

const TIP_IDS=['traps','progress','log'] as const;
export async function markTipSeenAction(tipId:string){
 if(!(TIP_IDS as readonly string[]).includes(tipId))return {ok:false,message:'Invalid tip.'} as const;
 const r=await run(()=>traps.markTipSeen(tipId as 'traps'|'progress'|'log'));
 if(r.ok)revalidatePath(`/${tipId}`);
 return r;
}
export async function muteTipsAction(){
 const r=await run(()=>traps.muteTips());
 if(r.ok){
  revalidatePath('/traps');
  revalidatePath('/progress');
  revalidatePath('/log');
 }
 return r;
}
export async function dismissFirstWeekAction(){
 const r=await run(()=>traps.dismissFirstWeek());
 if(r.ok)revalidatePath('/');
 return r;
}
export async function replayOnboardingAction(){
 const r=await run(()=>traps.replayOnboarding());
 if(r.ok){
  revalidatePath('/');
  revalidatePath('/traps');
  revalidatePath('/progress');
  revalidatePath('/log');
  revalidatePath('/settings');
 }
 return r;
}
export async function saveExamSetupAction(input:{exam:ExamKey;targetSitting:string|null;dailyMinutes:number;focusSubjects?:string[]|null}){
 if(!input||!['neetpg','inicet'].includes(input.exam))
  return {ok:false,message:'Choose NEET-PG or INI-CET.'} as const;
 if(!Number.isInteger(input.dailyMinutes)||input.dailyMinutes<15||input.dailyMinutes>360)
  return {ok:false,message:'Choose a daily study budget between 15 and 360 minutes.'} as const;
 if(input.targetSitting!==null&&(typeof input.targetSitting!=='string'||!isValidSittingDate(input.targetSitting)))
  return {ok:false,message:'Pick a date from this month to two years ahead.'} as const;
 let cleanFocus:string[]|null|undefined=undefined;
 if(input.focusSubjects!==undefined){
  const checked=normalizeFocusSubjects(input.focusSubjects);
  if(!checked.ok)return {ok:false,message:checked.message} as const;
  cleanFocus=checked.subjects;
 }
 const r=await run(async()=>{
  const saved=await traps.saveOnboardingPaper(input.exam,input.targetSitting,input.dailyMinutes,cleanFocus);
  if(!saved)return null;
  const finished=await traps.finishOnboarding('complete');
  return finished??saved;
 });
 if(r.ok){
  revalidatePath('/');
  revalidatePath('/practice');
  revalidatePath('/progress');
  revalidatePath('/settings');
  revalidatePath('/onboarding');
 }
 return r;
}
export async function dismissExamSetupAction(){
 const r=await run(()=>traps.finishOnboarding('skip'));
 if(r.ok){
  revalidatePath('/');
  revalidatePath('/onboarding');
 }
 return r;
}
export async function setExamTrackAction(exam:ExamKey){
 if(exam!=='neetpg'&&exam!=='inicet')
  return {ok:false,message:'Choose NEET-PG or INI-CET.'} as const;
 const r=await run(async()=>{
  const current=(await traps.studyProfile())??(await traps.studentPrefs());
  const saved=await traps.setPrefs({
   exam,
   showMarks:current?.showMarks??false,
   reminder:current?.reminder??null,
   reminderTz:current?.reminderTz,
   reminderEnabled:current?.reminderEnabled,
   reminderChannel:current?.reminderChannel,
  });
  return saved?exam:null;
 });
 if(r.ok){
  revalidatePath('/');
  revalidatePath('/progress');
  revalidatePath('/settings');
  revalidatePath('/practice');
  revalidatePath('/mock');
 }
 return r;
}

export async function listFlashcardDecksAction(){
 return run(()=>traps.listFlashcardDecks());
}
export async function createFlashcardDeckAction(name:string){
 const checked=validateDeckName(typeof name==='string'?name:'');
 if(!checked.ok)return {ok:false,message:checked.message} as const;
 const r=await run(()=>traps.createFlashcardDeck(checked.name));
 if(r.ok)revalidatePath('/bank');
 return r;
}
export async function renameFlashcardDeckAction(deckId:string,name:string){
 if(typeof deckId!=='string'||!uuid.test(deckId))
  return {ok:false,message:'Invalid deck.'} as const;
 const checked=validateDeckName(typeof name==='string'?name:'');
 if(!checked.ok)return {ok:false,message:checked.message} as const;
 const r=await run(()=>traps.renameFlashcardDeck(deckId,checked.name));
 if(r.ok)revalidatePath('/bank');
 return r;
}
export async function deleteFlashcardDeckAction(deckId:string){
 if(typeof deckId!=='string'||!uuid.test(deckId))
  return {ok:false,message:'Invalid deck.'} as const;
 const r=await run(()=>traps.deleteFlashcardDeck(deckId));
 if(r.ok)revalidatePath('/bank');
 return r;
}
export async function createFlashcardAction(input:{
 deckId?:string|null;
 deckName?:string|null;
 cardType:FlashcardType;
 front:string;
 back?:string;
 sourceItemId?:string|null;
 sourceSubject?:string|null;
 sourceTitle?:string|null;
}){
 if(!input||(input.cardType!=='basic'&&input.cardType!=='cloze'))
  return {ok:false,message:'Choose Basic or Cloze card type.'} as const;
 if(input.deckId!==undefined&&input.deckId!==null&&(typeof input.deckId!=='string'||!uuid.test(input.deckId)))
  return {ok:false,message:'Invalid deck.'} as const;
 if(!input.deckId){
  const deckChecked=validateDeckName(typeof input.deckName==='string'?input.deckName:'General');
  if(!deckChecked.ok)return {ok:false,message:deckChecked.message} as const;
 }
 const fields=validateFlashcardFields(
  input.cardType,
  typeof input.front==='string'?input.front:'',
  typeof input.back==='string'?input.back:'',
 );
 if(!fields.ok)return {ok:false,message:fields.message} as const;
 const sourceItemId=typeof input.sourceItemId==='string'&&uuid.test(input.sourceItemId)?input.sourceItemId:null;
 const r=await run(()=>traps.createFlashcard({
  deckId:input.deckId??null,
  deckName:typeof input.deckName==='string'?input.deckName.trim():null,
  cardType:input.cardType,
  front:fields.front,
  back:fields.back,
  sourceItemId,
  sourceSubject:typeof input.sourceSubject==='string'?input.sourceSubject.trim().slice(0,80):null,
  sourceTitle:typeof input.sourceTitle==='string'?input.sourceTitle.trim().slice(0,160):null,
 }));
 if(r.ok)revalidatePath('/bank');
 return r;
}
export async function updateFlashcardAction(input:{
 cardId:string;
 deckId:string;
 cardType:FlashcardType;
 front:string;
 back?:string;
}){
 if(!input||typeof input.cardId!=='string'||!uuid.test(input.cardId)||typeof input.deckId!=='string'||!uuid.test(input.deckId))
  return {ok:false,message:'Invalid flashcard or deck.'} as const;
 if(input.cardType!=='basic'&&input.cardType!=='cloze')
  return {ok:false,message:'Choose Basic or Cloze card type.'} as const;
 const fields=validateFlashcardFields(
  input.cardType,
  typeof input.front==='string'?input.front:'',
  typeof input.back==='string'?input.back:'',
 );
 if(!fields.ok)return {ok:false,message:fields.message} as const;
 const r=await run(()=>traps.updateFlashcard({
  cardId:input.cardId,
  deckId:input.deckId,
  cardType:input.cardType,
  front:fields.front,
  back:fields.back,
 }));
 if(r.ok)revalidatePath('/bank');
 return r;
}
export async function deleteFlashcardAction(cardId:string){
 if(typeof cardId!=='string'||!uuid.test(cardId))
  return {ok:false,message:'Invalid flashcard.'} as const;
 const r=await run(()=>traps.deleteFlashcard(cardId));
 if(r.ok)revalidatePath('/bank');
 return r;
}
export async function listFlashcardsAction(input:{
 deckId?:string|null;
 query?:string|null;
 dueOnly?:boolean;
 limit?:number;
 offset?:number;
}={}){
 const deckId=input?.deckId&&typeof input.deckId==='string'&&uuid.test(input.deckId)?input.deckId:null;
 const query=typeof input?.query==='string'?input.query.trim().slice(0,120)||null:null;
 const limit=Number.isInteger(input?.limit)?Math.max(1,Math.min(200,input.limit as number)):100;
 const offset=Number.isInteger(input?.offset)?Math.max(0,input.offset as number):0;
 return run(()=>traps.listFlashcards({deckId,query,dueOnly:Boolean(input?.dueOnly),limit,offset}));
}
export async function reviewFlashcardAction(cardId:string,rating:FlashcardRating){
 if(typeof cardId!=='string'||!uuid.test(cardId))
  return {ok:false,message:'Invalid flashcard.'} as const;
 if(rating!=='again'&&rating!=='unsure'&&rating!=='sure')
  return {ok:false,message:'Choose Again, Unsure, or Sure.'} as const;
 const r=await run(()=>traps.reviewFlashcard(cardId,rating));
 if(r.ok)revalidatePath('/bank');
 return r;
}
