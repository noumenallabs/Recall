import 'server-only';
import {cache} from 'react';
import {asVerified,asVerifiedOnce,asVerifiedOnceBatch,asVerifiedPipelined,asVerifiedPipelinedBatch,authConfig,errorCode,verifiedSession,type RuntimeTiming} from './session';
import type {BankDifficulty,BankSource,DueDaysWindow,SetSize} from './paged-run';
import type {BookmarkTag,BookmarkTagSummary} from './bookmark-tags';
import type {CustomRun,CustomRunStatus} from './custom-runs';
import type {TextSizePref,ThemePref} from './reading-prefs';
import type {MockPracticeScope} from './mock-practice-scope';
import type {AnkiBookmarkTagOption,AnkiExportItem,AnkiExportPool,AnkiPoolCounts} from './anki-export';
import type {QuestionHighlights} from './question-tools';
import type {
 CreateFlashcardResult,
 FlashcardDeck,
 FlashcardDeckExport,
 FlashcardDecksSummary,
 FlashcardItem,
 FlashcardListResult,
 FlashcardRating,
 FlashcardType,
 ReviewFlashcardResult,
} from './flashcards';

export type {
 AnkiBookmarkTagOption,
 AnkiExportItem,
 AnkiExportPool,
 AnkiPoolCounts,
 BookmarkTag,
 BookmarkTagSummary,
 CreateFlashcardResult,
 FlashcardDeck,
 FlashcardDeckExport,
 FlashcardDecksSummary,
 FlashcardItem,
 FlashcardListResult,
 FlashcardRating,
 FlashcardType,
 MockPracticeScope,
 QuestionHighlights,
 ReviewFlashcardResult,
 TextSizePref,
 ThemePref,
};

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
export type ReminderChannel='email'|'push';
export type LeechAction='warn'|'suspend'|'off';
export type NewReviewMix='due_first'|'new_first'|'interleave';
export type ReviewSortOrder='due_date'|'shortest_interval'|'most_lapsed'|'most_overdue';
export type LeechNotice={status:'warned'|'suspended';lapses:number;threshold:number};
export type Prefs={exam:'neetpg'|'inicet';showMarks:boolean;reminder:string|null;reminderTz?:string;reminderEnabled?:boolean;reminderChannel?:ReminderChannel;theme?:ThemePref;textSize?:TextSizePref;
 dailyNewCap?:number|null;dailyReviewCap?:number|null;desiredRetention?:number;leechThreshold?:number;leechAction?:LeechAction;focusSubjects?:Subject[]|null;newReviewMix?:NewReviewMix;reviewSortOrder?:ReviewSortOrder};
export type StudyProfile={exam:'neetpg'|'inicet';showMarks:boolean;reminder:string|null;theme?:ThemePref;textSize?:TextSizePref;targetSitting:string|null;dailyMinutes:number;weeklySchedule?:number[]|null;reminderTz:string;reminderEnabled:boolean;reminderChannel:ReminderChannel;hasPushSubscription:boolean;dailyTarget:number;reviewTarget:number;newTarget:number;missedDays:number;
 dailyNewCap?:number|null;dailyReviewCap?:number|null;desiredRetention?:number;leechThreshold?:number;leechAction?:LeechAction;focusSubjects?:Subject[]|null;newReviewMix?:NewReviewMix;reviewSortOrder?:ReviewSortOrder};
export type SavedPlanner={targetSitting:string|null;dailyMinutes:number;weeklySchedule?:number[]|null;dailyTarget:number;missedDays:number};
export type LatestGtSummary={gtId:string;name:string;traps:number};
export type TodayTrapSummary={studyableTraps:number;latestGt:LatestGtSummary|null};
export type SettingsCounts={conceptCount:number;pausedCount:number;ankiPools?:AnkiPoolCounts;bookmarkTags?:AnkiBookmarkTagOption[];untaggedSavedCount?:number};
export type Overview={concepts:ConceptRow[];gts:GtRow[];prefs:Prefs|null};
export type StudyCard={conceptId:string;title:string;subject:string;card:{core:string;trap:string;itemId?:string;reviewBasis?:'ai'|'clinician'|null};mode:'practice'|'retest';
 itemId:string;versionId:string;selectionKind:'single'|'multiple';reviewedAt:string|null;stem:string;options:string[];askConfidence:boolean;queueRemaining:number;reviewBasis:'ai'|'clinician'|null;highlights?:QuestionHighlights|null};
export type SourceLink={label:string;url:string};
export type OptionShareData={attempts:number;correctPct:number;shares:{optionIndex:number;picks:number;pct:number}[]};
export type StemFinding={start:number;end:number};
export type ConceptSummary={title?:string|null;core:string;trap:string};
export type Graded={correct:boolean;versionId:string;answerIndex:number|null;answerIndices:number[];dueOn:string|null;
 options:{text:string;rationale:string}[];cleared:boolean;conceptId:string;conceptSummary?:ConceptSummary|null;sources:SourceLink[];
 optionShares?:OptionShareData|null;findings?:StemFinding[];leech?:LeechNotice|null;saved?:boolean;note?:string|null;tags?:string[];
 highlights?:QuestionHighlights|null;flashcardCount?:number;
 contrastCard?:ContrastCard|null;customRunUpdated?:boolean};
export type AnswerCustomRunInput={runId:string;resumeHash?:string|null;resumeItemId?:string|null};
export type AnswerBatchInput={itemId:string;versionId:string;selectedIndices:number[];confidence:'sure'|'unsure'|'guess'|null;mode:Mode;requestKey:string|null;elapsedMs?:number|null};
export type AnswerBatchItemResult=
 |{requestKey:string|null;ok:true;correct:boolean;dueOn:string|null}
 |{requestKey:string|null;ok:false;versionChanged?:boolean;skippable?:boolean;stop?:boolean;error?:string};
export type AddEntriesBatchReviewMeta={due?:number|null;intervalDays?:number|null;reps?:number|null;lapses?:number|null};
export type AddEntriesBatchInput={conceptId:string|null;notListedSubject:string|null;questionNo:string|null;keyDisputed:boolean;requestKey:string|null;backText?:string|null;reviewMeta?:AddEntriesBatchReviewMeta|null};
export type AddEntriesBatchItemResult=
 |{requestKey:string|null;ok:true;id:string}
 |{requestKey:string|null;ok:false;error:string};
export type HuntItem={itemId:string;versionId:string;selectionKind:'single'|'multiple';reviewedAt:string|null;conceptId:string;title:string;stem:string;options:string[];reviewBasis:'ai'|'clinician'|null;highlights?:QuestionHighlights|null};
export type Mode='practice'|'retest'|'hunt'|'daily'|'diagnostic'|'recheck'|'cram';
/** A question before it is answered: no key, no rationales. */
export type QuizItem=HuntItem&{subject:string|null;intervalPreview?:IntervalPreview|null};
export type DailyEmptyReason='daily_target_done'|'cap_reached'|'no_items_available'|'rest_day';
export type Daily={items:QuizItem[];due:number;fresh:number;doneToday:number;doneReviewsToday?:number;doneNewToday?:number;size:number;extra:boolean;emptyReason?:DailyEmptyReason|null;focusShortfall?:boolean};
export type Diagnostic={kind:'baseline'|'recheck';total:number;answeredBefore:number;items:QuizItem[]};
export type SubjectScore={subject:string;answered:number;correct:number};
export type ConfidenceCounts={right:number;wrong:number};
export type DiagnosticByConfidence={sure:ConfidenceCounts;unsure:ConfidenceCounts;guess:ConfidenceCounts};
export type DiagnosticResult={startedAt:string;finishedAt:string|null;total:number;answered:number;correct:number;bySubject:SubjectScore[];byConfidence?:DiagnosticByConfidence};
export type ComparisonConfidencePair={total:number;baselineRight:number;recheckRight:number};
export type DiagnosticComparison={matched:number;baselineCorrect:number;recheckCorrect:number;excluded:number;
 byConfidence?:{sure:ComparisonConfidencePair;unsure:ComparisonConfidencePair;guess:ComparisonConfidencePair};
 sureDropped?:{itemId:string;conceptId:string;title:string}[]};
export type DiagnosticSummary={result:DiagnosticResult|null;comparison:DiagnosticComparison|null};
export type PacingBucket={count:number;correct:number;wrong:number};
export type SubjectPacingRow={subject:string;measuredCount:number;avgSec:number;overtimeCount:number;rushedWrongCount:number};
export type ProgressPacing={targetSec:number;measuredCount:number;avgSecPerQuestion:number|null;
 buckets:{rushed:PacingBucket;onPace:PacingBucket;overtime:PacingBucket};
 bySubject:SubjectPacingRow[]};
export type HomeBaselineSummary={finishedAt:string|null;total:number;answered:number};
export type HomeProgress={dailySize:number;answered:number;recheckOpen:boolean;baseline:HomeBaselineSummary|null;isRestDay?:boolean};
export type AnswerChangeKind='right_to_wrong'|'wrong_to_right'|'wrong_to_wrong';
export type ProgressAnswerChangesSummary={mocksTracked:number;trackedCount:number;totalChanged:number;
 rightToWrong:number;wrongToRight:number;wrongToWrong:number;netMarks:number};
