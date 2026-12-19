import 'server-only';
import { betterAuth } from 'better-auth';
import { anonymous, emailOTP } from 'better-auth/plugins';
import { nextCookies } from 'better-auth/next-js';
import { Pool } from 'pg';
import { createTransport } from 'nodemailer';
import { createHmac } from 'node:crypto';
import { headers } from 'next/headers';
import { cache } from 'react';
import { INVITED_SESSION_MAX_AGE_SECONDS, invitedSessionIsCurrent } from './session-policy';
import { claimsSql, errorCode, runVerifiedOnceBatch, runVerifiedPipelined } from './session-pipeline';

const local=(u:URL)=>['localhost','127.0.0.1','[::1]'].includes(u.hostname);
const postgres=(raw:string)=>{
 const u=new URL(raw);
 if(!['postgres:','postgresql:'].includes(u.protocol))throw Error('PostgreSQL connection URL required.');
 if(!local(u)&&u.searchParams.get('sslmode')!=='verify-full')throw Error('Use verified TLS for remote PostgreSQL connections.');
 return u.toString();
};
// Guest mode: visitors use the app without signing in (an anonymous account per browser). Email sign-in is optional then.
export const guestMode=()=>process.env.RECALL_GUEST_MODE==='1';
export function authConfig(){
 const {DATABASE_AUTH_URL,DATABASE_REVIEW_URL,BETTER_AUTH_SECRET,SMTP_URL,SMTP_FROM,VERCEL_PROJECT_PRODUCTION_URL}=process.env;
 // On Vercel, default to the project's production domain (set by Vercel) when no origin is configured.
 const BETTER_AUTH_URL=process.env.BETTER_AUTH_URL||(VERCEL_PROJECT_PRODUCTION_URL?`https://${VERCEL_PROJECT_PRODUCTION_URL}`:undefined);
 const guest=guestMode();
 if(!DATABASE_AUTH_URL||!DATABASE_REVIEW_URL||!BETTER_AUTH_URL||!BETTER_AUTH_SECRET)return null;
 if(!guest&&(!SMTP_URL||!SMTP_FROM))return null;
 const origin=new URL(BETTER_AUTH_URL);
 if(!['http:','https:'].includes(origin.protocol)||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash||(!local(origin)&&origin.protocol!=='https:'))throw Error('Set the exact trusted app origin; require HTTPS outside loopback.');
 if(BETTER_AUTH_SECRET.length<32)throw Error('Authentication secret requires at least 32 characters.');
 const mail=SMTP_URL&&SMTP_FROM?new URL(SMTP_URL):null;
 if(mail&&(!['smtp:','smtps:'].includes(mail.protocol)||mail.search||mail.hash||!['','/'].includes(mail.pathname)))throw Error('SMTP transport URL required.');
 const authDb=postgres(DATABASE_AUTH_URL),reviewDb=postgres(DATABASE_REVIEW_URL);
 if(new URL(authDb).username===new URL(reviewDb).username)throw Error('Use separate auth and review database login roles.');
 return {authDb,reviewDb,origin:origin.origin,secret:BETTER_AUTH_SECRET,smtp:mail?.toString()??null,from:SMTP_FROM??null,localMail:mail?local(mail):false,guest};
}
function build(){
 const cfg=authConfig();
 if(!cfg)throw Error('Private staging is not configured.');
 const authDb=new Pool({connectionString:cfg.authDb,max:4,pipeline:false});
 const reviewDb=new Pool({connectionString:cfg.reviewDb,max:4,pipeline:true});
 const endpoint=cfg.smtp?new URL(cfg.smtp):null;
 const secure=endpoint?.protocol==='smtps:';
 const mail=endpoint&&createTransport({
  host:endpoint.hostname,port:Number(endpoint.port|| (secure?465:587)),secure,
  auth:endpoint.username?{user:decodeURIComponent(endpoint.username),pass:decodeURIComponent(endpoint.password)}:undefined,
  requireTLS:!secure&&!cfg.localMail,tls:{rejectUnauthorized:true},
  connectionTimeout:5000,greetingTimeout:5000,socketTimeout:10000
 });
 const otp=mail&&emailOTP({
   disableSignUp:true,otpLength:6,expiresIn:300,allowedAttempts:3,storeOTP:'hashed',
   async sendVerificationOTP({email,otp,type}){
    if(type!=='sign-in')return;
    await mail.sendMail({from:cfg.from!,to:email,subject:'Your Recall sign-in code',text:`Your sign-in code is ${otp}. It expires in five minutes. If you did not request it, ignore this message.`});
   }
  });
 const auth=betterAuth({
  database:authDb,baseURL:cfg.origin,secret:cfg.secret,trustedOrigins:[cfg.origin],
  // Omit defaultValue on disabledAt so Better Auth leaves it out of INSERT/UPDATE under recall_auth_runtime grants.
  user:{additionalFields:{disabledAt:{type:'date',required:false,input:false}}},
  advanced:{database:{generateId:'uuid',joins:true},useSecureCookies:cfg.origin.startsWith('https:')},
  // Anonymous visitors can return through a renewable session. verifiedUser enforces the
  // shorter absolute application lifetime for every non-guest in either deployment mode.
  session:cfg.guest?{expiresIn:180*24*60*60,updateAge:24*60*60,cookieCache:{enabled:false}}:{expiresIn:INVITED_SESSION_MAX_AGE_SECONDS,disableSessionRefresh:true,cookieCache:{enabled:false}},
  plugins:[...(otp?[otp]:[]),...(cfg.guest?[anonymous({emailDomainName:'guest.recall.invalid'})]:[]),nextCookies()]
 });
 return {cfg,authDb,reviewDb,auth};
}
let runtime:ReturnType<typeof build>|undefined;
const provider=()=>runtime??=build();

