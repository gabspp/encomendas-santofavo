import { useState, useRef, useEffect } from "react";
import { Clock, Share2, Loader2, Printer, Check } from "lucide-react";
import { toPng } from "html-to-image";
import { supabase } from "@/lib/supabase";
import { gerarZplPedido, gerarZplEntrega } from "@/lib/zpl/etiqueta-pedido";
import { gerarZplEntregaImagem } from "@/lib/zpl/etiqueta-entrega-imagem";
import type { ParsedOrder, ProductItem, OrderStatus } from "@/types";
import { formatBrDateWithDay, extractHorario, stripHorario, extractCaixasStr, stripCaixas } from "@/utils/notion";
import { useAuth } from "@/contexts/AuthContext";

// Etiqueta em imagem (logo/marca, gerarZplEntregaImagem) só tem desenho pro
// rolo de 60×40 — acabou em 02/12/2026, voltou pro 50×30, que ela não cobre.
// Enquanto isso, força a versão em texto (já tem os dois tamanhos prontos em
// etiqueta-pedido.ts) sem nem tentar a de imagem. Trocar para `true` quando o
// rolo de 60×40 voltar.
const ETIQUETA_IMAGEM_DISPONIVEL = false;

// ── Status ───────────────────────────────────────────────────────────────────

const STATUS_OPTIONS: OrderStatus[] = ["Em aberto", "Confirmado", "Pronto", "Entregue"];

const STATUS_STYLES: Record<string, string> = {
  "Em aberto": "bg-gray-100 text-gray-500",
  "Confirmado": "bg-blue-100 text-blue-700",
  "Pronto":     "bg-green-100 text-green-700",
  "Entregue":   "bg-gray-200 text-gray-400",
};

interface StatusDropdownProps {
  orderId: string;
  current: OrderStatus;
  onStatusChange: (orderId: string, status: OrderStatus) => Promise<void>;
}

