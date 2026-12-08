// Test-only disposable native PostgreSQL and loopback SMTP, with fictional identities.
import {PG} from './native-tools.mjs';
import {Pool} from 'pg';
import {createServer as tcp} from 'node:net';
import {createServer as http} from 'node:http';
import {mkdtemp,readdir,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {records as cardiovascularDrafts} from '../../content/cardiovascular-draft/draft.mjs';
const data=await mkdtemp(join(tmpdir(),'recall-pg-'));
let db;
const messages=new Map();
let smtp, server;
try{
 await PG('initdb',['-D',data,'-A','trust','-U','recall_owner','--no-locale','--encoding=UTF8']);
 await PG('pg_ctl',['-D',data,'-l',join(data,'pg.log'),'-o',`-h 127.0.0.1 -p 4183 -c unix_socket_directories=`,'-w','start']);
 db=new Pool({connectionString:'postgres://recall_owner@127.0.0.1:4183/postgres'});
 for(const file of ['postgres/bootstrap-roles.sql',...(await readdir('postgres/migrations')).filter(x=>x.endsWith('.sql')).sort().map(x=>'postgres/migrations/'+x)]){
  await db.query(await readFile(file,'utf8'));
 }
 await db.query('create role recall_review_test login in role recall_web; create role recall_auth_test login in role recall_auth_runtime; alter role recall_auth_test in database postgres set search_path=recall_auth');
 const denied=async (role,statement)=>{
  const pool=new Pool({connectionString:'postgres://'+role+'@127.0.0.1:4183/postgres',max:1});
  try{await assert.rejects(pool.query(statement),error=>error.code==='42501');}finally{await pool.end();}
 };
 await denied('recall_review_test','select * from recall_auth.session');
 await denied('recall_review_test','select study_api.release(array[]::uuid[])');
 await denied('recall_review_test','select study_api.draft(null,null,null,null,null)');
 await denied('recall_auth_test','select * from gate.members');
 await denied('recall_auth_test','select * from study_api.review_entries()');
 await denied('recall_auth_test',"insert into recall_auth.\"user\" (id,name,email) values (gen_random_uuid(),'a','a@fixture.invalid')");
 await db.query(`insert into recall_auth."user"(email,name,"disabledAt") values('revoked@fixture.invalid','Revoked',now())`);
 const users=['reviewer','student','author','lead'];
 const id=n=>`10000000-0000-4000-8000-00000000000${n+1}`;
 for(const [i,name] of users.entries()){
  await db.query('insert into recall_auth."user" (id,name,email) values ($1,$2,$3)',[id(i),name,name+'@fixture.invalid']);
  await db.query('insert into gate.members values($1,$2,$3)',[id(i),i===2?'agent_service':i===3?'lead_reviewer':name,(i===0||i===3)?new Date().toISOString():null]);
 }
 const c=await db.connect();
 try{
  await c.query('begin');
  await c.query('set local role recall_agent');
  await c.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:id(2)})]);
  if(process.env.RECALL_TEST_DRAFT_PACKET==='1'){
  await c.query('select * from study_api.import_draft_packet($1,$2::jsonb)',['cardiovascular-foundations-draft-v1',JSON.stringify(cardiovascularDrafts)]);
 } else {
 await c.query("select study_api.draft('question','B','normal',$1)",[{title:'Synthetic staging item',prompt:'Fictional data for an invite-only review flow.',anchors:[{label:'Example evidence',url:'https://example.com/reference'},{label:'Invalid link',url:'javascript:invalid'}]}]);
 }
  await c.query('commit');
 }finally{c.release();}
 smtp=tcp(s=>{
  let buf='',body=null,to='';
  s.setEncoding('utf8');s.write('220 localhost fixture ESMTP\r\n');
  s.on('data',d=>{
   buf+=d;
   let at;
   while((at=buf.indexOf('\n'))>=0){
    const line=buf.slice(0,at).replace(/\r$/,'');buf=buf.slice(at+1);
    if(body!==null){
     if(line!=='.'){body+=line+'\n';continue;}
     const otp=body.match(/\b\d{6}\b/)?.[0];
     if(otp)messages.set(to,otp);body=null;s.write('250 accepted\r\n');continue;
    }
    if(/^EHLO|^HELO/i.test(line)){s.write('250 localhost\r\n');continue;}
    if(/^MAIL FROM:/i.test(line)){s.write('250 OK\r\n');continue;}
    const recipient=line.match(/^RCPT TO:\s*<([^>]+)>/i);
    if(recipient){to=recipient[1];s.write('250 OK\r\n');continue;}
    if(/^DATA$/i.test(line)){body='';s.write('354 End with .\r\n');continue;}
    if(/^QUIT$/i.test(line)){s.end('221 bye\r\n');continue;}
    s.write('500 unexpected command\r\n');
   }
  });
 });
 await new Promise((resolve,reject)=>smtp.once('error',reject).listen(4184,'127.0.0.1',resolve));
 server=http((req,res)=>{
  const code=messages.get(new URL(req.url,'http://localhost').searchParams.get('email'));
  res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
  res.end(JSON.stringify({ok:true,code:code??null}));
 });
 await new Promise((resolve,reject)=>server.once('error',reject).listen(4181,'127.0.0.1',resolve));
 await new Promise(resolve=>{process.once('SIGTERM',resolve);process.once('SIGINT',resolve)});
}finally{
 server?.close();smtp?.close();
 await db?.end();
 try{await PG('pg_ctl',['-D',data,'-w','-m','immediate','stop']);}catch{}
 await rm(data,{recursive:true,force:true});
}