export type Progress={streak:number;answered:number;answeredToday:number;dailyDoneToday:number;dueToday:number;dailySize:number;missedDays?:number;
 subjects:SubjectScore[];retention:{answered:number;correct:number};pacing?:ProgressPacing|null;answerChanges?:ProgressAnswerChangesSummary|null;baseline:DiagnosticResult|null;recheck:DiagnosticResult|null;comparison:DiagnosticComparison|null;recheckOpensOn:string|null;recheckOpensAt:string|null;recheckOpen:boolean};

export type MissReason='didnt_know'|'mixed_up'|'misread'|'trap';
export type RegisterRow={subject:string;total:number;unseen:number;slipping:number;solid:number;holding:number};
export type ProgressHome={today:string;dueNow:number;register:RegisterRow[];
 blindSpots:{count:number;subjects:{subject:string;count:number}[]};missReasons:Partial<Record<MissReason,number>>};
export type Home=ProgressHome&{forecast:{day:string;count:number}[];
 paper:{correct:boolean;sure:boolean;missReason:MissReason|null;chosen:number;key:number|null;options:number;selectedIndices?:number[];answerIndices?:number[]}[]};

// Missing Pieces types (Phases 1-4)
export type IntervalPreview={sure:number;unsure:number;guess:number;wrong:number;sameDay:boolean};
export type CardScheduleSnapshot={intervalDays:number;dueOn:string;reps:number;lapses:number;lastAt:string};
export type CardAttemptRow={createdAt:string;correct:boolean;confidence:'sure'|'unsure'|'guess'|null;mode:Mode};
export type CardHistory={itemId:string;today:string;schedule:CardScheduleSnapshot|null;attempts:CardAttemptRow[]};
export type UndoResult={undone:boolean;itemId:string;conceptId:string;mode:Mode};
export type BuryResult={itemId:string;buriedUntil:string|null};
export type SuspendResult={itemId:string;suspended:boolean};
export type SuspendedItemRow={itemId:string;conceptId:string;title:string;subject:string|null;stemPreview:string;suspendedAt:string;suspendReason?:'manual'|'leech';lapses?:number};
export type QueueName='slipping'|'recent_mistakes'|'confident_misses';
export type QueueCounts={slipping:number;recentMistakes:number;confidentMisses:number};
export type ConceptClearance={conceptId:string;title:string;subject:string;episodeStart:string|null;
 sureCorrect:{itemId:string;at:string}[];clearedAt:string|null;nextEligibleOn:string|null;
 attempts:{itemId:string;answeredAt:string;confidence:'sure'|'unsure'|'guess'|null;correct:boolean;mode:Mode;missReason:MissReason|null}[];
 missReasons:Partial<Record<MissReason,number>>;answeredToday:boolean};
export type {BankSource,BankDifficulty,DueDaysWindow,SetSize,CustomRun,CustomRunStatus};
export type BankSourceCounts=Record<BankSource,number>;
export type PagedQuizItem=QuizItem&{posHash:string};
export type BankPage={seed:string;items:PagedQuizItem[];remainingFromPosition:number;nextCursor:string|null;hasMore:boolean;heldInScope:number};
export type ReadinessBand='ready'|'close'|'weak'|'insufficient';
export type SubjectReadinessRow={subject:string;total:number;studied:number;dueNow:number;projectedRecall:number|null;band:ReadinessBand};
export type QuestionIssueStatus='received'|'in_review'|'fixed'|'no_change';
export type QuestionIssueRow={id:string;itemId:string;versionId:string;kind:string;status:QuestionIssueStatus;note:string|null;
 createdAt:string;resolvedAt:string|null;resolutionNote:string|null;fixedVersionId:string|null;reviewerRole:string|null;
 stemPreview:string;conceptTitle:string|null;subject:string|null};
export type BugReportRow={id:string;category:'sync_offline'|'account_access'|'ui_bug'|'other';description:string;
 status:QuestionIssueStatus;context:{route?:string;examMode?:'neetpg'|'inicet';appVersion?:string;online?:boolean;digest?:string};
 createdAt:string;resolvedAt:string|null;resolutionNote:string|null};
export type ContrastCardSummary={cardId:string;titleA:string;titleB:string;subject:string|null;
 rows:{feature:string;a:string;b:string}[];tell:string;reviewBasis:'ai'|'clinician'|null};
export type ContrastCard=ContrastCardSummary&{versionId:string;conceptA:string;conceptB:string;
 sources:{label:string;url:string}[]};
export type MockProfileId='neet-pg'|'ini-cet';
export type CustomMockConfig={subjects:string[]|null;concepts?:string[]|null;subjectSummary:string;sources:BankSource[];difficulty:BankDifficulty;savedTags?:string[]|null;requestedCount:number;durationMinutes:number|null};
export type StartCustomBlockInput={profile:MockProfileId;subjects:string[]|null;concepts?:string[]|null;sources:BankSource[];difficulty:BankDifficulty;savedTags?:string[]|null;count:number;durationMinutes:number|null};
export type ServerMockSection={index:number;label:string;startIndex:number;endIndex:number;durationSeconds?:number|null;
 startedAt?:string|null;deadlineAt?:string|null;locked?:boolean;lockedAt?:string|null};
export type ServerMockItem={itemIndex:number;itemId:string;versionId:string;subject:string|null;selectionKind:'single'|'multiple';
 stem:string;options:string[];selectedIndices:number[];initialSelectedIndices?:number[]|null;changeCount?:number;confidence:'sure'|'unsure'|'guess'|null;marked:boolean;visited:boolean;elapsedMs?:number|null};
export type ServerMockSession={sessionId:string;profileId:MockProfileId;startedAt:string;deadlineAt:string|null;serverNow:string;
 pausedAt?:string|null;pausedRemainingMs?:number|null;
 totalItems:number;activeSectionIndex:number;lastVisitedIndex?:number;sections:ServerMockSection[];items:ServerMockItem[];
 customBlock?:CustomMockConfig|null};
export type DiscardMockResult={discarded:boolean;sessionId:string|null};
export type MockConfidenceStat={right:number;wrong:number;marks:number};
export type MockSectionTiming={index:number;label:string;totalItems:number;answered:number;measuredCount:number;
 elapsedMs:number|null;allottedSeconds:number|null;avgSecPerQuestion:number|null;overtimeCount:number;rushedWrongCount:number};
export type MockTimingSummary={measuredCount:number;totalElapsedMs:number|null;avgSecPerQuestion:number|null;
 targetSecPerQuestion:number;overtimeCount:number;rushedWrongCount:number;bySection:MockSectionTiming[]};
export type MockAnswerChangesSummary={trackedCount:number;totalChanged:number;rightToWrong:number;wrongToRight:number;
 wrongToWrong:number;rightToWrongMarks:number;wrongToRightMarks:number;netMarks:number};
export type ServerMockResult={sessionId:string;profileId:MockProfileId;submittedAt:string;totalItems:number;answered:number;
 correct:number;wrong:number;skipped:number;score:number;maxScore:number;markCorrect:number;markWrong:number;
 timing?:MockTimingSummary|null;
 answerChanges?:MockAnswerChangesSummary|null;
 byConfidence:{sure:MockConfidenceStat;unsure:MockConfidenceStat;guess:MockConfidenceStat;unmarked:MockConfidenceStat};
 confidentMisses:{count:number;marksLost:number;items:{itemId:string;conceptId:string;title:string;subject:string}[]};
 guessAccuracy:{answered:number;correct:number;rate:number|null;breakEvenRate:number};
 recurringTopics:{conceptId:string;title:string;subject:string;mocksMissed:number}[];
 bySubject:{subject:string;total:number;correct:number;wrong:number;skipped:number;measuredCount?:number;avgSecPerQuestion?:number|null;overtimeCount?:number}[];
 customBlock?:CustomMockConfig|null};
export type RecentMockRow={sessionId:string;profileId:MockProfileId;startedAt:string;submittedAt:string;
 score:number;maxScore:number;correct:number;wrong:number;skipped:number;totalItems:number;
 customBlock?:CustomMockConfig|null};

/** Whether private runtime configuration exists at all. */
export const configured=()=>Boolean(authConfig());

async function rpc<T>(sql:string,args:unknown[]=[],timing:RuntimeTiming='rpc'):Promise<T|null>{
 if(!args.length){const r=await asVerifiedOnce<{r:T}>(sql,timing);return r&&((r.rows[0]?.r??null) as T);}
 const r=await asVerifiedPipelined<{r:T}>(sql,args,timing);
 return r&&((r.rows[0]?.r??null) as T);
}

async function exec(sql:string,args:unknown[]=[],timing:RuntimeTiming='rpc'):Promise<true|null>{
 if(!args.length)return (await asVerifiedOnce(sql,timing))&&true;
 return (await asVerifiedPipelined(sql,args,timing))&&true;
}
async function rpcBox<T>(sql:string,args:unknown[]=[],timing:RuntimeTiming='rpc'):Promise<{value:T|null}|null>{
 if(!args.length){const r=await asVerifiedOnce<{r:T}>(sql,timing);return r&&{value:(r.rows[0]?.r??null) as T|null};}
 const r=await asVerifiedPipelined<{r:T}>(sql,args,timing);
 return r&&{value:(r.rows[0]?.r??null) as T|null};
}
async function optionalRpc<T>(sql:string,args:unknown[]=[],timing:RuntimeTiming='rpc'):Promise<T|null>{
 try{return await rpc<T>(sql,args,timing);}
 catch(e){if(errorCode(e)==='42883')return null;throw e;}
}

