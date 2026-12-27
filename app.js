const STORAGE_CART_KEY = "smartcart_v2_cart";
const STORAGE_ENDPOINT_KEY = "smartcart_v2_ai_endpoint";

// 1. Database + Store Layout Metadata
const products = {
  "6294011607141": {
    barcode: "6294011607141",
    name: "Lulu Yogurt Drink",
    price: 2.5,
    category: "dairy",
    aisle: "Aisle 2, Row B (Chilled Dairy)",
    description:
      "Chilled probiotic yogurt drink with a tangy, lightly salted finish. Pairs well with flatbreads, rice bowls, or savory snacks.",
    pairings: [
      {
        name: "Flatbread / Pita",
        aisle: "Aisle 1, Row A (Bakery)",
        reason: "Balances tanginess and works for dipping."
      },
      {
        name: "Basmati Rice",
        aisle: "Aisle 5, Row C (Grains)",
        reason: "Base for savory yogurt rice bowls."
      },
      {
        name: "Cucumber & Mint",
        aisle: "Aisle 3, Row A (Produce)",
        reason: "Adds crunch and freshness."
      }
    ]
  },
  "1234567890123": {
    barcode: "1234567890123",
    name: "Test Item (Crisp Crackers)",
    price: 1.0,
    category: "pantry",
    aisle: "Aisle 1, Row C (Snacks)",
    description:
      "Crisp toasted snack crackers suited for quick scanner checks, grazing boards, or soup toppings.",
    pairings: [
      {
        name: "Lulu Yogurt Drink",
        aisle: "Aisle 2, Row B (Chilled Dairy)",
        reason: "Cool drink alongside salty crunch."
      },
      {
        name: "Hummus Dip",
        aisle: "Aisle 2, Row D (Deli)",
        reason: "Turns crackers into a quick snack plate."
      }
    ]
  }
};

let cart = [];
let total = 0;
let lastScanCode = "";
let lastScanTime = 0;
let aiRequestSeq = 0;

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_CART_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        cart = parsed;
      }
    }
  } catch (err) {
    console.warn("Failed to restore saved cart:", err);
  }

  const endpoint = localStorage.getItem(STORAGE_ENDPOINT_KEY) || "";
  const input = document.getElementById("llm-endpoint");
  if (input) input.value = endpoint;
  updateAiModeLabel(endpoint);
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_CART_KEY, JSON.stringify(cart));
  } catch (err) {
    console.warn("Failed to persist cart:", err);
  }
}

function updateAiModeLabel(endpoint) {
  const label = document.getElementById("ai-mode-label");
  if (!label) return;
  label.textContent = endpoint
    ? "Mode: Backend LLM Proxy"
    : "Mode: Local Smart Fallback";
}

function toggleSettings() {
  const box = document.getElementById("settings-box");
  if (box) box.classList.toggle("open");
}

function saveEndpoint() {
  const input = document.getElementById("llm-endpoint");
  const endpoint = input ? input.value.trim() : "";
  localStorage.setItem(STORAGE_ENDPOINT_KEY, endpoint);
  updateAiModeLabel(endpoint);
  const lastProduct = cart.length ? products[cart[cart.length - 1].barcode] || null : null;
  refreshAiPanels(lastProduct);
}

function setStatusDot(online) {
  const dot = document.getElementById("status-dot");
  if (dot) dot.style.background = online ? "#22c55e" : "#f59e0b";
}

function setFeedback(message, color) {
  const feedback = document.getElementById("feedback");
  if (!feedback) return;
  feedback.textContent = message;
  feedback.style.color = color;
}

function handleManualSubmit(event) {
  event.preventDefault();
  const input = document.getElementById("manual-barcode");
  if (!input) return;
  const code = input.value.trim();
  if (!code) return;
  processBarcode(code, true);
  input.value = "";
}

function onScanSuccess(decodedText) {
  const code = (decodedText || "").trim();
  if (!code) return;
  processBarcode(code, false);
}

function processBarcode(code, bypassCooldown) {
  const now = Date.now();
  if (!bypassCooldown && code === lastScanCode && now - lastScanTime < 2500) {
    return;
  }
  lastScanCode = code;
  lastScanTime = now;

  const item = products[code];
  if (!item) {
    console.log("Unknown Item Detected. Not adding to cart.");
    setFeedback(`Unrecognized Item (${code}) - Not Added`, "#f87171");
    if (navigator.vibrate) navigator.vibrate([100, 50, 100]);
    setTimeout(() => setFeedback("", "#ffffff"), 2500);
    return;
  }

  const existing = cart.find((entry) => entry.barcode === item.barcode);
  if (existing) {
    existing.qty += 1;
  } else {
    cart.push({
      barcode: item.barcode,
      name: item.name,
      price: item.price,
      category: item.category,
      aisle: item.aisle,
      qty: 1
    });
  }

  saveState();
  renderCart();
  refreshAiPanels(item);

  setFeedback(`Added: ${item.name}`, "#4ade80");
  const beep = document.getElementById("beep");
  if (beep) {
    beep.currentTime = 0;
    beep.play().catch(() => {});
  }
  if (navigator.vibrate) navigator.vibrate(200);
  setTimeout(() => setFeedback("", "#ffffff"), 2500);
}

