/* global google */
let map, markers = [], info, autocomplete, createPlaceAutocomplete;
let allMatches = [];
let filteredMatches = null;
const LS_KEY = "squash_matches_local_v1";

/* --------- Colores por división --------- */
const DIVISION_COLORS = {
  "Primera": "#ff6b6b",
  "Segunda": "#34d399",
  "Tercera": "#60a5fa",
  "Cuarta": "#f59e0b",
  "Quinta": "#a78bfa",
  "Sexta": "#f472b6",
  "Principiantes": "#94a3b8"
};
function colorForDivision(div) { return DIVISION_COLORS[div] || "#e5e7eb"; }
function textOn(bgHex) {
  const c = bgHex.replace("#","");
  const r=parseInt(c.substr(0,2),16), g=parseInt(c.substr(2,2),16), b=parseInt(c.substr(4,2),16);
  const lumin = (0.299*r + 0.587*g + 0.114*b)/255;
  return lumin > 0.6 ? "#0b0f14" : "#fff";
}

/* --------- Estilo oscuro del mapa --------- */
const DARK_MAP_STYLES = [
  { "elementType": "geometry", "stylers": [{ "color": "#1f2937" }] },
  { "elementType": "labels.text.fill", "stylers": [{ "color": "#e5e7eb" }] },
  { "elementType": "labels.text.stroke", "stylers": [{ "color": "#111827" }] },
  { "featureType": "administrative", "elementType": "geometry", "stylers": [{ "color": "#374151" }] },
  { "featureType": "poi", "stylers": [{ "visibility": "off" }] },
  { "featureType": "transit", "stylers": [{ "visibility": "off" }] },
  { "featureType": "road", "elementType": "geometry", "stylers": [{ "color": "#374151" }] },
  { "featureType": "road", "elementType": "geometry.stroke", "stylers": [{ "color": "#1f2937" }] },
  { "featureType": "road", "elementType": "labels.text.fill", "stylers": [{ "color": "#d1d5db" }] },
  { "featureType": "water", "elementType": "geometry", "stylers": [{ "color": "#0f172a" }] },
  { "featureType": "water", "elementType": "labels.text.fill", "stylers": [{ "color": "#94a3b8" }] }
];

/* ---------- Timers ---------- */
let purgeTimer = null;

async function initMap() {
  const centerAR = { lat: -34.6037, lng: -58.3816 };

  map = new google.maps.Map(document.getElementById("map"), {
    center: centerAR,
    zoom: 5,
    styles: DARK_MAP_STYLES,
    mapTypeControl: false,
    streetViewControl: false,
    fullscreenControl: false,
    keyboardShortcuts: false
  });

  info = new google.maps.InfoWindow();

  setupSearchMode();
  setupLocateButton();
  setupCreateUI();

  await loadInitialMatches();
  loadLocalMatches();

  purgeExpiredMatches();
  renderAll();

  if (purgeTimer) clearInterval(purgeTimer);
  purgeTimer = setInterval(() => {
    const changed = purgeExpiredMatches();
    if (changed) renderAll();
  }, 60000);
}

