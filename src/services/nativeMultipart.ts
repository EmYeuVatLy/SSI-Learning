// The native session bridge sends the browser's multipart bytes unchanged.
export async function nativeMultipart(path: string, method: string, form: FormData) {
  if (method !== 'POST' || !/^\/api\/courses\/[a-f0-9-]{36}\/quizzes\/import-preview$/i.test(path))
    throw Error('Unsupported native multipart request');
  const response = new Response(form),
    bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > 2 * 1024 * 1024) throw Error('Tệp đề không được vượt 2 MB.');
  const contentType = response.headers.get('content-type');
  if (!contentType) throw Error('Missing multipart content type');
  let binary = '';
  for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return { bodyBase64: btoa(binary), contentType };
}
