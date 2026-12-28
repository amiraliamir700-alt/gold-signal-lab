
const $ = id => document.getElementById(id);

const state = {
  price: null,
  balance: 100,
  initial: 100,
  open: null,
  trades: [],
  m1: [],
  lastMinute: null,
  lastSignal: "",
  lastTick: 0,
  lastHemaColor: 0,
  armedDir: null,
  settings: {
    sl: 20,
    tp: 60,
    lot: 0.01,
    value: 1
  }
};

const PIP = 0.10;

const fmt = n => Number(n).toFixed(2);
const dirText = d => d === "LONG" ? "خرید" : "فروش";

function setText(id, value) {
  if ($(id)) $(id).textContent = value;
}

function setClass(id, value) {
  if ($(id)) $(id).className = value;
}

function load() {
  try {
    const x = JSON.parse(localStorage.getItem("gslab") || "{}");

    if (x.balance != null) state.balance = x.balance;
    if (x.trades) state.trades = x.trades;
    if (x.open) state.open = x.open;
    if (x.settings) {
      state.settings = { ...state.settings, ...x.settings };
    }
  } catch (e) {
    console.error("Load error:", e);
  }

  ["sl", "tp", "lot", "value"].forEach(k => {
    if ($(k)) $(k).value = state.settings[k];
  });

  render();
}

function save() {
  state.settings = {
    sl: +$("sl").value,
    tp: +$("tp").value,
    lot: +$("lot").value,
    value: +$("value").value
  };

  persist();
}

function persist() {
  localStorage.setItem("gslab", JSON.stringify({
    balance: state.balance,
    trades: state.trades,
    open: state.open,
    settings: state.settings
  }));
}

function render() {
  setText("price", state.price ? fmt(state.price) : "—");
  setText("balance", "$" + fmt(state.balance));

  setText(
    "openTrade",
    state.open ? dirText(state.open.dir) : "—"
  );

  setText(
    "openMeta",
    state.open
      ? `ورود ${fmt(state.open.entry)} · SL ${fmt(state.open.sl)} · TP ${fmt(state.open.tp)}`
      : "فقط شبیه‌سازی"
  );

  const closed = state.trades.filter(t => t.exit != null);
  const wins = closed.filter(t => t.pnl > 0).length;

  setText(
    "winrate",
    closed.length
      ? Math.round(wins / closed.length * 100) + "%"
      : "—"
  );

  setText("counts", `${closed.length} بسته · ${wins} برد`);

  const total = closed.reduce((a, t) => a + t.pnl, 0);

  setText(
    "summary",
    `${closed.length} معامله بسته | سود/زیان: $${fmt(total)}`
  );

  if ($("trades")) {
    $("trades").innerHTML =
      state.trades.slice().reverse().map(t => `
        <tr>
          <td>${new Date(t.time).toLocaleString("fa-IR")}</td>
          <td class="${t.dir === "LONG" ? "green" : "red"}">
            ${dirText(t.dir)}
          </td>
          <td>${fmt(t.entry)}</td>
          <td>${t.exit == null ? "باز" : fmt(t.exit)}</td>
          <td>${t.reason || "باز"}</td>
          <td class="${(t.pnl || 0) >= 0 ? "green" : "red"}">
            ${t.exit == null ? "—" : (t.pnl >= 0 ? "+" : "") + fmt(t.pnl)}
          </td>
        </tr>
      `).join("") ||
      '<tr><td colspan="6">بدون معامله</td></tr>';
  }
}

/* ==============================
   ساخت کندل‌های یک دقیقه‌ای
============================== */

function addMinute(price, ts) {
  const minute = Math.floor(ts / 60000) * 60000;

  let c = state.m1[state.m1.length - 1];

  if (!c || c.time !== minute) {

    // کندل قبلی بسته شده است
    if (c) onClosedMinute(c);

    c = {
      time: minute,
      o: price,
      h: price,
      l: price,
      c: price
    };

    state.m1.push(c);

    if (state.m1.length > 2000) {
      state.m1.shift();
    }

  } else {

    c.h = Math.max(c.h, price);
    c.l = Math.min(c.l, price);
    c.c = price;
  }

  checkExit(price);
}

