using System;
using System.Drawing;
using System.Diagnostics;
using System.IO;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Reflection;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
[assembly: AssemblyTitle("SSI Training")]
[assembly: AssemblyVersion("1.0.2.0")]

internal partial class Portal : Form
{
    internal const string PortalOrigin = "https://ssi-learning-portal.vercel.app";
    internal const string RuntimeUrl = "https://developer.microsoft.com/microsoft-edge/webview2/";
    private static readonly string Profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SSI Training", "WebView2");
    private readonly WebView2 view = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.White };
    private readonly Label status = new Label { Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter, Text = "Đang kết nối SSI Training…" };
    private readonly Button retry = new Button { Text = "Thử lại", Dock = DockStyle.Bottom, Height = 48, Visible = false };
    private FormWindowState previous;
    private Rectangle bounds;
    private bool full;
    private bool exitReady, exitPending, exitApproved;
    private readonly string origin;
    private readonly string profile;

    [STAThread]
    static void Main()
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new Portal(PortalOrigin, Profile, true));
    }

    private Portal(string site, string data, bool main)
    {
        origin = site;
        profile = data;
        Text = "SSI Training";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        Font = new Font("Segoe UI", 11);
        ForeColor = Color.FromArgb(22, 46, 76);
        BackColor = Color.White;
        MinimumSize = new Size(680, 480);
        Size = new Size(1240, 800);
        StartPosition = FormStartPosition.CenterScreen;
        if (main) WindowState = FormWindowState.Maximized;
        Controls.Add(view);
        Controls.Add(status);
        Controls.Add(retry);
        status.BringToFront();
        retry.BringToFront();
        retry.Click += delegate { retry.Visible = false; status.Text = "Đang kết nối lại…"; view.Reload(); };
        if (main) Shown += async delegate {
            try {
                var env = await CoreWebView2Environment.CreateAsync(null, profile);
                await Initialize(env);
                view.CoreWebView2.Navigate(origin + "/login");
            } catch (WebView2RuntimeNotFoundException) {
                if (MessageBox.Show("Cần Microsoft Edge WebView2 Runtime. Mở trang tải của Microsoft?", Text,
                    MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes) OpenExternal(RuntimeUrl);
                Close();
            } catch (Exception) {
                MessageBox.Show("Không thể khởi động SSI Training. Hãy kiểm tra WebView2 và quyền ghi thư mục ứng dụng.", Text);
                Close();
            }
        };
    }

    private bool Internal(string url)
    {
        if (url.StartsWith("blob:", StringComparison.OrdinalIgnoreCase)) url = url.Substring(5);
        Uri uri;
        return Uri.TryCreate(url, UriKind.Absolute, out uri) &&
            String.Equals(uri.GetLeftPart(UriPartial.Authority), origin, StringComparison.OrdinalIgnoreCase);
    }

    private static void OpenExternal(string url)
    {
        Uri uri;
        if (!Uri.TryCreate(url, UriKind.Absolute, out uri) || uri.Scheme != Uri.UriSchemeHttps || uri.UserInfo.Length > 0) return;
        try { Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true }); }
        catch { MessageBox.Show("Không mở được liên kết trong trình duyệt mặc định.", "SSI Training"); }
    }

    private async Task Initialize(CoreWebView2Environment env, bool mainWindow = true)
    {
        await view.EnsureCoreWebView2Async(env);
        var core = view.CoreWebView2;
        core.Settings.UserAgent += " SSITrainingDesktop/1.0.2" + (mainWindow ? " SSIExit/1" : "");
        core.Settings.AreHostObjectsAllowed = false;
        core.Settings.IsWebMessageEnabled = mainWindow;
        if (mainWindow) {
            core.ContentLoading += (s,e) => { exitReady = exitPending = false; };
            core.WebMessageReceived += HandleExitMessage;
        }
        core.Settings.IsPasswordAutosaveEnabled = false;
        core.Settings.IsGeneralAutofillEnabled = false;
        core.Settings.AreDevToolsEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.IsBuiltInErrorPageEnabled = false;
        core.NavigationStarting += (s,e) => {
            if (Internal(e.Uri) || e.Uri == "about:blank") return;
            e.Cancel = true;
            if (e.IsUserInitiated) OpenExternal(e.Uri);
        };
        core.NewWindowRequested += async (s,e) => {
            e.Handled = true;
            if (!e.IsUserInitiated) return;
            if (!Internal(e.Uri)) { OpenExternal(e.Uri); return; }
            var deferral = e.GetDeferral();
            var child = new Portal(origin, profile, false);
            try {
                child.Show();
                await child.Initialize(env, false);
                e.NewWindow = child.view.CoreWebView2;
            } catch {
                child.Close();
                MessageBox.Show("Không thể mở tài liệu. Hãy thử lại.", Text);
            } finally { deferral.Complete(); }
        };
        core.ContainsFullScreenElementChanged += delegate {
            if (core.ContainsFullScreenElement == full) return;
            full = !full;
            if (full) {
                previous = WindowState;
                bounds = previous == FormWindowState.Normal ? Bounds : RestoreBounds;
                var monitor = Screen.FromControl(this);
                WindowState = FormWindowState.Normal;
                FormBorderStyle = FormBorderStyle.None;
                Bounds = monitor.Bounds;
            } else {
                FormBorderStyle = FormBorderStyle.Sizable;
                Bounds = bounds;
                WindowState = previous;
            }
        };
        core.NavigationCompleted += (s,e) => {
            if (e.IsSuccess) {
                status.Visible = retry.Visible = false;
                view.Focus();
            } else if (e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled) {
                status.Text = "Không thể kết nối SSI Training. Hãy kiểm tra mạng và thử lại.";
                status.Visible = retry.Visible = true;
            }
        };
        core.WindowCloseRequested += delegate { Close(); };
        core.ProcessFailed += (s,e) => {
            if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) {
                exitReady = exitPending = false;
                status.Text = "Phiên hiển thị bị gián đoạn. Hãy tải lại.";
                status.Visible = retry.Visible = true;
            } else if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited) {
                exitReady = exitPending = false;
                MessageBox.Show("Phiên ứng dụng bị gián đoạn. Vui lòng mở lại SSI Training.", Text);
                Close();
            }
        };
    }

    // Limit this protocol to the main portal document. Documents and blobs cannot close the app.
    private bool PortalDocument(string url) {
        Uri uri;
        return Uri.TryCreate(url, UriKind.Absolute, out uri) && uri.UserInfo.Length == 0 &&
            String.Equals(uri.GetLeftPart(UriPartial.Authority), origin, StringComparison.OrdinalIgnoreCase);
    }

    private void HandleExitMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e) {
        if (exitApproved || !PortalDocument(e.Source) || !PortalDocument(view.CoreWebView2.Source)) return;
        switch (e.WebMessageAsJson) {
            case "\"ssi.exitReady\"":
                exitReady = true;
                break;
            case "\"ssi.requestExit\"":
                if (exitReady && !exitPending) BeginInvoke(new Action(Close));
                break;
            case "\"ssi.exitCanceled\"":
                if (!exitPending) return;
                exitPending = false;
                view.Focus();
                break;
            case "\"ssi.exitAccepted\"":
                if (!exitPending) return;
                exitApproved = true;
                BeginInvoke(new Action(Close));
                break;
        }
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (e.CloseReason == CloseReason.UserClosing && !exitApproved && view.Source != null &&
            view.Source.AbsolutePath != "/login" && Internal(view.Source.AbsoluteUri) && !retry.Visible) {
            if (exitReady && PortalDocument(view.Source.AbsoluteUri)) {
                e.Cancel = true;
                if (!exitPending) {
                    exitPending = true;
                    view.Focus();
                    view.CoreWebView2.PostWebMessageAsString("ssi.askExit");
                }
            } else {
                // Startup, documents and cached web builds predating the exit protocol.
                e.Cancel = MessageBox.Show(this, "Bạn muốn thoát SSI Training? Hãy lưu bài hoặc nộp bài kiểm tra trước khi thoát.",
                    Text, MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes;
            }
        }
        base.OnFormClosing(e);
    }
}
