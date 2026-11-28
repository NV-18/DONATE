import { auth, db } from "./firebase-config.js";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
  deleteUser
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import {
  doc,
  setDoc,
  getDoc,
  getDocs,
  addDoc,
  deleteDoc,
  deleteField,
  collection,
  query,
  where,
  onSnapshot,
  updateDoc,
  runTransaction,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

function fileToCompressedDataUrl(file, maxSize = 220, quality = 0.78) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith("image/")) {
      return reject(new Error("Please choose a valid image file (PNG, JPG, WebP)."));
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        if (dataUrl.length > 450000) {
          return reject(new Error("Image is still too large after compression. Try a smaller image."));
        }
        resolve(dataUrl);
      };
      img.onerror = () => reject(new Error("Could not load selected image."));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error("Failed to read image file."));
    reader.readAsDataURL(file);
  });
}

function buildTrustBadgeHTML(trustName, logoUrl = "") {
  const safeName = (trustName || "Trust").replace(/"/g, "&quot;");
  return `
    <div class="flex items-center gap-2 min-w-0">
      ${
        logoUrl
          ? `<img src="${logoUrl}" alt="${safeName} logo" class="w-7 h-7 rounded-lg object-cover border border-slate-200 bg-white shrink-0" />`
          : `<span class="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 text-xs font-extrabold">${safeName.charAt(0).toUpperCase()}</span>`
      }
      <span class="text-xs font-extrabold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg truncate">
        ${trustName}
      </span>
    </div>
  `;
}

function buildProgressBarHTML(needed, fulfilled, pledged = 0) {
  const safeNeeded = Math.max(1, Number(needed) || 1);
  const safeFulfilled = Math.min(safeNeeded, Math.max(0, Number(fulfilled) || 0));
  const safePledged = Math.max(0, Number(pledged) || 0);

  const deliveredPct = Math.min(100, Math.round((safeFulfilled / safeNeeded) * 100));
  const pledgedPct = Math.min(100 - deliveredPct, Math.round((safePledged / safeNeeded) * 100));
  const remaining = Math.max(0, safeNeeded - safeFulfilled);

  return `
    <div class="space-y-2 bg-slate-50 p-3 rounded-xl border border-slate-200/80">
      <div class="flex justify-between items-center text-xs font-bold">
        <span class="text-emerald-700">${safeFulfilled} / ${safeNeeded} Donated (${deliveredPct}%)</span>
        <span class="text-slate-600">${remaining} Left</span>
      </div>

      <div class="w-full bg-slate-200 h-3 rounded-full overflow-hidden flex">
        <div class="bg-emerald-600 h-full transition-all duration-500" style="width: ${deliveredPct}%" title="Approved & Delivered: ${safeFulfilled}"></div>
        <div class="bg-amber-400 h-full transition-all duration-500" style="width: ${pledgedPct}%" title="Pledged (Pending Delivery): ${safePledged}"></div>
      </div>

      <div class="flex items-center justify-between text-[11px] text-slate-500 pt-0.5">
        <span class="flex items-center gap-1.5">
          <span class="w-2 h-2 rounded-full bg-emerald-600 inline-block"></span>
          Delivered: <strong class="text-slate-700">${safeFulfilled}</strong>
        </span>
        <span class="flex items-center gap-1.5">
          <span class="w-2 h-2 rounded-full bg-amber-400 inline-block"></span>
          Pledged: <strong class="text-slate-700">${safePledged}</strong>
        </span>
        <span>Target: <strong class="text-slate-700">${safeNeeded}</strong></span>
      </div>
    </div>
  `;
}

// ==========================================
// INDEX PAGE: TABS, SIGNUP LOGO, LOGIN & SIGNUP
// ==========================================
const loginTab = document.getElementById("loginTab");
const signupTab = document.getElementById("signupTab");
const signupRoleSelect = document.getElementById("signupRole");
const signupLogoBox = document.getElementById("signupLogoBox");

let pendingSignupLogo = "";

const syncSignupLogoBoxVisibility = () => {
  if (!signupLogoBox || !signupRoleSelect) return;
  if (signupRoleSelect.value === "trust") {
    signupLogoBox.classList.remove("hidden");
  } else {
    signupLogoBox.classList.add("hidden");
  }
};

if (signupRoleSelect) {
  signupRoleSelect.onchange = syncSignupLogoBoxVisibility;
  syncSignupLogoBoxVisibility();
}

if (loginTab && signupTab) {
  loginTab.onclick = () => {
    document.getElementById("loginForm").classList.remove("hidden");
    document.getElementById("signupForm").classList.add("hidden");
    loginTab.className = "w-1/2 py-2 text-sm font-bold rounded-lg bg-white text-emerald-700 shadow-sm transition";
    signupTab.className = "w-1/2 py-2 text-sm font-bold rounded-lg text-slate-600 hover:text-slate-900 transition";
  };
  signupTab.onclick = () => {
    document.getElementById("signupForm").classList.remove("hidden");
    document.getElementById("loginForm").classList.add("hidden");
    signupTab.className = "w-1/2 py-2 text-sm font-bold rounded-lg bg-white text-emerald-700 shadow-sm transition";
    loginTab.className = "w-1/2 py-2 text-sm font-bold rounded-lg text-slate-600 hover:text-slate-900 transition";
    syncSignupLogoBoxVisibility();
  };
}

const signupLogoInput = document.getElementById("signupLogoInput");
if (signupLogoInput) {
  signupLogoInput.onchange = async (e) => {
    const file = e.target.files?.[0];
    const preview = document.getElementById("signupLogoPreview");
    const status = document.getElementById("signupLogoStatus");
    if (!file) return;
    try {
      pendingSignupLogo = await fileToCompressedDataUrl(file);
      if (preview) {
        preview.src = pendingSignupLogo;
        preview.classList.remove("hidden");
      }
      if (status) status.textContent = "Logo ready";
    } catch (err) {
      pendingSignupLogo = "";
      if (preview) preview.classList.add("hidden");
      alert(err.message);
    }
  };
}

const signupForm = document.getElementById("signupForm");
if (signupForm) {
  signupForm.onsubmit = async (e) => {
    e.preventDefault();
    try {
      const name = document.getElementById("signupName").value.trim();
      const email = document.getElementById("signupEmail").value.trim();
      const password = document.getElementById("signupPassword").value;
      const role = document.getElementById("signupRole").value;

      const cred = await createUserWithEmailAndPassword(auth, email, password);
      const profilePayload = { name, email, role };
      if (role === "trust" && pendingSignupLogo) {
        profilePayload.logoUrl = pendingSignupLogo;
      }

      await setDoc(doc(db, "users", cred.user.uid), profilePayload);
      window.location.href = role === "trust" ? "trust-dashboard.html" : "donor-dashboard.html";
    } catch (err) {
      alert(err.message);
    }
  };
}

const loginForm = document.getElementById("loginForm");
if (loginForm) {
  loginForm.onsubmit = async (e) => {
    e.preventDefault();
    try {
      const email = document.getElementById("loginEmail").value.trim();
      const password = document.getElementById("loginPassword").value;

      const cred = await signInWithEmailAndPassword(auth, email, password);
      const userRef = doc(db, "users", cred.user.uid);
      const userSnap = await getDoc(userRef);
      const existingData = userSnap.exists() ? userSnap.data() : {};
      const role = existingData.role || "donor";

      window.location.href = role === "trust" ? "trust-dashboard.html" : "donor-dashboard.html";
    } catch (err) {
      alert(err.message);
    }
  };
}

const handleLogout = async () => {
  await signOut(auth);
  window.location.href = "index.html";
};

const logoutBtn = document.getElementById("logoutBtn");
if (logoutBtn) logoutBtn.onclick = handleLogout;

// ==========================================
// AUTH STATE, SLIDING DRAWER & DASHBOARDS
// ==========================================
onAuthStateChanged(auth, async (user) => {
  if (!user) {
    if (!window.location.pathname.endsWith("index.html") && window.location.pathname !== "/") {
      window.location.href = "index.html";
    }
    return;
  }

  const userRef = doc(db, "users", user.uid);
  const userSnap = await getDoc(userRef);
  const userData = userSnap.exists()
    ? userSnap.data()
    : { name: user.email || "User", email: user.email || "", role: "donor" };

  const welcomeEl = document.getElementById("welcomeUser");
  if (welcomeEl) welcomeEl.textContent = `Hi, ${userData.name}`;

  const navLogo = document.getElementById("navTrustLogo");
  const navBadge = document.getElementById("navDefaultBadge");
  const applyNavbarLogo = (logoUrl) => {
    if (!navLogo) return;
    if (logoUrl) {
      navLogo.src = logoUrl;
      navLogo.classList.remove("hidden");
      if (navBadge) navBadge.classList.add("hidden");
    } else {
      navLogo.src = "";
      navLogo.classList.add("hidden");
      if (navBadge) navBadge.classList.remove("hidden");
    }
  };
  applyNavbarLogo(userData.logoUrl);

  // Left-to-Right Sliding Account Drawer Setup
  const openDrawerBtn = document.getElementById("openDrawerBtn");
  const closeDrawerBtn = document.getElementById("closeDrawerBtn");
  const drawerBackdrop = document.getElementById("drawerBackdrop");
  const accountDrawer = document.getElementById("accountDrawer");
  const drawerLogoutBtn = document.getElementById("drawerLogoutBtn");
  const deleteAccountBtn = document.getElementById("deleteAccountBtn");
  const drawerLogoTrigger = document.getElementById("drawerLogoTrigger");
  const drawerLogoInput = document.getElementById("drawerLogoInput");
  const logoChoicePanel = document.getElementById("logoChoicePanel");
  const chooseUpdateLogoBtn = document.getElementById("chooseUpdateLogoBtn");
  const chooseRemoveLogoBtn = document.getElementById("chooseRemoveLogoBtn");

  const populateDrawer = () => {
    const nameEl = document.getElementById("drawerUserName");
    const emailEl = document.getElementById("drawerUserEmail");
    const roleEl = document.getElementById("drawerUserRole");
    const avatarImg = document.getElementById("drawerAvatarImg");
    const avatarFallback = document.getElementById("drawerAvatarFallback");

    if (nameEl) nameEl.textContent = userData.name || "User";
    if (emailEl) emailEl.textContent = userData.email || user.email || "";
    if (roleEl) {
      roleEl.textContent = (userData.role || "donor").toUpperCase();
    }

    if (userData.logoUrl && avatarImg) {
      avatarImg.src = userData.logoUrl;
      avatarImg.classList.remove("hidden");
      if (avatarFallback) avatarFallback.classList.add("hidden");
    } else if (avatarImg && avatarFallback) {
      avatarImg.src = "";
      avatarImg.classList.add("hidden");
      avatarFallback.classList.remove("hidden");
    }

    if (chooseRemoveLogoBtn) {
      if (userData.logoUrl) {
        chooseRemoveLogoBtn.classList.remove("hidden");
      } else {
        chooseRemoveLogoBtn.classList.add("hidden");
      }
    }
  };

  const openDrawer = () => {
    populateDrawer();
    if (logoChoicePanel) logoChoicePanel.classList.add("hidden");
    if (drawerBackdrop) drawerBackdrop.classList.remove("hidden");
    if (accountDrawer) accountDrawer.classList.remove("-translate-x-full");
  };

  const closeDrawer = () => {
    if (logoChoicePanel) logoChoicePanel.classList.add("hidden");
    if (accountDrawer) accountDrawer.classList.add("-translate-x-full");
    if (drawerBackdrop) drawerBackdrop.classList.add("hidden");
  };

  if (openDrawerBtn) openDrawerBtn.onclick = openDrawer;
  if (closeDrawerBtn) closeDrawerBtn.onclick = closeDrawer;
  if (drawerBackdrop) drawerBackdrop.onclick = closeDrawer;
  if (drawerLogoutBtn) drawerLogoutBtn.onclick = handleLogout;

  // Clicking logo asks whether to Update Image or Remove Image
  if (drawerLogoTrigger && logoChoicePanel && drawerLogoInput) {
    drawerLogoTrigger.onclick = () => {
      if (!userData.logoUrl) {
        drawerLogoInput.click();
        return;
      }
      logoChoicePanel.classList.toggle("hidden");
    };
  }

  if (chooseUpdateLogoBtn && drawerLogoInput) {
    chooseUpdateLogoBtn.onclick = () => {
      drawerLogoInput.click();
    };
  }

  if (chooseRemoveLogoBtn) {
    chooseRemoveLogoBtn.onclick = async () => {
      const msgEl = document.getElementById("drawerLogoMsg");
      chooseRemoveLogoBtn.disabled = true;
      try {
        await updateDoc(userRef, { logoUrl: deleteField() });
        userData.logoUrl = "";

        const ownReqs = await getDocs(
          query(collection(db, "requirements"), where("trustId", "==", user.uid))
        );
        await Promise.allSettled(
          ownReqs.docs.map((reqDoc) =>
            updateDoc(doc(db, "requirements", reqDoc.id), { trustLogo: "" })
          )
        );

        if (drawerLogoInput) drawerLogoInput.value = "";
        if (logoChoicePanel) logoChoicePanel.classList.add("hidden");
        populateDrawer();
        applyNavbarLogo("");
        if (msgEl) {
          msgEl.textContent = "Logo removed";
          msgEl.className = "text-[11px] font-semibold text-rose-600 truncate";
        }
      } catch (err) {
        alert(err.message);
      } finally {
        chooseRemoveLogoBtn.disabled = false;
      }
    };
  }

  if (drawerLogoInput) {
    drawerLogoInput.onchange = async (e) => {
      const file = e.target.files?.[0];
      const msgEl = document.getElementById("drawerLogoMsg");
      if (!file) return;
      try {
        const compressed = await fileToCompressedDataUrl(file);
        await setDoc(userRef, { logoUrl: compressed }, { merge: true });
        userData.logoUrl = compressed;

        const ownReqs = await getDocs(
          query(collection(db, "requirements"), where("trustId", "==", user.uid))
        );
        await Promise.allSettled(
          ownReqs.docs.map((reqDoc) =>
            updateDoc(doc(db, "requirements", reqDoc.id), { trustLogo: compressed })
          )
        );

        if (logoChoicePanel) logoChoicePanel.classList.add("hidden");
        populateDrawer();
        applyNavbarLogo(compressed);
        if (msgEl) {
          msgEl.textContent = "Logo updated!";
          msgEl.className = "text-[11px] font-semibold text-emerald-600 truncate";
        }
      } catch (err) {
        alert(err.message);
      }
    };
  }

  if (deleteAccountBtn) {
    deleteAccountBtn.onclick = async () => {
      const confirmed = confirm(
        "Permanently delete your DONATE account and profile data? This cannot be undone."
      );
      if (!confirmed) return;

      deleteAccountBtn.disabled = true;
      try {
        if (userData.role === "trust") {
          const reqSnap = await getDocs(query(collection(db, "requirements"), where("trustId", "==", user.uid)));
          await Promise.allSettled(reqSnap.docs.map((d) => deleteDoc(doc(db, "requirements", d.id))));

          const donSnap = await getDocs(query(collection(db, "donations"), where("trustId", "==", user.uid)));
          await Promise.allSettled(donSnap.docs.map((d) => deleteDoc(doc(db, "donations", d.id))));
        }

        await deleteDoc(userRef).catch(() => {});
        await deleteUser(user);
        window.location.href = "index.html";
      } catch (err) {
        if (err.code === "auth/requires-recent-login") {
          alert("For security, please log out, log back in, and then click Delete Account again.");
        } else {
          alert(err.message);
        }
        deleteAccountBtn.disabled = false;
      }
    };
  }

  // ==========================================
  // TRUST PORTAL LOGIC
  // ==========================================
  if (window.location.pathname.includes("trust-dashboard.html")) {
    if (userData.role !== "trust") window.location.href = "donor-dashboard.html";

    let trustDonationsCache = [];
    let historyCount = 0;
    const downloadPdfBtn = document.getElementById("downloadPdfBtn");
    const toggleHistoryBtn = document.getElementById("toggleTrustHistoryBtn");
    const toggleHistoryLabel = document.getElementById("toggleTrustHistoryLabel");
    const historySection = document.getElementById("trustHistorySection");

    const updateTrustHistoryButtonText = () => {
      if (!toggleHistoryLabel) return;
      const isOpen = historySection && !historySection.classList.contains("hidden");
      toggleHistoryLabel.textContent = isOpen
        ? `Hide Approved & Rejected (${historyCount})`
        : `Approved & Rejected (${historyCount})`;
    };

    if (toggleHistoryBtn && historySection) {
      toggleHistoryBtn.onclick = () => {
        historySection.classList.toggle("hidden");
        updateTrustHistoryButtonText();
      };
    }

    if (downloadPdfBtn) {
      downloadPdfBtn.onclick = () => {
        if (!trustDonationsCache.length) {
          return alert("No donation records available to export yet.");
        }

        const { jsPDF } = window.jspdf;
        const docPdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
        const pageWidth = docPdf.internal.pageSize.getWidth();
        const pageHeight = docPdf.internal.pageSize.getHeight();
        const margin = 14;

        let approvedQtyTotal = 0;
        let pendingQtyTotal = 0;
        let approvedCount = 0;
        let pendingCount = 0;

        trustDonationsCache.forEach((don) => {
          const qty = Number(don.quantityDonated) || 0;
          const st = (don.status || "pending").toLowerCase();
          if (st === "approved") {
            approvedQtyTotal += qty;
            approvedCount++;
          } else if (st === "pending") {
            pendingQtyTotal += qty;
            pendingCount++;
          }
        });

        docPdf.setFillColor(5, 150, 105);
        docPdf.rect(0, 0, pageWidth, 30, "F");

        docPdf.setFont("helvetica", "bold");
        docPdf.setFontSize(16);
        docPdf.setTextColor(255, 255, 255);
        docPdf.text("DONATE — Donation & Delivery Report", margin, 13);

        docPdf.setFont("helvetica", "normal");
        docPdf.setFontSize(10);
        docPdf.text(`Trust: ${userData.name}`, margin, 21);

        const generatedStr = new Date().toLocaleString("en-IN", {
          day: "2-digit",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit"
        });
        docPdf.setFontSize(8.5);
        docPdf.text(`Generated: ${generatedStr}`, pageWidth - margin, 13, { align: "right" });
        docPdf.text(`Total Entries: ${trustDonationsCache.length}`, pageWidth - margin, 21, { align: "right" });

        const gap = 4;
        const cardW = (pageWidth - margin * 2 - gap * 2) / 3;
        const cardY = 36;
        const cardH = 16;

        const cards = [
          {
            label: "APPROVED DELIVERIES",
            value: `${approvedQtyTotal} units (${approvedCount})`,
            bg: [236, 253, 245],
            border: [167, 243, 208],
            accent: [4, 120, 87]
          },
          {
            label: "PENDING PLEDGES",
            value: `${pendingQtyTotal} units (${pendingCount})`,
            bg: [255, 251, 235],
            border: [253, 230, 138],
            accent: [180, 83, 9]
          },
          {
            label: "TOTAL RECORDS",
            value: `${trustDonationsCache.length} entries`,
            bg: [248, 250, 252],
            border: [203, 213, 225],
            accent: [30, 41, 59]
          }
        ];

        cards.forEach((c, i) => {
          const x = margin + i * (cardW + gap);
          docPdf.setFillColor(...c.bg);
          docPdf.setDrawColor(...c.border);
          docPdf.roundedRect(x, cardY, cardW, cardH, 2, 2, "FD");

          docPdf.setFont("helvetica", "bold");
          docPdf.setFontSize(7.5);
          docPdf.setTextColor(100, 116, 139);
          docPdf.text(c.label, x + 3.5, cardY + 5.5);

          docPdf.setFontSize(10.5);
          docPdf.setTextColor(...c.accent);
          docPdf.text(c.value, x + 3.5, cardY + 12);
        });

        const rows = trustDonationsCache.map((don, idx) => {
          const dateStr = don.createdAt?.toDate
            ? don.createdAt.toDate().toLocaleDateString("en-IN", {
                day: "2-digit",
                month: "short",
                year: "numeric"
              })
            : "—";

          return [
            String(idx + 1),
            don.donorName || "Donor",
            don.donorPhone || "—",
            don.itemName || "Item",
            String(Number(don.quantityDonated) || 0),
            (don.status || "pending").toUpperCase(),
            dateStr
          ];
        });

        rows.push([
          "",
          "Total Approved Quantity",
          "",
          "",
          String(approvedQtyTotal),
          "",
          ""
        ]);

        docPdf.autoTable({
          startY: cardY + cardH + 7,
          margin: { left: margin, right: margin, bottom: 18 },
          head: [["#", "Donor Name", "Phone", "Item", "Qty", "Status", "Date"]],
          body: rows,
          theme: "grid",
          styles: {
            font: "helvetica",
            fontSize: 9,
            cellPadding: { top: 3, right: 3, bottom: 3, left: 3 },
            lineColor: [226, 232, 240],
            lineWidth: 0.15,
            textColor: [30, 41, 59],
            valign: "middle"
          },
          headStyles: {
            fillColor: [15, 23, 42],
            textColor: [255, 255, 255],
            fontStyle: "bold",
            fontSize: 8.5
          },
          alternateRowStyles: {
            fillColor: [248, 250, 252]
          },
          columnStyles: {
            0: { halign: "center", cellWidth: 10 },
            1: { halign: "left", cellWidth: 38, fontStyle: "bold" },
            2: { halign: "left", cellWidth: 30 },
            3: { halign: "left", cellWidth: "auto" },
            4: { halign: "right", cellWidth: 16, fontStyle: "bold" },
            5: { halign: "center", cellWidth: 26, fontStyle: "bold" },
            6: { halign: "center", cellWidth: 26 }
          },
          didParseCell: (data) => {
            const isTotalRow = data.row.index === rows.length - 1;
            if (isTotalRow) {
              data.cell.styles.fillColor = [236, 253, 245];
              data.cell.styles.textColor = [4, 120, 87];
              data.cell.styles.fontStyle = "bold";
              return;
            }

            if (data.section === "body" && data.column.index === 5) {
              const val = String(data.cell.raw || "").toUpperCase();
              if (val === "APPROVED") {
                data.cell.styles.textColor = [4, 120, 87];
              } else if (val === "PENDING") {
                data.cell.styles.textColor = [180, 83, 9];
              } else {
                data.cell.styles.textColor = [100, 116, 139];
              }
            }
          },
          didDrawPage: () => {
            const pageCount = docPdf.internal.getNumberOfPages();
            const currentPage = docPdf.internal.getCurrentPageInfo().pageNumber;
            docPdf.setFont("helvetica", "normal");
            docPdf.setFontSize(8);
            docPdf.setTextColor(120, 130, 145);
            docPdf.text(
              `DONATE Trust Record — Confidential (${userData.name})`,
              margin,
              pageHeight - 9
            );
            docPdf.text(
              `Page ${currentPage} of ${pageCount}`,
              pageWidth - margin,
              pageHeight - 9,
              { align: "right" }
            );
          }
        });

        const safeName = userData.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
        docPdf.save(`donate-report-${safeName}.pdf`);
      };
    }

    // Publish Requirement
    document.getElementById("reqForm").onsubmit = async (e) => {
      e.preventDefault();
      await addDoc(collection(db, "requirements"), {
        trustId: user.uid,
        trustName: userData.name,
        trustLogo: userData.logoUrl || "",
        itemName: document.getElementById("itemName").value.trim(),
        location: document.getElementById("itemLocation").value.trim(),
        quantityNeeded: Number(document.getElementById("itemQty").value),
        quantityFulfilled: 0,
        quantityPledged: 0,
        createdAt: serverTimestamp()
      });
      e.target.reset();
    };

    // Listen to Trust's Own Requirements
    const reqQ = query(collection(db, "requirements"), where("trustId", "==", user.uid));
    onSnapshot(reqQ, (snap) => {
      const container = document.getElementById("myRequirementsList");
      container.innerHTML = "";
      document.getElementById("statActiveReqs").textContent = snap.size;

      if (snap.empty) {
        container.innerHTML = `<p class="text-sm text-slate-400">No requirements posted yet.</p>`;
        return;
      }

      snap.forEach((d) => {
        const reqId = d.id;
        const item = d.data();
        const activeLogo = item.trustLogo !== undefined ? item.trustLogo : (userData.logoUrl || "");
        const safeFulfilled = Math.min(item.quantityNeeded, Math.max(0, Number(item.quantityFulfilled) || 0));
        const safePledged = Math.max(0, Number(item.quantityPledged) || 0);
        const isComplete = safeFulfilled >= item.quantityNeeded;
        const minAllowedQty = Math.max(1, safeFulfilled);

        const card = document.createElement("div");
        card.className = "p-4 border border-slate-200 rounded-xl bg-white shadow-sm space-y-3";
        card.innerHTML = `
          <div class="flex justify-between items-start gap-2">
            <div class="space-y-1.5 min-w-0">
              ${buildTrustBadgeHTML(item.trustName || userData.name, activeLogo)}
              <p class="font-bold text-slate-900">${item.itemName}</p>
              <p class="text-xs text-slate-500">${item.location || ""}</p>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <span class="text-xs font-bold px-2.5 py-1 rounded-full ${
                isComplete ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"
              }">
                ${isComplete ? "Fulfilled" : "Active"}
              </span>
              <button type="button" class="edit-req-btn text-xs font-semibold text-slate-600 hover:text-emerald-700 bg-slate-100 hover:bg-emerald-50 px-2.5 py-1 rounded-lg transition">
                Edit
              </button>
              <button type="button" class="del-req-btn text-xs font-semibold text-rose-600 hover:bg-rose-50 bg-slate-100 px-2.5 py-1 rounded-lg transition">
                Delete
              </button>
            </div>
          </div>

          ${buildProgressBarHTML(item.quantityNeeded, safeFulfilled, safePledged)}

          <div class="edit-req-panel hidden pt-3 border-t border-slate-100 space-y-2.5">
            <div>
              <label class="block text-[11px] font-semibold uppercase text-slate-500 mb-1">Item Name</label>
              <input type="text" class="edit-req-name w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm" value="${item.itemName.replace(/"/g, "&quot;")}" />
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div>
                <label class="block text-[11px] font-semibold uppercase text-slate-500 mb-1">Target Qty (min ${minAllowedQty})</label>
                <input type="number" min="${minAllowedQty}" class="edit-req-qty w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm" value="${item.quantityNeeded}" />
              </div>
              <div>
                <label class="block text-[11px] font-semibold uppercase text-slate-500 mb-1">City / Area</label>
                <input type="text" class="edit-req-loc w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm" value="${(item.location || "").replace(/"/g, "&quot;")}" />
              </div>
            </div>
            <div class="flex justify-end gap-2">
              <button type="button" class="cancel-req-edit-btn text-xs font-semibold text-slate-600 px-3 py-1.5 rounded-lg bg-slate-100">
                Cancel
              </button>
              <button type="button" class="save-req-edit-btn text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 rounded-lg">
                Save Changes
              </button>
            </div>
          </div>
        `;

        container.appendChild(card);

        const editPanel = card.querySelector(".edit-req-panel");
        card.querySelector(".edit-req-btn").onclick = () => {
          editPanel.classList.toggle("hidden");
        };
        card.querySelector(".cancel-req-edit-btn").onclick = () => {
          editPanel.classList.add("hidden");
        };

        card.querySelector(".save-req-edit-btn").onclick = async (e) => {
          const btn = e.currentTarget;
          const newName = card.querySelector(".edit-req-name").value.trim();
          const newLoc = card.querySelector(".edit-req-loc").value.trim();
          const newQty = Number(card.querySelector(".edit-req-qty").value);

          if (!newName || !newLoc || !newQty || newQty < minAllowedQty) {
            return alert(`Enter a valid name, location, and target quantity of at least ${minAllowedQty}.`);
          }

          btn.disabled = true;
          try {
            await updateDoc(doc(db, "requirements", reqId), {
              itemName: newName,
              location: newLoc,
              quantityNeeded: newQty,
              quantityFulfilled: safeFulfilled,
              quantityPledged: safePledged,
              trustLogo: userData.logoUrl || ""
            });
            editPanel.classList.add("hidden");
          } catch (err) {
            alert(err.message);
            btn.disabled = false;
          }
        };

        card.querySelector(".del-req-btn").onclick = async (e) => {
          const btn = e.currentTarget;
          if (!confirm(`Delete "${item.itemName}"?`)) return;

          btn.disabled = true;
          try {
            await deleteDoc(doc(db, "requirements", reqId));

            const linkedSnap = await getDocs(
              query(
                collection(db, "donations"),
                where("trustId", "==", user.uid),
                where("requirementId", "==", reqId)
              )
            );
            await Promise.allSettled(
              linkedSnap.docs.map((donDoc) => deleteDoc(doc(db, "donations", donDoc.id)))
            );
          } catch (err) {
            alert(err.message);
            btn.disabled = false;
          }
        };
      });
    });

    // Listen to Private Donations for THIS Trust Only
    const donQ = query(collection(db, "donations"), where("trustId", "==", user.uid));
    onSnapshot(donQ, (snap) => {
      const pendingContainer = document.getElementById("trustPendingDonationsList");
      const historyContainer = document.getElementById("trustHistoryDonationsList");
      pendingContainer.innerHTML = "";
      historyContainer.innerHTML = "";
      trustDonationsCache = [];

      let pendingCount = 0;
      let approvedCount = 0;
      let rejectedCount = 0;

      snap.forEach((d) => {
        const donId = d.id;
        const don = d.data();
        trustDonationsCache.push(don);

        const status = don.status || "pending";
        if (status === "pending") {
          pendingCount++;
        } else if (status === "approved") {
          approvedCount++;
        } else if (status === "rejected") {
          rejectedCount++;
        }

        const card = document.createElement("div");
        card.className = `p-4 border rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
          status === "approved"
            ? "bg-emerald-50/60 border-emerald-200"
            : status === "rejected"
            ? "bg-slate-100 border-slate-200 opacity-75"
            : "bg-amber-50/60 border-amber-200"
        }`;

        card.innerHTML = `
          <div class="space-y-1">
            <div class="flex items-center gap-2">
              <span class="font-bold text-slate-900">${don.donorName}</span>
              <span class="text-xs font-bold uppercase px-2 py-0.5 rounded-full ${
                status === "approved"
                  ? "bg-emerald-100 text-emerald-800"
                  : status === "rejected"
                  ? "bg-slate-200 text-slate-700"
                  : "bg-amber-100 text-amber-800"
              }">${status}</span>
            </div>
            <p class="text-sm text-slate-700">
              Pledged <strong>${don.quantityDonated}x</strong> ${don.itemName}
            </p>
            <p class="text-xs text-slate-500">Donor Phone: <strong>${don.donorPhone}</strong></p>
          </div>
          ${
            status === "pending"
              ? `<div class="flex gap-2 shrink-0">
                  <button type="button" class="approve-btn bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3.5 py-2 rounded-lg transition">
                    Approve Delivery
                  </button>
                  <button type="button" class="reject-btn bg-white hover:bg-rose-50 text-rose-600 border border-slate-200 text-xs font-bold px-3 py-2 rounded-lg transition">
                    Cancel
                  </button>
                </div>`
              : ""
          }
        `;

        if (status === "pending") {
          pendingContainer.appendChild(card);

          const approveBtn = card.querySelector(".approve-btn");
          if (approveBtn) {
            approveBtn.onclick = async () => {
              approveBtn.disabled = true;
              try {
                await runTransaction(db, async (tx) => {
                  const donRef = doc(db, "donations", donId);
                  const donSnap = await tx.get(donRef);
                  if (!donSnap.exists() || (donSnap.data().status || "pending") !== "pending") return;

                  const latestDon = donSnap.data();
                  const reqRef = doc(db, "requirements", latestDon.requirementId);
                  const reqSnap = await tx.get(reqRef);
                  if (!reqSnap.exists()) return;

                  const reqData = reqSnap.data();
                  const needed = Number(reqData.quantityNeeded) || 0;
                  const currentFulfilled = Math.min(needed, Math.max(0, Number(reqData.quantityFulfilled) || 0));
                  const currentPledged = Math.max(0, Number(reqData.quantityPledged) || 0);
                  const remainingNeeded = Math.max(0, needed - currentFulfilled);
                  const qtyToApprove = Math.min(remainingNeeded, Number(latestDon.quantityDonated) || 0);

                  tx.update(donRef, {
                    status: "approved",
                    approvedAt: serverTimestamp()
                  });
                  tx.update(reqRef, {
                    quantityFulfilled: Math.min(needed, currentFulfilled + qtyToApprove),
                    quantityPledged: Math.max(0, currentPledged - (Number(latestDon.quantityDonated) || 0))
                  });
                });
              } catch (err) {
                alert(err.message);
                approveBtn.disabled = false;
              }
            };
          }

          const rejectBtn = card.querySelector(".reject-btn");
          if (rejectBtn) {
            rejectBtn.onclick = async () => {
              rejectBtn.disabled = true;
              try {
                await runTransaction(db, async (tx) => {
                  const donRef = doc(db, "donations", donId);
                  const donSnap = await tx.get(donRef);
                  if (!donSnap.exists() || (donSnap.data().status || "pending") !== "pending") return;

                  const latestDon = donSnap.data();
                  const reqRef = doc(db, "requirements", latestDon.requirementId);
                  const reqSnap = await tx.get(reqRef);

                  tx.update(donRef, { status: "rejected" });
                  if (reqSnap.exists()) {
                    const currentPledged = Math.max(0, Number(reqSnap.data().quantityPledged) || 0);
                    tx.update(reqRef, {
                      quantityPledged: Math.max(0, currentPledged - (Number(latestDon.quantityDonated) || 0))
                    });
                  }
                });
              } catch (err) {
                alert(err.message);
                rejectBtn.disabled = false;
              }
            };
          }
        } else {
          historyContainer.appendChild(card);
        }
      });

      if (pendingCount === 0) {
        pendingContainer.innerHTML = `<p class="text-sm text-slate-400 py-5 text-center">No pending pledges right now.</p>`;
      }

      historyCount = approvedCount + rejectedCount;
      if (historyCount === 0) {
        historyContainer.innerHTML = `<p class="text-sm text-slate-400 py-4 text-center">No approved or rejected records yet.</p>`;
      }

      updateTrustHistoryButtonText();
      document.getElementById("statPendingPledges").textContent = pendingCount;
      document.getElementById("statApprovedPledges").textContent = approvedCount;
    });
  }

  // ==========================================
  // DONOR PORTAL LOGIC
  // ==========================================
  if (window.location.pathname.includes("donor-dashboard.html")) {
    if (userData.role !== "donor") window.location.href = "trust-dashboard.html";

    let allDocs = [];
    const reqMap = new Map();
    let donorHistoryCount = 0;
    const searchInput = document.getElementById("searchInput");
    const toggleDonorHistoryBtn = document.getElementById("toggleDonorHistoryBtn");
    const toggleDonorHistoryLabel = document.getElementById("toggleDonorHistoryLabel");
    const donorHistorySection = document.getElementById("donorHistorySection");

    const updateDonorHistoryButtonText = () => {
      if (!toggleDonorHistoryLabel) return;
      const isOpen = donorHistorySection && !donorHistorySection.classList.contains("hidden");
      toggleDonorHistoryLabel.textContent = isOpen
        ? `Hide Approved & Rejected (${donorHistoryCount})`
        : `Approved & Rejected (${donorHistoryCount})`;
    };

    if (toggleDonorHistoryBtn && donorHistorySection) {
      toggleDonorHistoryBtn.onclick = () => {
        donorHistorySection.classList.toggle("hidden");
        updateDonorHistoryButtonText();
      };
    }

    const renderRequirements = () => {
      const term = (searchInput?.value || "").toLowerCase();
      const container = document.getElementById("allRequirementsList");
      container.innerHTML = "";

      allDocs.forEach(({ id, item }) => {
        const needed = Number(item.quantityNeeded) || 0;
        const fulfilled = Math.min(needed, Math.max(0, Number(item.quantityFulfilled) || 0));
        const remaining = Math.max(0, needed - fulfilled);

        if (remaining <= 0) return;

        const searchable = `${item.itemName} ${item.trustName} ${item.location || ""}`.toLowerCase();
        if (term && !searchable.includes(term)) return;

        const pledged = Math.max(0, Number(item.quantityPledged) || 0);
        const availableToPledge = Math.max(0, remaining - pledged);

        const card = document.createElement("div");
        card.className = "bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between space-y-5";
        card.innerHTML = `
          <div class="space-y-3">
            <div class="flex items-center justify-between gap-2">
              ${buildTrustBadgeHTML(item.trustName, item.trustLogo || "")}
              ${item.location ? `<span class="text-xs text-slate-500 font-medium shrink-0">${item.location}</span>` : ""}
            </div>

            <h3 class="text-xl font-bold text-slate-900">${item.itemName}</h3>

            ${buildProgressBarHTML(needed, fulfilled, pledged)}
          </div>

          ${
            availableToPledge > 0
              ? `<div class="space-y-2.5 pt-2 border-t border-slate-100">
                  <div class="grid grid-cols-3 gap-2">
                    <input type="number" id="qty-${id}" min="1" max="${availableToPledge}" placeholder="Qty (max ${availableToPledge})"
                      class="col-span-1 px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                    <input type="tel" id="phone-${id}" placeholder="Your Phone Number"
                      class="col-span-2 px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                  </div>
                  <button type="button" class="donate-btn w-full bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 rounded-xl text-sm font-bold transition">
                    Pledge Donation
                  </button>
                </div>`
              : `<div class="pt-2 border-t border-slate-100">
                  <span class="block text-center text-xs font-bold text-amber-700 bg-amber-50 py-2 rounded-xl">
                    Full remaining quantity currently pledged — awaiting delivery
                  </span>
                </div>`
          }
        `;

        container.appendChild(card);

        const donateBtn = card.querySelector(".donate-btn");
        if (donateBtn) {
          donateBtn.onclick = async () => {
            const qty = Number(document.getElementById(`qty-${id}`).value);
            const phone = document.getElementById(`phone-${id}`).value.trim();
            if (!qty || qty < 1 || qty > availableToPledge || !phone) {
              return alert(`Please enter a quantity between 1 and ${availableToPledge} and a valid phone number.`);
            }

            donateBtn.disabled = true;
            try {
              await runTransaction(db, async (tx) => {
                const reqRef = doc(db, "requirements", id);
                const reqSnap = await tx.get(reqRef);
                if (!reqSnap.exists()) throw new Error("Requirement no longer exists.");

                const reqData = reqSnap.data();
                const reqNeeded = Number(reqData.quantityNeeded) || 0;
                const reqFulfilled = Math.min(reqNeeded, Math.max(0, Number(reqData.quantityFulfilled) || 0));
                const reqPledged = Math.max(0, Number(reqData.quantityPledged) || 0);
                const reqRemaining = Math.max(0, reqNeeded - reqFulfilled);
                const maxNow = Math.max(0, reqRemaining - reqPledged);

                if (qty > maxNow) {
                  throw new Error(`Only ${maxNow} unit(s) available to pledge right now.`);
                }

                const newDonRef = doc(collection(db, "donations"));
                tx.set(newDonRef, {
                  requirementId: id,
                  trustId: reqData.trustId,
                  donorId: user.uid,
                  donorName: userData.name,
                  donorPhone: phone,
                  itemName: reqData.itemName,
                  quantityDonated: qty,
                  status: "pending",
                  createdAt: serverTimestamp()
                });

                tx.update(reqRef, {
                  quantityPledged: reqPledged + qty
                });
              });

              alert("Pledge recorded! Once you deliver the items and the trust approves receipt, the green progress bar will advance.");
            } catch (err) {
              alert(err.message);
              donateBtn.disabled = false;
            }
          };
        }
      });
    };

    onSnapshot(collection(db, "requirements"), (snap) => {
      allDocs = [];
      reqMap.clear();
      snap.forEach((d) => {
        const data = d.data();
        allDocs.push({ id: d.id, item: data });
        reqMap.set(d.id, data);
      });
      renderRequirements();
    });

    if (searchInput) searchInput.oninput = renderRequirements;

    // Listen to Donor's Own Pledges
    const myDonQ = query(collection(db, "donations"), where("donorId", "==", user.uid));
    onSnapshot(myDonQ, (snap) => {
      const pendingContainer = document.getElementById("myPendingPledgesList");
      const historyContainer = document.getElementById("myHistoryPledgesList");
      pendingContainer.innerHTML = "";
      historyContainer.innerHTML = "";

      let pendingCount = 0;
      let historyCountLocal = 0;

      snap.forEach((d) => {
        const donId = d.id;
        const don = d.data();
        const status = don.status || "pending";
        const isPending = status === "pending";

        const parentReq = reqMap.get(don.requirementId);
        const maxExtraForThisPledge = parentReq
          ? Math.max(
              don.quantityDonated,
              (Number(parentReq.quantityNeeded) || 0) -
                Math.min(Number(parentReq.quantityNeeded) || 0, Math.max(0, Number(parentReq.quantityFulfilled) || 0)) -
                Math.max(0, (Number(parentReq.quantityPledged) || 0) - don.quantityDonated)
            )
          : don.quantityDonated;

        const card = document.createElement("div");
        card.className = `p-4 border rounded-xl space-y-3 ${
          status === "approved"
            ? "bg-emerald-50/50 border-emerald-200"
            : status === "rejected"
            ? "bg-slate-100/80 border-slate-200"
            : "bg-slate-50/70 border-slate-200"
        }`;

        card.innerHTML = `
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div class="space-y-1">
              <div class="flex items-center gap-2">
                <span class="font-bold text-slate-900">${don.itemName}</span>
                <span class="text-xs font-bold uppercase px-2 py-0.5 rounded-full ${
                  status === "approved"
                    ? "bg-emerald-100 text-emerald-800"
                    : status === "rejected"
                    ? "bg-slate-200 text-slate-700"
                    : "bg-amber-100 text-amber-800"
                }">${status}</span>
              </div>
              <p class="text-sm text-slate-700">
                Pledged Qty: <strong>${don.quantityDonated}</strong> · Contact: <strong>${don.donorPhone}</strong>
              </p>
            </div>
            ${
              isPending
                ? `<div class="flex gap-2 shrink-0">
                    <button type="button" class="edit-pledge-btn text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 px-3 py-2 rounded-lg transition">
                      Edit Pledge
                    </button>
                    <button type="button" class="del-pledge-btn text-xs font-bold text-rose-600 bg-white hover:bg-rose-50 border border-slate-200 px-3 py-2 rounded-lg transition">
                      Delete Pledge
                    </button>
                  </div>`
                : `<span class="text-xs text-slate-400 italic">Locked (${status})</span>`
            }
          </div>

          ${
            isPending
              ? `<div class="edit-pledge-panel hidden pt-3 border-t border-slate-200 flex flex-col sm:flex-row gap-2 sm:items-end">
                  <div class="flex-1">
                    <label class="block text-[11px] font-semibold uppercase text-slate-500 mb-1">Quantity (max ${maxExtraForThisPledge})</label>
                    <input type="number" min="1" max="${maxExtraForThisPledge}" class="edit-pledge-qty w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white text-sm" value="${don.quantityDonated}" />
                  </div>
                  <div class="flex-1">
                    <label class="block text-[11px] font-semibold uppercase text-slate-500 mb-1">Phone Number</label>
                    <input type="tel" class="edit-pledge-phone w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white text-sm" value="${(don.donorPhone || "").replace(/"/g, "&quot;")}" />
                  </div>
                  <div class="flex gap-2">
                    <button type="button" class="cancel-pledge-edit-btn text-xs font-semibold text-slate-600 bg-slate-200 px-3 py-2 rounded-lg">
                      Cancel
                    </button>
                    <button type="button" class="save-pledge-edit-btn text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 px-3 py-2 rounded-lg">
                      Update
                    </button>
                  </div>
                </div>`
              : ""
          }
        `;

        if (!isPending) {
          historyCountLocal++;
          historyContainer.appendChild(card);
          return;
        }

        pendingCount++;
        pendingContainer.appendChild(card);

        const editPanel = card.querySelector(".edit-pledge-panel");
        card.querySelector(".edit-pledge-btn").onclick = () => {
          editPanel.classList.toggle("hidden");
        };
        card.querySelector(".cancel-pledge-edit-btn").onclick = () => {
          editPanel.classList.add("hidden");
        };

        card.querySelector(".save-pledge-edit-btn").onclick = async (e) => {
          const btn = e.currentTarget;
          const newQty = Number(card.querySelector(".edit-pledge-qty").value);
          const newPhone = card.querySelector(".edit-pledge-phone").value.trim();

          if (!newQty || newQty < 1 || newQty > maxExtraForThisPledge || !newPhone) {
            return alert(`Enter a quantity between 1 and ${maxExtraForThisPledge} and a valid phone number.`);
          }

          btn.disabled = true;
          try {
            await runTransaction(db, async (tx) => {
              const donRef = doc(db, "donations", donId);
              const donSnap = await tx.get(donRef);
              if (!donSnap.exists() || (donSnap.data().status || "pending") !== "pending") {
                throw new Error("This pledge is no longer pending.");
              }

              const oldQty = Number(donSnap.data().quantityDonated) || 0;
              const diffQty = newQty - oldQty;

              tx.update(donRef, {
                quantityDonated: newQty,
                donorPhone: newPhone
              });

              if (diffQty !== 0 && don.requirementId) {
                const reqRef = doc(db, "requirements", don.requirementId);
                const reqSnap = await tx.get(reqRef);
                if (reqSnap.exists()) {
                  const currentPledged = Math.max(0, Number(reqSnap.data().quantityPledged) || 0);
                  tx.update(reqRef, {
                    quantityPledged: Math.max(0, currentPledged + diffQty)
                  });
                }
              }
            });

            editPanel.classList.add("hidden");
          } catch (err) {
            alert(err.message);
            btn.disabled = false;
          }
        };

        card.querySelector(".del-pledge-btn").onclick = async (e) => {
          const btn = e.currentTarget;
          if (!confirm(`Delete your pending pledge of ${don.quantityDonated}x ${don.itemName}?`)) return;

          btn.disabled = true;
          try {
            await runTransaction(db, async (tx) => {
              const donRef = doc(db, "donations", donId);
              const donSnap = await tx.get(donRef);
              if (!donSnap.exists() || (donSnap.data().status || "pending") !== "pending") {
                throw new Error("Only pending pledges can be deleted.");
              }

              const pledgedQty = Number(donSnap.data().quantityDonated) || 0;
              const reqId = donSnap.data().requirementId;
              const reqRef = reqId ? doc(db, "requirements", reqId) : null;
              const reqSnap = reqRef ? await tx.get(reqRef) : null;

              tx.delete(donRef);
              if (reqSnap && reqSnap.exists()) {
                const currentPledged = Math.max(0, Number(reqSnap.data().quantityPledged) || 0);
                tx.update(reqRef, {
                  quantityPledged: Math.max(0, currentPledged - pledgedQty)
                });
              }
            });
          } catch (err) {
            alert(err.message);
            btn.disabled = false;
          }
        };
      });

      if (pendingCount === 0) {
        pendingContainer.innerHTML = `<p class="text-sm text-slate-400">You have no pending pledges right now.</p>`;
      }

      donorHistoryCount = historyCountLocal;
      if (donorHistoryCount === 0) {
        historyContainer.innerHTML = `<p class="text-sm text-slate-400">No approved or rejected pledges yet.</p>`;
      }

      updateDonorHistoryButtonText();
    });
  }
});
