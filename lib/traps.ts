import 'server-only';
import {cache} from 'react';
import {asVerified,asVerifiedOnce,authConfig,errorCode,type RuntimeTiming} from './session';

// Typed wrappers over the traps.* RPCs. Identity always comes from the server
// session (asVerified sets request.jwt.claims); nothing here trusts the client.

export type Role='student'|'reviewer'|'lead_reviewer'|'admin'|'agent_service'|null;
export const SUBJECTS=['Anatomy','Physiology','Biochemistry','Pathology','Microbiology','Pharmacology','Forensic Medicine','Community Medicine','ENT','Ophthalmology','Medicine','Surgery','Obstetrics & Gynaecology','Pediatrics','Orthopaedics','Dermatology','Psychiatry','Anaesthesia','Radiology'] as const;
export type Subject=typeof SUBJECTS[number];

export type Receipt={gtId:string;name:string;platform:string;takenOn:string;traps:number;notListed:number;disputed:number;
 bySubject:{subject:string;count:number}[];repeats:{conceptId:string;title:string;timesLogged:number}[];
 rate:number|null;previousRate:number|null;tomorrow:number;
 readyNow:number;later:number;waiting:number;cleared:number;disputedOnly:number};
export type ConceptRow={conceptId:string;title:string;subject:string;timesLogged:number;firstLoggedAt:string;clearedAt:string|null;studyable:boolean;sureCorrect:number};
export type GtRow={gtId:string;name:string;takenOn:string;traps:number;rate:number|null};
export type Prefs={exam:'neetpg'|'inicet';showMarks:boolean;reminder:string|null};
export type Overview={concepts:ConceptRow[];gts:GtRow[];prefs:Prefs|null};
export type StudyCard={conceptId:string;title:string;subject:string;card:{core:string;trap:string;itemId?:string;reviewBasis?:'ai'|'clinician'|null};mode:'practice'|'retest';
 itemId:string;versionId:string;selectionKind:'single'|'multiple';reviewedAt:string|null;stem:string;options:string[];askConfidence:boolean;queueRemaining:number;reviewBasis:'ai'|'clinician'|null};
export type Graded={correct:boolean;versionId:string;answerIndex:number|null;answerIndices:number[];dueOn:string|null;
 options:{text:string;rationale:string}[];cleared:boolean;conceptId:string;sources:{label:string;url:string}[]};
export type HuntItem={itemId:string;versionId:string;selectionKind:'single'|'multiple';reviewedAt:string|null;conceptId:string;title:string;stem:string;options:string[];reviewBasis:'ai'|'clinician'|null};
export type Mode='practice'|'retest'|'hunt'|'daily'|'diagnostic'|'recheck';
/** A question before it is answered: no key, no rationales. */
export type QuizItem=HuntItem&{subject:string|null};
export type Daily={items:QuizItem[];due:number;fresh:number;doneToday:number;size:number;extra:boolean};
export type Diagnostic={kind:'baseline'|'recheck';total:number;answeredBefore:number;items:QuizItem[]};
export type SubjectScore={subject:string;answered:number;correct:number};
export type DiagnosticResult={startedAt:string;finishedAt:string|null;total:number;answered:number;correct:number;bySubject:SubjectScore[]};
export type DiagnosticComparison={matched:number;baselineCorrect:number;recheckCorrect:number;excluded:number};
export type DiagnosticSummary={result:DiagnosticResult|null;comparison:DiagnosticComparison|null};
export type Progress={streak:number;answered:number;answeredToday:number;dailyDoneToday:number;dueToday:number;dailySize:number;
 subjects:SubjectScore[];retention:{answered:number;correct:number};baseline:DiagnosticResult|null;recheck:DiagnosticResult|null;comparison:DiagnosticComparison|null;recheckOpensOn:string|null;recheckOpensAt:string|null;recheckOpen:boolean};

