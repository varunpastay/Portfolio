/* ============================================================
   LIVE DEMO ACCESS REQUESTS
   Visitors request access to a gated "Live Demo" link; the
   request + the visitor's status are stored in Firestore. The
   actual demo URL is never sent to the browser until the admin
   (see admin.html) approves that specific request — enforced by
   Firestore security rules, not just hidden in the UI.
   ============================================================ */
import { auth, db } from './firebase-config.js';
import { signInAnonymously } from 'https://www.gstatic.com/firebasejs/10.13.2/firebase-auth.js';
import { doc, setDoc, getDoc, onSnapshot, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js';

let unsubscribeStatus = null;
let lastFocused = null;

signInAnonymously(auth).catch(() => { /* handled per-request below */ });

const backdrop = document.getElementById('accessModalBackdrop');
const modalBody = document.getElementById('accessModalBody');
const closeBtn = document.getElementById('accessModalClose');

function openModal() {
  if (!backdrop) return;
  lastFocused = document.activeElement;
  backdrop.classList.add('open');
  document.body.style.overflow = 'hidden';
  if (closeBtn) closeBtn.focus();
}
function closeModal() {
  if (!backdrop) return;
  backdrop.classList.remove('open');
  document.body.style.overflow = '';
  if (unsubscribeStatus) { unsubscribeStatus(); unsubscribeStatus = null; }
  if (lastFocused && typeof lastFocused.focus === 'function') lastFocused.focus();
}
if (closeBtn) closeBtn.addEventListener('click', closeModal);
if (backdrop) backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closeModal(); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && backdrop && backdrop.classList.contains('open')) closeModal();
});

document.querySelectorAll('.demo-request-btn').forEach((btn) => {
  btn.addEventListener('click', () => startRequest(btn.dataset.project, btn.dataset.title));
});

async function ensureSignedIn() {
  if (auth.currentUser) return auth.currentUser;
  const cred = await signInAnonymously(auth);
  return cred.user;
}

async function startRequest(project, title) {
  openModal();
  renderLoading(title);
  let user;
  try {
    user = await ensureSignedIn();
  } catch (e) {
    console.error('[access] sign-in failed:', e);
    renderError('Access requests are temporarily unavailable. Please use the contact form instead.');
    return;
  }

  // Projects marked openAccess skip the whole request/approval flow.
  try {
    const linkSnap = await getDoc(doc(db, 'demoLinks', project));
    if (linkSnap.exists() && linkSnap.data().openAccess === true) {
      renderStatus('approved', title, project, { autoOpened: false });
      return;
    }
  } catch (e) {
    // Not open access (or not yet permitted) — fall through to the gated flow below.
  }

  const ref = doc(db, 'accessRequests', user.uid + '_' + project);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      watchStatus(ref, project, title, snap.data().status);
    } else {
      renderForm(ref, project, title);
    }
  } catch (e) {
    console.error('[access] getDoc failed:', e);
    renderError('Access requests are temporarily unavailable. Please use the contact form instead.');
  }
}

function renderLoading(title) {
  modalBody.innerHTML = `
    <div class="access-icon pending"><i class="fas fa-spinner fa-spin"></i></div>
    <h3>Checking access…</h3>
    <p class="access-sub">${escapeHtml(title)}</p>
  `;
}

function renderForm(ref, project, title) {
  modalBody.innerHTML = `
    <div class="access-icon"><i class="fas fa-lock"></i></div>
    <h3>Request access</h3>
    <p class="access-sub">${escapeHtml(title)}</p>
    <p class="access-desc">This live demo is by invite. Tell me who you are and I'll personally review your request — you'll see the decision here in real time.</p>
    <div class="form-group"><label>Your Name</label><input type="text" id="acc-name" placeholder="Jane Doe"></div>
    <div class="form-group"><label>Your Email</label><input type="email" id="acc-email" placeholder="jane@example.com"></div>
    <div class="form-group"><label>Reason (optional)</label><textarea id="acc-reason" placeholder="Recruiter, collaborator, curious dev..."></textarea></div>
    <div id="acc-error" class="access-error"></div>
    <button class="btn-primary access-submit" id="acc-submit"><i class="fas fa-paper-plane"></i> Send Request</button>
  `;
  const nameInput = document.getElementById('acc-name');
  document.getElementById('acc-submit').addEventListener('click', () => submitRequest(ref, project, title));
  ['acc-name', 'acc-email'].forEach((id) => {
    document.getElementById(id).addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); submitRequest(ref, project, title); }
    });
  });
  if (nameInput) nameInput.focus();
}

