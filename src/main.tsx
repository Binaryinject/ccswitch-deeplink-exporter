import { StrictMode, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import {
  Alert,
  AppBar,
  Box,
  Button,
  Chip,
  CircularProgress,
  Container,
  CssBaseline,
  Divider,
  IconButton,
  InputAdornment,
  Paper,
  Snackbar,
  Stack,
  TextField,
  Toolbar,
  Tooltip,
  Typography,
  createTheme,
  ThemeProvider,
} from "@mui/material";
import { CloudDownload, Copy, Download, ExternalLink, Layers3, Link2, RefreshCw, Search, Sparkles, Gauge } from "lucide-react";
import "./style.css";

interface DeeplinkItem {
  id: string;
  item_type: "provider" | "skill";
  name: string;
  app: string;
  deeplink: string | null;
  unavailable: string | null;
  endpoint: string;
  model: string;
  is_current: boolean;
  usage_enabled: boolean | null;
}

const theme = createTheme({
  palette: { mode: "light", primary: { main: "#4867e8" }, background: { default: "#f7f8fa", paper: "#ffffff" }, text: { primary: "#171923", secondary: "#717786" } },
  shape: { borderRadius: 12 },
  typography: { fontFamily: 'Inter, "Microsoft YaHei", "PingFang SC", sans-serif', button: { textTransform: "none", fontWeight: 600 } },
  components: {
    MuiButton: { styleOverrides: { root: { borderRadius: 9, paddingInline: 16 } } },
    MuiPaper: { styleOverrides: { rounded: { borderRadius: 14 } } },
  },
});

const APP_LABELS: Record<string, string> = {
  claude: "Claude", "claude-desktop": "Claude Desktop", codex: "Codex", gemini: "Gemini", agy: "Antigravity",
  grokbuild: "Grok Build", opencode: "OpenCode", openclaw: "OpenClaw", hermes: "Hermes", pi: "Pi",
  mcode: "MCode", kimi: "Kimi", dsh: "DSH", omp: "OMP", workbuddy: "WorkBuddy", zcode: "ZCode", copilot: "Copilot", skill: "Skills",
};

function App() {
  const [items, setItems] = useState<DeeplinkItem[]>([]);
  const [dbPath, setDbPath] = useState("");
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [updateInfo, setUpdateInfo] = useState<{ latest_version: string; current_version: string; download_url: string; asset_name: string } | null>(null);
  const initialLoadStarted = useRef(false);

  async function refresh() {
    setLoading(true);
    setError("");
    try {
      const [path, data] = await Promise.all([
        invoke<string>("get_db_path_str"),
        invoke<DeeplinkItem[]>("load_deeplinks"),
      ]);
      setDbPath(path);
      setItems(data);
    } catch (reason) {
      setError(typeof reason === "string" ? reason : String(reason));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (initialLoadStarted.current) return;
    initialLoadStarted.current = true;
    refresh();
    invoke<{ has_update: boolean; latest_version: string; current_version: string; download_url: string; asset_name: string }>("check_update")
      .then((info) => { if (info.has_update) setUpdateInfo(info); })
      .catch(() => undefined);
  }, []);

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setToast("已复制到剪贴板");
    } catch {
      setToast("复制失败，请检查剪贴板权限");
    }
  }

  const providers = items.filter((item) => item.item_type === "provider");
  const skills = items.filter((item) => item.item_type === "skill");
  const available = items.filter((item) => item.deeplink);
  const appTypes = new Set(providers.map((item) => item.app));
  const filteredItems = useMemo(() => items.filter((item) => {
    const matchesFilter = filter === "all" || (filter === "skill" ? item.item_type === "skill" : item.app === filter);
    const term = search.trim().toLowerCase();
    return matchesFilter && (!term || `${item.name} ${item.endpoint} ${item.model} ${item.app}`.toLowerCase().includes(term));
  }), [items, filter, search]);

  function exportHtml() {
    const payload = JSON.stringify(items).replace(/</g, "\\u003c");
    const page = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CC Switch 配置分享</title><style>*{box-sizing:border-box}body{margin:0;background:#f7f8fa;color:#20232c;font:15px system-ui,"Microsoft YaHei",sans-serif}.wrap{max-width:1020px;margin:auto;padding:44px 24px}.head{display:flex;justify-content:space-between;align-items:center;gap:20px;margin-bottom:28px}.eyebrow{color:#5865d8;font-weight:700;font-size:12px;letter-spacing:.08em}.head h1{font-size:28px;margin:8px 0}.sub,.meta,.fine{color:#737989;font-size:13px}.actions,.filters{display:flex;gap:8px;flex-wrap:wrap}.button{border:0;border-radius:9px;padding:10px 14px;background:#fff;color:#313746;cursor:pointer}.button.primary{background:#4867e8;color:#fff}.filters{margin:20px 0}.filters .active{background:#e8ebff;color:#4159cf}.list{display:grid;gap:12px}.card{background:#fff;border:1px solid #eaecf1;border-radius:13px;padding:19px 21px}.row{display:flex;justify-content:space-between;gap:12px;align-items:center}.title{font-weight:650}.chip{display:inline-block;border-radius:20px;padding:4px 10px;background:#eef0f5;color:#50596c;font-size:12px}.meta{display:flex;gap:18px;flex-wrap:wrap;margin:11px 0}.fine{color:#ae5138}.url{font:12px ui-monospace,monospace;color:#626979;overflow-wrap:anywhere;padding:12px 0;display:none}.url.open{display:block}a.button{text-decoration:none}.empty{padding:32px;background:white;border-radius:12px;color:#687080}</style><main class="wrap"><header class="head"><div><div class="eyebrow">CC SWITCH · CONFIGURATION EXPORT</div><h1>配置分享中心</h1><p class="sub">导出时间 ${new Date().toLocaleString("zh-CN")} · ${available.length} 条可导入链接</p></div><button class="button primary" onclick="copyAll()">复制所有链接</button></header><nav class="filters"><button class="button primary active" onclick="filter('all',this)">全部</button>${[...new Set(items.map(x=>x.app))].map(x=>`<button class="button" onclick="filter(${JSON.stringify(x)},this)">${escapeHtml(APP_LABELS[x] ?? x)}</button>`).join("")}</nav><section class="list" id="list">${items.map((x,i)=>`<article class="card" data-app="${escapeHtml(x.app)}"><div class="row"><div><span class="chip">${escapeHtml(APP_LABELS[x.app] ?? x.app)}</span> <span class="title">${escapeHtml(x.name)}</span>${x.is_current?'　<span class="chip">当前</span>':''}</div>${x.usage_enabled===null?'':`<span class="chip">用量查询 ${x.usage_enabled?'已启用':'未启用'}</span>`}</div><div class="meta">${x.endpoint?`<span>${escapeHtml(x.endpoint)}</span>`:''}${x.model?`<span>${escapeHtml(x.model)}</span>`:''}</div>${x.unavailable?`<div class="fine">${escapeHtml(x.unavailable)}</div>`:''}<div class="actions">${x.deeplink?`<a class="button primary" href="${escapeHtml(x.deeplink)}">导入到 CC Switch</a><button class="button" onclick="copyOne(${i})">复制链接</button>`:''}<button class="button" onclick="document.getElementById('url-${i}').classList.toggle('open')">查看链接</button></div><div class="url" id="url-${i}">${escapeHtml(x.deeplink ?? x.unavailable ?? '')}</div></article>`).join('') || '<div class="empty">没有配置项</div>'}</section></main><script>const data=${payload};function copyText(t){navigator.clipboard.writeText(t)}function copyOne(i){if(data[i].deeplink)copyText(data[i].deeplink)}function copyAll(){copyText(data.map(x=>x.deeplink).filter(Boolean).join('\\n'))}function filter(app,button){document.querySelectorAll('.filters button').forEach(x=>x.classList.remove('active'));button.classList.add('active');document.querySelectorAll('.card').forEach(x=>x.hidden=app!=='all'&&x.dataset.app!==app)}function escapeHtml(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}</script></html>`;
    const blob = new Blob([page], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "ccswitch-deeplinks.html";
    anchor.click();
    URL.revokeObjectURL(url);
    setToast("已导出独立 HTML 页面");
  }

  const filters = [
    { id: "all", label: "全部", count: items.length },
    ...[...appTypes].map((app) => ({ id: app, label: APP_LABELS[app] ?? app, count: providers.filter((item) => item.app === app).length })),
    { id: "skill", label: "Skills", count: skills.length },
  ];

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <AppBar className="topbar" position="sticky" elevation={0} color="inherit">
        <Toolbar className="topbar-inner">
          <Box className="brand-mark"><Layers3 size={19} /></Box>
          <Typography fontWeight={700}>CC Switch</Typography>
          <Typography className="brand-divider" color="text.secondary">/</Typography>
          <Typography color="text.secondary">导出中心</Typography>
          <Box sx={{ flex: 1 }} />
          <Tooltip title="重新读取配置">
            <span><IconButton onClick={refresh} disabled={loading} aria-label="刷新配置"><RefreshCw size={18} /></IconButton></span>
          </Tooltip>
        </Toolbar>
      </AppBar>

      <Container maxWidth="lg" className="page-shell">
        {updateInfo && <Alert severity="info" className="update-alert" action={<Button size="small" color="primary" onClick={async (event) => {
          const button = event.currentTarget;
          button.disabled = true;
          button.textContent = "正在下载…";
          try {
            await invoke("download_and_install", { url: updateInfo.download_url, assetName: updateInfo.asset_name });
            setToast("安装包已下载，正在启动安装程序");
          } catch (reason) {
            button.disabled = false;
            button.textContent = "重试下载";
            setToast(`下载失败：${String(reason)}`);
          }
        }}>下载并安装</Button>}>发现新版本 v{updateInfo.latest_version}（当前 v{updateInfo.current_version}）</Alert>}
        <Box className="hero">
          <Box className="hero-copy">
            <Chip icon={<Sparkles size={14} />} label="CONFIGURATION MANAGER" className="eyebrow-chip" />
            <Typography component="h1" variant="h3" fontWeight={750} letterSpacing="-0.045em">配置分享中心</Typography>
            <Typography color="text.secondary">查看、迁移并分享 CC Switch 中的供应商配置与 Skill 仓库。</Typography>
            {dbPath && <Typography className="path-line" title={dbPath}>{dbPath}</Typography>}
          </Box>
          <Stack className="hero-actions" direction="row" spacing={1.2}>
            <Button variant="outlined" startIcon={<Copy size={16} />} onClick={() => copy(available.map((item) => item.deeplink).filter(Boolean).join("\n"))} disabled={!available.length}>复制全部</Button>
            <Button variant="contained" startIcon={<Download size={16} />} onClick={exportHtml} disabled={!items.length}>导出 HTML</Button>
          </Stack>
        </Box>

        <Box className="summary-grid">
          <Paper className="summary-card" variant="outlined"><Box className="summary-icon indigo"><Link2 size={18} /></Box><Box><Typography variant="h5" fontWeight={720}>{available.length}</Typography><Typography variant="caption" color="text.secondary">可导入链接</Typography></Box></Paper>
          <Paper className="summary-card" variant="outlined"><Box className="summary-icon mint"><Gauge size={18} /></Box><Box><Typography variant="h5" fontWeight={720}>{providers.filter((item) => item.usage_enabled).length}</Typography><Typography variant="caption" color="text.secondary">用量查询配置</Typography></Box></Paper>
          <Paper className="summary-card" variant="outlined"><Box className="summary-icon amber"><Layers3 size={18} /></Box><Box><Typography variant="h5" fontWeight={720}>{appTypes.size}</Typography><Typography variant="caption" color="text.secondary">应用类型</Typography></Box></Paper>
          <Paper className="summary-card" variant="outlined"><Box className="summary-icon violet"><CloudDownload size={18} /></Box><Box><Typography variant="h5" fontWeight={720}>{skills.length}</Typography><Typography variant="caption" color="text.secondary">Skill 仓库</Typography></Box></Paper>
        </Box>

        <Box className="list-heading">
          <Box><Typography variant="h6" fontWeight={700}>已保存配置</Typography><Typography variant="body2" color="text.secondary">配置链接会包含可迁移的用量查询设置。</Typography></Box>
          <TextField size="small" placeholder="搜索名称、端点或模型" value={search} onChange={(event) => setSearch(event.target.value)} className="search-field" InputProps={{ startAdornment: <InputAdornment position="start"><Search size={17} /></InputAdornment> }} />
        </Box>

        <Stack className="filter-row" direction="row" spacing={0.8} useFlexGap flexWrap="wrap">
          {filters.map((item) => <Button key={item.id} size="small" variant={filter === item.id ? "contained" : "text"} onClick={() => setFilter(item.id)}>{item.label}<span className="filter-count">{item.count}</span></Button>)}
        </Stack>

        {error && <Alert severity="error" action={<Button color="inherit" size="small" onClick={refresh}>重试</Button>}>{error}</Alert>}
        {loading ? <Box className="loading-state"><CircularProgress size={25} /><Typography color="text.secondary">正在读取本机配置…</Typography></Box> : !error && filteredItems.length === 0 ? <Paper className="empty-state" variant="outlined"><Search size={24} /><Typography fontWeight={650}>没有找到匹配的配置</Typography><Typography variant="body2" color="text.secondary">调整筛选条件或搜索关键词。</Typography></Paper> : !error && <Stack spacing={1.1} className="config-list">
          {filteredItems.map((item) => <Paper key={item.id} className="config-card" variant="outlined">
            <Box className="card-topline"><Stack direction="row" spacing={1} alignItems="center"><Chip size="small" label={APP_LABELS[item.app] ?? item.app} className="app-chip" /><Typography className="config-name" fontWeight={650}>{item.name}</Typography>{item.is_current && <Chip size="small" label="当前使用" className="current-chip" />}</Stack>{item.usage_enabled !== null && <Chip size="small" label={`用量查询 ${item.usage_enabled ? "已启用" : "未启用"}`} className={item.usage_enabled ? "usage-on" : "usage-off"} />}</Box>
            {(item.endpoint || item.model) && <Stack direction="row" spacing={2.3} useFlexGap flexWrap="wrap" className="meta-row"><Typography variant="body2" color="text.secondary">{item.endpoint || ""}</Typography>{item.model && <Typography variant="body2" color="text.secondary">{item.model}</Typography>}</Stack>}
            {item.unavailable && <Alert severity="warning" variant="outlined" className="availability-alert">{item.unavailable}</Alert>}
            <Divider className="card-divider" />
            <Box className="card-bottom"><Stack direction="row" spacing={1}>
              {item.deeplink ? <><Button size="small" variant="contained" component="a" href={item.deeplink} endIcon={<ExternalLink size={14} />}>导入到 CC Switch</Button><Button size="small" variant="outlined" startIcon={<Copy size={14} />} onClick={() => copy(item.deeplink!)}>复制链接</Button></> : <Button size="small" variant="outlined" disabled>暂无可导入链接</Button>}
            </Stack><Typography variant="caption" color="text.secondary">{item.item_type === "skill" ? "GitHub Skill 仓库" : item.app}</Typography></Box>
          </Paper>)}
        </Stack>}

        <Box className="footer-note"><Divider /><Typography variant="caption" color="text.secondary">本机只读读取 CC Switch 数据库　·　分享链接包含配置中的 API Key 与用量查询凭据</Typography></Box>
      </Container>
      <Snackbar open={Boolean(toast)} autoHideDuration={2200} onClose={() => setToast("")} message={toast} anchorOrigin={{ vertical: "bottom", horizontal: "center" }} />
    </ThemeProvider>
  );
}

function escapeHtml(text: string): string {
  const entityMap: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return text.replace(/[&<>"']/g, (character) => entityMap[character]);
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);

