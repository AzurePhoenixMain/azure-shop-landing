(() => {
  const csrfToken =
    document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
  const toastEl = document.getElementById('adminToast');
  let toastTimer = null;

  const showToast = (message, isError = false) => {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.className = `toast is-visible${isError ? ' is-error' : ''}`;
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastEl.classList.remove('is-visible');
    }, 3200);
  };

  const apiFetch = async (url, options = {}) => {
    const headers = { ...(options.headers || {}) };
    if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
    if (options.body && !(options.body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(url, { ...options, headers });
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (!res.ok) {
      const fieldHints =
        data?.error?.fields && typeof data.error.fields === 'object'
          ? Object.values(data.error.fields).join('; ')
          : '';
      const msg = fieldHints
        ? `${data?.error?.message || 'Ошибка валидации'}: ${fieldHints}`
        : data?.error?.message || `Ошибка запроса (${res.status})`;
      throw new Error(msg);
    }
    return data;
  };

  // 1. Login form
  const loginForm = document.getElementById('loginForm');
  const loginError = document.getElementById('loginError');
  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (loginError) loginError.hidden = true;
      const btn = document.getElementById('loginSubmitBtn');
      if (btn) btn.disabled = true;
      const fd = new FormData(loginForm);
      try {
        await apiFetch('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({
            login: String(fd.get('login') || '').trim(),
            password: String(fd.get('password') || ''),
          }),
        });
        window.location.href = '/admin';
      } catch (err) {
        if (loginError) {
          loginError.textContent = err.message;
          loginError.hidden = false;
        } else {
          showToast(err.message, true);
        }
      } finally {
        if (btn) btn.disabled = false;
      }
    });
  }

  // 2. Logout
  const logoutBtn = document.getElementById('logoutBtn');
  logoutBtn?.addEventListener('click', async () => {
    logoutBtn.disabled = true;
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
      window.location.href = '/admin/login';
    } catch (err) {
      showToast(err.message, true);
      logoutBtn.disabled = false;
    }
  });

  // 3. Content sections
  document.querySelectorAll('.js-section-form').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const key = form.getAttribute('data-section-key');
      const btn = form.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      const fd = new FormData(form);
      const payload = { value: String(fd.get('value') ?? '') };
      if (fd.has('mediaId')) {
        const mediaId = String(fd.get('mediaId') ?? '').trim();
        payload.mediaId = mediaId || null;
      }
      try {
        await apiFetch(`/api/admin/sections/${encodeURIComponent(key)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        showToast('Блок сохранён');
      } catch (err) {
        showToast(err.message, true);
      } finally {
        if (btn) btn.disabled = false;
      }
    });
  });

  // 4. Carousel slides
  document.querySelectorAll('.js-slide-form').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = form.getAttribute('data-slide-id');
      const btn = form.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      const fd = new FormData(form);
      try {
        await apiFetch(`/api/admin/carousel/${id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title: String(fd.get('title') ?? '').trim(),
            description: String(fd.get('description') ?? '').trim(),
            mediaId: String(fd.get('mediaId') ?? ''),
            sortOrder: Number(fd.get('sortOrder') ?? 0),
            isActive: Boolean(form.querySelector('input[name="isActive"]')?.checked),
          }),
        });
        showToast('Слайд обновлён');
        window.setTimeout(() => window.location.reload(), 500);
      } catch (err) {
        showToast(err.message, true);
      } finally {
        if (btn) btn.disabled = false;
      }
    });
  });

  document.querySelectorAll('.js-delete-slide').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!window.confirm('Удалить этот слайд?')) return;
      const id = btn.getAttribute('data-slide-id');
      try {
        await apiFetch(`/api/admin/carousel/${id}`, { method: 'DELETE' });
        window.location.reload();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });

  const createSlideForm = document.getElementById('createSlideForm');
  createSlideForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = createSlideForm.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    const fd = new FormData(createSlideForm);
    try {
      await apiFetch('/api/admin/carousel', {
        method: 'POST',
        body: JSON.stringify({
          title: String(fd.get('title') ?? '').trim(),
          description: String(fd.get('description') ?? '').trim(),
          mediaId: String(fd.get('mediaId') ?? ''),
          sortOrder: Number(fd.get('sortOrder') ?? 0),
          isActive: true,
        }),
      });
      window.location.reload();
    } catch (err) {
      showToast(err.message, true);
      if (btn) btn.disabled = false;
    }
  });

  // 5. Services
  document.querySelectorAll('.js-service-form').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = form.getAttribute('data-service-id');
      const btn = form.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      const fd = new FormData(form);
      const mediaVal = String(fd.get('mediaId') ?? '').trim();
      try {
        await apiFetch(`/api/admin/services/${id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title: String(fd.get('title') ?? '').trim(),
            slug: String(fd.get('slug') ?? '').trim(),
            description: String(fd.get('description') ?? '').trim(),
            priceHint: String(fd.get('priceHint') ?? '').trim(),
            iconKey: String(fd.get('iconKey') ?? 'store'),
            mediaId: mediaVal || null,
            sortOrder: Number(fd.get('sortOrder') ?? 0),
            isActive: Boolean(form.querySelector('input[name="isActive"]')?.checked),
          }),
        });
        showToast('Услуга сохранена');
      } catch (err) {
        showToast(err.message, true);
      } finally {
        if (btn) btn.disabled = false;
      }
    });
  });

  document.querySelectorAll('.js-delete-service').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!window.confirm('Удалить эту услугу?')) return;
      const id = btn.getAttribute('data-service-id');
      try {
        await apiFetch(`/api/admin/services/${id}`, { method: 'DELETE' });
        window.location.reload();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });

  const createServiceForm = document.getElementById('createServiceForm');
  createServiceForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = createServiceForm.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    const fd = new FormData(createServiceForm);
    try {
      await apiFetch('/api/admin/services', {
        method: 'POST',
        body: JSON.stringify({
          title: String(fd.get('title') ?? '').trim(),
          slug: String(fd.get('slug') ?? '').trim(),
          description: String(fd.get('description') ?? '').trim(),
          priceHint: String(fd.get('priceHint') ?? '').trim(),
          iconKey: String(fd.get('iconKey') ?? 'store'),
          sortOrder: 10,
          isActive: true,
        }),
      });
      window.location.reload();
    } catch (err) {
      showToast(err.message, true);
      if (btn) btn.disabled = false;
    }
  });

  // 6. News
  document.querySelectorAll('.js-delete-news').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!window.confirm('Удалить эту новость?')) return;
      const id = btn.getAttribute('data-news-id');
      try {
        await apiFetch(`/api/admin/news/${id}`, { method: 'DELETE' });
        window.location.reload();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });

  const newsForm = document.getElementById('newsEditorForm');
  newsForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = newsForm.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    const id = newsForm.getAttribute('data-news-id');
    const fd = new FormData(newsForm);
    const coverVal = String(fd.get('coverMediaId') ?? '').trim();
    const slugVal = String(fd.get('slug') ?? '').trim();
    const payload = {
      title: String(fd.get('title') ?? '').trim(),
      ...(slugVal ? { slug: slugVal } : {}),
      excerpt: String(fd.get('excerpt') ?? '').trim(),
      body: String(fd.get('body') ?? '').trim(),
      coverMediaId: coverVal || null,
      status: String(fd.get('status') ?? 'draft'),
    };
    try {
      if (id) {
        await apiFetch(`/api/admin/news/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        showToast('Новость обновлена');
        window.setTimeout(() => window.location.reload(), 450);
      } else {
        const res = await apiFetch('/api/admin/news', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        window.location.href = `/admin/news/${res.item.id}`;
      }
    } catch (err) {
      showToast(err.message, true);
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  // 7. Media upload & delete
  const mediaForm = document.getElementById('mediaUploadForm');
  mediaForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('mediaUploadBtn');
    if (btn) btn.disabled = true;
    const fd = new FormData(mediaForm);
    try {
      await apiFetch('/api/admin/media', { method: 'POST', body: fd });
      showToast('Изображение загружено');
      window.setTimeout(() => window.location.reload(), 400);
    } catch (err) {
      showToast(err.message, true);
      if (btn) btn.disabled = false;
    }
  });

  document.querySelectorAll('.js-delete-media').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!window.confirm('Удалить этот медиафайл?')) return;
      const id = btn.getAttribute('data-media-id');
      try {
        await apiFetch(`/api/admin/media/${id}`, { method: 'DELETE' });
        window.location.reload();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });

  // 8. Leads
  document.querySelectorAll('.js-lead-form').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = form.getAttribute('data-lead-id');
      const btn = form.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      const fd = new FormData(form);
      try {
        await apiFetch(`/api/admin/leads/${id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            status: String(fd.get('status') ?? 'new'),
            adminNote: String(fd.get('adminNote') ?? '').trim(),
          }),
        });
        showToast('Заявка обновлена');
        window.setTimeout(() => window.location.reload(), 400);
      } catch (err) {
        showToast(err.message, true);
      } finally {
        if (btn) btn.disabled = false;
      }
    });
  });

  document.querySelectorAll('.js-delete-lead').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!window.confirm('Удалить эту заявку?')) return;
      const id = btn.getAttribute('data-lead-id');
      try {
        await apiFetch(`/api/admin/leads/${id}`, { method: 'DELETE' });
        window.location.reload();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });

  // 9. Change password
  const pwForm = document.getElementById('changePasswordForm');
  pwForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = pwForm.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    const fd = new FormData(pwForm);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: String(fd.get('currentPassword') ?? ''),
          newPassword: String(fd.get('newPassword') ?? ''),
        }),
      });
      pwForm.reset();
      showToast('Пароль обновлён, прочие сессии завершены');
    } catch (err) {
      showToast(err.message, true);
    } finally {
      if (btn) btn.disabled = false;
    }
  });
})();
