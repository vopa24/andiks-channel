// US01 (update food + stock) and US03 (set cafe status). US05: page needs login.
import { getStore, cleanName, validateStock, todayKey, validateItemDetails, validatePrice, toPrice, rm, catOf, CATEGORIES, ALWAYS, tripsToday } from "./store.js";
import { $, esc, timeLabel, toast, demoBanner, registerSW, foodPic, shrinkImage } from "./ui.js";

registerSW();

let store, selected = "open", allItems = [], todayItems = [], addCat = "daily", riderReqs = [];

function selectState(state) {
  selected = state;
  document.querySelectorAll(".seg").forEach((b) => {
    const on = b.dataset.state === state;
    b.classList.toggle("active", on); b.setAttribute("aria-checked", on);
  });
  $("#back-row").hidden = state !== "prayer";
}

function renderStatus(s) {
  const setToday = s && s.updatedAt && todayKey(new Date(s.updatedAt)) === todayKey();
  if (s && s.state && setToday) {
    selectState(s.state);
    $("#back-at").value = s.backAt || "";
    $("#status-updated").textContent = s.updatedAt ? `Saved ${timeLabel(s.updatedAt)}` : "";
  } else {
    $("#status-updated").textContent = "Not set yet today";
  }
}

function renderToday(items) {
  todayItems = items;
  const order = Object.keys(CATEGORIES);
  items.sort((a, b) => order.indexOf(catOf(a)) - order.indexOf(catOf(b)) || a.name.localeCompare(b.name));
  $("#count").textContent = items.length ? `${items.length} item${items.length > 1 ? "s" : ""}` : "";
  const list = $("#staff-list");
  if (!items.length) {
    list.innerHTML = `<p class="muted">No food on today's menu yet. Add food below so students can see it.</p>`;
    return;
  }
  list.innerHTML = items.map((it) => `
    <div class="stock-row ${it.stock <= 0 ? "sold" : ""}" data-id="${it.id}">
      <button class="avatar sm" data-act="edit" aria-label="Photo and description of ${esc(it.name)}">${foodPic(it)}</button>
      <div class="stock-name">
        <span>${esc(it.name)}</span>
        ${it.stock <= 0 ? `<span class="pill pill-out">Sold out</span>` : ""}
        <span class="pill ${catOf(it) === "daily" ? "pill-daily" : "pill-dessert"}">${CATEGORIES[catOf(it)]}</span>
        <span class="price-tag ${typeof it.price === "number" ? "" : "no-price"}">${typeof it.price === "number" ? rm(it.price) : "No price"}</span>
        ${it.pickupOnly ? `<span class="pill pill-pickup">Pick up only</span>` : ""}
        <button class="link-btn" data-act="edit">Edit price, category, delivery, photo, description</button>
      </div>
      <div class="stepper">
        <button class="step" data-act="dec" aria-label="Decrease stock of ${esc(it.name)}">−</button>
        <input class="step-input" type="number" inputmode="numeric" min="0" step="1" value="${it.stock}" aria-label="Stock of ${esc(it.name)}">
        <button class="step" data-act="inc" aria-label="Increase stock of ${esc(it.name)}">+</button>
      </div>
      <button class="icon-btn" data-act="remove" title="Remove from today" aria-label="Remove ${esc(it.name)} from today">✕</button>
      <div class="walkin">
        <button class="mini-btn walkin-btn" data-act="walkin" ${it.stock <= 0 ? "disabled" : ""} aria-label="Walk-in customer bought 1 ${esc(it.name)}">Walk-in sold 1</button>
        <span class="walkin-count">${it.walkInDate === todayKey() && it.walkInCount ? `${it.walkInCount} sold at the counter today` : ""}</span>
      </div>
    </div>`).join("");
}

function renderPrevious() {
  const t = todayKey();
  const prev = allItems.filter((i) => i.onMenuDate !== t && i.onMenuDate !== ALWAYS).sort((a, b) => a.name.localeCompare(b.name));
  $("#previous-wrap").hidden = !prev.length;
  $("#previous").innerHTML = prev.map((i) => `<button class="chip" data-id="${i.id}">+ ${esc(i.name)}</button>`).join("");
}

