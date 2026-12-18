// Zoom and pan for the sankey diagram.
//
// A diagram offers it when its sankeyDiagrams entry in viewer-config.json has
// "zoom": true. The viewer then shows a toggle button next to the sankey export
// buttons. Zooming is off by default, so the mouse wheel keeps scrolling the
// page. With the toggle on, the mouse wheel (or a pinch) zooms and dragging pans;
// clicking a flow or node still works. Turning the toggle off shows the whole
// diagram again, and so does switching to another diagram. Turning it on shows
// a short hint on how to zoom and pan, in the bottom left of the screen.
//
// The zoom sets the viewBox of the sankey SVG and of its backdrop SVG, which
// UIlisteners.js also sets to fit the diagram to the screen width. Hooks:
//   drawSankey.js   calls SankeyZoom.onDiagramDrawn() after it built the SVGs
//   UIlisteners.js  calls SankeyZoom.reapply() after it fitted them to the screen
(function () {
  const INSTANCE = 'energyflows'
  const MAX_SCALE = 10
  const HINT_MS = 4000      // how long the hint stays, unless the user starts zooming
  const HINT_FADE_MS = 400

  let enabled = false
  let transform = d3.zoomIdentity
  let zoomBehavior = null
  let toggleButton = null
  let resetButton = null
  let hint = null
  let hintTimer = null

  const sankeySvg = () => document.getElementById(INSTANCE + '_sankeySVGPARENT')
  const backdropSvg = () => document.getElementById(INSTANCE + '_backdropSVG')
  const sankeyConfig = () => ((typeof sankeyConfigs !== 'undefined' && sankeyConfigs) || [])
    .find(c => c.sankeyInstanceID === INSTANCE)
  const container = () => {
    const config = sankeyConfig()
    return config ? document.getElementById(config.targetDIV) : null
  }

  function diagramAllowsZoom (diagramId = window.activeDiagramId) {
    const diagrams = (typeof viewerConfig !== 'undefined' && viewerConfig && viewerConfig.sankeyDiagrams) || []
    if (!diagramId) diagramId = (diagrams.find(d => d.default) || diagrams[0] || {}).id
    const diagram = diagrams.find(d => d.id === diagramId)
    return !!(diagram && diagram.zoom === true)
  }

  // Box of the sankey SVG in the container, in CSS px: the frame in which d3.zoom
  // measures the pointer, as it listens on the container.
  function svgBox () {
    const svg = sankeySvg()
    const cont = container()
    if (!svg || !cont) return null
    const r = svg.getBoundingClientRect()
    if (!(r.width > 0 && r.height > 0)) return null
    const c = cont.getBoundingClientRect()
    const x0 = r.left - c.left - cont.clientLeft
    const y0 = r.top - c.top - cont.clientTop
    return [[x0, y0], [x0 + r.width, y0 + r.height]]
  }

  // Show the part of the diagram the zoom transform asks for, by setting the
  // viewBox of both SVGs. A point at container position c without zoom is drawn
  // at k * c + t, so the viewBox starts at -(t + (k - 1) * o) / (k * s), where o
  // is the SVG's position in the container and s its screen px per diagram px.
  function apply () {
    const config = sankeyConfig()
    const box = svgBox()
    if (!config || !config.width || !config.height || !box) return
    const W = config.width
    const H = config.height
    const s = (box[1][0] - box[0][0]) / W
    const k = transform.k
    const vx = -(transform.x + (k - 1) * box[0][0]) / (k * s)
    const vy = -(transform.y + (k - 1) * box[0][1]) / (k * s)
    const viewBox = `${vx} ${vy} ${W / k} ${H / k}`
    ;[sankeySvg(), backdropSvg()].forEach(el => { if (el) el.setAttribute('viewBox', viewBox) })
  }

  function getZoomBehavior () {
    if (zoomBehavior) return zoomBehavior
    zoomBehavior = d3.zoom()
      .scaleExtent([1, MAX_SCALE])
      .extent(function () { return svgBox() || [[0, 0], [this.clientWidth, this.clientHeight]] })
      // A click that moves the mouse a few px is still a click on a flow or node
      .clickDistance(4)
      // Only gestures on the diagram itself, not on the popups in the container
      .filter(event => {
        const svg = sankeySvg()
        return !!svg && svg.contains(event.target) && (!event.ctrlKey || event.type === 'wheel') && !event.button
      })
      // The hint has done its job once the user zooms or pans
      .on('start', event => { if (event.sourceEvent) hideHint() })
      .on('zoom', event => {
        transform = event.transform
        apply()
        updateControls()
      })
    return zoomBehavior
  }

  function setEnabled (on) {
    const cont = container()
    on = !!on && !!cont && diagramAllowsZoom()
    enabled = on
    transform = d3.zoomIdentity
    if (cont) {
      const behavior = getZoomBehavior()
      if (on) {
        const box = svgBox()
        if (box) behavior.translateExtent(box)
        // Double-click stays free for the flows and nodes
        d3.select(cont).call(behavior).on('dblclick.zoom', null)
        behavior.transform(d3.select(cont), d3.zoomIdentity)
      } else {
        hideHint()
        // No listeners at all while off: the page scrolls as without zoom
        d3.select(cont).on('.zoom', null).property('__zoom', d3.zoomIdentity)
        apply()
      }
    }
    const svg = sankeySvg()
    if (svg) svg.style.cursor = on ? 'grab' : ''
    updateControls()
  }

  // drawSankey.js built new SVGs (another diagram): start from the whole diagram,
  // and drop zoom mode if this diagram does not offer it.
  function onDiagramDrawn () {
    if (enabled && diagramAllowsZoom()) {
      setEnabled(true)
    } else if (enabled) {
      setEnabled(false)
    } else {
      transform = d3.zoomIdentity
      updateControls()
    }
  }

  // UIlisteners.js reset the viewBox to fit the screen: show the zoomed part again.
  function reapply () {
    if (!enabled) return
    const box = svgBox()
    if (box && zoomBehavior) zoomBehavior.translateExtent(box)
    apply()
  }

  // ---------------------------------------------------------------------------
  // Controls, in front of the sankey export buttons
  // ---------------------------------------------------------------------------

  function styleButton (button) {
    Object.assign(button.style, {
      width: 'auto', flex: 'none', whiteSpace: 'nowrap', height: '26px', padding: '0 10px',
      fontSize: '11px', fontWeight: '400', fontFamily: 'Arial, sans-serif', backgroundColor: '#FFF',
      color: '#444', border: '1px solid #ccc', borderRadius: '4px', cursor: 'pointer',
      transition: 'background-color 0.2s', textAlign: 'center', lineHeight: '26px',
      textTransform: 'none', letterSpacing: 'normal'
    })
  }

  function createControls (parent) {
    toggleButton = document.createElement('button')
    toggleButton.id = 'sankeyZoomToggle'
    // Magnifying glass in front of the label; currentColor makes it white when on
    toggleButton.innerHTML =
      '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" ' +
      'stroke-linecap="round" aria-hidden="true" focusable="false" style="vertical-align:-2px;margin-right:5px">' +
      '<circle cx="10.5" cy="10.5" r="6.5"/><line x1="15.5" y1="15.5" x2="21" y2="21"/></svg>Zoomen'
    styleButton(toggleButton)
    // On and off show at once, without the hover fade of the other buttons
    toggleButton.style.transition = 'none'
    toggleButton.onclick = () => {
      setEnabled(!enabled)
      if (enabled) showHint()
    }

    resetButton = document.createElement('button')
    resetButton.id = 'sankeyZoomReset'
    resetButton.textContent = 'Hele diagram'
    resetButton.title = 'Zoom uit tot het hele diagram'
    styleButton(resetButton)
    resetButton.onmouseover = () => { resetButton.style.backgroundColor = '#e8e8e8' }
    resetButton.onmouseout = () => { resetButton.style.backgroundColor = '#FFF' }
    resetButton.onclick = () => {
      const cont = container()
      if (enabled && cont && zoomBehavior) zoomBehavior.transform(d3.select(cont), d3.zoomIdentity)
    }

    parent.prepend(resetButton)
    parent.prepend(toggleButton)
    updateControls()
  }

  function updateControls () {
    if (!toggleButton || !resetButton) return
    const available = diagramAllowsZoom()
    toggleButton.style.display = available ? '' : 'none'
    toggleButton.style.backgroundColor = enabled ? '#555' : '#FFF'
    toggleButton.style.color = enabled ? '#FFF' : '#444'
    toggleButton.setAttribute('aria-pressed', enabled ? 'true' : 'false')
    toggleButton.title = enabled
      ? 'Zet zoomen en verschuiven uit, zodat scrollen de pagina weer verschuift'
      : 'Zet zoomen en verschuiven aan: scroll in het diagram om te zoomen, sleep om te verschuiven'
    const zoomed = transform.k !== 1 || transform.x !== 0 || transform.y !== 0
    resetButton.style.display = available && enabled && zoomed ? '' : 'none'
  }

  // ---------------------------------------------------------------------------
  // Hint shown when zooming is turned on
  // ---------------------------------------------------------------------------

  // The hint stands in the bottom left of the screen, whatever part of the page is in view
  function showHint () {
    hideHint()
    const touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches
    hint = document.createElement('div')
    hint.id = 'sankeyZoomHint'
    hint.setAttribute('role', 'status')
    hint.textContent = touch
      ? 'Knijp in het diagram om in en uit te zoomen en sleep om te verschuiven. Tik nogmaals op Zoomen om de pagina weer te scrollen.'
      : 'Scroll in het diagram om in en uit te zoomen en sleep om te verschuiven. Klik nogmaals op Zoomen om de pagina weer te scrollen.'
    Object.assign(hint.style, {
      position: 'fixed', bottom: '20px', left: '20px', zIndex: '1000',
      width: '280px', maxWidth: 'calc(100vw - 40px)', boxSizing: 'border-box',
      padding: '10px 14px', borderRadius: '6px', backgroundColor: 'rgba(51, 51, 51, 0.92)',
      color: '#FFF', fontSize: '13px', lineHeight: '1.4', fontFamily: 'Arial, sans-serif', textAlign: 'left',
      boxShadow: '0 2px 8px rgba(0, 0, 0, 0.25)', pointerEvents: 'none', opacity: '1',
      transition: `opacity ${HINT_FADE_MS}ms ease`
    })
    document.body.appendChild(hint)
    const shown = hint
    hintTimer = setTimeout(() => {
      shown.style.opacity = '0'
      hintTimer = setTimeout(hideHint, HINT_FADE_MS)
    }, HINT_MS)
  }

  function hideHint () {
    clearTimeout(hintTimer)
    hintTimer = null
    if (hint) hint.remove()
    hint = null
  }

  // The export buttons are created once the sankey has loaded (exportData.js);
  // without them, the controls get a container of their own at the same place.
  function initControls (attempt = 0) {
    if (toggleButton) return
    const exportContainer = document.getElementById('sankeyExportButtonContainer')
    if (exportContainer) {
      createControls(exportContainer)
      return
    }
    if (attempt < 100) {
      setTimeout(() => initControls(attempt + 1), 200)
      return
    }
    const unitSelector = document.getElementById('unitSelector')
    if (!unitSelector) return
    const own = document.createElement('div')
    own.id = 'sankeyZoomControls'
    Object.assign(own.style, { position: 'absolute', top: '2px', right: '200px', zIndex: '10', display: 'flex', gap: '6px' })
    unitSelector.appendChild(own)
    createControls(own)
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => initControls())
  } else {
    initControls()
  }

  window.SankeyZoom = { onDiagramDrawn, reapply, setEnabled, isEnabled: () => enabled }
})()
