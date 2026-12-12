interface PageQuery<T> {
  order(column:string):PageQuery<T>;
  range(from:number,to:number):PromiseLike<{data:T[]|null;error:{message:string}|null}>;
}
/** PostgREST caps individual requests. Never silently hydrate an incomplete workspace. */
export async function readAll<T>(query:PageQuery<T>) {
 const data:T[]=[];const ordered=query.order('id');
 for(let offset=0;offset<50000;offset+=500){
   const page=await ordered.range(offset,offset+499);
   if(page.error)throw new Error(page.error.message);
   data.push(...(page.data??[]));
   if((page.data?.length??0)<500)return {data,error:null};
 }
 throw new Error('Phạm vi dữ liệu quá lớn; cần phân trang màn hình trước khi mở rộng thử nghiệm.');
}
