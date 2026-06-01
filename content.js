// Dynamic sidebar section discovery and hiding/minimizing for Reddit

let settings = {}; // keys: hide_<id> and min_<id>
let discoveredSections = []; // [{id, label, element, collapsible, detailsEl}]
const detailsMinimizedState = new WeakMap(); // detailsEl -> last applied minimize state

/**
 * Generates a stable base key from a section label.
 * e.g. "RECENT" -> "recent", "CUSTOM FEEDS" -> "custom_feeds"
 */
function labelToBase(label) {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/(^_|_$)/g, '');
}

/**
 * Extracts a human-readable label from a sidebar section element.
 */
function extractLabel(el) {
  const headerSpan = el.querySelector('summary .tracking-widest');
  if (headerSpan) {
    const text = headerSpan.textContent.trim();
    if (text) return text;
  }

  const tag = el.tagName.toLowerCase();
  const knownElements = {
    'games-section-badge-controller': 'GAMES ON REDDIT',
    'reddit-recent-pages': 'RECENT',
  };
  if (knownElements[tag]) return knownElements[tag];

  const knownIds = {
    'communities_section': 'COMMUNITIES',
    'multireddits_section': 'CUSTOM FEEDS',
  };
  for (const [id, label] of Object.entries(knownIds)) {
    if (el.id === id || el.querySelector('#' + id)) return label;
  }

  return null;
}

/**
 * Scans the sidebar and discovers all section-level elements.
 */
function discoverSections() {
  const sidebar = document.querySelector('#left-sidebar');
  if (!sidebar) return [];

  const sections = [];
  const seen = new Set();

  // Strategy 1: Expandable sections (collapsible via <details>)
  sidebar.querySelectorAll('faceplate-expandable-section-helper').forEach((el) => {
    const label = extractLabel(el);
    if (label && !seen.has(label)) {
      seen.add(label);
      const detailsEl = el.querySelector('details');
      sections.push({
        id: labelToBase(label),
        label,
        element: el,
        collapsible: !!detailsEl,
        detailsEl,
      });
    }
  });

  // Strategy 2: Known custom elements (not collapsible)
  const customElements = [
    'games-section-badge-controller',
    'reddit-recent-pages',
  ];
  for (const tag of customElements) {
    const el = sidebar.querySelector(tag);
    if (el) {
      const label = extractLabel(el);
      if (label && !seen.has(label)) {
        seen.add(label);
        sections.push({
          id: labelToBase(label),
          label,
          element: el,
          collapsible: false,
          detailsEl: null,
        });
      }
    }
  }

  // Strategy 3: Known DOM IDs with parent traversal
  const knownIdSections = [
    { domId: 'communities_section', label: 'COMMUNITIES' },
    { domId: 'multireddits_section', label: 'CUSTOM FEEDS' },
  ];
  for (const { domId, label } of knownIdSections) {
    if (seen.has(label)) continue;
    const el = document.getElementById(domId);
    if (el) {
      const container = findSidebarBlock(el, sidebar);
      const detailsEl = container.querySelector('details');
      seen.add(label);
      sections.push({
        id: labelToBase(label),
        label,
        element: container,
        collapsible: !!detailsEl,
        detailsEl,
      });
    }
  }

  return sections;
}

/**
 * Walks up from an element until finding a direct child of the sidebar or a nav.
 */
function findSidebarBlock(el, sidebar) {
  let current = el;
  while (current.parentElement) {
    const parent = current.parentElement;
    if (parent === sidebar || parent.tagName === 'NAV' && parent.closest('#left-sidebar') === sidebar && parent.parentElement === sidebar) {
      return current;
    }
    if (!sidebar.contains(parent)) return el;
    current = parent;
  }
  return el;
}

/**
 * Finds the border-wrapper div around a section element.
 * Reddit wraps sections in a <div> with border classes like
 * "border-b-sm border-solid border-neutral-border-weak".
 * Returns the wrapper if found, otherwise null.
 */
function findBorderWrapper(el) {
  const parent = el.parentElement;
  if (parent && parent.tagName === 'DIV' && parent.classList.contains('border-neutral-border-weak')) {
    return parent;
  }
  return null;
}

/**
 * Applies hide and minimize states to all discovered sections.
 */
function applySettings() {
  const newSections = discoverSections();

  if (newSections.length > 0) {
    discoveredSections = newSections;

    // Store section metadata for popup (including collapsible flag)
    const sectionList = discoveredSections.map((s) => ({
      id: s.id,
      label: s.label,
      collapsible: s.collapsible,
    }));
    chrome.storage.local.set({ discoveredSections: sectionList });
  }

  for (const section of discoveredSections) {
    const hideKey = 'hide_' + section.id;
    const minKey = 'min_' + section.id;

    // Hide: display:none the section. If it has a border-wrapper parent, hide that instead.
    const wrapper = findBorderWrapper(section.element);
    const hideTarget = wrapper || section.element;

    if (settings[hideKey]) {
      hideTarget.classList.add('reddit-sidebar-hidden');
    } else {
      hideTarget.classList.remove('reddit-sidebar-hidden');
    }

    // Minimize: collapse the <details> element (only for collapsible sections)
    if (section.collapsible && section.detailsEl) {
      const shouldMinimize = !!settings[minKey] && !settings[hideKey];
      const wasMinimized = detailsMinimizedState.get(section.detailsEl) || false;

      // Collapse only when entering minimized state for this details node.
      // This avoids immediately undoing a manual user expand on every mutation tick.
      if (shouldMinimize && !wasMinimized) {
        section.detailsEl.removeAttribute('open');
      }

      detailsMinimizedState.set(section.detailsEl, shouldMinimize);
      // Don't force-open — let the user manually open/close if not minimized
    }
  }

  detectAndStoreTheme();
}

function detectAndStoreTheme() {
  const isDark =
    document.documentElement.style.colorScheme === 'dark' ||
    document.documentElement.classList.contains('theme-dark') ||
    document.body?.classList.contains('theme-dark') ||
    getComputedStyle(document.documentElement)
      .getPropertyValue('--color-neutral-background')
      .trim() === '#0B1416' ||
    window.matchMedia('(prefers-color-scheme: dark)').matches;

  chrome.storage.local.set({ redditTheme: isDark ? 'dark' : 'light' });
}

function init() {
  // Load all saved settings (hide_ and min_ keys)
  chrome.storage.sync.get(null, (result) => {
    for (const [key, value] of Object.entries(result)) {
      if (key.startsWith('hide_') || key.startsWith('min_')) {
        settings[key] = value;
      }
    }
    applySettings();
  });

  // Watch for DOM changes (Reddit SPA navigation)
  let debounceTimer = null;
  const observer = new MutationObserver(() => {
    if (debounceTimer) return;
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      applySettings();
    }, 150);
  });

  observer.observe(document.body, { childList: true, subtree: true });

  // Listen for preference changes from popup
  chrome.storage.onChanged.addListener((changes, namespace) => {
    if (namespace === 'sync') {
      for (const [key, { newValue }] of Object.entries(changes)) {
        if (key.startsWith('hide_') || key.startsWith('min_')) {
          settings[key] = newValue;
        }
      }
      applySettings();
    }
  });
}

if (document.body) {
  init();
} else {
  document.addEventListener('DOMContentLoaded', init);
}
