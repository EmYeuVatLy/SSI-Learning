import {test} from 'node:test';import assert from 'node:assert/strict';
import {QuizSaveQueue,type AnswerWrite} from '../src/services/quizSaveQueue.ts';
import {observeServerTime,serverNow,remainingSeconds} from '../src/services/serverClock.ts';
test('server clock uses monotonic elapsed time despite a changed device wall clock',()=>{observeServerTime('2026-12-13T00:00:00Z',100,100);const original=Date.now;Date.now=()=>0;try{assert.equal(serverNow(1100),Date.parse('2026-12-13T00:00:01Z'));assert.equal(remainingSeconds('2026-12-13T00:00:10Z',1100),9);assert.equal(remainingSeconds('2026-12-13T00:00:10Z',20100),0);}finally{Date.now=original;}});
test('answer queue serializes rapid changes and only reports the latest confirmed value',async()=>{
 let release!:()=>void;const gate=new Promise<void>(r=>release=r),writes:AnswerWrite[]=[],statuses:unknown[]=[];
 const queue=new QuizSaveQueue(async v=>{writes.push(v);if(writes.length===1)await gate;return{revision:writes.length};},s=>statuses.push(s));
 queue.set('q',{selectedIndices:[0],essayText:''});const flushed=queue.flush();await Promise.resolve();queue.set('q',{selectedIndices:[1],essayText:''});queue.set('q',{selectedIndices:[2],essayText:''});assert.equal(writes.length,1);release();await flushed;assert.equal(writes.length,2);assert.deepEqual(writes[1].selectedIndices,[2]);assert.equal(writes[1].expectedRevision,1);assert(!queue.hasUnconfirmed());assert.deepEqual(statuses.at(-1),{q:{status:'saved',message:undefined}});queue.dispose();
});
test('uncertain write retains request ID; explicit retry resolves it before sending newer content',async()=>{
 const seen:AnswerWrite[]=[];let fail=true;const queue=new QuizSaveQueue(async v=>{seen.push(v);if(fail){fail=false;throw Error('Network lost after server commit');}return{revision:seen.length===2?1:2};},()=>{});
 queue.set('q',{selectedIndices:[0],essayText:''});await assert.rejects(queue.flush());queue.set('q',{selectedIndices:[1],essayText:''});await queue.flush();assert.equal(seen[0].requestId,seen[1].requestId);assert.deepEqual(seen[1].selectedIndices,[0]);assert.deepEqual(seen[2].selectedIndices,[1]);assert.equal(seen[2].expectedRevision,1);queue.dispose();
});
test('submit flush is bounded and cannot claim a hanging save completed',async()=>{const queue=new QuizSaveQueue(()=>new Promise(()=>{}),()=>{});queue.set('q',{selectedIndices:[],essayText:'Draft'});await assert.rejects(queue.flush(20),/Chưa xác nhận/);assert(queue.hasUnconfirmed());queue.dispose();});
