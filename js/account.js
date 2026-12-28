// US06: customer sign up, log in and saved details
import { getStore, cleanName, validateCustomer, rm } from "./store.js";
import { $, esc, timeLabel, demoBanner, registerSW, setCart, toast } from "./ui.js";

demoBanner();
registerSW();

function showTab(which) {
  const login = which === "login";
  $("#c-login-form").hidden = !login; $("#c-signup-form").hidden = login;
  $("#tab-login").classList.toggle("active", login); $("#tab-signup").classList.toggle("active", !login);
  $("#tab-login").setAttribute("aria-selected", login); $("#tab-signup").setAttribute("aria-selected", !login);
}
$("#tab-login").addEventListener("click", () => showTab("login"));
$("#tab-signup").addEventListener("click", () => showTab("signup"));
if (location.hash === "#signup") showTab("signup");
if (location.hash === "#login") showTab("login");

// Reservation status for the customer
const RES_LABEL = {
  pending: ["Waiting for the cafe", "pill-wait"], accepted: ["Accepted, ready to pick up", "pill-ok"],
  rejected: ["Rejected by the cafe", "pill-out"], collected: ["Collected", "pill-done"],
  notcollected: ["Not collected", "pill-out"], cancelled: ["Cancelled by you", "pill-done"]
};
// S3-03: delivery orders show where the rider is
function resLabel(r) {
  if (r.type === "delivery") {
    if (r.delivery === "delivered") return ["Delivered", "pill-done"];
    if (r.status === "accepted") {
      if (r.delivery === "waiting") return ["Accepted, finding a rider", "pill-ok"];
      if (r.delivery === "assigned") return ["A rider is getting your food", "pill-ok"];
      if (r.delivery === "pickedup") return ["On the way to you", "pill-ok"];
      return ["Accepted", "pill-ok"];
    }
  }
  return RES_LABEL[r.status] || RES_LABEL.pending;
}
// S4-07 (Sprint 3 retro): current orders apart from old ones
const NOW = (r) => r.status === "pending" || (r.status === "accepted" && r.delivery !== "delivered");
const PAST_STEP = 5;
let myRes = [], pastShown = PAST_STEP;
function resCard(r) {
  const [label, cls] = resLabel(r);
  const showRider = r.type === "delivery" && r.riderName && r.status === "accepted";
  return `
    <div class="res-card" data-id="${esc(r.id)}">
      <div class="res-top"><span class="pill ${cls}">${label}</span><span class="res-time">${esc(dayTime(r.createdAt))}</span></div>
      <span class="order-type ${r.type === "delivery" ? "is-delivery" : ""}">${r.type === "delivery" ? `Delivery to ${esc(r.address || "")}` : "Pick up at the cafe"}</span>
      <ul class="res-items">${r.items.map((i) => `<li>${i.qty} × ${esc(i.name)}</li>`).join("")}</ul>
      ${typeof r.total === "number" ? `<span class="res-total">Total ${rm(r.total)}${r.fee ? ` (incl. ${rm(r.fee)} delivery)` : ""}</span>` : ""}
      ${showRider ? `<span class="rider-line">Your rider: ${esc(r.riderName)} · <a href="tel:${esc(r.riderPhone || "")}">${esc(r.riderPhone || "")}</a></span>` : ""}
      ${r.status === "pending" ? `<button class="mini-btn mini-no" data-act="cancel">Cancel reservation</button>` : ""}
    </div>`;
}
// Past orders can be from other days, so show the day too
function dayTime(ms) {
  if (!ms) return "";
  const d = new Date(ms), now = new Date();
  const same = d.toDateString() === now.toDateString();
  return same ? timeLabel(ms) : `${new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short" }).format(d)}, ${timeLabel(ms)}`;
}
function renderMyRes(list) {
  if (list) myRes = list;
  const box = $("#my-res");
  if (!myRes.length) { box.innerHTML = `<p class="sub">No reservations yet. Add food to your cart from the menu.</p>`; return; }
  const sorted = [...myRes].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const now = sorted.filter(NOW), past = sorted.filter((r) => !NOW(r));
  const more = past.length - pastShown;
  box.innerHTML = `
    <h3 class="res-group">Now <span class="res-group-n">${now.length}</span></h3>
    ${now.length ? now.map(resCard).join("") : `<p class="sub">Nothing right now.</p>`}
    ${past.length ? `<h3 class="res-group">Past <span class="res-group-n">${past.length}</span></h3>
    ${past.slice(0, pastShown).map(resCard).join("")}
    ${more > 0 ? `<button class="btn btn-light" data-act="more" type="button">Show more (${more})</button>` : ""}` : ""}`;
}