async function submitRequest(ref, project, title) {
  const name = document.getElementById('acc-name').value.trim();
  const email = document.getElementById('acc-email').value.trim();
  const reason = document.getElementById('acc-reason').value.trim();
  const err = document.getElementById('acc-error');
  if (!name) { err.textContent = 'Please enter your name.'; return; }
  if (!email) { err.textContent = 'Please enter your email.'; return; }
  err.textContent = '';
  const btn = document.getElementById('acc-submit');
  btn.disabled = true;
  btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Sending...';
  try {
    await setDoc(ref, {
      name, email, reason,
      project, projectTitle: title,
      requesterUid: auth.currentUser.uid,
      status: 'pending',
      createdAt: serverTimestamp(),
    });
    notifyOwner(name, email, reason, title);
    watchStatus(ref, project, title, 'pending');
  } catch (e) {
    btn.disabled = false;
    btn.innerHTML = '<i class="fas fa-paper-plane"></i> Send Request';
    err.textContent = 'Could not send your request. Please try again or use the contact form.';
  }
}

function notifyOwner(name, email, reason, title) {
  if (typeof emailjs === 'undefined') return;
  const adminUrl = location.origin + location.pathname.replace(/index\.html$/, '') + 'admin.html';
  emailjs.send('service_yxug1ym', 'template_tj94b5d', {
    name: 'Portfolio Access Request',
    email,
    subject: `Demo access request: ${title}`,
    message: `${name} (${email}) requested access to "${title}".\nReason: ${reason || '—'}\n\nReview it: ${adminUrl}`,
  }).catch(() => {});
}

function watchStatus(ref, project, title, initialStatus) {
  const openState = { autoOpened: false };
  renderStatus(initialStatus, title, project, openState);
  if (unsubscribeStatus) unsubscribeStatus();
  unsubscribeStatus = onSnapshot(ref, (snap) => {
    if (!snap.exists()) return;
    renderStatus(snap.data().status, title, project, openState);
  });
}

async function renderStatus(status, title, project, openState) {
  if (status === 'pending') {
    modalBody.innerHTML = `
      <div class="access-icon pending"><i class="fas fa-hourglass-half"></i></div>
      <h3>Request sent</h3>
      <p class="access-sub">${escapeHtml(title)}</p>
      <p class="access-desc">I've been notified and will review it shortly. Leave this open — it updates automatically the moment I decide, or just check back later.</p>
    `;
  } else if (status === 'denied') {
    modalBody.innerHTML = `
      <div class="access-icon denied"><i class="fas fa-times-circle"></i></div>
      <h3>Not approved</h3>
      <p class="access-desc">This request wasn't approved. Feel free to reach out via the contact form if you'd like to follow up.</p>
    `;
  } else if (status === 'approved') {
    modalBody.innerHTML = `
      <div class="access-icon approved"><i class="fas fa-check-circle"></i></div>
      <h3>Access approved!</h3>
      <p class="access-desc">You're in. Click below to open the live demo.</p>
      <div id="acc-open-slot"><i class="fas fa-spinner fa-spin"></i></div>
    `;
    try {
      const linkSnap = await getDoc(doc(db, 'demoLinks', project));
      const url = linkSnap.exists() ? linkSnap.data().url : null;
      const slot = document.getElementById('acc-open-slot');
      if (slot) {
        slot.innerHTML = url
          ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener" class="btn-primary access-open">Open Live Demo <i class="fas fa-arrow-right"></i></a>`
          : '<p class="access-error">Link not configured yet — check back soon.</p>';
      }
      if (url && openState && !openState.autoOpened) {
        openState.autoOpened = true;
        const win = window.open(url, '_blank', 'noopener');
        if (!win && slot) {
          const note = document.createElement('p');
          note.className = 'access-desc';
          note.style.cssText = 'margin-top:10px;font-size:0.8rem;';
          note.textContent = "Your browser blocked the automatic redirect — use the button above.";
          slot.after(note);
        }
      }
    } catch (e) {
      const slot = document.getElementById('acc-open-slot');
      if (slot) slot.innerHTML = '<p class="access-error">Could not load the link. Please refresh.</p>';
    }
  }
}

function renderError(msg) {
  modalBody.innerHTML = `
    <div class="access-icon denied"><i class="fas fa-exclamation-triangle"></i></div>
    <h3>Something went wrong</h3>
    <p class="access-desc">${escapeHtml(msg)}</p>
  `;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