export const myRole=cache(async():Promise<Role|undefined>=>{
 const session=await verifiedSession();
 if(!session)return undefined;
 if(session.role!==undefined)return session.role as Role;
 const r=await asVerifiedOnce<{r:Role}>('select traps.whoami() as r');
 return r===null?undefined:((r.rows[0]?.r??null) as Role);
});
export const overview=()=>rpc<Overview>('select traps.overview() as r');
export const studentPrefs=()=>optionalRpc<Prefs>('select traps.student_prefs() as r');
const todayTrapSummary=()=>optionalRpc<TodayTrapSummary>('select traps.today_trap_summary() as r');
const settingsCounts=()=>optionalRpc<SettingsCounts>('select traps.settings_counts() as r');
export const ankiExportItems=(opts?:{sources?:readonly AnkiExportPool[]|null;subjects?:readonly string[]|null;savedTags?:readonly string[]|null;limit?:number})=>
 optionalRpc<AnkiExportItem[]>(
  'select traps.anki_export_items($1::text[],$2::text[],$3::text[],$4::int) as r',
  [opts?.sources??null,opts?.subjects??null,opts?.savedTags??null,opts?.limit??2000],
 );
export const ankiExportCount=(opts?:{sources?:readonly AnkiExportPool[]|null;subjects?:readonly string[]|null;savedTags?:readonly string[]|null;limit?:number})=>
 optionalRpc<number>(
  'select traps.anki_export_count($1::text[],$2::text[],$3::text[],$4::int) as r',
  [opts?.sources??null,opts?.subjects??null,opts?.savedTags??null,opts?.limit??2000],
 );
export const receipt=(gt:string)=>rpc<Receipt>('select traps.receipt($1::uuid) as r',[gt]);
export const nextCard=()=>rpcBox<StudyCard>('select traps.next_card() as r');
export const hunt=(subject:string,limit=5)=>rpc<HuntItem[]>('select traps.hunt($1,$2) as r',[subject,limit]);
export const daily=()=>rpc<Daily>('select traps.daily() as r',[],'daily');
export const dailyExtra=()=>rpc<Daily>('select traps.daily_set(true) as r',[],'daily');
export const startDiagnostic=(kind:'baseline'|'recheck')=>rpc<Diagnostic>('select traps.start_diagnostic($1) as r',[kind]);
export const diagnosticSummary=(kind:'baseline'|'recheck')=>rpc<DiagnosticSummary>('select traps.diagnostic_summary($1) as r',[kind]);
export const progress=()=>rpc<Progress>('select traps.progress() as r',[],'progress');
export const home=()=>rpc<Home>('select traps.home() as r',[],'home');
export const tagMiss=(itemId:string,reason:MissReason)=>exec('select traps.tag_miss($1::uuid,$2) as r',[itemId,reason]);
export type BankSubject={subject:string;total:number;answered:number;correct:number;wrong:number;concepts:number};
export type BankConcept={conceptId:string;title:string;total:number;answered:number;correct:number;wrong:number};
export type BankQuestionMatch={itemId:string;conceptId:string;title:string;subject:string;stemPreview:string};
export type BankFilter='unseen'|'wrong'|'all';
export const bankSubjects=()=>rpc<BankSubject[]>('select traps.bank_subjects() as r');
export const bankConcepts=(subject:string)=>rpc<BankConcept[]>('select traps.bank_concepts($1) as r',[subject]);
export const searchBankQuestions=(query:string,limit=8)=>
 rpc<BankQuestionMatch[]>('select traps.search_bank_questions($1,$2) as r',[query,limit]);
export type ActivityDay={day:string;answered:number;correct:number};
async function activity(days=14):Promise<ActivityDay[]|null>{
 return optionalRpc<ActivityDay[]>('select traps.activity($1) as r',[days]);
}

// Phase 1 RPCs
export const previewIntervals=(itemId:string)=>optionalRpc<IntervalPreview>('select traps.preview_intervals($1::uuid) as r',[itemId]);
export const cardHistory=(itemId:string)=>optionalRpc<CardHistory>('select traps.card_history($1::uuid) as r',[itemId]);
export const undoLastAttempt=(itemId:string|null=null,mode:Mode|null=null)=>
 optionalRpc<UndoResult>('select traps.undo_last_attempt($1::uuid,$2) as r',[itemId,mode]);
export const buryItem=(itemId:string,mode:Mode='daily')=>
 optionalRpc<BuryResult>('select traps.bury_item($1::uuid,$2) as r',[itemId,mode]);
export const unburyItem=(itemId:string)=>
 optionalRpc<BuryResult>('select traps.unbury_item($1::uuid) as r',[itemId]);
export const suspendItem=(itemId:string,mode:Mode='daily')=>
 optionalRpc<SuspendResult>('select traps.suspend_item($1::uuid,$2) as r',[itemId,mode]);
export const unsuspendItem=(itemId:string)=>
 optionalRpc<SuspendResult>('select traps.unsuspend_item($1::uuid) as r',[itemId]);
export const suspendedItems=()=>optionalRpc<SuspendedItemRow[]>('select traps.suspended_items() as r');
const queueCounts=()=>optionalRpc<QueueCounts>('select traps.queue_counts() as r');
export const queueSet=(queue:QueueName,limit=10,subject:string|null=null)=>
 subject===null
  ?optionalRpc<QuizItem[]>('select traps.queue_set($1,$2) as r',[queue,limit])
  :optionalRpc<QuizItem[]>('select traps.queue_set($1,$2,$3) as r',[queue,limit,subject]);
export const conceptClearance=(conceptId:string)=>optionalRpc<ConceptClearance>('select traps.concept_clearance($1) as r',[conceptId]);

// Phase 2 RPCs
export const toggleSavedItem=(itemId:string)=>optionalRpc<{saved:boolean}>('select traps.toggle_saved_item($1::uuid) as r',[itemId]);
export type ToggleSavedItemTagResult={itemId:string;tagKey:string;attached:boolean;tags:string[]};
export const listBookmarkTags=(subjects:string[]|null=null,difficulty:BankDifficulty='any',concepts:string[]|null=null)=>
 optionalRpc<BookmarkTagSummary>('select traps.list_bookmark_tags($1::text[],$2,$3::text[]) as r',[
  subjects,
  difficulty,
  concepts&&concepts.length>0?concepts:null,
 ]);
export const getSavedItemTags=(itemIds:string[]|null=null)=>
 optionalRpc<Record<string,string[]>>('select traps.get_saved_item_tags($1::uuid[]) as r',[itemIds]);
export const createBookmarkTag=(label:string)=>
 optionalRpc<BookmarkTag>('select traps.create_bookmark_tag($1) as r',[label]);
export const renameBookmarkTag=(tagId:string,label:string)=>
 optionalRpc<BookmarkTag>('select traps.rename_bookmark_tag($1::uuid,$2) as r',[tagId,label]);
export const deleteBookmarkTag=(tagId:string)=>
 optionalRpc<boolean>('select traps.delete_bookmark_tag($1::uuid) as r',[tagId]);
export const toggleSavedItemTag=(itemId:string,tagKey:string)=>
 optionalRpc<ToggleSavedItemTagResult>('select traps.toggle_saved_item_tag($1::uuid,$2) as r',[itemId,tagKey]);
export const setSavedItemTags=(itemId:string,tags:string[])=>
 optionalRpc<{itemId:string;tags:string[]}>('select traps.set_saved_item_tags($1::uuid,$2::text[]) as r',[itemId,tags]);
export type QuestionNoteEntry={note:string;createdAt:string;updatedAt:string};
export type QuestionNoteListItem={itemId:string;conceptId:string;title:string;subject:string|null;stem:string;note:string;createdAt:string;updatedAt:string};
export type QuestionNoteCursor={updatedAt:string;itemId:string};
export type QuestionNoteSearchPage={items:QuestionNoteListItem[];totalMatching:number;totalNotes:number;hasMore:boolean;nextCursor:QuestionNoteCursor|null};
export type SaveQuestionNoteResult={itemId:string;note:string|null;updatedAt:string|null};
export const saveQuestionNote=(itemId:string,note:string)=>
 optionalRpc<SaveQuestionNoteResult>('select traps.save_question_note($1::uuid,$2) as r',[itemId,note]);
export const getQuestionNotes=(itemIds:string[]|null=null)=>
 optionalRpc<Record<string,QuestionNoteEntry>>('select traps.get_question_notes($1::uuid[]) as r',[itemIds]);
export type QuestionHighlightsEntry=QuestionHighlights&{itemId:string;versionId:string;updatedAt:string|null};
export type QuestionHighlightBatchItem=QuestionHighlights&{itemId:string;versionId:string};
export type SaveQuestionHighlightsBatchResult={savedCount:number;deletedCount:number;updatedAt:string};
export const saveQuestionHighlights=(itemId:string,versionId:string,highlights:QuestionHighlights)=>
 optionalRpc<QuestionHighlightsEntry>('select traps.save_question_highlights($1::uuid,$2::uuid,$3::jsonb,$4::jsonb) as r',[
  itemId,
  versionId,
  JSON.stringify(highlights.stem),
  JSON.stringify(highlights.rationales),
 ]);
