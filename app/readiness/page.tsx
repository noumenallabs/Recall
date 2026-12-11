import Link from 'next/link';
import {notFound} from 'next/navigation';
import {authConfig,errorCode,releaseReadiness,type ReleaseReadiness} from '../../lib/session';
import './readiness.css';

export const dynamic='force-dynamic';
const quantity=(n:number,label:string)=>n+' '+label+(n===1?'':'s');
async function read():Promise<ReleaseReadiness|undefined|null>{
 if(!authConfig())return null;
 try{return await releaseReadiness();}
 catch(e){if(errorCode(e)==='42501')return null;return undefined;}
}
export default async function Readiness(){
 const report=await read();
 if(report===null)notFound();
 return <><a href="#readiness" className="skip">Skip to release readiness</a>
 <header className="top"><div className="mark"><span aria-hidden="true">R</span><strong>Recall</strong></div><Link href="/review">Review queue</Link></header>
 <main id="readiness" className="readiness">
  <p className="eyebrow">PRIVATE · MEDICAL LEAD</p><h1>Release readiness</h1>
  <p>See what’s ready and what’s missing. This screen cannot approve or publish content.</p>
  {report===undefined?<p role="alert">The readiness data couldn’t load. Refresh to try again.</p>:<>
   <dl className="readiness-counts">
    <div><dt>In review</dt><dd>{report.in_review}</dd></div><div><dt>Changes requested</dt><dd>{report.rejected}</dd></div>
    <div><dt>Approved versions</dt><dd>{report.approved}</dd></div><div><dt>Approved, rights pending</dt><dd>{report.missing_rights}</dd></div>
    <div><dt>Eligible for lead release</dt><dd>{report.eligible}</dd></div><div><dt>In the active release</dt><dd>{report.released}</dd></div>
   </dl>
   <section aria-labelledby="remaining"><h2 id="remaining">Before a student pilot</h2>
    <p>{quantity(report.notes,"note")} and {quantity(report.questions,"question")} in the content queue. {quantity(report.verified_reviewers,"verified subject reviewer")}.</p>
    <p>Eligibility is specific to the reviewed version and its rights evidence. A signed pilot gate and a separate release decision are still required.</p>
   </section>
  </>}
 </main></>;
}
