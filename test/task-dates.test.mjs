import assert from 'node:assert/strict';
import {test} from 'node:test';
import {taskDateInput,taskDayBoundary,taskTimestamp} from '../src/task-dates.js';

const madrid='Europe/Madrid';

test('inclusive day filters resolve both DST boundaries independently',()=>{
  assert.equal(taskDayBoundary('2026-03-29',madrid),'2026-03-28T23:00:00.000Z');
  assert.equal(taskDayBoundary('2026-03-29',madrid,true),'2026-03-29T22:00:00.000Z');
  assert.equal(taskDayBoundary('2026-10-25',madrid),'2026-10-24T22:00:00.000Z');
  assert.equal(taskDayBoundary('2026-10-25',madrid,true),'2026-10-25T23:00:00.000Z');
  assert.equal(taskDayBoundary('2018-11-04','America/Sao_Paulo'),'2018-11-04T03:00:00.000Z');
  assert.equal(taskDayBoundary('2011-12-30','Pacific/Apia'),taskDayBoundary('2011-12-30','Pacific/Apia',true));
  assert.equal(taskDayBoundary('2026-02-30',madrid),null);
});

test('nonexistent task times are rejected and unchanged repeated times keep their original instant',()=>{
  assert.throws(()=>taskTimestamp('2026-03-29T02:30',null,madrid),/no existen/);
  assert.equal(taskTimestamp('2026-10-25T02:30',null,madrid),'2026-10-25T00:30:00.000Z');
  const stored='2026-10-25T01:30:48.123456Z';
  assert.equal(taskDateInput(stored,madrid),'2026-10-25T02:30');
  assert.equal(taskTimestamp('2026-10-25T02:30',stored,madrid),stored);
  assert.equal(taskTimestamp('',stored,madrid),null);
});