export const saveQuestionHighlightsBatch=(entries:QuestionHighlightBatchItem[],options?:{merge?:boolean})=>
 optionalRpc<SaveQuestionHighlightsBatchResult>('select traps.save_question_highlights_batch($1::jsonb,$2::boolean) as r',[
  JSON.stringify(entries),
  Boolean(options?.merge),
 ]);
export const getQuestionHighlights=(itemIds:string[]|null=null)=>
 optionalRpc<Record<string,QuestionHighlightsEntry>>('select traps.get_question_highlights($1::uuid[]) as r',[itemIds]);

// Student custom flashcards & SRS decks (separate from traps.item_schedule).
export const listFlashcardDecks=()=>
 optionalRpc<FlashcardDecksSummary>('select traps.list_flashcard_decks() as r');
export const createFlashcardDeck=(name:string)=>
 optionalRpc<FlashcardDeck>('select traps.create_flashcard_deck($1) as r',[name]);
export const renameFlashcardDeck=(deckId:string,name:string)=>
 optionalRpc<FlashcardDeck>('select traps.rename_flashcard_deck($1::uuid,$2) as r',[deckId,name]);
export const deleteFlashcardDeck=(deckId:string)=>
 optionalRpc<{deleted:boolean;deckId:string}>('select traps.delete_flashcard_deck($1::uuid) as r',[deckId]);
export const createFlashcard=(input:{
 deckId?:string|null;
 deckName?:string|null;
 cardType:FlashcardType;
 front:string;
 back?:string;
 sourceItemId?:string|null;
 sourceSubject?:string|null;
 sourceTitle?:string|null;
})=>
 optionalRpc<CreateFlashcardResult>(
  'select traps.create_flashcard($1::uuid,$2,$3,$4,$5,$6::uuid,$7,$8) as r',
  [
   input.deckId??null,
   input.deckName??null,
   input.cardType,
   input.front,
   input.back??'',
   input.sourceItemId??null,
   input.sourceSubject??null,
   input.sourceTitle??null,
  ],
 );
export const updateFlashcard=(input:{
 cardId:string;
 deckId:string;
 cardType:FlashcardType;
 front:string;
 back?:string;
})=>
 optionalRpc<FlashcardItem>(
  'select traps.update_flashcard($1::uuid,$2::uuid,$3,$4,$5) as r',
  [input.cardId,input.deckId,input.cardType,input.front,input.back??''],
 );
export const deleteFlashcard=(cardId:string)=>
 optionalRpc<{deleted:boolean;cardId:string}>('select traps.delete_flashcard($1::uuid) as r',[cardId]);
export const listFlashcards=(input:{
 deckId?:string|null;
 query?:string|null;
 dueOnly?:boolean;
 limit?:number;
 offset?:number;
}={})=>
 optionalRpc<FlashcardListResult>(
  'select traps.list_flashcards($1::uuid,$2,$3,$4,$5) as r',
  [
   input.deckId??null,
   input.query??null,
   Boolean(input.dueOnly),
   input.limit??100,
   input.offset??0,
  ],
 );
export const reviewFlashcard=(cardId:string,rating:FlashcardRating)=>
 optionalRpc<ReviewFlashcardResult>('select traps.review_flashcard($1::uuid,$2) as r',[cardId,rating]);
export const flashcardDeckExport=(deckId:string)=>
 optionalRpc<FlashcardDeckExport>('select traps.flashcard_deck_export($1::uuid) as r',[deckId]);
export const searchQuestionNotes=(input:{query?:string|null;subject?:string|null;afterUpdatedAt?:string|null;afterItemId?:string|null;limit?:number}={})=>
 optionalRpc<QuestionNoteSearchPage>('select traps.search_question_notes($1,$2,$3::timestamptz,$4::uuid,$5) as r',[
  input.query??null,
  input.subject??null,
  input.afterUpdatedAt??null,
  input.afterItemId??null,
  input.limit??10,
 ]);
export const bankSourceCounts=(subjects:string[]|null=null)=>optionalRpc<BankSourceCounts>('select traps.bank_source_counts($1::text[]) as r',[subjects]);
function normalizeSetSize(n:number|null):10|20|50{
 return n===10||n===50?n:20;
}
export const getSetSize=async():Promise<10|20|50>=>{
 const n=await optionalRpc<number>('select traps.get_set_size() as r');
 return normalizeSetSize(n);
};
export const setSetSize=(size:10|20|50)=>optionalRpc<number>('select traps.set_set_size($1) as r',[size]);
export const bankPage=(input:{subjects?:string[]|null;concept?:string|null;concepts?:string[]|null;sources?:BankSource[];difficulty?:BankDifficulty;savedTags?:string[]|null;dueDays?:DueDaysWindow;seed:string;afterHash?:string|null;afterId?:string|null;limit?:number})=>
 optionalRpc<BankPage>('select traps.bank_page($1::text[],$2,$3::text[],$4,$5,$6,$7::uuid,$8,$9::text[],$10::text[],$11) as r',[
  input.subjects??null,
  input.concept??null,
  input.sources&&input.sources.length>0?input.sources:['all'],
  input.difficulty??'any',
  input.seed,
  input.afterHash??null,
  input.afterId??null,
  input.limit??10,
  input.savedTags&&input.savedTags.length>0?input.savedTags:null,
  input.concepts&&input.concepts.length>0?input.concepts:null,
  input.dueDays??7,
 ]);
export const bankPoolSourceCounts=(subjects:string[]|null=null,concept:string|null=null,difficulty:BankDifficulty='any',savedTags:string[]|null=null,concepts:string[]|null=null,dueDays:DueDaysWindow=7)=>
 optionalRpc<BankSourceCounts>('select traps.bank_pool_source_counts($1::text[],$2,$3,$4::text[],$5::text[],$6) as r',[
  subjects,
  concept,
  difficulty,
  savedTags&&savedTags.length>0?savedTags:null,
  concepts&&concepts.length>0?concepts:null,
  dueDays,
 ]);
export const createCustomRun=(input:{subjects?:string[]|null;concepts?:string[]|null;sources?:BankSource[];difficulty?:BankDifficulty;savedTags?:string[]|null;checkpointSize?:SetSize;seed?:string|null;blockSize?:number|null;durationMinutes?:number|null;cram?:boolean;dueDays?:DueDaysWindow})=>
 optionalRpc<CustomRun>('select traps.create_custom_run($1::text[],$2::text[],$3,$4,$5,$6::text[],$7::int,$8::int,$9::text[],$10,$11) as r',[
  input.subjects&&input.subjects.length>0?input.subjects:null,
  input.sources&&input.sources.length>0?input.sources:['all'],
  input.difficulty??'any',
  input.checkpointSize??20,
  input.seed??null,
  input.savedTags&&input.savedTags.length>0?input.savedTags:null,
  input.blockSize??null,
  input.durationMinutes??null,
  input.concepts&&input.concepts.length>0?input.concepts:null,
  Boolean(input.cram),
  input.dueDays??7,
 ]);
export const getCustomRun=(runId:string)=>
 optionalRpc<CustomRun>('select traps.get_custom_run($1::uuid) as r',[runId]);
export const recentCustomRuns=(limit=5)=>
 optionalRpc<CustomRun[]>('select traps.recent_custom_runs($1) as r',[limit]);
export const updateCustomRun=(input:{runId:string;resumeHash?:string|null;resumeItemId?:string|null;answeredCount:number;correctCount:number;status?:CustomRunStatus|null;remainingMs?:number|null})=>
 optionalRpc<CustomRun>('select traps.update_custom_run($1::uuid,$2,$3::uuid,$4,$5,$6,$7::int) as r',[
  input.runId,
  input.resumeHash??null,
  input.resumeItemId??null,
  input.answeredCount,
  input.correctCount,
  input.status??null,
  input.remainingMs??null,
 ]);
export const dismissCustomRun=(runId:string)=>
 optionalRpc<boolean>('select traps.dismiss_custom_run($1::uuid) as r',[runId]);
const subjectReadiness=()=>optionalRpc<SubjectReadinessRow[]>('select traps.subject_readiness() as r');
export const myQuestionIssues=()=>optionalRpc<QuestionIssueRow[]>('select traps.my_question_issues() as r');
export const myBugReports=()=>optionalRpc<BugReportRow[]>('select traps.my_bug_reports() as r');
const resolvedIssuesCount=()=>optionalRpc<number>('select traps.resolved_issues_count() as r');