function authMessage(ex, fallback) {
  const code = (ex && ex.code) || "";
  if (code.includes("email-already-in-use")) return "This email already has an account. Please log in.";
  if (code.includes("weak-password")) return "Password must be at least 6 characters.";
  if (code.includes("invalid-email")) return "Please enter a valid email.";
  if (code.includes("too-many")) return "Too many attempts. Please wait a minute and try again.";
  if (code.includes("network")) return "No internet connection. Please try again.";
  if (code.includes("admin-restricted") || code.includes("operation-not-allowed")) return "Creating accounts is turned off right now. Please tell the cafe staff.";
  return fallback;
}

// Sprint 3: "Become a Rider" sends students here to log in first, then back to the rider page
const next = new URLSearchParams(location.search).get("next") === "riders" ? "riders.html" : "";
let busy = false;

getStore().then((store) => {
  let stopProfile = null, stopRes = null, stopRider = null;

  store.onAuth((user) => {
    if (stopProfile) { stopProfile(); stopProfile = null; }
    if (stopRes) { stopRes(); stopRes = null; }
    if (stopRider) { stopRider(); stopRider = null; }
    if (!user) { $("#profile-box").hidden = true; $("#auth-box").hidden = false; myRes = []; pastShown = PAST_STEP; return; }
    if (user.isStaff) { location.replace("staff.html"); return; }
    if (next && !busy) { location.replace(next); return; }
    $("#auth-box").hidden = true; $("#profile-box").hidden = false;
    $("#p-email").textContent = user.email;
    stopRes = store.onMyReservations(user.uid, renderMyRes);
    // Rider page button (team testing 22 Dec)
    stopRider = store.onRiderStatus(user.uid, (st) => {
      $("#rider-btn").textContent = st === "approved" ? "Open rider page" : st === "pending" ? "Rider request: waiting for approval" : "Become a rider";
    });
    // The saved details come back from the database every time the customer logs in
    stopProfile = store.onProfile(user.uid, (p) => {
      $("#p-name").textContent = p ? p.name : "Not saved yet";
      $("#p-phone").textContent = p ? p.phone : "Not saved yet";
      $("#p-hello").textContent = p ? `Hi, ${p.name.split(" ")[0]}` : "My account";
    });
  });

  $("#c-login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = $("#c-login-error"); err.hidden = true;
    const email = $("#l-email").value.trim(); const pw = $("#l-password").value;
    if (!email || !pw) { err.textContent = "Please enter your email and password."; err.hidden = false; return; }
    const btn = $("#c-login-btn"); btn.disabled = true; btn.textContent = "Logging in…";
    busy = true;
    try { await store.login(email, pw); $("#l-password").value = ""; if (next) { location.replace(next); return; } }
    catch (ex) { err.textContent = authMessage(ex, "Wrong email or password. Please try again."); err.hidden = false; $("#l-password").value = ""; }
    finally { busy = false; btn.disabled = false; btn.textContent = "Log in"; }
  });

  $("#c-signup-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = $("#c-signup-error"); err.hidden = true;
    const data = {
      name: cleanName($("#s-name").value),
      phone: $("#s-phone").value.replace(/[\s-]/g, ""),
      email: $("#s-email").value.trim(),
      password: $("#s-password").value
    };
    const problem = validateCustomer(data);
    if (problem) { err.textContent = problem; err.hidden = false; return; }
    const btn = $("#c-signup-btn"); btn.disabled = true; btn.textContent = "Creating…";
    busy = true;
    try { await store.signUp(data); $("#c-signup-form").reset(); if (next) { location.replace(next); return; } }
    catch (ex) { err.textContent = authMessage(ex, "Couldn't create your account. Please try again."); err.hidden = false; }
    finally { busy = false; btn.disabled = false; btn.textContent = "Create account"; }
  });

  $("#c-logout").addEventListener("click", async () => { setCart({}); await store.logout(); showTab("login"); });

  $("#my-res").addEventListener("click", async (e) => {
    if (e.target.closest("[data-act=more]")) { pastShown += PAST_STEP; renderMyRes(); return; }
    const btn = e.target.closest("[data-act=cancel]"); if (!btn) return;
    if (btn.dataset.sure !== "1") { btn.dataset.sure = "1"; btn.textContent = "Tap again to cancel"; return; }
    try { await store.cancelReservation(btn.closest(".res-card").dataset.id); toast("Reservation cancelled"); }
    catch (ex) { toast("Couldn't cancel. The cafe may have already accepted it.", "err"); }
  });
});
