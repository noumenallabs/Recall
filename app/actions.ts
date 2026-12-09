'use server';
import {endSession,errorCode,otpRequest,otpVerify,review,startGuest} from '../lib/session';
import {redirect} from 'next/navigation';
import {revalidatePath} from 'next/cache';

type SignInState={step:'email'|'code';email?:string;message?:string};
const emailValid=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export async function signIn(state:SignInState,form:FormData):Promise<SignInState>{
 const step=state.step==='code'?'code':'email';
 if(form.get('different')==='1')return {step:'email'};
 const email=String(form.get('email')??'').trim().toLowerCase();
 if(email.length>254||!emailValid.test(email))return {step,message:'Enter your invited email address.'};
 if(step==='email'){
  // Generic response avoids exposing invite membership or mail delivery.
  try{await otpRequest(email);}catch{/* Do not expose provider internals. */}
  return {step:'code',email,message:'If this address is invited, a code will arrive shortly.'};
 }
 const token=String(form.get('token')??'').trim();
 if(!/^\d{6,10}$/.test(token))return {step,email,message:'Enter the numeric code from your email.'};
 let ok=false;
 try{ok=await otpVerify(email,token);}catch{/* Show only the generic failure below. */}
 if(!ok)return {step,email,message:'That code is invalid or expired. Try again or request a new code.'};
 redirect('/');
}
export async function startAsGuest(){
 let ok=false;
 try{ok=await startGuest();}catch{/* Fall through to the home page, which shows a retry. */}
 redirect(ok?'/':'/?guest=failed');
}
export async function signOut(){
 await endSession();
 redirect('/');
}
export async function submitReview(input:{versionId:string;decision:'approve'|'reject';rationale:string;checklist:boolean[];seconds:number}){
 if(!input||!/^([a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12})$/i.test(input.versionId)||!['approve','reject'].includes(input.decision)
  ||typeof input.rationale!=='string'||!input.rationale.trim()||input.rationale.length>4000
  ||!Array.isArray(input.checklist)||input.checklist.length!==3||input.checklist.some(v=>typeof v!=='boolean')
  ||!Number.isInteger(input.seconds)||input.seconds<0||input.seconds>14400)
  return {ok:false,message:'Check the review details and try again.'};
 if(input.decision==='approve'&&!input.checklist.every(Boolean))return {ok:false,message:'Complete every checklist item before approving.'};
 try{
  if(!await review(input))return {ok:false,message:'Your session ended. Reload and sign in again.'};
 }catch(error){
  const code=errorCode(error);
  return {ok:false,message:code==='42501'?'Your account does not have verified reviewer access.':code==='55000'||code==='23505'?'This version is no longer accepting your review. Refresh the queue.':'The review could not be saved. Try again.'};
 }
 revalidatePath('/');
 return {ok:true,message:input.decision==='approve'?'Approval recorded for this version. Nothing was published.':'Changes requested for this version.'};
}