// Phase 3 RPCs (reviewed content gates)
function projectContrastSummary(card:ContrastCard):ContrastCardSummary{
 return {
  cardId:card.cardId,
  titleA:card.titleA,
  titleB:card.titleB,
  subject:card.subject,
  rows:card.rows,
  tell:card.tell,
  reviewBasis:card.reviewBasis,
 };
}
export const listReleasedContrasts=()=>optionalRpc<ContrastCard[]>('select traps.list_released_contrasts() as r');
export async function countReleasedContrasts():Promise<number|null>{
 const n=await optionalRpc<number>('select traps.count_released_contrasts() as r');
 if(n!==null)return n;
 const cards=await listReleasedContrasts();
 return cards?cards.length:null;
}
export async function listReleasedContrastSummaries():Promise<ContrastCardSummary[]|null>{
 const summaries=await optionalRpc<ContrastCardSummary[]>('select traps.list_released_contrast_summaries() as r');
 if(summaries!==null)return summaries;
 const cards=await listReleasedContrasts();
 return cards?cards.map(projectContrastSummary):null;
}
export const contrastCardForConcept=(conceptId:string)=>optionalRpc<ContrastCard>('select traps.contrast_card_for_concept($1) as r',[conceptId]);
/** The look-alike card for a concept, only once either of its concepts was missed twice in 30 days. */
export const contrastCardAfterMisses=(conceptId:string)=>optionalRpc<ContrastCard>('select traps.contrast_card_after_misses($1) as r',[conceptId]);
export const contrastSet=(cardId:string,limit=5)=>optionalRpc<QuizItem[]>('select traps.contrast_set($1::uuid,$2) as r',[cardId,limit]);

// Phase 4 RPCs (server-graded timed mock)
export type MockAnswerInput={itemIndex:number;selectedIndices:number[];initialSelectedIndices?:number[]|null;changeCount?:number;confidence:'sure'|'unsure'|'guess'|null;marked:boolean;visited:boolean;elapsedMs?:number|null};
export const startMock=(profile:MockProfileId='neet-pg')=>optionalRpc<ServerMockSession>('select traps.start_mock($1) as r',[profile]);
export const startCustomBlock=(input:StartCustomBlockInput)=>
 optionalRpc<ServerMockSession>('select traps.start_mock($1,$2::jsonb) as r',[
  input.profile,
  JSON.stringify({
   subjects:input.subjects,
   concepts:input.concepts&&input.concepts.length>0?input.concepts:null,
   sources:input.sources,
   difficulty:input.difficulty,
   savedTags:input.savedTags&&input.savedTags.length>0?input.savedTags:null,
   count:input.count,
   durationMinutes:input.durationMinutes,
  }),
 ]);
const activeMock=()=>optionalRpc<ServerMockSession>('select traps.active_mock() as r');
export const saveMockAnswer=(input:{sessionId:string;itemIndex:number;selectedIndices:number[];confidence:'sure'|'unsure'|'guess'|null;marked:boolean;visited:boolean})=>
 optionalRpc<{ok:boolean;savedAt:string}>('select traps.save_mock_answer($1::uuid,$2,$3::int[],$4,$5,$6) as r',
  [input.sessionId,input.itemIndex,input.selectedIndices,input.confidence,input.marked,input.visited]);
export const advanceMockSection=(sessionId:string,expectedSection:number|null=null)=>
 optionalRpc<ServerMockSession>('select traps.advance_mock_section($1::uuid,$2) as r',[sessionId,expectedSection]);
export const saveMockAnswers=(input:{sessionId:string;answers:MockAnswerInput[]})=>
 optionalRpc<{ok:boolean;savedCount:number;savedAt:string}>('select traps.save_mock_answers($1::uuid,$2::jsonb) as r',
  [input.sessionId,JSON.stringify(input.answers)]);
export const submitMock=(sessionId:string)=>optionalRpc<ServerMockResult>('select traps.submit_mock($1::uuid) as r',[sessionId]);
export const pauseMock=(sessionId:string)=>optionalRpc<ServerMockSession>('select traps.pause_mock($1::uuid) as r',[sessionId]);
export const resumeMock=(sessionId:string)=>optionalRpc<ServerMockSession>('select traps.resume_mock($1::uuid) as r',[sessionId]);
export const discardMock=(sessionId:string|null=null)=>optionalRpc<DiscardMockResult>('select traps.discard_mock($1::uuid) as r',[sessionId]);
const recentMocks=(limit=10)=>optionalRpc<RecentMockRow[]>('select traps.recent_mocks($1) as r',[limit]);
export type MockReviewOutcome='wrong'|'skipped'|'correct';
export type MockReviewItem={itemIndex:number;itemId:string;versionId:string;sectionIndex:number;conceptId?:string|null;conceptSummary?:ConceptSummary|null;title:string;subject:string;stem:string;
 options:{text:string;rationale:string|null}[];selectedIndices:number[];initialSelectedIndices?:number[]|null;changeCount?:number;answerChange?:AnswerChangeKind|null;answerIndices:number[];confidence:'sure'|'unsure'|'guess'|null;
 marked:boolean;outcome:MockReviewOutcome;elapsedMs?:number|null;targetSeconds?:number;saved?:boolean;note?:string|null;highlights?:QuestionHighlights|null;tags?:string[];flashcardCount?:number;
 optionShares?:OptionShareData|null;sources?:SourceLink[];reviewBasis?:'ai'|'clinician'|null;reviewedAt?:string|null};
export function sanitizeSources(sources:readonly {label?:unknown;url?:unknown}[]|null|undefined):SourceLink[]{
 if(!Array.isArray(sources))return [];
 return sources.flatMap(s=>{
  try{
   if(!s||typeof s.url!=='string'||s.url.length>1000)return [];
   const u=new URL(s.url);
   if(u.protocol!=='https:'||u.username||u.password||!u.hostname)return [];
   return [{url:u.href,label:(typeof s.label==='string'?s.label.trim().slice(0,160):'')||u.hostname}];
  }catch{return [];}
 });
}
/** All items in a submitted mock with outcomes, keys, and rationales. Refused before submission. */
export async function mockReview(sessionId:string):Promise<MockReviewItem[]|null>{
 const items=await optionalRpc<MockReviewItem[]>('select traps.mock_review($1::uuid) as r',[sessionId]);
 if(!items)return null;
 return items.map(item=>({...item,sources:sanitizeSources(item.sources)}));
}
/** Persisted scorecard for a submitted mock. Returns null before submission or for another student. */
export const mockResult=(sessionId:string)=>optionalRpc<ServerMockResult>('select traps.mock_result($1::uuid) as r',[sessionId]);
/** Matching questions from a submitted mock as a practice set (no keys). Defaults to Sure-and-wrong. */
export const mockMissesSet=(
 sessionId:string,
 limit=200,
 scope:MockPracticeScope='sure_wrong',
 subject:string|null=null,
 sectionIndex:number|null=null,
)=>optionalRpc<QuizItem[]>(
 'select traps.mock_misses_set($1::uuid,$2,$3,$4,$5) as r',
 [sessionId,limit,scope,subject,sectionIndex],
);
/** Questions answered Sure at baseline and missed on the day-30 recheck (same version), as a practice set. */
export const recheckDroppedSet=(limit=20)=>optionalRpc<QuizItem[]>('select traps.recheck_dropped_set($1) as r',[limit]);
/** A single currently released question for targeted practice (e.g. from a fixed question report). */
export const practiceItem=(itemId:string)=>optionalRpc<QuizItem>('select traps.practice_item($1::uuid) as r',[itemId]);

export async function logGt(input:{platform:string;name:string;takenOn:string;nextOn:string|null;answered:number|null;flagged:number|null;requestKey:string|null}){
 return rpc<string>('select traps.log_gt($1,$2,$3::date,$4::date,$5,$6,$7::uuid) as r',[input.platform,input.name,input.takenOn,input.nextOn,input.answered,input.flagged,input.requestKey]);
}
export const updateGt=(input:{gtId:string;platform:string;name:string;takenOn:string;nextOn:string|null;answered:number|null;flagged:number|null})=>
 exec('select traps.update_gt($1::uuid,$2,$3,$4::date,$5::date,$6,$7) as r',[input.gtId,input.platform,input.name,input.takenOn,input.nextOn,input.answered,input.flagged]);
