// US02 (today's food + stock) and US04 (opening hours + current status)
import { getStore, todayKey, catOf, CATEGORIES, rm, validateFeedback } from "./store.js";
import { CAFE } from "./firebase-config.js";
import { $, esc, timeLabel, backAtLabel, demoBanner, registerSW, setupInstall, getCart, setCart, cartCount, foodPic, toast } from "./ui.js";

demoBanner();
registerSW();
setupInstall($("#install-btn"));
$("#cafe-line").textContent = `${CAFE.name} · ${CAFE.location}`;

const STATUS = {
  open:   { cls: "status-open",   badge: "Open now",     title: "Cafe is open" },
  prayer: { cls: "status-prayer", badge: "Prayer break", title: "On prayer break" },
  closed: { cls: "status-closed", badge: "Closed",       title: "Cafe is closed now" }
};

function renderStatus(s) {
  const card = $("#status-card");
  const badge = $("#status-badge");
  card.className = "status-card";
  // A status only counts for the day it was set, so yesterday's status is never shown as live
  const setToday = s && s.updatedAt && todayKey(new Date(s.updatedAt)) === todayKey();
  if (!s || !STATUS[s.state] || !setToday) {
    // US04 AC3: no status set yet, show normal opening hours only
    card.classList.add("status-none");
    badge.hidden = true;
    $("#status-title").textContent = `Opening hours ${CAFE.hours}`;
    $("#status-meta").textContent = "Live status not set yet today";
    return;
  }
  const cfg = STATUS[s.state];
  card.classList.add(cfg.cls);
  badge.textContent = cfg.badge; badge.hidden = false;
  $("#status-title").textContent = s.state === "prayer" && s.backAt ? `Back at ${backAtLabel(s.backAt)}` : cfg.title;
  const upd = s.updatedAt ? ` · updated ${timeLabel(s.updatedAt)}` : "";
  $("#status-meta").textContent = `Opening hours ${CAFE.hours}${upd}`;
}

function stockLabel(stock) {
  if (stock <= 0) return `<span class="food-stock">0 left</span>`;
  return `<span class="food-stock ${stock <= 5 ? "low" : ""}">Available • ${stock} left</span>`;
}

let user = null, menu = [], openId = null, activeCat = null;

