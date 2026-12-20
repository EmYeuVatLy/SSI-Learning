import {androidRelease} from '../../shared/mobile-release.ts';
import {Hono} from 'hono';
import {evaluateCourseGrades} from '../../shared/grading.ts';
import {getVnNow} from '../../shared/time.ts';
import {requireAuth,requireConfiguredBackend,verifyOriginAndCsrf,type AppHonoEnv} from '../middleware/auth.ts';
import {createUserClient} from '../supabase.ts';
import type {Database} from '../database.types.ts';
import {getBackendStatus} from '../env.ts';
import {orderCourses} from '../../shared/course-order.ts';
type Row<K extends keyof Database['public']['Tables']> = Database['public']['Tables'][K]['Row'];
// Give older APKs readable text alongside the optional structured editor document.
function compatiblePost(post:Row<'discussion_posts'>){
 if(!post.body.startsWith('SSI-RT1:'))return post;
 function plain(nodes:unknown,level=0):string{
   if(!Array.isArray(nodes)||level>25)throw Error('Invalid post');
   return nodes.map(node=>{
     if(typeof node==='string')return node;
     if(!Array.isArray(node))throw Error('Invalid post');
     return plain(node[1],level+1)+(['div','p','li','br','h2'].includes(node[0])?'\n':'');
   }).join('');
 }
 try{
   const body=plain(JSON.parse(post.body.slice('SSI-RT1:'.length))).trim();
   return {...post,body,richBody:post.body};
 }catch{return post}
}
export const workspaceRoutes=new Hono<AppHonoEnv>();
workspaceRoutes.use('*',requireConfiguredBackend,verifyOriginAndCsrf,requireAuth);
workspaceRoutes.get('/updates',async c=>{
 const {data,error}=await createUserClient(c.get('env'),c.get('user').accessToken).rpc('rpc_workspace_revision');
 if(error)throw new Error('Không kiểm tra được thay đổi dữ liệu.');
 return c.json({changed:c.req.query('since')!==data,syncToken:data,serverVnNow:getVnNow()});
});
workspaceRoutes.get('/',async c=>{
 const user=c.get('user'),db=createUserClient(c.get('env'),user.accessToken);
 const {data,error}=await db.rpc('rpc_workspace_bundle');
 if(error)throw new Error(error.message);
 const bundle=data as Record<string,unknown>;
 if(Array.isArray(bundle.discussionPosts))bundle.discussionPosts=bundle.discussionPosts.map(compatiblePost);
 const courses=orderCourses((bundle.courses || []) as Row<'courses'>[]);
 bundle.courses=courses;
 const assignments=(bundle.assignments || []) as Row<'assignments'>[];
 const submissions=(bundle.submissions || []) as Row<'assignment_submissions'>[];
 const quizzes=(bundle.quizzes || []) as Row<'quizzes'>[];
 const attempts=(bundle.attempts || []) as Row<'quiz_attempts'>[];
 const gradeItems=(bundle.gradeItems || []) as Row<'grade_items'>[];
 const grades=(bundle.grades || []) as Row<'grades'>[];
  const gradeSummariesByCourse: Record<string, unknown> = {};
  if (user.role === 'learner') {
    for (const course of courses) {
      const components = [
        ...assignments
          .filter((a) => a.course_id === course.id)
          .map((a) => {
            const sub = submissions.find((s) => s.assignment_id === a.id && s.learner_id === user.id);
            return {
              id: a.id,
              title: a.title,
              type: 'assignment' as const,
              maxScore: Number(a.max_score),
              passThreshold: Number(a.pass_threshold),
              weight: Number(a.weight),
              score: sub && sub.score !== null && sub.score !== undefined ? Number(sub.score) : null,
              isHiddenScore: Boolean(a.is_hidden_score),
              feedback: sub?.feedback ?? '',
            };
          }),
        ...quizzes
          .filter((q) => q.course_id === course.id)
          .map((q) => {
            const bestAttempt = attempts
              .filter((at) => at.quiz_id === q.id && at.learner_id === user.id && at.status !== 'Đang làm')
              .sort((x, y) => Number(y.total_score ?? -1) - Number(x.total_score ?? -1))[0];
            return {
              id: q.id,
              title: q.title,
              type: 'quiz' as const,
              maxScore: Number(q.max_score),
              passThreshold: Number(q.pass_threshold),
              weight: Number(q.weight),
              score: bestAttempt && bestAttempt.total_score !== null && bestAttempt.total_score !== undefined ? Number(bestAttempt.total_score) : null,
              isHiddenScore: Boolean(q.is_hidden_score),
              feedback: bestAttempt?.feedback ?? '',
            };
          }),
        ...gradeItems
          .filter((gi) => gi.course_id === course.id && gi.item_type === 'manual')
          .map((gi) => {
            const gr = grades.find((g) => g.grade_item_id === gi.id && g.learner_id === user.id);
            return {
              id: gi.id,
              title: gi.title,
              type: 'manual' as const,
              maxScore: Number(gi.max_score),
              passThreshold: Number(gi.pass_threshold),
              weight: Number(gi.weight),
              score: gr && gr.score !== null && gr.score !== undefined ? Number(gr.score) : null,
              isHiddenScore: Boolean(gi.is_hidden),
              feedback: gr?.feedback ?? '',
            };
          }),
      ];

      gradeSummariesByCourse[course.id] = evaluateCourseGrades({
        courseId: course.id,
        coursePassScore: Number(course.pass_score),
        components,
        viewerRole: 'learner',
      });
    }
  }

 const backend=getBackendStatus(c.get('env'));
 return c.json({...bundle,backendStatus:{androidRelease,ok:true,configured:backend.configured,missingVars:backend.missingVars,googleOAuthConfigured:backend.googleOAuthConfigured,supabaseHost:backend.supabaseUrlHost,storageBucket:'ssi-private-files',serverVnNow:getVnNow()},serverVnNow:getVnNow(),gradeSummariesByCourse,currentUser:{
 id:user.id,code:user.code,username:user.username,fullName:user.fullName,displayEmail:user.displayEmail,role:user.role,
 mustChangePassword:user.mustChangePassword,department:user.department,assignedIntakeIds:user.assignedIntakeIds,
 }});
});
