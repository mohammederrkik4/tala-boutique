/**
 * TALA Boutique — Trilingual Storefront + Cart → WhatsApp Checkout
 */

(function () {
  const STORAGE_LANG = "tala_lang";
  const STORAGE_CART = "tala_cart";
  const STORAGE_CUSTOMER = "tala_customer";

  function safeGet(key, fallback) {
    try {
      return localStorage.getItem(key) || fallback;
    } catch {
      return fallback;
    }
  }

  function safeSet(key, val) {
    try {
      localStorage.setItem(key, val);
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }

  let state = {
    lang: safeGet(STORAGE_LANG, "fr"),
    category: "all",
    search: "",
    cart: loadJSON(STORAGE_CART, []),
    customer: loadJSON(STORAGE_CUSTOMER, { name: "", phone: "", city: "", address: "" }),
    modalProductId: null,
    modalQty: 1,
    lastWhatsAppMsg: "",
  };

  if (!TRANSLATIONS[state.lang]) state.lang = "fr";

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveCart() {
    safeSet(STORAGE_CART, JSON.stringify(state.cart));
  }

  function saveCustomer() {
    safeSet(STORAGE_CUSTOMER, JSON.stringify(state.customer));
  }

  function t(key) {
    return TRANSLATIONS[state.lang][key] || TRANSLATIONS.fr[key] || key;
  }

  function formatPrice(amount) {
    const cur = SITE_CONFIG.currency[state.lang] || "DH";
    return `${amount} ${cur}`;
  }

  function escapeHTML(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function applyDirectionAndLang() {
    const html = document.documentElement;
    html.lang = state.lang;
    html.dir = state.lang === "ar" ? "rtl" : "ltr";

    $$(".lang-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.lang === state.lang);
      btn.setAttribute("aria-pressed", btn.dataset.lang === state.lang ? "true" : "false");
    });

    const brandName = SITE_CONFIG.brand[state.lang];
    $$("[data-brand]").forEach((el) => (el.textContent = brandName));
    document.title = `${brandName} — ${t("heroTitle")}`;

    $$("[data-i18n]").forEach((el) => {
      const key = el.dataset.i18n;
      el.textContent = t(key);
    });

    $$("[data-i18n-placeholder]").forEach((el) => {
      el.placeholder = t(el.dataset.i18nPlaceholder);
    });
  }

  function renderFilters() {
    const container = $("#filterBar");
    if (!container) return;
    container.innerHTML = CATEGORIES.map(
      (cat) => `
      <button
        type="button"
        class="filter-pill ${state.category === cat.id ? "active" : ""}"
        data-category="${cat.id}"
      >
        ${escapeHTML(cat.label[state.lang])}
      </button>`
    ).join("");

    container.querySelectorAll(".filter-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.category = btn.dataset.category;
        renderFilters();
        renderProducts();
      });
    });
  }

  function getFilteredProducts() {
    const q = state.search.trim().toLowerCase();
    return PRODUCTS.filter((p) => {
      const matchesCat = state.category === "all" || p.category === state.category;
      if (!matchesCat) return false;
      if (!q) return true;
      const hay = [
        p.name.fr,
        p.name.en,
        p.name.ar,
        p.subtitle[state.lang],
        p.description[state.lang],
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }

  function renderProducts() {
    const grid = $("#productGrid");
    if (!grid) return;
    const list = getFilteredProducts();

    if (list.length === 0) {
      grid.innerHTML = `<div class="empty-state">${escapeHTML(t("noResults"))}</div>`;
      return;
    }

    grid.innerHTML = list
      .map(
        (p) => `
        <article class="product-card" data-product-id="${p.id}">
          <div class="product-media" data-open-modal="${p.id}" role="button" tabindex="0" aria-label="${escapeHTML(p.name[state.lang])}">
            <img src="${p.image}" alt="${escapeHTML(p.name[state.lang])}" loading="lazy" />
            ${
              p.badge
                ? `<span class="product-badge">${escapeHTML(p.badge[state.lang])}</span>`
                : ""
            }
          </div>
          <div class="product-body">
            <h3 class="product-title" data-open-modal="${p.id}">${escapeHTML(p.name[state.lang])}</h3>
            <p class="product-sub">${escapeHTML(p.subtitle[state.lang])}</p>
            <div class="product-footer">
              <div class="price-wrap">
                <span class="price">${formatPrice(p.price)}</span>
                ${
                  p.oldPrice
                    ? `<span class="price-old">${formatPrice(p.oldPrice)}</span>`
                    : ""
                }
              </div>
              <button type="button" class="add-btn" data-add="${p.id}">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M12 5v14M5 12h14"/>
                </svg>
                <span>${escapeHTML(t("addToCart"))}</span>
              </button>
            </div>
          </div>
        </article>`
      )
      .join("");

    grid.querySelectorAll("[data-add]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        addToCart(btn.dataset.add, 1);
      });
    });

    grid.querySelectorAll("[data-open-modal]").forEach((el) => {
      el.addEventListener("click", () => openProductModal(el.dataset.openModal));
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openProductModal(el.dataset.openModal);
        }
      });
    });
  }

  function addToCart(productId, qty) {
    const existing = state.cart.find((item) => item.id === productId);
    if (existing) {
      existing.qty += qty;
    } else {
      state.cart.push({ id: productId, qty });
    }
    saveCart();
    updateCartUI();
    showToast(t("addedToast"));
  }

  function updateItemQty(productId, delta) {
    const idx = state.cart.findIndex((item) => item.id === productId);
    if (idx === -1) return;
    state.cart[idx].qty += delta;
    if (state.cart[idx].qty <= 0) {
      state.cart.splice(idx, 1);
    }
    saveCart();
    updateCartUI();
  }

  function removeItem(productId) {
    state.cart = state.cart.filter((item) => item.id !== productId);
    saveCart();
    updateCartUI();
  }

  function getCartTotals() {
    let count = 0;
    let subtotal = 0;
    const items = [];
    for (const entry of state.cart) {
      const product = PRODUCTS.find((p) => p.id === entry.id);
      if (!product) continue;
      count += entry.qty;
      const lineTotal = product.price * entry.qty;
      subtotal += lineTotal;
      items.push({ product, qty: entry.qty, lineTotal });
    }
    const isFreeShipping = subtotal >= SITE_CONFIG.freeShippingThreshold && subtotal > 0;
    const shipping = subtotal === 0 ? 0 : isFreeShipping ? 0 : SITE_CONFIG.shippingFee;
    const total = subtotal + shipping;
    return { count, subtotal, shipping, total, isFreeShipping, items };
  }

  function updateCartUI() {
    const { count, subtotal, shipping, total, isFreeShipping, items } = getCartTotals();

    $$(".cart-count").forEach((el) => (el.textContent = String(count)));

    const shippingBar = $("#shippingBar");
    const shippingText = $("#shippingText");
    const shippingFill = $("#shippingFill");

    if (items.length === 0) {
      shippingBar.style.display = "none";
    } else {
      shippingBar.style.display = "block";
      const pct = Math.min(100, Math.round((subtotal / SITE_CONFIG.freeShippingThreshold) * 100));
      shippingFill.style.width = `${pct}%`;
      if (isFreeShipping) {
        shippingText.textContent = t("freeShippingUnlocked");
      } else {
        const diff = SITE_CONFIG.freeShippingThreshold - subtotal;
        shippingText.textContent = t("freeShippingAway").replace("{amount}", formatPrice(diff));
      }
    }

    const emptyBox = $("#cartEmpty");
    const filledBox = $("#cartFilled");
    const drawerFooter = $("#drawerFooter");
    const itemsList = $("#cartItems");

    if (items.length === 0) {
      emptyBox.style.display = "block";
      filledBox.style.display = "none";
      drawerFooter.style.display = "none";
    } else {
      emptyBox.style.display = "none";
      filledBox.style.display = "flex";
      filledBox.style.flexDirection = "column";
      filledBox.style.gap = "1.25rem";
      drawerFooter.style.display = "block";

      itemsList.innerHTML = items
        .map(
          ({ product, qty, lineTotal }) => `
          <div class="cart-item">
            <img src="${product.image}" alt="${escapeHTML(product.name[state.lang])}" />
            <div class="cart-item-info">
              <div class="cart-item-top">
                <p class="cart-item-title">${escapeHTML(product.name[state.lang])}</p>
                <button type="button" class="remove-btn" data-remove="${product.id}">${escapeHTML(t("remove"))}</button>
              </div>
              <div class="cart-item-bottom">
                <div class="qty-control">
                  <button type="button" class="qty-btn" data-dec="${product.id}" aria-label="-">−</button>
                  <span class="qty-val">${qty}</span>
                  <button type="button" class="qty-btn" data-inc="${product.id}" aria-label="+">+</button>
                </div>
                <span class="cart-item-price">${formatPrice(lineTotal)}</span>
              </div>
            </div>
          </div>`
        )
        .join("");

      itemsList.querySelectorAll("[data-inc]").forEach((b) =>
        b.addEventListener("click", () => updateItemQty(b.dataset.inc, 1))
      );
      itemsList.querySelectorAll("[data-dec]").forEach((b) =>
        b.addEventListener("click", () => updateItemQty(b.dataset.dec, -1))
      );
      itemsList.querySelectorAll("[data-remove]").forEach((b) =>
        b.addEventListener("click", () => removeItem(b.dataset.remove))
      );
    }

    $("#cartSubtotal").textContent = formatPrice(subtotal);
    $("#cartShipping").textContent = isFreeShipping ? t("shippingFree") : formatPrice(shipping);
    $("#cartTotal").textContent = formatPrice(total);
  }

  function hydrateCustomerInputs() {
    $("#custName").value = state.customer.name || "";
    $("#custPhone").value = state.customer.phone || "";
    $("#custCity").value = state.customer.city || "";
    $("#custAddress").value = state.customer.address || "";
  }

  function readCustomerInputs() {
    state.customer = {
      name: $("#custName").value.trim(),
      phone: $("#custPhone").value.trim(),
      city: $("#custCity").value.trim(),
      address: $("#custAddress").value.trim(),
    };
    saveCustomer();
    return state.customer;
  }

  function buildWhatsAppMessage() {
    const { items, subtotal, shipping, total, isFreeShipping } = getCartTotals();
    const cust = readCustomerInputs();
    const ref = `TL-${String(Math.floor(1000 + Math.random() * 9000))}`;
    const isAr = state.lang === "ar";
    const RLM = isAr ? "\u200F" : "";
    const LRM = "\u200E";

    const refText = isAr ? `${LRM}#${ref}${LRM}` : `#${ref}`;
    const phoneText = isAr ? `${LRM}${cust.phone}${LRM}` : cust.phone;

    const itemLines = items.map(({ product, qty, lineTotal }) => {
      if (isAr) {
        return `${RLM}• ${product.name.ar} (${t("modalQty")}: ${qty}) — ${formatPrice(lineTotal)}`;
      }
      return `• ${qty}x ${product.name[state.lang]} — ${formatPrice(lineTotal)}`;
    });

    const lines = [
      `${RLM}${t("msgGreeting")}`,
      `${RLM}${t("msgOrderRef")}: ${refText}`,
      `────────────────────`,
      ...itemLines,
      `────────────────────`,
      `${RLM}${t("msgSubtotal")}: ${formatPrice(subtotal)}`,
      `${RLM}${t("msgShipping")}: ${isFreeShipping ? t("shippingFree") : formatPrice(shipping)}`,
      `${RLM}*${t("msgTotal")}: ${formatPrice(total)}*`,
      ``,
      `${RLM}📍 ${t("msgCustomer")}:`,
      `${RLM}${t("msgName")}: ${cust.name}`,
      `${RLM}${t("msgPhone")}: ${phoneText}`,
      `${RLM}${t("msgCity")}: ${cust.city}`,
    ];
    if (cust.address) {
      lines.push(`${RLM}${t("msgAddress")}: ${cust.address}`);
    }
    return lines.join("\n");
  }

  function validateOrder() {
    const cust = readCustomerInputs();
    const err = $("#formError");
    if (!cust.name || !cust.phone || !cust.city) {
      err.textContent = t("validationError");
      err.classList.add("show");
      return false;
    }
    err.classList.remove("show");
    return true;
  }

  function handleWhatsAppOrder() {
    if (state.cart.length === 0) return;
    if (!validateOrder()) return;
    const msg = buildWhatsAppMessage();
    state.lastWhatsAppMsg = msg;
    const url = `https://wa.me/${SITE_CONFIG.whatsappNumber}?text=${encodeURIComponent(msg)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  function handlePreviewMessage() {
    if (state.cart.length === 0) return;
    if (!validateOrder()) return;
    const msg = buildWhatsAppMessage();
    state.lastWhatsAppMsg = msg;
    $("#msgPreviewBody").textContent = msg;
    closeDrawer();
    openOverlay($("#msgModal"));
  }

  /* ---------- Modals & Drawer ---------- */
  function openOverlay(el) {
    $("#backdrop").classList.add("open");
    el.classList.add("open");
    document.body.style.overflow = "hidden";
  }

  function closeAllOverlays() {
    $("#backdrop").classList.remove("open");
    $("#cartDrawer").classList.remove("open");
    $("#productModal").classList.remove("open");
    $("#msgModal").classList.remove("open");
    document.body.style.overflow = "";
  }

  function openDrawer() {
    $("#productModal").classList.remove("open");
    $("#msgModal").classList.remove("open");
    hydrateCustomerInputs();
    updateCartUI();
    openOverlay($("#cartDrawer"));
  }

  function closeDrawer() {
    $("#cartDrawer").classList.remove("open");
  }

  function openProductModal(productId) {
    const p = PRODUCTS.find((item) => item.id === productId);
    if (!p) return;
    state.modalProductId = productId;
    state.modalQty = 1;

    $("#modalImg").src = p.image;
    $("#modalImg").alt = p.name[state.lang];
    $("#modalTitle").textContent = p.name[state.lang];
    $("#modalSub").textContent = p.subtitle[state.lang];
    $("#modalDesc").textContent = p.description[state.lang];
    $("#modalPrice").textContent = formatPrice(p.price);
    $("#modalOldPrice").textContent = p.oldPrice ? formatPrice(p.oldPrice) : "";
    $("#modalOldPrice").style.display = p.oldPrice ? "inline" : "none";
    $("#modalQtyVal").textContent = "1";
    $("#modalSpecs").innerHTML = p.specs[state.lang]
      .map((s) => `<li>${escapeHTML(s)}</li>`)
      .join("");

    openOverlay($("#productModal"));
  }

  let toastTimer;
  function showToast(text) {
    const toast = $("#toast");
    $("#toastText").textContent = text;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2200);
  }

  function populateCities() {
    const dl = $("#moroccoCities");
    if (!dl) return;
    const cities = Array.isArray(SITE_CONFIG.cityExamples)
      ? SITE_CONFIG.cityExamples
      : SITE_CONFIG.cityExamples[state.lang] || SITE_CONFIG.cityExamples.fr || [];
    dl.innerHTML = cities
      .map((c) => `<option value="${escapeHTML(c)}"></option>`)
      .join("");
  }

  function setLanguage(lang) {
    if (!TRANSLATIONS[lang]) return;
    state.lang = lang;
    safeSet(STORAGE_LANG, lang);
    applyDirectionAndLang();
    populateCities();
    renderFilters();
    renderProducts();
    updateCartUI();
    if (state.modalProductId && $("#productModal").classList.contains("open")) {
      openProductModal(state.modalProductId);
    }
    if ($("#msgModal").classList.contains("open") && state.cart.length > 0) {
      const msg = buildWhatsAppMessage();
      state.lastWhatsAppMsg = msg;
      $("#msgPreviewBody").textContent = msg;
    }
  }

  function bindEvents() {
    $$(".lang-btn").forEach((btn) =>
      btn.addEventListener("click", () => setLanguage(btn.dataset.lang))
    );

    $("#openCartBtn").addEventListener("click", openDrawer);
    $("#closeCartBtn").addEventListener("click", closeAllOverlays);
    $("#cartContinueBtn").addEventListener("click", () => {
      closeAllOverlays();
      document.getElementById("shop").scrollIntoView({ behavior: "smooth" });
    });
    $("#backdrop").addEventListener("click", closeAllOverlays);
    $("#closeProductModal").addEventListener("click", closeAllOverlays);
    $("#closeMsgModal").addEventListener("click", closeAllOverlays);

    $("#searchInput").addEventListener("input", (e) => {
      state.search = e.target.value;
      renderProducts();
    });

    $("#modalDec").addEventListener("click", () => {
      state.modalQty = Math.max(1, state.modalQty - 1);
      $("#modalQtyVal").textContent = String(state.modalQty);
    });
    $("#modalInc").addEventListener("click", () => {
      state.modalQty += 1;
      $("#modalQtyVal").textContent = String(state.modalQty);
    });
    $("#modalAddBtn").addEventListener("click", () => {
      if (!state.modalProductId) return;
      addToCart(state.modalProductId, state.modalQty);
      closeAllOverlays();
      openDrawer();
    });

    ["custName", "custPhone", "custCity", "custAddress"].forEach((id) => {
      $(`#${id}`).addEventListener("input", () => {
        readCustomerInputs();
        $("#formError").classList.remove("show");
      });
    });

    $("#orderWhatsappBtn").addEventListener("click", handleWhatsAppOrder);
    $("#previewMsgBtn").addEventListener("click", handlePreviewMessage);

    $("#copyMsgBtn").addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(state.lastWhatsAppMsg);
        showToast(t("copiedMsg"));
      } catch {
        const range = document.createRange();
        range.selectNodeContents($("#msgPreviewBody"));
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        document.execCommand("copy");
        showToast(t("copiedMsg"));
      }
    });

    $("#sendFromPreviewBtn").addEventListener("click", () => {
      const url = `https://wa.me/${SITE_CONFIG.whatsappNumber}?text=${encodeURIComponent(state.lastWhatsAppMsg)}`;
      window.open(url, "_blank", "noopener,noreferrer");
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeAllOverlays();
    });

    window.addEventListener("scroll", () => {
      $(".header").classList.toggle("scrolled", window.scrollY > 12);
    });
  }

  function init() {
    populateCities();
    applyDirectionAndLang();
    renderFilters();
    renderProducts();
    hydrateCustomerInputs();
    updateCartUI();
    bindEvents();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
