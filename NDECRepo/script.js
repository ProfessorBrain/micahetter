const LEVELS = [
  "Neurology Readiness",
  "General Neurology Essentials",
  "Core Neurology Practice",
  "Advanced & Subspecialty Practice"
];

let SPECIALTIES = [];
let LANGUAGE_LABELS = {};

const FORMAT_LABELS = {
  toolkit: "Toolkit",
  article: "Article",
  game: "Game",
  video: "Video",
  infographic: "Infographic",
  module: "Online module",
  reference: "Reference",
  podcast: "Podcast",
  "3d printing": "3D Printing"
};

const FORMAT_ICONS = {
  "3d printing": "3D",
  video: "▶",
  infographic: "i",
  module: "◫",
  article: "¶",
  toolkit: "+",
  game: "#",
  reference: "A–Z",
  podcast: "◉"
};

const REVIEW_LABELS = {
  ndec: "NDEC Peer Reviewed"
};

const ACCESS_LABELS = {
  free: "Free / open access",
  login: "Free login required",
  member: "AAN member login",
  paid: "Paid access",
  mixed: "Mixed access"
};

const SOCIAL_MEDIA_SITES = [
  { label: "Bluesky", domains: ["bsky.app", "bluesky.app"] },
  { label: "Facebook", domains: ["facebook.com", "fb.watch"] },
  { label: "Instagram", domains: ["instagram.com"] },
  { label: "LinkedIn", domains: ["linkedin.com"] },
  { label: "Pinterest", domains: ["pinterest.com", "pin.it"] },
  { label: "Reddit", domains: ["reddit.com"] },
  { label: "Threads", domains: ["threads.net"] },
  { label: "TikTok", domains: ["tiktok.com"] },
  { label: "Twitch", domains: ["twitch.tv"] },
  { label: "Vimeo", domains: ["vimeo.com"] },
  { label: "X / Twitter", domains: ["x.com", "twitter.com"] },
  { label: "YouTube", domains: ["youtube.com", "youtu.be"] }
];

let RESOURCES = [];

const GOOGLE_SHEET_ID = "1bNngRc_cMD_PDyAokAlSDlluWp655bkszKY83HJ0Spg";
const GOOGLE_SHEET_TAB = "Sheet1";
const GOOGLE_SHEET_TIMEOUT_MS = 15000;
const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;

const SHEET_COLUMNS = {
  title: ["title"],
  creator: ["creator"],
  description: ["description"],
  level: ["level"],
  population: ["population"],
  format: ["format"],
  review: ["reviewed", "review"],
  access: ["access"],
  duration: ["duration"],
  year: ["year"],
  url: ["url"],
  specialties: ["specialties"],
  tags: ["tags"]
};

const SHEET_PREVIEW_COLUMNS = ["preview url", "preview", "thumbnail url", "thumbnail"];
const SHEET_LANGUAGE_COLUMNS = ["language", "languages"];
const DEFAULT_LANGUAGE = "English";

let libraryState = "loading";
let dailyFeatureTimer;
let dailyFeatureDay = null;

const state = {
  query: "",
  creator: "",
  levels: new Set(),
  specialties: new Set(),
  formats: new Set(),
  languages: new Set(),
  reviews: new Set(),
  access: new Set(),
  sort: "newest",
  view: "list"
};

const elements = {
  searchForm: document.querySelector("#repository-search-form"),
  searchInput: document.querySelector("#search-input"),
  aboutButton: document.querySelector("#about-button"),
  aboutDialog: document.querySelector("#about-dialog"),
  dailyFeatures: document.querySelector("#daily-features"),
  creatorFilter: document.querySelector("#creator-filter"),
  levelOptions: document.querySelector("#level-options"),
  specialtyOptions: document.querySelector("#specialty-options"),
  formatOptions: document.querySelector("#format-options"),
  languageOptions: document.querySelector("#language-options"),
  reviewOptions: document.querySelector("#review-options"),
  accessOptions: document.querySelector("#access-options"),
  clearFilters: document.querySelector("#clear-filters"),
  activeFilters: document.querySelector("#active-filters"),
  sortSelect: document.querySelector("#sort-select"),
  resourceList: document.querySelector("#resource-list"),
  libraryStatus: document.querySelector("#library-status"),
  libraryStatusTitle: document.querySelector("#library-status-title"),
  libraryStatusMessage: document.querySelector("#library-status-message"),
  libraryRetry: document.querySelector("#library-retry"),
  emptyState: document.querySelector("#empty-state"),
  emptyReset: document.querySelector("#empty-reset"),
  filterPanel: document.querySelector("#filter-panel"),
  filterClose: document.querySelector("#filter-close"),
  filterBackdrop: document.querySelector("#filter-backdrop"),
  mobileFilterButton: document.querySelector("#mobile-filter-button"),
  mobileFilterCount: document.querySelector("#mobile-filter-count"),
  submissionDialog: document.querySelector("#submission-dialog"),
  submissionDialogButton: document.querySelector("#submit-resource-button"),
  submissionDialogClose: document.querySelector("#submission-dialog-close"),
  submissionForm: document.querySelector("#resource-submission-form"),
  submissionFile: document.querySelector("#submission-file"),
  submissionFileStatus: document.querySelector("#submission-file-status"),
  submissionSubmit: document.querySelector("#submission-submit")
};

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

const submissionFormat = document.querySelector("#submission-format");
submissionFormat.innerHTML += Object.entries(FORMAT_LABELS).map(([value, label]) =>
  `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`
).join("");

