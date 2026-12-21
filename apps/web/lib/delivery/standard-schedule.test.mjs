import assert from 'node:assert/strict';
import test from 'node:test';
import { businessDate } from './policy.ts';
import { defaultScheduleDate, standardRunChoices, standardRunWindow, preferredRunId } from './standard-schedule.ts';

test('new schedules use the nearest Tuesday or Friday, including the standard day itself',()=>{
  for (const [today,expected] of [
    ['2026-12-20','2026-12-22'],['2026-12-22','2026-12-22'],
    ['2026-12-23','2026-12-25'],['2026-12-25','2026-12-25'],
    ['2026-12-26','2026-12-29'],['2026-12-31','2027-01-01'],
    ['2028-02-28','2028-02-29'],
  ]) assert.equal(defaultScheduleDate(today),expected);
  assert.deepEqual(standardRunChoices('2026-12-23'),[
    {date:'2026-12-29',name:'Tuesday'},{date:'2026-12-25',name:'Friday'},
  ]);
  assert.equal(standardRunWindow(),'10:00 AM–2:00 PM');
});
test('saved special dates are preserved while past or invalid dates fall back to the standard schedule',()=>{
  assert.equal(defaultScheduleDate('2026-12-20','2026-12-23'),'2026-12-23');
  assert.equal(defaultScheduleDate('2026-12-20','2026-12-20'),'2026-12-20');
  assert.equal(defaultScheduleDate('2026-12-20','2026-12-19'),'2026-12-22');
  assert.equal(defaultScheduleDate('2026-12-20','2026-02-30'),'2026-12-22');
});
test('Tulsa business dates select the same standard days across DST and UTC midnight',()=>{
  assert.equal(defaultScheduleDate(businessDate(new Date('2026-03-09T04:30:00Z'))),'2026-03-10');
  assert.equal(defaultScheduleDate(businessDate(new Date('2026-11-03T05:30:00Z'))),'2026-11-03');
});
test('a date selects an existing run only when unique or the standard departure is unambiguous',()=>{
  const runs=[
    {id:'afternoon',delivery_date:'2026-12-22',departure_time:'13:00:00'},
    {id:'standard',delivery_date:'2026-12-22',departure_time:'10:00:00'},
    {id:'special',delivery_date:'2026-12-23',departure_time:'16:00:00'},
  ];
  assert.equal(preferredRunId(runs,'2026-12-22'),'standard');
  assert.equal(preferredRunId(runs,'2026-12-23'),'special');
  assert.equal(preferredRunId(runs,'2026-12-25'),'');
  assert.equal(preferredRunId([...runs,{id:'second-standard',delivery_date:'2026-12-22',departure_time:'10:00:00'}],'2026-12-22'),'');
});
