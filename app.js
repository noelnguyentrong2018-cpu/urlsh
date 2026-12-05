const STORAGE_KEY = "urlsh_links";
const BASE_PATH = window.location.pathname.startsWith("/urlsh") ? "/urlsh" : "";
let currentProtocol = "https://";

const SECOND_LEVEL_EXTS = new Set([
  "co", "com", "net", "org", "edu", "gov", "mil", "ac", "io", "id", "or", "ne", "go", "info", "biz"
]);

function setProtocol(proto) {
  currentProtocol = proto;
  const btn = document.getElementById("protoBtn");
  btn.textContent = proto;
  btn.classList.toggle("http-mode", proto === "http://");
}

function toggleProtocol() {
  setProtocol(currentProtocol === "https://" ? "http://" : "https://");
  document.getElementById("longUrl").focus();
}

function syncProtocolFromInput() {
  const input = document.getElementById("longUrl");
  const val = input.value;
  if (/^http:\/\//i.test(val)) {
    setProtocol("http://");
    input.value = val.replace(/^http:\/\//i, "");
  } else if (/^https:\/\//i.test(val)) {
    setProtocol("https://");
    input.value = val.replace(/^https:\/\//i, "");
  }
}

function getLinks() {
  return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
}

function saveLinks(links) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(links));
}

function getBaseUrl() {
  if (window.location.protocol === "http:" || window.location.protocol === "https:") {
    return `${window.location.origin}${BASE_PATH}`;
  }
  return "https://urlsh.to";
}

function copyText(text, btn) {
  const markCopied = () => {
    if (!btn) return;
    const original = btn.textContent;
    btn.textContent = "copied!";
    btn.classList.add("copied");
    setTimeout(() => {
      btn.textContent = original;
      btn.classList.remove("copied");
    }, 1200);
  };

  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(markCopied).catch(() => fallbackCopy(text, markCopied));
  } else {
    fallbackCopy(text, markCopied);
  }
}

function fallbackCopy(text, callback) {
  const temp = document.createElement("textarea");
  temp.value = text;
  temp.style.position = "fixed";
  temp.style.opacity = "0";
  document.body.appendChild(temp);
  temp.select();
  document.execCommand("copy");
  document.body.removeChild(temp);
  callback();
}

function handleRedirect() {
  if (window.location.protocol === "file:") return;

  let rawPath = window.location.pathname;
  if (BASE_PATH && rawPath.startsWith(BASE_PATH)) {
    rawPath = rawPath.slice(BASE_PATH.length);
  }

  const pathSlug = decodeURIComponent(rawPath.replace(/^\/+|\/+$/g, ""));
  if (!pathSlug || pathSlug === "index.html" || pathSlug === "404.html") return;

  const links = getLinks();
  const target = links[pathSlug];
  const out = document.getElementById("statusOutput");

  if (target) {
    out.innerHTML = `<span>Redirecting <strong>/${pathSlug}</strong> -> <a href="${target}">${target}</a> ...</span>`;
    window.location.replace(target);
  } else {
    out.innerHTML = `<span style="color:#f85149;">[ERR 404] Route "<strong>/${pathSlug}</strong>" not found in local routes.</span>`;
  }
}

function resolveUniqueSlug(baseSlug, links) {
  if (!links[baseSlug]) return baseSlug;
  let counter = 1;
  while (links[`${baseSlug}-${counter}`]) {
    counter++;
  }
  return `${baseSlug}-${counter}`;
}

function generateExtensionSlug(parsedUrl, links) {
  const host = parsedUrl.hostname.toLowerCase().replace(/^www\./, "");
  const parts = host.split(".").filter(Boolean);

  let namePart = parts[0] || "url";
  let extPart = "web";

  if (parts.length >= 3) {
    const last = parts[parts.length - 1];
    const secondLast = parts[parts.length - 2];

    if (last.length === 2 && SECOND_LEVEL_EXTS.has(secondLast)) {
      namePart = parts[parts.length - 3];
      extPart = `${secondLast}${last}`;
    } else {
      namePart = secondLast;
      extPart = last;
    }
  } else if (parts.length === 2) {
    namePart = parts[0];
    extPart = parts[1];
  }

  const prefix = namePart.replace(/[^a-z0-9]/g, "").slice(0, 3) || "url";
  const ext = extPart.replace(/[^a-z0-9]/g, "") || "web";

  return resolveUniqueSlug(`${prefix}-${ext}`, links);
}

