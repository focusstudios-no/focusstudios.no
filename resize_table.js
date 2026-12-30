'use strict';

const TABLE_COLUMN_WIDTHS_STORAGE_PREFIX = 'site.table-column-widths.v1:';
const TABLE_COLUMN_MIN_WIDTH = 24;

function getTableColumnWidthsStorageKey(table) {
  const explicitKey = table.dataset.columnWidthsKey || table.id;
  const pageKey = (window.location?.pathname || '/').replace(/\/$/, '') || '/';
  const modeKey = table.dataset.referenceMode ? `:${table.dataset.referenceMode}` : '';
  if (explicitKey) return `${TABLE_COLUMN_WIDTHS_STORAGE_PREFIX}${pageKey}:${explicitKey}${modeKey}`;

  const tables = [...document.querySelectorAll('table')];
  return `${TABLE_COLUMN_WIDTHS_STORAGE_PREFIX}${pageKey}:table-${tables.indexOf(table)}${modeKey}`;
}

function getTableColumnKey(header, index) {
  return header.dataset.columnKey
    || header.dataset.columnLabel
    || header.getAttribute?.('data-label')
    || String(header.querySelector?.('.sorttable-button')?.textContent || header.textContent || '').trim()
    || `column-${index}`;
}

function readSavedTableColumnWidths(table) {
  if (typeof localStorage === 'undefined') return {};
  try {
    const parsed = JSON.parse(localStorage.getItem(getTableColumnWidthsStorageKey(table)) || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (_) {
    return {};
  }
}

function readLastResizedColumnKey(table) {
  if (typeof localStorage === 'undefined') return null;
  try { return localStorage.getItem(getTableColumnWidthsStorageKey(table) + ':last-resized'); }
  catch (_) { return null; }
}

function saveTableColumnWidths(table, resizedHeader) {
  if (typeof localStorage === 'undefined') return;
  const widths = {};
  [...table.querySelectorAll('thead th')].forEach((header, index) => {
    const width = Number(header.dataset.columnWidth);
    if (Number.isFinite(width) && width > 0) {
      widths[getTableColumnKey(header, index)] = Math.round(width);
    }
  });

  try {
    const key = getTableColumnWidthsStorageKey(table);
    localStorage.setItem(key, JSON.stringify(widths));
    if (resizedHeader) {
      const headers = [...table.querySelectorAll('thead th')];
      localStorage.setItem(key + ':last-resized', getTableColumnKey(resizedHeader, headers.indexOf(resizedHeader)));
    }
  } catch (_) {}
}

function clearSavedTableColumnWidths(table, header = null) {
  if (typeof localStorage === 'undefined') return;
  const key = getTableColumnWidthsStorageKey(table);
  if (!header) {
    try {
      localStorage.removeItem(key);
      localStorage.removeItem(key + ':last-resized');
    } catch (_) {}
    return;
  }

  const widths = readSavedTableColumnWidths(table);
  const headers = [...table.querySelectorAll('thead th')];
  const columnKey = getTableColumnKey(header, headers.indexOf(header));
  delete widths[columnKey];
  try {
    if (readLastResizedColumnKey(table) === columnKey || !Object.keys(widths).length) {
      localStorage.removeItem(key + ':last-resized');
    }
    if (Object.keys(widths).length) localStorage.setItem(key, JSON.stringify(widths));
    else localStorage.removeItem(key);
  } catch (_) {}
}

const resizableTableControllers = new WeakMap();

function resetResizableTables() {
  document.querySelectorAll('table.resizable-columns').forEach((table) => {
    resizableTableControllers.get(table)?.reset();
  });
}

window.TableControls = {
  reset: resetResizableTables
};
window.PekoTables = window.TableControls;

function setupResizableTables() {
  document.querySelectorAll('table').forEach((table) => {
    if (table.dataset.resizableColumns === 'true') return;
    if (!table.tHead || !table.tHead.querySelector('th')) return;

    const getVisibleHeaders = () => [...table.querySelectorAll('thead th')]
      .filter((header) => getComputedStyle(header).display !== 'none');
    const preservesColumnWidth = (header) => header.dataset.columnPreserveWidth === 'true';
    const isOverviewTable = table.classList.contains('overview-table');
    const manuallyResizedHeaders = new Set();
    let headerObserver;
    let resizingHeader = null;
    let startX = 0;
    let startWidth = 0;
    let lastTouchResizeTap = null;
    let resizeMoved = false;
    let defaultsAreFinalized = false;
    let suppressSortClick = false;
    let previousMinimumTableWidth = 0;
    let resizeFillHeader = null;
    let resizeFillStartWidth = 0;
    let lastResizedColumnKey = readLastResizedColumnKey(table);

    const getResizeEdgeWidth = (event) => event.pointerType === 'touch' ? 24 : 8;
    const isUpdatesTable = () => Boolean(
      table.closest?.('.updates-scroll')
      || table.id === 'updates-table'
      || table.closest?.('#updates')
    );
    const getMinimumTableWidth = () => {
      if (isUpdatesTable()) return 0;
      const minimumWidth = getComputedStyle(table).minWidth;
      return Math.max(table.parentElement?.clientWidth || 0,
        minimumWidth?.endsWith('px') ? parseFloat(minimumWidth) : 0);
    };
    const getRequiredTableWidth = () => {
      const minimumWidth = getComputedStyle(table).minWidth;
      return Math.max(table.parentElement?.clientWidth || 0,
        minimumWidth?.endsWith('px') ? parseFloat(minimumWidth) : 0);
    };
    const getColumnKey = (header) => getTableColumnKey(header, [...table.querySelectorAll('thead th')].indexOf(header));
    const hasSavedWidths = (savedWidths) => Object.values(savedWidths).some(width => Number.isFinite(Number(width)) && Number(width) > 0);
    const hasCustomWidths = (savedWidths) => manuallyResizedHeaders.size > 0 || hasSavedWidths(savedWidths);
    const columnWidth = (header) => Number(header.dataset.columnWidth) || Math.round(header.getBoundingClientRect().width);
    const setColumnWidth = (header, width) => {
      header.dataset.columnWidth = String(width);
      header.style.width = `${width}px`;
    };
    // Only this extra width is elastic. Never change the column the user is
    // sizing unless it is the sole visible column.
    const getFillHeader = (headers, excludedHeader = null) => {
      let candidates = headers.filter(header => header !== excludedHeader);
      if (!candidates.length) return headers[0];
      const flexibleHeaders = candidates.filter(header => !preservesColumnWidth(header));
      if (flexibleHeaders.length) candidates = flexibleHeaders;
      const unresizedHeaders = candidates.filter(header => !manuallyResizedHeaders.has(header));
      if (unresizedHeaders.length) candidates = unresizedHeaders;
      if (isUpdatesTable()) return candidates[0];
      const targetIndex = headers.indexOf(excludedHeader);
      if (targetIndex < 0) return candidates[candidates.length - 1];
      return candidates.reduce((nearest, header) =>
        Math.abs(headers.indexOf(header) - targetIndex) < Math.abs(headers.indexOf(nearest) - targetIndex) ? header : nearest);
    };
    const fillToRequiredWidth = (headers, requiredWidth, excludedHeader = null, fillHeader = null) => {
      if (!headers.length) return;
      let width = headers.reduce((total, header) => total + columnWidth(header), 0);
      if (width < requiredWidth) {
        const recipient = fillHeader || getFillHeader(headers, excludedHeader);
        setColumnWidth(recipient, columnWidth(recipient) + requiredWidth - width);
        width = requiredWidth;
      }
      if (width > 0) table.style.width = `${width}px`;
    };
    const rebaseColumnWidths = (headers, updateDefaults = false) => {
      const widths = headers.map((header) => ({
        header,
        width: Math.round(header.getBoundingClientRect().width)
      }));

      widths.forEach(({ header, width }) => {
        if (width <= 0) return;
        header.dataset.columnWidth = String(width);
        if (updateDefaults) header.dataset.defaultColumnWidth = String(width);
        header.style.width = `${width}px`;
      });

      const totalWidth = widths.reduce((width, column) => width + column.width, 0);
      if (totalWidth > 0) table.style.width = `${Math.max(totalWidth, getMinimumTableWidth())}px`;
    };

    const fitTableColumns = (headers, savedWidths, minimumTableWidth) => {
      if (!isOverviewTable && !isUpdatesTable()) return;

      const widths = headers.map((header) => {
        const savedWidth = Number(savedWidths[getColumnKey(header)]);
        if (preservesColumnWidth(header) || manuallyResizedHeaders.has(header)
          || (Number.isFinite(savedWidth) && savedWidth > 0)) return 0;

        let overflow = header.scrollWidth - header.clientWidth;
        if (isOverviewTable) {
          for (const row of table.rows) {
            const cell = row.cells[header.cellIndex];
            if (cell) overflow = Math.max(overflow, cell.scrollWidth - cell.clientWidth);
          }
        }
        return overflow > 0 ? Math.ceil(header.getBoundingClientRect().width) + overflow : 0;
      });

      if (!widths.some(width => width > 0)) return;
      widths.forEach((width, index) => {
        if (width <= 0) return;
        const header = headers[index];
        header.dataset.columnWidth = String(width);
        header.dataset.defaultColumnWidth = String(Math.max(Number(header.dataset.defaultColumnWidth) || 0, width));
        header.style.width = `${width}px`;
      });
      const fittedWidth = headers.reduce((width, header) => width + Number(header.dataset.columnWidth || 0), 0);
      table.style.width = `${Math.max(fittedWidth, minimumTableWidth)}px`;
    };

    const syncColumnWidths = () => {
      if (resizingHeader || table.classList.contains('table-cards')) return;

      const headers = getVisibleHeaders();
      if (!headers.length) return;

      const savedWidths = readSavedTableColumnWidths(table);
      const customWidths = hasCustomWidths(savedWidths);
      headers.forEach((header) => {
        const width = Math.round(header.getBoundingClientRect().width);
        if (width > 0 && !header.dataset.defaultColumnWidth) {
          header.dataset.defaultColumnWidth = String(width);
        }

        const savedWidth = Number(savedWidths[getColumnKey(header)]);
        if (Number.isFinite(savedWidth) && savedWidth > 0) {
          header.dataset.columnWidth = String(savedWidth);
          header.style.width = `${savedWidth}px`;
        } else if (width > 0 && !header.dataset.columnWidth) {
          header.dataset.columnWidth = String(width);
          header.style.width = `${width}px`;
        }
      });

      const totalWidth = headers.reduce((width, header) => {
        return width + Number(header.dataset.columnWidth || 0);
      }, 0);
      const minimumTableWidth = getMinimumTableWidth();
      if (previousMinimumTableWidth > 0 && minimumTableWidth > 0
        && minimumTableWidth !== previousMinimumTableWidth) {
        const flexibleHeaders = headers.filter((header) => !preservesColumnWidth(header));
        const baselineWidth = (header) => Number(customWidths
          ? header.dataset.defaultColumnWidth : header.dataset.columnWidth) || 0;
        const preservedWidth = headers.filter(preservesColumnWidth)
          .reduce((width, header) => width + baselineWidth(header), 0);
        const baselineTotalWidth = customWidths
          ? headers.reduce((width, header) => width + baselineWidth(header), 0) : totalWidth;
        const minimumFlexibleWidth = TABLE_COLUMN_MIN_WIDTH * flexibleHeaders.length;
        const previousWidth = isOverviewTable
          ? Math.max(previousMinimumTableWidth, baselineTotalWidth) : previousMinimumTableWidth;
        const nextWidth = isOverviewTable && minimumTableWidth > previousMinimumTableWidth
          ? Math.max(minimumTableWidth, baselineTotalWidth) : minimumTableWidth;
        const scale = preservedWidth > 0
          ? Math.max(minimumFlexibleWidth, nextWidth - preservedWidth)
            / Math.max(1, minimumFlexibleWidth, previousWidth - preservedWidth)
          : nextWidth / previousWidth;
        flexibleHeaders.forEach((header) => {
          header.dataset.defaultColumnWidth = String(Number(header.dataset.defaultColumnWidth) * scale);
          if (!customWidths) setColumnWidth(header, Number(header.dataset.columnWidth) * scale);
        });
      }
      previousMinimumTableWidth = minimumTableWidth;
      if (customWidths) {
        const rememberedKey = lastResizedColumnKey ?? readLastResizedColumnKey(table);
        const savedHeaders = headers.filter(header => Number(savedWidths[getColumnKey(header)]) > 0);
        const excludedHeader = headers.find(header => getColumnKey(header) === rememberedKey)
          || (savedHeaders.length === 1 ? savedHeaders[0] : null);
        fillToRequiredWidth(headers, getRequiredTableWidth(), excludedHeader);
        headerObserver?.takeRecords();
        return;
      }
      if (totalWidth < minimumTableWidth) {
        rebaseColumnWidths(headers);
      }

      let syncedWidth = headers.reduce((width, header) => {
        return width + Number(header.dataset.columnWidth || 0);
      }, 0);
      const updatesWidth = (isUpdatesTable() ? table.parentElement?.clientWidth : 0) || 0;
      if (updatesWidth > syncedWidth && headers.length) {
        const fillHeader = headers[0];
        const fillWidth = Number(fillHeader.dataset.columnWidth || 0) + updatesWidth - syncedWidth;
        fillHeader.dataset.columnWidth = String(fillWidth);
        fillHeader.style.width = `${fillWidth}px`;
        syncedWidth = updatesWidth;
      }
      if (syncedWidth > 0) table.style.width = `${Math.max(syncedWidth, minimumTableWidth)}px`;
      fitTableColumns(headers, savedWidths, minimumTableWidth);
      // These style changes are already synchronized.
      headerObserver?.takeRecords();
    };

    const finishResize = () => {
      if (!resizingHeader) return;
      setResizingColumn(resizingHeader, false);
      resizingHeader = null;
      resizeFillHeader = null;
      resizeFillStartWidth = 0;
      syncColumnWidths();
    };

    const updateResizeGuide = (header) => {
      const left = header.getBoundingClientRect().right - table.getBoundingClientRect().left - table.clientLeft;
      table.style.setProperty('--column-resize-guide-left', `${left}px`);
    };

    const setResizingColumn = (header, isResizing) => {
      const columnIndex = getVisibleHeaders().indexOf(header);
      if (columnIndex < 0) return;

      if (isResizing) updateResizeGuide(header);
      else table.style.removeProperty('--column-resize-guide-left');

      [...table.rows].forEach((row) => {
        if (row.parentElement?.tagName === 'TFOOT') return;
        row.cells[columnIndex]?.classList.toggle('column-resizing', isResizing);
      });
    };

    const reset = () => {
      finishResize();
      clearSavedTableColumnWidths(table);
      manuallyResizedHeaders.clear();
      lastResizedColumnKey = null;
      previousMinimumTableWidth = 0;
      table.classList.remove('resizable-columns');
      table.style.removeProperty('width');
      table.querySelectorAll('thead th').forEach((header) => {
        header.style.removeProperty('width');
        delete header.dataset.columnWidth;
        delete header.dataset.defaultColumnWidth;
        header.classList.remove('column-resize-target', 'column-resizing');
      });
      table.querySelectorAll('td.column-resizing').forEach((cell) => {
        cell.classList.remove('column-resizing');
      });
      syncColumnWidths();
      table.classList.add('resizable-columns');
    };

    const resetColumnWidth = (header) => {
      const defaultWidth = Number(header.dataset.defaultColumnWidth);
      if (!Number.isFinite(defaultWidth) || defaultWidth <= 0) return;

      manuallyResizedHeaders.delete(header);
      setColumnWidth(header, defaultWidth);
      if (lastResizedColumnKey === getColumnKey(header)) lastResizedColumnKey = null;
      clearSavedTableColumnWidths(table, header);
      fillToRequiredWidth(getVisibleHeaders(), getRequiredTableWidth(), header);
    };

    table.addEventListener('pointermove', (event) => {
      if (resizingHeader) {
        if (Math.abs(event.clientX - startX) > 3) resizeMoved = true;
        if (!resizeMoved) return;
        const width = Math.round(Math.max(TABLE_COLUMN_MIN_WIDTH, startWidth + event.clientX - startX));
        setColumnWidth(resizingHeader, width);

        // Recompute from the original recipient width each move; a reverse
        // drag must release any surplus previously assigned to that column.
        if (resizeFillHeader) setColumnWidth(resizeFillHeader, resizeFillStartWidth);
        fillToRequiredWidth(getVisibleHeaders(), getRequiredTableWidth(), resizingHeader, resizeFillHeader);

        updateResizeGuide(resizingHeader);
        return;
      }

      const header = event.target.closest('th');
      table.querySelectorAll('.column-resize-target').forEach((target) => {
        target.classList.remove('column-resize-target');
      });
      if (!header || !table.tHead?.contains(header)) return;

      const bounds = header.getBoundingClientRect();
      if (event.clientX >= bounds.right - getResizeEdgeWidth(event)) {
        header.classList.add('column-resize-target');
      }
    });

    table.addEventListener('pointerleave', () => {
      if (resizingHeader) return;
      table.querySelectorAll('.column-resize-target').forEach((header) => {
        header.classList.remove('column-resize-target');
      });
    });

    table.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;

      const header = event.target.closest('th');
      if (!header || !table.tHead?.contains(header)) return;

      let bounds = header.getBoundingClientRect();
      if (event.clientX < bounds.right - getResizeEdgeWidth(event)) return;

      const headers = getVisibleHeaders();
      const storedWidth = headers.reduce((width, visibleHeader) => {
        return width + Number(visibleHeader.dataset.columnWidth || 0);
      }, 0);
      if (!hasCustomWidths(readSavedTableColumnWidths(table)) && storedWidth < getMinimumTableWidth()) {
        rebaseColumnWidths(headers, !defaultsAreFinalized);
        defaultsAreFinalized = true;
        bounds = header.getBoundingClientRect();
      }

      event.preventDefault();
      resizingHeader = header;
      startX = event.clientX;
      startWidth = bounds.width;
      resizeFillHeader = headers.length > 1 ? getFillHeader(headers, header) : null;
      resizeFillStartWidth = resizeFillHeader ? columnWidth(resizeFillHeader) : 0;

      resizeMoved = false;
      setResizingColumn(header, true);
      header.setPointerCapture(event.pointerId);
    });

    table.addEventListener('pointerup', (event) => {
      const header = resizingHeader;
      if (header) {
        suppressSortClick = true;
        setTimeout(() => { suppressSortClick = false; }, 0);
      }
      if (!header) {
        finishResize();
        return;
      }

      if (resizeMoved) {
        manuallyResizedHeaders.add(header);
        lastResizedColumnKey = getColumnKey(header);
        saveTableColumnWidths(table, header);
        finishResize();
        lastTouchResizeTap = null;
        return;
      }

      finishResize();
      if (event.pointerType !== 'touch') return;

      const now = event.timeStamp;
      const isDoubleTap = lastTouchResizeTap?.header === header && now - lastTouchResizeTap.time < 350;
      lastTouchResizeTap = { header, time: now };
      if (isDoubleTap) {
        resetColumnWidth(header);
        lastTouchResizeTap = null;
      }
    });
    table.addEventListener('pointercancel', () => {
      const header = resizingHeader;
      const changed = Boolean(header && resizeMoved);
      if (changed) {
        manuallyResizedHeaders.add(header);
        lastResizedColumnKey = getColumnKey(header);
        saveTableColumnWidths(table, header);
      }
      finishResize();
    });
    table.addEventListener('lostpointercapture', () => {
      const header = resizingHeader;
      const changed = Boolean(header && resizeMoved);
      if (changed) {
        manuallyResizedHeaders.add(header);
        lastResizedColumnKey = getColumnKey(header);
        saveTableColumnWidths(table, header);
      }
      finishResize();
    });
    table.addEventListener('tableviewchange', () => {
      finishResize();
      syncColumnWidths();
    });

    // Sorttable listens on each header; resize gestures must not sort rows.
    table.addEventListener('click', (event) => {
      const header = event.target.closest('th');
      if (!header || !table.tHead?.contains(header)) return;
      if (suppressSortClick || (event.detail > 0 && event.clientX >= header.getBoundingClientRect().right - getResizeEdgeWidth(event))) {
        event.stopImmediatePropagation();
      }
    }, true);

    table.addEventListener('dblclick', (event) => {
      const header = event.target.closest('th');
      if (!header || !table.tHead?.contains(header)) return;

      const bounds = header.getBoundingClientRect();
      if (event.clientX < bounds.right - getResizeEdgeWidth(event)) return;

      event.preventDefault();
      resetColumnWidth(header);
    });

    table.dataset.resizableColumns = 'true';
    syncColumnWidths();
    table.classList.add('resizable-columns');
    resizableTableControllers.set(table, { reset });

    window.requestAnimationFrame(() => {
      if (table.classList.contains('table-cards')) return;
      const headers = getVisibleHeaders();
      const storedWidth = headers.reduce((width, header) => {
        return width + Number(header.dataset.columnWidth || 0);
      }, 0);
      if (!hasCustomWidths(readSavedTableColumnWidths(table)) && storedWidth < getMinimumTableWidth()) rebaseColumnWidths(headers, true);
      defaultsAreFinalized = true;
    });

    headerObserver = new MutationObserver(() => {
      window.requestAnimationFrame(syncColumnWidths);
    });
    headerObserver.observe(table.tHead, {
      attributes: true,
      attributeFilter: ['style'],
      childList: true,
      subtree: true
    });
    const sizeObserver = new ResizeObserver(() => {
      window.requestAnimationFrame(syncColumnWidths);
    });
    sizeObserver.observe(table.parentElement);
  });
}

document.addEventListener('DOMContentLoaded', () => window.requestAnimationFrame(setupResizableTables));
