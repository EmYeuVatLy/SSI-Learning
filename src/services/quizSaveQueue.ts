export type AnswerValue={selectedIndices:number[];essayText:string};
export type AnswerWrite=AnswerValue&{questionId:string;expectedRevision:number;requestId:string};
type Entry={value:AnswerValue;revision:number;confirmed:string;pending?:AnswerWrite;status:'saving'|'saved'|'error';message?:string};
export type SaveStatus=Record<string,{status:Entry['status'];message?:string}>;
const fingerprint=(value:AnswerValue)=>JSON.stringify([value.selectedIndices,value.essayText]);
// Memory only. One request at a time; an uncertain write is replayed with its
// original id before any newer value. The server CAS rejects competing tabs.
export class QuizSaveQueue {
 private entries=new Map<string,Entry>();private running:Promise<void>|null=null;private timer:ReturnType<typeof setTimeout>|undefined;private disposed=false;
 constructor(private write:(v:AnswerWrite)=>Promise<{revision:number}>,private changed:(s:SaveStatus)=>void,initial:Array<{questionId:string;revision:number;selectedIndices:number[];essayText:string}>=[]){for(const v of initial)this.entries.set(v.questionId,{value:v,revision:v.revision,confirmed:fingerprint(v),status:'saved'});}
 private emit(){if(!this.disposed)this.changed(Object.fromEntries([...this.entries].map(([id,e])=>[id,{status:e.status,message:e.message}])));}
 set(questionId:string,value:AnswerValue){if(this.disposed)return;const e=this.entries.get(questionId)||{value,revision:0,confirmed:'',status:'saved' as const};e.value={selectedIndices:[...value.selectedIndices],essayText:value.essayText};if(fingerprint(e.value)!==e.confirmed)e.status='saving';this.entries.set(questionId,e);this.emit();clearTimeout(this.timer);this.timer=setTimeout(()=>void this.run(),250);}
 private run():Promise<void>{
  if(this.disposed)return Promise.resolve();if(this.running)return this.running;
  this.running=(async()=>{for(const [questionId,e]of this.entries){
   while(!this.disposed&&(e.pending||fingerprint(e.value)!==e.confirmed)){
    const request=e.pending||{questionId,...e.value,expectedRevision:e.revision,requestId:crypto.randomUUID()};e.pending=request;e.status='saving';this.emit();
    try{const saved=await this.write(request);e.revision=saved.revision;e.confirmed=fingerprint(request);e.pending=undefined;e.status=fingerprint(e.value)===e.confirmed?'saved':'saving';e.message=undefined;this.emit();}
    catch(error){e.status='error';e.message=error instanceof Error?error.message:'Chưa lưu được đáp án';this.emit();return;}
   }
  }})().finally(()=>{this.running=null;});return this.running;
 }
 async flush(timeoutMs=12000){clearTimeout(this.timer);let timer:ReturnType<typeof setTimeout>|undefined;try{await Promise.race([this.run(),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('Chưa xác nhận lưu hết đáp án. Hãy kiểm tra kết nối và thử lưu lại.')),timeoutMs);})]);if(this.hasUnconfirmed())throw new Error('Còn đáp án chưa lưu. Hãy thử lưu lại hoặc tải lại để đối chiếu dữ liệu trên máy chủ.');}finally{clearTimeout(timer);}}
 hasUnconfirmed(){return [...this.entries.values()].some(e=>!!e.pending||fingerprint(e.value)!==e.confirmed);}
 dispose(){this.disposed=true;clearTimeout(this.timer);this.entries.clear();}
}