// US10: staff check the matric card photo, then approve or reject the rider
const RIDER_PILL = { pending: ["Waiting", "pill-wait"], approved: ["Approved", "pill-ok"], rejected: ["Rejected", "pill-out"] };
// Owner feedback 8 Dec: suggestions sent from the student page
function renderFeedback(list) {
  $("#fb-count").textContent = list.length ? `${list.length} total` : "";
  const box = $("#fb-list");
  if (!list.length) { box.innerHTML = `<p class="mini-label">No suggestions yet.</p>`; return; }
  const day = (ms) => ms ? new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short" }).format(new Date(ms)) : "";
  box.innerHTML = list.slice(0, 50).map((f) => `
    <div class="fb-item" data-id="${esc(f.id)}">
      <div class="fb-meta"><span>${esc(f.name || "Anonymous")} · ${esc(day(f.createdAt))} ${esc(timeLabel(f.createdAt))}</span>
        <button class="mini-btn" data-act="fb-del" type="button">Delete</button></div>
      <p>${esc(f.text)}</p>
    </div>`).join("");
}

// S3-01 (owner 8 Dec): approved riders, available first, with their trips today
function renderDuty(list) {
  list.sort((a, b) => (b.available - a.available) || String(a.name).localeCompare(String(b.name)));
  const on = list.filter((r) => r.available).length;
  $("#duty-count").textContent = list.length ? `${on} available now` : "";
  const box = $("#duty-list");
  if (!list.length) { box.innerHTML = `<p class="muted">No approved riders yet. Approve a rider request below.</p>`; return; }
  box.innerHTML = list.map((r) => {
    const n = tripsToday(r);
    return `
    <div class="duty-row" data-id="${esc(r.id)}">
      <div class="rider-info">
        <span class="rider-name">${esc(r.name)}</span>
        <span class="rider-meta">${esc(r.phone)} · ${n} trip${n === 1 ? "" : "s"} today</span>
      </div>
      <span class="pill ${r.available ? "duty-pill-on" : "duty-pill-off"}">${r.available ? "Available" : "Unavailable"}</span>
    </div>`;
  }).join("");
}

function renderRiders(list) {
  riderReqs = list;
  const order = { pending: 0, approved: 1, rejected: 2 };
  list.sort((a, b) => (order[a.status] - order[b.status]) || (b.createdAt - a.createdAt));
  const waiting = list.filter((r) => r.status === "pending").length;
  $("#rider-count").textContent = waiting ? `${waiting} waiting` : "";
  navBadge("#nav-riders", waiting);
  const box = $("#rider-list");
  if (!list.length) { box.innerHTML = `<p class="muted">No rider requests yet.</p>`; return; }
  box.innerHTML = list.map((r) => {
    const [label, cls] = RIDER_PILL[r.status] || RIDER_PILL.pending;
    return `
    <div class="rider-row" data-id="${esc(r.id)}">
      <button class="rider-photo" data-act="photo" aria-label="Open matric card photo of ${esc(r.name)}"><img src="${esc(r.photo)}" alt=""></button>
      <div class="rider-info">
        <span class="rider-name">${esc(r.name)} <span class="pill ${cls}">${label}</span></span>
        <span class="rider-meta">${esc(r.matric)} · ${esc(r.phone)}</span>
        <span class="rider-meta">Sent ${esc(timeLabel(r.createdAt))}${r.uid ? "" : " · old request without an account, ask them to register again"}</span>
      </div>
      <div class="rider-actions">
        ${r.status === "pending"
          ? `<button class="mini-btn mini-ok" data-act="approve">Approve</button><button class="mini-btn mini-no" data-act="reject">Reject</button>`
          : `<button class="mini-btn" data-act="delete">Delete</button>`}
      </div>
    </div>`;
  }).join("");
}