function normalize(value) {
  return String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function normalizeHeader(value) {
  return normalize(value).replace(/[^a-z0-9]+/g, "");
}

function googleSheetTableRequest() {
  return new Promise((resolve, reject) => {
    const callbackName = `__ndecSheetCallback_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const script = document.createElement("script");
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error("The Google Sheet did not respond within 15 seconds."));
    }, GOOGLE_SHEET_TIMEOUT_MS);

    function cleanup() {
      window.clearTimeout(timeout);
      script.remove();
      delete window[callbackName];
    }

    window[callbackName] = (response) => {
      cleanup();
      if (!response || response.status !== "ok" || !response.table) {
        const message = response?.errors?.[0]?.detailed_message || "Google Sheets returned an invalid response.";
        reject(new Error(message));
        return;
      }
      resolve(response.table);
    };

    script.onerror = () => {
      cleanup();
      reject(new Error("The Google Sheet could not be reached."));
    };

    const queryOptions = encodeURIComponent(`out:json;responseHandler:${callbackName}`);
    const tab = encodeURIComponent(GOOGLE_SHEET_TAB);
    script.src = `https://docs.google.com/spreadsheets/d/${GOOGLE_SHEET_ID}/gviz/tq?sheet=${tab}&headers=1&tqx=${queryOptions}&cacheBust=${Date.now()}`;
    script.async = true;
    document.head.append(script);
  });
}

function sheetCellValue(row, columnIndex) {
  const cell = row.c?.[columnIndex];
  return cell?.v ?? "";
}

function splitSheetList(value) {
  return [...new Set(String(value).split("|").map((item) => item.trim()).filter(Boolean))];
}

function parseReviewValue(value, rowNumber) {
  if (value === "" || value === null || value === false) return null;
  if (value === true) return "ndec";
  const review = normalize(value);
  if (review === "ndec" || review === "ndec peer reviewed") return "ndec";
  throw new Error(`Sheet row ${rowNumber}: Reviewed must be blank or NDEC Peer Reviewed.`);
}

function validateSheetChoice(value, allowedValues, fieldName, rowNumber) {
  if (allowedValues.includes(value)) return value;
  throw new Error(`Sheet row ${rowNumber}: ${fieldName} has an unsupported value.`);
}

function parseGoogleSheetResources(table) {
  const headerIndexes = new Map();
  table.cols.forEach((column, index) => {
    const header = normalizeHeader(column.label || column.id || "");
    if (header) headerIndexes.set(header, index);
  });

  const columns = Object.fromEntries(Object.entries(SHEET_COLUMNS).map(([field, aliases]) => {
    const index = aliases
      .map(normalizeHeader)
      .map((alias) => headerIndexes.get(alias))
      .find((value) => value !== undefined);
    if (index === undefined) throw new Error(`The Google Sheet is missing the required ${aliases[0]} column.`);
    return [field, index];
  }));
  const previewColumn = SHEET_PREVIEW_COLUMNS
    .map(normalizeHeader)
    .map((alias) => headerIndexes.get(alias))
    .find((value) => value !== undefined);
  const languageColumn = SHEET_LANGUAGE_COLUMNS
    .map(normalizeHeader)
    .map((alias) => headerIndexes.get(alias))
    .find((value) => value !== undefined);

  const resources = [];
  (table.rows || []).forEach((row, index) => {
    const rowNumber = index + 2;
    const raw = Object.fromEntries(
      Object.entries(columns).map(([field, columnIndex]) => [field, sheetCellValue(row, columnIndex)])
    );
    raw.previewUrl = previewColumn === undefined ? "" : sheetCellValue(row, previewColumn);
    raw.language = languageColumn === undefined ? "" : sheetCellValue(row, languageColumn);
    if (Object.values(raw).every((value) => value === "" || value === null)) return;

    const textFields = [
      "title", "creator", "description", "level", "population", "format", "access",
      "duration", "url", "specialties", "tags"
    ];
    const missingField = textFields.find((field) => !String(raw[field]).trim());
    if (missingField) throw new Error(`Sheet row ${rowNumber}: ${missingField} is required.`);

    const level = validateSheetChoice(String(raw.level).trim(), LEVELS, "Level", rowNumber);
    const population = validateSheetChoice(normalize(raw.population), ["adult", "pediatric", "both"], "Population", rowNumber);
    const format = validateSheetChoice(normalize(raw.format).replace(/^3d[-_ ]?printing$/, "3d printing"), Object.keys(FORMAT_LABELS), "Format", rowNumber);
    const access = validateSheetChoice(normalize(raw.access), Object.keys(ACCESS_LABELS), "Access", rowNumber);
    const year = Number(raw.year);
    const specialties = splitSheetList(raw.specialties).filter(topic => normalize(topic) !== "3d printing");
    const tags = splitSheetList(raw.tags);
    const languages = [...new Set(splitSheetList(raw.language).map((language) => (
      normalize(language).replace(/\s+/g, " ") === "not specified" ? DEFAULT_LANGUAGE : language
    )))];

    if (!Number.isInteger(year) || year < 1900 || year > 2100) {
      throw new Error(`Sheet row ${rowNumber}: Year must be a four-digit year.`);
    }
    if (!specialties.length || !tags.length) {
      throw new Error(`Sheet row ${rowNumber}: Specialties and Tags must each include at least one value.`);
    }

    let url;
    try {
      url = new URL(String(raw.url).trim());
    } catch {
      throw new Error(`Sheet row ${rowNumber}: URL is not valid.`);
    }
    if (!["http:", "https:"].includes(url.protocol)) {
      throw new Error(`Sheet row ${rowNumber}: URL must begin with http:// or https://.`);
    }

    let previewUrl = "";
    if (String(raw.previewUrl).trim()) {
      try {
        previewUrl = new URL(String(raw.previewUrl).trim());
      } catch {
        throw new Error(`Sheet row ${rowNumber}: Preview URL is not valid.`);
      }
      if (!["http:", "https:"].includes(previewUrl.protocol)) {
        throw new Error(`Sheet row ${rowNumber}: Preview URL must begin with http:// or https://.`);
      }
    }

    resources.push({
      id: rowNumber - 1,
      title: String(raw.title).trim(),
      creator: String(raw.creator).trim(),
      description: String(raw.description).trim(),
      level,
      specialties,
      population,
      format,
      languages: languages.length ? languages : [DEFAULT_LANGUAGE],
      review: parseReviewValue(raw.review, rowNumber),
      access,
      duration: String(raw.duration).trim(),
      year,
      url: url.href,
      previewUrl: previewUrl ? previewUrl.href : "",
      tags
    });
  });

  if (!resources.length) throw new Error("The Google Sheet contains no resource rows.");
  return resources;
}

function setLibraryStatus(status, message = "") {
  libraryState = status;
  const ready = status === "ready";
  const failed = status === "error";
  elements.libraryStatus.hidden = ready;
  elements.libraryStatus.classList.toggle("is-error", failed);
  elements.libraryStatus.setAttribute("role", failed ? "alert" : "status");
  elements.libraryStatusTitle.textContent = failed ? "Repository unavailable" : "Loading the repository";
  elements.libraryStatusMessage.textContent = failed
    ? message
    : "Reading the current resource library from Google Sheets…";
  elements.libraryRetry.hidden = !failed;

  window.clearTimeout(dailyFeatureTimer);
  if (ready) {
    renderDailyFeatures();
    scheduleDailyFeatureRefresh();
  } else {
    renderDailyFeatureStatus(failed ? "Daily selections are unavailable while the repository cannot be loaded." : "Loading today’s selections…");
  }
}

async function loadLibrary() {
  RESOURCES = [];
  SPECIALTIES = [];
  setLibraryStatus("loading");
  initializeFilters();
  render();

  try {
    const table = await googleSheetTableRequest();
    RESOURCES = parseGoogleSheetResources(table);
    SPECIALTIES = [...new Set(RESOURCES.flatMap((resource) => resource.specialties))]
      .sort((a, b) => a.localeCompare(b));
    initializeFilters();
    setLibraryStatus("ready");
    render();
  } catch (error) {
    RESOURCES = [];
    SPECIALTIES = [];
    initializeFilters();
    setLibraryStatus("error", error instanceof Error ? error.message : "The Google Sheet could not be loaded.");
    render();
  }
}

function makeCountMap(values, getter) {
  return values.reduce((map, value) => {
    map[value] = RESOURCES.filter((resource) => getter(resource).includes(value)).length;
    return map;
  }, {});
}

function renderCheckboxGroup(container, values, groupName, selectedSet, labels = {}) {
  const fieldNames = {
    levels: "level",
    formats: "format",
    reviews: "review",
    access: "access"
  };
  const counts = makeCountMap(values, (resource) => {
    if (groupName === "specialties") return resource.specialties;
    if (groupName === "languages") return resourceLanguageValues(resource);
    return [resource[fieldNames[groupName]]];
  });

  container.innerHTML = values.map((value) => {
    const label = labels[value] || value;
    return `
      <label class="filter-option">
        <input type="checkbox" data-group="${escapeHtml(groupName)}" value="${escapeHtml(value)}" ${selectedSet.has(value) ? "checked" : ""}>
        <span class="filter-box" aria-hidden="true"></span>
        <span>${escapeHtml(label)}</span>
        <span class="filter-count">${counts[value]}</span>
      </label>`;
  }).join("");
}

function initializeFilters() {
  const creators = [...new Set(RESOURCES.map((resource) => resource.creator))].sort((a, b) => a.localeCompare(b));
  const topics = SPECIALTIES;
  LANGUAGE_LABELS = Object.fromEntries(RESOURCES.flatMap((resource) => (
    resource.languages.map((language) => [normalize(language), language])
  )));
  const languages = Object.keys(LANGUAGE_LABELS)
    .sort((a, b) => LANGUAGE_LABELS[a].localeCompare(LANGUAGE_LABELS[b]));
  if (RESOURCES.length) {
    if (!creators.includes(state.creator)) state.creator = "";
    for (const topic of state.specialties) {
      if (!topics.includes(topic)) state.specialties.delete(topic);
    }
    for (const language of state.languages) {
      if (!languages.includes(language)) state.languages.delete(language);
    }
  }
  elements.creatorFilter.innerHTML = `
    <option value="">All creators</option>
    ${creators.map((creator) => `<option value="${escapeHtml(creator)}">${escapeHtml(creator)}</option>`).join("")}`;

  renderCheckboxGroup(elements.levelOptions, LEVELS, "levels", state.levels);
  renderCheckboxGroup(elements.specialtyOptions, topics, "specialties", state.specialties);
  renderCheckboxGroup(elements.formatOptions, Object.keys(FORMAT_LABELS), "formats", state.formats, FORMAT_LABELS);
  renderCheckboxGroup(elements.languageOptions, languages, "languages", state.languages, LANGUAGE_LABELS);
  renderCheckboxGroup(elements.reviewOptions, Object.keys(REVIEW_LABELS), "reviews", state.reviews, REVIEW_LABELS);
  renderCheckboxGroup(elements.accessOptions, Object.keys(ACCESS_LABELS), "access", state.access, ACCESS_LABELS);
}

function setMatches(set, values) {
  if (!set.size) return true;
  return values.some((value) => set.has(value));
}

function resourceLanguageValues(resource) {
  return resource.languages.map(normalize);
}

function socialMediaSite(resource) {
  const hostname = new URL(resource.url).hostname.toLowerCase().replace(/^www\./, "");
  return SOCIAL_MEDIA_SITES.find((site) => site.domains.some((domain) => (
    hostname === domain || hostname.endsWith(`.${domain}`)
  )))?.label || "";
}

function getFilteredResources() {
  const query = normalize(state.query);
  const filtered = RESOURCES.filter((resource) => {
    const haystack = normalize([
      resource.title,
      resource.creator,
      resource.description,
      resource.level,
      resource.specialties.join(" "),
      FORMAT_LABELS[resource.format],
      resource.languages.join(" "),
      resource.tags.join(" ")
    ].join(" "));

    return (!query || haystack.includes(query))
      && (!state.creator || resource.creator === state.creator)
      && setMatches(state.levels, [resource.level])
      && setMatches(state.specialties, resource.specialties)
      && setMatches(state.formats, [resource.format])
      && setMatches(state.languages, resourceLanguageValues(resource))
      && setMatches(state.reviews, [resource.review])
      && setMatches(state.access, [resource.access]);
  });

  return filtered.sort((a, b) => {
    if (state.sort === "title") return a.title.localeCompare(b.title);
    if (state.sort === "level") return LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || a.title.localeCompare(b.title);
    if (state.sort === "social") {
      const aSite = socialMediaSite(a);
      const bSite = socialMediaSite(b);
      if (aSite && !bSite) return -1;
      if (!aSite && bSite) return 1;
      return aSite.localeCompare(bSite) || a.title.localeCompare(b.title);
    }
    // The sheet is append-only. IDs reflect row order, not publication dates.
    return b.id - a.id;
  });
}

function reviewBadge(resource) {
  if (resource.review !== "ndec") return "";
  return `<span class="badge badge-ndec">${escapeHtml(REVIEW_LABELS.ndec)}</span>`;
}

function populationLabel(population) {
  if (population === "both") return "Adult & pediatric";
  return population === "adult" ? "Adult" : "Pediatric";
}

function specialtyLabel(resource) {
  const primary = resource.specialties[0];
  const additional = resource.specialties.length - 1;
  return additional > 0 ? `${primary} +${additional}` : primary;
}

function utcDayNumber(timestamp = Date.now()) {
  return Math.floor(timestamp / DAY_IN_MILLISECONDS);
}

function dailyResource(pool, offset = 0, dayNumber = utcDayNumber()) {
  if (!pool.length) return null;
  const index = ((dayNumber + offset) % pool.length + pool.length) % pool.length;
  return pool[index];
}

const directPreviews = new Map([
  ["https://www.neudrawlogy.com/parinauds-syndrome", "https://www.neudrawlogy.com/s/Parinauds-syndrome.png"],
  ["https://ndec.institute/ndec-toolkit", "https://static1.squarespace.com/static/631a5d98cdd6130f00594330/t/66ace57ced14b84f6cf10764/1722606972575/Child+Neurology+Social+Media+%283%29.png?format=1500w"],
  ["https://ndec.institute/blog/godtxmk3o34ue52kskygz06wkwgjrx", "https://static1.squarespace.com/static/631a5d98cdd6130f00594330/t/64188e802f54e43c6c2e98d3/1679330948028/6.png?format=1500w"],
  ["https://ndec.institute/blog/wvh9i28g63k54nx5djiskkvkomnuxy", "https://static1.squarespace.com/static/631a5d98cdd6130f00594330/631a5e0130fe9211e71e36bb/6475f325e770ef0554b1c199/1685451952727/New+Blog+Post+Announcement+Instagram+Post+%28Twitter+Post%29+%281%29.png?format=1500w"],
  ["https://www.msif.org/news/2025/08/14/a-free-course-to-learn-all-about-ms-and-how-to-manage-it/", "https://www.msif.org/wp-content/uploads/2021/09/Banner-2-MOOC-understanding-MS.png"]
]);

function resourcePreviewUrl(resource) {
  if (resource.previewUrl) return resource.previewUrl;
  if (directPreviews.has(resource.url)) return directPreviews.get(resource.url);

  const sourceUrl = new URL(resource.url);
  const hostname = sourceUrl.hostname.replace(/^www\./, "");
  let youtubeId = "";

  if (hostname === "youtu.be") {
    youtubeId = sourceUrl.pathname.split("/").filter(Boolean)[0] || "";
  } else if (hostname === "youtube.com" || hostname.endsWith(".youtube.com")) {
    youtubeId = sourceUrl.searchParams.get("v") || sourceUrl.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)?.[1] || "";
  }

  if (resource.format === "video" && /^[A-Za-z0-9_-]{6,}$/.test(youtubeId)) {
    return `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`;
  }

  if (resource.format !== "infographic" && resource.format !== "video") return "";
  const previewRequest = new URLSearchParams({
    url: resource.url,
    embed: "image.url"
  });

  if (resource.format === "infographic") {
    previewRequest.set("data.image.selector", 'a[href$=".png"], a[href$=".jpg"], a[href$=".jpeg"], a[href$=".webp"]');
    previewRequest.set("data.image.attr", "href");
    previewRequest.set("data.image.type", "image");
  }

  return `https://api.microlink.io/?${previewRequest.toString()}`;
}

