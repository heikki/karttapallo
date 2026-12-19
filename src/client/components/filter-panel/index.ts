import { SignalWatcher } from '@lit-labs/signals';
import { css, html, LitElement, nothing } from 'lit';
import { customElement, query, state as litState } from 'lit/decorators.js';

import * as actions from '@/common/actions';
import * as data from '@/common/data';
import * as edits from '@/common/edits';
import { HAS_MML } from '@/common/features';
import * as interactionMode from '@/common/interaction-mode';
import { toggleHelp } from '@/common/panels';
import selection from '@/common/selection';
import { resetUrl } from '@/common/url-state';
import { GPS_COLORS, isVideo } from '@/common/utils';
import { viewState } from '@/common/view-state';

import './album-controls';
import '../search-field';

import { isLightboxOpen } from '../photo-lightbox';
import type { SearchField } from '../search-field';
import { renderFilterBtns, renderSelect, renderStyleBtns } from './helpers';
import { styles } from './styles';

const panelStyles = css`
  :host {
    position: absolute;
    top: 10px;
    right: 10px;
    z-index: 1000;
    width: 220px;
  }
`;

function onYearChange(e: Event) {
  if (e.target instanceof HTMLSelectElement) data.setYear(e.target.value);
}

function onAlbumChange(e: Event) {
  if (!(e.target instanceof HTMLSelectElement)) return;
  data.setAlbum(e.target.value);
  selection.enterAlbum();
}

function onCameraChange(e: Event) {
  if (e.target instanceof HTMLSelectElement) data.setCamera(e.target.value);
}

/**
 * Tells a single click from a double click on one button group. A click waits
 * 250ms before it acts, and a double click inside that wait cancels it.
 */
class ClickOrDouble {
  private _timer: ReturnType<typeof setTimeout> | null = null;

  click(action: () => void) {
    if (this._timer !== null) return;
    this._timer = setTimeout(() => {
      this._timer = null;
      action();
    }, 250);
  }

  doubleClick(action: () => void) {
    this.cancel();
    action();
  }

  cancel() {
    if (this._timer === null) return;
    clearTimeout(this._timer);
    this._timer = null;
  }
}

@customElement('filter-panel')
export class FilterPanel extends SignalWatcher(LitElement) {
  @litState() private _collapsed = false;
  @query('search-field') private readonly _searchField?: SearchField;

  // A single click toggles a value, a double click solos it.
  private readonly _gpsClicks = new ClickOrDouble();
  private readonly _mediaClicks = new ClickOrDouble();

  static override styles = [styles, panelStyles];

  // Cmd+F focuses search, expanding the panel first — the field isn't rendered
  // while collapsed. Capture phase and preventDefault keep the webview's own
  // find bar from opening over the app.
  private readonly _onKeydown = (e: KeyboardEvent) => {
    if (e.key !== 'f' || !(e.metaKey || e.ctrlKey) || e.altKey) return;
    // Claimed even when declined, so the webview's own find-in-page stays out
    // of it either way.
    e.preventDefault();
    // The search box sits behind the lightbox. Focusing it there would send
    // every keystroke to something the user cannot see — including the Escape
    // that would have closed the lightbox.
    if (isLightboxOpen()) return;
    this._collapsed = false;
    void this.updateComplete.then(() => {
      this._searchField?.focusInput();
    });
  };

  override connectedCallback() {
    super.connectedCallback();
    document.addEventListener('keydown', this._onKeydown, true);
  }

  override disconnectedCallback() {
    document.removeEventListener('keydown', this._onKeydown, true);
    this._cancelClickTimers();
    super.disconnectedCallback();
  }

  private _cancelClickTimers() {
    this._gpsClicks.cancel();
    this._mediaClicks.cancel();
  }

  // A toggle click is still sitting in its 250ms timer when Reset lands on top
  // of it. Left alone, that timer fires afterwards and re-filters the map the
  // user just cleared, so Reset drops the pending click as well.
  private _onReset() {
    this._cancelClickTimers();
    interactionMode.exit();
    viewState.mapStyle.set('satellite');
    viewState.routeVisible.set(false);
    data.resetFilters();
    selection.selectNewest();
    resetUrl();
    actions.fitToPhotos(true);
  }

  private static _renderStats() {
    const filtered = data.filteredPhotos.get();
    if (filtered.length === 0) return 'No results';
    const pc = filtered.filter((p) => !isVideo(p)).length;
    const vc = filtered.filter((p) => isVideo(p)).length;
    if (pc > 0 && vc > 0) return `${pc} photos, ${vc} videos`;
    return vc > 0 ? `${vc} videos` : `${pc} photos`;
  }

