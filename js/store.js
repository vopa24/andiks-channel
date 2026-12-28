// Data layer: Firebase (live) or localStorage (demo mode), same API for both.
import { firebaseConfig, CAFE, DEMO_PASSWORD } from "./firebase-config.js";

export const isDemo = !firebaseConfig.apiKey;

export function todayKey(d = new Date()) {
  // YYYY-MM-DD in Malaysia time
  return new Intl.DateTimeFormat("en-CA", { timeZone: CAFE.timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export function cleanName(name) {
  return String(name || "").trim().replace(/\s+/g, " ");
}

export function validateStock(value) {
  if (value === "" || value === null || value === undefined) return "Please enter a stock number.";
  const n = Number(value);
  if (!Number.isInteger(n)) return "Stock must be a whole number.";
  if (n < 0) return "Stock cannot be negative.";
  if (n > 999) return "Stock is too large.";
  return null;
}

// US10 (rider verification): check the rider form before saving
export function validateRider({ name, matric, phone, photo }) {
  if (!cleanName(name)) return "Please enter your full name.";
  if (!/^[A-Za-z0-9]{5,12}$/.test(String(matric || "").trim())) return "Please enter a valid matric number.";
  if (!/^\+?[0-9]{9,13}$/.test(String(phone || "").replace(/[\s-]/g, ""))) return "Please enter a valid phone number.";
  if (!photo) return "Please add a photo of your matric card.";
  return null;
}
// US06 (customer accounts): check the sign-up form before creating the account
export function validateCustomer({ name, phone, email, password }) {
  if (!cleanName(name)) return "Please enter your full name.";
  if (!/^\+?[0-9]{9,13}$/.test(String(phone || "").replace(/[\s-]/g, ""))) return "Please enter a valid phone number.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim())) return "Please enter a valid email.";
  if (String(password || "").length < 6) return "Password must be at least 6 characters.";
  return null;
}
// Food photo and description (added by staff)
export function validateItemDetails({ photo, desc, price }) {
  if (String(desc || "").length > 300) return "Description is too long (max 300 characters).";
  if (photo && photo.length > 300000) return "Photo is too big. Please choose another one.";
  return validatePrice(price);
}

// Sprint 2: menu categories, named and ordered like the owner's own menu list (4 Dec).
// "Available" is the daily food, which changes every day. Every other category stays on the menu.
export const CATEGORIES = { daily: "Available", dessert: "Dessert", drinks: "Drinks", instant: "Instant Food", bouquet: "Bouquet" };
export const ALWAYS = "always"; // onMenuDate of an item that stays on the menu every day
export function catOf(it) { return it && CATEGORIES[it.category] && it.category !== "daily" ? it.category : "daily"; }
export function menuDateFor(category) { return CATEGORIES[category] && category !== "daily" ? ALWAYS : todayKey(); }

// Sprint 2 (US08): price in RM, set by staff. Empty means "not set yet".
export function validatePrice(price) {
  if (price === "" || price === null || price === undefined) return null;
  const n = Number(price);
  if (!Number.isFinite(n) || n < 0) return "Price must be a number, like 6.50.";
  if (n > 999) return "Price is too large.";
  if (Math.round(n * 100) !== Number((n * 100).toFixed(6))) return "Price can only have 2 decimals, like 6.50.";
  return null;
}
export function toPrice(price) { return price === "" || price === null || price === undefined ? null : Math.round(Number(price) * 100) / 100; }
export function rm(n) { return "RM" + Number(n).toFixed(2); }

// Owner feedback 8 Dec: students send suggestions and feedback to the cafe
export function validateFeedback({ text, name }) {
  const t = String(text || "").trim();
  if (t.length < 3) return "Please write your suggestion first.";
  if (t.length > 500) return "Please keep it under 500 characters.";
  if (String(name || "").trim().length > 60) return "Name is too long.";
  return null;
}

// Sprint 2 (US07/US08): pick-up or delivery. Delivery needs where to send it.
export function validateOrder({ type, address }) {
  if (!["pickup", "delivery"].includes(type)) return "Please choose pick-up or delivery.";
  if (type === "delivery") {
    const a = cleanName(address);
    if (!a) return "Please enter where to deliver (college, block and room).";
    if (a.length > 120) return "Address is too long.";
  }
  return null;
}
export const RES_STATES = ["pending", "accepted", "rejected", "collected", "notcollected", "cancelled"];
function resError(msg) { const e = new Error(msg); e.code = "reservation/" + msg; e.userMessage = msg; return e; }
const RIDER_STATES = ["pending", "approved", "rejected"];
// S3-01: the rider profile made when staff approve a rider. Starts Unavailable with no trips.
function newRiderProfile(req, now) {
  return { name: req.name, phone: req.phone, available: false, trips: 0, tripsDate: "", lastTripAt: 0, updatedAt: now };
}
// S3-02 (owner 8 Dec): some food can only be picked up. Staff cannot accept it as a delivery.
export function isPickupOnly(item) { return !!(item && item.pickupOnly); }
function pickupOnlyMsg(name) { return `${name} can only be picked up, not delivered. Reject it, or ask the student to order pick-up.`; }
// S3-04 (owner 8 Dec): fair automatic rider assignment.
// Only Available riders. Fewest trips today goes first. If equal, the rider who waited longest since their last trip.
export function pickRider(riders, today = todayKey()) {
  const trips = (r) => (r.tripsDate === today ? r.trips || 0 : 0);
  const list = riders.filter((r) => r && r.available === true);
  list.sort((a, b) => (trips(a) - trips(b)) || ((a.lastTripAt || 0) - (b.lastTripAt || 0)) || String(a.id).localeCompare(String(b.id)));
  return list[0] || null;
}
// What a delivery order should look like after the fair pick (or "waiting" when nobody is available)
function assignment(rider, now, today = todayKey()) {
  if (!rider) return { res: { delivery: "waiting" }, rider: null };
  return {
    res: { delivery: "assigned", riderUid: rider.id, riderName: rider.name, riderPhone: rider.phone },
    rider: { trips: (rider.tripsDate === today ? rider.trips || 0 : 0) + 1, tripsDate: today, lastTripAt: now }
  };
}
// S3-03 (US11): the rider moves the order on: assigned -> pickedup -> delivered (delivered also means collected)
export const DELIVERY_NEXT = { assigned: "pickedup", pickedup: "delivered" };
// S3-01: trips today (the count restarts every day)
export function tripsToday(rider) { return rider && rider.tripsDate === todayKey() ? rider.trips || 0 : 0; }

/* ---------------- Demo mode (localStorage) ---------------- */
// Demo mode: give a delivery to a rider fairly (S3-04)
function demoAssign(d, r) {
  const profiles = d.riderProfiles || {};
  const pick = pickRider(Object.entries(profiles).map(([id, v]) => ({ id, ...v })));
  const a = assignment(pick, Date.now());
  Object.assign(r, a.res);
  if (pick) Object.assign(profiles[pick.id], a.rider, { updatedAt: Date.now() });
  return pick ? { riderName: pick.name } : { waiting: true };
}

function demoStore() {
  const KEY = "andiks-demo-v1";
  const AUTH = "andiks-demo-auth";
  const listeners = new Set();

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* ignore */ }
    const now = Date.now();
    const t = todayKey();
    const seed = {
      status: { state: "open", backAt: "", updatedAt: now },
      items: {
        a1: { name: "Apam Coklat", stock: 2, onMenuDate: t, category: "daily", updatedAt: now },
        a2: { name: "Donut Susu", stock: 8, onMenuDate: t, category: "daily", updatedAt: now },
        a3: { name: "Roti Bajet", stock: 0, onMenuDate: t, category: "daily", updatedAt: now },
        a4: { name: "Tiramisu", stock: 5, onMenuDate: "always", category: "dessert", updatedAt: now },
        a5: { name: "Puding Roti", stock: 10, onMenuDate: "always", category: "dessert", updatedAt: now },
        a6: { name: "Air Soya", stock: 12, onMenuDate: "always", category: "drinks", updatedAt: now },
        a7: { name: "Ramen Cheese", stock: 6, onMenuDate: "always", category: "instant", updatedAt: now },
        a8: { name: "Bouquet RM 15", stock: 3, onMenuDate: "always", category: "bouquet", price: 15, updatedAt: now }
      }
    };
    save(seed, false);
    return seed;
  }
  function save(data, notify = true) {
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* ignore */ }
    if (notify) listeners.forEach((fn) => fn());
  }
  window.addEventListener("storage", (e) => { if (e.key === KEY) listeners.forEach((fn) => fn()); });

  function sub(fn) { listeners.add(fn); fn(); return () => listeners.delete(fn); }
  const authSubs = new Set();
  // Demo accounts: staff use any email with the demo password, customers sign up on the account page
  function currentUser() {
    try {
      const v = localStorage.getItem(AUTH); if (!v) return null;
      if (v[0] !== "{") return { email: v, uid: v, isStaff: true }; // older demo sessions
      return JSON.parse(v);
    } catch (e) { return null; }
  }
  function setUser(u) { u ? localStorage.setItem(AUTH, JSON.stringify(u)) : localStorage.removeItem(AUTH); authSubs.forEach((fn) => fn(currentUser())); }
  const authError = (code) => { const e = new Error(code); e.code = code; return e; };

  return {
    onStatus(cb) { return sub(() => cb(load().status || null)); },
    onTodayItems(cb) {
      return sub(() => {
        const d = load(); const t = todayKey();
        cb(Object.entries(d.items).filter(([, v]) => v.onMenuDate === t || v.onMenuDate === ALWAYS).map(([id, v]) => ({ id, ...v })));
      });
    },
    onAllItems(cb) { return sub(() => cb(Object.entries(load().items).map(([id, v]) => ({ id, ...v })))); },
    async setStatus(state, backAt) {
      const d = load(); d.status = { state, backAt: state === "prayer" ? (backAt || "") : "", updatedAt: Date.now() }; save(d);
    },
    async addItem(name, stock, category = "daily", price = null) {
      const d = load();
      const existing = Object.entries(d.items).find(([, v]) => v.name.toLowerCase() === name.toLowerCase());
      const id = existing ? existing[0] : "i" + Date.now().toString(36);
      const old = existing ? existing[1] : {};
      d.items[id] = { ...old, name, stock: Number(stock), category, onMenuDate: menuDateFor(category), ...(price === null ? {} : { price }), updatedAt: Date.now() }; save(d);
    },
    async setStock(id, stock) {
      const d = load(); if (!d.items[id]) return;
      d.items[id] = { ...d.items[id], stock: Number(stock), onMenuDate: menuDateFor(catOf(d.items[id])), updatedAt: Date.now() }; save(d);
    },
    async putOnToday(id) { const d = load(); if (d.items[id]) { d.items[id].onMenuDate = menuDateFor(catOf(d.items[id])); d.items[id].updatedAt = Date.now(); save(d); } },
    async removeFromToday(id) { const d = load(); if (d.items[id]) { d.items[id].onMenuDate = ""; d.items[id].updatedAt = Date.now(); save(d); } },
    // Sprint 2 (owner concern: walk-in customers): one sale at the counter lowers the stock and is counted for today
    async walkInSale(id) {
      const d = load(); const it = d.items[id]; if (!it || it.stock <= 0) return false;
      const t = todayKey();
      d.items[id] = { ...it, stock: it.stock - 1, walkInDate: t, walkInCount: (it.walkInDate === t ? it.walkInCount || 0 : 0) + 1, updatedAt: Date.now() };
      save(d); return true;
    },
    onAuth(cb) { authSubs.add(cb); cb(currentUser()); return () => authSubs.delete(cb); },
    async login(email, password) {
      await new Promise((r) => setTimeout(r, 450));
      const key = String(email || "").trim().toLowerCase();
      const c = (load().customers || {})[key];
      if (c) { if (c.password !== password) throw authError("auth/invalid-credential"); setUser({ email: key, uid: key, isStaff: false }); return; }
      if (!key || password !== DEMO_PASSWORD) throw authError("auth/invalid-credential");
      setUser({ email: key, uid: key, isStaff: true });
    },
    async logout() { setUser(null); },
    // Customer accounts (US06)
    async signUp({ name, phone, email, password }) {
      await new Promise((r) => setTimeout(r, 450));
      const d = load(); d.customers = d.customers || {};
      const key = String(email).trim().toLowerCase();
      if (d.customers[key]) throw authError("auth/email-already-in-use");
      d.customers[key] = { name, phone, email: key, password, createdAt: Date.now() }; save(d);
      setUser({ email: key, uid: key, isStaff: false });
    },
    onProfile(uid, cb) {
      return sub(() => { const c = (load().customers || {})[uid]; cb(c ? { name: c.name, phone: c.phone, email: c.email, createdAt: c.createdAt } : null); });
    },
    // Rider verification (US10). Sprint 3: the request belongs to the logged-in account (id = the account's uid)
    async submitRiderRequest(uid, { name, matric, phone, photo }) {
      const d = load(); d.riders = d.riders || {};
      const old = d.riders[uid];
      if (old && old.status !== "rejected") throw resError("You already sent a request.");
      d.riders[uid] = { uid, name, matric, phone, photo, status: "pending", createdAt: Date.now() }; save(d);
      return uid;
    },
    onRiderStatus(id, cb) { return sub(() => { const r = (load().riders || {})[id]; cb(r ? r.status : null); }); },
    onRiderRequests(cb) { return sub(() => cb(Object.entries(load().riders || {}).map(([id, v]) => ({ id, ...v })))); },
    // Approving a rider who has an account also creates their rider profile (S3-01), starting as Unavailable
    async setRiderStatus(id, status) {
      const d = load(); const r = (d.riders || {})[id]; if (!r || !RIDER_STATES.includes(status)) return;
      r.status = status; d.riderProfiles = d.riderProfiles || {};
      if (status === "approved" && r.uid) d.riderProfiles[id] = newRiderProfile(r, Date.now());
      else delete d.riderProfiles[id];
      save(d);
    },
    async deleteRiderRequest(id) { const d = load(); if (d.riders) delete d.riders[id]; if (d.riderProfiles) delete d.riderProfiles[id]; save(d); },
    // S3-01 (owner 8 Dec): an approved rider shows if they are available
    onMyRider(uid, cb) { return sub(() => { const p = (load().riderProfiles || {})[uid]; cb(p ? { id: uid, ...p } : null); }); },
    async setAvailable(uid, available) {
      const d = load(); const p = (d.riderProfiles || {})[uid]; if (!p) throw resError("You are not an approved rider.");
      p.available = !!available; p.updatedAt = Date.now(); save(d);
    },
    onRiders(cb) { return sub(() => cb(Object.entries(load().riderProfiles || {}).map(([id, v]) => ({ id, ...v })))); },
    // Suggestions and feedback (owner feedback 8 Dec)
    async sendFeedback({ text, name }) {
      const d = load(); d.feedback = d.feedback || {};
      const id = "f" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      d.feedback[id] = { text: text.trim(), name: (name || "").trim(), createdAt: Date.now() }; save(d); return id;
    },
    onFeedback(cb) { return sub(() => cb(Object.entries(load().feedback || {}).map(([id, v]) => ({ id, ...v })).sort((a, b) => b.createdAt - a.createdAt))); },
    async deleteFeedback(id) { const d = load(); if (d.feedback) { delete d.feedback[id]; save(d); } },
    // Food photo and description
    async setItemDetails(id, { photo, desc, price, category, pickupOnly }) {
      const d = load(); const it = d.items[id]; if (!it) return;
      const onMenu = it.onMenuDate === todayKey() || it.onMenuDate === ALWAYS;
      const next = { ...it, photo: photo || "", desc: desc || "", category: category || catOf(it), pickupOnly: !!pickupOnly, updatedAt: Date.now() };
      if (price === null) delete next.price; else next.price = price;
      if (onMenu) next.onMenuDate = menuDateFor(next.category);
      d.items[id] = next; save(d);
    },
    // Reservations: the customer reserves food from the cart, staff accept it (stock goes down)
    async createReservation({ uid, name, phone, items, type = "pickup", address = "", fee = 0, total = 0 }) {
      const d = load(); d.reservations = d.reservations || {};
      const id = "v" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      d.reservations[id] = { uid, name, phone, items, count: items.reduce((a, i) => a + i.qty, 0), type, address, fee, total, status: "pending", createdAt: Date.now() };
      save(d); return id;
    },
    onMyReservations(uid, cb) { return sub(() => cb(Object.entries(load().reservations || {}).filter(([, v]) => v.uid === uid).map(([id, v]) => ({ id, ...v })))); },
    onReservations(cb) {
      return sub(() => {
        const t = todayKey();
        cb(Object.entries(load().reservations || {}).filter(([, v]) => todayKey(new Date(v.createdAt)) === t).map(([id, v]) => ({ id, ...v })));
      });
    },
    async setReservationStatus(id, status) {
      const d = load(); const r = (d.reservations || {})[id]; if (!r || !RES_STATES.includes(status)) return;
      if (status === "accepted") {
        for (const it of r.items) {
          const item = d.items[it.id];
          if (!item || item.stock < it.qty) throw resError(`Not enough ${it.name} left. Reject it or update the stock first.`);
          if (r.type === "delivery" && item.pickupOnly) throw resError(pickupOnlyMsg(it.name));
        }
        r.items.forEach((it) => { d.items[it.id].stock -= it.qty; d.items[it.id].updatedAt = Date.now(); });
      }
      if (status === "notcollected" && r.status === "accepted") {
        r.items.forEach((it) => { if (d.items[it.id]) { d.items[it.id].stock += it.qty; d.items[it.id].updatedAt = Date.now(); } });
      }
      let result = {};
      if (status === "accepted" && r.status === "pending" && r.type === "delivery") result = demoAssign(d, r);
      r.status = status; r.updatedAt = Date.now(); save(d);
      return result;
    },
    // S3-04: try again for a delivery that is waiting for a rider
    async findRider(id) {
      const d = load(); const r = (d.reservations || {})[id];
      if (!r || r.status !== "accepted" || r.type !== "delivery" || r.delivery !== "waiting") throw resError("This order doesn't need a rider now.");
      const out = demoAssign(d, r); r.updatedAt = Date.now(); save(d);
      return out;
    },
    // S3-03 (US11): deliveries given to this rider
    onRiderJobs(uid, cb) { return sub(() => cb(Object.entries(load().reservations || {}).filter(([, v]) => v.riderUid === uid).map(([id, v]) => ({ id, ...v })))); },
    async setDelivery(id, uid) {
      const d = load(); const r = (d.reservations || {})[id];
      if (!r || r.riderUid !== uid || r.status !== "accepted" || !DELIVERY_NEXT[r.delivery]) throw resError("This delivery can't be updated now.");
      r.delivery = DELIVERY_NEXT[r.delivery]; if (r.delivery === "delivered") r.status = "collected";
      r.updatedAt = Date.now(); save(d);
    },
    // S4-01 (owner 23 Dec): staff confirm the rider picked up the order
    async staffPickedUp(id) {
      const d = load(); const r = (d.reservations || {})[id];
      if (!r || r.status !== "accepted" || r.type !== "delivery" || r.delivery !== "assigned") throw resError("This order is not waiting for the rider now.");
      r.delivery = "pickedup"; r.updatedAt = Date.now(); save(d);
    },
    async cancelReservation(id) {
      const d = load(); const r = (d.reservations || {})[id];
      if (!r || r.status !== "pending") throw resError("This reservation can't be cancelled now.");
      r.status = "cancelled"; r.updatedAt = Date.now(); save(d);
    },
    resetDemo() { localStorage.removeItem(KEY); listeners.forEach((fn) => fn()); }
  };
}