function changeQty(barcode, delta) {
  const idx = cart.findIndex((entry) => entry.barcode === barcode);
  if (idx === -1) return;
  cart[idx].qty += delta;
  if (cart[idx].qty <= 0) {
    cart.splice(idx, 1);
  }
  saveState();
  renderCart();
  const lastProduct = cart.length ? products[cart[cart.length - 1].barcode] || null : null;
  refreshAiPanels(lastProduct);
}

function clearCart() {
  cart = [];
  total = 0;
  saveState();
  renderCart();
  refreshAiPanels(null);
  setFeedback("Cart cleared.", "#cbd5e1");
}

function computeTotalCents() {
  return cart.reduce((sum, entry) => sum + Math.round(entry.price * 100) * entry.qty, 0);
}

function renderCart() {
  const list = document.getElementById("cart-list");
  if (!list) return;
  list.textContent = "";

  let itemCount = 0;
  for (const entry of cart) {
    itemCount += entry.qty;

    const li = document.createElement("li");

    const info = document.createElement("div");
    const nameEl = document.createElement("div");
    nameEl.style.fontWeight = "700";
    nameEl.textContent = entry.name;

    const metaEl = document.createElement("div");
    metaEl.className = "cart-item-meta";
    metaEl.textContent = `$${entry.price.toFixed(2)} each · ${entry.aisle}`;

    info.appendChild(nameEl);
    info.appendChild(metaEl);

    const controls = document.createElement("div");
    controls.className = "qty-controls";

    const minusBtn = document.createElement("button");
    minusBtn.type = "button";
    minusBtn.className = "qty-btn";
    minusBtn.textContent = "-";
    minusBtn.addEventListener("click", () => changeQty(entry.barcode, -1));

    const qtyText = document.createElement("span");
    qtyText.textContent = String(entry.qty);
    qtyText.style.minWidth = "20px";
    qtyText.style.textAlign = "center";
    qtyText.style.fontWeight = "700";

    const plusBtn = document.createElement("button");
    plusBtn.type = "button";
    plusBtn.className = "qty-btn";
    plusBtn.textContent = "+";
    plusBtn.addEventListener("click", () => changeQty(entry.barcode, 1));

    controls.appendChild(minusBtn);
    controls.appendChild(qtyText);
    controls.appendChild(plusBtn);

    li.appendChild(info);
    li.appendChild(controls);
    list.appendChild(li);
  }

  total = computeTotalCents() / 100;
  const countEl = document.getElementById("item-count");
  const totalEl = document.getElementById("total-price");
  if (countEl) countEl.textContent = `${itemCount} item${itemCount === 1 ? "" : "s"}`;
  if (totalEl) totalEl.textContent = total.toFixed(2);
}

function buildLocalAiSuggestions(activeProduct, currentCart) {
  if (!activeProduct && currentCart.length === 0) {
    return {
      title: "Scan an item to see details",
      description:
        "AI descriptions, aisle/row pairings, and dish suggestions update automatically as you scan.",
      aisle: "",
      pairings: [],
      dishes: []
    };
  }

  const categories = new Set(currentCart.map((i) => i.category));
  const names = currentCart.map((i) => i.name).join(", ");
  const dishes = [];

  if (categories.has("dairy") && categories.has("pantry")) {
    dishes.push({
      title: "Grazing Plate & Chilled Yogurt Cooler",
      uses: names,
      missing: "Cucumber, fresh mint, olive oil (Aisle 3, Row A)",
      steps: "Arrange crackers with chilled yogurt drink; add sliced cucumber if grabbing produce."
    });
  }
  if (categories.has("dairy")) {
    dishes.push({
      title: "Savory Yogurt Rice Bowl",
      uses: names,
      missing: "Cooked rice, cumin or mustard seeds (Aisle 5, Row C)",
      steps: "Whisk yogurt drink with a pinch of salt and spoon over warm grains."
    });
  }
  if (dishes.length === 0) {
    dishes.push({
      title: "Quick Snack Plate",
      uses: names,
      missing: "Dip or fresh fruit (Aisle 2, Row D)",
      steps: "Pair your scanned items with a fresh side for balance."
    });
  }

  return {
    title: activeProduct ? activeProduct.name : "Cart Summary",
    description: activeProduct
      ? activeProduct.description
      : "Review pairings and dishes for your current cart.",
    aisle: activeProduct ? `Location: ${activeProduct.aisle}` : "",
    pairings: activeProduct && Array.isArray(activeProduct.pairings) ? activeProduct.pairings : [],
    dishes
  };
}