/* ---------- Búsqueda ---------- */
let searchMode = "location";
function setupSearchMode() {
  const input = document.getElementById("place-input");
  const modeSel = document.getElementById("search-mode");
  const catSel  = document.getElementById("category-select");

  setAutocompleteEnabled(true);
  catSel.classList.add("hidden");
  input.classList.remove("hidden");

  modeSel.addEventListener("change", () => {
    searchMode = modeSel.value;
    if (searchMode === "location") {
      catSel.classList.add("hidden");
      input.classList.remove("hidden");
      input.placeholder = "Buscar club / zona…";
      input.value = "";
      filteredMatches = null;
      renderAll();
      setAutocompleteEnabled(true);
    } else {
      setAutocompleteEnabled(false);
      input.classList.add("hidden");
      catSel.classList.remove("hidden");
      catSel.value = "";
      filteredMatches = null;
      renderAll();
    }
  });

  catSel.addEventListener("change", () => {
    const v = catSel.value;
    if (!v) { filteredMatches = null; renderAll(); return; }
    const q = v.toLowerCase();
    filteredMatches = allMatches.filter(m =>
      (m.gender && m.gender.toLowerCase().includes(q)) ||
      (m.division && m.division.toLowerCase().includes(q)) ||
      (m.level && m.level.toLowerCase().includes(q))
    );
    renderAll();
  });

  function setAutocompleteEnabled(enabled) {
    if (enabled) {
      if (!autocomplete) {
        autocomplete = new google.maps.places.Autocomplete(input, {
          fields: ["geometry", "name", "formatted_address"],
          componentRestrictions: { country: ["ar", "uy", "cl", "br"] }
        });
        autocomplete.addListener("place_changed", () => {
          const place = autocomplete.getPlace();
          if (!place.geometry?.location) return;
          map.panTo(place.geometry.location);
          map.setZoom(13);
        });
      }
    } else {
      if (autocomplete) {
        google.maps.event.clearInstanceListeners(autocomplete);
        autocomplete = null;
      }
    }
  }
}

/* ---------- UBICACIÓN ACTUAL ---------- */
function setupLocateButton() {
  const btn = document.getElementById("loc-btn");
  btn.addEventListener("click", () => {
    if (!navigator.geolocation) return alert("Tu navegador no soporta geolocalización.");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        map.panTo(p);
        map.setZoom(13);
        new google.maps.Marker({
          position: p,
          map,
          title: "Estás aquí",
          icon: { path: google.maps.SymbolPath.CIRCLE, scale: 6, strokeColor:"#93c5fd", fillColor:"#93c5fd", fillOpacity:1 }
        });
      },
      () => alert("No pude obtener tu ubicación.")
    );
  });
}

/* ---------- CARGA (JSON + LOCAL) ---------- */
async function loadInitialMatches() {
  try {
    const res = await fetch("data/matches.json", { cache: "no-store" });
    if (!res.ok) throw new Error("No se pudo cargar matches.json");
    const base = await res.json();
    for (const m of base) {
      const normalized = normalizeMatch(m);
      if (isValidMatch(normalized)) allMatches.push(normalized);
    }
  } catch (e) {
    console.warn("Aviso: no se pudo cargar data/matches.json", e);
  }
}
function loadLocalMatches() {
  const raw = localStorage.getItem(LS_KEY);
  if (!raw) return;
  try {
    const arr = JSON.parse(raw);
    for (const m of arr) {
      const normalized = normalizeMatch(m);
      if (isValidMatch(normalized)) allMatches.push(normalized);
    }
  } catch (e) {
    console.warn("No se pudo parsear localStorage matches", e);
  }
}
function saveLocalMatch(newMatch) {
  const raw = localStorage.getItem(LS_KEY);
  let arr = [];
  try { arr = raw ? JSON.parse(raw) : []; } catch { arr = []; }
  arr.push(newMatch);
  localStorage.setItem(LS_KEY, JSON.stringify(arr));
}
function overwriteLocal(matches) {
  localStorage.setItem(LS_KEY, JSON.stringify(matches));
}

