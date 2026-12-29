// Checks how plates hang on a gallery wall: npm run test:wall
import {
  clearPlace, isTall, largerWall, packLines, packPlacing, putInLine, settle, smallerWall, snapPlace, unpackLines, unpackPlacing, WIDE_SHAPE,
} from '../../src/lib/wallPlacing.ts';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log(cond ? '  ok  ' : '  FAIL', name, cond ? '' : extra); };
const near = (a, b) => Math.abs(a - b) < 0.02;
const box = (id, x, y, w = 32, h = 45) => ({ id, x, y, w, h, size: 1 });
const wall = { w: 300, h: 300 * WIDE_SHAPE };
const apart = (boxes, label) => boxes.every((a, i) => boxes.every((b, j) => i >= j
  || a.x + a.w / 2 <= b.x - b.w / 2 || b.x + b.w / 2 <= a.x - a.w / 2
  || a.y + a.h / 2 + label <= b.y - b.h / 2 || b.y + b.h / 2 + label <= a.y - a.h / 2));

const saved = { ...wall, spots: [{ id: 7154557, x: 40.5, y: 60.2, size: 1.35 }, { id: 2, x: 100, y: 60, size: 1 }] };
const back = unpackPlacing(packPlacing(saved));
ok('what is saved comes back', back.spots.length === 2 && back.spots[0].id === 7154557 && near(back.spots[0].x, 40.5) && back.spots[0].size === 1.35 && near(back.w, 300) && near(back.h, wall.h));
ok('saved as whole numbers', packPlacing(saved).every(Number.isInteger));
ok('nothing saved is no placing', unpackPlacing(null) === null && unpackPlacing([]) === null && unpackPlacing([1, 2, 3]) === null);
ok('nonsense is not a wall', unpackPlacing([3000, 1290, 1, NaN, 5, 100]) === null);
const wild = unpackPlacing([99999999, 1, 1, 99999999, 99999999, 9999, 1, 0, 0, 0]);
ok('far-off places are brought in, repeats dropped', wild.w === 2000 && wild.spots.length === 1 && wild.spots[0].x <= wild.w && wild.spots[0].y <= wild.h && wild.spots[0].size === 2);

ok('bare wall is where you put it', JSON.stringify(clearPlace(box(1, 100, 50), [box(2, 200, 50)], wall, 10)) === '{"x":100,"y":50}');
const pushed = clearPlace(box(1, 190, 50), [box(2, 200, 50)], wall, 10);
ok('on top of another moves to its nearer side', near(pushed.x, 200 - 32 - 1.5) && pushed.y === 50, JSON.stringify(pushed));
const corner = clearPlace(box(1, -50, 500), [], wall, 10);
ok('off the edge comes back on, with room for its label', corner.x === 16 && near(corner.y, wall.h - 10 - 22.5), JSON.stringify(corner));
ok('no room is null', clearPlace(box(1, 20, 25), [box(2, 25, 25)], { w: 50, h: 50 }, 0) === null);

const inLine = snapPlace(box(1, 101, 52), [box(2, 200, 50)], wall, 10, 3);
ok('lines up with a neighbor', inLine.y === 50 && inLine.guides.y !== null && inLine.x === 101 && inLine.guides.x === null, JSON.stringify(inLine));
const gap = snapPlace(box(1, 158, 50), [box(2, 200, 50)], wall, 10, 3);
ok('keeps an even gap', gap.x === 200 - 32 - 9 && gap.guides.x === null, JSON.stringify(gap));
ok('finds the middle of the wall', snapPlace(box(1, 149, 20), [], wall, 10, 3).x === 150);
ok('out of reach stays put', snapPlace(box(1, 110, 57), [box(2, 200, 50)], wall, 10, 3).y === 57);

const two = { ...wall, boxes: [box(1, 130, 60), box(2, 170, 60)] };
const tall = largerWall(two);
ok('a larger wall is taller first', isTall(tall) && tall.w === 300 && near(tall.boxes[0].y - 60, (tall.h - wall.h) / 2));
ok('then wider', largerWall(tall).w > 300);
ok('smaller undoes it', near(smallerWall(tall, 10).h, wall.h) && near(smallerWall(tall, 10).boxes[0].y, 60));
const edge = smallerWall({ ...wall, boxes: [box(1, 16, 60), box(2, 60, 60)] }, 10);
ok('what hangs at the edge moves in together', edge.w < 300 && edge.boxes[0].x >= 15.99 && near(edge.boxes[1].x - edge.boxes[0].x, 44), JSON.stringify(edge));
ok('no smaller than what hangs there', smallerWall({ ...wall, boxes: [box(1, 16, 60), box(2, 284, 60)] }, 10) === null);

const heap = settle({ w: 206, h: 206 * WIDE_SHAPE, boxes: Array.from({ length: 24 }, (_, i) => box(i + 1, 100, 40, i % 5 ? 32 : 48, i % 5 ? 45 : 67.5)) }, (w) => Math.max(10, (46 * w) / 1136));
const label = Math.max(10, (46 * heap.w) / 1136);
ok('24 in one spot spread out without touching', heap.boxes.length === 24 && apart(heap.boxes, label));
ok('and all stay on the wall', heap.boxes.every((b) => b.x - b.w / 2 >= -0.01 && b.x + b.w / 2 <= heap.w + 0.01 && b.y - b.h / 2 >= -0.01 && b.y + b.h / 2 + label <= heap.h + 0.01));

const lines = [[1, 2, 3], [4, 5], [6]];
const is = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), JSON.stringify(got));
is('lines come back as saved', unpackLines(packLines(lines)), lines);
is('gaps and repeats in lines are dropped', unpackLines([0, 1, 2, 0, 0, 2, 3, 0]), [[1, 2], [3]]);
ok('no lines is null', unpackLines(null) === null && unpackLines([0]) === null);
is('moving one leaves the other lines alone', putInLine(lines, 2, { beside: 4, after: true }), [[1, 3], [4, 2, 5], [6]]);
is('along its own line', putInLine(lines, 1, { beside: 3, after: true }), [[2, 3, 1], [4, 5], [6]]);
is('a new line in between', putInLine(lines, 3, { line: 1 }), [[1, 2], [3], [4, 5], [6]]);
is('a new line at the end', putInLine(lines, 9, { line: 3 }), [[1, 2, 3], [4, 5], [6], [9]]);
is('an emptied line goes', putInLine(lines, 6, { beside: 1, after: false }), [[6, 1, 2, 3], [4, 5]]);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
