import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {Pool} from 'pg';

// Guest mode (RECALL_GUEST_MODE=1): no sign-in. Seeded by native-staging.mjs (RECALL_TEST_TRAPS=1).
const owner=()=>new Pool({connectionString:'postgres://recall_owner@127.0.0.1:4183/postgres',max:1});

test('a visitor starts without an account, studies, and keeps progress across reloads',async({page})=>{
 await page.goto('/');
 await expect(page.getByRole('heading',{name:'Find the traps in your mock tests'})).toBeVisible();
 await expect(page.getByLabel('Invited email')).toHaveCount(0);
 expect((await new AxeBuilder({page}).analyze()).violations.map(v=>v.id)).toEqual([]);
 await page.getByRole('button',{name:'Start'}).click();
 await expect(page.getByRole('heading',{name:'Today'})).toBeVisible();

 await page.getByRole('link',{name:/Log your last GT|Log a GT/}).first().click();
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
 await expect(page.getByRole('heading',{name:'Find the traps in your mock tests'})).toBeVisible();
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
 await expect(page.getByRole('heading',{name:'Find the traps in your mock tests'})).toBeVisible();
});

test('Start works before scripts load (JavaScript off), and cross-site posts are refused',async({browser,request})=>{
 const ctx=await browser.newContext({javaScriptEnabled:false});
 const page=await ctx.newPage();
 await page.goto('/');
 await page.getByRole('button',{name:'Start'}).click();
 await expect(page.getByRole('heading',{name:'Today'})).toBeVisible();
 expect((await ctx.cookies()).some(c=>c.name.endsWith('session_token')&&c.httpOnly)).toBeTruthy();
 await ctx.close();
 const forged=await request.post('/start',{headers:{origin:'https://evil.example'},maxRedirects:0});
 expect(forged.status()).toBe(403);
 const forgedFetch=await request.post('/start',{headers:{'sec-fetch-site':'cross-site',origin:'null'},maxRedirects:0});
 expect(forgedFetch.status()).toBe(403);
});