export type MissReason='didnt_know'|'mixed_up'|'misread'|'trap';
export type RegisterRow={subject:string;total:number;unseen:number;slipping:number;solid:number;holding:number};
export type Home={today:string;dueNow:number;forecast:{day:string;count:number}[];register:RegisterRow[];
 paper:{correct:boolean;sure:boolean;missReason:MissReason|null;chosen:number;key:number|null;options:number;selectedIndices?:number[];answerIndices?:number[]}[];
 blindSpots:{count:number;subjects:{subject:string;count:number}[]};missReasons:Partial<Record<MissReason,number>>};

/** Whether private runtime configuration exists at all. */
export const configured=()=>Boolean(authConfig());

async function rpc<T>(sql:string,args:unknown[]=[],timing:RuntimeTiming='rpc'):Promise<T|null>{
 if(!args.length){const r=await asVerifiedOnce<{r:T}>(sql,timing);return r&&((r.rows[0]?.r??null) as T);}
 return asVerified(async c=>{
  const {rows}=await c.query(sql,args);
  return (rows[0]?.r??null) as T;
 },timing);
}

// For calls that return nothing: true once the statement ran, null when there is no verified session,
// so a caller can never report a write that did not happen.
async function exec(sql:string,args:unknown[]=[],timing:RuntimeTiming='rpc'):Promise<true|null>{
 if(!args.length)return (await asVerifiedOnce(sql,timing))&&true;
 return asVerified(async c=>{await c.query(sql,args);return true as const;},timing);
}
// Like rpc, but wraps the value so "no session" (null) is distinct from a null result.
async function rpcBox<T>(sql:string,args:unknown[]=[],timing:RuntimeTiming='rpc'):Promise<{value:T|null}|null>{
 if(!args.length){const r=await asVerifiedOnce<{r:T}>(sql,timing);return r&&{value:(r.rows[0]?.r??null) as T|null};}
 return asVerified(async c=>({value:((await c.query(sql,args)).rows[0]?.r??null) as T|null}),timing);
}

// Memoised per request: student layouts and pages both check the role.
export const myRole=cache(async():Promise<Role|undefined>=>{
 // undefined = signed out; null = signed in but not a member.
 const r=await asVerifiedOnce<{r:Role}>('select traps.whoami() as r');
 return r===null?undefined:((r.rows[0]?.r??null) as Role);
});
export const overview=()=>rpc<Overview>('select traps.overview() as r');
export const receipt=(gt:string)=>rpc<Receipt>('select traps.receipt($1::uuid) as r',[gt]);
export const nextCard=()=>rpcBox<StudyCard>('select traps.next_card() as r');
export const weakestSubject=()=>rpc<string|null>('select traps.weakest_subject() as r');
export const hunt=(subject:string,limit=5)=>rpc<HuntItem[]>('select traps.hunt($1,$2) as r',[subject,limit]);
export const daily=()=>rpc<Daily>('select traps.daily() as r',[],'daily');
/** An explicit extra set after today's paper: up to daily_size more questions not answered today. */
export const dailyExtra=()=>rpc<Daily>('select traps.daily_set(true) as r',[],'daily');
export const startDiagnostic=(kind:'baseline'|'recheck')=>rpc<Diagnostic>('select traps.start_diagnostic($1) as r',[kind]);
export const diagnosticSummary=(kind:'baseline'|'recheck')=>rpc<DiagnosticSummary>('select traps.diagnostic_summary($1) as r',[kind]);
export const progress=()=>rpc<Progress>('select traps.progress() as r',[],'progress');
export const home=()=>rpc<Home>('select traps.home() as r',[],'home');
export const blindSpots=(limit=20)=>rpc<QuizItem[]>('select traps.blind_spots($1) as r',[limit]);
export const tagMiss=(itemId:string,reason:MissReason)=>exec('select traps.tag_miss($1::uuid,$2) as r',[itemId,reason]);
export type BankSubject={subject:string;total:number;answered:number;correct:number;wrong:number;concepts:number};
export type BankConcept={conceptId:string;title:string;total:number;answered:number;correct:number;wrong:number};
export type BankFilter='unseen'|'wrong'|'all';
export const bankSubjects=()=>rpc<BankSubject[]>('select traps.bank_subjects() as r');
export const bankConcepts=(subject:string)=>rpc<BankConcept[]>('select traps.bank_concepts($1) as r',[subject]);
export const bankSet=(subject:string|null,concept:string|null,filter:BankFilter)=>rpc<QuizItem[]>('select traps.bank_set($1,$2,$3) as r',[subject,concept,filter]);
export type ActivityDay={day:string;answered:number;correct:number};
// Answers per day, last `days` days (India time). Null if the database does not have traps.activity yet.
export async function activity(days=14):Promise<ActivityDay[]|null>{
 try{return await rpc<ActivityDay[]>('select traps.activity($1) as r',[days]);}
 catch(e){if(errorCode(e)==='42883')return null;throw e;}
}
export const exportMyData=()=>rpc<unknown>('select traps.export_my_data() as r');

