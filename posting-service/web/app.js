const TOKEN_KEY = "blogPostingToken";
const DRAFT_KEY = "blogPostingDraft";
const MICRO_MAX = 10_000;
const POST_MAX = 200_000;

const $ = (id) => document.getElementById(id);

const tokenSetup = $("token-setup");
const composer = $("composer");
const composerForm = $("composer-form");
const tokenForm = $("token-form");
const tokenInput = $("token-input");
const rememberToken = $("remember-token");
const tokenStatus = $("token-status");
const submitStatus = $("submit-status");
const submitButton = $("submit-post");
const forgetButton = $("forget-token");
const result = $("result");
const resultPath = $("result-path");
const resultCommit = $("result-commit");
const resultSite = $("result-site");
const composeAnother = $("compose-another");

const tabs = document.querySelector(".tabs");
const tabMicro = $("tab-micro");
const tabPost = $("tab-post");
const panelMicro = $("panel-micro");
const panelPost = $("panel-post");
const microBody = $("micro-body");
const microCount = $("micro-count");
const postTitle = $("post-title");
const postBody = $("post-body");
const postCount = $("post-count");
const postSlug = $("post-slug");
const postDescription = $("post-description");
const postTags = $("post-tags");
const postDraft = $("post-draft");

let mode = "micro";
let token = getStoredToken();
let microSlug = String(Date.now());

function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || "";
}

function storeToken(value, remember) {
  clearStoredToken();
  token = value;
  if (remember) {
    localStorage.setItem(TOKEN_KEY, value);
  } else {
    sessionStorage.setItem(TOKEN_KEY, value);
  }
}

function clearStoredToken() {
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  token = "";
}

function setStatus(element, message, kind = "") {
  element.textContent = message;
  element.className = `status${kind ? ` ${kind}` : ""}`;
}

function showSetup(message = "") {
  composer.classList.add("hidden");
  tokenSetup.classList.remove("hidden");
  forgetButton.classList.add("hidden");
  setStatus(tokenStatus, message);
  tokenInput.focus();
}

function showComposer() {
  tokenSetup.classList.add("hidden");
  composer.classList.remove("hidden");
  composerForm.classList.remove("hidden");
  result.classList.add("hidden");
  tabs.classList.remove("hidden");
  forgetButton.classList.remove("hidden");
  setStatus(tokenStatus, "");
  updateCounts();
  if (mode === "micro") {
    microBody.focus();
  }
}

async function checkAuth() {
  if (!token) {
    showSetup("Paste the posting token to get started.");
    return false;
  }

  try {
    const response = await fetch("/functions/post/api/auth/check", {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (response.status === 204) {
      showComposer();
      return true;
    }

    if (response.status === 401) {
      clearStoredToken();
      showSetup("That token was rejected. Paste it again.");
      return false;
    }

    showSetup(`Could not verify the token (HTTP ${response.status}).`);
    return false;
  } catch {
    showSetup("Could not reach the posting service. Check your connection.");
    return false;
  }
}

function loadDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return;

    const draft = JSON.parse(raw);
    mode = draft.mode === "post" ? "post" : "micro";
    microBody.value = draft.microBody ?? "";
    postTitle.value = draft.postTitle ?? "";
    postBody.value = draft.postBody ?? "";
    postSlug.value = draft.postSlug ?? "";
    postDescription.value = draft.postDescription ?? "";
    postTags.value = draft.postTags ?? "";
    postDraft.checked = Boolean(draft.postDraft);
    if (draft.microSlug) microSlug = String(draft.microSlug);
  } catch {
    localStorage.removeItem(DRAFT_KEY);
  }
}

function saveDraft() {
  localStorage.setItem(
    DRAFT_KEY,
    JSON.stringify({
      mode,
      microSlug,
      microBody: microBody.value,
      postTitle: postTitle.value,
      postBody: postBody.value,
      postSlug: postSlug.value,
      postDescription: postDescription.value,
      postTags: postTags.value,
      postDraft: postDraft.checked,
    }),
  );
}

function clearDraftFields() {
  microBody.value = "";
  postTitle.value = "";
  postBody.value = "";
  postSlug.value = "";
  postDescription.value = "";
  postTags.value = "";
  postDraft.checked = false;
  microSlug = String(Date.now());
  localStorage.removeItem(DRAFT_KEY);
  updateCounts();
}

