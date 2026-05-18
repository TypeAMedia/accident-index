const mapContainer = document.getElementById("map")
const mapWrapper = document.querySelector(".map-wrapper")
const tableContainer = document.getElementById("table-container")
const regionSelect = document.getElementById("region-select")
const mapTooltip = document.getElementById("map-tooltip")
const legendScale = document.getElementById("legend-scale")
const zoomInBtn = document.getElementById("zoom-in-btn")
const zoomOutBtn = document.getElementById("zoom-out-btn")
let administrativeGeoJson = null
let rankingsRows = null
let resizeFrame = null
let selectedRegion = "all"
let choicesInstance = null
let sortState = { key: "OVERALL RANK", direction: "asc" }
let zoomButtonsBound = false
let activeSvg = null
let activeZoomBehavior = null
const initialMapScale = 1.10

const accidentColors = [
  "#A41336",
  "#B11F33",
  "#B7292F",
  "#BE322B",
  "#C43C27",
  "#CB4523",
  "#D14F1F",
  "#D8581B",
  "#DE6217",
  "#E56B13",
  "#EB750F",
  "#F27E0B",
  "#F88807"
]

function normalizeName(value) {
  return (value || "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\w\s]/g, " ")
    .replace(/\b(city of|borough of|district of|county of)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function buildRowsByCity(rows) {
  return new Map(rows.map((row) => [normalizeName(row.CITY), row]))
}

function getFilteredRows(rows) {
  if (selectedRegion === "all") {
    return rows
  }
  return rows.filter((row) => row.REGION === selectedRegion)
}

function createMapColorScale(rows) {
  const ranks = rows
    .map((row) => Number(row["OVERALL RANK"]))
    .filter((value) => Number.isFinite(value))
  return d3.scaleQuantize().domain(d3.extent(ranks)).range(accidentColors)
}

function renderLegend() {
  if (!legendScale) {
    return
  }

  legendScale.replaceChildren()
  accidentColors.forEach((color) => {
    const segment = document.createElement("div")
    segment.className = "legend-segment"
    segment.style.backgroundColor = color
    legendScale.appendChild(segment)
  })
}

function setTooltipPosition(event) {
  const wrapperRect = mapWrapper.getBoundingClientRect()
  const tooltipRect = mapTooltip.getBoundingClientRect()
  const offset = 14
  const minX = 8
  const minY = 8
  const maxX = wrapperRect.width - tooltipRect.width - 8
  const maxY = wrapperRect.height - tooltipRect.height - 8

  const centeredX = event.clientX - wrapperRect.left - tooltipRect.width / 2
  const aboveY = event.clientY - wrapperRect.top - tooltipRect.height - offset

  const nextX = Math.min(Math.max(centeredX, minX), maxX)
  const nextY = Math.min(Math.max(aboveY, minY), maxY)

  mapTooltip.style.left = `${nextX}px`
  mapTooltip.style.top = `${nextY}px`
}

function showTooltip(event, row, fallbackName) {
  if (!row) {
    hideTooltip()
    return
  }

  const rankText = row ? formatOrdinal(row["OVERALL RANK"]) : "-"
  const city = row?.CITY ?? fallbackName ?? "Unknown area"
  const region = row?.REGION ?? ""
  mapTooltip.innerHTML = [
    `<div class="tooltip-rank">${rankText}</div>`,
    `<div class="tooltip-city">${city}</div>`,
    `<div class="tooltip-region">${region}</div>`
  ].join("")
  mapTooltip.style.opacity = "1"
  mapTooltip.setAttribute("aria-hidden", "false")
  setTooltipPosition(event)
}

function hideTooltip() {
  mapTooltip.style.opacity = "0"
  mapTooltip.setAttribute("aria-hidden", "true")
}

function setupZoomButtons() {
  if (zoomButtonsBound) {
    return
  }

  const applyZoom = (scaleByValue) => {
    if (!activeSvg || !activeZoomBehavior) {
      return
    }
    activeSvg.transition().duration(220).call(activeZoomBehavior.scaleBy, scaleByValue)
  }

  zoomInBtn.addEventListener("click", () => applyZoom(1.25))
  zoomOutBtn.addEventListener("click", () => applyZoom(0.8))
  zoomButtonsBound = true
}

function formatOrdinal(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) {
    return value
  }

  const mod100 = number % 100
  if (mod100 >= 11 && mod100 <= 13) {
    return `${number}TH`
  }

  switch (number % 10) {
    case 1:
      return `${number}ST`
    case 2:
      return `${number}ND`
    case 3:
      return `${number}RD`
    default:
      return `${number}TH`
  }
}

function renderRankingsTable(rows, currentSortState) {
  const rowColorScale = createMapColorScale(rows)
  const columns = [
    {
      label: "",
      key: "__color__",
      isColor: true
    },
    {
      label: "Rank",
      key: "OVERALL RANK",
      formatter: formatOrdinal,
      sortValue: (row) => Number(row["OVERALL RANK"])
    },
    {
      label: "Region",
      formatter: (row) => `${row.CITY}, ${row.REGION}`,
      sortValue: (row) => `${row.CITY}, ${row.REGION}`.toLowerCase()
    },
    {
      label: "Population",
      key: "POPULATION DENSITY RANK",
      formatter: formatOrdinal,
      sortValue: (row) => Number(row["POPULATION DENSITY RANK"])
    },
    {
      label: "Fatal injuries",
      key: "RANK FOR FATAL INJURY",
      formatter: formatOrdinal,
      sortValue: (row) => Number(row["RANK FOR FATAL INJURY"])
    },
    {
      label: "Road traffic",
      key: "ROAD TRAFFIC ACCIDENTS RANK",
      formatter: formatOrdinal,
      sortValue: (row) => Number(row["ROAD TRAFFIC ACCIDENTS RANK"])
    },
    {
      label: "Cycling",
      key: "CYCLING ACCIDENTS RANK",
      formatter: formatOrdinal,
      sortValue: (row) => Number(row["CYCLING ACCIDENTS RANK"])
    },
    {
      label: "Potholes",
      key: "POTHOLE COMPLAINTS RANK",
      formatter: formatOrdinal,
      sortValue: (row) => Number(row["POTHOLE COMPLAINTS RANK"])
    },
    {
      label: "Falls",
      key: "FALL RANK",
      formatter: formatOrdinal,
      sortValue: (row) => Number(row["FALL RANK"])
    },
    {
      label: "Rainfall",
      key: "RAINFALL RANK",
      formatter: formatOrdinal,
      sortValue: (row) => Number(row["RAINFALL RANK"])
    }
  ]

  const activeKey = currentSortState?.key ?? "OVERALL RANK"
  const direction = currentSortState?.direction ?? "asc"
  const activeColumn = columns.find((column) => column.key === activeKey) ?? columns[0]

  const sortedRows = [...rows].sort((left, right) => {
    const leftValue = activeColumn.sortValue ? activeColumn.sortValue(left) : left[activeKey]
    const rightValue = activeColumn.sortValue ? activeColumn.sortValue(right) : right[activeKey]

    const base =
      typeof leftValue === "number" && typeof rightValue === "number"
        ? leftValue - rightValue
        : String(leftValue).localeCompare(String(rightValue), undefined, { numeric: true })

    if (base !== 0) {
      return direction === "asc" ? base : -base
    }

    const tieBreak = Number(left["OVERALL RANK"]) - Number(right["OVERALL RANK"])
    return direction === "asc" ? tieBreak : -tieBreak
  })

  const table = d3
    .create("table")
    .attr("class", "rankings-table")

  const headerRow = table.append("thead").append("tr")

  headerRow
    .selectAll("th")
    .data(columns)
    .join("th")
    .attr("role", "button")
    .attr("tabindex", 0)
    .attr("aria-sort", (column) => {
      if (column.isColor || !column.key || column.key !== activeKey) {
        return "none"
      }
      return direction === "asc" ? "ascending" : "descending"
    })
    .on("click", (_, column) => {
      if (column.isColor || !column.key) {
        return
      }

      const nextDirection =
        currentSortState?.key === column.key && currentSortState?.direction === "asc"
          ? "desc"
          : "asc"
      const nextSortState = { key: column.key, direction: nextDirection }
      renderRankingsTable(rows, nextSortState)
      sortState = nextSortState
    })
    .on("keydown", (event, column) => {
      if (column.isColor || !column.key) {
        return
      }
      if (event.key !== "Enter" && event.key !== " ") {
        return
      }
      event.preventDefault()
      const nextDirection =
        currentSortState?.key === column.key && currentSortState?.direction === "asc"
          ? "desc"
          : "asc"
      const nextSortState = { key: column.key, direction: nextDirection }
      renderRankingsTable(rows, nextSortState)
      sortState = nextSortState
    })
    .text((column) => {
      return column.label
    })

  const bodyRows = table
    .append("tbody")
    .selectAll("tr")
    .data(sortedRows)
    .join("tr")
    .attr("class", (_, index) => (index === 0 ? "is-highlighted" : null))

  bodyRows
    .selectAll("td")
    .data((row) =>
      columns.map((column) => ({
        column,
        row,
        rawValue: column.key ? row[column.key] : row
      }))
    )
    .join("td")
    .attr("class", ({ column }) => (column.isColor ? "row-color-cell" : null))
    .style("background-color", ({ column, row }) => {
      if (!column.isColor) {
        return null
      }
      const rank = Number(row["OVERALL RANK"])
      return Number.isFinite(rank) ? rowColorScale(rank) : "#efe8dd"
    })
    .html(({ column, row, rawValue }) => {
      if (column.isColor) {
        return ""
      }
      if (column.label === "Region") {
        return `<span class="region-city">${row.CITY},</span> <span class="region-region">${row.REGION}</span>`;
      }
      return column.formatter ? column.formatter(rawValue || row) : rawValue
    })

  tableContainer.replaceChildren(table.node())
}

function renderAdministrativeMap(geojson, rows) {
  const width = mapContainer.clientWidth
  const height = mapContainer.clientHeight

  if (!width || !height) {
    return
  }

  hideTooltip()
  d3.select("#map").selectAll("*").remove()

  const svg = d3
    .select("#map")
    .append("svg")
    .attr("viewBox", `0 0 ${width} ${height}`)
    .attr("width", "100%")
    .attr("height", "100%")

  const zoomLayer = svg.append("g")
  const projection = d3.geoMercator().fitSize([width, height], geojson)
  const path = d3.geoPath(projection)
  const rowsByCity = buildRowsByCity(rows)
  const colorScale = createMapColorScale(rows)

  zoomLayer
    .selectAll("path")
    .data(geojson.features)
    .join("path")
    .attr("d", path)
    .attr("fill", (feature) => {
      const mapName = feature?.properties?.LAD13NM
      const row = rowsByCity.get(normalizeName(mapName))
      if (!row) {
        return "#efe8dd"
      }
      return colorScale(Number(row["OVERALL RANK"]))
    })
    .attr("fill-opacity", (feature) => {
      if (selectedRegion === "all") {
        return 0.95
      }
      const mapName = feature?.properties?.LAD13NM
      const row = rowsByCity.get(normalizeName(mapName))
      if (!row) {
        return 0.06
      }
      return row.REGION === selectedRegion ? 1 : 0.06
    })
    .attr("stroke", (feature) => {
      if (selectedRegion === "all") {
        return "#2c2c2c"
      }
      const mapName = feature?.properties?.LAD13NM
      const row = rowsByCity.get(normalizeName(mapName))
      if (!row) {
        return "rgba(44,44,44,0.15)"
      }
      return row.REGION === selectedRegion ? "#111" : "rgba(44,44,44,0.12)"
    })
    .attr("stroke-width", (feature) => {
      if (selectedRegion === "all") {
        return 0.6
      }
      const mapName = feature?.properties?.LAD13NM
      const row = rowsByCity.get(normalizeName(mapName))
      return row && row.REGION === selectedRegion ? 1.6 : 0.35
    })
    .attr("stroke-linejoin", "round")
    .on("mouseenter", (event, feature) => {
      const mapName = feature?.properties?.LAD13NM
      const row = rowsByCity.get(normalizeName(mapName))
      if (!row) {
        hideTooltip()
        return
      }
      showTooltip(event, row, mapName)
    })
    .on("mousemove", (event) => {
      setTooltipPosition(event)
    })
    .on("mouseleave", () => {
      hideTooltip()
    })

  const zoomBehavior = d3
    .zoom()
    .scaleExtent([1, 12])
    .translateExtent([
      [0, 0],
      [width, height]
    ])
    .on("zoom", (event) => {
      zoomLayer.attr("transform", event.transform)
    })

  svg.call(zoomBehavior)
  svg.call(zoomBehavior.scaleTo, initialMapScale)
  activeSvg = svg
  activeZoomBehavior = zoomBehavior
}

function renderDataViews() {
  if (!administrativeGeoJson || !rankingsRows) {
    return
  }
  const visibleRows = getFilteredRows(rankingsRows)
  renderAdministrativeMap(administrativeGeoJson, rankingsRows)
  renderRankingsTable(visibleRows, sortState)
}

function setupRegionSelect(rows) {
  const regions = Array.from(new Set(rows.map((row) => row.REGION)))
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b))

  regionSelect.innerHTML = [
    '<option value="all">Select region</option>',
    ...regions.map((region) => `<option value="${region}">${region}</option>`)
  ].join("")

  if (choicesInstance) {
    choicesInstance.destroy()
  }

  if (window.Choices) {
    choicesInstance = new Choices(regionSelect, {
      searchEnabled: true,
      itemSelectText: "",
      shouldSort: false
    })
  }

  regionSelect.addEventListener("change", (event) => {
    selectedRegion = event.target.value || "all"
    renderDataViews()
  })
}

async function drawAdministrativeMap() {
  try {
    const [geoJsonResponse, rankings] = await Promise.all([
      fetch("./data/administrative.json"),
      d3.csv("./data/data.csv")
    ])

    if (!geoJsonResponse.ok) {
      throw new Error(`Failed to load GeoJSON: ${geoJsonResponse.status}`)
    }

    administrativeGeoJson = await geoJsonResponse.json()
    rankingsRows = rankings
    renderLegend()
    setupZoomButtons()
    setupRegionSelect(rankingsRows)
    renderDataViews()
  } catch (error) {
    console.error(error)
  }
}

window.addEventListener("resize", () => {
  if (!administrativeGeoJson) {
    return
  }

  if (resizeFrame) {
    cancelAnimationFrame(resizeFrame)
  }

  resizeFrame = requestAnimationFrame(() => {
    renderDataViews()
  })
})

drawAdministrativeMap()
