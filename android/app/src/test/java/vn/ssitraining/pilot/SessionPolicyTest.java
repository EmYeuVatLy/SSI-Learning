package vn.ssitraining.pilot;
import org.junit.Test;import static org.junit.Assert.*;
public class SessionPolicyTest {
 @Test public void multipartImportIsBoundedAndOnlyForQuizImport(){
  String path="/api/courses/00000000-0000-0000-0000-000000000000/quizzes/import-preview",type="multipart/form-data; boundary=----QA";
  assertTrue(SsiSessionPlugin.validMultipartImport(path,"POST",type,"YQ=="));
  assertFalse(SsiSessionPlugin.validMultipartImport(path,"GET",type,"YQ=="));
  assertFalse(SsiSessionPlugin.validMultipartImport("/api/auth/login","POST",type,"YQ=="));
  assertFalse(SsiSessionPlugin.validMultipartImport(path,"POST",type+"\r\nCookie: bad","YQ=="));
  assertFalse(SsiSessionPlugin.validMultipartImport(path,"POST","application/json","YQ=="));
  assertFalse(SsiSessionPlugin.validMultipartImport(path,"POST",type,"bad!"));
  assertFalse(SsiSessionPlugin.validMultipartImport(path,"POST",type,new String(new char[2796208]).replace('\0','A')));
 }
 @Test public void onlyFixedHttpsApiOriginIsAccepted(){
  assertEquals("ssi-training.vercel.app",SsiSessionPlugin.apiUri("/api/workspace?since=abc").getHost());
  for(String invalid:new String[]{"https://evil.invalid/api/auth","//evil.invalid/api","/api/../evil","/api/%2f%2fevil","/api/\\evil","/storage/private"}){
   try{SsiSessionPlugin.apiUri(invalid);fail("Accepted non-API target");}catch(IllegalArgumentException expected){}
  }
 }
}
