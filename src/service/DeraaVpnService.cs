using System;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Net.NetworkInformation;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using System.ServiceProcess;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

namespace DeraaVpnService
{
    public class DeraaService : ServiceBase
    {
        public const string ServiceNameConst = "DeraaVpnService";
        public const string PipeName = "DeraaVpnServicePipe";
        private const string DataDir = @"C:\ProgramData\DeraaVPN";
        private const string TokenFile = @"C:\ProgramData\DeraaVPN\service-token.txt";
        private const string ActiveCfgFile = @"C:\ProgramData\DeraaVPN\active.json";

        private readonly object _sync = new object();
        private volatile bool _stopping = false;
        private Thread _pipeThread;
        private Thread _watchdogThread;
        private Process _sbProc = null;
        private int _clientPid = 0;
        private string _authToken = "";
        private string _singBoxPath = "";

        public DeraaService()
        {
            ServiceName = ServiceNameConst;
            CanStop = true;
            CanShutdown = true;
            AutoLog = false;
        }

        public static void Main(string[] args)
        {
            ServiceBase.Run(new DeraaService());
        }

        protected override void OnStart(string[] args)
        {
            _stopping = false;
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            _singBoxPath = Path.Combine(baseDir, "sing-box.exe");

            EnsureDataDirAndToken();

            _pipeThread = new Thread(PipeServerLoop) { IsBackground = true };
            _pipeThread.Start();

            _watchdogThread = new Thread(ClientWatchdogLoop) { IsBackground = true };
            _watchdogThread.Start();
        }

        protected override void OnStop()
        {
            _stopping = true;
            StopSingBox();
        }

        protected override void OnShutdown()
        {
            _stopping = true;
            StopSingBox();
        }

