(() => {
  // 0. Sticky transparent-to-frosted header on homepage hero
  const siteHeader = document.getElementById('siteHeader');
  if (siteHeader && siteHeader.classList.contains('site-header--hero')) {
    const syncHeader = () => {
      siteHeader.classList.toggle('is-scrolled', window.scrollY > 24);
    };
    syncHeader();
    window.addEventListener('scroll', syncHeader, { passive: true });
  }

  // 1. Hero Media Mode Switcher (Видео-демо <-> 6 интерактивных свайп-разделов, 18 реальных экранов)
  const screenGroups = {
    catalog: [
      {
        src: '/assets/demo/screen-catalog.webp',
        caption: 'Витрина: умный поиск, категории и быстрый выбор позиций',
      },
      {
        src: '/assets/demo/screen-catalog-cart.webp',
        caption: 'Быстрое добавление прямо из каталога и плавающая кнопка корзины',
      },
      {
        src: '/assets/demo/screen-bot-start.webp',
        caption: 'Старт в Telegram-боте (/start) с моментальным открытием магазина',
      },
    ],
    product: [
      {
        src: '/assets/demo/screen-product.webp',
        caption: 'Фотогалерея до 5 снимков, описание и быстрый выбор количества',
      },
      {
        src: '/assets/demo/screen-product-options.webp',
        caption: 'Выбор объёма, платных добавок и автопересчёт итоговой цены',
      },
      {
        src: '/assets/demo/screen-product-promo.webp',
        caption: 'Акционные товары с зачёркнутой ценой и расчётом экономии',
      },
    ],
    checkout: [
      {
        src: '/assets/demo/screen-checkout.webp',
        caption: 'Промокоды, самовывоз / доставка (ПВЗ) и онлайн-оплата ЮKassa',
      },
      {
        src: '/assets/demo/screen-checkout-total.webp',
        caption: 'Выбор способа оплаты, применение скидки COFFEE15 (−15%) и итог',
      },
    ],
    order: [
      {
        src: '/assets/demo/screen-order-status.webp',
        caption: 'Статус заказа: прогресс-бар этапов, кнопка оплаты и встроенный чат',
      },
      {
        src: '/assets/demo/screen-order-items.webp',
        caption: 'Детальный состав заказа с добавками, промокодом и расчётом к оплате',
      },
      {
        src: '/assets/demo/screen-orders-list.webp',
        caption: 'Вкладка «Мои заказы» с активными заказами и превью товаров',
      },
    ],
    admin: [
      {
        src: '/assets/demo/screen-admin.webp',
        caption: 'Мобильная админка (7 разделов) с 3 ролями: Владелец / Админ / Менеджер',
      },
      {
        src: '/assets/demo/screen-admin-catalog.webp',
        caption: 'Управление категориями, порядком витрины и товарами со смартфона',
      },
      {
        src: '/assets/demo/screen-settings.webp',
        caption: 'Настройки: приём заказов, ПВЗ, оплата, промокоды и приветствие /start',
      },
    ],
    analytics: [
      {
        src: '/assets/demo/screen-analytics-kpi.webp',
        caption: 'Сводка за период: выручка, число заказов, средний чек и время выполнения',
      },
      {
        src: '/assets/demo/screen-analytics-chart.webp',
        caption: 'График динамики выручки по дням и рейтинг топ-товаров',
      },
      {
        src: '/assets/demo/screen-analytics-pie.webp',
        caption: 'Диаграммы статусов заказов, доли доставки и способов оплаты',
      },
      {
        src: '/assets/demo/screen-analytics.webp',
        caption: 'Тепловая карта активности 7×8, поток заказов и движение денег (касса)',
      },
    ],
  };

  const modeButtons = document.querySelectorAll('[data-media-mode]');
  const videoEl = document.getElementById('heroVideoEl');
  const screenWrap = document.getElementById('heroScreensWrap');
  const screenImg = document.getElementById('heroScreenImg');
  const screenCaption = document.getElementById('heroScreenCaption');
  const screenPills = document.querySelectorAll('[data-screen-pick]');
  const screenPrevBtn = document.getElementById('screenPrevBtn');
  const screenNextBtn = document.getElementById('screenNextBtn');
  const screenPager = document.getElementById('screenPager');
  const screenDots = document.getElementById('screenDots');
  const screenCounter = document.getElementById('screenCounter');
  const pagerStepBtns = document.querySelectorAll('[data-screen-step]');

  if (modeButtons.length > 0 && videoEl && screenWrap && screenImg) {
    const defaultCaption = screenCaption?.getAttribute('data-default-caption') || '';
    let currentMode = 'video';
    let currentGroup = 'catalog';
    let currentSlideIdx = 0;
    let swapTimer = null;

    const preloadedUrls = new Set();
    const preloadImage = (url) => {
      if (preloadedUrls.has(url)) return Promise.resolve();
      preloadedUrls.add(url);
      return new Promise((resolve) => {
        const img = new Image();
        img.src = url;
        if (typeof img.decode === 'function') {
          img.decode().then(resolve, resolve);
        } else {
          img.onload = resolve;
          img.onerror = resolve;
        }
      });
    };

    const preloadGroup = (groupKey) => {
      const list = screenGroups[groupKey] || [];
      list.forEach((item) => {
        void preloadImage(item.src);
      });
    };

    // Warm up the first slide of every tab right after page load so first click is instant
    window.setTimeout(() => {
      Object.values(screenGroups).forEach((list) => {
        if (list[0]) void preloadImage(list[0].src);
      });
    }, 250);

    const renderPager = () => {
      const list = screenGroups[currentGroup] || screenGroups.catalog;
      if (screenCounter) {
        screenCounter.textContent = `${currentSlideIdx + 1} / ${list.length}`;
      }
      if (screenDots) {
        screenDots.innerHTML = '';
        list.forEach((_, idx) => {
          const dot = document.createElement('button');
          dot.type = 'button';
          dot.className = idx === currentSlideIdx ? 'screen-dot is-active' : 'screen-dot';
          dot.setAttribute('aria-label', `Экран ${idx + 1} из ${list.length}`);
          dot.addEventListener('click', () => {
            if (idx === currentSlideIdx) return;
            showSlide(currentGroup, idx, idx > currentSlideIdx ? 'next' : 'prev');
          });
          screenDots.appendChild(dot);
        });
      }
    };

    const syncPills = () => {
      screenPills.forEach((pill) => {
        const active =
          currentMode === 'screens' && pill.getAttribute('data-screen-pick') === currentGroup;
        pill.classList.toggle('is-active', active);
      });
    };

    let swapSeq = 0;
    const applyImageReady = (item, useBlur, blurClass) => {
      const seq = ++swapSeq;
      if (useBlur) {
        screenImg.classList.remove('is-blurring', 'is-blur-next', 'is-blur-prev');
        screenImg.classList.add(blurClass);
      }
      const commit = () => {
        if (seq !== swapSeq) return;
        screenImg.src = item.src;
        screenImg.alt = item.caption;
        if (screenCaption) screenCaption.textContent = item.caption;
        window.requestAnimationFrame(() => {
          screenImg.classList.remove('is-blurring', 'is-blur-next', 'is-blur-prev');
        });
      };
      if (useBlur) {
        if (swapTimer !== null) window.clearTimeout(swapTimer);
        swapTimer = window.setTimeout(() => {
          preloadImage(item.src).then(commit);
        }, 115);
      } else {
        preloadImage(item.src).then(commit);
      }
    };

    const showSlide = (groupKey, slideIdx, direction = 'swap') => {
      const list = screenGroups[groupKey] || screenGroups.catalog;
      const safeIdx = ((slideIdx % list.length) + list.length) % list.length;
      const item = list[safeIdx];
      currentGroup = groupKey;
      currentSlideIdx = safeIdx;

      syncPills();
      renderPager();
      preloadGroup(currentGroup);

      const blurClass =
        direction === 'next'
          ? 'is-blur-next'
          : direction === 'prev'
            ? 'is-blur-prev'
            : 'is-blurring';
      applyImageReady(item, true, blurClass);
    };

    const stepSlide = (delta) => {
      if (currentMode !== 'screens') applyMode('screens');
      showSlide(currentGroup, currentSlideIdx + delta, delta > 0 ? 'next' : 'prev');
    };

    const applyMode = (mode) => {
      currentMode = mode === 'screens' ? 'screens' : 'video';
      modeButtons.forEach((btn) => {
        const active = btn.getAttribute('data-media-mode') === currentMode;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });

      const isScreens = currentMode === 'screens';
      videoEl.classList.toggle('is-hidden', isScreens);
      videoEl.setAttribute('aria-hidden', isScreens ? 'true' : 'false');
      screenWrap.classList.toggle('is-hidden', !isScreens);
      screenWrap.setAttribute('aria-hidden', isScreens ? 'false' : 'true');

      [screenPrevBtn, screenNextBtn].forEach((btn) => {
        if (!btn) return;
        btn.classList.toggle('is-hidden', !isScreens);
        btn.setAttribute('aria-hidden', isScreens ? 'false' : 'true');
        btn.tabIndex = isScreens ? 0 : -1;
      });
      if (screenPager) {
        screenPager.classList.toggle('is-hidden', !isScreens);
        screenPager.setAttribute('aria-hidden', isScreens ? 'false' : 'true');
      }
      syncPills();

      if (!isScreens) {
        videoEl.play().catch(() => {});
        if (screenCaption && defaultCaption) screenCaption.textContent = defaultCaption;
      } else {
        videoEl.pause();
        const list = screenGroups[currentGroup] || screenGroups.catalog;
        const item = list[currentSlideIdx] || list[0];
        renderPager();
        preloadGroup(currentGroup);
        applyImageReady(item, false, 'is-blurring');
      }
    };

    renderPager();

    modeButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        applyMode(btn.getAttribute('data-media-mode') || 'video');
      });
    });

    screenPills.forEach((pill) => {
      pill.addEventListener('click', () => {
        const key = pill.getAttribute('data-screen-pick') || 'catalog';
        const wasScreens = currentMode === 'screens';
        if (!wasScreens) {
          currentGroup = key;
          currentSlideIdx = 0;
          applyMode('screens');
          return;
        }
        if (key === currentGroup) {
          stepSlide(1);
        } else {
          showSlide(key, 0, 'swap');
        }
      });
    });

    screenPrevBtn?.addEventListener('click', () => stepSlide(-1));
    screenNextBtn?.addEventListener('click', () => stepSlide(1));
    pagerStepBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        stepSlide(Number(btn.getAttribute('data-screen-step')) || 1);
      });
    });

    // Pointer drag & touch swipe inside phone screen
    let dragStartX = null;
    let dragStartY = null;
    screenWrap.addEventListener('pointerdown', (e) => {
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      screenWrap.classList.add('is-dragging');
    });
    const endDrag = (clientX, clientY) => {
      screenWrap.classList.remove('is-dragging');
      if (dragStartX === null || dragStartY === null) return;
      const dx = clientX - dragStartX;
      const dy = clientY - dragStartY;
      dragStartX = null;
      dragStartY = null;
      if (Math.abs(dx) >= 32 && Math.abs(dx) > Math.abs(dy)) {
        stepSlide(dx < 0 ? 1 : -1);
      } else if (Math.abs(dx) < 8 && Math.abs(dy) < 8) {
        // Quick tap on phone image advances to next screen in section
        stepSlide(1);
      }
    };
    screenWrap.addEventListener('pointerup', (e) => endDrag(e.clientX, e.clientY));
    screenWrap.addEventListener('pointercancel', () => {
      dragStartX = null;
      dragStartY = null;
      screenWrap.classList.remove('is-dragging');
    });
  }

  // 2. Mobile burger menu
  const burgerBtn = document.getElementById('burgerBtn');
  const mobileMenu = document.getElementById('mobileMenu');
  if (burgerBtn && mobileMenu) {
    burgerBtn.addEventListener('click', () => {
      const open = mobileMenu.classList.toggle('is-open');
      burgerBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      siteHeader?.classList.toggle('is-menu-open', open);
    });
  }

  // 3. CMS-managed feature carousel (autoplay 5s + pause on hover/focus + arrows + dots + swipe)
  const carousel = document.getElementById('heroCarousel');
  const track = document.getElementById('carouselTrack');
  if (carousel && track) {
    const slides = track.querySelectorAll('.carousel-slide');
    const dots = carousel.querySelectorAll('[data-carousel-dot]');
    const prevBtn = document.getElementById('carouselPrev');
    const nextBtn = document.getElementById('carouselNext');
    const intervalMs = Number(carousel.getAttribute('data-autoplay')) || 7000;
    let current = 0;
    let timer = null;

    const goTo = (index) => {
      if (slides.length === 0) return;
      const prev = current;
      current = ((index % slides.length) + slides.length) % slides.length;
      slides.forEach((slide, idx) => {
        slide.classList.toggle('is-active', idx === current);
        slide.classList.toggle('is-prev', idx === prev && idx !== current);
      });
      dots.forEach((dot, idx) => {
        dot.classList.toggle('is-active', idx === current);
      });
    };

    const startAutoplay = () => {
      stopAutoplay();
      if (slides.length > 1) {
        timer = window.setInterval(() => goTo(current + 1), intervalMs);
      }
    };

    const stopAutoplay = () => {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };

    prevBtn?.addEventListener('click', () => {
      goTo(current - 1);
      startAutoplay();
    });
    nextBtn?.addEventListener('click', () => {
      goTo(current + 1);
      startAutoplay();
    });
    dots.forEach((dot) => {
      dot.addEventListener('click', () => {
        const idx = Number(dot.getAttribute('data-carousel-dot'));
        goTo(idx);
        startAutoplay();
      });
    });

    carousel.addEventListener('mouseenter', stopAutoplay);
    carousel.addEventListener('mouseleave', startAutoplay);
    carousel.addEventListener('focusin', stopAutoplay);
    carousel.addEventListener('focusout', startAutoplay);

    let touchStartX = 0;
    carousel.addEventListener(
      'touchstart',
      (e) => {
        touchStartX = e.changedTouches[0]?.clientX ?? 0;
      },
      { passive: true },
    );
    carousel.addEventListener(
      'touchend',
      (e) => {
        const dx = (e.changedTouches[0]?.clientX ?? 0) - touchStartX;
        if (Math.abs(dx) > 40) {
          goTo(dx < 0 ? current + 1 : current - 1);
          startAutoplay();
        }
      },
      { passive: true },
    );

    startAutoplay();
  }

  // 4. Lead form submission (/contacts)
  const leadForm = document.getElementById('leadForm');
  const alertBox = document.getElementById('leadFormAlert');
  const submitBtn = document.getElementById('leadSubmitBtn');

  if (leadForm && alertBox && submitBtn) {
    const clearErrors = () => {
      alertBox.hidden = true;
      alertBox.className = 'alert';
      leadForm.querySelectorAll('.field-error').forEach((el) => {
        el.textContent = '';
      });
      leadForm.querySelectorAll('.is-invalid').forEach((el) => {
        el.classList.remove('is-invalid');
      });
    };

    const showFieldError = (fieldName, message) => {
      const errEl = leadForm.querySelector(`[data-error-for="${fieldName}"]`);
      if (errEl) errEl.textContent = message;
      const input = leadForm.querySelector(`[name="${fieldName}"]`);
      if (input) input.classList.add('is-invalid');
    };

    leadForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearErrors();

      const formData = new FormData(leadForm);
      const payload = {
        name: String(formData.get('name') ?? '').trim(),
        contact: String(formData.get('contact') ?? '').trim(),
        niche: String(formData.get('niche') ?? '').trim(),
        message: String(formData.get('message') ?? '').trim(),
        consentAccepted: Boolean(document.getElementById('leadConsent')?.checked),
        website: String(formData.get('website') ?? ''),
        sourcePage: window.location.pathname,
      };

      let hasError = false;
      if (payload.name.length < 2) {
        showFieldError('name', 'Введите имя (минимум 2 символа)');
        hasError = true;
      }
      if (payload.contact.length < 3) {
        showFieldError('contact', 'Укажите Telegram @username, телефон или email');
        hasError = true;
      }
      if (payload.message.length < 5) {
        showFieldError('message', 'Опишите задачу (минимум 5 символов)');
        hasError = true;
      }
      if (!payload.consentAccepted) {
        showFieldError('consentAccepted', 'Подтвердите согласие на обработку персональных данных');
        hasError = true;
      }
      if (hasError) return;

      submitBtn.disabled = true;
      try {
        const res = await fetch('/api/public/leads', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
          if (data?.error?.fields) {
            Object.entries(data.error.fields).forEach(([key, msg]) => {
              showFieldError(key, String(msg));
            });
          }
          alertBox.textContent =
            data?.error?.message || 'Не удалось отправить заявку. Проверьте поля.';
          alertBox.className = 'alert alert-danger';
          alertBox.hidden = false;
          return;
        }

        leadForm.reset();
        alertBox.textContent =
          'Заявка принята! Мы свяжемся с вами по указанному контакту в рабочее время.';
        alertBox.className = 'alert alert-success';
        alertBox.hidden = false;
      } catch {
        alertBox.textContent = 'Ошибка соединения с сервером. Попробуйте ещё раз.';
        alertBox.className = 'alert alert-danger';
        alertBox.hidden = false;
      } finally {
        submitBtn.disabled = false;
      }
    });
  }
})();
