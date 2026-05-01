import React, { useEffect, useState } from "react";
import {
  Settings,
  Server,
  RefreshCw,
  Swords,
  Info,
  Shield,
  PlusCircle,
  CheckCircle,
  AlertTriangle,
  Key,
  Edit2,
  Trash2,
  Plus,
  Save,
} from "lucide-react";

interface BotStatus {
  online: boolean;
  botName: string | null;
  clientId: string | null;
  guildsCount: number;
  guilds: { id: string; name: string; icon: string | null }[];
  hasToken: boolean;
}

interface RoleType {
  id: string;
  name: string;
  color: string;
  permissions: string;
  isEveryone?: boolean;
  editable?: boolean;
}
interface Overwrite {
  id: string;
  type: number;
  allow: string;
  deny: string;
}
interface CategoryType {
  id: string;
  name: string;
  overwrites: Overwrite[];
}
interface DashboardLog {
  id: string;
  executor: string;
  executorRoles: string[];
  action: string;
  details: string;
  timestamp: string;
}

export default function App() {
  const [status, setStatus] = useState<BotStatus | null>(null);
  const [selectedGuildId, setSelectedGuildId] = useState(
    () => localStorage.getItem("pw_selected_guild") || "",
  );
  const selectedGuildIdRef = React.useRef(selectedGuildId);

  useEffect(() => {
    selectedGuildIdRef.current = selectedGuildId;
    if (selectedGuildId) {
      localStorage.setItem("pw_selected_guild", selectedGuildId);
    }
  }, [selectedGuildId]);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<
    | "overview"
    | "roles"
    | "categories"
    | "logs"
    | "welcome"
    | "postagem"
    | "settings"
  >("overview");
  const [roles, setRoles] = useState<RoleType[]>([]);
  const [everyoneId, setEveryoneId] = useState<string>("");
  const [categories, setCategories] = useState<CategoryType[]>([]);
  const [logs, setLogs] = useState<DashboardLog[]>([]);
  const [expandedCat, setExpandedCat] = useState<string | null>(null);
  const [expandedChannel, setExpandedChannel] = useState<string | null>(null);

  const [welcomeConfig, setWelcomeConfig] = useState({
    text: "",
    logoUrl: "",
    color: "#4ade80",
  });
  const [welcomeSaving, setWelcomeSaving] = useState(false);

  // States for Central de Postagem
  const [textChannels, setTextChannels] = useState<
    { id: string; name: string }[]
  >([]);
  const [postChannelId, setPostChannelId] = useState("");
  const postChannelIdRef = React.useRef("");

  useEffect(() => {
    postChannelIdRef.current = postChannelId;
  }, [postChannelId]);
  const [postTitle, setPostTitle] = useState("");
  const [postText, setPostText] = useState("");
  const [postImageBase64, setPostImageBase64] = useState("");
  const [postImageName, setPostImageName] = useState("");
  const [postSending, setPostSending] = useState(false);
  const [postIsSticky, setPostIsSticky] = useState(false);
  const [stickyChannels, setStickyChannels] = useState<string[]>([]);
  const [tokenInput, setTokenInput] = useState("");
  const [connecting, setConnecting] = useState(false);

  const apiFetch = (url: string, init?: RequestInit) => {
    const adminToken = localStorage.getItem("pw_admin_secret") || "";
    const headers: any = {
      ...(init?.headers || {}),
      "x-guild-id": selectedGuildIdRef.current,
      "x-admin-password": adminToken,
    };
    return fetch(url, { ...init, headers });
  };

  const fetchManageData = async () => {
    try {
      const [rRes, cRes, lRes, wRes, chRes, sRes] = await Promise.all([
        apiFetch("/api/roles"),
        apiFetch("/api/categories"),
        apiFetch("/api/logs"),
        apiFetch("/api/welcome"),
        apiFetch("/api/channels"),
        apiFetch("/api/sticky-channels"),
      ]);
      if (rRes.ok) {
        const data = await rRes.json();
        setRoles(data.roles);
        setEveryoneId(data.everyoneId);
      }
      if (cRes.ok) setCategories(await cRes.json());
      if (lRes.ok) setLogs(await lRes.json());
      if (wRes.ok) setWelcomeConfig(await wRes.json());
      if (sRes && sRes.ok) setStickyChannels(await sRes.json());
      if (chRes.ok) {
        const jsonChannels = await chRes.json();
        setTextChannels(jsonChannels);
        // Only auto-select if we don't have a valid channel currently selected
        // We use the Ref to avoid stale closure issues during polling
        if (
          jsonChannels.length > 0 &&
          (!postChannelIdRef.current ||
            !jsonChannels.find((c: any) => c.id === postChannelIdRef.current))
        ) {
          setPostChannelId(jsonChannels[0].id);
        }
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    if (activeTab !== "overview" && selectedGuildId) fetchManageData();

    // Auto-update polling (30 seconds)
    const interval = setInterval(() => {
      if (activeTab === "logs" && selectedGuildId) {
        apiFetch("/api/logs")
          .then((r) => r.ok && r.json())
          .then(setLogs)
          .catch(() => {});
      }
      if (activeTab === "overview" && selectedGuildId) {
        // Let status indicator pool on its own via App's main useEffect if needed, or here. Status already pools in a separate useEffect.
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [activeTab, selectedGuildId]);

  const permissionsList = [
    { label: "ADMIN", bit: 8n },
    { label: "VER CANAIS", bit: 1024n },
    { label: "ENVIAR MSGS", bit: 2048n },
    { label: "GERENCIAR MSGS", bit: 8192n },
  ];

  const hasPermission = (bitfieldStr: string, bit: bigint) => {
    try {
      return (BigInt(bitfieldStr) & bit) === bit;
    } catch {
      return false;
    }
  };

  const togglePermission = (bitfieldStr: string, bit: bigint) => {
    try {
      let b = BigInt(bitfieldStr);
      if ((b & bit) === bit) b &= ~bit;
      else b |= bit;
      return b.toString();
    } catch {
      return "0";
    }
  };

  const getAllowDenyStatus = (
    allowStr: string,
    denyStr: string,
    bit: bigint,
  ) => {
    if (hasPermission(allowStr, bit)) return "allow";
    if (hasPermission(denyStr, bit)) return "deny";
    return "inherit";
  };

  const handleToggleOverwrite = (
    cat: CategoryType,
    roleId: string,
    bit: bigint,
    newStatus: "allow" | "deny" | "inherit",
  ) => {
    let overwrites = [...(cat.overwrites || [])];
    let ov = overwrites.find((o) => o.id === roleId);
    if (!ov) {
      ov = { id: roleId, type: 0, allow: "0", deny: "0" };
      overwrites.push(ov);
    }

    let allow = BigInt(ov.allow);
    let deny = BigInt(ov.deny);
    if ((allow & bit) === bit) allow &= ~bit;
    if ((deny & bit) === bit) deny &= ~bit;

    if (newStatus === "allow") allow |= bit;
    if (newStatus === "deny") deny |= bit;

    ov.allow = allow.toString();
    ov.deny = deny.toString();

    handleUpdateCategory(cat.id, cat.name, overwrites);
  };

  const handleToggleChannelOverwrite = (
    chan: {
      id: string;
      name: string;
      parentId?: string;
      overwrites?: Overwrite[];
    },
    roleId: string,
    bit: bigint,
    newStatus: "allow" | "deny" | "inherit",
  ) => {
    let overwrites = [...(chan.overwrites || [])];
    let ov = overwrites.find((o) => o.id === roleId);
    if (!ov) {
      ov = { id: roleId, type: 0, allow: "0", deny: "0" };
      overwrites.push(ov);
    }

    let allow = BigInt(ov.allow);
    let deny = BigInt(ov.deny);
    if ((allow & bit) === bit) allow &= ~bit;
    if ((deny & bit) === bit) deny &= ~bit;

    if (newStatus === "allow") allow |= bit;
    if (newStatus === "deny") deny |= bit;

    ov.allow = allow.toString();
    ov.deny = deny.toString();

    handleUpdateChannel(chan.id, chan.name, overwrites);
  };

  const handleUpdateChannel = async (
    id: string,
    name: string,
    overwrites?: Overwrite[],
  ) => {
    const res = await apiFetch(`/api/channels/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, overwrites }),
    });
    if (res.ok) fetchManageData();
    else {
      const err = await res.json();
      alert(
        "Erro ao atualizar permissão do canal:\n" +
          (err.error || "Desconhecido"),
      );
      fetchManageData();
    }
  };

  const handleCreateRole = async () => {
    const res = await apiFetch("/api/roles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Novo Cargo Dashboard", color: "#808080" }),
    });
    if (res.ok) fetchManageData();
  };

  const [setupLoading, setSetupLoading] = useState(false);

  const handleRunSetup = async () => {
    if (
      !window.confirm(
        "⚠️ ATENÇÃO: Isso vai APAGAR todos os canais e cargos existentes e criar a Estrutura Profissional limpa de PW. Deseja continuar?",
      )
    )
      return;

    setSetupLoading(true);
    try {
      const res = await apiFetch("/api/setup", { method: "POST" });
      if (res.ok) {
        alert("Estrutura criada com sucesso! Confira seu servidor no Discord.");
        fetchManageData();
      } else {
        const error = await res.json();
        alert("Erro ao criar estrutura: " + error.error);
      }
    } catch (err) {
      alert("Erro ao conectar com a API.");
    } finally {
      setSetupLoading(false);
    }
  };
  const handleDeleteRole = async (id: string) => {
    const res = await apiFetch(`/api/roles/${id}`, { method: "DELETE" });
    if (res.ok) fetchManageData();
  };
  const handleUpdateRole = async (
    id: string,
    name: string,
    color: string,
    permissions: string,
  ) => {
    const res = await apiFetch(`/api/roles/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, color, permissions }),
    });
    if (res.ok) {
      fetchManageData();
    } else {
      const err = await res.json();
      alert("Erro ao atualizar cargo: " + (err.error || "Erro desconhecido"));
    }
  };

  const handleCreateCategory = async () => {
    const res = await apiFetch("/api/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "NOVA CATEGORIA DB" }),
    });
    if (res.ok) fetchManageData();
  };
  const handleUpdateCategory = async (
    id: string,
    name: string,
    overwrites?: Overwrite[],
  ) => {
    const res = await apiFetch(`/api/categories/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, overwrites }),
    });
    if (res.ok) fetchManageData();
    else {
      const err = await res.json();
      alert("Erro ao atualizar categoria:\n" + (err.error || "Desconhecido"));
      fetchManageData();
    }
  };

  const handleSaveWelcome = async () => {
    setWelcomeSaving(true);
    try {
      const res = await apiFetch("/api/welcome", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(welcomeConfig),
      });
      if (res.ok) {
        alert("Configuração de Boas-Vindas salva com sucesso!");
      } else {
        alert("Erro ao salvar configuração.");
      }
    } catch (e) {
      alert("Erro na conexão com servidor.");
    } finally {
      setWelcomeSaving(false);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const base64 = event.target?.result?.toString().split(",")[1];
      if (!base64) return;

      setWelcomeSaving(true);
      try {
        const res = await apiFetch("/api/welcome/upload", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            imageBase64: base64,
            extension: file.name.split(".").pop(),
          }),
        });
        if (res.ok) {
          const data = await res.json();
          setWelcomeConfig((prev) => ({ ...prev, logoUrl: data.url }));
          alert(
            "Imagem enviada com sucesso! Clique em Salvar Preferências para registrar.",
          );
        } else {
          alert("Erro no upload.");
        }
      } catch (err) {
        alert("Erro de conexão ao enviar imagem.");
      } finally {
        setWelcomeSaving(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePostImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPostImageName(file.name);

    const reader = new FileReader();
    reader.onload = (event) => {
      const base64 = event.target?.result?.toString();
      if (base64) setPostImageBase64(base64);
    };
    reader.readAsDataURL(file);
  };

  const handlePostSubmit = async () => {
    if (!postChannelId) return alert("Selecione um canal");
    if (!postText && !postImageBase64)
      return alert("A mensagem não pode ser envia completamente vazia");

    setPostSending(true);
    try {
      const res = await apiFetch("/api/post-message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelId: postChannelId,
          title: postTitle,
          text: postText,
          imageBase64: postImageBase64,
          isSticky: postIsSticky,
        }),
      });
      if (res.ok) {
        alert("Mensagem postada com sucesso!");
        setPostTitle("");
        setPostText("");
        setPostImageBase64("");
        setPostImageName("");
        setPostIsSticky(false);
        fetchManageData();
      } else {
        const d = await res.json();
        alert("Erro ao postar: " + (d.error || ""));
      }
    } catch (err) {
      alert("Erro de conexão ao postar =(");
    } finally {
      setPostSending(false);
    }
  };

  const handleClearSticky = async (channelId: string) => {
    try {
      const res = await apiFetch(`/api/sticky/${channelId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        alert("Mensagem fixa removida deste canal.");
        fetchManageData();
      } else {
        alert("Erro ao remover mensagem fixa.");
      }
    } catch (e) {
      alert("Erro de conexão.");
    }
  };

  const handleDeleteCategory = async (id: string) => {
    const res = await apiFetch(`/api/categories/${id}`, { method: "DELETE" });
    if (res.ok) fetchManageData();
  };

  const [botActionLoading, setBotActionLoading] = useState(false);

  const fetchStatus = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/bot/status");
      if (res.ok) {
        const contentType = res.headers.get("content-type");
        if (contentType && contentType.indexOf("application/json") !== -1) {
          const data = await res.json();
          setStatus(data);

          if (data.guilds && data.guilds.length > 0) {
            const hasCurrentGuild = data.guilds.some(
              (g: any) => g.id === selectedGuildIdRef.current,
            );
            if (!selectedGuildIdRef.current || !hasCurrentGuild) {
              setSelectedGuildId(data.guilds[0].id);
            }
          } else {
            if (selectedGuildIdRef.current) setSelectedGuildId("");
          }
        } else {
          console.warn("Aguardando servidor iniciar (resposta não-JSON)...");
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleConnectBot = async () => {
    if (!tokenInput) return alert("Por favor, insira o token do bot.");
    setConnecting(true);
    try {
      const res = await apiFetch("/api/bot/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: tokenInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Erro ao conectar o bot");
      } else {
        localStorage.setItem("pw_bot_token", tokenInput); // GUARDA O TOKEN LOCALMENTE PARA AUTO RECONNECT
        alert(`Sucesso! Bot ${data.botName} conectado.`);
        setTokenInput("");
        fetchStatus();
      }
    } catch (err) {
      alert("Erro de conexão com servidor interno");
    } finally {
      setConnecting(false);
    }
  };

  const handleStartBot = async () => {
    setBotActionLoading(true);
    try {
      // Se tivermos salvo o token no browser e o token nao estiver no backend manda o do browser
      const localToken = localStorage.getItem("pw_bot_token");
      if (localToken && status && !status.hasToken) {
        await apiFetch("/api/bot/connect", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: localToken }),
        });
      } else {
        const res = await apiFetch("/api/bot/start", { method: "POST" });
        const data = await res.json();
        if (!res.ok) alert(data.error || "Erro ao ligar o bot");
      }
      fetchStatus();
    } catch (err) {
      alert("Erro de conexão com servidor interno");
    } finally {
      setBotActionLoading(false);
    }
  };

  const handleStopBot = async () => {
    setBotActionLoading(true);
    try {
      localStorage.removeItem("pw_bot_token"); // Limpa do navegador pra não puxar de volta
      const res = await apiFetch("/api/bot/stop", { method: "POST" });
      const data = await res.json();
      if (!res.ok) alert(data.error || "Erro ao desligar o bot");
      fetchStatus();
    } catch (err) {
      alert("Erro de conexão com servidor interno");
    } finally {
      setBotActionLoading(false);
    }
  };

  useEffect(() => {
    fetchStatus();
    // Inicia um polling a cada 30 segundos para status
    const interval = setInterval(fetchStatus, 30000);
    return () => clearInterval(interval);
  }, []);

  const [passwordInput, setPasswordInput] = useState("");
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLockedOnServer, setIsLockedOnServer] = useState(false);

  useEffect(() => {
    // Check if we already have a password in session
    const savedPw = localStorage.getItem("pw_admin_secret");
    if (savedPw) {
      setIsAuthenticated(true);
    }
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: passwordInput }),
      });
      const data = await res.json();
      if (res.ok) {
        localStorage.setItem("pw_admin_secret", passwordInput);
        setIsAuthenticated(true);
        fetchManageData();
      } else {
        alert(data.error);
      }
    } catch (e) {
      alert("Erro na conexão com painel.");
    }
  };

  // We infer it requires a password if the bot config says it's locked and we don't have auth yet
  useEffect(() => {
    if (status && status.isLocked) {
      setIsLockedOnServer(true);
    }
  }, [status]);

  if (loading && !status) {
    return (
      <div className="h-screen bg-[#0b0c0f] flex items-center justify-center text-[#4ade80]">
        Iniciando Conexões Básicas...
      </div>
    );
  }

  if (
    (isLockedOnServer && !isAuthenticated) ||
    (!isLockedOnServer &&
      !isAuthenticated &&
      status &&
      !status.isLocked &&
      status.isLocked !== undefined)
  ) {
    // Actually, if it's the first time and not locked on server, we should force them to set a password
    const firstTime = status && status.isLocked === false;
    return (
      <div className="min-h-screen bg-[#0b0c0f] bg-[radial-gradient(circle_at_top_right,_#1a1b24,_#0b0c0f)] flex items-center justify-center p-4">
        <div className="bg-[#16171d] border border-[#2d2f39] rounded-xl p-8 max-w-sm w-full shadow-2xl">
          <div className="w-12 h-12 bg-[#4ade80] rounded-lg flex items-center justify-center text-[#0b0c0f] mb-6 mx-auto">
            <Swords size={28} />
          </div>
          <h2 className="text-xl font-bold text-white text-center mb-2 tracking-tight">
            Painel Administrativo
          </h2>
          <p className="text-sm text-[#94a3b8] text-center mb-6">
            {firstTime
              ? "Crie uma senha de acesso para proteger seu painel."
              : "Digite sua senha para acessar o painel."}
          </p>
          <form onSubmit={handleLogin} className="flex flex-col gap-4">
            <input
              type="password"
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              placeholder="Senha do Painel"
              className="bg-[#0b0c0f] border border-[#2d2f39] focus:border-[#4ade80] rounded py-3 px-4 text-sm text-[#e2e8f0] outline-none"
            />
            <button
              type="submit"
              className="bg-[#4ade80] text-[#0b0c0f] font-bold py-3 rounded hover:bg-[#3b82f6] hover:text-white transition-colors"
            >
              {firstTime ? "Configurar e Proteger" : "Entrar no Painel"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0b0c0f] bg-[radial-gradient(circle_at_top_right,_#1a1b24,_#0b0c0f)] text-[#e2e8f0] font-sans p-6 md:p-12 selection:bg-[#4ade80]/30 min-w-[320px]">
      <div className="max-w-4xl mx-auto space-y-8">
        {/* Header */}
        <header className="flex flex-col md:flex-row items-start md:items-center justify-between pb-6 border-b border-[#2d2f39]">
          <div>
            <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-3 text-white tracking-tight">
              <div className="w-10 h-10 bg-[#4ade80] rounded-lg flex items-center justify-center text-[#0b0c0f]">
                <Swords size={24} />
              </div>
              <span style={{ letterSpacing: "-0.5px" }}>PW BOT MANAGER</span>
            </h1>
            <p className="text-[#94a3b8] mt-2 text-base">
              Painel de controle para inicialização do Perfect World Bot.
            </p>
          </div>
          <div className="flex flex-col md:flex-row gap-3 mt-4 md:mt-0">
            <button
              onClick={() => setActiveTab("settings")}
              className={`px-5 py-2.5 rounded-md flex items-center gap-2 transition-colors text-sm font-semibold border ${activeTab === "settings" ? "bg-[#4ade80] text-[#0b0c0f] border-[#4ade80]" : "bg-[#16171d] text-[#e2e8f0] border-[#2d2f39] hover:bg-[#ffffff05]"}`}
            >
              <Settings size={18} />
              Configurar Token
            </button>
            {status?.online && status?.clientId && (
              <a
                href={`https://discord.com/oauth2/authorize?client_id=${status.clientId}&permissions=8&scope=bot%20applications.commands`}
                target="_blank"
                rel="noreferrer"
                className="px-5 py-2.5 bg-[#5865f2] hover:bg-[#4752c4] text-white font-semibold rounded-md flex items-center gap-2 transition-colors text-sm cursor-pointer shadow-lg"
              >
                <PlusCircle size={18} />
                Convidar Bot
              </a>
            )}
            <button
              onClick={fetchStatus}
              disabled={loading}
              className="px-5 py-2.5 bg-transparent border border-[#2d2f39] hover:bg-[#ffffff05] text-[#e2e8f0] font-semibold rounded-md flex items-center gap-2 transition-colors disabled:opacity-50 text-sm cursor-pointer"
            >
              <RefreshCw size={18} className={loading ? "animate-spin" : ""} />
              Atualizar Status
            </button>
          </div>
        </header>

        {/* Status indicator */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-[#16171d] border border-[#2d2f39] rounded-xl p-5 flex flex-col justify-center">
            <div className="flex justify-between items-start mb-1">
              <h2 className="text-[11px] uppercase tracking-[0.05em] text-[#94a3b8] font-semibold">
                Status Interno do Bot
              </h2>
              {status?.online ? (
                <button
                  onClick={handleStopBot}
                  disabled={botActionLoading}
                  className="bg-[#ef4444]/10 hover:bg-[#ef4444]/20 text-[#ef4444] border border-[#ef4444]/30 px-2 py-1 flex items-center gap-1.5 rounded text-[10px] uppercase font-bold transition-colors disabled:opacity-50"
                >
                  {botActionLoading ? (
                    <RefreshCw size={10} className="animate-spin" />
                  ) : (
                    <div className="w-1.5 h-1.5 bg-[#ef4444] rounded-full"></div>
                  )}{" "}
                  Desligar
                </button>
              ) : (
                <button
                  onClick={handleStartBot}
                  disabled={botActionLoading || !status?.hasToken}
                  className="bg-[#4ade80]/10 hover:bg-[#4ade80]/20 text-[#4ade80] border border-[#4ade80]/30 px-2 py-1 flex items-center gap-1.5 rounded text-[10px] uppercase font-bold transition-colors disabled:opacity-50"
                >
                  {botActionLoading ? (
                    <RefreshCw size={10} className="animate-spin" />
                  ) : (
                    <div className="w-1.5 h-1.5 bg-[#4ade80] rounded-full"></div>
                  )}{" "}
                  Ligar Bot
                </button>
              )}
            </div>
            <div className="flex items-center gap-3 mt-2">
              <div
                className={`w-3 h-3 rounded-full ${status?.online ? "bg-[#4ade80] shadow-[0_0_10px_rgba(74,222,128,0.3)]" : "bg-[#ef4444] shadow-[0_0_10px_rgba(239,68,68,0.3)]"} relative`}
              >
                {status?.online && (
                  <div className="absolute inset-0 bg-[#4ade80] rounded-full animate-ping opacity-75"></div>
                )}
              </div>
              <span className="text-xl font-semibold text-[#e2e8f0]">
                {status?.online ? "Online" : "Offline"}
              </span>
            </div>
            {status?.botName && (
              <p className="text-xs text-[#94a3b8] mt-2">
                Logado como:{" "}
                <span className="text-[#4ade80] font-medium">
                  {status.botName}
                </span>
              </p>
            )}
          </div>

          <div className="bg-[#16171d] border border-[#2d2f39] rounded-xl p-5 flex flex-col justify-center">
            <h2 className="text-[11px] uppercase tracking-[0.05em] text-[#94a3b8] font-semibold mb-1">
              Servidor para Gerenciar
            </h2>
            <div className="flex items-center gap-3 mt-2">
              <select
                value={selectedGuildId}
                onChange={(e) => setSelectedGuildId(e.target.value)}
                className="w-full bg-[#0b0c0f] border border-[#2d2f39] text-[#e2e8f0] px-3 py-2 rounded focus:outline-none focus:border-[#4ade80] appearance-none cursor-pointer text-sm"
              >
                {status?.guilds?.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
                {(!status?.guilds || status.guilds.length === 0) && (
                  <option value="">Nenhum servidor...</option>
                )}
              </select>
              <span className="bg-[#4ade80]/10 text-[#4ade80] px-2 py-1 rounded text-[10px] font-bold">
                {status?.guildsCount || 0} Total
              </span>
            </div>
            <p className="text-[10px] text-[#64748b] mt-2 italic">
              * O bot precisa estar no servidor e online.
            </p>
          </div>

          <div className="bg-[#16171d] border border-[#f59e0b]/30 rounded-xl p-5 flex flex-col justify-center relative overflow-hidden">
            <div className="absolute top-0 right-0 p-4 opacity-10">
              <RefreshCw size={64} className="text-[#f59e0b]" />
            </div>
            <h2 className="text-[11px] uppercase tracking-[0.05em] text-[#f59e0b] font-semibold mb-1">
              Aplicação Estrutural
            </h2>
            <p className="text-[13px] text-[#e2e8f0] mt-2 z-10 leading-relaxed mb-4">
              Clique abaixo para disparar o{" "}
              <code className="bg-[#f59e0b]/10 text-[#f59e0b] px-1.5 py-0.5 rounded font-mono font-medium">
                !setup_pw
              </code>{" "}
              remotamente. Ele criará a{" "}
              <strong>Estrutura Profissional Limpa</strong> e apagará os canais
              existentes.
            </p>
            <button
              onClick={handleRunSetup}
              disabled={
                setupLoading || !status?.online || status?.guildsCount === 0
              }
              className="z-10 px-4 py-2 bg-[#f59e0b] hover:bg-[#d97706] text-[#0b0c0f] font-bold rounded flex items-center justify-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm shadow-[0_0_15px_rgba(245,158,11,0.2)]"
            >
              {setupLoading ? (
                <RefreshCw size={16} className="animate-spin" />
              ) : (
                <Server size={16} />
              )}
              {setupLoading
                ? "Aplicando Setup..."
                : "Aplicar Estrutura PW Agora"}
            </button>
            <p className="text-[10px] text-[#94a3b8] mt-3 z-10">
              * Nota: O Bot precisa estar online e convidado para um servidor.
            </p>
          </div>
        </section>

        {/* Setup Warning if no token */}
        {!status?.hasToken && status !== null && (
          <div className="bg-[#16171d] border border-[#ef4444]/50 rounded-xl p-5 flex gap-4">
            <Info className="text-[#ef4444] shrink-0 mt-1" />
            <div>
              <h3 className="text-base font-semibold text-[#e2e8f0] mb-2 uppercase tracking-[0.05em]">
                Token do Discord Não Configurado
              </h3>
              <p className="text-sm text-[#94a3b8] leading-relaxed">
                Para que o bot funcione, você precisa criar um aplicativo no{" "}
                <a
                  href="https://discord.com/developers/applications"
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#4ade80] hover:underline transition-colors"
                >
                  Discord Developer Portal
                </a>
                , habilitar as intenções (Message Content Intent) e adicionar o
                token nas variáveis de ambiente desta aplicação do AI Studio via
                o painel lateral de Secrets (chave:{" "}
                <code className="bg-[#0b0c0f] border border-[#2d2f39] px-1.5 py-0.5 rounded font-mono font-medium text-[#e2e8f0]">
                  DISCORD_BOT_TOKEN
                </code>
                ).
              </p>
            </div>
          </div>
        )}

        {/* Main Interface Tabs */}
        <div className="flex bg-[#16171d] border border-[#2d2f39] rounded-lg p-1 overflow-hidden mt-2 flex-wrap">
          <button
            onClick={() => setActiveTab("overview")}
            className={`flex-1 py-1.5 px-2 text-[12px] md:text-[13px] font-semibold rounded-md transition-all ${activeTab === "overview" ? "bg-[#4ade80] text-[#0b0c0f]" : "text-[#94a3b8] hover:text-[#e2e8f0]"}`}
          >
            Visão Geral PW
          </button>
          <button
            onClick={() => setActiveTab("roles")}
            className={`flex-1 py-1.5 px-2 text-[12px] md:text-[13px] font-semibold rounded-md transition-all ${activeTab === "roles" ? "bg-[#4ade80] text-[#0b0c0f]" : "text-[#94a3b8] hover:text-[#e2e8f0]"}`}
          >
            Gerenciar Cargos
          </button>
          <button
            onClick={() => setActiveTab("welcome")}
            className={`flex-1 py-1.5 px-2 text-[12px] md:text-[13px] font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 ${activeTab === "welcome" ? "bg-[#4ade80] text-[#0b0c0f]" : "text-[#94a3b8] hover:text-[#e2e8f0]"}`}
          >
            <span className="text-sm md:text-lg leading-none">👋</span>{" "}
            Boas-Vindas
          </button>
          <button
            onClick={() => setActiveTab("categories")}
            className={`flex-1 py-1.5 px-2 text-[12px] md:text-[13px] font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 ${activeTab === "categories" ? "bg-[#4ade80] text-[#0b0c0f]" : "text-[#94a3b8] hover:text-[#e2e8f0]"}`}
          >
            <span className="text-sm md:text-lg leading-none">🗂️</span>{" "}
            Canais/Tags
          </button>
          <button
            onClick={() => setActiveTab("postagem")}
            className={`flex-1 py-1.5 px-2 text-[12px] md:text-[13px] font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 ${activeTab === "postagem" ? "bg-[#3b82f6] text-[#ffffff]" : "text-[#94a3b8] hover:text-[#e2e8f0]"}`}
          >
            <span className="text-sm md:text-lg leading-none">📢</span> Central
            de Postagem
          </button>
          <button
            onClick={() => setActiveTab("logs")}
            className={`flex-1 py-1.5 px-2 text-[12px] md:text-[13px] font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 ${activeTab === "logs" ? "bg-[#4ade80] text-[#0b0c0f]" : "text-[#94a3b8] hover:text-[#e2e8f0]"}`}
          >
            <span className="w-1.5 h-1.5 md:w-2 md:h-2 rounded-full bg-[#f59e0b]"></span>{" "}
            Logs
          </button>
          <button
            onClick={() => setActiveTab("settings")}
            className={`flex-1 py-1.5 px-2 text-[12px] md:text-[13px] font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 ${activeTab === "settings" ? "bg-[#4ade80] text-[#0b0c0f]" : "text-[#94a3b8] hover:text-[#e2e8f0]"}`}
          >
            <Settings size={14} /> Config
          </button>
        </div>

        {activeTab === "overview" && (
          <section className="pt-2 flex flex-col flex-grow">
            <h2 className="text-[16px] font-semibold text-[#e2e8f0] uppercase tracking-[0.05em] mb-6 flex items-center gap-2">
              Visão Geral do{" "}
              <code className="text-[#4ade80] bg-[#16171d] border border-[#2d2f39] px-2 py-0.5 rounded text-sm font-mono normal-case tracking-normal">
                !setup_pw
              </code>
            </h2>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              <div className="space-y-6">
                <div className="bg-[#16171d] p-5 rounded-xl border border-[#2d2f39] flex flex-col">
                  <h2 className="text-[16px] font-semibold text-[#e2e8f0] uppercase tracking-[0.05em] mb-4 flex items-center gap-2">
                    <span className="text-lg">🎖️</span> Cargos Padrão
                  </h2>
                  <div className="space-y-0">
                    <div className="flex items-center justify-between p-2.5 border-b border-[#ffffff08]">
                      <div className="flex items-center gap-2 text-sm">
                        <div className="w-5 h-5 rounded bg-[#ef4444]"></div>{" "}
                        <span className="font-medium text-[#e2e8f0]">
                          👑 Dono / 🛠️ Administrador
                        </span>{" "}
                        <span className="bg-[#ef444433] text-[#ef4444] px-1.5 py-0.5 rounded text-[10px] font-bold ml-1">
                          ADMIN
                        </span>
                      </div>
                      <div className="w-10 h-5 bg-[#4ade80] rounded-full relative">
                        <div className="absolute right-[2px] top-[2px] w-4 h-4 bg-white rounded-full"></div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between p-2.5 border-b border-[#ffffff08]">
                      <div className="flex items-center gap-2 text-sm">
                        <div className="w-5 h-5 rounded bg-[#f97316]"></div>{" "}
                        <span className="font-medium text-[#e2e8f0]">
                          🛡️ Moderador / GM
                        </span>{" "}
                        <span className="bg-[#f9731633] text-[#f97316] px-1.5 py-0.5 rounded text-[10px] font-bold ml-1">
                          STAFF
                        </span>
                      </div>
                      <div className="w-10 h-5 bg-[#4ade80] rounded-full relative">
                        <div className="absolute right-[2px] top-[2px] w-4 h-4 bg-white rounded-full"></div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between p-2.5 border-b border-[#ffffff08]">
                      <div className="flex items-center gap-2 text-sm">
                        <div className="w-5 h-5 rounded bg-[#3b82f6]"></div>{" "}
                        <span className="font-medium text-[#e2e8f0]">
                          🎮 Player / VIP
                        </span>
                      </div>
                      <div className="w-10 h-5 bg-[#4ade80] rounded-full relative">
                        <div className="absolute right-[2px] top-[2px] w-4 h-4 bg-white rounded-full"></div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between p-2.5">
                      <div className="flex items-center gap-2 text-sm">
                        <div className="w-5 h-5 rounded bg-[#0b0c0f] border border-[#2d2f39]"></div>{" "}
                        <span className="font-medium text-[#e2e8f0]">
                          🚫 Muted (Silenciado)
                        </span>
                      </div>
                      <div className="w-10 h-5 bg-[#4ade80] rounded-full relative">
                        <div className="absolute right-[2px] top-[2px] w-4 h-4 bg-white rounded-full"></div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="bg-[#16171d] p-5 rounded-xl border border-[#2d2f39] flex flex-col">
                  <h2 className="text-[16px] font-semibold text-[#e2e8f0] uppercase tracking-[0.05em] mb-3 flex items-center gap-2">
                    <span className="text-lg">🔐</span> Segurança
                  </h2>
                  <p className="text-[13px] text-[#94a3b8] mb-4">
                    O bot aplicará restrições rigorosas e bloqueará o acesso aos
                    canais da staff para usuários sem cargo correspondente
                    durante a criação.
                  </p>
                  <div className="flex justify-between items-center bg-[#00000040] p-3 rounded-lg mb-4">
                    <span className="text-sm font-medium text-[#e2e8f0]">
                      Isolar Canais Staff
                    </span>
                    <div className="w-10 h-5 bg-[#4ade80] rounded-full relative">
                      <div className="absolute right-[2px] top-[2px] w-4 h-4 bg-white rounded-full"></div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-[#16171d] border border-[#2d2f39] rounded-xl p-5 flex flex-col h-[480px] font-sans">
                <h2 className="text-[16px] font-semibold text-[#e2e8f0] uppercase tracking-[0.05em] mb-4 flex items-center gap-2">
                  <span className="text-lg">📁</span> Estrutura do Servidor
                </h2>
                <div className="bg-[#00000040] rounded-lg p-3 overflow-y-auto flex-grow text-[13px] text-[#e2e8f0] space-y-1">
                  <div className="text-[11px] text-[#94a3b8] uppercase font-semibold mt-2 mb-1.5 flex items-center gap-1 select-none">
                    ▼ 1. INFORMAÇÕES
                  </div>
                  <div className="flex items-center gap-2 py-1 hover:bg-[#ffffff05] px-2 rounded -ml-2 cursor-pointer">
                    <span className="text-lg leading-none opacity-60">#</span>{" "}
                    👋┃seja-bem-vindo
                  </div>
                  <div className="flex items-center gap-2 py-1 hover:bg-[#ffffff05] px-2 rounded -ml-2 cursor-pointer">
                    <span className="text-lg leading-none opacity-60">#</span>{" "}
                    📜┃regras
                  </div>
                  <div className="flex items-center gap-2 py-1 hover:bg-[#ffffff05] px-2 rounded -ml-2 cursor-pointer">
                    <span className="text-[#facc15] opacity-90 text-lg leading-none">
                      #
                    </span>{" "}
                    📢┃anúncios
                  </div>
                  <div className="flex items-center gap-2 py-1 hover:bg-[#ffffff05] px-2 rounded -ml-2 cursor-pointer">
                    <span className="text-[#3b82f6] opacity-90 text-lg leading-none">
                      #
                    </span>{" "}
                    📥┃download
                  </div>
                  <div className="flex items-center gap-2 py-1 hover:bg-[#ffffff05] px-2 rounded -ml-2 cursor-pointer">
                    <span className="text-[#4ade80] opacity-90 text-lg leading-none">
                      #
                    </span>{" "}
                    🔧┃atualizações
                  </div>
                  <div className="flex items-center gap-2 py-1 hover:bg-[#ffffff05] px-2 rounded -ml-2 cursor-pointer">
                    <span className="text-lg leading-none opacity-60">#</span>{" "}
                    📊┃status-servidor
                  </div>

                  <div className="text-[11px] text-[#94a3b8] uppercase font-semibold mt-4 mb-1.5 flex items-center gap-1 select-none">
                    ▼ 2. COMUNIDADE
                  </div>
                  <div className="flex items-center gap-2 py-1 hover:bg-[#ffffff05] px-2 rounded -ml-2 cursor-pointer">
                    <span className="text-lg leading-none opacity-60">#</span>{" "}
                    💬┃chat-geral
                  </div>
                  <div className="flex items-center gap-2 py-1 hover:bg-[#ffffff05] px-2 rounded -ml-2 cursor-pointer">
                    <span className="text-lg leading-none opacity-60">#</span>{" "}
                    🖼️┃mídia
                  </div>
                  <div className="flex items-center gap-2 py-1 hover:bg-[#ffffff05] px-2 rounded -ml-2 cursor-pointer">
                    <span className="text-lg leading-none opacity-60">#</span>{" "}
                    ❓┃dúvidas
                  </div>
                  <div className="flex items-center gap-2 py-1 hover:bg-[#ffffff05] px-2 rounded -ml-2 cursor-pointer">
                    <span className="text-lg leading-none opacity-60">#</span>{" "}
                    🎉┃off-topic
                  </div>

                  <div className="text-[11px] text-[#94a3b8] uppercase font-semibold mt-4 mb-1.5 flex items-center gap-1 select-none">
                    ▼ 3. SUPORTE
                  </div>
                  <div className="flex items-center gap-2 py-1 hover:bg-[#ffffff05] px-2 rounded -ml-2 cursor-pointer">
                    <span className="text-lg leading-none opacity-60">#</span>{" "}
                    🎫┃abrir-ticket
                  </div>
                  <div className="flex items-center gap-2 py-1 hover:bg-[#ffffff05] px-2 rounded -ml-2 cursor-pointer">
                    <span className="text-lg leading-none opacity-60">#</span>{" "}
                    📂┃tickets
                  </div>

                  <div className="text-[11px] text-[#94a3b8] uppercase font-semibold mt-4 mb-1.5 flex items-center gap-1 select-none">
                    ▼ 4. JOGO (Perfect World)
                  </div>
                  <div className="flex items-center gap-2 py-1 hover:bg-[#ffffff05] px-2 rounded -ml-2 cursor-pointer">
                    <span className="text-[#facc15] opacity-90 text-lg leading-none">
                      #
                    </span>{" "}
                    🗺️┃guias
                  </div>
                  <div className="flex items-center gap-2 py-1 hover:bg-[#ffffff05] px-2 rounded -ml-2 cursor-pointer">
                    <span className="text-lg leading-none opacity-60">#</span>{" "}
                    🏹┃classes
                  </div>
                  <div className="flex items-center gap-2 py-1 hover:bg-[#ffffff05] px-2 rounded -ml-2 cursor-pointer">
                    <span className="text-lg leading-none opacity-60">#</span>{" "}
                    💰┃trade
                  </div>
                  <div className="flex items-center gap-2 py-1 hover:bg-[#ffffff05] px-2 rounded -ml-2 cursor-pointer">
                    <span className="text-[#a855f7] opacity-90 text-lg leading-none">
                      #
                    </span>{" "}
                    🏆┃eventos
                  </div>
                  <div className="flex items-center gap-2 py-1 hover:bg-[#ffffff05] px-2 rounded -ml-2 cursor-pointer">
                    <span className="text-lg leading-none opacity-60">#</span>{" "}
                    🧙┃guildas
                  </div>

                  <div className="text-[11px] text-[#94a3b8] uppercase font-semibold mt-4 mb-1.5 flex items-center gap-1 select-none">
                    ▼ 5. VOZ
                  </div>
                  <div className="flex items-center gap-2 py-1 hover:bg-[#ffffff05] px-2 rounded -ml-2 cursor-pointer">
                    <span className="text-lg leading-none opacity-60">🔊</span>{" "}
                    Geral
                  </div>
                  <div className="flex items-center gap-2 py-1 hover:bg-[#ffffff05] px-2 rounded -ml-2 cursor-pointer">
                    <span className="text-lg leading-none opacity-60">🔊</span>{" "}
                    Dungeon
                  </div>
                  <div className="flex items-center gap-2 py-1 hover:bg-[#ffffff05] px-2 rounded -ml-2 cursor-pointer">
                    <span className="text-lg leading-none opacity-60">🔊</span>{" "}
                    Guild
                  </div>

                  <div className="text-[11px] text-[#94a3b8] uppercase font-semibold mt-4 mb-1.5 flex items-center gap-1 select-none">
                    ▼ 6. STAFF (OCULTO){" "}
                    <span className="bg-[#ef444433] text-[#ef4444] px-1.5 py-0.5 rounded text-[10px] font-bold ml-1 border border-[#ef444433]">
                      STAFF ONLY
                    </span>
                  </div>
                  <div className="flex items-center gap-2 py-1 hover:bg-[#ffffff05] px-2 rounded -ml-2 cursor-pointer opacity-50">
                    <span className="text-lg leading-none opacity-60">#</span>{" "}
                    🛠️┃staff-chat
                  </div>
                  <div className="flex items-center gap-2 py-1 hover:bg-[#ffffff05] px-2 rounded -ml-2 cursor-pointer opacity-50">
                    <span className="text-lg leading-none opacity-60">#</span>{" "}
                    📋┃logs
                  </div>
                  <div className="flex items-center gap-2 py-1 hover:bg-[#ffffff05] px-2 rounded -ml-2 cursor-pointer opacity-50">
                    <span className="text-lg leading-none opacity-60">#</span>{" "}
                    🚨┃denúncias
                  </div>
                  <div className="flex items-center gap-2 py-1 hover:bg-[#ffffff05] px-2 rounded -ml-2 cursor-pointer opacity-50">
                    <span className="text-lg leading-none opacity-60">#</span>{" "}
                    🎫┃tickets-staff
                  </div>
                  <div className="flex items-center gap-2 py-1 hover:bg-[#ffffff05] px-2 rounded -ml-2 cursor-pointer opacity-50">
                    <span className="text-lg leading-none opacity-60">#</span>{" "}
                    ⚙️┃configurações
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {activeTab === "roles" && (
          <section className="bg-[#16171d] border border-[#2d2f39] rounded-xl p-6">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                <Shield className="text-[#4ade80]" size={20} /> Gerenciar Cargos
                do Servidor
              </h2>
              <button
                onClick={handleCreateRole}
                className="px-4 py-2 bg-[#4ade80] hover:bg-[#22c55e] text-[#0b0c0f] rounded-md font-semibold text-sm flex items-center gap-2"
              >
                <Plus size={16} /> Novo Cargo
              </button>
            </div>

            <div className="bg-[#3b82f6]/10 border border-[#3b82f6]/30 p-3 rounded-lg mb-6 flex flex-col gap-2">
              <div className="flex items-center gap-2 text-[#3b82f6] font-semibold text-sm">
                <Shield size={16} /> IMPORTANTE: Hierarquia de Cargos no Discord
              </div>
              <p className="text-xs text-[#94a3b8] leading-relaxed">
                O Bot só consegue editar e aplicar permissões em cargos que
                estão **ABAIXO** do cargo dele nas configurações do seu servidor
                Discord. Se um cargo estiver esmaecido/bloqueado aqui, vá no seu
                servidor Discord, acesse{" "}
                <strong>Configurações do Servidor {">"} Cargos</strong> e
                arraste o cargo do seu Bot para o <strong>topo da lista</strong>
                . Para que o bot edite tudo livremente, certifique-se também que
                o cargo principal dele possui a permissão de{" "}
                <strong className="text-white">Administrador</strong>.
              </p>
            </div>

            <div className="space-y-3">
              {roles.filter((r) => !r.isEveryone).length === 0 ? (
                <p className="text-[#94a3b8] text-sm text-center py-4">
                  Nenhum cargo customizável encontrado ou bot não está no
                  servidor.
                </p>
              ) : (
                roles
                  .filter((r) => !r.isEveryone)
                  .map((r) => (
                    <div
                      key={r.id}
                      className={`flex flex-col border border-[#2d2f39] p-4 rounded-lg gap-4 shadow-sm transition-colors ${r.editable ? "bg-[#0b0c0f] hover:border-[#4ade80]/50" : "bg-[#16171d] opacity-60"}`}
                      title={
                        !r.editable
                          ? "Bot não possui permissão para editar este cargo (Hierarquia Inferior)"
                          : ""
                      }
                    >
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="flex items-center gap-4 flex-1">
                          <div
                            className="w-6 h-6 rounded-full"
                            style={{
                              backgroundColor:
                                r.color === "#000000" ? "#94a3b8" : r.color,
                            }}
                          ></div>
                          <div className="flex-1 min-w-[200px]">
                            <input
                              type="text"
                              defaultValue={r.name}
                              disabled={!r.editable}
                              onBlur={(e) => {
                                if (r.editable && e.target.value !== r.name)
                                  handleUpdateRole(
                                    r.id,
                                    e.target.value,
                                    r.color,
                                    r.permissions,
                                  );
                              }}
                              className={`bg-transparent outline-none text-[#e2e8f0] font-medium text-base w-full pb-1 transition-all border-b ${r.editable ? "border-transparent focus:border-[#4ade80]" : "border-transparent cursor-not-allowed text-[#94a3b8]"}`}
                            />
                          </div>
                        </div>
                        <div className="flex items-center gap-4">
                          <div className="flex items-center gap-2 bg-[#16171d] px-3 py-1.5 rounded-md border border-[#2d2f39]">
                            <span className="text-xs text-[#94a3b8] uppercase font-bold">
                              Cor Hex:
                            </span>
                            <input
                              type="text"
                              defaultValue={r.color}
                              disabled={!r.editable}
                              onBlur={(e) => {
                                if (r.editable && e.target.value !== r.color)
                                  handleUpdateRole(
                                    r.id,
                                    r.name,
                                    e.target.value,
                                    r.permissions,
                                  );
                              }}
                              className={`bg-transparent text-sm text-[#e2e8f0] w-[70px] outline-none font-mono ${!r.editable ? "cursor-not-allowed" : ""}`}
                            />
                          </div>
                          <button
                            disabled={!r.editable}
                            onClick={() => handleDeleteRole(r.id)}
                            className={`p-2 rounded-md transition-colors ${r.editable ? "text-[#ef4444] hover:bg-[#ef4444]/10" : "text-[#64748b] cursor-not-allowed"}`}
                            title="Deletar Cargo"
                          >
                            <Trash2 size={18} />
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2 pt-2 border-t border-[#2d2f39]/50">
                        {permissionsList.map((perm) => {
                          const isActive = hasPermission(
                            r.permissions,
                            perm.bit,
                          );
                          return (
                            <button
                              key={perm.label}
                              disabled={!r.editable}
                              onClick={() => {
                                if (r.editable)
                                  handleUpdateRole(
                                    r.id,
                                    r.name,
                                    r.color,
                                    togglePermission(r.permissions, perm.bit),
                                  );
                              }}
                              className={`text-[10px] font-bold px-2 py-1 rounded transition-colors ${!r.editable ? "opacity-50 cursor-not-allowed bg-[#ffffff05] text-[#94a3b8]" : isActive ? "bg-[#4ade80]/20 text-[#4ade80] border border-[#4ade80]/30" : "bg-[#ffffff05] text-[#94a3b8] border border-[#ffffff10] hover:bg-[#ffffff0a]"}`}
                            >
                              {perm.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))
              )}
            </div>
          </section>
        )}

        {activeTab === "categories" && (
          <section className="bg-[#16171d] border border-[#2d2f39] rounded-xl p-6">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                <Server className="text-[#4ade80]" size={20} /> Gerenciar
                Categorias
              </h2>
              <button
                onClick={handleCreateCategory}
                className="px-4 py-2 bg-[#4ade80] hover:bg-[#22c55e] text-[#0b0c0f] rounded-md font-semibold text-sm flex items-center gap-2"
              >
                <Plus size={16} /> Nova Categoria
              </button>
            </div>

            <div className="bg-[#3b82f6]/10 border border-[#3b82f6]/30 p-3 rounded-lg mb-6 flex flex-col gap-2">
              <div className="flex items-center gap-2 text-[#3b82f6] font-semibold text-sm">
                <Shield size={16} /> Dica: Problemas de permissão negada?
              </div>
              <p className="text-xs text-[#94a3b8] leading-relaxed">
                O Bot <strong>não conseguirá</strong> aplicar permissões para
                cargos que tenham hierarquia maior que a dele no Discord
                (Configurações {">"} Cargos). Certifique-se de que o seu Bot
                está no topo da lista de cargos e tem permissão de{" "}
                <strong className="text-white">Administrador</strong>.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4">
              {categories.length === 0 ? (
                <p className="text-[#94a3b8] text-sm text-center py-4">
                  Nenhuma categoria encontrada.
                </p>
              ) : (
                categories.map((c) => (
                  <div
                    key={c.id}
                    className="flex flex-col bg-[#0b0c0f] border border-[#2d2f39] rounded-lg shadow-sm hover:border-[#4ade80]/50 transition-colors overflow-hidden"
                  >
                    <div className="flex justify-between items-center p-4">
                      <div className="flex items-center gap-3 flex-1">
                        <button
                          onClick={() =>
                            setExpandedCat(expandedCat === c.id ? null : c.id)
                          }
                          className="text-[#94a3b8] hover:text-white transition-colors"
                        >
                          {expandedCat === c.id ? "▲" : "▼"}
                        </button>
                        <input
                          type="text"
                          defaultValue={c.name}
                          onBlur={(e) => {
                            if (e.target.value !== c.name)
                              handleUpdateCategory(c.id, e.target.value);
                          }}
                          className="bg-transparent border-b border-transparent focus:border-[#4ade80] outline-none text-[#e2e8f0] font-bold uppercase text-sm tracking-wider w-full lg:w-1/2 pb-1 transition-all"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() =>
                            setExpandedCat(expandedCat === c.id ? null : c.id)
                          }
                          className="text-xs font-semibold text-[#94a3b8] hover:text-white flex items-center gap-1 border border-[#2d2f39] bg-[#16171d] px-2 py-1 rounded"
                        >
                          <Shield size={12} />{" "}
                          {expandedCat === c.id
                            ? "Fechar"
                            : "Permissões e Canais"}
                        </button>
                        <button
                          onClick={() => handleDeleteCategory(c.id)}
                          className="p-1.5 text-[#ef4444] hover:bg-[#ef4444]/10 rounded-md transition-colors"
                          title="Deletar Categoria"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>

                    {expandedCat === c.id && (
                      <div className="bg-[#16171d] pt-2 border-t border-[#2d2f39]">
                        <div className="p-4 border-b border-[#2d2f39]/50">
                          <h3 className="text-xs font-bold text-[#94a3b8] mb-3 uppercase tracking-wider">
                            Permissões da Categoria (Afeta Canais Dentro)
                          </h3>
                          <div className="space-y-3">
                            {roles.map((role) => {
                              const ov = c.overwrites?.find(
                                (o) => o.id === role.id,
                              ) || { allow: "0", deny: "0" };
                              return (
                                <div
                                  key={role.id}
                                  className="flex flex-col lg:flex-row lg:items-center justify-between bg-[#0b0c0f] p-3 rounded border border-[#2d2f39]/50 gap-4"
                                >
                                  <div className="flex items-center gap-2">
                                    <div
                                      className="w-3 h-3 rounded-full"
                                      style={{
                                        backgroundColor:
                                          role.color === "#000000"
                                            ? "#94a3b8"
                                            : role.color,
                                      }}
                                    ></div>
                                    <span className="font-semibold text-sm text-[#e2e8f0]">
                                      {role.name} {role.isEveryone && "(Todos)"}
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap gap-2">
                                    {permissionsList
                                      .filter((p) => p.label !== "ADMIN")
                                      .map((perm) => {
                                        const pStat = getAllowDenyStatus(
                                          ov.allow,
                                          ov.deny,
                                          perm.bit,
                                        );
                                        return (
                                          <div
                                            key={perm.bit.toString()}
                                            className="flex items-center bg-[#16171d] border border-[#2d2f39] rounded overflow-hidden"
                                          >
                                            <span className="text-[10px] font-bold text-[#94a3b8] px-2 py-1 bg-[#ffffff05]">
                                              {perm.label}
                                            </span>
                                            <button
                                              onClick={() =>
                                                handleToggleOverwrite(
                                                  c,
                                                  role.id,
                                                  perm.bit,
                                                  "allow",
                                                )
                                              }
                                              className={`px-2 py-1 text-xs transition-colors ${pStat === "allow" ? "bg-[#4ade80] text-black" : "text-[#94a3b8] hover:bg-[#4ade80]/20 hover:text-[#4ade80]"}`}
                                              title="Permitir"
                                            >
                                              ✓
                                            </button>
                                            <button
                                              onClick={() =>
                                                handleToggleOverwrite(
                                                  c,
                                                  role.id,
                                                  perm.bit,
                                                  "inherit",
                                                )
                                              }
                                              className={`px-2 py-1 text-xs transition-colors ${pStat === "inherit" ? "bg-[#3b82f6] text-white" : "text-[#94a3b8] hover:bg-[#3b82f6]/20 hover:text-[#3b82f6]"}`}
                                              title="Herdar / Neutro"
                                            >
                                              /
                                            </button>
                                            <button
                                              onClick={() =>
                                                handleToggleOverwrite(
                                                  c,
                                                  role.id,
                                                  perm.bit,
                                                  "deny",
                                                )
                                              }
                                              className={`px-2 py-1 text-xs transition-colors ${pStat === "deny" ? "bg-[#ef4444] text-white" : "text-[#94a3b8] hover:bg-[#ef4444]/20 hover:text-[#ef4444]"}`}
                                              title="Negar"
                                            >
                                              ✕
                                            </button>
                                          </div>
                                        );
                                      })}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        <div className="p-4 bg-[#0b0c0f]">
                          <h3 className="text-xs font-bold text-[#3b82f6] mb-3 uppercase tracking-wider pl-4 border-l-2 border-[#3b82f6]">
                            Canais Dentro desta Categoria
                          </h3>
                          <div className="space-y-3 pl-4">
                            {textChannels
                              .filter((ch: any) => ch.parentId === c.id)
                              .map((chan: any) => (
                                <div
                                  key={chan.id}
                                  className="border border-[#2d2f39] rounded-lg overflow-hidden bg-[#16171d]"
                                >
                                  <div className="flex justify-between items-center p-3 bg-[#111218] border-b border-[#2d2f39]">
                                    <div className="flex items-center gap-2">
                                      <span className="text-xl text-[#64748b]">
                                        #
                                      </span>
                                      <input
                                        type="text"
                                        defaultValue={chan.name}
                                        onBlur={(e) => {
                                          if (e.target.value !== chan.name)
                                            handleUpdateChannel(
                                              chan.id,
                                              e.target.value,
                                            );
                                        }}
                                        className="bg-transparent border-b border-transparent focus:border-[#3b82f6] outline-none text-[#e2e8f0] font-medium text-sm tracking-wide transition-all"
                                      />
                                    </div>
                                    <button
                                      onClick={() =>
                                        setExpandedChannel(
                                          expandedChannel === chan.id
                                            ? null
                                            : chan.id,
                                        )
                                      }
                                      className="text-xs font-semibold text-[#94a3b8] hover:text-white flex items-center gap-1 border border-[#2d2f39] bg-[#0b0c0f] px-2 py-1 rounded"
                                    >
                                      {expandedChannel === chan.id
                                        ? "Fechar Privilégios"
                                        : "Privilégios do Canal"}
                                    </button>
                                  </div>
                                  {expandedChannel === chan.id && (
                                    <div className="p-3 grid gap-2 border-t border-[#2d2f39]/50">
                                      {roles.map((role) => {
                                        const ov = chan.overwrites?.find(
                                          (o: any) => o.id === role.id,
                                        ) || { allow: "0", deny: "0" };
                                        return (
                                          <div
                                            key={role.id}
                                            className="flex flex-col md:flex-row md:items-center justify-between bg-[#0b0c0f] p-2 rounded border border-[#2d2f39]/30 gap-2"
                                          >
                                            <div className="flex items-center gap-2">
                                              <div
                                                className="w-2.5 h-2.5 rounded-full"
                                                style={{
                                                  backgroundColor:
                                                    role.color === "#000000"
                                                      ? "#94a3b8"
                                                      : role.color,
                                                }}
                                              ></div>
                                              <span className="font-semibold text-xs text-[#e2e8f0]">
                                                {role.name}{" "}
                                                {role.isEveryone && "(Todos)"}
                                              </span>
                                            </div>
                                            <div className="flex flex-wrap gap-1.5">
                                              {permissionsList
                                                .filter((p) =>
                                                  [
                                                    "VER CANAIS",
                                                    "ENVIAR MSGS",
                                                  ].includes(p.label),
                                                )
                                                .map((perm) => {
                                                  const pStat =
                                                    getAllowDenyStatus(
                                                      ov.allow,
                                                      ov.deny,
                                                      perm.bit,
                                                    );
                                                  return (
                                                    <div
                                                      key={perm.bit.toString()}
                                                      className="flex items-center bg-[#16171d] border border-[#2d2f39] rounded overflow-hidden"
                                                    >
                                                      <span className="text-[9px] font-bold text-[#94a3b8] px-1.5 py-0.5">
                                                        {perm.label}
                                                      </span>
                                                      <button
                                                        onClick={() =>
                                                          handleToggleChannelOverwrite(
                                                            chan,
                                                            role.id,
                                                            perm.bit,
                                                            "allow",
                                                          )
                                                        }
                                                        className={`px-1.5 py-0.5 text-[10px] transition-colors ${pStat === "allow" ? "bg-[#4ade80] text-black" : "text-[#94a3b8] hover:bg-[#4ade80]/20 hover:text-[#4ade80]"}`}
                                                      >
                                                        ✓
                                                      </button>
                                                      <button
                                                        onClick={() =>
                                                          handleToggleChannelOverwrite(
                                                            chan,
                                                            role.id,
                                                            perm.bit,
                                                            "inherit",
                                                          )
                                                        }
                                                        className={`px-1.5 py-0.5 text-[10px] transition-colors ${pStat === "inherit" ? "bg-[#3b82f6] text-white" : "text-[#94a3b8] hover:bg-[#3b82f6]/20 hover:text-[#3b82f6]"}`}
                                                      >
                                                        /
                                                      </button>
                                                      <button
                                                        onClick={() =>
                                                          handleToggleChannelOverwrite(
                                                            chan,
                                                            role.id,
                                                            perm.bit,
                                                            "deny",
                                                          )
                                                        }
                                                        className={`px-1.5 py-0.5 text-[10px] transition-colors ${pStat === "deny" ? "bg-[#ef4444] text-white" : "text-[#94a3b8] hover:bg-[#ef4444]/20 hover:text-[#ef4444]"}`}
                                                      >
                                                        ✕
                                                      </button>
                                                    </div>
                                                  );
                                                })}
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              ))}
                            {textChannels.filter(
                              (ch: any) => ch.parentId === c.id,
                            ).length === 0 && (
                              <p className="text-xs text-[#64748b]">
                                Nenhum canal de texto nesta categoria.
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="mt-8">
              <h2 className="text-sm font-semibold text-[#64748b] mb-4 uppercase tracking-wider pl-2 border-l-2 border-[#64748b]">
                Canais Fora de Categoria (Globais)
              </h2>
              <div className="grid grid-cols-1 gap-4">
                {textChannels
                  .filter((ch: any) => !ch.parentId)
                  .map((chan: any) => (
                    <div
                      key={chan.id}
                      className="border border-[#2d2f39] rounded-lg overflow-hidden bg-[#16171d]"
                    >
                      <div className="flex justify-between items-center p-3 bg-[#111218] border-b border-[#2d2f39]">
                        <div className="flex items-center gap-2">
                          <span className="text-xl text-[#64748b]">#</span>
                          <input
                            type="text"
                            defaultValue={chan.name}
                            onBlur={(e) => {
                              if (e.target.value !== chan.name)
                                handleUpdateChannel(chan.id, e.target.value);
                            }}
                            className="bg-transparent border-b border-transparent focus:border-[#3b82f6] outline-none text-[#e2e8f0] font-medium text-sm tracking-wide transition-all"
                          />
                        </div>
                        <button
                          onClick={() =>
                            setExpandedChannel(
                              expandedChannel === chan.id ? null : chan.id,
                            )
                          }
                          className="text-xs font-semibold text-[#94a3b8] hover:text-white flex items-center gap-1 border border-[#2d2f39] bg-[#0b0c0f] px-2 py-1 rounded"
                        >
                          {expandedChannel === chan.id
                            ? "Fechar Privilégios"
                            : "Privilégios do Canal"}
                        </button>
                      </div>
                      {expandedChannel === chan.id && (
                        <div className="p-3 grid gap-2 border-t border-[#2d2f39]/50">
                          {roles.map((role) => {
                            const ov = chan.overwrites?.find(
                              (o: any) => o.id === role.id,
                            ) || { allow: "0", deny: "0" };
                            return (
                              <div
                                key={role.id}
                                className="flex flex-col md:flex-row md:items-center justify-between bg-[#0b0c0f] p-2 rounded border border-[#2d2f39]/30 gap-2"
                              >
                                <div className="flex items-center gap-2">
                                  <div
                                    className="w-2.5 h-2.5 rounded-full"
                                    style={{
                                      backgroundColor:
                                        role.color === "#000000"
                                          ? "#94a3b8"
                                          : role.color,
                                    }}
                                  ></div>
                                  <span className="font-semibold text-xs text-[#e2e8f0]">
                                    {role.name} {role.isEveryone && "(Todos)"}
                                  </span>
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {permissionsList
                                    .filter((p) =>
                                      ["VER CANAIS", "ENVIAR MSGS"].includes(
                                        p.label,
                                      ),
                                    )
                                    .map((perm) => {
                                      const pStat = getAllowDenyStatus(
                                        ov.allow,
                                        ov.deny,
                                        perm.bit,
                                      );
                                      return (
                                        <div
                                          key={perm.bit.toString()}
                                          className="flex items-center bg-[#16171d] border border-[#2d2f39] rounded overflow-hidden"
                                        >
                                          <span className="text-[9px] font-bold text-[#94a3b8] px-1.5 py-0.5">
                                            {perm.label}
                                          </span>
                                          <button
                                            onClick={() =>
                                              handleToggleChannelOverwrite(
                                                chan,
                                                role.id,
                                                perm.bit,
                                                "allow",
                                              )
                                            }
                                            className={`px-1.5 py-0.5 text-[10px] transition-colors ${pStat === "allow" ? "bg-[#4ade80] text-black" : "text-[#94a3b8] hover:bg-[#4ade80]/20 hover:text-[#4ade80]"}`}
                                          >
                                            ✓
                                          </button>
                                          <button
                                            onClick={() =>
                                              handleToggleChannelOverwrite(
                                                chan,
                                                role.id,
                                                perm.bit,
                                                "inherit",
                                              )
                                            }
                                            className={`px-1.5 py-0.5 text-[10px] transition-colors ${pStat === "inherit" ? "bg-[#3b82f6] text-white" : "text-[#94a3b8] hover:bg-[#3b82f6]/20 hover:text-[#3b82f6]"}`}
                                          >
                                            /
                                          </button>
                                          <button
                                            onClick={() =>
                                              handleToggleChannelOverwrite(
                                                chan,
                                                role.id,
                                                perm.bit,
                                                "deny",
                                              )
                                            }
                                            className={`px-1.5 py-0.5 text-[10px] transition-colors ${pStat === "deny" ? "bg-[#ef4444] text-white" : "text-[#94a3b8] hover:bg-[#ef4444]/20 hover:text-[#ef4444]"}`}
                                          >
                                            ✕
                                          </button>
                                        </div>
                                      );
                                    })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))}
                {textChannels.filter((ch: any) => !ch.parentId).length ===
                  0 && (
                  <p className="text-xs text-[#64748b]">
                    Nenhum canal solto encontrado.
                  </p>
                )}
              </div>
            </div>
          </section>
        )}

        {activeTab === "welcome" && (
          <section className="bg-[#16171d] border border-[#2d2f39] rounded-xl p-6">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                <span className="text-xl">👋</span> Gerenciador de Boas-Vindas
              </h2>
              <div className="flex gap-3">
                <button
                  onClick={async () => {
                    const res = await apiFetch("/api/simulate-welcome", {
                      method: "POST",
                    });
                    const r = await res.json();
                    if (r.error) alert(r.error);
                    else alert(r.message);
                  }}
                  className="px-4 py-2 bg-[#313338] hover:bg-[#2b2d31] border border-[#f59e0b] text-[#f59e0b] rounded-md font-semibold text-sm flex items-center gap-2 transition-colors"
                >
                  Testar no Discord
                </button>
                <button
                  onClick={handleSaveWelcome}
                  disabled={welcomeSaving}
                  className="px-4 py-2 bg-[#4ade80] hover:bg-[#22c55e] text-[#0b0c0f] rounded-md font-semibold text-sm flex items-center gap-2 transition-colors disabled:opacity-50"
                >
                  {welcomeSaving ? (
                    <RefreshCw size={16} className="animate-spin" />
                  ) : (
                    <Shield size={16} />
                  )}
                  Salvar Preferências
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              <div className="space-y-5">
                <div className="bg-[#0b0c0f] border border-[#2d2f39] p-4 rounded-lg">
                  <label className="block text-sm font-semibold text-[#e2e8f0] mb-2 uppercase tracking-wide">
                    Mensagem Personalizada
                  </label>
                  <p className="text-xs text-[#94a3b8] mb-3 leading-relaxed">
                    Este texto será exibido quando um jogador entrar. Utilize as
                    tags mágicas:
                    <br />
                    <code className="bg-[#16171d] px-1 py-0.5 rounded text-[#4ade80] border border-[#2d2f39]">
                      {"{user}"}
                    </code>{" "}
                    = Menciona o jogador (@João) <br />
                    <code className="bg-[#16171d] px-1 py-0.5 rounded text-[#4ade80] border border-[#2d2f39]">
                      {"{memberCount}"}
                    </code>{" "}
                    = Número de pessoas no servidor <br />
                    <code className="bg-[#16171d] px-1 py-0.5 rounded text-[#4ade80] border border-[#2d2f39]">
                      {"{server}"}
                    </code>{" "}
                    = Nome do seu servidor
                  </p>
                  <textarea
                    value={welcomeConfig.text}
                    onChange={(e) =>
                      setWelcomeConfig({
                        ...welcomeConfig,
                        text: e.target.value,
                      })
                    }
                    className="w-full h-32 bg-[#16171d] border border-[#2d2f39] focus:border-[#4ade80] rounded p-3 text-sm text-[#e2e8f0] outline-none transition-colors resize-none"
                  ></textarea>
                </div>

                <div className="bg-[#0b0c0f] border border-[#2d2f39] p-4 rounded-lg">
                  <label className="block text-sm font-semibold text-[#e2e8f0] mb-2 uppercase tracking-wide">
                    Logo do Jogo (Opcional)
                  </label>
                  <p className="text-xs text-[#94a3b8] mb-3">
                    Miniatura PNG/JPG que aparecerá no canto do cartão. Faça
                    upload ou cole um link direto.
                  </p>
                  <div className="flex items-center gap-2">
                    {welcomeConfig.logoUrl.startsWith("data:image") ? (
                      <div className="flex-1 bg-[#16171d] border border-[#4ade80] rounded p-3 text-sm text-[#4ade80] font-medium flex items-center justify-between">
                        <span>🖼️ Arquivo Local Carregado</span>
                        <button
                          onClick={() =>
                            setWelcomeConfig({ ...welcomeConfig, logoUrl: "" })
                          }
                          className="text-[#ef4444] hover:underline"
                        >
                          Remover
                        </button>
                      </div>
                    ) : (
                      <input
                        type="text"
                        placeholder="https://i.imgur.com/logo.png"
                        value={welcomeConfig.logoUrl}
                        onChange={(e) =>
                          setWelcomeConfig({
                            ...welcomeConfig,
                            logoUrl: e.target.value,
                          })
                        }
                        className="flex-1 bg-[#16171d] border border-[#2d2f39] focus:border-[#4ade80] rounded p-3 text-sm text-[#e2e8f0] outline-none transition-colors"
                      />
                    )}
                    <label className="shrink-0 px-4 py-3 bg-[#2d2f39] hover:bg-[#3f414a] text-white rounded cursor-pointer font-medium text-sm transition-colors relative overflow-hidden">
                      <span>Upload Local</span>
                      <input
                        type="file"
                        accept="image/png, image/jpeg"
                        onChange={handleImageUpload}
                        className="absolute inset-0 opacity-0 cursor-pointer"
                      />
                    </label>
                  </div>
                </div>

                <div className="bg-[#0b0c0f] border border-[#2d2f39] p-4 rounded-lg">
                  <label className="block text-sm font-semibold text-[#e2e8f0] mb-2 uppercase tracking-wide">
                    Cor do Cartão (Hex Color)
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      type="color"
                      value={welcomeConfig.color}
                      onChange={(e) =>
                        setWelcomeConfig({
                          ...welcomeConfig,
                          color: e.target.value,
                        })
                      }
                      className="w-10 h-10 rounded cursor-pointer border-0 p-0 bg-transparent"
                    />
                    <input
                      type="text"
                      value={welcomeConfig.color}
                      onChange={(e) =>
                        setWelcomeConfig({
                          ...welcomeConfig,
                          color: e.target.value,
                        })
                      }
                      className="flex-1 bg-[#16171d] border border-[#2d2f39] focus:border-[#4ade80] rounded py-2 px-3 text-sm text-[#e2e8f0] outline-none transition-colors uppercase font-mono"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-start justify-center">
                {/* Fake Discord Embed Preview */}
                <div className="w-full max-w-[400px] bg-[#313338] rounded shadow-lg p-4 font-sans text-[15px]">
                  <div className="flex items-center gap-3 mb-2">
                    <div className="w-10 h-10 rounded-full bg-[#5865F2] flex items-center justify-center font-bold text-white shadow">
                      <Swords size={20} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-white">
                          Bot PW Admin
                        </span>
                        <span className="bg-[#5865F2] text-white text-[10px] px-1 rounded flex items-center gap-1 font-bold uppercase">
                          <span className="w-1.5 h-1.5 bg-white rounded-full"></span>{" "}
                          Bot
                        </span>
                      </div>
                      <div className="text-xs text-[#a3a6aa]">
                        Hoje às 20:00
                      </div>
                    </div>
                  </div>
                  <div className="ml-13 text-[#dbdee1] break-words mb-2">
                    <span className="bg-[#444c93] bg-opacity-50 text-[#c9cdfb] px-1 rounded">
                      @Joãozinho123
                    </span>
                  </div>
                  <div
                    className="ml-13 border-l-4 rounded bg-[#2b2d31] p-4 flex flex-col gap-2"
                    style={{ borderColor: welcomeConfig.color || "#4ade80" }}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1">
                        <div className="font-bold text-white mb-1">
                          🎊 BEM-VINDO(A) AO SERVIDOR!
                        </div>
                        <div className="text-sm text-[#dbdee1] whitespace-pre-wrap">
                          {welcomeConfig.text
                            .replace(/{user}/g, "@Joãozinho123")
                            .replace(/{memberCount}/g, "142")
                            .replace(/{server}/g, "Perfect World Private")}
                        </div>
                      </div>
                      {welcomeConfig.logoUrl &&
                        (welcomeConfig.logoUrl.startsWith("http") ||
                          welcomeConfig.logoUrl.startsWith("data:image")) && (
                          <img
                            src={welcomeConfig.logoUrl}
                            alt="Logo"
                            className="w-16 h-16 rounded object-cover"
                          />
                        )}
                    </div>
                    <div className="w-full h-40 bg-[#1e1f22] rounded mt-2 flex items-center justify-center border border-[#1e1f22] overflow-hidden">
                      <img
                        src="https://i.pravatar.cc/300?img=11"
                        alt="User Avatar Large"
                        className="w-full h-full object-cover opacity-80"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {activeTab === "logs" && (
          <section className="pt-2 flex flex-col flex-grow">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-[16px] font-semibold text-[#e2e8f0] uppercase tracking-[0.05em] flex items-center gap-2">
                <span className="w-2.5 h-2.5 bg-[#f59e0b] rounded-full"></span>
                Logs de Alteração do Servidor
              </h2>
              <button
                onClick={fetchManageData}
                className="text-sm px-3 py-1.5 bg-[#ffffff05] hover:bg-[#ffffff0a] border border-[#2d2f39] rounded flex items-center gap-2 text-[#94a3b8] transition-colors"
              >
                <RefreshCw size={14} /> Atualizar Logs
              </button>
            </div>

            <div className="bg-[#16171d] rounded-xl border border-[#2d2f39] p-1">
              {logs.length === 0 ? (
                <div className="p-10 text-center flex flex-col items-center justify-center text-[#94a3b8]">
                  <Shield opacity={0.3} size={48} className="mb-4" />
                  <p>Nenhuma alteração recente registrada.</p>
                  <p className="text-xs mt-2 max-w-sm mx-auto">
                    O bot começará a registrar as alterações de canais e membros
                    daqui pra frente. A intent "Server Members" no portal do
                    Discord precisa estar ativada para exibir usuários que
                    saíram.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm whitespace-nowrap">
                    <thead>
                      <tr className="border-b border-[#2d2f39] bg-[#0b0c0f]/50">
                        <th className="p-4 font-semibold text-[#94a3b8]">
                          Data/Hora
                        </th>
                        <th className="p-4 font-semibold text-[#94a3b8]">
                          Ação
                        </th>
                        <th className="p-4 font-semibold text-[#94a3b8]">
                          Detalhes
                        </th>
                        <th className="p-4 font-semibold text-[#94a3b8]">
                          Autor (Executor)
                        </th>
                        <th className="p-4 font-semibold text-[#94a3b8]">
                          Cargos do Autor
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#2d2f39]">
                      {logs.map((log) => (
                        <tr
                          key={log.id}
                          className="hover:bg-[#ffffff05] transition-colors"
                        >
                          <td className="p-4 text-[#94a3b8]">
                            {new Date(log.timestamp).toLocaleString("pt-BR")}
                          </td>
                          <td className="p-4 font-medium text-[#f59e0b]">
                            {log.action}
                          </td>
                          <td
                            className="p-4 text-[#e2e8f0] max-w-[250px] truncate"
                            title={log.details}
                          >
                            {log.details}
                          </td>
                          <td className="p-4 text-[#e2e8f0] font-medium">
                            {log.executor}
                          </td>
                          <td className="p-4 text-xs">
                            <div className="flex gap-1 flex-wrap">
                              {log.executorRoles.length ? (
                                log.executorRoles.map((r) => (
                                  <span
                                    key={r}
                                    className="px-1.5 py-0.5 bg-[#ffffff10] rounded text-[#94a3b8] border border-[#2d2f39]"
                                  >
                                    {r}
                                  </span>
                                ))
                              ) : (
                                <span className="text-[#94a3b8] italic">
                                  Nenhum
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        )}

        {activeTab === "postagem" && (
          <section className="pt-2 flex flex-col flex-grow">
            <h2 className="text-[16px] font-semibold text-[#e2e8f0] uppercase tracking-[0.05em] mb-6 flex items-center gap-2">
              <span className="text-xl">📢</span> Central de Postagem
            </h2>
            <div className="bg-[#16171d] rounded-xl border border-[#2d2f39] p-6 max-w-3xl">
              <p className="text-sm text-[#94a3b8] mb-6">
                Gerencie postagens oficiais diretamente pelo painel. Selecione
                um canal do servidor Discord abaixo, escreva sua mensagem e
                adicione uma imagem para enviar remotamente. Perfeito para
                avisos globais.
              </p>

              <div className="space-y-5">
                <div>
                  <label className="block text-sm font-medium text-[#94a3b8] mb-1.5">
                    Escolha o Canal de Destino
                  </label>
                  <select
                    value={postChannelId}
                    onChange={(e) => setPostChannelId(e.target.value)}
                    className="w-full bg-[#0b0c0f] border border-[#2d2f39] text-[#e2e8f0] px-4 py-2.5 rounded focus:outline-none focus:border-[#3b82f6] appearance-none cursor-pointer"
                  >
                    {textChannels.map((c) => (
                      <option key={c.id} value={c.id}>
                        # {c.name}{" "}
                        {stickyChannels.includes(c.id) ? "📌 (Fixado)" : ""}
                      </option>
                    ))}
                    {textChannels.length === 0 && (
                      <option value="" disabled>
                        Carregando canais ou nenhum encontrado...
                      </option>
                    )}
                  </select>
                  {postChannelId && stickyChannels.includes(postChannelId) && (
                    <div className="mt-3 flex items-center justify-between bg-[#3b82f6]/10 border border-[#3b82f6]/30 p-3 rounded text-sm text-[#3b82f6]">
                      <span>
                        📌 Este canal já possui uma Mensagem Fixa configurada!
                      </span>
                      <button
                        onClick={() => handleClearSticky(postChannelId)}
                        className="bg-red-500 hover:bg-red-600 text-white px-3 py-1.5 rounded transition-colors text-xs font-bold shadow-md"
                      >
                        Remover Mensagem Fixa
                      </button>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-[#94a3b8] mb-1.5">
                    Título da Postagem
                  </label>
                  <input
                    type="text"
                    value={postTitle}
                    onChange={(e) => setPostTitle(e.target.value)}
                    placeholder="Ex: 📢 NOVIDADES NO SERVIDOR"
                    className="w-full bg-[#0b0c0f] border border-[#2d2f39] text-[#e2e8f0] px-4 py-2.5 rounded focus:outline-none focus:border-[#3b82f6]"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-[#94a3b8] mb-1.5">
                    Texto da Mensagem (Conteúdo)
                  </label>
                  <textarea
                    value={postText}
                    onChange={(e) => setPostText(e.target.value)}
                    placeholder="Escreva algo bacana para ser postado..."
                    className="w-full bg-[#0b0c0f] border border-[#2d2f39] text-[#e2e8f0] px-4 py-3 rounded h-32 resize-y focus:outline-none focus:border-[#3b82f6]"
                  ></textarea>
                </div>

                <div>
                  <label className="block text-sm font-medium text-[#94a3b8] mb-1.5">
                    Upload de Imagem{" "}
                    <span className="text-xs text-[#64748b] font-normal">
                      (Será forçada como formato aceito PNG)
                    </span>
                  </label>
                  <label className="flex items-center gap-4 bg-[#0b0c0f] border border-[#2d2f39] hover:border-[#3b82f6]/50 transition-colors p-3 rounded cursor-pointer group">
                    <span className="bg-[#3b82f6]/10 text-[#3b82f6] px-3 py-1.5 rounded text-sm font-semibold group-hover:bg-[#3b82f6]/20 transition-colors">
                      Escolher Arquivo
                    </span>
                    <span className="text-sm text-[#e2e8f0] truncate max-w-md">
                      {postImageName || "Nenhum modelo ou imagem selecionada"}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePostImageSelect}
                      className="hidden"
                    />
                  </label>
                  {postImageBase64 && (
                    <div className="mt-3 relative w-48 rounded border border-[#2d2f39] overflow-hidden bg-[#0b0c0f]">
                      <img
                        src={postImageBase64}
                        alt="Preview Postagem"
                        className="w-full h-auto object-cover"
                      />
                      <button
                        onClick={() => {
                          setPostImageBase64("");
                          setPostImageName("");
                        }}
                        className="absolute top-1 right-1 bg-red-500/80 hover:bg-red-500 text-white w-6 h-6 rounded-full flex items-center justify-center text-xs backdrop-blur-sm transition-colors"
                      >
                        ✕
                      </button>
                    </div>
                  )}
                </div>

                <div className="pt-4 border-t border-[#2d2f39] flex justify-between items-center bg-[#16171d]">
                  <label className="flex items-center gap-2 cursor-pointer group">
                    <input
                      type="checkbox"
                      checked={postIsSticky}
                      onChange={(e) => setPostIsSticky(e.target.checked)}
                      className="rounded border-[#2d2f39] bg-[#0b0c0f] text-[#3b82f6] focus:ring-[#3b82f6] focus:ring-offset-[#16171d] w-4 h-4 cursor-pointer"
                    />
                    <span className="text-sm font-semibold text-[#94a3b8] group-hover:text-[#e2e8f0] transition-colors leading-none tracking-tight">
                      📌 Manter no Final do Chat (Mensagem Fixa)
                    </span>
                  </label>
                  <button
                    onClick={handlePostSubmit}
                    disabled={
                      postSending ||
                      !postChannelId ||
                      (!postText && !postImageBase64)
                    }
                    className="bg-[#3b82f6] hover:bg-[#2563eb] text-white px-6 py-2.5 rounded font-bold transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 shadow-[0_0_15px_rgba(59,130,246,0.3)]"
                  >
                    {postSending ? (
                      <RefreshCw size={18} className="animate-spin" />
                    ) : (
                      <span>🚀</span>
                    )}
                    {postSending ? "Enviando ao Servidor..." : "Publicar Agora"}
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}

        {activeTab === "settings" && (
          <section className="pt-2 flex flex-col flex-grow text-sm md:text-base">
            <h2 className="text-[16px] font-semibold text-[#e2e8f0] uppercase tracking-[0.05em] mb-6 flex items-center gap-2 font-mono">
              <Settings className="text-[#4ade80]" size={20} />
              Configurações de Conexão (Token)
            </h2>

            <div className="bg-[#16171d] border border-[#2d2f39] rounded-xl p-6 space-y-6">
              <div className="space-y-4">
                <label className="text-sm font-semibold text-[#e2e8f0] flex items-center gap-2">
                  <Key size={14} className="text-[#4ade80]" /> Conexão Direta
                  com Token
                </label>
                <div className="relative">
                  <input
                    type="password"
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    placeholder="Cole o Token do seu Bot aqui para conectar agora..."
                    className="w-full bg-[#0b0c0f] border border-[#2d2f39] text-[#e2e8f0] px-4 py-3 rounded-lg focus:outline-none focus:border-[#4ade80] font-mono text-sm pr-32"
                  />
                  <button
                    onClick={handleConnectBot}
                    disabled={connecting || !tokenInput}
                    className="absolute right-1.5 top-1.5 bottom-1.5 px-4 bg-[#4ade80] hover:bg-[#22c55e] text-[#0b0c0f] font-bold rounded-md text-xs transition-all disabled:opacity-50 disabled:grayscale flex items-center gap-2"
                  >
                    {connecting ? (
                      <RefreshCw size={14} className="animate-spin" />
                    ) : (
                      <Swords size={14} />
                    )}
                    {connecting ? "Conectando..." : "Aplicar e Ligar"}
                  </button>
                </div>
                <p className="text-[11px] text-[#94a3b8] italic">
                  * Útil para testes rápidos. O token será usado para a sessão
                  atual.
                </p>
              </div>

              <div className="space-y-4 pt-6 border-t border-[#2d2f39]">
                <label className="text-sm font-semibold text-[#e2e8f0] flex items-center gap-2">
                  <Shield size={14} className="text-[#4ade80]" /> Status da
                  Configuração Permanente (Secrets)
                </label>
                <div
                  className={`p-4 rounded-lg border flex items-center justify-between ${status?.hasToken ? "bg-[#4ade8010] border-[#4ade8030]" : "bg-[#ef444410] border-[#ef444430]"}`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`p-2 rounded-full ${status?.hasToken ? "bg-[#4ade8020] text-[#4ade80]" : "bg-[#ef444420] text-[#ef4444]"}`}
                    >
                      {status?.hasToken ? (
                        <CheckCircle size={20} />
                      ) : (
                        <AlertTriangle size={20} />
                      )}
                    </div>
                    <div>
                      <p
                        className={`text-sm font-bold ${status?.hasToken ? "text-[#4ade80]" : "text-[#ef4444]"}`}
                      >
                        {status?.hasToken
                          ? "TOKEN CONFIGURADO (OK)"
                          : "TOKEN NÃO ENCONTRADO (ERRO)"}
                      </p>
                      <p className="text-xs text-[#94a3b8] mt-1">
                        {status?.hasToken
                          ? "O token está presente nas variáveis de ambiente e o bot está pronto para conectar."
                          : "O bot não conseguirá ligar sem um token de aplicação válido."}
                      </p>
                    </div>
                  </div>
                  {status?.hasToken && (
                    <div className="text-[10px] bg-[#0b0c0f] px-2 py-1 rounded text-[#94a3b8] border border-[#2d2f39] font-mono hidden md:block">
                      DISCORD_BOT_TOKEN=• • • • • • •
                    </div>
                  )}
                </div>
              </div>

              <div className="bg-[#ef444405] border-l-4 border-[#ef4444] p-4 rounded-r-lg">
                <h4 className="text-sm font-bold text-[#ef4444] mb-2 flex items-center gap-2 uppercase tracking-wide">
                  <AlertTriangle size={16} /> Erro: "Used disallowed intents"
                </h4>
                <div className="text-[13px] text-[#94a3b8] space-y-3 leading-relaxed">
                  <p>
                    Se o seu bot não liga e aparece esse erro, é porque você
                    esqueceu de ativar as{" "}
                    <strong>Privileged Gateway Intents</strong> no portal do
                    Discord.
                  </p>
                  <p className="bg-[#0b0c0f] p-3 rounded border border-[#ef444420] text-[#e2e8f0]">
                    1. Vá no{" "}
                    <a
                      href="https://discord.com/developers/applications"
                      target="_blank"
                      rel="noreferrer"
                      className="text-[#ef4444] font-bold hover:underline"
                    >
                      Discord Developer Portal
                    </a>
                    .<br />
                    2. Clique na sua aplicação e vá em <strong>"Bot"</strong>.
                    <br />
                    3. Role para baixo até a seção{" "}
                    <strong>"Privileged Gateway Intents"</strong>.<br />
                    4. Ative as chaves: <strong>PRESENCE INTENT</strong>,{" "}
                    <strong>SERVER MEMBERS INTENT</strong> e{" "}
                    <strong>MESSAGE CONTENT INTENT</strong>.<br />
                    5. Clique em <strong>"Save Changes"</strong> e tente ligar o
                    bot novamente aqui no painel.
                  </p>
                </div>
              </div>

              <div className="bg-[#ef444405] border-l-4 border-[#ef4444] p-4 rounded-r-lg">
                <h4 className="text-sm font-bold text-[#ef4444] mb-2 flex items-center gap-2 uppercase tracking-wide">
                  <Key size={16} /> Erro: "Invalid Token Provided"
                </h4>
                <div className="text-[13px] text-[#94a3b8] space-y-3 leading-relaxed">
                  <p>
                    Isso significa que o código (token) que você colou não é
                    válido para o Discord.
                  </p>
                  <p className="border border-[#ef444420] p-3 rounded bg-[#0b0c0f] text-xs">
                    Certifique-se de copiar o <strong>Token</strong> (que é uma
                    string longa de letras e números) e não o <i>Client ID</i>{" "}
                    ou <i>Client Secret</i>. Se tiver dúvida, clique em{" "}
                    <strong>"Reset Token"</strong> no portal do Discord para
                    gerar um novo e cole-o novamente.
                  </p>
                </div>
              </div>

              <div className="bg-[#0b0c0f40] border-l-4 border-[#4ade80] p-4 rounded-r-lg">
                <h4 className="text-sm font-bold text-white mb-2 flex items-center gap-2">
                  <Info size={14} className="text-[#4ade80]" /> Como configurar
                  ou alterar o token do seu bot?
                </h4>
                <div className="text-[13px] text-[#94a3b8] space-y-3 leading-relaxed">
                  <p>
                    1. Acesse o{" "}
                    <a
                      href="https://discord.com/developers/applications"
                      target="_blank"
                      rel="noreferrer"
                      className="text-[#4ade80] font-bold hover:underline"
                    >
                      Discord Developer Portal
                    </a>
                    .
                  </p>
                  <p>
                    2. Selecione sua aplicação, vá em **Bot** e clique em
                    **Reset Token** (ou Copy Token) para copiar o código.
                  </p>
                  <p>
                    3. No menu lateral ESQUERDO deste editor do AI Studio,
                    clique no ícone de engrenagem (**Settings/Configurações**).
                  </p>
                  <p>
                    4. Vá na seção **Secrets** e adicione ou atualize a chave{" "}
                    <code className="bg-[#16171d] px-1.5 py-0.5 rounded text-[#e2e8f0] font-mono border border-[#ffffff10]">
                      DISCORD_BOT_TOKEN
                    </code>{" "}
                    com o seu token copiado.
                  </p>
                  <p className="bg-[#f59e0b15] text-[#f59e0b] p-3 rounded border border-[#f59e0b30] text-xs">
                    ⚠️ **Nota:** Após salvar a Secret, a aplicação reinicia
                    sozinha. Volte aqui e clique em "Ligar Bot" para ativar a
                    conexão.
                  </p>
                </div>
              </div>

              <div className="pt-4 border-t border-[#2d2f39]">
                <div className="flex justify-between items-center bg-[#ef444405] p-5 rounded-lg border border-[#ef444410]">
                  <div>
                    <p className="text-sm font-bold text-[#e2e8f0]">
                      Sincronizar Dashboard
                    </p>
                    <p className="text-[11px] text-[#94a3b8] mt-1">
                      Força a atualização dos dados do bot e servidores.
                    </p>
                  </div>
                  <button
                    onClick={fetchStatus}
                    className="px-5 py-2 bg-transparent border border-[#ffffff10] hover:bg-[#ffffff05] text-[#e2e8f0] rounded text-xs font-bold transition-all uppercase tracking-wider h-max"
                  >
                    Recarregar Status
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