function dailyPreviewImage(resource) {
  const url = resourcePreviewUrl(resource);
  if (!url) return "";
  return `<img src="${escapeHtml(url)}" alt="Preview image for ${escapeHtml(resource.title)}" loading="eager" referrerpolicy="no-referrer">`;
}

function isSpecificDailyResource(resource) {
  const broadResourceTerms = /\b(collection|catalog|series|curriculum|library|offerings|resources|each)\b/i;
  return !broadResourceTerms.test(`${resource.title} ${resource.duration}`);
}

function dailyResourcePools(resources = RESOURCES) {
  const uniqueResources = new Map();
  resources.filter(isSpecificDailyResource).forEach((resource) => {
    const url = new URL(resource.url);
    url.hash = "";
    const key = url.href.replace(/\/$/, "");
    if (!uniqueResources.has(key)) uniqueResources.set(key, resource);
  });
  const specificResources = [...uniqueResources.entries()]
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([, resource]) => resource);
  const visualResources = specificResources.filter((resource) => ["infographic", "video"].includes(resource.format));
  const teachingResources = specificResources.filter((resource) => !visualResources.includes(resource));
  return {
    teaching: visualResources.length === 1 && teachingResources.length
      ? teachingResources
      : [...teachingResources, ...visualResources],
    visual: visualResources
  };
}