// Food photo and description editor
let editId = null, editPhoto = "", editCat = "daily", editPickupOnly = false;
// S3-02: delivery choice in the editor
function setEditPickup(v) {
  editPickupOnly = !!v;
  document.querySelectorAll("#ed-deliver .order-btn").forEach((b) => { const on = (b.dataset.pickup === "1") === editPickupOnly; b.classList.toggle("active", on); b.setAttribute("aria-checked", on); });
}
function setEditCat(c) {
  editCat = c;
  document.querySelectorAll("#ed-cat .cat-btn").forEach((b) => { const on = b.dataset.cat === c; b.classList.toggle("active", on); b.setAttribute("aria-checked", on); });
}
function openEditor(id) {
  const it = allItems.find((i) => i.id === id) || todayItems.find((i) => i.id === id); if (!it) return;
  editId = id; editPhoto = it.photo || "";
  setEditCat(catOf(it));
  setEditPickup(it.pickupOnly);
  $("#ed-price").value = typeof it.price === "number" ? it.price.toFixed(2) : "";
  $("#ed-title").textContent = it.name;
  $("#ed-desc").value = it.desc || ""; $("#ed-count").textContent = `${($("#ed-desc").value).length} / 300`;
  $("#ed-error").hidden = true;
  showEditPic(it.name);
  $("#edit-sheet").hidden = false; document.body.classList.add("no-scroll");
  $("#edit-form").scrollTop = 0; // always open at the top (photo first)
}
function showEditPic(name) {
  $("#ed-pic").innerHTML = foodPic({ name: name || $("#ed-title").textContent, photo: editPhoto }, "big");
  $("#ed-photo-btn").textContent = editPhoto ? "Change photo" : "Add photo";
  $("#ed-remove").hidden = !editPhoto;
}
function closeEditor() { editId = null; $("#edit-sheet").hidden = true; document.body.classList.remove("no-scroll"); $("#edit-form").reset(); }