/* ---------- Normalización / expiración ---------- */
function isValidMatch(m) {
  return typeof m?.lat === "number" && typeof m?.lng === "number" && !!m?.title;
}
function normalizeMatch(m) {
  const name = m.owner || m.name || "Anónimo";
  let gender = m.gender || null;
  let division = m.division || null;

  if (!gender || !division) {
    if (m.level && typeof m.level === "string" && m.level.includes("-")) {
      const parts = m.level.split("-").map(s => s.trim());
      if (parts[0]) gender = parts[0];
      if (parts[1]) division = parts[1];
    }
  }
  const level = gender && division ? `${gender} - ${division}` : (m.level || "Sin categoría");

  const expiresAt = m.expiresAt || m.time || null;

  return {
    id: m.id || `imp-${Math.random().toString(36).slice(2)}`,
    title: m.title || `Partido`,
    owner: name,
    createdBy: m.createdBy || "local-user",
    gender, division, level,
    lat: Number(m.lat), lng: Number(m.lng),
    time: m.time || null,
    expiresAt,
    address: m.address || "", contact: m.contact || "",
    createdAt: m.createdAt || new Date().toISOString(),
    updatedAt: m.updatedAt || new Date().toISOString()
  };
}
function purgeExpiredMatches() {
  const now = Date.now();
  const before = allMatches.length;
  allMatches = allMatches.filter(m => {
    if (!m.expiresAt) return true;
    const t = Date.parse(m.expiresAt);
    return isNaN(t) ? true : (t > now);
  });

  const raw = localStorage.getItem(LS_KEY);
  if (raw) {
    try {
      const arr = JSON.parse(raw).filter(m => {
        const ex = m.expiresAt || m.time;
        if (!ex) return true;
        const t = Date.parse(ex);
        return isNaN(t) ? true : (t > now);
      });
      overwriteLocal(arr);
    } catch {}
  }
  return allMatches.length !== before;
}

/* ---------- Render general ---------- */
function renderAll() {
  const list = filteredMatches ?? allMatches;
  renderList(list);
  addMarkers(list);
}