function selectDailyFeatures(dayNumber = utcDayNumber()) {
  const pools = dailyResourcePools();
  const visual = dailyResource(pools.visual, 1, dayNumber);
  let teaching = dailyResource(pools.teaching, 0, dayNumber);
  if (teaching === visual && pools.visual.length > 1) {
    // Both cards advance in lockstep during the visual block. Shift the
    // whole block by one so every item still appears once per teaching cycle.
    teaching = dailyResource(pools.visual, 1, pools.visual.indexOf(teaching));
  }
  return { teaching, visual };
}

function renderDailyFeatureStatus(message) {
  elements.dailyFeatures.innerHTML = `<p class="daily-feature-status">${escapeHtml(message)}</p>`;
}

function renderEmptyDailyFeature(label, message) {
  return `<article class="feature-card">
    <div class="feature-card-heading">
      <span class="feature-label"><i aria-hidden="true"></i> ${escapeHtml(label)}</span>
    </div>
    <p class="daily-feature-status">${escapeHtml(message)}</p>
  </article>`;
}

function renderDailyFeatures(dayNumber = utcDayNumber()) {
  dailyFeatureDay = dayNumber;
  const { teaching, visual } = selectDailyFeatures(dayNumber);
  if (!teaching && !visual) {
    renderDailyFeatureStatus("No daily selections are available.");
    return;
  }

  elements.dailyFeatures.innerHTML = `${teaching ? `
    <article class="feature-card feature-article">
      <div class="feature-card-heading">
        <span class="feature-label"><i aria-hidden="true"></i> Teaching aid of the day</span>
      </div>
      <div class="feature-content">
        <a class="daily-preview feature-preview" href="${escapeHtml(teaching.url)}" target="_blank" rel="noopener noreferrer" aria-label="Preview and open ${escapeHtml(teaching.title)} in a new tab">
          <span class="daily-preview-fallback" aria-hidden="true">
            <b>${escapeHtml(FORMAT_ICONS[teaching.format])}</b>
            <small>${escapeHtml(FORMAT_LABELS[teaching.format])}</small>
          </span>
          ${dailyPreviewImage(teaching)}
        </a>
        <div>
          <div class="badges">
            ${reviewBadge(teaching)}
            <span class="badge">${escapeHtml(FORMAT_LABELS[teaching.format])}</span>
          </div>
          <h3><a href="${escapeHtml(teaching.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(teaching.title)}</a></h3>
          <p>${escapeHtml(teaching.description)}</p>
          <div class="feature-meta">${escapeHtml(teaching.creator)} · ${escapeHtml(teaching.level)}</div>
        </div>
      </div>
      <a class="feature-link" href="${escapeHtml(teaching.url)}" target="_blank" rel="noopener noreferrer">Open today’s teaching aid <span aria-hidden="true">↗</span></a>
    </article>` : renderEmptyDailyFeature("Teaching aid of the day", "No individual teaching aid is currently available.")}

    ${visual ? `
    <article class="feature-card feature-visual">
      <div class="feature-card-heading">
        <span class="feature-label"><i aria-hidden="true"></i> Visual of the day</span>
      </div>
      <a class="visual-frame daily-preview" href="${escapeHtml(visual.url)}" target="_blank" rel="noopener noreferrer" aria-label="Preview and open ${escapeHtml(visual.title)} in a new tab">
        <span class="daily-preview-fallback" aria-hidden="true">
          <b>${escapeHtml(FORMAT_ICONS[visual.format])}</b>
          <small>${escapeHtml(FORMAT_LABELS[visual.format])}</small>
        </span>
        ${dailyPreviewImage(visual)}
      </a>
      <div class="visual-caption">
        <div>
          <h3><a href="${escapeHtml(visual.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(visual.title)}</a></h3>
          <p>${escapeHtml(visual.creator)}</p>
        </div>
        <span>${escapeHtml(FORMAT_LABELS[visual.format])} ↗</span>
      </div>
    </article>` : renderEmptyDailyFeature("Visual of the day", "No individual infographic or video is currently available.")}`;

  elements.dailyFeatures.querySelectorAll(".daily-preview img").forEach((image) => {
    image.addEventListener("error", () => image.remove(), { once: true });
  });
}