export const deleteGt=(gtId:string)=>exec('select traps.delete_gt($1::uuid) as r',[gtId]);
export async function addEntry(input:{gtId:string;conceptId:string|null;notListedSubject:string|null;questionNo:string|null;keyDisputed:boolean;requestKey:string|null}){
 return rpc<string>('select traps.add_entry($1::uuid,$2,$3,$4,$5,$6::uuid) as r',[input.gtId,input.conceptId,input.notListedSubject,input.questionNo,input.keyDisputed,input.requestKey]);
}
export async function addEntriesBatch(gtId:string,entries:AddEntriesBatchInput[]):Promise<AddEntriesBatchItemResult[]|null>{
 return rpc<AddEntriesBatchItemResult[]>('select traps.add_entries_batch($1::uuid,$2::jsonb) as r',[gtId,JSON.stringify(entries)]);
}
export const removeEntry=(id:string)=>exec('select traps.remove_entry($1::uuid) as r',[id]);
export async function answer(input:{itemId:string;versionId:string;selectedIndices:number[];confidence:'sure'|'unsure'|'guess'|null;mode:Mode;requestKey:string|null;elapsedMs?:number|null;customRun?:AnswerCustomRunInput|null}){
 const elapsedMs=typeof input.elapsedMs==='number'&&Number.isFinite(input.elapsedMs)?Math.min(600_000,Math.max(0,Math.round(input.elapsedMs))):null;
 const customRun=input.customRun??null;
 let graded:Graded|null;
 try{
  graded=await rpc<Graded>('select traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid,$7::int,$8::uuid,$9,$10::uuid) as r',
   [
    input.itemId,
    input.versionId,
    input.selectedIndices,
    input.confidence,
    input.mode,
    input.requestKey,
    elapsedMs,
    customRun?.runId??null,
    customRun?.resumeHash??null,
    customRun?.resumeItemId??null,
   ],'answer');
 }catch(e){
  if(errorCode(e)!=='42883')throw e;
  graded=await rpc<Graded>('select traps.answer($1::uuid,$2::uuid,$3::int[],$4,$5,$6::uuid,$7::int) as r',
   [input.itemId,input.versionId,input.selectedIndices,input.confidence,input.mode,input.requestKey,elapsedMs],'answer');
 }
 if(!graded)return null;
 return {...graded,sources:sanitizeSources(graded.sources)};
}
export async function answerBatch(answers:AnswerBatchInput[]):Promise<AnswerBatchItemResult[]|null>{
 return rpc<AnswerBatchItemResult[]>('select traps.answer_batch($1::jsonb) as r',[JSON.stringify(answers)],'answer');
}
export const setPrefs=(p:Prefs)=>exec(
 'select traps.set_prefs($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::text[],$16,$17,$18) as r',
 [
  p.exam,
  p.showMarks,
  p.reminder,
  p.reminderTz??null,
  p.reminderEnabled??null,
  p.reminderChannel??null,
  p.dailyNewCap??null,
  p.dailyReviewCap??null,
  p.desiredRetention??null,
  p.leechThreshold??null,
  p.leechAction??null,
  p.dailyNewCap!==undefined||p.dailyReviewCap!==undefined,
  p.theme??null,
  p.textSize??null,
  p.focusSubjects??null,
  p.focusSubjects!==undefined,
  p.newReviewMix??null,
  p.reviewSortOrder??null,
 ],
);
export const setReadingPrefs=(input:{theme?:ThemePref|null;textSize?:TextSizePref|null})=>exec('select traps.set_reading_prefs($1,$2) as r',[input.theme??null,input.textSize??null]);
export const studyProfile=()=>optionalRpc<StudyProfile>('select traps.study_profile() as r');
export const savePlanner=(targetSitting:string|null,dailyMinutes:number,weeklySchedule:number[]|null=null)=>
 rpc<SavedPlanner>('select traps.save_planner($1::date,$2,$3::smallint[]) as r',[targetSitting,dailyMinutes,weeklySchedule]);
export const savePushSubscription=(input:{endpoint:string;p256dh:string;auth:string})=>
 rpc<boolean>('select traps.save_push_subscription($1,$2,$3) as r',[input.endpoint,input.p256dh,input.auth]);
export const deletePushSubscription=(endpoint:string|null=null)=>
 rpc<boolean>('select traps.delete_push_subscription($1) as r',[endpoint]);
export const deleteMyData=()=>exec('select traps.delete_my_data() as r');
export const restoreMyData=(payload:Record<string,unknown>,mode:import('./backup-restore').RestoreMode,dryRun:boolean)=>
 rpc<import('./backup-restore').BackupRestoreResult>('select traps.restore_my_data($1::jsonb,$2,$3) as r',[JSON.stringify(payload),mode,dryRun]);
export type QbankResetResult={scope:'all'|'subjects';subjects:string[];resetAt:string;keptSchedules:boolean;schedulesCleared:number};
export const resetQbankProgress=(subjects:string[]|null=null,keepSchedules=true)=>
 rpc<QbankResetResult>('select traps.reset_qbank_progress($1::text[],$2) as r',[subjects,keepSchedules]);

export async function onboardingState():Promise<import('./onboarding').OnboardingState|null>{
 return optionalRpc<import('./onboarding').OnboardingState>('select traps.onboarding_state() as r');
}

function unwrapRow<T>(result:{rows:unknown[]}|undefined):T|null{
 return ((result?.rows[0] as {r?:T}|undefined)?.r??null) as T|null;
}

export type ActiveMockState='running'|'paused'|null;

export type HomeBundle={
 trapSummary:TodayTrapSummary|null;
 progress:HomeProgress|null;
 home:Home|null;
 activity:ActivityDay[]|null;
 onboarding:import('./onboarding').OnboardingState|null;
 queues:QueueCounts|null;
 resolvedIssues:number|null;
 profile:StudyProfile|null;
 /** A timed mock or block is open. Reading it also submits one whose time has run out. */
 mockActive:boolean;
 /** Whether an open timed mock or block is running or paused, or null if none. */
 mockState:ActiveMockState;
};

const MOCK_ACTIVE_SQL="select case when m is null then null when m->>'pausedAt' is not null then 'paused' else 'running' end as r from (select traps.active_mock() as m) s";

/** Loads all Student Home datasets in one reviewDb checkout and round trip, sharing one adaptive plan and falling back on 42883. */
export async function homeBundle(_includeOnboarding=true):Promise<HomeBundle|null>{
 try{
  const res=await asVerifiedOnceBatch([MOCK_ACTIVE_SQL,'select traps.home_bundle(true) as r'],'home');
  if(!res)return null;
  const bundle=unwrapRow<Omit<HomeBundle,'mockActive'|'mockState'>>(res[1]);
  const mockState=unwrapRow<ActiveMockState>(res[0]);
  return bundle&&{...bundle,mockActive:mockState!==null,mockState};
 }catch(e){
  if(errorCode(e)!=='42883')throw e;
 }
 const sqls=[
  'select traps.today_trap_summary() as r',
  'select traps.progress() as r',
  'select traps.home() as r',
  'select traps.activity(7) as r',
  'select traps.onboarding_state() as r',
  'select traps.queue_counts() as r',
  'select traps.resolved_issues_count() as r',
  'select traps.study_profile() as r',
  MOCK_ACTIVE_SQL,
 ];
 try{
  const res=await asVerifiedOnceBatch(sqls,'home');
  if(!res)return null;
  let i=0;
  const trapSummary=unwrapRow<TodayTrapSummary>(res[i++]);
  const prog=unwrapRow<Progress>(res[i++]);
  const h=unwrapRow<Home>(res[i++]);
  const act=unwrapRow<ActivityDay[]>(res[i++]);
  const ob=unwrapRow<import('./onboarding').OnboardingState>(res[i++]);
  const queues=unwrapRow<QueueCounts>(res[i++]);
  const resolvedIssues=unwrapRow<number>(res[i++]);
  const profile=unwrapRow<StudyProfile>(res[i++]);
  const mockState=unwrapRow<ActiveMockState>(res[i++]);
  return {trapSummary,progress:prog,home:h,activity:act,onboarding:ob,queues,resolvedIssues,profile,mockActive:mockState!==null,mockState};
 }catch(e){
  if(errorCode(e)!=='42883')throw e;
  const [trapSummary,prog,h,act,ob,queues,resolvedIssues,profile,mock]=await Promise.all([
   todayTrapSummary(),
   progress(),
   home(),
   activity(7),
   onboardingState(),
   queueCounts(),
   resolvedIssuesCount(),
   studyProfile(),
   activeMock(),
  ]);
  const mockState:ActiveMockState=mock===null?null:mock.pausedAt?'paused':'running';
  return {trapSummary,progress:prog,home:h,activity:act,onboarding:ob,queues,resolvedIssues,profile,mockActive:mockState!==null,mockState};
 }
}

export type ProgressBundle={
 progress:Progress|null;
 home:ProgressHome|null;
 onboarding:import('./onboarding').OnboardingState|null;
 overview?:Overview|null;
 conceptCount?:number;
 activity:ActivityDay[]|null;
 readiness:SubjectReadinessRow[]|null;
 profile:StudyProfile|null;
 recentMocks?:RecentMockRow[]|null;
};

/** Loads all Mark sheet datasets in one reviewDb checkout and round trip, sharing one adaptive plan and falling back on 42883. */
export async function progressBundle():Promise<ProgressBundle|null>{
 try{
  const res=await asVerifiedOnce<{r:ProgressBundle}>('select traps.progress_bundle() as r','progress');
  if(!res)return null;
  return (res.rows[0]?.r??null) as ProgressBundle|null;
 }catch(e){
  if(errorCode(e)!=='42883')throw e;
 }
 const sqls=[
  'select traps.progress() as r',
  'select traps.home() as r',
  'select traps.onboarding_state() as r',
  'select traps.overview() as r',
  'select traps.activity(60) as r',
  'select traps.subject_readiness() as r',
  'select traps.study_profile() as r',
  'select traps.recent_mocks(20) as r',
 ];
 try{
  const res=await asVerifiedOnceBatch(sqls,'progress');
  if(!res)return null;
  return {
   progress:unwrapRow<Progress>(res[0]),
   home:unwrapRow<Home>(res[1]),
   onboarding:unwrapRow<import('./onboarding').OnboardingState>(res[2]),
   overview:unwrapRow<Overview>(res[3]),
   activity:unwrapRow<ActivityDay[]>(res[4]),
   readiness:unwrapRow<SubjectReadinessRow[]>(res[5]),
   profile:unwrapRow<StudyProfile>(res[6]),
   recentMocks:unwrapRow<RecentMockRow[]>(res[7]),
  };
 }catch(e){
  if(errorCode(e)!=='42883')throw e;
  const [prog,h,ob,ov,act,readiness,profile,recent]=await Promise.all([
   progress(),
   home(),
   onboardingState(),
   overview(),
   activity(60),
   subjectReadiness(),
   studyProfile(),
   recentMocks(20),
  ]);
  return {progress:prog,home:h,onboarding:ob,overview:ov,activity:act,readiness,profile,recentMocks:recent};
 }
}