/* ==============================
   RMA مطابق منطق Wilder
============================== */

function rma(values, length) {
  const out = [];
  let previous = null;
  let buffer = [];

  for (let i = 0; i < values.length; i++) {
    const v = values[i];

    if (v == null || !Number.isFinite(v)) {
      out[i] = null;
      continue;
    }

    if (previous == null) {
      buffer.push(v);

      if (buffer.length === length) {
        previous =
          buffer.reduce((a, b) => a + b, 0) / length;

        out[i] = previous;
      } else {
        out[i] = null;
      }

    } else {
      previous =
        (previous * (length - 1) + v) / length;

      out[i] = previous;
    }
  }

  return out;
}

/* ==============================
   ATR
============================== */

function atr(candles, length = 14) {
  const tr = [];

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const p = candles[i - 1];

    tr.push(
      i === 0
        ? c.h - c.l
        : Math.max(
            c.h - c.l,
            Math.abs(c.h - p.c),
            Math.abs(c.l - p.c)
          )
    );
  }

  return rma(tr, length);
}

/* ==============================
   ATR HEMA [SeerQuant]
   Alpha = 20
   Gamma = 20
   ATR = 14
   ATR Multiplier = 0.04
============================== */

function hema(candles) {
  const alpha = 2 / 21;
  const gamma = 2 / 21;

  const hs = [];
  const bs = [];
  const colors = [];

  const atrValues = atr(candles, 14);

  let previousColor = 0;

  for (let i = 0; i < candles.length; i++) {
    const src = (candles[i].h + candles[i].l) / 2;

    const previousH = i > 0 ? hs[i - 1] : 0;
    const previousB = i > 0 ? bs[i - 1] : src;

    hs[i] =
      (1 - alpha) * (previousH + previousB) +
      alpha * src;

    const oldB = i > 0 ? bs[i - 1] : 0;
    const oldH = i > 0 ? hs[i - 1] : 0;

    bs[i] =
      (1 - gamma) * oldB +
      gamma * (hs[i] - oldH);

    const previousValue = i > 0 ? hs[i - 1] : null;

    const change =
      previousValue == null
        ? null
        : hs[i] - previousValue;

    const threshold =
      atrValues[i] == null
        ? null
        : atrValues[i] * 0.04;

    let color;

    if (
      change != null &&
      threshold != null &&
      Math.abs(change) < threshold
    ) {
      color = previousColor;
    } else if (change == null) {
      color = -1;
    } else {
      color = change > 0 ? 1 : -1;
    }

    colors[i] = color;

    if (color !== 0) {
      previousColor = color;
    }
  }

  return {
    h: hs,
    color: colors,
    atr: atrValues
  };
}

/* ==============================
   Trend Reversal Probability
   AlgoAlpha

   SMA 5 / SMA 34
   RMA 20
   رنگ سبز: customRSI > 0
   رنگ قرمز: customRSI <= 0
============================== */

function algoAlpha(candles) {
  const midpoint = candles.map(
    c => (c.h + c.l) / 2
  );

  function sma(values, length) {
    const out = [];

    for (let i = 0; i < values.length; i++) {
      if (i < length - 1) {
        out[i] = null;
        continue;
      }

      const section = values.slice(
        i - length + 1,
        i + 1
      );

      out[i] =
        section.reduce((a, b) => a + b, 0) / length;
    }

    return out;
  }

  const shortSMA = sma(midpoint, 5);
  const longSMA = sma(midpoint, 34);

  const osc = midpoint.map((_, i) => {
    if (
      shortSMA[i] == null ||
      longSMA[i] == null
    ) return null;

    return shortSMA[i] - longSMA[i];
  });

  const changes = osc.map((v, i) => {
    if (
      i === 0 ||
      v == null ||
      osc[i - 1] == null
    ) return null;

    return v - osc[i - 1];
  });

  const rise = changes.map(v =>
    v == null ? null : Math.max(v, 0)
  );

  const fall = changes.map(v =>
    v == null ? null : Math.max(-v, 0)
  );

  const averageRise = rma(rise, 20);
  const averageFall = rma(fall, 20);

  const values = [];
  const colors = [];

  for (let i = 0; i < candles.length; i++) {
    if (
      averageRise[i] == null ||
      averageFall[i] == null
    ) {
      values[i] = null;
      colors[i] = 0;
      continue;
    }

    let customRSI;

    if (averageFall[i] === 0) {
      customRSI = 100;
    } else if (averageRise[i] === 0) {
      customRSI = 0;
    } else {
      customRSI =
        100 -
        100 / (
          1 + averageRise[i] / averageFall[i]
        );
    }

    customRSI -= 50;

    values[i] = customRSI;

    // رنگ واقعی جهت میله‌های اندیکاتور
    colors[i] = customRSI > 0 ? 1 : -1;
  }

  return {
    values,
    colors
  };
}

