function applyTheme(theme) {
  document.body.classList.toggle('dark', theme === 'dark');
  document.body.classList.toggle('light', theme !== 'dark');
}

function formatLabel(label) {
  return label
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function createSectionBlock(section, hideValue, minValue) {
  const block = document.createElement('div');
  block.className = 'section-block';

  // Section label
  const header = document.createElement('div');
  header.className = 'section-header';
  header.textContent = formatLabel(section.label);
  block.appendChild(header);

  // Toggles container
  const toggles = document.createElement('div');
  toggles.className = 'section-toggles';

  // Hide toggle
  const hideRow = createToggleRow('Hide', 'hide_' + section.id, hideValue);
  toggles.appendChild(hideRow.row);

  // Minimize toggle (only for collapsible sections)
  let minRow = null;
  if (section.collapsible) {
    minRow = createToggleRow('Minimize', 'min_' + section.id, minValue);
    toggles.appendChild(minRow.row);

    // Disable minimize when hidden
    if (hideValue) {
      minRow.checkbox.disabled = true;
      minRow.row.classList.add('disabled');
    }

    // Link them: when hide is toggled on, disable minimize
    hideRow.checkbox.addEventListener('change', () => {
      const isHidden = hideRow.checkbox.checked;
      minRow.checkbox.disabled = isHidden;
      minRow.row.classList.toggle('disabled', isHidden);
    });
  }

  block.appendChild(toggles);
  return block;
}

function createToggleRow(label, storageKey, isOn) {
  const row = document.createElement('div');
  row.className = 'toggle-row';

  const labelEl = document.createElement('span');
  labelEl.className = 'toggle-label';
  labelEl.textContent = label;

  const switchLabel = document.createElement('label');
  switchLabel.className = 'switch';

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.checked = isOn;

  const slider = document.createElement('span');
  slider.className = 'slider';

  switchLabel.appendChild(checkbox);
  switchLabel.appendChild(slider);

  row.appendChild(labelEl);
  row.appendChild(switchLabel);

  checkbox.addEventListener('change', (e) => {
    chrome.storage.sync.set({ [storageKey]: e.target.checked });
  });

  return { row, checkbox };
}

document.addEventListener('DOMContentLoaded', () => {
  chrome.storage.local.get({ redditTheme: 'light', discoveredSections: [] }, (localResult) => {
    applyTheme(localResult.redditTheme);

    const sections = localResult.discoveredSections;
    const container = document.getElementById('sections');
    const emptyState = document.getElementById('empty-state');

    if (!sections.length) {
      emptyState.style.display = 'block';
      return;
    }

    // Build all storage keys we need
    const keys = [];
    for (const s of sections) {
      keys.push('hide_' + s.id);
      if (s.collapsible) keys.push('min_' + s.id);
    }

    chrome.storage.sync.get(keys, (syncResult) => {
      for (const section of sections) {
        const hideValue = syncResult['hide_' + section.id] || false;
        const minValue = syncResult['min_' + section.id] || false;
        const block = createSectionBlock(section, hideValue, minValue);
        container.appendChild(block);
      }
    });
  });
});
