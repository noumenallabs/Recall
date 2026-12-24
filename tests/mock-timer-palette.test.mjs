import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('ServerMockFlow isolates 1 Hz countdown state in MockCountdownTimer', () => {
  const file = src('components/student/ServerMockFlow.tsx');
  const timerStart = file.indexOf('export function MockCountdownTimer');
  const flowStart = file.indexOf('export function ServerMockFlow');
  assert.ok(timerStart !== -1, 'MockCountdownTimer must be defined');
  assert.ok(flowStart !== -1 && flowStart > timerStart, 'ServerMockFlow must follow MockCountdownTimer');

  const timerSrc = file.slice(timerStart, flowStart);
  const flowSrc = file.slice(flowStart);

  // Countdown state, interval, urgent threshold, and timer markup live in MockCountdownTimer.
  assert.match(timerSrc, /const \[remainingMs, setRemainingMs\] = useState\(/);
  assert.match(timerSrc, /window\.setInterval/);
  assert.match(timerSrc, /onExpireRef/);
  assert.match(timerSrc, /remainingMs < 5 \* 60 \* 1000/);
  assert.match(timerSrc, /className="mp-mock-timer ui-num"/);
  assert.match(timerSrc, /data-urgent=\{urgent \? 'true' : undefined\}/);

  // ServerMockFlow must not hold remainingMs state or run setInterval directly.
  assert.doesNotMatch(flowSrc, /\bsetRemainingMs\b/);
  assert.doesNotMatch(flowSrc, /\bsetInterval\b/);
  assert.match(flowSrc, /<MockCountdownTimer[\s\S]*key=\{session\.sessionId\}/);
});

test('ServerMockFlow passes a stable onSelect callback to a memoized Palette', () => {
  const flowFile = src('components/student/ServerMockFlow.tsx');
  assert.match(flowFile, /import \{[^}]*\bPalette\b[^}]*\} from '\.\.\/ui\/Palette'/);
  assert.doesNotMatch(flowFile, /<Palette[\s\S]*onSelect=\{\([^)]*\)\s*=>/);
  assert.match(flowFile, /<Palette[\s\S]*items=\{paletteItems\}[\s\S]*onSelect=\{setCurrentIndex\}/);

  const paletteFile = src('components/ui/Palette.tsx');
  assert.match(paletteFile, /export const Palette = memo\(function Palette\(/);

  const uiIndex = src('components/ui/index.ts');
  assert.match(uiIndex, /export \{Palette\} from '\.\/Palette'/);
});