// Memoised per request: a page and its layout share one session lookup.
export const verifiedUser=cache(async function verifiedUser(){
 const result=await provider().auth.api.getSession({headers:await headers()});
 const guest=provider().cfg.guest&&(result?.user as {isAnonymous?:boolean}|undefined)?.isAnonymous===true;
 if(!result||result.user.disabledAt!=null||(!guest&&(!result.user.emailVerified||!invitedSessionIsCurrent(result.session.createdAt))))return null;
 return result.user;
});

// Opens the transaction and sets the identity claim in one round trip (the database is far
// from some app regions, so each round trip counts). The id is a validated uuid, so the
// literal is safe to inline; anything else is refused.
async function beginAs(c:import('pg').PoolClient,id:string){
 await c.query(`begin; ${claimsSql(id)}`);
}
// Runs one parameter-free statement for a known user id in a single simple-protocol round trip.
async function onceAs<T>(id:string, sql:string):Promise<{rows:T[]}>{
 if(sql.includes(';'))throw new Error('asVerifiedOnce takes a single statement');
 const batch=`begin; ${claimsSql(id)}; ${sql}; commit`;
 const c=await provider().reviewDb.connect();
 let broken=false;
 try{
  const results=await c.query(batch) as unknown as import('pg').QueryResult[];
  return {rows:results[2].rows as T[]};
 }catch(error){
  // A failed statement leaves the transaction open and aborted; the commit after it never ran.
  try{await c.query('rollback');}catch{broken=true;}
  throw error;
 }finally{
  c.release(broken);
 }
}
// Starts a guest: an anonymous account (session cookie set via nextCookies) that joins as a student.
export async function startGuest(): Promise<'guest-onboarding' | 'guest' | 'member' | false>{
 const p=provider();
 if(!p.cfg.guest)return false;
 // Reuse a live session: Better Auth refuses a second anonymous sign-in, so a guest whose first
 // Start stopped after sign-in (or a second tap) would otherwise fail every time. Joining is
 // idempotent. A signed-in account simply goes on to Today.
 const existing=await verifiedUser();
 if(existing&&(existing as {isAnonymous?:boolean}).isAnonymous!==true)return 'member';
 const id=existing?.id??(await p.auth.api.signInAnonymous({headers:await headers()}))?.user?.id;
 if(!id)return false;
 if(process.env.RECALL_ONBOARDING!=='1'){
  await onceAs(id,'select traps.join_as_guest()');
  return 'guest';
 }
 const c=await p.reviewDb.connect();
 let needsOnboarding=false;
 try{
  await beginAs(c,id);
  await c.query('select traps.join_as_guest()');
  const ob=await c.query<{r:{completedAt:string|null;skippedAt:string|null;hasActivity:boolean}|null}>('select traps.onboarding_state() as r');
  const st=ob.rows[0]?.r;
  needsOnboarding=Boolean(st&&!st.completedAt&&!st.skippedAt&&!st.hasActivity);
  await c.query('commit');
 }catch(error){await c.query('rollback').catch(()=>{});throw error;}
 finally{c.release();}
 return needsOnboarding?'guest-onboarding':'guest';
}
export async function otpRequest(email:string){
 const p=provider();
 if(!p.cfg.smtp)return;
 // Scope durable limits to pre-invited accounts so random addresses cannot grow the table.
 const invited=await p.authDb.query('select id from recall_auth."user" where email=$1 and "disabledAt" is null',[email]);
 if(!invited.rowCount||!await budget(email,'send',3))return;
 await p.auth.api.sendVerificationOTP({body:{email,type:'sign-in'},headers:await headers()});
}
export async function otpVerify(email:string,otp:string){
 const invited=await provider().authDb.query('select id from recall_auth."user" where email=$1 and "disabledAt" is null',[email]);
 if(!invited.rowCount||!await budget(email,'verify',9))return false;
 const r=await provider().auth.api.signInEmailOTP({body:{email,otp},headers:await headers()});
 return Boolean(r.user.emailVerified);
}
export async function endSession(){
 await provider().auth.api.signOut({headers:await headers()});
}
async function budget(email:string,kind:string,limit:number){
 const p=provider();
 const bucket=createHmac('sha256',p.cfg.secret).update(kind+'\0'+email).digest('hex');
 const found=await p.authDb.query(`insert into recall_auth.otp_budget as b(bucket,window_base,used)
  values($1,date_bin(interval '15 minutes',now(),timestamptz '2020-01-01T00:00Z'),1)
  on conflict(bucket,window_base) do update set used=b.used+1 where b.used<$2 returning used`,[bucket,limit]);
 return Boolean(found.rowCount);
}