/* ---------------- Live mode (Firebase) ---------------- */
async function firebaseStore() {
  const V = "10.12.2";
  const base = `https://www.gstatic.com/firebasejs/${V}`;
  const { initializeApp } = await import(`${base}/firebase-app.js`);
  const A = await import(`${base}/firebase-auth.js`);
  const F = await import(`${base}/firebase-firestore.js`);
  const app = initializeApp(firebaseConfig);
  const auth = A.getAuth(app);
  await A.setPersistence(auth, A.browserLocalPersistence);
  const db = F.getFirestore(app);
  const statusRef = F.doc(db, "cafe", "status");
  const itemsCol = F.collection(db, "items");
  const ms = (ts) => (ts && ts.toMillis ? ts.toMillis() : (typeof ts === "number" ? ts : Date.now()));
  const mapDoc = (s) => ({ id: s.id, ...s.data(), updatedAt: ms(s.data().updatedAt) });
  const mapRes = (d) => ({ id: d.id, ...d.data(), createdAt: ms(d.data().createdAt), updatedAt: ms(d.data().updatedAt) });
  // S3-04: riders who are Available now (staff only, by the rules)
  async function availableRiderRefs() {
    const snap = await F.getDocs(F.query(F.collection(db, "riders"), F.where("available", "==", true)));
    return snap.docs.map((d) => F.doc(db, "riders", d.id));
  }

  return {
    onStatus(cb) { return F.onSnapshot(statusRef, (s) => cb(s.exists() ? { ...s.data(), updatedAt: ms(s.data().updatedAt) } : null), () => cb(null)); },
    onTodayItems(cb) {
      const q = F.query(itemsCol, F.where("onMenuDate", "in", [todayKey(), ALWAYS]));
      return F.onSnapshot(q, (snap) => cb(snap.docs.map(mapDoc)), () => cb([]));
    },
    onAllItems(cb) { return F.onSnapshot(itemsCol, (snap) => cb(snap.docs.map(mapDoc)), () => cb([])); },
    async setStatus(state, backAt) {
      await F.setDoc(statusRef, { state, backAt: state === "prayer" ? (backAt || "") : "", updatedAt: F.serverTimestamp() });
    },
    async addItem(name, stock, category = "daily", price = null) {
      const snap = await F.getDocs(F.query(itemsCol, F.where("nameLower", "==", name.toLowerCase())));
      const data = { name, nameLower: name.toLowerCase(), stock: Number(stock), category, onMenuDate: menuDateFor(category), updatedAt: F.serverTimestamp() };
      if (price !== null) data.price = price;
      if (!snap.empty) await F.updateDoc(snap.docs[0].ref, data); else await F.addDoc(itemsCol, data);
    },
    // category: the item's category, so only "Available" (daily food) has to be added again each day
    async setStock(id, stock, category = "daily") { await F.updateDoc(F.doc(db, "items", id), { stock: Number(stock), onMenuDate: menuDateFor(category), updatedAt: F.serverTimestamp() }); },
    async putOnToday(id, category = "daily") { await F.updateDoc(F.doc(db, "items", id), { onMenuDate: menuDateFor(category), updatedAt: F.serverTimestamp() }); },
    async removeFromToday(id) { await F.updateDoc(F.doc(db, "items", id), { onMenuDate: "", updatedAt: F.serverTimestamp() }); },
    // Transaction, so two staff selling at the same time never lose a sale or go below 0
    async walkInSale(id) {
      const ref = F.doc(db, "items", id); const t = todayKey();
      return F.runTransaction(db, async (tx) => {
        const snap = await tx.get(ref); if (!snap.exists()) return false;
        const it = snap.data(); if ((it.stock || 0) <= 0) return false;
        tx.update(ref, { stock: it.stock - 1, walkInDate: t, walkInCount: (it.walkInDate === t ? it.walkInCount || 0 : 0) + 1, updatedAt: F.serverTimestamp() });
        return true;
      });
    },
    // Food photo and description (public, students see them)
    async setItemDetails(id, { photo, desc, price, category, onMenu, pickupOnly }) {
      const data = { photo: photo || "", desc: desc || "", price: price === null ? F.deleteField() : price, pickupOnly: !!pickupOnly, updatedAt: F.serverTimestamp() };
      if (category) { data.category = category; if (onMenu) data.onMenuDate = menuDateFor(category); }
      await F.updateDoc(F.doc(db, "items", id), data);
    },
    // Reservations: the customer reserves from the cart; staff accept it and the stock goes down
    async createReservation({ uid, name, phone, items, type = "pickup", address = "", fee = 0, total = 0 }) {
      const ref = await F.addDoc(F.collection(db, "reservations"), {
        uid, name, phone, items, count: items.reduce((a, i) => a + i.qty, 0), type, address, fee, total, status: "pending", createdAt: F.serverTimestamp()
      });
      return ref.id;
    },
    onMyReservations(uid, cb) {
      const q = F.query(F.collection(db, "reservations"), F.where("uid", "==", uid));
      return F.onSnapshot(q, (snap) => cb(snap.docs.map(mapRes)), () => cb([]));
    },
    onReservations(cb) {
      const start = F.Timestamp.fromDate(new Date(`${todayKey()}T00:00:00+08:00`));
      const q = F.query(F.collection(db, "reservations"), F.where("createdAt", ">=", start));
      return F.onSnapshot(q, (snap) => cb(snap.docs.map(mapRes)), () => cb([]));
    },
    async setReservationStatus(id, status) {
      if (!RES_STATES.includes(status)) return;
      const rRef = F.doc(db, "reservations", id);
      // S3-04: who is available right now (read again inside the transaction, so the pick uses fresh data)
      const cands = status === "accepted" ? await availableRiderRefs() : [];
      return F.runTransaction(db, async (tx) => {
        const rs = await tx.get(rRef); if (!rs.exists()) throw resError("This reservation no longer exists.");
        const r = rs.data();
        const take = status === "accepted" && r.status === "pending";
        const give = status === "notcollected" && r.status === "accepted";
        // All reads first (Firestore rule for transactions), then all writes
        const refs = (take || give) ? r.items.map((it) => F.doc(db, "items", it.id)) : [];
        const snaps = [];
        for (const ref of refs) snaps.push(await tx.get(ref));
        const riders = [];
        if (take && r.type === "delivery") for (const ref of cands) { const sn = await tx.get(ref); if (sn.exists()) riders.push({ id: sn.id, ...sn.data() }); }
        if (take) snaps.forEach((sn, i) => {
          if (!sn.exists() || sn.data().stock < r.items[i].qty) throw resError(`Not enough ${r.items[i].name} left. Reject it or update the stock first.`);
          if (r.type === "delivery" && sn.data().pickupOnly) throw resError(pickupOnlyMsg(r.items[i].name));
        });
        snaps.forEach((sn, i) => {
          if (!sn.exists()) return;
          tx.update(refs[i], { stock: sn.data().stock + (take ? -r.items[i].qty : r.items[i].qty), updatedAt: F.serverTimestamp() });
        });
        let extra = {}, result = {};
        if (take && r.type === "delivery") {
          const pick = pickRider(riders);
          const a = assignment(pick, Date.now());
          extra = a.res;
          if (pick) { tx.update(F.doc(db, "riders", pick.id), { ...a.rider, updatedAt: F.serverTimestamp() }); result = { riderName: pick.name }; }
          else result = { waiting: true };
        }
        tx.update(rRef, { status, ...extra, updatedAt: F.serverTimestamp() });
        return result;
      });
    },
    // S3-04: try again for a delivery that is waiting for a rider
    async findRider(id) {
      const rRef = F.doc(db, "reservations", id);
      const cands = await availableRiderRefs();
      return F.runTransaction(db, async (tx) => {
        const rs = await tx.get(rRef);
        const r = rs.exists() ? rs.data() : null;
        if (!r || r.status !== "accepted" || r.type !== "delivery" || r.delivery !== "waiting") throw resError("This order doesn't need a rider now.");
        const riders = [];
        for (const ref of cands) { const sn = await tx.get(ref); if (sn.exists()) riders.push({ id: sn.id, ...sn.data() }); }
        const pick = pickRider(riders);
        if (!pick) return { waiting: true };
        const a = assignment(pick, Date.now());
        tx.update(F.doc(db, "riders", pick.id), { ...a.rider, updatedAt: F.serverTimestamp() });
        tx.update(rRef, { ...a.res, updatedAt: F.serverTimestamp() });
        return { riderName: pick.name };
      });
    },
    // S3-03 (US11): deliveries given to this rider. The rules only let the rider read their own.
    onRiderJobs(uid, cb) {
      const q = F.query(F.collection(db, "reservations"), F.where("riderUid", "==", uid));
      return F.onSnapshot(q, (snap) => cb(snap.docs.map(mapRes)), () => cb([]));
    },
    async setDelivery(id, uid, current) {
      const next = DELIVERY_NEXT[current]; if (!next) throw resError("This delivery can't be updated now.");
      const data = { delivery: next, updatedAt: F.serverTimestamp() };
      if (next === "delivered") data.status = "collected";
      await F.updateDoc(F.doc(db, "reservations", id), data);
    },
    // S4-01 (owner 23 Dec): staff confirm the rider picked up the order (only if it is still waiting for pickup)
    async staffPickedUp(id) {
      const rRef = F.doc(db, "reservations", id);
      return F.runTransaction(db, async (tx) => {
        const rs = await tx.get(rRef); if (!rs.exists()) throw resError("This reservation no longer exists.");
        const r = rs.data();
        if (r.status !== "accepted" || r.type !== "delivery" || r.delivery !== "assigned") throw resError("This order is not waiting for the rider now.");
        tx.update(rRef, { delivery: "pickedup", updatedAt: F.serverTimestamp() });
      });
    },
    async cancelReservation(id) {
      await F.updateDoc(F.doc(db, "reservations", id), { status: "cancelled", updatedAt: F.serverTimestamp() });
    },
    // Rider verification (US10). The request (with the matric card photo) can only be read by staff.
    // The rider only reads a small status document, so the photo is never public.
    // Sprint 3: the rider must be logged in, and both documents use the account's uid as their id.
    async submitRiderRequest(uid, { name, matric, phone, photo }) {
      const batch = F.writeBatch(db);
      batch.set(F.doc(db, "riderRequests", uid), { uid, name, matric, phone, photo, status: "pending", createdAt: F.serverTimestamp() });
      batch.set(F.doc(db, "riderStatus", uid), { status: "pending" });
      await batch.commit();
      return uid;
    },
    onRiderStatus(id, cb) {
      return F.onSnapshot(F.doc(db, "riderStatus", id), (s) => cb(s.exists() ? s.data().status : null), () => cb(null));
    },
    onRiderRequests(cb) {
      return F.onSnapshot(F.collection(db, "riderRequests"), (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data(), createdAt: ms(d.data().createdAt) }))), () => cb([]));
    },
    // Approving a rider who has an account also creates their rider profile (S3-01), starting as Unavailable.
    // Rejecting removes the profile, so a rejected rider can never be given a delivery.
    async setRiderStatus(id, status, req) {
      if (!RIDER_STATES.includes(status)) return;
      const batch = F.writeBatch(db);
      batch.update(F.doc(db, "riderRequests", id), { status });
      batch.set(F.doc(db, "riderStatus", id), { status });
      if (status === "approved" && req && req.uid) batch.set(F.doc(db, "riders", id), { ...newRiderProfile(req, 0), updatedAt: F.serverTimestamp() });
      if (status !== "approved") batch.delete(F.doc(db, "riders", id));
      await batch.commit();
    },
    async deleteRiderRequest(id) {
      const batch = F.writeBatch(db);
      batch.delete(F.doc(db, "riderRequests", id));
      batch.delete(F.doc(db, "riderStatus", id));
      batch.delete(F.doc(db, "riders", id));
      await batch.commit();
    },
    // S3-01 (owner 8 Dec): an approved rider shows if they are available. Only they can change it (database rules).
    onMyRider(uid, cb) {
      return F.onSnapshot(F.doc(db, "riders", uid), (s) => cb(s.exists() ? { id: s.id, ...s.data(), updatedAt: ms(s.data().updatedAt) } : null), () => cb(null));
    },
    async setAvailable(uid, available) {
      await F.updateDoc(F.doc(db, "riders", uid), { available: !!available, updatedAt: F.serverTimestamp() });
    },
    onRiders(cb) {
      return F.onSnapshot(F.collection(db, "riders"), (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data(), updatedAt: ms(d.data().updatedAt) }))), () => cb([]));
    },
    // Suggestions and feedback (owner feedback 8 Dec). Anyone can send; only staff can read or delete.
    async sendFeedback({ text, name }) {
      await F.addDoc(F.collection(db, "feedback"), { text: text.trim(), name: (name || "").trim(), createdAt: F.serverTimestamp() });
    },
    onFeedback(cb) {
      return F.onSnapshot(F.collection(db, "feedback"),
        (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data(), createdAt: ms(d.data().createdAt) })).sort((a, b) => b.createdAt - a.createdAt)),
        () => cb([]));
    },
    async deleteFeedback(id) { await F.deleteDoc(F.doc(db, "feedback", id)); },
    // A logged-in account is staff only if it has a document in the "staff" collection (added by our team)
    onAuth(cb) {
      return A.onAuthStateChanged(auth, async (u) => {
        if (!u) { cb(null); return; }
        let isStaff = false;
        try { isStaff = (await F.getDoc(F.doc(db, "staff", u.uid))).exists(); } catch (e) { isStaff = false; }
        cb({ email: u.email, uid: u.uid, isStaff });
      });
    },
    async login(email, password) { await A.signInWithEmailAndPassword(auth, email, password); },
    async logout() { await A.signOut(auth); },
    // Customer accounts (US06): the account is in Firebase Authentication, the saved details in "customers"
    async signUp({ name, phone, email, password }) {
      const cred = await A.createUserWithEmailAndPassword(auth, email, password);
      await F.setDoc(F.doc(db, "customers", cred.user.uid), { name, phone, email: cred.user.email, createdAt: F.serverTimestamp() });
    },
    onProfile(uid, cb) {
      return F.onSnapshot(F.doc(db, "customers", uid), (s) => cb(s.exists() ? { ...s.data(), createdAt: ms(s.data().createdAt) } : null), () => cb(null));
    }
  };
}

let storePromise;
export function getStore() {
  if (!storePromise) storePromise = isDemo ? Promise.resolve(demoStore()) : firebaseStore();
  return storePromise;
}