        private void EnsureDataDirAndToken()
        {
            Directory.CreateDirectory(DataDir);
            if (!File.Exists(TokenFile) || string.IsNullOrWhiteSpace(File.ReadAllText(TokenFile)))
            {
                byte[] bytes = new byte[32];
                using (var rng = RandomNumberGenerator.Create())
                {
                    rng.GetBytes(bytes);
                }
                var sb = new StringBuilder(64);
                foreach (byte b in bytes) sb.Append(b.ToString("x2"));
                File.WriteAllText(TokenFile, sb.ToString(), Encoding.ASCII);
            }
            _authToken = File.ReadAllText(TokenFile, Encoding.ASCII).Trim();

            // Allow local interactive users to READ the token so non-elevated deraa-vpn.exe can authenticate
            try
            {
                var fs = File.GetAccessControl(TokenFile);
                fs.SetAccessRuleProtection(true, false);
                fs.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(WellKnownSidType.LocalSystemSid, null), FileSystemRights.FullControl, AccessControlType.Allow));
                fs.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(WellKnownSidType.BuiltinAdministratorsSid, null), FileSystemRights.FullControl, AccessControlType.Allow));
                fs.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(WellKnownSidType.InteractiveSid, null), FileSystemRights.Read, AccessControlType.Allow));
                File.SetAccessControl(TokenFile, fs);
            }
            catch { }
        }

        private PipeSecurity CreatePipeSecurity()
        {
            var ps = new PipeSecurity();
            ps.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(WellKnownSidType.LocalSystemSid, null), PipeAccessRights.FullControl, AccessControlType.Allow));
            ps.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(WellKnownSidType.BuiltinAdministratorsSid, null), PipeAccessRights.FullControl, AccessControlType.Allow));
            // Only local console interactive users (NEVER network/remote!)
            ps.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(WellKnownSidType.InteractiveSid, null), PipeAccessRights.ReadWrite, AccessControlType.Allow));
            return ps;
        }

        private void PipeServerLoop()
        {
            while (!_stopping)
            {
                NamedPipeServerStream pipe = null;
                try
                {
                    pipe = new NamedPipeServerStream(
                        PipeName,
                        PipeDirection.InOut,
                        8,
                        PipeTransmissionMode.Byte,
                        PipeOptions.None,
                        65536,
                        65536,
                        CreatePipeSecurity()
                    );
                    pipe.WaitForConnection();
                    if (_stopping)
                    {
                        try { pipe.Dispose(); } catch { }
                        break;
                    }

                    var clientPipe = pipe;
                    pipe = null;
                    ThreadPool.QueueUserWorkItem(_ => HandleClientPipe(clientPipe));
                }
                catch
                {
                    if (pipe != null)
                    {
                        try { pipe.Dispose(); } catch { }
                    }
                    Thread.Sleep(50);
                }
            }
        }

        private void HandleClientPipe(NamedPipeServerStream pipe)
        {
            try
            {
                string resp = HandleSingleRequest(pipe);
                byte[] outBytes = Encoding.UTF8.GetBytes(resp + "\n");
                pipe.Write(outBytes, 0, outBytes.Length);
                pipe.Flush();
                try { pipe.WaitForPipeDrain(); } catch { }
            }
            catch { }
            finally
            {
                try { if (pipe.IsConnected) pipe.Disconnect(); } catch { }
                try { pipe.Dispose(); } catch { }
            }
        }

        private void ClientWatchdogLoop()
        {
            while (!_stopping)
            {
                Thread.Sleep(2000);
                try
                {
                    int pidToWatch = 0;
                    bool running = false;
                    lock (_sync)
                    {
                        pidToWatch = _clientPid;
                        running = (_sbProc != null && !_sbProc.HasExited);
                    }
                    if (running && pidToWatch > 0)
                    {
                        bool alive = false;
                        try
                        {
                            using (var p = Process.GetProcessById(pidToWatch))
                            {
                                alive = !p.HasExited;
                            }
                        }
                        catch { alive = false; }

                        if (!alive)
                        {
                            // UI crashed or exited unexpectedly -> stop sing-box automatically so internet is never stuck!
                            StopSingBox();
                        }
                    }
                }
                catch { }
            }
        }

        private bool ConstantTimeEquals(string a, string b)
        {
            if (string.IsNullOrEmpty(a) || string.IsNullOrEmpty(b) || a.Length != b.Length) return false;
            int diff = 0;
            for (int i = 0; i < a.Length; i++) diff |= a[i] ^ b[i];
            return diff == 0;
        }

        private static string ExtractJsonString(string json, string key)
        {
            var m = Regex.Match(json, "\"" + Regex.Escape(key) + "\"\\s*:\\s*\"((?:\\\\.|[^\"\\\\])*)\"");
            if (!m.Success) return "";
            return Regex.Unescape(m.Groups[1].Value);
        }

        private static int ExtractJsonInt(string json, string key)
        {
            var m = Regex.Match(json, "\"" + Regex.Escape(key) + "\"\\s*:\\s*(\\d+)");
            int val;
            return m.Success && int.TryParse(m.Groups[1].Value, out val) ? val : 0;
        }

        private static string EscapeJson(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            return s.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", "").Replace("\n", " ");
        }

        private string HandleSingleRequest(NamedPipeServerStream pipe)
        {
            string line = "";
            using (var reader = new StreamReader(pipe, Encoding.UTF8, false, 8192, true))
            {
                line = reader.ReadLine() ?? "";
            }
            if (string.IsNullOrWhiteSpace(line) || line.Length > 262144)
                return "{\"ok\":false,\"error\":\"invalid_request\"}";

            string token = ExtractJsonString(line, "token");
            if (!ConstantTimeEquals(token, _authToken))
                return "{\"ok\":false,\"error\":\"unauthorized\"}";

            string cmd = ExtractJsonString(line, "cmd");
            if (cmd == "ping" || cmd == "stats")
            {
                bool running = false;
                int pid = 0;
                lock (_sync)
                {
                    if (_sbProc != null && !_sbProc.HasExited)
                    {
                        running = true;
                        pid = _sbProc.Id;
                    }
                }
                long rx = 0, tx = 0;
                ReadTunBytes(out rx, out tx);
                return "{\"ok\":true,\"version\":\"1.0.0\",\"running\":" + (running ? "true" : "false") + ",\"pid\":" + pid + ",\"rxBytes\":" + rx + ",\"txBytes\":" + tx + "}";
            }

            if (cmd == "stop")
            {
                StopSingBox();
                return "{\"ok\":true}";
            }

            if (cmd == "start")
            {
                string b64 = ExtractJsonString(line, "configB64");
                int clientPid = ExtractJsonInt(line, "clientPid");
                if (string.IsNullOrWhiteSpace(b64))
                    return "{\"ok\":false,\"error\":\"missing_config\"}";

                string configJson = "";
                try
                {
                    byte[] raw = Convert.FromBase64String(b64);
                    if (raw.Length > 200000) return "{\"ok\":false,\"error\":\"config_too_large\"}";
                    configJson = Encoding.UTF8.GetString(raw).Trim();
                }
                catch
                {
                    return "{\"ok\":false,\"error\":\"invalid_base64\"}";
                }

                if (!configJson.StartsWith("{") || !configJson.EndsWith("}") || !configJson.Contains("\"inbounds\""))
                    return "{\"ok\":false,\"error\":\"invalid_singbox_config\"}";

                string err;
                int pid = StartSingBox(configJson, clientPid, out err);
                if (pid <= 0)
                    return "{\"ok\":false,\"error\":\"" + EscapeJson(err) + "\"}";
                return "{\"ok\":true,\"pid\":" + pid + "}";
            }

            return "{\"ok\":false,\"error\":\"unknown_cmd\"}";
        }

        private void ReadTunBytes(out long rx, out long tx)
        {
            rx = 0; tx = 0;
            try
            {
                foreach (var nic in NetworkInterface.GetAllNetworkInterfaces())
                {
                    if (string.Equals(nic.Name, "DeraaVPN", StringComparison.OrdinalIgnoreCase))
                    {
                        var st = nic.GetIPStatistics();
                        rx = st.BytesReceived;
                        tx = st.BytesSent;
                        return;
                    }
                }
            }
            catch { }
        }

        private void WipeActiveConfig()
        {
            try
            {
                if (File.Exists(ActiveCfgFile))
                {
                    long len = new FileInfo(ActiveCfgFile).Length;
                    File.WriteAllBytes(ActiveCfgFile, new byte[Math.Max(64, Math.Min(len, 262144))]);
                    File.Delete(ActiveCfgFile);
                }
            }
            catch { }
        }

        private void StopSingBox()
        {
            lock (_sync)
            {
                _clientPid = 0;
                if (_sbProc != null)
                {
                    try
                    {
                        if (!_sbProc.HasExited)
                        {
                            _sbProc.Kill();
                            _sbProc.WaitForExit(3000);
                        }
                    }
                    catch { }
                    try { _sbProc.Dispose(); } catch { }
                    _sbProc = null;
                }
                WipeActiveConfig();
            }
        }

        private int StartSingBox(string configJson, int clientPid, out string err)
        {
            err = "";
            if (!File.Exists(_singBoxPath))
            {
                err = "sing-box.exe not found next to service";
                return 0;
            }

            StopSingBox();

            lock (_sync)
            {
                try
                {
                    Directory.CreateDirectory(DataDir);
                    File.WriteAllText(ActiveCfgFile, configJson, new UTF8Encoding(false));
                    // Restrict active.json strictly to SYSTEM + Administrators
                    try
                    {
                        var fs = File.GetAccessControl(ActiveCfgFile);
                        fs.SetAccessRuleProtection(true, false);
                        fs.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(WellKnownSidType.LocalSystemSid, null), FileSystemRights.FullControl, AccessControlType.Allow));
                        fs.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(WellKnownSidType.BuiltinAdministratorsSid, null), FileSystemRights.FullControl, AccessControlType.Allow));
                        File.SetAccessControl(ActiveCfgFile, fs);
                    }
                    catch { }

                    var psi = new ProcessStartInfo
                    {
                        FileName = _singBoxPath,
                        Arguments = "run -c \"" + ActiveCfgFile + "\"",
                        WorkingDirectory = Path.GetDirectoryName(_singBoxPath),
                        UseShellExecute = false,
                        CreateNoWindow = true,
                        RedirectStandardError = true,
                        RedirectStandardOutput = true
                    };
                    var proc = Process.Start(psi);
                    if (proc == null)
                    {
                        WipeActiveConfig();
                        err = "failed to spawn sing-box";
                        return 0;
                    }

                    var errBuf = new StringBuilder();
                    proc.ErrorDataReceived += (s, e) => { if (e.Data != null && errBuf.Length < 1024) errBuf.AppendLine(e.Data); };
                    proc.OutputDataReceived += (s, e) => { };
                    proc.BeginErrorReadLine();
                    proc.BeginOutputReadLine();

                    // Brief check to catch instant startup failures while sing-box reads active.json
                    for (int i = 0; i < 12; i++)
                    {
                        Thread.Sleep(120);
                        if (proc.HasExited)
                        {
                            WipeActiveConfig();
                            err = "sing-box exited (" + proc.ExitCode + "): " + errBuf.ToString().Trim();
                            try { proc.Dispose(); } catch { }
                            return 0;
                        }
                    }

                    // sing-box loaded config into memory — immediately zero-wipe active.json from disk!
                    WipeActiveConfig();
                    _sbProc = proc;
                    _clientPid = clientPid;
                    return proc.Id;
                }
                catch (Exception ex)
                {
                    WipeActiveConfig();
                    err = ex.Message;
                    return 0;
                }
            }
        }
    }
}
