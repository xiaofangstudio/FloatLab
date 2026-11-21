using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("FloatLab")]
[assembly: AssemblyProduct("FloatLab 小方工作室 Copper 工作台")]
[assembly: AssemblyDescription("FloatLab desktop workspace")]
[assembly: AssemblyVersion("2.3.0.0")]

internal static class FloatLabLauncher
{
    [DllImport("shell32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern int SetCurrentProcessExplicitAppUserModelID(string appId);

    private const string AppUserModelId = "FloatLab.Copper.Workbench";

    private static readonly string[] EdgeCandidates = new string[]
    {
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Microsoft", "Edge", "Application", "msedge.exe"),
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Microsoft", "Edge", "Application", "msedge.exe"),
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Google", "Chrome", "Application", "chrome.exe"),
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Google", "Chrome", "Application", "chrome.exe")
    };

    [STAThread]
    private static void Main()
    {
        // Own the taskbar identity explicitly. Without this, Windows can group the
        // WebView2 surface under Microsoft Edge even though the top-level window is
        // a WinForms FloatLab window.
        try { SetCurrentProcessExplicitAppUserModelID(AppUserModelId); }
        catch (Exception) { }

        string baseDir = AppDomain.CurrentDomain.BaseDirectory;
        string root = Path.Combine(baseDir, "app", "build");
        if (!Directory.Exists(root))
        {
            TryWriteError(baseDir, "找不到 app\\build，请把 app\\build 与 FloatLab.exe 放在同一目录。");
            return;
        }

        TcpListener listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        int port = ((IPEndPoint)listener.LocalEndpoint).Port;
        Thread server = new Thread(delegate()
        {
            Serve(listener, root);
        });
        server.IsBackground = true;
        server.Start();

        string url = "http://127.0.0.1:" + port + "/editor.html";

        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        try
        {
            Application.Run(new FloatLabWindow(url));
        }
        catch (Exception error)
        {
            TryWriteError(baseDir, "启动桌面窗口失败：" + error.Message);
        }
        finally
        {
            listener.Stop();
        }
    }

    private sealed class FloatLabWindow : Form
    {
        private readonly string startUrl;
        private WebView2 webView;

        public FloatLabWindow(string url)
        {
            startUrl = url;
            Text = "FloatLab · Copper 工作台";
            Width = 1500;
            Height = 940;
            MinimumSize = new Size(1100, 720);
            StartPosition = FormStartPosition.CenterScreen;
            ShowInTaskbar = true;
            BackColor = Color.FromArgb(236, 247, 253);
            try
            {
                Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            }
            catch (Exception)
            {
                // The default WinForms icon is fine if the executable icon is unavailable.
            }

            webView = new WebView2();
            webView.Dock = DockStyle.Fill;
            Controls.Add(webView);
            Load += OnLoad;
        }

        private async void OnLoad(object sender, EventArgs e)
        {
            try
            {
                string userData = Environment.GetEnvironmentVariable("FLOATLAB_WEBVIEW2_USERDATA");
                if (string.IsNullOrEmpty(userData))
                {
                    userData = Path.Combine(
                        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                        "FloatLab", "WebView2-2.4");
                }
                Directory.CreateDirectory(userData);
                CoreWebView2Environment environment = await CoreWebView2Environment.CreateAsync(null, userData);
                await webView.EnsureCoreWebView2Async(environment);
                CoreWebView2 core = webView.CoreWebView2;
                core.Settings.AreDefaultContextMenusEnabled = false;
                core.Settings.AreDevToolsEnabled = false;
                core.Settings.IsStatusBarEnabled = false;
                core.Settings.AreBrowserAcceleratorKeysEnabled = false;
                core.Settings.IsZoomControlEnabled = false;
                core.SetVirtualHostNameToFolderMapping(
                    "floatlab.local",
                    Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "app", "build"),
                    CoreWebView2HostResourceAccessKind.Allow);
                webView.Source = new Uri(startUrl);
            }
            catch (Exception error)
            {
                TryWriteError(AppDomain.CurrentDomain.BaseDirectory, "WebView2 初始化失败：" + error.Message);
                Close();
            }
        }
    }

    private static void TryWriteError(string baseDir, string message)
    {
        try
        {
            File.WriteAllText(
                Path.Combine(baseDir, "FloatLab-Launcher-Error.txt"),
                message + Environment.NewLine,
                Encoding.UTF8);
        }
        catch (Exception)
        {
            // Nothing else to do in a GUI-less launcher.
        }
    }

    private static void Serve(TcpListener listener, string root)
    {
        while (true)
        {
            TcpClient client = null;
            try
            {
                client = listener.AcceptTcpClient();
            }
            catch (Exception)
            {
                return;
            }
            ThreadPool.QueueUserWorkItem(delegate(object state)
            {
                HandleClient((TcpClient)state, root);
            }, client);
        }
    }

    private static void HandleClient(TcpClient client, string root)
    {
        Stream stream = null;
        try
        {
            client.ReceiveTimeout = 5000;
            client.SendTimeout = 5000;
            stream = client.GetStream();
            StreamReader reader = new StreamReader(stream, Encoding.ASCII, false);
            string requestLine = reader.ReadLine();
            if (requestLine == null) return;

            string method = "GET";
            string target = "/";
            string[] parts = requestLine.Split(' ');
            if (parts.Length >= 2)
            {
                method = parts[0];
                target = parts[1];
            }

            string header;
            do
            {
                header = reader.ReadLine();
            }
            while (header != null && header.Length > 0);

            int query = target.IndexOf('?');
            if (query >= 0) target = target.Substring(0, query);
            target = Uri.UnescapeDataString(target);
            if (target == "/" || target.Length == 0) target = "/editor.html";

            string relative = target.TrimStart('/').Replace('/', Path.DirectorySeparatorChar);
            string full = Path.GetFullPath(Path.Combine(root, relative));
            string rootFull = Path.GetFullPath(root);
            if (!full.StartsWith(rootFull, StringComparison.OrdinalIgnoreCase))
            {
                Write(stream, 403, "Forbidden", "text/plain", Encoding.UTF8.GetBytes("Forbidden"));
                return;
            }
            if (Directory.Exists(full)) full = Path.Combine(full, "index.html");
            if (!File.Exists(full))
            {
                Write(stream, 404, "Not Found", "text/plain", Encoding.UTF8.GetBytes("Not Found"));
                return;
            }

            byte[] content = File.ReadAllBytes(full);
            string contentType = ContentType(full);
            if (method == "HEAD")
            {
                WriteHead(stream, 200, "OK", contentType, content.Length);
            }
            else
            {
                Write(stream, 200, "OK", contentType, content);
            }
        }
        catch (Exception)
        {
            // The browser will show its own network error if this request failed.
        }
        finally
        {
            try { if (stream != null) stream.Close(); } catch (Exception) { }
            try { client.Close(); } catch (Exception) { }
        }
    }

    private static void Write(Stream stream, int status, string reason, string type, byte[] body)
    {
        WriteHead(stream, status, reason, type, body.Length);
        stream.Write(body, 0, body.Length);
        stream.Flush();
    }

    private static void WriteHead(Stream stream, int status, string reason, string type, int length)
    {
        StringBuilder head = new StringBuilder();
        head.Append("HTTP/1.1 ").Append(status).Append(' ').Append(reason).Append("\r\n");
        head.Append("Content-Type: ").Append(type).Append("\r\n");
        head.Append("Content-Length: ").Append(length).Append("\r\n");
        head.Append("Cache-Control: no-cache\r\n");
        head.Append("Connection: close\r\n\r\n");
        byte[] bytes = Encoding.ASCII.GetBytes(head.ToString());
        stream.Write(bytes, 0, bytes.Length);
    }

    private static string ContentType(string path)
    {
        string ext = Path.GetExtension(path).ToLowerInvariant();
        switch (ext)
        {
            case ".html": return "text/html; charset=utf-8";
            case ".js": return "application/javascript; charset=utf-8";
            case ".mjs": return "application/javascript; charset=utf-8";
            case ".css": return "text/css; charset=utf-8";
            case ".json": return "application/json; charset=utf-8";
            case ".svg": return "image/svg+xml";
            case ".png": return "image/png";
            case ".jpg":
            case ".jpeg": return "image/jpeg";
            case ".gif": return "image/gif";
            case ".ico": return "image/x-icon";
            case ".wasm": return "application/wasm";
            case ".woff": return "font/woff";
            case ".woff2": return "font/woff2";
            case ".ttf": return "font/ttf";
            case ".mp3": return "audio/mpeg";
            case ".wav": return "audio/wav";
            case ".ogg": return "audio/ogg";
            case ".mp4": return "video/mp4";
            case ".sb3": return "application/octet-stream";
            default: return "application/octet-stream";
        }
    }
}
