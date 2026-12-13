package vn.ssitraining.pilot;
import org.junit.Test;import static org.junit.Assert.*;
public class SessionPolicyTest {
 @Test public void onlyFixedHttpsApiOriginIsAccepted(){
  assertEquals("ssi-training.vercel.app",SsiSessionPlugin.apiUri("/api/workspace?since=abc").getHost());
  for(String invalid:new String[]{"https://evil.invalid/api/auth","//evil.invalid/api","/api/../evil","/api/%2f%2fevil","/api/\\evil","/storage/private"}){
   try{SsiSessionPlugin.apiUri(invalid);fail("Accepted non-API target");}catch(IllegalArgumentException expected){}
  }
 }
}