function shortenUrl() {
  syncProtocolFromInput();
  const rawHostPath = document.getElementById("longUrl").value.trim();
  const customSlug = document.getElementById("customSlug").value.trim().replace(/[^a-zA-Z0-9_-]/g, "");
  const out = document.getElementById("statusOutput");

  if (!rawHostPath) {
    out.innerHTML = `<span style="color:#f85149;">[ERR] Please enter a destination URL.</span>`;
    return;
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(currentProtocol + rawHostPath);
  } catch {
    out.innerHTML = `<span style="color:#f85149;">[ERR] Invalid URL format.</span>`;
    return;
  }

  const links = getLinks();
  const slug = customSlug
    ? resolveUniqueSlug(customSlug, links)
    : generateExtensionSlug(parsedUrl, links);

  links[slug] = parsedUrl.href;
  saveLinks(links);

  const shortHref = `${BASE_PATH}/${slug}`;
  const fullShortUrl = `${getBaseUrl()}/${slug}`;

  out.innerHTML = `
    <span>[OK] Created <a href="${shortHref}" target="_blank"><strong>${fullShortUrl}</strong></a> &rarr; ${parsedUrl.href}</span>
    <button class="copy-btn" onclick="copyText('${fullShortUrl}', this)">cp</button>
  `;

  document.getElementById("longUrl").value = "";
  document.getElementById("customSlug").value = "";
  renderTable();
}

function deleteSlug(slug) {
  const links = getLinks();
  delete links[slug];
  saveLinks(links);
  renderTable();
}

function exportLinks() {
  const data = JSON.stringify(getLinks(), null, 2);
  const blob = new Blob([data], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "urlsh-routes.json";
  a.click();
  URL.revokeObjectURL(a.href);
}

function importLinks(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const imported = JSON.parse(e.target.result);
      if (typeof imported === "object" && imported !== null && !Array.isArray(imported)) {
        const merged = { ...getLinks(), ...imported };
        saveLinks(merged);
        renderTable();
        document.getElementById("statusOutput").innerHTML = `<span>[OK] Imported routes from <strong>${file.name}</strong>.</span>`;
      }
    } catch {
      document.getElementById("statusOutput").innerHTML = `<span style="color:#f85149;">[ERR] Invalid JSON backup file.</span>`;
    }
    event.target.value = "";
  };
  reader.readAsText(file);
}

function renderTable() {
  const links = getLinks();
  const tbody = document.getElementById("linksTable");
  const baseUrl = getBaseUrl();
  const entries = Object.entries(links);

  if (entries.length === 0) {
    tbody.innerHTML = `<tr><td colspan="3" class="muted">No saved aliases yet.</td></tr>`;
    return;
  }

  tbody.innerHTML = entries
    .map(([slug, url]) => {
      const shortHref = `${BASE_PATH}/${slug}`;
      const fullShortUrl = `${baseUrl}/${slug}`;
      return `
        <tr>
          <td><a href="${shortHref}" target="_blank" style="color:#33ff33;">${fullShortUrl}</a></td>
          <td>${url}</td>
          <td class="actions-cell">
            <button class="copy-btn" onclick="copyText('${fullShortUrl}', this)">cp</button>
            <button class="del-btn" onclick="deleteSlug('${slug}')">rm</button>
          </td>
        </tr>
      `;
    })
    .join("");
}

// Press Enter in either input box to run Execute
["longUrl", "customSlug"].forEach((id) => {
  document.getElementById(id).addEventListener("keydown", (e) => {
    if (e.key === "Enter") shortenUrl();
  });
});

handleRedirect();
renderTable();