function setMode(nextMode) {
  mode = nextMode;
  const isMicro = mode === "micro";

  tabMicro.classList.toggle("active", isMicro);
  tabPost.classList.toggle("active", !isMicro);
  tabMicro.setAttribute("aria-selected", String(isMicro));
  tabPost.setAttribute("aria-selected", String(!isMicro));
  panelMicro.classList.toggle("hidden", !isMicro);
  panelPost.classList.toggle("hidden", isMicro);

  saveDraft();
  (isMicro ? microBody : postTitle).focus();
}

function updateCounts() {
  microCount.textContent = `${microBody.value.length.toLocaleString()} / ${MICRO_MAX.toLocaleString()}`;
  postCount.textContent = `${postBody.value.length.toLocaleString()} / ${POST_MAX.toLocaleString()}`;
}

function showResult(data) {
  composerForm.classList.add("hidden");
  tabs.classList.add("hidden");
  result.classList.remove("hidden");
  resultPath.textContent = data.path ?? "";

  if (data.commit?.url) {
    resultCommit.href = data.commit.url;
    resultCommit.parentElement.classList.remove("hidden");
  } else {
    resultCommit.parentElement.classList.add("hidden");
  }

  if (data.siteUrl) {
    resultSite.href = data.siteUrl;
    resultSite.parentElement.classList.remove("hidden");
  } else {
    resultSite.parentElement.classList.add("hidden");
  }
}

function buildPayload() {
  if (mode === "micro") {
    return {
      type: "micro",
      body: microBody.value,
      slug: microSlug,
    };
  }

  const payload = {
    type: "post",
    title: postTitle.value.trim(),
    body: postBody.value,
    draft: postDraft.checked,
  };

  const slug = postSlug.value.trim();
  if (slug) payload.slug = slug;

  const description = postDescription.value.trim();
  if (description) payload.description = description;

  const tags = postTags.value
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
  if (tags.length) payload.tags = tags;

  return payload;
}

function validatePayload(payload) {
  if (!payload.body.trim()) return "Write something first.";
  if (payload.type === "post" && !payload.title) return "Add a title.";
  if (payload.type === "micro" && payload.body.length > MICRO_MAX) {
    return "This micro post is too long.";
  }
  if (payload.type === "post" && payload.body.length > POST_MAX) {
    return "This post is too long.";
  }
  return "";
}

tabMicro.addEventListener("click", () => setMode("micro"));
tabPost.addEventListener("click", () => setMode("post"));

tokenForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const candidate = tokenInput.value.trim();
  if (!candidate) return;

  token = candidate;
  setStatus(tokenStatus, "Checking…");
  const ok = await checkAuth();
  if (ok) {
    storeToken(candidate, rememberToken.checked);
    tokenInput.value = "";
    setStatus(tokenStatus, "");
  } else {
    clearStoredToken();
  }
});

composerForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const payload = buildPayload();
  const validationError = validatePayload(payload);
  if (validationError) {
    setStatus(submitStatus, validationError, "error");
    return;
  }

  submitButton.disabled = true;
  setStatus(submitStatus, "Publishing…");

  try {
    const response = await fetch("/functions/post/api/posts", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const message = data?.error?.message || `Request failed (HTTP ${response.status}).`;
      setStatus(submitStatus, message, "error");
      return;
    }

    setStatus(submitStatus, "");
    clearDraftFields();
    showResult(data);
  } catch {
    setStatus(submitStatus, "Network error. Your draft is still here.", "error");
  } finally {
    submitButton.disabled = false;
  }
});

forgetButton.addEventListener("click", () => {
  clearStoredToken();
  result.classList.add("hidden");
  composerForm.classList.remove("hidden");
  tabs.classList.remove("hidden");
  showSetup("Token forgotten on this device.");
});

composeAnother.addEventListener("click", () => {
  result.classList.add("hidden");
  composerForm.classList.remove("hidden");
  tabs.classList.remove("hidden");
  setStatus(submitStatus, "");
  (mode === "micro" ? microBody : postTitle).focus();
});

microBody.addEventListener("input", () => {
  updateCounts();
  saveDraft();
});

postBody.addEventListener("input", () => {
  updateCounts();
  saveDraft();
});

for (const element of [
  postTitle,
  postSlug,
  postDescription,
  postTags,
  postDraft,
]) {
  element.addEventListener("input", saveDraft);
  element.addEventListener("change", saveDraft);
}

loadDraft();
setMode(mode);
updateCounts();

if (token) {
  checkAuth();
} else {
  showSetup("Paste the posting token to get started.");
}