function StatusDropdown({ orderId, current, onStatusChange }: StatusDropdownProps) {
  const { role } = useAuth();
  const isAdmin = role === "admin";
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Fecha ao clicar fora
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  async function handleSelect(status: OrderStatus) {
    if (status === current) { setOpen(false); return; }
    setSaving(true);
    setOpen(false);
    try {
      await onStatusChange(orderId, status);
    } catch {
      // erro já tratado no hook (rollback)
    } finally {
      setSaving(false);
    }
  }

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        disabled={saving || !isAdmin}
        className={`text-xs font-medium px-2 py-0.5 rounded-full transition-opacity ${isAdmin ? "cursor-pointer hover:opacity-80" : "cursor-default"}
          ${STATUS_STYLES[current] ?? "bg-gray-100 text-gray-500"}
          ${saving ? "opacity-50 cursor-wait" : ""}`}
      >
        {current || "—"}
      </button>

      {open && (
        <div className="absolute right-0 mt-1 z-50 bg-white border border-gray-200 rounded-lg shadow-lg py-1 min-w-32">
          {STATUS_OPTIONS.map((s) => (
            <button
              key={s}
              onClick={() => handleSelect(s)}
              className={`w-full text-left text-xs px-3 py-1.5 hover:bg-gray-50 transition-colors
                ${s === current ? "font-semibold" : "font-normal"}`}
            >
              <span className={`inline-block px-1.5 py-0.5 rounded-full ${STATUS_STYLES[s]}`}>
                {s}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Entrega ───────────────────────────────────────────────────────────────────

const ENTREGA_OPTIONS = [
  "Entrega 26",
  "Retirada 26",
  "Entrega 248",
  "Retirada 248",
] as const;

type EntregaOption = typeof ENTREGA_OPTIONS[number];

interface EntregaDropdownProps {
  orderId: string;
  current: string;
  onEntregaChange: (orderId: string, entrega: string) => Promise<void>;
}

function EntregaDropdown({ orderId, current, onEntregaChange }: EntregaDropdownProps) {
  const { role } = useAuth();
  const isAdmin = role === "admin";
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  async function handleSelect(entrega: EntregaOption) {
    if (entrega === current) { setOpen(false); return; }
    setSaving(true);
    setOpen(false);
    try {
      await onEntregaChange(orderId, entrega);
    } catch {
      // rollback feito no hook
    } finally {
      setSaving(false);
    }
  }

  // Extrai tipo e loja para exibição
  const isEnt = current.startsWith("Entrega");
  const lojaNum = current.includes("248") ? "248" : current.includes("26") ? "26" : "";
  const lojaClass = lojaNum === "248" ? "text-brand-brown" : "text-brand-yellow";

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        disabled={saving || !isAdmin}
        className={`text-sm font-semibold text-gray-800 text-right transition-opacity ${isAdmin ? "hover:opacity-70 cursor-pointer" : "cursor-default"}
          ${saving ? "opacity-50 cursor-wait" : ""}`}
      >
        {isEnt ? "Entrega" : "Retirada"}
        {lojaNum && <span className={`font-normal ml-1 ${lojaClass}`}>{lojaNum}</span>}
      </button>

      {open && (
        <div className="absolute right-0 mt-1 z-50 bg-white border border-gray-200 rounded-lg shadow-lg py-1 min-w-36">
          {ENTREGA_OPTIONS.map((opt) => {
            const optLoja = opt.includes("248") ? "248" : "26";
            const optLojaClass = optLoja === "248" ? "text-brand-brown font-bold" : "text-brand-yellow font-bold";
            return (
              <button
                key={opt}
                onClick={() => handleSelect(opt)}
                className={`w-full text-left text-xs px-3 py-1.5 hover:bg-gray-50 transition-colors
                  ${opt === current ? "font-semibold bg-gray-50" : "font-normal"}`}
              >
                {opt.startsWith("Entrega") ? "Entrega" : "Retirada"}{" "}
                <span className={optLojaClass}>{optLoja}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── DateCell ──────────────────────────────────────────────────────────────────

interface DateCellProps {
  label: string;
  isoDate: string; // "YYYY-MM-DD" or ""
  orderId: string;
  field: "producao" | "entrega";
  onDateChange: (orderId: string, field: "producao" | "entrega", date: string) => Promise<void>;
}

function DateCell({ label, isoDate, orderId, field, onDateChange }: DateCellProps) {
  const { role } = useAuth();
  const isAdmin = role === "admin";
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Focus input when editing starts
  useEffect(() => {
    if (editing) inputRef.current?.showPicker?.();
  }, [editing]);

  async function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const newDate = e.target.value; // "" or "YYYY-MM-DD"
    setEditing(false);
    if (newDate === isoDate) return;
    setSaving(true);
    try {
      await onDateChange(orderId, field, newDate);
    } catch {
      // rollback feito no hook
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="px-4 py-2 relative">
      <p className="text-gray-400 mb-0.5">{label}</p>
      {editing ? (
        <input
          ref={inputRef}
          type="date"
          defaultValue={isoDate}
          onChange={handleChange}
          onBlur={() => setEditing(false)}
          className="text-xs font-medium text-gray-700 border-b border-gray-300 bg-transparent outline-none w-full cursor-pointer"
          autoFocus
        />
      ) : (
        <button
          onClick={() => { if (isAdmin) setEditing(true); }}
          disabled={saving || !isAdmin}
          className={`text-left font-medium text-gray-700 w-full transition-colors ${isAdmin ? "hover:text-brand-brown cursor-pointer" : "cursor-default"}
            ${saving ? "opacity-50 cursor-wait" : ""}`}
        >
          {formatBrDateWithDay(isoDate) || "—"}
        </button>
      )}
    </div>
  );
}

// ── Categoria (derivada do ícone do Notion) ──────────────────────────────────

interface CategoryDef { label: string; className: string }

const CATEGORY_MAP: Record<string, CategoryDef> = {
  "✔️": { label: "Pronto",       className: "bg-green-100 text-green-700" },
  "‼️": { label: "Atenção",      className: "bg-red-100 text-red-700" },
  "🎂": { label: "Bolo",         className: "bg-pink-100 text-pink-700" },
  "🐰": { label: "Páscoa",       className: "bg-yellow-100 text-yellow-800" },
  "🎅": { label: "Natal",        className: "bg-red-100 text-red-700" },
  "✡️": { label: "Rosh Hashaná", className: "bg-amber-100 text-amber-700" },
};

// Fundo dos itens de bolo pelo tipo — evita confundir bolo PDM com Choco
function boloItemClass(short: string): string {
  if (short.startsWith("PDM")) return "bg-yellow-300 text-yellow-900";
  if (short.startsWith("Choco")) return "bg-[#6b3f22] text-white";
  return "";
}


// ── Produtos: agrupamento e abreviação ───────────────────────────────────────

interface ShortItem { short: string; qty: number }

function stripLeadingNonAlpha(str: string): string {
  return str.replace(/^[^A-Za-zÀ-ÖØ-öø-ÿ]+/, "").trim();
}

function pdmFlavor(name: string): string {
  // "🟥 PDM CAR" → "Car" | "PDM Avulso" → "Avulso" | "PDM DL Sem" → "DL Sem"
  const match = name.match(/PDM\s+(.+)/);
  if (!match) return name;
  const flavor = match[1];
  // Title-case apenas palavras de 1 token (siglas ficam como estão se tiverem 2+ letras maiúsculas seguidas)
  return flavor
    .split(" ")
    .map((w) =>
      /^[A-ZÁÉÍÓÚ]{2,}$/.test(w)
        ? w.charAt(0) + w.slice(1).toLowerCase()
        : w
    )
    .join(" ");
}

function categorizeProducts(products: ProductItem[]): {
  pdm: ShortItem[];
  bolos: ShortItem[];
  caixas: ShortItem[];
  outros: ShortItem[];
  pdmTotal: number;
} {
  const pdm: ShortItem[] = [];
  const bolos: ShortItem[] = [];
  const caixas: ShortItem[] = [];
  const outros: ShortItem[] = [];
  let pdmTotal = 0;

  for (const item of products) {
    const name = item.name; // já vem trimado da API

    // "PDM Avulso" é a fórmula que soma todos os sabores — usamos como total, não exibimos
    if (name === "PDM Avulso") {
      pdmTotal = item.qty;
      continue;
    }

    if (name.startsWith("Bolo")) {
      // "Bolo PDM G" → "PDM G" | "Bolo de Mel Mini" → "Mel Mini"
      const short = name.replace(/^Bolo\s+(de\s+)?/i, "");
      bolos.push({ short, qty: item.qty });
    } else if (name.startsWith("Caixa ")) {
      caixas.push({ short: name, qty: item.qty });
    } else if (name.includes("PDM") && !name.includes("Ovo")) {
      pdm.push({ short: pdmFlavor(name), qty: item.qty });
    } else {
      outros.push({ short: stripLeadingNonAlpha(name), qty: item.qty });
    }
  }

  return { pdm, bolos, caixas, outros, pdmTotal };
}

// ── Component ────────────────────────────────────────────────────────────────

interface OrderCardProps {
  order: ParsedOrder;
  onStatusChange: (orderId: string, status: OrderStatus) => Promise<void>;
  onEntregaChange: (orderId: string, entrega: string) => Promise<void>;
  onDateChange: (orderId: string, field: "producao" | "entrega", date: string) => Promise<void>;
}

export function OrderCard({ order, onStatusChange, onEntregaChange, onDateChange }: OrderCardProps) {
  const shareRef = useRef<HTMLDivElement>(null);
  const [sharing, setSharing] = useState(false);

  async function handleShare() {
    if (!shareRef.current || sharing) return;
    setSharing(true);
    try {
      const dataUrl = await toPng(shareRef.current, {
        backgroundColor: "#ffffff",
        filter: (node) => !(node instanceof Element && node.hasAttribute("data-share-exclude")),
      });
      const blob = await fetch(dataUrl).then((r) => r.blob());
      const fileName = `pedido-${order.cliente.replace(/\s+/g, "-")}-${order.dataEntrega}.png`;
      const file = new File([blob], fileName, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: `Pedido: ${order.cliente}` });
      } else {
        const link = document.createElement("a");
        link.href = dataUrl;
        link.download = fileName;
        link.click();
      }
    } catch {
      // usuário cancelou ou erro silencioso
    } finally {
      setSharing(false);
    }
  }

  const [printState, setPrintState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [printMenu, setPrintMenu] = useState(false);
  const printMenuRef = useRef<HTMLDivElement>(null);
  // O layout de entrega também cobre retirada ("Retirada na loja")
  const isRetirada = order.entrega.startsWith("Retirada");

  useEffect(() => {
    if (!printMenu) return;
    function fechar(e: MouseEvent) {
      if (!printMenuRef.current?.contains(e.target as Node)) setPrintMenu(false);
    }
    document.addEventListener("mousedown", fechar);
    return () => document.removeEventListener("mousedown", fechar);
  }, [printMenu]);

  // Etiquetas no layout da marca (imagem + texto da Zebra); se o desenho
  // falhar (fonte/logo não carregou), cai para a versão só em texto. Com
  // ETIQUETA_IMAGEM_DISPONIVEL = false (rolo 50×30 no momento), nem tenta a
  // de imagem — vai direto para a de texto, que já cobre os dois tamanhos.
  async function zplEtiqueta(tipo: "completa" | "entrega"): Promise<string> {
    if (!ETIQUETA_IMAGEM_DISPONIVEL) {
      return tipo === "entrega" ? gerarZplEntrega(order) : gerarZplPedido(order);
    }
    try {
      return await gerarZplEntregaImagem(order, tipo);
    } catch (err) {
      console.error("Etiqueta em imagem falhou, usando texto:", err);
      return tipo === "entrega" ? gerarZplEntrega(order) : gerarZplPedido(order);
    }
  }

  async function handlePrint(tipo: "completa" | "entrega") {
    setPrintMenu(false);
    if (printState === "sending") return;
    setPrintState("sending");
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch("/api/update", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token ?? ""}`,
        },
        body: JSON.stringify({
          action: "etiqueta",
          zpl: await zplEtiqueta(tipo),
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      setPrintState("sent");
    } catch (err) {
      console.error("Erro ao enviar etiqueta:", err);
      setPrintState("error");
    } finally {
      setTimeout(() => setPrintState("idle"), 2500);
    }
  }

  const category = CATEGORY_MAP[order.icon] ?? null;
  const hasPascoa = order.products.some(
    (p) => (p.name.includes("Ovo") || p.name.includes("Barra")) && p.qty > 0
  );
  const caixasStr = extractCaixasStr(order.observacao);
  const obsSansCaixas = stripCaixas(order.observacao);
  const horario = extractHorario(obsSansCaixas);
  const obsText = stripHorario(obsSansCaixas);

  // Parse caixas composition string → display rows (new orders only)
  const caixasDisplay = caixasStr
    ? caixasStr.split("|").flatMap((part) => {
        const m = part.match(/^(\d+)×(\d+)\(([^)]*)\)$/);
        if (!m) return [];
        const flavors = m[3].split(",").map((f) => {
          const [name, n] = f.split(":");
          return `${name}×${n}`;
        });
        return [{ qty: parseInt(m[1]), size: m[2], flavors }];
      })
    : null;

  const { pdm, bolos, caixas, outros, pdmTotal } = categorizeProducts(order.products);
  const groups = [
    { label: "PDM",    items: pdm },
    { label: "Bolos",  items: bolos },
    { label: "Outros", items: outros },
  ].filter((g) => g.items.length > 0);

  return (
    <div ref={shareRef} className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden flex flex-col">

      {/* ── Header ─────────────────────────────────────────────────────── */}
      <div className="flex items-start gap-3 p-4 pb-3">

        {/* Ícone (emoji do Notion, sobreposto por 🥚 se for pedido de Páscoa) */}
        <div className="w-11 h-11 rounded-full bg-gray-50 border border-gray-200 flex items-center justify-center text-xl shrink-0 select-none">
          {hasPascoa ? "🥚" : (order.icon || "🟢")}
        </div>

        {/* Nome + categoria */}
        <div className="flex-1 min-w-0 pt-0.5">
          <h3 className="font-bold text-gray-900 text-sm leading-tight break-words">
            {order.cliente || "—"}
          </h3>
          <div className="flex flex-wrap gap-1">
            {category && (
              <span className={`inline-block mt-1 text-xs font-medium px-2 py-0.5 rounded-full ${category.className}`}>
                {category.label}
              </span>
            )}
            {hasPascoa && (
              <span className="inline-block mt-1 text-xs font-medium px-2 py-0.5 rounded-full bg-yellow-100 text-yellow-800">
                Páscoa
              </span>
            )}
            {order.revenda && (
              <span className="inline-block mt-1 text-xs font-medium px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">
                Revenda
              </span>
            )}
          </div>
        </div>

        {/* Entrega/Retirada | Loja + Status */}
        <div className="shrink-0 text-right pt-0.5 flex flex-col items-end gap-1">
          <EntregaDropdown
            orderId={order.id}
            current={order.entrega}
            onEntregaChange={onEntregaChange}
          />
          <StatusDropdown
            orderId={order.id}
            current={order.status}
            onStatusChange={onStatusChange}
          />
          <div data-share-exclude className="flex items-center gap-2.5">
            <div ref={printMenuRef} className="relative flex">
            <button
              onClick={() => setPrintMenu((v) => !v)}
              disabled={printState === "sending"}
              title={
                printState === "sent" ? "Etiqueta enviada para a impressora"
                : printState === "error" ? "Erro ao enviar etiqueta"
                : "Imprimir etiqueta"
              }
              className={`transition-colors disabled:opacity-50 cursor-pointer ${
                printState === "sent" ? "text-green-600"
                : printState === "error" ? "text-red-500"
                : "text-gray-300 hover:text-gray-500"
              }`}
            >
              {printState === "sending" ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                : printState === "sent" ? <Check className="h-3.5 w-3.5" />
                : <Printer className="h-3.5 w-3.5" />}
            </button>
            {printMenu && (
              <div className="absolute right-0 top-5 z-20 w-44 bg-white border border-gray-200 rounded-lg shadow-lg py-1 text-left">
                <button
                  onClick={() => void handlePrint("completa")}
                  className="w-full px-3 py-2 text-xs text-gray-700 hover:bg-gray-50 text-left cursor-pointer"
                >
                  <span className="font-semibold block">Etiqueta completa</span>
                  <span className="text-gray-400">com produtos</span>
                </button>
                <button
                  onClick={() => void handlePrint("entrega")}
                  className="w-full px-3 py-2 text-xs text-gray-700 hover:bg-gray-50 text-left cursor-pointer"
                >
                  <span className="font-semibold block">Etiqueta de {isRetirada ? "retirada" : "entrega"}</span>
                  <span className="text-gray-400">{isRetirada ? "nome, data e telefone" : "nome, endereço e telefone"}</span>
                </button>
              </div>
            )}
            </div>
            <button
              onClick={handleShare}
              disabled={sharing}
              title="Compartilhar pedido"
              className="text-gray-300 hover:text-gray-500 transition-colors disabled:opacity-50 cursor-pointer"
            >
              {sharing
                ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                : <Share2 className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </div>

      {/* ── Datas ──────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 divide-x divide-gray-100 border-t border-gray-100 text-xs">
        <DateCell
          label="Produção"
          isoDate={order.dataProducao}
          orderId={order.id}
          field="producao"
          onDateChange={onDateChange}
        />
        <DateCell
          label="Entrega"
          isoDate={order.dataEntrega}
          orderId={order.id}
          field="entrega"
          onDateChange={onDateChange}
        />
      </div>

      {/* ── Horário de entrega ─────────────────────────────────────────── */}
      {horario && (
        <div className="border-t border-amber-100 bg-amber-50 px-4 py-1.5 flex items-center gap-1.5 text-xs text-amber-700">
          <Clock className="h-3 w-3 shrink-0" />
          <span className="font-semibold">{horario}</span>
        </div>
      )}

      {/* ── Caixas ─────────────────────────────────────────────────────── */}
      {caixas.length > 0 && (
        <div className="border-t border-gray-100 px-4 py-3">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
            Caixas
          </p>
          {caixasDisplay ? (
            <div className="text-xs space-y-1">
              {caixasDisplay.map((box, i) => (
                <p key={i} className="text-gray-700">
                  <span className="font-medium">{box.qty}× Caixa {box.size}</span>
                  <span className="text-gray-500"> · {box.flavors.join(" ")}</span>
                </p>
              ))}
            </div>
          ) : (
            <div className="text-xs">
              {caixas.map((c) => (
                <p key={c.short} className="text-gray-700">
                  {c.short}: <span className="font-medium">{c.qty}</span>
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Produtos ───────────────────────────────────────────────────── */}
      {order.products.length > 0 && (
        <div className="border-t border-gray-100 px-4 py-3">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
            Produtos
          </p>
          <div
            className="grid gap-x-4 gap-y-0 text-xs"
            style={{ gridTemplateColumns: `repeat(${groups.length}, minmax(0, 1fr))` }}
          >
            {groups.map((group) => (
              <div key={group.label}>
                <p className="font-semibold text-gray-600 mb-1">{group.label}</p>
                {group.items.map((item) => {
                  const boloClass = group.label === "Bolos" ? boloItemClass(item.short) : "";
                  return (
                    <p key={item.short} className="text-gray-700 leading-relaxed">
                      <span className={boloClass && `inline-block px-2 my-0.5 rounded-full ${boloClass}`}>
                        {item.short}: <span className="font-medium">{item.qty}</span>
                      </span>
                    </p>
                  );
                })}
              </div>
            ))}
          </div>
          {pdm.length > 0 && (
            <p className="mt-2 text-xs font-semibold text-gray-700 border-t border-gray-100 pt-2">
              Total PDM: {pdmTotal}
            </p>
          )}
        </div>
      )}

      {/* ── Observação ─────────────────────────────────────────────────── */}
      {obsText && (
        <div className="border-t border-orange-100 bg-orange-50 px-4 py-2 text-xs text-orange-800">
          <span className="font-semibold">Obs!</span> {obsText}
        </div>
      )}

      {/* ── Rodapé: telefone + endereço ────────────────────────────────── */}
      {(order.telefone || order.endereco) && (
        <div className="grid grid-cols-2 divide-x divide-gray-100 border-t border-gray-100 text-xs text-gray-500">
          <div className="px-4 py-2">{order.telefone || "—"}</div>
          <div className="px-4 py-2">{order.endereco || "—"}</div>
        </div>
      )}
    </div>
  );
}
