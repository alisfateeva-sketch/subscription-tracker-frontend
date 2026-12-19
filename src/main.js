const STORAGE_KEY = "subscription_tracker_api_url";
const DEFAULT_API_URL = "http://localhost:8000";

const PALETTE = ["#6E2538", "#4D705B", "#A64B63", "#769883", "#B98B73", "#3D5A49", "#8E3B52", "#9EB3A6"];
const MONTHS_RU = ["Январь","Февраль","Март","Апрель","Май","Июнь","Июль","Август","Сентябрь","Октябрь","Ноябрь","Декабрь"];
const DAYS_RU = ["Пн","Вт","Ср","Чт","Пт","Сб","Вс"];

let apiBaseUrl = localStorage.getItem(STORAGE_KEY) || DEFAULT_API_URL;
let allSubscriptions = new Array();
let categories = new Array();
let selectedCategory = "Все";
let selectedImportance = "";
let calDate = new Date();
let lastSummary = null;

function normalizeUrl(raw) {
  return (raw || DEFAULT_API_URL).trim().replace(/\/+$/, "");
}

function fmtRub(val) {
  return new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 }).format(val) + " ₽";
}

function setStatus(ok, text) {
  const badge = document.getElementById("api-status");
  badge.className = "status-badge " + (ok ? "ok" : "err");
  badge.textContent = text;
}

function switchTab(tabName) {
  document.querySelectorAll(".view-section").forEach(s => s.classList.remove("active"));
  document.getElementById("tab-" + tabName).classList.add("active");
  document.querySelectorAll(".nav-btn").forEach(b => {
    b.classList.toggle("active", b.dataset.tab === tabName);
  });
  if (tabName === "expenses" && lastSummary) renderCharts(lastSummary);
}

async function loadAll() {
  try {
    const [catRes, subRes, sumRes] = await Promise.all([
      fetch(`${apiBaseUrl}/categories`),
      fetch(`${apiBaseUrl}/subscriptions`),
      fetch(`${apiBaseUrl}/analytics/summary`)
    ]);
    if (!catRes.ok || !subRes.ok || !sumRes.ok) throw new Error("Ошибка ответа сервера");

    categories = await catRes.json();
    allSubscriptions = await subRes.json();
    lastSummary = await sumRes.json();

    setStatus(true, `Подключено (${apiBaseUrl})`);
    renderCategories();
    renderSubscriptions();
    renderSummary(lastSummary);
    renderCalendars();
    renderCharts(lastSummary);
  } catch (err) {
    setStatus(false, "Нет связи с сервером (запустите бэкенд на порту 8000)");
    document.getElementById("subscriptions-list").innerHTML =
      `<div class="muted-small" style="text-align:center; padding:24px;">Не удалось подключиться к <strong>${apiBaseUrl}</strong>. Запустите бэкенд и нажмите «Подключить».</div>`;
  }
}

