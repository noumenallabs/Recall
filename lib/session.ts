import 'server-only';
import { betterAuth } from 'better-auth';
import { anonymous, emailOTP } from 'better-auth/plugins';
import { nextCookies } from 'better-auth/next-js';
import { Pool } from 'pg';
import { createTransport } from 'nodemailer';
import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { headers } from 'next/headers';
import { cache } from 'react';
import { INVITED_SESSION_MAX_AGE_SECONDS, invitedSessionIsCurrent, sessionIsCurrentForRole } from './session-policy';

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
 const authDb=new Pool({connectionString:cfg.authDb,max:4});
 const reviewDb=new Pool({connectionString:cfg.reviewDb,max:4});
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
  advanced:{database:{generateId:'uuid'},useSecureCookies:cfg.origin.startsWith('https:')},
  // Anonymous visitors and upgraded/email students can use renewable sessions when guest mode
  // is enabled. verifiedUser enforces the 8-hour absolute limit for reviewers, leads, and admins.
  session:cfg.guest?{expiresIn:180*24*60*60,updateAge:24*60*60,cookieCache:{enabled:false}}:{expiresIn:INVITED_SESSION_MAX_AGE_SECONDS,disableSessionRefresh:true,cookieCache:{enabled:false}},
  plugins:[...(otp?[otp]:[]),...(cfg.guest?[anonymous({emailDomainName:'guest.recall.invalid',disableDeleteAnonymousUser:true})]:[]),nextCookies()]
 });
 return {cfg,authDb,reviewDb,auth,mail};
}
let runtime:ReturnType<typeof build>|undefined;
const provider=()=>runtime??=build();

async function roleForUser(userId:string):Promise<string|null>{
 const c=await provider().reviewDb.connect();
 try{
  const results=await c.query(`begin; ${claimsSql(userId)}; select traps.whoami() as r; commit`) as unknown as import('pg').QueryResult[];
  return (results[2]?.rows[0]?.r as string|null)??null;
 }catch{
  try{await c.query('rollback');}catch{}
  return null;
 }finally{c.release();}
}

