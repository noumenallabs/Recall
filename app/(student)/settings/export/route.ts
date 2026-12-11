import {myRole} from '../../../../lib/traps';
import {asVerified} from '../../../../lib/session';

export const dynamic='force-dynamic';
export async function GET(){
 if(await myRole().catch(()=>undefined)!=='student')return new Response('Not found',{status:404,headers:{'cache-control':'no-store'}});
 const data=await asVerified(async db=>{
  const {rows}=await db.query("select traps.export_my_data() || jsonb_build_object('questionIssues',traps.export_my_question_issues()) as r");
  return rows[0]?.r??null;
 });
 if(!data)return new Response('Not found',{status:404,headers:{'cache-control':'no-store'}});
 return new Response(JSON.stringify(data,null,1),{headers:{'content-type':'application/json; charset=utf-8','content-disposition':'attachment; filename="recall-my-data.json"','cache-control':'no-store'}});
}
