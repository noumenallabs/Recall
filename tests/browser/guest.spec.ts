import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {Pool} from 'pg';

// Guest mode (RECALL_GUEST_MODE=1): no sign-in. Seeded by native-staging.mjs (RECALL_TEST_TRAPS=1).
const owner=()=>new Pool({connectionString:'postgres://recall_owner@127.0.0.1:4183/postgres',max:1});

test('a visitor starts without an account, studies, and keeps progress across reloads',async({page})=>{
 await page.goto('/');
 await expect(page.getByRole('heading',{name:'NEET-PG practice that remembers what you miss'})).toBeVisible();
 await expect(page.getByLabel('Invited email')).toHaveCount(0);
 // Start is the solid primary button, not the access page's outline style.
 const start=page.getByRole('button',{name:'Start'});
 expect(await start.evaluate(el=>getComputedStyle(el).backgroundColor)).not.toBe('rgb(255, 255, 255)');
 expect((await new AxeBuilder({page}).analyze()).violations.map(v=>v.id)).toEqual([]);
 await page.getByRole('button',{name:'Start'}).click();
 await expect(page.getByRole('heading',{name:'Today’s paper',exact:true})).toBeVisible();

 await page.getByRole('link',{name:'Log the questions you got wrong'}).click();
 await page.getByLabel('Platform').fill('Fixture platform');
 await page.getByLabel('GT name').fill('Guest GT 1');
 await page.getByRole('button',{name:'Start logging traps'}).click();
 await page.getByLabel('Concept').fill('wenck');
 await page.getByRole('option',{name:/Wenckebach \(Mobitz I\)/}).click();
 await expect(page.getByText(/1 trap/).first()).toBeVisible();
 await page.getByRole('button',{name:'Done'}).click();
 await expect(page.getByRole('heading',{name:/1 trap found/})).toBeVisible();

 // Same browser, fresh load: the progress is still there.
 await page.goto('/traps');
 await expect(page.getByText('Wenckebach (Mobitz I)')).toBeVisible();
 await page.goto('/study');
 await expect(page.getByText('Fixture core idea.',{exact:false})).toBeVisible();
 expect(await page.content()).not.toContain('answerIndex');

 // Settings says progress is tied to this browser; Start over begins a new guest.
 await page.goto('/settings');
 await expect(page.getByText(/progress is tied to this browser/)).toBeVisible();
 await page.getByRole('button',{name:'Start over'}).click();
 await expect(page.getByRole('heading',{name:'NEET-PG practice that remembers what you miss'})).toBeVisible();
});

