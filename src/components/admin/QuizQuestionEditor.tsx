import { useRef } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { QuizQuestionInput } from '../../services/apiClient';

export function blankQuestion(): QuizQuestionInput {
  return { questionType:'single_choice', prompt:'', points:1, options:['','',''], correctIndices:[], rubricNote:'' };
}

export function prepareQuestion(q:QuizQuestionInput, index:number): QuizQuestionInput {
  const prompt=q.prompt.trim();
  const fail=(reason:string):never=>{ throw new Error('Câu '+(index+1)+' · '+reason); };
  if(prompt.length<2) fail('Cần nhập nội dung câu hỏi.');
  if(!Number.isFinite(q.points)||q.points<=0||q.points>1000||Number(q.points.toFixed(2))!==q.points)
    fail('Nhập điểm từ 0,01 đến 1.000, tối đa hai chữ số thập phân.');
  if(q.questionType==='essay') return {...q,prompt,options:[],correctIndices:[],rubricNote:q.rubricNote.trim()};
  const options=q.options.map(option=>option.trim());
  while(options.length&&!options.at(-1)) options.pop();
  if(options.length<2||options.some(option=>!option)) fail('Cần ít nhất hai lựa chọn và không để trống ở giữa.');
  if(!q.correctIndices.length||q.correctIndices.some(i=>i>=options.length||i<0)||
      (q.questionType==='single_choice'&&q.correctIndices.length!==1)) fail('Hãy chọn đáp án đúng trong các lựa chọn đã nhập.');
  return {...q,prompt,options,rubricNote:''};
}

type Props = {
  question:QuizQuestionInput;
  index:number;
  change:(q:QuizQuestionInput)=>void;
  remove?:()=>void;
};

export function QuizQuestionEditor({question:q,index,change,remove}:Props) {
  const patch=(value:Partial<QuizQuestionInput>)=>change({...q,...value});
  const single=q.questionType==='single_choice';
  const number=index+1;
  const addedOption = useRef<number | null>(null);
  return <section className="quiz-editor">
    <div className="quiz-editor-head">
      <h4>Câu {number}</h4>
      <label>Loại câu hỏi
        <select value={q.questionType} onChange={e=>{
          const questionType=e.target.value as QuizQuestionInput['questionType'];
          patch({questionType, options:q.options.length?q.options:['','',''],
            correctIndices:questionType==='single_choice'?q.correctIndices.slice(0,1):q.correctIndices});
        }}>
          <option value="single_choice">Một lựa chọn</option>
          <option value="multi_choice">Nhiều lựa chọn</option>
          <option value="essay">Tự luận (chấm tay)</option>
        </select>
      </label>
      <label>{remove?'Điểm trọng số câu':'Điểm câu mới'}
        <input type="number" min={0} max={1000} step={1} value={Number.isFinite(q.points)?q.points:''}
          onChange={e=>patch({points:e.target.valueAsNumber})}/>
      </label>
      {remove&&<button className="v4-link" type="button" onClick={remove} aria-label={'Bỏ câu '+number}><Trash2 size={16}/> Bỏ câu</button>}
    </div>
    <textarea rows={2} aria-label={'Nội dung câu '+number} placeholder={remove?'Nội dung câu hỏi':'Nhập thêm một câu hỏi...'}
      value={q.prompt} onChange={e=>patch({prompt:e.target.value})}/>
    {q.questionType==='essay'?
      <label>Hướng dẫn chấm (chỉ người chấm xem)
        <textarea rows={2} value={q.rubricNote} onChange={e=>patch({rubricNote:e.target.value})}/>
      </label>:
      <fieldset>
        <legend>{single?'Chọn một đáp án đúng':'Chọn các đáp án đúng'}</legend>
        <div className="quiz-options">
          {q.options.map((value,i)=>{
            const letter=String.fromCharCode(65+i);
            const selected=q.correctIndices.includes(i);
            return <div key={i} data-selected={selected} data-added={addedOption.current === i || undefined}>
              <label><input type={single?'radio':'checkbox'} name={'correct-'+number}
                checked={selected} aria-label={'Đáp án đúng '+letter+' câu '+number}
                onChange={()=>patch({correctIndices:single?[i]:selected?q.correctIndices.filter(n=>n!==i):[...q.correctIndices,i]})}/>{letter}</label>
              <input type="text" value={value} ref={input => {
                if (input && addedOption.current === i) {
                  addedOption.current = null;
                  input.focus();
                }
              }} aria-label={'Lựa chọn '+letter+' câu '+number} placeholder={'Lựa chọn '+letter}
                onChange={e=>patch({options:q.options.map((opt,n)=>i===n?e.target.value:opt)})}/>
            </div>;
          })}
        </div>
        {q.options.length<26&&<button className="v4-btn" type="button" aria-label={remove?'Thêm lựa chọn câu '+number:'+ Thêm lựa chọn'}
          onClick={()=>{addedOption.current=q.options.length;patch({options:[...q.options,'']})}}><Plus size={16}/> Thêm lựa chọn</button>}
      </fieldset>}
  </section>;
}