function scheduleDailyFeatureRefresh() {
  window.clearTimeout(dailyFeatureTimer);
  if (libraryState !== "ready") return;
  const nextUtcDay = (utcDayNumber() + 1) * DAY_IN_MILLISECONDS;
  const delay = Math.max(1000, nextUtcDay - Date.now() + 1000);
  dailyFeatureTimer = window.setTimeout(refreshDailyFeaturesIfNeeded, delay);
}

function refreshDailyFeaturesIfNeeded() {
  if (libraryState !== "ready") return;
  if (dailyFeatureDay !== utcDayNumber()) return loadLibrary();
  scheduleDailyFeatureRefresh();
}

function renderResourceCard(resource) {
  const socialSite = socialMediaSite(resource);
  return `
    <article class="resource-card format-${escapeHtml(resource.format)}">
      <div class="resource-format-icon" aria-hidden="true">
        <b>${escapeHtml(FORMAT_ICONS[resource.format])}</b>
        <small>${escapeHtml(FORMAT_LABELS[resource.format])}</small>
      </div>
      <div class="resource-body">
        <div class="resource-topline">
          ${reviewBadge(resource)}
          <span class="badge">${escapeHtml(FORMAT_LABELS[resource.format])}</span>
          ${socialSite ? `<span class="badge">${escapeHtml(socialSite)}</span>` : ""}
        </div>
        <h3><a href="${escapeHtml(resource.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(resource.title)}</a></h3>
        <p class="resource-description">${escapeHtml(resource.description)}</p>
        <div class="resource-meta">
          <span>${escapeHtml(resource.creator)}</span>
          <span>${escapeHtml(resource.level)}</span>
          <span title="${escapeHtml(resource.specialties.join(", "))}">${escapeHtml(specialtyLabel(resource))}</span>
          <span>${escapeHtml(populationLabel(resource.population))}</span>
          <span>${escapeHtml(ACCESS_LABELS[resource.access])}</span>
          <span>${escapeHtml(resource.languages.join(", "))}</span>
          <span>${escapeHtml(resource.duration)}</span>
        </div>
      </div>
      <a class="resource-open" href="${escapeHtml(resource.url)}" target="_blank" rel="noopener noreferrer" aria-label="Open ${escapeHtml(resource.title)} in a new tab">↗</a>
    </article>`;
}

