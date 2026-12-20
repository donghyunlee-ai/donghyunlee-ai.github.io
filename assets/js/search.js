var fuse;
var searchItems = [];
var showButton = document.getElementById("search-button");
var showButtonMobile = document.getElementById("search-button-mobile");
var hideButton = document.getElementById("close-search-button");
var wrapper = document.getElementById("search-wrapper");
var modal = document.getElementById("search-modal");
var input = document.getElementById("search-query");
var output = document.getElementById("search-results");
var first = null;
var last = null;
var searchVisible = false;
var indexed = false;
var indexing = false;
var hasResults = false;
var pendingQuery = "";
var lastTrigger = null;

function isKoreanDoc() {
  var lang = (document.documentElement.lang || "").toLowerCase();
  return lang.indexOf("ko") === 0;
}

function escapeHTML(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeCompact(str) {
  return String(str || "").toLowerCase().replace(/\s+/g, "");
}

if (showButton) {
  showButton.addEventListener("click", function () {
    lastTrigger = showButton;
    displaySearch();
  });
}
if (showButtonMobile) {
  showButtonMobile.addEventListener("click", function () {
    lastTrigger = showButtonMobile;
    displaySearch();
  });
}
if (hideButton) hideButton.addEventListener("click", hideSearch);
if (wrapper) wrapper.addEventListener("click", hideSearch);
if (modal) {
  modal.addEventListener("click", function (event) {
    event.stopPropagation();
    event.stopImmediatePropagation();
  });
}

document.addEventListener("keydown", function (event) {
  if (event.key === "/") {
    var active = document.activeElement;
    var tag = active ? active.tagName : "";
    var isInputField = tag === "INPUT" || tag === "TEXTAREA" || (active && active.isContentEditable);
    if (!searchVisible && !isInputField) {
      event.preventDefault();
      lastTrigger = active;
      displaySearch();
    }
  }

  if (event.key === "Escape") {
    if (searchVisible) hideSearch();
  }

  if (event.key === "ArrowDown" && searchVisible && hasResults && first) {
    event.preventDefault();
    if (document.activeElement === input) {
      first.focus();
    } else if (document.activeElement === last) {
      last.focus();
    } else {
      var nextLi = document.activeElement && document.activeElement.parentElement
        ? document.activeElement.parentElement.nextElementSibling
        : null;
      if (nextLi && nextLi.firstElementChild) nextLi.firstElementChild.focus();
    }
  }

  if (event.key === "ArrowUp" && searchVisible && hasResults && first) {
    event.preventDefault();
    if (document.activeElement === input || document.activeElement === first) {
      input.focus();
    } else {
      var prevLi = document.activeElement && document.activeElement.parentElement
        ? document.activeElement.parentElement.previousElementSibling
        : null;
      if (prevLi && prevLi.firstElementChild) prevLi.firstElementChild.focus();
      else input.focus();
    }
  }

  if (event.key === "Enter" && searchVisible && hasResults && first) {
    if (document.activeElement === input) {
      event.preventDefault();
      first.focus();
    }
  }
});

if (input) {
  var onQueryChange = function () {
    executeQuery(input.value);
  };
  input.addEventListener("input", onQueryChange);
  input.addEventListener("compositionend", onQueryChange);
  input.addEventListener("keyup", function (e) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Escape" || e.key === "Enter") return;
    executeQuery(input.value);
  });
}

function displaySearch() {
  if (!indexed && !indexing) {
    buildIndex();
  }
  if (!searchVisible && wrapper && input) {
    document.body.style.overflow = "hidden";
    wrapper.style.visibility = "visible";
    input.focus();
    searchVisible = true;
  }
}

function hideSearch() {
  if (searchVisible && wrapper && input && output) {
    document.body.style.overflow = "";
    wrapper.style.visibility = "hidden";
    input.value = "";
    output.innerHTML = "";
    pendingQuery = "";
    hasResults = false;
    first = null;
    last = null;
    searchVisible = false;
    if (lastTrigger && typeof lastTrigger.focus === "function") {
      lastTrigger.focus();
    }
  }
}