/* ==============================
   بررسی کندل بسته‌شده
============================== */

function onClosedMinute(candle) {
  const candles = state.m1.filter(
    x => x.time <= candle.time
  );

  if (candles.length < 55) {
    setText("algo", "در انتظار داده کافی");
    setText("m1hema", "در انتظار داده کافی");
    setText("signal", "در انتظار داده کافی");
    return;
  }

  const h = hema(candles);
  const a = algoAlpha(candles);

  const i = candles.length - 1;

  const hemaColor = h.color[i] || 0;
  const algoColor = a.colors[i] || 0;

  /* نمایش وضعیت اندیکاتور اول */

  setText(
    "m1hema",
    hemaColor === 1
      ? "سبز"
      : hemaColor === -1
        ? "قرمز"
        : "خنثی"
  );

  setClass(
    "m1hema",
    "pill " +
    (hemaColor === 1
      ? "green"
      : hemaColor === -1
        ? "red"
        : "")
  );

  /* نمایش وضعیت اندیکاتور دوم */

  setText(
    "algo",
    algoColor === 1
      ? "سبز"
      : algoColor === -1
        ? "قرمز"
        : "در انتظار داده"
  );

  setClass(
    "algo",
    "pill " +
    (algoColor === 1
      ? "green"
      : algoColor === -1
        ? "red"
        : "")
  );

  /* 
     ابتدا HEMA تغییر رنگ می‌دهد.
     سپس منتظر هم‌رنگ شدن AlgoAlpha می‌مانیم.
  */

  const previous = state.lastHemaColor;

  if (
    hemaColor !== 0 &&
    previous !== 0 &&
    hemaColor !== previous
  ) {
    state.armedDir =
      hemaColor === 1 ? "LONG" : "SHORT";

    state.lastSignal = "";
  }

  if (hemaColor !== 0) {
    state.lastHemaColor = hemaColor;
  }

  if (!state.armedDir) return;
  if (state.open) return;

  const matching =
    (state.armedDir === "LONG" &&
      hemaColor === 1 &&
      algoColor === 1) ||
    (state.armedDir === "SHORT" &&
      hemaColor === -1 &&
      algoColor === -1);

  if (!matching) {
    setText("signal", "منتظر تأیید اندیکاتور دوم");
    return;
  }

  const direction = state.armedDir;

  openTrade(direction, candle.c);

  state.lastSignal = direction;
  state.armedDir = null;

  setText(
    "signal",
    dirText(direction) + " · " + fmt(candle.c)
  );

  setClass(
    "signal",
    "pill " +
    (direction === "LONG" ? "green" : "red")
  );
}

/* ==============================
   باز کردن معامله دمو
============================== */

function openTrade(dir, price) {
  const slDistance = state.settings.sl * PIP;
  const tpDistance = state.settings.tp * PIP;

  const trade = {
    dir,
    entry: price,

    sl:
      dir === "LONG"
        ? price - slDistance
        : price + slDistance,

    tp:
      dir === "LONG"
        ? price + tpDistance
        : price - tpDistance,

    time: Date.now()
  };

  state.open = trade;

  state.trades.push({
    ...trade,
    exit: null,
    pnl: null,
    reason: "باز"
  });

  persist();
  render();
}