const sharedGroups = ["levels", "specialties", "formats", "languages", "reviews", "access"];

function sharedLink(base) {
  const url = new URL(base);
  url.search = "";
  url.hash = "browse";
  const params = url.searchParams;
  if (state.query) params.set("q", state.query);
  if (state.creator) params.set("creator", state.creator);
  for (const group of sharedGroups) {
    for (const value of state[group]) params.append(group, value);
  }
  if (state.sort !== "newest") params.set("sort", state.sort);
  if (state.view !== "list") params.set("view", state.view);
  return url.href;
}

function restoreSharedLink(search) {
  const params = new URLSearchParams(search);
  state.query = (params.get("q") || "").trim();
  state.creator = params.get("creator") || "";
  const allowed = {
    levels: LEVELS,
    formats: Object.keys(FORMAT_LABELS),
    reviews: Object.keys(REVIEW_LABELS),
    access: Object.keys(ACCESS_LABELS)
  };
  for (const group of sharedGroups) {
    const values = params.getAll(group).filter(value => value && (!allowed[group] || allowed[group].includes(value)));
    state[group] = new Set(values);
  }
  const sort = params.get("sort");
  state.sort = ["title", "level", "social"].includes(sort) ? sort : "newest";
  state.view = params.get("view") === "grid" ? "grid" : "list";
}

const copyLinkButton = document.querySelector("#copy-link");
const copyStatus = document.querySelector("#copy-status");
const manualLink = document.querySelector("#manual-link");
const sharedUrl = document.querySelector("#shared-url");
let copyTimer;

copyLinkButton.addEventListener("click", async () => {
  window.clearTimeout(searchTimer);
  window.clearTimeout(copyTimer);
  state.query = elements.searchInput.value.trim();
  render();
  const url = sharedLink(window.location.href);
  try {
    await navigator.clipboard.writeText(url);
    copyLinkButton.textContent = "Copied!";
    copyStatus.textContent = "Link copied.";
    copyTimer = window.setTimeout(() => {
      copyLinkButton.textContent = "Copy link";
      copyStatus.textContent = "";
    }, 2000);
  } catch {
    manualLink.hidden = false;
    sharedUrl.value = url;
    sharedUrl.focus();
    sharedUrl.select();
    copyStatus.textContent = "Copy the selected link manually.";
  }
});

function activeFilterCount() {
  return (state.creator ? 1 : 0)
    + state.levels.size
    + state.specialties.size
    + state.formats.size
    + state.languages.size
    + state.reviews.size
    + state.access.size;
}

function allFilterCount() {
  return activeFilterCount() + (state.query ? 1 : 0);
}

