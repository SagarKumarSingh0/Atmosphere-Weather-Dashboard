/**
 * Complete Feedback & Reviews System
 * - Primary storage: Serverless Backend API (/api/feedback) backed by cloud DB (Vercel KV / Supabase)
 * - Automatic graceful fallback: localStorage when run offline or without a live serverless route
 * - Strict client & server validation, duplicate prevention, zero fake reviews, email privacy protection,
 *   and Admin Moderation Mode (filter by category + delete inappropriate entries).
 */
const FeedbackSystem = (() => {
  const API_ENDPOINT = '/api/feedback';
  const LOCAL_KEY = 'wd_feedback_entries_v1';
  const DUP_KEY = 'wd_last_feedback_fingerprint';
  const LOCAL_DEV_ADMIN_PASSKEY = 'admin123'; // Used only when running offline without backend ADMIN_SECRET

  const RATING_LABELS = {
    1: '1 Star — Needs Improvement',
    2: '2 Stars — Fair',
    3: '3 Stars — Good',
    4: '4 Stars — Great',
    5: '5 Stars — Outstanding!',
  };

  let state = {
    entries: [],
    selectedCategory: 'All',
    selectedRating: 0,
    isSubmitting: false,
    backendConnected: false,
    isAdmin: false,
    adminPasskey: '',
  };

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, (m) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[m]));
  }

  function formatDate(iso) {
    try {
      return new Intl.DateTimeFormat('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      }).format(new Date(iso));
    } catch {
      return 'Recently';
    }
  }

  function updateStorageBadge(connected, label) {
    const dot = document.querySelector('#storageIndicator .status-dot');
    const text = document.getElementById('storageIndicatorText');
    if (dot) dot.classList.toggle('fallback', !connected);
    if (text) text.textContent = label;
  }

  // Load genuine feedback (never injects fake reviews)
  async function loadFeedback() {
    try {
      const res = await fetch(API_ENDPOINT, { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error('API unavailable');
      const data = await res.json();
      if (!Array.isArray(data.items)) throw new Error('Invalid API payload');

      state.backendConnected = true;
      state.entries = data.items;
      updateStorageBadge(true, `Cloud database connected (${data.storage || 'API'})`);
    } catch {
      state.backendConnected = false;
      const saved = JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]');
      state.entries = Array.isArray(saved) ? saved : [];
      updateStorageBadge(false, 'Local fallback mode (deploy on Vercel to enable cloud DB)');
    }
    renderFeedbackSection();
  }

  function renderFeedbackSection() {
    const listEl = document.getElementById('feedbackList');
    const emptyEl = document.getElementById('emptyFeedbackState');
    const avgEl = document.getElementById('avgRatingValue');
    const starsEl = document.getElementById('avgRatingStars');
    const countEl = document.getElementById('totalFeedbackCount');

    const total = state.entries.length;
    const avg = total > 0
      ? state.entries.reduce((sum, item) => sum + Number(item.rating || 0), 0) / total
      : 0;

    if (avgEl) avgEl.textContent = avg.toFixed(1);
    if (countEl) countEl.textContent = String(total);
    if (starsEl) {
      const rounded = Math.round(avg);
      starsEl.textContent = '★'.repeat(rounded) + '☆'.repeat(5 - rounded);
    }

    const filtered = state.selectedCategory === 'All'
      ? state.entries
      : state.entries.filter((item) => item.category === state.selectedCategory);

    if (!filtered.length) {
      if (listEl) listEl.innerHTML = '';
      if (emptyEl) {
        emptyEl.classList.remove('hidden');
        const title = document.getElementById('emptyFeedbackTitle');
        const desc = document.getElementById('emptyFeedbackDesc');
        if (total === 0) {
          title.textContent = 'No feedback submitted yet';
          desc.textContent = 'We display only genuine user submissions — never fabricated reviews. Be the first to share your experience!';
        } else {
          title.textContent = `No submissions in "${state.selectedCategory}"`;
          desc.textContent = 'Switch categories or share new feedback under this category.';
        }
      }
      return;
    }

    emptyEl?.classList.add('hidden');
    if (!listEl) return;

    // Never expose private email addresses publicly
    listEl.innerHTML = filtered
      .map((item) => {
        const safeName = escapeHtml(item.name && item.name.trim() ? item.name.trim() : 'Anonymous User');
        const safeCategory = escapeHtml(item.category || 'General Feedback');
        const safeMsg = escapeHtml(item.message || '');
        const ratingNum = Math.min(5, Math.max(1, Number(item.rating) || 5));
        const stars = '★'.repeat(ratingNum) + '☆'.repeat(5 - ratingNum);

        return `
          <article class="glass-card feedback-card" data-id="${escapeHtml(item.id)}">
            <div>
              <div class="feedback-card-top">
                <div>
                  <div class="feedback-author">${safeName}</div>
                  <div class="feedback-date">${formatDate(item.createdAt)}</div>
                </div>
                <span class="category-badge">${safeCategory}</span>
              </div>
              <div class="feedback-stars" aria-label="${ratingNum} out of 5 stars" style="margin:10px 0 8px;">${stars}</div>
              <p class="feedback-message">${safeMsg}</p>
            </div>
            ${state.isAdmin ? `
              <div class="feedback-card-footer">
                <button type="button" class="btn-danger delete-fb-btn" data-id="${escapeHtml(item.id)}">
                  Delete Submission
                </button>
              </div>` : ''}
          </article>
        `;
      })
      .join('');

    if (state.isAdmin) {
      listEl.querySelectorAll('.delete-fb-btn').forEach((btn) => {
        btn.addEventListener('click', () => deleteFeedback(btn.dataset.id));
      });
    }
  }

  async function deleteFeedback(id) {
    if (!id) return;
    if (!confirm('Permanently delete this feedback submission?')) return;

    if (state.backendConnected) {
      try {
        const res = await fetch(`${API_ENDPOINT}?id=${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: { 'x-admin-key': state.adminPasskey },
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          window.showToast?.(data.error || 'Failed to delete entry (check admin passkey).');
          return;
        }
        state.entries = state.entries.filter((item) => item.id !== id);
        renderFeedbackSection();
        window.showToast?.('Feedback deleted.');
      } catch {
        window.showToast?.('Network error while deleting feedback.');
      }
    } else {
      state.entries = state.entries.filter((item) => item.id !== id);
      localStorage.setItem(LOCAL_KEY, JSON.stringify(state.entries));
      renderFeedbackSection();
      window.showToast?.('Feedback deleted from local storage.');
    }
  }

  // Modal Open / Close
  function openFeedbackModal() {
    const modal = document.getElementById('feedbackModal');
    document.getElementById('feedbackFormView')?.classList.remove('hidden');
    document.getElementById('feedbackSuccessView')?.classList.add('hidden');
    modal?.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    document.getElementById('fbName')?.focus();
  }

  function closeFeedbackModal() {
    document.getElementById('feedbackModal')?.classList.add('hidden');
    document.body.style.overflow = '';
  }

  function resetForm() {
    const form = document.getElementById('feedbackForm');
    form?.reset();
    state.selectedRating = 0;
    paintStars(0);
    document.getElementById('ratingHint').textContent = 'Select a rating';
    document.getElementById('fbCharCounter').textContent = '0 / 1000';
    clearErrors();
  }

  function clearErrors() {
    ['fbEmailError', 'fbRatingError', 'fbMessageError'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.textContent = '';
    });
    const alert = document.getElementById('fbFormAlert');
    if (alert) {
      alert.textContent = '';
      alert.classList.add('hidden');
    }
  }

  function paintStars(rating, isHover = false) {
    document.querySelectorAll('#starRatingInput .star-btn').forEach((btn) => {
      const val = Number(btn.dataset.rating);
      btn.classList.toggle(isHover ? 'hovered' : 'active', val <= rating);
      if (!isHover) btn.classList.remove('hovered');
    });
  }

  function validateForm() {
    clearErrors();
    let valid = true;

    const email = document.getElementById('fbEmail').value.trim();
    const message = document.getElementById('fbMessage').value.trim();

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      document.getElementById('fbEmailError').textContent = 'Please enter a valid email address or leave blank.';
      valid = false;
    }

    if (state.selectedRating < 1 || state.selectedRating > 5) {
      document.getElementById('fbRatingError').textContent = 'Please select a star rating between 1 and 5.';
      valid = false;
    }

    if (!message) {
      document.getElementById('fbMessageError').textContent = 'Feedback message is required.';
      valid = false;
    } else if (message.length < 10) {
      document.getElementById('fbMessageError').textContent = `Please write at least 10 characters (${10 - message.length} more needed).`;
      valid = false;
    } else if (message.length > 1000) {
      document.getElementById('fbMessageError').textContent = 'Feedback message must not exceed 1000 characters.';
      valid = false;
    }

    // Duplicate submission check
    const fingerprint = `${document.getElementById('fbCategory').value}|${state.selectedRating}|${message.toLowerCase()}`;
    const lastFp = sessionStorage.getItem(DUP_KEY);
    if (valid && lastFp === fingerprint) {
      const alert = document.getElementById('fbFormAlert');
      alert.textContent = 'It looks like you already submitted this exact feedback.';
      alert.classList.remove('hidden');
      valid = false;
    }

    return { valid, fingerprint };
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (state.isSubmitting) return;

    const { valid, fingerprint } = validateForm();
    if (!valid) return;

    const payload = {
      name: document.getElementById('fbName').value.trim(),
      email: document.getElementById('fbEmail').value.trim(),
      category: document.getElementById('fbCategory').value,
      rating: state.selectedRating,
      message: document.getElementById('fbMessage').value.trim(),
    };

    state.isSubmitting = true;
    const submitBtn = document.getElementById('submitFeedbackBtn');
    const btnText = submitBtn.querySelector('.btn-text');
    const spinner = submitBtn.querySelector('.btn-spinner');
    submitBtn.disabled = true;
    btnText.textContent = 'Submitting...';
    spinner.classList.remove('hidden');

    try {
      let savedEntry = null;

      if (state.backendConnected) {
        const res = await fetch(API_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Submission failed.');
        savedEntry = data.item;
      } else {
        // Temporary localStorage fallback (email intentionally stripped from public stored object)
        await new Promise((r) => setTimeout(r, 450));
        savedEntry = {
          id: `fb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          name: payload.name || 'Anonymous User',
          category: payload.category,
          rating: payload.rating,
          message: payload.message,
          createdAt: new Date().toISOString(),
        };
        const currentLocal = JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]');
        currentLocal.unshift(savedEntry);
        localStorage.setItem(LOCAL_KEY, JSON.stringify(currentLocal));
      }

      sessionStorage.setItem(DUP_KEY, fingerprint);
      state.entries.unshift(savedEntry);
      renderFeedbackSection();

      // Show animated success state
      document.getElementById('feedbackFormView').classList.add('hidden');
      document.getElementById('feedbackSuccessView').classList.remove('hidden');
      resetForm();

      setTimeout(() => {
        closeFeedbackModal();
        document.getElementById('feedback')?.scrollIntoView({ behavior: 'smooth' });
      }, 2100);
    } catch (err) {
      const alert = document.getElementById('fbFormAlert');
      alert.textContent = err.message || 'Unable to submit feedback right now.';
      alert.classList.remove('hidden');
    } finally {
      state.isSubmitting = false;
      submitBtn.disabled = false;
      btnText.textContent = 'Submit Feedback';
      spinner.classList.add('hidden');
    }
  }

  function setupAdminMode() {
    const toggleBtn = document.getElementById('toggleAdminBtn');
    const adminModal = document.getElementById('adminModal');
    const closeBtn = document.getElementById('closeAdminModalBtn');
    const cancelBtn = document.getElementById('cancelAdminBtn');
    const exitBtn = document.getElementById('exitAdminBtn');
    const form = document.getElementById('adminLoginForm');

    const closeAdminModal = () => {
      adminModal?.classList.add('hidden');
      document.getElementById('adminAuthError').textContent = '';
      form?.reset();
    };

    const exitAdmin = () => {
      state.isAdmin = false;
      state.adminPasskey = '';
      document.getElementById('adminBanner')?.classList.add('hidden');
      document.getElementById('adminBtnLabel').textContent = 'Admin Mode';
      renderFeedbackSection();
    };

    toggleBtn?.addEventListener('click', () => {
      if (state.isAdmin) {
        exitAdmin();
      } else {
        adminModal?.classList.remove('hidden');
        document.getElementById('adminPasskey')?.focus();
      }
    });

    closeBtn?.addEventListener('click', closeAdminModal);
    cancelBtn?.addEventListener('click', closeAdminModal);
    exitBtn?.addEventListener('click', exitAdmin);

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const key = document.getElementById('adminPasskey').value.trim();
      const errEl = document.getElementById('adminAuthError');
      errEl.textContent = '';

      if (state.backendConnected) {
        try {
          const res = await fetch(`${API_ENDPOINT}?verifyAdmin=1`, {
            headers: { 'x-admin-key': key },
          });
          if (!res.ok) {
            errEl.textContent = 'Invalid admin passkey.';
            return;
          }
        } catch {
          errEl.textContent = 'Unable to verify passkey with server.';
          return;
        }
      } else if (key !== LOCAL_DEV_ADMIN_PASSKEY) {
        errEl.textContent = `Invalid passkey (offline dev default: ${LOCAL_DEV_ADMIN_PASSKEY}).`;
        return;
      }

      state.isAdmin = true;
      state.adminPasskey = key;
      closeAdminModal();
      document.getElementById('adminBanner')?.classList.remove('hidden');
      document.getElementById('adminBtnLabel').textContent = 'Exit Admin';
      renderFeedbackSection();
      window.showToast?.('Admin moderation unlocked.');
    });
  }

  function setupListeners() {
    // Open modal triggers
    [
      'floatingFeedbackBtn',
      'openFeedbackNavBtn',
      'openFeedbackMobileBtn',
      'openFeedbackSectionBtn',
      'firstFeedbackBtn',
      'openFeedbackFooterBtn',
    ].forEach((id) => {
      document.getElementById(id)?.addEventListener('click', openFeedbackModal);
    });

    document.getElementById('closeFeedbackModalBtn')?.addEventListener('click', closeFeedbackModal);
    document.getElementById('cancelFeedbackBtn')?.addEventListener('click', closeFeedbackModal);

    document.getElementById('feedbackModal')?.addEventListener('click', (e) => {
      if (e.target.id === 'feedbackModal') closeFeedbackModal();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeFeedbackModal();
        document.getElementById('adminModal')?.classList.add('hidden');
      }
    });

    // Interactive Star Rating
    const starContainer = document.getElementById('starRatingInput');
    starContainer?.querySelectorAll('.star-btn').forEach((btn) => {
      const val = Number(btn.dataset.rating);
      btn.addEventListener('mouseenter', () => paintStars(val, true));
      btn.addEventListener('mouseleave', () => paintStars(state.selectedRating, false));
      btn.addEventListener('click', () => {
        state.selectedRating = val;
        paintStars(val, false);
        document.getElementById('ratingHint').textContent = RATING_LABELS[val];
        document.getElementById('fbRatingError').textContent = '';
      });
    });

    // Live character counter
    const msgInput = document.getElementById('fbMessage');
    msgInput?.addEventListener('input', () => {
      const len = msgInput.value.length;
      document.getElementById('fbCharCounter').textContent = `${len} / 1000`;
    });

    // Category filter chips
    document.querySelectorAll('.filter-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        document.querySelectorAll('.filter-chip').forEach((c) => c.classList.remove('active'));
        chip.classList.add('active');
        state.selectedCategory = chip.dataset.category;
        renderFeedbackSection();
      });
    });

    document.getElementById('feedbackForm')?.addEventListener('submit', handleSubmit);
    setupAdminMode();
  }

  function init() {
    setupListeners();
    loadFeedback();
  }

  return { init, openFeedbackModal };
})();
