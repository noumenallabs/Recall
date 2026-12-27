import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { twoWeeksBandLabels } from "../components/student/charts/twoWeeksLayout.ts";
import {
  layoutSubjectTreemap,
  MIN_TILE_H,
  MIN_TILE_W,
  pickLabel,
  REF_H,
  REF_W,
} from "../components/student/charts/treemapLayout.ts";

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

describe("TwoWeeks single-band and two-band headers", () => {
  it("omits the in-SVG COMING UP label when past activity is absent", () => {
    const labels = twoWeeksBandLabels(false, true);
    assert.equal(labels.title, "This week");
    assert.equal(labels.meta, "coming up");
    assert.equal(labels.showDoneBandLabel, false);
    assert.equal(labels.showComingUpBandLabel, false);
  });

  it("shows both DONE and COMING UP band labels when past and future activity are present", () => {
    const labels = twoWeeksBandLabels(true, true);
    assert.equal(labels.title, "Two weeks");
    assert.equal(labels.meta, "done, then due");
    assert.equal(labels.showDoneBandLabel, true);
    assert.equal(labels.showComingUpBandLabel, true);
  });

  it("omits COMING UP when there is no future forecast", () => {
    const labels = twoWeeksBandLabels(true, false);
    assert.equal(labels.showDoneBandLabel, true);
    assert.equal(labels.showComingUpBandLabel, false);
  });

  it("TwoWeeks component gates DONE and COMING UP through twoWeeksBandLabels", () => {
    const file = src("components/student/charts/TwoWeeks.tsx");
    assert.match(file, /twoWeeksBandLabels\(hasPast,\s*future\.length > 0\)/);
    assert.match(file, /\{labels\.showComingUpBandLabel \?/);
    assert.match(file, /\{labels\.showDoneBandLabel \?/);
  });
});

describe("SubjectTreemap responsive labels and sliver overflow grouping", () => {
  const SAMPLE_BANK = [
    { subject: "Medicine", total: 1171, slipping: 3 },
    { subject: "Pathology", total: 593, slipping: 2 },
    { subject: "Pharmacology", total: 568, slipping: 1 },
    { subject: "Physiology", total: 394, slipping: 1 },
    { subject: "Anatomy", total: 223, slipping: 1 },
    { subject: "Biochemistry", total: 6, slipping: 0 },
    { subject: "Microbiology", total: 5, slipping: 1 },
  ];

  it("collects tiny sliver subjects into overflow and keeps visible tiles readable", () => {
    const { rects, overflow } = layoutSubjectTreemap(SAMPLE_BANK, REF_W, 224);
    assert.deepEqual(
      overflow.map((r) => r.subject),
      ["Biochemistry", "Microbiology"],
    );
    assert.equal(rects.length, 5);
    for (const r of rects) {
      assert.ok(
        r.width >= MIN_TILE_W,
        `${r.id} width ${r.width} >= ${MIN_TILE_W}`,
      );
      assert.ok(
        r.height >= MIN_TILE_H,
        `${r.id} height ${r.height} >= ${MIN_TILE_H}`,
      );
    }
  });

  it("returns empty overflow when all subjects fit without slivers", () => {
    const balanced = SAMPLE_BANK.slice(0, 5);
    const { rects, overflow } = layoutSubjectTreemap(balanced, REF_W, REF_H);
    assert.equal(overflow.length, 0);
    assert.equal(rects.length, 5);
  });

  it("shows Physiology in full on desktop width and Physio on narrow mobile width", () => {
    const desktop = layoutSubjectTreemap(SAMPLE_BANK, 506, 266);
    const physDesktop = desktop.rects.find((r) => r.id === "Physiology");
    assert.ok(physDesktop);
    assert.deepEqual(
      pickLabel("Physiology", physDesktop.width, physDesktop.height),
      {
        text: "Physiology",
        small: false,
      },
    );

    const mobile = layoutSubjectTreemap(SAMPLE_BANK, 350, 224);
    const physMobile = mobile.rects.find((r) => r.id === "Physiology");
    assert.ok(physMobile);
    assert.deepEqual(
      pickLabel("Physiology", physMobile.width, physMobile.height),
      {
        text: "Physio",
        small: false,
      },
    );
  });

  it("fits Anatomy cleanly without clipping on 390px and 360px phones", () => {
    // 390px viewport -> 350px treemap container (steps down to 10px so Anatomy never clips)
    const mobile390 = layoutSubjectTreemap(SAMPLE_BANK, 350, 224);
    const anat390 = mobile390.rects.find((r) => r.id === "Anatomy");
    assert.ok(anat390);
    const label390 = pickLabel("Anatomy", anat390.width, anat390.height);
    assert.equal(label390.text, "Anatomy");
    assert.equal(label390.small, true);

    // 360px viewport -> 320px treemap container (steps down to 10px so it does not clip)
    const mobile360 = layoutSubjectTreemap(SAMPLE_BANK, 320, 205);
    const anat360 = mobile360.rects.find((r) => r.id === "Anatomy");
    assert.ok(anat360);
    const label360 = pickLabel("Anatomy", anat360.width, anat360.height);
    assert.equal(label360.text, "Anatomy");
    assert.equal(label360.small, true);
  });

  it("preserves full subject names for screen readers and links overflow pill to /bank", () => {
    const file = src("components/student/charts/SubjectTreemap.tsx");
    assert.match(file, /ResizeObserver/);
    assert.match(
      file,
      /label && label\.text !== row\.subject \? row\.subject : null/,
    );
    assert.match(file, /href="\/bank"/);
    assert.match(file, /className="h2-treemap__overflow"/);
  });
});

describe("BottomNav mobile spacing and uniform icon alignment", () => {
  it("uses a uniform 24px icon box and keeps all four consolidated primary tab labels", () => {
    const nav = src("components/ui/BottomNav.tsx");
    assert.match(nav, /<span className="ui-nav__icon" aria-hidden="true">/);
    assert.match(nav, /<Icon size=\{24\}/);
    assert.doesNotMatch(nav, /size=\{capture \? 22 : 24\}/);
    for (const label of ["Home", "Questions", "My tests", "Mark sheet"]) {
      assert.match(nav, new RegExp(`label:\\s*['"]${label}['"]`), label);
    }
    assert.doesNotMatch(nav, /href:\s*['"]\/log['"]/);
    assert.doesNotMatch(nav, /href:\s*['"]\/mock['"]/);
  });

  it("applies 11px compact nav styling up to 479px width with 2px horizontal padding", () => {
    const css = src("app/globals.css");
    assert.doesNotMatch(css, /@media \(max-width: 340px\)/);
    assert.match(
      css,
      /@media \(max-width: 479px\)\s*\{\s*\.ui-nav__link\s*\{[^}]*font-size:\s*11px;[^}]*letter-spacing:\s*-0\.02em;[^}]*padding:\s*var\(--space-2\)\s*2px;/,
    );
    assert.match(
      css,
      /\.ui-nav__icon\s*\{[^}]*width:\s*24px;[^}]*height:\s*24px;/,
    );
  });
});

describe("HomeExamSetup inline card and FirstWeekList checklist", () => {
  it("loads study_profile in homeBundle and passes exam setup props from app/page.tsx to Today", () => {
    const traps = src("lib/traps.ts");
    assert.match(
      traps,
      /export type HomeBundle\s*=\s*\{[\s\S]*profile:\s*StudyProfile\s*\|\s*null;/,
    );
    assert.match(traps, /select traps\.study_profile\(\) as r/);

    const homePage = src("app/page.tsx");
    assert.match(
      homePage,
      /const setupDismissed = Boolean\(ob\?\.completedAt \|\| ob\?\.skippedAt\);/,
    );
    assert.match(homePage, /exam=\{exam\}/);
    assert.match(homePage, /targetSitting=\{targetSitting\}/);
    assert.match(homePage, /dailyMinutes=\{dailyMinutes\}/);
    assert.match(homePage, /setupDismissed=\{setupDismissed\}/);
    assert.match(homePage, /mockActive=\{bundle\?\.mockActive \?\? false\}/);
  });

  it("renders HomeExamSetup directly below Today’s paper only when targetSitting is null and setupDismissed is false", () => {
    const today = src("components/student/Today.tsx");
    const primaryIdx = today.indexOf('data-tour="primary"');
    const setupIdx = today.indexOf("<HomeExamSetup");
    assert.ok(primaryIdx > 0, "Today’s paper primary card exists");
    assert.ok(
      setupIdx > primaryIdx,
      "HomeExamSetup renders after Today’s paper primary card",
    );
    assert.match(
      today,
      /\{!targetSitting && !setupDismissed \? \(\s*<HomeExamSetup/,
    );
  });

  it("HomeExamSetup provides NEET-PG/INI-CET toggle, sittingMonthOptions select, 30-120 min chips, Save plan, and Dismiss", () => {
    const setup = src("components/student/HomeExamSetup.tsx");
    assert.match(setup, /sittingMonthOptions/);
    assert.match(setup, /\[30,\s*45,\s*60,\s*90,\s*120\]/);
    assert.match(setup, /NEET-PG/);
    assert.match(setup, /INI-CET/);
    assert.match(setup, /Save plan/);
    assert.match(setup, /Dismiss/);
    assert.match(setup, /saveExamSetupAction/);
    assert.match(setup, /dismissExamSetupAction/);
  });

  it("HomeExamSetup starts closed, says how large the paper can get, and keeps 44px targets", () => {
    const setup = src("components/student/HomeExamSetup.tsx");
    assert.match(setup, /const \[open, setOpen\] = useState\(false\);/);
    assert.match(setup, /aria-expanded=\{open\}/);
    assert.match(setup, /dailyQuestionBudget\(dailyMinutes\)/);
    const css = src("app/styles/redesign-home.css");
    for (const cls of [
      "h2-link",
      "h2-exam-setup__dismiss",
      "h2-exam-setup__seg-btn",
      "h2-exam-setup__select",
      "h2-exam-setup__chip",
      "h2-exam-setup__save",
    ]) {
      assert.match(
        css,
        new RegExp(`\\.${cls} \\{[^}]*min-height: 44px;`),
        `${cls} is at least 44px tall`,
      );
    }
  });

  it("FirstWeekList leaves out exam setup and the baseline, which have their own cards on Home", () => {
    const list = src("components/student/FirstWeekList.tsx");
    assert.doesNotMatch(list, /examSetup|['"]\/diagnostic['"]/);
    for (const key of ["dailyDone", "blindSpotRedone", "gtLogged"])
      assert.match(list, new RegExp(`key:\\s*['"]${key}['"]`));
    assert.match(list, /const allDone = done === rows\.length;/);
    assert.match(list, /\{done\} of \{rows\.length\} done/);
    const today = src("components/student/Today.tsx");
    assert.ok(
      today.indexOf("<HomeTour") >
        today.indexOf('aria-label="Today’s primary action"'),
      "the tour offer sits below Today’s paper",
    );
  });
});