export { errorCode };
export type RuntimeTiming = 'rpc' | 'answer' | 'home' | 'progress' | 'daily';

async function withVerifiedSession<T>(
 run:(c:import('pg').PoolClient, userId:string, lap:()=>number)=>Promise<T>,
 timing:RuntimeTiming|undefined,
 extraMs:(ms:(n:number)=>number)=>Record<string,number>,
 meta?:{single?:true}
):Promise<T|null>{
 const log = Boolean(timing) && process.env.RECALL_PERF_LOGS === '1';
 const start = log ? performance.now() : 0;
 let auth=0, pool=0, ok=false;
 let c: import('pg').PoolClient | undefined;
 let broken=false;
 try{
  const user=await verifiedUser();
  if(log) auth=performance.now()-start;
  if(!user)return null;
  let mark=log?performance.now():0;
  const lap=()=>{
   if(!log)return 0;
   const now=performance.now();
   const elapsed=now-mark;
   mark=now;
   return elapsed;
  };
  c=await provider().reviewDb.connect();
  pool=lap();
  const result=await run(c,user.id,lap);
  ok=true;
  return result;
 }catch(error){
  // A failed statement leaves the transaction open and aborted; the commit after it never ran.
  if(c)try{await c.query('rollback');}catch{broken=true;}
  throw error;
 }finally{
  c?.release(broken);
  if(log) {
   const ms=(n:number)=>Math.round(n*10)/10;
   // Static labels and durations only: no URLs, IDs, IPs or request payloads.
   console.info(JSON.stringify({event:'recall_rpc_timing',op:timing,ok,...meta,authMs:ms(auth),poolMs:ms(pool),
    ...extraMs(ms),totalMs:ms(performance.now()-start)}));
  }
 }
}
export async function asVerified<T>(query:(c:import('pg').PoolClient)=>Promise<T>, timing?: RuntimeTiming){
 let claims=0, db=0, commit=0;
 return withVerifiedSession(
  async (c,userId,lap)=>{
   // Identity comes from a live server-side session, not a browser field or JWT claim.
   await beginAs(c,userId);
   claims=lap();
   const result=await query(c);
   db=lap();
   await c.query('commit');
   commit=lap();
   return result;
  },
  timing,
  ms=>({claimsMs:ms(claims),dbMs:ms(db),commitMs:ms(commit)})
 );
}

/**
 * Runs one parameter-free statement as the verified user in a single round trip: begin, the
 * identity claim, the statement and commit go to Postgres as one simple-protocol message, where
 * asVerified needs three. Page reads take no parameters, so this is what most taps use. `sql` must
 * be a constant from this codebase (never user input) and a single statement.
 */
export async function asVerifiedOnce<T>(sql:string, timing?: RuntimeTiming):Promise<{rows:T[]}|null>{
 if(sql.includes(';'))throw new Error('asVerifiedOnce takes a single statement');
 let db=0;
 return withVerifiedSession(
  async (c,userId,lap)=>{
   const results=await c.query(`begin; ${claimsSql(userId)}; ${sql}; commit`) as unknown as import('pg').QueryResult[];
   db=lap();
   return {rows:results[2].rows as T[]};
  },
  timing,
  ms=>({dbMs:ms(db)}),
  {single:true}
 );
}