// requestKey: made once per student action and reused on retries; the database saves each key once.
export async function logGt(input:{platform:string;name:string;takenOn:string;nextOn:string|null;answered:number|null;flagged:number|null;requestKey:string|null}){
 return rpc<string>('select traps.log_gt($1,$2,$3::date,$4::date,$5,$6,$7::uuid) as r',[input.platform,input.name,input.takenOn,input.nextOn,input.answered,input.flagged,input.requestKey]);
}
export async function addEntry(input:{gtId:string;conceptId:string|null;notListedSubject:string|null;questionNo:string|null;keyDisputed:boolean;requestKey:string|null}){
 return rpc<string>('select traps.add_entry($1::uuid,$2,$3,$4,$5,$6::uuid) as r',[input.gtId,input.conceptId,input.notListedSubject,input.questionNo,input.keyDisputed,input.requestKey]);
}
export const removeEntry=(id:string)=>exec('select traps.remove_entry($1::uuid) as r',[id]);
export async function answer(input:{itemId:string;versionId:string;selectedIndices:number[];confidence:'sure'|'unsure'|'guess'|null;mode:Mode;requestKey:string|null}){
 const graded=await rpc<Graded>('select traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid) as r',
  [input.itemId,input.versionId,input.selectedIndices,input.confidence,input.mode,input.requestKey],'answer');
 if(!graded)return null;
 // The immutable release carries optional references. Show only plain HTTPS references, post-grade.
 const sources=graded.sources.flatMap(s=>{
  try{
   if(typeof s.url!=='string'||s.url.length>1000)return [];
   const u=new URL(s.url);
   if(u.protocol!=='https:'||u.username||u.password||!u.hostname)return [];
   return [{url:u.href,label:(typeof s.label==='string'?s.label.trim().slice(0,160):'')||u.hostname}];
  }catch{return [];}
 });
 return {...graded,sources};
}
export const setPrefs=(p:Prefs)=>exec('select traps.set_prefs($1,$2,$3) as r',[p.exam,p.showMarks,p.reminder]);
export const deleteMyData=()=>exec('select traps.delete_my_data() as r');

// Onboarding state & tips RPCs (gracefully return null if migration not yet applied).
export async function onboardingState():Promise<import('./onboarding').OnboardingState|null>{
 try{return await rpc<import('./onboarding').OnboardingState>('select traps.onboarding_state() as r');}
 catch(e){if(errorCode(e)==='42883')return null;throw e;}
}
export const saveOnboardingPaper=(exam:'neetpg'|'inicet',targetSitting:string|null)=>
 rpc<import('./onboarding').OnboardingState>('select traps.save_onboarding_paper($1,$2::date) as r',[exam,targetSitting]);
export const finishOnboarding=(intent:'complete'|'skip')=>
 rpc<import('./onboarding').OnboardingState>('select traps.finish_onboarding($1) as r',[intent]);
export const markTipSeen=(tipId:'traps'|'progress'|'log')=>
 exec('select traps.mark_tip_seen($1) as r',[tipId]);
export const muteTips=()=>exec('select traps.mute_tips() as r');
export const dismissFirstWeek=()=>exec('select traps.dismiss_first_week() as r');
export const replayOnboarding=()=>exec('select traps.replay_onboarding() as r');

export {errorCode};

/** Guard for student pages: layouts and pages render in parallel, so each page checks too. */
export async function requireStudent(){
 const {redirect}=await import('next/navigation');
 if(await myRole().catch(()=>undefined)!=='student')redirect('/');
}