function chip(label, type, value = "") {
  return `<button class="active-filter" type="button" data-remove-type="${escapeHtml(type)}" data-remove-value="${escapeHtml(value)}">${escapeHtml(label)} <span aria-hidden="true">×</span></button>`;
}

function renderActiveFilters() {
  const chips = [];
  if (state.query) chips.push(chip(`Search: ${state.query}`, "query"));
  if (state.creator) chips.push(chip(`Creator: ${state.creator}`, "creator"));
  state.levels.forEach((value) => chips.push(chip(value, "levels", value)));
  state.specialties.forEach((value) => chips.push(chip(value, "specialties", value)));
  state.formats.forEach((value) => chips.push(chip(FORMAT_LABELS[value], "formats", value)));
  state.languages.forEach((value) => chips.push(chip(`Language: ${LANGUAGE_LABELS[value] || value}`, "languages", value)));
  state.reviews.forEach((value) => chips.push(chip(REVIEW_LABELS[value], "reviews", value)));
  state.access.forEach((value) => chips.push(chip(ACCESS_LABELS[value], "access", value)));
  elements.activeFilters.innerHTML = chips.length ? chips.join("") : '<span class="filter-placeholder">No filters applied</span>';
}

function syncControls() {
  elements.searchInput.value = state.query;
  elements.creatorFilter.value = state.creator;
  elements.sortSelect.value = state.sort;

  document.querySelectorAll("[data-group]").forEach((checkbox) => {
    checkbox.checked = state[checkbox.dataset.group].has(checkbox.value);
  });

  document.querySelectorAll("[data-view]").forEach((button) => {
    const active = button.dataset.view === state.view;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });

  elements.clearFilters.disabled = allFilterCount() === 0;
  elements.mobileFilterCount.textContent = activeFilterCount();
}

function render() {
  manualLink.hidden = true;
  if (libraryState !== "ready") {
    elements.resourceList.innerHTML = "";
    elements.resourceList.hidden = true;
    elements.emptyState.hidden = true;
    renderActiveFilters();
    syncControls();
    return;
  }

  const resources = getFilteredResources();
  elements.resourceList.innerHTML = resources.map(renderResourceCard).join("");
  elements.resourceList.classList.toggle("grid-view", state.view === "grid");
  elements.emptyState.hidden = resources.length !== 0;
  elements.resourceList.hidden = resources.length === 0;

  renderActiveFilters();
  syncControls();
}

function clearAllFilters() {
  state.query = "";
  state.creator = "";
  state.levels.clear();
  state.specialties.clear();
  state.formats.clear();
  state.languages.clear();
  state.reviews.clear();
  state.access.clear();
  render();
}

function scrollToBrowse() {
  document.querySelector("#browse").scrollIntoView({ behavior: "smooth", block: "start" });
}

function closeFilters() {
  const wasOpen = document.body.classList.contains("filter-open");
  document.body.classList.remove("filter-open");
  elements.mobileFilterButton.setAttribute("aria-expanded", "false");
  if (wasOpen && window.innerWidth <= 820) elements.mobileFilterButton.focus();
}

function openFilters() {
  document.body.classList.add("filter-open");
  elements.mobileFilterButton.setAttribute("aria-expanded", "true");
  elements.filterClose.focus();
}

elements.searchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  state.query = elements.searchInput.value.trim();
  render();
  scrollToBrowse();
});

let searchTimer;
elements.searchInput.addEventListener("input", () => {
  window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => {
    state.query = elements.searchInput.value.trim();
    render();
  }, 180);
});

document.querySelectorAll("[data-query]").forEach((button) => {
  button.addEventListener("click", () => {
    state.query = button.dataset.query;
    render();
    scrollToBrowse();
  });
});

elements.filterPanel.addEventListener("change", (event) => {
  const checkbox = event.target.closest("[data-group]");
  if (checkbox) {
    const set = state[checkbox.dataset.group];
    checkbox.checked ? set.add(checkbox.value) : set.delete(checkbox.value);
    render();
  }
});

elements.creatorFilter.addEventListener("change", () => {
  state.creator = elements.creatorFilter.value;
  render();
});

elements.sortSelect.addEventListener("change", () => {
  state.sort = elements.sortSelect.value;
  render();
});

document.querySelectorAll("[data-view]").forEach((button) => {
  button.addEventListener("click", () => {
    state.view = button.dataset.view;
    render();
  });
});

elements.activeFilters.addEventListener("click", (event) => {
  const button = event.target.closest("[data-remove-type]");
  if (!button) return;
  const type = button.dataset.removeType;
  const value = button.dataset.removeValue;

  if (type === "query") state.query = "";
  else if (type === "creator") state.creator = "";
  else state[type].delete(value);
  render();
});

elements.clearFilters.addEventListener("click", clearAllFilters);
elements.emptyReset.addEventListener("click", clearAllFilters);
elements.libraryRetry.addEventListener("click", loadLibrary);
elements.mobileFilterButton.addEventListener("click", openFilters);
elements.filterClose.addEventListener("click", closeFilters);
elements.filterBackdrop.addEventListener("click", closeFilters);

const submissionEndpoint = "https://ndec-submissions.micahetter.workers.dev";
let submissionWidget;
let uploadingSubmission = false;
let preparingSubmission = false;