// S4-06: number on the menu bar when something is waiting
function navBadge(sel, n) { const b = $(sel); if (!b) return; b.textContent = n; b.hidden = !n; b.setAttribute("aria-label", `${n} waiting`); }
// S4-06: highlight the part of the page you are looking at
function watchSections() {
  const links = [...document.querySelectorAll("#staff-nav a[data-sec]")];
  const mark = (id) => links.forEach((a) => { const on = a.dataset.sec === id; a.classList.toggle("active", on); if (on) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current"); });
  const secs = links.map((a) => document.getElementById(a.dataset.sec)).filter(Boolean);
  const pick = () => {
    // At the very bottom the last parts can't reach the top, so the last part counts as current
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) { mark(secs[secs.length - 1].id); return; }
    const barH = $("#staff-nav").getBoundingClientRect().height;
    let cur = secs[0];
    for (const s of secs) if (s.getBoundingClientRect().top - barH <= 80) cur = s;
    mark(cur.id);
  };
  let t = 0, hold = 0;
  addEventListener("scroll", () => { if (Date.now() < hold) return; cancelAnimationFrame(t); t = requestAnimationFrame(pick); }, { passive: true });
  // The part you tapped stays marked, even when it is near the end and can't reach the top
  links.forEach((a) => a.addEventListener("click", () => { hold = Date.now() + 1200; mark(a.dataset.sec); }));
  pick();
}

// Reservations: accept (stock goes down), reject, then collected or not collected (stock comes back)
const RES_PILL = {
  pending: ["New", "pill-wait"], accepted: ["Accepted", "pill-ok"], rejected: ["Rejected", "pill-out"],
  collected: ["Collected", "pill-done"], notcollected: ["Not collected", "pill-out"], cancelled: ["Cancelled by customer", "pill-done"]
};
function renderReservations(list) {
  const order = { pending: 0, accepted: 1 };
  list.sort((a, b) => ((order[a.status] ?? 2) - (order[b.status] ?? 2)) || ((a.createdAt || 0) - (b.createdAt || 0)));
  const waiting = list.filter((r) => r.status === "pending").length;
  $("#res-count").textContent = waiting ? `${waiting} new` : "";
  navBadge("#nav-orders", waiting);
  const box = $("#res-list");
  if (!list.length) { box.innerHTML = `<p class="muted">No reservations today yet.</p>`; return; }
  box.innerHTML = list.map((r) => {
    const [label, cls] = RES_PILL[r.status] || RES_PILL.pending;
    const withRider = r.type === "delivery" && r.delivery && r.delivery !== "waiting";
    const actions = r.status === "pending"
      ? `<button class="mini-btn mini-ok" data-act="accepted">Accept</button><button class="mini-btn mini-no" data-act="rejected">Reject</button>`
      : r.status === "accepted"
        ? (r.delivery === "waiting" ? `<button class="mini-btn mini-ok" data-act="find">Find rider</button>` : "")
          + (r.type === "delivery" && r.delivery === "assigned" ? `<button class="mini-btn mini-ok" data-act="pickedup">Rider picked it up</button>` : "")
          + (withRider ? "" : `<button class="mini-btn mini-ok" data-act="collected">Collected</button>`)
          + `<button class="mini-btn" data-act="notcollected">Not collected</button>`
        : "";
    return `
    <div class="res-row ${r.status}" data-id="${esc(r.id)}">
      <div class="res-top"><span class="rider-name">${esc(r.name)}</span><span class="pill ${cls}">${label}</span></div>
      <span class="rider-meta">${esc(r.phone)} · ${esc(timeLabel(r.createdAt))}</span>
      <span class="order-type ${r.type === "delivery" ? "is-delivery" : ""}">${r.type === "delivery" ? `Delivery to ${esc(r.address || "")}` : "Pick up at the cafe"}</span>
      <ul class="res-items">${(r.items || []).map((i) => `<li>${i.qty} × ${esc(i.name)}${typeof i.price === "number" ? ` <span class="muted-price">${rm(i.price * i.qty)}</span>` : ""}</li>`).join("")}</ul>
      ${typeof r.total === "number" ? `<span class="res-total">Total ${rm(r.total)}${r.fee ? ` (incl. ${rm(r.fee)} delivery)` : ""}</span>` : ""}
      ${deliveryLine(r)}
      ${actions ? `<div class="rider-actions">${actions}</div>` : ""}
    </div>`;
  }).join("");
}

// S3-03 / S3-04: which rider has the delivery and where it is
function deliveryLine(r) {
  if (r.type !== "delivery" || !r.delivery) return "";
  const who = r.riderName ? `${esc(r.riderName)} · <a href="tel:${esc(r.riderPhone || "")}">${esc(r.riderPhone || "")}</a>` : "";
  const text = {
    waiting: "No rider available yet. Tap Find rider when someone is Available.",
    assigned: `Rider ${who} · going to pick it up`,
    pickedup: `Rider ${who} · on the way to the student`,
    delivered: `Delivered by ${esc(r.riderName || "the rider")}`
  }[r.delivery];
  return text ? `<span class="rider-line is-${esc(r.delivery)}">${text}</span>` : "";
}

async function saveStock(id, value, row) {
  const err = validateStock(value);
  if (err) { toast(err, "err"); renderToday(todayItems); return false; } // US01 AC4: not saved, old value restored
  row && row.classList.add("saving");
  const it = todayItems.find((i) => i.id === id);
  try { await store.setStock(id, Number(value), catOf(it)); }
  catch (e) { toast("Couldn't save. Check your connection.", "err"); }
  finally { row && row.classList.remove("saving"); }
  return true;
}

getStore().then((s) => {
  store = s;
  store.onAuth((user) => {
    // US05 AC4: staff page without login goes to the login page
    if (!user) { location.replace("login.html"); return; }
    if (!user.isStaff) { location.replace("account.html"); return; } // customers cannot open the staff page
    if (document.body.hidden) { document.body.hidden = false; demoBanner(); watchSections(); }
    $("#who").textContent = `Logged in as ${user.email}`;
  });

  store.onStatus(renderStatus);
  store.onTodayItems(renderToday);
  store.onAllItems((items) => { allItems = items; renderPrevious(); });

  store.onReservations(renderReservations);
  $("#res-list").addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-act]"); if (!btn) return;
    const id = btn.closest(".res-row").dataset.id; const status = btn.dataset.act;
    btn.disabled = true;
    try {
      if (status === "pickedup") { // S4-01 (owner 23 Dec): staff confirm the rider has the food
        await store.staffPickedUp(id);
        toast("Picked up. The student now sees \"On the way to you\".");
        return;
      }
      if (status === "find") { // S3-04: try again for a waiting delivery
        const res = await store.findRider(id);
        toast(res && res.riderName ? `Rider ${res.riderName} will deliver it` : "Still no rider available. Try again soon.", res && res.riderName ? "ok" : "err");
        if (!(res && res.riderName)) btn.disabled = false;
        return;
      }
      const res = await store.setReservationStatus(id, status) || {};
      toast(status === "accepted" && res.riderName ? `Accepted. Rider ${res.riderName} will deliver it.`
        : status === "accepted" && res.waiting ? "Accepted. No rider is available yet, tap Find rider later."
        : { accepted: "Accepted. Stock updated.", rejected: "Reservation rejected", collected: "Marked as collected", notcollected: "Not collected. Stock added back." }[status]);
    } catch (ex) { toast(ex.userMessage || "Couldn't save. Check your connection.", "err"); btn.disabled = false; }
  });

  // Photo and description editor
  $("#ed-photo").addEventListener("change", async (e) => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    $("#ed-error").hidden = true;
    try { editPhoto = await shrinkImage(f, { max: 700, target: 160000, limit: 290000 }); showEditPic(); }
    catch (ex) { $("#ed-error").textContent = "This file is not a photo we can use. Please choose another one."; $("#ed-error").hidden = false; }
    e.target.value = "";
  });
  $("#ed-remove").addEventListener("click", () => { editPhoto = ""; showEditPic(); });
  $("#ed-cat").addEventListener("click", (e) => { const b = e.target.closest(".cat-btn"); if (b) setEditCat(b.dataset.cat); });
  $("#ed-deliver").addEventListener("click", (e) => { const b = e.target.closest(".order-btn"); if (b) setEditPickup(b.dataset.pickup === "1"); });
  $("#ed-desc").addEventListener("input", () => { $("#ed-count").textContent = `${$("#ed-desc").value.length} / 300`; });
  $("#ed-close").addEventListener("click", closeEditor);
  $("#edit-sheet").addEventListener("click", (e) => { if (e.target.id === "edit-sheet") closeEditor(); });
  $("#edit-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const priceRaw = $("#ed-price").value.trim();
    const data = { photo: editPhoto, desc: $("#ed-desc").value.trim().replace(/\s+/g, " "), price: priceRaw };
    const problem = validateItemDetails(data);
    if (problem) { $("#ed-error").textContent = problem; $("#ed-error").hidden = false; return; }
    const it = allItems.find((i) => i.id === editId) || todayItems.find((i) => i.id === editId);
    const onMenu = !!it && (it.onMenuDate === todayKey() || it.onMenuDate === ALWAYS);
    const btn = $("#ed-save"); btn.disabled = true; btn.textContent = "Saving…";
    try { await store.setItemDetails(editId, { ...data, price: toPrice(priceRaw), category: editCat, onMenu, pickupOnly: editPickupOnly }); toast("Food details saved"); closeEditor(); }
    catch (ex) { $("#ed-error").textContent = "Couldn't save. Check your connection."; $("#ed-error").hidden = false; }
    finally { btn.disabled = false; btn.textContent = "Save"; }
  });

  store.onRiderRequests(renderRiders);
  store.onRiders(renderDuty);
  store.onFeedback(renderFeedback);
  $("#fb-list").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act=fb-del]"); if (!b) return;
    if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Tap again to delete"; return; }
    b.disabled = true;
    try { await store.deleteFeedback(b.closest("[data-id]").dataset.id); toast("Suggestion deleted"); }
    catch { toast("Could not delete. Try again."); b.disabled = false; }
  });

  $("#rider-list").addEventListener("click", async (e) => {
    const btn = e.target.closest("button"); if (!btn) return;
    const row = btn.closest(".rider-row"); const id = row.dataset.id; const act = btn.dataset.act;
    if (act === "photo") { const v = $("#photo-view"); v.querySelector("img").src = btn.querySelector("img").src; v.hidden = false; return; }
    try {
      if (act === "approve") { await store.setRiderStatus(id, "approved", riderReqs.find((r) => r.id === id)); toast("Rider approved"); }
      if (act === "reject") { await store.setRiderStatus(id, "rejected"); toast("Rider rejected"); }
      if (act === "delete") {
        if (btn.dataset.sure !== "1") { btn.dataset.sure = "1"; btn.textContent = "Tap again to delete"; return; }
        await store.deleteRiderRequest(id); toast("Request deleted");
      }
    } catch (ex) { toast("Couldn't save. Check your connection.", "err"); }
  });
  $("#photo-view").addEventListener("click", () => { $("#photo-view").hidden = true; });

  document.querySelectorAll(".seg").forEach((b) => b.addEventListener("click", () => selectState(b.dataset.state)));

  $("#save-status").addEventListener("click", async () => {
    const back = $("#back-at").value;
    const btn = $("#save-status"); btn.disabled = true;
    try {
      await store.setStatus(selected, back);
      toast(selected === "prayer" ? "Prayer break saved" : selected === "open" ? "Cafe set to open" : "Cafe set to closed");
    } catch (e) { toast("Couldn't save status. Try again.", "err"); }
    finally { btn.disabled = false; }
  });

  $("#staff-list").addEventListener("click", async (e) => {
    const btn = e.target.closest("button"); if (!btn) return;
    const row = btn.closest(".stock-row"); const id = row.dataset.id;
    const input = row.querySelector(".step-input");
    if (btn.dataset.act === "inc") { input.value = Number(input.value || 0) + 1; await saveStock(id, input.value, row); }
    if (btn.dataset.act === "dec") { if (Number(input.value) > 0) { input.value = Number(input.value) - 1; await saveStock(id, input.value, row); } }
    if (btn.dataset.act === "remove") { await store.removeFromToday(id); toast("Removed from the menu"); }
    if (btn.dataset.act === "walkin") {
      btn.disabled = true;
      try { const done = await store.walkInSale(id); toast(done ? "Walk-in sale saved. Stock −1" : "Already sold out"); }
      catch { toast("Could not save. Check your internet and try again."); btn.disabled = false; }
    }
    if (btn.dataset.act === "edit") openEditor(id);
  });

  $("#staff-list").addEventListener("change", async (e) => {
    if (!e.target.classList.contains("step-input")) return;
    const row = e.target.closest(".stock-row");
    const ok = await saveStock(row.dataset.id, e.target.value, row);
    if (ok) toast("Stock updated");
  });

  $("#add-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = $("#add-error"); errEl.hidden = true;
    const name = cleanName($("#new-name").value); const stock = $("#new-stock").value; const price = $("#new-price").value.trim();
    let err = !name ? "Please enter the food name." : validateStock(stock) || validatePrice(price);
    if (err) { errEl.textContent = err; errEl.hidden = false; return; }
    try {
      await store.addItem(name, Number(stock), addCat, toPrice(price));
      $("#new-name").value = ""; $("#new-stock").value = ""; $("#new-price").value = ""; $("#new-name").focus();
      toast(addCat === "daily" ? `${name} added to today` : `${name} added. It stays on the menu every day.`);
    } catch (ex) { errEl.textContent = "Couldn't save. Check your connection."; errEl.hidden = false; }
  });

  $("#previous").addEventListener("click", async (e) => {
    const c = e.target.closest(".chip"); if (!c) return;
    const it = allItems.find((i) => i.id === c.dataset.id);
    await store.putOnToday(c.dataset.id, catOf(it)); toast("Added back to the menu. Check the stock number.");
  });
  $("#add-form").addEventListener("click", (e) => {
    const b = e.target.closest(".cat-btn"); if (!b) return;
    addCat = b.dataset.cat;
    $("#add-form").querySelectorAll(".cat-btn").forEach((x) => { const on = x === b; x.classList.toggle("active", on); x.setAttribute("aria-checked", on); });
  });

  $("#logout").addEventListener("click", async () => { await store.logout(); location.replace("login.html"); });
});
