import 'dotenv/config';
import {createHash} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {DEFAULT_PROGRAM_CONFIG} from '../shared/templates.ts';
import {getVnNow} from '../shared/time.ts';

const required=(name:string)=>{const value=process.env[name]; if(!value)throw new Error(`Thiếu biến ${name}`);return value;};
const db=createClient(required('SUPABASE_URL'),required('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false,autoRefreshToken:false}});
let adminId:string|undefined;
for(const [prefix,role,label] of [['SEED_ADMIN','admin','Quản trị đào tạo'],['SEED_LEARNER','learner','Thực tập sinh']] as const){
  const username=required(`${prefix}_USERNAME`).trim().toLowerCase();
  const password=required(`${prefix}_PASSWORD`);
  if(password.length<8)throw new Error('Mật khẩu khởi tạo cần ít nhất 8 ký tự.');
  const {data:existing,error:readError}=await db.from('auth_login_aliases').select('user_id').eq('username',username).maybeSingle();
  if(readError)throw new Error('Không đọc được identity mapping; hãy chạy migration trước.');
  if(existing){if(role==='admin')adminId=existing.user_id;console.log(`Bootstrap ${role}: đã có, giữ nguyên tài khoản và mật khẩu.`);continue;}
  const technicalEmail=`${createHash('sha256').update(username).digest('hex')}@accounts.ssi.invalid`;
  const {data,error}=await db.auth.admin.createUser({email:technicalEmail,password,email_confirm:true});
  if(error || !data.user)throw new Error(`Không tạo được Auth identity ${role}. Kiểm tra log nội bộ của Supabase.`);
  const id=data.user.id;
  if(role==='admin')adminId=id;
  try{
    const profile=await db.from('profiles').insert({id,code:username,full_name:label,role,must_change_password:true,display_email:null});
    if(profile.error)throw profile.error;
    const alias=await db.from('auth_login_aliases').insert({username,user_id:id,technical_email:technicalEmail});
    if(alias.error)throw alias.error;
  }catch{
    // Only remove the new, incomplete bootstrap identity created above.
    await db.auth.admin.deleteUser(id);
    throw new Error(`Bootstrap ${role} thất bại; đã thu hồi identity vừa tạo. Không đổi mật khẩu tài khoản cũ.`);
  }
  console.log(`Bootstrap ${role}: đã tạo qua Supabase Auth; không gửi email.`);
}
const code='SSI-INTERN-PILOT';
let program=await db.from('programs').select('id').eq('code',code).maybeSingle();
if(program.error)throw new Error('Không đọc được chương trình khởi tạo.');
if(!program.data){const created=await db.from('programs').insert({code,name:'Đào tạo thực tập và học việc SSI',created_by:adminId}).select('id').single();if(created.error)throw new Error('Không tạo được chương trình khởi tạo.');program=created;}
const version=await db.from('program_versions').select('id').eq('program_id',program.data!.id).eq('version_code','SSI-PILOT-v1').maybeSingle();
if(version.error)throw new Error('Không đọc được phiên bản chương trình.');
if(!version.data){const created=await db.from('program_versions').insert({program_id:program.data!.id,version_code:'SSI-PILOT-v1',title:'Chương trình tham chiếu thực tập SSI',effective_from:getVnNow().date,status:'Đang áp dụng',is_locked:true,created_by:adminId,config:DEFAULT_PROGRAM_CONFIG,note:'Mẫu pilot theo bản tham chiếu. Chủ nhiệm duyệt chỉ tiêu và lịch trước khi dùng dữ liệu nhân sự thật.'});if(created.error)throw new Error('Không tạo được phiên bản chương trình.');}
console.log('Chương trình tham chiếu: sẵn sàng; không tạo khóa hoặc ghi danh mẫu.');
