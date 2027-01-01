// Compiled into a separate QA executable, never into the installer.
// The only requests to the live site use an empty, disposable profile at /login.
using System;
using System.IO;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
internal partial class Portal {
    internal static async Task Check(string site, string role) {
        var data=Path.Combine(Path.GetTempPath(),"ssi-wv-qa-"+Guid.NewGuid().ToString("N"));
        using(var app = new Portal(site,data,false)) {
            app.ShowInTaskbar=false;
            app.Opacity=0;
            app.Show();
            await app.Initialize(await CoreWebView2Environment.CreateAsync(null,data));
            var core=app.view.CoreWebView2;
            core.Navigate(site+(role==null?"/login":"/"+role+"/hieu-suat"));
            await WaitFor(core,"navigator.userAgent.includes('SSITrainingDesktop/')" +
                (role==null?" && !!document.querySelector('#login-username') && !!document.querySelector('#login-password')":
                " && !!document.querySelector('#ssi-rail-links a[aria-current]')"));
            if(role==null) {Console.WriteLine("Production login loaded in Windows WebView2");return;}
            if(await core.ExecuteScriptAsync("!!document.querySelector('.ssi-download')")!="false")
                throw new Exception("Unexpected desktop installer prompt inside client");
            int count=Int32.Parse(await core.ExecuteScriptAsync("document.querySelectorAll('#ssi-rail-links a').length"));
            if(count<(role=="hoc-vien"?7:10))throw new Exception("Missing role navigation: "+count);
            for(int i=0;i<count;i++){
                var link="document.querySelectorAll('#ssi-rail-links a')["+i+"]";
                await core.ExecuteScriptAsync(link+".click()");
                await WaitFor(core,"location.pathname==="+link+".pathname && !!document.querySelector('main') && document.querySelector('main').innerText.trim().length>20");
                await Task.Delay(250);
                Console.WriteLine("OK "+app.view.Source.AbsolutePath);
            }
            await core.ExecuteScriptAsync("document.querySelector('.ssi-search-trigger').click()");
            await WaitFor(core,"!!document.querySelector('[role=dialog],dialog[open]')");
            Console.WriteLine("Search opened");
        }
    }
    private static async Task WaitFor(CoreWebView2 core,string expression){
        for(int n=0;n<120;n++){
            if(await core.ExecuteScriptAsync(expression)=="true")return;
            await Task.Delay(150);
        }
        throw new Exception("Timed out: "+expression);
    }
}
class PortalTests {
    [STAThread] public static int Main(){
        Application.EnableVisualStyles();
        int result=1;
        var context=new ApplicationContext();
        EventHandler run=null;
        run=async delegate {
            Application.Idle-=run;
            try {
                await Portal.Check(Portal.PortalOrigin,null);
                await Portal.Check("http://127.0.0.1:4875","hoc-vien");
                await Portal.Check("http://127.0.0.1:4876","quan-tri");
                result=0;
            }catch(Exception error){Console.WriteLine(error.ToString());}
            finally{context.ExitThread();}
        };
        Application.Idle+=run;
        Application.Run(context);
        return result;
    }
}