export type SettingsBundle={
 counts:SettingsCounts|null;
 profile:StudyProfile|null;
 resolvedIssues:number|null;
 bankSubjects:BankSubject[]|null;
};

/** Loads all Settings datasets in one reviewDb checkout and round trip, falling back on 42883. */
export async function settingsBundle():Promise<SettingsBundle|null>{
 const sqls=[
  'select traps.settings_counts() as r',
  'select traps.study_profile() as r',
  'select traps.resolved_issues_count() as r',
  'select traps.bank_subjects() as r',
 ];
 try{
  const res=await asVerifiedOnceBatch(sqls,'settings');
  if(!res)return null;
  return {
   counts:unwrapRow<SettingsCounts>(res[0]),
   profile:unwrapRow<StudyProfile>(res[1]),
   resolvedIssues:unwrapRow<number>(res[2]),
   bankSubjects:unwrapRow<BankSubject[]>(res[3]),
  };
 }catch(e){
  if(errorCode(e)!=='42883')throw e;
  const [counts,profile,resolvedIssues,subjects]=await Promise.all([
   settingsCounts(),
   studyProfile(),
   resolvedIssuesCount(),
   bankSubjects(),
  ]);
  return {counts,profile,resolvedIssues,bankSubjects:subjects};
 }
}

export type TrapsBundle={
 overview:Overview|null;
 recentMocks:RecentMockRow[]|null;
 onboarding:import('./onboarding').OnboardingState|null;
};

/** Loads all My tests datasets in one reviewDb checkout and round trip, falling back on 42883. */
export async function trapsBundle(includeOnboarding:boolean):Promise<TrapsBundle|null>{
 const sqls=[
  'select traps.overview() as r',
  'select traps.recent_mocks(10) as r',
  ...(includeOnboarding?['select traps.onboarding_state() as r']:[]),
 ];
 try{
  const res=await asVerifiedOnceBatch(sqls,'traps');
  if(!res)return null;
  return {
   overview:unwrapRow<Overview>(res[0]),
   recentMocks:unwrapRow<RecentMockRow[]>(res[1]),
   onboarding:includeOnboarding?unwrapRow<import('./onboarding').OnboardingState>(res[2]):null,
  };
 }catch(e){
  if(errorCode(e)!=='42883')throw e;
  const [ov,mocks,ob]=await Promise.all([
   overview(),
   recentMocks(10),
   includeOnboarding?onboardingState():Promise.resolve(null),
  ]);
  return {overview:ov,recentMocks:mocks,onboarding:ob};
 }
}

export type MockBundle={
 prefs:Prefs|null;
 activeMock:ServerMockSession|null;
 recentMocks:RecentMockRow[]|null;
};

/** Loads Timed mock datasets in one reviewDb checkout and round trip (active_mock before recent_mocks), falling back on 42883. */
export async function mockBundle():Promise<MockBundle|null>{
 const sqls=[
  'select traps.student_prefs() as r',
  'select traps.active_mock() as r',
  'select traps.recent_mocks(10) as r',
 ];
 try{
  const res=await asVerifiedOnceBatch(sqls,'mock');
  if(!res)return null;
  return {
   prefs:unwrapRow<Prefs>(res[0]),
   activeMock:unwrapRow<ServerMockSession>(res[1]),
   recentMocks:unwrapRow<RecentMockRow[]>(res[2]),
  };
 }catch(e){
  if(errorCode(e)!=='42883')throw e;
  // Resolve activeMock first so any expired session auto-submits before recentMocks is read.
  const [prefs,active]=await Promise.all([studentPrefs(),activeMock()]);
  const recent=await recentMocks(10);
  return {prefs,activeMock:active,recentMocks:recent};
 }
}

export type BankBundle={
 subjects:BankSubject[]|null;
 poolCounts:BankSourceCounts|null;
 savedSize:10|20|50;
 contrastCount:number;
 contrasts:ContrastCardSummary[]|null;
 prefs:Prefs|null;
 recentRuns:CustomRun[]|null;
 tagSummary:BookmarkTagSummary|null;
 flashcardSummary?:FlashcardDecksSummary|null;
};

/** Loads Questions hub datasets in one reviewDb checkout and round trip, falling back on 42883. */
export async function bankBundle(options?:{includeContrasts?:boolean}):Promise<BankBundle|null>{
 const includeContrasts=Boolean(options?.includeContrasts);
 const sqls=[
  'select traps.bank_subjects() as r',
  "select traps.bank_pool_source_counts(null::text[],null,'any') as r",
  'select traps.get_set_size() as r',
  includeContrasts
   ?'select traps.list_released_contrast_summaries() as r'
   :'select traps.count_released_contrasts() as r',
  'select traps.study_profile() as r',
  'select traps.recent_custom_runs(5) as r',
  "select traps.list_bookmark_tags(null::text[],'any') as r",
  'select traps.list_flashcard_decks() as r',
 ];
 try{
  const res=await asVerifiedOnceBatch(sqls,'bank');
  if(!res)return null;
  const poolCounts=unwrapRow<BankSourceCounts>(res[1])??await bankSourceCounts(null);
  const contrasts=includeContrasts?unwrapRow<ContrastCardSummary[]>(res[3]):null;
  const contrastCount=includeContrasts?(contrasts?.length??0):(unwrapRow<number>(res[3])??0);
  return {
   subjects:unwrapRow<BankSubject[]>(res[0]),
   poolCounts,
   savedSize:normalizeSetSize(unwrapRow<number>(res[2])),
   contrastCount,
   contrasts,
   prefs:unwrapRow<Prefs>(res[4]),
   recentRuns:unwrapRow<CustomRun[]>(res[5]),
   tagSummary:unwrapRow<BookmarkTagSummary>(res[6]),
   flashcardSummary:unwrapRow<FlashcardDecksSummary>(res[7]),
  };
 }catch(e){
  if(errorCode(e)!=='42883')throw e;
  const [subjects,poolCounts,savedSize,contrastData,prefs,recentRuns,tagSummary,flashcardSummary]=await Promise.all([
   bankSubjects(),
   bankPoolSourceCounts(null,null,'any').then((c)=>c??bankSourceCounts(null)),
   getSetSize(),
   includeContrasts?listReleasedContrastSummaries():countReleasedContrasts(),
   studyProfile().then((p)=>p??studentPrefs()),
   recentCustomRuns(5),
   listBookmarkTags(null,'any'),
   listFlashcardDecks(),
  ]);
  const contrasts=includeContrasts?(contrastData as ContrastCardSummary[]|null):null;
  const contrastCount=includeContrasts?(contrasts?.length??0):((contrastData as number|null)??0);
  return {subjects,poolCounts,savedSize,contrastCount,contrasts,prefs,recentRuns,tagSummary,flashcardSummary};
 }
}

export type BankSubjectBundle={
 concepts:BankConcept[]|null;
 poolCounts:BankSourceCounts|null;
 savedSize:10|20|50;
};

/** Loads Bank subject overview datasets in one pipelined reviewDb checkout, falling back on 42883. */
export async function bankSubjectBundle(subject:string):Promise<BankSubjectBundle|null>{
 try{
  const res=await asVerifiedPipelinedBatch([
   {sql:'select traps.bank_concepts($1) as r',args:[subject]},
   {sql:'select traps.bank_pool_source_counts($1::text[],$2,$3) as r',args:[[subject],null,'any']},
   {sql:'select traps.get_set_size() as r'},
  ],'bank-subject');
  if(!res)return null;
  return {
   concepts:unwrapRow<BankConcept[]>(res[0]),
   poolCounts:unwrapRow<BankSourceCounts>(res[1]),
   savedSize:normalizeSetSize(unwrapRow<number>(res[2])),
  };
 }catch(e){
  if(errorCode(e)!=='42883')throw e;
  const [concepts,poolCounts,savedSize]=await Promise.all([
   bankConcepts(subject),
   bankPoolSourceCounts([subject],null,'any'),
   getSetSize(),
  ]);
  return {concepts,poolCounts,savedSize};
 }
}

export type BankPracticeBundleInput={
 subjects?:string[]|null;
 concept?:string|null;
 concepts?:string[]|null;
 sources?:BankSource[];
 difficulty?:BankDifficulty;
 savedTags?:string[]|null;
 dueDays?:DueDaysWindow;
 seed:string;
 afterHash?:string|null;
 afterId?:string|null;
 limit?:number;
 conceptsSubject?:string|null;
};

export type BankPracticeBundle={
 savedSize:10|20|50;
 page:BankPage|null;
 concepts:BankConcept[]|null;
};