/* ---------- Marcadores + agrupación ---------- */
function addMarkers(matches) {
  clearMarkers();

  const groups = new Map();
  for (const m of matches) {
    const key = `${m.lat.toFixed(6)}|${m.lng.toFixed(6)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(m);
  }

  for (const [key, arr] of groups.entries()) {
    const [lat, lng] = key.split("|").map(Number);
    const color = colorForDivision(arr[0].division);

    const marker = new google.maps.Marker({
      position: { lat, lng }, map, title: arr[0].title, icon: nicePin(color)
    });

    marker.addListener("click", () => {
      if (arr.length === 1) openSingleInfo(marker, arr[0]);
      else openGroupInfo(marker, arr);
    });

    markers.push({ id: `group-${key}`, marker, data: arr });
  }

  if (markers.length) {
    const bounds = new google.maps.LatLngBounds();
    markers.forEach(({ marker }) => bounds.extend(marker.getPosition()));
    try { map.fitBounds(bounds, { top: 80, right: 380, bottom: 40, left: 20 }); }
    catch { map.fitBounds(bounds); }
  }
}

function nicePin(color = "#60a5fa") {
  const path = "M12 2C7.58 2 4 5.58 4 10c0 5.25 6.6 11.35 7.13 11.86a1 1 0 0 0 1.37 0C13.1 21.35 20 15.25 20 10c0-4.42-3.58-8-8-8zm0 10.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z";
  return { path, fillColor: color, fillOpacity: 1, strokeColor: "#0b0f14", strokeWeight: 1.6, scale: 1.6, anchor: new google.maps.Point(12, 24) };
}

/* ---------- InfoWindow helpers (los clásicos) ---------- */
function openSingleInfo(marker, m) {
  const when = m.time ? new Date(m.time).toLocaleString() : "";
  const gdir = `https://www.google.com/maps/dir/?api=1&destination=${m.lat},${m.lng}`;
  const titleLine = `Partido de ${escapeHTML(m.owner || "Anónimo")}`;

  const badgeBg = colorForDivision(m.division);
  const badgeColor = textOn(badgeBg);
  const catHtml = m.level ? `<span class="badge" style="background:${badgeBg};color:${badgeColor}">${escapeHTML(m.level)}</span>` : "";

  const html = `
    <div class="infocard" style="background:#fff;color:#000;border:1px solid #d9d9d9;border-radius:12px;padding:10px 12px;min-width:280px;">
      <div class="title" style="color:#000;font-weight:700;margin-bottom:4px">${titleLine}</div>
      <div class="sub" style="opacity:.85;color:#000">${escapeHTML(m.address ?? "")}</div>
      ${when ? `<div class="sub" style="opacity:.85;color:#000">${when}</div>` : ""}
      <div style="margin:6px 0">${catHtml}</div>
      <div class="row">
        <a href="${gdir}" target="_blank" rel="noopener">Cómo llegar</a>
        ${m.contact ? `<a href="https://${escapeAttr(m.contact)}" target="_blank" rel="noopener">Contacto</a>` : ""}
      </div>
    </div>
  `;
  info.setContent(html);
  info.open({ map, anchor: marker });
}

function openGroupInfo(marker, arr) {
  const items = arr.map(m => {
    const bg = colorForDivision(m.division);
    const fg = textOn(bg);
    const when = m.time ? new Date(m.time).toLocaleString() : "";
    return `
      <li data-id="${m.id}" style="padding:8px;border-bottom:1px solid #e6e6e6;cursor:pointer">
        <div><strong>Partido de ${escapeHTML(m.owner || "Anónimo")}</strong>
          ${m.level ? `<span class="badge" style="background:${bg};color:${fg}">${escapeHTML(m.level)}</span>` : ""}
        </div>
        <div style="opacity:.8;color:#111">${escapeHTML(m.address ?? "")}</div>
        ${when ? `<div style="opacity:.7;font-size:.9rem;color:#111">${when}</div>` : ""}
      </li>
    `;
  }).join("");

  const html = `
    <div class="infocard" style="background:#fff;color:#000;border:1px solid #d9d9d9;border-radius:12px;padding:10px 12px;min-width:280px;">
      <div class="title" style="color:#000;font-weight:700;margin-bottom:4px">Partidos en esta ubicación</div>
      <ul style="list-style:none;margin:8px 0 0;padding:0;max-width:380px">${items}</ul>
      <div style="margin-top:6px;opacity:.7;font-size:.85rem;color:#111">Tocá uno para ver detalles.</div>
    </div>
  `;
  info.setContent(html);
  info.open({ map, anchor: marker });

  google.maps.event.addListenerOnce(info, "domready", function () {
    (document.querySelector(".gm-style-iw")?.parentElement || document).addEventListener("click", (e) => {
      const li = e.target.closest("li[data-id]");
      if (!li) return;
      const id = li.getAttribute("data-id");
      const match = arr.find(m => m.id === id);
      if (match) openSingleInfo(marker, match);
    });
  });
}

/* ---------- Lista lateral ---------- */
function renderList(matches) {
  const ul = document.getElementById("matches-list");
  ul.innerHTML = "";
  const sorted = [...matches].sort((a, b) => {
    const ta = a.time ? new Date(a.time).getTime() : 0;
    const tb = b.time ? new Date(b.time).getTime() : 0;
    return ta - tb;
  });

  sorted.forEach((m) => {
    const bg = colorForDivision(m.division);
    const fg = textOn(bg);
    const li = document.createElement("li");
    li.innerHTML = `
      <div>
        <strong>Partido de ${escapeHTML(m.owner || "Anónimo")}</strong>
        ${m.level ? `<span class="badge" style="background:${bg};color:${fg}">${escapeHTML(m.level)}</span>` : ""}
      </div>
      <div style="opacity:.7; font-size:.9rem">${escapeHTML(m.address ?? "")}</div>
      <div style="opacity:.7; font-size:.85rem">${m.time ? new Date(m.time).toLocaleString() : ""}</div>
    `;
    li.addEventListener("click", () => {
      const key = `${m.lat.toFixed(6)}|${m.lng.toFixed(6)}`;
      const found = markers.find(g => g.id === `group-${key}`);
      if (found) {
        map.panTo(found.marker.getPosition());
        map.setZoom(15);
        const groupArr = found.data;
        if (groupArr.length > 1) openGroupInfo(found.marker, groupArr);
        else openSingleInfo(found.marker, groupArr[0]);
      }
    });
    ul.appendChild(li);
  });
}

function clearMarkers() {
  for (const { marker } of markers) marker.setMap(null);
  markers = [];
}

/* ---------- Crear partido ---------- */
function setupCreateUI() {
  const fab = document.getElementById("fab-create");
  const modal = document.getElementById("create-modal");
  const btnClose = document.getElementById("modal-close");
  const btnCancel = document.getElementById("modal-cancel");
  const form = document.getElementById("create-form");

  const placeInput = document.getElementById("match-place");
  createPlaceAutocomplete = new google.maps.places.Autocomplete(placeInput, {
    fields: ["geometry", "name", "formatted_address", "place_id"],
    componentRestrictions: { country: ["ar", "uy", "cl", "br"] }
  });

  fab.addEventListener("click", () => openModal());
  btnClose.addEventListener("click", () => closeModal());
  btnCancel.addEventListener("click", () => closeModal());
  modal.addEventListener("click", (e) => { if (e.target === modal) closeModal(); });

  form.addEventListener("submit", (e) => {
    e.preventDefault();

    const place = createPlaceAutocomplete.getPlace?.();
    if (!place || !place.geometry?.location) {
      alert("Elegí una sugerencia del campo Lugar para obtener coordenadas.");
      return;
    }

    const owner = document.getElementById("match-owner").value.trim() || "Anónimo";
    const gender = document.getElementById("match-gender").value;
    const division = document.getElementById("match-division").value;
    const date = document.getElementById("match-date").value;
    const time = document.getElementById("match-time").value;
    const contact = document.getElementById("match-contact").value.trim();

    if (!date || !time) { alert("Completá día y hora."); return; }

    const iso = buildLocalISO(date, time);
    const lat = place.geometry.location.lat();
    const lng = place.geometry.location.lng();
    const address = place.formatted_address || place.name;

    const id = `loc-${Date.now()}`;
    const title = place.name ? `Partido en ${place.name}` : `Partido`;

    const nowISO = new Date().toISOString();
    const newMatch = {
      id, title, owner, createdBy: "local-user",
      gender, division, level: `${gender} - ${division}`,
      time: iso, expiresAt: iso,
      lat, lng, address, contact,
      createdAt: nowISO, updatedAt: nowISO
    };

    allMatches.push(newMatch);
    saveLocalMatch(newMatch);

    filteredMatches = null;
    purgeExpiredMatches();
    renderAll();

    const key = `${lat.toFixed(6)}|${lng.toFixed(6)}`;
    const group = markers.find(g => g.id === `group-${key}`);
    if (group) {
      map.panTo(group.marker.getPosition());
      map.setZoom(15);
      openSingleInfo(group.marker, newMatch);
    }

    closeModal();
    form.reset();
  });

  function openModal() { modal.classList.remove("hidden"); modal.setAttribute("aria-hidden", "false"); document.getElementById("match-owner").focus(); }
  function closeModal() { modal.classList.add("hidden"); modal.setAttribute("aria-hidden", "true"); }
}

/* ---------- Utils ---------- */
function buildLocalISO(dateStr, timeStr) {
  const [y, m, d] = dateStr.split("-").map(n => parseInt(n, 10));
  const [hh, mm] = timeStr.split(":").map(n => parseInt(n, 10));
  const dt = new Date(y, m - 1, d, hh, mm, 0);
  return dt.toISOString();
}
function escapeHTML(s) {
  return String(s ?? "").replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );
}
function escapeAttr(s) { return String(s ?? "").replace(/"/g, "&quot;"); }

/* ---- Helpers globales para Perfil ---- */
window.panToCoords = function(lat, lng, zoom = 14) {
  try { map.panTo({ lat, lng }); map.setZoom(zoom); } catch {}
};
window.getMapCenter = function() {
  try { const c = map.getCenter(); return { lat: c.lat(), lng: c.lng() }; } catch { return null; }
};

window.initMap = initMap;