// Owner feedback 8 Dec: an icon per category; tap one to see only its food (less scrolling)
const CAT_ICONS = {
  daily: '<path d="M3 11h18a9 9 0 0 1-18 0z"/><path d="M8 7.5c0-1 1-1.2 1-2.3M12 7.5c0-1 1-1.2 1-2.3M16 7.5c0-1 1-1.2 1-2.3"/>',
  dessert: '<path d="M4 20h16v-7H4z"/><path d="M4 16.5c2 1 4 1 6 0s4-1 6 0 3 1 4 0"/><path d="M12 13V9.5"/><path d="M12 7c.9 0 1.4-.7 1.4-1.4C13.4 4.6 12 3 12 3s-1.4 1.6-1.4 2.6C10.6 6.3 11.1 7 12 7z"/>',
  drinks: '<path d="M6 8h12l-1.6 12H7.6z"/><path d="M12 8l2.2-5H17"/><path d="M6.6 12.5h10.8"/>',
  instant: '<rect x="4" y="7" width="16" height="13" rx="2"/><path d="M4 11.5h16"/><path d="M9 3.5l3 3.5 3-3.5"/>',
  bouquet: '<circle cx="12" cy="7" r="2.2"/><circle cx="8" cy="9" r="2"/><circle cx="16" cy="9" r="2"/><path d="M12 9.5V21"/><path d="M12 16c-2.5 0-4.5-1.6-4.5-3.6 2.2 0 4.5 1.3 4.5 3.6zM12 18.5c2.5 0 4.5-1.6 4.5-3.6-2.2 0-4.5 1.3-4.5 3.6z"/>',
};
const catIcon = (c) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${CAT_ICONS[c]}</svg>`;

function renderTabs(cats, counts) {
  const tabs = $("#cat-tabs");
  tabs.hidden = cats.length < 2;
  tabs.style.setProperty("--n", cats.length);
  tabs.innerHTML = cats.map((c) => `
    <button type="button" class="cat-tab ${c === activeCat ? "active" : ""}" role="tab" aria-selected="${c === activeCat}" data-cat="${c}">
      <span class="ct-icon">${catIcon(c)}</span>
      <span class="ct-name">${CATEGORIES[c]}</span>
      <span class="ct-count">${counts[c]}</span>
    </button>`).join("");
}

function renderMenu(items) {
  menu = items;
  if (openId) renderSheet();
  const list = $("#menu-list");
  if (!items.length) {
    // US02 AC4
    list.innerHTML = `
      <div class="empty">
        <div class="empty-plate" aria-hidden="true"></div>
        <p class="empty-title">Menu not updated yet today</p>
        <p class="empty-sub">The cafe staff will post today's food soon. Check back later.</p>
      </div>`;
    $("#menu-updated").textContent = "";
    $("#cat-tabs").hidden = true;
    return;
  }
  items.sort((a, b) => (b.stock > 0) - (a.stock > 0) || a.name.localeCompare(b.name));
  // Sprint 2 (owner feedback): food in categories, names only on the main page, photo on tap
  const counts = {}; items.forEach((it) => { counts[catOf(it)] = (counts[catOf(it)] || 0) + 1; });
  const cats = Object.keys(CATEGORIES).filter((c) => counts[c]);
  if (!cats.includes(activeCat)) activeCat = cats[0];
  renderTabs(cats, counts);
  list.innerHTML = [activeCat].map((cat) => {
    const group = items.filter((it) => catOf(it) === cat);
    if (!group.length) return "";
    return `
    <div class="cat-group">
      <h3 class="cat-title">${CATEGORIES[cat]}</h3>
      ${group.map((it) => `
      <button type="button" class="food-row ${it.stock <= 0 ? "sold" : ""}" data-id="${esc(it.id)}" aria-label="${esc(it.name)}, see details">
        <span class="fr-main">
          <span class="fr-name">${esc(it.name)}</span>
          ${it.photo ? `<span class="fr-photo">Click here to view photo</span>` : ""}
        </span>
        <span class="fr-side">
          ${typeof it.price === "number" ? `<span class="fr-price">${rm(it.price)}</span>` : ""}
          ${it.stock <= 0 ? `<span class="fr-stock out">Sold out</span>` : `<span class="fr-stock ${it.stock <= 5 ? "low" : ""}">${it.stock} left</span>`}
        </span>
      </button>`).join("")}
    </div>`;
  }).join("");
  const last = Math.max(...items.map((i) => i.updatedAt || 0));
  $("#menu-updated").textContent = last ? `Updated ${timeLabel(last)}` : ""; // US02 AC3
}

// Food details sheet: photo, description, and add to cart
function openSheet(id) { openId = id; renderSheet(); $("#food-sheet").hidden = false; document.body.classList.add("no-scroll"); const sh = $("#food-sheet .sheet"); if (sh) sh.scrollTop = 0; }
function closeSheet() { openId = null; $("#food-sheet").hidden = true; document.body.classList.remove("no-scroll"); }
let pickQty = 1;
function renderSheet() {
  const it = menu.find((m) => m.id === openId);
  if (!it) { closeSheet(); return; }
  $("#fs-pic").innerHTML = foodPic(it, "big");
  $("#fs-name").textContent = it.name;
  $("#fs-stock").innerHTML = stockLabel(it.stock) + (typeof it.price === "number" ? ` <span class="sheet-price">${rm(it.price)}</span>` : "");
  $("#fs-desc").textContent = it.desc || "No description yet.";
  $("#fs-desc").classList.toggle("muted-desc", !it.desc);
  const box = $("#fs-actions");
  if (it.stock <= 0) { box.innerHTML = `<p class="sheet-note">Sold out today.</p>`; return; }
  if (!user) {
    box.innerHTML = `<p class="sheet-note">Log in to reserve this food.</p>
      <div class="two-btns"><a class="btn btn-light" href="account.html#login">Log in</a><a class="btn btn-primary" href="account.html#signup">Sign up</a></div>`;
    return;
  }
  if (user.isStaff) {
    box.innerHTML = `<p class="sheet-note">You are logged in as staff, so you can't reserve. To test as a student, use another phone or a private window and log in with a student account.</p>`;
    return;
  }
  const inCart = getCart()[it.id] || 0;
  const room = Math.max(0, it.stock - inCart);
  if (!room) { box.innerHTML = `<p class="sheet-note">You already have all ${it.stock} in your cart.</p><a class="btn btn-primary" href="cart.html">Go to cart</a>`; return; }
  pickQty = Math.min(Math.max(1, pickQty), room);
  box.innerHTML = `
    ${inCart ? `<p class="sheet-note">${inCart} already in your cart.</p>` : ""}
    <div class="qty-row">
      <div class="stepper"><button class="step" data-q="-1" aria-label="Less">−</button><span class="qty-val" id="fs-qty">${pickQty}</span><button class="step" data-q="1" aria-label="More">+</button></div>
      <button class="btn btn-primary" id="fs-add">Add to cart</button>
    </div>`;
}

