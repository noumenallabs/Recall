import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
test('review fixture: checklist, scoped decision, queue and accessibility',async ({page},info)=>{
 await page.goto('/');
 await expect(page.getByRole('heading',{name:'Review desk'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Approve fixture'})).toBeDisabled();
 await page.screenshot({path:`test-results/review-${info.project.name}.png`,fullPage:true});
 await page.keyboard.press('Tab');
 await expect(page.getByRole('link',{name:'Skip to workspace'})).toBeFocused();
 const report=await new AxeBuilder({page}).analyze();
 expect(report.violations.map(v=>v.id)).toEqual([]);
 for(const checkbox of await page.getByRole('checkbox').all())await checkbox.check();
 await page.getByRole('textbox',{name:'Decision rationale'}).fill('Fictional workflow fixture.');
 await page.getByRole('button',{name:'Approve fixture'}).click();
 await expect(page.getByRole('status')).toHaveText(/^Approval recorded for this fixture only\. Nothing was published\. \(Approved: item M0-001, version fixture-\.\)$/);
 await expect(page.getByText('1 open')).toBeVisible();
 await expect(page.getByRole('heading',{name:/Worked example: check a concept note/})).toBeVisible();
 await page.getByRole('textbox',{name:'Decision rationale'}).fill('Missing anchor in fictional fixture.');
 await page.getByRole('button',{name:'Request changes'}).click();
 await expect(page.getByText('0 open')).toBeVisible();
 await expect(page.getByRole('heading',{name:'You’re caught up'})).toBeVisible();
 await page.screenshot({path:`test-results/review-empty-${info.project.name}.png`,fullPage:true});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(info.project.name==='mobile'?360:1440);
});

test('review fixture: a draft survives a reload, and Skip for now records nothing',async ({page})=>{
 await page.goto('/');
 await expect(page.getByText('Risk tier B · Question')).toBeVisible();
 await page.getByRole('checkbox').first().check();
 await page.getByRole('textbox',{name:'Decision rationale'}).fill('Half-written note.');
 await page.reload();
 await expect(page.getByRole('textbox',{name:'Decision rationale'})).toHaveValue('Half-written note.');
 await expect(page.getByRole('checkbox').first()).toBeChecked();
 await page.getByRole('button',{name:'Skip for now'}).click();
 await expect(page.getByRole('status')).toHaveText(/Skipped item M0-001 for now\. Nothing was recorded/);
 await expect(page.getByRole('heading',{name:/Worked example: check a concept note/})).toBeVisible();
 await expect(page.getByText('2 open')).toBeVisible();
});
