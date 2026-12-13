// US10: a student registers as a rider and is verified by cafe staff (matric card photo)
// Sprint 3: the rider uses their student account, and an approved rider shows if they are available (S3-01)
import { getStore, cleanName, validateRider, tripsToday } from "./store.js";
import { $, demoBanner, registerSW, toast } from "./ui.js";

demoBanner();
registerSW();

// Sprint 2 kept the request id on the phone. Sprint 3 uses the account instead, so the old key is removed.
try { localStorage.removeItem("andiks-rider-id"); } catch (e) { /* ignore */ }

const RESULT = {
  pending:  { badge: "Waiting for approval", title: "Request sent", text: "Cafe staff will check your matric card. Open this page again later to see the result." },
  rejected: { badge: "Not approved", title: "Request rejected", text: "Cafe staff could not verify your matric card. You can register again with a clearer photo.", again: true }
};
const PANELS = ["#rider-loading", "#rider-login", "#rider-staff", "#rider-form", "#rider-result", "#rider-duty"];
function show(id) { PANELS.forEach((p) => { $(p).hidden = p !== id; }); }

let photoData = "";

// Make the photo small enough to save (max 1000px, JPEG), on the phone before sending
function shrink(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      let quality = 0.72, max = 1000, out = "";
      for (let i = 0; i < 5; i++) {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        out = c.toDataURL("image/jpeg", quality);
        if (out.length <= 450000) break;
        max = Math.round(max * 0.8); quality -= 0.08;
      }
      URL.revokeObjectURL(url);
      out.length <= 650000 ? resolve(out) : reject(new Error("too-big"));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("not-image")); };
    img.src = url;
  });
}

function showResult(state) {
  const r = RESULT[state] || RESULT.pending;
  show("#rider-result");
  const box = $("#rider-result"); box.dataset.state = state;
  $("#result-badge").textContent = r.badge; $("#result-title").textContent = r.title; $("#result-text").textContent = r.text;
  $("#rider-again").hidden = !r.again;
}

function renderDuty(p) {
  if (!p) {
    $("#duty-now").textContent = "Your rider profile is not ready yet. Please ask the cafe staff.";
    document.querySelectorAll("#rider-duty .seg").forEach((b) => { b.disabled = true; });
    return;
  }
  $("#duty-hello").textContent = `Hi, ${String(p.name || "Rider").split(" ")[0]}`;
  document.querySelectorAll("#rider-duty .seg").forEach((b) => {
    const on = (b.dataset.avail === "1") === !!p.available;
    b.disabled = false; b.classList.toggle("active", on); b.setAttribute("aria-checked", on);
  });
  $("#duty-now").textContent = p.available ? "You are Available. The cafe can give you deliveries." : "You are Unavailable. You will not get deliveries.";
  const n = tripsToday(p);
  $("#duty-trips").textContent = `Trips today: ${n}`;
}

getStore().then((store) => {
  let user = null, stopStatus = null, stopRider = null, prefilled = false;
  const stopAll = () => { if (stopStatus) stopStatus(); if (stopRider) stopRider(); stopStatus = stopRider = null; };

  function showForm() {
    show("#rider-form");
    if (prefilled || !store.onProfile) return;
    prefilled = true;
    // Fill in the saved name and phone from the student account
    const stop = store.onProfile(user.uid, (p) => {
      if (p) { if (!$("#r-name").value) $("#r-name").value = p.name || ""; if (!$("#r-phone").value) $("#r-phone").value = p.phone || ""; }
      setTimeout(() => stop && stop(), 0);
    });
  }

  store.onAuth((u) => {
    stopAll(); user = u; prefilled = false;
    if (!u) { show("#rider-login"); return; }
    if (u.isStaff) { show("#rider-staff"); return; }
    stopStatus = store.onRiderStatus(u.uid, (status) => {
      if (stopRider && status !== "approved") { stopRider(); stopRider = null; }
      if (!status) { showForm(); return; }
      if (status === "approved") {
        show("#rider-duty");
        if (!stopRider) stopRider = store.onMyRider(u.uid, renderDuty);
        return;
      }
      showResult(status);
    });
  });

  $("#r-photo").addEventListener("change", async (e) => {
    const err = $("#rider-error"); err.hidden = true;
    const file = e.target.files && e.target.files[0];
    photoData = ""; $("#r-preview").hidden = true;
    if (!file) return;
    try {
      photoData = await shrink(file);
      $("#r-preview").src = photoData; $("#r-preview").hidden = false;
      $("#r-photo-btn").textContent = "Change photo";
    } catch (ex) {
      err.textContent = "This file is not a photo we can use. Please choose another one."; err.hidden = false;
    }
  });

  $("#rider-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = $("#rider-error"); err.hidden = true;
    if (!user) { show("#rider-login"); return; }
    const data = {
      name: cleanName($("#r-name").value),
      matric: $("#r-matric").value.trim().toUpperCase(),
      phone: $("#r-phone").value.replace(/[\s-]/g, ""),
      photo: photoData
    };
    const problem = validateRider(data);
    if (problem) { err.textContent = problem; err.hidden = false; return; }
    const btn = $("#rider-btn"); btn.disabled = true; btn.textContent = "Sending…";
    try {
      await store.submitRiderRequest(user.uid, data);
    } catch (ex) {
      err.textContent = ex.userMessage || "Couldn't send your request. Check your connection and try again."; err.hidden = false;
    } finally { btn.disabled = false; btn.textContent = "Send for verification"; }
  });

  $("#rider-again").addEventListener("click", () => {
    photoData = "";
    $("#rider-form").reset(); $("#r-preview").hidden = true; $("#r-photo-btn").textContent = "Take or choose a photo";
    prefilled = false; showForm();
  });

  // S3-01: switch available / unavailable
  $("#rider-duty").addEventListener("click", async (e) => {
    const b = e.target.closest(".seg"); if (!b || !user || b.classList.contains("active")) return;
    const want = b.dataset.avail === "1";
    document.querySelectorAll("#rider-duty .seg").forEach((x) => { x.disabled = true; });
    try { await store.setAvailable(user.uid, want); toast(want ? "You are Available" : "You are Unavailable"); }
    catch (ex) { toast("Couldn't save. Check your connection and try again.", "err"); }
    finally { document.querySelectorAll("#rider-duty .seg").forEach((x) => { x.disabled = false; }); }
  });
});