  override render() {
    const f = data.filters.get();
    const years = data.yearOptions.get();
    const albumOpts = data.albumOptions.get();
    const cameraOpts = data.cameraOptions.get();
    const editCount = edits.editCount.get();
    const isSaving = edits.saving.get();
    return html`
      <div class="wrapper">
        <div
          class="panel-header"
          @click=${() => {
            this._collapsed = !this._collapsed;
          }}
        >
          <h2>Karttapallo</h2>
          <button
            class="help-btn"
            aria-label="Help"
            @click=${(e: Event) => {
              // The header it sits in collapses the panel on click.
              e.stopPropagation();
              toggleHelp();
            }}
          >
            ?
          </button>
          <p role="status" aria-label="Photo stats">
            ${FilterPanel._renderStats()}
          </p>
        </div>
        ${
          this._collapsed
            ? nothing
            : html`
                <div class="panel-body">
                  <search-field></search-field>
                  ${renderSelect('Year', years, f.year, onYearChange)}
                  ${renderSelect('Album', albumOpts, f.album, onAlbumChange)}
                  ${renderSelect('Camera', cameraOpts, f.camera, onCameraChange)}
                  <label>Media</label>
                  ${renderFilterBtns(
                    f.media,
                    [
                      { value: 'photo', label: 'Photos' },
                      { value: 'video', label: 'Videos' }
                    ],
                    (v) => {
                      this._mediaClicks.click(() => {
                        data.toggleMedia(v);
                      });
                    },
                    (v) => {
                      this._mediaClicks.doubleClick(() => {
                        data.soloMedia(v);
                      });
                    }
                  )}
                  <label>Location</label>
                  ${renderFilterBtns(
                    f.gps,
                    [
                      {
                        value: 'exif',
                        label: 'Exif',
                        color: GPS_COLORS.exif
                      },
                      {
                        value: 'inferred',
                        label: 'Inferred',
                        color: GPS_COLORS.inferred
                      },
                      {
                        value: 'user',
                        label: 'User',
                        color: GPS_COLORS.user
                      },
                      {
                        value: 'none',
                        label: 'None',
                        color: GPS_COLORS.none
                      }
                    ],
                    (v) => {
                      this._gpsClicks.click(() => {
                        data.toggleGps(v);
                      });
                    },
                    (v) => {
                      this._gpsClicks.doubleClick(() => {
                        data.soloGps(v);
                      });
                    }
                  )}
                  <label>Map</label>
                  ${renderStyleBtns(
                    [
                      { style: 'satellite', label: 'Aerial' },
                      { style: 'topo', label: 'Topo' },
                      ...(HAS_MML
                        ? [
                            { style: 'mml_maastokartta', label: 'Maasto' },
                            { style: 'mml_ortokuva', label: 'Orto' }
                          ]
                        : [])
                    ],
                    viewState.mapStyle.get(),
                    (s) => {
                      viewState.mapStyle.set(s);
                    }
                  )}
                  <div class="view-buttons">
                    <button
                      class="view-btn"
                      @click=${() => {
                        actions.fitToPhotos(true);
                      }}
                    >
                      Fit
                    </button>
                    <button
                      class="view-btn"
                      @click=${() => {
                        this._onReset();
                      }}
                    >
                      Reset
                    </button>
                    <button
                      class="view-btn ${
                        interactionMode.current.get() === 'measure'
                          ? 'active'
                          : ''
                      }"
                      @click=${() => {
                        interactionMode.toggle('measure');
                      }}
                    >
                      Measure
                    </button>
                  </div>
                  <album-controls .album=${f.album}></album-controls>
                  <div class="view-buttons">
                    <button
                      class="view-btn quiet"
                      @click=${() => {
                        actions.openExternalMap('apple');
                      }}
                    >
                      Apple Maps
                    </button>
                    <button
                      class="view-btn quiet"
                      @click=${() => {
                        actions.openExternalMap('google');
                      }}
                    >
                      Google Maps
                    </button>
                  </div>
                  ${
                    editCount > 0
                      ? html` <div
                          class="edit-section"
                          role="region"
                          aria-label="Pending edits"
                        >
                          <span class="count" aria-label="Pending edit count"
                            >${editCount}</span
                          >
                          pending edits
                          <div class="edit-buttons">
                            <button
                              ?disabled=${isSaving}
                              @click=${() => {
                                actions.saveEdits();
                              }}
                            >
                              ${isSaving ? 'Saving...' : 'Save to Photos'}
                            </button>
                            <button
                              class="secondary"
                              @click=${() => {
                                edits.clear();
                              }}
                            >
                              Discard
                            </button>
                          </div>
                        </div>`
                      : nothing
                  }
                </div>
              `
        }
      </div>
    `;
  }
}
