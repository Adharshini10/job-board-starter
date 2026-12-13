const list = document.getElementById("jobs");
const jobsEmpty = document.getElementById("jobs-empty");
const savedList = document.getElementById("saved-jobs");
const savedEmpty = document.getElementById("saved-empty");
const savedCount = document.getElementById("saved-count");
const statusBanner = document.getElementById("status");
const search = document.getElementById("search");

let currentJobs = [];
let savedJobs = [];
let latestSearchId = 0;
const pendingJobIds = new Set();

function formatJobText(job) {
  return `${job.title} at ${job.company}, ${job.location}. Rs ${job.stipend.toLocaleString("en-IN")} a month.`;
}

function setStatus(message = "", isError = false) {
  if (!message) {
    statusBanner.hidden = true;
    statusBanner.textContent = "";
    statusBanner.classList.remove("error");
    return;
  }
  statusBanner.hidden = false;
  statusBanner.textContent = message;
  statusBanner.classList.toggle("error", isError);
}

function createJobItem(job, button) {
  const li = document.createElement("li");
  const text = document.createElement("span");
  text.textContent = formatJobText(job);
  li.append(text, button);
  return li;
}

function renderJobs() {
  const savedIds = new Set(savedJobs.map((job) => job.id));
  list.innerHTML = "";
  jobsEmpty.hidden = currentJobs.length > 0;

  for (const job of currentJobs) {
    const button = document.createElement("button");
    button.type = "button";
    const isSaved = savedIds.has(job.id);
    const isPending = pendingJobIds.has(job.id);
    button.disabled = isSaved || isPending;
    button.textContent = isPending ? "Saving..." : isSaved ? "Saved" : "Save";
    button.addEventListener("click", () => saveJob(job.id));
    list.append(createJobItem(job, button));
  }
}

function renderSavedJobs() {
  savedList.innerHTML = "";
  savedCount.textContent = savedJobs.length > 0 ? `(${savedJobs.length})` : "";
  savedEmpty.hidden = savedJobs.length > 0;

  for (const job of savedJobs) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn-remove";
    const isPending = pendingJobIds.has(job.id);
    button.disabled = isPending;
    button.textContent = isPending ? "Removing..." : "Remove";
    button.addEventListener("click", () => removeJob(job.id));
    savedList.append(createJobItem(job, button));
  }
}

async function fetchJson(url, options) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

async function loadSavedJobs() {
  savedJobs = await fetchJson("/api/saved");
  renderSavedJobs();
  renderJobs();
}

async function show(query = "") {
  const searchId = ++latestSearchId;
  try {
    const jobs = await fetchJson(`/api/jobs?q=${encodeURIComponent(query)}`);
    if (searchId !== latestSearchId) {
      return;
    }
    currentJobs = jobs;
    renderJobs();
  } catch (err) {
    if (searchId === latestSearchId) {
      setStatus(err.message || "Could not load jobs.", true);
    }
  }
}

async function saveJob(jobId) {
  if (pendingJobIds.has(jobId) || savedJobs.some((job) => job.id === jobId)) {
    return;
  }

  pendingJobIds.add(jobId);
  setStatus("");
  renderJobs();

  try {
    const saved = await fetchJson("/api/saved", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId }),
    });
    if (!savedJobs.some((job) => job.id === saved.id)) {
      savedJobs = [...savedJobs, saved];
    }
  } catch (err) {
    setStatus(err.message, true);
    if (err.status === 409) {
      await loadSavedJobs().catch(() => {});
    }
  } finally {
    pendingJobIds.delete(jobId);
    renderSavedJobs();
    renderJobs();
  }
}

async function removeJob(jobId) {
  if (pendingJobIds.has(jobId)) {
    return;
  }

  pendingJobIds.add(jobId);
  setStatus("");
  renderSavedJobs();

  try {
    await fetchJson(`/api/saved/${encodeURIComponent(jobId)}`, {
      method: "DELETE",
    });
    savedJobs = savedJobs.filter((job) => job.id !== jobId);
  } catch (err) {
    setStatus(err.message, true);
    await loadSavedJobs().catch(() => {});
  } finally {
    pendingJobIds.delete(jobId);
    renderSavedJobs();
    renderJobs();
  }
}

async function init() {
  try {
    const [jobs, saved] = await Promise.all([
      fetchJson(`/api/jobs?q=${encodeURIComponent(search.value)}`),
      fetchJson("/api/saved"),
    ]);
    currentJobs = jobs;
    savedJobs = saved;
    renderSavedJobs();
    renderJobs();
  } catch (err) {
    setStatus(err.message || "Failed to load job board.", true);
  }
}

search.addEventListener("input", () => show(search.value));
init();