/** Loads Bank practice datasets in one pipelined reviewDb checkout, falling back on 42883. */
export async function bankPracticeBundle(input:BankPracticeBundleInput):Promise<BankPracticeBundle|null>{
 const statements:{sql:string;args?:unknown[]}[]=[
  {sql:'select traps.get_set_size() as r'},
  {
   sql:'select traps.bank_page($1::text[],$2,$3::text[],$4,$5,$6,$7::uuid,$8,$9::text[],$10::text[],$11) as r',
   args:[
    input.subjects??null,
    input.concept??null,
    input.sources&&input.sources.length>0?input.sources:['all'],
    input.difficulty??'any',
    input.seed,
    input.afterHash??null,
    input.afterId??null,
    input.limit??10,
    input.savedTags&&input.savedTags.length>0?input.savedTags:null,
    input.concepts&&input.concepts.length>0?input.concepts:null,
    input.dueDays??7,
   ],
  },
  ...(input.conceptsSubject?[{sql:'select traps.bank_concepts($1) as r',args:[input.conceptsSubject]}]:[]),
 ];
 try{
  const res=await asVerifiedPipelinedBatch(statements,'bank-practice');
  if(!res)return null;
  return {
   savedSize:normalizeSetSize(unwrapRow<number>(res[0])),
   page:unwrapRow<BankPage>(res[1]),
   concepts:input.conceptsSubject?unwrapRow<BankConcept[]>(res[2]):null,
  };
 }catch(e){
  if(errorCode(e)!=='42883')throw e;
  const [savedSize,page,concepts]=await Promise.all([
   getSetSize(),
   bankPage(input),
   input.conceptsSubject?bankConcepts(input.conceptsSubject):Promise.resolve(null),
  ]);
  return {savedSize,page,concepts};
 }
}

export type BankBuilderCountsInput={
 subjects?:string[]|null;
 concepts?:string[]|null;
 difficulty?:BankDifficulty;
 savedTags?:string[]|null;
 dueDays?:DueDaysWindow;
 includeCounts?:boolean;
 includeSavedTags?:boolean;
};

export type BankBuilderCounts={
 counts:BankSourceCounts|null;
 savedTags:BookmarkTagSummary|null;
};

/** Loads SetBuilder source counts and optional bookmark tag summaries in one pipelined reviewDb checkout, falling back on 42883. */
export async function bankBuilderCounts(input:BankBuilderCountsInput={}):Promise<BankBuilderCounts|null>{
 const wantCounts=input.includeCounts!==false;
 const wantTags=Boolean(input.includeSavedTags);
 if(!wantCounts&&!wantTags)return {counts:null,savedTags:null};
 const subjects=input.subjects&&input.subjects.length>0?input.subjects:null;
 const concepts=input.concepts&&input.concepts.length>0?input.concepts:null;
 const difficulty=input.difficulty??'any';
 const savedTags=input.savedTags&&input.savedTags.length>0?input.savedTags:null;
 const dueDays=input.dueDays??7;
 const statements:{sql:string;args?:unknown[]}[]=[];
 if(wantCounts){
  statements.push({
   sql:'select traps.bank_pool_source_counts($1::text[],$2,$3,$4::text[],$5::text[],$6) as r',
   args:[subjects,null,difficulty,savedTags,concepts,dueDays],
  });
 }
 if(wantTags){
  statements.push({
   sql:'select traps.list_bookmark_tags($1::text[],$2,$3::text[]) as r',
   args:[subjects,difficulty,concepts],
  });
 }
 try{
  const res=await asVerifiedPipelinedBatch(statements,'rpc');
  if(!res)return null;
  let idx=0;
  let counts=wantCounts?unwrapRow<BankSourceCounts>(res[idx++]):null;
  const tagSummary=wantTags?unwrapRow<BookmarkTagSummary>(res[idx++]):null;
  if(wantCounts&&counts===null){
   counts=await bankSourceCounts(subjects);
  }
  return {counts,savedTags:tagSummary};
 }catch(e){
  if(errorCode(e)!=='42883')throw e;
  const [counts,tagSummary]=await Promise.all([
   wantCounts
    ?bankPoolSourceCounts(subjects,null,difficulty,savedTags,concepts,dueDays).then((c)=>c??bankSourceCounts(subjects))
    :Promise.resolve(null),
   wantTags?listBookmarkTags(subjects,difficulty,concepts):Promise.resolve(null),
  ]);
  return {counts,savedTags:tagSummary};
 }
}

export type SavedBankPageInput={
 subjects?:string[]|null;
 difficulty?:BankDifficulty;
 savedTags?:string[]|null;
 seed:string;
 afterHash?:string|null;
 afterId?:string|null;
 limit?:number;
 includeTagSummary?:boolean;
};

export type SavedBankPage={
 page:BankPage;
 itemTags:Record<string,string[]>;
 notes:Record<string,QuestionNoteEntry>|null;
 tagSummary:BookmarkTagSummary|null;
};

/** Loads a Saved tab page with its per-item bookmark tags, personal notes, and optional tag summary in one asVerified reviewDb checkout. */
export async function savedBankPage(input:SavedBankPageInput):Promise<SavedBankPage|null>{
 const subjects=input.subjects&&input.subjects.length>0?input.subjects:null;
 const difficulty=input.difficulty??'any';
 const savedTags=input.savedTags&&input.savedTags.length>0?input.savedTags:null;
 const afterHash=input.afterHash??null;
 const afterId=input.afterId??null;
 const limit=input.limit??10;
 const includeTagSummary=Boolean(input.includeTagSummary);
 try{
  return await asVerified(async(c)=>{
   const pageQuery=c.query<{r:BankPage|null}>(
    'select traps.bank_page($1::text[],$2,$3::text[],$4,$5,$6,$7::uuid,$8,$9::text[]) as r',
    [subjects,null,['saved'],difficulty,input.seed,afterHash,afterId,limit,savedTags],
   );
   const tagSummaryQuery=includeTagSummary
    ?c.query<{r:BookmarkTagSummary|null}>(
      'select traps.list_bookmark_tags($1::text[],$2) as r',
      [subjects,difficulty],
     )
    :null;
   const [pageRes,tagSummaryRes]=await Promise.all([pageQuery,tagSummaryQuery]);
   const page=unwrapRow<BankPage>(pageRes);
   if(!page)return null;
   const tagSummary=tagSummaryRes?unwrapRow<BookmarkTagSummary>(tagSummaryRes):null;
   const itemIds=page.items.map((item)=>item.itemId);
   if(itemIds.length===0){
    return {page,itemTags:{},notes:{},tagSummary};
   }
   const [tagsRes,notesRes]=await Promise.all([
    c.query<{r:Record<string,string[]>|null}>('select traps.get_saved_item_tags($1::uuid[]) as r',[itemIds]),
    c.query<{r:Record<string,QuestionNoteEntry>|null}>('select traps.get_question_notes($1::uuid[]) as r',[itemIds]),
   ]);
   return {
    page,
    itemTags:unwrapRow<Record<string,string[]>>(tagsRes)??{},
    notes:unwrapRow<Record<string,QuestionNoteEntry>>(notesRes)??{},
    tagSummary,
   };
  },'rpc');
 }catch(e){
  if(errorCode(e)!=='42883')throw e;
  const [page,tagSummary]=await Promise.all([
   bankPage({
    subjects,
    concept:null,
    sources:['saved'],
    difficulty,
    savedTags,
    seed:input.seed,
    afterHash,
    afterId,
    limit,
   }),
   includeTagSummary?listBookmarkTags(subjects,difficulty):Promise.resolve(null),
  ]);
  if(!page)return null;
  const itemIds=page.items.map((item)=>item.itemId);
  if(itemIds.length===0){
   return {page,itemTags:{},notes:{},tagSummary};
  }
  const [itemTags,notes]=await Promise.all([
   getSavedItemTags(itemIds),
   getQuestionNotes(itemIds),
  ]);
  return {page,itemTags:itemTags??{},notes,tagSummary};
 }
}
export const saveOnboardingPaper=(exam:'neetpg'|'inicet',targetSitting:string|null,dailyMinutes:number|null=null,focusSubjects?:readonly string[]|null)=>
 rpc<import('./onboarding').OnboardingState>(
  'select traps.save_onboarding_paper($1,$2::date,$3,$4::text[],$5) as r',
  [exam,targetSitting,dailyMinutes,focusSubjects??null,focusSubjects!==undefined],
 );
export const finishOnboarding=(intent:'complete'|'skip')=>
 rpc<import('./onboarding').OnboardingState>('select traps.finish_onboarding($1) as r',[intent]);
export const markTipSeen=(tipId:'traps'|'progress'|'log')=>
 exec('select traps.mark_tip_seen($1) as r',[tipId]);
export const muteTips=()=>exec('select traps.mute_tips() as r');
export const dismissFirstWeek=()=>exec('select traps.dismiss_first_week() as r');
export const replayOnboarding=()=>exec('select traps.replay_onboarding() as r');

export {errorCode};

/** Guard for redirect-only student pages with no student-gated RPC. */
export async function requireStudent(){
 const {redirect}=await import('next/navigation');
 if(await myRole()!=='student')redirect('/');
}

/**
 * Runs a Postgres student-gated RPC directly without a preflight traps.whoami() round trip.
 * Redirects to '/' when signed out or when Postgres enforces SQLSTATE 42501; rethrows all
 * other backend errors so error boundaries handle outages.
 */
export async function runAsStudent<T>(fn:()=>Promise<T>):Promise<T>{
 const {redirect}=await import('next/navigation');
 const session=await verifiedSession();
 if(!session||(session.role!==undefined&&session.role!=='student'))redirect('/');
 try{
  return await fn();
 }catch(error){
  if(errorCode(error)==='42501')redirect('/');
  throw error;
 }
}
