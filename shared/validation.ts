import {z} from 'zod';
export const httpUrl=z.url().max(2000).refine(value=>['http:','https:'].includes(new URL(value).protocol),{message:'Liên kết phải bắt đầu bằng http:// hoặc https://.'});
