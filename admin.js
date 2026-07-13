/* ============================================================
   ADMIN DASHBOARD — approve/deny live-demo access requests and
   manage the (otherwise never-shipped-to-the-browser) demo URLs.
   Gated purely by Firestore security rules matching ADMIN_EMAIL —
   this page has no special privilege on its own.
   ============================================================ */
import { auth, db, ADMIN_EMAIL } from './firebase-config.js';
import { signInWithEmailAndPassword, onAuthStateChanged, signOut, setPersistence, browserLocalPersistence } from 'https://www.gstatic.com/firebasejs/10.13.2/firebase-auth.js';
import { collection, query, orderBy, onSnapshot, doc, updateDoc, setDoc, getDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js';

// Stay signed in across visits/restarts on this browser until an explicit
// Sign Out — so opening admin.html again doesn't ask for the password again.
setPersistence(auth, browserLocalPersistence).catch(() => {});

const loginView = document.getElementById('loginView');
const dashView = document.getElementById('dashView');
const errEl = document.getElementById('admin-error');
let unsubRequests = null;

document.getElementById('admin-login-btn').addEventListener('click', async () => {
  const email = document.getElementById('admin-email').value.trim();
  const pass = document.getElementById('admin-pass').value;
  errEl.textContent = '';
  try {
    await signInWithEmailAndPassword(auth, email, pass);
  } catch (e) {
    errEl.textContent = 'Sign-in failed. Check your email and password.';
  }
});

document.getElementById('signout-btn').addEventListener('click', () => {
  if (unsubRequests) { unsubRequests(); unsubRequests = null; }
  signOut(auth);
});

onAuthStateChanged(auth, (user) => {
  if (user && user.email === ADMIN_EMAIL) {
    loginView.style.display = 'none';
    dashView.style.display = 'block';
    loadRequests();
    loadDemoLinks();
  } else {
    dashView.style.display = 'none';
    loginView.style.display = 'block';
    if (user) {
      errEl.textContent = 'This account is not authorized for admin access.';
      signOut(auth);
    }
  }
});

function loadRequests() {
  const q = query(collection(db, 'accessRequests'), orderBy('createdAt', 'desc'));
  unsubRequests = onSnapshot(q, (snap) => {
    const list = document.getElementById('requestsList');
    if (snap.empty) { list.innerHTML = '<p class="empty-note">No requests yet.</p>'; return; }
    list.innerHTML = '';
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      const when = d.createdAt && d.createdAt.toDate ? d.createdAt.toDate().toLocaleString() : '—';
      const card = document.createElement('div');
      card.className = 'req-card';
      card.innerHTML = `
        <div class="req-card-head">
          <div>
            <strong style="color:var(--ink)">${escapeHtml(d.name || '—')}</strong>
            <div style="color:var(--mid); font-size:0.85rem;">${escapeHtml(d.email || '—')}</div>
          </div>
          <span class="req-badge ${escapeHtml(d.status)}">${escapeHtml(d.status)}</span>
        </div>
        <div style="margin-top:10px; font-size:0.88rem; color:var(--ink2);"><strong>${escapeHtml(d.projectTitle || d.project)}</strong></div>
        ${d.reason ? `<div style="margin-top:6px; font-size:0.85rem; color:var(--mid);">"${escapeHtml(d.reason)}"</div>` : ''}
        <div style="margin-top:8px; font-size:0.75rem; color:var(--muted);">${when}</div>
        <div class="req-actions">
          <button class="approve" data-action="approved">Approve</button>
          <button class="deny" data-action="denied">Deny</button>
        </div>
      `;
      card.querySelectorAll('.req-actions button').forEach((btn) => {
        btn.addEventListener('click', async () => {
          card.querySelectorAll('.req-actions button').forEach((b) => (b.disabled = true));
          try {
            await updateDoc(doc(db, 'accessRequests', docSnap.id), { status: btn.dataset.action, decidedAt: serverTimestamp() });
          } catch (e) {
            card.querySelectorAll('.req-actions button').forEach((b) => (b.disabled = false));
          }
        });
      });
      list.appendChild(card);
    });
  });
}

function loadDemoLinks() {
  ['lms', 'resto', 'agri', 'steg'].forEach(async (p) => {
    try {
      const snap = await getDoc(doc(db, 'demoLinks', p));
      const input = document.getElementById('link-' + p);
      const checkbox = document.getElementById('open-' + p);
      const row = document.getElementById('row-' + p);
      if (snap.exists()) {
        if (input) input.value = snap.data().url || '';
        const isOpen = !!snap.data().openAccess;
        if (checkbox) checkbox.checked = isOpen;
        if (row) row.classList.toggle('is-open', isOpen);
      }
    } catch (e) { /* not created yet — leave blank */ }
  });

  document.querySelectorAll('.open-toggle input').forEach((checkbox) => {
    checkbox.addEventListener('change', () => {
      const row = checkbox.closest('.demo-link-row');
      if (row) row.classList.toggle('is-open', checkbox.checked);
    });
  });

  document.querySelectorAll('.demo-link-row button').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const p = btn.dataset.project;
      const url = document.getElementById('link-' + p).value.trim();
      const openAccess = document.getElementById('open-' + p).checked;
      const original = btn.textContent;
      btn.textContent = 'Saving...';
      btn.disabled = true;
      try {
        await setDoc(doc(db, 'demoLinks', p), { url, openAccess }, { merge: true });
        btn.textContent = 'Saved ✓';
      } catch (e) {
        btn.textContent = 'Failed';
      }
      setTimeout(() => { btn.textContent = original; btn.disabled = false; }, 1500);
    });
  });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
