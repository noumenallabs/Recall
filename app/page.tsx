import {headers} from 'next/headers';
import ReviewDesk from './review-desk';
import Access from './access';
import Today from '../components/student/Today';
import {canViewReadiness,entries,errorCode,guestMode} from '../lib/session';
import {configured,home,myRole,overview,progress} from '../lib/traps';
import {decodeQueue} from '../lib/queue';
import {AppBar,BottomNav,TopNav,buttonClassName} from '../components/ui';

export const dynamic='force-dynamic';
type Search=Promise<Record<string,string|string[]|undefined>>;
const one=(v:string|string[]|undefined)=>typeof v==='string'?v:null;
const uuid=/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;

function Shell({title,children}:{title:string;children:React.ReactNode}){
 return <main className="accessmain"><article><p className="eyebrow">RECALL</p><h1>{title}</h1>{children}</article></main>;
}

export default async function Home({searchParams}:{searchParams:Search}){
 await headers();
 if(process.env.LOCAL_FIXTURE_PREVIEW==='1')return <ReviewDesk preview/>;
 if(!configured())return <Shell title="Recall isn’t available here"><p>This deployment has no private configuration, so it shows no content.</p></Shell>;
 let role;
 try{role=await myRole();}catch{return <Shell title="Recall couldn’t load"><p>Refresh to try again.</p></Shell>;}
 if(role===undefined&&guestMode())return <Shell title="NEET-PG practice that remembers what you miss"><p>A short set of reviewed questions every day. Questions you miss come back tomorrow; ones you know come back later. Start with a 20-question baseline, and see what stuck after 30 days. No account needed: your progress stays in this browser.</p>{one((await searchParams).guest)==='failed'&&<p className="notice" role="alert">Recall couldn’t start. Try again.</p>}<form method="post" action="/start"><button className={buttonClassName('primary','lg','student-cta')}>Start</button></form></Shell>;
 if(role===undefined)return <Shell title="Sign in to Recall"><p>Recall is invite-only during the pilot. Enter your invited email to get a sign-in code.</p><Access/></Shell>;
 if(role==='student'){
  const [data,prog,h]=await Promise.all([overview(),progress(),home()]);
  if(!data||!prog||!h)return <Shell title="Sign in to Recall"><Access/></Shell>;
  return <><AppBar as="p" title="Recall" right={<TopNav/>}/><main className="student-main"><Today overview={data} progress={prog} home={h}/></main><BottomNav/></>;
 }
 if(role!=='reviewer'&&role!=='lead_reviewer')return <Shell title="Access required"><p>Your account isn’t set up for Recall yet. Contact the pilot team.</p><form action={(await import('./actions')).signOut} className="signout"><button>Sign out</button></form></Shell>;
 const q=await searchParams;
 const tier=['A','B','C'].includes(one(q.tier)??'')?one(q.tier):null;
 const unit=/^[A-Z]{2,3}[0-9]{2}$|^[A-Z]{3}-[a-z0-9-]{1,72}$/.test(one(q.unit)??'')?one(q.unit):null;
 const before=uuid.test(one(q.before)??'')?one(q.before):null;
 const after=uuid.test(one(q.after)??'')?one(q.after):null;
 try{
  const page=await entries(tier,unit,before??after,Boolean(before));
  if(!page)return <Shell title="Sign in to Recall"><Access/></Shell>;
  const readiness=await canViewReadiness().catch(()=>false);
  return <ReviewDesk items={decodeQueue(page.rows)} showReadiness={Boolean(readiness)} pagination={{tier,unit,anchor:before??after,before:page.before,after:page.after}}/>;
 }catch(e){
  if(errorCode(e)==='42501')return <Shell title="Reviewer access required"><p>Your reviewer credentials haven’t been verified yet.</p></Shell>;
  return <Shell title="The review queue couldn’t load"><p>Refresh to try again.</p></Shell>;
 }
}
