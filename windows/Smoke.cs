// Compiled into a separate QA executable, never into the installer.
// The only requests to the live site use an empty, disposable profile at /login.
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
internal partial class Portal {
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h,int m,IntPtr w,IntPtr l);
    async Task<string> Js(string code) {return await view.CoreWebView2.ExecuteScriptAsync(code);}
    const string Popup = "#ssi-exit-dialog dialog[open]";
    async Task Key(string key, int code) {
        foreach(string type in new[]{"keyDown","keyUp"}) {
            string text=key=="Enter" && type=="keyDown" ? ",\"text\":\"\\r\"" : "";
            await view.CoreWebView2.CallDevToolsProtocolMethodAsync("Input.dispatchKeyEvent",
              "{\"type\":\""+type+"\",\"key\":\""+key+"\",\"code\":\""+key+"\",\"windowsVirtualKeyCode\":"+code+text+"}");
        }
    }
    async Task CheckClose(bool icon, string action, string picture) {
        if(icon)await Js("document.querySelector('.ssi-exit').click()");
        else PostMessage(Handle,0x0112,new IntPtr(0xF060),IntPtr.Zero);
        await WaitFor(view.CoreWebView2,"!!document.querySelector('"+Popup+"')");
        await Task.Delay(340);
        string details = await Js("(()=>{const d=document.querySelector('"+Popup+"');return [d.querySelector('h2').innerText,document.activeElement.innerText,d.querySelector('.feedback-icon svg').getAttribute('class'),getComputedStyle(d).fontFamily]})()");
        Console.WriteLine((icon?"Power":"Windows X")+" "+details);
        if(!details.Contains("Ở lại") || !details.Contains("Thoát SSI Training?") || !details.Contains("Be Vietnam Pro")) throw new Exception("Text, focus or font mismatch");
        PostMessage(Handle,0x0112,new IntPtr(0xF060),IntPtr.Zero);
        await Task.Delay(120);
        if(await Js("document.querySelectorAll('"+Popup+"').length===1")!="true")throw new Exception("Duplicate dialog");
        if(picture!=null) {
            using(var image=File.Create(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,picture+".png")))await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,image);
        }
        if(action=="Esc") await Key("Escape",27);
        else if(action=="Enter") await Key("Enter",13);
        else {
            string selector=action=="Exit"?".feedback-buttons button:last-child":action=="Stay"?".feedback-buttons button:first-child":".feedback-x";
            await Js("document.querySelector('"+Popup+" "+selector+"').click()");
        }
        await Task.Delay(410);
        if(action=="Exit") {
            if(!IsDisposed)throw new Exception("Confirmation did not close");
        } else {
            if(IsDisposed || exitPending || await Js("!!document.querySelector('"+Popup+"')")!="false")throw new Exception("Cancel failed: "+action);
        }
        Console.WriteLine(action+" PASS");
    }
    internal static async Task Check(string site, string role) {
        var data=Path.Combine(Path.GetTempPath(),"ssi-wv-qa-"+Guid.NewGuid().ToString("N"));
        using(var app = new Portal(site,data,false)) {
            app.Size = new System.Drawing.Size(1580,975);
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
            await WaitFor(core,"!!document.querySelector('.ssi-exit')");
            if(!app.exitReady)throw new Exception("Exit bridge is not ready");
            await core.ExecuteScriptAsync("window.chrome.webview.postMessage('ssi.exitAccepted')");
            await Task.Delay(150);
            if(app.IsDisposed || app.exitApproved)throw new Exception("Unprompted exit was accepted");
            string path=app.view.Source.AbsolutePath;
            await app.CheckClose(true,"Stay",role+"-exit");
            await app.CheckClose(false,"X",null);
            await app.CheckClose(false,"Esc",null);
            await app.CheckClose(true,"Enter",null);
            if(app.view.Source.AbsolutePath!=path)throw new Exception("Exit cancelled but route changed");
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
            await app.CheckClose(false,"Esc",null);
            await WaitFor(core,"!!document.querySelector('.system-search[open]')");
            await app.Key("Escape",27);
            await WaitFor(core,"!document.querySelector('.system-search[open]')");
            app.Size=new System.Drawing.Size(800,525);
            await Task.Delay(350);
            await core.ExecuteScriptAsync("document.querySelector('.ssi-rail-toggle').click()");
            await Task.Delay(350);
            await WaitFor(core,"document.querySelector('.ssi-sidebar').dataset.open==='true'");
            if(await core.ExecuteScriptAsync("(()=>{const b=document.querySelector('.ssi-exit').getBoundingClientRect();return b.top>=document.querySelector('#ssi-rail-links').getBoundingClientRect().bottom && b.bottom<=innerHeight && b.left>=0})()")!="true")
                throw new Exception("Exit button overlaps the navigation");
            await app.CheckClose(role=="hoc-vien","Exit",role+"-exit-small");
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
