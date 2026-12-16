// Cart and reservation: the customer reserves food, then picks it up or gets it delivered (Sprint 2, US07/US08)
import { getStore, todayKey, rm, validateOrder, cleanName, isPickupOnly } from "./store.js";
import { CAFE, DELIVERY_FEE } from "./firebase-config.js";
import { $, esc, demoBanner, registerSW, getCart, setCart, cartCount, foodPic, toast } from "./ui.js";

demoBanner();
registerSW();
$("#fee-label").textContent = `+${rm(DELIVERY_FEE)}`;

let store, user = null, profile = null, menu = [], status = null, sending = false, orderType = "pickup";

function setType(t) {
  orderType = t;
  document.querySelectorAll(".order-btn").forEach((b) => { const on = b.dataset.type === t; b.classList.toggle("active", on); b.setAttribute("aria-checked", on); });
  $("#address-wrap").hidden = t !== "delivery";
  render();
}

// Prices: food total + delivery fee. Food without a price yet is shown, but not counted.
function money(lines) {
  const ok = lines.filter((l) => l.ok);
  const food = ok.reduce((a, l) => a + (typeof l.it.price === "number" ? l.it.price * l.qty : 0), 0);
  const missing = ok.some((l) => typeof l.it.price !== "number");
  const fee = orderType === "delivery" ? DELIVERY_FEE : 0;
  return { food: Math.round(food * 100) / 100, fee, total: Math.round((food + fee) * 100) / 100, missing };
}

function cartLines() {
  const cart = getCart();
  return Object.entries(cart).map(([id, qty]) => {
    const it = menu.find((m) => m.id === id);
    return { id, qty, it, ok: !!it && it.stock > 0 };
  });
}

function render() {
  if (!$("#done-box").hidden) return;
  const loggedIn = user && !user.isStaff;
  $("#need-login").hidden = !!loggedIn;
  $("#cart-box").hidden = !loggedIn;
  if (!loggedIn) return;

  // Keep the cart inside today's stock
  const cart = getCart(); let changed = false;
  cartLines().forEach((l) => { if (l.ok && l.qty > l.it.stock) { cart[l.id] = l.it.stock; changed = true; } });
  if (changed) { setCart(cart); return; }

  const lines = cartLines();
  const n = cartCount();

  // S3-02 (owner 8 Dec): if any food can only be picked up, delivery is not possible for this cart
  const pickupOnly = lines.filter((l) => l.ok && isPickupOnly(l.it)).map((l) => l.it.name);
  const delBtn = document.querySelector('.order-btn[data-type="delivery"]');
  delBtn.disabled = pickupOnly.length > 0;
  $("#no-delivery").hidden = !pickupOnly.length;
  if (pickupOnly.length) {
    $("#no-delivery").textContent = `Delivery is not available: ${pickupOnly.join(", ")} can only be picked up at the cafe.`;
    if (orderType === "delivery") { setType("pickup"); return; }
  }
  $("#cart-count").textContent = n ? `${n} item${n > 1 ? "s" : ""}` : "";
  const list = $("#cart-list");
  if (!lines.length) {
    list.innerHTML = `<p class="muted">Your cart is empty. Tap a food on the menu to add it.</p>`;
    $("#cart-foot").hidden = true; return;
  }
  $("#cart-foot").hidden = false;
  list.innerHTML = lines.map((l) => {
    const name = l.it ? l.it.name : "Not on today's menu";
    return `
    <div class="cart-row ${l.ok ? "" : "off"}" data-id="${esc(l.id)}">
      <div class="cart-pic">${l.it ? foodPic(l.it) : ""}</div>
      <div class="cart-info">
        <span class="cart-name">${esc(name)}</span>
        <span class="cart-meta">${l.ok ? `${typeof l.it.price === "number" ? rm(l.it.price) + " each · " : ""}${l.it.stock} left today${isPickupOnly(l.it) ? " · Pick up only" : ""}` : "Not available, remove it"}</span>
      </div>
      <div class="stepper sm-step">
        <button class="step" data-act="dec" aria-label="Less" ${l.ok ? "" : "disabled"}>−</button>
        <span class="qty-val">${l.qty}</span>
        <button class="step" data-act="inc" aria-label="More" ${l.ok && l.qty < l.it.stock ? "" : "disabled"}>+</button>
      </div>
      <button class="icon-btn" data-act="remove" aria-label="Remove ${esc(name)}">✕</button>
    </div>`;
  }).join("");
  const m = money(lines);
  $("#totals").innerHTML = `
    <div><span>Food</span><span>${rm(m.food)}</span></div>
    ${orderType === "delivery" ? `<div><span>Delivery fee</span><span>${rm(m.fee)}</span></div>` : ""}
    <div class="total-line"><span>Total</span><span>${rm(m.total)}</span></div>
    ${m.missing ? `<p class="price-note">Some food has no price yet. The cafe will tell you the final price.</p>` : ""}`;
  $("#pickup-note").textContent = orderType === "delivery"
    ? "A student rider will bring it to you. Pay when your food arrives."
    : `Pick up at ${CAFE.name}, ${CAFE.location}. Pay at the counter when you collect.`;
  const bad = lines.some((l) => !l.ok);
  const closed = status && status.state === "closed" && status.updatedAt && todayKey(new Date(status.updatedAt)) === todayKey();
  const btn = $("#reserve-btn");
  btn.disabled = bad || closed || sending;
  btn.textContent = closed ? "Cafe is closed now" : bad ? "Remove unavailable food first" : sending ? "Sending…" : `Reserve ${n} item${n > 1 ? "s" : ""}`;
}

