import { createAuthClient } from "https://esm.sh/@neon/neon-js@0.10.2/auth";

const baseUrl = window.NEON_AUTH_CONFIG?.baseUrl;
if (!baseUrl) {
  console.error("Neon Auth base URL is not configured.");
}

const authClient = createAuthClient(baseUrl);
window.neonAuthClient = authClient;

const openButton = document.getElementById("auth-open-button");
const modal = document.getElementById("auth-modal");
const closeButton = document.getElementById("auth-close-button");
const form = document.getElementById("auth-signup-form");
const signedInView = document.getElementById("auth-signed-in-view");
const signedOutView = document.getElementById("auth-signed-out-view");
const emailInput = document.getElementById("auth-email");
const passwordInput = document.getElementById("auth-password");
const status = document.getElementById("auth-status");
const userEmail = document.getElementById("auth-user-email");
const signOutButton = document.getElementById("auth-sign-out");

function setStatus(message, isError = false) {
  status.textContent = message;
  status.className = isError
    ? "text-sm text-red-600 min-h-5"
    : "text-sm text-slate-500 min-h-5";
}

async function refreshSession() {
  const result = await authClient.getSession();
  const session = result.data?.session;
  const user = result.data?.user;

  if (session && user) {
    signedOutView.classList.add("hidden");
    signedInView.classList.remove("hidden");
    userEmail.textContent = user.email || "Signed in";
    openButton.querySelector("span").textContent = "Account";
  } else {
    signedInView.classList.add("hidden");
    signedOutView.classList.remove("hidden");
    openButton.querySelector("span").textContent = "Sign up";
  }
}

openButton.addEventListener("click", () => {
  modal.classList.remove("hidden");
  modal.classList.add("flex");
  refreshSession();
});

closeButton.addEventListener("click", () => {
  modal.classList.add("hidden");
  modal.classList.remove("flex");
});

modal.addEventListener("click", (event) => {
  if (event.target === modal) {
    modal.classList.add("hidden");
    modal.classList.remove("flex");
  }
});

form.addEventListener("submit", async (event) => {
  event.preventEvent?.();
  event.preventDefault();
  const email = emailInput.value.trim();
  const password = passwordInput.value;

  setStatus("Creating account...");
  form.querySelector("button[type='submit']").disabled = true;

  try {
    const result = await Promise.race([
      authClient.signUp.email({
        name: email.split("@")[0] || "Neon Test User",
        email,
        password
      }),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("Sign-up request timed out")), 5000)
      )
    ]);

    if (result.error) {
      throw new Error(result.error.message || "Sign-up failed");
    }

    await refreshSession();
    setStatus("Account created and signed in.");
    window.dispatchEvent(new CustomEvent("neon-auth-signed-up", {
      detail: { email }
    }));
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "Sign-up failed", true);
  } finally {
    form.querySelector("button[type='submit']").disabled = false;
  }
});

signOutButton.addEventListener("click", async () => {
  await authClient.signOut();
  await refreshSession();
  setStatus("Signed out.");
});

window.addEventListener("DOMContentLoaded", refreshSession);