/* ==============================
   بررسی حد ضرر و حد سود
============================== */

function checkExit(price) {
  if (!state.open) return;

  const trade = state.open;

  const hitSL =
    trade.dir === "LONG"
      ? price <= trade.sl
      : price >= trade.sl;

  const hitTP =
    trade.dir === "LONG"
      ? price >= trade.tp
      : price <= trade.tp;

  if (!hitSL && !hitTP) return;

  const won = hitTP;

  const exit = won ? trade.tp : trade.sl;

  const distance = Math.abs(exit - trade.entry);

  // برآورد ساده سود و زیان دمو
  const pnl =
    (won ? 1 : -1) *
    distance *
    state.settings.value;

  const record = state.trades.findLast
    ? state.trades.findLast(t => t.exit == null)
    : [...state.trades].reverse().find(t => t.exit == null);

  if (record) {
    record.exit = exit;
    record.pnl = pnl;
    record.reason = won ? "TP" : "SL";
  }

  state.balance += pnl;
  state.open = null;

  persist();
  render();
}

/* ==============================
   دریافت قیمت XAUUSD
============================== */

async function poll() {
  try {
    const response = await fetch(
      "https://api.biquote.io/api/XAUUSD",
      { cache: "no-store" }
    );

    if (!response.ok) {
      throw new Error("HTTP " + response.status);
    }

    const data = await response.json();

    const price = +(
      data.mid ??
      data.price ??
      data.last ??
      data.bid
    );

    if (!Number.isFinite(price)) {
      throw new Error("قیمت نامعتبر");
    }

    state.price = price;
    state.lastTick = Date.now();

    setText(
      "feed",
      "فید عمومی · " +
      new Date().toLocaleTimeString("fa-IR")
    );

    if ($("connection")) {
      $("connection").innerHTML =
        '<span class="green">● متصل</span> — قیمت فید عمومی؛ نه قیمت بروکر شما.';
    }

    addMinute(price, Date.now());
    render();

  } catch (error) {
    setText("feed", "خطا در فید");

    setText(
      "connection",
      "اتصال برقرار نشد: " + error.message
    );
  }
}

/* ==============================
   دکمه‌ها
============================== */

if ($("save")) {
  $("save").onclick = () => {
    save();
    setText("connection", "تنظیمات ذخیره شد.");
  };
}

if ($("reset")) {
  $("reset").onclick = () => {
    if (
      confirm("حساب دمو و سابقه معاملات پاک شود؟")
    ) {
      state.balance = 100;
      state.open = null;
      state.trades = [];
      state.lastSignal = "";
      state.lastHemaColor = 0;
      state.armedDir = null;

      persist();
      render();
    }
  };
}

if ($("export")) {
  $("export").onclick = () => {
    const rows = [
      ["time", "direction", "entry", "exit", "reason", "pnl"],
      ...state.trades.map(t => [
        new Date(t.time).toISOString(),
        t.dir,
        t.entry,
        t.exit ?? "",
        t.reason ?? "",
        t.pnl ?? ""
      ])
    ];

    const csv = rows
      .map(row => row.join(","))
      .join("\n");

    const link = document.createElement("a");

    link.href = URL.createObjectURL(
      new Blob(["\ufeff" + csv], {
        type: "text/csv"
      })
    );

    link.download = "gold-signal-trades.csv";
    link.click();

    URL.revokeObjectURL(link.href);
  };
}

/* ==============================
   شروع برنامه
============================== */

load();

poll();

setInterval(poll, 2000);

if ("serviceWorker" in navigator) {
  navigator.serviceWorker
    .register("./sw.js")
    .catch(() => {});
}

/* ==============================
   نمودار TradingView
============================== */

const chartUrl =
  "https://www.tradingview.com/chart/?symbol=OANDA%3AXAUUSD";

if ($("openChart")) {
  $("openChart").onclick = () => {
    window.open(chartUrl, "_blank", "noopener");
  };
}

if ($("reloadChart")) {
  $("reloadChart").onclick = () => {
    const frame = $("tvFrame");
    if (frame) frame.src = frame.src;
  };
}