async function refreshAiPanels(activeProduct) {
  const seq = ++aiRequestSeq;
  const fallback = buildLocalAiSuggestions(activeProduct, cart);
  const endpoint = localStorage.getItem(STORAGE_ENDPOINT_KEY) || "";
  let payload = fallback;

  if (endpoint && cart.length > 0) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ activeProduct, cart })
      });
      if (response.ok) {
        const remote = await response.json();
        if (seq !== aiRequestSeq) return;
        payload = { ...fallback, ...remote };
        setStatusDot(true);
      } else {
        setStatusDot(false);
      }
    } catch (err) {
      console.warn("AI endpoint unreachable, using fallback:", err);
      setStatusDot(false);
    }
  } else {
    setStatusDot(true);
  }

  const titleEl = document.getElementById("ai-product-title");
  const descEl = document.getElementById("ai-product-desc");
  const aisleEl = document.getElementById("ai-product-aisle");
  if (titleEl) titleEl.textContent = payload.title;
  if (descEl) descEl.textContent = payload.description;
  if (aisleEl) aisleEl.textContent = payload.aisle;

  const pairingsEl = document.getElementById("pairings-container");
  if (pairingsEl) {
    pairingsEl.textContent = "";
    if (!payload.pairings || payload.pairings.length === 0) {
      pairingsEl.textContent = "No pairings yet—scan an item for aisle and row suggestions.";
    } else {
      for (const p of payload.pairings) {
        const row = document.createElement("div");
        row.className = "pairing-item";
        const strong = document.createElement("strong");
        strong.textContent = p.name;
        const meta = document.createElement("div");
        meta.className = "cart-item-meta";
        meta.textContent = `${p.aisle} — ${p.reason}`;
        row.appendChild(strong);
        row.appendChild(meta);
        pairingsEl.appendChild(row);
      }
    }
  }

  const dishesEl = document.getElementById("dishes-container");
  if (dishesEl) {
    dishesEl.textContent = "";
    if (!payload.dishes || payload.dishes.length === 0) {
      dishesEl.textContent = "Add items to see dishes you can make.";
    } else {
      for (const d of payload.dishes) {
        const card = document.createElement("div");
        card.className = "dish-card";
        const h = document.createElement("div");
        h.style.fontWeight = "700";
        h.textContent = d.title;

        const uses = document.createElement("div");
        uses.className = "cart-item-meta";
        uses.textContent = `Uses: ${d.uses}`;

        const missing = document.createElement("div");
        missing.className = "dish-missing";
        missing.textContent = `Also needed: ${d.missing}`;

        const steps = document.createElement("p");
        steps.style.margin = "6px 0 0 0";
        steps.style.fontSize = "0.9rem";
        steps.textContent = d.steps;

        card.appendChild(h);
        card.appendChild(uses);
        card.appendChild(missing);
        card.appendChild(steps);
        dishesEl.appendChild(card);
      }
    }
  }
}

function checkout() {
  if (cart.length === 0) {
    alert("Your basket is empty!");
    return;
  }
  const container = document.getElementById("receipt-items");
  const totalEl = document.getElementById("receipt-total");
  const modal = document.getElementById("receipt-modal");

  if (container && totalEl && modal) {
    container.textContent = "";
    for (const entry of cart) {
      const line = document.createElement("div");
      line.className = "cart-item";
      line.textContent = `${entry.qty}x ${entry.name} — $${(entry.price * entry.qty).toFixed(2)}`;
      container.appendChild(line);
    }
    totalEl.textContent = total.toFixed(2);
    modal.classList.add("open");
  } else {
    alert(`--- RECEIPT ---\nTotal: $${total.toFixed(2)}`);
    clearCart();
  }
}

function closeReceipt() {
  const modal = document.getElementById("receipt-modal");
  if (modal) modal.classList.remove("open");
}

function finishCheckout() {
  closeReceipt();
  clearCart();
}

// Initialize
loadState();
renderCart();
refreshAiPanels(cart.length ? products[cart[cart.length - 1].barcode] || null : null);

if (typeof Html5QrcodeScanner !== "undefined") {
  const html5QrcodeScanner = new Html5QrcodeScanner(
    "reader",
    { fps: 15, qrbox: { width: 250, height: 250 }, aspectRatio: 1.0 },
    false
  );
  html5QrcodeScanner.render(onScanSuccess, () => {});
}
