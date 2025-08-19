import { initializeApp, getApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInAnonymously, signOut,
  signInWithEmailAndPassword, createUserWithEmailAndPassword,
  EmailAuthProvider, linkWithCredential, updateProfile, updateEmail
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import {
  getFirestore, doc, getDoc, setDoc, serverTimestamp, deleteDoc
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import {
  getStorage, ref, uploadBytes, getDownloadURL
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-storage.js";

const firebaseConfig = {
  apiKey: "AIzaSyDQkQ_5Xj_ISEyFHW6a8T1buJz8C54bZjs",
  authDomain: "quoorum-12f6f.firebaseapp.com",
  projectId: "quoorum-12f6f",
  storageBucket: "quoorum-12f6f.appspot.com",
  messagingSenderId: "1078314536605",
  appId: "1:1078314536605:web:c0613112554c4c09134e74",
  measurementId: "G-8X1C3BJ9HV"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);
console.log("[FB] Iniciado", getApp().options.projectId);

// ===== locales
const FAV_KEY = "sm_favorites_v1";
function getFavoritesLocal() {
  try { return JSON.parse(localStorage.getItem(FAV_KEY) || "[]"); }
  catch { return []; }
}
function fillFavSelect() {
  const sel = document.getElementById("profile-fav");
  if (!sel) return;
  sel.innerHTML = `<option value="">— Seleccionar —</option>`;
  for (const f of getFavoritesLocal()) {
    const opt = document.createElement("option");
    opt.value = f.id;
    opt.textContent = f.name || f.address || f.id;
    sel.appendChild(opt);
  }
}

// ===== cargar/guardar perfil
async function loadProfile(uid) {
  try {
    const snap = await getDoc(doc(db, "users", uid));
    if (!snap.exists()) return;

    const p = snap.data();
    if (p.photoURL) document.getElementById("profile-avatar").src = p.photoURL;
    if (p.firstName) document.getElementById("profile-name").value = p.firstName;
    if (p.lastName)  document.getElementById("profile-lastname").value = p.lastName;
    if (p.phone)     document.getElementById("profile-phone").value = p.phone;
    if (p.gender)    document.getElementById("profile-gender").value = p.gender;
    if (p.division)  document.getElementById("profile-division").value = p.division;

    // email en bloque logueado
    if (p.email) document.getElementById("profile-email-2").value = p.email;

    fillFavSelect();
    if (p.primaryFavorite?.id) {
      const sel = document.getElementById("profile-fav");
      if (sel) sel.value = p.primaryFavorite.id;
    }
  } catch (e) {
    console.error("[FB] loadProfile", e);
  }
}

async function saveProfile(uid) {
  const imgPrev = document.getElementById("profile-avatar");
  const fileInput = document.getElementById("profile-photo");

  const firstName = document.getElementById("profile-name").value.trim();
  const lastName  = document.getElementById("profile-lastname").value.trim();
  const phone     = document.getElementById("profile-phone").value.trim();
  const gender    = document.getElementById("profile-gender").value;
  const division  = document.getElementById("profile-division").value;

  let email;
  if (auth.currentUser?.isAnonymous) {
    email = document.getElementById("profile-email").value.trim();
  } else {
    email = document.getElementById("profile-email-2").value.trim();
  }

  let photoURL = imgPrev?.src || "";

  try {
    if (fileInput?.files?.[0]) {
      const r = ref(storage, `users/${uid}/avatar.jpg`);
      await uploadBytes(r, fileInput.files[0]);
      photoURL = await getDownloadURL(r);
      if (imgPrev) imgPrev.src = photoURL;
    }

    const favorites = getFavoritesLocal();
    const favId = document.getElementById("profile-fav").value;
    const primaryFavorite = favorites.find(f => f.id === favId) || null;

    const payload = {
      firstName, lastName, email: email || null, phone, gender, division,
      photoURL: photoURL || null,
      favorites,
      primaryFavorite: primaryFavorite ? {
        id: primaryFavorite.id,
        name: primaryFavorite.name || null,
        address: primaryFavorite.address || null,
        lat: primaryFavorite.lat ?? null, lng: primaryFavorite.lng ?? null
      } : null,
      visibility: "public",
      updatedAt: serverTimestamp(),
      createdAt: serverTimestamp()
    };
    await setDoc(doc(db, "users", uid), payload, { merge: true });

    await updateProfile(auth.currentUser, {
      displayName: `${firstName || ""} ${lastName || ""}`.trim(),
      photoURL: photoURL || undefined
    }).catch(()=>{});

    if (email && auth.currentUser && !auth.currentUser.isAnonymous) {
      await updateEmail(auth.currentUser, email).catch(()=>{});
    }

    alert("Perfil guardado ✅");
  } catch (e) {
    console.error("[FB] saveProfile", e);
    alert("No se pudo guardar el perfil (ver consola).");
  }
}

// ===== UI helpers
function openProfileModal() {
  const m = document.getElementById("profile-modal");
  m.classList.remove("hidden");
  m.setAttribute("aria-hidden", "false");
}
function closeProfileModal() {
  const m = document.getElementById("profile-modal");
  m.classList.add("hidden");
  m.setAttribute("aria-hidden", "true");
}
function renderAuthStatus(user) {
  const lbl = document.getElementById("auth-user-label");
  if (!user || user.isAnonymous) {
    lbl.textContent = "Anónimo";
  } else {
    lbl.textContent = user.email || (user.displayName || "Usuario");
  }

  // controlar visibilidad de bloques dentro del perfil
  const blockAnon   = document.getElementById("profile-auth-block");
  const blockEmail  = document.getElementById("profile-email-logged");
  const btnLogout   = document.getElementById("profile-logout");

  if (user?.isAnonymous) {
    blockAnon.classList.remove("hidden");
    blockEmail.classList.add("hidden");
    btnLogout.classList.add("hidden");
  } else {
    blockAnon.classList.add("hidden");
    blockEmail.classList.remove("hidden");
    btnLogout.classList.remove("hidden");
  }
}

// ===== acciones DOM
document.addEventListener("DOMContentLoaded", () => {
  // Abrir perfil
  document.getElementById("profile-btn")?.addEventListener("click", async () => {
    fillFavSelect();
    openProfileModal();
    const u = auth.currentUser;
    renderAuthStatus(u);
    if (u && !u.isAnonymous) await loadProfile(u.uid);
  });

  document.getElementById("profile-close")?.addEventListener("click", closeProfileModal);
  document.getElementById("profile-cancel")?.addEventListener("click", closeProfileModal);

  // file input → nombre del archivo
  const fi = document.getElementById("profile-photo");
  fi?.addEventListener("change", () => {
    const span = document.getElementById("file-name");
    span.textContent = fi.files?.[0]?.name || "Ningún archivo seleccionado";
  });

  // Guardar (crear cuenta si es anónimo)
  document.getElementById("profile-save")?.addEventListener("click", async () => {
    const u = auth.currentUser;

    if (!u) return;

    if (u.isAnonymous) {
      const email = document.getElementById("profile-email").value.trim();
      const pass  = document.getElementById("profile-pass").value;

      if (!email || !pass) {
        alert("Para crear tu cuenta, completá Email y Contraseña.");
        return;
      }

      try {
        // Vincular cuenta (no perder datos anónimos)
        const cred = EmailAuthProvider.credential(email, pass);
        await linkWithCredential(u, cred);
      } catch (e) {
        // Si el email ya existe, intentamos iniciar sesión y migrar datos manualmente
        if (e?.code === "auth/credential-already-in-use" || e?.code === "auth/email-already-in-use") {
          try {
            const { user: logged } = await signInWithEmailAndPassword(auth, email, pass);
            // ya logueado; seguimos
          } catch (e2) {
            console.error(e2);
            alert("No se pudo iniciar sesión con ese email.");
            return;
          }
        } else {
          console.error(e);
          alert("No se pudo crear la cuenta.");
          return;
        }
      }
    } else {
      // si ya logueado y cambió el email, lo actualizamos en saveProfile()
    }

    await saveProfile(auth.currentUser.uid);
    renderAuthStatus(auth.currentUser);
  });

  // Cerrar sesión desde el perfil
  document.getElementById("profile-logout")?.addEventListener("click", async () => {
    await signOut(auth);
    // Volvemos a anónimo y limpiamos UI básica
    await signInAnonymously(auth);
    document.getElementById("profile-form").reset();
    document.getElementById("profile-avatar").src = "";
    renderAuthStatus(auth.currentUser);
    alert("Sesión cerrada.");
  });
});

// ===== auth state
onAuthStateChanged(auth, async (user) => {
  if (!user) {
    await signInAnonymously(auth);
    return;
  }
  renderAuthStatus(user);
});