/**
 * Runs one parameterized statement as the verified user in a single pipelined round trip:
 * begin + claims, the parameterized statement, and commit are flushed together on `reviewDb`
 * (`pipeline: true`). Caller SQL executes verbatim without query rewriting.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function asVerifiedPipelined<T = any>(sql:string, args:unknown[], timing?: RuntimeTiming):Promise<{rows:T[]}|null>{
 const log = Boolean(timing) && process.env.RECALL_PERF_LOGS === '1';
 const start = log ? performance.now() : 0;
 let auth=0, pool=0, db=0, ok=false;
 try{
  const user=await verifiedUser();
  if(log) auth=performance.now()-start;
  if(!user)return null;
  let mark=log?performance.now():0;
  const result=await runVerifiedPipelined<T>(
   ()=>provider().reviewDb.connect(),
   user.id,
   sql,
   args,
   log?{
    onConnected:()=>{ pool=performance.now()-mark; mark=performance.now(); },
    onSettled:()=>{ db=performance.now()-mark; },
   }:undefined,
  );
  ok=true;
  return result;
 }finally{
  if(log) {
   const ms=(n:number)=>Math.round(n*10)/10;
   // Static labels and durations only: no URLs, IDs, IPs or request payloads.
   console.info(JSON.stringify({event:'recall_rpc_timing',op:timing,ok,pipelined:true,authMs:ms(auth),poolMs:ms(pool),
    dbMs:ms(db),totalMs:ms(performance.now()-start)}));
  }
 }
}

/**
 * Runs multiple parameter-free constant statements as the verified user in a single
 * simple-protocol round trip on one `reviewDb` checkout (`begin; claims; sql1; ...; commit`).
 * Eliminates multi-checkout pool queuing on pages that load several independent RPCs.
 */
export async function asVerifiedOnceBatch(sqls:readonly string[], timing?: RuntimeTiming):Promise<{rows:unknown[]}[]|null>{
 const log = Boolean(timing) && process.env.RECALL_PERF_LOGS === '1';
 const start = log ? performance.now() : 0;
 let auth=0, pool=0, db=0, ok=false;
 try{
  const user=await verifiedUser();
  if(log) auth=performance.now()-start;
  if(!user)return null;
  let mark=log?performance.now():0;
  const result=await runVerifiedOnceBatch(
   ()=>provider().reviewDb.connect(),
   user.id,
   sqls,
   log?{
    onConnected:()=>{ pool=performance.now()-mark; mark=performance.now(); },
    onSettled:()=>{ db=performance.now()-mark; },
   }:undefined,
  );
  ok=true;
  return result;
 }finally{
  if(log) {
   const ms=(n:number)=>Math.round(n*10)/10;
   // Static labels and durations only: no URLs, IDs, IPs or request payloads.
   console.info(JSON.stringify({event:'recall_rpc_timing',op:timing,ok,single:true,batch:true,authMs:ms(auth),poolMs:ms(pool),
    dbMs:ms(db),totalMs:ms(performance.now()-start)}));
  }
 }
}
export async function entries(tier:string|null,unit:string|null,anchor:string|null,back:boolean){
 const size=25;
 const r=await asVerifiedPipelined('select * from study_api.review_queue_window($1::int,$2::text,$3::text,$4::uuid,$5::boolean)',[size,tier,unit,anchor,back]);
 if(!r)return null;
 const {rows}=r;
 const window=rows.slice(0,size);
 if(back)window.reverse();
 const hasEarlier=back?rows.length>size:!!anchor;
 const hasLater=back?!!anchor:rows.length>size;
 return {rows:window,before:hasEarlier?window[0]?.version_id??null:null,after:hasLater?window.at(-1)?.version_id??null:null};
}
export async function review(input:{versionId:string;decision:'approve'|'reject';rationale:string;checklist:boolean[];seconds:number}){
 const r=await asVerifiedPipelined('select study_api.submit_review($1::uuid,$2,$3,$4::boolean[],$5::integer)',[input.versionId,input.decision,input.rationale.trim(),input.checklist,input.seconds]);
 return r&&true;
}

export type ReleaseReadiness={notes:number;questions:number;in_review:number;rejected:number;approved:number;missing_rights:number;eligible:number;released:number;verified_reviewers:number};
export async function canViewReadiness(){
 const r=await asVerifiedOnce<{allowed?:boolean}>('select study_api.can_view_readiness() as allowed');
 return r&&Boolean(r.rows[0]?.allowed);
}
export async function releaseReadiness(){
 const r=await asVerifiedOnce<ReleaseReadiness>('select * from study_api.release_readiness()');
 return r&&r.rows[0];
}
export type ReadinessDetail={eligibleNotReleased:number;releasedNowBlocked:number;approvedHeld:number;transferProposals:number;
 supersededInRelease:number;holdReasons:{reason:string;count:number}[];byKind:Record<string,{approved:number;released:number}>};
export async function readinessDetail(){
 const r=await asVerifiedOnce<{d:ReadinessDetail}>('select study_api.release_readiness_detail() as d');
 return r&&r.rows[0]?.d;
}
