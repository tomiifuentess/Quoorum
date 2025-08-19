/* ===== Perfil & Favoritos (localStorage) ===== */
const PROFILE_KEY = "sm_profile_v1";
const FAV_KEY = "sm_favorites_v1";

let favAutocomplete = null;

document.addEventListener("DOMContentLoaded", () => {
  // Botones abrir/cerrar perfil
  const btnOpen = document.getElementById("profile-btn");
  const modal = document.getElementById("profile-modal");
  const btnClose = document.getElementById("profile-close");
  const btnCancel = document.getElementById("profile-cancel");
  const btnSave = document.getElementById("profile-save");

  btnOpen.addEventListener("click", openProfile);
  btnClose.addEventListener("click", closeProfile);
  btnCancel.addEventListener("click", closeProfile);
  modal.addEventListener("click", (e) => { if (e.target === modal) closeProfile(); });
  btnSave.addEventListener("click", saveProfile);

  // Foto
  const file = document.getElementById("profile-photo");
  file.addEventListener("change", handlePhoto);

  // Rating
  const rating = document.getElementById("rating");
  rating.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-rate]");
    if (!btn) return;
    const val = parseInt(btn.dataset.rate, 10);
    setRating(val);
  });

  // Favoritos
  setupFavsUI();

  // Pre-cargar perfil guardado
  loadProfileIntoForm();
  renderFavorites();

  function openProfile() {
    loadProfileIntoForm();
    renderFavorites();
    modal.classList.remove("hidden");
    modal.setAttribute("aria-hidden", "false");
  }
  function closeProfile() {
    modal.classList.add("hidden");
    modal.setAttribute("aria-hidden", "true");
  }
});

/* ---------- Foto ---------- */
function handlePhoto(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  const img = document.getElementById("profile-avatar");
  const reader = new FileReader();
  reader.onload = () => { img.src = reader.result; };
  reader.readAsDataURL(file);
}

/* ---------- Rating ---------- */
function setRating(value) {
  const el = document.getElementById("rating");
  [...el.querySelectorAll("button")].forEach(btn => {
    const v = parseInt(btn.dataset.rate, 10);
    btn.classList.toggle("active", v <= value);
  });
  el.dataset.value = String(value);
}

/* ---------- Load/Save Perfil ---------- */
function loadProfileIntoForm() {
  const p = getProfile();
  document.getElementById("profile-avatar").src = p.photo || "";
  document.getElementById("profile-name").value = p.name || "";
  document.getElementById("profile-phone").value = p.phone || "";
  document.getElementById("profile-gender").value = p.gender || "Caballeros";
  document.getElementById("profile-division").value = p.division || "Principiantes";
  setRating(p.rating || 0);
}
function saveProfile() {
  const photo = document.getElementById("profile-avatar").src || "";
  const name = document.getElementById("profile-name").value.trim();
  const phone = document.getElementById("profile-phone").value.trim();
  const gender = document.getElementById("profile-gender").value;
  const division = document.getElementById("profile-division").value;
  const rating = parseInt(document.getElementById("rating").dataset.value || "0", 10);

  const profile = { photo, name, phone, gender, division, rating, updatedAt: new Date().toISOString() };
  localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));

  // También, si existe “Crear partido”, rellenar por conveniencia
  const owner = document.getElementById("match-owner");
  if (owner && !owner.value && name) owner.value = name;

  alert("Perfil guardado ✅");
  document.getElementById("profile-modal").classList.add("hidden");
  document.getElementById("profile-modal").setAttribute("aria-hidden","true");
}
function getProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
}

/* ---------- Favoritos ---------- */
function setupFavsUI() {
  const input = document.getElementById("fav-input");
  const btnAdd = document.getElementById("fav-add");
  const btnCenter = document.getElementById("fav-add-center");

  // Autocomplete de Google Places para favoritos
  if (window.google?.maps?.places) {
    favAutocomplete = new google.maps.places.Autocomplete(input, {
      fields: ["geometry", "name", "formatted_address"],
    });
  }

  btnAdd.addEventListener("click", (e) => {
    e.preventDefault();
    addFavoriteFromInput();
  });

  btnCenter.addEventListener("click", (e) => {
    e.preventDefault();
    const pos = window.getMapCenter?.();
    if (!pos) return alert("El mapa no está listo todavía.");
    const name = "Centro del mapa";
    addFavorite({ name, address: "", lat: pos.lat, lng: pos.lng });
  });
}

function addFavoriteFromInput() {
  const input = document.getElementById("fav-input");
  const place = favAutocomplete?.getPlace?.();
  if (place && place.geometry?.location) {
    addFavorite({
      name: place.name || "Favorito",
      address: place.formatted_address || "",
      lat: place.geometry.location.lat(),
      lng: place.geometry.location.lng()
    });
    input.value = "";
    favAutocomplete?.set("place", null);
  } else {
    // Si no eligió sugerencia, aceptar texto plano sin coords
    const txt = input.value.trim();
    if (!txt) return;
    addFavorite({ name: txt, address: "", lat: null, lng: null });
    input.value = "";
  }
}

function addFavorite(fav) {
  const list = getFavorites();
  const id = `fav-${Date.now()}`;
  list.push({ id, ...fav });
  localStorage.setItem(FAV_KEY, JSON.stringify(list));
  renderFavorites();
}

function removeFavorite(id) {
  const list = getFavorites().filter(f => f.id !== id);
  localStorage.setItem(FAV_KEY, JSON.stringify(list));
  renderFavorites();
}

function renderFavorites() {
  const ul = document.getElementById("fav-list");
  if (!ul) return;
  ul.innerHTML = "";
  const list = getFavorites();
  if (!list.length) {
    ul.innerHTML = `<li style="justify-content:center;color:var(--text-dim)">Sin favoritos aún</li>`;
    return;
  }
  list.forEach(f => {
    const li = document.createElement("li");
    const clickGo = (!!f.lat && !!f.lng) ? "" : "disabled";
    li.innerHTML = `
      <div class="meta">
        <span class="title">${escapeHTML(f.name || "Favorito")}</span>
        <span class="coords">${f.lat && f.lng ? `${f.lat.toFixed(5)}, ${f.lng.toFixed(5)}` : (escapeHTML(f.address || ""))}</span>
      </div>
      <div class="row-buttons">
        <button class="btn" data-go="${f.id}" ${clickGo}>Ir</button>
        <button class="btn ghost" data-del="${f.id}">Borrar</button>
      </div>
    `;
    ul.appendChild(li);
  });

  // Delegación de eventos
  ul.addEventListener("click", (e) => {
    const goBtn = e.target.closest("button[data-go]");
    const delBtn = e.target.closest("button[data-del]");
    if (goBtn) {
      const id = goBtn.getAttribute("data-go");
      const fav = getFavorites().find(x => x.id === id);
      if (fav && fav.lat && fav.lng) {
        window.panToCoords?.(fav.lat, fav.lng, 15);
      }
    }
    if (delBtn) {
      const id = delBtn.getAttribute("data-del");
      removeFavorite(id);
    }
  }, { once: true }); // rehacemos el listener en cada render
}

function getFavorites() {
  try {
    const raw = localStorage.getItem(FAV_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

/* Util chiquita (reutilizamos las de maps si existen) */
function escapeHTML(s){
  return String(s ?? "").replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );
}
