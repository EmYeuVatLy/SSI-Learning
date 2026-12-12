import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createFixture,api,row,rootDb} from './helpers/qa.ts';

let f:Awaited<ReturnType<typeof createFixture>>;
before(async()=>{f=await createFixture();});
after(async()=>{if(f)await f.cleanup();});

test('copy intake keeps syllabus and answer keys, but no members or results',async()=>{
 const assignment=await api(f.admin,'/assignments','POST',{courseId:f.courseId,title:'Bài tập mẫu',dueAt:'2027-12-10T10:00:00Z',maxScore:10,passThreshold:5,weight:20});
 assert.equal(assignment.status,201,JSON.stringify(await assignment.clone().json()));
 const quiz=await api(f.admin,`/courses/${f.courseId}/quizzes`,'POST',{title:'Đề mẫu',description:'',dueAt:'2027-12-10T10:00:00Z',durationMinutes:15,maxAttempts:1,maxScore:10,passThreshold:5,weight:20,isHiddenScore:false,allowReviewAnswers:true,questions:[{questionType:'single_choice',prompt:'Câu kiểm thử?',options:['Sai','Đúng'],points:1,correctIndices:[1],rubricNote:''}]});
 assert.equal(quiz.status,201,JSON.stringify(await quiz.clone().json()));
 const clone=await api(f.admin,`/intakes/${f.intakeId}/clone`,'POST',{code:'QA-COPY-'+randomUUID().slice(0,7),name:'Đợt bản sao QA',startDate:'2027-01-01',endDate:'2028-12-31'});
 const result=await clone.json();assert.equal(clone.status,201,JSON.stringify(result));assert.equal(result.result.courses,1);
 const intakeId=result.result.intakeId;
 const courses=await row<{id:string;status:string}[]>(rootDb.from('courses').select('id,status').eq('intake_id',intakeId));
 assert.equal(courses.length,1);assert.equal(courses[0].status,'Nháp');
 const courseId=courses[0].id;
 assert.equal((await row(rootDb.from('course_enrollments').select('id').eq('course_id',courseId))).length,0);
 assert.equal((await row(rootDb.from('assignments').select('id').eq('course_id',courseId))).length,1);
 const quizzes=await row<{id:string}[]>(rootDb.from('quizzes').select('id').eq('course_id',courseId));assert.equal(quizzes.length,1);
 const questions=await row<{id:string}[]>(rootDb.from('quiz_questions').select('id').eq('quiz_id',quizzes[0].id));assert.equal(questions.length,1);
 const keys=await row<{correct_indices:number[]}>(rootDb.from('quiz_answer_keys').select('correct_indices').eq('question_id',questions[0].id).single());assert.deepEqual(keys.correct_indices,[1]);
 assert.equal((await row(rootDb.from('assignment_submissions').select('id').in('assignment_id',(await row<{id:string}[]>(rootDb.from('assignments').select('id').eq('course_id',courseId))).map(x=>x.id)))).length,0);
});