getStore().then((s) => {
  store = s;
  let stopProfile = null;
  store.onAuth((u) => {
    user = u;
    if (u && u.isStaff) { location.replace("staff.html"); return; }
    if (stopProfile) { stopProfile(); stopProfile = null; }
    profile = null;
    if (u) stopProfile = store.onProfile(u.uid, (p) => { profile = p; });
    render();
  });
  store.onTodayItems((items) => { menu = items; render(); });
  store.onStatus((st) => { status = st; render(); });
});
window.addEventListener("cartchange", render);

$("#cart-list").addEventListener("click", (e) => {
  const btn = e.target.closest("button"); if (!btn) return;
  const id = btn.closest(".cart-row").dataset.id;
  const cart = getCart();
  if (btn.dataset.act === "inc") cart[id] = (cart[id] || 0) + 1;
  if (btn.dataset.act === "dec") cart[id] = (cart[id] || 0) - 1;
  if (btn.dataset.act === "remove") delete cart[id];
  setCart(cart);
});

$("#reserve-btn").addEventListener("click", async () => {
  const err = $("#cart-error"); err.hidden = true;
  if (!profile) { err.textContent = "Your account details are missing. Please log out and create your account again."; err.hidden = false; return; }
  const address = cleanName($("#address").value);
  const problem = validateOrder({ type: orderType, address });
  if (problem) { err.textContent = problem; err.hidden = false; $("#address").focus(); return; }
  const lines = cartLines().filter((l) => l.ok);
  const items = lines.map((l) => ({ id: l.id, name: l.it.name, qty: l.qty, ...(typeof l.it.price === "number" ? { price: l.it.price } : {}) }));
  if (!items.length) return;
  const m = money(lines);
  sending = true; render();
  try {
    await store.createReservation({ uid: user.uid, name: profile.name, phone: profile.phone, items, type: orderType, address: orderType === "delivery" ? address : "", fee: m.fee, total: m.total });
    setCart({});
    $("#cart-box").hidden = true; $("#done-box").hidden = false;
    toast("Reservation sent");
  } catch (ex) {
    err.textContent = "Couldn't send your reservation. Check your connection and try again."; err.hidden = false;
  } finally { sending = false; render(); }
});

document.querySelectorAll(".order-btn").forEach((b) => b.addEventListener("click", () => { if (!b.disabled) setType(b.dataset.type); }));
