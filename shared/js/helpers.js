function wrap (text, width) {
  text.each(function () {
    var text = d3.select(this),
      words = text.text().split(/\s+/).reverse(),
      word,
      line = [],
      lineNumber = 0,
      lineHeight = 1.8, // ems
      y = text.attr('y'),
      dy = parseFloat(text.attr('dy'))
    if (isNaN(dy)) {dy = 0}
    var tspan = text.text(null).append('tspan').attr('x', 10).attr('y', y).attr('dy', dy + 'em')
    while (word = words.pop()) {
      line.push(word)
      tspan.text(line.join(' '))
      if (tspan.node().getComputedTextLength() > width) {
        line.pop()
        tspan.text(line.join(' '))
        line = [word]
        tspan = text.append('tspan').attr('x', 10).attr('y', 0).attr('dy', ++lineNumber * lineHeight + dy + 'em').text(word) // changed x from 0 to 20 TIJS
      }
    }
  })
}

function getTextWidth (text, fontSize, fontFamily, fontWeight) {
  // Create a temporary span element
  const span = document.createElement('span')
  // Set the span's font properties
  span.style.fontSize = fontSize
  span.style.fontFamily = fontFamily
  // Set the span's text content
  span.textContent = text
  // Add the span to the body to measure its width
  document.body.appendChild(span)
  // Get the width of the span
  const width = span.offsetWidth
  // Remove the span from the body
  document.body.removeChild(span)
  // Return the width
  return width
}

// ── Per-diagram section availability ──────────────────────────────────────
// A diagram in viewer-config.json's "sankeyDiagrams" can switch off sections
// whose content does not apply to it:
//   { "id": "ketens", "title": "Ketens", ..., "hasCarrierTreemaps": false, "hasTernaryMix": false }
// While that diagram is selected, the section keeps its heading and shows a
// short note instead of its content. Leaving a flag out (or true) keeps the
// section available. The viewer-level flags (viewer.hasCarrierTreemaps,
// viewer.hasTernaryMix) still hide a section altogether, for every diagram.

// False only if the diagram's sankeyDiagrams entry sets the flag to false.
function isSectionAvailableForDiagram (flag, diagramId) {
  const config = typeof viewerConfig !== 'undefined' ? viewerConfig : window.viewerConfig
  const diagram = ((config && config.sankeyDiagrams) || []).find(d => d.id === diagramId)
  return !(diagram && diagram[flag] === false)
}

// With a message: hides everything in the section but its heading, and shows
// the message below the heading. With null: undoes that.
function setSectionUnavailable (section, message) {
  const el = typeof section === 'string' ? document.getElementById(section) : section
  if (!el) return
  const HIDDEN = 'section-unavailable-hidden'
  let note = el.querySelector(':scope > .section-unavailable-message')

  if (!message) {
    el.querySelectorAll('.' + HIDDEN).forEach(node => node.classList.remove(HIDDEN))
    if (note) note.remove()
    return
  }

  if (!document.getElementById('section-unavailable-style')) {
    const style = document.createElement('style')
    style.id = 'section-unavailable-style'
    style.textContent = `.${HIDDEN} { display: none !important; }
      .section-unavailable-message { color: #888; font-size: 13px; padding: 16px 0 0; margin: 0; }`
    document.head.appendChild(style)
  }
  if (!note) {
    note = document.createElement('p')
    note.className = 'section-unavailable-message'
  }
  note.textContent = message

  // Keep the heading and the elements that contain it; hide their siblings.
  // Runs on every call, so content added since is hidden too.
  const heading = el.querySelector('h1, h2, h3, h4, h5, h6')
  let keep = heading
  let top = null
  while (keep && keep !== el) {
    for (const sibling of keep.parentElement.children) {
      if (sibling !== keep && sibling !== note) sibling.classList.add(HIDDEN)
    }
    top = keep
    keep = keep.parentElement
  }
  if (!heading) {
    for (const child of el.children) if (child !== note) child.classList.add(HIDDEN)
  }
  if (top) top.after(note)
  else el.prepend(note)
}