let stopRider = null;
function setRiderLinks(status) {
  const approved = status === "approved";
  $("#rider-link").textContent = approved ? "Rider page" : status === "pending" ? "Rider request" : "Become a rider";
  $("#rider-foot-link").textContent = approved ? "Open the rider page" : "Want to be a rider? Register";
}

getStore().then((store) => {
  // Header and footer change with who is logged in
  store.onAuth((u) => {
    user = u;
    const customer = u && !u.isStaff;
    $("#login-link").hidden = !!u; $("#signup-link").hidden = !!u;
    const acc = $("#account-link"); acc.hidden = !u;
    if (u) { acc.textContent = u.isStaff ? "Staff page" : "My account"; acc.href = u.isStaff ? "staff.html" : "account.html"; }
    $("#staff-link").hidden = !!customer; // a logged-in student does not need the staff login
    // Rider page button (team testing 22 Dec): approved riders go straight to their page
    if (stopRider) { stopRider(); stopRider = null; }
    $("#rider-link").hidden = !customer;
    setRiderLinks(null);
    if (customer) stopRider = store.onRiderStatus(u.uid, setRiderLinks);
    updateCartBar();
    if (openId) renderSheet();
  });

  store.onStatus(renderStatus);
  store.onTodayItems(renderMenu);
});

function updateCartBar() {
  const n = cartCount();
  $("#cart-bar").hidden = !(user && !user.isStaff && n > 0);
  $("#cart-bar-count").textContent = n;
}
window.addEventListener("cartchange", updateCartBar);

$("#menu-list").addEventListener("click", (e) => { const c = e.target.closest(".food-row[data-id]"); if (c) { pickQty = 1; openSheet(c.dataset.id); } });
$("#cat-tabs").addEventListener("click", (e) => {
  const t = e.target.closest(".cat-tab"); if (!t || t.dataset.cat === activeCat) return;
  activeCat = t.dataset.cat; renderMenu(menu);
});
$("#fs-close").addEventListener("click", closeSheet);
$("#food-sheet").addEventListener("click", (e) => { if (e.target.id === "food-sheet") closeSheet(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && openId) closeSheet(); });
$("#fs-actions").addEventListener("click", (e) => {
  const q = e.target.closest("[data-q]");
  if (q) { pickQty += Number(q.dataset.q); renderSheet(); return; }
  if (e.target.closest("#fs-add")) {
    const it = menu.find((m) => m.id === openId); if (!it) return;
    const cart = getCart(); const now = cart[it.id] || 0;
    cart[it.id] = Math.min(it.stock, now + pickQty); setCart(cart);
    toast(`${pickQty} × ${it.name} added to cart`);
    closeSheet();
  }
});

getStore().catch(() => {
  $("#status-title").textContent = "Can't connect right now";
  $("#menu-list").innerHTML = `<div class="empty"><p class="empty-title">Can't load the menu</p><p class="empty-sub">Check your internet and refresh.</p></div>`;
});

// Suggestions and feedback (owner feedback 8 Dec)
let fbSending = false;
$("#fb-form").addEventListener("submit", async (e) => {
  e.preventDefault(); if (fbSending) return;
  const text = $("#fb-text").value, name = $("#fb-name").value;
  const err = $("#fb-error"); err.hidden = true; $("#fb-done").hidden = true;
  const problem = validateFeedback({ text, name });
  if (problem) { err.textContent = problem; err.hidden = false; return; }
  fbSending = true; $("#fb-send").disabled = true; $("#fb-send").textContent = "Sending…";
  try {
    const store = await getStore();
    await store.sendFeedback({ text, name });
    $("#fb-text").value = ""; $("#fb-done").hidden = false;
  } catch {
    err.textContent = "Could not send. Check your internet and try again."; err.hidden = false;
  } finally { fbSending = false; $("#fb-send").disabled = false; $("#fb-send").textContent = "Send"; }
});
