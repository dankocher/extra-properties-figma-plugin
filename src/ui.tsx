import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  DEFAULT_BEVEL_SPREAD_ANGLE,
  DEFAULT_INNER_CORNER_GUIDES_OUTWARD,
  DEFAULT_ONLY_RIGHT_ANGLE_BEVEL,
  MAX_BEVEL_SPREAD_ANGLE,
  MIN_BEVEL_SPREAD_ANGLE,
  makeId,
  retainCornerSelection,
  cornerIdsByType,
  normalizeHex,
  type BorderDefinition,
  type CornerSetting,
  type Preset,
  type PluginToUiMessage,
  type ShapePreview,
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
  const [preview, setPreview] = useState<ShapePreview | null>(null);
  const [cornerSettings, setCornerSettings] = useState<CornerSetting[]>([]);
  const [selectedCornerId, setSelectedCornerId] = useState<string | null>(null);
  const [selectedCornerIds, setSelectedCornerIds] = useState<string[]>([]);

  const sourceIdRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    const listener = (event: MessageEvent<{ pluginMessage?: PluginToUiMessage }>) => {
      const message = event.data.pluginMessage;
      if (!message) return;
      if (message.type === 'selection') {
        const previousSource = sourceIdRef.current;
        sourceIdRef.current = message.payload.sourceId;
        setSelectedCornerIds((current) => retainCornerSelection(previousSource, message.payload, current));
        setSelectedCornerId((current) => retainCornerSelection(previousSource, message.payload, current ? [current] : [])[0] ?? null);
        setSelection(message.payload);
        setPreview(message.payload.preview ?? null);
        if (message.payload.profile) {
          setBevelEnabled(message.payload.profile.bevelEnabled);
          setBordersEnabled(message.payload.profile.bordersEnabled);
          setBevelSize(message.payload.profile.bevelSize);
          setInnerCornerBevelSize(message.payload.profile.innerCornerBevelSize);
          setOnlyRightAngleBevel(message.payload.profile.onlyRightAngleBevel);
          setBevelSpreadAngle(message.payload.profile.bevelSpreadAngle);
          setInnerCornerSpreadAngle(message.payload.profile.innerCornerSpreadAngle);
          setInnerCornerGuidesOutward(message.payload.profile.innerCornerGuidesOutward);
          setCornerSettings(message.payload.profile.cornerSettings);
          setBorders(message.payload.profile.borders);
        } else if (!message.payload.compatible) {
          setBorders([]);
          setCornerSettings([]);
          setSelectedCornerId(null);
          setSelectedCornerIds([]);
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
    if (cornerSettings.some((corner) => !Number.isFinite(corner.bevelSize) || corner.bevelSize < 0 || !Number.isFinite(corner.spreadAngle) || corner.spreadAngle < MIN_BEVEL_SPREAD_ANGLE || corner.spreadAngle > MAX_BEVEL_SPREAD_ANGLE)) return false;
    return !bordersEnabled || borders.every((border) => border.weight > 0 && Boolean(normalizeHex(border.color.hex)) && border.color.opacity >= 0 && border.color.opacity <= 100);
  }, [bevelEnabled, bevelSpreadAngle, bordersEnabled, bevelSize, borders, cornerSettings, innerCornerBevelSize, innerCornerSpreadAngle, selection.compatible]);

  const selectedCorners = preview?.corners.filter((corner) => selectedCornerIds.includes(corner.id)) ?? [];
  const selectedCorner = selectedCorners.find((corner) => corner.id === selectedCornerId) ?? selectedCorners[0] ?? null;
  const selectedCornerSettings = cornerSettings.filter((corner) => selectedCornerIds.includes(corner.id));
  const selectedCornerSetting = selectedCorner ? cornerSettings.find((corner) => corner.id === selectedCorner.id) ?? null : null;
  const selectedCornersEnabled = selectedCornerSettings.length > 0 && selectedCornerSettings.every((corner) => corner.enabled);
  const selectedBevelSize = selectedCornerSettings.every((corner) => corner.bevelSize === selectedCornerSettings[0]?.bevelSize) ? selectedCornerSettings[0]?.bevelSize ?? '' : '';
  const selectedSpreadAngle = selectedCornerSettings.every((corner) => corner.spreadAngle === selectedCornerSettings[0]?.spreadAngle) ? selectedCornerSettings[0]?.spreadAngle ?? '' : '';
  const selectedInnerCorners = selectedCorners.filter((corner) => corner.isConcave);
  const selectedInnerGuidesOutward = selectedInnerCorners.length > 0 && selectedInnerCorners.every((corner) => cornerSettings.find((setting) => setting.id === corner.id)?.guidesOutward);
  const previewPadding = preview ? Math.max(Math.max(preview.width, preview.height) * .16, 40) : 0;

  function updateSelectedCorners(patch: Partial<CornerSetting>): void {
    setCornerSettings((current) => current.map((corner) => selectedCornerIds.includes(corner.id) ? { ...corner, ...patch } : corner));
  }

  function updateSelectedInnerCorners(patch: Partial<CornerSetting>): void {
    const ids = new Set(selectedInnerCorners.map((corner) => corner.id));
    setCornerSettings((current) => current.map((corner) => ids.has(corner.id) ? { ...corner, ...patch } : corner));
  }

  function selectCorner(id: string, toggle: boolean): void {
    setSelectedCornerIds((current) => {
      const next = toggle ? (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]) : [id];
      setSelectedCornerId(next.includes(id) ? id : next[0] ?? null);
      return next;
    });
  }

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
        {preview ? <>
          <div className="preview-toolbar">
            <span>{selectedCornerIds.length} of {preview.corners.length} selected</span>
            <div className="corner-selection-actions">{(['all', 'inner', 'outer'] as const).map((type) => {
              const ids = cornerIdsByType(preview, type);
              return <button key={type} className="secondary" disabled={!selection.compatible || ids.length === 0} onClick={() => { setSelectedCornerIds(ids); setSelectedCornerId(ids[0] ?? null); }}>Select {type}</button>;
            })}</div>
          </div>
          <div className="corner-preview" aria-label="Corner preview">
            <svg viewBox={`${-previewPadding} ${-previewPadding} ${Math.max(preview.width, 1) + previewPadding * 2} ${Math.max(preview.height, 1) + previewPadding * 2}`} preserveAspectRatio="xMidYMid meet">
              {preview.contours.map((contour, index) => <path className="corner-preview__shape" key={index} d={`M ${contour.map((point) => `${point.x} ${point.y}`).join(' L ')} Z`} />)}
              {preview.corners.map((corner, index) => {
                const setting = cornerSettings.find((item) => item.id === corner.id);
                const selected = selectedCornerIds.includes(corner.id);
                const previewSize = Math.max(preview.width, preview.height);
                const offset = Math.max(previewSize * .14, 32);
                const markerRadius = Math.max(previewSize * .047, 11);
                const labelFontSize = Math.max(previewSize * .05, 15);
                const markerFontSize = Math.max(previewSize * .052, 15);
                const centerX = preview.width / 2; const centerY = preview.height / 2;
                const label = setting?.enabled === false ? 'Off' : `${setting?.bevelSize ?? 0}px/${setting?.spreadAngle ?? DEFAULT_BEVEL_SPREAD_ANGLE}°`;
                const labelToRight = corner.x <= centerX;
                const labelAbove = corner.y <= centerY;
                const labelX = corner.x + (labelToRight ? offset * .35 : -offset * .35);
                const labelY = corner.y + (labelAbove ? -offset * .72 : offset * .72);
                return <g key={corner.id} className={`corner-preview__corner ${selected ? 'is-selected' : ''} ${setting?.enabled === false ? 'is-disabled' : ''}`} onClick={(event) => selectCorner(corner.id, event.shiftKey)}>
                  <circle cx={corner.x} cy={corner.y} r={markerRadius} />
                  <text className="corner-preview__number" x={corner.x} y={corner.y} fontSize={markerFontSize}>{index + 1}</text>
                  <text className="corner-preview__params" x={labelX} y={labelY} textAnchor={labelToRight ? 'start' : 'end'} fontSize={labelFontSize}>
                    {label}
                  </text>
                </g>;
              })}
            </svg>
          </div>
          <p className="hint">Click one corner to select it. Shift + click adds or removes individual corners. Disabled corners remain square.</p>
          {selectedCorner && selectedCornerSetting && <div className="corner-editor">
            <div className="corner-editor__heading"><strong>{selectedCorners.length === 1 ? `Corner ${preview.corners.findIndex((corner) => corner.id === selectedCorner.id) + 1}` : `${selectedCorners.length} corners selected`}</strong><span>{selectedCorners.length === 1 ? (selectedCorner.isConcave ? 'Inner corner' : 'Outer corner') : 'Batch edit'}</span></div>
            <label className="corner-enabled"><input type="checkbox" checked={selectedCornersEnabled} disabled={!selection.compatible || !bevelEnabled} onChange={(event) => updateSelectedCorners({ enabled: event.target.checked })} /><span>Apply bevel to selected corners</span></label>
            <div className="corner-fields">
              <label><span>Bevel size</span><div className="input-with-suffix"><input aria-label="Selected corner bevel size" type="number" min="0" step="1" value={selectedBevelSize} placeholder="Mixed" disabled={!selection.compatible || !bevelEnabled || !selectedCornersEnabled} onChange={(event) => updateSelectedCorners({ bevelSize: Number(event.target.value) })} /><em>px</em></div></label>
              <label><span>Spread angle</span><div className="input-with-suffix"><input aria-label="Selected corner spread angle" type="number" min={MIN_BEVEL_SPREAD_ANGLE} max={MAX_BEVEL_SPREAD_ANGLE} step="1" value={selectedSpreadAngle} placeholder="Mixed" disabled={!selection.compatible || !bevelEnabled || !selectedCornersEnabled} onChange={(event) => updateSelectedCorners({ spreadAngle: Number(event.target.value) })} /><em>°</em></div></label>
            </div>
            {selectedInnerCorners.length > 0 && <label className="corner-enabled"><input type="checkbox" checked={selectedInnerGuidesOutward} disabled={!selection.compatible || !bevelEnabled || !selectedCornersEnabled} onChange={(event) => updateSelectedInnerCorners({ guidesOutward: event.target.checked })} /><span>Open selected inner guides outward</span></label>}
          </div>}
        </> : <div className="empty-state">Corner controls require a closed shape made only of straight segments. Borders still work on circles and curved vectors.</div>}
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
          <button className="secondary" disabled={!valid || !presetName.trim()} onClick={() => { post({ type: 'savePreset', name: presetName, profile: { bevelEnabled, bordersEnabled, bevelSize, innerCornerBevelSize, onlyRightAngleBevel, bevelSpreadAngle, innerCornerSpreadAngle, innerCornerGuidesOutward, cornerSettings, borders } }); setPresetName(''); }}>Save</button>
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
        <button className="primary" disabled={!valid} onClick={() => post({ type: 'apply', bevelEnabled, bordersEnabled, bevelSize, innerCornerBevelSize, onlyRightAngleBevel, bevelSpreadAngle, innerCornerSpreadAngle, innerCornerGuidesOutward, cornerSettings, borders })}>{selection.managed ? 'Update' : 'Apply'}</button>
      </footer>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