async function prepareSubmission() {
  const status = document.querySelector("#submission-status");
  if (preparingSubmission || submissionWidget !== undefined) return;
  if (!submissionEndpoint) {
    status.textContent = "Submissions are temporarily unavailable.";
    return;
  }
  preparingSubmission = true;
  try {
    const response = await fetch(submissionEndpoint);
    const { categories, siteKey } = await response.json();
    if (!response.ok || !siteKey) throw new Error();
    const select = document.querySelector("#primary-specialty");
    select.options.length = 1;
    for (const category of categories) select.add(new Option(category, category));
    if (!window.turnstile) {
      await new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.onload = resolve;
        script.onerror = reject;
        document.head.append(script);
      });
    }
    submissionWidget = window.turnstile.render("#submission-check", {
      sitekey: siteKey,
      size: "flexible",
      callback: () => {
        if (!uploadingSubmission) elements.submissionSubmit.disabled = false;
        if (status.textContent.startsWith("Verification failed.")) status.textContent = "";
      },
      "expired-callback": () => { elements.submissionSubmit.disabled = true; },
      "error-callback": () => {
        elements.submissionSubmit.disabled = true;
        status.textContent = "Verification failed. Check your connection and retry the security check.";
      }
    });
    status.textContent = "";
  } catch {
    status.textContent = "Unable to load submissions. Close and reopen the form to retry.";
  } finally {
    preparingSubmission = false;
  }
}

const submissionIntro = document.querySelector("#submission-intro");
const submissionTitle = document.querySelector("#submit-title");

function showSubmissionStep(showForm) {
  submissionIntro.hidden = showForm;
  elements.submissionForm.hidden = !showForm;
  submissionTitle.textContent = showForm ? "Submit a learning resource" : "How submissions work";
  elements.submissionDialog.scrollTop = 0;
  submissionTitle.focus();
}

document.querySelector("#submission-continue").addEventListener("click", () => {
  showSubmissionStep(true);
  prepareSubmission();
});

elements.submissionDialogButton.addEventListener("click", () => {
  closeFilters();
  if (typeof elements.submissionDialog.showModal === "function") {
    elements.submissionDialog.showModal();
  } else {
    elements.submissionDialog.setAttribute("open", "");
  }
  showSubmissionStep(false);
});

elements.submissionDialogClose.addEventListener("click", () => {
  if (typeof elements.submissionDialog.close === "function") elements.submissionDialog.close();
  else elements.submissionDialog.removeAttribute("open");
});

elements.submissionDialog.addEventListener("click", (event) => {
  if (event.target !== elements.submissionDialog) return;

  if (typeof elements.submissionDialog.close === "function") {
    elements.submissionDialog.close();
  } else {
    elements.submissionDialog.removeAttribute("open");
  }
});

const maximumSubmissionFileSize = 10 * 1024 * 1024;

function validateSubmissionFile() {
  const [file] = elements.submissionFile.files;
  elements.submissionFile.setCustomValidity("");

  if (!file) {
    elements.submissionFileStatus.textContent = "";
    return true;
  }

  if (file.size > maximumSubmissionFileSize) {
    elements.submissionFile.setCustomValidity("Choose a file that is 10 MB or smaller.");
    elements.submissionFileStatus.textContent = "This file is larger than 10 MB. Choose a smaller file.";
    return false;
  }

  const sizeInMegabytes = Math.max(0.01, file.size / (1024 * 1024)).toFixed(2);
  elements.submissionFileStatus.textContent = `${file.name} · ${sizeInMegabytes} MB selected`;
  return true;
}

elements.submissionFile.addEventListener("change", validateSubmissionFile);

elements.submissionForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (uploadingSubmission || elements.submissionSubmit.disabled || submissionWidget === undefined) return;
  if (!validateSubmissionFile() || !elements.submissionForm.checkValidity()) {
    event.preventDefault();
    elements.submissionForm.reportValidity();
    return;
  }

  uploadingSubmission = true;
  elements.submissionSubmit.disabled = true;
  elements.submissionSubmit.textContent = "Uploading submission…";
  const status = document.querySelector("#submission-status");
  status.textContent = "";
  try {
    const response = await fetch(submissionEndpoint, {
      method: "POST", body: new FormData(elements.submissionForm)
    });
    const result = await response.json();
    status.textContent = result.message;
    if (response.ok) {
      elements.submissionForm.reset();
      validateSubmissionFile();
    }
  } catch {
    status.textContent = "Unable to confirm submission. Please try again.";
  } finally {
    uploadingSubmission = false;
    elements.submissionSubmit.textContent = "Submit resource for review";
    window.turnstile.reset(submissionWidget);
  }
});

elements.aboutButton.addEventListener("click", () => {
  if (typeof elements.aboutDialog.showModal === "function") {
    elements.aboutDialog.showModal();
  } else {
    elements.aboutDialog.setAttribute("open", "");
  }
});

elements.aboutDialog.addEventListener("click", (event) => {
  if (event.target === elements.aboutDialog) elements.aboutDialog.close();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && document.body.classList.contains("filter-open")) {
    closeFilters();
  }
});

window.addEventListener("resize", () => {
  if (window.innerWidth > 820) closeFilters();
});

window.addEventListener("pageshow", () => {
  if (uploadingSubmission) return refreshDailyFeaturesIfNeeded();
  elements.submissionSubmit.disabled = submissionWidget === undefined || !window.turnstile.getResponse(submissionWidget);
  elements.submissionSubmit.textContent = "Submit resource for review";
  return refreshDailyFeaturesIfNeeded();
});

window.addEventListener("focus", refreshDailyFeaturesIfNeeded);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") return refreshDailyFeaturesIfNeeded();
});

restoreSharedLink(window.location?.search || "");
loadLibrary();