function fetchJSON(path, callback) {
  var httpRequest = new XMLHttpRequest();
  httpRequest.onreadystatechange = function () {
    if (httpRequest.readyState === 4) {
      indexing = false;
      if (httpRequest.status === 200) {
        try {
          var data = JSON.parse(httpRequest.responseText);
          if (callback) callback(data);
        } catch (e) {}
      }
    }
  };
  httpRequest.open("GET", path);
  httpRequest.send();
}

function buildIndex() {
  if (!wrapper) return;
  indexing = true;
  var baseURL = (wrapper.getAttribute("data-url") || "/").replace(/\/?$/, "/");
  fetchJSON(baseURL + "index.json", function (data) {
    searchItems = (data || []).map(function (item) {
      var title = item.title || "";
      var summary = item.summary || "";
      var content = item.content || "";
      return Object.assign({}, item, {
        _titleNorm: normalizeCompact(title),
        _bodyNorm: normalizeCompact(title + " " + summary + " " + content),
      });
    });
    var options = {
      shouldSort: true,
      ignoreLocation: true,
      threshold: 0.15,
      includeMatches: false,
      keys: [
        { name: "title", weight: 0.8 },
        { name: "section", weight: 0.2 },
        { name: "summary", weight: 0.6 },
        { name: "content", weight: 0.4 },
      ],
    };
    fuse = new Fuse(searchItems, options);
    indexed = true;
    var q = (input && input.value) || pendingQuery;
    if (q && q.trim()) {
      executeQuery(q);
    }
  });
}

function executeQuery(term) {
  if (!output) return;
  var trimmed = (term || "").trim();
  if (!trimmed) {
    output.innerHTML = "";
    hasResults = false;
    first = null;
    last = null;
    pendingQuery = "";
    return;
  }
  if (!fuse) {
    pendingQuery = trimmed;
    if (!indexing) buildIndex();
    return;
  }

  var fuseHits = fuse.search(trimmed).map(function (r) {
    return r.item;
  });

  // Spacing-insensitive Korean & compound matching (e.g. "코딩테스트" <-> "코딩 테스트")
  var compact = normalizeCompact(trimmed);
  var seen = {};
  var merged = [];
  fuseHits.forEach(function (item) {
    var key = item.permalink || item.title;
    if (!seen[key]) {
      seen[key] = true;
      merged.push(item);
    }
  });
  if (compact.length >= 2) {
    searchItems.forEach(function (item) {
      var key = item.permalink || item.title;
      if (seen[key]) return;
      if (item._titleNorm.indexOf(compact) !== -1 || item._bodyNorm.indexOf(compact) !== -1) {
        seen[key] = true;
        merged.push(item);
      }
    });
  }

  if (merged.length > 0) {
    var resultsHTML = merged
      .map(function (item) {
        var title = escapeHTML(item.title);
        var section = escapeHTML(item.section);
        var date = escapeHTML(item.date);
        var summary = escapeHTML(item.summary);
        var href = item.externalUrl ? escapeHTML(item.externalUrl) : escapeHTML(item.permalink);
        var linkAttr = item.externalUrl
          ? 'href="' + href + '" target="_blank" rel="noopener noreferrer"'
          : 'href="' + href + '"';
        var metaHTML = section;
        if (date) {
          metaHTML += (metaHTML ? '<span class="search-result-sep" aria-hidden="true">·</span>' : "") + date;
        }
        return (
          '<li class="search-result-item">' +
          '<a class="search-result-link" ' + linkAttr + ' tabindex="0">' +
          '<div class="search-result-body">' +
          '<div class="search-result-title">' + title + "</div>" +
          (metaHTML ? '<div class="search-result-meta">' + metaHTML + "</div>" : "") +
          (summary ? '<div class="search-result-summary">' + summary + "</div>" : "") +
          "</div>" +
          '<span class="search-result-arrow" aria-hidden="true">&rarr;</span>' +
          "</a>" +
          "</li>"
        );
      })
      .join("");
    output.innerHTML = resultsHTML;
    hasResults = true;
    first = output.firstElementChild ? output.firstElementChild.firstElementChild : null;
    last = output.lastElementChild ? output.lastElementChild.firstElementChild : null;
  } else {
    var emptyText = isKoreanDoc() ? "검색 결과가 없습니다." : "No results found.";
    output.innerHTML = '<li class="search-empty" role="status">' + emptyText + "</li>";
    hasResults = false;
    first = null;
    last = null;
  }
}
