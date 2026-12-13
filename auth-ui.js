import { createAuthClient } from "https://esm.sh/@neon/neon-js@0.10.2/auth";

const baseUrl = window.NEON_AUTH_CONFIG?.baseUrl;
const dataApiUrl = window.NEON_AUTH_CONFIG?.dataApiUrl;

const authClient = createAuthClient(baseUrl);
window.neonAuthClient = authClient;

const gate = document.getElementById("auth-gate");
const dashboard = document.getElementById("dashboard-app");
const dashboardHeader = document.getElementById("dashboard-header");
const signOutButton = document.getElementById("auth-sign-out-button");
const form = document.getElementById("gate-auth-form");
const emailInput = document.getElementById("gate-email");
const passwordInput = document.getElementById("gate-password");
const submitButton = document.getElementById("gate-submit-button");
const status = document.getElementById("gate-auth-status");
const signinTab = document.getElementById("gate-signin-tab");
const signupTab = document.getElementById("gate-signup-tab");
const loadingScreen = document.getElementById("session-loading");

let mode = "signin";
let currentUser = null;

function setStatus(message, isError = false) {
  status.textContent = message;
  status.className = isError
    ? "text-sm text-red-600 min-h-5 text-center"
    : "text-sm text-slate-500 min-h-5 text-center";
}

function setMode(nextMode) {
  mode = nextMode;
  const signingUp = mode === "signup";
  submitButton.textContent = signingUp ? "Create account" : "Sign in";
  passwordInput.autocomplete = signingUp ? "new-password" : "current-password";

  signinTab.className = signingUp
    ? "px-3 py-2 text-sm font-medium text-slate-500 rounded-md"
    : "px-3 py-2 text-sm font-semibold bg-white text-slate-900 rounded-md shadow-sm";
  signupTab.className = signingUp
    ? "px-3 py-2 text-sm font-semibold bg-white text-slate-900 rounded-md shadow-sm"
    : "px-3 py-2 text-sm font-medium text-slate-500 rounded-md";
  setStatus("");
}

async function getToken() {
  if (typeof authClient.token === "function") {
    const tokenResult = await authClient.token();
    if (tokenResult.data?.token) return tokenResult.data.token;
  }

  const sessionResult = await authClient.getSession();
  return sessionResult.data?.session?.token || null;
}

async function loadDashboardConfig() {
  if (!currentUser || !dataApiUrl) return null;
  const token = await getToken();
  if (!token) return null;

  const response = await fetch(`${dataApiUrl}/user_dashboard_config?select=*&limit=1`, {
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`Could not load dashboard configuration (${response.status})`);
  }

  const rows = await response.json();
  return Array.isArray(rows) && rows.length ? rows[0] : null;
}

async function saveDashboardConfig(config) {
  if (!currentUser || !dataApiUrl) return;
  const token = await getToken();
  if (!token) throw new Error("Your session expired. Please sign in again.");

  const response = await fetch(`${dataApiUrl}/user_dashboard_config?on_conflict=user_id`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=representation",
    },
    body: JSON.stringify({
      user_id: currentUser.id,
      stocks: config.stocks,
      selected: config.selected,
      api_base_url: config.apiBaseUrl,
      updated_at: new Date().toISOString(),
    }),
  });

  if (!response.ok) {
    throw new Error(`Could not save dashboard configuration (${response.status})`);
  }
}

window.neonDashboardStore = {
  load: loadDashboardConfig,
  save: saveDashboardConfig,
};

async function refreshSession() {
  loadingScreen.classList.remove("hidden");
  gate.classList.add("hidden");
  gate.classList.remove("flex");
  dashboard.classList.add("hidden");
  dashboard.classList.remove("flex");
  dashboardHeader.classList.add("hidden");
  dashboardHeader.classList.remove("flex");

  try {
    const result = await authClient.getSession();
    const session = result.data?.session;
    const user = result.data?.user;

    if (session && user) {
      currentUser = user;
      gate.classList.add("hidden");
      gate.classList.remove("flex");
      dashboardHeader.classList.remove("hidden");
      dashboardHeader.classList.add("flex");
      dashboard.classList.remove("hidden");
      dashboard.classList.add("flex");

      window.dispatchEvent(new CustomEvent("neon-auth-session-ready", {
        detail: { user },
      }));
    } else {
      showSignedOutPage();
    }
  } catch (_error) {
    showSignedOutPage();
  } finally {
    loadingScreen.classList.add("hidden");
  }
}

function showSignedOutPage() {
  currentUser = null;
  dashboard.classList.add("hidden");
  dashboard.classList.remove("flex");
  dashboardHeader.classList.add("hidden");
  dashboardHeader.classList.remove("flex");
  gate.classList.remove("hidden");
  gate.classList.add("flex");
}

signinTab.addEventListener("click", () => setMode("signin"));
signupTab.addEventListener("click", () => setMode("signup"));

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = emailInput.value.trim();
  const password = passwordInput.value;

  submitButton.disabled = true;
  setStatus(mode === "signup" ? "Creating account..." : "Signing in...");

  try {
    const result = mode === "signup"
      ? await authClient.signUp.email({
          name: email.split("@")[0] || "User",
          email,
          password,
        })
      : await authClient.signIn.email({ email, password });

    if (result.error) {
      throw new Error(result.error.message || "Authentication failed");
    }

    await refreshSession();
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "Authentication failed", true);
  } finally {
    submitButton.disabled = false;
  }
});

signOutButton.addEventListener("click", async () => {
  await authClient.signOut();
  await refreshSession();
  setStatus("");
});

window.addEventListener("DOMContentLoaded", () => {
  setMode("signin");
  refreshSession();
});