function renderCategories() {
  const bar = document.getElementById("category-bar");
  const allCats = ["Все", ...categories];
  bar.innerHTML = allCats.map(cat => {
    const isActive = cat === selectedCategory ? "active" : "";
    const canDelete = cat !== "Все" && cat !== "Другое";
    const delHtml = canDelete ? `<span class="del-cat" data-del-cat="${cat}">×</span>` : "";
    return `<button class="cat-pill ${isActive}" data-cat="${cat}">${cat}${delHtml}</button>`;
  }).join("") + `<button class="cat-pill cat-add-btn" id="add-cat-btn">+ Категория</button>`;

  document.getElementById("f-category").innerHTML = categories.map(c => `<option value="${c}">${c}</option>`).join("");

  bar.querySelectorAll("[data-cat]").forEach(btn => {
    btn.addEventListener("click", () => {
      selectedCategory = btn.dataset.cat;
      renderCategories();
      renderSubscriptions();
    });
  });

  bar.querySelectorAll("[data-del-cat]").forEach(span => {
    span.addEventListener("click", async (e) => {
      e.stopPropagation();
      const name = span.dataset.delCat;
      if (!confirm(`Удалить категорию «${name}»?`)) return;
      await fetch(`${apiBaseUrl}/categories/${encodeURIComponent(name)}`, { method: "DELETE" });
      if (selectedCategory === name) selectedCategory = "Все";
      await loadAll();
    });
  });

  document.getElementById("add-cat-btn").addEventListener("click", async () => {
    const name = prompt("Введите название новой категории:");
    if (!name || !name.trim()) return;
    const res = await fetch(`${apiBaseUrl}/categories`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name.trim() })
    });
    if (!res.ok) {
      const err = await res.json();
      alert(err.detail || "Ошибка при добавлении категории");
      return;
    }
    await loadAll();
  });
}
function renderSubscriptions() {
  let filtered = [...allSubscriptions];
  if (selectedCategory !== "Все") {
    filtered = filtered.filter(s => s.category.toLowerCase() === selectedCategory.toLowerCase());
  }
  if (selectedImportance) {
    filtered = filtered.filter(s => s.importance === selectedImportance);
  }

  document.getElementById("list-counter").textContent = `${filtered.length} шт.`;
  const box = document.getElementById("subscriptions-list");

  if (!filtered.length) {
    box.innerHTML = `<div class="muted-small" style="text-align:center; padding:24px;">В этой категории пока нет подписок</div>`;
    return;
  }

  const cycleMap = { weekly: "в неделю", biweekly: "в 2 недели", monthly: "в месяц", yearly: "в год" };

  box.innerHTML = filtered.map(sub => {
    const impBadge = sub.importance === "essential"
      ? `<span class="badge badge-essential">Обязательная</span>`
      : `<span class="badge badge-optional">Дополнительная</span>`;
    const cycleText = cycleMap[sub.billing_cycle] || "в месяц";
    return `
      <div class="sub-item">
        <div class="sub-main">
          <h4>
            <span>${sub.name}</span>
            <span class="badge badge-cat">${sub.category}</span>
            ${impBadge}
          </h4>
          <div class="sub-meta">Следующее списание: <strong>${sub.next_billing_date}</strong> (${cycleText})</div>
        </div>
        <div class="sub-right">
          <div class="sub-price">${fmtRub(sub.price)}</div>
          <div class="sub-actions">
            <button class="mini-btn renew" data-renew="${sub.id}">Оплачено +</button>
            <button class="mini-btn" data-price="${sub.id}" data-old="${sub.price}">Цена</button>
            <button class="mini-btn danger" data-del="${sub.id}">Удалить</button>
          </div>
        </div>
      </div>`;
  }).join("");

  box.querySelectorAll("[data-renew]").forEach(b => b.addEventListener("click", async () => {
    await fetch(`${apiBaseUrl}/subscriptions/${b.dataset.renew}/renew`, { method: "POST" });
    await loadAll();
  }));

  box.querySelectorAll("[data-price]").forEach(b => b.addEventListener("click", async () => {
    const val = prompt("Введите новую стоимость подписки (₽):", b.dataset.old);
    const num = parseFloat(val);
    if (!val || isNaN(num) || num <= 0) return;
    await fetch(`${apiBaseUrl}/subscriptions/${b.dataset.price}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ price: num })
    });
    await loadAll();
  }));

  box.querySelectorAll("[data-del]").forEach(b => b.addEventListener("click", async () => {
    if (!confirm("Удалить эту подписку?")) return;
    await fetch(`${apiBaseUrl}/subscriptions/${b.dataset.del}`, { method: "DELETE" });
    await loadAll();
  }));
}

function renderSummary(sum) {
  document.getElementById("kpi-month").textContent = fmtRub(sum.monthly_total);
  document.getElementById("kpi-year").textContent = fmtRub(sum.yearly_total);
  document.getElementById("kpi-essential").textContent = fmtRub(sum.essential_monthly);
  document.getElementById("kpi-optional").textContent = fmtRub(sum.optional_monthly);

  const entries = Object.entries(sum.by_category).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((acc, [, v]) => acc + v, 0);
  const barEl = document.getElementById("category-stacked-bar");
  const legEl = document.getElementById("category-bar-legend");

  if (!total) {
    barEl.innerHTML = "";
    legEl.innerHTML = "Нет данных";
  } else {
    barEl.innerHTML = entries.map(([cat, val], idx) => `<div style="width:${(val / total) * 100}%; background:${PALETTE[idx % PALETTE.length]}"></div>`).join("");
    legEl.innerHTML = entries.map(([cat, val], idx) => `<div class="legend-item"><span class="legend-swatch" style="background:${PALETTE[idx % PALETTE.length]}"></span><span>${cat}: ${fmtRub(val)}</span></div>`).join("");
  }

  const upEl = document.getElementById("upcoming-list");
  upEl.innerHTML = !sum.upcoming_within_7_days.length
    ? "В ближайшие 7 дней списаний нет."
    : sum.upcoming_within_7_days.map(s => `<div style="display:flex; justify-content:space-between; padding:4px 0;"><span><strong>${s.name}</strong> (${s.next_billing_date})</span><span style="color:var(--wine); font-weight:700;">${fmtRub(s.price)}</span></div>`).join("");
}
function changeMonth(delta) {
  calDate = new Date(calDate.getFullYear(), calDate.getMonth() + delta, 1);
  renderCalendars();
}

function renderCalendars() {
  const year = calDate.getFullYear(), month = calDate.getMonth();
  const title = `${MONTHS_RU[month]} ${year}`;
  document.getElementById("mini-cal-title").textContent = title;
  document.getElementById("big-cal-title").textContent = title;

  let startOffset = new Date(year, month, 1).getDay() - 1;
  if (startOffset < 0) startOffset = 6;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayStr = new Date().toISOString().slice(0, 10);

  const byDay = {};
  allSubscriptions.forEach(s => {
    const [y, m, d] = s.next_billing_date.split("-").map(Number);
    if (y === year && m === month + 1) {
      if (!byDay[d]) byDay[d] = new Array();
      byDay[d].push(s);
    }
  });

  let miniHtml = DAYS_RU.map(d => `<div class="cal-dow">${d}</div>`).join("");
  for (let i = 0; i < startOffset; i++) miniHtml += `<div class="cal-day empty"></div>`;
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const subs = byDay[d] || new Array();
    const cls = ["cal-day", iso === todayStr ? "today" : "", subs.length ? "has-sub" : ""].join(" ");
    miniHtml += `<div class="${cls}">${d}<div class="cal-dots">${subs.map(() => `<span class="cal-dot"></span>`).join("")}</div></div>`;
  }
  document.getElementById("mini-cal-grid").innerHTML = miniHtml;

  let bigHtml = DAYS_RU.map(d => `<div class="cal-dow" style="text-align:center;">${d}</div>`).join("");
  for (let i = 0; i < startOffset; i++) bigHtml += `<div class="big-cal-cell empty"></div>`;
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const subs = byDay[d] || new Array();
    const cls = ["big-cal-cell", iso === todayStr ? "today" : ""].join(" ");
    bigHtml += `<div class="${cls}"><div class="big-cal-num">${d}</div>${subs.map(s => `<div class="big-cal-chip ${s.importance === 'essential' ? 'essential' : ''}">${s.name} · ${fmtRub(s.price)}</div>`).join("")}</div>`;
  }
  document.getElementById("big-cal-grid").innerHTML = bigHtml;
}

function renderCharts(sum) {
  const c1 = document.getElementById("chart-categories"), ctx1 = c1.getContext("2d");
  ctx1.clearRect(0, 0, c1.width, c1.height);
  const entries = Object.entries(sum.by_category).sort((a, b) => b[1] - a[1]);
  if (entries.length) {
    const maxVal = Math.max(...entries.map(e => e[1]), 1), chartH = c1.height - 65;
    const barW = Math.min(46, (c1.width - 60) / entries.length - 14);
    entries.forEach(([cat, val], i) => {
      const h = (val / maxVal) * chartH, x = 40 + i * ((c1.width - 60) / entries.length) + 8, y = 20 + chartH - h;
      ctx1.fillStyle = PALETTE[i % PALETTE.length]; ctx1.fillRect(x, y, barW, h);
      ctx1.fillStyle = "#2B2420"; ctx1.font = "bold 11px sans-serif"; ctx1.fillText(Math.round(val) + "₽", x, y - 5);
      ctx1.fillStyle = "#786D65"; ctx1.font = "11px sans-serif"; ctx1.fillText(cat.slice(0, 9), x, c1.height - 20);
    });
  }

  const c2 = document.getElementById("chart-importance"), ctx2 = c2.getContext("2d");
  ctx2.clearRect(0, 0, c2.width, c2.height);
  const ess = sum.essential_monthly, opt = sum.optional_monthly, tot = ess + opt;
  if (tot > 0) {
    const essAngle = (ess / tot) * Math.PI * 2;
    ctx2.beginPath(); ctx2.moveTo(140, 135); ctx2.arc(140, 135, 85, -Math.PI / 2, -Math.PI / 2 + essAngle); ctx2.fillStyle = "#4D705B"; ctx2.fill();
    ctx2.beginPath(); ctx2.moveTo(140, 135); ctx2.arc(140, 135, 85, -Math.PI / 2 + essAngle, -Math.PI / 2 + Math.PI * 2); ctx2.fillStyle = "#6E2538"; ctx2.fill();
    ctx2.beginPath(); ctx2.arc(140, 135, 48, 0, Math.PI * 2); ctx2.fillStyle = "#FFFFFF"; ctx2.fill();
    ctx2.fillStyle = "#2B2420"; ctx2.font = "bold 14px sans-serif"; ctx2.fillText("Обязательные:", 260, 105);
    ctx2.fillStyle = "#4D705B"; ctx2.fillText(`${fmtRub(ess)} (${Math.round((ess / tot) * 100)}%)`, 260, 125);
    ctx2.fillStyle = "#2B2420"; ctx2.fillText("Дополнительные:", 260, 165);
    ctx2.fillStyle = "#6E2538"; ctx2.fillText(`${fmtRub(opt)} (${Math.round((opt / tot) * 100)}%)`, 260, 185);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const urlInput = document.getElementById("api-url-input");
  urlInput.value = apiBaseUrl;

  document.getElementById("save-api-btn").addEventListener("click", () => {
    apiBaseUrl = normalizeUrl(urlInput.value);
    urlInput.value = apiBaseUrl;
    localStorage.setItem(STORAGE_KEY, apiBaseUrl);
    loadAll();
  });

  document.querySelectorAll(".nav-btn").forEach(b => b.addEventListener("click", () => switchTab(b.dataset.tab)));
  document.getElementById("expand-cal-btn").addEventListener("click", () => switchTab("calendar"));
  document.getElementById("goto-charts-btn").addEventListener("click", () => switchTab("expenses"));

  document.querySelectorAll(".imp-btn").forEach(b => b.addEventListener("click", () => {
    selectedImportance = b.dataset.imp;
    document.querySelectorAll(".imp-btn").forEach(x => x.classList.remove("active"));
    b.classList.add("active");
    renderSubscriptions();
  }));

  document.getElementById("prev-month-mini").addEventListener("click", () => changeMonth(-1));
  document.getElementById("next-month-mini").addEventListener("click", () => changeMonth(1));
  document.getElementById("prev-month-big").addEventListener("click", () => changeMonth(-1));
  document.getElementById("next-month-big").addEventListener("click", () => changeMonth(1));

  const modal = document.getElementById("sub-modal");
  document.getElementById("open-modal-btn").addEventListener("click", () => {
    document.getElementById("f-date").value = new Date().toISOString().slice(0, 10);
    modal.classList.add("open");
  });
  document.getElementById("close-modal-btn").addEventListener("click", () => modal.classList.remove("open"));

  document.getElementById("sub-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    await fetch(`${apiBaseUrl}/subscriptions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: document.getElementById("f-name").value,
        category: document.getElementById("f-category").value,
        price: parseFloat(document.getElementById("f-price").value),
        billing_cycle: document.getElementById("f-cycle").value,
        importance: document.getElementById("f-importance").value,
        next_billing_date: document.getElementById("f-date").value
      })
    });
    e.target.reset();
    modal.classList.remove("open");
    await loadAll();
  });

  loadAll();
});
