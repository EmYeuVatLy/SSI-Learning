/* Local preview only. The server validates every row before any enrolment is written. */
(() => {
 const start=()=>document.querySelectorAll('.ssi-csv-drop').forEach(zone=>{
  const input=zone.querySelector('input[type=file]'),status=zone.querySelector('[role=status]'),target=document.getElementById(zone.dataset.target);
  const load=async file=>{if(!file)return;if(file.size>1000000 || !/\.(csv|txt)$/i.test(file.name)){status.textContent='Chọn tệp CSV/TXT tối đa 1 MB.';return;}
   let text=(await file.text()).replace(/^\uFEFF/,'');if(zone.dataset.emailOnly){text=text.replace(/^(email|username)\r?\n/i,'');}target.value=text;status.textContent=`Đã đọc ${file.name}. Kiểm tra nội dung phía dưới trước khi xác nhận.`;};
  input.addEventListener('change',()=>load(input.files[0]));zone.addEventListener('dragover',e=>{e.preventDefault();zone.classList.add('is-over');});zone.addEventListener('dragleave',()=>zone.classList.remove('is-over'));zone.addEventListener('drop',e=>{e.preventDefault();zone.classList.remove('is-over');load(e.dataTransfer.files[0]);});
 });if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
