import {asVerifiedOnce,errorCode} from '../../../../lib/session';

export const dynamic='force-dynamic';
export async function GET(){
 let r:{rows:{r:unknown}[]}|null;
 try{
  r=await asVerifiedOnce<{r:unknown}>("select traps.export_my_data() || jsonb_build_object('questionIssues',traps.export_my_question_issues()) as r",'export');
 }catch(error){
  if(errorCode(error)==='42501')return new Response('Not found',{status:404,headers:{'cache-control':'no-store'}});
  throw error;
 }
 const data=r?.rows[0]?.r??null;
 if(!data)return new Response('Not found',{status:404,headers:{'cache-control':'no-store'}});
 return new Response(JSON.stringify(data,null,1),{headers:{'content-type':'application/json; charset=utf-8','content-disposition':'attachment; filename="recall-my-data.json"','cache-control':'no-store'}});
}
