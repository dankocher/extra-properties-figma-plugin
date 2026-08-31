import { Fragment, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  DEFAULT_BEVEL_SPREAD_ANGLE,
  DEFAULT_INNER_CORNER_GUIDES_OUTWARD,
  DEFAULT_ONLY_RIGHT_ANGLE_BEVEL,
  MAX_BEVEL_SPREAD_ANGLE,
  MIN_BEVEL_SPREAD_ANGLE,
  makeId,
  normalizeHex,
  type BorderDefinition,
  type Preset,
  type PluginToUiMessage,
  type UiSelection,
} from './shared';
import './ui.css';

const defaultSelection: UiSelection = {
  label: 'Select a layer',
  compatible: false,
  reason: 'Select a rectangle or frame to get started.',
  managed: false,
};

function newBorder(): BorderDefinition {
  return {
    id: makeId(),
    align: 'OUTSIDE',
    weight: 1,
    color: { hex: '#000000', opacity: 100 },
  };
}

function post(message: unknown): void {
  parent.postMessage({ pluginMessage: message }, '*');
}

function App() {
  const [selection, setSelection] = useState<UiSelection>(defaultSelection);
  const [bevelSize, setBevelSize] = useState(8);
  const [innerCornerBevelSize, setInnerCornerBevelSize] = useState(8);
  const [onlyRightAngleBevel, setOnlyRightAngleBevel] = useState(DEFAULT_ONLY_RIGHT_ANGLE_BEVEL);
  const [bevelSpreadAngle, setBevelSpreadAngle] = useState(DEFAULT_BEVEL_SPREAD_ANGLE);
  const [innerCornerSpreadAngle, setInnerCornerSpreadAngle] = useState(DEFAULT_BEVEL_SPREAD_ANGLE);
  const [innerCornerGuidesOutward, setInnerCornerGuidesOutward] = useState(DEFAULT_INNER_CORNER_GUIDES_OUTWARD);
  const [bevelEnabled, setBevelEnabled] = useState(true);
  const [bordersEnabled, setBordersEnabled] = useState(true);
  const [borders, setBorders] = useState<BorderDefinition[]>([]);
  const [presets, setPresets] = useState<Preset[]>([]);
  const [presetName, setPresetName] = useState('');
  const [notice, setNotice] = useState<{ message: string; tone: 'success' | 'error' | 'info' } | null>(null);

  useEffect(() => {
    const listener = (event: MessageEvent<{ pluginMessage?: PluginToUiMessage }>) => {
      const message = event.data.pluginMessage;
      if (!message) return;
      if (message.type === 'selection') {
        setSelection(message.payload);
        if (message.payload.profile) {
          setBevelEnabled(message.payload.profile.bevelEnabled);
          setBordersEnabled(message.payload.profile.bordersEnabled);
          setBevelSize(message.payload.profile.bevelSize);
          setInnerCornerBevelSize(message.payload.profile.innerCornerBevelSize);
          setOnlyRightAngleBevel(message.payload.profile.onlyRightAngleBevel);
          setBevelSpreadAngle(message.payload.profile.bevelSpreadAngle);
          setInnerCornerSpreadAngle(message.payload.profile.innerCornerSpreadAngle);
          setInnerCornerGuidesOutward(message.payload.profile.innerCornerGuidesOutward);
          setBorders(message.payload.profile.borders);
        } else if (!message.payload.compatible) {
          setBorders([]);
        }
      }
      if (message.type === 'notice') setNotice({ message: message.message, tone: message.tone });
      if (message.type === 'presets') setPresets(message.presets);
    };
    window.addEventListener('message', listener);
    post({ type: 'ready' });
    return () => window.removeEventListener('message', listener);
  }, []);

  const valid = useMemo(() => {
    if (!selection.compatible || (!bevelEnabled && !bordersEnabled)) return false;
    if (bevelEnabled && (!Number.isFinite(bevelSize) || bevelSize < 0)) return false;
    if (bevelEnabled && (!Number.isFinite(innerCornerBevelSize) || innerCornerBevelSize < 0)) return false;
    const hasCornerBevel = bevelSize > 0 || innerCornerBevelSize > 0;
    if (bevelEnabled && bordersEnabled && hasCornerBevel && borders.length > 0 && (!Number.isFinite(bevelSpreadAngle) || bevelSpreadAngle < MIN_BEVEL_SPREAD_ANGLE || bevelSpreadAngle > MAX_BEVEL_SPREAD_ANGLE)) return false;
    if (bevelEnabled && bordersEnabled && hasCornerBevel && borders.length > 0 && (!Number.isFinite(innerCornerSpreadAngle) || innerCornerSpreadAngle < MIN_BEVEL_SPREAD_ANGLE || innerCornerSpreadAngle > MAX_BEVEL_SPREAD_ANGLE)) return false;
    return !bordersEnabled || borders.every((border) => border.weight > 0 && Boolean(normalizeHex(border.color.hex)) && border.color.opacity >= 0 && border.color.opacity <= 100);
  }, [bevelEnabled, bevelSpreadAngle, bordersEnabled, bevelSize, borders, innerCornerBevelSize, innerCornerSpreadAngle, selection.compatible]);

  function updateBorder(id: string, patch: Partial<BorderDefinition>): void {
    setBorders((current) => current.map((border) => border.id === id ? { ...border, ...patch } : border));
  }

  function updateColor(id: string, patch: Partial<BorderDefinition['color']>): void {
    setBorders((current) => current.map((border) => border.id === id ? { ...border, color: { ...border.color, ...patch } } : border));
  }

  function moveBorder(index: number, direction: -1 | 1): void {
    setBorders((current) => {
      const nextIndex = index + direction;
      if (nextIndex < 0 || nextIndex >= current.length) return current;
      const next = [...current];
      [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
      return next;
    });
  }

  function insertBorder(index: number): void {
    setBorders((current) => [...current.slice(0, index), newBorder(), ...current.slice(index)]);
  }

  return (
    <main>
      <header>
        <div>
          <p className="eyebrow">EXTRA PROPERTIES</p>
          <h1>Bevels &amp; borders</h1>
        </div>
        <button className="icon-button" title="Close plugin" onClick={() => post({ type: 'close' })}>×</button>
      </header>

      <section className={`selection ${selection.compatible ? 'selection--ok' : ''}`}>
        <span className="selection-dot" />
        <div>
          <strong>{selection.label}</strong>
          <p>{selection.compatible ? (selection.managed ? 'Existing settings loaded.' : 'Ready to configure.') : selection.reason}</p>
        </div>
      </section>

      <section className="panel-section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">SHAPE</p>
            <h2>Bevel</h2>
          </div>
          <label className="toggle"><input type="checkbox" checked={bevelEnabled} disabled={!selection.compatible} onChange={(event) => setBevelEnabled(event.target.checked)} /><span /></label>
        </div>
        <div className="bevel-controls">
          <input aria-label="Bevel slider" className="bevel-slider" type="range" min="0" max="100" step="1" value={Math.min(100, Math.max(0, bevelSize || 0))} disabled={!selection.compatible || !bevelEnabled} onChange={(event) => setBevelSize(Number(event.target.value))} />
          <label className="compact-field">
            <input
              aria-label="Bevel size in pixels"
              type="number"
              min="0"
              step="1"
              value={Number.isFinite(bevelSize) ? bevelSize : ''}
              onChange={(event) => setBevelSize(Number(event.target.value))}
              disabled={!selection.compatible || !bevelEnabled}
            />
            <span>px</span>
          </label>
        </div>
        <p className="hint">Outer corner bevel. Works independently from Borders.</p>
        <div className="inner-bevel-controls">
          <div className="progress-angle__heading">
            <span>Inner corner bevel</span>
            <strong>{Number.isFinite(innerCornerBevelSize) ? innerCornerBevelSize : '—'}px</strong>
          </div>
          <div className="bevel-controls">
            <input aria-label="Inner corner bevel slider" className="bevel-slider" type="range" min="0" max="100" step="1" value={Math.min(100, Math.max(0, innerCornerBevelSize || 0))} disabled={!selection.compatible || !bevelEnabled} onChange={(event) => setInnerCornerBevelSize(Number(event.target.value))} />
            <label className="compact-field">
              <input aria-label="Inner corner bevel size in pixels" type="number" min="0" step="1" value={Number.isFinite(innerCornerBevelSize) ? innerCornerBevelSize : ''} onChange={(event) => setInnerCornerBevelSize(Number(event.target.value))} disabled={!selection.compatible || !bevelEnabled} />
              <span>px</span>
            </label>
          </div>
          <label className="right-angle-toggle">
            <input type="checkbox" checked={onlyRightAngleBevel} disabled={!selection.compatible || !bevelEnabled} onChange={(event) => setOnlyRightAngleBevel(event.target.checked)} />
            <span>Only bevel 90° corners</span>
          </label>
        </div>
        <div className="progress-angle">
          <div className="progress-angle__heading">
            <span>Outer corner spread angle</span>
            <strong>{Number.isFinite(bevelSpreadAngle) ? bevelSpreadAngle : '—'}°</strong>
          </div>
          <div className="bevel-controls">
            <input
              aria-label="Bevel spread angle slider"
              className="bevel-slider"
              type="range"
              min={MIN_BEVEL_SPREAD_ANGLE}
              max={MAX_BEVEL_SPREAD_ANGLE}
              step="1"
              value={Math.min(MAX_BEVEL_SPREAD_ANGLE, Math.max(MIN_BEVEL_SPREAD_ANGLE, bevelSpreadAngle || DEFAULT_BEVEL_SPREAD_ANGLE))}
              disabled={!selection.compatible || !bevelEnabled || (bevelSize <= 0 && innerCornerBevelSize <= 0) || !bordersEnabled || borders.length === 0}
              onChange={(event) => setBevelSpreadAngle(Number(event.target.value))}
            />
            <label className="compact-field">
              <input
                aria-label="Bevel spread angle in degrees"
                type="number"
                min={MIN_BEVEL_SPREAD_ANGLE}
                max={MAX_BEVEL_SPREAD_ANGLE}
                step="1"
                value={Number.isFinite(bevelSpreadAngle) ? bevelSpreadAngle : ''}
                onChange={(event) => setBevelSpreadAngle(Number(event.target.value))}
                disabled={!selection.compatible || !bevelEnabled || (bevelSize <= 0 && innerCornerBevelSize <= 0) || !bordersEnabled || borders.length === 0}
              />
              <span>°</span>
            </label>
          </div>
          <p className="hint">The angle between the two guides that connect matching bevel corners. 90° keeps them perpendicular.</p>
          <div className="inner-corner-controls">
            <div className="progress-angle__heading">
              <span>Inner corner spread angle</span>
              <strong>{Number.isFinite(innerCornerSpreadAngle) ? innerCornerSpreadAngle : '—'}°</strong>
            </div>
            <div className="bevel-controls">
              <input
                aria-label="Inner corner spread angle slider"
                className="bevel-slider"
                type="range"
                min={MIN_BEVEL_SPREAD_ANGLE}
                max={MAX_BEVEL_SPREAD_ANGLE}
                step="1"
                value={Math.min(MAX_BEVEL_SPREAD_ANGLE, Math.max(MIN_BEVEL_SPREAD_ANGLE, innerCornerSpreadAngle || DEFAULT_BEVEL_SPREAD_ANGLE))}
                disabled={!selection.compatible || !bevelEnabled || (bevelSize <= 0 && innerCornerBevelSize <= 0) || !bordersEnabled || borders.length === 0}
                onChange={(event) => setInnerCornerSpreadAngle(Number(event.target.value))}
              />
              <label className="compact-field">
                <input
                  aria-label="Inner corner spread angle in degrees"
                  type="number"
                  min={MIN_BEVEL_SPREAD_ANGLE}
                  max={MAX_BEVEL_SPREAD_ANGLE}
                  step="1"
                  value={Number.isFinite(innerCornerSpreadAngle) ? innerCornerSpreadAngle : ''}
                  onChange={(event) => setInnerCornerSpreadAngle(Number(event.target.value))}
                  disabled={!selection.compatible || !bevelEnabled || (bevelSize <= 0 && innerCornerBevelSize <= 0) || !bordersEnabled || borders.length === 0}
                />
                <span>°</span>
              </label>
            </div>
            <label className="inner-corner-toggle">
              <input type="checkbox" checked={innerCornerGuidesOutward} disabled={!selection.compatible || !bevelEnabled || (bevelSize <= 0 && innerCornerBevelSize <= 0) || !bordersEnabled || borders.length === 0} onChange={(event) => setInnerCornerGuidesOutward(event.target.checked)} />
              <span>Open inner corner guides outward</span>
            </label>
          </div>
        </div>
      </section>

      <section className="panel-section presets-section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">REUSABLE STYLES</p>
            <h2>Presets</h2>
          </div>
          <span className="preset-count">{presets.length}</span>
        </div>
        <div className="preset-save">
          <input aria-label="Preset name" placeholder="Preset name" value={presetName} onChange={(event) => setPresetName(event.target.value)} />
          <button className="secondary" disabled={!valid || !presetName.trim()} onClick={() => { post({ type: 'savePreset', name: presetName, profile: { bevelEnabled, bordersEnabled, bevelSize, innerCornerBevelSize, onlyRightAngleBevel, bevelSpreadAngle, innerCornerSpreadAngle, innerCornerGuidesOutward, borders } }); setPresetName(''); }}>Save</button>
        </div>
        {presets.length === 0 ? <p className="preset-empty">Save the current Bevel and Borders settings to reuse them in this file.</p> : (
          <div className="preset-list">
            {presets.map((preset) => <div className="preset-row" key={preset.id}>
              <span title={preset.name}>{preset.name}</span>
              <div><button className="preset-apply" disabled={!selection.compatible} onClick={() => post({ type: 'applyPreset', id: preset.id })}>Apply</button><button className="preset-delete" title={`Delete ${preset.name}`} onClick={() => post({ type: 'deletePreset', id: preset.id })}>×</button></div>
            </div>)}
          </div>
        )}
      </section>

      <section className="panel-section borders-section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">APPEARANCE</p>
            <h2>Borders</h2>
          </div>
          <div className="heading-actions"><label className="toggle"><input type="checkbox" checked={bordersEnabled} disabled={!selection.compatible} onChange={(event) => setBordersEnabled(event.target.checked)} /><span /></label><button className="secondary" disabled={!selection.compatible || !bordersEnabled} onClick={() => setBorders((current) => [...current, newBorder()])}>+ Add</button></div>
        </div>

        {borders.length === 0 ? (
          <div className="empty-state">No extra borders. You can apply only the bevel.</div>
        ) : <div className="border-list">{borders.map((border, index) => {
          const color = normalizeHex(border.color.hex) ?? '#000000';
          return (
            <Fragment key={border.id}>
              <button className="border-insert" disabled={!selection.compatible || !bordersEnabled} onClick={() => insertBorder(index)}>Add border here</button>
              <article className="border-card">
                <div className="border-card__top">
                  <span>Border {index + 1}</span>
                  <div className="row-actions">
                    <button title="Move border up" disabled={!selection.compatible || !bordersEnabled || index === 0} onClick={() => moveBorder(index, -1)}>↑</button>
                    <button title="Move border down" disabled={!selection.compatible || !bordersEnabled || index === borders.length - 1} onClick={() => moveBorder(index, 1)}>↓</button>
                    <button title="Remove border" disabled={!selection.compatible || !bordersEnabled} onClick={() => setBorders((current) => current.filter((item) => item.id !== border.id))}>×</button>
                  </div>
                </div>
                <div className="field-grid">
                  <label>
                    <span>Alignment</span>
                    <select value={border.align} disabled={!selection.compatible || !bordersEnabled} onChange={(event) => updateBorder(border.id, { align: event.target.value as BorderDefinition['align'] })}>
                      <option value="OUTSIDE">Outside</option>
                      <option value="CENTER">Center</option>
                      <option value="INSIDE">Inside</option>
                    </select>
                  </label>
                  <label>
                    <span>Weight</span>
                    <div className="input-with-suffix"><input type="number" min="0.1" step="0.1" value={border.weight} disabled={!selection.compatible || !bordersEnabled} onChange={(event) => updateBorder(border.id, { weight: Number(event.target.value) })} /><em>px</em></div>
                  </label>
                  <label>
                    <span>Color</span>
                    <div className="color-control">
                      <input aria-label={`Color picker for border ${index + 1}`} type="color" value={color} disabled={!selection.compatible || !bordersEnabled} onChange={(event) => updateColor(border.id, { hex: event.target.value.toUpperCase() })} />
                      <input aria-label={`Hex value for border ${index + 1}`} value={border.color.hex} disabled={!selection.compatible || !bordersEnabled} spellCheck="false" onChange={(event) => updateColor(border.id, { hex: event.target.value })} onBlur={() => { const normalized = normalizeHex(border.color.hex); if (normalized) updateColor(border.id, { hex: normalized }); }} />
                    </div>
                  </label>
                  <label>
                    <span>Opacity</span>
                    <div className="input-with-suffix"><input type="number" min="0" max="100" step="1" value={border.color.opacity} disabled={!selection.compatible || !bordersEnabled} onChange={(event) => updateColor(border.id, { opacity: Number(event.target.value) })} /><em>%</em></div>
                  </label>
                </div>
              </article>
            </Fragment>
          );
        })}<button className="border-insert" disabled={!selection.compatible || !bordersEnabled} onClick={() => insertBorder(borders.length)}>Add border here</button></div>}
      </section>

      {notice && <p className={`notice notice--${notice.tone}`}>{notice.message}</p>}

      <footer>
        {selection.managed && <button className="danger" onClick={() => post({ type: 'restore' })}>Restore original</button>}
        <button className="primary" disabled={!valid} onClick={() => post({ type: 'apply', bevelEnabled, bordersEnabled, bevelSize, innerCornerBevelSize, onlyRightAngleBevel, bevelSpreadAngle, innerCornerSpreadAngle, innerCornerGuidesOutward, borders })}>{selection.managed ? 'Update' : 'Apply'}</button>
      </footer>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