test('baseline check, then daily practice and progress; keys stay on the server',async({page})=>{
 const bodies:string[]=[];
 page.on('response',async r=>{if(r.request().method()==='POST'){try{bodies.push(await r.text());}catch{}}});
 await page.goto('/');
 await page.getByRole('button',{name:'Start'}).click();
 await expect(page.getByRole('heading',{name:'Start with a 20-question baseline'})).toBeVisible();
 // A second Start (double tap, back button) keeps this guest instead of failing.
 const again=await page.request.post('/start',{headers:{'sec-fetch-site':'same-origin'},maxRedirects:0});
 expect(again.status()).toBe(303);
 expect(again.headers()['location']).toBe('/');
 await page.reload();
 await expect(page.getByRole('heading',{name:'Start with a 20-question baseline'})).toBeVisible();
 await expect(page.getByRole('link',{name:'Mark sheet'}).first()).toBeVisible();
 await expect(page.getByRole('link',{name:'Mock tests'}).first()).toBeVisible();
 expect((await new AxeBuilder({page}).analyze()).violations.map(v=>v.id)).toEqual([]);
 await page.getByRole('link',{name:'Take the baseline'}).click();

 // The fixture bank has 3 released questions, so the baseline has 3.
 await expect(page.getByText('Question 1 of 3')).toBeVisible();
 expect(await page.content()).not.toContain('answerIndex');
 expect(await page.content()).not.toContain('Fixture rationale');
 // The first answer reaches the server and is saved, but its response is lost (a phone losing
 // signal). The app sends it again with the same request key and shows the saved result.
 let dropped=0;
 await page.route('**/diagnostic',async route=>{
  if(dropped===0&&route.request().method()==='POST'&&route.request().headers()['next-action']){
   dropped++;
   await route.fetch();
   await route.abort('connectionreset');
  }else await route.fallback();
 });
 for(const [i,option] of ['B','A','B'].entries()){
  await expect(page.getByText(`Question ${i+1} of 3`)).toBeVisible();
  // Question 2 by keyboard: a number key picks the option, Enter on the focused confidence checks.
  if(i===1)await page.keyboard.press(String(option.charCodeAt(0)-64));
  else await page.getByRole('button',{name:new RegExp(`Fixture option ${option}`)}).click();
  await page.getByRole('radio',{name:i===1?'Sure':'Unsure',exact:true}).click();
  if(i===1)await page.keyboard.press('Enter');
  else await page.getByRole('button',{name:'Check'}).click();
  await expect(page.getByText(option==='B'?'Correct.':/Not this one/).first()).toBeVisible();
  if(i===0)expect((await new AxeBuilder({page}).analyze()).violations.map(v=>v.id)).toEqual([]);
  await page.getByRole('button',{name:i<2?'Next question':'See result'}).click();
 }
 await expect(page.getByRole('heading',{name:'Baseline done.'})).toBeVisible();
 expect(dropped).toBe(1);
 await page.unrouteAll();
 await expect(page.getByText('2 of 3 right.',{exact:false})).toBeVisible();
 await expect(page.getByText(/You were sure but wrong on Wenckebach/)).toBeVisible();
 for(const b of bodies.filter(b=>b.includes('Fixture stem')&&!b.includes('rationale')))expect(b).not.toContain('answerIndex');

 // Every released question has been answered once, so nothing is due today.
 await page.getByRole('link',{name:'Start today’s paper'}).click();
 await expect(page.getByRole('heading',{name:'Nothing to practise right now.'})).toBeVisible();

 await page.goto('/progress');
 await expect(page.getByRole('heading',{name:'Mark sheet'})).toBeVisible();
 await expect(page.getByText('2/3')).toHaveCount(2);
 await expect(page.getByText(/opens \d+ \w+/)).toBeVisible();
 expect((await new AxeBuilder({page}).analyze()).violations.map(v=>v.id)).toEqual([]);
 await page.goto('/');
 await expect(page.getByRole('heading',{name:'Today’s paper'})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Start with a 20-question baseline'})).toHaveCount(0);
 await page.goto('/recheck');
 await expect(page.getByText(/opens on/)).toBeVisible();

 // All questions: every released question by subject, with no cap or cool-down.
 await page.goto('/');
 await page.getByRole('link',{name:'Questions',exact:true}).first().click();
 await expect(page.getByRole('heading',{name:'All questions'})).toBeVisible();
 await expect(page.getByText(/3 of 3 answered · 1 to fix/)).toBeVisible();
 expect((await new AxeBuilder({page}).analyze()).violations.map(v=>v.id)).toEqual([]);
 await page.getByRole('link',{name:/3 of 3 answered/}).click();
 await expect(page.getByRole('link',{name:/^New questions/})).toHaveCount(0);
 expect((await new AxeBuilder({page}).analyze()).violations.map(v=>v.id)).toEqual([]);
 await page.getByRole('link',{name:'Fix my mistakes (1)'}).click();
 await expect(page.getByText('Question 1 of 1')).toBeVisible();
 expect(await page.content()).not.toContain('answerIndex');
 await page.getByRole('button',{name:/Fixture option B/}).click();
 await page.getByRole('radio',{name:'Sure',exact:true}).click();
 await page.getByRole('button',{name:'Check'}).click();
 await expect(page.getByText('Correct.').first()).toBeVisible();
 await page.getByRole('button',{name:'See result'}).click();
 await expect(page.getByRole('heading',{name:'1 of 1 right.'})).toBeVisible();
 // The set cleared the last mistake: no dead-end "Next 20", but a way on.
 await expect(page.getByText('That clears the mistakes in Medicine.')).toBeVisible();
 await expect(page.getByRole('link',{name:/^Next \d+ question/})).toHaveCount(0);
 await expect(page.getByRole('listitem').filter({hasText:'Question 1: right, and sure'})).toHaveCount(1);
 expect((await new AxeBuilder({page}).analyze()).violations.map(v=>v.id)).toEqual([]);
 await page.getByRole('link',{name:'Back to Medicine'}).click();
 // Concepts: the map's key filters the list, and search narrows it.
 await page.getByRole('button',{name:/^Done/}).click();
 await expect(page.locator('.concept-row')).toHaveCount(1);
 await page.getByRole('button',{name:/^All/}).click();
 await page.getByLabel('Find a concept').fill('nothing like this');
 await expect(page.getByText('No concepts match.',{exact:false})).toBeVisible();
 await page.getByLabel('Find a concept').fill('');
 await page.getByRole('link',{name:'Random from all 3'}).click();
 await expect(page.getByText('Question 1 of 3')).toBeVisible();
 // Exit goes back to the subject, not Home.
 await expect(page.getByRole('link',{name:'Exit'})).toHaveAttribute('href','/bank/Medicine');
 // After Check, the verdict is brought into view and takes focus.
 await page.getByRole('button',{name:/Fixture option B/}).click();
 await page.getByRole('radio',{name:'Sure',exact:true}).click();
 await page.getByRole('button',{name:'Check'}).click();
 await expect(page.locator('.student-reveal__verdict')).toBeFocused();
 await expect(page.locator('.student-reveal__verdict')).toBeInViewport();
 // The Questions page shows the last 14 days.
 await page.goto('/bank');
 await expect(page.getByRole('heading',{name:'Your last 14 days'})).toBeVisible();
 expect((await new AxeBuilder({page}).analyze()).violations.map(v=>v.id)).toEqual([]);
 // Desktop: the top bar stays one row with all five tabs.
 await page.setViewportSize({width:1280,height:800});
 for(const path of ['/bank','/settings','/traps']){
  await page.goto(path);
  expect((await page.locator('header').first().boundingBox())!.height).toBeLessThan(80);
 }
});

test('guests are students only; invited accounts cannot use the guest path',async({browser})=>{
 const db=owner();
 try{
  const guests=(await db.query(`select m.role from recall_auth."user" u join gate.members m on m.user_id=u.id where u."isAnonymous"`)).rows;
  expect(guests.length).toBeGreaterThan(0);
  expect(new Set(guests.map(r=>r.role))).toEqual(new Set(['student']));
  // The invited reviewer (not anonymous) calling join_as_guest keeps its role and is not turned into a student.
  const c=await db.connect();
  try{
   await c.query('begin');await c.query('set local role recall_web');
   await c.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:'10000000-0000-4000-8000-000000000001'})]);
   expect((await c.query('select traps.join_as_guest() r')).rows[0].r).toBe('reviewer');
   await c.query('rollback');
   // A signed-in user with no membership who is not anonymous is refused.
   await c.query('begin');await c.query('set local role recall_web');
   await c.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:'10000000-0000-4000-8000-0000000000ff'})]);
   await expect(c.query('select traps.join_as_guest()')).rejects.toMatchObject({code:'42501'});
   await c.query('rollback');
  }finally{c.release();}
 }finally{await db.end();}
 // A fresh browser (no cookie) sees the start page, never someone else's data.
 const page=await (await browser.newContext()).newPage();
 await page.goto('/traps');
 expect(new URL(page.url()).pathname).toBe('/');
 await expect(page.getByRole('heading',{name:'NEET-PG practice that remembers what you miss'})).toBeVisible();
});

test('Start works before scripts load (JavaScript off), and cross-site posts are refused',async({browser,request})=>{
 const ctx=await browser.newContext({javaScriptEnabled:false});
 const page=await ctx.newPage();
 await page.goto('/');
 await page.getByRole('button',{name:'Start'}).click();
 await expect(page.getByRole('heading',{name:'Today’s paper',exact:true})).toBeVisible();
 expect((await ctx.cookies()).some(c=>c.name.endsWith('session_token')&&c.httpOnly)).toBeTruthy();
 await ctx.close();
 const forged=await request.post('/start',{headers:{origin:'https://evil.example'},maxRedirects:0});
 expect(forged.status()).toBe(403);
 const forgedFetch=await request.post('/start',{headers:{'sec-fetch-site':'cross-site',origin:'null'},maxRedirects:0});
 expect(forgedFetch.status()).toBe(403);
});