// Memoised per request: a page and its layout share one session lookup.
export const verifiedUser=cache(async function verifiedUser(){
 const p=provider();
 const result=await p.auth.api.getSession({headers:await headers()});
 const guest=p.cfg.guest&&(result?.user as {isAnonymous?:boolean}|undefined)?.isAnonymous===true;
 if(!result||(!guest&&!result.user.emailVerified))return null;
 const active=await p.authDb.query('select id from recall_auth."user" where id=$1 and "disabledAt" is null',[result.user.id]);
 if(!active.rowCount)return null;
 if(!guest&&!invitedSessionIsCurrent(result.session.createdAt)){
  if(!p.cfg.guest)return null;
  const role=await roleForUser(result.user.id);
  if(!sessionIsCurrentForRole(role,result.session))return null;
 }
 return result.user;
});

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Opens the transaction and sets the identity claim in one round trip (the database is far
// from some app regions, so each round trip counts). The id is a validated uuid, so the
// literal is safe to inline; anything else is refused.
async function beginAs(c:import('pg').PoolClient,id:string){
 await c.query(`begin; ${claimsSql(id)}`);
}
// Starts a guest: an anonymous account (session cookie set via nextCookies) that joins as a student.
export async function startGuest(): Promise<'guest' | 'member' | false>{
 const p=provider();
 if(!p.cfg.guest)return false;
 // Reuse a live session: Better Auth refuses a second anonymous sign-in, so a guest whose first
 // Start stopped after sign-in (or a second tap) would otherwise fail every time. Joining is
 // idempotent. A signed-in account simply goes on to Today.
 const existing=await verifiedUser();
 if(existing&&(existing as {isAnonymous?:boolean}).isAnonymous!==true)return 'member';
 const id=existing?.id??(await p.auth.api.signInAnonymous({headers:await headers()}))?.user?.id;
 if(!id)return false;
 const c=await p.reviewDb.connect();
 try{
  await beginAs(c,id);
  await c.query('select traps.join_as_guest()');
  await c.query('commit');
 }catch(error){await c.query('rollback').catch(()=>{});throw error;}
 finally{c.release();}
 return 'guest';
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
async function budget(key:string,kind:string,limit:number){
 const p=provider();
 const bucket=createHmac('sha256',p.cfg.secret).update(kind+'\0'+key).digest('hex');
 const found=await p.authDb.query(`insert into recall_auth.otp_budget as b(bucket,window_base,used)
  values($1,date_bin(interval '15 minutes',now(),timestamptz '2020-01-01T00:00Z'),1)
  on conflict(bucket,window_base) do update set used=b.used+1 where b.used<$2 returning used`,[bucket,limit]);
 return Boolean(found.rowCount);
}

const GUEST_UPGRADE_OTP_TTL_SECONDS = 300;
const GUEST_UPGRADE_MAX_ATTEMPTS = 3;
const GUEST_CONFLICT_TTL_SECONDS = 600;

function hashSecret(secret:string,scope:string,value:string){
 return createHmac('sha256',secret).update(scope+'\0'+value).digest('hex');
}
function safeEqualHex(a:string,b:string){
 if(a.length!==b.length)return false;
 return timingSafeEqual(Buffer.from(a,'utf8'),Buffer.from(b,'utf8'));
}
async function activeGuestUser(){
 const p=provider();
 if(!p.cfg.guest||!p.cfg.smtp||!p.mail)return null;
 const user=await verifiedUser();
 if(!user||(user as {isAnonymous?:boolean}).isAnonymous!==true)return null;
 return user;
}

export async function guestUpgradeOtpRequest(rawEmail:string):Promise<boolean>{
 const guest=await activeGuestUser();
 if(!guest)return false;
 const email=rawEmail.trim().toLowerCase();
 if(!email||email.length>254||email.endsWith('@guest.recall.invalid'))return false;
 const p=provider();
 // Enforce both per-guest and per-email rate limits in recall_auth.otp_budget.
 const guestAllowed=await budget(`guest:${guest.id}`,'upgrade-send',5);
 if(!guestAllowed)return false;
 const emailAllowed=await budget(email,'upgrade-send',3);
 if(!emailAllowed)return false;

 const otp=String(randomInt(0,1_000_000)).padStart(6,'0');
 const identifier=`guest-upgrade:${guest.id}:${email}`;
 const value=`${hashSecret(p.cfg.secret,identifier,otp)}:0`;
 await p.authDb.query('delete from recall_auth.verification where identifier=$1',[identifier]);
 await p.authDb.query(
  `insert into recall_auth.verification(id,identifier,value,"expiresAt","createdAt","updatedAt")
   values(gen_random_uuid(),$1,$2,now()+($3::int * interval '1 second'),now(),now())`,
  [identifier,value,GUEST_UPGRADE_OTP_TTL_SECONDS]
 );
 await p.mail!.sendMail({
  from:p.cfg.from!,
  to:email,
  subject:'Your Recall verification code',
  text:`Your Recall verification code is ${otp}. It expires in five minutes. If you did not request it, ignore this message.`
 });
 return true;
}

export type GuestUpgradeVerifyResult=
 | {status:'upgraded';email:string}
 | {status:'conflict';email:string;conflictToken:string;canMerge:boolean}
 | {status:'invalid'};

export async function guestUpgradeOtpVerify(rawEmail:string,rawOtp:string):Promise<GuestUpgradeVerifyResult>{
 const guest=await activeGuestUser();
 if(!guest)return {status:'invalid'};
 const email=rawEmail.trim().toLowerCase();
 const otp=rawOtp.trim();
 if(!email||email.length>254||email.endsWith('@guest.recall.invalid')||!/^\d{6}$/.test(otp))return {status:'invalid'};
 const p=provider();
 // Enforce both per-guest and per-email verification rate limits.
 const guestAllowed=await budget(`guest:${guest.id}`,'upgrade-verify',9);
 if(!guestAllowed)return {status:'invalid'};
 const emailAllowed=await budget(email,'upgrade-verify',9);
 if(!emailAllowed)return {status:'invalid'};

 const identifier=`guest-upgrade:${guest.id}:${email}`;
 const found=await p.authDb.query<{id:string;value:string}>(
  `update recall_auth.verification
   set value=split_part(value,':',1)||':'||((split_part(value,':',2))::int+1)::text,
       "updatedAt"=now()
   where id=(
    select id from recall_auth.verification
    where identifier=$1 and "expiresAt">now() and (split_part(value,':',2))::int<$2
    order by "createdAt" desc limit 1
   )
   returning id,value`,
  [identifier,GUEST_UPGRADE_MAX_ATTEMPTS]
 );
 if(!found.rowCount)return {status:'invalid'};
 const row=found.rows[0];
 const [storedHash,attemptsStr]=row.value.split(':');
 const attempts=Number(attemptsStr);
 const expectedHash=hashSecret(p.cfg.secret,identifier,otp);
 if(!storedHash||!safeEqualHex(storedHash,expectedHash)){
  if(attempts>=GUEST_UPGRADE_MAX_ATTEMPTS){
   await p.authDb.query('delete from recall_auth.verification where id=$1',[row.id]);
  }
  return {status:'invalid'};
 }
 await p.authDb.query('delete from recall_auth.verification where id=$1',[row.id]);

 const upgraded=await p.authDb.query<{status:string}>('select recall_auth.upgrade_guest($1::uuid,$2::text) as status',[guest.id,email]);
 if(upgraded.rows[0]?.status==='upgraded'){
  return {status:'upgraded',email};
 }

 // Email already belongs to another account: issue a short-lived single-use conflict token.
 const existing=await p.authDb.query<{id:string;disabledAt:Date|null}>(
  'select id,"disabledAt" from recall_auth."user" where email=$1',[email]
 );
 if(!existing.rowCount||existing.rows[0].disabledAt!==null||existing.rows[0].id===guest.id){
  return {status:'invalid'};
 }
 const targetId=existing.rows[0].id;
 let canMerge=false;
 const c=await p.reviewDb.connect();
 try{
  await beginAs(c,guest.id);
  const res=await c.query<{ok:boolean}>('select traps.is_mergeable_student($1::uuid) as ok',[targetId]);
  await c.query('commit');
  canMerge=Boolean(res.rows[0]?.ok);
 }catch{
  try{await c.query('rollback');}catch{}
  canMerge=false;
 }finally{c.release();}

 const conflictToken=randomBytes(24).toString('base64url');
 const conflictId=`guest-conflict:${guest.id}:${targetId}`;
 const conflictHash=hashSecret(p.cfg.secret,conflictId,conflictToken);
 await p.authDb.query('delete from recall_auth.verification where identifier like $1',[`guest-conflict:${guest.id}:%`]);
 await p.authDb.query(
  `insert into recall_auth.verification(id,identifier,value,"expiresAt","createdAt","updatedAt")
   values(gen_random_uuid(),$1,$2,now()+($3::int * interval '1 second'),now(),now())`,
  [conflictId,`${conflictHash}:${email}`,GUEST_CONFLICT_TTL_SECONDS]
 );
 return {status:'conflict',email,conflictToken,canMerge};
}

export async function guestUpgradeResolveConflict(
 conflictToken:string,
 rawEmail:string,
 mode:'merge'|'switch'
):Promise<{ok:true}|{ok:false;message:string}>{
 const guest=await activeGuestUser();
 if(!guest)return {ok:false,message:'Your guest session ended. Reload and try again.'};
 const email=rawEmail.trim().toLowerCase();
 if(!conflictToken||!email)return {ok:false,message:'Your verification expired. Request a new code and try again.'};
 const p=provider();
 const existing=await p.authDb.query<{id:string;disabledAt:Date|null}>(
  'select id,"disabledAt" from recall_auth."user" where email=$1',[email]
 );
 if(!existing.rowCount||existing.rows[0].disabledAt!==null||existing.rows[0].id===guest.id){
  return {ok:false,message:'That account is no longer available. Request a new code and try again.'};
 }
 const targetId=existing.rows[0].id;
 const conflictId=`guest-conflict:${guest.id}:${targetId}`;
 const found=await p.authDb.query<{id:string;value:string}>(
  'select id,value from recall_auth.verification where identifier=$1 and "expiresAt">now() order by "createdAt" desc limit 1',
  [conflictId]
 );
 if(!found.rowCount)return {ok:false,message:'Your verification expired. Request a new code and try again.'};
 const row=found.rows[0];
 const colonIdx=row.value.indexOf(':');
 const storedHash=colonIdx>0?row.value.slice(0,colonIdx):'';
 const storedEmail=colonIdx>0?row.value.slice(colonIdx+1):'';
 const expectedHash=hashSecret(p.cfg.secret,conflictId,conflictToken);
 if(storedEmail!==email||!safeEqualHex(storedHash,expectedHash)){
  return {ok:false,message:'Your verification expired. Request a new code and try again.'};
 }
 // Consume single-use conflict token before mutating data.
 await p.authDb.query('delete from recall_auth.verification where id=$1',[row.id]);

 if(mode==='merge'){
  const c=await p.reviewDb.connect();
  try{
   await beginAs(c,guest.id);
   await c.query('select traps.merge_guest_into_student($1::uuid)',[targetId]);
   await c.query('commit');
  }catch(error){
   try{await c.query('rollback');}catch{}
   const code=errorCode(error);
   return {ok:false,message:code==='42501'?'This account cannot merge guest study history. You can still switch to it without merging.':'Could not merge your guest progress. Try again.'};
  }finally{c.release();}
 }

 // Establish a verified session for the existing target account via Better Auth.
 const oneTimeOtp=await p.auth.api.createVerificationOTP({body:{email,type:'sign-in'}});
 const signedIn=await p.auth.api.signInEmailOTP({body:{email,otp:oneTimeOtp},headers:await headers()});
 if(!signedIn?.user?.emailVerified){
  return {ok:false,message:'Could not sign in to that account. Try again.'};
 }

 if(mode==='merge'){
  await p.authDb.query('select recall_auth.disable_merged_guest($1::uuid)',[guest.id]);
 }else{
  await p.authDb.query('delete from recall_auth.session where "userId"=$1',[guest.id]);
 }
 return {ok:true};
}

export function errorCode(error:unknown){
 return typeof error==='object'&&error&&'code' in error&&typeof error.code==='string'?error.code:undefined;
}
export type RuntimeTiming = 'rpc' | 'answer' | 'home' | 'progress' | 'daily';

export async function asVerified<T>(query:(c:import('pg').PoolClient)=>Promise<T>, timing?: RuntimeTiming){
 const log = Boolean(timing) && process.env.RECALL_PERF_LOGS === '1';
 const start = log ? performance.now() : 0;
 let auth=0, pool=0, claims=0, db=0, commit=0, ok=false;
 let c: import('pg').PoolClient | undefined;
 let broken=false;
 try{
  const user=await verifiedUser();
  if(log) auth=performance.now()-start;
  if(!user)return null;
  let mark=log?performance.now():0;
  c=await provider().reviewDb.connect();
  if(log) { pool=performance.now()-mark; mark=performance.now(); }
  // Identity comes from a live server-side session, not a browser field or JWT claim.
  await beginAs(c,user.id);
  if(log) { claims=performance.now()-mark; mark=performance.now(); }
  const result=await query(c);
  if(log) { db=performance.now()-mark; mark=performance.now(); }
  await c.query('commit');
  if(log) commit=performance.now()-mark;
  ok=true;
  return result;
 }catch(error){
  if(c)try{await c.query('rollback');}catch{broken=true;}
  throw error;
 }finally{
  c?.release(broken);
  if(log) {
   const ms=(n:number)=>Math.round(n*10)/10;
   // Static labels and durations only: no URLs, IDs, IPs or request payloads.
   console.info(JSON.stringify({event:'recall_rpc_timing',op:timing,ok,authMs:ms(auth),poolMs:ms(pool),
    claimsMs:ms(claims),dbMs:ms(db),commitMs:ms(commit),totalMs:ms(performance.now()-start)}));
  }
 }
}
// Claims for a validated user id, as one SQL literal statement (see beginAs for why inlining is safe).
function claimsSql(id:string){
 if(!UUID.test(id))throw new Error('invalid user id');
 return `select set_config('request.jwt.claims','{"sub":"${id.toLowerCase()}"}',true)`;
}

/**
 * Runs one parameter-free statement as the verified user in a single round trip: begin, the
 * identity claim, the statement and commit go to Postgres as one simple-protocol message, where
 * asVerified needs three. Page reads take no parameters, so this is what most taps use. `sql` must
 * be a constant from this codebase (never user input) and a single statement.
 */
export async function asVerifiedOnce<T>(sql:string, timing?: RuntimeTiming):Promise<{rows:T[]}|null>{
 if(sql.includes(';'))throw new Error('asVerifiedOnce takes a single statement');
 const log = Boolean(timing) && process.env.RECALL_PERF_LOGS === '1';
 const start = log ? performance.now() : 0;
 let auth=0, pool=0, db=0, ok=false;
 let c: import('pg').PoolClient | undefined;
 let broken=false;
 try{
  const user=await verifiedUser();
  if(log) auth=performance.now()-start;
  if(!user)return null;
  let mark=log?performance.now():0;
  c=await provider().reviewDb.connect();
  if(log) { pool=performance.now()-mark; mark=performance.now(); }
  const results=await c.query(`begin; ${claimsSql(user.id)}; ${sql}; commit`) as unknown as import('pg').QueryResult[];
  if(log) db=performance.now()-mark;
  ok=true;
  return {rows:results[2].rows as T[]};
 }catch(error){
  // A failed statement leaves the transaction open and aborted; the commit after it never ran.
  if(c)try{await c.query('rollback');}catch{broken=true;}
  throw error;
 }finally{
  c?.release(broken);
  if(log) {
   const ms=(n:number)=>Math.round(n*10)/10;
   console.info(JSON.stringify({event:'recall_rpc_timing',op:timing,ok,single:true,authMs:ms(auth),poolMs:ms(pool),
    dbMs:ms(db),totalMs:ms(performance.now()-start)}));
  }
 }
}
export async function entries(tier:string|null,unit:string|null,anchor:string|null,back:boolean){
 return asVerified(async c=>{
  const size=25;
  const {rows}=await c.query('select * from study_api.review_queue_window($1::int,$2::text,$3::text,$4::uuid,$5::boolean)',[size,tier,unit,anchor,back]);
  const window=rows.slice(0,size);
  if(back)window.reverse();
  const hasEarlier=back?rows.length>size:!!anchor;
  const hasLater=back?!!anchor:rows.length>size;
  return {rows:window,before:hasEarlier?window[0]?.version_id??null:null,after:hasLater?window.at(-1)?.version_id??null:null};
 });
}
export async function review(input:{versionId:string;decision:'approve'|'reject';rationale:string;checklist:boolean[];seconds:number}){
 return asVerified(async c=>{
  await c.query('select study_api.submit_review($1::uuid,$2,$3,$4::boolean[],$5::integer)',[input.versionId,input.decision,input.rationale.trim(),input.checklist,input.seconds]);
  return true;
 });
}

export type ReleaseReadiness={notes:number;questions:number;in_review:number;rejected:number;approved:number;missing_rights:number;eligible:number;released:number;verified_reviewers:number};
export async function canViewReadiness(){
 return asVerified(async c=>Boolean((await c.query('select study_api.can_view_readiness() as allowed')).rows[0]?.allowed));
}
export async function releaseReadiness(){
 return asVerified(async c=>(await c.query<ReleaseReadiness>('select * from study_api.release_readiness()')).rows[0]);
}
export type ReadinessDetail={eligibleNotReleased:number;releasedNowBlocked:number;approvedHeld:number;transferProposals:number;
 supersededInRelease:number;holdReasons:{reason:string;count:number}[];byKind:Record<string,{approved:number;released:number}>};
export async function readinessDetail(){
 return asVerified(async c=>(await c.query<{d:ReadinessDetail}>('select study_api.release_readiness_detail() as d')).rows[0]?.d);
}
