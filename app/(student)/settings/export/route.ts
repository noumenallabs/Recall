import {exportMyData,myRole} from '../../../../lib/traps';

export const dynamic='force-dynamic';
export async function GET(){
 if(await myRole().catch(()=>undefined)!=='student')return new Response('Not found',{status:404,headers:{'cache-control':'no-store'}});
 const data=await exportMyData();
 return new Response(JSON.stringify(data,null,1),{headers:{'content-type':'application/json; charset=utf-8','content-disposition':'attachment; filename="recall-my-data.json"','cache-control':'no-store'}});
}
